import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { setRelatedProject } from './related-projects';
import { parseMode, parseOffset, relatedVideoThumbnails, useVideoThumbnail, type Shape } from './substack-thumbnail';
import { makeTree, removeTree } from './testing';

const VIDEO = '023 - SDAM & Grief';
const WRITING = 'My Wisdom/SDAM & Grief';
let root: string;
let original: { videoProjectsDir: string; writingDir: string };

const packaging = (...parts: string[]) => path.join(root, 'Writing', WRITING, 'Packaging', ...parts);
/** A fake ffmpeg: records the mode and position asked for and writes an image. */
const asked: [string, number][] = [];
const grow: Shape = async (_source, out, mode, offset) => { asked.push([mode, offset]); fs.writeFileSync(out, 'cropped'); };

beforeEach(() => {
  asked.length = 0;
  root = makeTree({
    [`Video Projects/${VIDEO}/Longform/Packaging/V01/Thumbnail/Thumbnail.png`]: 'old-art',
    [`Video Projects/${VIDEO}/Longform/Packaging/V02/Thumbnail/Thumbnail.jpg`]: 'newest-art',
    [`Video Projects/${VIDEO}/Longform/Packaging/V03/YouTube.md`]: '## Title\nNo thumbnail yet\n',
    [`Writing/${WRITING}/Drafts/Draft.docx`]: 'draft',
    [`Writing/${WRITING}/Packaging/V01/Substack.md`]: '## Title\nT\n',
  });
  original = { videoProjectsDir: config.videoProjectsDir, writingDir: config.writingDir };
  config.videoProjectsDir = path.join(root, 'Video Projects');
  config.writingDir = path.join(root, 'Writing');
});

afterEach(() => {
  Object.assign(config, original);
  removeTree(root);
});

describe('related video thumbnails', () => {
  it('lists nothing until a video is linked, then its newest version with a thumbnail', () => {
    expect(relatedVideoThumbnails(WRITING)).toEqual([]);
    setRelatedProject(VIDEO, WRITING, true);
    const [found] = relatedVideoThumbnails(WRITING);
    expect(found).toMatchObject({ video: VIDEO, label: VIDEO, version: 'V02' });
    expect(found.file.path).toBe(`${VIDEO}/Longform/Packaging/V02/Thumbnail/Thumbnail.jpg`);
  });
});

describe('using a video thumbnail for a writing', () => {
  beforeEach(() => setRelatedProject(VIDEO, WRITING, true));
  const cover = () => relatedVideoThumbnails(WRITING)[0].file.path;
  const version = `${WRITING}/Packaging/V01`;

  it('crops it to 1200 x 630, keeps the original in Source and notes where it came from', async () => {
    const made = await useVideoThumbnail(WRITING, version, cover(), undefined, 'crop', 0, grow, new Date(2026, 11, 1));
    expect(asked).toEqual([['crop', 0]]);
    expect(made).toEqual({ path: `${WRITING}/Packaging/V01/Thumbnail/Thumbnail.png`, replaced: false });
    expect(fs.readFileSync(packaging('V01', 'Thumbnail', 'Thumbnail.png'), 'utf8')).toBe('cropped');
    expect(fs.readFileSync(packaging('V01', 'Thumbnail', 'Source', `${VIDEO} V02.jpg`), 'utf8')).toBe('newest-art');
    expect(fs.readFileSync(packaging('V01', 'Notes.md'), 'utf8')).toBe(`Thumbnail from ${VIDEO} V02, cropped to 1200 × 630 on 2026-12-01.\n`);
  });

  it('can fit the whole thumbnail instead, and says so in the notes', async () => {
    await useVideoThumbnail(WRITING, version, cover(), undefined, 'fit', 0, grow, new Date(2026, 11, 1));
    expect(asked).toEqual([['fit', 0]]);
    expect(fs.readFileSync(packaging('V01', 'Notes.md'), 'utf8')).toBe(`Thumbnail from ${VIDEO} V02, fitted whole onto 1200 × 800 with blurred edges on 2026-12-01.\n`);
  });

  it('passes on how far a crop was dragged, and says so in the notes', async () => {
    await useVideoThumbnail(WRITING, version, cover(), undefined, 'crop', 0.03, grow, new Date(2026, 11, 1));
    expect(asked).toEqual([['crop', 0.03]]);
    expect(fs.readFileSync(packaging('V01', 'Notes.md'), 'utf8')).toContain('cropped to 1200 × 630, moved down 3% on 2026-12-01.');
  });

  it('keeps a fitted picture centred, whatever position is sent', async () => {
    await useVideoThumbnail(WRITING, version, cover(), undefined, 'fit', 0.12, grow, new Date(2026, 11, 1));
    expect(asked).toEqual([['fit', 0]]);
    expect(fs.readFileSync(packaging('V01', 'Notes.md'), 'utf8')).toContain('with blurred edges on 2026-12-01.');
  });

  it('keeps a drag within range and refuses a non-number', () => {
    expect([parseOffset(undefined), parseOffset(0.05), parseOffset(-0.5), parseOffset(3)]).toEqual([0, 0.05, -0.1, 0.1]);
    expect(() => parseOffset('far')).toThrow(/number/);
    expect(() => parseOffset(NaN)).toThrow(/number/);
  });

  it('knows only the two modes', () => {
    expect([parseMode(undefined), parseMode('crop'), parseMode('fit')]).toEqual(['crop', 'crop', 'fit']);
    expect(() => parseMode('stretch')).toThrow(/Choose Crop/);
  });

  it('refuses a thumbnail that is not one of the related videos', async () => {
    await expect(useVideoThumbnail(WRITING, version, `${VIDEO}/Longform/Packaging/V01/Thumbnail/Thumbnail.png`, undefined, 'crop', 0, grow)).rejects.toThrow(/related videos/);
    await expect(useVideoThumbnail(WRITING, version, '../../secret.png', undefined, 'crop', 0, grow)).rejects.toThrow(/related videos/);
  });

  it('never replaces a thumbnail unless the page knows which one, and backs the old one up', async () => {
    await useVideoThumbnail(WRITING, version, cover(), undefined, 'crop', 0, grow);
    const file = packaging('V01', 'Thumbnail', 'Thumbnail.png');
    await expect(useVideoThumbnail(WRITING, version, cover(), undefined, 'crop', 0, grow)).rejects.toThrow(/already has/);
    const stat = fs.statSync(file);
    await expect(useVideoThumbnail(WRITING, version, cover(), { size: stat.size + 1, modified: Math.round(stat.mtimeMs) }, 'crop', 0, grow)).rejects.toThrow(/changed/);
    expect(fs.readFileSync(file, 'utf8')).toBe('cropped');

    fs.writeFileSync(file, 'hand-made');
    const now = fs.statSync(file);
    const made = await useVideoThumbnail(WRITING, version, cover(), { size: now.size, modified: Math.round(now.mtimeMs) }, 'crop', 0, grow);
    expect(made.replaced).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe('cropped');
    const backups = fs.readdirSync(packaging('V01', 'Thumbnail', 'Backups'));
    expect(backups).toHaveLength(1);
    expect(fs.readFileSync(packaging('V01', 'Thumbnail', 'Backups', backups[0]), 'utf8')).toBe('hand-made');
  });

  it('only writes into a version of this writing', async () => {
    await expect(useVideoThumbnail(WRITING, `${VIDEO}/Longform/Packaging/V01`, cover(), undefined, 'crop', 0, grow)).rejects.toThrow();
    expect(fs.existsSync(path.join(config.videoProjectsDir, VIDEO, 'Longform', 'Packaging', 'V01', 'Thumbnail', 'Backups'))).toBe(false);
  });
});
