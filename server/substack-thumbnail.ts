// Using a related video's thumbnail for a Substack writing. A writing's Packaging\Vxx\Thumbnail\Thumbnail.png is what
// Substack wants for the post's social preview: at least 1200 x 630 (1.91:1). A YouTube thumbnail is 16:9, so it is
// scaled to fill that frame and trimmed top and bottom, which is the crop the screens preview.
//   Thumbnail\Thumbnail.png        the cropped image (1200 x 630)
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
import { appendText, makeFolder, moveFile, readable, readText, writable } from './safe-files.js';
import { THUMBNAIL_FOLDER } from './thumbnail-files.js';
import { enlarge, type Enlarge } from './use-draft.js';

/** Substack's recommended social preview size. */
export const SUBSTACK_THUMBNAIL = { width: 1200, height: 630 } as const;

const THUMBNAIL_COVER = /(^|\/)Thumbnail\.(png|jpe?g)$/i;
const THUMBNAIL_FILE = /^Thumbnail\.(png|jpe?g)$/i;

export interface VideoThumbnail {
  /** The video project, e.g. "025 - Searchable Memory". */
  video: string;
  label: string;
  /** The packaging version it comes from, e.g. "V05". */
  version: string;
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
    if (newest && file) found.push({ video: link.id, label: link.label, version: newest.name, file });
  }
  return found;
}

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Crops a related video's thumbnail (`cover`: its path, as relatedVideoThumbnails lists it) to Substack's size and saves it
 * as the thumbnail of one of the writing's versions or drafts. A thumbnail already there is only replaced when the page
 * says what it looked like (`expected`), and it moves to Thumbnail\Backups first.
 */
export async function useVideoThumbnail(id: string, version: string, cover: string, expected?: { size: number; modified: number }, grow: Enlarge = enlarge, when = new Date()): Promise<{ path: string; replaced: boolean }> {
  if (expected !== undefined && !(expected && Number.isFinite(expected.size) && Number.isFinite(expected.modified))) throw new Error('Reload before replacing the thumbnail.');
  const pick = relatedVideoThumbnails(id).find((t) => t.file.path === cover);
  if (!pick) throw new Error("Choose a thumbnail from one of this writing's related videos.");
  const dir = versionFolder(id, version, 'writing');
  const source = readable(safeResolve('projects', pick.file.path));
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
    await grow(source, cropped, SUBSTACK_THUMBNAIL.width, SUBSTACK_THUMBNAIL.height);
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
  appendText(notes, `${had ? '\n' : ''}Thumbnail from ${pick.label} ${pick.version}, cropped to ${SUBSTACK_THUMBNAIL.width} × ${SUBSTACK_THUMBNAIL.height} on ${today(when)}.\n`, 'writing');
  return { path: path.relative(safeResolve('writing', ''), path.join(folder, 'Thumbnail.png')).split(path.sep).join('/'), replaced: !!old };
}
