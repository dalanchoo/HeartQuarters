// Discuss a Substack draft's thumbnail: the same back-and-forth as a video thumbnail's (thumbnail-discussion.ts), with
// any AI, about one image conversation in a writing's Packaging\Thumbnail Drafts. The AI sees the image, the draft's
// title, subtitle, thumbnail words and idea, the post, the brief and the Substack packaging rules. It never makes images
// or changes files; when John and the AI settle on a change it writes a "### Change Request" that the page can send to
// the image AI. The messages are saved on this computer (the same store as a video's), never in Drive.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AI_NAMES, isAiId, type AiId } from './ai.js';
import type { AskAi } from './brief.js';
import { safeResolve } from './config.js';
import { askReadOnlyImage } from './expression-assessment.js';
import { decodeReference } from './image-ai.js';
import { versionFolder } from './packaging-version.js';
import { readText } from './safe-files.js';
import { POST_ACCURACY_RULE } from './substack-brief.js';
import { IMAGE_DRAFTS_FOLDER, IMAGE_RULES, writingImages } from './substack-image.js';
import { parseSubstackAnswer, substackSkillFile } from './substack-packaging.js';
import {
  IMAGES_SENT, IMAGE_NAME, MAX_IMAGES, MESSAGE_MAX, changeRequestIn, jobs, keyFor, readMessages, saveMessages, speaker, storage, withImages,
  type DiscussionJob, type DiscussionMessage,
} from './thumbnail-discussion.js';
import { draftText, readWriting, writingFolderDir } from './writing.js';

/** What the AI is told about the draft: its packaging fields. */
export interface DraftPair {
  title: string; subtitle: string; section: string; thumbnailText: string; thumbnailIdea: string;
  /** The rest of the draft's Substack.md: search and social text, post URL and tags. */
  seoTitle: string; seoDescription: string; socialTitle: string; socialDescription: string; postUrl: string; tags: string;
}

const pieceKey = (id: string) => `writing:${id}`;

/** The conversation folder (checked to be one of this writing's image drafts) and where its discussion is kept. */
function checked(id: string, conversation: string) {
  const { dir } = writingFolderDir(id);
  const drafts = path.join(dir, 'Packaging', IMAGE_DRAFTS_FOLDER);
  const folder = safeResolve('writing', conversation);
  if (path.dirname(folder).toLowerCase() !== drafts.toLowerCase()) throw new Error("That isn't one of this writing's image drafts.");
  const key = keyFor(pieceKey(id), folder);
  return { folder, key, file: path.join(storage(), `${key}.json`), images: path.join(storage(), key) };
}

/** The title, subtitle, thumbnail words and idea of the draft this conversation makes the thumbnail for (null for a conversation on its own). */
export function draftPair(id: string, conversation: string): DraftPair | null {
  const draft = writingImages(id).find((c) => c.conversation === conversation)?.draft;
  if (!draft) return null;
  try {
    const fields = parseSubstackAnswer(readText(path.join(versionFolder(id, `${id}/Packaging/${draft}`, 'writing'), 'Substack.md'), 'writing'));
    return { title: fields.Title ?? '', subtitle: fields.Subtitle ?? '', section: fields.Section ?? '', seoTitle: fields['SEO Title'] ?? '', seoDescription: fields['SEO Description'] ?? '', socialTitle: fields['Social Title'] ?? '', socialDescription: fields['Social Description'] ?? '', postUrl: fields['Post URL'] ?? '', tags: fields.Tags ?? '', thumbnailText: fields['Thumbnail Text'] ?? '', thumbnailIdea: fields['Thumbnail Idea'] ?? '' };
  } catch { return null; }
}

/** The discussion about one image conversation so far, and whether an AI is replying. */
export function readWritingDiscussion(id: string, conversation: string): { messages: DiscussionMessage[]; job: DiscussionJob | null } {
  const { file, key } = checked(id, conversation);
  return { messages: readMessages(file), job: jobs.get(key) ?? null };
}

/** One image John pasted into this discussion, checked against its messages so no other file can be asked for. */
export function writingDiscussionImage(id: string, conversation: string, name: unknown): string {
  const { file, images } = checked(id, conversation);
  if (typeof name !== 'string' || !IMAGE_NAME.test(name) || !readMessages(file).some((m) => m.images?.includes(name))) throw new Error('That image is no longer in this discussion.');
  const full = path.join(images, name);
  if (!fs.existsSync(full) || fs.lstatSync(full).isSymbolicLink()) throw new Error('That image is no longer in this discussion.');
  return full;
}

export function writingDiscussionPrompt(ai: AiId, title: string, hasImage: boolean, pair: DraftPair | null, history: DiscussionMessage[], message: string, files: { post: boolean; brief: boolean; skill: boolean; pasted: string[] }, attached: string[] = []): string {
  const thread = history.length ? history.map((m) => `[${speaker(m.from)}]\n${withImages(m)}`).join('\n\n') : '(this is the first message)';
  return [
    hasImage
      ? `You are ${AI_NAMES[ai]}, talking with John, the creator of Heart Mind Fusion, about a thumbnail draft for his Substack post "${title}". The draft image is attached and saved as draft-image in the current folder. Look at it before you answer.`
      : `You are ${AI_NAMES[ai]}, talking with John, the creator of Heart Mind Fusion, about a thumbnail draft for his Substack post "${title}". No image has been made yet for this draft.`,
    'This is a conversation, not a review: answer what John asks or says, briefly and plainly, and ask him a question when you need to know something. Disagree when you have reason to. Skip generic advice.',
    files.post ? "The post's text is in source.txt in the current folder. Read it before saying what the post does or does not say; do not invent facts." : 'The post text is not available. Do not claim to know what the post says.',
    ...(files.brief ? ['The packaging brief is in brief.md in the current folder.'] : []),
    ...(files.skill ? ['The rules for Heart Mind Fusion Substack packaging are in substack-packaging.md in the current folder.'] : []),
    ...(files.pasted.length ? [`Images John pasted into this discussion are also attached and saved in the current folder: ${files.pasted.join(', ')}. They are references he is showing you, not the draft.`] : []),
    POST_ACCURACY_RULE,
    `What a Substack thumbnail should be:\n${IMAGE_RULES.join('\n')}`,
    `The draft's packaging (title and subtitle, then the words and idea of its thumbnail):\n${JSON.stringify(pair, null, 2)}`,
    'Do not make or edit an image, use image generation, or change any file. When John asks you to, or you and he have settled on a change, end your reply with a section "### Change Request" holding a request for the image AI. Include only settled changes, and describe the resulting image, including any exact words on it. Leave out unchanged things and suggestions John has not accepted.',
    `--- CONVERSATION SO FAR ---\n${thread}`,
    `--- JOHN'S NEW MESSAGE ---\n${withImages({ text: message, images: attached })}`,
    'Reply in Markdown.',
  ].join('\n\n');
}

/** Sends John's message about the draft's thumbnail to the chosen AI. His message is saved at once; the reply when it comes. */
export function sendWritingDiscussion(id: string, conversation: string, rawAi: unknown, rawMessage: unknown, rawPasted: unknown = [], ask: AskAi = askReadOnlyImage): { job: DiscussionJob; finished: Promise<void> } {
  if (!isAiId(rawAi)) throw new Error('Choose Claude, ChatGPT, or Gemini.');
  const pasted = Array.isArray(rawPasted) ? rawPasted : [];
  if (pasted.length > MAX_IMAGES) throw new Error(`Add at most ${MAX_IMAGES} images to a message.`);
  const decoded = pasted.map(decodeReference);
  if (typeof rawMessage !== 'string' || (!rawMessage.trim() && !decoded.length)) throw new Error('Type a message first.');
  const message = rawMessage.trim() || 'Look at the image I attached.';
  if (message.length > MESSAGE_MAX) throw new Error('That message is too long.');
  const { folder, key, file, images: imageDir } = checked(id, conversation);
  if (jobs.get(key)?.state === 'working') throw new Error('An AI is already replying in this discussion.');
  const piece = readWriting(id);
  const latest = writingImages(id).find((c) => c.conversation === conversation)?.images.at(-1);
  const pair = draftPair(id, conversation);
  const history = readMessages(file);
  const messageId = randomUUID();
  const names = decoded.map((d, i) => `${messageId}-${i + 1}${d.ext}`);
  if (decoded.length) {
    fs.mkdirSync(imageDir, { recursive: true });
    decoded.forEach((d, i) => fs.writeFileSync(path.join(imageDir, names[i]), d.data, { flag: 'wx' }));
  }
  saveMessages(file, [...history, { id: messageId, from: 'john', text: message, at: new Date().toISOString(), ...(latest ? { image: latest.path } : {}), ...(names.length ? { images: names } : {}) }]);
  const sent = [...history.flatMap((m) => m.images ?? []), ...names].slice(-IMAGES_SENT);
  const job: DiscussionJob = { ai: rawAi, state: 'working' };
  jobs.set(key, job);
  const finished = (async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-substack-discussion-'));
    try {
      const attachments: string[] = [];
      let imageCopy = '';
      if (latest) {
        imageCopy = path.join(work, `draft-image${path.extname(latest.name)}`);
        fs.copyFileSync(safeResolve('writing', latest.path), imageCopy);
        attachments.push(imageCopy);
      }
      const copies: string[] = [];
      for (const name of sent) {
        const from = path.join(imageDir, name);
        if (!fs.existsSync(from) || fs.lstatSync(from).isSymbolicLink()) continue;
        fs.copyFileSync(from, path.join(work, `pasted-${name}`)); copies.push(`pasted-${name}`);
      }
      attachments.push(...copies.map((c) => path.join(work, c)));
      const draft = piece.drafts[0];
      const post = draft ? await draftText(draft.path) : '';
      if (post) fs.writeFileSync(path.join(work, 'source.txt'), post);
      const briefFile = path.join(path.dirname(path.dirname(folder)), 'Drafts', 'Brief.md');
      const brief = fs.existsSync(briefFile);
      if (brief) fs.copyFileSync(briefFile, path.join(work, 'brief.md'));
      const skillFile = substackSkillFile();
      if (skillFile) fs.copyFileSync(skillFile, path.join(work, 'substack-packaging.md'));
      const prompt = writingDiscussionPrompt(rawAi, piece.title, !!imageCopy, pair, history, message, { post: !!post, brief, skill: !!skillFile, pasted: copies }, names);
      const answer = (await ask(rawAi, prompt, work, attachments)).trim();
      if (!answer) throw new Error(`${AI_NAMES[rawAi]} returned an empty reply.`);
      const changeRequest = changeRequestIn(answer);
      saveMessages(file, [...readMessages(file), { id: randomUUID(), from: rawAi, text: answer, at: new Date().toISOString(), ...(latest ? { image: latest.path } : {}), ...(changeRequest ? { changeRequest } : {}) }]);
      jobs.delete(key);
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  })().catch((e: unknown) => { job.state = 'failed'; job.error = e instanceof Error ? e.message : String(e); });
  return { job, finished };
}
