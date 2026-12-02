// Makes a real, tiny ProRes video with a see-through part, then a browser-friendly copy of it with the real FFmpeg.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeTree, removeTree } from './testing';
import { previewArgs, videoPreview } from './video-preview';

let root: string;
let source: string;

beforeAll(() => {
  root = makeTree({ 'keep.txt': 'x' });
  source = path.join(root, 'graphic.mov');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red@0.5:s=320x180:d=1:r=10', '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', source]);
});
afterAll(() => removeTree(root));

describe('videoPreview', () => {
  it('makes an H.264 MP4 copy, keeps it for the next ask, and leaves the original alone', async () => {
    const before = fs.statSync(source).mtimeMs;
    const copy = await videoPreview(source);
    expect(copy.endsWith('.mp4')).toBe(true);
    const head = fs.readFileSync(copy).subarray(4, 8).toString();
    expect(head).toBe('ftyp');
    const codec = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', copy]).toString().trim();
    expect(codec).toBe('h264');
    expect(await videoPreview(source)).toBe(copy);
    expect(fs.statSync(source).mtimeMs).toBe(before);
  }, 60000);

  it('says why a video could not be made into a preview', async () => {
    const bad = path.join(root, 'broken.mov');
    fs.writeFileSync(bad, 'not a video');
    await expect(videoPreview(bad)).rejects.toThrow(/Couldn't make a preview/);
  });

  it('puts the see-through parts over a dark fill', () => {
    expect(previewArgs('a.mov', 'b.mp4').join(' ')).toContain('drawbox=x=0:y=0:w=iw:h=ih:color=0x2b2b2b:t=fill');
  });
});
