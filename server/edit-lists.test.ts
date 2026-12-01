import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { countItems, countTracks, editLists, wishListPart } from './edit-lists';
import { makeTree, removeTree } from './testing';

const BROLL = `# B-roll catalogue and wish list

## Catalogue

| file | what it shows |
|---|---|
| Lake.mp4 | a lake |

## Missing shots

1. **5:49 — "The day my father died..."**
   A hand writing in a journal. About 7 seconds.

2. **6:51 — "I was at a San Pedro retreat in Joshua Tree."**
   Joshua Tree desert. About 5 seconds.
`;

const BRIEF = `# 023 — exact Suno brief

## Fields to set for every track

- Instrumental: On
- Weirdness: 25%

## 1. Different grief — 0:00 to 3:24

Styles: quiet piano

## 2. Love remains — 9:46 to 11:35

Styles: warm strings
`;

let tmp: string;
let saved: string;
beforeEach(() => {
  tmp = makeTree({
    'Videos/023 - SDAM & Grief/Longform/AI/broll.md': BROLL,
    'Videos/023 - SDAM & Grief/Longform/AI/Music brief (Suno) - 023 SDAM & Grief.md': BRIEF,
    'Videos/024 - Nothing Yet/Longform/AI/notes.md': 'nothing here',
    'Videos/025 - No AI Folder/Longform/': '',
    'Outside/secret.md': 'not for the page',
  });
  saved = config.videoProjectsDir;
  config.videoProjectsDir = path.join(tmp, 'Videos');
});
afterEach(() => {
  config.videoProjectsDir = saved;
  removeTree(tmp);
});

describe('editLists', () => {
  it("shows the B-roll wish list (not the catalogue) and the music brief from the video's Longform\\AI folder", () => {
    const lists = editLists('023 - SDAM & Grief');
    expect(lists.broll?.file).toBe('broll.md');
    expect(lists.broll?.text).toContain('The day my father died');
    expect(lists.broll?.text).not.toContain('Lake.mp4');
    expect(lists.broll?.count).toBe(2);
    expect(lists.music?.file).toBe('Music brief (Suno) - 023 SDAM & Grief.md');
    expect(lists.music?.text).toContain('Weirdness: 25%');
    expect(lists.music?.text).not.toContain('exact Suno brief'); // its title: the section heading names it already
    expect(lists.music?.count).toBe(2);
    expect(Date.parse(lists.music!.changed)).not.toBeNaN();
  });

  it('gives null for lists the AI has not written yet, or a video without an AI folder', () => {
    expect(editLists('024 - Nothing Yet')).toEqual({ broll: null, music: null });
    expect(editLists('025 - No AI Folder')).toEqual({ broll: null, music: null });
  });

  it("never reads outside the video projects folder", () => {
    expect(() => editLists('../Outside')).toThrow(/outside/i);
    expect(() => editLists('')).toThrow();
  });

  it('skips the template, if one was copied into the folder', () => {
    fs.writeFileSync(path.join(tmp, 'Videos/024 - Nothing Yet/Longform/AI/Music brief (Suno) - template.md'), '## 1. x');
    expect(editLists('024 - Nothing Yet').music).toBeNull();
  });
});

describe('wishListPart', () => {
  it('keeps the whole file when it has no wish-list heading', () => {
    expect(wishListPart('1. A lake at dawn.\n')).toBe('1. A lake at dawn.');
  });
  it('stops at the next heading of the same level', () => {
    expect(wishListPart('## Wish list\n1. a\n### detail\nmore\n## Catalogue\n- b')).toBe('1. a\n### detail\nmore');
  });
});

describe('counting', () => {
  it('counts shots as numbered or bulleted lines, and tracks as numbered headings', () => {
    expect(countItems('1. a\n   detail\n2) b\n- c\n  - nested')).toBe(3);
    expect(countTracks(BRIEF)).toBe(2);
  });
});
