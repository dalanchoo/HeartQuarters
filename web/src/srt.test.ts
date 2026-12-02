import { describe, expect, it } from 'vitest';
import { parseSrt } from './srt';

describe('parseSrt', () => {
  it('gives each cue its start time and its words on one line', () => {
    const srt = '1\n00:00:01,000 --> 00:00:03,500\nHello there.\n\n8\r\n00:00:22,860 --> 00:00:26,320\nTwo lines\nof words.\n\n9\n01:02:05,000 --> 01:02:07,000\nLate.\n';
    expect(parseSrt(srt)).toEqual([
      { start: '0:01', text: 'Hello there.' },
      { start: '0:22', text: 'Two lines of words.' },
      { start: '1:02:05', text: 'Late.' },
    ]);
  });

  it('gives nothing for text that is not subtitles', () => {
    expect(parseSrt('Just a paragraph.\n\nAnother one.')).toEqual([]);
  });
});
