// A packaging draft's thumbnail: an image made in a conversation (substack-image.ts) is shaped for Substack and saved as
// the draft's Packaging\D01\Thumbnail\Thumbnail.png, the same way a related video's thumbnail is copied into a version
// (substack-thumbnail.ts: the original goes to Thumbnail\Source, a thumbnail it replaces to Thumbnail\Backups, and Notes.md
// gets a line). The image is made 1.91:1, so it is cut to 1200 x 630 from the middle, with no blurred background.
// A change request to the conversation puts its new image into the same draft.
import fs from 'node:fs';
import path from 'node:path';
import { makeImage, type ChangeRefs, type ImageJob, type MakeImage } from './image-ai.js';
import { versionFolder } from './packaging-version.js';
import { changeWritingImage } from './substack-image.js';
import { shapeThumbnail, useVideoThumbnail, type Shape } from './substack-thumbnail.js';
import { THUMBNAIL_FOLDER } from './thumbnail-files.js';

const THUMBNAIL_FILE = /^Thumbnail\.(png|jpe?g)$/i;

/** Makes the image (a path relative to the Writing folder) the thumbnail of packaging draft \`draft\`, backing up the one it replaces. */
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
