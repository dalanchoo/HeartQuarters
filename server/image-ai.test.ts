// Tests for the shared image-AI helpers: reference decoding, CLI event parsing, fallback image lookup, and jobs.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import {
  decodeReference,
  fallbackGeneratedImage,
  geminiImageArgs,
  imageJob,
  imageJobs,
  lastReply,
  newestImage,
  nextConversationName,
  nextImageName,
  noImageError,
  parseImageAi,
  runJob,
  saveReferences,
  sessionFrom,
} from './image-ai';
import { makeTree, removeTree } from './testing';

const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 1]);
const JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const WEBP_BYTES = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'ascii');

describe('image-ai helpers', () => {
  let tmp: string;
  let savedProjects: string;

  beforeEach(() => {
    tmp = makeTree({ 'Projects/': '' });
    savedProjects = config.videoProjectsDir;
    config.videoProjectsDir = path.join(tmp, 'Projects');
  });

  afterEach(() => {
    config.videoProjectsDir = savedProjects;
    removeTree(tmp);
  });

  it('accepts only ChatGPT (codex) or Gemini for image generation', () => {
    expect(parseImageAi('codex')).toBe('codex');
    expect(parseImageAi('gemini')).toBe('gemini');
    expect(() => parseImageAi('claude')).toThrow(/ChatGPT or Gemini/);
    expect(() => parseImageAi('')).toThrow(/ChatGPT or Gemini/);
  });

  it('decodes PNG, JPEG, and WebP base64 references and rejects invalid or oversized ones', () => {
    expect(decodeReference(PNG_BYTES.toString('base64'))).toEqual({ data: PNG_BYTES, ext: '.png' });
    expect(decodeReference(JPG_BYTES.toString('base64'))).toEqual({ data: JPG_BYTES, ext: '.jpg' });
    expect(decodeReference(WEBP_BYTES.toString('base64'))).toEqual({ data: WEBP_BYTES, ext: '.webp' });

    expect(() => decodeReference('')).toThrow(/could not be read/);
    expect(() => decodeReference('not!base64')).toThrow(/could not be read/);
    expect(() => decodeReference(Buffer.from('GIF89a').toString('base64'))).toThrow(/PNG, JPEG or WebP/);
    expect(() => decodeReference('A'.repeat(20_000_005))).toThrow(/could not be read/);
  });

  it('reads session IDs, last replies, and errors from Codex and Gemini JSON lines', () => {
    const codexOut = [
      'not json',
      JSON.stringify({ type: 'thread.started', thread_id: 'thread-42' }),
      JSON.stringify({ item: { type: 'agent_message', text: 'First thought' } }),
      JSON.stringify({ item: { type: 'agent_message', text: 'Final answer' } }),
    ].join('\n');
    expect(sessionFrom(codexOut, 'thread_id')).toBe('thread-42');
    expect(lastReply(codexOut)).toBe('Final answer');

    const geminiOut = [
      JSON.stringify({ event: 'init', conversation_id: 'conv-9' }),
      JSON.stringify({ type: 'result', result: 'Need a clearer pose.' }),
    ].join('\n');
    expect(sessionFrom(geminiOut, 'conversation_id')).toBe('conv-9');
    expect(lastReply(geminiOut)).toBe('Need a clearer pose.');

    const longReply = JSON.stringify({ type: 'result', result: 'X'.repeat(700) });
    expect(noImageError('Gemini', longReply).message).toMatch(/^Gemini didn't make an image\. It said: "X{600}…"$/);
    expect(noImageError('ChatGPT', '').message).toBe("ChatGPT finished but didn't make an image.");
  });

  it('finds only fresh fallback images and ignores dot-folders like .system_generated', () => {
    const home = path.join(tmp, 'home');
    const brain = path.join(home, '.gemini', 'antigravity-cli', 'brain', 'conv-1');
    fs.mkdirSync(path.join(brain, '.system_generated'), { recursive: true });
    fs.mkdirSync(path.join(brain, 'nested'), { recursive: true });

    const ignored = path.join(brain, '.system_generated', 'input.png');
    const oldFile = path.join(brain, 'old.png');
    const freshFile = path.join(brain, 'nested', 'out.png');
    fs.writeFileSync(ignored, PNG_BYTES);
    fs.writeFileSync(oldFile, PNG_BYTES);
    fs.writeFileSync(freshFile, PNG_BYTES);

    const now = Date.now();
    const past = new Date(now - 60_000);
    fs.utimesSync(oldFile, past, past);
    fs.utimesSync(freshFile, new Date(now + 1000), new Date(now + 1000));

    expect(newestImage(brain, now)).toBe(freshFile);
    expect(fallbackGeneratedImage('gemini', 'conv-1', now, home)).toBe(freshFile);
    expect(fallbackGeneratedImage('codex', '', now, home)).toBeNull();
  });

  it('builds Gemini image args with reference directories and conversation flag', () => {
    const cwd = path.join(tmp, 'work');
    const photo = path.join(tmp, 'faces', 'john.png');
    const ref = path.join(tmp, 'refs', 'ref.jpg');
    const args = geminiImageArgs('Make a thumbnail', cwd, { session: 'conv-7', photo, refs: [ref] });
    expect(args).toContain('--conversation');
    expect(args).toContain('conv-7');
    expect(args).toContain('--sandbox');
    expect(args).toContain(cwd);
    expect(args).toContain(path.dirname(photo));
    expect(args).toContain(path.dirname(ref));
    expect(args[1]).toContain(photo);
    expect(args[1]).toContain(ref);
  });

  it('numbers conversation folders and images sequentially', () => {
    const drafts = path.join(tmp, 'Projects', '022 - Test', 'Packaging', 'Drafts');
    fs.mkdirSync(path.join(drafts, 'ChatGPT 01'), { recursive: true });
    fs.mkdirSync(path.join(drafts, 'ChatGPT 02'), { recursive: true });
    expect(nextConversationName(drafts, 'codex')).toBe('ChatGPT 03');
    expect(nextConversationName(drafts, 'gemini')).toBe('Gemini 01');

    const conv = path.join(drafts, 'ChatGPT 01');
    fs.writeFileSync(path.join(conv, '01.png'), PNG_BYTES);
    fs.writeFileSync(path.join(conv, '03.jpg'), JPG_BYTES);
    expect(nextImageName(conv)).toBe('04.png');
  });

  it('tracks background jobs, rejects duplicate working jobs, and records failures', async () => {
    const key = `test-job-${Date.now()}`;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });

    const first = runJob(key, 'codex', async () => { await gate; });
    expect(first.job.state).toBe('working');
    expect(imageJob(key)?.state).toBe('working');
    expect(imageJobs(key)).toHaveLength(1);
    expect(() => runJob(key, 'codex', async () => {})).toThrow(/still working/);

    release();
    await first.finished;
    expect(first.job.state).toBe('done');

    const failKey = `${key}-fail`;
    const failing = runJob(failKey, 'gemini', async () => { throw new Error('boom'); });
    await failing.finished;
    expect(failing.job.state).toBe('failed');
    expect(failing.job.error).toBe('boom');
  });

  it('saves pasted and draft reference images and blocks outside paths or over 4 references', () => {
    const drafts = path.join(tmp, 'Projects', '022 - Test', 'Longform', 'Packaging', 'Drafts');
    const conv = path.join(drafts, 'ChatGPT 01');
    const existingDraft = path.join(drafts, 'Gemini 01', '01.png');
    const outsideImg = path.join(tmp, 'Projects', '022 - Test', 'Longform', 'other.png');
    fs.mkdirSync(path.dirname(existingDraft), { recursive: true });
    fs.mkdirSync(conv, { recursive: true });
    fs.writeFileSync(existingDraft, PNG_BYTES);
    fs.writeFileSync(outsideImg, PNG_BYTES);

    const saved = saveReferences(drafts, conv, '02', {
      pasted: [JPG_BYTES.toString('base64')],
      drafts: ['022 - Test/Longform/Packaging/Drafts/Gemini 01/01.png'],
    });
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatch(/References[/\\]02 - 1\.jpg$/);
    expect(saved[1]).toMatch(/References[/\\]02 - 2\.png$/);
    expect(fs.existsSync(saved[0])).toBe(true);

    expect(() => saveReferences(drafts, conv, '03', { pasted: Array(5).fill(PNG_BYTES.toString('base64')) })).toThrow(/at most 4/);
    expect(() => saveReferences(drafts, conv, '03', { drafts: ['022 - Test/Longform/other.png'] })).toThrow(/draft images/);
  });
});
