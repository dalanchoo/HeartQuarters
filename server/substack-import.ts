// Fills each writing's Substack.md (and Substack Link.txt) from what's published on Substack.
//
// The posts come from Substack's public archive list (title, subtitle, SEO title and description, social title, tags,
// link). Each writing is paired with a post by its own title and its draft's first line, which is usually the
// published headline. Only blank fields are filled; nothing John wrote is replaced.
// Run it from scripts/import-substack-packaging.ts: a preview first, then --apply.
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { config, safeResolve } from './config.js';
import { readable, readText, writable, writeFile } from './safe-files.js';
import { parseSubstackUrl, readWriting, SECTIONS, STAGING_PREFIX, SUBSTACK_FILE, SUBSTACK_LINK_FILE } from './writing.js';

export interface SubstackPost {
  title: string;
  subtitle: string;
  seoTitle: string;
  seoDescription: string;
  socialTitle: string;
  tags: string[];
  slug: string;
  url: string;
  /** YYYY-MM-DD */
  date: string;
  section: string;
}

export interface SubstackImport {
  /** The writing, e.g. "My Reflections/Hulks All The Way Down". */
  id: string;
  /**
   * fill: matched, with blank fields to fill. unsure: the best guess isn't certain, so it's left alone unless
   * confirmed with --match. done: matched and already filled. none: no post looks like it. skip: no Packaging yet.
   */
  status: 'fill' | 'unsure' | 'done' | 'none' | 'skip';
  post?: { title: string; slug: string; date: string };
  /** How alike the writing and the post are, 0–1. */
  score: number;
  /** The fields that would be filled, e.g. ["Title", "Subtitle", "Tags"]. */
  fields: string[];
  /** The Substack.md that would be changed, relative to the Writing folder. */
  file?: string;
  /** Whether Substack Link.txt would be written. */
  link: boolean;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** One post from Substack's archive list, reduced to what a writing needs. */
export function postFromArchive(p: Record<string, unknown>): SubstackPost {
  const tags = Array.isArray(p.postTags) ? p.postTags.map((t) => str((t as { name?: unknown })?.name)).filter(Boolean) : [];
  return {
    title: str(p.title),
    subtitle: str(p.subtitle),
    seoTitle: str(p.search_engine_title),
    seoDescription: str(p.search_engine_description),
    socialTitle: str(p.social_title),
    tags,
    slug: str(p.slug),
    url: str(p.canonical_url),
    date: str(p.post_date).slice(0, 10),
    section: str(p.section_name),
  };
}

/** Every post on the publication, newest first, following Substack's nextCursor pages. */
export async function fetchSubstackPosts(baseUrl: string, get: typeof fetch = fetch): Promise<SubstackPost[]> {
  const posts: SubstackPost[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 100; page++) {
    const url = `${baseUrl.replace(/\/$/, '')}/api/v1/archive?sort=new&limit=12${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const res = await get(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Substack's archive answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = await res.json() as { posts?: Record<string, unknown>[]; nextCursor?: string | null } | Record<string, unknown>[];
    const batch = Array.isArray(body) ? body : body.posts ?? [];
    posts.push(...batch.map(postFromArchive).filter((p) => p.title && p.url));
    cursor = Array.isArray(body) ? null : body.nextCursor ?? null;
    if (!cursor || batch.length === 0) break;
  }
  return posts;
}

const STOP = new Set(['a', 'an', 'and', 'the', 'of', 'to', 'in', 'on', 'my', 'i', 'is', 'it', 'for', 'with', 'how', 'you', 'your', 'what', 'me', 'day', 'can', 'that', 'this', 'about', 'when', 'who', 'are', 'was', 'be']);
const NUMBERS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4' };

/** Meaningful words, lowercased, without punctuation or small words. */
export function words(text: string): Set<string> {
  return new Set((text.toLowerCase().replace(/[’']/g, '').match(/[a-z0-9]+/g) ?? [])
    .map((w) => NUMBERS[w] ?? w).filter((w) => !STOP.has(w)));
}

/** The share of `a`'s words that are also in `b`. */
function covered(a: Set<string>, b: Set<string>): number {
  if (a.size === 0) return 0;
  return [...a].filter((w) => b.has(w)).length / a.size;
}

/** How alike a writing (its title and its draft's opening lines) and a post are, 0–1. */
export function matchScore(writing: { title: string; section: string; opening: string }, post: SubstackPost): number {
  const postWords = words(`${post.title} ${post.slug.replace(/-/g, ' ')} ${post.subtitle}`);
  const byTitle = covered(words(writing.title), postWords);
  const headline = words(post.title);
  const byOpening = covered(headline, words(writing.opening));
  const section = writing.section.toLowerCase() === post.section.toLowerCase() ? 0.1 : 0;
  return Math.min(1, Math.max(byTitle, byOpening) + section);
}

/**
 * Sets each `## Label` that's blank (or missing, by adding it at the end) to its value. Labels that already have text
 * are left exactly as they are. Returns the new text and which labels it filled.
 */
export function fillFields(text: string, values: [label: string, value: string][]): { text: string; filled: string[] } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const filled: string[] = [];
  for (const [label, value] of values) {
    if (!value) continue;
    const at = lines.findIndex((l) => l.trim().toLowerCase() === `## ${label.toLowerCase()}`);
    if (at < 0) {
      while (lines.length && lines.at(-1)!.trim() === '') lines.pop();
      lines.push('', `## ${label}`, value);
      filled.push(label);
      continue;
    }
    let end = at + 1;
    while (end < lines.length && !/^#{1,2}\s/.test(lines[end])) end++;
    if (lines.slice(at + 1, end).some((l) => l.trim())) continue;
    lines.splice(at + 1, end - at - 1, value, '');
    filled.push(label);
  }
  let out = lines.join(eol);
  if (!out.endsWith(eol)) out += eol;
  return { text: out.replace(new RegExp(`(${eol}){3,}`, 'g'), eol + eol), filled };
}

function postValues(post: SubstackPost): [string, string][] {
  return [
    ['Title', post.title],
    ['Subtitle', post.subtitle],
    ['SEO Title', post.seoTitle],
    ['SEO Description', post.seoDescription],
    ['Social Title', post.socialTitle],
    ['Tags', post.tags.join(', ')],
  ];
}

async function openingOf(id: string): Promise<string> {
  const draft = readWriting(id).drafts[0];
  if (!draft) return '';
  try {
    const { value } = await mammoth.extractRawText({ path: readable(safeResolve('writing', draft.path), 'writing') });
    return value.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' ');
  } catch {
    return '';
  }
}

/** The newest packaging version's Substack.md, relative to the Writing folder, or null if there's no version. */
function substackFile(id: string): string | null {
  const version = readWriting(id).packaging.findLast((v) => !/^D/i.test(v.name)); // a generated draft isn't filled
  return version ? `${version.path}/${version.docs.find((d) => d.name.toLowerCase() === SUBSTACK_FILE.toLowerCase())?.name ?? SUBSTACK_FILE}` : null;
}

const MATCH = 0.6;

/**
 * Pairs every writing with a post and works out what would be filled. `matches` confirms or corrects a pairing
 * (writing id → post slug, or "" for "no post").
 */
export async function planSubstackImport(posts: SubstackPost[], matches: Record<string, string> = {}): Promise<{ writings: SubstackImport[]; unmatchedPosts: SubstackPost[] }> {
  const ids = SECTIONS.flatMap((section) => {
    const dir = path.join(config.writingDir, section);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('@') && !e.name.startsWith(STAGING_PREFIX))
      .map((e) => `${section}/${e.name}`);
  });
  const writings = await Promise.all(ids.map(async (id) => {
    const detail = readWriting(id);
    return { id, title: detail.title, section: detail.section, opening: await openingOf(id) };
  }));

  // Best pairs first, each writing and each post used once. Confirmed pairs go before everything else.
  const pairs = writings.flatMap((w) => posts.map((p) => ({ w, p, score: matchScore(w, p) })));
  for (const pair of pairs) if (matches[pair.w.id] !== undefined) pair.score = matches[pair.w.id] === pair.p.slug ? 2 : -1;
  pairs.sort((a, b) => b.score - a.score);
  const chosen = new Map<string, { p: SubstackPost; score: number }>();
  const usedPosts = new Set<string>();
  for (const { w, p, score } of pairs) {
    if (score <= 0.2 || chosen.has(w.id) || usedPosts.has(p.slug)) continue;
    chosen.set(w.id, { p, score });
    usedPosts.add(p.slug);
  }

  const result = writings.map(({ id }): SubstackImport => {
    const pick = chosen.get(id);
    if (!pick) return { id, status: 'none', score: 0, fields: [], link: false };
    const post = { title: pick.p.title, slug: pick.p.slug, date: pick.p.date };
    const score = Math.min(1, Math.round(pick.score * 100) / 100);
    const file = substackFile(id);
    const hasLink = fs.existsSync(path.join(safeResolve('writing', id), SUBSTACK_LINK_FILE));
    if (!file) return { id, status: 'skip', post, score, fields: [], link: false };
    const full = safeResolve('writing', file);
    const current = fs.existsSync(full) ? readText(full, 'writing') : '';
    const { filled } = fillFields(current, postValues(pick.p));
    const status = pick.score < MATCH ? 'unsure' : filled.length || !hasLink ? 'fill' : 'done';
    return { id, status, post, score, fields: filled, file, link: !hasLink };
  });
  return { writings: result, unmatchedPosts: posts.filter((p) => !usedPosts.has(p.slug)) };
}

/** Fills the "fill" writings: blank Substack.md fields, and Substack Link.txt where there's none. */
export async function applySubstackImport(posts: SubstackPost[], matches: Record<string, string> = {}): Promise<{ writings: SubstackImport[]; unmatchedPosts: SubstackPost[] }> {
  const plan = await planSubstackImport(posts, matches);
  for (const item of plan.writings.filter((w) => w.status === 'fill')) {
    const post = posts.find((p) => p.slug === item.post!.slug)!;
    const full = writable(safeResolve('writing', item.file!), 'writing');
    const current = fs.existsSync(full) ? readText(full, 'writing') : '';
    const { text, filled } = fillFields(current, postValues(post));
    if (filled.length) writeFile(full, text, undefined, 'writing');
    if (item.link) writeFile(path.join(safeResolve('writing', item.id), SUBSTACK_LINK_FILE), `${parseSubstackUrl(post.url)}\n`, { flag: 'wx' }, 'writing');
  }
  return plan;
}
