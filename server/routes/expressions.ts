import { spawn } from 'node:child_process';
import express, { Router } from 'express';
import { isAiId } from '../ai.js';
import { askAi } from '../brief.js';
import {
  attachLinkToChat,
  attachVideoPartToChat,
  chatFilePath,
  clearChat,
  createChat,
  createFolder,
  deleteChat,
  deleteFolder as deleteChatFolder,
  listChats,
  listVideoParts,
  moveChat,
  readChat,
  renameChat,
  renameFolder as renameChatFolder,
  sendChatMessage,
  uploadChatFile,
} from '../chat.js';
import { safeResolve } from '../config.js';
import { confirmExpressionFolder } from '../confirm-expression-folder.js';
import { addExpressionTag, confirmExpressionTag, disconfirmExpressionTag, removeExpressionTag } from '../confirm-expression-tag.js';
import { assessmentJob, parseAssessmentAis, startAssessment } from '../expression-assessment.js';
import { approveExpression, assignExpressionCategory, candidateFile, expressionJobs, previewExpressionPrompt, rejectExpression, startExpressionGeneration } from '../expression-generation.js';
import { copyInboxPhotoForPhotopea, copyThumbnailToInbox, ensureExpressionInbox, importInboxPhoto, trashInboxPhoto } from '../expression-inbox.js';
import { applyExpressionChange, previewExpressionChange } from '../expression-manage.js';
import { setExpressionRating } from '../expression-rating.js';
import { readExpressionReferences, readLikenessReferences, saveExpressionReferences, saveLikenessReferences } from '../expression-references.js';
import { deleteShot, readShotList, setShotDone } from '../expression-shot-list.js';
import { addShotsMerging, mergeDuplicateShots, mergeWorkFolder } from '../expression-shot-merge.js';
import { fillInShotTags } from '../expression-shot-tags.js';
import { ensureGeneratedVideosDir, generatedVideoFile, listGeneratedVideos, renameGeneratedVideo, saveGeneratedVideo, trashGeneratedVideo } from '../expression-videos.js';
import { expressionCategories, expressionIndex, inboxExpressionPhotos } from '../expressions.js';
import { markExpressionAi } from '../mark-expression-ai.js';
import { sandboxHeaders } from '../security.js';
import { deleteShotPicture, moveShotReferenceToInbox, removeShotReference, shotReferenceFile, shotReferences, startShotReference } from '../shot-reference.js';
import { parseImageAi } from '../thumbnails.js';
import { addAttachment, addIdea, addReference, attachmentFile, deleteAttachment, deleteIdea, deleteReference, fetchPageTitle, ideaVideos, moveIdea, moveReference, readIdeas, updateAttachment, updateIdea, updateReference } from '../video-ideas.js';
import { handle } from './handle.js';

export function expressionsRouter(): Router {
  const router = Router();

  router.get('/api/expressions', handle((_req, res) => {
    res.json(expressionIndex());
  }));
  router.get('/api/expressions/categories', handle((_req, res) => { res.json(expressionCategories()); }));
  router.get('/api/expressions/inbox', handle((_req, res) => { res.json(inboxExpressionPhotos()); }));
  router.post('/api/expressions/inbox/open', handle((_req, res) => { ensureExpressionInbox(); res.json({ ok: true }); }));
  router.post('/api/expressions/inbox/import', handle((req, res) => { res.json(importInboxPhoto(req.body?.name, req.body?.data, req.body?.ai)); }));
  router.post('/api/expressions/inbox/photopea-copy', handle((req, res) => {
    const result = copyInboxPhotoForPhotopea(String(req.body?.photo ?? ''));
    const full = safeResolve('expressions', result.path);
    spawn('explorer.exe', ['/select,', full], { detached: true, stdio: 'ignore' }).unref();
    res.json(result);
  }));
  router.post('/api/expressions/inbox/copy-thumbnail', handle((req, res) => { res.json(copyThumbnailToInbox(String(req.body?.piece ?? ''), String(req.body?.image ?? ''))); }));
  router.post('/api/expressions/inbox/trash', handle((req, res) => { res.json(trashInboxPhoto(String(req.body?.photo ?? ''))); }));
  router.get('/api/ideas', handle((_req, res) => { res.json(readIdeas()); }));
  router.get('/api/ideas/videos', handle((_req, res) => { res.json(ideaVideos()); }));
  router.post('/api/ideas/add', handle((req, res) => { res.json(addIdea(req.body?.title, req.body?.notes ?? '')); }));
  router.post('/api/ideas/update', handle((req, res) => { res.json(updateIdea(req.body?.id, { title: req.body?.title, notes: req.body?.notes, status: req.body?.status, section: req.body?.section, format: req.body?.format, category: req.body?.category })); }));
  router.post('/api/ideas/move', handle((req, res) => { res.json(moveIdea(req.body?.id, req.body?.step, req.body?.targetId)); }));
  router.post('/api/ideas/delete', handle((req, res) => { res.json(deleteIdea(req.body?.id)); }));
  router.post('/api/ideas/reference/add', handle(async (req, res) => {
    const body = req.body ?? {};
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    let note = typeof body.note === 'string' ? body.note : '';
    if (!note.trim() && /^https?:\/\//i.test(url)) note = await fetchPageTitle(url);
    res.json(addReference(body.id, { ...body, note }));
  }));
  router.post('/api/ideas/reference/update', handle((req, res) => { res.json(updateReference(req.body?.id, req.body?.referenceId, req.body ?? {})); }));
  router.post('/api/ideas/reference/move', handle((req, res) => { res.json(moveReference(req.body?.id, req.body?.referenceId, req.body?.step)); }));
  router.post('/api/ideas/reference/delete', handle((req, res) => { res.json(deleteReference(req.body?.id, req.body?.referenceId)); }));
  router.get('/api/ideas/attachment', handle((req, res) => { sandboxHeaders(res); res.sendFile(attachmentFile(req.query.id, req.query.attachmentId)); }));
  router.post('/api/ideas/attachment/upload', express.raw({ type: 'application/octet-stream', limit: '50mb' }), handle((req, res) => {
    res.json(addAttachment(req.query.id, req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.query.note ?? ''));
  }));
  router.post('/api/ideas/attachment/update', handle((req, res) => { res.json(updateAttachment(req.body?.id, req.body?.attachmentId, req.body ?? {})); }));
  router.post('/api/ideas/attachment/delete', handle((req, res) => { res.json(deleteAttachment(req.body?.id, req.body?.attachmentId)); }));
  router.get('/api/chat/list', handle((_req, res) => { res.json(listChats()); }));
  router.get('/api/chat', handle((req, res) => { res.json(readChat(req.query.id)); }));
  router.post('/api/chat/new', handle((req, res) => { res.json(createChat(req.body?.folderId, req.body?.title, req.body?.folderName, req.body?.ideaId, req.body?.fresh === true)); }));
  router.post('/api/chat/rename', handle((req, res) => { res.json(renameChat(req.body?.id, req.body?.title)); }));
  router.post('/api/chat/move', handle((req, res) => { res.json(moveChat(req.body?.id, req.body?.folderId)); }));
  router.post('/api/chat/delete', handle((req, res) => { res.json(deleteChat(req.body?.id)); }));
  router.post('/api/chat/folder/add', handle((req, res) => { res.json(createFolder(req.body?.name)); }));
  router.post('/api/chat/folder/rename', handle((req, res) => { res.json(renameChatFolder(req.body?.id, req.body?.name)); }));
  router.post('/api/chat/folder/delete', handle((req, res) => { res.json(deleteChatFolder(req.body?.id)); }));
  router.get('/api/chat/file', handle((req, res) => { sandboxHeaders(res); res.sendFile(chatFilePath(req.query.name)); }));
  router.post('/api/chat/upload', express.raw({ type: 'application/octet-stream', limit: '100mb' }), handle((req, res) => {
    res.json(uploadChatFile(req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)));
  }));
  router.post('/api/chat/attach-link', (req, res) => {
    attachLinkToChat(req.body?.url, req.body?.note).then(
      (result) => res.json(result),
      (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
    );
  });
  router.get('/api/chat/video-parts', handle((req, res) => { res.json(listVideoParts(req.query.url)); }));
  router.post('/api/chat/attach-part', handle((req, res) => { res.json(attachVideoPartToChat(req.body?.relPath)); }));
  router.post('/api/chat/send', (req, res) => {
    sendChatMessage(req.body?.id, req.body?.ai, req.body?.message, req.body?.files, undefined, req.body?.browse === true).then(
      (result) => res.json(result),
      (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
    );
  });
  router.post('/api/chat/clear', handle((req, res) => { res.json(clearChat(req.body?.id)); }));
  router.get('/api/expressions/shot-list', handle((_req, res) => { res.json(readShotList()); }));
  // { piece, shots, ai }: adds a video's suggestions; the AI merges looks the list already has (expression-shot-merge.ts).
  router.post('/api/expressions/shot-list/add', (req, res) => {
    const ai = req.body?.ai;
    const run = isAiId(ai) ? addShotsMerging(String(req.body?.piece ?? ''), req.body?.shots, (prompt) => askAi(ai, prompt, mergeWorkFolder())) : Promise.reject(new Error('Choose an AI.'));
    run.then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
  });
  // { ai }: Merge Duplicates over the whole list, after saving a copy of it.
  router.post('/api/expressions/shot-list/merge', (req, res) => {
    const ai = req.body?.ai;
    const run = isAiId(ai) ? mergeDuplicateShots((prompt) => askAi(ai, prompt, mergeWorkFolder())) : Promise.reject(new Error('Choose an AI.'));
    run.then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
  });
  router.post('/api/expressions/shot-list/fill-tags', (req, res) => {
    const ai = req.body?.ai;
    const run = isAiId(ai) ? fillInShotTags((prompt) => askAi(ai, prompt, mergeWorkFolder())) : Promise.reject(new Error('Choose an AI.'));
    run.then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
  });
  router.post('/api/expressions/shot-list/status', handle((req, res) => { res.json(setShotDone(req.body?.id, req.body?.done)); }));
  router.post('/api/expressions/shot-list/delete', handle((req, res) => {
    const shot = readShotList().find(s => s.id === req.body?.id);
    const shots = deleteShot(req.body?.id);
    removeShotReference(String(req.body?.id), shot?.title || shot?.description); // its pictures go to Trash
    res.json(shots);
  }));
  // { id, name }: one of a look's pictures goes to Trash.
  router.post('/api/expressions/shot-list/reference/delete', handle((req, res) => { res.json(deleteShotPicture(req.body?.id, req.body?.name)); }));
  router.get('/api/expressions/shot-list/references', handle((_req, res) => { res.json(shotReferences()); }));
  // { id, ai: "codex" | "gemini" }: a reference picture for one shot, by the image AI John chose (ChatGPT if none).
  router.post('/api/expressions/shot-list/reference/start', handle((req, res) => { res.json(startShotReference(req.body?.id, undefined, parseImageAi(req.body?.ai ?? 'codex')).job); }));
  router.get('/api/expressions/shot-list/reference/image', handle((req, res) => { sandboxHeaders(res); res.sendFile(shotReferenceFile(String(req.query.id ?? ''), String(req.query.name ?? ''))); }));
  // { id, name }: the picture moves to the Expression Inbox and leaves the look.
  router.post('/api/expressions/shot-list/reference/move-to-inbox', handle((req, res) => { res.json(moveShotReferenceToInbox(req.body?.id, req.body?.name)); }));
  router.get('/api/expressions/videos', handle((_req, res) => { res.json(listGeneratedVideos()); }));
  router.post('/api/expressions/videos/open', handle((_req, res) => { res.json({ ok: true, path: ensureGeneratedVideosDir() }); }));
  router.post('/api/expressions/videos/upload', express.raw({ type: 'application/octet-stream', limit: '250mb' }), handle((req, res) => {
    res.json(saveGeneratedVideo(req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)));
  }));
  router.post('/api/expressions/videos/rename', handle((req, res) => { res.json(renameGeneratedVideo(req.body?.name, req.body?.newName)); }));
  router.post('/api/expressions/videos/trash', handle((req, res) => { res.json(trashGeneratedVideo(req.body?.name)); }));
  router.get('/api/expressions/videos/file', handle((req, res) => { sandboxHeaders(res); res.sendFile(generatedVideoFile(req.query.name)); }));
  // { photo, ais?: ["claude", ...] }: a blind assessment by the chosen AIs (all three when none are given).
  router.post('/api/expressions/assess', handle((req, res) => { res.json(startAssessment(String(req.body?.photo ?? ''), undefined, undefined, parseAssessmentAis(req.body?.ais))); }));
  router.get('/api/expressions/assessment', handle((req, res) => { res.json(assessmentJob(String(req.query.id ?? ''))); }));
  router.post('/api/expressions/rating', handle((req, res) => { setExpressionRating(String(req.body?.photo ?? ''), req.body?.rating ?? null); res.json({ ok: true }); }));
  router.post('/api/expressions/mark-ai', handle((req, res) => { markExpressionAi(String(req.body?.photo ?? '')); res.json({ ok: true }); }));
  router.post('/api/expressions/confirm-expression', handle((req, res) => { res.json(confirmExpressionFolder(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence)); }));
  router.post('/api/expressions/confirm-tag', handle((req, res) => { confirmExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence); res.json({ ok: true }); }));
  router.post('/api/expressions/disconfirm-tag', handle((req, res) => { disconfirmExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence, req.body?.confirmed, req.body?.disconfirmed); res.json({ ok: true }); }));
  router.post('/api/expressions/remove-tag', handle((req, res) => { removeExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence, req.body?.confirmed); res.json({ ok: true }); }));
  router.post('/api/expressions/add-tag', handle((req, res) => { addExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.group); res.json({ ok: true }); }));
  router.post('/api/expressions/preview-change', handle((req, res) => { res.json(previewExpressionChange(String(req.body?.photo ?? ''), req.body?.destination === null ? null : String(req.body?.destination ?? ''))); }));
  router.post('/api/expressions/apply-change', handle((req, res) => { res.json(applyExpressionChange(String(req.body?.photo ?? ''), req.body?.destination === null ? null : String(req.body?.destination ?? ''), String(req.body?.token ?? ''))); }));
  router.get('/api/expression-references', handle((_req, res) => { res.json(readExpressionReferences()); }));
  router.post('/api/expression-references', handle((req, res) => { res.json(saveExpressionReferences(req.body?.paths, req.body?.initialize === true)); }));
  router.get('/api/likeness-references', handle((_req, res) => { res.json({ paths: readLikenessReferences() }); }));
  router.post('/api/likeness-references', handle((req, res) => { res.json({ paths: saveLikenessReferences(req.body?.paths) }); }));
  router.post('/api/expression-generation/start', handle((req, res) => { res.json(startExpressionGeneration(String(req.body?.category ?? ''), req.body?.references, req.body?.options, req.body?.ai, undefined, req.body?.prompt).job); }));
  router.get('/api/expression-generation/prompt', handle((req, res) => { res.json({ prompt: previewExpressionPrompt(String(req.query.category ?? ''), { framing: String(req.query.framing ?? ''), angle: String(req.query.angle ?? ''), gaze: String(req.query.gaze ?? '') }) }); }));
  router.get('/api/expression-generation/jobs', handle((req, res) => { res.json(expressionJobs(req.query.category === undefined ? undefined : String(req.query.category))); }));
  router.get('/api/expression-generation/image', handle((req, res) => { sandboxHeaders(res); res.sendFile(candidateFile(String(req.query.id ?? ''))); }));
  router.post('/api/expression-generation/assign-category', handle((req, res) => { res.json(assignExpressionCategory(String(req.body?.id ?? ''), String(req.body?.category ?? ''))); }));
  router.post('/api/expression-generation/reject', handle((req, res) => { rejectExpression(String(req.body?.id ?? '')); res.json({ ok: true }); }));
  router.post('/api/expression-generation/approve', handle((req, res) => { res.json(approveExpression(String(req.body?.id ?? ''))); }));

  return router;
}
