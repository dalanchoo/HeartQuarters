// Finding the AI writing check's sentences inside the script editor, so they can be underlined where John types.
// The editor's text is split across many text nodes (bold, colours, paragraphs), so this works on those pieces.

/** One piece of the editor's text in reading order. `real` is false for a line break or the end of a paragraph. */
export interface TextPiece { text: string; real: boolean }

/** Where a sentence starts and ends, as piece numbers and character offsets inside those pieces. */
export interface PieceSpan { startPiece: number; startOffset: number; endPiece: number; endOffset: number }

const SPACE = /[\s ]/;

/** Spaces, tabs, line breaks and non-breaking spaces all count as one space. */
export function collapseSpaces(text: string): string {
  return text.replace(/[\s ]+/g, ' ').trim();
}

/**
 * Where each of `finds` sits in the pieces, or null when it is no longer there. Spacing differences are ignored,
 * since the check saw the editor's text with line breaks where the pieces have paragraph ends. Sentences are looked
 * for in order (the AI lists them top to bottom); one that is out of order is still found.
 */
export function locateSuggestions(pieces: TextPiece[], finds: string[]): (PieceSpan | null)[] {
  let flat = '';
  const map: { piece: number; offset: number }[] = [];
  pieces.forEach((piece, p) => {
    for (let o = 0; o < piece.text.length; o++) {
      const ch = piece.text[o];
      if (SPACE.test(ch)) {
        if (flat.endsWith(' ')) continue;
        flat += ' ';
      } else {
        flat += ch;
      }
      map.push({ piece: p, offset: o });
    }
  });

  let from = 0;
  return finds.map((raw) => {
    const find = collapseSpaces(raw);
    if (!find) return null;
    let at = flat.indexOf(find, from);
    if (at < 0) at = flat.indexOf(find);
    if (at < 0) return null;
    let a = at;
    let b = at + find.length;
    // A sentence never starts or ends on a line break; snap to the real text around it.
    while (a < b && !pieces[map[a].piece].real) a++;
    while (b > a && !pieces[map[b - 1].piece].real) b--;
    if (a >= b) return null;
    from = at + find.length;
    const start = map[a];
    const end = map[b - 1];
    return { startPiece: start.piece, startOffset: start.offset, endPiece: end.piece, endOffset: end.offset + 1 };
  });
}
