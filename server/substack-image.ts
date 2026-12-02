// Make an image for a Substack writing: ChatGPT (through Codex) or Gemini (through Antigravity) reads the writing's
// draft and makes a picture for the post's social preview, optionally with John's face from a photo he picked. Each go is
// one AI conversation, saved as its own folder in the writing's Packaging\Thumbnail Drafts ("ChatGPT 01", "Gemini 01"...):
// its images in order (01.png, 02.png...), what was asked (Requests.md) and the conversation's id (Conversation.json), so
// a change request goes to the same conversation. The compare screen then offers these images beside a related video's
// thumbnail, and using one shapes it for Substack exactly like a video's thumbnail (substack-thumbnail.ts).
// The engine (the AIs, jobs, work folders, reference images) is shared with Make Thumbnail: see image-ai.ts.
import fs from 'node:fs';
import path from 'node:path';
import { config, safeResolve } from './config.js';
import { resolveExpressionPhoto } from './expression-photo-path.js';
import {
  CONVERSATION_FILE, REFERENCES_FOLDER, REQUESTS_FILE, imageJob, imageJobs, makeImage, nextConversationName, nextImageName,
  parseImageAi, runJob, saveReferences, workFolder, type ChangeRefs, type ImageAi, type ImageJob, type MakeImage,
} from './image-ai.js';
import type { FileRef } from './projects.js';
import { appendText, makeFolder, readText, writable, writeFile } from './safe-files.js';
import { draftText, readWriting, writingFolderDir } from './writing.js';

export const IMAGE_DRAFTS_FOLDER = 'Thumbnail Drafts';

/** What a thumbnail without John's face is told: no one may look like him or like the post's main character. */
export const NO_FACE_RULE = "John's face is not in this picture. Show the subject through a setting, objects or symbols. People may appear only as part of a scene (a group, someone seen from behind or at a distance, simple cartoon figures), never as a close-up of one person who could be taken for John or for the post's main character.";

/** Past this many characters of the post, the rest is left out: the picture only needs what the post is about. */
const TEXT_LIMIT = 8000;

const rel = (full: string) => path.relative(config.writingDir, full).split(path.sep).join('/');

function draftsFolder(id: string): string {
  const { dir } = writingFolderDir(id);
  return path.join(dir, 'Packaging', IMAGE_DRAFTS_FOLDER);
}

// ---- What the AI is asked ---------------------------------------------------------------------------------

/** The rules for a Substack picture (kept here until they move into a skill in John's Drive). */
export const IMAGE_RULES = [
  '- Format: landscape 1.91:1 (1200 × 630 or larger), PNG. Substack shows the picture in two crops, 1.91:1 and 3:2, and some previews are even cut square, so keep everything important, words included, in the middle of the frame and let the edges be background that can be cut.',
  '- It is seen small, in an inbox or a feed, next to the post title. It must be recognizable at that size: one clear subject, uncluttered, strong contrast.',
  '- Words are welcome when they are the point, such as a line of dialogue in a speech bubble that shows the idea at a glance. Keep them short (a few words each), large and in the middle of the frame. Never repeat the post title, which is shown beside the picture.',
  '- One supporting visual that shows what the post is really about, such as a recognizable setting, a prop or a simple symbol. Do not add anything that makes a claim the post does not make.',
  '- Warm, honest and calm, in keeping with Heart Mind Fusion. No clickbait, no shock faces, no hype, no logos.',
];

export function firstImageRequest(title: string, text: string, hasPhoto: boolean, out: string): string {
  return [
    'Make the image for a Heart Mind Fusion Substack post, to be used as its social preview. Use your built-in image generation tool to make the image (not code).',
    ...(hasPhoto
      ? ["THE IDENTITY REFERENCE: the attached photo is the creator, John. Keep his exact face: grey hair, goatee, face shape, skin texture, age. Don't beautify, smooth or make him younger. Keep his expression from the photo and place him in the picture."]
      : [NO_FACE_RULE]),
    `THE POST: "${title}". Its text:\n${text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}\n[The rest of the post is left out.]` : text}`,
    `THE PICTURE:\n${IMAGE_RULES.join('\n')}`,
    `Save the image in the current folder as ${out}, at the size your tool makes it (don't enlarge it with code; HeartQuarters does that later), and reply with its full path.`,
  ].join('\n\n');
}

/**
 * The first request when the picture is made as part of a packaging option: the title and the thumbnail text and idea
 * the text AI wrote for it are the brief, so the picture and the title work as a pair.
 */
export function packagingImageRequest(fields: { Title: string; 'Thumbnail Text': string; 'Thumbnail Idea': string }, text: string, hasPhoto: boolean, out: string): string {
  const words = fields['Thumbnail Text'].trim();
  return [
    'Make the thumbnail for a Heart Mind Fusion Substack post, to be used as its social preview. Use your built-in image generation tool to make the image (not code).',
    ...(hasPhoto
      ? ["THE IDENTITY REFERENCE: the attached photo is the creator, John. Keep his exact face: grey hair, goatee, face shape, skin texture, age. Don't beautify, smooth or make him younger. Keep his expression from the photo and place him in the picture."]
      : [NO_FACE_RULE]),
    [
      'THE BRIEF (the picture and the title are a pair):',
      `- The post's title, shown beside the picture: "${fields.Title}"`,
      words ? `- Words on the picture, exactly: ${words}` : '- No words on the picture.',
      `- The picture: ${fields['Thumbnail Idea'].trim() || 'one clear scene or symbol that shows what the title refers to.'}`,
      '- The picture must show what the title and the words refer to, as the post describes it. Do not add anything that makes a claim the post does not make.',
    ].join('\n'),
    `THE POST, for context (its text):\n${text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}\n[The rest of the post is left out.]` : text}`,
    `THE PICTURE:\n${IMAGE_RULES.join('\n')}`,
    `Save the image in the current folder as ${out}, at the size your tool makes it (don't enlarge it with code; HeartQuarters does that later), and reply with its full path.`,
  ].join('\n\n');
}

export function imageChangeRequest(text: string, out: string, refs: string[] = []): string {
  return [
    `Change request from John for the image you made last in this conversation: ${text.trim()}`,
    ...(refs.length
      ? [`John added ${refs.length === 1 ? 'a reference image' : `${refs.length} reference images`} to show what he means (attached, and saved at: ${refs.join('; ')}). Use ${refs.length === 1 ? 'it' : 'them'} only as a reference for what he describes; it doesn't replace his face.`]
      : []),
    "Keep everything else the same, especially his face and likeness if he is in it, unless he asks otherwise. Use your image tool to edit the image (not code).",
    `Save the result at the size the tool makes, without enlarging it with code, in the current folder as ${out}, and reply with its full path.`,
  ].join('\n\n');
}

// ---- Conversations -----------------------------------------------------------------------------------------

/** Conversation.json. `draft`: the packaging draft (D01...) whose thumbnail this conversation makes. */
interface ImageConversation { ai: ImageAi; session: string; photo: string; draft?: string }

/** What an image's maker is told once the image is saved in the conversation: its path (relative to the Writing folder) and its draft. */
export interface MadeImage { image: string; draft?: string }
type OnImage = (made: MadeImage) => Promise<void> | void;
/** Builds the first request for the AI: the post's title and text, whether John's face is sent, and the file to save. */
export type ImageRequest = (title: string, text: string, hasPhoto: boolean, out: string) => string;

function readImageConversation(folder: string): ImageConversation | null {
  try {
    const info = JSON.parse(readText(path.join(folder, CONVERSATION_FILE), 'writing')) as ImageConversation;
    return info.ai === 'codex' || info.ai === 'gemini' ? info : null;
  } catch {
    return null;
  }
}

function saveImageConversation(folder: string, info: ImageConversation): void {
  const file = path.join(folder, CONVERSATION_FILE);
  fs.rmSync(writable(file, 'writing'), { force: true });
  writeFile(file, JSON.stringify(info, null, 2) + '\n', undefined, 'writing');
}

function fileRef(full: string): FileRef {
  const stat = fs.statSync(full);
  return { name: path.basename(full), path: rel(full), size: stat.size, modified: Math.round(stat.mtimeMs) } as FileRef;
}

export interface WritingImageDraft {
  /** The conversation folder, relative to the Writing folder. */
  conversation: string;
  name: string;
  ai: ImageAi | null;
  photo: string;
  /** The packaging draft (D01...) whose thumbnail it makes, or '' for a conversation started on its own. */
  draft: string;
  /** Its images, oldest first. */
  images: FileRef[];
  job: ImageJob | null;
}

/** The writing's generated image conversations, oldest first, and the job each one is running, if any. */
export function writingImages(id: string): WritingImageDraft[] {
  const drafts = draftsFolder(id);
  if (!fs.existsSync(drafts)) return [];
  return fs.readdirSync(drafts, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.isSymbolicLink())
    .map((e) => {
      const folder = path.join(drafts, e.name);
      const info = readImageConversation(folder);
      const images = fs.readdirSync(folder, { withFileTypes: true })
        .filter((f) => f.isFile() && /^\d+\.(png|jpe?g|webp)$/i.test(f.name))
        .map((f) => fileRef(path.join(folder, f.name)))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      return { conversation: rel(folder), name: e.name, ai: info?.ai ?? null, photo: info?.photo ?? '', draft: info?.draft ?? '', images, job: imageJob(rel(folder)) ?? null };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** The image jobs of one writing. */
export function writingImageJobs(id: string): ImageJob[] {
  return imageJobs(rel(draftsFolder(id)) + '/');
}

/**
 * Make Image: a new conversation with `ai` from the writing's newest Word draft, with John's face from `photo` (an
 * expressions-library photo, or none). Saved in the background; `finished` settles when it is done.
 */
export function startWritingImage(id: string, ai: unknown, photoPath: unknown = '', make: MakeImage = makeImage, options: { draft?: string; request?: ImageRequest; onImage?: OnImage } = {}): { job: ImageJob; finished: Promise<void> } {
  const imageAi = parseImageAi(ai);
  const photoName = typeof photoPath === 'string' ? photoPath : '';
  const photo = photoName ? resolveExpressionPhoto(photoName) : undefined;
  if (photo && !fs.existsSync(photo)) throw new Error(`The photo ${photoName} isn't in the expressions library any more.`);
  const piece = readWriting(id);
  const draft = piece.drafts[0];
  if (!draft) throw new Error('This writing has no Word draft to read.');

  const name = nextConversationName(draftsFolder(id), imageAi);
  const folder = makeFolder(path.join(draftsFolder(id), name), 'writing'); // made now, so a second click gets the next number
  const key = rel(folder);
  saveImageConversation(folder, { ai: imageAi, session: '', photo: photoName, ...(options.draft ? { draft: options.draft } : {}) });
  return runJob(key, imageAi, async () => {
    const work = workFolder(name);
    try {
      const text = await draftText(draft.path);
      if (!text) throw new Error('The draft is empty. Write the post first.');
      const prompt = (options.request ?? firstImageRequest)(piece.title, text, !!photo, '01.png');
      writeFile(path.join(folder, REQUESTS_FILE), `# ${name}\n\nPost: ${piece.title}\n\nPhoto: ${photoName || 'none'}\n\n## 01\n\n${prompt}\n`, undefined, 'writing');
      const answer = await make(imageAi, prompt, work, '01.png', photo ? { photo } : {});
      fs.copyFileSync(answer.image, writable(path.join(folder, '01.png'), 'writing'), fs.constants.COPYFILE_EXCL);
      saveImageConversation(folder, { ai: imageAi, session: answer.session, photo: photoName, ...(options.draft ? { draft: options.draft } : {}) });
      await options.onImage?.({ image: rel(path.join(folder, '01.png')), draft: options.draft });
    } finally {
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore busy temp cleanup */ }
    }
  });
}

/** A change request: the same conversation edits its last image, saved as the next number. */
export function changeWritingImage(id: string, conversation: string, text: unknown, make: MakeImage = makeImage, refs: ChangeRefs = {}, onImage?: OnImage): { job: ImageJob; finished: Promise<void> } {
  const request = String(text ?? '').trim();
  if (!request) throw new Error('Say what to change.');
  const drafts = draftsFolder(id);
  const folder = safeResolve('writing', conversation);
  if (path.dirname(folder).toLowerCase() !== drafts.toLowerCase()) throw new Error("That isn't one of this writing's image drafts.");
  const key = rel(folder);
  if (imageJob(key)?.state === 'working') throw new Error('The AI is still working on this one.');
  const info = readImageConversation(folder);
  if (!info) throw new Error("This draft wasn't made by Make Image, so there's no conversation to continue. Make a new one.");
  if (!info.session) throw new Error('The AI gave no conversation to continue. Make a new one.');
  const out = nextImageName(folder);
  const number = out.replace(/\.\w+$/, '');
  const saved = saveReferences(drafts, folder, number, refs, 'writing');
  const prompt = imageChangeRequest(request, out, saved);
  return runJob(key, info.ai, async () => {
    const work = workFolder(path.basename(folder));
    try {
      const answer = await make(info.ai, prompt, work, out, { session: info.session, refs: saved });
      fs.copyFileSync(answer.image, writable(path.join(folder, out), 'writing'), fs.constants.COPYFILE_EXCL);
      const refNote = saved.length ? `\n\nReference images: ${saved.map((f) => `${REFERENCES_FOLDER}/${path.basename(f)}`).join(', ')}` : '';
      appendText(path.join(folder, REQUESTS_FILE), `\n## ${number} (change request from John)\n\n${request}${refNote}\n`, 'writing');
      await onImage?.({ image: rel(path.join(folder, out)), draft: info.draft });
    } finally {
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore busy temp cleanup */ }
    }
  });
}

