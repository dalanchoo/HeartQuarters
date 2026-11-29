import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { readProject } from './projects';
import { readRelatedProjects, relatedWritingCount, RELATED_WRITING_FILE, setRelatedProject } from './related-projects';
import { makeTree, removeTree } from './testing';

const VIDEO = '023 - SDAM & Grief';
const SECOND_VIDEO = '024 - Another Video';
const SHORTS_ONLY = '008 - SDAM Memory Assumed';
const STANDALONE = '999 - Shorts/2026/999-2026-01 - Standalone';
const WRITING = 'My Wisdom/SDAM & Grief';
const SECOND_WRITING = 'My Journey/2024-09 – A Follow-up';
const OVERVIEW = 'My Wisdom/@ My Wisdom Overview';
let root: string;
let original: { videoProjectsDir: string; writingDir: string };

beforeEach(() => {
  root = makeTree({
    [`Video Projects/${VIDEO}/Longform/Packaging/`]: '',
    [`Video Projects/${VIDEO}/Shorts/First Clip/Packaging/`]: '',
    [`Video Projects/${VIDEO}/Shorts/Second Clip/Packaging/`]: '',
    [`Video Projects/${SECOND_VIDEO}/Longform/`]: '',
    [`Video Projects/${SHORTS_ONLY}/Shorts/Clip/Packaging/`]: '',
    [`Video Projects/${STANDALONE}/Packaging/`]: '',
    [`Writing/${WRITING}/Drafts/Draft.docx`]: 'first draft',
    [`Writing/${SECOND_WRITING}/Drafts/Draft.docx`]: 'follow-up draft',
    [`Writing/${OVERVIEW}/`]: '',
    'Elsewhere/keep.txt': 'untouched',
    'data/cache.json': '{}',
  });
  original = { videoProjectsDir: config.videoProjectsDir, writingDir: config.writingDir };
  config.videoProjectsDir = path.join(root, 'Video Projects');
  config.writingDir = path.join(root, 'Writing');
});

afterEach(() => {
  Object.assign(config, original);
  removeTree(root);
});

describe('related video and writing projects', () => {
  it('reads both directions from one Drive file and supports multiple links without duplicates', () => {
    expect(readRelatedProjects('writing', WRITING).linked).toEqual([]);
    expect(readRelatedProjects('video', VIDEO).choices.map((item) => item.id)).not.toContain(OVERVIEW);
    setRelatedProject(VIDEO, WRITING, true);
    setRelatedProject(VIDEO, WRITING, true);
    setRelatedProject(VIDEO, SECOND_WRITING, true);
    setRelatedProject(SECOND_VIDEO, WRITING, true);

    removeTree(path.join(root, 'data'));
    const file = path.join(config.videoProjectsDir, VIDEO, RELATED_WRITING_FILE);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual([WRITING, SECOND_WRITING]);
    expect(readRelatedProjects('writing', WRITING).linked.map(({ id }) => id)).toEqual([VIDEO, SECOND_VIDEO]);
    expect(readRelatedProjects('video', VIDEO).linked.map(({ id }) => id)).toEqual([WRITING, SECOND_WRITING]);
    expect(readRelatedProjects('video', VIDEO).choices).toEqual([]);

    expect(setRelatedProject(VIDEO, WRITING, false)).toEqual({ projectId: VIDEO, count: 1 });
    expect(readRelatedProjects('writing', WRITING).linked.map(({ id }) => id)).toEqual([SECOND_VIDEO]);
    expect(readRelatedProjects('video', VIDEO).linked.map(({ id }) => id)).toEqual([SECOND_WRITING]);
    expect(fs.readFileSync(path.join(config.writingDir, WRITING, 'Drafts', 'Draft.docx'), 'utf8')).toBe('first draft');
  });

  it('offers only Longforms for new links and keeps any older shorts-only links accessible', () => {
    expect(readRelatedProjects('writing', WRITING).choices.map(({ id }) => id)).toEqual([VIDEO, SECOND_VIDEO]);
    expect(readRelatedProjects('video', SHORTS_ONLY)).toEqual({ linked: [], choices: [] });
    expect(relatedWritingCount(readProject(SHORTS_ONLY))).toBe(0);
    expect(() => setRelatedProject(SHORTS_ONLY, WRITING, true)).toThrow(/with a Longform/);
    expect(() => setRelatedProject(STANDALONE, WRITING, true)).toThrow(/with a Longform/);

    const legacyFile = path.join(config.videoProjectsDir, SHORTS_ONLY, RELATED_WRITING_FILE);
    fs.writeFileSync(legacyFile, JSON.stringify([WRITING]));
    expect(readRelatedProjects('writing', WRITING).linked.map(({ id }) => id)).toEqual([SHORTS_ONLY]);
    expect(readRelatedProjects('video', SHORTS_ONLY)).toMatchObject({ linked: [{ id: WRITING }], choices: [] });
    expect(relatedWritingCount(readProject(SHORTS_ONLY))).toBe(1);
    expect(setRelatedProject(SHORTS_ONLY, WRITING, false)).toEqual({ projectId: SHORTS_ONLY, count: 0 });
  });

  it('tracks the Longform links once for all its Shorts', () => {
    const project = readProject(VIDEO);
    expect(project.hasLongform).toBe(true);
    expect(project.shortCount).toBe(2);
    expect(setRelatedProject(VIDEO, WRITING, true)).toEqual({ projectId: VIDEO, count: 1 });
    expect(relatedWritingCount(project)).toBe(1);
    expect(readRelatedProjects('writing', WRITING).linked.map(({ id }) => id)).toEqual([VIDEO]);
    expect(setRelatedProject(VIDEO, WRITING, false)).toEqual({ projectId: VIDEO, count: 0 });
    expect(relatedWritingCount(project)).toBe(0);
    const shorts = path.join(config.videoProjectsDir, VIDEO, 'Shorts');
    for (const short of fs.readdirSync(shorts)) {
      expect(fs.existsSync(path.join(shorts, short, RELATED_WRITING_FILE))).toBe(false);
    }
  });

  it('follows video-folder renames and allows unavailable writing to be unlinked', () => {
    setRelatedProject(VIDEO, WRITING, true);
    const renamed = '023 - Retitled Video';
    fs.renameSync(path.join(config.videoProjectsDir, VIDEO), path.join(config.videoProjectsDir, renamed));
    expect(readRelatedProjects('writing', WRITING).linked).toEqual([{ id: renamed, label: renamed }]);

    fs.renameSync(path.join(config.writingDir, WRITING), path.join(config.writingDir, 'My Wisdom', 'Retitled Piece'));
    expect(readRelatedProjects('video', renamed).linked).toEqual([{ id: WRITING, label: WRITING, unavailable: true }]);
    setRelatedProject(renamed, WRITING, false);
    expect(readRelatedProjects('video', renamed).linked).toEqual([]);
  });

  it('rejects invalid targets and refuses to read or write a sidecar junction outside Video Projects', () => {
    expect(() => setRelatedProject(`${VIDEO}/Longform`, WRITING, true)).toThrow(/video project/);
    expect(() => setRelatedProject(VIDEO, OVERVIEW, true)).toThrow(/Substack piece/);
    expect(() => setRelatedProject(VIDEO, '../Elsewhere', true)).toThrow(/writing folder/);
    fs.symlinkSync(path.join(root, 'Elsewhere'), path.join(config.videoProjectsDir, VIDEO, RELATED_WRITING_FILE), 'junction');
    expect(() => setRelatedProject(VIDEO, WRITING, true)).toThrow(/outside the allowed folder/);
    expect(() => readRelatedProjects('writing', WRITING)).toThrow(/outside the allowed folder/);
    expect(fs.readdirSync(path.join(root, 'Elsewhere'))).toEqual(['keep.txt']);
  });
});
