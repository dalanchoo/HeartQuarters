// A video project's playable assets, found in a fake projects folder.
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { pieceAssets } from './piece-assets';
import { makeTree, removeTree } from './testing';

const P = '022 - Worth Telling Them/Longform';
let root: string;
let original: string;

beforeEach(() => {
  root = makeTree({
    [`${P}/Raw/Take 3 Part 1.mp4`]: 'v',
    [`${P}/Raw/Backup/Take 1 Video.mp4`]: 'v',
    [`${P}/B-Roll/Philosopher/Philosopher 1.mp4`]: 'v',
    [`${P}/B-Roll/Philosopher/notes.docx`]: 'x',
    [`${P}/B-Roll/Reminisce 1.mp4`]: 'v',
    [`${P}/Intermediate/B-Roll Graded/Philosopher 1 - v12.mp4`]: 'v',
    [`${P}/Intermediate/Motion Graphics/g00-sdam.mov`]: 'v',
    [`${P}/Audio/Music/022 - 1 Deciding.wav`]: 'a',
    [`${P}/Subtitles/022-captions.srt`]: 't',
    [`${P}/Subtitles/022-captions.words.json`]: '{}',
    [`${P}/Intermediate/Transcript/Take 1.txt`]: 't',
  });
  original = config.videoProjectsDir;
  config.videoProjectsDir = root;
});

afterEach(() => {
  config.videoProjectsDir = original;
  removeTree(root);
});

describe('pieceAssets', () => {
  it('lists each group that has files, with names relative to the group folder', () => {
    const groups = pieceAssets(P);
    expect(groups.map((g) => g.id)).toEqual(['raw', 'broll', 'graded', 'motion', 'audio', 'transcripts']);
    expect(groups[1].files.map((f) => f.name)).toEqual(['Philosopher/Philosopher 1.mp4', 'Reminisce 1.mp4']); // not the .docx
    expect(groups[1].files[0].path).toBe(`${P}/B-Roll/Philosopher/Philosopher 1.mp4`);
    expect(groups.find((g) => g.id === 'audio')).toMatchObject({ kind: 'audio' });
  });

  it('lists the raw takes, naming the ones in the Backup folder by it', () => {
    expect(pieceAssets(P)[0].files.map((f) => f.name)).toEqual(['Backup/Take 1 Video.mp4', 'Take 3 Part 1.mp4']);
  });

  it('names a transcript by its folder, and leaves out files that are not text', () => {
    const t = pieceAssets(P).find((g) => g.id === 'transcripts')!;
    expect(t.files.map((f) => f.name)).toEqual(['Subtitles/022-captions.srt', 'Transcript/Take 1.txt']);
  });

  it('is empty for a piece with no assets, and refuses a path outside the projects folder', () => {
    expect(pieceAssets('000 - Nothing/Longform')).toEqual([]);
    expect(() => pieceAssets('../..')).toThrow();
    expect(path.isAbsolute(root)).toBe(true);
  });
});
