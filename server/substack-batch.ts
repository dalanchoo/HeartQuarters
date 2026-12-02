// Make Drafts for a Substack writing, like Video Projects' Make All Drafts: for each of the brief's top 3 packages
// (substack-brief.ts) and every chosen image AI (ChatGPT, Gemini, or both), one packaging DRAFT (Packaging\D01, D02...)
// holding Substack.md (the package's title, subtitle, SEO and social text, post URL, tags, thumbnail text and idea) and
// its Thumbnail, made by the image AI from that title, text and idea. The drafts are saved at once and their thumbnails
// arrive as they are made. Packages run one at a time, the image AIs together, so neither is hit with several image
// requests at once. A thumbnail that fails leaves its draft with the text and a note. Nothing here is a version: John
// compares drafts with his versions and copies what he likes into an unlocked one.
import path from 'node:path';
import { AI_NAMES } from './ai.js';
import { versionFolder } from './packaging-version.js';
import { makeImage, type ImageAi, type MakeImage } from './image-ai.js';
import { NOTES_FILE } from './projects.js';
import { appendText } from './safe-files.js';
import { installDraftThumbnail } from './substack-draft-image.js';
import { packagingImageRequest, startWritingImage } from './substack-image.js';
import { hasFace, packageFromPick, readWritingBrief, sectionOf } from './substack-brief.js';
import { photoForPackage } from './substack-photo-ranking.js';
import { parseAi, type AiId } from './ai.js';
import type { RankingDeps } from './photo-ranking.js';
import { saveOptionDraft } from './substack-packaging.js';
import { shapeThumbnail, type Shape } from './substack-thumbnail.js';

export interface PackagingBatchDraft {
  /** The packaging draft, e.g. "D01". */
  draft: string;
  /** Which of the top 3 packages it is made from, from 1. */
  option: number;
  title: string;
  /** The AI making its thumbnail, or null when only the text was asked for. */
  ai: ImageAi | null;
  /** John's photo used for its thumbnail (an expressions-library path), when it has his face. */
  photo?: string;
  state: 'making' | 'done' | 'failed';
  error?: string;
}

export interface PackagingBatchJob {
  id: string;
  imageAis: ImageAi[];
  state: 'making' | 'done' | 'failed';
  drafts: PackagingBatchDraft[];
  /** True while the AI is choosing a photo of John for each package that has none picked (My Journey only). */
  choosing?: boolean;
  error?: string;
}

export interface PackagingBatchDeps { make?: MakeImage; shape?: Shape; now?: Date; rank?: RankingDeps }

const jobs = new Map<string, PackagingBatchJob>();

/** The current or most recent batch for a writing, or null. */
export function packagingBatch(id: string): PackagingBatchJob | null {
  return jobs.get(id) ?? null;
}

/** Which image AIs to make thumbnails with: ChatGPT, Gemini, both (the default), or none (the text only). */
export function parseImageAis(value: unknown): ImageAi[] {
  if (value === undefined) return ['codex', 'gemini'];
  if (!Array.isArray(value)) throw new Error('Choose ChatGPT, Gemini, both or neither.');
  return [...new Set(value.filter((v): v is ImageAi => v === 'codex' || v === 'gemini'))];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Starts making the drafts in the background. A My Journey post has John's face: each package uses the photo John picked
 * for it, else the top of its photo ranking (ranked now when it has none; `rankAi` ranks). `photo` overrides that for
 * every package. Other sections never have his face. `finished` settles when every draft is done.
 */
export function startDraftsFromPicks(id: string, input: { imageAis?: unknown; photo?: unknown; section?: unknown; rankAi?: unknown }, deps: PackagingBatchDeps = {}): { job: PackagingBatchJob; finished: Promise<void> } {
  if (jobs.get(id)?.state === 'making') throw new Error('Drafts are already being made for this writing.');
  const imageAis = parseImageAis(input.imageAis);
  // Only a My Journey post has John's face. Any other section never gets one.
  const face = hasFace(sectionOf(input.section, id));
  const chosen = face && typeof input.photo === 'string' ? input.photo : '';
  const rankAi: AiId = parseAi(input.rankAi ?? 'claude');
  const written = readWritingBrief(id);
  const picks = written.picks;
  if (!picks?.length) throw new Error('Write the brief and pick the top 3 first.');
  // The packages describe John in the picture or not; ones written for the other kind of post don't fit this one.
  if (written.section && hasFace(written.section) !== face) throw new Error(`The brief and top 3 were written for a ${written.section} post. Write a new brief for ${sectionOf(input.section, id)} first.`);
  const make = deps.make ?? makeImage;
  const shape = deps.shape ?? shapeThumbnail;
  const now = deps.now ?? new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const job: PackagingBatchJob = { id, imageAis, state: 'making', drafts: [] };
  jobs.set(id, job);
  // The photo for each package, found together: John's pick, else the top of its ranking.
  const findPhotos = face && imageAis.length > 0 && !chosen;
  type Found = { photo?: string; error?: string };
  const photos: Promise<Found>[] = picks.map((_, index) => (findPhotos ? photoForPackage(id, index, rankAi, deps.rank).then((p): Found => ({ photo: p }), (e: unknown): Found => ({ error: message(e) })) : Promise.resolve<Found>({ photo: chosen })));
  if (findPhotos) { job.choosing = true; void Promise.all(photos).then(() => { job.choosing = false; }); }

  const finished = (async () => {
    for (const [index, pick] of picks.entries()) {
      const option = packageFromPick(pick, sectionOf(input.section, id));
      // Each draft is made now, one after another, so the numbers are in order; the thumbnails are then made together.
      const makers: (ImageAi | null)[] = imageAis.length ? imageAis : [null];
      const started = makers.map((ai) => {
        const note = `Package ${index + 1} of ${picks.length} from the brief's top 3, on ${day}.${ai ? ` Thumbnail requested from ${AI_NAMES[ai]}.` : ''}`;
        const saved = saveOptionDraft(id, option, note);
        const entry: PackagingBatchDraft = { draft: saved.name, option: index + 1, title: option.fields.Title, ai, state: ai ? 'making' : 'done' };
        job.drafts.push(entry);
        return { ai, entry };
      });
      const found = await photos[index];
      await Promise.all(started.map(async ({ ai, entry }) => {
        if (!ai) return;
        try {
          if (found.error) throw new Error(found.error);
          if (found.photo) entry.photo = found.photo;
          const { job: imageJob, finished: thumbnailDone } = startWritingImage(id, ai, found.photo ?? '', make, {
            draft: entry.draft,
            request: (_title, text, hasPhoto, out) => packagingImageRequest(option.fields, text, hasPhoto, out),
            onImage: ({ image }) => installDraftThumbnail(id, entry.draft, image, shape, now),
          });
          await thumbnailDone; // never rejects: a failure is recorded on the job
          if (imageJob.state === 'failed') throw new Error(imageJob.error ?? 'It failed.');
          entry.state = 'done';
        } catch (e) {
          entry.state = 'failed';
          entry.error = message(e);
          try {
            appendText(path.join(versionFolder(id, `${id}/Packaging/${entry.draft}`, 'writing'), NOTES_FILE), `\nThumbnail by ${AI_NAMES[ai]} didn't finish: ${entry.error}\n`, 'writing');
          } catch { /* the draft's text is saved either way */ }
        }
      }));
    }
  })().then(
    () => { job.state = 'done'; },
    (e: unknown) => { job.state = 'failed'; job.error = message(e); },
  );
  return { job, finished };
}
