import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkedPieces, linkedSubstackText, linkedTranscript } from './chat-linked-content';
import { config } from './config';
import { makeTree, removeTree } from './testing';

let root: string;
let savedProjects: string;
let savedWriting: string;

beforeEach(() => {
  root = makeTree({
    'Projects/001 - Video/Longform/Subtitles/001-captions.txt': 'What I said on camera.',
    "Writing/My Journey/2024-06-08 – Dad's Death/Drafts/2024-06-08 – Dad's Death.docx": 'main',
    "Writing/My Journey/2024-06-08 – Dad's Death/Drafts/2024-06-08 - Brainstorm.docx": 'other',
  });
  savedProjects = config.videoProjectsDir;
  savedWriting = config.writingDir;
  config.videoProjectsDir = path.join(root, 'Projects');
  config.writingDir = path.join(root, 'Writing');
});

afterEach(() => {
  config.videoProjectsDir = savedProjects;
  config.writingDir = savedWriting;
  vi.restoreAllMocks();
  removeTree(root);
});

describe('Chat links to local material', () => {
  it('resolves project and Short links to their video pieces', () => {
    expect(linkedPieces('#Videos/001%20-%20Video')).toEqual(['001 - Video/Longform', '001 - Video']);
    expect(linkedPieces('#Videos/005%20-%20Series%2F005B%20-%20Part')).toEqual(['005 - Series/005B - Part/Longform', '005 - Series/005B - Part']);
    expect(linkedPieces('#Videos/002%20-%20Video/002%20-%20Video%2FShorts%2FS01')).toEqual(['002 - Video/Shorts/S01']);
    expect(linkedPieces('https://youtube.com/watch?v=x')).toEqual([]);
    expect(linkedPieces('#Videos/%E0%A4%A')).toEqual([]);
  });

  it('provides transcripts for local links and skips missing or outside pieces', async () => {
    await expect(linkedTranscript('#Videos/001%20-%20Video')).resolves.toEqual({ text: 'What I said on camera.', source: 'transcript' });
    await expect(linkedTranscript('#Videos/999%20-%20Gone')).resolves.toBeNull();
    await expect(linkedTranscript('#Videos/..%2FWriting')).resolves.toBeNull();
  });

  it('provides the matching main draft of a linked Substack entry', async () => {
    const extract = vi.spyOn(mammoth, 'extractRawText').mockImplementation(async (opts) => ({
      value: fs.readFileSync((opts as { path: string }).path, 'utf8'), messages: [],
    }));
    await expect(linkedSubstackText("#Substack/My%20Journey%2F2024-06-08%20%E2%80%93%20Dad's%20Death")).resolves.toBe('main');
    expect(extract).toHaveBeenCalledTimes(1);
  });
});
