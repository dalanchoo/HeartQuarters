import { describe, expect, it } from 'vitest';
import { parseCues } from './captionCompare';
import { isRemovedTime, keptRanges } from './cutTimeline';
import { captionAt, sourceTimedCaptions } from './playbackCaptions';

describe('playback captions', () => {
  it('reads short WebVTT, SRT, and legacy SBV timestamps', () => {
    const sample = 'WEBVTT\n\n00:00.250 --> 00:01.000\n<i>Opening</i>\n\n'
      + '00:00:02,000 --> 00:00:03,000\nCut words\n\n'
      + '0:00:04.000,0:00:05.000\nAnother cue\n';
    const cues = parseCues(sample);
    expect(captionAt(cues, 0.5)).toBe('Opening');
    expect(captionAt(cues, 2.5)).toBe('Cut words');
    expect(captionAt(cues, 4.5)).toBe('Another cue');
    expect(captionAt(cues, 5)).toBe('');
  });

  it('maps published captions around an opening trim and an interior cut', () => {
    const removed = [{ startSeconds: 0, endSeconds: 2 }, { startSeconds: 5, endSeconds: 8 }];
    const kept = keptRanges(12, removed);
    const cues = sourceTimedCaptions([{ start: 2, end: 4, text: 'Spans the join' }], kept);
    expect(cues).toEqual([
      { start: 4, end: 5, text: 'Spans the join' },
      { start: 8, end: 9, text: 'Spans the join' },
    ]);
    expect(isRemovedTime(5, removed)).toBe(true);
    expect(isRemovedTime(8, removed)).toBe(false);
    expect(captionAt(cues, 6)).toBe('');
    expect(captionAt([...cues, { start: 5.5, end: 7.5, text: 'Removed words' }], 6)).toBe('Removed words');
  });
});
