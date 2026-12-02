// Using a related video's assets in a Substack writing. Nothing is copied unless John asks: a still frame (a PNG made
// with ffmpeg from the moment he paused on) or one clip goes into the writing's own Media folder. The video project is
// only read; the B-Roll stays where it is.
import fs from 'node:fs';
import path from 'node:path';
import { safeResolve } from './config.js';
import { readProject } from './projects.js';
import { readRelatedProjects } from './related-projects.js';
import { makeFolder, readable, writable } from './safe-files.js';
import { run } from './use-draft.js';
import { writingFolderDir } from './writing.js';

export const MEDIA_FOLDER = 'Media';
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv']);

export interface RelatedPiece { video: string; label: string; piece: string; name: string; kind: string }

/** The longforms and shorts of the videos a writing is linked to, for choosing whose assets to look at. */
export function relatedPieces(id: string): RelatedPiece[] {
  writingFolderDir(id);
  const found: RelatedPiece[] = [];
  for (const link of readRelatedProjects('writing', id).linked) {
    let pieces;
    try { pieces = readProject(link.id).videos.flatMap((v) => v.pieces); } catch { continue; }
    for (const p of pieces.filter((x) => x.kind !== 'reel')) found.push({ video: link.id, label: link.label, piece: p.path, name: p.name, kind: p.kind });
  }
  return found;
}

/** A video file of the Video Projects folder, checked: it exists, is a video and is not a shortcut. */
function sourceVideo(file: unknown): { full: string; name: string } {
  if (typeof file !== 'string' || !file) throw new Error('Choose a video.');
  const full = readable(safeResolve('projects', file));
  if (!VIDEO_EXTS.has(path.extname(full).toLowerCase()) || !fs.statSync(full).isFile()) throw new Error('That is not a video file.');
  return { full, name: path.basename(full, path.extname(full)) };
}

/** A free name in `folder`: "name.ext", else "name 2.ext" and so on, so nothing is ever replaced. */
function freeName(folder: string, name: string, ext: string): string {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? `${name}${ext}` : `${name} ${n}${ext}`;
    if (!fs.existsSync(path.join(folder, candidate))) return candidate;
  }
}

const stamp = (seconds: number) => {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}-${String(total % 60).padStart(2, '0')}`;
};

/** Saves the frame of `file` (a path in Video Projects) at `seconds` as a PNG in the writing's Media folder. Returns its name and path. */
export async function saveStill(id: string, file: unknown, seconds: unknown): Promise<{ name: string; path: string }> {
  const { dir } = writingFolderDir(id);
  const source = sourceVideo(file);
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > 86400) throw new Error('Pause the video where you want the still.');
  const folder = makeFolder(path.join(dir, MEDIA_FOLDER), 'writing');
  const name = freeName(folder, `${source.name} ${stamp(seconds)}`, '.png');
  await run('ffmpeg', ['-v', 'error', '-ss', String(seconds), '-i', source.full, '-frames:v', '1', writable(path.join(folder, name), 'writing')]);
  if (!fs.existsSync(path.join(folder, name))) throw new Error('That moment is past the end of the video.');
  return { name, path: `${MEDIA_FOLDER}/${name}` };
}

/** Copies the video file `file` into the writing's Media folder, never over a file that is there. Returns its name and path. */
export function copyClip(id: string, file: unknown): { name: string; path: string } {
  const { dir } = writingFolderDir(id);
  const source = sourceVideo(file);
  const folder = makeFolder(path.join(dir, MEDIA_FOLDER), 'writing');
  const ext = path.extname(source.full);
  const name = freeName(folder, source.name, ext);
  fs.copyFileSync(source.full, writable(path.join(folder, name), 'writing'), fs.constants.COPYFILE_EXCL);
  return { name, path: `${MEDIA_FOLDER}/${name}` };
}
