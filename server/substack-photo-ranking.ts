// Photos of John for a Substack post's thumbnail, like a video's Best Photos for This Pair (photo-ranking.ts) but one
// for each of the writing's top 3 packages, and only for My Journey posts, the only section with his face on the
// thumbnail. The AI John chooses ranks the photos that fit a package's expression (saved in Packaging\Drafts\Photo
// Ranking.json, one ranking per package); John can pick any photo for a package (Packaging\Drafts\Package Photos.json).
// Make Drafts uses a package's picked photo, else its top-ranked one, ranking it first when it has no ranking yet.
import path from 'node:path';
import { config } from './config.js';
import { AI_NAMES, type AiId } from './ai.js';
import { resolveExpressionPhoto } from './expression-photo-path.js';
import { rankPair, rankingPrompt, readSavedRanking, type PhotoRanking, type RankingDeps, type RankingJob, type RankingPlace, type RankingPhoto } from './photo-ranking.js';
import { DRAFTS_FOLDER, type BriefPick } from './projects.js';
import { readText, writeFile } from './safe-files.js';
import { readWritingBrief } from './substack-brief.js';
import { writingFolderDir } from './writing.js';
import fs from 'node:fs';

export const PACKAGE_PHOTOS_FILE = 'Package Photos.json';

const draftsFolder = (id: string) => path.join(writingFolderDir(id).dir, 'Packaging', DRAFTS_FOLDER);

/**
 * The ranking prompt of a video, with its first paragraph (about a YouTube thumbnail) replaced by one about a Substack
 * post: the package, the photos and the answer's form are the same.
 */
export function substackRankingPrompt(pick: BriefPick, list: RankingPhoto[], skill: string): string {
  const [, ...rest] = rankingPrompt(pick, false, list, skill).split('\n\n');
  return [
    `Choose the best photos of John for the thumbnail of a Heart Mind Fusion Substack post in My Journey. First read the skill "${skill}", especially "John's face" and the expression rules; ignore its YouTube sizes and its bottom-right corner rule. Substack shows the thumbnail small, in several crops (1.91:1, 3:2 and sometimes square), so a clear expression with the face near the middle works best.`,
    ...rest.map((paragraph) => paragraph.replace('THE PAIR:', 'THE PACKAGE:')),
  ].join('\n\n');
}

/** Where a writing's rankings are kept and how the AI is asked. */
export function writingPlace(id: string): RankingPlace {
  return { noPhotos: "No photos in the expressions library matched this package's expression tags or folders. Thumbs-down photos, and photos marked as not having the gaze or mouth the package asks for, are left out. Pick one of your starred photos, or any photo from another category, yourself.", drafts: draftsFolder(id), root: 'writing', skill: path.join(config.skillsDir, 'HMF_Skills', 'thumbnails-and-titles', 'SKILL.md'), prompt: substackRankingPrompt };
}

function packageAt(id: string, index: unknown): BriefPick {
  const picks = readWritingBrief(id).picks;
  if (!picks?.length) throw new Error('Write the brief and pick the top 3 first.');
  const pick = typeof index === 'number' && Number.isInteger(index) ? picks[index] : undefined;
  if (!pick) throw new Error('That is not one of the top 3 packages.');
  return pick;
}

// ---- The photo John picked for each package ---------------------------------------------------------------

interface PackagePhoto { title: string; thumbnailText: string; photo: string }
const same = (p: PackagePhoto, pick: BriefPick) => p.title === pick.title && p.thumbnailText === pick.thumbnailText;

function readPackagePhotos(id: string): PackagePhoto[] {
  try {
    const value = JSON.parse(readText(path.join(draftsFolder(id), PACKAGE_PHOTOS_FILE), 'writing')) as { photos?: PackagePhoto[] };
    return Array.isArray(value.photos) ? value.photos.filter((p) => p && typeof p.title === 'string' && typeof p.photo === 'string') : [];
  } catch {
    return [];
  }
}

/** The photo picked for each of the top 3 packages (null where none is), in the packages' order. A new brief's packages start with none. */
export function packagePhotos(id: string): (string | null)[] {
  const picks = readWritingBrief(id).picks ?? [];
  const saved = readPackagePhotos(id);
  return picks.map((pick) => saved.find((p) => same(p, pick))?.photo ?? null);
}

/** John picks `photo` (an expressions-library path) for package `index`. */
export function choosePackagePhoto(id: string, index: unknown, photo: unknown): { photo: string } {
  const pick = packageAt(id, index);
  if (typeof photo !== 'string' || !photo) throw new Error('Choose a photo.');
  if (!fs.existsSync(resolveExpressionPhoto(photo))) throw new Error(`The photo ${photo} isn't in the expressions library any more.`);
  const others = readPackagePhotos(id).filter((p) => !same(p, pick));
  writeFile(path.join(draftsFolder(id), PACKAGE_PHOTOS_FILE), JSON.stringify({ photos: [...others, { title: pick.title, thumbnailText: pick.thumbnailText, photo }] }, null, 2) + '\n', undefined, 'writing');
  return { photo };
}

// ---- Ranking -------------------------------------------------------------------------------------------

const jobs = new Map<string, RankingJob>();

/** The saved ranking for package `index`, and whether an AI is ranking this writing's photos now. Asks no AI. */
export function readWritingRanking(id: string, index: unknown, deps: RankingDeps = {}): { ranking: PhotoRanking | null; job: RankingJob | null } {
  const pick = packageAt(id, index);
  return { ranking: readSavedRanking(id, pick, { ...deps, place: writingPlace(id) }), job: jobs.get(id) ?? null };
}

/** Starts ranking the photos for package `index`. Returns the job at once; `finished` settles when the AI is done. */
export function startWritingRanking(id: string, index: unknown, deps: RankingDeps = {}, ai: AiId = 'claude'): { job: RankingJob; finished: Promise<void> } {
  const pick = packageAt(id, index);
  if (jobs.get(id)?.state === 'working') throw new Error('An AI is already looking at the photos for this writing.');
  const job: RankingJob = { piece: id, state: 'working', looked: 0, ai, title: pick.title };
  jobs.set(id, job);
  const finished = rankPair(id, pick, { ...deps, place: writingPlace(id) }, ai, (count) => { job.looked = count; }).then(
    () => { job.state = 'done'; },
    (e: unknown) => { job.state = 'failed'; job.error = e instanceof Error ? e.message : String(e); },
  );
  return { job, finished };
}

/**
 * The photo Make Drafts uses for package `index`: the one John picked, else the top of its ranking, ranked now when it
 * has none. Throws, saying why, when there is no photo to use.
 */
export async function photoForPackage(id: string, index: number, ai: AiId = 'claude', deps: RankingDeps = {}): Promise<string> {
  const picked = packagePhotos(id)[index];
  if (picked) return picked;
  const pick = packageAt(id, index);
  const place = writingPlace(id);
  const ranking = readSavedRanking(id, pick, { ...deps, place }) ?? (await rankPair(id, pick, { ...deps, place }, ai));
  const top = ranking.ranked[0]?.photo;
  if (!top) throw new Error(`${ranking.by ?? AI_NAMES[ai]} found no suitable photo for this package. Pick one yourself.`);
  return top;
}
