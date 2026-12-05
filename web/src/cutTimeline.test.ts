import { describe, expect, it } from 'vitest';
import { cutElapsed, cutSeek, keptRanges, parseCutRanges, sameCutRanges, videoTime } from './cutTimeline';

describe('YouTube cut timeline', () => {
  const kept = keptRanges(100, [
    { startSeconds: 0, endSeconds: 10 },
    { startSeconds: 30, endSeconds: 40 },
    { startSeconds: 40, endSeconds: 50 },
    { startSeconds: 90, endSeconds: 100 },
  ]);

  it('starts after the opening trim and skips consecutive removed ranges during playback', () => {
    expect(cutSeek(0, kept)).toEqual({ time: 10, finished: false });
    expect(cutSeek(30, kept)).toEqual({ time: 50, finished: false });
    expect(cutSeek(20, kept)).toEqual({ time: 20, finished: false });
  });

  it('freezes elapsed time across removed material and finishes before a tail cut', () => {
    expect(cutElapsed(35, kept)).toBe(20);
    expect(cutElapsed(50, kept)).toBe(20);
    expect(cutElapsed(55, kept)).toBe(25);
    expect(cutSeek(95, kept)).toEqual({ time: 90, finished: true });
    expect(cutElapsed(100, kept)).toBe(60);
    expect(videoTime(78.7, true)).toBe('1:18.7');
  });

  it('parses comma- and newline-separated cut ranges and rejects invalid ranges', () => {
    expect(parseCutRanges('0:00-0:45.2, 1:07.6–1:18.7')).toEqual([
      { startSeconds: 0, endSeconds: 45.2 },
      { startSeconds: 67.6, endSeconds: 78.7 },
    ]);
    expect(parseCutRanges('1:02:03.5 - 1:02:15\n5 - 10')).toEqual([
      { startSeconds: 3723.5, endSeconds: 3735 },
      { startSeconds: 5, endSeconds: 10 },
    ]);
    expect(() => parseCutRanges('')).toThrow();
    expect(() => parseCutRanges('0:20-0:10')).toThrow();
  });

  it('recognizes matching cut ranges within tolerance', () => {
    expect(sameCutRanges(
      [{ startSeconds: 0, endSeconds: 45.2 }, { startSeconds: 67.6, endSeconds: 78.7 }],
      [{ startSeconds: 0, endSeconds: 45.2 }, { startSeconds: 67.3, endSeconds: 78.4 }],
    )).toBe(true);
    expect(sameCutRanges(
      [{ startSeconds: 0, endSeconds: 45.2 }],
      [{ startSeconds: 0, endSeconds: 45.2 }, { startSeconds: 67.3, endSeconds: 78.4 }],
    )).toBe(false);
  });
});
