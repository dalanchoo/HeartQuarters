import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { createWriting, draftText, listWriting, newWritingPackagingVersion, readWriting, readWritingDraft, saveSubmissionStatus, saveSubstackLink, saveWritingDraft, SUBSTACK_LINK_FILE } from './writing';
import { buildDocx, ScriptConflict } from './script';
import { savePackagingText, saveVersionNotes } from './metadata';
import { copyVersionThumbnail, savePackagingThumbnail } from './thumbnail-files';
import { trashPackagingVersion } from './packaging-version';
import { makeTree, removeTree } from './testing';

let tmp: string;
let oldDir: string;

beforeEach(() => {
  tmp = makeTree({
    'Writing/My Journey/2026-02 – Story/Drafts/v1.docx': 'doc',
    'Writing/My Journey/2026-02 – Story/Drafts/~$v1.docx': 'lock',
    'Writing/My Journey/2026-02 – Story/Drafts/good.gdoc': JSON.stringify({ doc_id: 'Abc_123-xyz' }),
    'Writing/My Journey/2026-02 – Story/Drafts/bad.gdoc': JSON.stringify({ doc_id: 'bad/../../evil' }),
    'Writing/My Journey/2026-02 – Story/Substack Metadata/Preview.png': 'preview',
    'Writing/My Journey/2026-02 – Story/Substack Metadata 2.png': 'not-preview',
    'Writing/My Journey/2026-02 – Story/photo.jpg': 'photo',
    'Writing/My Reflections/Other/Drafts/a.docx': 'doc',
  });
  oldDir = config.writingDir;
  config.writingDir = path.join(tmp, 'Writing');
});

describe('new Substack writing', () => {
  it('creates a blank Word draft and can still read it after deleting app data', async () => {
    const data = path.join(tmp, 'data');
    fs.mkdirSync(data);
    const piece = createWriting('My Journey', '  First Sentence  ', '2028-02-29');
    expect(piece).toMatchObject({
      id: 'My Journey/2028-02-29 - First Sentence', title: 'First Sentence', date: '2028-02-29', draftCount: 1,
    });
    expect(listWriting()[0].pieces).toContainEqual(piece);
    removeTree(data);
    const [draft] = readWriting(piece.id).drafts;
    expect(draft.name).toBe('Drafts/Draft.docx');
    expect(readWriting(piece.id).packaging).toMatchObject([{ name: 'V01', docs: [{ name: 'Substack.md' }], covers: [] }]);
    expect(fs.readFileSync(path.join(config.writingDir, piece.id, 'Packaging', 'V01', 'Substack.md'), 'utf8'))
      .toBe('# Substack Info\n\n## Title\nFirst Sentence\n\n## Subtitle\n');
    expect(await draftText(draft.path)).toBe('');
    expect(await readWritingDraft(draft.path)).toMatchObject({ html: '', text: '', exists: true });
  });

  it('supports title-only and month-only pieces', () => {
    expect(createWriting('My Wisdom', 'Working Title').id).toBe('My Wisdom/Working Title');
    expect(createWriting('My Journey', 'Some Month', '2025-02').id).toBe('My Journey/2025-02 - Some Month');
  });

  it('refuses duplicate folders, invalid names, sections, and dates', () => {
    const existing = path.join(config.writingDir, 'My Reflections', 'Other', 'Drafts', 'a.docx');
    expect(() => createWriting('My Reflections', 'Other')).toThrow(/already exists/);
    expect(fs.readFileSync(existing, 'utf8')).toBe('doc');
    expect(() => createWriting('Other', 'Valid Title')).toThrow(/section/);
    expect(() => createWriting('My Journey', '../Outside')).toThrow(/folder name/);
    expect(() => createWriting('My Journey', '@ Overview')).toThrow(/reserved/);
    expect(() => createWriting('My Journey', 'Impossible Date', '2025-02-29')).toThrow(/event date/);
  });

  it('refuses to create, read or save through a junction outside Writing', async () => {
    const isolated = makeTree({ 'Writing/': '', 'Elsewhere/Piece/Draft.docx': 'untouched' });
    const current = config.writingDir;
    try {
      config.writingDir = path.join(isolated, 'Writing');
      const elsewhere = path.join(isolated, 'Elsewhere');
      fs.symlinkSync(elsewhere, path.join(config.writingDir, 'My Wisdom'), 'junction');
      expect(() => createWriting('My Wisdom', 'Outside')).toThrow(/outside the allowed folder/);
      const draft = 'My Wisdom/Piece/Draft.docx';
      expect(() => readWritingDraft(draft)).toThrow(/outside the allowed folder/);
      await expect(saveWritingDraft(draft, '<p>Edited</p>', 'stale')).rejects.toThrow(/outside the allowed folder/);
      expect(fs.readFileSync(path.join(elsewhere, 'Piece', 'Draft.docx'), 'utf8')).toBe('untouched');
    } finally {
      config.writingDir = current;
      removeTree(isolated);
    }
  });
});

describe('writing reference material', () => {
  it('lists the Reference folder separately from drafts, images and videos', () => {
    const id = 'My Journey/2026-02 – Story';
    const put = (rel: string) => {
      const file = path.join(config.writingDir, id, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'x');
    };
    put('Reference/Brainstorm.docx');
    put('Reference/Video/Every Thought Is Cut In Half.docx');
    put('Reference/Map.png');
    const detail = readWriting(id);
    expect(detail.references.map((r) => r.name)).toEqual(['Brainstorm.docx', 'Map.png', 'Video/Every Thought Is Cut In Half.docx']);
    expect(detail.references[0].path).toBe(`${id}/Reference/Brainstorm.docx`);
    expect(detail.drafts.map((d) => d.name)).toEqual(['Drafts/v1.docx']);
    expect(detail.draftCount).toBe(3); // v1.docx, good.gdoc and bad.gdoc, not the Reference document
    expect(detail.images.map((i) => i.name)).not.toContain('Reference/Map.png');
  });
});

describe('writing packaging versions', () => {
  it('reads versions like a video and shows the newest thumbnail before the older preview', () => {
    const id = 'My Journey/2026-02 – Story';
    const put = (rel: string, text: string) => {
      const file = path.join(config.writingDir, id, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    put('Packaging/V01/Substack.md', '## Title\nOld');
    put('Packaging/V01/Thumbnail/Thumbnail.png', 'v1');
    put('Packaging/V02/Substack.md', '## Title\nNew');
    put('Packaging/V02/Notes.md', 'Tried a calmer image.');
    put('Packaging/V02/Thumbnail/Thumbnail.jpg', 'v2');
    put('Packaging/V02/Thumbnail/Source/Art.png', 'art');
    put('Packaging/V10/Substack.md', '## Title\nNo image yet');
    put('Packaging/Ideas.png', 'not a version');

    const detail = readWriting(id);
    expect(detail.packaging.map((v) => v.name)).toEqual(['V01', 'V02', 'V10']);
    expect(detail.packaging[1]).toMatchObject({
      path: `${id}/Packaging/V02`,
      docs: [{ name: 'Substack.md' }],
      notes: { name: 'Notes.md' },
      covers: [{ name: 'Thumbnail/Thumbnail.jpg' }],
    });
    expect(detail.previews.map((p) => p.path)).toEqual([
      `${id}/Packaging/V02/Thumbnail/Thumbnail.jpg`,
      `${id}/Substack Metadata/Preview.png`,
    ]);
    expect(detail.images.map((i) => i.name)).toEqual(['photo.jpg', 'Substack Metadata 2.png']);
  });

  it('makes V01 with a blank Substack.md, then copies the text but not the image into the next version', () => {
    const id = 'My Reflections/Other';
    const v01 = newWritingPackagingVersion(id);
    expect(v01).toEqual({ name: 'V01', path: `${id}/Packaging/V01` });
    const v01File = path.join(config.writingDir, id, 'Packaging', 'V01', 'Substack.md');
    expect(fs.readFileSync(v01File, 'utf8')).toBe('# Substack Info\n\n## Title\n\n## Subtitle\n');

    fs.writeFileSync(v01File, '## Title\nHulks\n\n## Subtitle\nCompassion');
    expect(() => savePackagingText(`${v01.path}/Substack.md`, 'changed', 'stale', 'writing')).toThrow(/changed since/);
    fs.mkdirSync(path.join(config.writingDir, id, 'Packaging', 'V01', 'Thumbnail'));
    fs.writeFileSync(path.join(config.writingDir, id, 'Packaging', 'V01', 'Thumbnail', 'Thumbnail.png'), 'image');
    expect(newWritingPackagingVersion(id).name).toBe('V02');
    const v02 = readWriting(id).packaging[1];
    expect(v02.covers).toEqual([]);
    expect(fs.readFileSync(path.join(config.writingDir, id, 'Packaging', 'V02', 'Substack.md'), 'utf8')).toBe('## Title\nHulks\n\n## Subtitle\nCompassion');
  }, 10_000);

  it('saves text, notes and a thumbnail only inside a writing version', () => {
    const id = 'My Reflections/Other';
    const { path: version } = newWritingPackagingVersion(id);
    const file = `${version}/Substack.md`;
    const was = fs.readFileSync(path.join(config.writingDir, file), 'utf8');
    savePackagingText(file, '## Title\nNew', was, 'writing');
    saveVersionNotes(version, 'Tried a question.', '', 'writing');
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
    expect(savePackagingThumbnail(id, version, png, 'writing')).toEqual({ path: `${version}/Thumbnail/Thumbnail.png` });
    expect(readWriting(id)).toMatchObject({
      packaging: [{ notes: { name: 'Notes.md' }, covers: [{ name: 'Thumbnail/Thumbnail.png' }] }],
      previews: [{ path: `${version}/Thumbnail/Thumbnail.png` }],
    });
    expect(fs.readFileSync(path.join(config.writingDir, file), 'utf8')).toBe('## Title\nNew');
    expect(() => savePackagingText(`${id}/Drafts/a.docx`, 'x', 'doc', 'writing')).toThrow(/isn't a packaging file/);
    expect(() => saveVersionNotes(`${id}/Drafts`, 'x', '', 'writing')).toThrow(/isn't a packaging version/);
    expect(() => savePackagingThumbnail(id, `${id}/Drafts`, png, 'writing')).toThrow(/Choose a version/);
  });

  it('clones the chosen version, not just the newest', () => {
    const id = 'My Reflections/Other';
    const v01 = newWritingPackagingVersion(id).path;
    fs.writeFileSync(path.join(config.writingDir, v01, 'Substack.md'), '## Title\nFirst');
    newWritingPackagingVersion(id);
    fs.writeFileSync(path.join(config.writingDir, id, 'Packaging', 'V02', 'Substack.md'), '## Title\nSecond');
    expect(newWritingPackagingVersion(id, v01).name).toBe('V03');
    expect(fs.readFileSync(path.join(config.writingDir, id, 'Packaging', 'V03', 'Substack.md'), 'utf8')).toBe('## Title\nFirst');
    expect(() => newWritingPackagingVersion(id, 'My Wisdom/NVC/Packaging/V01')).toThrow(/version of this writing/);
  });

  it('copies a thumbnail between a writing’s versions and moves a deleted version to the trash', () => {
    const id = 'My Reflections/Other';
    const v01 = newWritingPackagingVersion(id).path;
    const v02 = newWritingPackagingVersion(id).path;
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
    savePackagingThumbnail(id, v01, png, 'writing');
    expect(copyVersionThumbnail(id, v01, v02, undefined, undefined, 'writing')).toEqual({ path: `${v02}/Thumbnail/Thumbnail.png` });
    expect(fs.readFileSync(path.join(config.writingDir, v02, 'Thumbnail', 'Thumbnail.png'))).toEqual(png);

    const oldTrash = config.trashDir;
    try {
      config.trashDir = path.join(tmp, 'Trash');
      const { trashPath } = trashPackagingVersion(id, v01, 'writing');
      expect(fs.existsSync(path.join(trashPath, 'Substack.md'))).toBe(true);
      expect(readWriting(id).packaging.map((v) => v.name)).toEqual(['V02']);
      expect(() => trashPackagingVersion(id, `${id}/Drafts`, 'writing')).toThrow(/writing’s Packaging folder/);
    } finally {
      config.trashDir = oldTrash;
    }
  });

  it('keeps showing the Substack Metadata preview when there is no packaging', () => {
    const detail = readWriting('My Journey/2026-02 – Story');
    expect(detail.packaging).toEqual([]);
    expect(detail.previews.map((p) => p.name)).toEqual(['Substack Metadata/Preview.png']);
  });
});

describe('writing submissions', () => {
  const id = 'My Reflections/Other';
  const first = `${id}/Submissions/Submission A.docx`;
  const second = `${id}/Submissions/Outlet B/Submission B.docx`;

  function putSubmission() {
    const file = path.join(config.writingDir, first);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'exact submitted file');
    return file;
  }

  it('finds flat and nested submissions and keeps their statuses after app data is deleted', async () => {
    const submission = putSubmission();
    fs.mkdirSync(path.dirname(path.join(config.writingDir, second)), { recursive: true });
    fs.writeFileSync(path.join(config.writingDir, second), 'second submitted file');
    const data = path.join(tmp, 'data');
    fs.mkdirSync(data);
    expect(readWriting(id).submissions).toMatchObject([
      { name: 'Outlet B/Submission B.docx', status: 'unrecorded' },
      { name: 'Submission A.docx', status: 'unrecorded' },
    ]);
    expect(listWriting()[1].pieces[0].draftCount).toBe(1);
    expect(readWriting(id).drafts).toHaveLength(1);
    expect(saveSubmissionStatus(id, first, 'not-accepted')).toEqual({ status: 'not-accepted' });
    saveSubmissionStatus(id, second, 'submitted');
    removeTree(data);
    expect(readWriting(id).submissions.map((item) => item.status)).toEqual(['submitted', 'not-accepted']);
    expect(fs.readFileSync(submission, 'utf8')).toBe('exact submitted file');
    await expect(saveWritingDraft(first, '<p>Edit</p>', 'missing')).rejects.toThrow(/Word draft not found/);
  });

  it('finds submissions kept inside the Drafts folder', () => {
    const inDrafts = `${id}/Drafts/Submissions/Lawrie_Piece_1545.docx`;
    fs.mkdirSync(path.dirname(path.join(config.writingDir, inDrafts)), { recursive: true });
    fs.writeFileSync(path.join(config.writingDir, inDrafts), 'submitted from drafts');
    expect(readWriting(id).submissions).toMatchObject([{ name: 'Lawrie_Piece_1545.docx', path: inDrafts, status: 'unrecorded' }]);
    expect(readWriting(id).drafts).toHaveLength(1);
    expect(saveSubmissionStatus(id, inDrafts, 'not-accepted')).toEqual({ status: 'not-accepted' });
    expect(readWriting(id).submissions[0].status).toBe('not-accepted');
  });

  it('rejects drafts, invalid statuses, traversals, and an outside junction', () => {
    putSubmission();
    expect(() => saveSubmissionStatus(id, first, 'made-up')).toThrow(/valid submission status/);
    expect(() => saveSubmissionStatus(id, `${id}/Drafts/a.docx`, 'submitted')).toThrow(/submission not found/);
    expect(() => saveSubmissionStatus(id, `${id}/Submissions/../Drafts/a.docx`, 'submitted')).toThrow(/submission not found/);
    const outside = path.join(tmp, 'Elsewhere');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'hidden.docx'), 'outside');
    fs.symlinkSync(outside, path.join(config.writingDir, id, 'Submissions', 'Outside'), 'junction');
    expect(() => saveSubmissionStatus(id, `${id}/Submissions/Outside/hidden.docx`, 'submitted')).toThrow(/outside the allowed folder/);
    expect(readWriting(id).submissions.map((file) => file.path)).toEqual([first]);
  });

  it('keeps existing drafts available and preserves malformed status data', () => {
    putSubmission();
    const statuses = path.join(config.writingDir, id, 'Submission Statuses.json');
    fs.writeFileSync(statuses, '{"partial":');
    const detail = readWriting(id);
    expect(detail.drafts).toHaveLength(1);
    expect(detail.submissionStatusError).toMatch(/could not be read/);
    expect(() => saveSubmissionStatus(id, first, 'submitted')).toThrow(/could not be read/);
    expect(fs.readFileSync(statuses, 'utf8')).toBe('{"partial":');
  });
});

describe('Substack draft editor', () => {
  const piece = 'My Reflections/Other';
  const draft = `${piece}/a.docx`;

  it('saves rich edits to the selected Word draft and keeps the original exactly once', async () => {
    const file = path.join(config.writingDir, draft);
    const original = buildDocx('<p>Original draft.</p>');
    fs.writeFileSync(file, original);
    fs.writeFileSync(path.join(config.writingDir, piece, 'A separate document.docx'), 'untouched');
    const opened = await readWritingDraft(draft);
    const saved = await saveWritingDraft(draft, '<h2>New heading</h2><p><strong>New</strong> <span style="color: #166534">text</span></p>', opened.revision);

    expect(await readWritingDraft(draft)).toEqual(saved);
    expect(saved.html).toMatch(/<h2>New heading<\/h2>.*<strong>New<\/strong>.*color: #166534/i);
    expect(saved.text).toContain('New text');
    expect(await draftText(draft)).toContain('New text');
    expect(fs.readFileSync(`${file}.bak`)).toEqual(original);
    expect(fs.readFileSync(path.join(config.writingDir, piece, 'A separate document.docx'), 'utf8')).toBe('untouched');
    await expect(saveWritingDraft(draft, '<p>Stale edit</p>', opened.revision)).rejects.toBeInstanceOf(ScriptConflict);
    await saveWritingDraft(draft, '<p>Another edit</p>', saved.revision);
    expect(fs.readFileSync(`${file}.bak`)).toEqual(original);
    expect(readWriting(piece).drafts.map((item) => item.name).sort())
      .toEqual(['A separate document.docx', 'Drafts/a.docx', 'a.docx']);
  });

  it('refuses files outside a piece, wrong extensions, missing drafts and traversal', async () => {
    fs.writeFileSync(path.join(config.writingDir, 'Writing Context.docx'), buildDocx('Context'));
    for (const target of ['Writing Context.docx', `${piece}/file.gdoc`, `${piece}/missing.docx`, `${piece}/../../Writing Context.docx`]) {
      expect(() => readWritingDraft(target)).toThrow(/draft not found/);
      await expect(saveWritingDraft(target, '<p>Edit</p>', 'missing')).rejects.toThrow(/draft not found/);
    }
  });
});

afterEach(() => {
  config.writingDir = oldDir;
  removeTree(tmp);
});

describe('Substack writing reader', () => {
  it('lists pieces by section and classifies metadata previews and valid Google Doc IDs', () => {
    const sections = listWriting();
    expect(sections[0].pieces.map((p) => p.id)).toEqual(['My Journey/2026-02 – Story']);
    const detail = readWriting('My Journey/2026-02 – Story');
    expect(detail.previews.map((p) => p.name)).toEqual(['Substack Metadata/Preview.png']);
    expect(detail.images.map((p) => p.name)).toEqual(['photo.jpg', 'Substack Metadata 2.png']);
    expect(detail.googleDocs).toEqual([{ name: 'good', url: 'https://docs.google.com/document/d/Abc_123-xyz/edit' }]);
  });

  it('rejects backslash traversals, dot paths, and unknown sections', () => {
    expect(() => readWriting('My Journey/..\\My Reflections\\Other')).toThrow(/Not a writing folder/);
    expect(() => readWriting('My Journey/.')).toThrow(/Not a writing folder/);
    expect(() => readWriting('My Journey/..')).toThrow(/Not a writing folder/);
    expect(() => readWriting('Other/Piece')).toThrow(/Not a writing folder/);
  });

  it('saves and updates Substack Link.txt in the piece folder', () => {
    const id = 'My Journey/2026-02 – Story';
    expect(readWriting(id).substackUrl).toBeNull();

    const first = 'https://heartmindfusion.substack.com/p/first-story';
    expect(saveSubstackLink(id, `  ${first}  `)).toEqual({ substackUrl: first });
    const linkPath = path.join(config.writingDir, 'My Journey', '2026-02 – Story', SUBSTACK_LINK_FILE);
    expect(fs.readFileSync(linkPath, 'utf8')).toBe(`${first}\n`);
    expect(readWriting(id).substackUrl).toBe(first);

    const updated = 'https://heartmindfusion.substack.com/p/updated-story';
    expect(saveSubstackLink(id, updated)).toEqual({ substackUrl: updated });
    expect(readWriting(id).substackUrl).toBe(updated);
  });

  it('rejects empty, invalid, or unsafe Substack links and unknown folders', () => {
    const id = 'My Journey/2026-02 – Story';
    expect(() => saveSubstackLink(id, '   ')).toThrow(/Enter a Substack link/);
    expect(() => saveSubstackLink(id, 'not a url')).toThrow(/valid Substack link/);
    expect(() => saveSubstackLink(id, 'javascript:alert(1)')).toThrow(/valid Substack link/);
    expect(() => saveSubstackLink('Other/Piece', 'https://heartmindfusion.substack.com/p/test')).toThrow(/Not a writing folder/);
  });

  it('refuses to write Substack Link.txt through a junction', () => {
    const elsewhere = path.join(tmp, 'Elsewhere');
    fs.mkdirSync(elsewhere, { recursive: true });
    const linked = path.join(config.writingDir, 'My Reflections', 'Other', SUBSTACK_LINK_FILE);
    fs.symlinkSync(elsewhere, linked, 'junction');
    expect(() => saveSubstackLink('My Reflections/Other', 'https://heartmindfusion.substack.com/p/test')).toThrow(/outside the allowed folder|shortcut or junction/);
    expect(fs.readdirSync(elsewhere)).toEqual([]);
  });
});
