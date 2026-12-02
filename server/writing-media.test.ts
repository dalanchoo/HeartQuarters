// A writing using a related video's assets: fake folders and a real tiny video, so ffmpeg really makes the stills.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { setRelatedProject } from './related-projects';
import { makeTree, removeTree } from './testing';
import { copyClip, relatedPieces, saveStill } from './writing-media';

const VIDEO = '023 - SDAM & Grief';
const WRITING = 'My Wisdom/SDAM & Grief';
const CLIP = `${VIDEO}/Longform/B-Roll/Journal/Journal 1.mp4`;
let root: string;
let original: { videoProjectsDir: string; writingDir: string };

beforeEach(() => {
  root = makeTree({
    [`Video Projects/${VIDEO}/Longform/Packaging/`]: '',
    [`Video Projects/${VIDEO}/Shorts/First Clip/Packaging/`]: '',
    [`Video Projects/${VIDEO}/Longform/B-Roll/notes.txt`]: 'not a video',
    [`Writing/${WRITING}/Drafts/Draft.docx`]: 'draft',
  });
  fs.mkdirSync(path.dirname(path.join(root, 'Video Projects', CLIP)), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=3:r=10', '-pix_fmt', 'yuv420p', path.join(root, 'Video Projects', CLIP)]);
  original = { videoProjectsDir: config.videoProjectsDir, writingDir: config.writingDir };
  config.videoProjectsDir = path.join(root, 'Video Projects');
  config.writingDir = path.join(root, 'Writing');
  setRelatedProject(VIDEO, WRITING, true);
});

afterEach(() => {
  Object.assign(config, original);
  removeTree(root);
});

const media = (...p: string[]) => path.join(root, 'Writing', WRITING, 'Media', ...p);

describe('a writing using its related videos', () => {
  it('lists the longform and shorts of the linked videos', () => {
    expect(relatedPieces(WRITING).map((p) => [p.label, p.kind, p.piece])).toEqual([
      [VIDEO, 'longform', `${VIDEO}/Longform`],
      [VIDEO, 'short', `${VIDEO}/Shorts/First Clip`],
    ]);
  });

  it('saves a still as a PNG in Media, never over an earlier one', async () => {
    const first = await saveStill(WRITING, CLIP, 1.5);
    expect(first).toEqual({ name: 'Journal 1 0-01.png', path: 'Media/Journal 1 0-01.png' });
    expect(fs.readFileSync(media(first.name)).subarray(1, 4).toString()).toBe('PNG');
    expect((await saveStill(WRITING, CLIP, 1.9)).name).toBe('Journal 1 0-01 2.png');
    expect(fs.readdirSync(media())).toHaveLength(2);
  });

  it('refuses a moment past the end, a file that is not a video and a path outside the projects', async () => {
    await expect(saveStill(WRITING, CLIP, 99)).rejects.toThrow(/past the end/);
    await expect(saveStill(WRITING, CLIP, -1)).rejects.toThrow(/Pause the video/);
    await expect(saveStill(WRITING, `${VIDEO}/Longform/B-Roll/notes.txt`, 1)).rejects.toThrow(/not a video/);
    await expect(saveStill(WRITING, '../Writing/x.mp4', 1)).rejects.toThrow();
    await expect(saveStill('My Wisdom/Nope', CLIP, 1)).rejects.toThrow(/Writing folder not found/);
  });

  it('copies one clip into Media, keeping the original and never replacing a copy', () => {
    expect(copyClip(WRITING, CLIP)).toEqual({ name: 'Journal 1.mp4', path: 'Media/Journal 1.mp4' });
    expect(copyClip(WRITING, CLIP).name).toBe('Journal 1 2.mp4');
    expect(fs.existsSync(path.join(root, 'Video Projects', CLIP))).toBe(true);
    expect(fs.statSync(media('Journal 1.mp4')).size).toBe(fs.statSync(path.join(root, 'Video Projects', CLIP)).size);
  });
});
