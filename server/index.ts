// The HeartQuarters engine: a small web server on this PC only (127.0.0.1).
// The screens (web/) talk to it through the /api routes below.
import express, { type Request, type Response } from 'express';
import { shouldOpenBrowser } from './browser-session.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { appDir, config, parseRoot, safeResolve } from './config.js';
import { pieceAssets } from './piece-assets.js';
import { readSocialLinks, saveSocialLink } from './social-links.js';
import { videoPreview } from './video-preview.js';
import { compareWithSubstack, copyDownFromSubstack, readDraftLink, saveDraftLink, saveNote } from './substack-live.js';
import { copyClip, relatedPieces, saveStill } from './writing-media.js';
import { listProjects, readProject } from './projects.js';
import { deleteFolder, manageInfo, renameFolder, openInCapCut } from './manage.js';
import { createSeries, createVideoFolder, draftsForVideo, listDrafts, parseKind, suggestPrefix } from './create.js';
import { getJob, listTools, runTool } from './tools.js';
import { savePackagingText, saveVersionNotes } from './metadata.js';
import { copyPackagingVersion, createFirstPackagingVersion, trashPackagingVersion } from './packaging-version.js';
import { copyVersionThumbnail, decodeThumbnail, savePackagingThumbnail } from './thumbnail-files.js';
import { createWriting, listWriting, newWritingPackagingVersion, readWriting, readWritingDraft, saveSubmissionStatus, saveSubstackLink, saveWritingDraft } from './writing.js';
import { generateSubstackPackaging } from './substack-packaging.js';
import { parseMode, parseOffset, thumbnailSources, useVideoThumbnail } from './substack-thumbnail.js';
import { writingImages } from './substack-image.js';
import { changeDraftImage, makeDraftThumbnail } from './substack-draft-image.js';
import { packagingBatch, startDraftsFromPicks } from './substack-batch.js';
import { readWritingBrief, substackSubject } from './substack-brief.js';
import { choosePackagePhoto, packagePhotos, readWritingRanking, startWritingRanking } from './substack-photo-ranking.js';
import { readRelatedProjects, relatedWritingCount, setRelatedProject } from './related-projects.js';
import { assessmentJob, parseAssessmentAis, startAssessment } from './expression-assessment.js';
import { slowRequestLogger, watchEngineStalls } from './slow-watch.js';
import { expressionCategories, expressionIndex, inboxExpressionPhotos } from './expressions.js';
import { copyInboxPhotoForPhotopea, copyThumbnailToInbox, ensureExpressionInbox, importInboxPhoto, trashInboxPhoto } from './expression-inbox.js';
import { deleteShot, readShotList, setShotDone } from './expression-shot-list.js';
import { addShotsMerging, mergeDuplicateShots, mergeWorkFolder } from './expression-shot-merge.js';
import { fillInShotTags } from './expression-shot-tags.js';
import { addAttachment, addIdea, addReference, attachmentFile, deleteAttachment, deleteIdea, deleteReference, fetchPageTitle, ideaVideos, moveIdea, moveReference, readIdeas, updateAttachment, updateIdea, updateReference } from './video-ideas.js';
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
} from './chat.js';
import { deleteShotPicture, migrateShotReferences, moveShotReferenceToInbox, removeShotReference, shotReferenceFile, shotReferences, startShotReference } from './shot-reference.js';
import { ensureGeneratedVideosDir, generatedVideoFile, listGeneratedVideos, renameGeneratedVideo, saveGeneratedVideo, trashGeneratedVideo } from './expression-videos.js';
import { confirmExpressionFolder } from './confirm-expression-folder.js';
import { addExpressionTag, confirmExpressionTag, disconfirmExpressionTag, removeExpressionTag } from './confirm-expression-tag.js';
import { markExpressionAi } from './mark-expression-ai.js';
import { setExpressionRating } from './expression-rating.js';
import { applyExpressionChange, previewExpressionChange } from './expression-manage.js';
import { readExpressionReferences, readLikenessReferences, saveExpressionReferences, saveLikenessReferences } from './expression-references.js';
import { approveExpression, assignExpressionCategory, candidateFile, expressionJobs, previewExpressionPrompt, rejectExpression, startExpressionGeneration } from './expression-generation.js';
import { thumbnail } from './thumbs.js';
import { pairShot, rankingJob, readMadeFor, readRanking, readSavedRanking, startRanking } from './photo-ranking.js';
import { draftPair, readWritingDiscussion, sendWritingDiscussion, writingDiscussionImage } from './substack-discussion.js';
import { clearDiscussion, discussionImage, readDiscussion, sendDiscussionMessage } from './thumbnail-discussion.js';
import { cleanupPlan, runCleanup } from './cleanup.js';
import { cleanupDone, cleanupStatus } from './cleanup-status.js';
import { listSkills, setSkillLink, targetFolder } from './skills.js';
import { aiOverview, chooseAiModel, isAiId, parseAi } from './ai.js';
import { aiSignIns, openSignIn } from './ai-signin.js';
import { getRun, parseShortsJob, sendNote, startShortsProposal, stopRun } from './claude.js';
import { askAi, briefSource, briefSourceText, chooseBriefPhoto, chooseBriefPick, getBrief, parseBriefPlan, startBrief, startPicks } from './brief.js';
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
  readLongformUrl,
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
import { authorizationUrl, configureYoutube, disconnectYoutube, finishYoutubeAuth, youtubeStatus } from './youtube-auth.js';
import { acknowledgeUpload, checkYoutubeVideos, downloadYoutubeThumbnail, existingYoutubeSettings, linkYoutubeVideo, startUpload, syncYoutubeSettings, uploadsFor, youtubeChannel, youtubePlaylists, type UploadInput, downloadYoutubeCaptions, removeExtraCaptions } from './youtube.js';
import { subtitleFiles } from './youtube-captions.js';
import { videoOverview } from './video-overview.js';
import { youtubeQuota } from './youtube-quota.js';
import { downloadVideoAnalytics } from './analytics.js';
import { downloadChannelAnalytics } from './channel-analytics.js';
import { syncLinkFiles } from './link-sync.js';
import { migrateReferenceFiles } from './expression-references.js';
import { readChannelVideos, refreshChannelVideos } from './channel-videos.js';
import { reviewShorts } from './shorts-review.js';
import { discussShortsReport, parseGroupSize, saveStyleHistory, shortsAnalysis, startShortsAnalysis, trashShortsReport } from './shorts-analysis.js';
import { startRecutBrief } from './recut-brief.js';
import { readVideoProfile, saveVideoProfile } from './video-profile.js';
import { saveYoutubeCaptions } from './caption-save.js';
import { analyticsAnalysis, analyticsSnapshots, channelAnalysisReports, parseAnalysisPlan, startAnalyticsAnalysis, startAnalyticsSummary, trashChannelReport, videoSnapshotNames } from './analytics-analysis.js';
import { channelOverview, channelVideoDetail, fetchChannelVideoAnalytics, refreshChannelWorkspace, startChannelVideoAnalysis } from './channel-workspace.js';
import { readScript, saveScript, ScriptConflict } from './script.js';
import { checkAiWriting } from './ai-writing.js';
import { draftCommentReply } from './comment-reply-ai.js';
import { ensureExportsFolder } from './exports-folder.js';
import { checkOwnComments } from './youtube-comment.js';
import { listStoredComments, moderateComment, replyToComment, syncAllChannelComments, syncVideoComments } from './channel-comments.js';
import { gatherTopicEvidence, listTopicReports, readTopicReport, runTopicResearch, sendResearchMessage, topicCounts } from './channel-research.js';
import { outsideOverview, runYoutubeScan, saveScanSettings } from './outside-youtube.js';
import { editLists } from './edit-lists.js';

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

// YouTube sign-in and uploads. The callback is a Google browser redirect; its
// one-use state and PKCE verifier are checked before accepting the response.
app.get('/api/youtube/status', handle((_req, res) => { res.json(youtubeStatus()); }));
app.post('/api/youtube/analytics/video', (req, res) => {
  downloadVideoAnalytics(String(req.body?.piece ?? ''), String(req.body?.id ?? '')).then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/youtube/analytics/channel', (_req, res) => {
  downloadChannelAnalytics().then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.get('/api/channel/videos', handle((_req, res) => { res.json(readChannelVideos()); }));
app.get('/api/channel/shorts-review', handle((_req, res) => { const list = readChannelVideos(); res.json(list && reviewShorts(list)); }));
app.get('/api/channel/shorts-analysis', handle((_req, res) => { res.json(shortsAnalysis()); }));
app.post('/api/channel/shorts-analysis', handle((req, res) => { res.json(startShortsAnalysis(parseAnalysisPlan(req.body?.plan), undefined, parseGroupSize(req.body?.size)).job); }));
app.post('/api/channel/shorts-analysis/discuss', handle((req, res) => { res.json(discussShortsReport(req.body?.name)); }));
app.post('/api/channel/shorts-analysis/trash', handle((req, res) => { res.json(trashShortsReport(req.body?.name)); }));
app.post('/api/channel/shorts-analysis/style-history', handle((req, res) => { res.json(saveStyleHistory(req.body?.text)); }));
app.get('/api/channel/overview', handle((_req, res) => { res.json(channelOverview()); }));
app.get('/api/channel/video', (req, res) => {
  channelVideoDetail(String(req.query.id ?? '')).then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/refresh', (_req, res) => {
  refreshChannelWorkspace().then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.get('/api/channel/comments', handle((_req, res) => { res.json(listStoredComments()); }));
app.post('/api/channel/comments/sync', (req, res) => {
  const videoId = req.body?.videoId;
  const run = typeof videoId === 'string' && videoId.trim()
    ? syncVideoComments(videoId).then((file) => ({ synced: 1, disabled: file.disabled ? 1 : 0, failed: [], totalThreads: file.threads.length, syncedAt: file.syncedAt, stored: listStoredComments() }))
    : syncAllChannelComments().then((result) => ({ ...result, stored: listStoredComments() }));
  run.then((result) => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/comments/reply', (req, res) => {
  replyToComment(req.body?.videoId, req.body?.parentId, req.body?.text)
    .then((file) => res.json({ file, stored: listStoredComments() }), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/comments/draft-reply', (req, res) => {
  draftCommentReply(req.body?.videoId, req.body?.commentId, req.body?.ai, req.body?.title, req.body?.notes)
    .then((draft) => res.json(draft), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/comments/moderate', (req, res) => {
  moderateComment(req.body?.videoId, req.body?.commentId, req.body?.action)
    .then((file) => res.json({ file, stored: listStoredComments() }), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.get('/api/channel/research/topics', handle((_req, res) => { res.json(topicCounts()); }));
app.get('/api/channel/research', handle(async (req, res) => { res.json(await gatherTopicEvidence(req.query.topic)); }));
app.get('/api/channel/research/reports', handle((req, res) => { res.json(listTopicReports(req.query.topic)); }));
app.get('/api/channel/research/report', handle((req, res) => { res.json(readTopicReport(req.query.topic, req.query.reportId)); }));
app.get('/api/channel/research/outside', handle((req, res) => { res.json(outsideOverview(req.query.topic)); }));
app.post('/api/channel/research/outside/settings', handle((req, res) => { saveScanSettings(req.body?.topic, req.body?.settings); res.json(outsideOverview(req.body?.topic)); }));
app.post('/api/channel/research/outside/scan', (req, res) => {
  runYoutubeScan(req.body?.topic)
    .then(() => res.json(outsideOverview(req.body?.topic)), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/research/message', (req, res) => {
  sendResearchMessage(req.body?.topic, req.body?.reportId, req.body?.ai, req.body?.message)
    .then((research) => res.json(research), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/research/run', (req, res) => {
  runTopicResearch(req.body?.topic, req.body?.ai, req.body?.focus)
    .then((research) => res.json(research), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/video-analytics', (req, res) => {
  fetchChannelVideoAnalytics(String(req.body?.videoId ?? '')).then(({ snapshot }) => res.json({ snapshot }), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/channel/video-analysis', (req, res) => {
  startChannelVideoAnalysis(String(req.body?.videoId ?? ''), req.body?.plan).then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.post('/api/youtube/captions/save', handle((req, res) => { res.json(saveYoutubeCaptions(req.body?.piece, req.body?.text)); }));
app.get('/api/video-profile', handle((req, res) => { res.json(readVideoProfile(String(req.query.piece ?? ''))); }));
app.post('/api/video-profile', handle((req, res) => { res.json(saveVideoProfile(req.body?.piece, req.body)); }));
app.post('/api/channel/videos/refresh', (_req, res) => {
  refreshChannelVideos().then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
});
app.get('/api/youtube/analytics/snapshots', handle((req, res) => {
  const piece = String(req.query.piece ?? '');
  res.json(piece && typeof req.query.videoId === 'string' ? videoSnapshotNames(piece, req.query.videoId) : analyticsSnapshots(piece));
}));
app.get('/api/channel/reports', handle((_req, res) => { res.json(channelAnalysisReports()); }));
app.post('/api/channel/reports/trash', handle((req, res) => { res.json(trashChannelReport(req.body?.snapshot, req.body?.id)); }));
app.get('/api/youtube/analytics/analysis', handle((req, res) => { res.json(analyticsAnalysis(String(req.query.piece ?? ''), String(req.query.snapshot ?? ''), typeof req.query.id === 'string' ? req.query.id : undefined)); }));
// { piece, snapshot, reach?, plan?: { reviewers, combiner } }: the chosen AIs review independently, then one combines.
app.post('/api/youtube/analytics/analyze', handle((req, res) => { res.json(startAnalyticsAnalysis(String(req.body?.piece ?? ''), String(req.body?.snapshot ?? ''), undefined, req.body?.reach, parseAnalysisPlan(req.body?.plan)).job); }));
app.post('/api/youtube/analytics/summarize', handle((req, res) => { res.json(startAnalyticsSummary(String(req.body?.piece ?? ''), String(req.body?.snapshot ?? ''), String(req.body?.id ?? ''), undefined, parseAi(req.body?.ai ?? 'claude')).step); }));
// How much of today's YouTube quota HeartQuarters has used (it counts its own requests).
app.get('/api/youtube/quota', handle((_req, res) => { res.json(youtubeQuota()); }));
app.post('/api/youtube/configure', handle((req, res) => { configureYoutube(req.body?.clientId, req.body?.clientSecret); res.json({ ok: true }); }));
app.post('/api/youtube/disconnect', handle((_req, res) => { disconnectYoutube(); res.json({ ok: true }); }));
app.post('/api/youtube/connect', handle((req, res) => {
  const address = req.socket.localAddress;
  if (address !== '127.0.0.1') throw new Error('Connect using 127.0.0.1.');
  res.json({ url: authorizationUrl(req.socket.localPort!) });
}));
app.get('/api/youtube/callback', (req, res) => {
  finishYoutubeAuth(String(req.query.state ?? ''), String(req.query.code ?? '')).then(
    () => res.type('text/plain').send('YouTube is connected. You can close this tab and return to HeartQuarters.'),
    () => res.status(400).type('text/plain').send('YouTube sign-in was not completed. Return to HeartQuarters and try again.'),
  );
});
app.get('/api/youtube/channel', (_req, res) => { youtubeChannel().then((channel) => res.json(channel), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
// ?ids=a,b,c (up to 50): video details for the review tags, without captions.
// ?ids=a,b,…: whether the channel's own comment is posted on each video (1 unit per video).
app.get('/api/youtube/own-comments', (req, res) => { checkOwnComments(req.query.ids).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.get('/api/youtube/check-videos', (req, res) => { checkYoutubeVideos(req.query.ids).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.get('/api/youtube/playlists', (_req, res) => { youtubePlaylists().then((playlists) => res.json(playlists), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.get('/api/youtube/video-settings', (req, res) => { existingYoutubeSettings(String(req.query.piece ?? ''), String(req.query.id ?? ''), req.query.captions !== '0').then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
// ?piece=&id=: the captions on YouTube as text, only when John asks (about 250 units).
app.get('/api/youtube/captions', (req, res) => { downloadYoutubeCaptions(String(req.query.piece ?? ''), String(req.query.id ?? '')).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
// { piece, id }: deletes the other caption tracks in HeartQuarters' own track's language (the copy Studio's editor makes).
app.post('/api/youtube/captions/remove-extra', (req, res) => { removeExtraCaptions(String(req.body?.piece ?? ''), String(req.body?.id ?? '')).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.post('/api/youtube/video-settings', (req, res) => { syncYoutubeSettings(String(req.body?.piece ?? ''), String(req.body?.id ?? ''), req.body?.baseline, req.body?.desired, req.body?.before, req.body?.after, req.body?.subtitle, req.body?.cover, req.body?.version).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.post('/api/youtube/download-thumbnail', (req, res) => { downloadYoutubeThumbnail(String(req.body?.piece ?? ''), String(req.body?.id ?? ''), String(req.body?.version ?? '')).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.get('/api/youtube/uploads', handle((req, res) => { res.json(uploadsFor(String(req.query.piece ?? ''))); }));
app.post('/api/youtube/link', (req, res) => { linkYoutubeVideo(String(req.body?.piece ?? ''), req.body?.url).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
app.get('/api/youtube/subtitles', handle((req, res) => { res.json(subtitleFiles(String(req.query.piece ?? ''))); }));
app.get('/api/youtube/related', handle((req, res) => {
  const video = String(req.query.video ?? '');
  const uploaded = uploadsFor(path.posix.join(video, 'Longform')).find((j) => j.videoId && j.status === 'done');
  const url = readLongformUrl(video) ?? (uploaded?.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(uploaded.videoId)}` : null);
  res.json({ url });
}));
app.post('/api/youtube/upload', handle((req, res) => { res.json(startUpload(req.body as UploadInput)); }));
app.post('/api/youtube/acknowledge', handle((req, res) => { acknowledgeUpload(String(req.body?.piece ?? ''), String(req.body?.id ?? '')); res.json({ ok: true }); }));

app.get('/api/social-links', handle((req, res) => { res.json(readSocialLinks(String(req.query.piece ?? ''))); }));
app.post('/api/social-links', handle((req, res) => { res.json(saveSocialLink(String(req.body?.piece ?? ''), req.body?.platform, req.body?.value)); }));

/** Runs a route handler and turns any error into a readable JSON message. */
function handle(fn: (req: Request, res: Response) => unknown) {
  return (req: Request, res: Response) => {
    try {
      Promise.resolve(fn(req, res)).catch((e) => {
        if (!res.headersSent) res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
      });
    } catch (e) {
      if (!res.headersSent) res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
  };
}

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

// ---- Expressions ----------------------------------------------------------

app.get('/api/expressions', handle((_req, res) => {
  res.json(expressionIndex());
}));
app.get('/api/expressions/categories', handle((_req, res) => { res.json(expressionCategories()); }));
app.get('/api/expressions/inbox', handle((_req, res) => { res.json(inboxExpressionPhotos()); }));
app.post('/api/expressions/inbox/open', handle((_req, res) => { ensureExpressionInbox(); res.json({ ok: true }); }));
app.post('/api/expressions/inbox/import', handle((req, res) => { res.json(importInboxPhoto(req.body?.name, req.body?.data, req.body?.ai)); }));
app.post('/api/expressions/inbox/photopea-copy', handle((req, res) => {
  const result = copyInboxPhotoForPhotopea(String(req.body?.photo ?? ''));
  const full = safeResolve('expressions', result.path);
  spawn('explorer.exe', ['/select,', full], { detached: true, stdio: 'ignore' }).unref();
  res.json(result);
}));
app.post('/api/expressions/inbox/copy-thumbnail', handle((req, res) => { res.json(copyThumbnailToInbox(String(req.body?.piece ?? ''), String(req.body?.image ?? ''))); }));
app.post('/api/expressions/inbox/trash', handle((req, res) => { res.json(trashInboxPhoto(String(req.body?.photo ?? ''))); }));
app.get('/api/ideas', handle((_req, res) => { res.json(readIdeas()); }));
app.get('/api/ideas/videos', handle((_req, res) => { res.json(ideaVideos()); }));
app.post('/api/ideas/add', handle((req, res) => { res.json(addIdea(req.body?.title, req.body?.notes ?? '')); }));
app.post('/api/ideas/update', handle((req, res) => { res.json(updateIdea(req.body?.id, { title: req.body?.title, notes: req.body?.notes, status: req.body?.status, section: req.body?.section, format: req.body?.format, category: req.body?.category })); }));
app.post('/api/ideas/move', handle((req, res) => { res.json(moveIdea(req.body?.id, req.body?.step, req.body?.targetId)); }));
app.post('/api/ideas/delete', handle((req, res) => { res.json(deleteIdea(req.body?.id)); }));
app.post('/api/ideas/reference/add', handle(async (req, res) => {
  const body = req.body ?? {};
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  let note = typeof body.note === 'string' ? body.note : '';
  if (!note.trim() && /^https?:\/\//i.test(url)) note = await fetchPageTitle(url);
  res.json(addReference(body.id, { ...body, note }));
}));
app.post('/api/ideas/reference/update', handle((req, res) => { res.json(updateReference(req.body?.id, req.body?.referenceId, req.body ?? {})); }));
app.post('/api/ideas/reference/move', handle((req, res) => { res.json(moveReference(req.body?.id, req.body?.referenceId, req.body?.step)); }));
app.post('/api/ideas/reference/delete', handle((req, res) => { res.json(deleteReference(req.body?.id, req.body?.referenceId)); }));
app.get('/api/ideas/attachment', handle((req, res) => { sandboxHeaders(res); res.sendFile(attachmentFile(req.query.id, req.query.attachmentId)); }));
app.post('/api/ideas/attachment/upload', express.raw({ type: 'application/octet-stream', limit: '50mb' }), handle((req, res) => {
  res.json(addAttachment(req.query.id, req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.query.note ?? ''));
}));
app.post('/api/ideas/attachment/update', handle((req, res) => { res.json(updateAttachment(req.body?.id, req.body?.attachmentId, req.body ?? {})); }));
app.post('/api/ideas/attachment/delete', handle((req, res) => { res.json(deleteAttachment(req.body?.id, req.body?.attachmentId)); }));
app.get('/api/chat/list', handle((_req, res) => { res.json(listChats()); }));
app.get('/api/chat', handle((req, res) => { res.json(readChat(req.query.id)); }));
app.post('/api/chat/new', handle((req, res) => { res.json(createChat(req.body?.folderId, req.body?.title, req.body?.folderName, req.body?.ideaId, req.body?.fresh === true)); }));
app.post('/api/chat/rename', handle((req, res) => { res.json(renameChat(req.body?.id, req.body?.title)); }));
app.post('/api/chat/move', handle((req, res) => { res.json(moveChat(req.body?.id, req.body?.folderId)); }));
app.post('/api/chat/delete', handle((req, res) => { res.json(deleteChat(req.body?.id)); }));
app.post('/api/chat/folder/add', handle((req, res) => { res.json(createFolder(req.body?.name)); }));
app.post('/api/chat/folder/rename', handle((req, res) => { res.json(renameChatFolder(req.body?.id, req.body?.name)); }));
app.post('/api/chat/folder/delete', handle((req, res) => { res.json(deleteChatFolder(req.body?.id)); }));
app.get('/api/chat/file', handle((req, res) => { sandboxHeaders(res); res.sendFile(chatFilePath(req.query.name)); }));
app.post('/api/chat/upload', express.raw({ type: 'application/octet-stream', limit: '100mb' }), handle((req, res) => {
  res.json(uploadChatFile(req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)));
}));
app.post('/api/chat/attach-link', (req, res) => {
  attachLinkToChat(req.body?.url, req.body?.note).then(
    (result) => res.json(result),
    (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
  );
});
app.get('/api/chat/video-parts', handle((req, res) => { res.json(listVideoParts(req.query.url)); }));
app.post('/api/chat/attach-part', handle((req, res) => { res.json(attachVideoPartToChat(req.body?.relPath)); }));
app.post('/api/chat/send', (req, res) => {
  sendChatMessage(req.body?.id, req.body?.ai, req.body?.message, req.body?.files, undefined, req.body?.browse === true).then(
    (result) => res.json(result),
    (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }),
  );
});
app.post('/api/chat/clear', handle((req, res) => { res.json(clearChat(req.body?.id)); }));
app.get('/api/expressions/shot-list', handle((_req, res) => { res.json(readShotList()); }));
// { piece, shots, ai }: adds a video's suggestions; the AI merges looks the list already has (expression-shot-merge.ts).
app.post('/api/expressions/shot-list/add', (req, res) => {
  const ai = req.body?.ai;
  const run = isAiId(ai) ? addShotsMerging(String(req.body?.piece ?? ''), req.body?.shots, (prompt) => askAi(ai, prompt, mergeWorkFolder())) : Promise.reject(new Error('Choose an AI.'));
  run.then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
// { ai }: Merge Duplicates over the whole list, after saving a copy of it.
app.post('/api/expressions/shot-list/merge', (req, res) => {
  const ai = req.body?.ai;
  const run = isAiId(ai) ? mergeDuplicateShots((prompt) => askAi(ai, prompt, mergeWorkFolder())) : Promise.reject(new Error('Choose an AI.'));
  run.then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.post('/api/expressions/shot-list/fill-tags', (req, res) => {
  const ai = req.body?.ai;
  const run = isAiId(ai) ? fillInShotTags((prompt) => askAi(ai, prompt, mergeWorkFolder())) : Promise.reject(new Error('Choose an AI.'));
  run.then((result) => res.json(result), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.post('/api/expressions/shot-list/status', handle((req, res) => { res.json(setShotDone(req.body?.id, req.body?.done)); }));
app.post('/api/expressions/shot-list/delete', handle((req, res) => {
  const shot = readShotList().find(s => s.id === req.body?.id);
  const shots = deleteShot(req.body?.id);
  removeShotReference(String(req.body?.id), shot?.title || shot?.description); // its pictures go to Trash
  res.json(shots);
}));
// { id, name }: one of a look's pictures goes to Trash.
app.post('/api/expressions/shot-list/reference/delete', handle((req, res) => { res.json(deleteShotPicture(req.body?.id, req.body?.name)); }));
app.get('/api/expressions/shot-list/references', handle((_req, res) => { res.json(shotReferences()); }));
// { id, ai: "codex" | "gemini" }: a reference picture for one shot, by the image AI John chose (ChatGPT if none).
app.post('/api/expressions/shot-list/reference/start', handle((req, res) => { res.json(startShotReference(req.body?.id, undefined, parseImageAi(req.body?.ai ?? 'codex')).job); }));
app.get('/api/expressions/shot-list/reference/image', handle((req, res) => { sandboxHeaders(res); res.sendFile(shotReferenceFile(String(req.query.id ?? ''), String(req.query.name ?? ''))); }));
// { id, name }: the picture moves to the Expression Inbox and leaves the look.
app.post('/api/expressions/shot-list/reference/move-to-inbox', handle((req, res) => { res.json(moveShotReferenceToInbox(req.body?.id, req.body?.name)); }));
app.get('/api/expressions/videos', handle((_req, res) => { res.json(listGeneratedVideos()); }));
app.post('/api/expressions/videos/open', handle((_req, res) => { res.json({ ok: true, path: ensureGeneratedVideosDir() }); }));
app.post('/api/expressions/videos/upload', express.raw({ type: 'application/octet-stream', limit: '250mb' }), handle((req, res) => {
  res.json(saveGeneratedVideo(req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)));
}));
app.post('/api/expressions/videos/rename', handle((req, res) => { res.json(renameGeneratedVideo(req.body?.name, req.body?.newName)); }));
app.post('/api/expressions/videos/trash', handle((req, res) => { res.json(trashGeneratedVideo(req.body?.name)); }));
app.get('/api/expressions/videos/file', handle((req, res) => { sandboxHeaders(res); res.sendFile(generatedVideoFile(req.query.name)); }));
// { photo, ais?: ["claude", ...] }: a blind assessment by the chosen AIs (all three when none are given).
app.post('/api/expressions/assess', handle((req, res) => { res.json(startAssessment(String(req.body?.photo ?? ''), undefined, undefined, parseAssessmentAis(req.body?.ais))); }));
app.get('/api/expressions/assessment', handle((req, res) => { res.json(assessmentJob(String(req.query.id ?? ''))); }));
app.post('/api/expressions/rating', handle((req, res) => { setExpressionRating(String(req.body?.photo ?? ''), req.body?.rating ?? null); res.json({ ok: true }); }));
app.post('/api/expressions/mark-ai', handle((req, res) => { markExpressionAi(String(req.body?.photo ?? '')); res.json({ ok: true }); }));
app.post('/api/expressions/confirm-expression', handle((req, res) => { res.json(confirmExpressionFolder(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence)); }));
app.post('/api/expressions/confirm-tag', handle((req, res) => { confirmExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence); res.json({ ok: true }); }));
app.post('/api/expressions/disconfirm-tag', handle((req, res) => { disconfirmExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence, req.body?.confirmed, req.body?.disconfirmed); res.json({ ok: true }); }));
app.post('/api/expressions/remove-tag', handle((req, res) => { removeExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.confidence, req.body?.confirmed); res.json({ ok: true }); }));
app.post('/api/expressions/add-tag', handle((req, res) => { addExpressionTag(String(req.body?.photo ?? ''), String(req.body?.tag ?? ''), req.body?.group); res.json({ ok: true }); }));
app.post('/api/expressions/preview-change', handle((req, res) => { res.json(previewExpressionChange(String(req.body?.photo ?? ''), req.body?.destination === null ? null : String(req.body?.destination ?? ''))); }));
app.post('/api/expressions/apply-change', handle((req, res) => { res.json(applyExpressionChange(String(req.body?.photo ?? ''), req.body?.destination === null ? null : String(req.body?.destination ?? ''), String(req.body?.token ?? ''))); }));
app.get('/api/expression-references', handle((_req, res) => { res.json(readExpressionReferences()); }));
app.post('/api/expression-references', handle((req, res) => { res.json(saveExpressionReferences(req.body?.paths, req.body?.initialize === true)); }));
app.get('/api/likeness-references', handle((_req, res) => { res.json({ paths: readLikenessReferences() }); }));
app.post('/api/likeness-references', handle((req, res) => { res.json({ paths: saveLikenessReferences(req.body?.paths) }); }));
app.post('/api/expression-generation/start', handle((req, res) => { res.json(startExpressionGeneration(String(req.body?.category ?? ''), req.body?.references, req.body?.options, req.body?.ai, undefined, req.body?.prompt).job); }));
app.get('/api/expression-generation/prompt', handle((req, res) => { res.json({ prompt: previewExpressionPrompt(String(req.query.category ?? ''), { framing: String(req.query.framing ?? ''), angle: String(req.query.angle ?? ''), gaze: String(req.query.gaze ?? '') }) }); }));
app.get('/api/expression-generation/jobs', handle((req, res) => { res.json(expressionJobs(req.query.category === undefined ? undefined : String(req.query.category))); }));
app.get('/api/expression-generation/image', handle((req, res) => { sandboxHeaders(res); res.sendFile(candidateFile(String(req.query.id ?? ''))); }));
app.post('/api/expression-generation/assign-category', handle((req, res) => { res.json(assignExpressionCategory(String(req.body?.id ?? ''), String(req.body?.category ?? ''))); }));
app.post('/api/expression-generation/reject', handle((req, res) => { rejectExpression(String(req.body?.id ?? '')); res.json({ ok: true }); }));
app.post('/api/expression-generation/approve', handle((req, res) => { res.json(approveExpression(String(req.body?.id ?? ''))); }));

// ---- Writing (Substack) ---------------------------------------------------

app.get('/api/related-projects', handle((req, res) => {
  res.json(readRelatedProjects(req.query.from, String(req.query.id ?? '')));
}));

app.post('/api/related-projects', handle((req, res) => {
  res.json({ ok: true, ...setRelatedProject(req.body?.projectId, req.body?.writingId, req.body?.linked) });
}));

app.get('/api/writing', handle((_req, res) => {
  res.json(listWriting());
}));

app.get('/api/writing/piece', handle((req, res) => {
  res.json(readWriting(String(req.query.id ?? '')));
}));

app.post('/api/writing/create', handle((req, res) => {
  res.status(201).json(createWriting(req.body?.section, req.body?.title, req.body?.eventDate));
}));

app.post('/api/writing/link', handle((req, res) => {
  res.json(saveSubstackLink(String(req.body?.id ?? ''), String(req.body?.url ?? '')));
}));

app.post('/api/writing/packaging/new-version', handle((req, res) => {
  res.status(201).json(newWritingPackagingVersion(String(req.body?.id ?? ''), req.body?.source ? String(req.body.source) : undefined));
}));

// An AI reads the draft and the answer becomes the writing's next packaging version. It can take a minute or two.
app.post('/api/writing/packaging/generate', handle(async (req, res) => {
  res.status(201).json(await generateSubstackPackaging(String(req.body?.id ?? ''), req.body?.ai));
}));

// A related video's newest thumbnail, cropped to Substack's 1200 x 630 into one of the writing's versions.
app.get('/api/writing/video-thumbnails', handle((req, res) => {
  res.json(thumbnailSources(String(req.query.id ?? '')));
}));

app.post('/api/writing/packaging/use-video-thumbnail', handle(async (req, res) => {
  res.json(await useVideoThumbnail(String(req.body?.id ?? ''), String(req.body?.version ?? ''), String(req.body?.cover ?? ''), req.body?.expected, parseMode(req.body?.mode), parseOffset(req.body?.offset), req.body?.blur !== false));
}));

// ?id=: a writing's brief like a video's: what it would be made from, the job, Brief.md, the top 3 and the choice.
app.get('/api/writing/brief', handle((req, res) => {
  const id = String(req.query.id ?? '');
  res.json({ ...readWritingBrief(id), photos: packagePhotos(id) });
}));

// ?id=&index=: the saved photo ranking for one of the top 3 packages, and whether an AI is ranking now. See substack-photo-ranking.ts.
app.get('/api/writing/brief/ranking', handle((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(readWritingRanking(String(req.query.id ?? ''), Number(req.query.index)));
}));

// { id, index, ai }: the AI ranks the photos of John that fit package `index`, in the background.
app.post('/api/writing/brief/rank-photos', handle((req, res) => {
  res.json(startWritingRanking(String(req.body?.id ?? ''), req.body?.index, undefined, parseAi(req.body?.ai ?? 'claude')).job);
}));

// { id, index, photo }: John picks a photo of himself (an expressions-library path) for package `index`.
app.post('/api/writing/brief/photo', handle((req, res) => {
  res.json(choosePackagePhoto(String(req.body?.id ?? ''), req.body?.index, req.body?.photo));
}));

// { id, notes, plan }: the plan's first AI writes the packaging brief from the post, the others review it, then its picker picks the top 3 packages, in the background. (No vidIQ: a writing has none.)
app.post('/api/writing/brief/start', async (req, res) => {
  try {
    const plan = parseBriefPlan(req.body?.plan);
    const { job } = await startBrief(substackSubject(String(req.body?.id ?? ''), req.body?.section), String(req.body?.notes ?? ''), undefined, req.body?.images, { ...plan, steps: plan.steps.map((s) => ({ ...s, vidiq: false })) });
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// { id, notes, picker }: only the last step, the picker AI choosing the top 3 packages again, on the brief that's already there.
app.post('/api/writing/brief/picks', async (req, res) => {
  try {
    const { job } = await startPicks(substackSubject(String(req.body?.id ?? ''), req.body?.section), String(req.body?.notes ?? ''), undefined, req.body?.images, parseAi(req.body?.picker ?? 'claude'));
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// { id, index }: John chose one of the top 3 packages (saved as Choice.json).
app.post('/api/writing/brief/choose', handle((req, res) => {
  res.json(chooseBriefPick(substackSubject(String(req.body?.id ?? '')), req.body?.index));
}));

// ?id=&version=: a version's fields and the live post's (read from Substack's public page, nothing is sent). Copy-down puts live values into the version.
app.get('/api/writing/substack-live', (req, res) => {
  compareWithSubstack(String(req.query.id ?? ''), String(req.query.version ?? ''), undefined, req.query.live !== '0').then((r) => res.json(r), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.get('/api/writing/draft-link', handle((req, res) => {
  res.json({ url: readDraftLink(String(req.query.id ?? '')) });
}));

app.post('/api/writing/draft-link', handle((req, res) => {
  res.json({ url: saveDraftLink(String(req.body?.id ?? ''), req.body?.url) });
}));

app.post('/api/writing/substack-live/note', handle((req, res) => {
  res.json({ note: saveNote(String(req.body?.id ?? ''), String(req.body?.version ?? ''), req.body?.note) });
}));

app.post('/api/writing/substack-live/copy-down', (req, res) => {
  copyDownFromSubstack(String(req.body?.id ?? ''), String(req.body?.version ?? ''), req.body?.labels).then((r) => res.json(r), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
// A writing's related videos' longforms and shorts, to look at their assets; Save Still and Copy Clip put a PNG or a clip in the writing's Media folder.
app.get('/api/writing/related-pieces', handle((req, res) => { res.json(relatedPieces(String(req.query.id ?? ''))); }));
app.post('/api/writing/still', (req, res) => {
  saveStill(String(req.body?.id ?? ''), req.body?.file, req.body?.seconds).then((r) => res.json(r), (e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) }));
});
app.post('/api/writing/clip', handle((req, res) => { res.json(copyClip(String(req.body?.id ?? ''), req.body?.file)); }));

// ?id=: the images made for a writing (Make Image), each conversation with its images and any running job.
app.get('/api/writing/images', handle((req, res) => {
  const id = String(req.query.id ?? '');
  res.json(writingImages(id).map((c) => ({ ...c, pair: draftPair(id, c.conversation) })));
}));

// ?id=&conversation=: the discussion with an AI about one image conversation of a writing.
app.get('/api/writing/discussion', handle((req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(readWritingDiscussion(String(req.query.id ?? ''), String(req.query.conversation ?? '')));
}));

// { id, conversation, ai, message, pasted }: John's message to Claude, ChatGPT or Gemini about that image conversation.
app.post('/api/writing/discussion', handle((req, res) => {
  res.json(sendWritingDiscussion(String(req.body?.id ?? ''), String(req.body?.conversation ?? ''), req.body?.ai, req.body?.message, req.body?.pasted).job);
}));

// ?id=&conversation=&name=: an image John pasted into such a discussion.
app.get('/api/writing/discussion/image', handle((req, res) => {
  sandboxHeaders(res);
  res.sendFile(writingDiscussionImage(String(req.query.id ?? ''), String(req.query.conversation ?? ''), req.query.name));
}));

// { id, imageAis, photo }: Make Drafts from the writing's top 3 packages: each package and each chosen image AI ("codex",
// "gemini", both or neither) is a packaging draft (D01...) with its text and thumbnail, saved in the background.
app.post('/api/writing/packaging/make-drafts', handle((req, res) => {
  res.json(startDraftsFromPicks(String(req.body?.id ?? ''), { imageAis: req.body?.imageAis, photo: req.body?.photo, section: req.body?.section, rankAi: req.body?.rankAi, packages: req.body?.packages }).job);
}));

// ?id=: the current or most recent Generate Packaging batch for this writing, or null.
app.get('/api/writing/packaging/batch', handle((req, res) => {
  res.json(packagingBatch(String(req.query.id ?? '')));
}));

// { id, draft, ai, photo }: make a thumbnail for a packaging draft that has none (ChatGPT "codex" or Gemini), from the title, thumbnail text and idea in its Substack.md.
app.post('/api/writing/packaging/draft-thumbnail', handle((req, res) => {
  res.json(makeDraftThumbnail(String(req.body?.id ?? ''), String(req.body?.draft ?? ''), req.body?.ai, req.body?.photo).job);
}));

// { id, conversation, text, pasted }: a change request to the conversation that made a draft's thumbnail; its new image replaces the draft's thumbnail.
app.post('/api/writing/images/change', handle((req, res) => {
  res.json(changeDraftImage(String(req.body?.id ?? ''), String(req.body?.conversation ?? ''), req.body?.text, undefined, { pasted: req.body?.pasted }).job);
}));

app.post('/api/writing/submission/status', handle((req, res) => {
  res.json(saveSubmissionStatus(String(req.body?.id ?? ''), String(req.body?.path ?? ''), req.body?.status));
}));

app.get('/api/writing/draft', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await readWritingDraft(String(req.query.path ?? '')));
}));

app.post('/api/writing/draft', (req, res) => {
  saveWritingDraft(String(req.body?.path ?? ''), req.body?.html, req.body?.revision).then(
    (result) => res.json(result),
    (e: unknown) => res.status(e instanceof ScriptConflict ? 409 : 400).json({ error: e instanceof Error ? e.message : String(e) }),
  );
});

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
