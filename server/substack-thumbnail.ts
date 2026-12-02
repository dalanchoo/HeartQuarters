// Using a related video's thumbnail for a Substack writing. A writing's Packaging\Vxx\Thumbnail\Thumbnail.png is what
// Substack wants for the post's social preview: at least 1200 x 630 (1.91:1). Substack shows one image in two shapes:
// 1.91:1 (post list, social previews) and 3:2 (public archive). A YouTube thumbnail is 16:9, so there are two ways in:
//   crop  a 1.91:1 area of it, 1200 x 630, that John slides up or down over the original (like an account photo)
//   fit   the whole thumbnail, 1200 wide, centred
// Either is centred on a 1200 x 800 (3:2) canvas whose top and bottom are a blurred copy of the thumbnail, so nothing
// is cut in the archive and the post list shows the sharp part. (A crop can instead be saved alone, 1200 x 630.)
//   Thumbnail\Thumbnail.png        the resulting image
//   Thumbnail\Source\              the video's full-size thumbnail it came from
//   Thumbnail\Backups\             a thumbnail that was there before ("Replaced ..."): nothing is deleted
//   Notes.md                       a line saying where it came from
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { safeResolve } from './config.js';
import { versionFolder } from './packaging-version.js';
import { NOTES_FILE, readProject, type FileRef } from './projects.js';
import { readRelatedProjects } from './related-projects.js';
import { writingImages } from './substack-image.js';
import { appendText, makeFolder, moveFile, readable, readText, writable } from './safe-files.js';
import { THUMBNAIL_FOLDER } from './thumbnail-files.js';
import { run } from './use-draft.js';

/** Substack's recommended social preview size, and the 3:2 canvas a whole thumbnail is fitted onto. */
export const SUBSTACK_THUMBNAIL = { width: 1200, height: 630 } as const;
export const SUBSTACK_FIT = { width: 1200, height: 800 } as const;

export type ThumbnailMode = 'crop' | 'fit';

export function parseMode(value: unknown): ThumbnailMode {
  if (value === undefined || value === 'crop') return 'crop';
  if (value === 'fit') return 'fit';
  throw new Error('Choose Crop to 1.91:1 or Fit Whole Image.');
}

/** How far a crop's picture can be dragged up or down, as a share of the saved image's height. (It can only move as far as its spare picture allows, a few percent.) */
export const MAX_OFFSET = 0.1;

/** The drag John did in a crop: how far the picture moved down (positive) or up (negative), as a share of the image's height. A fit is never dragged: its picture stays centred. */
export function parseOffset(value: unknown): number {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('The picture position must be a number.');
  return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, value));
}

/**
 * Makes `out` from `source`: the sharp part (the whole picture for a fit; for a crop, the 1.91:1 area moved `offset` up or
 * down, see parseOffset) centred on a blurred background. A crop with `blur` false is saved alone. Tests pass a fake.
 */
export type Shape = (source: string, out: string, mode: ThumbnailMode, offset: number, blur: boolean) => Promise<void>;

/** The real shaping, with ffmpeg. */
export const shapeThumbnail: Shape = async (source, out, mode, offset, blur) => {
  const { width: cw, height: ch } = SUBSTACK_FIT;
  const { width: fw, height: fh } = SUBSTACK_THUMBNAIL;
  const dy = Math.round(offset * fh);
  // The sharp part: scaled to fill the 1.91:1 frame and cut out of it (centred sideways, moved up or down within the
  // spare height), or the whole picture scaled to fit the canvas.
  const sharp = mode === 'crop'
    ? `scale=${fw}:${fh}:force_original_aspect_ratio=increase:flags=lanczos,crop=${fw}:${fh}:'(iw-ow)/2':'min(max((ih-oh)/2-(${dy}),0),ih-oh)'`
    : `scale=${cw}:${ch}:force_original_aspect_ratio=decrease:flags=lanczos`;
  if (mode === 'crop' && !blur) {
    await run('ffmpeg', ['-v', 'error', '-y', '-i', source, '-vf', sharp, '-frames:v', '1', out]);
    return;
  }
  await run('ffmpeg', ['-v', 'error', '-y', '-i', source, '-filter_complex',
    `[0:v]split=2[a][b];[b]scale=${cw}:${ch}:force_original_aspect_ratio=increase:flags=lanczos,crop=${cw}:${ch},gblur=sigma=30[bg];[a]${sharp}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`,
    '-frames:v', '1', out]);
};

const THUMBNAIL_COVER = /(^|\/)Thumbnail\.(png|jpe?g)$/i;
const THUMBNAIL_FILE = /^Thumbnail\.(png|jpe?g)$/i;

/** A picture that can become a writing's thumbnail: a related video's thumbnail, or an image made for the writing. */
export interface VideoThumbnail {
  /** The video project, e.g. "025 - Searchable Memory". Empty for an image made for the writing. */
  video: string;
  label: string;
  /** The packaging version it comes from, e.g. "V05", or the image, e.g. "Image 02". */
  version: string;
  /** Where file.path is relative to: the Video Projects folder, or (for a made image) the Writing folder. */
  root: 'projects' | 'writing';
  file: FileRef;
}

/** Each related video's newest version that has a thumbnail, with that thumbnail. Videos that can't be read are left out. */
export function relatedVideoThumbnails(id: string): VideoThumbnail[] {
  const found: VideoThumbnail[] = [];
  for (const link of readRelatedProjects('writing', id).linked) {
    let longform;
    try {
      longform = readProject(link.id).videos.flatMap((v) => v.pieces).find((p) => p.kind === 'longform');
    } catch {
      continue;
    }
    const newest = longform?.versions.filter((v) => /^V\d+/i.test(v.name)).findLast((v) => v.covers.some((c) => THUMBNAIL_COVER.test(c.name)));
    const file = newest?.covers.find((c) => THUMBNAIL_COVER.test(c.name));
    if (newest && file) found.push({ video: link.id, label: link.label, version: newest.name, root: 'projects', file });
  }
  return found;
}

/** The images made for the writing (see substack-image.ts), each conversation's images. */
export function generatedThumbnails(id: string): VideoThumbnail[] {
  return writingImages(id).flatMap((draft) => draft.images.map((file): VideoThumbnail => ({
    video: '',
    label: `Generated ${draft.name}`,
    version: `Image ${path.basename(file.name, path.extname(file.name))}`,
    root: 'writing',
    file,
  })));
}

/** Everything that can become this writing's thumbnail: its related videos' thumbnails first, then the images made for it. */
export function thumbnailSources(id: string): VideoThumbnail[] {
  return [...relatedVideoThumbnails(id), ...generatedThumbnails(id)];
}

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Shapes a related video's thumbnail (`cover`: its path, as relatedVideoThumbnails lists it) for Substack, cropped or
 * fitted (`mode`), and saves it as the thumbnail of one of the writing's versions or drafts. A thumbnail already there is only replaced when the page
 * says what it looked like (`expected`), and it moves to Thumbnail\Backups first.
 */
export async function useVideoThumbnail(id: string, version: string, cover: string, expected?: { size: number; modified: number }, mode: ThumbnailMode = 'crop', offset = 0, blur = true, shape: Shape = shapeThumbnail, when = new Date()): Promise<{ path: string; replaced: boolean }> {
  if (expected !== undefined && !(expected && Number.isFinite(expected.size) && Number.isFinite(expected.modified))) throw new Error('Reload before replacing the thumbnail.');
  const moved = mode === 'crop' ? parseOffset(offset) : 0; // a fit stays centred
  const pick = thumbnailSources(id).find((t) => t.file.path === cover);
  if (!pick) throw new Error("Choose a thumbnail from one of this writing's related videos, or an image made for it.");
  const dir = versionFolder(id, version, 'writing');
  const source = readable(safeResolve(pick.root, pick.file.path), pick.root);
  const folder = makeFolder(path.join(dir, THUMBNAIL_FOLDER), 'writing');
  if (fs.lstatSync(folder).isSymbolicLink()) throw new Error('The Thumbnail folder must be a real folder, not a shortcut.');

  const existing = fs.readdirSync(folder).filter((n) => THUMBNAIL_FILE.test(n));
  if (existing.length > 1) throw new Error('This version has more than one thumbnail; nothing was replaced.');
  const old = existing[0] ? path.join(folder, existing[0]) : null;
  if (old) {
    if (!expected) throw new Error(`This version already has ${existing[0]}. Replace it from the screen, or make a new version; nothing was replaced.`);
    const stat = fs.lstatSync(old);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== expected.size || Math.round(stat.mtimeMs) !== expected.modified) {
      throw new Error("This version's thumbnail changed. Reload before replacing it; nothing was replaced.");
    }
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-substack-thumb-'));
  try {
    const cropped = path.join(work, 'Thumbnail.png');
    await shape(source, cropped, mode, moved, blur);
    if (!fs.existsSync(cropped)) throw new Error("The thumbnail couldn't be resized.");
    const dest = writable(path.join(folder, 'Thumbnail.png'), 'writing');

    let backup: string | null = null;
    if (old) {
      const backups = makeFolder(path.join(folder, 'Backups'), 'writing');
      backup = path.join(backups, `Replaced ${crypto.randomUUID()} - ${path.basename(old)}`);
      moveFile(old, backup, 'writing');
    }
    try {
      fs.copyFileSync(cropped, dest, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (old && backup) moveFile(backup, old, 'writing'); // put the old one back
      throw error;
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }

  // The full-size original, for the record, and a line in the version's notes.
  const sourceFolder = makeFolder(path.join(folder, 'Source'), 'writing');
  const original = path.join(sourceFolder, `${(pick.label.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim() || 'Video')} ${pick.version}${path.extname(source).toLowerCase()}`);
  if (!fs.existsSync(writable(original, 'writing'))) fs.copyFileSync(source, writable(original, 'writing'), fs.constants.COPYFILE_EXCL);
  const notes = path.join(dir, NOTES_FILE);
  const had = fs.existsSync(writable(notes, 'writing')) && readText(notes, 'writing').trim() !== '';
  const canvas = `a blurred ${SUBSTACK_FIT.width} × ${SUBSTACK_FIT.height} background`;
  const how = mode === 'fit'
    ? `whole picture centred on ${canvas}`
    : blur
      ? `selected ${SUBSTACK_THUMBNAIL.width} × ${SUBSTACK_THUMBNAIL.height} area centred on ${canvas}`
      : `cropped to ${SUBSTACK_THUMBNAIL.width} × ${SUBSTACK_THUMBNAIL.height}`;
  const percent = Math.round(Math.abs(moved) * 100);
  const where = percent > 0 ? `, moved ${moved > 0 ? 'down' : 'up'} ${percent}%` : '';
  appendText(notes, `${had ? '\n' : ''}Thumbnail from ${pick.label} ${pick.version}, ${how}${where} on ${today(when)}.\n`, 'writing');
  return { path: path.relative(safeResolve('writing', ''), path.join(folder, 'Thumbnail.png')).split(path.sep).join('/'), replaced: !!old };
}
