// Make All 6 Drafts: for each of a video's top 3 title/thumbnail pairs, picks the #1 photo (reusing a fresh saved
// ranking or running Photo Ranking with the chosen AI) and generates one draft with ChatGPT and one with Gemini.
import fs from 'node:fs';
import path from 'node:path';
import type { AiId } from './ai.js';
import { safeResolve } from './config.js';
import { rankPair, readSavedRanking, type RankingDeps } from './photo-ranking.js';
import { CHOICE_FILE, DRAFTS_FOLDER, PICKS_FILE, readChoice, readPicks, type BriefPick } from './projects.js';
import { readText, readable, writeFile } from './safe-files.js';
import { checkedLibraryReference } from './expression-photo-path.js';
import { makeImage, startThumbnailFor, type ImageAi, type MakeImage, type ThumbJob } from './thumbnails.js';

export interface BatchPairStatus {
  index: number;
  title: string;
  thumbnailText: string;
  state: 'pending' | 'ranking' | 'generating' | 'done' | 'skipped' | 'failed';
  photo?: string;
  reason?: string;
  conversations?: { ai: ImageAi; conversation: string }[];
}

export interface BatchThumbJob {
  piece: string;
  ai: AiId;
  ais: ImageAi[];
  state: 'working' | 'done' | 'failed';
  pairs: BatchPairStatus[];
  error?: string;
}

export interface BatchThumbDeps {
  ranking?: RankingDeps;
  make?: MakeImage;
}

const batchJobs = new Map<string, BatchThumbJob>();

/** The current or most recent batch thumbnail job for `piece`, or null. */
export function batchThumbJob(piece: string): BatchThumbJob | null {
  return batchJobs.get(piece) ?? null;
}

function draftsOf(piece: string): string {
  if (!piece) throw new Error('No video given.');
  const dir = safeResolve('projects', piece);
  if (!fs.existsSync(path.join(dir, 'Packaging'))) throw new Error(`"${piece}" has no Packaging folder.`);
  return path.join(dir, 'Packaging', DRAFTS_FOLDER);
}

function pairAt(drafts: string, index: number): BriefPick {
  const pick = Number.isInteger(index) ? readPicks(readable(path.join(drafts, PICKS_FILE)))?.[index] : undefined;
  if (!pick) throw new Error('That is not one of the top 3 pairs.');
  return pick;
}

export function thumbnailPair(piece: string, index: number): BriefPick {
  return pairAt(draftsOf(piece), index);
}

const pairKey = (pick: BriefPick) => JSON.stringify([pick.title, pick.thumbnailText]);
const PAIR_EXPRESSIONS = 'Pair Expressions.json';

function savedExpressions(drafts: string): Record<string, string | null> {
  try {
    const saved = JSON.parse(readText(path.join(drafts, PAIR_EXPRESSIONS)));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Pair Expressions.json must contain expression choices.');
    return saved;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    return {};
  }
}

function chosenExpression(saved: Record<string, string | null>, previous: ReturnType<typeof readChoice>, pick: BriefPick): string | null {
  const key = pairKey(pick);
  if (Object.hasOwn(saved, key)) return saved[key];
  return previous && pairKey(previous.pick) === key ? previous.photo : null;
}

export function pairExpressions(piece: string, deps: RankingDeps = {}) {
  const drafts = draftsOf(piece);
  const picks = readPicks(readable(path.join(drafts, PICKS_FILE))) ?? [];
  const saved = savedExpressions(drafts);
  const previous = readChoice(path.join(drafts, CHOICE_FILE));
  return picks.map(pick => ({
    photo: chosenExpression(saved, previous, pick),
    recommended: readSavedRanking(piece, pick, deps)?.ranked[0]?.photo ?? null,
  }));
}

export function choosePairExpression(piece: string, index: number, value: unknown) {
  const drafts = draftsOf(piece);
  const pick = pairAt(drafts, index);
  const photo = value === null ? null : checkedLibraryReference(value).name;
  const saved = savedExpressions(drafts);
  saved[pairKey(pick)] = photo;
  writeFile(path.join(drafts, PAIR_EXPRESSIONS), JSON.stringify(saved, null, 2) + '\n');
  return { photo };
}

/**
 * Picks the best photo for a pair: reuses its saved ranking if the offered photos haven't changed and it has at least
 * one photo; otherwise asks `ai` to rank the pair's candidates.
 */
async function bestPhotoForPair(piece: string, pick: BriefPick, ai: AiId, deps: RankingDeps): Promise<string | null> {
  const saved = readSavedRanking(piece, pick, deps);
  if (saved && !saved.changed && saved.ranked.length > 0) return saved.ranked[0].photo;
  const fresh = await rankPair(piece, pick, deps, ai);
  return fresh.ranked[0]?.photo ?? null;
}

/** Which image AIs to run for each pair; defaults to both ChatGPT and Gemini. */
export function parseBatchAis(value: unknown): ImageAi[] {
  if (value === undefined) return ['codex', 'gemini'];
  if (!Array.isArray(value)) throw new Error('Choose ChatGPT, Gemini, or both.');
  const list = [...new Set(value.filter((v): v is ImageAi => v === 'codex' || v === 'gemini'))];
  if (!list.length) throw new Error('Tick ChatGPT, Gemini, or both.');
  return list;
}

/**
 * Starts generating thumbnails for every pair in Picks.json using the selected `ais` (ChatGPT, Gemini, or both).
 * Runs one pair at a time (selected AIs in parallel per pair) so neither AI is hit with 3 image calls at once.
 */
export function startBatchThumbnails(piece: string, ai: AiId = 'claude', deps: BatchThumbDeps = {}, ais: ImageAi[] = ['codex', 'gemini'], only?: unknown): { job: BatchThumbJob; finished: Promise<void> } {
  const selected = parseBatchAis(ais);
  const drafts = draftsOf(piece);
  if (batchJobs.get(piece)?.state === 'working') throw new Error('Already generating drafts for all pairs on this video.');
  const picks = readPicks(readable(path.join(drafts, PICKS_FILE)));
  if (!picks?.length) throw new Error('Write a brief and pick the top 3 pairs first.');
  // `only`: just these pairs (numbered from 0); left out, all of them.
  const wanted = Array.isArray(only) ? new Set(only.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < picks.length)) : null;
  if (wanted && !wanted.size) throw new Error('That is not one of the top 3 pairs.');
  const saved = wanted ? savedExpressions(drafts) : {};
  const previous = wanted ? readChoice(path.join(drafts, CHOICE_FILE)) : null;
  const make = deps.make ?? makeImage;
  const rankingDeps = deps.ranking ?? {};
  const job: BatchThumbJob = {
    piece,
    ai,
    ais: selected,
    state: 'working',
    pairs: picks.flatMap((p, index) => (!wanted || wanted.has(index) ? [{ index, title: p.title, thumbnailText: p.thumbnailText, state: 'pending' as const }] : [])),
  };
  batchJobs.set(piece, job);

  const finished = (async () => {
    for (const pair of job.pairs) {
      const pick = picks[pair.index];
      pair.state = 'ranking';
      let photo: string | null = null;
      try {
        const chosen = chosenExpression(saved, previous, pick);
        photo = chosen ?? await bestPhotoForPair(piece, pick, ai, rankingDeps);
      } catch (e) {
        pair.state = 'skipped';
        pair.reason = e instanceof Error ? e.message : String(e);
        continue;
      }
      if (!photo) {
        pair.state = 'skipped';
        pair.reason = 'No eligible photo matched this pair.';
        continue;
      }
      pair.photo = photo;
      pair.state = 'generating';

      const started: { ai: ImageAi; thumbJob: ThumbJob; finished: Promise<void> }[] = [];
      const startErrors: string[] = [];
      for (const imageAi of selected) {
        try {
          const { job: thumbJob, finished: thumbDone } = startThumbnailFor(piece, pick, photo, imageAi, make);
          started.push({ ai: imageAi, thumbJob, finished: thumbDone });
        } catch (e) {
          startErrors.push(`${imageAi}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      pair.conversations = started.map(({ ai: imageAi, thumbJob }) => ({ ai: imageAi, conversation: thumbJob.conversation }));
      const results = await Promise.allSettled(started.map(s => s.finished));
      const failed = started.flatMap((s, idx) => {
        const res = results[idx];
        if (res.status === 'rejected') {
          return [`${s.ai}: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`];
        }
        if (s.thumbJob.state === 'failed') {
          return [`${s.ai}: ${s.thumbJob.error ?? 'Failed'}`];
        }
        return [];
      });
      const errors = [...startErrors, ...failed];
      if (errors.length === selected.length) {
        pair.state = 'failed';
        pair.reason = errors.join(' · ');
      } else {
        pair.state = 'done';
        if (errors.length) pair.reason = errors.join(' · ');
      }
    }
  })().then(
    () => {
      job.state = 'done';
    },
    (e: unknown) => {
      job.state = 'failed';
      job.error = e instanceof Error ? e.message : String(e);
    },
  );
  return { job, finished };
}
