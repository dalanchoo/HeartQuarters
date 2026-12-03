import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from './config.js';
import { readChat } from './chat.js';
import { makeTree, removeTree } from './testing.js';
import { chooseShorts, discussShortsReport, retentionAt, saveStyleHistory, shortsReports, startShortsAnalysis, trashShortsReport, type Sources } from './shorts-analysis.js';
import type { ReviewedShort } from './shorts-review.js';

const videos = vi.hoisted(() => [] as unknown[]);
vi.mock('./channel-videos.js', () => ({ readChannelVideos: () => ({ channel: { id: 'c', title: 'c' }, updatedAt: '2026-12-01T00:00:00Z', videos }) }));

const reviewed = (id: string, verdict: ReviewedShort['verdict'], viewsIndex: number, views = 100): ReviewedShort =>
  ({ id, title: id, piece: `P/${id}`, publishedAt: '2026-06-01T00:00:00Z', seconds: 20, views, percentViewed: 50, viewsIndex, percentDiff: 0, verdict });

let workspace: string; let previous: string; let previousSkills: string; let previousTrash: string;
beforeEach(() => {
  workspace = makeTree({ 'Projects/': '' });
  previous = config.videoProjectsDir; config.videoProjectsDir = path.join(workspace, 'Projects');
  previousSkills = config.skillsDir; config.skillsDir = path.join(workspace, 'Skills');
  previousTrash = config.trashDir; config.trashDir = path.join(workspace, 'Trash');
  videos.length = 0;
  [1000, 1000, 5, 30, ...Array<number>(10).fill(100)].forEach((views, i) => videos.push({
    id: `video${i}`, title: `Title ${i}`, kind: 'short', privacy: 'public', publishedAt: '2026-06-01T00:00:00Z', seconds: 20,
    piece: `001 - Video/Shorts/001_S${i}`, numbers: { views, averageViewPercentage: 50 },
  }));
});
afterEach(() => { config.videoProjectsDir = previous; config.skillsDir = previousSkills; config.trashDir = previousTrash; removeTree(workspace); });

const sources = (ask: Sources['ask']): Sources => ({
  ask, token: async () => 'token', hook: async () => ({ curve: [[0.01, 1.2], [0.5, 0.6], [1, 0.4]], engagedShare: 0.5 }),
  transcript: async () => 'First line.', still: async () => false,
});

describe('shorts analysis', () => {
  it('compares the best Strong with the worst Weak and leaves out barely seen Shorts', () => {
    const strong = Array.from({ length: 25 }, (_, i) => reviewed(`s${i}`, 'Strong', 2 + i));
    const weak = Array.from({ length: 25 }, (_, i) => reviewed(`w${i}`, 'Weak', 0.1 + i / 100));
    const all = [...strong, ...weak, reviewed('unseen', 'Weak', 0.01, 5), reviewed('typical', 'Typical', 1)];
    expect(chooseShorts(all)).toHaveLength(50);
    expect(chooseShorts(all, 'all')).toHaveLength(50);
    const chosen = chooseShorts(all, 20);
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

  const plan = { reviewers: ['claude' as const, 'codex' as const], combiner: 'gemini' as const };

  it('saves each review, the combined recommendations and a summary in the projects folder', async () => {
    saveStyleHistory('2025-12-14: One caption.');
    const ask = vi.fn(async (ai: string, prompt: string, cwd: string) => {
      expect(fs.readFileSync(path.join(cwd, 'Evidence.json'), 'utf8')).toContain('First line.');
      expect(fs.readFileSync(path.join(cwd, 'StyleHistory.txt'), 'utf8')).toContain('One caption.');
      if (prompt.includes('Independently')) return `Review by ${ai}`;
      if (prompt.includes('Independent reviews')) return fs.readFileSync(path.join(cwd, 'ChatGPT.md'), 'utf8') === 'Review by codex' ? 'Combined.' : '';
      return 'Short version.';
    });
    const { job, finished } = startShortsAnalysis(plan, sources(ask));
    expect(() => startShortsAnalysis(plan, sources(ask))).toThrow('already');
    await finished;
    expect(job).toMatchObject({ state: 'done', models: { claude: 'done', codex: 'done', gemini: 'skipped' } });
    const [report] = shortsReports();
    expect(report).toMatchObject({ state: 'saved', claude: 'Review by claude\n', gemini: null, summary: 'Short version.\n' });
    expect(report.recommendations).toMatch(/Compared 2 Strong and 1 Weak[\s\S]*Combined\./);
    expect(fs.existsSync(path.join(config.videoProjectsDir, '_HeartQuarters/Shorts Review', report.name, 'Evidence.json'))).toBe(true);

    const chat = readChat(discussShortsReport(report.name).chatId);
    expect(chat.title).toBe(`Shorts Review ${report.name}`);
    expect(chat.messages).toHaveLength(1);
    expect(chat.messages[0].files).toEqual(['Summary.md', 'Recommendations.md', 'Claude Review.md', 'ChatGPT Review.md', 'Evidence.json', 'Style History.txt', 'Current Style History.txt'].map((f) => `Shorts ${report.name} ${f}`));
    expect(() => discussShortsReport('2001-01-01')).toThrow('Report not found.');
  });

  it('keeps the finished reviews and says why when one AI fails, and can move that report to Trash', async () => {
    const { job, finished } = startShortsAnalysis(plan, sources(async (ai) => { if (ai === 'codex') throw new Error('Signed out.'); return 'Fine.'; }));
    await finished;
    expect(job.state).toBe('failed');
    const [report] = shortsReports();
    expect(report).toMatchObject({ state: 'incomplete', claude: 'Fine.\n', recommendations: null, failure: 'ChatGPT: Signed out.\n' });
    expect(() => trashShortsReport('../..')).toThrow('Invalid');
    const { trashPath } = trashShortsReport(report.name);
    expect(fs.readFileSync(path.join(trashPath, 'Claude.md'), 'utf8')).toBe('Fine.\n');
    expect(shortsReports()).toEqual([]);
  });
});
