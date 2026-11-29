import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { createWriting, draftHtml, draftText, listWriting, openDraftInWord, readWriting, saveSubstackLink, SUBSTACK_LINK_FILE } from './writing';
import { makeTree, removeTree } from './testing';

let tmp: string;
let oldDir: string;

beforeEach(() => {
  tmp = makeTree({
    'Writing/My Journey/2026-02 – Story/Drafts/v1.docx': 'doc',
    'Writing/My Journey/2026-02 – Story/Drafts/~$v1.docx': 'lock',
    'Writing/My Journey/2026-02 – Story/Drafts/good.gdoc': JSON.stringify({ doc_id: 'Abc_123-xyz' }),
    'Writing/My Journey/2026-02 – Story/Drafts/bad.gdoc': JSON.stringify({ doc_id: 'bad/../../evil' }),
    'Writing/My Journey/2026-02 – Story/Substack Metadata/Preview.png': 'preview',
    'Writing/My Journey/2026-02 – Story/Substack Metadata 2.png': 'not-preview',
    'Writing/My Journey/2026-02 – Story/photo.jpg': 'photo',
    'Writing/My Reflections/Other/Drafts/a.docx': 'doc',
  });
  oldDir = config.writingDir;
  config.writingDir = path.join(tmp, 'Writing');
});

describe('new Substack writing', () => {
  it('creates a blank Word draft and can still read it after deleting app data', async () => {
    const data = path.join(tmp, 'data');
    fs.mkdirSync(data);
    const piece = createWriting('My Journey', '  First Sentence  ', '2028-02-29');
    expect(piece).toMatchObject({
      id: 'My Journey/2028-02-29 - First Sentence', title: 'First Sentence', date: '2028-02-29', draftCount: 1,
    });
    expect(listWriting()[0].pieces).toContainEqual(piece);
    removeTree(data);
    const [draft] = readWriting(piece.id).drafts;
    expect(draft.name).toBe('Drafts/Draft.docx');
    expect(await draftText(draft.path)).toBe('');
    expect(await draftHtml(draft.path)).toBe('');
  });

  it('supports title-only and month-only pieces', () => {
    expect(createWriting('My Wisdom', 'Working Title').id).toBe('My Wisdom/Working Title');
    expect(createWriting('My Journey', 'Some Month', '2025-02').id).toBe('My Journey/2025-02 - Some Month');
  });

  it('refuses duplicate folders, invalid names, sections, and dates', () => {
    const existing = path.join(config.writingDir, 'My Reflections', 'Other', 'Drafts', 'a.docx');
    expect(() => createWriting('My Reflections', 'Other')).toThrow(/already exists/);
    expect(fs.readFileSync(existing, 'utf8')).toBe('doc');
    expect(() => createWriting('Other', 'Valid Title')).toThrow(/section/);
    expect(() => createWriting('My Journey', '../Outside')).toThrow(/folder name/);
    expect(() => createWriting('My Journey', '@ Overview')).toThrow(/reserved/);
    expect(() => createWriting('My Journey', 'Impossible Date', '2025-02-29')).toThrow(/event date/);
  });

  it('refuses to create pieces or open drafts through a junction outside Writing', async () => {
    const isolated = makeTree({ 'Writing/': '', 'Elsewhere/Draft.docx': 'untouched' });
    const current = config.writingDir;
    try {
      config.writingDir = path.join(isolated, 'Writing');
      const elsewhere = path.join(isolated, 'Elsewhere');
      fs.symlinkSync(elsewhere, path.join(config.writingDir, 'My Wisdom'), 'junction');
      expect(() => createWriting('My Wisdom', 'Outside')).toThrow(/outside the allowed folder/);
      await expect(openDraftInWord('My Wisdom/Draft.docx')).rejects.toThrow(/outside the allowed folder/);
      await expect(openDraftInWord('missing.docx')).rejects.toThrow(/draft not found/);
      expect(fs.readdirSync(elsewhere)).toEqual(['Draft.docx']);
    } finally {
      config.writingDir = current;
      removeTree(isolated);
    }
  });
});

afterEach(() => {
  config.writingDir = oldDir;
  removeTree(tmp);
});

describe('Substack writing reader', () => {
  it('lists pieces by section and classifies metadata previews and valid Google Doc IDs', () => {
    const sections = listWriting();
    expect(sections[0].pieces.map((p) => p.id)).toEqual(['My Journey/2026-02 – Story']);
    const detail = readWriting('My Journey/2026-02 – Story');
    expect(detail.previews.map((p) => p.name)).toEqual(['Substack Metadata/Preview.png']);
    expect(detail.images.map((p) => p.name)).toEqual(['photo.jpg', 'Substack Metadata 2.png']);
    expect(detail.googleDocs).toEqual([{ name: 'good', url: 'https://docs.google.com/document/d/Abc_123-xyz/edit' }]);
  });

  it('rejects backslash traversals, dot paths, and unknown sections', () => {
    expect(() => readWriting('My Journey/..\\My Reflections\\Other')).toThrow(/Not a writing folder/);
    expect(() => readWriting('My Journey/.')).toThrow(/Not a writing folder/);
    expect(() => readWriting('My Journey/..')).toThrow(/Not a writing folder/);
    expect(() => readWriting('Other/Piece')).toThrow(/Not a writing folder/);
  });

  it('saves and updates Substack Link.txt in the piece folder', () => {
    const id = 'My Journey/2026-02 – Story';
    expect(readWriting(id).substackUrl).toBeNull();

    const first = 'https://heartmindfusion.substack.com/p/first-story';
    expect(saveSubstackLink(id, `  ${first}  `)).toEqual({ substackUrl: first });
    const linkPath = path.join(config.writingDir, 'My Journey', '2026-02 – Story', SUBSTACK_LINK_FILE);
    expect(fs.readFileSync(linkPath, 'utf8')).toBe(`${first}\n`);
    expect(readWriting(id).substackUrl).toBe(first);

    const updated = 'https://heartmindfusion.substack.com/p/updated-story';
    expect(saveSubstackLink(id, updated)).toEqual({ substackUrl: updated });
    expect(readWriting(id).substackUrl).toBe(updated);
  });

  it('rejects empty, invalid, or unsafe Substack links and unknown folders', () => {
    const id = 'My Journey/2026-02 – Story';
    expect(() => saveSubstackLink(id, '   ')).toThrow(/Enter a Substack link/);
    expect(() => saveSubstackLink(id, 'not a url')).toThrow(/valid Substack link/);
    expect(() => saveSubstackLink(id, 'javascript:alert(1)')).toThrow(/valid Substack link/);
    expect(() => saveSubstackLink('Other/Piece', 'https://heartmindfusion.substack.com/p/test')).toThrow(/Not a writing folder/);
  });

  it('refuses to write Substack Link.txt through a junction', () => {
    const elsewhere = path.join(tmp, 'Elsewhere');
    fs.mkdirSync(elsewhere, { recursive: true });
    const linked = path.join(config.writingDir, 'My Reflections', 'Other', SUBSTACK_LINK_FILE);
    fs.symlinkSync(elsewhere, linked, 'junction');
    expect(() => saveSubstackLink('My Reflections/Other', 'https://heartmindfusion.substack.com/p/test')).toThrow(/outside the allowed folder|shortcut or junction/);
    expect(fs.readdirSync(elsewhere)).toEqual([]);
  });
});
