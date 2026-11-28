// The handle on the right edge of the left column: drag it to make the column wider or narrower. The arrow keys
// work too when it has focus, and a double-click goes back to the standard width. One width for every page,
// remembered in this browser.
import { useEffect, useRef } from 'react';

const KEY = 'hq-sidebar-width';
export const SIDEBAR_DEFAULT = 290;
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 700;

/** Keeps a width within the allowed range (and never wider than most of the window). */
export function clampSidebarWidth(width: number, windowWidth = Infinity): number {
  const max = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, windowWidth - 360));
  return Math.round(Math.min(max, Math.max(SIDEBAR_MIN, Number.isFinite(width) ? width : SIDEBAR_DEFAULT)));
}

function current(doc: Document): number {
  const value = parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--sidebar-width'));
  return Number.isFinite(value) ? value : SIDEBAR_DEFAULT;
}

function apply(doc: Document, win: Window, width: number, save: boolean) {
  const w = clampSidebarWidth(width, win.innerWidth);
  doc.documentElement.style.setProperty('--sidebar-width', `${w}px`);
  if (save) { try { localStorage.setItem(KEY, String(w)); } catch { /* only a convenience */ } }
  return w;
}

/** Puts back the width chosen last time. Called once when the app starts. */
export function restoreSidebarWidth() {
  let saved = NaN;
  try { saved = Number(localStorage.getItem(KEY)); } catch { /* only a convenience */ }
  if (saved) apply(document, window, saved, false);
}

export function SidebarResizer({ windowKey }: { windowKey?: unknown } = {}) {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; pointerId: number } | null>(null);
  const ownerDoc = () => handle.current?.ownerDocument ?? document;
  const ownerWin = () => ownerDoc().defaultView ?? window;
  const setAria = (w: number) => handle.current?.setAttribute('aria-valuenow', String(w));
  useEffect(() => {
    const doc = ownerDoc();
    const win = doc.defaultView ?? window;
    setAria(current(doc));
    const move = (event: PointerEvent) => {
      const active = drag.current;
      if (active?.pointerId === event.pointerId) setAria(apply(doc, win, active.width + event.clientX - active.x, false));
    };
    const stop = (event: PointerEvent) => {
      if (drag.current?.pointerId !== event.pointerId) return;
      drag.current = null;
      doc.body.classList.remove('is-resizing-sidebar');
      if (event.type === 'pointerup') apply(doc, win, current(doc), true);
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', stop);
    win.addEventListener('pointercancel', stop);
    return () => {
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', stop);
      win.removeEventListener('pointercancel', stop);
      if (drag.current) doc.body.classList.remove('is-resizing-sidebar');
    };
  }, [windowKey]);
  return <div ref={handle} className="sidebar-resizer" role="separator" aria-orientation="vertical" aria-label="Resize the left column" aria-valuemin={SIDEBAR_MIN} aria-valuemax={SIDEBAR_MAX} tabIndex={0}
    title="Drag to make the left column wider or narrower. Double-click for the standard width."
    onPointerDown={e => {
      if (e.button !== 0 || drag.current) return;
      e.preventDefault();
      const doc = ownerDoc();
      drag.current = { x: e.clientX, width: current(doc), pointerId: e.pointerId };
      e.currentTarget.setPointerCapture(e.pointerId);
      doc.body.classList.add('is-resizing-sidebar');
    }}
    onDoubleClick={() => setAria(apply(ownerDoc(), ownerWin(), SIDEBAR_DEFAULT, true))}
    onKeyDown={e => { const step = e.shiftKey ? 50 : 10; if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAria(apply(ownerDoc(), ownerWin(), current(ownerDoc()) + (e.key === 'ArrowRight' ? step : -step), true)); } }}
  />;
}
