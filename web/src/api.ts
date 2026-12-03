// Small helpers for talking to the HeartQuarters server.
import type { RootId } from '../../server/config';

export type {
  ProjectNode,
  ProjectDetail,
  Piece,
  PackagingVersion,
  Drafts,
  BriefPick,
  BriefChoice,
  DraftConversation,
  FileRef,
} from '../../server/projects';
export type { Job } from '../../server/tools';
export type { BriefJob, BriefSource } from '../../server/brief';
export type { ThumbJob } from '../../server/thumbnails';
export type { BatchThumbJob } from '../../server/thumbnail-batch';
export type { NewKind, CreateResult } from '../../server/create';
export type { ManageInfo, ManageResult } from '../../server/manage';
export type { WritingSummary, WritingDetail } from '../../server/writing';
export type { SkillsOverview, SkillInfo, TargetInfo, LinkState } from '../../server/skills';
export type { ClaudeRun, ClaudeMessage } from '../../server/claude';
export type { ShortsPlan, PlannedShort, ShortSegment, ShortsOverview, ShortsStrategy, TimedWord } from '../../server/shorts';
export type { RecutBriefJob } from '../../server/recut-brief';
export type { AiId, AiOverview } from '../../server/ai';
export type { SignIn } from '../../server/ai-signin';
export type {
  ExpressionIndex,
  ExpressionCategory,
  ExpressionPhoto,
  Tag,
} from '../../server/expressions';
export type { RootId };

/** After any request that may have spent YouTube quota, the quota meter re-reads the count (see youtubeQuota.tsx). */
function afterYoutube(url: string) {
  if ((url.startsWith('/api/youtube/') && !url.startsWith('/api/youtube/quota')) || url === '/api/channel/refresh' || url === '/api/channel/video-analytics' || url === '/api/channel/video-analysis') {
    window.dispatchEvent(new Event('hq-youtube-used'));
  }
}

async function parseJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return (text ? JSON.parse(text) : {}) as Record<string, unknown>;
  } catch {
    if (!res.ok) throw new Error(res.statusText || `Server error (${res.status})`);
    throw new Error('The server sent an unreadable reply. Refresh and try again.');
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  afterYoutube(url);
  const body = await parseJson(res);
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : res.statusText || `Request failed (${res.status})`);
  return body as T;
}

export async function postJson<T>(url: string, data: unknown = {}): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    // X-HeartQuarters proves the request comes from our own pages (see server/security.ts).
    headers: { 'Content-Type': 'application/json', 'X-HeartQuarters': '1' },
    body: JSON.stringify(data),
  });
  afterYoutube(url);
  const body = await parseJson(res);
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : res.statusText || `Request failed (${res.status})`);
  return body as T;
}

export async function postFile<T>(url: string, file: File): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'X-HeartQuarters': '1', 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  afterYoutube(url);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : res.statusText || 'Could not upload file.');
  return body;
}

export async function getText(root: RootId, path: string): Promise<string> {
  const res = await fetch(`/api/text?root=${root}&path=${encodeURIComponent(path)}`);
  if (!res.ok) {
    const body = await parseJson(res);
    throw new Error(typeof body.error === 'string' ? body.error : res.statusText || `Request failed (${res.status})`);
  }
  return res.text();
}

/** A file's size and change time, added to its address so the browser loads a changed file instead of its old copy. */
export function fileStamp(f: { size?: number; modified?: number }): string {
  return f.modified ? `${f.size ?? 0}-${f.modified}` : '';
}

export function fileUrl(root: RootId, path: string, stamp = ''): string {
  return `/api/file?root=${root}&path=${encodeURIComponent(path)}${stamp || root === 'expressions' ? `&v=${encodeURIComponent(stamp || 'expressions-2')}` : ''}`;
}

export function thumbUrl(root: RootId, path: string, width = 360, stamp = ''): string {
  const pixelWidth = Math.round(width * Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1));
  return `/api/thumb?root=${root}&w=${pixelWidth}&path=${encodeURIComponent(path)}${stamp || root === 'expressions' ? `&v=${encodeURIComponent(stamp || 'expressions-2')}` : ''}`;
}

export function openInExplorer(root: RootId, path: string) {
  return postJson('/api/open', { root, path });
}

/** Copies text and optional formatted HTML using the editor's window. */
export async function copyText(text: string, page = document, html?: string): Promise<boolean> {
  try {
    const window = page.defaultView!;
    const clipboard = window.navigator.clipboard;
    if (html) {
      await clipboard.write([new window.ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
    } else {
      await clipboard.writeText(text);
    }
    return true;
  } catch {
    const area = page.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    page.body.appendChild(area);
    area.select();
    const putHtml = (event: ClipboardEvent) => {
      if (!html || !event.clipboardData) return;
      event.clipboardData.setData('text/plain', text);
      event.clipboardData.setData('text/html', html);
      event.preventDefault();
    };
    if (html) area.addEventListener('copy', putHtml, { once: true });
    try {
      return page.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

export function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/** Update the URL hash without adding a history entry, and notify App so the tab's saved address stays current. */
export function replaceHash(hash: string) {
  if (location.hash === hash) return;
  history.replaceState(null, '', hash);
  window.dispatchEvent(new Event('hq-hash-replace'));
}

/** Files dropped or pasted from the clipboard, preferring DataTransfer.files when present. */
export function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return [];
  if (data.files?.length) return Array.from(data.files);
  return Array.from(data.items ?? [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((f): f is File => f !== null);
}

/** Inserts `snippet` at the textarea's cursor (padding with spaces when needed) and restores focus/caret. */
export function insertTextAtCursor(
  el: HTMLTextAreaElement | null,
  current: string,
  snippet: string,
  setValue: (next: string) => void,
) {
  const start = el?.selectionStart ?? current.length;
  const end = el?.selectionEnd ?? current.length;
  const before = current.slice(0, start);
  const after = current.slice(end);
  const padLeft = before && !/[\s\n]$/.test(before) ? ' ' : '';
  const padRight = after && !/^[\s\n]/.test(after) ? ' ' : '';
  const next = `${before}${padLeft}${snippet}${padRight}${after}`;
  const caret = before.length + padLeft.length + snippet.length;
  setValue(next);
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    el.setSelectionRange(caret, caret);
  });
}
