import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config.js';
import { readSocialLinks, saveSocialLink } from './social-links.js';
import { makeTree, removeTree } from './testing.js';

let root: string;
let previous: string;

beforeEach(() => {
  root = makeTree({
    'Projects/022 - Test/Shorts/022_S01 - Clip/Packaging/V01/YouTube.md': '',
    'Outside/': '',
  });
  previous = config.videoProjectsDir;
  config.videoProjectsDir = path.join(root, 'Projects');
});

afterEach(() => {
  config.videoProjectsDir = previous;
  removeTree(root);
});

describe('social-links', () => {
  it('reads null when neither link file exists', () => {
    expect(readSocialLinks('022 - Test/Shorts/022_S01 - Clip')).toEqual({ instagram: null, tiktok: null });
    expect(fs.existsSync(path.join(root, 'Projects/022 - Test/Shorts/022_S01 - Clip/Instagram Link.txt'))).toBe(false);
  });

  it('saves, reads, skips, and clears Instagram Link.txt and TikTok Link.txt', () => {
    const piece = '022 - Test/Shorts/022_S01 - Clip';
    const igUrl = 'https://www.instagram.com/reel/ABC123xyz/';
    const ttUrl = 'https://www.tiktok.com/@heartmindfusion/video/7123456789012345678';

    expect(saveSocialLink(piece, 'instagram', igUrl)).toEqual({ instagram: igUrl, tiktok: null });
    expect(fs.readFileSync(path.join(root, 'Projects', piece, 'Instagram Link.txt'), 'utf8')).toBe(`${igUrl}\n`);

    expect(saveSocialLink(piece, 'tiktok', ttUrl)).toEqual({ instagram: igUrl, tiktok: ttUrl });
    expect(fs.readFileSync(path.join(root, 'Projects', piece, 'TikTok Link.txt'), 'utf8')).toBe(`${ttUrl}\n`);

    expect(saveSocialLink(piece, 'tiktok', 'SKIP')).toEqual({ instagram: igUrl, tiktok: 'skip' });
    expect(fs.readFileSync(path.join(root, 'Projects', piece, 'TikTok Link.txt'), 'utf8')).toBe('skip\n');

    expect(saveSocialLink(piece, 'instagram', '')).toEqual({ instagram: null, tiktok: 'skip' });
    expect(fs.existsSync(path.join(root, 'Projects', piece, 'Instagram Link.txt'))).toBe(false);
  });

  it('rejects invalid or wrong-platform URLs', () => {
    const piece = '022 - Test/Shorts/022_S01 - Clip';

    expect(() => saveSocialLink(piece, 'instagram', 'https://www.tiktok.com/@user/video/123')).toThrow(/Instagram/);
    expect(() => saveSocialLink(piece, 'tiktok', 'https://www.instagram.com/reel/123/')).toThrow(/TikTok/);
    expect(() => saveSocialLink(piece, 'instagram', 'not a url')).toThrow(/valid Instagram/);
  });

  it('refuses to read or write through a junction', () => {
    fs.symlinkSync(
      path.join(root, 'Outside'),
      path.join(root, 'Projects/022 - Test/Shorts/022_S02 - Linked'),
      'junction',
    );

    expect(() => saveSocialLink('022 - Test/Shorts/022_S02 - Linked', 'instagram', 'https://www.instagram.com/reel/OK/')).toThrow(/shortcut|link|outside/i);
  });
});
