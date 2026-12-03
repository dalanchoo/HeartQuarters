// Comparing a version with the live Substack post: a fake Substack (no real request) and a fake Writing folder.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { compareWithSubstack, copyDownFromSubstack, postParts, readDraftLink, readLivePost, readSubstackFields, saveDraftLink, saveNote, setSubstackFields } from './substack-live';
import { makeTree, removeTree } from './testing';

const ID = 'My Wisdom/SDAM & Grief';
const LINK = 'https://heartmindfusion.substack.com/p/sdam-and-grief';
const MD = '# Substack Info\n\n## Title\nLocal Title\n\n## Subtitle\nLocal subtitle.\n\n## SEO Title\nLocal SEO\n\n## Post URL\nlocal-slug\n\n## Tags\nSDAM, Grief\n\n## Section\nMy Wisdom\n';
const POST = {
  title: 'Live Title', subtitle: 'Live subtitle.', search_engine_title: 'Live SEO', search_engine_description: 'Live SEO description.',
  social_title: 'Live Social', description: 'Live social description.', slug: 'sdam-and-grief', canonical_url: LINK,
  cover_image: 'https://example.com/cover.png', is_published: true, post_date: '2026-12-05T12:00:00.000Z',
  postTags: [{ name: 'SDAM' }, { name: 'Grief' }, { name: 'Memory' }], body_html: '<p>ignored</p>',
};
const fake = (status: number, body: unknown) => async () => ({ ok: status < 400, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

let root: string;
let saved: string;

beforeEach(() => {
  root = makeTree({
    [`Writing/${ID}/Drafts/Draft.docx`]: 'draft',
    [`Writing/${ID}/Substack Link.txt`]: `${LINK}\n`,
    [`Writing/${ID}/Packaging/V01/Substack.md`]: MD,
  });
  saved = config.writingDir;
  config.writingDir = path.join(root, 'Writing');
});
afterEach(() => { config.writingDir = saved; removeTree(root); });

describe('the address of a post', () => {
  it('finds the publication and the slug, and refuses anything that is not a public Substack post address', () => {
    expect(postParts(LINK)).toEqual({ host: 'heartmindfusion.substack.com', slug: 'sdam-and-grief' });
    expect(() => postParts('http://heartmindfusion.substack.com/p/x')).toThrow(/should look like/);
    expect(() => postParts('https://heartmindfusion.substack.com/about')).toThrow(/should look like/);
    expect(() => postParts('https://localhost/p/x')).toThrow(/public Substack address/);
    expect(() => postParts('https://192.168.1.5/p/x')).toThrow(/public Substack address/);
    expect(() => postParts('not a link')).toThrow(/not a web address/);
  });
});

describe('reading the live post', () => {
  it('turns Substack\'s details into the fields of Substack.md', async () => {
    const live = await readLivePost(LINK, fake(200, POST));
    expect(live.fields).toEqual({
      Title: 'Live Title', Subtitle: 'Live subtitle.', 'SEO Title': 'Live SEO', 'SEO Description': 'Live SEO description.',
      'Social Title': 'Live Social', 'Social Description': 'Live social description.', 'Post URL': 'sdam-and-grief', Tags: 'SDAM, Grief, Memory',
    });
    expect(live).toMatchObject({ published: true, cover: 'https://example.com/cover.png', date: '2026-12-05T12:00:00.000Z' });
  });

  it('asks for the one page only, and says plainly what went wrong', async () => {
    let asked = '';
    await readLivePost(LINK, async (url) => { asked = url; return { ok: true, status: 200, text: async () => JSON.stringify(POST) }; });
    expect(asked).toBe('https://heartmindfusion.substack.com/api/v1/posts/sdam-and-grief');
    await expect(readLivePost(LINK, fake(404, {}))).rejects.toThrow(/no post at that link/);
    await expect(readLivePost(LINK, fake(500, {}))).rejects.toThrow(/error \(500\)/);
    await expect(readLivePost(LINK, fake(200, '<html>not json</html>'))).rejects.toThrow(/did not send the details/);
  });
});

describe('a version\'s Substack.md', () => {
  it('reads the fields, and changes only the ones asked, keeping the rest as it was', () => {
    expect(readSubstackFields(MD)).toMatchObject({ Title: 'Local Title', Tags: 'SDAM, Grief', Section: 'My Wisdom' });
    const next = setSubstackFields(MD, { Title: 'New Title', 'Social Title': 'Added' });
    expect(readSubstackFields(next)).toMatchObject({ Title: 'New Title', Subtitle: 'Local subtitle.', Tags: 'SDAM, Grief', Section: 'My Wisdom', 'Social Title': 'Added' });
    expect(next.startsWith('# Substack Info\n')).toBe(true);
    expect(setSubstackFields(MD.replace(/\n/g, '\r\n'), { Title: 'X' })).toContain('\r\n## Title\r\nX\r\n');
  });
});

describe('comparing a version with Substack', () => {
  it('gives the version\'s fields and the live post\'s', async () => {
    const r = await compareWithSubstack(ID, 'V01', fake(200, POST));
    expect(r.url).toBe(LINK);
    expect(r.local.Title).toBe('Local Title');
    expect(r.live?.fields.Title).toBe('Live Title');
  });

  it('gives only the version when there is no link, and reports a post that can\'t be read', async () => {
    fs.rmSync(path.join(root, 'Writing', ID, 'Substack Link.txt'));
    expect(await compareWithSubstack(ID, 'V01', fake(200, POST))).toMatchObject({ url: '', live: null });
    fs.writeFileSync(path.join(root, 'Writing', ID, 'Substack Link.txt'), LINK);
    expect(await compareWithSubstack(ID, 'V01', fake(404, {}))).toMatchObject({ live: null, error: expect.stringMatching(/no post at that link/) });
  });

  it('refuses a version name that is not a folder of Packaging', async () => {
    await expect(compareWithSubstack(ID, '../Drafts', fake(200, POST))).rejects.toThrow(/not a packaging version/);
  });
});

describe('the note kept with a version', () => {
  const file = () => path.join(root, 'Writing', ID, 'Packaging', 'V01', 'Substack.md');

  it('is saved with its paragraphs, replaced the next time, and leaves the other fields alone', () => {
    fs.appendFileSync(file(), '\nThumbnail Text:\nLOVE\n');
    saveNote(ID, 'V01', 'First line.\n\nSecond line.');
    saveNote(ID, 'V01', 'New line.\n\nSecond line.');
    const fields = readSubstackFields(fs.readFileSync(file(), 'utf8'));
    expect(fields).toMatchObject({ Note: 'New line.\n\nSecond line.', Section: 'My Wisdom', 'Thumbnail Text': 'LOVE', Title: 'Local Title' });
  });

  it('refuses a line that would be read as another field', () => {
    expect(() => saveNote(ID, 'V01', 'Hello\n## Title\nX')).toThrow(/packaging heading/);
  });
});

describe('the secret draft link', () => {
  const DRAFT = 'https://heartmindfusion.substack.com/p/c2997df1-31c6';
  const unpublished = async (url: string) => (url.endsWith('c2997df1-31c6') ? fake(200, { ...POST, is_published: false })() : fake(404, {})());

  it('is saved, refused when it is not a post address, and cleared by an empty one', () => {
    expect(saveDraftLink(ID, ` ${DRAFT} `)).toBe(DRAFT);
    expect(readDraftLink(ID)).toBe(DRAFT);
    expect(() => saveDraftLink(ID, 'https://localhost/p/x')).toThrow(/public Substack address/);
    expect(saveDraftLink(ID, '')).toBe('');
    expect(readDraftLink(ID)).toBe('');
  });

  it('is read while the post link is not public yet, for comparing and copying down', async () => {
    saveDraftLink(ID, DRAFT);
    expect(await compareWithSubstack(ID, 'V01', unpublished)).toMatchObject({ url: DRAFT, draft: true, live: { fields: { Title: 'Live Title' } } });
    expect(await copyDownFromSubstack(ID, 'V01', ['Title'], unpublished)).toEqual({ Title: 'Live Title' });
    expect(await compareWithSubstack(ID, 'V01', fake(200, POST))).toMatchObject({ url: LINK, draft: false });
  });
});

describe('copying down from Substack', () => {
  it('writes only the chosen fields into the version', async () => {
    const values = await copyDownFromSubstack(ID, 'V01', ['Title', 'Tags'], fake(200, POST));
    expect(values).toEqual({ Title: 'Live Title', Tags: 'SDAM, Grief, Memory' });
    const fields = readSubstackFields(fs.readFileSync(path.join(root, 'Writing', ID, 'Packaging', 'V01', 'Substack.md'), 'utf8'));
    expect(fields).toMatchObject({ Title: 'Live Title', Tags: 'SDAM, Grief, Memory', Subtitle: 'Local subtitle.', 'SEO Title': 'Local SEO', Section: 'My Wisdom' });
  });

  it('refuses fields Substack does not have, and an empty choice', async () => {
    await expect(copyDownFromSubstack(ID, 'V01', ['Section'], fake(200, POST))).rejects.toThrow(/Choose which fields/);
    await expect(copyDownFromSubstack(ID, 'V01', [], fake(200, POST))).rejects.toThrow(/Choose which fields/);
  });
});
