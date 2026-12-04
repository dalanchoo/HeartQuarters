import { Router } from 'express';
import { parseAi } from '../ai.js';
import { chooseBriefPick, parseBriefPlan, startBrief, startPicks } from '../brief.js';
import { readRelatedProjects, setRelatedProject } from '../related-projects.js';
import { ScriptConflict } from '../script.js';
import { sandboxHeaders } from '../security.js';
import { packagingBatch, startDraftsFromPicks } from '../substack-batch.js';
import { readWritingBrief, substackSubject } from '../substack-brief.js';
import { draftPair, readWritingDiscussion, sendWritingDiscussion, writingDiscussionImage } from '../substack-discussion.js';
import { changeDraftImage, makeDraftThumbnail } from '../substack-draft-image.js';
import { writingImages } from '../substack-image.js';
import { compareWithSubstack, copyDownFromSubstack, readDraftLink, saveDraftLink, saveNote } from '../substack-live.js';
import { generateSubstackPackaging } from '../substack-packaging.js';
import { choosePackagePhoto, packagePhotos, readWritingRanking, startWritingRanking } from '../substack-photo-ranking.js';
import { parseMode, parseOffset, thumbnailSources, useVideoThumbnail } from '../substack-thumbnail.js';
import { createWriting, listWriting, newWritingPackagingVersion, readWriting, readWritingDraft, saveSubmissionStatus, saveSubstackLink, saveWritingDraft } from '../writing.js';
import { copyClip, relatedPieces, saveStill } from '../writing-media.js';
import { handle } from './handle.js';

export function writingRouter(): Router {
  const router = Router();

  router.get('/api/related-projects', handle((req, res) => {
    res.json(readRelatedProjects(req.query.from, String(req.query.id ?? '')));
  }));

  router.post('/api/related-projects', handle((req, res) => {
    res.json({ ok: true, ...setRelatedProject(req.body?.projectId, req.body?.writingId, req.body?.linked) });
  }));

  router.get('/api/writing', handle((_req, res) => {
    res.json(listWriting());
  }));

  router.get('/api/writing/piece', handle((req, res) => {
    res.json(readWriting(String(req.query.id ?? '')));
  }));

  router.post('/api/writing/create', handle((req, res) => {
    res.status(201).json(createWriting(req.body?.section, req.body?.title, req.body?.eventDate));
  }));

  router.post('/api/writing/link', handle((req, res) => {
    res.json(saveSubstackLink(String(req.body?.id ?? ''), String(req.body?.url ?? '')));
  }));

  router.post('/api/writing/packaging/new-version', handle((req, res) => {
    res.status(201).json(newWritingPackagingVersion(String(req.body?.id ?? ''), req.body?.source ? String(req.body.source) : undefined));
  }));

  // An AI reads the draft and the answer becomes the writing's next packaging version. It can take a minute or two.
  router.post('/api/writing/packaging/generate', handle(async (req, res) => {
    res.status(201).json(await generateSubstackPackaging(String(req.body?.id ?? ''), req.body?.ai));
  }));

  // A related video's newest thumbnail, cropped to Substack's 1200 x 630 into one of the writing's versions.
  router.get('/api/writing/video-thumbnails', handle((req, res) => {
    res.json(thumbnailSources(String(req.query.id ?? '')));
  }));

  router.post('/api/writing/packaging/use-video-thumbnail', handle(async (req, res) => {
    res.json(await useVideoThumbnail(String(req.body?.id ?? ''), String(req.body?.version ?? ''), String(req.body?.cover ?? ''), req.body?.expected, parseMode(req.body?.mode), parseOffset(req.body?.offset), req.body?.blur !== false));
  }));

  // ?id=: a writing's brief like a video's: what it would be made from, the job, Brief.md, the top 3 and the choice.
  router.get('/api/writing/brief', handle((req, res) => {
    const id = String(req.query.id ?? '');
    res.json({ ...readWritingBrief(id), photos: packagePhotos(id) });
  }));

  // ?id=&index=: the saved photo ranking for one of the top 3 packages, and whether an AI is ranking now. See substack-photo-ranking.ts.
  router.get('/api/writing/brief/ranking', handle((req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(readWritingRanking(String(req.query.id ?? ''), Number(req.query.index)));
  }));

  // { id, index, ai }: the AI ranks the photos of John that fit package `index`, in the background.
  router.post('/api/writing/brief/rank-photos', handle((req, res) => {
    res.json(startWritingRanking(String(req.body?.id ?? ''), req.body?.index, undefined, parseAi(req.body?.ai ?? 'claude')).job);
  }));

  // { id, index, photo }: John picks a photo of himself (an expressions-library path) for package `index`.
  router.post('/api/writing/brief/photo', handle((req, res) => {
    res.json(choosePackagePhoto(String(req.body?.id ?? ''), req.body?.index, req.body?.photo));
  }));

  // { id, notes, plan }: the plan's first AI writes the packaging brief from the post, the others review it, then its picker picks the top 3 packages, in the background. (No vidIQ: a writing has none.)
  router.post('/api/writing/brief/start', async (req, res) => {
    try {
      const plan = parseBriefPlan(req.body?.plan);
      const { job } = await startBrief(substackSubject(String(req.body?.id ?? ''), req.body?.section), String(req.body?.notes ?? ''), undefined, req.body?.images, { ...plan, steps: plan.steps.map((s) => ({ ...s, vidiq: false })) });
      res.json(job);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  // { id, notes, picker }: only the last step, the picker AI choosing the top 3 packages again, on the brief that's already there.
  router.post('/api/writing/brief/picks', async (req, res) => {
    try {
      const { job } = await startPicks(substackSubject(String(req.body?.id ?? ''), req.body?.section), String(req.body?.notes ?? ''), undefined, req.body?.images, parseAi(req.body?.picker ?? 'claude'));
      res.json(job);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  // { id, index }: John chose one of the top 3 packages (saved as Choice.json).
  router.post('/api/writing/brief/choose', handle((req, res) => {
    res.json(chooseBriefPick(substackSubject(String(req.body?.id ?? '')), req.body?.index));
  }));

  // ?id=&version=: a version's fields and the live post's (read from Substack's public page, nothing is sent). Copy-down puts live values into the version.
  router.get('/api/writing/substack-live', (req, res) => {
    compareWithSubstack(String(req.query.id ?? ''), String(req.query.version ?? ''), undefined, req.query.live !== '0').then((r) => res.json(r), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
  });
  router.get('/api/writing/draft-link', handle((req, res) => {
    res.json({ url: readDraftLink(String(req.query.id ?? '')) });
  }));

  router.post('/api/writing/draft-link', handle((req, res) => {
    res.json({ url: saveDraftLink(String(req.body?.id ?? ''), req.body?.url) });
  }));

  router.post('/api/writing/substack-live/note', handle((req, res) => {
    res.json({ note: saveNote(String(req.body?.id ?? ''), String(req.body?.version ?? ''), req.body?.note) });
  }));

  router.post('/api/writing/substack-live/copy-down', (req, res) => {
    copyDownFromSubstack(String(req.body?.id ?? ''), String(req.body?.version ?? ''), req.body?.labels).then((r) => res.json(r), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
  });
  // A writing's related videos' longforms and shorts, to look at their assets; Save Still and Copy Clip put a PNG or a clip in the writing's Media folder.
  router.get('/api/writing/related-pieces', handle((req, res) => { res.json(relatedPieces(String(req.query.id ?? ''))); }));
  router.post('/api/writing/still', (req, res) => {
    saveStill(String(req.body?.id ?? ''), req.body?.file, req.body?.seconds).then((r) => res.json(r), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
  });
  router.post('/api/writing/clip', handle((req, res) => { res.json(copyClip(String(req.body?.id ?? ''), req.body?.file)); }));

  // ?id=: the images made for a writing (Make Image), each conversation with its images and any running job.
  router.get('/api/writing/images', handle((req, res) => {
    const id = String(req.query.id ?? '');
    res.json(writingImages(id).map((c) => ({ ...c, pair: draftPair(id, c.conversation) })));
  }));

  // ?id=&conversation=: the discussion with an AI about one image conversation of a writing.
  router.get('/api/writing/discussion', handle((req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(readWritingDiscussion(String(req.query.id ?? ''), String(req.query.conversation ?? '')));
  }));

  // { id, conversation, ai, message, pasted }: John's message to Claude, ChatGPT or Gemini about that image conversation.
  router.post('/api/writing/discussion', handle((req, res) => {
    res.json(sendWritingDiscussion(String(req.body?.id ?? ''), String(req.body?.conversation ?? ''), req.body?.ai, req.body?.message, req.body?.pasted).job);
  }));

  // ?id=&conversation=&name=: an image John pasted into such a discussion.
  router.get('/api/writing/discussion/image', handle((req, res) => {
    sandboxHeaders(res);
    res.sendFile(writingDiscussionImage(String(req.query.id ?? ''), String(req.query.conversation ?? ''), req.query.name));
  }));

  // { id, imageAis, photo }: Make Drafts from the writing's top 3 packages: each package and each chosen image AI ("codex",
  // "gemini", both or neither) is a packaging draft (D01...) with its text and thumbnail, saved in the background.
  router.post('/api/writing/packaging/make-drafts', handle((req, res) => {
    res.json(startDraftsFromPicks(String(req.body?.id ?? ''), { imageAis: req.body?.imageAis, photo: req.body?.photo, section: req.body?.section, rankAi: req.body?.rankAi, packages: req.body?.packages }).job);
  }));

  // ?id=: the current or most recent Generate Packaging batch for this writing, or null.
  router.get('/api/writing/packaging/batch', handle((req, res) => {
    res.json(packagingBatch(String(req.query.id ?? '')));
  }));

  // { id, draft, ai, photo }: make a thumbnail for a packaging draft that has none (ChatGPT "codex" or Gemini), from the title, thumbnail text and idea in its Substack.md.
  router.post('/api/writing/packaging/draft-thumbnail', handle((req, res) => {
    res.json(makeDraftThumbnail(String(req.body?.id ?? ''), String(req.body?.draft ?? ''), req.body?.ai, req.body?.photo).job);
  }));

  // { id, conversation, text, pasted }: a change request to the conversation that made a draft's thumbnail; its new image replaces the draft's thumbnail.
  router.post('/api/writing/images/change', handle((req, res) => {
    res.json(changeDraftImage(String(req.body?.id ?? ''), String(req.body?.conversation ?? ''), req.body?.text, undefined, { pasted: req.body?.pasted }).job);
  }));

  router.post('/api/writing/submission/status', handle((req, res) => {
    res.json(saveSubmissionStatus(String(req.body?.id ?? ''), String(req.body?.path ?? ''), req.body?.status));
  }));

  router.get('/api/writing/draft', handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await readWritingDraft(String(req.query.path ?? '')));
  }));

  router.post('/api/writing/draft', (req, res) => {
    saveWritingDraft(String(req.body?.path ?? ''), req.body?.html, req.body?.revision).then(
      (result) => res.json(result),
      (e: unknown) => res.status(e instanceof ScriptConflict ? 409 : 400).json({ error: e instanceof Error ? e.message : String(e) }),
    );
  });

  return router;
}
