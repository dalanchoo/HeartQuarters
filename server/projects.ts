// Reads the Video Projects folder and describes each project.
// It only reads: nothing here creates, moves or deletes files.
//
// Folder layout it understands (see Video Projects\--- LONGFORM TEMPLATE):
//   022 - Worth Telling Them\
//     Longform\Packaging\V01\YouTube.md, Notes.md, Thumbnail\Thumbnail.png (Thumbnail\Source\ for the art)
//     Longform\Exports\*.mp4
//     Shorts\<short>\Packaging\V01\..., Exports\...
//     Portrait Longform\Packaging\V01\..., Exports\...
// Series projects (e.g. 005 - Ayahuasca) hold one folder per video: 005A - ..., 005B - ...
import fs from 'node:fs';
import path from 'node:path';
import { config, safeResolve } from './config.js';
import { THUMBNAIL_PHOTO_ATTRIBUTES } from './expression-attribute-vocabulary.js';
import { readable, readText } from './safe-files.js';
import { applyRoundPackaging, roundNumber, type RoundPackaging } from './round-packaging.js';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const DOC_EXTS = new Set(['.md', '.txt']);
const CAPTION_EXTS = new Set(['.srt', '.vtt', '.sbv']);
/** Each packaging version's notes: what it tried, where it came from. Shown in its own box, not as a platform's file. */
export const NOTES_FILE = 'Notes.md';
const PROJECT_RE = /^(\d+)\s*[-–]\s*(.+)$/; // "022 - Worth Telling Them" (hyphen or en-dash)
const SERIES_RE = /^\d+[A-Z]\s*[-–]/; // "005A - Night One"

export interface FileRef {
  name: string;
  /** Relative to the Video Projects folder, with forward slashes. */
  path: string;
  size: number;
  /** When the file last changed (milliseconds), so the screens show a new image instead of a cached one. */
  modified?: number;
}

export interface RemovedRange {
  startSeconds: number;
  endSeconds: number;
}

export interface VideoExport extends FileRef {
  captions?: FileRef;
  exportCaptions?: FileRef;
}

export interface YoutubeCut {
  sourcePath: string;
  sourceDurationSeconds: number;
  removed: RemovedRange[];
  publishedCaptions?: FileRef;
  removedCaptions?: FileRef;
}

export interface PackagingVersion {
  /** Folder name: "Legacy", "V01", "V05_Shock", ... */
  name: string;
  path: string;
  /** Text files anywhere in the version (e.g. YouTube.md, Metadata/YouTube v01.md), except its Notes.md. */
  docs: FileRef[];
  /** John's notes about this version (Notes.md in the version folder), or null if it has none yet. */
  notes: FileRef | null;
  /** Images anywhere in the version, except Source folders. */
  covers: FileRef[];
  youtubeCut?: YoutubeCut;
}

/** One AI conversation in Packaging\Drafts (e.g. "ChatGPT 02"): its images in order, and what was asked. */
export interface DraftConversation {
  name: string;
  path: string;
  /** Oldest first: 01.png, 02.png, ... */
  images: FileRef[];
  /** Requests.md: the first request and each change request after it. */
  requests: FileRef | null;
  /** The title and thumbnail text these images were made for (from Conversation.json), if known. */
  pick: BriefPick | null;
  roundPicks?: Record<string, BriefPick>;
  /** The photo of John it uses now (from Conversation.json), relative to the expressions library, if known. */
  photo: string | null;
  nextPhoto?: string | null;
  roundPhotos?: Record<string, string | null>;
  /** Which image AI is currently active for this conversation (from Conversation.json), if known. */
  ai?: 'codex' | 'gemini' | null;
}

/** One of the brief's top title and thumbnail pairs (Picks.json, written by Write Brief's last step). */
export interface BriefPick {
  title: string;
  thumbnailText: string;
  /** The word in the thumbnail text shown in the accent colour. */
  accent: string;
  /** Expressions-library categories that fit, e.g. "Composure > Calm". */
  expression: string;
  /** Optional gaze or mouth tags that help the chosen composition. */
  photoAttributes?: string[];
  background: string;
  /** Revised planning note for a generated round. */
  thumbnailIdea?: string;
  why: string;
  /** Which AIs suggested or ranked it highly. */
  backedBy: string[];
  description?: string;
  tags?: string;
  pinnedComment?: string;
  /** A Substack writing's package for this pick (see substack-brief.ts); the title and thumbnail fields above are its other half. */
  substack?: SubstackPackage;
}

/** The Substack.md fields a pick carries besides its title: Subtitle, SEO and social text, Post URL and Tags. */
export const SUBSTACK_PACKAGE_KEYS = ['subtitle', 'seoTitle', 'seoDescription', 'socialTitle', 'socialDescription', 'postUrl', 'tags'] as const;
export type SubstackPackage = Record<(typeof SUBSTACK_PACKAGE_KEYS)[number], string> & {
  /** The section the package was written for (HeartQuarters records it; the AIs don't choose it). Older top 3 have none. */
  section?: string;
};

/** Packaging\Drafts: the brainstorming before a version is made. Not a version itself. */
export interface Drafts {
  path: string;
  /** Brief.md: the brief and the AIs' reviews. */
  brief: FileRef | null;
  /** The top 3 pairs from Picks.json, or null when there are none (or the file can't be read). */
  picks: BriefPick[] | null;
  /** The pair John chose and the photo he picked for it (Choice.json), or null before he has chosen. */
  choice: BriefChoice | null;
  conversations: DraftConversation[];
}

export const PICKS_FILE = 'Picks.json';
export const CHOICE_FILE = 'Choice.json';

/** What John chose from the top 3, and the expressions-library photo he picked for it. */
export interface BriefChoice {
  pick: BriefPick;
  /** Which of the picks it was (0, 1 or 2), so the page can mark it. */
  index: number;
  /** The photo, relative to the expressions library, e.g. "Positive/Relief/Relief_003.jpg"; null until picked. */
  photo: string | null;
}

/** Choice.json, or null if it's missing or not in that form. */
export function readChoice(file: string): BriefChoice | null {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) as { pick?: unknown; index?: unknown; photo?: unknown };
    const pick = parsePicks({ picks: [data.pick] })?.[0];
    if (!pick || typeof data.index !== 'number') return null;
    return { pick, index: data.index, photo: typeof data.photo === 'string' && data.photo ? data.photo : null };
  } catch {
    return null;
  }
}

/** Picks.json's pairs; null if the file is missing or not in that form. */
export function readPicks(file: string): BriefPick[] | null {
  try {
    return parsePicks(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')));
  } catch {
    return null;
  }
}

/** { picks: [...] } checked field by field (at most 3); null if it isn't in that form. */
export function parsePicks(data: unknown): BriefPick[] | null {
  const list = (data as { picks?: unknown } | null)?.picks;
  if (!Array.isArray(list) || !list.length) return null;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const picks = list.slice(0, 3).map((p: Record<string, unknown>) => ({
    title: text(p?.title),
    thumbnailText: text(p?.thumbnailText),
    accent: text(p?.accent),
    expression: text(p?.expression),
    ...(Array.isArray(p?.photoAttributes) ? {
      photoAttributes: [...new Set(p.photoAttributes.filter((tag): tag is string => typeof tag === 'string' && THUMBNAIL_PHOTO_ATTRIBUTES.includes(tag)))],
    } : {}),
    background: text(p?.background),
    ...(text(p?.thumbnailIdea) ? { thumbnailIdea: text(p?.thumbnailIdea) } : {}),
    why: text(p?.why),
    backedBy: Array.isArray(p?.backedBy) ? p.backedBy.filter((b): b is string => typeof b === 'string') : [],
    ...(text(p?.description) ? { description: text(p?.description) } : {}),
    ...(text(p?.tags) ? { tags: text(p?.tags) } : {}),
    ...(text(p?.pinnedComment) ? { pinnedComment: text(p?.pinnedComment) } : {}),
    ...(p?.substack && typeof p.substack === 'object' ? { substack: { ...(Object.fromEntries(SUBSTACK_PACKAGE_KEYS.map((k) => [k, text((p.substack as Record<string, unknown>)[k])])) as SubstackPackage), ...(text((p.substack as Record<string, unknown>).section) ? { section: text((p.substack as Record<string, unknown>).section) } : {}) } } : {}),
  }));
  // A Substack pick may have no words on its thumbnail; a video's pair always does.
  return picks.every((p) => p.title && (p.thumbnailText || p.substack)) ? picks : null;
}

/** The scratchpad folder for thumbnail and title drafts, inside Packaging. */
export const DRAFTS_FOLDER = 'Drafts';

export interface Piece {
  kind: 'longform' | 'short' | 'reel';
  name: string;
  path: string;
  /** Name of the newest version, or null if there's no packaging. */
  packagingVersion: string | null;
  /** Oldest first: Legacy, then V01, V02, ... */
  versions: PackagingVersion[];
  /** Packaging\Drafts, or null when there's none yet. */
  drafts: Drafts | null;
  exports: VideoExport[];
}

export interface Video {
  name: string;
  path: string;
  pieces: Piece[];
}

/**
 * project = an ordinary video project ("022 - Worth Telling Them")
 * series  = a project made of parts ("005 - Ayahuasca" -> 005A, 005B, ...)
 * part    = one part of a series
 * group   = a folder of folders ("999 - Shorts", "2026")
 * short   = a standalone short inside a group
 */
export type NodeKind = 'project' | 'series' | 'part' | 'group' | 'short';

export interface ProjectNode {
  /** Relative path, e.g. "005 - Ayahuasca/005B - Night One". */
  id: string;
  number: string | null;
  title: string;
  kind: NodeKind;
  /** This video itself is exported (the long-form, or the standalone short). */
  exported: boolean;
  hasLongform: boolean;
  longformExported: boolean;
  shortCount: number;
  children: ProjectNode[];
}

export interface ProjectDetail extends ProjectNode {
  path: string;
  videos: Video[];
}

function rel(full: string): string {
  return path.relative(config.videoProjectsDir, full).split(path.sep).join('/');
}

function subfolders(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  } catch {
    return [];
  }
}

function filesIn(dir: string, exts: Set<string>, checkFile = (file: string) => file): FileRef[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() && exts.has(path.extname(d.name).toLowerCase()))
      .map((d) => {
        const full = path.join(dir, d.name);
        const st = fs.statSync(checkFile(full));
        return { name: d.name, path: rel(full), size: st.size, modified: Math.round(st.mtimeMs) };
      });
  } catch {
    return [];
  }
}

export function projectExports(piece: string): VideoExport[] {
  try {
    const dir = safeResolve('projects', piece);
    const exportsDir = path.join(dir, 'Exports');
    const exports = filesIn(exportsDir, VIDEO_EXTS, readable);
    const sidecars = filesIn(exportsDir, CAPTION_EXTS, readable);
    const subtitles = filesIn(path.join(dir, 'Subtitles'), CAPTION_EXTS, readable);
    const preferred = (files: FileRef[]) => ['.srt', '.vtt', '.sbv']
      .flatMap((ext) => files.filter((file) => path.extname(file.name).toLowerCase() === ext))[0];
    const stem = (file: FileRef) => path.parse(file.name).name.toLowerCase();
    return exports.map((file) => {
      const name = stem(file);
      const matching = subtitles.filter((caption) => [name, name + '-captions'].includes(stem(caption)));
      const conventional = subtitles.filter((caption) => stem(caption).endsWith('-captions'));
      const candidates = conventional.length ? conventional : subtitles;
      const fallback = exports.length === 1 && new Set(candidates.map(stem)).size === 1 ? candidates : [];
      return {
        ...file,
        captions: preferred(matching.length ? matching : fallback),
        exportCaptions: preferred(sidecars.filter((caption) => stem(caption) === name)),
      };
    });
  } catch { return []; }
}

/**
 * Like filesIn, but also looks in subfolders (skipping "Source" folders, which
 * hold Photoshop files and layers). Names are relative to `base`,
 * e.g. "Thumbnail/Thumbnail.png".
 */
function filesDeep(dir: string, exts: Set<string>, base = dir): FileRef[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: FileRef[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      // Source\ holds what a thumbnail was made from, Backups\ the ones it replaced: neither is a cover.
      if (!['source', 'backups'].includes(e.name.toLowerCase())) out.push(...filesDeep(full, exts, base));
    } else if (e.isFile() && exts.has(path.extname(e.name).toLowerCase())) {
      const name = path.relative(base, full).split(path.sep).join('/');
      const st = fs.statSync(full);
      out.push({ name, path: rel(full), size: st.size, modified: Math.round(st.mtimeMs) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Sort order for version folders: Legacy first, then Vxx by number, then Dxx drafts by number. */
function versionOrder(name: string): number {
  if (name.toLowerCase() === 'legacy') return -1;
  const v = /^V(\d+)/i.exec(name);
  if (v) return Number(v[1]);
  const d = /^D(\d+)/i.exec(name);
  if (d) return 10000 + Number(d[1]);
  return 9999;
}

/** A cut is tied to a particular export. Ignore incomplete records or invalid time ranges. */
function readYoutubeCut(folder: string, exports: FileRef[]): YoutubeCut | undefined {
  try {
    const cut = JSON.parse(readText(path.join(folder, 'YouTube Cuts.json')).replace(/^\uFEFF/, '')) as {
      sourceExport?: string;
      sourceDurationSeconds?: number;
      removed?: RemovedRange[];
    };
    const source = exports.find((file) => 'Exports/' + file.name === cut.sourceExport);
    const duration = cut.sourceDurationSeconds;
    if (!source || typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0 ||
        !Array.isArray(cut.removed) || !cut.removed.length) return;
    let lastEnd = 0;
    let removedSeconds = 0;
    for (const range of cut.removed) {
      if (!range || !Number.isFinite(range.startSeconds) || !Number.isFinite(range.endSeconds) ||
          range.startSeconds < lastEnd || range.endSeconds <= range.startSeconds || range.endSeconds > duration) return;
      removedSeconds += range.endSeconds - range.startSeconds;
      lastEnd = range.endSeconds;
    }
    if (removedSeconds >= duration) return;
    const captions = filesIn(folder, CAPTION_EXTS, readable);
    const publishedCaptions = captions.find((file) => file.name.toLowerCase() === 'youtube cut.srt');
    const removedCaptions = captions.find((file) => file.name.toLowerCase() === 'removed captions.srt');
    return {
      sourcePath: source.path, sourceDurationSeconds: duration, removed: cut.removed,
      ...(publishedCaptions && { publishedCaptions }), ...(removedCaptions && { removedCaptions }),
    };
  } catch {
    return;
  }
}

export function latestYoutubeCut(piece: string, exports: VideoExport[]) {
  if (!exports.length) return;
  try {
    const packaging = safeResolve('projects', path.join(piece, 'Packaging'));
    const versions = subfolders(packaging).filter((name) => /^V\d+/i.test(name))
      .sort((a, b) => versionOrder(b) - versionOrder(a));
    for (const name of versions) {
      const folder = path.join(packaging, name);
      const details = readYoutubeCut(folder, exports);
      if (details) return { versionPath: rel(folder), details };
    }
  } catch { return; }
}

function readPiece(dir: string, kind: Piece['kind'], name: string): Piece {
  const packagingRoot = path.join(dir, 'Packaging');
  const exports = projectExports(rel(dir));
  const versions = subfolders(packagingRoot)
    .filter((v) => /^[VD]\d+/i.test(v) || v.toLowerCase() === 'legacy')
    .sort((a, b) => versionOrder(a) - versionOrder(b))
    .map((v): PackagingVersion => {
      const vDir = path.join(packagingRoot, v);
      const docs = filesDeep(vDir, DOC_EXTS);
      const isNotes = (f: FileRef) => f.name.toLowerCase() === NOTES_FILE.toLowerCase();
      return {
        name: v,
        path: rel(vDir),
        docs: docs.filter((f) => !isNotes(f)),
        notes: docs.find(isNotes) ?? null,
        covers: filesDeep(vDir, IMAGE_EXTS),
        youtubeCut: kind === 'longform' && !/^D\d+/i.test(v) ? readYoutubeCut(vDir, exports) : undefined,
      };
    });
  return {
    kind,
    name,
    path: rel(dir),
    packagingVersion: versions.filter((v) => !/^D\d+/i.test(v.name)).at(-1)?.name ?? null,
    versions,
    drafts: readDrafts(packagingRoot),
    exports,
  };
}

/** The pair a draft conversation was made for, from its Conversation.json or Requests.md (`Pair: TEXT / Title`). */
function readConversationPick(folder: string, savedPick: unknown): BriefPick | null {
  const parsed = parsePicks({ picks: [savedPick] })?.[0];
  if (parsed) return parsed;
  try {
    const requests = readText(path.join(folder, 'Requests.md'));
    const m = /^Pair:\s*(.+?)\s*\/\s*(.+)$/m.exec(requests);
    if (!m) return null;
    const thumbnailText = m[1].trim();
    const title = m[2].trim();
    return title && thumbnailText ? { title, thumbnailText, accent: '', expression: '', background: '', why: '', backedBy: [] } : null;
  } catch {
    return null;
  }
}

function readDraftConversation(folder: string): { ai?: unknown; pick?: unknown; photo?: string; nextPhoto?: string; roundPhotos?: Record<string, string>; roundPackaging?: Record<string, RoundPackaging> } {
  try {
    return JSON.parse(readText(path.join(folder, 'Conversation.json'))) ?? {};
  } catch {
    return {};
  }
}

/** Recover the reference history of drafts made before references were recorded by round. */
function legacyRoundPhotos(requests: string): Record<string, string | null> {
  const rounds = requests.split(/^## (\d+) ?(\(change request from John\)|\(pasted by John\))?\s*$/m);
  const result: Record<string, string | null> = {};
  let photo = /^Photo: ([^\r\n]+)/m.exec(rounds[0])?.[1] ?? null;
  for (let i = 1; i < rounds.length; i += 3) {
    const pasted = rounds[i + 1] === '(pasted by John)';
    const changed = /\r?\n\r?\nNew photo: ([^\r\n]+)(?:\r?\n\r?\nReference images: [^\r\n]+)?\s*$/.exec(rounds[i + 2])?.[1];
    if (!pasted && changed) photo = changed;
    result[rounds[i]] = pasted ? null : photo;
  }
  return result;
}

/** Packaging\Drafts: Brief.md, and one folder per AI conversation with its images and Requests.md. */
function readDrafts(packagingRoot: string): Drafts | null {
  const name = subfolders(packagingRoot).find((f) => f.toLowerCase() === DRAFTS_FOLDER.toLowerCase());
  if (!name) return null;
  const dir = path.join(packagingRoot, name);
  const named = (files: FileRef[], want: string) => files.find((f) => f.name.toLowerCase() === want) ?? null;
  const conversations = subfolders(dir)
    .filter((c) => c.toLowerCase() !== 'research')
    .map((c): DraftConversation => {
    const cDir = path.join(dir, c);
      const info = readDraftConversation(cDir);
      const pick = readConversationPick(cDir, info.pick);
      const images = filesIn(cDir, IMAGE_EXTS).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const requests = named(filesIn(cDir, DOC_EXTS), 'requests.md');
      let legacy: Record<string, string | null> = {};
      if (requests) {
        try { legacy = legacyRoundPhotos(readText(path.join(cDir, requests.name))); } catch { /* older draft has no readable history */ }
      }
      const roundPhotos: Record<string, string | null> = {};
      const roundPicks: Record<string, BriefPick> = {};
      for (const image of images) {
        const number = roundNumber(image.name);
        roundPhotos[image.name] = number ? info.roundPhotos?.[number] ?? legacy[number] ?? null : null;
        if (!number || !info.roundPackaging?.[number]) continue;
        const revised = applyRoundPackaging(pick, info.roundPackaging[number]);
        if (revised) roundPicks[image.name] = revised;
      }
    return {
      name: c,
      path: rel(cDir),
        images,
      requests,
        pick,
        ...(Object.keys(roundPicks).length ? { roundPicks } : {}),
        photo: typeof info.photo === 'string' && info.photo ? info.photo : null,
        nextPhoto: typeof info.nextPhoto === 'string' ? info.nextPhoto : null,
        roundPhotos,
        ai: info.ai === 'codex' || info.ai === 'gemini' ? info.ai : null,
    };
  });
  return { path: rel(dir), brief: named(filesIn(dir, DOC_EXTS), 'brief.md'), picks: readPicks(path.join(dir, PICKS_FILE)), choice: readChoice(path.join(dir, CHOICE_FILE)), conversations };
}

/**
 * Reads one video's folder. `looseKind` says what a folder with Packaging/
 * Exports directly inside it is: an old-style long-form, or a standalone short.
 */
function readVideo(dir: string, name: string, looseKind: 'longform' | 'short' = 'longform'): Video {
  const pieces: Piece[] = [];
  const children = subfolders(dir);
  if (children.includes('Longform')) {
    pieces.push(readPiece(path.join(dir, 'Longform'), 'longform', 'Longform'));
  } else if (children.includes('Packaging') || children.includes('Exports')) {
    pieces.push(readPiece(dir, looseKind, looseKind === 'short' ? name : 'Longform'));
  }
  for (const child of subfolders(path.join(dir, 'Shorts'))) {
    pieces.push(readPiece(path.join(dir, 'Shorts', child), 'short', child));
  }
  if (children.includes('Portrait Longform')) {
    const portraitDir = path.join(dir, 'Portrait Longform');
    const portraitSubs = subfolders(portraitDir);
    if (portraitSubs.includes('Packaging') || portraitSubs.includes('Exports')) {
      pieces.push(readPiece(portraitDir, 'reel', 'Portrait Longform'));
    } else {
      for (const child of portraitSubs) {
        pieces.push(readPiece(path.join(portraitDir, child), 'reel', child));
      }
    }
  }
  return { name, path: rel(dir), pieces };
}

const VIDEO_FOLDERS = ['Longform', 'Shorts', 'Portrait Longform', 'Packaging', 'Exports'];

/** "005A - Night One" -> 005A / Night One; "999-2026-18 - Cafe" -> 999-2026-18 / Cafe; "2026" -> 2026 */
function splitName(folder: string): { number: string | null; title: string } {
  const m = /^(\d\S*)\s+[-–]\s+(.+)$/.exec(folder) ?? PROJECT_RE.exec(folder);
  return m ? { number: m[1], title: m[2] } : { number: null, title: folder };
}

function stats(videos: Video[]) {
  const pieces = videos.flatMap((v) => v.pieces);
  return {
    hasLongform: pieces.some((p) => p.kind === 'longform'),
    longformExported: pieces.some((p) => p.kind === 'longform' && p.exports.length > 0),
    shortCount: pieces.filter((p) => p.kind === 'short').length,
  };
}

/** Where a folder sits: a top-level project, a part of a series, or inside a group like 999 - Shorts. */
type Role = 'top' | 'part' | 'inGroup';

function readNode(dir: string, role: Role): { node: ProjectNode; videos: Video[] } {
  const folder = path.basename(dir);
  const base = { id: rel(dir), ...splitName(folder) };
  const subs = subfolders(dir);

  const leaf = (kind: NodeKind, video: Video) => {
    const s = stats([video]);
    const exported = kind === 'short' ? video.pieces.some((p) => p.exports.length > 0) : s.longformExported;
    return { node: { ...base, kind, ...s, exported, children: [] }, videos: [video] };
  };
  const branch = (kind: NodeKind, children: { node: ProjectNode; videos: Video[] }[]) => {
    const videos = children.flatMap((c) => c.videos);
    const node = { ...base, kind, ...stats(videos), exported: false, children: children.map((c) => c.node) };
    return { node, videos };
  };

  if (role === 'part') return leaf('part', readVideo(dir, folder));

  // A series: "005 - Ayahuasca" holding "005A - ...", "005B - ...".
  const parts = role === 'top' ? subs.filter((d) => SERIES_RE.test(d)) : [];
  if (parts.length) return branch('series', parts.map((p) => readNode(path.join(dir, p), 'part')));

  // An ordinary video folder, or a standalone short inside a group.
  if (subs.length === 0 || subs.some((d) => VIDEO_FOLDERS.includes(d))) {
    return role === 'inGroup' ? leaf('short', readVideo(dir, folder, 'short')) : leaf('project', readVideo(dir, folder));
  }

  // A folder of folders: "999 - Shorts" holding "2026" holding standalone shorts.
  return branch('group', subs.map((d) => readNode(path.join(dir, d), 'inGroup')));
}

/**
 * Reads any folder in the project tree by its relative path, e.g.
 * "022 - Worth Telling Them", "005 - Ayahuasca/005B - Night One" or
 * "999 - Shorts/2026/999-2026-18 - SDAM Cafe Borrone".
 */
export function readProject(id: string): ProjectDetail {
  const segments = id.split('/');
  if (!PROJECT_RE.test(segments[0]) || segments.some((s) => !s || s === '.' || s === '..' || s.includes('\\'))) {
    throw new Error('Not a project folder.');
  }
  const dir = safeResolve('projects', id);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('Project not found.');

  const role: Role =
    segments.length === 1 ? 'top' : segments.length === 2 && SERIES_RE.test(segments[1]) ? 'part' : 'inGroup';
  const { node, videos } = readNode(dir, role);
  return { ...node, path: rel(dir), videos };
}

/**
 * Throws a clear message if a whole library folder can't be read (e.g. Google
 * Drive isn't running), instead of quietly showing an empty list.
 */
export function requireFolder(dir: string, label: string) {
  try {
    if (fs.statSync(dir).isDirectory()) return;
  } catch {
    /* fall through */
  }
  throw new Error(`Can't read the ${label} folder (${dir}). Is Google Drive running?`);
}

/** Every top-level project, with series parts and grouped shorts as children. */
export function listProjects(): ProjectNode[] {
  requireFolder(config.videoProjectsDir, 'Video Projects');
  return subfolders(config.videoProjectsDir)
    .filter((name) => PROJECT_RE.test(name))
    .map((name) => readNode(path.join(config.videoProjectsDir, name), 'top').node);
}

/** The longform piece immediately before this one in episode order, including lettered series parts. */
export function previousLongformPiece(piece: string): string | null {
  const segments = piece.split('/');
  if (segments.at(-1) === 'Longform') segments.pop();
  const current = splitName(segments.at(-1) ?? '').number;
  if (!current || !/^\d+[A-Z]?$/i.test(current) || segments.length > 2) return null;
  const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
  const episodes = subfolders(config.videoProjectsDir).flatMap(folder => {
    const number = splitName(folder).number;
    if (!number || !/^\d+$/.test(number) || Number(number) === 999 || compare(number, current) > 0) return [];
    const children = subfolders(safeResolve('projects', folder));
    const parts = children.filter(child => SERIES_RE.test(child));
    return parts.length ? parts.map(part => `${folder}/${part}`) : [folder];
  }).flatMap(folder => {
    const number = splitName(path.basename(folder)).number;
    return number && compare(number, current) < 0 ? [{ folder, number }] : [];
  })
    .sort((a, b) => compare(b.number, a.number));
  for (const { folder } of episodes) {
    const children = subfolders(safeResolve('projects', folder));
    if (children.includes('Longform')) return `${folder}/Longform`;
    if (children.includes('Packaging') || children.includes('Exports')) return folder;
  }
  return null;
}

/** Choose a cover from saved packaging. Publication notes are evidence for the thumbnail specifically. */
export function packagingThumbnail(piece: string, preferRecorded: boolean): { file: string; version: string; recorded: boolean } | null {
  const root = safeResolve('projects', path.join(piece, 'Packaging'));
  if (!fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return null;
  const versions = subfolders(root).filter(v => /^(?:V\d+|Legacy$)/i.test(v));
  const covers = versions.flatMap(version => {
    const dir = readable(path.join(root, version));
    const folders = subfolders(dir);
    const locations = ['thumbnail', 'covers'].flatMap(name => folders.filter(folder => folder.toLowerCase() === name));
    const cover = [...locations.map(folder => readable(path.join(dir, folder))), dir]
      .flatMap(p => filesIn(p, IMAGE_EXTS, readable)).find(file => /^thumbnail\.(png|jpe?g|webp)$/i.test(file.name));
    if (!cover) return [];
    let notes = '';
    if (preferRecorded) {
      const notesFile = filesIn(dir, DOC_EXTS, readable).find(file => file.name.toLowerCase() === NOTES_FILE.toLowerCase());
      if (notesFile) notes = readText(safeResolve('projects', notesFile.path));
    }
    const dates = [...notes.matchAll(/^\s*On YouTube:[ \t]*(?:from[ \t]+)?(\d{4}-\d{2}-\d{2})(?:[ \t]+\(sent ([^)]+)\))?\.?[ \t]*$/gim)]
      .filter(match => !match[2] || match[2].split(',').some(field => field.trim().toLowerCase() === 'thumbnail'))
      .map(match => match[1]).sort();
    const recordedAt = dates.at(-1) ?? '';
    const draft = /^(?:\uFEFF)?On YouTube:[ \t]*not yet\./im.test(notes);
    return [{ file: safeResolve('projects', cover.path), version, recordedAt, draft }];
  });
  const cover = covers.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)
    || Number(a.draft) - Number(b.draft) || versionOrder(b.version) - versionOrder(a.version))[0];
  return cover ? { file: cover.file, version: cover.version, recorded: !!cover.recordedAt } : null;
}

/** Read the same video tree for the status overview, once for the whole sidebar. */
export function listProjectVideos(): { projectId: string; video: Video }[] {
  requireFolder(config.videoProjectsDir, 'Video Projects');
  return subfolders(config.videoProjectsDir).filter((name) => PROJECT_RE.test(name)).flatMap((name) => {
    const { videos } = readNode(path.join(config.videoProjectsDir, name), 'top');
    return videos.map((video) => ({ projectId: video.path, video }));
  });
}
