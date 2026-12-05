import type { RemovedRange } from '../../server/projects';

export function isRemovedTime(time: number, removed: RemovedRange[]) {
  return removed.some((range) => range.startSeconds <= time && time < range.endSeconds);
}

/** True when two cut lists describe the same removed ranges (within 0.4s per boundary). */
export function sameCutRanges(a: RemovedRange[], b: RemovedRange[], tolerance = 0.4): boolean {
  if (a.length !== b.length) return false;
  return a.every((r, i) => Math.abs(r.startSeconds - b[i].startSeconds) <= tolerance && Math.abs(r.endSeconds - b[i].endSeconds) <= tolerance);
}

export function keptRanges(duration: number, removed: RemovedRange[]): RemovedRange[] {
  const kept: RemovedRange[] = [];
  let start = 0;
  for (const cut of removed) {
    if (cut.startSeconds > start) kept.push({ startSeconds: start, endSeconds: cut.startSeconds });
    start = cut.endSeconds;
  }
  if (start < duration) kept.push({ startSeconds: start, endSeconds: duration });
  return kept;
}

/** Jump playback forward when its position reaches a removed range. */
export function cutSeek(time: number, kept: RemovedRange[]) {
  const next = kept.find((part) => time < part.endSeconds);
  if (next) return { time: Math.max(time, next.startSeconds), finished: false };
  return { time: kept[kept.length - 1].endSeconds, finished: true };
}

export function cutElapsed(time: number, kept: RemovedRange[]) {
  return kept.reduce((elapsed, part) =>
    elapsed + Math.max(0, Math.min(time, part.endSeconds) - part.startSeconds), 0);
}

export function videoTime(seconds: number, precise = false) {
  const rounded = precise ? Math.round(seconds * 10) / 10 : Math.floor(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded - minutes * 60;
  return minutes + ':' + (precise ? remainder.toFixed(1).padStart(4, '0') : String(remainder).padStart(2, '0'));
}

function parseTimestamp(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length < 1 || parts.length > 3 || parts.some((p) => !/^\d+(?:\.\d+)?$/.test(p))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

/** Parse one or more "start–end" time ranges (M:SS, M:SS.d, H:MM:SS, or seconds) separated by commas or newlines. */
export function parseCutRanges(input: string): RemovedRange[] {
  const entries = input.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  if (!entries.length) throw new Error('Enter at least one removed time range, such as 0:00-0:45.2.');
  return entries.map((entry) => {
    const parts = entry.split(/\s*[-–—]\s*/);
    if (parts.length !== 2) throw new Error(`Could not read time range "${entry}". Use start-end like 0:00-0:45.2.`);
    const startSeconds = parseTimestamp(parts[0]);
    const endSeconds = parseTimestamp(parts[1]);
    if (startSeconds === null || endSeconds === null || endSeconds <= startSeconds) {
      throw new Error(`Invalid time range "${entry}". End time must be after start time.`);
    }
    return { startSeconds, endSeconds };
  });
}
