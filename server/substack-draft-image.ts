// A packaging draft's thumbnail: an image made in a conversation (substack-image.ts) is shaped for Substack and saved as
// the draft's Packaging\D01\Thumbnail\Thumbnail.png, the same way a related video's thumbnail is copied into a version
// (substack-thumbnail.ts: the original goes to Thumbnail\Source, a thumbnail it replaces to Thumbnail\Backups, and Notes.md
// gets a line). The image is made 1.91:1, so it is cut to 1200 x 630 from the middle, with no blurred background.
// A change request to the conversation puts its new image into the same draft.
import fs from 'node:fs';
import path from 'node:path';
import { makeImage, type ChangeRefs, type ImageJob, type MakeImage } from './image-ai.js';
import { versionFolder } from './packaging-version.js';
import { changeWritingImage, packagingImageRequest, startWritingImage, writingImages } from './substack-image.js';
import { parseSubstackAnswer } from './substack-packaging.js';
import { readText } from './safe-files.js';
import { parseAi } from './ai.js';
import { shapeThumbnail, useVideoThumbnail, type Shape } from './substack-thumbnail.js';
import { THUMBNAIL_FOLDER } from './thumbnail-files.js';

const THUMBNAIL_FILE = /^Thumbnail\.(png|jpe?g)$/i;

/** Makes the image (a path relative to the Writing folder) the thumbnail of packaging draft `draft`, backing up the one it replaces. */
export async function installDraftThumbnail(id: string, draft: string, image: string, shape: Shape = shapeThumbnail, when = new Date()): Promise<void> {
  const version = `${id}/Packaging/${draft}`;
  const folder = path.join(versionFolder(id, version, 'writing'), THUMBNAIL_FOLDER);
  const existing = fs.existsSync(folder) ? fs.readdirSync(folder).find((n) => THUMBNAIL_FILE.test(n)) : undefined;
  const stat = existing ? fs.statSync(path.join(folder, existing)) : null;
  const expected = stat ? { size: stat.size, modified: Math.round(stat.mtimeMs) } : undefined;
  await useVideoThumbnail(id, version, image, expected, 'crop', 0, false, shape, when);
}

/** A change request to the conversation that made a draft's thumbnail: its new image replaces the draft's thumbnail. */
export function changeDraftImage(id: string, conversation: string, text: unknown, make: MakeImage = makeImage, refs: ChangeRefs = {}, shape: Shape = shapeThumbnail): { job: ImageJob; finished: Promise<void> } {
  return changeWritingImage(id, conversation, text, make, refs, async ({ image, draft }) => {
    if (draft) await installDraftThumbnail(id, draft, image, shape);
  });
}

/**
 * Makes a thumbnail for a packaging draft that has none (its image never arrived: the AI failed, or the engine was
 * restarted while it worked), from the title, thumbnail text and idea saved in the draft's Substack.md. It is a new
 * conversation. `photo` is John's face; left out, it is the face the draft's last conversation used.
 */
export function makeDraftThumbnail(id: string, draft: string, ai: unknown, photo?: unknown, make: MakeImage = makeImage, shape: Shape = shapeThumbnail): { job: ImageJob; finished: Promise<void> } {
  const imageAi = parseAi(ai);
  if (imageAi !== 'codex' && imageAi !== 'gemini') throw new Error('Choose ChatGPT or Gemini to make the thumbnail.');
  const folder = versionFolder(id, `${id}/Packaging/${draft}`, 'writing');
  const fields = parseSubstackAnswer(readText(path.join(folder, 'Substack.md'), 'writing'));
  if (!fields.Title) throw new Error(`${draft} has no title to make a thumbnail for.`);
  const before = writingImages(id).filter((d) => d.draft === draft);
  if (before.some((d) => d.job?.state === 'working')) throw new Error('A thumbnail is already being made for this draft.');
  const face = typeof photo === 'string' ? photo : before.at(-1)?.photo ?? '';
  const brief = { Title: fields.Title, 'Thumbnail Text': fields['Thumbnail Text'] ?? '', 'Thumbnail Idea': fields['Thumbnail Idea'] ?? '' };
  return startWritingImage(id, imageAi, face, make, {
    draft,
    request: (_title, text, hasPhoto, out) => packagingImageRequest(brief, text, hasPhoto, out),
    onImage: ({ image }) => installDraftThumbnail(id, draft, image, shape),
  });
}
