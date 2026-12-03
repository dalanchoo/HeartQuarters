import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { config } from './config.js';
import { getRecutBriefJob, readRecutBrief, startRecutBrief } from './recut-brief.js';
import { makeTree, removeTree } from './testing.js';
import { startShortsProposal } from './claude.js';

vi.mock('./claude.js', async () => {
  const actual = await vi.importActual<typeof import('./claude.js')>('./claude.js');
  return { ...actual, startShortsProposal: vi.fn(), getRun: vi.fn(() => null) };
});

let root: string;
let prevProjects: string;

beforeEach(() => {
  root = makeTree({
    '023 - Test/Longform/Subtitles/023-captions.words.json': JSON.stringify({ words: [{ start: 0, end: 1, word: 'Hi' }] }),
    '023 - Test/Shorts/Shorts Plan - Recut.json': JSON.stringify({ shorts: [] }),
  });
  prevProjects = config.videoProjectsDir;
  config.videoProjectsDir = root;
  vi.clearAllMocks();
});

afterEach(() => {
  config.videoProjectsDir = prevProjects;
  removeTree(root);
});

it('runs selected proposers in parallel, writes Recut Brief.md, and starts the final picker', async () => {
  const ask = vi.fn(async (ai: string) => {
    if (ai === 'codex') throw new Error('Codex offline');
    return `## Proposals: ${ai === 'claude' ? 'Claude' : 'Gemini'}\n- S01: Great moment`;
  });

  await startRecutBrief('023 - Test', { reviewers: ['claude', 'codex', 'gemini'], combiner: 'claude' }, ask);

  await vi.waitFor(() => {
    const job = getRecutBriefJob('023 - Test');
    expect(job?.picker.state).toBe('working');
  });

  const job = getRecutBriefJob('023 - Test')!;
  expect(job.proposers.claude.state).toBe('done');
  expect(job.proposers.codex.state).toBe('failed');
  expect(job.proposers.codex.error).toBe('Codex offline');
  expect(job.proposers.gemini.state).toBe('done');

  const brief = readRecutBrief('023 - Test')!;
  expect(brief).toContain('## Proposals: Claude');
  expect(brief).toContain('## Proposals: Gemini');
  expect(fs.existsSync(path.join(root, '023 - Test', 'Shorts', 'Recut Brief.md'))).toBe(true);
  expect(startShortsProposal).toHaveBeenCalledWith(
    '023 - Test',
    false,
    'claude',
    'recut',
    null,
    expect.stringContaining('Recut Brief.md'),
  );
});
