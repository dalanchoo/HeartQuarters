import fs from 'node:fs';
import path from 'node:path';
import { config, safeResolve, type RootId } from './config.js';
import { moveToTrash } from './files.js';
import { makeFolder, readText, writable, writeFile } from './safe-files.js';
import { NOTES_FILE, projectExports, type BriefPick, type RemovedRange } from './projects.js';
import { pacificDay } from './youtube-quota.js';
import { thumbnailIdea } from './round-packaging.js';

export function versionFolder(piece: string, source: string, root: RootId = 'projects'): string {
  if (!piece || !source) throw new Error('Choose a packaging version.');
  const parent = safeResolve(root, path.join(piece, 'Packaging'));
  const from = writable(safeResolve(root, source), root);
  if (path.dirname(from).toLowerCase() !== parent.toLowerCase() || !/^(?:[VD]\d+.*|Legacy)$/i.test(path.basename(from))) throw new Error(`Choose a version in this ${root === 'writing' ? 'writing' : 'video'}’s Packaging folder.`);
  const stat = fs.lstatSync(from);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('The version must be a real folder.');
  return from;
}

/** Move a version to a unique recoverable folder in HeartQuarters Trash. */
export function trashPackagingVersion(piece: string, source: string, root: RootId = 'projects'): { trashPath: string } {
  const from = versionFolder(piece, source, root);
  if (!config.trashDir) throw new Error('No trash folder is set in config.json. Nothing was changed.');
  fs.mkdirSync(config.trashDir, { recursive: true });
  const holder = fs.mkdtempSync(path.join(config.trashDir, 'Packaging-'));
  const name = path.basename(from);
  const to = path.join(holder, name);
  moveToTrash(from, to);
  // Deleting a draft (Dxx) renames the highest remaining draft into its slot so D01..Dnn stays contiguous.
  const deletedDraft = /^D(\d+)$/i.exec(name);
  if (deletedDraft) {
    const deletedNum = Number(deletedDraft[1]);
    const parent = path.dirname(from);
    const highest = fs.readdirSync(parent, { withFileTypes: true })
      .map((entry) => ({ entry, num: Number(/^D(\d+)$/i.exec(entry.name)?.[1] ?? 0) }))
      .filter(({ entry, num }) => num > deletedNum && entry.isDirectory() && !entry.isSymbolicLink())
      .sort((a, b) => b.num - a.num)[0];
    if (highest) fs.renameSync(writable(path.join(parent, highest.entry.name), root), from);
  }
  return { trashPath: to };
}

/** The next version's name: one more than the highest V number there, V01 if there's none. Never a name with words. */
export function nextVersionName(piece: string): string {
  const parent = safeResolve('projects', path.join(piece, 'Packaging'));
  const numbers = fs.existsSync(parent) ? fs.readdirSync(parent).map((d) => Number(/^V(\d+)$/i.exec(d)?.[1] ?? 0)) : [];
  return `V${String(Math.max(0, ...numbers) + 1).padStart(2, '0')}`;
}

/** The next draft's name: one more than the highest D number there, D01 if there's none. */
export function nextDraftName(piece: string): string {
  const parent = safeResolve('projects', path.join(piece, 'Packaging'));
  const numbers = fs.existsSync(parent) ? fs.readdirSync(parent).map((d) => Number(/^D(\d+)$/i.exec(d)?.[1] ?? 0)) : [];
  return `D${String(Math.max(0, ...numbers) + 1).padStart(2, '0')}`;
}

function splitHashtags(text: string): { description: string; hashtags: string } {
  const lines = text.replace(/\r\n/g, '\n').trimEnd().split('\n');
  const last = lines.at(-1)?.trim() ?? '';
  if (!last || !/^(?:#[^\s#]+(?:\s+#[^\s#]+)*)$/.test(last)) return { description: text.trim(), hashtags: '' };
  return { description: lines.slice(0, -1).join('\n').trimEnd(), hashtags: last };
}

/** A complete standard YouTube.md for a saved draft, matching the fields of a normal version. */
export function buildDraftYoutubeMd(pick: BriefPick | null): string {
  const { description, hashtags } = splitHashtags(pick?.description ?? '');
  const fields: [string, string][] = [
    ['Title', pick?.title ?? ''],
    ['Description', description],
    ['Tags', pick?.tags ?? ''],
    ['Hashtags', hashtags],
    ['Thumbnail text', pick?.thumbnailText ? pick.thumbnailText.toUpperCase() : ''],
    ['Thumbnail idea', thumbnailIdea(pick)],
    ['Video language', 'en-US'],
    ['Made for kids', 'No'],
    ['Altered content', 'No'],
    ['Pinned Comment', pick?.pinnedComment ?? ''],
  ];
  return `# YouTube Info\n\n${fields.map(([label, value]) => `## ${label}\n${value}`).join('\n\n')}\n`;
}

/** Saves one generated thumbnail round as D01, D02... with a full YouTube.md and Notes.md. */
export function archiveDraftRound(piece: string, imageFile: string, pick: BriefPick | null, note: string): { name: string; path: string } {
  const parent = safeResolve('projects', path.join(piece, 'Packaging'));
  const name = nextDraftName(piece);
  const folder = makeFolder(path.join(parent, name));
  const thumbDir = makeFolder(path.join(folder, 'Thumbnail'));
  const ext = path.extname(imageFile).toLowerCase() || '.png';
  fs.copyFileSync(imageFile, writable(path.join(thumbDir, `Thumbnail${ext}`)), fs.constants.COPYFILE_EXCL);
  writeFile(path.join(folder, 'YouTube.md'), buildDraftYoutubeMd(pick));
  writeFile(path.join(folder, NOTES_FILE), `${NOT_YET}${note ? `\n\n${note}` : ''}\n`);
  return { name, path: path.relative(safeResolve('projects', ''), folder).split(path.sep).join('/') };
}

/** Create the first packaging version when no version exists. */
export function createFirstPackagingVersion(piece: string): { name: string; path: string } {
  if (!piece) throw new Error('Choose a video.');
  const pieceDir = writable(safeResolve('projects', piece));
  if (!fs.statSync(pieceDir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('The video folder is not available.');
  const parent = writable(safeResolve('projects', path.join(piece, 'Packaging')));
  fs.mkdirSync(parent, { recursive: true });
  if (fs.lstatSync(parent).isSymbolicLink() || fs.readdirSync(parent).some(n => /^(?:V\d+|Legacy)/i.test(n))) throw new Error('A packaging version already exists or the folder is a shortcut.');
  const folder = writable(safeResolve('projects', path.join(piece, 'Packaging', 'V01'))); fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'YouTube.md'), '# YouTube Info\n\n## Title\n\n## Description\n\n## Tags\n\n## Pinned Comment\n', { flag: 'wx' });
  return { name: 'V01', path: path.relative(safeResolve('projects', ''), folder).split(path.sep).join('/') };
}

const NOT_YET = 'On YouTube: not yet.';

/** Record what YouTube accepted, even when only part of this version was sent. */
export function recordYoutubePackaging(piece: string, version: string, fields: string[], when = new Date()): void {
  const folder = versionFolder(piece, version);
  const name = fs.readdirSync(folder).find((file) => file.toLowerCase() === NOTES_FILE.toLowerCase()) ?? NOTES_FILE;
  const file = writable(path.join(folder, name));
  const notes = fs.existsSync(file) ? readText(file) : '';
  const eol = notes.includes('\r\n') ? '\r\n' : '\n';
  const entry = `On YouTube: ${pacificDay(when)} (sent ${fields.join(', ')}).`;
  const placeholder = /^(\uFEFF?)On YouTube: not yet\.[ \t]*$/im;
  const next = placeholder.test(notes)
    ? notes.replace(placeholder, (_match, bom: string) => bom + entry)
    : `${notes}${notes && !notes.endsWith('\n') ? eol : ''}${entry}${eol}`;
  writeFile(file, next);
}

/**
 * A copied version starts with one "On YouTube: not yet." line. Its source's publication history stays with the source.
 */
export function notYetOnYoutube(notes: string): string {
  const eol = notes.includes('\r\n') ? '\r\n' : '\n';
  let first = true;
  if (/^\uFEFF?On YouTube:/im.test(notes)) return notes.replace(/^(\uFEFF?)On YouTube:[^\r\n]*(\r?\n|$)/gim, (_match, bom: string, ending: string) => {
    if (!first) return '';
    first = false;
    return bom + NOT_YET + ending;
  });
  if (!notes.trim()) return `${NOT_YET}${eol}`;
  return `${notes.replace(/\s+$/, '')}${eol}${eol}${NOT_YET}${eol}`;
}

/**
 * Create an independent copy of one packaging version, as the next version (V01, V02...); never replace a file.
 * The copy's Notes.md says it isn't on YouTube yet (see notYetOnYoutube).
 */
export async function copyPackagingVersion(piece: string, source: string): Promise<{ name: string; path: string }> {
  if (!piece || !source) throw new Error('Choose a packaging version to copy.');
  const name = nextVersionName(piece);
  const parent = safeResolve('projects', path.join(piece, 'Packaging'));
  const from = writable(safeResolve('projects', source));
  if (path.dirname(from).toLowerCase() !== parent.toLowerCase() || !/^(?:[VD]\d+|Legacy)/i.test(path.basename(from))) throw new Error('Choose a version in this video’s Packaging folder.');
  const to = writable(safeResolve('projects', path.join(piece, 'Packaging', name)));
  if (!(await fs.promises.lstat(from)).isDirectory()) throw new Error('The source version is not a folder.');
  // Never follow a shortcut out of the source tree, including nested shortcuts.
  const inspect = async (dir: string): Promise<void> => {
    for (const entry of await fs.promises.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name); const stat = await fs.promises.lstat(full);
      if (stat.isSymbolicLink()) throw new Error('This version contains a shortcut or junction. Copy it manually instead.');
      if (stat.isDirectory()) await inspect(full);
      else if (!stat.isFile()) throw new Error('This version contains an unsupported item.');
    }
  };
  await inspect(from);
  try { await fs.promises.mkdir(to); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(`A version named "${name}" already exists. Nothing was overwritten.`); throw e; }
  const copy = async (src: string, dst: string): Promise<void> => {
    for (const entry of await fs.promises.readdir(src, { withFileTypes: true })) {
      const a = path.join(src, entry.name); const b = path.join(dst, entry.name);
      const stat = await fs.promises.lstat(a);
      if (stat.isSymbolicLink()) throw new Error('A shortcut appeared in the source folder.');
      if (stat.isDirectory()) { await fs.promises.mkdir(b); await copy(a, b); }
      else if (stat.isFile()) await fs.promises.copyFile(a, b, fs.constants.COPYFILE_EXCL);
      else throw new Error('The source contains an unsupported item.');
    }
  };
  try { await copy(from, to); }
  catch (e) { throw new Error(`The copy stopped. The new folder "${name}" may be incomplete; check it before using it. ${e instanceof Error ? e.message : String(e)}`); }
  const notesFile = (await fs.promises.readdir(to)).find((f) => f.toLowerCase() === 'notes.md') ?? 'Notes.md';
  const notesPath = path.join(to, notesFile);
  const notes = fs.existsSync(notesPath) ? await fs.promises.readFile(notesPath, 'utf8') : '';
  await fs.promises.writeFile(notesPath, notYetOnYoutube(notes));
  return { name, path: path.relative(safeResolve('projects', ''), to).split(path.sep).join('/') };
}

export interface YoutubeStudioEditInput {
  piece: string;
  source: string;
  sourceExport: string;
  sourceDurationSeconds: number;
  removed: RemovedRange[];
  replaceRemoved?: boolean;
  liveCaptionsSrt?: string;
  trimmedOn?: string;
  note?: string;
}

function formatCutTime(seconds: number): string {
  const rounded = Math.round(seconds * 10) / 10;
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded - minutes * 60;
  return `${minutes}:${remainder.toFixed(1).padStart(4, '0')}`;
}

function validateCutRanges(ranges: RemovedRange[], duration: number): RemovedRange[] {
  if (!ranges.length) throw new Error('Enter at least one removed time range.');
  const sorted = [...ranges].sort((a, b) => a.startSeconds - b.startSeconds);
  let lastEnd = 0;
  let totalRemoved = 0;
  for (const range of sorted) {
    if (!range || !Number.isFinite(range.startSeconds) || !Number.isFinite(range.endSeconds) ||
        range.startSeconds < 0 || range.endSeconds <= range.startSeconds || range.endSeconds > duration) {
      throw new Error('Each removed range must be within the video duration.');
    }
    if (range.startSeconds < lastEnd) throw new Error('Removed ranges cannot overlap.');
    totalRemoved += range.endSeconds - range.startSeconds;
    lastEnd = range.endSeconds;
  }
  if (totalRemoved >= duration) throw new Error('Removed ranges cannot cover the entire video.');
  return sorted;
}

/**
 * Clone a packaging version and record a new YouTube Studio trim in YouTube Cuts.json and Notes.md.
 * Merges new removed ranges with any existing cuts from the source version and removes stale cut captions.
 */
export async function recordYoutubeStudioEdit(input: YoutubeStudioEditInput): Promise<{ name: string; path: string }> {
  const { piece, source, sourceExport, sourceDurationSeconds, removed, note } = input;
  const from = versionFolder(piece, source);
  if (!Number.isFinite(sourceDurationSeconds) || sourceDurationSeconds <= 0) {
    throw new Error('Could not determine the export duration.');
  }
  const exports = projectExports(piece);
  const matchedExport = exports.find((file) => 'Exports/' + file.name === sourceExport || file.path === sourceExport);
  if (!matchedExport) throw new Error('Choose a video export from this project.');
  const trimmedOn = input.trimmedOn?.trim() || pacificDay(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedOn)) throw new Error('Enter the trim date as YYYY-MM-DD.');

  let existing: { youtubeId?: string; removed?: RemovedRange[] } = {};
  const existingCutFile = path.join(from, 'YouTube Cuts.json');
  if (fs.existsSync(existingCutFile)) {
    try {
      existing = JSON.parse(readText(existingCutFile).replace(/^\uFEFF/, '')) as typeof existing;
    } catch { /* Ignore unreadable source cut JSON and use the new ranges. */ }
  }
  const existingList = Array.isArray(existing.removed) ? existing.removed : [];
  const merged = validateCutRanges(input.replaceRemoved ? removed : [...existingList, ...removed], sourceDurationSeconds);

  const created = await copyPackagingVersion(piece, source);
  const to = writable(safeResolve('projects', created.path));
  writeFile(path.join(to, 'YouTube Cuts.json'), JSON.stringify({
    ...(existing.youtubeId ? { youtubeId: existing.youtubeId } : {}),
    sourceExport: 'Exports/' + matchedExport.name,
    sourceDurationSeconds,
    trimmedOn,
    removed: merged,
  }, null, 2) + '\n');

  for (const stale of ['YouTube Cut.srt', 'Removed Captions.srt']) {
    const found = fs.readdirSync(to).find((file) => file.toLowerCase() === stale.toLowerCase());
    if (found) fs.unlinkSync(writable(path.join(to, found)));
  }
  if (input.liveCaptionsSrt?.trim()) {
    writeFile(path.join(to, 'YouTube Cut.srt'), input.liveCaptionsSrt);
  }

  const notesName = fs.readdirSync(to).find((file) => file.toLowerCase() === NOTES_FILE.toLowerCase()) ?? NOTES_FILE;
  const notesPath = writable(path.join(to, notesName));
  const notes = fs.existsSync(notesPath) ? readText(notesPath) : '';
  const eol = notes.includes('\r\n') ? '\r\n' : '\n';
  const summary = merged.map((r) => `${formatCutTime(r.startSeconds)}–${formatCutTime(r.endSeconds)}`).join(', ');
  const entry = `On YouTube: ${trimmedOn} (trimmed in YouTube Studio: ${summary}).${note?.trim() ? ` ${note.trim()}` : ''}`;
  const placeholder = /^(\uFEFF?)On YouTube: not yet\.[ \t]*$/im;
  const nextNotes = placeholder.test(notes)
    ? notes.replace(placeholder, (_match, bom: string) => bom + entry)
    : `${notes}${notes && !notes.endsWith('\n') ? eol : ''}${entry}${eol}`;
  writeFile(notesPath, nextNotes);
  return created;
}
