import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { buildDocx } from './script';
import { draftPair, readWritingDiscussion, sendWritingDiscussion, writingDiscussionImage } from './substack-discussion';
import { makeTree, removeTree } from './testing';

const ID = 'My Wisdom/Hyperbole';
const CONVERSATION = `${ID}/Packaging/Thumbnail Drafts/ChatGPT 01`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64').toString('base64');
let root: string;
let store: string;
let original: { writingDir: string; skillsDir: string };

const asked: { ai: string; prompt: string; cwd: string; images: string[]; files: string[] }[] = [];
const fakeAsk = (answer = 'Try a bigger bubble.\n\n### Change Request\nMake the speech bubble bigger.') => async (ai: string, prompt: string, cwd: string, images: string[] = []) => {
  asked.push({ ai, prompt, cwd, images, files: fs.readdirSync(cwd) });
  return answer;
};

beforeEach(() => {
  asked.length = 0;
  root = makeTree({
    [`Writing/${ID}/Packaging/V01/Substack.md`]: '## Title\nOld\n',
    [`Writing/${ID}/Packaging/D01/Substack.md`]: '## Title\nWhy Hyperbole Hurts\n## Subtitle\nA claim that grows.\n## Section\nMy Wisdom\n## Tags\nGrief, SDAM\n## Thumbnail Text\nWE ALWAYS WORK LATE\n## Thumbnail Idea\nA tired team.\n',
    [`Writing/${ID}/Packaging/Drafts/Brief.md`]: '# Brief: Hyperbole\n',
    [`Writing/${ID}/Packaging/Thumbnail Drafts/ChatGPT 01/01.png`]: 'art',
    [`Writing/${ID}/Packaging/Thumbnail Drafts/ChatGPT 01/Conversation.json`]: JSON.stringify({ ai: 'codex', session: 's-1', photo: '', draft: 'D01' }),
    'Skills/HMF_Skills/substack-packaging/SKILL.md': 'rules',
  });
  fs.mkdirSync(path.join(root, 'Writing', ID, 'Drafts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Writing', ID, 'Drafts', 'Draft.docx'), buildDocx('<p>We always work late, they said.</p>'));
  store = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-discussion-test-'));
  process.env.HQ_THUMB_DISCUSSION_DIR = store;
  original = { writingDir: config.writingDir, skillsDir: config.skillsDir };
  config.writingDir = path.join(root, 'Writing');
  config.skillsDir = path.join(root, 'Skills');
});

afterEach(() => {
  Object.assign(config, original);
  delete process.env.HQ_THUMB_DISCUSSION_DIR;
  fs.rmSync(store, { recursive: true, force: true });
  removeTree(root);
});

describe('discussing a Substack draft’s thumbnail', () => {
  it('knows the draft’s title, subtitle, thumbnail words and idea', () => {
    expect(draftPair(ID, CONVERSATION)).toEqual({ title: 'Why Hyperbole Hurts', subtitle: 'A claim that grows.', section: 'My Wisdom', seoTitle: '', seoDescription: '', socialTitle: '', socialDescription: '', postUrl: '', tags: 'Grief, SDAM', thumbnailText: 'WE ALWAYS WORK LATE', thumbnailIdea: 'A tired team.' });
    expect(draftPair(ID, `${ID}/Packaging/Thumbnail Drafts/Nope`)).toBeNull();
  });

  it('sends John’s message with the image, post, brief and rules, and saves the reply and its change request', async () => {
    expect(readWritingDiscussion(ID, CONVERSATION)).toEqual({ messages: [], job: null });
    const { job, finished } = sendWritingDiscussion(ID, CONVERSATION, 'claude', 'Is the bubble too small?', [], fakeAsk());
    expect(job.state).toBe('working');
    expect(readWritingDiscussion(ID, CONVERSATION).messages.map((m) => [m.from, m.text])).toEqual([['john', 'Is the bubble too small?']]);
    await finished;
    const { messages, job: after } = readWritingDiscussion(ID, CONVERSATION);
    expect(after).toBeNull();
    expect(messages).toHaveLength(2);
    expect(messages[1]).toMatchObject({ from: 'claude', changeRequest: 'Make the speech bubble bigger.' });
    expect(asked[0].files.sort()).toEqual(['brief.md', 'draft-image.png', 'source.txt', 'substack-packaging.md']);
    expect(asked[0].images).toHaveLength(1);
    expect(asked[0].prompt).toContain('Why Hyperbole Hurts');
    expect(asked[0].prompt).toContain('Is the bubble too small?');
    expect(asked[0].prompt).toContain('### Change Request');
  });

  it('keeps an image John pastes, and hands out only images that are in the discussion', async () => {
    const { finished } = sendWritingDiscussion(ID, CONVERSATION, 'gemini', 'Like this?', [PNG], fakeAsk('Yes.'));
    await finished;
    const [first] = readWritingDiscussion(ID, CONVERSATION).messages;
    expect(first.images).toHaveLength(1);
    expect(fs.existsSync(writingDiscussionImage(ID, CONVERSATION, first.images![0]))).toBe(true);
    expect(() => writingDiscussionImage(ID, CONVERSATION, '../../x.png')).toThrow(/no longer in this discussion/);
    expect(asked[0].images).toHaveLength(2); // the draft's image and the pasted one
  });

  it('shows a failed reply, and keeps John’s message', async () => {
    const failing = async () => { throw new Error('Claude is not signed in.'); };
    const { job, finished } = sendWritingDiscussion(ID, CONVERSATION, 'claude', 'Hello', [], failing);
    await finished;
    expect(job).toMatchObject({ state: 'failed', error: 'Claude is not signed in.' });
    expect(readWritingDiscussion(ID, CONVERSATION).messages).toHaveLength(1);
    expect(readWritingDiscussion(ID, CONVERSATION).job?.state).toBe('failed');
  });

  it('refuses a folder that is not one of this writing’s image drafts, an unknown AI and an empty message', () => {
    expect(() => readWritingDiscussion(ID, `${ID}/Packaging/D01`)).toThrow(/image drafts/);
    expect(() => sendWritingDiscussion(ID, CONVERSATION, 'nobody', 'Hi', [], fakeAsk())).toThrow(/Choose Claude/);
    expect(() => sendWritingDiscussion(ID, CONVERSATION, 'claude', '  ', [], fakeAsk())).toThrow(/Type a message/);
  });
});
