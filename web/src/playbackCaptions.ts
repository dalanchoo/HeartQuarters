import type { RemovedRange } from '../../server/projects';
import type { Cue } from './captionCompare';

/** Expand published caption times onto the source timeline, leaving gaps at every cut. */
export function sourceTimedCaptions(cues: Cue[], kept: RemovedRange[]): Cue[] {
  const mapped: Cue[] = [];
  let publishedStart = 0;
  for (const part of kept) {
    const offset = part.startSeconds - publishedStart;
    const publishedEnd = publishedStart + part.endSeconds - part.startSeconds;
    for (const cue of cues) {
      const start = Math.max(cue.start, publishedStart);
      const end = Math.min(cue.end, publishedEnd);
      if (start < end) mapped.push({ start: start + offset, end: end + offset, text: cue.text });
    }
    publishedStart = publishedEnd;
  }
  return mapped;
}

export function captionAt(cues: Cue[], time: number) {
  return cues.filter((cue) => cue.start <= time && time < cue.end)
    .map((cue) => cue.text.replace(/<[^>]*>/g, '')).join(' ');
}
