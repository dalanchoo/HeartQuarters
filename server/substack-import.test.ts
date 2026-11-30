import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { applySubstackImport, fetchSubstackPosts, fillFields, matchScore, planSubstackImport, postFromArchive, type SubstackPost } from './substack-import';
import { buildDocx } from './script';
import { makeTree, removeTree } from './testing';

const post = (over: Partial<SubstackPost>): SubstackPost => ({
  title: '', subtitle: '', seoTitle: '', seoDescription: '', socialTitle: '', tags: [], slug: '', url: '', date: '2025-01-07', section: '', ...over,
});

const kinbaku = post({
  title: 'How Kinbaku Broke My Emotional Walls & Changed My Life', subtitle: 'A single session.', seoTitle: 'Rope Bondage',
  tags: ['Kinbaku', 'Healing'], slug: 'living-through-an-emotional-bomb', url: 'https://heartmindfusion.substack.com/p/living-through-an-emotional-bomb',
  section: 'My Journey',
});
const beauty = post({
  title: 'I Wonder if Beauty Is the First Emotion', subtitle: 'Trona.', slug: 'beauty-first-emotion',
  url: 'https://heartmindfusion.substack.com/p/beauty-first-emotion', section: 'My Journey',
});
const cubes = post({ title: 'The Forgiveness Cubes', slug: 'forgiveness-cubes', url: 'https://heartmindfusion.substack.com/p/forgiveness-cubes' });

let tmp: string;
let oldDir: string;

beforeEach(() => {
  tmp = makeTree({
    'Writing/My Journey/2022-02 – Kinbaku/Packaging/V01/Substack.md': '# Substack Info\n\n## Title\n\n## Subtitle\nMy own subtitle\n',
    'Writing/My Journey/2024-12-31 - Trona Pinnacles/Packaging/V01/Substack.md': '# Substack Info\n\n## Title\n\n## Subtitle\n',
    'Writing/My Wisdom/SDAM & Grief/Drafts/x.txt': 'no packaging',
  });
  const draft = path.join(tmp, 'Writing/My Journey/2024-12-31 - Trona Pinnacles/Drafts/Trona.docx');
  fs.mkdirSync(path.dirname(draft), { recursive: true });
  fs.writeFileSync(draft, buildDocx('<p>I Wonder if Beauty Is the First Emotion</p><p>It started with a video.</p>'));
  oldDir = config.writingDir;
  config.writingDir = path.join(tmp, 'Writing');
});

afterEach(() => {
  config.writingDir = oldDir;
  removeTree(tmp);
});

describe('Substack archive posts', () => {
  it('reads the fields a writing needs and follows nextCursor pages', async () => {
    const pages = [
      { posts: [{ title: 'A', canonical_url: 'https://x.substack.com/p/a', slug: 'a', subtitle: 'Sub', search_engine_title: null, postTags: [{ name: 'One' }], post_date: '2026-10-14T16:01:11Z', section_name: 'My Journey' }], nextCursor: 'abc=' },
      { posts: [{ title: 'B', canonical_url: 'https://x.substack.com/p/b', slug: 'b' }], nextCursor: null },
    ];
    const asked: string[] = [];
    const get = (async (url: string) => { asked.push(url); return new Response(JSON.stringify(pages[asked.length - 1])); }) as typeof fetch;
    const posts = await fetchSubstackPosts('https://x.substack.com/', get);
    expect(posts.map((p) => p.title)).toEqual(['A', 'B']);
    expect(posts[0]).toMatchObject({ subtitle: 'Sub', seoTitle: '', tags: ['One'], date: '2026-10-14', section: 'My Journey' });
    expect(asked[1]).toBe('https://x.substack.com/api/v1/archive?sort=new&limit=12&cursor=abc%3D');
    expect(postFromArchive({ title: 7 }).title).toBe('');
  });
});

describe('filling Substack.md', () => {
  it('fills blank and missing fields only, keeping what is written', () => {
    const { text, filled } = fillFields('# Substack Info\n\n## Title\n\n## Subtitle\nMine\n', [['Title', 'T'], ['Subtitle', 'S'], ['Tags', 'a, b'], ['SEO Title', '']]);
    expect(filled).toEqual(['Title', 'Tags']);
    expect(text).toBe('# Substack Info\n\n## Title\nT\n\n## Subtitle\nMine\n\n## Tags\na, b\n');
  });
});

describe('pairing writings with posts', () => {
  it('matches by title words or the draft’s first line', () => {
    expect(matchScore({ title: 'Kinbaku', section: 'My Journey', opening: '' }, kinbaku)).toBe(1);
    expect(matchScore({ title: 'Trona Pinnacles', section: 'My Journey', opening: 'I Wonder if Beauty Is the First Emotion' }, beauty)).toBe(1);
    expect(matchScore({ title: 'Trona Pinnacles', section: 'My Wisdom', opening: '' }, cubes)).toBe(0);
  });

  it('previews, then fills only blank fields and adds the link', async () => {
    const { writings, unmatchedPosts } = await planSubstackImport([kinbaku, beauty, cubes]);
    const by = Object.fromEntries(writings.map((w) => [w.id, w]));
    expect(by['My Journey/2022-02 – Kinbaku']).toMatchObject({ status: 'fill', post: { slug: 'living-through-an-emotional-bomb' }, fields: ['Title', 'SEO Title', 'Tags'], link: true });
    expect(by['My Journey/2024-12-31 - Trona Pinnacles']).toMatchObject({ status: 'fill', post: { slug: 'beauty-first-emotion' } });
    expect(by['My Wisdom/SDAM & Grief'].status).toBe('none');
    expect(unmatchedPosts.map((p) => p.slug)).toEqual(['forgiveness-cubes']);
    const kinbakuFile = path.join(config.writingDir, 'My Journey/2022-02 – Kinbaku/Packaging/V01/Substack.md');
    expect(fs.readFileSync(kinbakuFile, 'utf8')).not.toContain('Kinbaku Broke');

    await applySubstackImport([kinbaku, beauty, cubes]);
    expect(fs.readFileSync(kinbakuFile, 'utf8')).toBe('# Substack Info\n\n## Title\nHow Kinbaku Broke My Emotional Walls & Changed My Life\n\n## Subtitle\nMy own subtitle\n\n## SEO Title\nRope Bondage\n\n## Tags\nKinbaku, Healing\n');
    expect(fs.readFileSync(path.join(config.writingDir, 'My Journey/2022-02 – Kinbaku/Substack Link.txt'), 'utf8')).toBe(`${kinbaku.url}\n`);
    const again = await planSubstackImport([kinbaku, beauty, cubes]);
    expect(again.writings.find((w) => w.id === 'My Journey/2022-02 – Kinbaku')).toMatchObject({ status: 'done', fields: [], link: false });
  });

  it('leaves an uncertain pair alone until it is confirmed, and can be told there is no post', async () => {
    const weak = post({ title: 'Ropes and Feelings', slug: 'ropes', url: 'https://heartmindfusion.substack.com/p/ropes', section: 'My Journey' });
    const unsure = await planSubstackImport([weak]);
    expect(unsure.writings.find((w) => w.post?.slug === 'ropes')?.status ?? 'none').not.toBe('fill');
    const confirmed = await planSubstackImport([weak], { 'My Journey/2022-02 – Kinbaku': 'ropes' });
    expect(confirmed.writings.find((w) => w.id === 'My Journey/2022-02 – Kinbaku')).toMatchObject({ status: 'fill', post: { slug: 'ropes' } });
    const none = await planSubstackImport([kinbaku], { 'My Journey/2022-02 – Kinbaku': '' });
    expect(none.writings.find((w) => w.id === 'My Journey/2022-02 – Kinbaku')?.status).toBe('none');
  });
});
