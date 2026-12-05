import { describe, expect, it } from 'vitest';
import { cutElapsed, cutSeek, keptRanges, videoTime } from './cutTimeline';

describe('YouTube cut timeline', () => {
  const kept = keptRanges(100, [
    { startSeconds: 0, endSeconds: 10 },
    { startSeconds: 30, endSeconds: 40 },
    { startSeconds: 40, endSeconds: 50 },
    { startSeconds: 90, endSeconds: 100 },
  ]);

  it('starts after the opening trim and skips consecutive removed ranges in either direction', () => {
    expect(cutSeek(0, kept)).toEqual({ time: 10, finished: false });
    expect(cutSeek(30, kept)).toEqual({ time: 50, finished: false });
    expect(cutSeek(49, kept, true)).toEqual({ time: 29.96, finished: false });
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
});
