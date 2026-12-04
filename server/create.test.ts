// Making new video folders from the templates, plus the CapCut draft.
// Uses fake folders only, never the real Drive.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import {
  checkFolderName,
  createCapCutDraft,
  createSeries,
  createVideoFolder,
  checkDraftName,
  draftsForVideo,
  findDraft,
  placeholderTitle,
  plainDraftName,
  suggestPrefix,
} from './create';
import { makeTree, removeTree } from './testing';

const YEAR = new Date().getFullYear();
const META = '{"draft_fold_path":"X:/old/--- SHORTS TEMPLATE","draft_id":"OLD-ID","draft_materials":[],' +
  '"draft_name":"--- SHORTS TEMPLATE","draft_root_path":"X:/old","tm_draft_create":1,"tm_draft_modified":2}';

let tmp: string;
let saved: { videos: string; drafts: string };
const projects = () => path.join(tmp, 'Video Projects');
const drafts = () => path.join(tmp, 'Drafts');
const exists = (...p: string[]) => fs.existsSync(path.join(projects(), ...p));

beforeEach(() => {
  tmp = makeTree({
    'Video Projects/_HeartQuarters/Templates/--- LONGFORM TEMPLATE/Packaging/V01/YouTube.md': '# YouTube Info\n\n## Title\n\n## Description\n',
    'Video Projects/_HeartQuarters/Templates/--- LONGFORM TEMPLATE/XXX - Topic - Script.docx': 'docx',
    'Video Projects/_HeartQuarters/Templates/--- SHORTS TEMPLATE/Packaging/V01/TikTok.md': '',
    'Video Projects/_HeartQuarters/Templates/--- SHORTS TEMPLATE/Packaging/V01/YouTube.md': '# YouTube Info\n\n## Title\n\n## Description\n',
    'Video Projects/_HeartQuarters/Templates/--- STANDALONE SHORTS TEMPLATE/Raw/': '',
    'Video Projects/_HeartQuarters/Templates/--- STANDALONE SHORTS TEMPLATE/Packaging/V01/YouTube.md': '# YouTube Info\n\n## Title\n\n## Description\n',
    'Video Projects/021 - Mountain Acid Trip/Longform/Exports/': '',
    'Video Projects/022 - Worth Telling Them/Longform/Exports/': '',
    'Video Projects/022 - Worth Telling Them/Shorts/022_S01 - One/Exports/': '',
    'Video Projects/022 - Worth Telling Them/Shorts/022_S03 - Three/Exports/': '',
    'Video Projects/015 - NVC/015A - Making It Worse/Longform/Exports/': '',
    [`Video Projects/999 - Shorts/${YEAR}/999-${YEAR}-22 - Emotional Dumping/Exports/`]: '',
    'Drafts/--- SHORTS TEMPLATE/draft_meta_info.json': META,
    'Drafts/--- SHORTS TEMPLATE/draft_content.json': '{"id":"x"}',
    'Drafts/022 - Worth Telling Them(2)/draft_meta_info.json': META.replaceAll('--- SHORTS TEMPLATE', '022 - Worth Telling Them(2)'),
    'Drafts/022 - Worth Telling Them(2)/Resources/audio.aac': 'the long-form audio',
    'Drafts/022 - Other Cut/draft_meta_info.json': META,
    'Drafts/022_S01 - One/draft_meta_info.json': META,
    'Drafts/Not A Draft/readme.txt': '',
  });
  saved = { videos: config.videoProjectsDir, drafts: config.capcutDraftsDir };
  config.videoProjectsDir = projects();
  config.capcutDraftsDir = drafts();
});

afterEach(() => {
  config.videoProjectsDir = saved.videos;
  config.capcutDraftsDir = saved.drafts;
  removeTree(tmp);
});

describe('suggestPrefix', () => {
  it('suggests the next number for each kind of folder', async () => {
    expect(suggestPrefix('top')).toBe('023 - '); // 999 doesn't count
    expect(suggestPrefix('part', '015 - NVC')).toBe('015B - ');
    expect(suggestPrefix('short', '022 - Worth Telling Them')).toBe('022_S04 - ');
    expect(suggestPrefix('short', '021 - Mountain Acid Trip')).toBe('021_S01 - ');
    expect(suggestPrefix('short', '015 - NVC/015A - Making It Worse')).toBe('015A_S01 - ');
    expect(suggestPrefix('standalone')).toBe(`999-${YEAR}-23 - `);
    expect(suggestPrefix('standalone', '', YEAR + 1)).toBe(`999-${YEAR + 1}-01 - `);
  });

  it('refuses parents of the wrong kind', async () => {
    expect(() => suggestPrefix('part', '022 - Worth Telling Them')).toThrow(/series/);
    expect(() => suggestPrefix('short', '015 - NVC')).toThrow(/shorts/);
    expect(() => suggestPrefix('short', '../outside')).toThrow();
  });
});

describe('checkFolderName', () => {
  it('accepts normal names and trims spaces', async () => {
    expect(checkFolderName('  023 - What I Learned  ')).toBe('023 - What I Learned');
    expect(checkFolderName("010C - You're Overreacting")).toBe("010C - You're Overreacting");
  });

  it('refuses anything that is not a single safe folder name', async () => {
    for (const bad of ['', '   ', '../x', 'a/b', 'a\\b', 'C:x', 'what?', 'end.', 'CON', 'nul.txt', '..']) {
      expect(() => checkFolderName(bad), bad).toThrow();
    }
  });
});

describe('createVideoFolder', () => {
  it('makes a new top-level video with the longform template inside', async () => {
    const r = await createVideoFolder('top', '', '023 - New One');
    expect(r.showId).toBe('023 - New One');
    expect(exists('023 - New One', 'Longform', 'Packaging', 'V01', 'YouTube.md')).toBe(true);
    // The script gets the video's name.
    expect(exists('023 - New One', 'Longform', '023 - New One - Script.docx')).toBe(true);
    // V01 YouTube.md gets a placeholder title for uploading right away.
    expect(fs.readFileSync(path.join(projects(), '023 - New One', 'Longform', 'Packaging', 'V01', 'YouTube.md'), 'utf8')).toBe(
      '# YouTube Info\n\n## Title\nNew One Placeholder\n\n## Description\n',
    );
    // The template itself is untouched.
    expect(exists('_HeartQuarters', 'Templates', '--- LONGFORM TEMPLATE', 'XXX - Topic - Script.docx')).toBe(true);
    expect(
      fs.readFileSync(path.join(projects(), '_HeartQuarters', 'Templates', '--- LONGFORM TEMPLATE', 'Packaging', 'V01', 'YouTube.md'), 'utf8'),
    ).toBe('# YouTube Info\n\n## Title\n\n## Description\n');
  });

  it('builds a placeholder title from each kind of folder name', () => {
    expect(placeholderTitle('023 - The Crib Story')).toBe('The Crib Story Placeholder');
    expect(placeholderTitle('023 - SDAM and Grief')).toBe('SDAM and Grief Placeholder');
    expect(placeholderTitle('015B - Listening')).toBe('Listening Placeholder');
    expect(placeholderTitle('021_S01 - Cut In Half')).toBe('Cut In Half Placeholder');
    expect(placeholderTitle(`999-${YEAR}-23 - Emotional Dumping`)).toBe('Emotional Dumping Placeholder');
  });

  it('makes a new part inside a series', async () => {
    const r = await createVideoFolder('part', '015 - NVC', '015B - Listening');
    expect(r.showId).toBe('015 - NVC/015B - Listening');
    expect(exists('015 - NVC', '015B - Listening', 'Longform', 'Packaging')).toBe(true);
  });

  it("makes a short in the video's Shorts folder, creating it if needed", async () => {
    const r = await createVideoFolder('short', '021 - Mountain Acid Trip', '021_S01 - Cut In Half');
    expect(r.showId).toBe('021 - Mountain Acid Trip');
    expect(exists('021 - Mountain Acid Trip', 'Shorts', '021_S01 - Cut In Half', 'Packaging', 'V01', 'TikTok.md')).toBe(true);
    expect(
      fs.readFileSync(
        path.join(projects(), '021 - Mountain Acid Trip', 'Shorts', '021_S01 - Cut In Half', 'Packaging', 'V01', 'YouTube.md'),
        'utf8',
      ),
    ).toContain('## Title\nCut In Half Placeholder\n');
  });

  it("makes a standalone short in this year's folder", async () => {
    const r = await createVideoFolder('standalone', '', `999-${YEAR}-23 - New`);
    expect(r.showId).toBe(`999 - Shorts/${YEAR}/999-${YEAR}-23 - New`);
    expect(exists('999 - Shorts', String(YEAR), `999-${YEAR}-23 - New`, 'Raw')).toBe(true);
    expect(
      fs.readFileSync(path.join(projects(), '999 - Shorts', String(YEAR), `999-${YEAR}-23 - New`, 'Packaging', 'V01', 'YouTube.md'), 'utf8'),
    ).toContain('## Title\nNew Placeholder\n');
  });

  it("makes a standalone short in the year folder its name says, even when that is not this year", async () => {
    const r = await createVideoFolder('standalone', '', '999-2025-01 - Protein Bar');
    expect(r.showId).toBe('999 - Shorts/2025/999-2025-01 - Protein Bar');
    expect(exists('999 - Shorts', '2025', '999-2025-01 - Protein Bar', 'Raw')).toBe(true);
    expect(exists('999 - Shorts', String(YEAR), '999-2025-01 - Protein Bar')).toBe(false);
  });

  it('never overwrites an existing folder', async () => {
    const marker = path.join(projects(), '022 - Worth Telling Them', 'Longform', 'Exports', 'keep.mp4');
    fs.writeFileSync(marker, 'mine');
    await expect(createVideoFolder('top', '', '022 - Worth Telling Them')).rejects.toThrow(/already exists/);
    await expect(createVideoFolder('short', '022 - Worth Telling Them', '022_S01 - One')).rejects.toThrow(/already exists/);
    expect(fs.readFileSync(marker, 'utf8')).toBe('mine');
    expect(exists('022 - Worth Telling Them', 'Longform', 'Packaging')).toBe(false);
  });

  it('refuses names that would land somewhere else', async () => {
    await expect(createVideoFolder('top', '', '../Escaped')).rejects.toThrow();
    await expect(createVideoFolder('part', '../..', '015B - X')).rejects.toThrow();
    expect(fs.existsSync(path.join(tmp, 'Escaped'))).toBe(false);
  });

  it("doesn't make anything if the template is missing", async () => {
    fs.rmSync(path.join(projects(), '_HeartQuarters', 'Templates', '--- LONGFORM TEMPLATE'), { recursive: true });
    await expect(createVideoFolder('top', '', '023 - X')).rejects.toThrow(/template/);
    expect(exists('023 - X')).toBe(false);
  });
});

describe('findDraft: CapCut renames drafts it syncs or copies, like "003 - SDAM(1)"', () => {
  it('finds the draft with the exact name, or the same name with a number in brackets', () => {
    expect(findDraft('022_S01 - One')).toBe('022_S01 - One');
    expect(findDraft('022 - Worth Telling Them')).toBe('022 - Worth Telling Them(2)');
    expect(checkDraftName('022 - Worth Telling Them')).toBe('022 - Worth Telling Them(2)');
  });

  it('prefers the exact name, then the most recently changed copy', () => {
    fs.mkdirSync(path.join(drafts(), '022_S01 - One(3)'));
    fs.writeFileSync(path.join(drafts(), '022_S01 - One(3)', 'draft_meta_info.json'), META);
    expect(findDraft('022_S01 - One')).toBe('022_S01 - One');
    fs.mkdirSync(path.join(drafts(), '022 - Worth Telling Them(1) (2)'));
    fs.writeFileSync(path.join(drafts(), '022 - Worth Telling Them(1) (2)', 'draft_meta_info.json'), META);
    const later = new Date(Date.now() + 60000);
    fs.utimesSync(path.join(drafts(), '022 - Worth Telling Them(1) (2)', 'draft_meta_info.json'), later, later);
    expect(findDraft('022 - Worth Telling Them')).toBe('022 - Worth Telling Them(1) (2)');
  });

  it('finds nothing for a different name, a folder that is not a draft, or a template', () => {
    expect(findDraft('022 - Worth Telling')).toBeNull();
    expect(findDraft('Not A Draft')).toBeNull();
    expect(findDraft('--- SHORTS TEMPLATE(1)')).toBeNull();
    expect(() => checkDraftName('023 - Missing')).toThrow(/no CapCut draft/);
  });
});

describe('createCapCutDraft', () => {
  it('copies the template draft and gives it its own name, path and id', async () => {
    const r = await createCapCutDraft('022_S04 - New', 'short');
    expect(r.created).toBe(true);
    const dir = path.join(drafts(), '022_S04 - New');
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'draft_meta_info.json'), 'utf8'));
    expect(meta.draft_name).toBe('022_S04 - New');
    expect(meta.draft_fold_path).toBe(dir.split(path.sep).join('/'));
    expect(meta.draft_root_path).toBe(drafts().split(path.sep).join('/'));
    expect(meta.draft_id).not.toBe('OLD-ID');
    expect(meta.tm_draft_modified).toBeGreaterThan(2);
    expect(fs.existsSync(path.join(dir, 'draft_content.json'))).toBe(true);
    // The template draft is untouched.
    expect(fs.readFileSync(path.join(drafts(), '--- SHORTS TEMPLATE', 'draft_meta_info.json'), 'utf8')).toBe(META);
  });

  it('leaves an existing draft alone', async () => {
    fs.mkdirSync(path.join(drafts(), 'Taken'));
    fs.writeFileSync(path.join(drafts(), 'Taken', 'draft_meta_info.json'), 'mine');
    const r = await createCapCutDraft('Taken', 'short');
    expect(r.created).toBe(false);
    expect(fs.readFileSync(path.join(drafts(), 'Taken', 'draft_meta_info.json'), 'utf8')).toBe('mine');
  });

  it('explains what to do when there is no template draft yet', async () => {
    const r = await createCapCutDraft('023 - New', 'longform');
    expect(r.created).toBe(false);
    expect(r.message).toMatch(/--- LONGFORM TEMPLATE/);
    expect(fs.existsSync(path.join(drafts(), '023 - New'))).toBe(false);
  });

  it('is part of making a new video folder', async () => {
    const r = await createVideoFolder('standalone', '', `999-${YEAR}-23 - New`);
    expect(r.capcut.created).toBe(true);
    expect(fs.existsSync(path.join(drafts(), `999-${YEAR}-23 - New`, 'draft_meta_info.json'))).toBe(true);
  });
});

describe('copying an existing CapCut draft (shorts cut from a long-form)', () => {
  it("finds the video's own draft first, ignoring CapCut's (1), (2)...", () => {
    const all = ['022_S01 - One', '022 - Other Cut', '022 - Worth Telling Them(2)', 'Not A Draft', '023 - X'];
    expect(draftsForVideo('022 - Worth Telling Them', all)).toEqual(['022 - Worth Telling Them(2)', '022 - Other Cut']);
    expect(draftsForVideo('015 - NVC/015A - Making It Worse', ['015A - Making It Worse(3)', '015 - NVC'])).toEqual([
      '015A - Making It Worse(3)',
    ]);
  });

  it('removes every copy number, but never a year in brackets', () => {
    expect(plainDraftName('022 - Worth Telling Them(2)')).toBe('022 - Worth Telling Them');
    expect(plainDraftName('000_S01 - I Thought I Was Fine(2) (2)')).toBe('000_S01 - I Thought I Was Fine');
    expect(plainDraftName('010B_S04 - Sentence. Interpretation. Reaction(2) (5)')).toBe(
      '010B_S04 - Sentence. Interpretation. Reaction',
    );
    expect(plainDraftName('000A - Legacy (2025)')).toBe('000A - Legacy (2025)');
    expect(plainDraftName('000A - Legacy (2025)(1)')).toBe('000A - Legacy (2025)');
    expect(plainDraftName('022 - No Copy Number')).toBe('022 - No Copy Number');
    expect(draftsForVideo('010 - Feelings/010A - How To Not Be Heard', ['010A - How To Not Be Heard(2) (2)'])).toEqual([
      '010A - How To Not Be Heard(2) (2)',
    ]);
  });

  it('duplicates the chosen draft, with everything in it, under the new name', async () => {
    const r = await createVideoFolder('short', '022 - Worth Telling Them', '022_S04 - Cut', '022 - Worth Telling Them(2)');
    expect(r.capcut.created).toBe(true);
    const dir = path.join(drafts(), '022_S04 - Cut');
    expect(fs.readFileSync(path.join(dir, 'Resources', 'audio.aac'), 'utf8')).toBe('the long-form audio');
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'draft_meta_info.json'), 'utf8'));
    expect(meta.draft_name).toBe('022_S04 - Cut');
    // The long-form's draft is untouched.
    const original = JSON.parse(fs.readFileSync(path.join(drafts(), '022 - Worth Telling Them(2)', 'draft_meta_info.json'), 'utf8'));
    expect(original.draft_name).toBe('022 - Worth Telling Them(2)');
  });

  it('refuses a draft that does not exist or a path instead of a name, before making anything', async () => {
    await expect(createVideoFolder('short', '022 - Worth Telling Them', '022_S04 - X', 'Not A Draft')).rejects.toThrow(/no CapCut draft/);
    await expect(createVideoFolder('short', '022 - Worth Telling Them', '022_S04 - X', '../Drafts')).rejects.toThrow();
    expect(exists('022 - Worth Telling Them', 'Shorts', '022_S04 - X')).toBe(false);
  });
});

describe('createSeries', () => {
  it('makes the series folder with its first part and the longform template inside', async () => {
    const r = await createSeries('023 - Test', '023A - Test Part 1');
    expect(r.showId).toBe('023 - Test/023A - Test Part 1');
    expect(exists('023 - Test', '023A - Test Part 1', 'Longform', 'Packaging', 'V01', 'YouTube.md')).toBe(true);
    expect(exists('023 - Test', '023A - Test Part 1', 'Longform', '023A - Test Part 1 - Script.docx')).toBe(true);
    // The CapCut draft is named after the part (no longform template draft in these fake folders).
    expect(r.capcut.message).toMatch(/LONGFORM TEMPLATE/);
    // And the app now sees it as a series, so "+ New part" works on it.
    expect(suggestPrefix('part', '023 - Test')).toBe('023B - ');
  });

  it("refuses a first part that wouldn't count as part of the series, before making anything", async () => {
    await expect(createSeries('023 - Test', 'Part 1')).rejects.toThrow(/023A - /);
    await expect(createSeries('023 - Test', '024A - Wrong Number')).rejects.toThrow(/023A - /);
    await expect(createSeries('Test', '023A - X')).rejects.toThrow(/number/);
    expect(exists('023 - Test')).toBe(false);
  });

  it('never reuses an existing folder', async () => {
    await expect(createSeries('022 - Worth Telling Them', '022A - X')).rejects.toThrow(/already exists/);
    expect(exists('022 - Worth Telling Them', '022A - X')).toBe(false);
  });
});
