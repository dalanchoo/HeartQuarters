import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMENTS_DIR, type StoredCommentThread, type VideoCommentsFile } from './channel-comments';
import { RESEARCH_DIR, gatherTopicEvidence, listTopicReports, readTopicReport, runTopicResearch, sendResearchMessage, topicCounts, topicLabel, topicVideos } from './channel-research';
import type { ChannelVideo } from './channel-videos';
import { config } from './config';
import { makeTree, removeTree } from './testing';

let root: string;
let saved: string;

function video(id: string, over: Partial<ChannelVideo> = {}): ChannelVideo {
  return {
    id, title: `Video ${id}`, publishedAt: '2026-01-01T00:00:00Z', seconds: 600, privacy: 'public', kind: 'longform', kindGuessed: false,
    piece: null, numbers: null, topic: 'unassigned', topic2: 'unassigned', angle: 'unassigned', angle2: 'unassigned', note: '', ...over,
  };
}

function thread(id: string, text: string, over: Partial<StoredCommentThread> = {}): StoredCommentThread {
  return {
    id, topLevelCommentId: id, author: 'Viewer', isOwner: false, text, publishedAt: '2026-02-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z',
    likeCount: 0, totalReplyCount: 0, replies: [], ownerReplied: false, ...over,
  };
}

function saveComments(videoId: string, threads: StoredCommentThread[]) {
  const dir = path.join(config.videoProjectsDir, COMMENTS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const file: VideoCommentsFile = { version: 1, videoId, syncedAt: '2026-02-02T00:00:00Z', threads };
  fs.writeFileSync(path.join(dir, `${videoId}.json`), JSON.stringify(file));
}

const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';

beforeEach(() => {
  root = makeTree({ 'Projects/001 - SDAM Story/Subtitles/001-captions.txt': 'I cannot relive my memories.' });
  saved = config.videoProjectsDir;
  config.videoProjectsDir = path.join(root, 'Projects');
});

afterEach(() => {
  config.videoProjectsDir = saved;
  removeTree(root);
});

const videos = () => [
  video(A, { topic: 'sdam', piece: '001 - SDAM Story', publishedAt: '2026-01-01T00:00:00Z' }),
  video(B, { topic: 'aphantasia', topic2: 'sdam', kind: 'short', publishedAt: '2026-03-01T00:00:00Z' }),
  video(C, { topic: 'psychedelics' }),
];

describe('channel research', () => {
  it('matches videos by main or second topic, newest first', () => {
    expect(topicVideos('sdam', videos()).map((v) => v.id)).toEqual([B, A]);
    expect(topicLabel('sdam')).toBe('SDAM');
    expect(topicLabel('psychedelics')).toBe('Psychedelics');
  });

  it('counts viewer comments per topic and leaves out John\'s own comments', () => {
    saveComments(A, [thread('t1', 'Do you dream?'), thread('t2', 'Pinned by me', { isOwner: true })]);
    saveComments(B, [thread('t3', 'Same here')]);
    const counts = topicCounts(videos());
    expect(counts.find((c) => c.topic === 'sdam')).toEqual({ topic: 'sdam', videos: 2, comments: 2 });
    expect(counts.find((c) => c.topic === 'unassigned' as never)).toBeUndefined();
  });

  it('rejects unknown topics', async () => {
    await expect(gatherTopicEvidence('unassigned', undefined, videos())).rejects.toThrow('Choose a topic');
    await expect(gatherTopicEvidence('../etc', undefined, videos())).rejects.toThrow('Choose a topic');
    expect(() => listTopicReports('nope')).toThrow('Choose a topic');
  });

  it('gives the AI one file per video with comments and transcript, and saves the report to Drive', async () => {
    saveComments(A, [thread('t1', 'Do you dream in pictures?', { likeCount: 5, replies: [{ id: 'r1', author: 'John', isOwner: true, text: 'Not really.', publishedAt: '', updatedAt: '', likeCount: 0 }], ownerReplied: true })]);
    let seenPrompt = '';
    let seenFiles: Record<string, string> = {};
    const fakeAsk = async (_ai: 'claude' | 'codex' | 'gemini', prompt: string, cwd: string) => {
      seenPrompt = prompt;
      seenFiles = Object.fromEntries(fs.readdirSync(cwd).map((name) => [name, fs.readFileSync(path.join(cwd, name), 'utf8')]));
      return '## Unanswered Questions\nNone yet.';
    };
    const result = await runTopicResearch('sdam', 'claude', 'What about dreams?', fakeAsk, videos());

    expect(seenPrompt).toContain('“SDAM”');
    expect(seenPrompt).toContain("own audience only");
    expect(seenPrompt).toContain('What about dreams?');
    expect(Object.keys(seenFiles).sort()).toEqual(['01 - Video bbbbbbbbbbb.md', '02 - Video aaaaaaaaaaa.md']);
    const longform = seenFiles['02 - Video aaaaaaaaaaa.md'];
    expect(longform).toContain('Do you dream in pictures?');
    expect(longform).toContain('John replied');
    expect(longform).toContain('  - John: Not really.');
    expect(longform).toContain('I cannot relive my memories.');
    expect(seenFiles['01 - Video bbbbbbbbbbb.md']).toContain('Not linked to a project');

    expect(result).toMatchObject({ ai: 'claude', focus: 'What about dreams?', commentCount: 1, transcriptCount: 1, text: '## Unanswered Questions\nNone yet.' });
    expect(fs.readdirSync(path.join(config.videoProjectsDir, RESEARCH_DIR, 'sdam', 'Reports'))).toHaveLength(1);
    expect(listTopicReports('sdam')).toEqual([{ id: result.id, ai: result.ai, at: result.at }]);
    expect(readTopicReport('sdam', result.id)).toEqual(result);
  });

  it('continues the conversation about a report with any AI, saving each turn', async () => {
    const first = await runTopicResearch('sdam', 'claude', '', async () => 'Report by Claude', videos());
    const reportId = first.id;
    expect(first.messages).toEqual([]);

    const prompts: { ai: string; prompt: string; files: string[] }[] = [];
    const fakeAsk = async (ai: 'claude' | 'codex' | 'gemini', prompt: string, cwd: string) => {
      prompts.push({ ai, prompt, files: fs.readdirSync(cwd) });
      return `Reply from ${ai}`;
    };
    await sendResearchMessage('sdam', reportId, 'gemini', 'Which idea first?', fakeAsk, videos());
    const after = await sendResearchMessage('sdam', reportId, 'codex', 'And a title?', fakeAsk, videos());

    expect(after.messages.map((m) => [m.from, m.text])).toEqual([
      ['john', 'Which idea first?'], ['gemini', 'Reply from gemini'], ['john', 'And a title?'], ['codex', 'Reply from codex'],
    ]);
    expect(prompts[1].prompt).toContain('Report by Claude');
    expect(prompts[1].prompt).toContain('[Gemini]\nReply from gemini');
    expect(prompts[1].prompt).toContain("--- JOHN'S NEW MESSAGE ---\nAnd a title?");
    expect(prompts[1].files).toHaveLength(2);
    expect(readTopicReport('sdam', reportId).messages).toHaveLength(4);
  });

  it('keeps John\'s follow-up when the AI fails, and rejects unknown reports', async () => {
    const first = await runTopicResearch('sdam', 'claude', '', async () => 'Report', videos());
    await expect(sendResearchMessage('sdam', first.id, 'claude', 'Hello?', async () => { throw new Error('AI down'); }, videos())).rejects.toThrow('AI down');
    expect(readTopicReport('sdam', first.id).messages.map((m) => m.from)).toEqual(['john']);
    await expect(sendResearchMessage('sdam', 'missing', 'claude', 'Hi', async () => 'x', videos())).rejects.toThrow('no longer saved');
    await expect(sendResearchMessage('sdam', first.id, 'claude', '   ', async () => 'x', videos())).rejects.toThrow('Type a message');
  });

  it('keeps more than 20 reports and continues a legacy conversation without changing the original file', async () => {
    const dir = path.join(config.videoProjectsDir, RESEARCH_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'sdam.json');
    const at = '2025-01-01T00:00:00.000Z';
    const reports = Array.from({ length: 20 }, (_, i) => ({
      id: `old-${i}`, at, ai: 'claude', text: `Old report ${i}`, videos: [],
      messages: [{ id: 'reply', at, from: 'codex', text: 'Legacy reply' }],
    }));
    const original = JSON.stringify({ version: 1, topic: 'sdam', reports });
    fs.writeFileSync(file, original);
    const fresh = await runTopicResearch('sdam', 'gemini', '', async () => 'New report', videos());
    expect(listTopicReports('sdam')).toHaveLength(21);
    expect(listTopicReports('sdam')[0].id).toBe(fresh.id);
    expect(readTopicReport('sdam', 'old-19').text).toBe('Old report 19');
    const updated = await sendResearchMessage('sdam', 'old-19', 'gemini', 'Continue', async () => 'New reply', videos());
    expect(updated.messages.map(message => message.text)).toEqual(['Legacy reply', 'Continue', 'New reply']);
    expect(readTopicReport('sdam', 'old-19')).toEqual(updated);
    expect(listTopicReports('sdam')).toHaveLength(21);
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
  });

  it('lists standalone reports from filenames and only reads the selected body', async () => {
    const good = await runTopicResearch('sdam', 'claude', '', async () => 'Good report', videos());
    const dir = path.join(config.videoProjectsDir, RESEARCH_DIR, 'sdam', 'Reports');
    fs.writeFileSync(path.join(dir, '1764592800000-codex-broken.json'), '{ broken');
    expect(listTopicReports('sdam').map(item => item.id)).toContain('broken');
    expect(readTopicReport('sdam', good.id).text).toBe('Good report');
    expect(() => readTopicReport('sdam', '../outside')).toThrow('Choose a valid research report');
    expect(() => readTopicReport('aphantasia', good.id)).toThrow('no longer saved');
  });

  it('refuses to read or save reports through a junction outside Video Projects', async () => {
    const dir = path.join(config.videoProjectsDir, RESEARCH_DIR, 'sdam');
    fs.mkdirSync(dir, { recursive: true });
    const outside = path.join(root, 'Elsewhere');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(dir, 'Reports'), 'junction');
    expect(() => listTopicReports('sdam')).toThrow('outside the allowed folder');
    await expect(runTopicResearch('sdam', 'claude', '', async () => 'Report', videos())).rejects.toThrow('outside the allowed folder');
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it('refuses to run for a topic with no videos and writes nothing', async () => {
    await expect(runTopicResearch('kink', 'claude', '', async () => 'x', videos())).rejects.toThrow('No videos are tagged Kink');
    expect(fs.existsSync(path.join(config.videoProjectsDir, RESEARCH_DIR))).toBe(false);
  });

  it('refuses a broken research file instead of overwriting it', async () => {
    const dir = path.join(config.videoProjectsDir, RESEARCH_DIR);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'sdam.json'), '{ broken');
    await expect(runTopicResearch('sdam', 'gemini', '', async () => 'Report', videos())).rejects.toThrow('could not be read');
    expect(fs.readFileSync(path.join(dir, 'sdam.json'), 'utf8')).toBe('{ broken');
  });
});
