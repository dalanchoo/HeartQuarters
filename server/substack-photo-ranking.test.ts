// Photos of John for a Substack post's packages: fake folders, fake photos and a fake AI, so no real AI runs.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AskAi } from './brief';
import { config } from './config';
import { clearExpressionIndex, type ExpressionPhoto } from './expressions';
import { RANKING_FILE } from './photo-ranking';
import { choosePackagePhoto, packagePhotos, photoForPackage, readWritingRanking, startWritingRanking, substackRankingPrompt, writingPlace } from './substack-photo-ranking';
import { makeTree, removeTree } from './testing';

const ID = 'My Journey/The Day I Knew';
const photo = (p: string): ExpressionPhoto => ({ path: p, name: p.split('/').pop()!, category: p.split('/').slice(0, -1).join('/'), tags: [] });
const PHOTOS = [photo('Positive/Warmth/Warm_001.jpg'), photo('Positive/Warmth/Warm_002.jpg'), photo('Doubt/Unsure/Unsure_001.jpg')];
const pick = (n: number) => ({
  title: `Title ${n}`, thumbnailText: n === 2 ? '' : 'WORDS', accent: '', expression: 'Positive > Warmth (warm smile)', background: 'a beach', why: 'because', backedBy: ['Claude'],
  substack: { subtitle: 's', seoTitle: 't', seoDescription: 'd', socialTitle: 't', socialDescription: 'd', postUrl: 'u', tags: 'A' },
});

let root: string;
let original: { writingDir: string; expressionsDir: string; skillsDir: string };
const small = async (full: string) => { const out = path.join(root, `small-${path.basename(full)}`); fs.writeFileSync(out, full); return out; };
const drafts = (...p: string[]) => path.join(root, 'Writing', ID, 'Packaging', 'Drafts', ...p);
const deps = (ask: AskAi) => ({ ask, small, photos: () => PHOTOS, starred: () => [] as string[], shots: () => [] });
let asks = 0;
const answering = (photoPath: string): AskAi => async () => { asks++; return JSON.stringify({ ranked: [{ photo: photoPath, why: 'a warm smile' }] }); };

beforeEach(() => {
  asks = 0;
  root = makeTree({
    [`Writing/${ID}/Packaging/Drafts/Picks.json`]: JSON.stringify({ picks: [pick(1), pick(2), pick(3)] }),
    ...Object.fromEntries(PHOTOS.map(({ path: p }) => [`Expressions/${p}`, 'fake photo'])),
  });
  original = { writingDir: config.writingDir, expressionsDir: config.expressionsDir, skillsDir: config.skillsDir };
  config.writingDir = path.join(root, 'Writing');
  config.expressionsDir = path.join(root, 'Expressions');
  config.skillsDir = path.join(root, 'Skills');
});

afterEach(() => {
  Object.assign(config, original);
  clearExpressionIndex();
  removeTree(root);
});

describe('ranking photos for a package', () => {
  it('asks about a Substack post, not a YouTube thumbnail, and saves one ranking per package', async () => {
    let seen = '';
    const ask: AskAi = async (_ai, prompt) => { seen = prompt; return JSON.stringify({ ranked: [{ photo: PHOTOS[1].path, why: 'a warm smile' }] }); };
    expect(readWritingRanking(ID, 0, deps(ask))).toEqual({ ranking: null, job: null });
    const { job, finished } = startWritingRanking(ID, 0, deps(ask));
    expect(job).toMatchObject({ state: 'working', ai: 'claude', title: 'Title 1' });
    expect(() => startWritingRanking(ID, 1, deps(ask))).toThrow(/already looking/);
    await finished;
    expect(job.state).toBe('done');
    expect(job.looked).toBe(2); // the two photos in the package's category
    expect(seen).toContain('Substack post in My Journey');
    expect(seen).toContain('THE PACKAGE:');
    expect(seen).toContain('- Title: "Title 1"');
    expect(seen).not.toContain('THE PAIR:');
    const saved = readWritingRanking(ID, 0, deps(ask)).ranking;
    expect(saved?.ranked).toEqual([{ photo: PHOTOS[1].path, why: 'a warm smile' }]);
    expect(readWritingRanking(ID, 1, deps(ask)).ranking).toBeNull(); // another package has none
    expect(JSON.parse(fs.readFileSync(drafts(RANKING_FILE), 'utf8')).rankings).toHaveLength(1);
  });

  it('says why a ranking could not be made', async () => {
    const { job, finished } = startWritingRanking(ID, 0, deps(async () => 'no json'));
    await finished;
    expect(job).toMatchObject({ state: 'failed' });
    expect(job.error).toMatch(/expected form/);
    expect(() => startWritingRanking(ID, 7, deps(answering('x')))).toThrow(/not one of the top 3/);
  });

  it('has the prompt only change its first paragraph', () => {
    const prompt = substackRankingPrompt(pick(1), [{ file: '01.jpg', photo: PHOTOS[0].path, category: 'Positive > Warmth', starred: false, aiGenerated: false }], '/skills/SKILL.md');
    expect(prompt.startsWith('Choose the best photos of John for the thumbnail of a Heart Mind Fusion Substack post in My Journey.')).toBe(true);
    expect(prompt).toContain('/skills/SKILL.md');
    expect(prompt).toContain('{"ranked":[{"photo"');
    expect(writingPlace(ID)).toMatchObject({ root: 'writing', drafts: drafts() });
  });
});

describe('the photo for a package', () => {
  it('is the one John picked, which needs a photo that is in the library', () => {
    expect(packagePhotos(ID)).toEqual([null, null, null]);
    expect(choosePackagePhoto(ID, 1, PHOTOS[2].path)).toEqual({ photo: PHOTOS[2].path });
    choosePackagePhoto(ID, 0, PHOTOS[0].path);
    expect(packagePhotos(ID)).toEqual([PHOTOS[0].path, PHOTOS[2].path, null]);
    expect(() => choosePackagePhoto(ID, 0, 'Nope/Gone.jpg')).toThrow(/isn't in the expressions library/);
    expect(() => choosePackagePhoto(ID, 0, '')).toThrow(/Choose a photo/);
    expect(() => choosePackagePhoto(ID, 3, PHOTOS[0].path)).toThrow(/not one of the top 3/);
  });

  it('forgets the pick when the brief brings new packages', () => {
    choosePackagePhoto(ID, 0, PHOTOS[0].path);
    fs.writeFileSync(drafts('Picks.json'), JSON.stringify({ picks: [{ ...pick(1), title: 'A different title' }, pick(2), pick(3)] }));
    expect(packagePhotos(ID)[0]).toBeNull();
  });

  it('is the picked photo, else the top of its ranking, ranking it first only when it has none', async () => {
    choosePackagePhoto(ID, 0, PHOTOS[2].path);
    expect(await photoForPackage(ID, 0, 'claude', deps(answering(PHOTOS[0].path)))).toBe(PHOTOS[2].path);
    expect(asks).toBe(0); // a picked photo asks no AI

    expect(await photoForPackage(ID, 1, 'claude', deps(answering(PHOTOS[1].path)))).toBe(PHOTOS[1].path);
    expect(asks).toBe(1);
    expect(await photoForPackage(ID, 1, 'claude', deps(answering(PHOTOS[0].path)))).toBe(PHOTOS[1].path); // the saved ranking, no new ask
    expect(asks).toBe(1);
  });

  it('says when no photo suits the package', async () => {
    const none: AskAi = async () => JSON.stringify({ ranked: [] });
    await expect(photoForPackage(ID, 2, 'claude', deps(none))).rejects.toThrow(/found no suitable photo/);
  });
});
