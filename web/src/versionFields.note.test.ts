import { describe, expect, it } from 'vitest';
import { parseFields } from './packaging';
import { applyStagedText } from './stagedPackaging';
import { setNoteValue, withNoteLabel } from './versionFields';

const FILE = '## Title\nHello\n\nThumbnail Idea:\nA frame.\n';
const note = (text: string) => parseFields(text)?.find((f) => f.label === 'Note')?.value;

describe('the Note in a writing comparison', () => {
  it('is listed once', () => {
    expect(withNoteLabel(['Title'])).toEqual(['Title', 'Note']);
    expect(withNoteLabel(['Note', 'Title'])).toEqual(['Note', 'Title']);
  });

  it('is added to a file that has none, changed in place after that, and saved by Apply', () => {
    const typed = setNoteValue(setNoteValue(FILE, 'F'), 'First thought.\n\nHere is the thing:\nit helps.');
    expect(note(typed)).toBe('First thought.\n\nHere is the thing:\nit helps.');
    expect(parseFields(typed)?.map((f) => f.label)).toEqual(['Title', 'Thumbnail Idea', 'Note']);
    expect(note(applyStagedText(FILE, FILE, typed))).toBe(note(typed));
  });
});
