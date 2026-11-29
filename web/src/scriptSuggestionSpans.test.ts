import { describe, expect, it } from 'vitest';
import { locateSuggestions, type TextPiece } from './scriptSuggestionSpans';

const real = (text: string): TextPiece => ({ text, real: true });
const brk: TextPiece = { text: '\n', real: false };

describe('locateSuggestions', () => {
  it('finds a sentence that runs across bold and plain pieces', () => {
    const pieces = [real('I have '), real('SDAM'), real(', which means I forget. Next one.')];
    expect(locateSuggestions(pieces, ['I have SDAM, which means I forget.'])).toEqual([
      { startPiece: 0, startOffset: 0, endPiece: 2, endOffset: 23 },
    ]);
  });

  it('ignores spacing differences and paragraph ends', () => {
    const pieces = [real('First line.'), brk, real('Second  line here.'), brk];
    expect(locateSuggestions(pieces, ['First line.\n\nSecond line here.'])).toEqual([
      { startPiece: 0, startOffset: 0, endPiece: 2, endOffset: 18 },
    ]);
  });

  it('marks repeated sentences in order and skips ones no longer in the text', () => {
    const pieces = [real('Same. Other. Same.')];
    expect(locateSuggestions(pieces, ['Same.', 'Gone.', 'Same.'])).toEqual([
      { startPiece: 0, startOffset: 0, endPiece: 0, endOffset: 5 },
      null,
      { startPiece: 0, startOffset: 13, endPiece: 0, endOffset: 18 },
    ]);
  });

  it('still finds a sentence listed out of order', () => {
    const pieces = [real('Alpha. Beta.')];
    expect(locateSuggestions(pieces, ['Beta.', 'Alpha.'])).toEqual([
      { startPiece: 0, startOffset: 7, endPiece: 0, endOffset: 12 },
      { startPiece: 0, startOffset: 0, endPiece: 0, endOffset: 6 },
    ]);
  });
});
