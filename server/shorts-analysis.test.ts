import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from './config.js';
import { makeTree, removeTree } from './testing.js';
import { chooseShorts, retentionAt, shortsReports, startShortsAnalysis, type Sources } from './shorts-analysis.js';
import type { ReviewedShort } from './shorts-review.js';

const videos = vi.hoisted(() => [] as unknown[]);
vi.mock('./channel-videos.js', () => ({ readChannelVideos: () => ({ channel: { id: 'c', title: 'c' }, updatedAt: '2026-12-01T00:00:00Z', videos }) }));

const reviewed = (id: string, verdict: ReviewedShort['verdict'], viewsIndex: number, views = 100): ReviewedShort =>
  ({ id, title: id, piece: `P/${id}`, publishedAt: '2026-06-01T00:00:00Z', seconds: 20, views, percentViewed: 50, viewsIndex, percentDiff: 0, verdict });

let workspace: string; let previous: string; let previousSkills: string;
beforeEach(() => {
  workspace = makeTree({ 'Projects/': '' });
  previous = config.videoProjectsDir; config.videoProjectsDir = path.join(workspace, 'Projects');
  previousSkills = config.skillsDir; config.skillsDir = path.join(workspace, 'Skills');
  videos.length = 0;
  [1000, 1000, 5, 30, ...Array<number>(10).fill(100)].forEach((views, i) => videos.push({
    id: `video${i}`, title: `Title ${i}`, kind: 'short', privacy: 'public', publishedAt: '2026-06-01T00:00:00Z', seconds: 20,
    piece: `001 - Video/Shorts/001_S${i}`, numbers: { views, averageViewPercentage: 50 },
  }));
});
afterEach(() => { config.videoProjectsDir = previous; config.skillsDir = previousSkills; removeTree(workspace); });

const sources = (ask: Sources['ask']): Sources => ({
  ask, token: async () => 'token', hook: async () => ({ curve: [[0.01, 1.2], [0.5, 0.6], [1, 0.4]], engagedShare: 0.5 }),
  transcript: async () => 'First line.', still: async () => false,
});

describe('shorts analysis', () => {
  it('compares the best Strong with the worst Weak and leaves out barely seen Shorts', () => {
    const strong = Array.from({ length: 25 }, (_, i) => reviewed(`s${i}`, 'Strong', 2 + i));
    const weak = Array.from({ length: 25 }, (_, i) => reviewed(`w${i}`, 'Weak', 0.1 + i / 100));
    const chosen = chooseShorts([...strong, ...weak, reviewed('unseen', 'Weak', 0.01, 5), reviewed('typical', 'Typical', 1)]);
    expect(chosen).toHaveLength(40);
    expect(chosen[0].id).toBe('s24');
    expect(chosen.map((s) => s.id)).not.toContain('unseen');
    expect(chosen.map((s) => s.id)).toContain('w0');
    expect(chosen.map((s) => s.id)).not.toContain('w24');
  });

  it('reads the retention curve at a few points', () => {
    expect(retentionAt([[0.01, 1.2], [0.15, 0.9], [0.5, 0.6], [1, 0.4]], 20)).toEqual({ start: 1.2, '3s': 0.9, '25%': 0.9, '50%': 0.6, '75%': 0.6, end: 0.4 });
    expect(retentionAt([], 20)).toEqual({});
  });

  it('saves the report and its evidence in the projects folder', async () => {
    const ask = vi.fn(async (_ai, _prompt, cwd: string) => {
      expect(fs.readFileSync(path.join(cwd, 'Evidence.json'), 'utf8')).toContain('First line.');
      return '## What Separates Them\nHooks.';
    });
    const { job, finished } = startShortsAnalysis('claude', sources(ask));
    expect(() => startShortsAnalysis('claude', sources(ask))).toThrow('already');
    await finished;
    expect(job).toMatchObject({ state: 'done' });
    const [report] = shortsReports();
    expect(report.text).toMatch(/Compared 2 Strong and 1 Weak[\s\S]*Hooks\./);
    expect(fs.existsSync(path.join(config.videoProjectsDir, '_HeartQuarters/Shorts Review', report.name, 'Evidence.json'))).toBe(true);
  });

  it('saves nothing when the AI fails', async () => {
    const { job, finished } = startShortsAnalysis('codex', sources(async () => { throw new Error('Signed out.'); }));
    await finished;
    expect(job).toMatchObject({ state: 'failed', error: 'Signed out.' });
    expect(shortsReports()).toEqual([]);
  });
});
