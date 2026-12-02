import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chooseBriefPick, getBrief, startBrief, startPicks, type AskAi } from './brief';
import { config } from './config';
import { buildDocx } from './script';
import { readWritingBrief, sectionOf, substackPicksFromAnswer, substackPicksPrompt, substackSubject, substackWriterPrompt } from './substack-brief';
import { makeTree, removeTree } from './testing';

const ID = 'My Wisdom/Hyperbole';
let root: string;
let original: { writingDir: string; skillsDir: string };

const PICK = (n: number) => ({
  title: `Why Hyperbole Hurts ${n}`,
  thumbnailText: n === 2 ? '' : 'WE ALWAYS WORK LATE',
  accent: n === 2 ? '' : 'ALWAYS',
  expression: 'Composure > Calm (open eyes)',
  photoAttributes: ['LookAtCamera'],
  background: 'A speech bubble over a tired team.',
  why: 'A stranger knows the feeling.',
  backedBy: ['Claude'],
  substack: { subtitle: 'A claim that grows.', seoTitle: `Hyperbole ${n}`, seoDescription: 'How exaggeration turns a small moment into a fight.', socialTitle: `Hyperbole ${n}`, socialDescription: 'Always and never start fights.', postUrl: `Hyperbole ${n}!`, tags: 'communication,  Relationships, communication' },
});
const PICKS_ANSWER = `Here:\n${JSON.stringify({ picks: [PICK(1), PICK(2), PICK(3)] })}`;

/** A fake AI: records who was asked what, and answers each kind of question. */
const asked: { ai: string; prompt: string }[] = [];
const fake: AskAi = async (ai, prompt) => {
  asked.push({ ai, prompt });
  if (prompt.startsWith('Write a Substack packaging brief')) return 'Chatter\n# Brief: Hyperbole\nMade from: the post.\n\n## The post\nText.\n\n## John\'s notes\n';
  if (prompt.startsWith('Review a Substack packaging brief')) return `## Review: ${ai === 'codex' ? 'ChatGPT' : 'Gemini'}\n### Accuracy\nNone found.\n`;
  return PICKS_ANSWER;
};

const drafts = (...p: string[]) => path.join(config.writingDir, ID, 'Packaging', 'Drafts', ...p);

beforeEach(() => {
  asked.length = 0;
  root = makeTree({ [`Writing/${ID}/Packaging/V01/Substack.md`]: '## Title\nOld\n', 'Skills/HMF_Skills/substack-packaging/SKILL.md': 'rules' });
  fs.mkdirSync(path.join(root, 'Writing', ID, 'Drafts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Writing', ID, 'Drafts', 'Draft.docx'), buildDocx('<p>We always work late, they said.</p>'));
  original = { writingDir: config.writingDir, skillsDir: config.skillsDir };
  config.writingDir = path.join(root, 'Writing');
  config.skillsDir = path.join(root, 'Skills');
});

afterEach(() => {
  Object.assign(config, original);
  removeTree(root);
});

describe('a writing as the subject of a brief', () => {
  it('is made from the newest Word draft, as text', async () => {
    const subject = substackSubject(ID);
    expect(subject).toMatchObject({ piece: ID, noun: 'writing', root: 'writing', drafts: drafts() });
    expect(subject.findSource()).toEqual({ kind: 'post', path: `${ID}/Drafts/Draft.docx` });
    expect((await subject.readSource()).text).toContain('We always work late');
  });

  it('says when there is no draft to read', async () => {
    fs.rmSync(path.join(config.writingDir, ID, 'Drafts'), { recursive: true });
    const subject = substackSubject(ID);
    expect(subject.findSource()).toBeNull();
    await expect(startBrief(subject, '', fake)).rejects.toThrow(/no Word draft/);
  });

  it('asks for the packaging of a post, with the skill, the accuracy rule and no vidIQ', () => {
    const subject = substackSubject(ID);
    const source = subject.findSource()!;
    const writer = substackWriterPrompt('Hyperbole', source, true, '2026-12-01');
    expect(writer).toContain('Write a Substack packaging brief for the Heart Mind Fusion post "Hyperbole"');
    expect(writer).toContain(path.join(config.skillsDir, 'HMF_Skills', 'substack-packaging', 'SKILL.md'));
    expect(writer).toContain('Accuracy is a hard rule');
    expect(writer).toContain("John's notes for this brief");
    expect(writer).not.toMatch(/vidIQ/i);
    expect(substackPicksPrompt(false)).toContain('"substack":{"subtitle"');
  });
});

describe('the section decides whether John’s face is on the thumbnail', () => {
  it('asks for his face and an expression only in My Journey', () => {
    const source = substackSubject(ID).findSource()!;
    const journey = substackWriterPrompt('Hyperbole', source, false, '2026-12-01', '', 'My Journey');
    const wisdom = substackWriterPrompt('Hyperbole', source, false, '2026-12-01', '', 'My Wisdom');
    expect(journey).toContain('This post goes in My Journey');
    expect(journey).toContain('Expression:');
    expect(wisdom).toContain('This post goes in My Wisdom');
    expect(wisdom).toContain('never as a close-up of one person');
    expect(wisdom).not.toContain('Expression:');
    expect(substackPicksPrompt(false, '', 'My Reflections')).toContain('there is no face on this thumbnail');
    expect(substackPicksPrompt(false, '', 'My Journey')).toContain('Allowed tags:');
  });

  it('uses the chosen section, or the one the writing is filed in', () => {
    expect(sectionOf('My Journey', ID)).toBe('My Journey');
    expect(sectionOf(undefined, 'My Journey/2022 Story')).toBe('My Journey');
    expect(sectionOf('Nonsense', ID)).toBe('My Wisdom');
  });
});

describe('Write Brief for a writing', () => {
  it('writes the brief, has the others review it and saves the top 3 packages', async () => {
    const plan = { steps: [{ ai: 'claude' as const, vidiq: false }, { ai: 'codex' as const, vidiq: false }, { ai: 'gemini' as const, vidiq: false }], picker: 'claude' as const };
    const { job, finished } = await startBrief(substackSubject(ID), 'Keep it plain.', fake, undefined, plan);
    expect(job.status).toBe('running');
    expect(job.source.kind).toBe('post');
    await finished;
    expect(job.status).toBe('done');
    expect(job.steps.map((s) => [s.name, s.role, s.state])).toEqual([['Claude', 'writes', 'done'], ['ChatGPT', 'reviews', 'done'], ['Gemini', 'reviews', 'done'], ['Claude', 'picks', 'done']]);

    const brief = fs.readFileSync(drafts('Brief.md'), 'utf8');
    expect(brief.startsWith('# Brief: Hyperbole')).toBe(true); // the chatter before the heading is dropped
    expect(brief).toContain('## Review: ChatGPT');
    expect(brief).toContain('## Review: Gemini');
    expect(brief).toContain('By: Claude (brief), ChatGPT and Gemini (reviews).');

    const saved = JSON.parse(fs.readFileSync(drafts('Picks.json'), 'utf8')).picks;
    expect(saved).toHaveLength(3);
    expect(saved[0].substack).toEqual({ subtitle: 'A claim that grows.', seoTitle: 'Hyperbole 1', seoDescription: 'How exaggeration turns a small moment into a fight.', socialTitle: 'Hyperbole 1', socialDescription: 'Always and never start fights.', postUrl: 'hyperbole-1', tags: 'Communication, Relationships', section: 'My Wisdom' });
    expect(saved[1].thumbnailText).toBe(''); // a package may have no words on its thumbnail
    expect(asked.some((a) => /vidiq/i.test(a.prompt))).toBe(false);
    expect(fs.existsSync(path.join(root, 'Writing', ID, 'Packaging', 'Drafts', 'notes.txt'))).toBe(false); // notes go to the AIs, not the folder
  });

  it('keeps an earlier brief and picks, renamed, when written again', async () => {
    const plan = { steps: [{ ai: 'claude' as const, vidiq: false }], picker: 'claude' as const };
    await (await startBrief(substackSubject(ID), '', fake, undefined, plan)).finished;
    await (await startBrief(substackSubject(ID), '', fake, undefined, plan)).finished;
    const names = fs.readdirSync(drafts());
    expect(names.filter((n) => /^Brief - .*\.md$/.test(n))).toHaveLength(1);
    expect(names.filter((n) => /^Picks - .*\.json$/.test(n))).toHaveLength(1);
  });

  it('picks again from the brief that is there, and refuses without one', async () => {
    await expect(startPicks(substackSubject(ID), '', fake)).rejects.toThrow(/no Brief\.md/);
    const plan = { steps: [{ ai: 'claude' as const, vidiq: false }], picker: 'claude' as const };
    await (await startBrief(substackSubject(ID), '', fake, undefined, plan)).finished;
    asked.length = 0;
    const { job, finished } = await startPicks(substackSubject(ID), '', fake, undefined, 'gemini');
    await finished;
    expect(job.status).toBe('done');
    expect(asked).toHaveLength(1);
    expect(asked[0].ai).toBe('gemini');
  });

  it('fails the job when a package is incomplete, and keeps the brief', async () => {
    const incomplete: AskAi = async (ai, prompt) => (prompt.startsWith('Write') ? '# Brief: X\n\n## John\'s notes\n' : JSON.stringify({ picks: [{ ...PICK(1), substack: { ...PICK(1).substack, subtitle: '' } }] }));
    const { job, finished } = await startBrief(substackSubject(ID), '', incomplete, undefined, { steps: [{ ai: 'claude', vidiq: false }], picker: 'claude' });
    await finished;
    expect(job.steps.at(-1)).toMatchObject({ role: 'picks', state: 'failed' });
    expect(job.steps.at(-1)!.error).toMatch(/missing its subtitle/);
    expect(fs.existsSync(drafts('Brief.md'))).toBe(true);
    expect(fs.existsSync(drafts('Picks.json'))).toBe(false);
  });

  it('does not run twice at once, and a writing and a video do not share a job', async () => {
    const plan = { steps: [{ ai: 'claude' as const, vidiq: false }], picker: 'claude' as const };
    const first = await startBrief(substackSubject(ID), '', fake, undefined, plan);
    await expect(startBrief(substackSubject(ID), '', fake, undefined, plan)).rejects.toThrow(/already being written for this writing/);
    expect(getBrief(substackSubject(ID))).toBe(first.job);
    expect(getBrief(ID)).toBeNull(); // the same text as a video's id is another job
    await first.finished;
  });
});

describe('the top 3 packages', () => {
  it('reads the JSON in an answer and tidies each package', () => {
    const picks = substackPicksFromAnswer(PICKS_ANSWER);
    expect(picks).toHaveLength(3);
    expect(picks[0].substack?.tags).toBe('Communication, Relationships');
    expect(picks[2].substack?.postUrl).toBe('hyperbole-3');
  });

  it('refuses an answer that is not JSON, or a package with a field missing', () => {
    expect(() => substackPicksFromAnswer('Sorry.')).toThrow(/expected form/);
    expect(() => substackPicksFromAnswer(JSON.stringify({ picks: [{ ...PICK(1), substack: undefined }] }))).toThrow(/expected form|missing/);
    expect(() => substackPicksFromAnswer(JSON.stringify({ picks: [{ ...PICK(1), substack: { ...PICK(1).substack, tags: '' } }] }))).toThrow(/missing its subtitle/);
  });

  it('lets John choose one, and reads the brief, the top 3 and the choice for the page', async () => {
    expect(readWritingBrief(ID)).toMatchObject({ source: { kind: 'post' }, brief: null, picks: null, choice: null });
    const plan = { steps: [{ ai: 'claude' as const, vidiq: false }], picker: 'claude' as const };
    await (await startBrief(substackSubject(ID), '', fake, undefined, plan)).finished;
    expect(() => chooseBriefPick(substackSubject(ID), 5)).toThrow(/not one of the top 3/);
    chooseBriefPick(substackSubject(ID), 1);
    const page = readWritingBrief(ID);
    expect(page.brief).toMatchObject({ name: 'Brief.md', path: `${ID}/Packaging/Drafts/Brief.md` });
    expect(page.picks).toHaveLength(3);
    expect(page.choice).toMatchObject({ index: 1, photo: null });
    expect(page.choice?.pick.title).toBe('Why Hyperbole Hurts 2');
    expect(page.choice?.pick.substack?.seoTitle).toBe('Hyperbole 2');
    expect(page.section).toBe('My Wisdom'); // the section the top 3 were written for (here the writing's own folder)
  });
});
