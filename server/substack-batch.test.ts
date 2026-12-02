import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import type { MakeImage } from './image-ai';
import { buildDocx } from './script';
import { packagingBatch, parseCount, parseImageAis, startPackagingBatch } from './substack-batch';
import { changeDraftImage, makeDraftThumbnail } from './substack-draft-image';
import { packagingImageRequest } from './substack-image';
import { parseSubstackOptions, substackPrompt } from './substack-packaging';
import type { Shape } from './substack-thumbnail';
import { makeTree, removeTree } from './testing';

const ID = 'My Wisdom/Hyperbole';
let root: string;
let original: { writingDir: string; expressionsDir: string };

const option = (n: number) => `# Option ${n}
## Title
Why Hyperbole Hurts ${n}
## Subtitle
A claim that grows.
## SEO Title
Hyperbole Hurts ${n}
## SEO Description
How exaggeration turns a small moment into a fight, and what to say instead of always and never.
## Social Title
Hyperbole ${n}
## Social Description
Always and never start fights.
## Post URL
hyperbole-${n}
## Tags
communication, Relationships
## Thumbnail Text
We always work late.
## Thumbnail Idea
A speech bubble over a tired team; thought bubbles show Monday.
`;
const ANSWER = `Here:\n\n${option(1)}\n${option(2)}`;

const prompts: string[] = [];
const fakeAsk = async (_ai: string, prompt: string) => { prompts.push(prompt); return ANSWER; };
const asked: { ai: string; prompt: string; photo?: string }[] = [];
const fakeMake = (failFor = ''): MakeImage => async (ai, prompt, cwd, out, opts) => {
  asked.push({ ai, prompt, photo: opts.photo });
  if (ai === failFor) throw new Error('Gemini finished but didn\'t make an image.');
  const image = path.join(cwd, out);
  fs.writeFileSync(image, `art-${asked.length}`);
  return { image, session: `s-${asked.length}` };
};
const shape: Shape = async (source, out) => { fs.copyFileSync(source, out); };

const packaging = (...p: string[]) => path.join(config.writingDir, ID, 'Packaging', ...p);
const text = (...p: string[]) => fs.readFileSync(packaging(...p), 'utf8');

beforeEach(() => {
  asked.length = 0;
  prompts.length = 0;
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

describe('asking for options', () => {
  it('asks for several options with the thumbnail text and idea, and reads them one by one', () => {
    const prompt = substackPrompt('Hyperbole', 'Text.', null, { count: 3, face: true });
    expect(prompt).toContain('Give 3 different options');
    expect(prompt).toContain('# Option 1');
    expect(prompt).toContain('Thumbnail Idea');
    expect(prompt).toContain("John's own face will be placed in it");
    expect(substackPrompt('Hyperbole', 'Text.')).not.toContain('different options');
    const options = parseSubstackOptions(ANSWER);
    expect(options.map((o) => o.Title)).toEqual(['Why Hyperbole Hurts 1', 'Why Hyperbole Hurts 2']);
    expect(options[0]['Thumbnail Text']).toBe('We always work late.');
    expect(parseSubstackOptions('## Title\nOnly one\n')).toHaveLength(1);
  });

  it('writes the title, the words and the idea into the image request as a pair', () => {
    const request = packagingImageRequest({ Title: 'Why Hyperbole Hurts', 'Thumbnail Text': 'We always work late.', 'Thumbnail Idea': 'A tired team.' }, 'Post text.', false, '01.png');
    expect(request).toContain('"Why Hyperbole Hurts"');
    expect(request).toContain('Words on the picture, exactly: We always work late.');
    expect(request).toContain('A tired team.');
    expect(request).toContain('Do not include a real person');
    expect(packagingImageRequest({ Title: 'T', 'Thumbnail Text': '', 'Thumbnail Idea': '' }, 'x', true, '01.png')).toContain('No words on the picture.');
  });

  it('knows how many options and which image AIs', () => {
    expect([parseCount(undefined), parseCount(2), parseCount('4')]).toEqual([3, 2, 4]);
    expect(() => parseCount(0)).toThrow(/1 to 5/);
    expect(() => parseCount(9)).toThrow(/1 to 5/);
    expect([parseImageAis(undefined), parseImageAis(['gemini']), parseImageAis([]), parseImageAis(['codex', 'codex', 'claude'])]).toEqual([['codex', 'gemini'], ['gemini'], [], ['codex']]);
    expect(() => parseImageAis('codex')).toThrow(/Choose ChatGPT/);
  });
});

describe('Generate Packaging, several at once', () => {
  it('makes a draft for every option and image AI, each with its text and thumbnail', async () => {
    const { job, finished } = startPackagingBatch(ID, { textAi: 'claude', imageAis: ['codex', 'gemini'], count: 2, photo: 'Calm/Me.jpg' }, { ask: fakeAsk, make: fakeMake(), shape, now: new Date(2026, 11, 1) });
    expect(job.state).toBe('asking');
    await finished;
    expect(job.state).toBe('done');
    expect(job.drafts.map((d) => [d.draft, d.option, d.ai, d.state])).toEqual([
      ['D01', 1, 'codex', 'done'], ['D02', 1, 'gemini', 'done'], ['D03', 2, 'codex', 'done'], ['D04', 2, 'gemini', 'done'],
    ]);
    expect(packagingBatch(ID)).toBe(job);
    expect(text('D01', 'Substack.md')).toContain('## Thumbnail Text\nWe always work late.');
    expect(text('D03', 'Substack.md')).toContain('## Title\nWhy Hyperbole Hurts 2');
    expect(text('D01', 'Substack.md')).toContain('## Tags\nCommunication, Relationships'); // tidied
    for (const d of ['D01', 'D02', 'D03', 'D04']) expect(fs.existsSync(packaging(d, 'Thumbnail', 'Thumbnail.png'))).toBe(true);
    expect(text('D01', 'Notes.md')).toContain('Packaging option 1 of 2 by Claude from the draft on 2026-12-01. Thumbnail requested from ChatGPT.');
    expect(text('D01', 'Notes.md')).toContain('Thumbnail from Generated ChatGPT 01 Image 01, cropped to 1200 × 630');
    expect(asked).toHaveLength(4);
    expect(asked[0].prompt).toContain('Why Hyperbole Hurts 1');
    expect(asked[0].prompt).toContain('speech bubble over a tired team');
    expect(asked[0].photo).toBe(path.join(config.expressionsDir, 'Calm', 'Me.jpg'));
    expect(prompts[0]).toContain("John's own face will be placed in it");
    // The first version is untouched.
    expect(text('V01', 'Substack.md')).toBe('## Title\nOld\n');
  });

  it('keeps a draft with its text when its thumbnail fails, and says so in its notes', async () => {
    const { job, finished } = startPackagingBatch(ID, { textAi: 'claude', imageAis: ['codex', 'gemini'], count: 1 }, { ask: fakeAsk, make: fakeMake('gemini'), shape });
    await finished;
    expect(job.state).toBe('done');
    expect(job.drafts.map((d) => [d.draft, d.ai, d.state])).toEqual([['D01', 'codex', 'done'], ['D02', 'gemini', 'failed']]);
    expect(job.drafts[1].error).toContain("didn't make an image");
    expect(text('D02', 'Substack.md')).toContain('## Title');
    expect(fs.existsSync(packaging('D02', 'Thumbnail', 'Thumbnail.png'))).toBe(false);
    expect(text('D02', 'Notes.md')).toContain("Thumbnail by Gemini didn't finish");
  });

  it('can make only the text', async () => {
    const { job, finished } = startPackagingBatch(ID, { textAi: 'codex', imageAis: [], count: 2 }, { ask: fakeAsk, make: fakeMake(), shape });
    await finished;
    expect(job.drafts.map((d) => [d.draft, d.ai, d.state])).toEqual([['D01', null, 'done'], ['D02', null, 'done']]);
    expect(asked).toHaveLength(0);
    expect(fs.existsSync(packaging('D01', 'Thumbnail'))).toBe(false);
  });

  it('leaves nothing behind when the text AI fails, and does not run twice at once', async () => {
    const failing = startPackagingBatch(ID, { textAi: 'claude', count: 1 }, { ask: async () => { throw new Error('It timed out.'); }, make: fakeMake(), shape });
    expect(() => startPackagingBatch(ID, { textAi: 'claude', count: 1 }, { ask: fakeAsk, make: fakeMake(), shape })).toThrow(/already being generated/);
    await failing.finished;
    expect(failing.job).toMatchObject({ state: 'failed', error: 'It timed out.', drafts: [] });
    expect(fs.existsSync(packaging('D01'))).toBe(false);
  });
});

describe('changing a draft’s thumbnail', () => {
  it('puts the conversation’s next image into the same draft and backs up the old thumbnail', async () => {
    await startPackagingBatch(ID, { textAi: 'claude', imageAis: ['codex'], count: 1 }, { ask: fakeAsk, make: fakeMake(), shape }).finished;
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
    const failing = startPackagingBatch(ID, { textAi: 'claude', imageAis: ['gemini'], count: 1, photo: 'Calm/Me.jpg' }, { ask: fakeAsk, make: fakeMake('gemini'), shape });
    await failing.finished;
    expect(failing.job.drafts[0]).toMatchObject({ draft: 'D01', state: 'failed' });
    expect(fs.existsSync(packaging('D01', 'Thumbnail', 'Thumbnail.png'))).toBe(false);

    asked.length = 0;
    const retry = makeDraftThumbnail(ID, 'D01', 'codex', undefined, fakeMake(), shape);
    await retry.finished;
    expect(retry.job.state).toBe('done');
    expect(asked[0].prompt).toContain('Why Hyperbole Hurts 1');
    expect(asked[0].prompt).toContain('We always work late.');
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
