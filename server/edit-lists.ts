import fs from 'node:fs';
import path from 'node:path';
import { safeResolve } from './config.js';
import { readable, readText } from './safe-files.js';

// What the longform-edit skill asks John to add to a video: the B-roll still missing (its wish list, in
// Longform\AI\broll.md) and the music to make in Suno (Longform\AI\Music brief (Suno) - <video>.md). The AI writes both
// files while editing; the Generate Video section shows them so John can consider them (John, 2026-11-30).

export interface EditList {
  /** The file's name inside Longform\AI, for John to find it. */
  file: string;
  /** Markdown to show. */
  text: string;
  /** How many shots (B-roll) or tracks (music) it lists, for the section's summary. */
  count: number;
  /** When the file was last changed (ISO). */
  changed: string;
}

export interface EditLists {
  broll: EditList | null;
  music: EditList | null;
}

/**
 * Just the wish-list part of broll.md: from the last heading with "missing" or "wish" in it (the most specific one; the
 * file's title is often "B-roll catalogue and wish list") to the next heading of that level.
 */
export function wishListPart(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const matches = lines.map((l, i) => (/^#{1,6}\s/.test(l) && /missing|wish/i.test(l) ? i : -1)).filter((i) => i >= 0);
  const start = matches.length ? matches[matches.length - 1] : -1;
  if (start < 0) return markdown.trim();
  const level = lines[start].match(/^#+/)![0].length;
  const end = lines.findIndex((l, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim();
}

/** The file without its "# Title" line at the top: the page's section heading already names it. */
export function withoutTitle(markdown: string): string {
  return markdown.replace(/^\s*#\s[^\n]*\n/, '').trim();
}

/** The shots in a wish list: numbered or bulleted lines at the left margin. */
export function countItems(markdown: string): number {
  return markdown.split(/\r?\n/).filter((l) => /^(\d+[.)]|[-*])\s+\S/.test(l)).length;
}

/** The tracks in a music brief: its numbered headings ("## 1. Different grief — 0:00 to 3:24"). */
export function countTracks(markdown: string): number {
  return markdown.split(/\r?\n/).filter((l) => /^#{2,6}\s+\d+[.)]?\s/.test(l)).length;
}

function readList(file: string, part: (text: string) => string, count: (text: string) => number): EditList {
  const text = part(readText(readable(file)));
  return { file: path.basename(file), text, count: count(text), changed: fs.statSync(file).mtime.toISOString() };
}

/** The B-roll wish list and the music brief for one video, or null for each that isn't there yet. */
export function editLists(video: string): EditLists {
  if (!video) throw new Error('No video given.');
  const ai = safeResolve('projects', path.join(video, 'Longform', 'AI'));
  if (!fs.existsSync(ai)) return { broll: null, music: null };
  const broll = path.join(ai, 'broll.md');
  const brief = fs
    .readdirSync(ai)
    .filter((f) => /^music brief.*\.md$/i.test(f) && !/template/i.test(f))
    .sort()
    .map((f) => path.join(ai, f))[0];
  return {
    broll: fs.existsSync(broll) ? readList(broll, wishListPart, countItems) : null,
    music: brief ? readList(brief, withoutTitle, countTracks) : null,
  };
}
