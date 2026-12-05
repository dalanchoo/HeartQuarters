import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeAudioPcm8k, detectAudioCuts } from './cut-detect';
import { makeTree, removeTree } from './testing';

let tmp = '';
afterEach(() => { if (tmp) removeTree(tmp); tmp = ''; });

describe('automatic audio cut detection', () => {
  it('detects opening, middle, and tail cuts from real FFmpeg-decoded audio', async () => {
    tmp = makeTree({});
    const full = path.join(tmp, 'full.wav');
    const trimmed = path.join(tmp, 'trimmed.wav');

    // Generate 30s of speech-like varying-amplitude noise so each second has a distinct envelope.
    execFileSync('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'anoisesrc=d=30:c=pink:r=8000',
      '-af', "volume='0.5+0.45*sin(2*PI*t*1.3)*cos(2*PI*t*0.37)':eval=frame",
      '-ar', '8000', '-ac', '1', full,
    ]);

    // Trim out 0..4.5s, 14.0..19.2s, and 27.0..30.0s (keeping 4.5..14.0s and 19.2..27.0s).
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', full,
      '-filter_complex', '[0:a]atrim=start=4.5:end=14.0,asetpts=PTS-STARTPTS[a];[0:a]atrim=start=19.2:end=27.0,asetpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=0:a=1[out]',
      '-map', '[out]', '-ar', '8000', '-ac', '1', trimmed,
    ]);

    const localPcm = await decodeAudioPcm8k(full);
    const ytPcm = await decodeAudioPcm8k(trimmed);
    const result = detectAudioCuts(localPcm, ytPcm);

    expect(result.removed).toHaveLength(3);
    expect(result.removed[0].startSeconds).toBe(0);
    expect(Math.abs(result.removed[0].endSeconds - 4.5)).toBeLessThanOrEqual(0.25);
    expect(Math.abs(result.removed[1].startSeconds - 14.0)).toBeLessThanOrEqual(0.25);
    expect(Math.abs(result.removed[1].endSeconds - 19.2)).toBeLessThanOrEqual(0.25);
    expect(Math.abs(result.removed[2].startSeconds - 27.0)).toBeLessThanOrEqual(0.25);
    expect(Math.abs(result.removed[2].endSeconds - 30.0)).toBeLessThanOrEqual(0.25);
  });
});
