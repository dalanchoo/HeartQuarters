import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { AiWritingSuggestion } from '../../server/ai-writing';
import { wordDiff } from './aiWritingCheck';
import { dropFieldSuggestion, useFieldSuggestions } from './fieldSuggestions';
import { locateSuggestions, type TextPiece } from './scriptSuggestionSpans';

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'UL', 'OL']);

/** The editor's text nodes in reading order, with a break piece at each <br> and paragraph end. */
function readPieces(root: Node): { pieces: TextPiece[]; nodes: (Node | null)[] } {
  const pieces: TextPiece[] = [];
  const nodes: (Node | null)[] = [];
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        pieces.push({ text: child.textContent ?? '', real: true });
        nodes.push(child);
      } else if (child.nodeName === 'BR') {
        pieces.push({ text: '\n', real: false });
        nodes.push(null);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child);
        if (BLOCKS.has(child.nodeName)) {
          pieces.push({ text: '\n', real: false });
          nodes.push(null);
        }
      }
    }
  };
  walk(root);
  return { pieces, nodes };
}

// The browser's highlight API paints these ranges without changing the script, so nothing extra is saved.
type HighlightWindow = Window & { Highlight?: new (...ranges: Range[]) => unknown; CSS: { highlights?: Map<string, unknown> } };
const marksByPage = new WeakMap<Document, Map<HTMLElement, { normal: Range[]; open: Range[] }>>();

function paintSuggestions(editor: HTMLElement, normal: Range[], open: Range[]) {
  const page = editor.ownerDocument;
  const win = page.defaultView as HighlightWindow | null;
  const Highlight = win?.Highlight;
  const highlights = win?.CSS.highlights;
  if (!Highlight || !highlights) return;
  const editors = marksByPage.get(page) ?? new Map();
  marksByPage.set(page, editors);
  const paint = () => {
    if (editors.size === 0) {
      highlights.delete('ai-suggestion');
      highlights.delete('ai-suggestion-open');
      return;
    }
    const all = [...editors.values()];
    highlights.set('ai-suggestion', new Highlight(...all.flatMap((marks) => marks.normal)));
    highlights.set('ai-suggestion-open', new Highlight(...all.flatMap((marks) => marks.open)));
  };
  editors.set(editor, { normal, open });
  paint();
  return () => {
    editors.delete(editor);
    paint();
  };
}

/**
 * After Check Writing, underlines each sentence the AI would rewrite right in the script editor, like Grammarly.
 * Clicking one opens its rewrite, word by word, to Accept (which types it in, so Undo works) or Dismiss.
 * `version` changes whenever the editor's text does, or it moves to or from the pop-out window, so the underlines
 * follow edits and are painted in whichever window shows the editor.
 */
export function ScriptSuggestions({ editorRef, suggestionKey, version, onChanged, children }: {
  editorRef: RefObject<HTMLDivElement | null>; suggestionKey: string; version: unknown; onChanged: () => void; children: ReactNode;
}) {
  const all = useFieldSuggestions(suggestionKey);
  const wrap = useRef<HTMLDivElement>(null);
  const marks = useRef<{ s: AiWritingSuggestion; range: Range }[]>([]);
  const [open, setOpen] = useState<AiWritingSuggestion | null>(null);
  const [popup, setPopup] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const { pieces, nodes } = readPieces(editor);
    const spans = locateSuggestions(pieces, all.map((s) => s.find));
    marks.current = [];
    spans.forEach((span, i) => {
      if (!span) return;
      const range = editor.ownerDocument.createRange();
      range.setStart(nodes[span.startPiece]!, span.startOffset);
      range.setEnd(nodes[span.endPiece]!, span.endOffset);
      marks.current.push({ s: all[i], range });
    });
    // Video Projects and Substack can both keep an editor mounted on the same page.
    return paintSuggestions(
      editor,
      marks.current.filter((m) => m.s !== open).map((m) => m.range),
      marks.current.filter((m) => m.s === open).map((m) => m.range),
    );
  }, [editorRef, all, version, open]);

  const place = (s: AiWritingSuggestion) => {
    const range = marks.current.find((m) => m.s === s)?.range;
    const area = wrap.current?.getBoundingClientRect();
    const rects = range?.getClientRects();
    if (!area || !rects?.length) return setPopup(null);
    const first = rects[0];
    const last = rects[rects.length - 1];
    setPopup({ top: last.bottom - area.top + 6, left: Math.max(0, Math.min(first.left - area.left, area.width - 380)) });
  };

  // Clicking (or moving the cursor) inside an underlined sentence opens its rewrite.
  const checkCursor = () => {
    const selection = editorRef.current?.ownerDocument.getSelection();
    if (!selection?.rangeCount || !selection.anchorNode) return setOpen(null);
    const hit = marks.current.find((m) => m.range.isPointInRange(selection.anchorNode!, selection.anchorOffset));
    setOpen(hit?.s ?? null);
    if (hit) place(hit.s);
  };

  // Keep the popup beside its sentence when the editor scrolls.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !open) return;
    const follow = () => place(open);
    editor.addEventListener('scroll', follow);
    return () => editor.removeEventListener('scroll', follow);
  });

  const accept = (s: AiWritingSuggestion) => {
    const editor = editorRef.current;
    const range = marks.current.find((m) => m.s === s)?.range;
    if (!editor || !range) return;
    editor.focus();
    const selection = editor.ownerDocument.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    editor.ownerDocument.execCommand('insertText', false, s.replace);
    dropFieldSuggestion(suggestionKey, s);
    setOpen(null);
    onChanged();
  };

  const shown = open && all.includes(open) ? open : null;
  return (
    <div
      className="suggest-wrap"
      ref={wrap}
      onClick={checkCursor}
      onKeyUp={(e) => { if (e.key.startsWith('Arrow')) checkCursor(); if (e.key === 'Escape') setOpen(null); }}
    >
      {children}
      {shown && popup && (
        <div className="suggest-popup" style={{ top: popup.top, left: popup.left }} role="dialog" aria-label="Suggested rewrite" onClick={(e) => e.stopPropagation()}>
          <div className="suggest-popup-head">
            <span>Sounds Like AI</span>
            <button type="button" className="suggest-close" aria-label="Close" onClick={() => setOpen(null)}>✕</button>
          </div>
          <p className="suggest-diff">
            {wordDiff(shown.find, shown.replace).map((part, i) => (
              <span key={i} className={`suggest-${part.kind}`}>{part.text}</span>
            ))}
          </p>
          {shown.why && <p className="suggest-why">{shown.why}</p>}
          <div className="suggest-actions">
            <button type="button" className="small" onMouseDown={(e) => e.preventDefault()} onClick={() => accept(shown)}>Accept</button>
            <button type="button" className="small" onClick={() => { dropFieldSuggestion(suggestionKey, shown); setOpen(null); }}>Dismiss</button>
          </div>
        </div>
      )}
    </div>
  );
}
