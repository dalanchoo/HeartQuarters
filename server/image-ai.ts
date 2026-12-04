// The shared engine behind every "make an image with ChatGPT or Gemini" feature: talking to the two image AIs, the
// conversation each one keeps (so a change request continues it), the background jobs, the work folders and the
// reference images John adds to a change request. Nothing here knows about video projects or writings: Make Thumbnail
// (thumbnails.ts) and any other feature that makes images build on it and decide what is asked and where drafts go.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AI_NAMES, CODEX_STANDARD_TIER, aiCommand, aiModelArgs, runAiProcess, type AiId } from './ai.js';
import { appDir, safeResolve, type RootId } from './config.js';
import { makeFolder, writeFile } from './safe-files.js';

/** The AIs that can make images. Claude can't. */
export type ImageAi = Extract<AiId, 'codex' | 'gemini'>;

/** The image AI a request names, checked. */
export function parseImageAi(value: unknown): ImageAi {
  if (value !== 'codex' && value !== 'gemini') throw new Error('Choose ChatGPT or Gemini to make the image.');
  return value;
}

export interface ImageJob {
  /** The conversation folder, relative to the Video Projects or Writing folder. */
  conversation: string;
  ai: ImageAi;
  state: 'working' | 'done' | 'failed';
  error?: string;
}

/** What an image AI sends back: where it saved the image, the conversation's id for later changes, and any reply text. */
export interface ImageAnswer {
  image: string;
  session: string;
  reply?: string;
}

/**
 * Runs one image request. `session` continues that conversation; `photo` is attached on the first request only;
 * `refs` are reference images John added to a change request. Real AIs in makeImage; tests pass a fake.
 */
export type MakeImage = (ai: ImageAi, prompt: string, cwd: string, out: string, opts: { session?: string; photo?: string; refs?: string[] }) => Promise<ImageAnswer>;

/**
 * Reference images for a change request: pasted or dropped ones (base64), and drafts of this video (paths). `photo`:
 * also send the photo of John chosen now (Choice.json), as the new identity reference.
 */
export interface ChangeRefs {
  pasted?: unknown;
  drafts?: unknown;
  photo?: unknown;
  ai?: unknown;
}

/** Inside a draft conversation's folder: the AI's conversation id, and what was asked. */
export const CONVERSATION_FILE = 'Conversation.json';
export const REQUESTS_FILE = 'Requests.md';
/** Inside a conversation folder: the reference images John added to his change requests. */
export const REFERENCES_FOLDER = 'References';
const MAX_REFS = 4;
const MAX_REF_BYTES = 15_000_000;
const ONE_RUN_MS = 15 * 60 * 1000;
export const IMAGE_RE = /\.(png|jpe?g|webp)$/i;

// ---- Running the AIs --------------------------------------------------------------------------------------

async function run(cmd: string, args: string[], cwd: string): Promise<string> {
  const res = await runAiProcess(cmd, args, { cwd, timeoutMs: ONE_RUN_MS });
  if (res.startError) throw new Error(`Couldn't start it: ${res.startError}`);
  if (res.code === 0) return res.stdout;
  if (res.timedOut) throw new Error('It timed out before finishing.');
  throw new Error(res.stderr.trim().split('\n').slice(-3).join(' ') || `It stopped (exit code ${res.code}).`);
}

/** The newest image in a folder (including subfolders up to 3 levels deep) made after `since`, or null. */
export function newestImage(dir: string, since: number, depth = 3): string | null {
  const images: { file: string; mtime: number }[] = [];
  const walk = (current: string, left: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue; // skip .system_generated logs/media so input photos are never mistaken for generated thumbnails
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (left > 0) walk(full, left - 1);
      } else if (entry.isFile() && IMAGE_RE.test(entry.name)) {
        try {
          const mtime = fs.statSync(full).mtimeMs;
          if (mtime >= since - 2000) images.push({ file: full, mtime });
        } catch {
          /* ignore unreadable file */
        }
      }
    }
  };
  walk(dir, depth);
  return images.sort((a, b) => b.mtime - a.mtime)[0]?.file ?? null;
}

/** The id an AI's JSON lines give for the conversation: Codex's thread_id, Antigravity's conversation_id. */
export function sessionFrom(output: string, key: 'thread_id' | 'conversation_id'): string {
  for (const line of output.split(/\r?\n/)) {
    try {
      const value = (JSON.parse(line) as Record<string, unknown>)[key];
      if (typeof value === 'string' && value) return value;
    } catch {
      /* not a JSON line */
    }
  }
  return '';
}

/**
 * The AI's last words in its JSON lines (Codex's agent messages, Antigravity's assistant messages), so that when it
 * makes no image John sees why, such as a question it asked. Empty when there are none.
 */
export function lastReply(output: string): string {
  let last = '';
  const text = (v: unknown): string =>
    typeof v === 'string' ? v : Array.isArray(v) ? v.map((c) => (typeof c === 'string' ? c : typeof (c as { text?: unknown })?.text === 'string' ? (c as { text: string }).text : '')).join('') : '';
  for (const line of output.split(/\r?\n/)) {
    let event: Record<string, any>;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (!event || typeof event !== 'object') continue;
    const said =
      (event.item?.type === 'agent_message' && text(event.item.text)) ||
      (event.msg?.type === 'agent_message' && text(event.msg.message)) ||
      text(event.last_agent_message) ||
      ((event.role === 'assistant' || event.type === 'assistant') && (text(event.content) || text(event.text) || text(event.message?.content))) ||
      (event.type === 'result' && text(event.result)) ||
      (event.type === 'error' && (text(event.message) || text(event.error?.message)));
    if (said && said.trim()) last = said.trim();
  }
  return last;
}

/** The error when an AI finished without an image: what it said, if anything. */
export function noImageError(name: string, output: string): Error {
  const said = lastReply(output);
  return new Error(said ? `${name} didn't make an image. It said: "${said.length > 600 ? `${said.slice(0, 600)}…` : said}"` : `${name} finished but didn't make an image.`);
}

/** Tell Gemini about each image and allow it to read each image's folder. */
export function geminiImageArgs(prompt: string, cwd: string, opts: { session?: string; photo?: string; refs?: string[] }): string[] {
  const { session, photo, refs = [] } = opts;
  const settings = { toolPermission: 'proceed-in-sandbox', enableTerminalSandbox: true, permissions: { allow: ['read_file(*)'] } };
  const images = [...(photo ? [photo] : []), ...refs];
  const said = images.length ? `${prompt}\n\nReference image files:\n${images.map((file) => `- ${file}`).join('\n')}` : prompt;
  const dirs = [...new Set([cwd, ...images.map((file) => path.dirname(file))])];
  return ['-p', said, '--output-format', 'stream-json', ...(session ? ['--conversation', session] : []), ...aiModelArgs('gemini'), '--sandbox', ...dirs.flatMap((dir) => ['--add-dir', dir]), '--settings', JSON.stringify(settings), '--print-timeout', '900s'];
}

/** Look for an AI's own generated-image copy when it didn't write to the requested output path. */
export function fallbackGeneratedImage(ai: ImageAi, id: string, since: number, homeDir = os.homedir()): string | null {
  if (!id) return null;
  const dir = ai === 'codex'
    ? path.join(homeDir, '.codex', 'generated_images', id)
    : path.join(homeDir, '.gemini', 'antigravity-cli', 'brain', id);
  return newestImage(dir, since);
}

export const makeImage: MakeImage = async (ai, prompt, cwd, out, { session, photo, refs }) => {
  const [cmd, ...pre] = aiCommand(ai);
  const saved = path.join(cwd, out);
  const started = Date.now();
  if (ai === 'codex') {
    const images = [...(photo ? [photo] : []), ...(refs ?? [])];
    const args = ['exec', ...(session ? ['resume', session] : []), '--json', '--skip-git-repo-check', ...CODEX_STANDARD_TIER, ...aiModelArgs('codex'), '-c', 'sandbox_mode="workspace-write"', prompt, ...images.flatMap((i) => ['-i', i])];
    const output = await run(cmd, [...pre, ...args], cwd);
    const id = session || sessionFrom(output, 'thread_id');
    // If it didn't save where asked, the image tool keeps its own copy.
    const image = fs.existsSync(saved) ? saved : fallbackGeneratedImage('codex', id, started);
    if (!image) throw noImageError('ChatGPT', output);
    return { image, session: id, reply: lastReply(output) };
  }
  const args = geminiImageArgs(prompt, cwd, { session, photo, refs });
  const output = await run(cmd, [...pre, ...args], cwd);
  const id = session || sessionFrom(output, 'conversation_id');
  // Antigravity can't save outside its own folder in a sandbox, so the image is taken from there.
  const image = fs.existsSync(saved) ? saved : fallbackGeneratedImage('gemini', id, started);
  if (!image) throw noImageError('Gemini', output);
  return { image, session: id, reply: lastReply(output) };
};

// ---- Conversation folders and jobs ---------------------------------------------------------------------

const jobs = new Map<string, ImageJob>();

/** The image jobs running, or run since the engine started, whose conversation folder starts with `prefix`. */
export function imageJobs(prefix: string): ImageJob[] {
  return [...jobs.values()].filter((j) => j.conversation.startsWith(prefix));
}

/** The job for one conversation folder (by the key it was started with), if any. */
export function imageJob(key: string): ImageJob | undefined {
  return jobs.get(key);
}

/** The next conversation folder for an AI: "ChatGPT 03" after "ChatGPT 02". */
export function nextConversationName(drafts: string, ai: ImageAi): string {
  const name = AI_NAMES[ai];
  let n = 0;
  try {
    for (const f of fs.readdirSync(drafts)) {
      const m = new RegExp(`^${name} (\\d+)$`, 'i').exec(f);
      if (m) n = Math.max(n, Number(m[1]));
    }
  } catch {
    /* no Drafts folder yet */
  }
  return `${name} ${String(n + 1).padStart(2, '0')}`;
}

export function nextImageName(folder: string): string {
  const numbers = fs
    .readdirSync(folder)
    .map((f) => f.match(/^(\d+)\.(png|jpe?g|webp)$/i))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => Number(m[1]));
  return `${String(Math.max(0, ...numbers) + 1).padStart(2, '0')}.png`;
}

export function workFolder(name: string): string {
  const root = process.env.VITEST ? path.join(os.tmpdir(), 'hq-thumb-tests') : path.join(appDir, 'data', 'thumbnails');
  const dir = path.join(root, `${Date.now()}-${name.replace(/[^A-Za-z0-9]+/g, '-')}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Runs one request in the background and records it as a job; `finished` settles when it's done. */
export function runJob(key: string, ai: ImageAi, work: (job: ImageJob) => Promise<void>): { job: ImageJob; finished: Promise<void> } {
  if (jobs.get(key)?.state === 'working') throw new Error(`${AI_NAMES[ai]} is still working on this one.`);
  const job: ImageJob = { conversation: key, ai, state: 'working' };
  jobs.set(key, job);
  const finished = work(job).then(
    () => {
      job.state = 'done';
    },
    (e: unknown) => {
      job.state = 'failed';
      job.error = e instanceof Error ? e.message : String(e);
    },
  );
  return { job, finished };
}

/** Identifies a PNG, JPEG, or WebP buffer from its leading magic bytes, or null if unrecognized. */
export function imageExt(data: Buffer): '.png' | '.jpg' | '.webp' | null {
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return '.png';
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return '.jpg';
  if (data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return null;
}

/** A pasted image, checked: a PNG, JPEG or WebP up to 15 MB. Returns its bytes and file extension. */
export function decodeReference(value: unknown): { data: Buffer; ext: string } {
  if (typeof value !== 'string' || !value || value.length > Math.ceil(MAX_REF_BYTES / 3) * 4 + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('A reference image could not be read. Paste a PNG, JPEG or WebP up to 15 MB.');
  }
  const data = Buffer.from(value, 'base64');
  const ext = imageExt(data);
  if (ext) return { data, ext };
  throw new Error('A reference image must be a PNG, JPEG or WebP.');
}

/**
 * Saves a change request's reference images in the conversation's References folder, named after the image they're
 * for ("02 - 1.png"), and returns their full paths. Drafts may only be images from this video's own Drafts.
 */
export function saveReferences(drafts: string, folder: string, forImage: string, refs: ChangeRefs, root: RootId = 'projects'): string[] {
  const pasted = Array.isArray(refs.pasted) ? refs.pasted : [];
  const fromDrafts = Array.isArray(refs.drafts) ? refs.drafts : [];
  if (pasted.length + fromDrafts.length > MAX_REFS) throw new Error(`Add at most ${MAX_REFS} reference images.`);
  const sources: { data: Buffer; ext: string }[] = pasted.map(decodeReference);
  for (const d of fromDrafts) {
    const full = safeResolve(root, String(d));
    const inDrafts = full.toLowerCase().startsWith(drafts.toLowerCase() + path.sep);
    if (!inDrafts || !IMAGE_RE.test(full) || !fs.existsSync(full)) throw new Error("A reference must be one of this video's draft images.");
    sources.push({ data: fs.readFileSync(full), ext: path.extname(full).toLowerCase() });
  }
  if (!sources.length) return [];
  const dir = makeFolder(path.join(folder, REFERENCES_FOLDER), root);
  let n = 0;
  return sources.map((r) => {
    let file: string;
    do file = path.join(dir, `${forImage} - ${++n}${r.ext}`);
    while (fs.existsSync(file)); // a retry after a failed request keeps the earlier references
    writeFile(file, r.data, { flag: 'wx' }, root); // never over an earlier reference
    return file;
  });
}
