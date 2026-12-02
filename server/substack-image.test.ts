import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import type { MakeImage } from './image-ai';
import { buildDocx } from './script';
import { changeWritingImage, firstImageRequest, imageChangeRequest, startWritingImage, writingImages } from './substack-image';
import { makeTree, removeTree } from './testing';

const ID = 'My Wisdom/SDAM & Grief';
let root: string;
let original: { writingDir: string; expressionsDir: string };

/** A fake image AI: records what it was asked and "makes" an image where it was told to. */
const asked: { ai: string; prompt: string; out: string; opts: object }[] = [];
const fake = (session = 'conv-1'): MakeImage => async (ai, prompt, cwd, out, opts) => {
  asked.push({ ai, prompt, out, opts });
  const image = path.join(cwd, out);
  fs.writeFileSync(image, `image-${asked.length}`);
  return { image, session, reply: 'Done.' };
};

const folder = (...parts: string[]) => path.join(config.writingDir, ID, 'Packaging', 'Thumbnail Drafts', ...parts);

beforeEach(() => {
  asked.length = 0;
  root = makeTree({
    [`Writing/${ID}/Packaging/V01/Substack.md`]: '## Title\nT\n',
    'Expressions/Calm/Photo.jpg': 'face',
  });
  fs.mkdirSync(path.join(root, 'Writing', ID, 'Drafts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Writing', ID, 'Drafts', 'Draft.docx'), buildDocx('<p>I lost the memories of my wife.</p><p>Here is what grief looked like.</p>'));
  original = { writingDir: config.writingDir, expressionsDir: config.expressionsDir };
  config.writingDir = path.join(root, 'Writing');
  config.expressionsDir = path.join(root, 'Expressions');
});

afterEach(() => {
  Object.assign(config, original);
  removeTree(root);
});

describe('what the AI is asked', () => {
  it('names the post, its text and the Substack picture rules', () => {
    const prompt = firstImageRequest('Grief', 'Some text.', false, '01.png');
    expect(prompt).toContain('"Grief"');
    expect(prompt).toContain('Some text.');
    expect(prompt).toContain('1.91:1');
    expect(prompt).toContain('3:2');
    expect(prompt).toContain('never as a close-up of one person');
    expect(prompt).toContain('01.png');
  });

  it('asks for John\'s exact face only when a photo is sent', () => {
    expect(firstImageRequest('Grief', 'x', true, '01.png')).toContain('IDENTITY REFERENCE');
    expect(firstImageRequest('Grief', 'x', true, '01.png')).not.toContain('never as a close-up of one person');
  });

  it('leaves out the end of a very long post', () => {
    expect(firstImageRequest('Long', 'x'.repeat(9000), false, '01.png')).toContain('[The rest of the post is left out.]');
  });

  it('puts a change request, its references and the new file name together', () => {
    const text = imageChangeRequest('Make the sky darker', '02.png', ['C:/refs/a.png']);
    expect(text).toContain('Make the sky darker');
    expect(text).toContain('C:/refs/a.png');
    expect(text).toContain('02.png');
  });
});

describe('making an image for a writing', () => {
  it('saves the image, what was asked and the conversation, numbering each go for its AI', async () => {
    const first = startWritingImage(ID, 'codex', '', fake());
    await first.finished;
    expect(first.job.state).toBe('done');
    expect(fs.readFileSync(folder('ChatGPT 01', '01.png'), 'utf8')).toBe('image-1');
    expect(fs.readFileSync(folder('ChatGPT 01', 'Requests.md'), 'utf8')).toContain('I lost the memories of my wife.');
    expect(JSON.parse(fs.readFileSync(folder('ChatGPT 01', 'Conversation.json'), 'utf8'))).toEqual({ ai: 'codex', session: 'conv-1', photo: '' });
    expect(asked[0].opts).toEqual({});

    await startWritingImage(ID, 'codex', '', fake()).finished;
    await startWritingImage(ID, 'gemini', '', fake()).finished;
    expect(fs.readdirSync(folder()).sort()).toEqual(['ChatGPT 01', 'ChatGPT 02', 'Gemini 01']);
  });

  it('sends John\'s photo when one is chosen, and refuses one that is gone', async () => {
    await startWritingImage(ID, 'gemini', 'Calm/Photo.jpg', fake()).finished;
    expect(asked[0].opts).toEqual({ photo: path.join(config.expressionsDir, 'Calm', 'Photo.jpg') });
    expect(asked[0].prompt).toContain('IDENTITY REFERENCE');
    expect(() => startWritingImage(ID, 'gemini', 'Calm/Missing.jpg', fake())).toThrow(/isn't in the expressions library/);
  });

  it('lists the conversations with their images, newest image last', async () => {
    expect(writingImages(ID)).toEqual([]);
    await startWritingImage(ID, 'codex', '', fake()).finished;
    const [made] = writingImages(ID);
    expect(made).toMatchObject({ name: 'ChatGPT 01', ai: 'codex', conversation: `${ID}/Packaging/Thumbnail Drafts/ChatGPT 01`, job: { state: 'done' } });
    expect(made.images.map((i) => i.name)).toEqual(['01.png']);
    expect(made.images[0].path).toBe(`${ID}/Packaging/Thumbnail Drafts/ChatGPT 01/01.png`);
  });

  it('keeps a failed go visible, with nothing half saved, and reports why', async () => {
    const failing: MakeImage = async () => { throw new Error('ChatGPT finished but didn\'t make an image.'); };
    const go = startWritingImage(ID, 'codex', '', failing);
    await go.finished;
    expect(go.job).toMatchObject({ state: 'failed', error: expect.stringContaining("didn't make an image") });
    expect(fs.existsSync(folder('ChatGPT 01', '01.png'))).toBe(false);
  });

  it('needs a draft to read, and a known AI', () => {
    fs.rmSync(path.join(config.writingDir, ID, 'Drafts'), { recursive: true });
    expect(() => startWritingImage(ID, 'codex', '', fake())).toThrow(/no Word draft/);
    expect(() => startWritingImage(ID, 'claude', '', fake())).toThrow(/Choose ChatGPT or Gemini/);
  });
});

describe('changing an image', () => {
  const conversation = `${ID}/Packaging/Thumbnail Drafts/ChatGPT 01`;
  beforeEach(async () => { await startWritingImage(ID, 'codex', '', fake('conv-7')).finished; asked.length = 0; });

  it('continues the same conversation and saves the next image beside the first', async () => {
    const go = changeWritingImage(ID, conversation, 'Make the sky darker', fake('conv-7'));
    await go.finished;
    expect(go.job.state).toBe('done');
    expect(asked[0].opts).toEqual({ session: 'conv-7', refs: [] });
    expect(asked[0].out).toBe('02.png');
    expect(fs.readFileSync(folder('ChatGPT 01', '02.png'), 'utf8')).toBe('image-1');
    expect(fs.readFileSync(folder('ChatGPT 01', 'Requests.md'), 'utf8')).toContain('## 02 (change request from John)\n\nMake the sky darker');
  });

  it('saves a pasted reference image under the writing, never anywhere else', async () => {
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('rest')]).toString('base64');
    await changeWritingImage(ID, conversation, 'Like this', fake('conv-7'), { pasted: [png] }).finished;
    const refs = fs.readdirSync(folder('ChatGPT 01', 'References'));
    expect(refs).toEqual(['02 - 1.png']);
    expect(asked[0].opts).toMatchObject({ refs: [folder('ChatGPT 01', 'References', '02 - 1.png')] });
  });

  it('refuses nothing to say, another folder, and a draft made by hand', async () => {
    expect(() => changeWritingImage(ID, conversation, '  ', fake())).toThrow(/Say what to change/);
    expect(() => changeWritingImage(ID, `${ID}/Drafts`, 'x', fake())).toThrow(/isn't one of this writing's image drafts/);
    fs.mkdirSync(folder('By Hand'), { recursive: true });
    expect(() => changeWritingImage(ID, `${ID}/Packaging/Thumbnail Drafts/By Hand`, 'x', fake())).toThrow(/no conversation to continue/);
  });
});
