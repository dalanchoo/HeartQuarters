// Tests for Substack packaging draft thumbnails: installing, generating for a missing draft, and changing via conversation.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import type { MakeImage } from './image-ai';
import { buildDocx } from './script';
import { changeDraftImage, installDraftThumbnail, makeDraftThumbnail } from './substack-draft-image';
import type { Shape } from './substack-thumbnail';
import { makeTree, removeTree } from './testing';

const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

const fakeShape: Shape = async (source, out) => {
  fs.copyFileSync(source, out);
};

describe('Substack draft thumbnails', () => {
  let tmp: string;
  let savedWriting: string;
  let savedProjects: string;
  const PIECE = 'My Wisdom/Test Post';

  beforeEach(() => {
    tmp = makeTree({
      'Projects/': '',
      [`Writing/${PIECE}/Drafts/`]: '',
      [`Writing/${PIECE}/Packaging/D01/Substack.md`]: '# Substack Info\n\n## Title\nTest Post\n\n## Thumbnail Text\nHOLD ON\n\n## Thumbnail Idea\nWarm light\n',
      [`Writing/${PIECE}/Packaging/D01/Notes.md`]: 'On Substack: not yet.\n',
    });
    fs.writeFileSync(path.join(tmp, 'Writing', PIECE, 'Drafts', 'Post.docx'), buildDocx('<p>Some post content.</p>'));
    savedWriting = config.writingDir;
    savedProjects = config.videoProjectsDir;
    config.writingDir = path.join(tmp, 'Writing');
    config.videoProjectsDir = path.join(tmp, 'Projects');
  });

  afterEach(() => {
    config.writingDir = savedWriting;
    config.videoProjectsDir = savedProjects;
    removeTree(tmp);
  });

  it('installs a generated image as the draft thumbnail and backs up any previous one', async () => {
    const convDir = path.join(tmp, 'Writing', PIECE, 'Packaging', 'Thumbnail Drafts', 'ChatGPT 01');
    fs.mkdirSync(convDir, { recursive: true });
    fs.writeFileSync(path.join(convDir, '01.png'), PNG_BYTES);
    fs.writeFileSync(path.join(convDir, '02.png'), Buffer.concat([PNG_BYTES, Buffer.from([9])]));

    await installDraftThumbnail(PIECE, 'D01', `${PIECE}/Packaging/Thumbnail Drafts/ChatGPT 01/01.png`, fakeShape, new Date('2026-12-04T12:00:00Z'));
    const thumbFile = path.join(tmp, 'Writing', PIECE, 'Packaging', 'D01', 'Thumbnail', 'Thumbnail.png');
    expect(fs.readFileSync(thumbFile)).toEqual(PNG_BYTES);

    await installDraftThumbnail(PIECE, 'D01', `${PIECE}/Packaging/Thumbnail Drafts/ChatGPT 01/02.png`, fakeShape, new Date('2026-12-04T12:05:00Z'));
    expect(fs.readFileSync(thumbFile)).toEqual(Buffer.concat([PNG_BYTES, Buffer.from([9])]));
    const backups = fs.readdirSync(path.join(tmp, 'Writing', PIECE, 'Packaging', 'D01', 'Thumbnail', 'Backups'));
    expect(backups.length).toBe(1);
  });

  it('generates a missing draft thumbnail and replaces it on a change request', async () => {
    expect(() => makeDraftThumbnail(PIECE, 'D01', 'claude')).toThrow(/ChatGPT or Gemini/);

    const emptyDraft = `${PIECE}/Packaging/D02`;
    fs.mkdirSync(path.join(tmp, 'Writing', emptyDraft), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'Writing', emptyDraft, 'Substack.md'), '# Substack Info\n\n## Title\n\n');
    expect(() => makeDraftThumbnail(PIECE, 'D02', 'codex')).toThrow(/no title/);

    let call = 0;
    const fakeMake: MakeImage = async (_ai, _prompt, cwd, out) => {
      call++;
      const target = path.join(cwd, out);
      fs.writeFileSync(target, Buffer.concat([PNG_BYTES, Buffer.from([call])]));
      return { image: target, session: `sess-${call}` };
    };

    const made = makeDraftThumbnail(PIECE, 'D01', 'codex', '', fakeMake, fakeShape);
    await made.finished;
    expect(made.job.state).toBe('done');
    const thumbFile = path.join(tmp, 'Writing', PIECE, 'Packaging', 'D01', 'Thumbnail', 'Thumbnail.png');
    expect(fs.readFileSync(thumbFile)).toEqual(Buffer.concat([PNG_BYTES, Buffer.from([1])]));

    const changed = changeDraftImage(PIECE, `${PIECE}/Packaging/Thumbnail Drafts/ChatGPT 01`, 'Make it brighter', fakeMake, {}, fakeShape);
    await changed.finished;
    expect(changed.job.state).toBe('done');
    expect(fs.readFileSync(thumbFile)).toEqual(Buffer.concat([PNG_BYTES, Buffer.from([2])]));
    const backups = fs.readdirSync(path.join(tmp, 'Writing', PIECE, 'Packaging', 'D01', 'Thumbnail', 'Backups'));
    expect(backups.length).toBe(1);
  });
});
