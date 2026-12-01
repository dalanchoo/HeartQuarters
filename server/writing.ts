// Reads the Writing folder (Substack drafts) and saves each piece's Substack Link.txt.
//
// Layout it understands:
//   Writing\My Journey\2022-02 – Kinbaku\
//     Drafts\*.docx               the drafts
//     Reference\*                 material behind the post (brainstorm, transcript, video script), not a draft
//     Submissions\*.docx          copies sent to other outlets (Drafts\Submissions\ also works)
//     Packaging\V01\              like a video: Substack.md, Notes.md, Thumbnail\Thumbnail.png (+ Thumbnail\Source\)
//     Substack Metadata\*.png     the older home of the preview image, still read
//     Substack Link.txt           the published Substack URL (one line)
//     anything else               photos / videos used in the piece
//   Writing\My Reflections\<piece>\...
//   Writing\My Wisdom\<piece>\...
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { config, safeResolve } from './config.js';
import { checkFolderName } from './create.js';
import { NOTES_FILE, requireFolder, type FileRef, type PackagingVersion } from './projects.js';
import { makeFolder, moveFile, readText, readable, writable, writeFile } from './safe-files.js';
import { buildDocx, describeDocument, saveDocument } from './script.js';

export const SUBSTACK_LINK_FILE = 'Substack Link.txt';
export const SUBMISSION_STATUSES = ['unrecorded', 'submitted', 'accepted', 'not-accepted', 'published'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
const SUBMISSION_STATUS_FILE = 'Submission Statuses.json';

export const SECTIONS = ['My Journey', 'My Reflections', 'My Wisdom'];
export const STAGING_PREFIX = '.hq-writing-';
export const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
export const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);
const DATED_RE = /^(\d{4}-\d{2}(?:-\d{2})?)\s*[-–]\s*(.+)$/; // "2022-02 – Kinbaku"

export interface WritingSummary {
  /** Relative path, e.g. "My Journey/2022-02 – Kinbaku". */
  id: string;
  section: string;
  title: string;
  date: string | null;
  draftCount: number;
}

export interface WritingDetail extends WritingSummary {
  substackUrl: string | null;
  drafts: FileRef[];
  googleDocs: { name: string; url: string }[];
  /** The newest packaging version's thumbnail first, then any images in the older Substack Metadata folder. */
  previews: FileRef[];
  /** Packaging\V01, V02... oldest first, read the same way as a video's. */
  packaging: PackagingVersion[];
  images: FileRef[];
  videos: FileRef[];
  submissions: WritingSubmission[];
  submissionStatusError?: string;
  /** Material behind the post, kept in the writing's Reference folder: brainstorms, transcripts, a video's script... */
  references: FileRef[];
}

export interface WritingSubmission extends FileRef {
  status: SubmissionStatus;
}

function rel(full: string): string {
  return path.relative(config.writingDir, full).split(path.sep).join('/');
}

function allFiles(dir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(readable(dir, 'writing'), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return allFiles(full);
    return e.isFile() && !e.name.startsWith('~$') ? [full] : []; // ~$ = Word lock files
  });
}

function toRef(full: string, base: string): FileRef {
  const st = fs.statSync(readable(full, 'writing'));
  return {
    name: path.relative(base, full).split(path.sep).join('/'),
    path: rel(full),
    size: st.size,
    // When it last changed: the screens use it to show a new image, and to check a file wasn't changed before copying.
    modified: Math.round(st.mtimeMs),
  };
}

/** Where the `Submissions` folder sits in a file's folder parts (-1 if none), e.g. `Drafts/Submissions/x.docx` → 1. */
function submissionsFolderIndex(parts: string[]) {
  return parts.slice(0, -1).findIndex((part) => part.toLowerCase() === 'submissions');
}

function inSubmissions(dir: string, file: string) {
  return submissionsFolderIndex(path.relative(dir, file).split(path.sep)) >= 0;
}

/** In the writing's own Reference folder: kept with the writing, but not a draft, image or video of the post. */
function inReference(dir: string, file: string) {
  return path.relative(dir, file).split(path.sep)[0].toLowerCase() === 'reference';
}

function describe(section: string, folder: string, existingFiles?: string[]): WritingSummary {
  const m = DATED_RE.exec(folder);
  const dir = path.join(config.writingDir, section, folder);
  const files = existingFiles ?? allFiles(dir);
  const drafts = files.filter((f) =>
    !inSubmissions(dir, f) && !inReference(dir, f) && ['.docx', '.gdoc'].includes(path.extname(f).toLowerCase()),
  );
  return {
    id: `${section}/${folder}`,
    section,
    title: m ? m[2] : folder.replace(/^@\s*/, ''),
    date: m ? m[1] : null,
    draftCount: drafts.length,
  };
}

export function listWriting(): { section: string; pieces: WritingSummary[] }[] {
  requireFolder(config.writingDir, 'Writing');
  return SECTIONS.map((section) => {
    let folders: string[] = [];
    try {
      folders = fs
        .readdirSync(path.join(config.writingDir, section), { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith(STAGING_PREFIX))
        .map((d) => d.name);
    } catch {
      /* section folder missing */
    }
    const pieces = folders.map((f) => describe(section, f));
    // Overview folders ("@ ...") first, then dated pieces newest first, then A–Z.
    pieces.sort((a, b) => {
      const ao = a.id.includes('/@'), bo = b.id.includes('/@');
      if (ao !== bo) return ao ? -1 : 1;
      if (a.date && b.date) return b.date.localeCompare(a.date);
      return a.title.localeCompare(b.title);
    });
    return { section, pieces };
  });
}

/** Prepares the whole piece before making it visible in the Writing list. */
export function createWriting(section: unknown, rawTitle: unknown, eventDate: unknown = ''): WritingSummary {
  if (typeof section !== 'string' || !SECTIONS.includes(section)) throw new Error('Choose a writing section.');
  if (typeof rawTitle !== 'string') throw new Error('Enter a working title.');
  const title = checkFolderName(rawTitle);
  if (title.startsWith('@') || title.toLowerCase().startsWith(STAGING_PREFIX)) {
    throw new Error('Choose a title that does not use a reserved folder prefix.');
  }
  const date = typeof eventDate === 'string' ? eventDate.trim() : '?';
  if (date) {
    const iso = date.length === 7 ? `${date}-01` : date;
    if (!/^\d{4}-\d{2}(?:-\d{2})?$/.test(date) || new Date(iso).toJSON()?.slice(0, 10) !== iso) {
      throw new Error('Enter an event date as YYYY-MM or YYYY-MM-DD.');
    }
  }

  const name = checkFolderName(date ? `${date} - ${title}` : title);
  const id = `${section}/${name}`;
  const folder = writable(safeResolve('writing', id), 'writing');
  if (fs.existsSync(folder)) throw new Error(`"${name}" already exists.`);
  const draft = buildDocx('');
  requireFolder(config.writingDir, 'Writing');
  const parent = makeFolder(path.dirname(folder), 'writing');
  const staging = fs.mkdtempSync(writable(path.join(parent, STAGING_PREFIX), 'writing'));
  try {
    const drafts = makeFolder(path.join(staging, 'Drafts'), 'writing');
    writeFile(path.join(drafts, 'Draft.docx'), draft, { flag: 'wx' }, 'writing');
    const v01 = makeFolder(path.join(staging, 'Packaging', 'V01'), 'writing');
    writeFile(path.join(v01, SUBSTACK_FILE), substackTemplate(title), { flag: 'wx' }, 'writing');
    // A second create in this engine cannot interleave with these synchronous steps.
    if (fs.existsSync(folder)) throw new Error(`"${name}" already exists.`);
    moveFile(staging, folder, 'writing');
  } catch (error) {
    fs.rmSync(writable(staging, 'writing'), { recursive: true, force: true });
    throw error;
  }
  return describe(section, name, [path.join(folder, 'Drafts', 'Draft.docx')]);
}

export function writingFolderDir(id: string): { section: string; folder: string; dir: string } {
  const [section, ...rest] = id.split('/');
  const folder = rest.join('/');
  if (!SECTIONS.includes(section) || !folder || folder.includes('/') || folder.includes('\\') || folder === '.' || folder === '..' || folder.startsWith(STAGING_PREFIX)) {
    throw new Error('Not a writing folder.');
  }
  const dir = safeResolve('writing', id);
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('Writing folder not found.');
  return { section, folder, dir };
}

/** Checks that a user-entered Substack link is a safe http/https URL. */
export function parseSubstackUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Enter a Substack link.');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid Substack link (starting with https://).');
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) {
    throw new Error('Enter a valid Substack link (starting with https://).');
  }
  return parsed.toString();
}

function readSubstackLink(dir: string): string | null {
  const file = path.join(dir, SUBSTACK_LINK_FILE);
  try {
    return parseSubstackUrl(readText(file, 'writing'));
  } catch {
    return null;
  }
}

/** Saves the Substack post URL to Substack Link.txt in the piece's Drive folder. */
export function saveSubstackLink(id: string, rawUrl: string): { substackUrl: string } {
  const { dir } = writingFolderDir(id);
  const url = parseSubstackUrl(rawUrl);
  writeFile(path.join(dir, SUBSTACK_LINK_FILE), `${url}\n`, undefined, 'writing');
  return { substackUrl: url };
}

function isSubmissionStatus(value: unknown): value is SubmissionStatus {
  return SUBMISSION_STATUSES.some((status) => status === value);
}

function readSubmissionStatuses(file: string): Record<string, SubmissionStatus> {
  let text: string;
  try {
    text = readText(file, 'writing');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
  let saved: unknown;
  try { saved = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { /* Handled below. */ }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !Object.values(saved).every(isSubmissionStatus)) {
    throw new Error('Submission Statuses.json could not be read.');
  }
  return saved as Record<string, SubmissionStatus>;
}

export function saveSubmissionStatus(id: string, filePath: string, status: unknown): { status: SubmissionStatus } {
  if (!isSubmissionStatus(status)) throw new Error('Choose a valid submission status.');
  const { dir } = writingFolderDir(id);
  if (!filePath.startsWith(`${id}/`)) throw new Error('Choose a submission from this piece.');
  const submission = writable(writingDocxPath(filePath, true), 'writing');
  const file = writable(path.join(dir, SUBMISSION_STATUS_FILE), 'writing');
  const statuses = readSubmissionStatuses(file);
  const key = path.relative(dir, submission).split(path.sep).join('/');
  writeFile(file, JSON.stringify({ ...statuses, [key]: status }, null, 2) + '\n', undefined, 'writing');
  return { status };
}

export const SUBSTACK_FILE = 'Substack.md';
/** A new Substack.md: Title (the working title, for a new writing) and Subtitle. */
export function substackTemplate(title = ''): string {
  return `# Substack Info\n\n## Title\n${title ? `${title}\n` : ''}\n## Subtitle\n`;
}

/**
 * Makes the writing's next packaging version (V01, V02...). It starts with the Substack.md of `source` (a version of this
 * writing, e.g. "My Wisdom/NVC/Packaging/V01"), else of the newest version, else a blank one, and no thumbnail: one
 * version holds one image, so a new image means a new version. Never replaces a file.
 */
export function newWritingPackagingVersion(id: string, source?: string): { name: string; path: string } {
  const { dir } = writingFolderDir(id);
  const parent = makeFolder(path.join(dir, 'Packaging'), 'writing');
  const versions = fs.readdirSync(parent).flatMap((name) => {
    const m = /^V(\d+)$/i.exec(name);
    return m ? [{ name, number: Number(m[1]) }] : [];
  }).sort((a, b) => a.number - b.number);
  const last = versions.at(-1);
  let from = last?.name;
  if (source) {
    from = versions.find((v) => `${id}/Packaging/${v.name}` === source)?.name;
    if (!from) throw new Error('Choose a version of this writing to copy.');
  }
  const name = `V${String((last?.number ?? 0) + 1).padStart(2, '0')}`;
  const folder = writable(path.join(parent, name), 'writing');
  fs.mkdirSync(folder); // fails if it already exists
  const fromDir = from ? writable(path.join(parent, from), 'writing') : null;
  const previous = fromDir && fs.readdirSync(fromDir).find((f) => f.toLowerCase() === SUBSTACK_FILE.toLowerCase());
  const text = previous ? readText(path.join(fromDir, previous), 'writing') : substackTemplate();
  writeFile(path.join(folder, SUBSTACK_FILE), text, { flag: 'wx' }, 'writing');
  return { name, path: rel(folder) };
}

/**
 * Saves a generated packaging as the writing's next draft (Packaging\D01, D02...), like a video's drafts: a Substack.md
 * and a Notes.md. A draft is never a version until John copies its fields into one. Never replaces a file.
 */
export function newWritingDraft(id: string, substackText: string, notes: string): { name: string; path: string } {
  const { dir } = writingFolderDir(id);
  const parent = makeFolder(path.join(dir, 'Packaging'), 'writing');
  const last = Math.max(0, ...fs.readdirSync(parent).map((n) => Number(/^D(\d+)$/i.exec(n)?.[1] ?? 0)));
  const name = `D${String(last + 1).padStart(2, '0')}`;
  const folder = writable(path.join(parent, name), 'writing');
  fs.mkdirSync(folder); // fails if it already exists
  writeFile(path.join(folder, SUBSTACK_FILE), substackText, { flag: 'wx' }, 'writing');
  writeFile(path.join(folder, NOTES_FILE), notes, { flag: 'wx' }, 'writing');
  return { name, path: rel(folder) };
}

/**
 * A writing's Packaging folders: drafts (D01, D02...) first, then versions (V01, V02...), each oldest first, shaped like
 * a video's versions: text files (Substack.md...), Notes.md, and images outside Source\ and Backups\ folders.
 */
function readPackaging(dir: string, files: string[]): PackagingVersion[] {
  const byVersion = new Map<string, string[]>();
  for (const f of files) {
    const [first, version, ...rest] = path.relative(dir, f).split(path.sep);
    if (first.toLowerCase() !== 'packaging' || !/^[VD]\d+$/i.test(version ?? '') || rest.length === 0) continue;
    byVersion.set(version, [...(byVersion.get(version) ?? []), f]);
  }
  const number = (v: string) => Number(v.slice(1));
  const isDraft = (v: string) => /^D/i.test(v);
  return [...byVersion.keys()].sort((a, b) => Number(isDraft(b)) - Number(isDraft(a)) || number(a) - number(b)).map((version) => {
    const vDir = path.join(dir, 'Packaging', version);
    const refs = byVersion.get(version)!.map((f) => toRef(f, vDir)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const ext = (f: FileRef) => path.extname(f.name).toLowerCase();
    const isNotes = (f: FileRef) => f.name.toLowerCase() === NOTES_FILE.toLowerCase();
    const inArt = (f: FileRef) => f.name.split('/').slice(0, -1).some((p) => ['source', 'backups'].includes(p.toLowerCase()));
    return {
      name: version,
      path: rel(vDir),
      docs: refs.filter((f) => ['.md', '.txt'].includes(ext(f)) && !isNotes(f)),
      notes: refs.find(isNotes) ?? null,
      covers: refs.filter((f) => IMAGE_EXTS.has(ext(f)) && !inArt(f)),
    };
  });
}

export function readWriting(id: string): WritingDetail {
  const { section, folder, dir } = writingFolderDir(id);

  const all = allFiles(dir);
  const files = all.filter((f) => !inSubmissions(dir, f) && !inReference(dir, f));
  const ext = (f: string) => path.extname(f).toLowerCase();
  const top = (f: string) => path.relative(dir, f).split(path.sep)[0].toLowerCase();
  const inMetadata = (f: string) => top(f) === 'substack metadata';
  const byName = (a: FileRef, b: FileRef) => a.name.localeCompare(b.name, undefined, { numeric: true });
  const packaging = readPackaging(dir, files);
  const newestThumbnail = packaging.findLast((v) => v.covers.length > 0)?.covers
    .find((c) => /(^|\/)Thumbnail\.(png|jpe?g|webp)$/i.test(c.name));
  const loose = files.filter((f) => top(f) !== 'packaging');

  const googleDocs = files
    .filter((f) => ext(f) === '.gdoc')
    .flatMap((f) => {
      try {
        const { doc_id } = JSON.parse(readText(f, 'writing'));
        if (typeof doc_id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(doc_id)) return [];
        return [{
          name: path.basename(f, '.gdoc'),
          url: `https://docs.google.com/document/d/${doc_id}/edit`,
        }];
      } catch {
        return [];
      }
    });

  const submittedFiles = all.filter((f) => inSubmissions(dir, f) && ext(f) === '.docx');
  let statuses: Record<string, SubmissionStatus> = {};
  let submissionStatusError: string | undefined;
  if (submittedFiles.length > 0) {
    try {
      statuses = readSubmissionStatuses(path.join(dir, SUBMISSION_STATUS_FILE));
    } catch (error) {
      submissionStatusError = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    ...describe(section, folder, files),
    substackUrl: readSubstackLink(dir),
    drafts: files.filter((f) => ext(f) === '.docx').map((f) => toRef(f, dir)).sort(byName),
    googleDocs,
    previews: [
      ...(newestThumbnail ? [newestThumbnail] : []),
      ...files.filter((f) => IMAGE_EXTS.has(ext(f)) && inMetadata(f)).map((f) => toRef(f, dir)).sort(byName),
    ],
    packaging,
    images: loose.filter((f) => IMAGE_EXTS.has(ext(f)) && !inMetadata(f)).map((f) => toRef(f, dir)).sort(byName),
    videos: loose.filter((f) => VIDEO_EXTS.has(ext(f))).map((f) => toRef(f, dir)).sort(byName),
    submissions: submittedFiles.map((f) => toRef(f, dir)).sort(byName).map((file) => ({
      ...file,
      name: file.name.split('/').slice(submissionsFolderIndex(file.name.split('/')) + 1).join('/'),
      status: statuses[file.name] ?? 'unrecorded',
    })),
    submissionStatusError,
    references: all.filter((f) => inReference(dir, f)).map((f) => toRef(f, path.join(dir, path.relative(dir, f).split(path.sep)[0]))).sort(byName),
  };
}

export function readWritingDraft(relPath: string) {
  const file = writingDocxPath(relPath);
  return describeDocument(file, fs.readFileSync(readable(file, 'writing')), 'writing');
}

export async function saveWritingDraft(relPath: string, html: unknown, revision: unknown) {
  if (typeof html !== 'string') throw new Error('No draft text was supplied.');
  const file = writable(writingDocxPath(relPath), 'writing');
  const bytes = fs.readFileSync(readable(file, 'writing'));
  return saveDocument({ file, bytes }, file, 'writing', html, revision);
}

/** Extracts plain text from a Word draft for AI context. */
export async function draftText(relPath: string): Promise<string> {
  const full = writingDocxPath(relPath);
  const result = await mammoth.extractRawText({ path: full });
  return result.value.trim();
}

function writingDocxPath(relPath: string, submission = false): string {
  const [section, piece, ...draft] = relPath.split('/');
  const error = new Error(submission ? 'Word submission not found.' : 'Word draft not found.');
  if (!piece || draft.length === 0 || relPath.includes('\\') ||
      [piece, ...draft].some((part) => !part || /[. ]$|:/.test(part)) ||
      !SECTIONS.includes(section) || piece.startsWith(STAGING_PREFIX) ||
      draft.at(-1)?.startsWith('~$') ||
      (submissionsFolderIndex(draft) >= 0) !== submission) {
    throw error;
  }
  const full = readable(safeResolve('writing', relPath), 'writing');
  if (path.extname(full).toLowerCase() !== '.docx' || !fs.statSync(full, { throwIfNoEntry: false })?.isFile()) {
    throw error;
  }
  return full;
}

const normalizeDraftName = (s: string) => s.toLowerCase().replace(/[-–\s]+/g, ' ').trim();

/** Plain text of the main .docx draft (matching the folder name, or the first .docx) for a Substack piece. */
export async function substackDraftText(id: string): Promise<string | null> {
  const detail = readWriting(id);
  if (!detail.drafts.length) return null;
  const folder = normalizeDraftName(id.split('/').pop() ?? '');
  const title = normalizeDraftName(detail.title);
  const byName = (d: FileRef) => {
    const base = normalizeDraftName(path.basename(d.name, path.extname(d.name)));
    return base === folder || base === title;
  };
  const chosen = detail.drafts.find(byName) ?? detail.drafts[0];
  const text = await draftText(chosen.path);
  return text || null;
}
