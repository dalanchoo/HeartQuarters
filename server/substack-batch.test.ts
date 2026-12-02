import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import type { MakeImage } from './image-ai';
import { buildDocx } from './script';
import { packagingBatch, parseImageAis, startDraftsFromPicks } from './substack-batch';
import type { AskAi } from './brief';
import { choosePackagePhoto } from './substack-photo-ranking';
import { packageFromPick } from './substack-brief';
import { changeDraftImage, makeDraftThumbnail } from './substack-draft-image';
import { packagingImageRequest } from './substack-image';
import type { Shape } from './substack-thumbnail';
import { makeTree, removeTree } from './testing';

const ID = 'My Wisdom/Hyperbole';
let root: string;
let original: { writingDir: string; expressionsDir: string };

const pick = (n: number) => ({
  title: `Why Hyperbole Hurts ${n}`,
  thumbnailText: n === 2 ? '' : 'WE ALWAYS WORK LATE',
  accent: '',
  expression: 'Composure > Calm (open eyes)',
  background: 'A speech bubble over a tired team; thought bubbles show Monday.',
  why: 'A stranger knows the feeling.',
  backedBy: ['Claude'],
  substack: { subtitle: 'A claim that grows.', seoTitle: `Hyperbole ${n}`, seoDescription: 'How exaggeration turns a small moment into a fight.', socialTitle: `Hyperbole ${n}`, socialDescription: 'Always and never start fights.', postUrl: `hyperbole-${n}`, tags: 'communication, Relationships' },
});

const asked: { ai: string; prompt: string; photo?: string }[] = [];
const fakeMake = (failFor = ''): MakeImage => async (ai, prompt, cwd, out, opts) => {
  asked.push({ ai, prompt, photo: opts.photo });
  if (ai === failFor) throw new Error("Gemini finished but didn't make an image.");
  const image = path.join(cwd, out);
  fs.writeFileSync(image, `art-${asked.length}`);
  return { image, session: `s-${asked.length}` };
};
const shape: Shape = async (source, out) => { fs.copyFileSync(source, out); };

const packaging = (...p: string[]) => path.join(config.writingDir, ID, 'Packaging', ...p);
const text = (...p: string[]) => fs.readFileSync(packaging(...p), 'utf8');
/** The top 3, each written for `section` (a package says which; `null` is one saved before the section was recorded). */
const savePicks = (n = 3, section: string | null = 'My Wisdom') => {
  fs.mkdirSync(packaging('Drafts'), { recursive: true });
  const withSection = (n2: number) => { const p = pick(n2); return section ? { ...p, substack: { ...p.substack, section } } : p; };
  fs.writeFileSync(packaging('Drafts', 'Picks.json'), JSON.stringify({ picks: [1, 2, 3].slice(0, n).map(withSection) }));
};

beforeEach(() => {
  asked.length = 0;
  root = makeTree({ [`Writing/${ID}/Packaging/V01/Substack.md`]: '## Title\nOld\n', 'Expressions/Calm/Me.jpg': 'face' });
  fs.mkdirSync(path.join(root, 'Writing', ID, 'Drafts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Writing', ID, 'Drafts', 'Draft.docx'), buildDocx('<p>We always work late, they said.</p>'));
  original = { writingDir: config.writingDir, expressionsDir: config.expressionsDir };
  config.writingDir = path.join(root, 'Writing');
  config.expressionsDir = path.join(root, 'Expressions');
});

afterEach(() => {
  Object.assign(config, original);
  removeTree(root);
});

describe('a pick as a package', () => {
  it('becomes the fields of a Substack.md, with the thumbnail idea and expression', () => {
    const { fields, warnings } = packageFromPick(pick(1));
    expect(fields.Title).toBe('Why Hyperbole Hurts 1');
    expect(fields.Tags).toBe('Communication, Relationships');
    expect(fields['Thumbnail Text']).toBe('WE ALWAYS WORK LATE');
    expect(fields['Thumbnail Idea']).toBe('A speech bubble over a tired team; thought bubbles show Monday. Expression: Composure > Calm (open eyes).');
    expect(warnings).toEqual([]);
    expect(() => packageFromPick({ ...pick(1), substack: undefined })).toThrow(/no Substack package/);
  });

  it('writes the title, the words and the idea into the image request as a pair', () => {
    const request = packagingImageRequest({ Title: 'Why Hyperbole Hurts', 'Thumbnail Text': 'We always work late.', 'Thumbnail Idea': 'A tired team.' }, 'Post text.', false, '01.png');
    expect(request).toContain('"Why Hyperbole Hurts"');
    expect(request).toContain('Words on the picture, exactly: We always work late.');
    expect(request).toContain('A tired team.');
    expect(request).toContain('never as a close-up of one person');
    expect(packagingImageRequest({ Title: 'T', 'Thumbnail Text': '', 'Thumbnail Idea': '' }, 'x', true, '01.png')).toContain('No words on the picture.');
  });

  it('knows which image AIs', () => {
    expect([parseImageAis(undefined), parseImageAis(['gemini']), parseImageAis([]), parseImageAis(['codex', 'codex', 'claude'])]).toEqual([['codex', 'gemini'], ['gemini'], [], ['codex']]);
    expect(() => parseImageAis('codex')).toThrow(/Choose ChatGPT/);
  });
});

describe('Make Drafts from the top 3', () => {
  it('makes a draft for every package and image AI, each with its text and thumbnail', async () => {
    savePicks(3, 'My Journey');
    const { job, finished } = startDraftsFromPicks(ID, { imageAis: ['codex', 'gemini'], photo: 'Calm/Me.jpg', section: 'My Journey' }, { make: fakeMake(), shape, now: new Date(2026, 11, 1) });
    expect(job.state).toBe('making');
    await finished;
    expect(job.state).toBe('done');
    expect(job.drafts.map((d) => [d.draft, d.option, d.ai, d.state])).toEqual([
      ['D01', 1, 'codex', 'done'], ['D02', 1, 'gemini', 'done'], ['D03', 2, 'codex', 'done'], ['D04', 2, 'gemini', 'done'], ['D05', 3, 'codex', 'done'], ['D06', 3, 'gemini', 'done'],
    ]);
    expect(packagingBatch(ID)).toBe(job);
    expect(text('D01', 'Substack.md')).toContain('## Thumbnail Text\nWE ALWAYS WORK LATE');
    expect(text('D03', 'Substack.md')).toContain('## Title\nWhy Hyperbole Hurts 2');
    expect(text('D01', 'Substack.md')).toContain('## Tags\nCommunication, Relationships');
    for (const draft of ['D01', 'D02', 'D03', 'D04', 'D05', 'D06']) expect(fs.existsSync(packaging(draft, 'Thumbnail', 'Thumbnail.png'))).toBe(true);
    expect(text('D01', 'Notes.md')).toContain("Package 1 of 3 from the brief's top 3, on 2026-12-01. Thumbnail requested from ChatGPT.");
    expect(text('D01', 'Notes.md')).toContain('Thumbnail from Generated ChatGPT 01 Image 01, cropped to 1200 × 630');
    expect(asked).toHaveLength(6);
    expect(asked[0].prompt).toContain('Why Hyperbole Hurts 1');
    expect(asked[0].prompt).toContain('speech bubble over a tired team');
    expect(asked[0].photo).toBe(path.join(config.expressionsDir, 'Calm', 'Me.jpg'));
    expect(text('V01', 'Substack.md')).toBe('## Title\nOld\n'); // the first version is untouched
  });

  it('puts John’s face only in a My Journey post', async () => {
    savePicks(1);
    const wisdom = startDraftsFromPicks(ID, { imageAis: ['codex'], photo: 'Calm/Me.jpg', section: 'My Wisdom' }, { make: fakeMake(), shape });
    await wisdom.finished;
    expect(asked[0].photo).toBeUndefined(); // the photo is ignored outside My Journey
    expect(asked[0].prompt).toContain('never as a close-up of one person');
    expect(asked[0].prompt).not.toContain('THE IDENTITY REFERENCE');
    asked.length = 0;
    const folderSection = startDraftsFromPicks(ID, { imageAis: ['codex'], photo: 'Calm/Me.jpg' }, { make: fakeMake(), shape }); // no section chosen: the folder's (My Wisdom)
    await folderSection.finished;
    expect(asked[0].photo).toBeUndefined();
    asked.length = 0;
    await startDraftsFromPicks(ID, { imageAis: [], section: 'My Journey' }, { make: fakeMake(), shape }).finished; // text only needs no face
  });

  it('gives a My Journey package the photo John picked, else its top-ranked photo, and says when none suits', async () => {
    savePicks(3, 'My Journey');
    for (const n of ['A', 'B']) { fs.mkdirSync(path.join(config.expressionsDir, 'Composure', 'Calm'), { recursive: true }); fs.writeFileSync(path.join(config.expressionsDir, 'Composure', 'Calm', `${n}.jpg`), 'face'); }
    const library = ['A', 'B'].map((n) => ({ path: `Composure/Calm/${n}.jpg`, name: `${n}.jpg`, category: 'Composure/Calm', tags: [] }));
    const ask: AskAi = async (_ai, _prompt, cwd) => (fs.readdirSync(cwd).length === 0 ? '' : JSON.stringify({ ranked: pick3.ranked }));
    const pick3 = { ranked: [{ photo: 'Composure/Calm/B.jpg', why: 'calm' }] };
    const rank = { ask, small: async (full: string) => full, photos: () => library, starred: () => [] as string[], shots: () => [] };
    choosePackagePhoto(ID, 0, 'Composure/Calm/A.jpg'); // package 1: John's own pick
    const run = startDraftsFromPicks(ID, { imageAis: ['codex'], section: 'My Journey' }, { make: fakeMake(), shape, rank });
    expect(run.job.choosing).toBe(true);
    await run.finished;
    expect(run.job.choosing).toBe(false);
    expect(run.job.drafts.map((d) => [d.draft, d.photo, d.state])).toEqual([['D01', 'Composure/Calm/A.jpg', 'done'], ['D02', 'Composure/Calm/B.jpg', 'done'], ['D03', 'Composure/Calm/B.jpg', 'done']]);
    expect(asked.map((a) => a.photo)).toEqual([path.join(config.expressionsDir, 'Composure', 'Calm', 'A.jpg'), path.join(config.expressionsDir, 'Composure', 'Calm', 'B.jpg'), path.join(config.expressionsDir, 'Composure', 'Calm', 'B.jpg')]);

    asked.length = 0;
    pick3.ranked = [];
    fs.rmSync(packaging('Drafts', 'Photo Ranking.json'));
    const none = startDraftsFromPicks(ID, { imageAis: ['codex'], section: 'My Journey' }, { make: fakeMake(), shape, rank: { ...rank, ask: async () => JSON.stringify({ ranked: [] }) } });
    await none.finished;
    expect(none.job.drafts.map((d) => [d.photo, d.state])).toEqual([['Composure/Calm/A.jpg', 'done'], [undefined, 'failed'], [undefined, 'failed']]);
    expect(none.job.drafts[1].error).toMatch(/found no suitable photo/);
    expect(text('D05', 'Notes.md')).toContain("Thumbnail by ChatGPT didn't finish");
    expect(asked).toHaveLength(1); // only package 1 had a photo to make a thumbnail with
  });

  it('makes each draft for the section its package was written for, whatever the dropdown now says', async () => {
    savePicks(1, 'My Wisdom');
    const run = startDraftsFromPicks(ID, { imageAis: ['codex'], photo: 'Calm/Me.jpg', section: 'My Journey' }, { make: fakeMake(), shape });
    await run.finished;
    expect(text('D01', 'Substack.md')).toContain('## Section\nMy Wisdom');
    expect(asked[0].photo).toBeUndefined(); // a My Wisdom package has no face, even with the dropdown on My Journey
    expect(asked[0].prompt).toContain('never as a close-up of one person');
  });

  it('treats a package saved before the section was recorded as one with John’s face', async () => {
    savePicks(1, null);
    expect(() => startDraftsFromPicks(ID, { imageAis: [], section: 'My Wisdom' }, { make: fakeMake(), shape })).toThrow(/written before the section was recorded/);
    await startDraftsFromPicks(ID, { imageAis: [], section: 'My Journey' }, { make: fakeMake(), shape }).finished;
    expect(text('D01', 'Substack.md')).toContain('## Section\nMy Journey');
  });

  it('records the section in each draft’s Substack.md, from its package', async () => {
    savePicks(1, 'My Reflections');
    await startDraftsFromPicks(ID, { imageAis: [], section: 'My Wisdom' }, { make: fakeMake(), shape }).finished;
    expect(text('D01', 'Substack.md')).toContain('## Section\nMy Reflections');
    expect(packageFromPick(pick(1), 'My Journey').fields.Section).toBe('My Journey');
    expect(packageFromPick(pick(1)).fields.Section).toBe('');
  });

  it('can make the drafts of only some packages', async () => {
    savePicks(3);
    const run = startDraftsFromPicks(ID, { imageAis: ['codex'], packages: [1] }, { make: fakeMake(), shape });
    await run.finished;
    expect(run.job.drafts.map((d) => [d.draft, d.option, d.title])).toEqual([['D01', 2, 'Why Hyperbole Hurts 2']]);
    expect(text('D01', 'Notes.md')).toContain('Package 2 of 3');
    expect(asked).toHaveLength(1);
    expect(() => startDraftsFromPicks(ID, { imageAis: [], packages: [7] }, { make: fakeMake(), shape })).toThrow(/not one of the top 3/);
  });

  it('needs the top 3 first', () => {
    expect(() => startDraftsFromPicks(ID, {}, { make: fakeMake(), shape })).toThrow(/top 3 first/);
  });

  it('keeps a draft with its text when its thumbnail fails, and says so in its notes', async () => {
    savePicks(1);
    const { job, finished } = startDraftsFromPicks(ID, { imageAis: ['codex', 'gemini'] }, { make: fakeMake('gemini'), shape });
    await finished;
    expect(job.state).toBe('done');
    expect(job.drafts.map((d) => [d.draft, d.ai, d.state])).toEqual([['D01', 'codex', 'done'], ['D02', 'gemini', 'failed']]);
    expect(job.drafts[1].error).toContain("didn't make an image");
    expect(text('D02', 'Substack.md')).toContain('## Title');
    expect(fs.existsSync(packaging('D02', 'Thumbnail', 'Thumbnail.png'))).toBe(false);
    expect(text('D02', 'Notes.md')).toContain("Thumbnail by Gemini didn't finish");
  });

  it('can make only the text', async () => {
    savePicks(2);
    const { job, finished } = startDraftsFromPicks(ID, { imageAis: [] }, { make: fakeMake(), shape });
    await finished;
    expect(job.drafts.map((d) => [d.draft, d.ai, d.state])).toEqual([['D01', null, 'done'], ['D02', null, 'done']]);
    expect(asked).toHaveLength(0);
    expect(fs.existsSync(packaging('D01', 'Thumbnail'))).toBe(false);
  });

  it('does not run twice at once', async () => {
    savePicks(1);
    const first = startDraftsFromPicks(ID, { imageAis: [] }, { make: fakeMake(), shape });
    expect(() => startDraftsFromPicks(ID, { imageAis: [] }, { make: fakeMake(), shape })).toThrow(/already being made/);
    await first.finished;
  });
});

describe('changing a draft’s thumbnail', () => {
  it('puts the conversation’s next image into the same draft and backs up the old thumbnail', async () => {
    savePicks(1);
    await startDraftsFromPicks(ID, { imageAis: ['codex'] }, { make: fakeMake(), shape }).finished;
    expect(fs.readFileSync(packaging('D01', 'Thumbnail', 'Thumbnail.png'), 'utf8')).toBe('art-1');
    const conversation = `${ID}/Packaging/Thumbnail Drafts/ChatGPT 01`;
    const make: MakeImage = async (_ai, _prompt, cwd, out) => { const image = path.join(cwd, out); fs.writeFileSync(image, 'art-changed'); return { image, session: 's-1' }; };
    const { job, finished } = changeDraftImage(ID, conversation, 'Make the bubble bigger', make, {}, shape);
    await finished;
    expect(job.state).toBe('done');
    expect(fs.readFileSync(packaging('D01', 'Thumbnail', 'Thumbnail.png'), 'utf8')).toBe('art-changed');
    const backups = fs.readdirSync(packaging('D01', 'Thumbnail', 'Backups'));
    expect(backups).toHaveLength(1);
    expect(fs.readFileSync(packaging('D01', 'Thumbnail', 'Backups', backups[0]), 'utf8')).toBe('art-1');
  });
});

describe('a draft whose thumbnail never arrived', () => {
  it('makes one from the title, words and idea in its Substack.md, with the face its last try used', async () => {
    savePicks(1, 'My Journey');
    const failing = startDraftsFromPicks(ID, { imageAis: ['gemini'], photo: 'Calm/Me.jpg', section: 'My Journey' }, { make: fakeMake('gemini'), shape });
    await failing.finished;
    expect(failing.job.drafts[0]).toMatchObject({ draft: 'D01', state: 'failed' });
    expect(fs.existsSync(packaging('D01', 'Thumbnail', 'Thumbnail.png'))).toBe(false);

    asked.length = 0;
    const retry = makeDraftThumbnail(ID, 'D01', 'codex', undefined, fakeMake(), shape);
    await retry.finished;
    expect(retry.job.state).toBe('done');
    expect(asked[0].prompt).toContain('Why Hyperbole Hurts 1');
    expect(asked[0].prompt).toContain('WE ALWAYS WORK LATE');
    expect(asked[0].photo).toBe(path.join(config.expressionsDir, 'Calm', 'Me.jpg'));
    expect(fs.existsSync(packaging('D01', 'Thumbnail', 'Thumbnail.png'))).toBe(true);
  });

  it('needs a real draft with a title, and a known image AI', () => {
    expect(() => makeDraftThumbnail(ID, 'D09', 'codex', undefined, fakeMake(), shape)).toThrow();
    expect(() => makeDraftThumbnail(ID, 'V01', 'claude', undefined, fakeMake(), shape)).toThrow(/Choose ChatGPT or Gemini/);
    fs.mkdirSync(packaging('D05'));
    fs.writeFileSync(packaging('D05', 'Substack.md'), '## Subtitle\nNo title\n');
    expect(() => makeDraftThumbnail(ID, 'D05', 'codex', undefined, fakeMake(), shape)).toThrow(/no title/);
  });
});
