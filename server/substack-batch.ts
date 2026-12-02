// Generate Packaging for a Substack writing, like Video Projects' Make All Drafts: one text AI writes several packaging
// options (title, subtitle, SEO and social text, tags, and the thumbnail text and idea that pair with the title), and for
// each option every chosen image AI (ChatGPT, Gemini, or both) makes the thumbnail. Each option and image AI is one packaging
// DRAFT (Packaging\D01, D02...) holding Substack.md and its Thumbnail, saved as soon as the text is back, so the drafts
// appear at once and their thumbnails arrive as they are made. Options run one at a time, the image AIs together, so
// neither is hit with several image requests at once. A thumbnail that fails leaves its draft with the text and a note.
// Nothing here is a version: John compares drafts with his versions and copies what he likes into an unlocked one.
import path from 'node:path';
import { AI_NAMES, parseAi, type AiId } from './ai.js';
import type { AskAi } from './brief.js';
import { versionFolder } from './packaging-version.js';
import { makeImage, type ImageAi, type MakeImage } from './image-ai.js';
import { NOTES_FILE } from './projects.js';
import { appendText } from './safe-files.js';
import { installDraftThumbnail } from './substack-draft-image.js';
import { packagingImageRequest, startWritingImage } from './substack-image.js';
import { askForOptions, saveOptionDraft } from './substack-packaging.js';
import { shapeThumbnail, type Shape } from './substack-thumbnail.js';
import { askAi } from './brief.js';

export interface PackagingBatchDraft {
  /** The packaging draft, e.g. "D01". */
  draft: string;
  option: number;
  title: string;
  /** The AI making its thumbnail, or null when only the text was asked for. */
  ai: ImageAi | null;
  state: 'making' | 'done' | 'failed';
  error?: string;
}

export interface PackagingBatchJob {
  id: string;
  textAi: AiId;
  imageAis: ImageAi[];
  count: number;
  state: 'asking' | 'making' | 'done' | 'failed';
  drafts: PackagingBatchDraft[];
  error?: string;
}

export interface PackagingBatchDeps { ask?: AskAi; make?: MakeImage; shape?: Shape; now?: Date }

const jobs = new Map<string, PackagingBatchJob>();

/** The current or most recent packaging batch for a writing, or null. */
export function packagingBatch(id: string): PackagingBatchJob | null {
  return jobs.get(id) ?? null;
}

/** Which image AIs to make thumbnails with: ChatGPT, Gemini, both (the default), or none (the text only). */
export function parseImageAis(value: unknown): ImageAi[] {
  if (value === undefined) return ['codex', 'gemini'];
  if (!Array.isArray(value)) throw new Error('Choose ChatGPT, Gemini, both or neither.');
  return [...new Set(value.filter((v): v is ImageAi => v === 'codex' || v === 'gemini'))];
}

/** How many options to ask for: 1 to 5, three by default (like the top 3 pairs for a video). */
export function parseCount(value: unknown): number {
  if (value === undefined) return 3;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error('Ask for 1 to 5 options.');
  return n;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Starts the batch in the background. \`photo\`: an expressions-library photo of John's face for the thumbnails, or none.
 * \`finished\` settles when every draft is done.
 */
export function startPackagingBatch(id: string, input: { textAi?: unknown; imageAis?: unknown; count?: unknown; photo?: unknown }, deps: PackagingBatchDeps = {}): { job: PackagingBatchJob; finished: Promise<void> } {
  if (jobs.get(id)?.state === 'asking' || jobs.get(id)?.state === 'making') throw new Error('Packaging is already being generated for this writing.');
  const textAi = parseAi(input.textAi);
  const imageAis = parseImageAis(input.imageAis);
  const count = parseCount(input.count);
  const photo = typeof input.photo === 'string' ? input.photo : '';
  const ask = deps.ask ?? askAi;
  const make = deps.make ?? makeImage;
  const shape = deps.shape ?? shapeThumbnail;
  const now = deps.now ?? new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const job: PackagingBatchJob = { id, textAi, imageAis, count, state: 'asking', drafts: [] };
  jobs.set(id, job);

  const finished = (async () => {
    const { options } = await askForOptions(id, textAi, count, ask, !!photo && imageAis.length > 0);
    job.state = 'making';
    for (const [index, option] of options.entries()) {
      // Each draft is made now, one after another, so the numbers are in order; the thumbnails are then made together.
      const makers: (ImageAi | null)[] = imageAis.length ? imageAis : [null];
      const started = makers.map((ai) => {
        const note = `Packaging option ${index + 1} of ${options.length} by ${AI_NAMES[textAi]} from the draft on ${day}.${ai ? ` Thumbnail requested from ${AI_NAMES[ai]}.` : ''}`;
        const saved = saveOptionDraft(id, option, note);
        const entry: PackagingBatchDraft = { draft: saved.name, option: index + 1, title: option.fields.Title, ai, state: ai ? 'making' : 'done' };
        job.drafts.push(entry);
        return { ai, entry };
      });
      await Promise.all(started.map(async ({ ai, entry }) => {
        if (!ai) return;
        try {
          const { job: imageJob, finished: thumbnailDone } = startWritingImage(id, ai, photo, make, {
            draft: entry.draft,
            request: (title, text, hasPhoto, out) => packagingImageRequest(option.fields, text, hasPhoto, out),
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
