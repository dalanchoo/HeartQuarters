// Moves older writings from `Substack Metadata` into `Packaging\V01`, the layout videos use (see ARCHITECTURE.md):
//
//   Substack Metadata\Preview.png        → Packaging\V01\Thumbnail\Thumbnail.png
//   Substack Metadata\Preview Raw.png    → Packaging\V01\Thumbnail\Source\Preview Raw.png
//   Substack Metadata\Video.mp4          → Video\Video.mp4
//
// and adds a blank Substack.md and a Notes.md saying where the files came from. Nothing is ever replaced or deleted;
// only the emptied Substack Metadata folders are removed. Run it from scripts/migrate-writing-packaging.ts.
import fs from 'node:fs';
import path from 'node:path';
import { config, safeResolve } from './config.js';
import { NOTES_FILE } from './projects.js';
import { makeFolder, moveFile, writable, writeFile } from './safe-files.js';
import { IMAGE_EXTS, SECTIONS, STAGING_PREFIX, SUBSTACK_FILE, VIDEO_EXTS, substackTemplate } from './writing.js';

export interface WritingMigration {
  /** e.g. "My Reflections/Hulks All The Way Down" */
  id: string;
  /** move: ready to move. choose: John picks the thumbnail with --choose. skip: nothing to do, or unsafe. */
  status: 'move' | 'choose' | 'skip';
  reason?: string;
  /** The image that becomes the thumbnail, inside Substack Metadata. */
  thumbnail?: string;
  /** The images to choose from, when status is "choose". */
  candidates?: string[];
  /** Each move, relative to the writing's folder. */
  moves: { from: string; to: string }[];
}

const METADATA = 'Substack Metadata';
const FINISHED = /^(?:preview|thumbnail)\.(?:png|jpe?g|webp)$/i;
const V01 = path.join('Packaging', 'V01');

function folders(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
}

/** Every file below `dir`, as paths relative to it with forward slashes. Refuses shortcuts and junctions. */
function filesBelow(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) throw new Error(`"${path.relative(base, full)}" is a shortcut or junction.`);
    if (e.isDirectory()) return filesBelow(full, base);
    return e.isFile() ? [path.relative(base, full).split(path.sep).join('/')] : [];
  });
}

const ext = (f: string) => path.extname(f).toLowerCase();
const inSource = (f: string) => f.split('/').slice(0, -1).some((p) => p.toLowerCase() === 'source');

/** What would happen to each writing. `choices` maps a writing's id to the Substack Metadata image to use. */
export function planWritingMigration(choices: Record<string, string> = {}): WritingMigration[] {
  const plans: WritingMigration[] = [];
  for (const section of SECTIONS) {
    const sectionDir = path.join(config.writingDir, section);
    if (!fs.existsSync(sectionDir)) continue;
    for (const folder of folders(sectionDir)) {
      if (folder.startsWith('@') || folder.startsWith(STAGING_PREFIX)) continue;
      plans.push(planOne(`${section}/${folder}`, choices[`${section}/${folder}`]));
    }
  }
  return plans;
}

function planOne(id: string, choice: string | undefined): WritingMigration {
  const dir = safeResolve('writing', id);
  const skip = (reason: string): WritingMigration => ({ id, status: 'skip', reason, moves: [] });
  const metadataName = folders(dir).find((f) => f.toLowerCase() === METADATA.toLowerCase());
  if (!metadataName) return skip(`No ${METADATA} folder.`);
  const packaging = path.join(dir, 'Packaging');
  if (fs.existsSync(packaging) && folders(packaging).some((f) => /^V\d+$/i.test(f))) return skip('Already has Packaging.');

  let files: string[];
  try {
    files = filesBelow(path.join(dir, metadataName));
  } catch (e) {
    return skip(e instanceof Error ? e.message : String(e));
  }
  if (files.length === 0) return skip(`${METADATA} is empty.`);
  const images = files.filter((f) => IMAGE_EXTS.has(ext(f)) && !inSource(f));

  let thumbnail: string | undefined;
  if (choice !== undefined) {
    if (!images.includes(choice)) return { ...skip(`--choose "${choice}" isn't one of its images.`), candidates: images };
    thumbnail = choice;
  } else if (images.length === 1) {
    thumbnail = images[0];
  } else {
    const finished = images.filter((f) => FINISHED.test(f.split('/').pop()!));
    if (finished.length === 1) thumbnail = finished[0];
  }
  if (!thumbnail) {
    return { id, status: 'choose', reason: 'Choose which image is the thumbnail.', candidates: images, moves: [] };
  }

  const thumbExt = ext(thumbnail) === '.jpeg' ? '.jpg' : ext(thumbnail);
  const moves = files.map((f) => {
    const from = path.join(metadataName, ...f.split('/'));
    if (f === thumbnail) return { from, to: path.join(V01, 'Thumbnail', `Thumbnail${thumbExt}`) };
    if (VIDEO_EXTS.has(ext(f))) return { from, to: path.join('Video', path.basename(f)) };
    return { from, to: path.join(V01, 'Thumbnail', 'Source', path.basename(f)) };
  });
  const targets = moves.map((m) => m.to.toLowerCase());
  if (new Set(targets).size !== targets.length) return skip('Two files would end up with the same name. Move this one by hand.');
  const slash = (p: string) => p.split(path.sep).join('/');
  const taken = moves.find((m) => fs.existsSync(path.join(dir, m.to)));
  if (taken) return skip(`${slash(taken.to)} already exists.`);
  return { id, status: 'move', thumbnail, moves: moves.map((m) => ({ from: slash(m.from), to: slash(m.to) })) };
}

/** Does the "move" plans, then removes the Substack Metadata folders they emptied. Returns the plans it worked from. */
export function applyWritingMigration(choices: Record<string, string> = {}, today = new Date()): WritingMigration[] {
  const plans = planWritingMigration(choices);
  const day = today.toLocaleDateString('en-CA'); // YYYY-MM-DD
  for (const plan of plans.filter((p) => p.status === 'move')) {
    const dir = writable(safeResolve('writing', plan.id), 'writing');
    const v01 = makeFolder(path.join(dir, V01), 'writing');
    writeFile(path.join(v01, SUBSTACK_FILE), substackTemplate(), { flag: 'wx' }, 'writing');
    writeFile(path.join(v01, NOTES_FILE), `Moved from ${METADATA} on ${day}. The thumbnail was ${plan.thumbnail}.\n`, { flag: 'wx' }, 'writing');
    for (const { from, to } of plan.moves) {
      const target = path.join(dir, to);
      makeFolder(path.dirname(target), 'writing');
      if (fs.existsSync(target)) throw new Error(`${plan.id}: ${to} appeared while moving. Stopped; nothing was replaced.`);
      moveFile(path.join(dir, from), target, 'writing');
    }
    removeEmptyFolders(path.join(dir, plan.moves[0].from.split('/')[0]));
  }
  return plans;
}

/** Removes `dir` and the folders inside it, but only those left with nothing in them. */
function removeEmptyFolders(dir: string): void {
  const target = writable(dir, 'writing');
  for (const sub of folders(target)) removeEmptyFolders(path.join(target, sub));
  if (fs.readdirSync(target).length === 0) fs.rmdirSync(target);
}
