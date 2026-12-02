// The media of a video project that HeartQuarters can show and play: its raw takes, B-Roll, graded B-Roll, motion graphics,
// backgrounds, audio and transcripts. Read only; nothing here changes the Drive.
import fs from 'node:fs';
import path from 'node:path';
import { config, safeResolve } from './config.js';
import { readable } from './safe-files.js';

export type AssetKind = 'video' | 'audio' | 'text';
export interface AssetFile { name: string; path: string; size: number; modified: number }
export interface AssetGroup { id: string; title: string; kind: AssetKind; files: AssetFile[] }

const VIDEO = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv']);
const AUDIO = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac']);
const TEXT = new Set(['.txt', '.srt', '.md']);
const MAX_FILES = 300;
const MAX_DEPTH = 3;

/** Where each group lives inside a piece's folder (the first folders that exist are used; "B Roll" is an older spelling). */
const GROUPS: { id: string; title: string; kind: AssetKind; folders: string[] }[] = [
  { id: 'raw', title: 'Raw Takes', kind: 'video', folders: ['Raw'] },
  { id: 'broll', title: 'B-Roll', kind: 'video', folders: ['B-Roll', 'B Roll'] },
  { id: 'graded', title: 'B-Roll Graded', kind: 'video', folders: ['Intermediate/B-Roll Graded'] },
  { id: 'motion', title: 'Motion Graphics', kind: 'video', folders: ['Intermediate/Motion Graphics'] },
  { id: 'background', title: 'Backgrounds', kind: 'video', folders: ['Intermediate/Background'] },
  { id: 'audio', title: 'Audio', kind: 'audio', folders: ['Audio'] },
  { id: 'transcripts', title: 'Transcripts', kind: 'text', folders: ['Subtitles', 'Intermediate/Transcript'] },
];

const EXTS: Record<AssetKind, Set<string>> = { video: VIDEO, audio: AUDIO, text: TEXT };

function walk(dir: string, base: string, exts: Set<string>, projectsRel: (full: string) => string, depth = 0, out: AssetFile[] = []): AssetFile[] {
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const e of entries) {
    if (out.length >= MAX_FILES) break;
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) {
      if (depth < MAX_DEPTH) walk(full, base, exts, projectsRel, depth + 1, out);
    } else if (e.isFile() && exts.has(path.extname(e.name).toLowerCase())) {
      try {
        const st = fs.statSync(readable(full));
        out.push({ name: path.relative(base, full).split(path.sep).join('/'), path: projectsRel(full), size: st.size, modified: Math.round(st.mtimeMs) });
      } catch { /* a file that can't be read is left out */ }
    }
  }
  return out;
}

/** The groups of a piece (a longform's or short's folder, relative to the projects root) that have files. */
export function pieceAssets(piece: string): AssetGroup[] {
  const root = safeResolve('projects', piece);
  const projectsRel = (full: string) => path.relative(config.videoProjectsDir, full).split(path.sep).join('/');
  const groups: AssetGroup[] = [];
  for (const g of GROUPS) {
    const files: AssetFile[] = [];
    for (const folder of g.folders) {
      const dir = path.join(root, ...folder.split('/'));
      const found = walk(dir, dir, EXTS[g.kind], projectsRel);
      // A transcript folder's files are told apart by their folder name.
      files.push(...(g.id === 'transcripts' ? found.map((f) => ({ ...f, name: `${path.basename(dir)}/${f.name}` })) : found));
    }
    if (files.length) groups.push({ id: g.id, title: g.title, kind: g.kind, files: files.slice(0, MAX_FILES) });
  }
  return groups;
}
