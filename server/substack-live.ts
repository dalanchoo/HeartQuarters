// Comparing a version's Substack.md with the post as it is on Substack. Substack gives a published post's details on its
// public page (one ordinary request, no login and nothing stored), so HeartQuarters only ever reads. Nothing is sent
// to Substack: John pastes changes in by hand, and the fields can be copied down from the live post into a version.
import fs from 'node:fs';
import path from 'node:path';

import { readText, writable, writeFile } from './safe-files.js';
import { SUBSTACK_FILE, readWriting, writingFolderDir } from './writing.js';

/** The fields a published post shows on Substack, under the names Substack.md uses. */
export const LIVE_LABELS = ['Title', 'Subtitle', 'SEO Title', 'SEO Description', 'Social Title', 'Social Description', 'Post URL', 'Tags'] as const;
export type LiveLabel = (typeof LIVE_LABELS)[number];

export interface LivePost {
  url: string;
  fields: Record<LiveLabel, string>;
  /** The post's picture, as Substack stores it. */
  cover: string;
  published: boolean;
  /** When it was published, as Substack says. */
  date: string;
}

/** The secret draft link, which shows a post before it is published. Kept beside "Substack Link.txt". */
export const DRAFT_LINK_FILE = 'Substack Draft Link.txt';

export interface LiveComparison {
  /** The link that was (or would be) read: the post's, or else the secret draft link. '' when there is neither. */
  url: string;
  /** True when it was the secret draft link. */
  draft?: boolean;
  /** The version's own fields. */
  local: Record<string, string>;
  live: LivePost | null;
  /** Why the live post could not be read. */
  error?: string;
}

type Fetcher = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

/** The publication's address and the post's slug from a post link such as https://name.substack.com/p/the-slug. */
export function postParts(link: string): { host: string; slug: string } {
  let url: URL;
  try { url = new URL(link.trim()); } catch { throw new Error('The Substack link is not a web address.'); }
  const slug = /^\/p\/([a-z0-9-]+)\/?$/i.exec(url.pathname)?.[1];
  if (url.protocol !== 'https:' || !slug) throw new Error('The Substack link should look like https://name.substack.com/p/the-post.');
  // Only a public website: never this computer or another one on the home network.
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(url.hostname) || /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':')) throw new Error('The Substack link should be a public Substack address.');
  return { host: url.host, slug };
}

const MAX_BYTES = 6_000_000;

/** What Substack's public page says about the post at `link`. */
export async function readLivePost(link: string, fetcher: Fetcher = fetch as unknown as Fetcher): Promise<LivePost> {
  const { host, slug } = postParts(link);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  let body: string;
  try {
    const res = await fetcher(`https://${host}/api/v1/posts/${slug}`, { headers: { Accept: 'application/json', 'User-Agent': 'HeartQuarters (reads John\'s own published posts)' }, signal: controller.signal });
    if (res.status === 404) throw new Error('Substack has no post at that link. Check the Substack Link.');
    if (!res.ok) throw new Error(`Substack answered with an error (${res.status}).`);
    body = await res.text();
  } catch (e) {
    if (e instanceof Error && controller.signal.aborted) throw new Error('Substack did not answer in time.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
  if (body.length > MAX_BYTES) throw new Error('Substack sent far more than a post.');
  let data: Record<string, unknown>;
  try { data = JSON.parse(body) as Record<string, unknown>; } catch { throw new Error('Substack did not send the details of a post.'); }
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const tags = Array.isArray(data.postTags) ? data.postTags.map((t) => text((t as { name?: unknown })?.name)).filter(Boolean) : [];
  return {
    url: text(data.canonical_url) || link,
    fields: {
      Title: text(data.title),
      Subtitle: text(data.subtitle),
      'SEO Title': text(data.search_engine_title),
      'SEO Description': text(data.search_engine_description),
      'Social Title': text(data.social_title),
      'Social Description': text(data.description),
      'Post URL': text(data.slug),
      Tags: tags.join(', '),
    },
    cover: text(data.cover_image),
    published: data.is_published === true,
    date: text(data.post_date),
  };
}

// ---- The secret draft link -----------------------------------------------------------------------------------------

export function readDraftLink(id: string): string {
  const file = path.join(writingFolderDir(id).dir, DRAFT_LINK_FILE);
  return fs.existsSync(file) ? readText(file, 'writing').trim() : '';
}

/** Saves the secret draft link; an empty one clears it. */
export function saveDraftLink(id: string, link: unknown): string {
  if (typeof link !== 'string') throw new Error('Paste the secret draft link.');
  const url = link.trim();
  if (url) postParts(url);
  const file = path.join(writingFolderDir(id).dir, DRAFT_LINK_FILE);
  writeFile(writable(file, 'writing'), url ? `${url}\n` : '', undefined, 'writing');
  return url;
}

/** The post from its public link, or from the secret draft link while it isn't public. */
async function readEither(publicUrl: string, draftUrl: string, fetcher?: Fetcher): Promise<{ url: string; draft: boolean; live: LivePost }> {
  if (publicUrl) {
    try {
      return { url: publicUrl, draft: false, live: await readLivePost(publicUrl, fetcher) };
    } catch (e) {
      if (!draftUrl) throw e;
    }
  }
  const live = await readLivePost(draftUrl, fetcher);
  return { url: draftUrl, draft: !live.published, live };
}

// ---- A version's Substack.md ---------------------------------------------------------------------------------------

function versionFile(id: string, version: string): string {
  const { dir } = writingFolderDir(id);
  const folder = path.resolve(dir, 'Packaging', version);
  if (path.dirname(folder) !== path.resolve(dir, 'Packaging') || !/^[A-Za-z0-9 _.-]+$/.test(version)) throw new Error('That is not a packaging version.');
  return path.join(folder, SUBSTACK_FILE);
}

/** The "## Label" blocks of a Substack.md (and its plain "Thumbnail Text:" and "Thumbnail Idea:" lines), by label. A Note keeps its blank lines. */
export function readSubstackFields(markdown: string): Record<string, string> {
  const out: Record<string, string> = {};
  let current: string | null = null;
  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^##\s+(.+?)\s*$/.exec(raw);
    if (heading) { current = heading[1]; out[current] = ''; continue; }
    const plain = /^(Thumbnail (?:Text|Idea)):\s*(.*)$/.exec(raw);
    if (plain) { current = plain[1]; out[current] = plain[2].trim(); continue; }
    if (!current) continue;
    if (current === 'Note') out[current] += `${raw.trim()}\n`;
    else if (raw.trim()) out[current] = out[current] ? `${out[current]}\n${raw.trim()}` : raw.trim();
  }
  if (out.Note !== undefined) out.Note = out.Note.replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

/** `markdown` with the given fields' values replaced (a field it doesn't have is added at the end); everything else stays as it was. */
export function setSubstackFields(markdown: string, values: Record<string, string>): string {
  const crlf = markdown.includes('\r\n');
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const done = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const heading = /^##\s+(.+?)\s*$/.exec(lines[i]);
    const label = heading && Object.keys(values).find((l) => l.toLowerCase() === heading[1].toLowerCase());
    if (!label) { out.push(lines[i]); continue; }
    out.push(lines[i], values[label]);
    done.add(label);
    while (i + 1 < lines.length && !/^(#{1,2}\s|Thumbnail (Text|Idea):)/.test(lines[i + 1])) i++; // the old value
    if (i + 1 < lines.length) out.push('');
  }
  let text = out.join('\n').replace(/\n+$/, '\n');
  for (const [label, value] of Object.entries(values)) if (!done.has(label)) text += `\n## ${label}\n${value}\n`;
  return crlf ? text.replace(/\n/g, '\r\n') : text;
}

/** The version's fields and, when the writing has a link (and `withLive`), the post's. A post that can't be read is reported, not thrown. */
export async function compareWithSubstack(id: string, version: string, fetcher?: Fetcher, withLive = true): Promise<LiveComparison> {
  const file = versionFile(id, version);
  const local = fs.existsSync(file) ? readSubstackFields(readText(file, 'writing')) : {};
  const publicUrl = readWriting(id).substackUrl ?? '';
  const draftUrl = readDraftLink(id);
  const url = publicUrl || draftUrl;
  if (!url || !withLive) return { url, local, live: null };
  try {
    const read = await readEither(publicUrl, draftUrl, fetcher);
    return { url: read.url, draft: read.draft, local, live: read.live };
  } catch (e) {
    return { url, local, live: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Copies the post's values for `labels` into the version's Substack.md. Returns what was written. */
export async function copyDownFromSubstack(id: string, version: string, labels: unknown, fetcher?: Fetcher): Promise<Record<string, string>> {
  if (!Array.isArray(labels) || !labels.length || !labels.every((l) => typeof l === 'string' && (LIVE_LABELS as readonly string[]).includes(l))) throw new Error('Choose which fields to copy down.');
  const file = versionFile(id, version);
  if (!fs.existsSync(file)) throw new Error(`${version} has no Substack.md.`);
  const publicUrl = readWriting(id).substackUrl ?? '';
  const draftUrl = readDraftLink(id);
  if (!publicUrl && !draftUrl) throw new Error('Save the Substack Link or the Secret Draft Link first.');
  const { live } = await readEither(publicUrl, draftUrl, fetcher);
  const values: Record<string, string> = {};
  for (const label of labels as LiveLabel[]) values[label] = live.fields[label];
  writeFile(writable(file, 'writing'), setSubstackFields(readText(file, 'writing'), values), undefined, 'writing');
  return values;
}

/** Saves the Substack Note kept with a version. */
export function saveNote(id: string, version: string, note: unknown): string {
  if (typeof note !== 'string' || note.length > 3000) throw new Error('The note is missing or far too long.');
  const text = note.replace(/\r\n/g, '\n').trim();
  // A line that looks like a heading would be read as the next field.
  if (/^#{1,3}\s|^Thumbnail (Text|Idea):/m.test(text)) throw new Error('A line of the note starts like a packaging heading. Reword that line.');
  const file = versionFile(id, version);
  if (!fs.existsSync(file)) throw new Error(`${version} has no Substack.md.`);
  writeFile(writable(file, 'writing'), setSubstackFields(readText(file, 'writing'), { Note: text }), undefined, 'writing');
  return text;
}
