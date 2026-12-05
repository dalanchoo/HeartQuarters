import type { RemovedRange } from '../../server/projects';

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

/** Resolve a position on the original timeline, in the direction the viewer is scrubbing. */
export function cutSeek(time: number, kept: RemovedRange[], backwards = false) {
  const next = kept.find((part) => time < part.endSeconds);
  if (backwards && (!next || time < next.startSeconds)) {
    const previous = kept.findLast((part) => part.endSeconds <= time);
    if (previous) return { time: Math.max(previous.startSeconds, previous.endSeconds - 0.04), finished: false };
  }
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
