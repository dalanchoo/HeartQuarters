// Make Thumbnail: ChatGPT (through Codex) or Gemini (through Antigravity) makes a thumbnail from the pair and photo
// John chose (Packaging\Drafts\Choice.json), following the thumbnails-and-titles skill. Each go is one AI
// conversation, saved as its own folder in Drafts ("ChatGPT 01", "Gemini 01"...): its images in order (01.png,
// 02.png...), what was asked (Requests.md), and the conversation's id (Conversation.json), so John's change requests
// ("make the text bigger") go to the same conversation, which still has the photo and the earlier image.
// The AI makes the image in a work folder of the app's own; HeartQuarters copies it into Drafts. Nothing is overwritten.
import fs from 'node:fs';
import path from 'node:path';
import { AI_NAMES } from './ai.js';
import { config, safeResolve } from './config.js';
import { checkedLibraryReference, resolveExpressionPhoto } from './expression-photo-path.js';
import { CHOICE_FILE, DRAFTS_FOLDER, readChoice, type BriefChoice, type BriefPick } from './projects.js';
import { appendDiscussionMessages } from './thumbnail-discussion.js';
import { archiveDraftRound } from './packaging-version.js';
import { appendText, makeFolder, readText, writable, writeFile } from './safe-files.js';
import { CONVERSATION_FILE, REFERENCES_FOLDER, REQUESTS_FILE, decodeReference, imageJob, imageJobs, newestImage, nextConversationName, nextImageName, parseImageAi, runJob, saveReferences, workFolder, makeImage, type ChangeRefs, type ImageAi, type ImageJob, type MakeImage } from './image-ai.js';
import { applyRoundPackaging, roundNumber, roundPackagingIn, thumbnailIdea, type RoundPackaging } from './round-packaging.js';

// The image engine lives in image-ai.ts; these names are re-exported because other features still import them from here.
export { decodeReference, fallbackGeneratedImage, geminiImageArgs, lastReply, makeImage, newestImage, nextConversationName, noImageError, parseImageAi, saveReferences, sessionFrom } from './image-ai.js';
export type { ChangeRefs, ImageAi, ImageAnswer, MakeImage } from './image-ai.js';

/** A Make Thumbnail job: an image job whose conversation folder is relative to the Video Projects folder. */
export type ThumbJob = ImageJob;

/** Conversation.json: which AI, its conversation id, the photo, and the pair it was made for (drafts made before the pair was saved here have none). */
export interface ConversationInfo {
  ai: ImageAi;
  session: string;
  photo: string;
  nextPhoto?: string;
  roundPhotos?: Record<string, string>;
  pick?: BriefChoice['pick'];
  /** Changes from the original pick, keyed by generated image number. */
  roundPackaging?: Record<string, RoundPackaging>;
}

/** A draft's Conversation.json, or null if it has none (made by hand) or it can't be read. */
export function readConversation(folder: string): ConversationInfo | null {
  try {
    const info = JSON.parse(readText(path.join(folder, CONVERSATION_FILE))) as ConversationInfo;
    return info.ai === 'codex' || info.ai === 'gemini' ? info : null;
  } catch {
    return null;
  }
}


function rel(full: string): string {
  return path.relative(config.videoProjectsDir, full).split(path.sep).join('/');
}

function draftsFolder(piece: string): string {
  if (!piece) throw new Error('No video given.');
  const dir = safeResolve('projects', piece);
  if (!fs.existsSync(path.join(dir, 'Packaging'))) throw new Error(`"${piece}" has no Packaging folder.`);
  return path.join(dir, 'Packaging', DRAFTS_FOLDER);
}

function draftFolder(piece: string, conversation: string): string {
  const folder = safeResolve('projects', conversation);
  if (path.dirname(folder).toLowerCase() !== draftsFolder(piece).toLowerCase()) throw new Error("That isn't one of this video's drafts.");
  return folder;
}

export function draftExpressionPair(piece: string, conversation: string) {
  return readConversation(draftFolder(piece, conversation))?.pick ?? null;
}

export function chooseDraftExpression(piece: string, conversation: string, value: unknown) {
  const folder = draftFolder(piece, conversation);
  if (imageJob(rel(folder))?.state === 'working') throw new Error('Wait for this round to finish.');
  const info = readConversation(folder);
  if (!info) throw new Error('Choose a generated draft.');
  const photo = value === null ? null : checkedLibraryReference(value).name;
  info.nextPhoto = photo && photo !== info.photo ? photo : undefined;
  writeFile(path.join(folder, CONVERSATION_FILE), JSON.stringify(info, null, 2) + '\n');
  return { photo: info.nextPhoto ?? null };
}

/** A Short's cover is portrait; everything else is a 16:9 longform thumbnail. */
export function isShort(piece: string): boolean {
  return /(^|\/)Shorts\//i.test(piece) || /^999 - Shorts\//i.test(piece);
}

function skillFile(name: string): string {
  return path.join(config.skillsDir, 'HMF_Skills', name, 'SKILL.md');
}

// ---- What the AI is asked ---------------------------------------------------------------------------------

export function firstRequest(choice: BriefChoice, short: boolean, out: string): string {
  const p = choice.pick;
  return [
    'Make a YouTube thumbnail for the Heart Mind Fusion channel. Use your built-in image generation tool to make the image (not code).',
    `First read the skill "${skillFile('thumbnails-and-titles')}": follow its hard rules, "How John's thumbnails look" and "John's face".`,
    'THE IDENTITY REFERENCE: the attached photo is the creator, John. Keep his exact face: grey hair, goatee, face shape, skin texture, age. ' +
      "Don't beautify, smooth or make him younger. Keep his expression from the photo and place him in the chosen composition.",
    [
      'THE BRIEF:',
      `- The video's title: "${p.title}"`,
      `- Thumbnail text, exactly: ${p.thumbnailText.toUpperCase()}${p.accent ? ` (accent colour on ${p.accent.toUpperCase()}; the other words white)` : ''}.`,
      `- Expression: ${p.expression}`,
      `- Composition, background, and supporting visual: ${p.background}`,
      '- The supporting visual must show what the title and thumbnail words refer to, as the brief describes it. Do not swap in another scene or add anything that makes a claim the brief does not.',
      '- Follow the concept for the placement and scale of John, the words, and the supporting visual. Make the visual recognizable at phone size. If the brief leaves it unspecified, choose one prop, setting, or symbol that helps tell this specific story.',
      `- Why it should work: ${p.why}`,
      short
        ? '- Layout: portrait. Keep all text out of the top tenth (the Shorts feed crops it off) and the bottom fifth, and away from the right edge, where the app\'s buttons are.'
        : "- Keep John looking at the camera or into the frame. Keep the bottom-right corner clear of anything important, where YouTube shows the video's length.",
      '- Keep the expression and every word readable at phone size.',
    ].join('\n'),
    `FORMAT: ${short ? '9:16 portrait' : '16:9'}, as large as your tool can make it, PNG. Don't enlarge it with code; HeartQuarters does that later.`,
    `Save the image in the current folder as ${out} and reply with its full path.`,
  ].join('\n\n');
}

export function changeRequest(text: string, out: string, refs: string[] = [], newPhoto?: string, current: BriefPick | null = null): string {
  return [
    `Change request from John for the thumbnail you made last in this conversation: ${text.trim()}`,
    ...(current ? [`The current pairing is Title: ${current.title} / Thumbnail Text: ${current.thumbnailText}. Current Thumbnail Idea: ${thumbnailIdea(current)}`] : []),
    ...(newPhoto
      ? [
          `John chose a new photo of himself for it (attached, and saved at: ${newPhoto}). From now on it is THE IDENTITY REFERENCE: ` +
            "take his face and expression from this photo, keeping his exact likeness (grey hair, goatee, face shape, skin texture, age; don't beautify, smooth or make him younger). Keep the text, layout and background unless he asks otherwise.",
        ]
      : []),
    ...(refs.length
      ? [
          `John added ${refs.length === 1 ? 'a reference image' : `${refs.length} reference images`} to show what he means (attached, and saved at: ${refs.join('; ')}). ` +
            "Use it only as a reference for what he describes, such as how an object looks; it doesn't replace his face or the thumbnail's text.",
        ]
      : []),
    newPhoto
      ? 'Keep everything else the same unless he asks otherwise. Use your image tool to make the image (not code).'
      : "Keep everything else the same, especially his face and likeness, unless he asks otherwise. Use your image tool to edit the image (not code).",
    `Save the result at the size the tool makes, without enlarging it with code, in the current folder as ${out}, and reply with its full path.`,
    'After the path, report any changes using these exact line labels, with one plain-text value per line: Final Title:, Final Thumbnail Text:, Final Thumbnail Idea:. Report only title wording John explicitly requested or approved. When the on-image wording changes, report its exact final words (leave the value empty if he removed all text). When the image changes, give an updated standalone Thumbnail Idea describing the final composition, expression, supporting visual and typography as applicable. Leave unchanged or unresolved fields out. Only report the approved result, with no alternatives.',
  ].join('\n\n');
}


/** The thumbnails being made, or made since the engine started, for one piece. */
export function thumbJobs(piece: string): ThumbJob[] {
  const prefix = rel(draftsFolder(piece)) + '/';
  return imageJobs(prefix);
}

/** Make Thumbnail: a new conversation with `ai`, for any pair and expressions-library photo. */
export function startThumbnailFor(piece: string, pick: BriefChoice['pick'], photoPath: string, ai: unknown, make: MakeImage = makeImage): { job: ThumbJob; finished: Promise<void> } {
  if (ai !== 'codex' && ai !== 'gemini') throw new Error('Choose ChatGPT or Gemini to make the thumbnail.');
  if (!photoPath) throw new Error('Pick a photo for the pair first.');
  const drafts = draftsFolder(piece);
  const photo = resolveExpressionPhoto(photoPath);
  if (!fs.existsSync(photo)) throw new Error(`The photo ${photoPath} isn't in the expressions library any more.`);
  const name = nextConversationName(drafts, ai);
  const folder = makeFolder(path.join(drafts, name)); // made now, so a second click gets the next number
  const choice: BriefChoice = { pick, index: 0, photo: photoPath };
  const prompt = firstRequest(choice, isShort(piece), '01.png');
  writeFile(
    path.join(folder, REQUESTS_FILE),
    `# ${name}\n\nPair: ${pick.thumbnailText} / ${pick.title}\n\nPhoto: ${photoPath}\n\n## 01\n\n${prompt}\n`,
  );
  // Save the pair & AI up front so even if image generation fails, the card still shows the title, text and chat.
  writeFile(path.join(folder, CONVERSATION_FILE), JSON.stringify({ ai, session: '', photo: photoPath, pick } satisfies ConversationInfo, null, 2) + '\n');
  appendDiscussionMessages(piece, folder, [{ from: 'john', text: prompt }]);
  return runJob(rel(folder), ai, async () => {
    const work = workFolder(name);
    try {
      const answer = await make(ai, prompt, work, '01.png', { photo });
      const copied = writable(path.join(folder, '01.png'));
      fs.copyFileSync(answer.image, copied, fs.constants.COPYFILE_EXCL);
      const info: ConversationInfo = { ai, session: answer.session, photo: photoPath, pick, roundPhotos: { '01': photoPath } };
      writeFile(path.join(folder, CONVERSATION_FILE), JSON.stringify(info, null, 2) + '\n');
      appendDiscussionMessages(piece, folder, [{ from: ai, text: answer.reply?.trim() || 'Generated round 01.' }]);
      archiveDraftRound(piece, copied, pick, `Draft ${name}, round 01, by ${AI_NAMES[ai]}.`);
    } catch (e) {
      appendDiscussionMessages(piece, folder, [{ from: ai, text: e instanceof Error ? e.message : String(e) }]);
      throw e;
    } finally {
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore busy temp cleanup */ }
    }
  });
}

/** Make Thumbnail: a new conversation with `ai`, from the chosen pair and photo. */
export function startThumbnail(piece: string, ai: unknown, make: MakeImage = makeImage): { job: ThumbJob; finished: Promise<void> } {
  if (ai !== 'codex' && ai !== 'gemini') throw new Error('Choose ChatGPT or Gemini to make the thumbnail.');
  const drafts = draftsFolder(piece);
  const choice = readChoice(path.join(drafts, CHOICE_FILE));
  if (!choice) throw new Error('Choose one of the top 3 pairs first.');
  if (!choice.photo) throw new Error('Pick a photo for the pair first.');
  return startThumbnailFor(piece, choice.pick, choice.photo, ai, make);
}

/** A change request: the same conversation edits its last image, saved as the next number. */
export function changeThumbnail(piece: string, conversation: string, text: unknown, make: MakeImage = makeImage, refs: ChangeRefs = {}): { job: ThumbJob; finished: Promise<void> } {
  const request = String(text ?? '').trim();
  if (!request) throw new Error('Say what to change.');
  const folder = draftFolder(piece, conversation);
  const drafts = path.dirname(folder);
  const running = imageJob(rel(folder));
  if (running?.state === 'working') throw new Error(`${AI_NAMES[running.ai]} is still working on this one.`);
  const info = readConversation(folder);
  if (!info) throw new Error("This draft wasn't made by Make Thumbnail, so there's no conversation to continue. Make a new one.");
  const targetAi: ImageAi = refs.ai === undefined ? info.ai : parseImageAi(refs.ai);
  const switchingAi = targetAi !== info.ai;
  if (!switchingAi && !info.session) throw new Error('The AI gave no conversation to continue. Make a new one.');
  // The photo of John chosen now, when he asked for it to be sent: it becomes the conversation's photo.
  let newPhoto = info.nextPhoto ? checkedLibraryReference(info.nextPhoto) : null;
  if (!newPhoto && refs.photo === true) {
    const chosen = readChoice(path.join(drafts, CHOICE_FILE))?.photo;
    if (!chosen) throw new Error('No photo is chosen for the pair. Pick one first.');
    const full = resolveExpressionPhoto(chosen);
    if (!fs.existsSync(full)) throw new Error(`The photo ${chosen} isn't in the expressions library any more.`);
    newPhoto = { name: chosen, full };
  }
  const out = nextImageName(folder);
  const number = roundNumber(out)!;
  const previous = info.roundPackaging?.[String(Number(number) - 1).padStart(2, '0')];
  const approved = roundPackagingIn(request);
  const saved = saveReferences(drafts, folder, number, refs);
  const previousImage = switchingAi ? newestImage(folder, 0, 1) : null;
  const runRefs = previousImage ? [previousImage, ...saved] : saved;
  const switchPhoto = switchingAi && !newPhoto && info.photo ? resolveExpressionPhoto(info.photo) : null;
  const runPhoto = newPhoto?.full ?? (switchPhoto && fs.existsSync(switchPhoto) ? switchPhoto : undefined);
  const prompt = changeRequest(request, out, runRefs, newPhoto?.full, applyRoundPackaging(info.pick ?? null, previous));
  appendDiscussionMessages(piece, folder, [{ from: 'john', text: request }]);
  return runJob(rel(folder), targetAi, async () => {
    const work = workFolder(path.basename(folder));
    try {
      const answer = await make(targetAi, prompt, work, out, switchingAi
        ? { refs: runRefs, ...(runPhoto ? { photo: runPhoto } : {}) }
        : { session: info.session, refs: saved, ...(newPhoto ? { photo: newPhoto.full } : {}) });
      const changes = { ...previous, ...roundPackagingIn(answer.reply ?? ''), ...approved };
      const pick = applyRoundPackaging(info.pick ?? null, changes);
      const copied = writable(path.join(folder, out));
      fs.copyFileSync(answer.image, copied, fs.constants.COPYFILE_EXCL);
      const refNote = saved.length ? `\n\nReference images: ${saved.map((f) => `${REFERENCES_FOLDER}/${path.basename(f)}`).join(', ')}` : '';
      const photoNote = newPhoto ? `\n\nNew photo: ${newPhoto.name}` : '';
      appendText(path.join(folder, REQUESTS_FILE), `\n## ${number} (change request from John)\n\n${request}${photoNote}${refNote}\n`);
      const photo = newPhoto?.name ?? info.photo;
      writeFile(path.join(folder, CONVERSATION_FILE), JSON.stringify({
        ...info,
        ai: targetAi,
        session: switchingAi ? answer.session : info.session,
        photo,
        nextPhoto: undefined,
        roundPhotos: { ...info.roundPhotos, [number]: photo },
        roundPackaging: Object.keys(changes).length ? { ...info.roundPackaging, [number]: changes } : info.roundPackaging,
      }, null, 2) + '\n');
      appendDiscussionMessages(piece, folder, [{ from: targetAi, text: answer.reply?.trim() || `Generated round ${number}.` }]);
      archiveDraftRound(piece, copied, pick, `Draft ${path.basename(folder)}, round ${number}, by ${AI_NAMES[targetAi]}.`);
    } catch (e) {
      appendDiscussionMessages(piece, folder, [{ from: targetAi, text: e instanceof Error ? e.message : String(e) }]);
      throw e;
    } finally {
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* ignore busy temp cleanup */ }
    }
  });
}

/** Saves an image John pasted (e.g. from the Gemini desktop app) as the next round in this draft conversation. */
export function pasteDraftThumbnail(piece: string, conversation: string, data: unknown): { file: string; round: string } {
  const drafts = draftsFolder(piece);
  const folder = safeResolve('projects', conversation);
  if (path.dirname(folder).toLowerCase() !== drafts.toLowerCase()) throw new Error("That isn't one of this video's drafts.");
  const running = imageJob(rel(folder));
  if (running?.state === 'working') throw new Error(`${AI_NAMES[running.ai]} is still working on this one.`);
  const raw = String(data ?? '').replace(/^data:image\/[^;]+;base64,/, '');
  const { ext, data: bytes } = decodeReference(raw);
  const out = nextImageName(folder).replace(/\.png$/i, `.${ext.replace(/^\./, '')}`);
  const number = roundNumber(out)!;
  const saved = path.join(folder, out);
  writeFile(saved, bytes);
  const info = readConversation(folder);
  appendText(path.join(folder, REQUESTS_FILE), `\n## ${number} (pasted by John)\n\nPasted from clipboard.\n`);
  appendDiscussionMessages(piece, folder, [{ from: 'john', text: `Pasted round ${number}.` }]);
  archiveDraftRound(piece, saved, info?.pick ?? null, `Draft ${path.basename(folder)}, round ${number}, pasted by John.`);
  return { file: rel(saved), round: number };
}
