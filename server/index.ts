// The HeartQuarters engine: a small web server on this PC only (127.0.0.1).
// The screens (web/) talk to it through the /api routes below.
import express, { type Request, type Response } from 'express';
import { shouldOpenBrowser } from './browser-session.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { appDir, config, parseRoot, safeResolve } from './config.js';
import { pieceAssets } from './piece-assets.js';
import { videoPreview } from './video-preview.js';
import { listProjects, readProject } from './projects.js';
import { deleteFolder, manageInfo, renameFolder, openInCapCut } from './manage.js';
import { createSeries, createVideoFolder, draftsForVideo, listDrafts, parseKind, suggestPrefix } from './create.js';
import { getJob, listTools, runTool } from './tools.js';
import { savePackagingText, saveVersionNotes } from './metadata.js';
import { copyPackagingVersion, createFirstPackagingVersion, recordYoutubeStudioEdit, trashPackagingVersion } from './packaging-version.js';
import { detectYoutubeStudioCuts } from './cut-detect.js';
import { decodeThumbnail, copyVersionThumbnail, savePackagingThumbnail } from './thumbnail-files.js';
import { relatedWritingCount } from './related-projects.js';
import { slowRequestLogger, watchEngineStalls } from './slow-watch.js';
import { migrateShotReferences } from './shot-reference.js';
import { migrateReferenceFiles } from './expression-references.js';
import { thumbnail } from './thumbs.js';
import { clearDiscussion, discussionImage, readDiscussion, sendDiscussionMessage } from './thumbnail-discussion.js';
import { cleanupPlan, runCleanup } from './cleanup.js';
import { cleanupDone, cleanupStatus } from './cleanup-status.js';
import { listSkills, setSkillLink, targetFolder } from './skills.js';
import { aiOverview, chooseAiModel, parseAi } from './ai.js';
import { aiSignIns, openSignIn } from './ai-signin.js';
import { getRun, parseShortsJob, sendNote, startShortsProposal, stopRun } from './claude.js';
import { briefSource, briefSourceText, chooseBriefPhoto, chooseBriefPick, getBrief, parseBriefPlan, startBrief, startPicks } from './brief.js';
import { changeThumbnail, chooseDraftExpression, draftExpressionPair, parseImageAi, pasteDraftThumbnail, startThumbnail, thumbJobs } from './thumbnails.js';
import { batchThumbJob, choosePairExpression, pairExpressions, parseBatchAis, startBatchThumbnails, thumbnailPair } from './thumbnail-batch.js';
import { startThumbnailReview, thumbnailReviews } from './thumbnail-feedback.js';
import { useDraft } from './use-draft.js';
import {
  hasRetention,
  keepOldPlan,
  makeShort,
  parseShortsStrategy,
  proposeShorts,
  readTranscript,
  regenerateShort,
  retireRetention,
  savePlan,
  saveRetention,
  shortsOverview,
  clearPiece,
  generatePiece,
  notePiece,
  noteWithFiles,
  pieceState,
  pieceRun,
  stopPiece,
} from './shorts.js';
import { guard, sandboxHeaders } from './security.js';
import { uploadsFor } from './youtube.js';
import { videoOverview } from './video-overview.js';
import { syncLinkFiles } from './link-sync.js';
import { startRecutBrief } from './recut-brief.js';
import { readScript, saveScript, ScriptConflict } from './script.js';
import { checkAiWriting } from './ai-writing.js';
import { ensureExportsFolder } from './exports-folder.js';
import { editLists } from './edit-lists.js';
import { pairShot, rankingJob, readMadeFor, readRanking, readSavedRanking, startRanking } from './photo-ranking.js';
import { expressionsRouter } from './routes/expressions.js';
import { handle } from './routes/handle.js';
import { writingRouter } from './routes/writing.js';
import { youtubeRouter } from './routes/youtube.js';

export const app = express();
app.use(slowRequestLogger()); // prints a line in this window when a request takes over a second
if (!process.env.VITEST) watchEngineStalls();
app.use(guard); // see security.ts: blocks other websites
app.use('/api/shorts/retention', express.json({ limit: '40mb' })); // a pasted screenshot
app.use('/api/packaging/import-thumbnail', express.json({ limit: '3mb' }));
app.use('/api/expressions/inbox/import', express.json({ limit: '24mb' }));
app.use('/api/thumbs/change', express.json({ limit: '80mb' })); // up to 4 pasted reference images
app.use('/api/thumbs/paste', express.json({ limit: '20mb' })); // a pasted thumbnail image
app.use('/api/writing/images/change', express.json({ limit: '80mb' })); // the same, for a writing's image
app.use(['/api/thumbs/discussion', '/api/writing/discussion'], express.json({ limit: '80mb' })); // up to 4 pasted images in a Discuss message
app.use(['/api/brief/start', '/api/brief/picks', '/api/writing/brief/start', '/api/writing/brief/picks'], express.json({ limit: '120mb' })); // screenshots pasted into the brief's boxes
app.use('/api/script', express.json({ limit: '10mb' })); // long scripts or pasted rich text
app.use('/api/writing/draft', express.json({ limit: '60mb' })); // a draft with pictures in it
app.use('/api/chat/send', express.json({ limit: '50mb' })); // unlimited pasted text in full-screen Chat
app.use(express.json());

app.use(youtubeRouter());

// ---- Projects -------------------------------------------------------------

app.get('/api/projects', handle((_req, res) => {
  res.json(listProjects());
}));
app.get('/api/piece-assets', handle((req, res) => { res.json(pieceAssets(String(req.query.piece ?? ''))); }));
app.get('/api/video-overview', handle((_req, res) => { res.json(videoOverview()); }));
app.get('/api/script', (req, res) => {
  res.set('Cache-Control', 'no-store');
  readScript(String(req.query.piece ?? '')).then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.post('/api/script', (req, res) => {
  saveScript(String(req.body?.piece ?? ''), {
    html: req.body?.html !== undefined ? String(req.body.html) : undefined,
    text: req.body?.text !== undefined ? String(req.body.text) : undefined,
  }, req.body?.revision).then((result) => res.json(result), (e: unknown) => res.status(e instanceof ScriptConflict ? 409 : 400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.post('/api/ai-writing-check', (req, res) => {
  checkAiWriting(req.body?.text, req.body?.label, req.body?.ai).then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.post('/api/packaging/trash-version', handle((req, res) => { res.json(trashPackagingVersion(String(req.body?.piece ?? ''), String(req.body?.source ?? ''), packagingRoot(req.body?.root))); }));
app.post('/api/packaging/copy-thumbnail', handle((req, res) => { res.json(copyVersionThumbnail(String(req.body?.piece ?? ''), String(req.body?.source ?? ''), String(req.body?.target ?? ''), req.body?.expected, req.body?.sourceExpected, packagingRoot(req.body?.root))); }));
app.post('/api/packaging/import-thumbnail', handle((req, res) => { res.json(savePackagingThumbnail(String(req.body?.piece ?? ''), String(req.body?.version ?? ''), decodeThumbnail(req.body?.data), packagingRoot(req.body?.root))); }));

// ?id= is a relative path, e.g. "005 - Ayahuasca/005B - Night One".
app.get('/api/project', handle((req, res) => {
  const project = readProject(String(req.query.id ?? ''));
  res.json({ ...project, relatedWritingCount: relatedWritingCount(project) });
}));

// ---- New folders (copies a template; see create.ts) -------------------------

// ?kind=top|part|short|standalone&parent=<id> -> { prefix: "023 - " }
// For a short, also lists the CapCut drafts it could copy (the video's own first).
app.get('/api/create/suggest', handle((req, res) => {
  const kind = parseKind(req.query.kind);
  const parent = String(req.query.parent ?? '');
  const prefix = suggestPrefix(kind, parent);
  if (kind !== 'short') return void res.json({ prefix });
  const all = listDrafts();
  const mine = draftsForVideo(parent, all);
  res.json({ prefix, videoDrafts: mine, otherDrafts: all.filter((d) => !mine.includes(d)) });
}));

// Async: copying a big CapCut draft can take a while.
app.post('/api/create', async (req, res) => {
  try {
    const { kind, parent, name, copyDraft } = req.body ?? {};
    res.json(await createVideoFolder(parseKind(kind), String(parent ?? ''), String(name ?? ''), String(copyDraft ?? '')));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// A new series with its first part: { name: "023 - Test", partName: "023A - Part 1" }
app.post('/api/create/series', async (req, res) => {
  try {
    res.json(await createSeries(String(req.body?.name ?? ''), String(req.body?.partName ?? '')));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// ---- Rename and delete (see manage.ts; delete moves to the trash folder) ---

app.get('/api/manage/info', handle((req, res) => {
  res.json(manageInfo(String(req.query.path ?? '')));
}));

app.post('/api/manage/rename', handle((req, res) => {
  res.json(renameFolder(String(req.body?.path ?? ''), String(req.body?.newName ?? ''), req.body?.drafts));
}));

app.post('/api/manage/delete', handle((req, res) => {
  res.json(deleteFolder(String(req.body?.path ?? ''), req.body?.drafts));
}));

// ---- Files ----------------------------------------------------------------

// Sends any file inside the allowed folders (images, videos, text).
// Videos support seeking because Express handles "Range" requests.
app.get('/api/file', handle((req, res) => {
  const full = safeResolve(parseRoot(req.query.root), String(req.query.path ?? ''));
  sandboxHeaders(res);
  res.sendFile(full, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'File not found.' });
  });
}));

app.get('/api/text', handle((req, res) => {
  const full = safeResolve(parseRoot(req.query.root), String(req.query.path ?? ''));
  if (fs.statSync(full).size > 2_000_000) throw new Error('File too large to show as text.');
  sandboxHeaders(res);
  res.type('text/plain; charset=utf-8').send(fs.readFileSync(full, 'utf8'));
}));

// Opens a folder in File Explorer (for a file, opens its folder with that file selected).
app.post('/api/open', handle((req, res) => {
  const full = safeResolve(parseRoot(req.body?.root), String(req.body?.path ?? ''));
  const args = fs.statSync(full).isDirectory() ? [full] : ['/select,', full];
  spawn('explorer.exe', args, { detached: true, stdio: 'ignore' }).unref();
  res.json({ ok: true });
}));

// { piece }: opens a longform's or short's Exports folder in File Explorer, making it (empty) first if needed.
app.post('/api/open-exports', handle((req, res) => {
  const full = ensureExportsFolder(req.body?.piece);
  spawn('explorer.exe', [full], { detached: true, stdio: 'ignore' }).unref();
  res.json({ ok: true, path: full });
}));

// Small JPEG preview of an image (made once, then cached in data/thumbs).
app.get('/api/thumb', (req, res) => {
  try {
    const full = safeResolve(parseRoot(req.query.root), String(req.query.path ?? ''));
    const width = Math.min(1600, Math.max(120, Number(req.query.w) || 360));
    thumbnail(full, width).then(
      (thumb) => res.set('Cache-Control', req.query.root === 'expressions' ? 'no-cache' : 'max-age=86400').sendFile(thumb),
      (e) => res.status(500).json({ error: e instanceof Error ? e.message : String(e) }),
    );
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// A browser-friendly MP4 copy of a video the browser can't play (made once with FFmpeg, then cached in data/video-previews).
// Asking for it makes it first, which can take a while for a long video; it supports seeking like /api/file.
app.get('/api/video-preview', (req, res) => {
  try {
    const full = safeResolve(parseRoot(req.query.root), String(req.query.path ?? ''));
    videoPreview(full).then(
      (file) => { sandboxHeaders(res); res.sendFile(file); },
      (e) => res.status(500).json({ error: e instanceof Error ? e.message : String(e) }),
    );
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.use(expressionsRouter());
app.use(writingRouter());

// ---- Guides ---------------------------------------------------------------

app.get('/api/guides', handle((_req, res) => {
  res.json(
    config.guides.map((g) => ({ ...g, found: fs.existsSync(safeResolve(g.root, g.path)) })),
  );
}));

// ---- Skills (which AI gets which skill; see skills.ts) ----------------------

app.get('/api/skills', handle((_req, res) => {
  res.json(listSkills());
}));

// { skill: "HMF_Skills/longform-edit", target: "claude", on: true } -> { state: "on" }
app.post('/api/skills/link', handle((req, res) => {
  const state = setSkillLink(String(req.body?.skill ?? ''), String(req.body?.target ?? ''), req.body?.on === true);
  res.json({ state });
}));

// { target: "claude" }: opens that AI's skills folder (only folders listed in config.json).
app.post('/api/skills/open', handle((req, res) => {
  const folder = targetFolder(String(req.body?.target ?? ''));
  spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore' }).unref();
  res.json({ ok: true });
}));

// ---- CapCut ------------------------------------------------------------------

// { draft }: starts CapCut. It can't open that project by itself, so the page copies the name.
app.post('/api/capcut/open', handle((req, res) => {
  res.json({ name: openInCapCut(req.body?.draft) });
}));

// ---- The AIs: which model each uses, and their sign-ins (see ai.ts) --------

app.get('/api/ai', handle((_req, res) => {
  res.json(aiOverview());
}));

// { id: "claude" | "codex" | "gemini", model: string }: the model that AI uses ("" for its own default).
app.post('/api/ai', handle((req, res) => {
  chooseAiModel(req.body?.id, req.body?.model);
  res.json(aiOverview());
}));

// Whether Claude, ChatGPT and Gemini are signed in (asks their programs; free). See ai-signin.ts.
app.get('/api/ai/sign-ins', (_req, res) => {
  aiSignIns().then((r) => res.json(r), (e) => res.status(500).json({ error: e instanceof Error ? e.message : String(e) }));
});

// { id }: opens that AI's sign-in in its own window.
app.post('/api/ai/sign-in', handle((req, res) => {
  res.json(openSignIn(req.body?.id));
}));

// ---- Packaging files (see metadata.ts) --------------------------------------

// Packaging lives in Video Projects, or in Writing for a Substack writing ({ root: 'writing' }).
function packagingRoot(value: unknown): 'projects' | 'writing' {
  return value === 'writing' ? 'writing' : 'projects';
}

// { path, text, was, root? }: saves the file only if it still says "was".
app.post('/api/packaging/save', handle((req, res) => {
  savePackagingText(String(req.body?.path ?? ''), req.body?.text, req.body?.was, packagingRoot(req.body?.root));
  res.json({ ok: true });
}));
// { version, text, was }: saves a version's Notes.md, making it if needed.
app.post('/api/packaging/notes', handle((req, res) => {
  saveVersionNotes(String(req.body?.version ?? ''), req.body?.text, req.body?.was, packagingRoot(req.body?.root));
  res.json({ ok: true });
}));
app.post('/api/packaging/first-version', handle((req, res) => { res.json(createFirstPackagingVersion(String(req.body?.piece ?? ''))); }));
app.post('/api/packaging/copy-version', (req, res) => {
  copyPackagingVersion(String(req.body?.piece ?? ''), String(req.body?.source ?? '')).then(
    (result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
  );
});
app.post('/api/packaging/detect-youtube-cut', (req, res) => {
  detectYoutubeStudioCuts(String(req.body?.piece ?? ''), typeof req.body?.sourceExport === 'string' ? req.body.sourceExport : undefined).then(
    (result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
  );
});
app.post('/api/packaging/youtube-cut', (req, res) => {
  recordYoutubeStudioEdit({
    piece: String(req.body?.piece ?? ''),
    source: String(req.body?.source ?? ''),
    sourceExport: String(req.body?.sourceExport ?? ''),
    sourceDurationSeconds: Number(req.body?.sourceDurationSeconds),
    removed: Array.isArray(req.body?.removed) ? req.body.removed : [],
    replaceRemoved: Boolean(req.body?.replaceRemoved),
    liveCaptionsSrt: typeof req.body?.liveCaptionsSrt === 'string' ? req.body.liveCaptionsSrt : undefined,
    trimmedOn: typeof req.body?.trimmedOn === 'string' ? req.body.trimmedOn : undefined,
    note: typeof req.body?.note === 'string' ? req.body.note : undefined,
  }).then(
    (result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
  );
});

// ---- Shorts plan (see shorts.ts) -------------------------------------------

app.get('/api/shorts', handle((req, res) => {
  res.json(shortsOverview(String(req.query.video ?? '')));
}));

app.get('/api/shorts/transcript', handle((req, res) => {
  res.json(readTranscript(String(req.query.video ?? '')));
}));

app.post('/api/shorts/propose', async (req, res) => {
  try {
    const video = String(req.body?.video ?? '');
    const strategy = parseShortsStrategy(req.body?.strategy);
    res.json(await proposeShorts(video, parseAi(req.body?.ai), strategy));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/shorts/recut-brief', async (req, res) => {
  try {
    res.json(await startRecutBrief(String(req.body?.video ?? ''), req.body?.plan));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// { video, job: "shorts", "shorts-recut", or "short-S07", text, ai, files }: files are names from /api/chat/upload (pasted screenshots).
app.post('/api/shorts/note', handle((req, res) => {
  const { forAi, said } = noteWithFiles(req.body?.text, req.body?.files);
  res.json(sendNote(String(req.body?.video ?? ''), forAi, parseShortsJob(req.body?.job), parseAi(req.body?.ai), said));
}));

app.post('/api/shorts/stop', handle((req, res) => {
  res.json(stopRun(String(req.body?.video ?? ''), parseShortsJob(req.body?.job ?? 'shorts')));
}));

app.post('/api/shorts/plan', handle((req, res) => {
  res.json(savePlan(String(req.body?.video ?? ''), req.body?.shorts, req.body?.rejected, parseShortsStrategy(req.body?.strategy)));
}));

app.post('/api/shorts/retention', handle((req, res) => {
  saveRetention(String(req.body?.video ?? ''), req.body?.png);
  res.json({ ok: true });
}));

app.post('/api/shorts/retention/remove', handle((req, res) => {
  retireRetention(String(req.body?.video ?? ''));
  res.json({ ok: true });
}));

// Copying the CapCut project can take minutes, so this one waits without holding up the rest of the app.
app.post('/api/shorts/make', async (req, res) => {
  try {
    const { video, id, draft, ai, strategy } = req.body ?? {};
    res.json(await makeShort(String(video ?? ''), String(id ?? ''), String(draft ?? ''), parseAi(ai), parseShortsStrategy(strategy)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// ---- A piece's AI box: the longform's or a short's conversation (see shorts.ts) ------
// ?video=&piece= ("Longform", or a short's folder name)
app.get('/api/piece-ai', handle((req, res) => {
  res.json(pieceRun(String(req.query.video ?? ''), String(req.query.piece ?? '')));
}));

// { video, piece, text, ai, files }: a note (files: names from /api/chat/upload, e.g. pasted screenshots), which starts a conversation if the piece has none.
app.post('/api/piece-ai/note', handle((req, res) => {
  res.json(notePiece(String(req.body?.video ?? ''), String(req.body?.piece ?? ''), req.body?.text, parseAi(req.body?.ai), req.body?.files));
}));

// ?video=: what the longform-edit skill suggests John adds, the B-roll wish list and the music brief (edit-lists.ts).
app.get('/api/piece-ai/edit-lists', handle((req, res) => {
  res.json(editLists(String(req.query.video ?? '')));
}));

// ?video=&piece=: whether the card's button says Generate or Regenerate, and whether it can be used.
app.get('/api/piece-ai/state', handle((req, res) => {
  res.json(pieceState(String(req.query.video ?? ''), String(req.query.piece ?? '')));
}));

// { video, piece, regenerate, ai }: copying a CapCut project can take minutes, so this waits without holding up the rest.
app.post('/api/piece-ai/generate', async (req, res) => {
  try {
    res.json(await generatePiece(String(req.body?.video ?? ''), String(req.body?.piece ?? ''), req.body?.regenerate, parseAi(req.body?.ai)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// { video, piece }: forgets that card's conversation.
app.post('/api/piece-ai/clear', handle((req, res) => {
  clearPiece(String(req.body?.video ?? ''), String(req.body?.piece ?? ''));
  res.json({ ok: true });
}));

app.post('/api/piece-ai/stop', handle((req, res) => {
  res.json(stopPiece(String(req.body?.video ?? ''), String(req.body?.piece ?? '')));
}));

// ?piece=: what the brief would be made from, and the brief being written, if any.
app.get('/api/brief', handle((req, res) => {
  const piece = String(req.query.piece ?? '');
  res.json({ source: briefSource(piece), job: getBrief(piece) });
}));

// ?piece=: the brief's transcript (or script) as text, for the vidIQ and Ask Studio question before the video is on
// YouTube. Reads only.
app.get('/api/brief/source-text', async (req, res) => {
  try {
    res.json(await briefSourceText(String(req.query.piece ?? '')));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// { piece, notes, plan }: the plan's first AI writes the brief, the others review it, then its picker picks the top 3,
// in the background.
app.post('/api/brief/start', async (req, res) => {
  try {
    const { job } = await startBrief(String(req.body?.piece ?? ''), String(req.body?.notes ?? ''), undefined, req.body?.images, parseBriefPlan(req.body?.plan));
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// { piece, image, version, thumbnail, title }: Use Thumbnail / Use Title / Use Both: a draft image into that version.
app.post('/api/packaging/use-draft', async (req, res) => {
  try {
    const b = req.body ?? {};
    res.json(await useDraft(String(b.piece ?? ''), String(b.image ?? ''), String(b.version ?? ''), { thumbnail: b.thumbnail === true, title: b.title === true }));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// ?piece=: the thumbnails being made for this video, and how each went.
app.get('/api/thumbs', handle((req, res) => {
  res.json(thumbJobs(String(req.query.piece ?? '')));
}));

// Feedback reviews an existing image and its generated packaging without changing either.
// ?piece=&image=&conversation=: the Discuss conversation about a thumbnail draft, and whether an AI is replying.
app.get('/api/thumbs/discussion', handle((req, res) => {
  res.json(readDiscussion(String(req.query.piece ?? ''), String(req.query.image ?? ''), String(req.query.conversation ?? '')));
}));

// { piece, image, conversation, ai, message }: John's message in Discuss; the AI's reply arrives in the background.
app.post('/api/thumbs/discussion', handle((req, res) => {
  res.json(sendDiscussionMessage(String(req.body?.piece ?? ''), String(req.body?.image ?? ''), req.body?.ai, req.body?.message, undefined, req.body?.pasted, String(req.body?.conversation ?? '')).job);
}));

// ?piece=&image=&conversation=&name=: an image John pasted into a Discuss message.
app.get('/api/thumbs/discussion/image', handle((req, res) => {
  sandboxHeaders(res);
  res.sendFile(discussionImage(String(req.query.piece ?? ''), String(req.query.image ?? ''), req.query.name, String(req.query.conversation ?? '')));
}));

// { piece, image, conversation }: Start Over, forgetting that draft's discussion.
app.post('/api/thumbs/discussion/clear', handle((req, res) => {
  clearDiscussion(String(req.body?.piece ?? ''), String(req.body?.image ?? ''), String(req.body?.conversation ?? ''));
  res.json({ ok: true });
}));

app.get('/api/thumbs/reviews', handle((req, res) => {
  res.json(thumbnailReviews(String(req.query.piece ?? ''), String(req.query.image ?? '')));
}));
app.post('/api/thumbs/reviews', handle((req, res) => {
  res.json(startThumbnailReview(String(req.body?.piece ?? ''), String(req.body?.image ?? ''), req.body?.ai, req.body?.question ?? '').job);
}));

// { piece, ai }: Make Thumbnail with ChatGPT ("codex") or Gemini, from the chosen pair and photo, in the background.
app.post('/api/thumbs/make', handle((req, res) => {
  res.json(startThumbnail(String(req.body?.piece ?? ''), req.body?.ai).job);
}));

// ?piece=: current or most recent Make All 6 Drafts batch job for this video.
app.get('/api/thumbs/batch', handle((req, res) => {
  res.json(batchThumbJob(String(req.query.piece ?? '')));
}));

app.get('/api/thumbs/pair-expressions', handle((req, res) => {
  res.json(pairExpressions(String(req.query.piece ?? '')));
}));
app.post('/api/thumbs/pair-expression', handle((req, res) => {
  res.json(choosePairExpression(String(req.body?.piece ?? ''), req.body?.index, req.body?.photo));
}));
app.post('/api/thumbs/draft-expression', handle((req, res) => {
  res.json(chooseDraftExpression(String(req.body?.piece ?? ''), String(req.body?.conversation ?? ''), req.body?.photo));
}));

// { piece, ai, ais }: rank photos for all top 3 pairs (with `ai`) and generate drafts for the selected `ais` (ChatGPT, Gemini, or both).
app.post('/api/thumbs/make-all', handle((req, res) => {
  res.json(startBatchThumbnails(String(req.body?.piece ?? ''), parseAi(req.body?.ai ?? 'claude'), undefined, parseBatchAis(req.body?.ais), req.body?.only).job);
}));

// { piece, conversation, text, pasted, drafts, photo, ai }: a change request, with any reference images (pasted, or drafts of this video), to the conversation that made that draft.
app.post('/api/thumbs/change', handle((req, res) => {
  res.json(changeThumbnail(String(req.body?.piece ?? ''), String(req.body?.conversation ?? ''), req.body?.text, undefined, { pasted: req.body?.pasted, drafts: req.body?.drafts, photo: req.body?.photo, ai: req.body?.ai }).job);
}));
app.post('/api/thumbs/paste', handle((req, res) => {
  res.json(pasteDraftThumbnail(String(req.body?.piece ?? ''), String(req.body?.conversation ?? ''), req.body?.data));
}));

// { piece, index }: John chose one of the top 3 pairs (saved as Drafts\Choice.json).
app.post('/api/brief/choose', handle((req, res) => {
  res.json(chooseBriefPick(String(req.body?.piece ?? ''), req.body?.index));
}));

// { piece, photo }: the expressions-library photo for the chosen pair.
app.post('/api/brief/photo', handle((req, res) => {
  res.json(chooseBriefPhoto(String(req.body?.piece ?? ''), req.body?.photo));
}));

// ?piece=: Clean Up's list for a finished longform or Short (reads the CapCut projects; changes nothing). See cleanup.ts.
app.get('/api/cleanup', handle((req, res) => {
  res.json(cleanupPlan(String(req.query.piece ?? '')));
}));

// { piece, token }: carries out the list John approved; everything goes to HeartQuarters Trash.
app.post('/api/cleanup', handle((req, res) => {
  const piece = String(req.body?.piece ?? '');
  const done = runCleanup(piece, req.body?.token);
  cleanupDone(piece);
  res.json(done);
}));

// Which pieces Clean Up has something for (the Videos page's badges). Answers at once; checks again in the background.
app.get('/api/cleanup/status', handle((_req, res) => {
  res.json(cleanupStatus());
}));

function expressionRankingPair(piece: string, target: { index?: unknown; conversation?: unknown }) {
  if (typeof target.conversation === 'string') return draftExpressionPair(piece, target.conversation);
  if (target.index !== undefined) return thumbnailPair(piece, Number(target.index));
  return undefined;
}

// The saved ranking for a top pair, a draft's original pair, or the legacy chosen pair.
app.get('/api/brief/ranking', handle((req, res) => {
  const piece = String(req.query.piece ?? '');
  const pick = expressionRankingPair(piece, req.query);
  res.json({ ranking: pick ? readSavedRanking(piece, pick) : pick === undefined ? readRanking(piece) : null, job: rankingJob(piece), madeFor: pick === null ? [] : readMadeFor(piece, pick) });
}));

// { piece }: the Shot List look for the chosen pair's expression (added if the brief didn't), to generate a picture of it.
app.post('/api/brief/pair-shot', handle((req, res) => {
  const piece = String(req.body?.piece ?? '');
  res.json(pairShot(piece, expressionRankingPair(piece, req.body ?? {}) ?? undefined));
}));

// { piece }: the chosen AI looks at the pair's category photos and those generated for this video, and ranks the best five.
app.post('/api/brief/rank-photos', handle((req, res) => {
  const piece = String(req.body?.piece ?? '');
  const pick = expressionRankingPair(piece, req.body ?? {});
  if (pick === null) throw new Error('This draft has no saved pair to rank.');
  res.json(startRanking(piece, undefined, parseAi(req.body?.ai ?? 'claude'), pick).job);
}));

// { piece, notes, picker }: only the last step, the picker AI choosing the top 3 pairs, on the brief that's already there.
app.post('/api/brief/picks', async (req, res) => {
  try {
    const { job } = await startPicks(String(req.body?.piece ?? ''), String(req.body?.notes ?? ''), undefined, req.body?.images, parseAi(req.body?.picker ?? 'claude'));
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Moves the old short to the trash, then makes it again: the same wait as above.
app.post('/api/shorts/regenerate', async (req, res) => {
  try {
    const { video, id, draft, ai, strategy } = req.body ?? {};
    res.json(await regenerateShort(String(video ?? ''), String(id ?? ''), String(draft ?? ''), parseAi(ai), parseShortsStrategy(strategy)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// ---- Tools ----------------------------------------------------------------

app.get('/api/tools', handle((_req, res) => {
  res.json(listTools());
}));

app.post('/api/tools/:id/run', handle((req, res) => {
  res.json(runTool(String(req.params.id)));
}));

app.get('/api/jobs/:id', handle((req, res) => {
  const job = getJob(String(req.params.id));
  if (!job) throw new Error('No such job.');
  res.json(job);
}));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Unknown API route.' });
});

app.use('/api', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
  const message = status === 413 ? 'That upload is too large.' : err instanceof Error ? err.message : String(err);
  res.status(status).json({ error: message });
});

// ---- Screens (built by `npm run build`) -----------------------------------

// The screens are rebuilt in the background while the app runs (npm start),
// so look for them on each request rather than once at startup.
const webDir = path.join(appDir, 'dist', 'web');
app.use(express.static(webDir));
app.use((_req, res) => {
  res.sendFile(path.join(webDir, 'index.html'), (err) => {
    if (err && !res.headersSent) res.status(503).send('The screens are still building. Refresh in a moment.');
  });
});

// HQ_PORT lets a second copy run alongside (e.g. for testing).
const port = Number(process.env.HQ_PORT) || config.port;
const url = `http://127.0.0.1:${port}`;
if (!process.env.VITEST) {
  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`HeartQuarters is running at ${url}`);
    console.log('Close this window (or press Ctrl+C) to stop it.');
    try { const n = migrateShotReferences(); if (n) console.log(`Shot reference pictures: copied ${n} files to Drive.`); } catch (e) { console.log(`Shot reference pictures not moved this time: ${e instanceof Error ? e.message : String(e)}`); }
    try { const n = migrateReferenceFiles(); if (n) console.log(`Reference photo lists: copied ${n} to Drive.`); } catch (e) { console.log(`Reference photo lists not moved this time: ${e instanceof Error ? e.message : String(e)}`); }
    try {
      const { written, restored } = syncLinkFiles();
      if (written || restored) console.log(`YouTube links: saved ${written} to Drive, restored ${restored} from Drive.`);
    } catch (e) { console.log(`YouTube links not checked this time: ${e instanceof Error ? e.message : String(e)}`); }
    if (shouldOpenBrowser(process.argv.includes('--open'), path.join(appDir, 'data'), process.env.HQ_BROWSER_SESSION, process.ppid)) {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    }
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use — is HeartQuarters already running?` : `Server error: ${err.message}`);
    process.exit(1);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
