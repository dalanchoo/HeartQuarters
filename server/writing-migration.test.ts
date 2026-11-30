import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { applyWritingMigration, planWritingMigration } from './writing-migration';
import { readWriting } from './writing';
import { makeTree, removeTree } from './testing';

let tmp: string;
let oldDir: string;

beforeEach(() => {
  tmp = makeTree({
    'Writing/My Journey/2022-02 – Kinbaku/Drafts/Kinbaku.docx': 'doc',
    'Writing/My Journey/2022-02 – Kinbaku/Substack Metadata/stackimage_420x300 (2).png': 'only',
    'Writing/My Wisdom/NVC/Substack Metadata/Preview.png': 'final',
    'Writing/My Wisdom/NVC/Substack Metadata/Preview Full Size.png': 'big',
    'Writing/My Journey/2025-06 - Ocean/Substack Metadata/Covers/Thumbnail.jpg': 'a',
    'Writing/My Journey/2025-06 - Ocean/Substack Metadata/Covers/Thumbnail.png': 'b',
    'Writing/My Journey/2025-06 - Ocean/Substack Metadata/Covers/Source/Thumbnail.psd': 'psd',
    'Writing/My Wisdom/You Said It/Substack Metadata/Covers/Thumbnail.jpg': 'cover',
    'Writing/My Wisdom/You Said It/Substack Metadata/Covers/Source/Gemini 4.png': 'art',
    'Writing/My Wisdom/You Said It/Substack Metadata/Clip.mp4': 'video',
    'Writing/My Reflections/Hulks/Substack Metadata/Manual.png': 'manual',
    'Writing/My Reflections/Hulks/Substack Metadata/Manual Raw.png': 'raw',
    'Writing/My Reflections/Done/Substack Metadata/Preview.png': 'p',
    'Writing/My Reflections/Done/Packaging/V01/Substack.md': '## Title',
    'Writing/My Journey/@ My Journey Overview/Substack Metadata/Preview.png': 'overview',
    'Writing/My Wisdom/No Images/Drafts/a.docx': 'doc',
  });
  oldDir = config.writingDir;
  config.writingDir = path.join(tmp, 'Writing');
});

afterEach(() => {
  config.writingDir = oldDir;
  removeTree(tmp);
});

const byId = (plans: ReturnType<typeof planWritingMigration>) => Object.fromEntries(plans.map((p) => [p.id, p]));

describe('moving Substack Metadata into Packaging', () => {
  it('previews without changing anything', () => {
    const plans = byId(planWritingMigration());
    expect(plans['My Journey/2022-02 – Kinbaku']).toMatchObject({ status: 'move', thumbnail: 'stackimage_420x300 (2).png' });
    expect(plans['My Wisdom/NVC'].moves).toEqual([
      { from: 'Substack Metadata/Preview Full Size.png', to: 'Packaging/V01/Thumbnail/Source/Preview Full Size.png' },
      { from: 'Substack Metadata/Preview.png', to: 'Packaging/V01/Thumbnail/Thumbnail.png' },
    ]);
    expect(plans['My Wisdom/You Said It'].moves).toContainEqual({ from: 'Substack Metadata/Clip.mp4', to: 'Video/Clip.mp4' });
    expect(plans['My Journey/2025-06 - Ocean']).toMatchObject({ status: 'choose', candidates: ['Covers/Thumbnail.jpg', 'Covers/Thumbnail.png'] });
    expect(plans['My Reflections/Hulks'].status).toBe('choose');
    expect(plans['My Reflections/Done']).toMatchObject({ status: 'skip', reason: 'Already has Packaging.' });
    expect(plans['My Wisdom/No Images']).toMatchObject({ status: 'skip' });
    expect(plans['My Journey/@ My Journey Overview']).toBeUndefined();
    expect(fs.existsSync(path.join(config.writingDir, 'My Wisdom', 'NVC', 'Packaging'))).toBe(false);
  });

  it('moves the files, keeps every byte, and uses a chosen image', () => {
    const plans = byId(applyWritingMigration({ 'My Reflections/Hulks': 'Manual.png' }, new Date(2026, 10, 29)));
    expect(plans['My Reflections/Hulks'].status).toBe('move');
    expect(plans['My Journey/2025-06 - Ocean'].status).toBe('choose');

    const nvc = path.join(config.writingDir, 'My Wisdom', 'NVC');
    expect(fs.existsSync(path.join(nvc, 'Substack Metadata'))).toBe(false);
    expect(fs.readFileSync(path.join(nvc, 'Packaging/V01/Thumbnail/Thumbnail.png'), 'utf8')).toBe('final');
    expect(fs.readFileSync(path.join(nvc, 'Packaging/V01/Thumbnail/Source/Preview Full Size.png'), 'utf8')).toBe('big');
    expect(fs.readFileSync(path.join(nvc, 'Packaging/V01/Notes.md'), 'utf8')).toBe('Moved from Substack Metadata on 2026-11-29. The thumbnail was Preview.png.\n');
    expect(readWriting('My Wisdom/NVC').previews[0].path).toBe('My Wisdom/NVC/Packaging/V01/Thumbnail/Thumbnail.png');

    const said = path.join(config.writingDir, 'My Wisdom', 'You Said It');
    expect(fs.readFileSync(path.join(said, 'Video/Clip.mp4'), 'utf8')).toBe('video');
    expect(fs.readFileSync(path.join(said, 'Packaging/V01/Thumbnail/Thumbnail.jpg'), 'utf8')).toBe('cover');
    expect(fs.readFileSync(path.join(said, 'Packaging/V01/Thumbnail/Source/Gemini 4.png'), 'utf8')).toBe('art');

    expect(fs.readFileSync(path.join(config.writingDir, 'My Reflections/Hulks/Packaging/V01/Thumbnail/Thumbnail.png'), 'utf8')).toBe('manual');
    // Untouched: waiting for a choice, already packaged, the overview.
    expect(fs.existsSync(path.join(config.writingDir, 'My Journey/2025-06 - Ocean/Substack Metadata/Covers/Thumbnail.png'))).toBe(true);
    expect(fs.existsSync(path.join(config.writingDir, 'My Reflections/Done/Substack Metadata/Preview.png'))).toBe(true);
    expect(fs.existsSync(path.join(config.writingDir, 'My Journey/@ My Journey Overview/Substack Metadata/Preview.png'))).toBe(true);

    // Running it again changes nothing more.
    expect(byId(applyWritingMigration())['My Wisdom/NVC']).toMatchObject({ status: 'skip' });
  });

  it('refuses a choice that is not one of the images, and a target that already exists', () => {
    expect(byId(planWritingMigration({ 'My Reflections/Hulks': '../Drafts/x.png' }))['My Reflections/Hulks'].status).toBe('skip');
    fs.mkdirSync(path.join(config.writingDir, 'My Wisdom/You Said It/Video'));
    fs.writeFileSync(path.join(config.writingDir, 'My Wisdom/You Said It/Video/Clip.mp4'), 'other');
    expect(byId(planWritingMigration())['My Wisdom/You Said It']).toMatchObject({ status: 'skip', reason: 'Video/Clip.mp4 already exists.' });
  });

  it('refuses a junction inside Substack Metadata', () => {
    const outside = path.join(tmp, 'Elsewhere');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(config.writingDir, 'My Wisdom/NVC/Substack Metadata/Linked'), 'junction');
    expect(byId(planWritingMigration())['My Wisdom/NVC']).toMatchObject({ status: 'skip' });
  });
});
