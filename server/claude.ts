// Runs the AI John chose for the button (Claude Code, Codex or Antigravity, see ai.ts) in the background on one video, and keeps the conversation.
//   "Edit with Claude": follows the longform-edit skill; John sends notes after looking at the result in CapCut.
//   "Propose shorts": follows the shorts skill's choosing steps and writes Shorts\\Shorts Plan.json (see shorts.ts).
//   "Make this short": cuts a copy of the longform's CapCut project down to one short, turns it portrait, adds captions.
//
// Each video has one conversation per job (a Claude Code session id). They live only in the engine's memory, never in a
// file (John, 2026-11-12): reloading the page clears them, and so does Clear on a card.
// A run is one turn of that conversation: the first one starts the job, later ones send John's notes.
// If John picks another AI for a note, that AI takes over with the conversation's text (see handoverPrompt).
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AI_NAMES,
  aiCommand,
  aiModelArgs,
  codexArgs,
  codexWritableFolders,
  geminiArgs,
  geminiReader,
  readCodexEvent,
  requireCapCutAi,
  type AiEvent,
  type AiId,
} from './ai.js';
import { appDir, config, safeResolve } from './config.js';
import { findDraft } from './create.js';
import type { ShortSegment, ShortsStrategy } from './shorts.js';

export interface ClaudeMessage {
  /** "claude" is whichever AI said it. "app" is HeartQuarters noting something, such as a change of AI. */
  from: 'john' | 'claude' | 'app';
  text: string;
  at: string;
}

/** The longform edit, the list of shorts, the recut list, or one short ("short-S07"). */
export type ClaudeJob = 'edit' | 'shorts' | 'shorts-recut' | `short-${string}`;

export interface ClaudeRun {
  video: string;
  /** Which job this conversation is for (conversations saved before there were jobs are edits). */
  job?: ClaudeJob;
  draft: string;
  /** Which AI has this conversation. Conversations saved before there was a choice are Claude's. */
  ai?: AiId;
  /** The AI's id for the conversation. Empty until Codex has started: it makes its own. */
  sessionId: string;
  /** The job as first given, for another AI taking over. */
  prompt?: string;
  status: 'idle' | 'running' | 'failed';
  messages: ClaudeMessage[];
  /** What it's doing right now, e.g. "Running: python plan_edit.py ..." */
  activity: string;
  error?: string;
}

const running = new Map<string, ChildProcess>();

/** One video can have one conversation per job. */
function keyOf(video: string, job: ClaudeJob = 'edit'): string {
  return job === 'edit' ? video : `${video}#${job}`;
}

// Every conversation is kept in data/conversations.json, so a page reload or an engine restart doesn't lose it
// (John, 2026-11-30). An empty HQ_CONVERSATIONS_FILE keeps them in memory only, which is what the tests use.
const conversationsFile = () => process.env.HQ_CONVERSATIONS_FILE ?? path.join(appDir, 'data', 'conversations.json');

let runs: Map<string, ClaudeRun> | null = null;

/** Reads the saved conversations. A turn that was running when the engine stopped can't be carried on by itself. */
export function loadSavedRuns(): Map<string, ClaudeRun> {
  runs = new Map();
  const file = conversationsFile();
  if (!file) return runs;
  let saved: Record<string, ClaudeRun> = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, ClaudeRun>;
  } catch {
    return runs;
  }
  for (const [key, run] of Object.entries(saved)) {
    if (!run || !Array.isArray(run.messages)) continue;
    if (run.status === 'running') {
      run.status = 'failed';
      run.activity = '';
      run.error = 'Stopped when HeartQuarters restarted. Send a note to carry on.';
    }
    runs.set(key, run);
  }
  return runs;
}

function allRuns(): Map<string, ClaudeRun> {
  return runs ?? loadSavedRuns();
}

/** Writes every conversation to the file: to a temporary file first, so a crash never leaves half a file. */
function persist() {
  const file = conversationsFile();
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  const data = JSON.stringify(Object.fromEntries(allRuns()));
  fs.writeFileSync(temp, data);
  try {
    fs.renameSync(temp, file);
  } catch (e) {
    // Windows backup/antivirus tools can briefly lock conversations.json against renameSync.
    if ((e as NodeJS.ErrnoException).code !== 'EPERM') throw e;
    fs.writeFileSync(file, data);
    fs.rmSync(temp, { force: true });
  }
}

function load(key: string): ClaudeRun | null {
  return allRuns().get(key) ?? null;
}

function save(run: ClaudeRun) {
  allRuns().set(keyOf(run.video, run.job), run);
  persist();
}

/** Clear on a card: forgets that conversation. A turn still running has to be stopped first. */
export function forgetRun(video: string, job: ClaudeJob = 'edit') {
  if (running.has(keyOf(video, job))) throw new Error('The AI is still working. Stop it first.');
  if (allRuns().delete(keyOf(video, job))) persist();
}

/** The video's Longform folder (checked to be inside the video projects) and its CapCut project's name. */
function videoPlaces(video: string): { longform: string; draft: string } {
  if (!video) throw new Error('No video given.');
  const longform = safeResolve('projects', path.join(video, 'Longform'));
  if (!fs.existsSync(longform)) throw new Error(`"${video}" has no Longform folder.`);
  return { longform, draft: findDraft(path.basename(video)) ?? path.basename(video) };
}

/** The first message of a video's conversation. */
export function firstPrompt(longform: string, draft: string): string {
  return [
    `Use the longform-edit skill to edit the longform video in "${longform}",`,
    `writing into its CapCut project "${draft}" (in "${config.capcutDraftsDir}").`,
    'Work through the whole skill without waiting for me, except where the skill says to stop for John.',
  ].join(' ');
}

/** A job from the page: only the shorts conversations can be reached this way. Its name becomes part of a file name. */
export function parseShortsJob(value: unknown): ClaudeJob {
  const job = String(value ?? '');
  if (job === 'shorts' || job === 'shorts-recut' || /^short-S\d+$/.test(job)) return job as ClaudeJob;
  throw new Error('Unknown conversation.');
}

/** The first message of a video's shorts conversation: choosing only, nothing is built. */
export function shortsPrompt(videoDir: string, retentionGraph = false): string {
  return [
    `Use the shorts-from-longform skill to propose shorts for the longform video in "${videoDir}".`,
    'Do only its choosing steps, up to and including "Write the plan for John": write Shorts\\Shorts Plan.json and stop.',
    "Don't create any Short subfolders and don't change anything in CapCut.",
    retentionGraph
      ? 'John pasted the retention graph: it is Shorts\\Retention Graph.png. Look at it and use it as the skill says.'
      : 'John has no retention graph for this round, so go ahead without it.',
    "You don't need the YouTube or Substack links yet.",
  ].join(' ');
}

/** The first message of a recut shorts proposal: analytics-led, compressed chronological + optional cold opens. */
export function recutShortsPrompt(videoDir: string, retentionGraph = false, analyticsFile: string | null = null): string {
  return [
    `Use the recut-shorts-from-longform skill to propose recut shorts for the longform video in "${videoDir}".`,
    'Do only the proposing steps: write Shorts\\Shorts Plan - Recut.json and stop.',
    "Don't create any Short subfolders and don't change anything in CapCut.",
    analyticsFile
      ? `YouTube analytics and retention data for this longform are in "${analyticsFile}". Read it first (view count, sample size, and retention curve).`
      : 'No downloaded YouTube analytics file is available for this video yet.',
    retentionGraph
      ? 'John also pasted a retention graph image at Shorts\\Retention Graph.png. Look at it too.'
      : '',
    "You don't need the YouTube or Substack links yet.",
  ].filter(Boolean).join(' ');
}

/** Final picker prompt: reads the multi-AI Recut Brief alongside transcript/analytics and writes Shorts Plan - Recut.json. */
export function recutPickerPrompt(
  videoDir: string,
  retentionGraph = false,
  analyticsFile: string | null = null,
  briefFile?: string,
): string {
  return [
    `Use the recut-shorts-from-longform skill to make the final Recut Shorts plan for "${videoDir}".`,
    briefFile
      ? `Multiple AIs already proposed candidates in "${briefFile}". Read that brief first, then check their timestamps and claims against the video's .words.json transcript, CapCut timeline, and analytics.`
      : '',
    'Pick the strongest non-overlapping Shorts (choosing continuous, compressed, or cold_open per clip), resolve disagreements, verify every start, end, and segment boundary against .words.json, and write Shorts\\Shorts Plan - Recut.json.',
    "Don't create any Short subfolders and don't change anything in CapCut.",
    analyticsFile
      ? `YouTube analytics and retention data are in "${analyticsFile}".`
      : 'No downloaded YouTube analytics file is available yet.',
    retentionGraph
      ? 'John also pasted a retention graph image at Shorts\\Retention Graph.png.'
      : '',
    "You don't need the YouTube or Substack links yet.",
  ].filter(Boolean).join(' ');
}

export interface ShortToBuild {
  id: string;
  title: string;
  start: number;
  end: number;
  /** The short's folder and CapCut project are both called this. */
  name: string;
  /** The longform's CapCut project it was copied from. */
  source: string;
  planFile?: string;
  strategy?: ShortsStrategy;
  segments?: ShortSegment[];
  /** What the plan says about this clip, such as what to drop. */
  notes?: string;
}

/** The first message of one short's conversation. */
export function buildPrompt(videoDir: string, short: ShortToBuild): string {
  const segments = short.segments ?? [];
  const planFile = short.planFile ?? "Shorts Plan.json";
  const cut = segments.length
    ? [
      `Keep these source segments on every retained track and assemble them back to back from 0 in this exact playback order: ${segments.map(({ start, end }) => `${start}–${end}s`).join(", ")}.`,
      "Use the segment boundaries for the edit. The overall source span is only a reference.",
    ]
    : [`The clip runs from ${short.start} to ${short.end} seconds on the longform's timeline. Keep that stretch on every retained track, moved to start at 0.`];
  const captionTimes = segments.length
    ? segments.map(({ start, end }) => `--segment ${start} ${end}`).join(" ")
    : `${short.start} ${short.end}`;
  return [
    `Use the shorts-from-longform skill, "Build each short", to build one short for the video in "${videoDir}".`,
    `Its folder is "Shorts\\${short.name}". Its CapCut project is "${short.name}" in "${config.capcutDraftsDir}":`,
    `HeartQuarters has just made it as a full copy of the longform's project "${short.source}", so don't copy anything.`,
    `Use the approved row ${short.id} in "Shorts\\${planFile}" for this build.`,
    ...cut,
    "Set the project to 9:16, frame John, and refit retained B-roll and graphics as the skill says.",
    ...(short.strategy === "recut" ? ["Follow the approved recut music choice. Use a clean Short-length bed or no music."] : []),
    `Run add_captions.py with the project and source transcript, then ${captionTimes} --subtitles "${path.join(videoDir, 'Shorts', short.name)}", so captions and subtitles follow the assembled timeline. If a cut boundary changes during the build, use the final boundaries.`,
    ...(short.notes ? [`The plan's notes on this clip, which you must follow: ${short.notes}`] : []),
    'Leave the cover and packaging until John asks. Start by checking how this project is actually built.',
    `Before you report, run "${path.join(config.skillsDir, 'HMF_Skills', 'shorts-from-longform', 'scripts', 'check_short.py')}" on the project and fix every PROBLEM it prints.`,
    'CapCut is closed now. Tell John what to look at when you are done.',
  ].join(' ');
}

/** How John sees this conversation: he reads it in HeartQuarters, not in a terminal. */
const SYSTEM_NOTE =
  'You are running inside HeartQuarters, started by a button John clicked. He reads only your text ' +
  'replies, on a page in the app, and answers there. Keep each reply short and plain: what you did, and at most one ' +
  'question when you need him. When you need him (for example to close CapCut, or to decide something), say so ' +
  'clearly and end your turn.';

/** Windows refuses a command line over ~32,000 chars; longer prompts go on stdin for Claude and ChatGPT. */
const LONG_ARG_CHARS = 16_000;

/** The command line for one turn. Tools are allowed up front: a background run can't stop to ask. */
export function claudeArgs(run: ClaudeRun, message: string, first: boolean, useStdin = false): string[] {
  return [
    ...(useStdin ? ['-p'] : ['-p', message]),
    '--output-format', 'stream-json', '--verbose',
    ...(first ? ['--session-id', run.sessionId] : ['--resume', run.sessionId]),
    ...aiModelArgs('claude'),
    '--permission-mode', 'acceptEdits',
    '--allowedTools', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'Bash', 'PowerShell', 'TodoWrite',
    '--add-dir', config.skillsDir, config.capcutDraftsDir,
    '--append-system-prompt', SYSTEM_NOTE,
  ];
}

/** What Gemini needs to be told on top: why a job may not be possible for it. */
const GEMINI_LIMITS =
  "Your shell commands run in a sandbox that can read everywhere but can't write to this video's folder or Drive. " +
  'To write a file there, use your file-writing tool, which can only write in this video\'s folder. ' +
  "If the job needs a script to write there, or anything outside that folder, don't try another way around it: stop and tell John, so he can pick another AI.";

/** What an AI without Claude's Skill tool needs to be told. Neither can add to its instructions on the command line. */
function otherAiNote(ai: AiId): string {
  const skills = path.join(config.skillsDir, 'HMF_Skills');
  return [
    SYSTEM_NOTE,
    `Skills are plain instruction files. When told to use a skill, first read "${path.join(skills, 'channel-basics', 'SKILL.md')}",`,
    `then "${path.join(skills, '<skill name>', 'SKILL.md')}", and follow them. They were written with Claude in mind:`,
    'where they say Claude, that means you, and folders called Claude keep that name.',
    'In PowerShell on this PC, run npx as npx.cmd.',
    ai === 'gemini'
      ? GEMINI_LIMITS
      : "You can only write in this video's folder, CapCut's drafts folder and your temporary and download folders. If you need to write anywhere else, stop and tell John.",
  ].join(' ');
}

/**
 * For an AI taking over: it has none of the earlier AI's memory, only what was said and what's in the files. So it's
 * told not to take a mention as proof that something was done.
 */
export function handoverPrompt(run: ClaudeRun, note: string): string {
  const said = run.messages
    .filter((m) => m.from !== 'app')
    .map((m) => `${m.from === 'john' ? 'John' : 'AI'}: ${m.text}`)
    .join('\n\n')
    .slice(-12000);
  return [
    "This job was started in an earlier conversation that can't be continued, possibly by a different AI, so you are taking over. " +
      "You don't have its memory, only the text below. Check the real files to see how far it got, don't redo finished work, " +
      "and don't assume something was done just because it's mentioned.",
    ...(run.prompt ? [`The job, as first given:\n${run.prompt}`] : []),
    `The conversation so far:\n${said}`,
    `John's newest message, which is what to act on now:\n${note}`,
  ].join('\n\n');
}

/** Turns one line of Claude's stream-json output into what the page shows. */
export function readEvent(line: string): AiEvent {
  let e: { type?: string; subtype?: string; is_error?: boolean; result?: string; message?: { content?: unknown } };
  try {
    e = JSON.parse(line);
  } catch {
    return {};
  }
  if (e.type === 'assistant' && Array.isArray(e.message?.content)) {
    const out: { text?: string; activity?: string } = {};
    for (const c of e.message.content as { type: string; text?: string; name?: string; input?: Record<string, unknown> }[]) {
      if (c.type === 'text' && c.text?.trim()) out.text = (out.text ? out.text + '\n\n' : '') + c.text.trim();
      if (c.type === 'tool_use') {
        const detail = String(c.input?.command ?? c.input?.file_path ?? c.input?.pattern ?? c.input?.skill ?? '');
        out.activity = `${c.name}${detail ? ': ' + detail.split('\n')[0].slice(0, 160) : ''}`;
      }
    }
    return out;
  }
  if (e.type === 'result') {
    return e.is_error || e.subtype !== 'success'
      ? { done: true, error: e.result || `Claude stopped (${e.subtype ?? 'error'}).` }
      : { done: true };
  }
  return {};
}

export function getRun(video: string, job: ClaudeJob = 'edit'): ClaudeRun | null {
  const key = keyOf(video, job);
  const run = load(key);
  if (run && run.status === 'running' && !running.has(key)) {
    // The app restarted while the AI was working: that turn was cut off.
    run.status = 'failed';
    run.error = `HeartQuarters restarted while ${AI_NAMES[run.ai ?? 'claude']} was working. Send a note to carry on.`;
    save(run);
  }
  return run;
}

function runTurn(run: ClaudeRun, message: string, first: boolean, cwd: string) {
  const key = keyOf(run.video, run.job);
  const ai = run.ai ?? 'claude';
  const name = AI_NAMES[ai];
  const [cmd, ...pre] = aiCommand(ai);
  const videoDir = safeResolve('projects', run.video);
  const said = first ? `${otherAiNote(ai)}\n\n${message}` : message;
  const session = first ? null : run.sessionId;
  const useStdin = ai !== 'gemini' && (ai === 'codex' ? said.length : message.length) > LONG_ARG_CHARS;
  const stdinPrompt = ai === 'codex' ? said : message;
  const args =
    ai === 'codex'
      ? codexArgs(session, useStdin ? '-' : said, codexWritableFolders(videoDir))
      : ai === 'gemini'
        ? geminiArgs(session, said, [videoDir])
        : claudeArgs(run, message, first, useStdin);
  const read = ai === 'codex' ? readCodexEvent : ai === 'gemini' ? geminiReader() : readEvent;
  let child: ChildProcess;
  try {
    child = spawn(cmd, [...pre, ...args], { cwd, stdio: [useStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  } catch (e) {
    run.status = 'failed';
    run.activity = '';
    run.error = (e as NodeJS.ErrnoException)?.code === 'ENAMETOOLONG'
      ? `That message is too long for ${name} to start at once. Shorten the note and try again.`
      : `Couldn't start ${name}: ${e instanceof Error ? e.message : String(e)}`;
    save(run);
    return;
  }
  if (useStdin && child.stdin) {
    child.stdin.on('error', () => { /* the program exited before reading it all; its close/exit code says what happened */ });
    child.stdin.end(stdinPrompt, 'utf8');
  }
  running.set(key, child);
  run.status = 'running';
  run.activity = 'Starting…';
  run.error = undefined;
  save(run);

  let buffer = '';
  let stderr = '';
  let sawResult = false;
  const processLine = (line: string) => {
    const ev = read(line);
    if (ev.sessionId) run.sessionId = ev.sessionId;
    if (ev.text) run.messages.push({ from: 'claude', text: ev.text, at: new Date().toISOString() });
    if (ev.activity) run.activity = ev.activity;
    if (ev.done) {
      sawResult = true;
      run.error = ev.error;
    }
    if (ev.text || ev.activity || ev.done || ev.sessionId) save(run);
  };
  child.stdout!.setEncoding('utf8');
  child.stdout!.on('data', (chunk: string) => {
    // Output still arriving from a turn that was stopped (or replaced) must not save that turn's conversation over the
    // newer one with the same key.
    if (running.get(key) !== child) return;
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      processLine(line);
    }
  });
  child.stderr!.setEncoding('utf8');
  child.stderr!.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-2000);
  });
  let finishing = false;
  const finish = (failed: boolean, why?: string) => {
    if (running.get(key) !== child || finishing) return;
    finishing = true;
    const end = () => {
      if (running.get(key) !== child) return; // stopped while the project was being checked
      running.delete(key);
      run.status = failed ? 'failed' : 'idle';
      run.activity = '';
      if (why) run.error = why;
      save(run);
    };
    if (failed || !run.job?.startsWith('short-')) return end();
    run.activity = 'HeartQuarters is checking the project…';
    save(run);
    checkShortProject(run.video, run.draft, (said) => {
      if (said) run.messages.push({ from: 'app', text: said, at: new Date().toISOString() });
      end();
    });
  };
  child.on('error', (e) => finish(true, `Couldn't start ${name}: ${e.message}`));
  const finishUp = (code: number | null) => {
    if (running.get(key) !== child || finishing) return;
    if (buffer.trim()) {
      const tail = buffer;
      buffer = '';
      processLine(tail);
    }
    if (code === 0 && sawResult && !run.error) finish(false);
    else finish(true, run.error || stderr.trim() || `${name} stopped (exit code ${code}).`);
  };
  child.on('close', finishUp);
  // "close" waits until nothing can still write to the output, and a helper the AI left running can hold that open for
  // minutes (Codex's sandbox setup does). So a few seconds after the AI itself has exited, the turn counts as over.
  child.on('exit', (code) => {
    setTimeout(() => finishUp(code), 3000).unref();
  });
}

/** A conversation about to start, with the chosen AI. Claude is given an id for it; Codex makes its own. */
function newRun(fields: Pick<ClaudeRun, 'video' | 'job' | 'draft' | 'prompt'>, said: string, ai: AiId): ClaudeRun {
  return {
    ...fields,
    ai,
    sessionId: ai === 'claude' ? randomUUID() : '',
    status: 'idle',
    activity: '',
    messages: [{ from: 'john', text: said, at: new Date().toISOString() }],
  };
}

/**
 * A short's subtitle files for YouTube (Subtitles\NNN_S01-captions.srt), made with its captions. Says what's missing, or
 * null when the .srt is there or the short's folder can't be found.
 */
export function missingShortSubtitles(video: string, draft: string): string | null {
  let folder: string;
  try {
    folder = safeResolve('projects', path.join(video, 'Shorts', draft));
  } catch {
    return null;
  }
  if (!fs.existsSync(folder)) return null;
  const subs = path.join(folder, 'Subtitles');
  const has = fs.existsSync(subs) && fs.readdirSync(subs).some((f) => /-captions\.srt$/i.test(f));
  return has ? null : `There's no .srt in the short's Subtitles folder. Run add_captions.py again with --subtitles "${folder}".`;
}

/**
 * Runs the skill's checker on a short's CapCut project after each turn, so the result comes from HeartQuarters and not
 * only from the AI's report of it, and checks the short's subtitle files are there. Says nothing if there's no checker
 * or project to check.
 */
function checkShortProject(video: string, draft: string, done: (said: string | null) => void) {
  const script = path.join(config.skillsDir, 'HMF_Skills', 'shorts-from-longform', 'scripts', 'check_short.py');
  const project = path.join(config.capcutDraftsDir, draft);
  if (!fs.existsSync(script) || !fs.existsSync(project)) return done(null);
  const subtitles = missingShortSubtitles(video, draft);
  execFile(config.python, [script, project], { encoding: 'utf8', timeout: 60000 }, (error, stdout) => {
    const problems = stdout.split(/\r?\n/).filter((line) => line.startsWith('PROBLEM: ')).map((line) => line.slice('PROBLEM: '.length));
    if (subtitles) problems.push(subtitles);
    if (problems.length > 0) {
      return done(`HeartQuarters checked this CapCut project and found ${problems.length} problem(s). Don't trust it until they're fixed:\n- ${problems.join('\n- ')}`);
    }
    if (error) return done(`HeartQuarters couldn't check this CapCut project: ${error.message.split('\n')[0]}`);
    done('HeartQuarters checked this CapCut project: no problems in its settings. That says nothing about how it looks or sounds, so check it in CapCut.');
  });
}

/** Starts a new conversation for this video: the AI edits it following the longform-edit skill. */
export function startEdit(video: string, ai: AiId): ClaudeRun {
  requireCapCutAi(ai);
  const { longform, draft } = videoPlaces(video);
  if (running.has(video)) throw new Error('The AI is already working on this video.');
  if (!fs.existsSync(path.join(config.capcutDraftsDir, draft))) {
    throw new Error(`There's no CapCut project called "${draft}".`);
  }
  const message = firstPrompt(longform, draft);
  const run = newRun({ video, draft, prompt: message }, 'Edit this video with the longform-edit skill.', ai);
  runTurn(run, message, true, longform);
  return run;
}

/** Starts a shorts conversation: the AI proposes shorts into the plan file. Any earlier plan is kept by the caller. */
export function startShortsProposal(
  video: string,
  retentionGraph: boolean,
  ai: AiId,
  strategy: 'direct' | 'recut' = 'direct',
  analyticsFile: string | null = null,
  customPrompt?: string,
): ClaudeRun {
  const { longform, draft } = videoPlaces(video);
  const job: ClaudeJob = strategy === 'recut' ? 'shorts-recut' : 'shorts';
  if (running.has(keyOf(video, job))) throw new Error('The AI is already proposing shorts for this video.');
  const videoDir = path.dirname(longform);
  const message = customPrompt ?? (strategy === 'recut'
    ? recutShortsPrompt(videoDir, retentionGraph, analyticsFile)
    : shortsPrompt(videoDir, retentionGraph));
  const label = strategy === 'recut' ? 'Propose recut shorts for this video.' : 'Propose shorts for this video.';
  const run = newRun({ video, job, draft, prompt: message }, label, ai);
  runTurn(run, message, true, videoDir);
  return run;
}

/** Starts one short's conversation: the AI cuts its CapCut project down. The project was copied before this (shorts.ts). */
export function startShortBuild(video: string, short: ShortToBuild, ai: AiId): ClaudeRun {
  requireCapCutAi(ai);
  const { longform } = videoPlaces(video);
  const job: ClaudeJob = `short-${short.id}`;
  if (running.has(keyOf(video, job))) throw new Error('The AI is already making this short.');
  const videoDir = path.dirname(longform);
  const message = buildPrompt(videoDir, short);
  const run = newRun({ video, job, draft: short.name, prompt: message }, `Make this short: ${short.name}`, ai);
  runTurn(run, message, true, videoDir);
  return run;
}

/**
 * Sends John's note to one of the video's conversations, and the AI carries on from where it was. If he has picked the
 * other AI since, that one takes over. So does a new conversation of the same AI if the first never got started.
 */
/** `said` is what the conversation shows John, when it differs from what the AI is sent (pasted files' paths). */
export function sendNote(video: string, text: string, job: ClaudeJob, ai: AiId, said: string = text): ClaudeRun {
  const { longform } = videoPlaces(video);
  const note = text.trim();
  if (!note) throw new Error('The note is empty.');
  const shown = said.trim() || note;
  const run = getRun(video, job);
  if (!run) throw new Error("There's no conversation to reply to yet.");
  if (running.has(keyOf(video, job))) throw new Error('The AI is still working. Wait for it to finish, or stop it.');
  // A conversation can only be resumed from the folder it started in.
  const cwd = job === 'edit' ? longform : path.dirname(longform);
  const was = run.ai ?? 'claude';
  if (ai === was && run.sessionId) {
    run.messages.push({ from: 'john', text: shown, at: new Date().toISOString() });
    runTurn(run, note, false, cwd);
    return run;
  }
  const message = handoverPrompt(run, note);
  const at = new Date().toISOString();
  if (ai !== was) run.messages.push({ from: 'app', text: `${AI_NAMES[ai]} takes over from ${AI_NAMES[was]} here.`, at });
  run.messages.push({ from: 'john', text: shown, at });
  run.ai = ai;
  run.sessionId = ai === 'claude' ? randomUUID() : '';
  runTurn(run, message, true, cwd);
  return run;
}

/** The first message of a conversation John starts with a note of his own, about one piece of a video. */
export function pieceNotePrompt(videoDir: string, job: ClaudeJob, draft: string, note: string): string {
  const what =
    job === 'edit'
      ? `This conversation is about the longform of the video in "${videoDir}". Follow the longform-edit skill.`
      : `This conversation is about the short "${draft}" of the video in "${videoDir}": its folder is Shorts\\${draft}. Follow the shorts-from-longform skill.`;
  return [
    what,
    `Its CapCut project is "${draft}" in "${config.capcutDraftsDir}". Before changing anything, check how it's actually built, and only write to it with CapCut closed.`,
    `John's request:\n${note}`,
  ].join(' ');
}

/**
 * Sends a message in a piece's conversation, the longform's ("edit") or a short's, or starts one if it has none: a
 * short John made by hand has no conversation yet. `said` is what the page shows for John's side.
 */
export function askInConversation(video: string, job: ClaudeJob, draft: string, message: string, said: string, ai: AiId): ClaudeRun {
  if (getRun(video, job)) return sendNote(video, message, job, ai, said);
  const { longform } = videoPlaces(video);
  if (running.has(keyOf(video, job))) throw new Error('The AI is still working. Wait for it to finish, or stop it.');
  const run = newRun({ video, job, draft, prompt: message }, said, ai);
  runTurn(run, message, true, job === 'edit' ? longform : path.dirname(longform));
  return run;
}

/** Ends a turn, along with whatever it started. On Windows, killing only the program would leave those running. */
function stopProcess(child: ChildProcess) {
  if (process.platform === 'win32' && child.pid) {
    const res = spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    if (res.status === 0) return;
  }
  try { child.kill(); } catch { /* already exited */ }
}

/** Stops the AI mid-turn. The conversation is kept; a note carries it on. */
export function stopRun(video: string, job: ClaudeJob = 'edit'): ClaudeRun | null {
  const key = keyOf(video, job);
  const child = running.get(key);
  if (child) {
    running.delete(key);
    stopProcess(child);
    const run = load(key);
    if (run) {
      run.status = 'failed';
      run.activity = '';
      run.error = 'Stopped. Send a note to carry on.';
      save(run);
    }
  }
  return getRun(video, job);
}
