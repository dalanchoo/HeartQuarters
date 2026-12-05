import path from 'node:path';
import { Router } from 'express';
import { parseAi } from '../ai.js';
import { downloadVideoAnalytics } from '../analytics.js';
import { analyticsAnalysis, analyticsSnapshots, channelAnalysisReports, parseAnalysisPlan, startAnalyticsAnalysis, startAnalyticsSummary, trashChannelReport, videoSnapshotNames } from '../analytics-analysis.js';
import { saveYoutubeCaptions } from '../caption-save.js';
import { downloadChannelAnalytics } from '../channel-analytics.js';
import { listStoredComments, moderateComment, replyToComment, syncAllChannelComments, syncVideoComments } from '../channel-comments.js';
import { gatherTopicEvidence, listTopicReports, readTopicReport, runTopicResearch, sendResearchMessage, topicCounts } from '../channel-research.js';
import { readChannelVideos, refreshChannelVideos } from '../channel-videos.js';
import { channelOverview, channelVideoDetail, fetchChannelVideoAnalytics, refreshChannelWorkspace, startChannelVideoAnalysis } from '../channel-workspace.js';
import { draftCommentReply } from '../comment-reply-ai.js';
import { outsideOverview, runYoutubeScan, saveScanSettings } from '../outside-youtube.js';
import { readLongformTitle, readLongformUrl } from '../shorts.js';
import { discussShortsReport, parseGroupSize, saveStyleHistory, shortsAnalysis, startShortsAnalysis, trashShortsReport } from '../shorts-analysis.js';
import { reviewShorts } from '../shorts-review.js';
import { readSocialLinks, saveSocialLink } from '../social-links.js';
import { readVideoProfile, saveVideoProfile } from '../video-profile.js';
import { acknowledgeUpload, checkYoutubeVideos, downloadYoutubeCaptions, downloadYoutubeThumbnail, existingYoutubeSettings, linkYoutubeVideo, removeExtraCaptions, startUpload, syncYoutubeSettings, uploadsFor, youtubeChannel, youtubePlaylists, type UploadInput } from '../youtube.js';
import { authorizationUrl, configureYoutube, disconnectYoutube, finishYoutubeAuth, youtubeStatus } from '../youtube-auth.js';
import { subtitleFiles } from '../youtube-captions.js';
import { checkOwnComments } from '../youtube-comment.js';
import { youtubeQuota } from '../youtube-quota.js';
import { handle } from './handle.js';

export function youtubeRouter(): Router {
  const router = Router();

  // YouTube sign-in and uploads. The callback is a Google browser redirect; its
  // one-use state and PKCE verifier are checked before accepting the response.
  router.get('/api/youtube/status', handle((_req, res) => { res.json(youtubeStatus()); }));
  router.post('/api/youtube/analytics/video', (req, res) => {
    downloadVideoAnalytics(String(req.body?.piece ?? ''), String(req.body?.id ?? '')).then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/youtube/analytics/channel', (_req, res) => {
    downloadChannelAnalytics().then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.get('/api/channel/videos', handle((_req, res) => { res.json(readChannelVideos()); }));
  router.get('/api/channel/shorts-review', handle((_req, res) => { const list = readChannelVideos(); res.json(list && reviewShorts(list)); }));
  router.get('/api/channel/shorts-analysis', handle((_req, res) => { res.json(shortsAnalysis()); }));
  router.post('/api/channel/shorts-analysis', handle((req, res) => { res.json(startShortsAnalysis(parseAnalysisPlan(req.body?.plan), undefined, parseGroupSize(req.body?.size)).job); }));
  router.post('/api/channel/shorts-analysis/discuss', handle((req, res) => { res.json(discussShortsReport(req.body?.name)); }));
  router.post('/api/channel/shorts-analysis/trash', handle((req, res) => { res.json(trashShortsReport(req.body?.name)); }));
  router.post('/api/channel/shorts-analysis/style-history', handle((req, res) => { res.json(saveStyleHistory(req.body?.text)); }));
  router.get('/api/channel/overview', handle((_req, res) => { res.json(channelOverview()); }));
  router.get('/api/channel/video', (req, res) => {
    channelVideoDetail(String(req.query.id ?? '')).then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/refresh', (_req, res) => {
    refreshChannelWorkspace().then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.get('/api/channel/comments', handle((_req, res) => { res.json(listStoredComments()); }));
  router.post('/api/channel/comments/sync', (req, res) => {
    const videoId = req.body?.videoId;
    const run = typeof videoId === 'string' && videoId.trim()
      ? syncVideoComments(videoId).then((file) => ({ synced: 1, disabled: file.disabled ? 1 : 0, failed: [], totalThreads: file.threads.length, syncedAt: file.syncedAt, stored: listStoredComments() }))
      : syncAllChannelComments().then((result) => ({ ...result, stored: listStoredComments() }));
    run.then((result) => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/comments/reply', (req, res) => {
    replyToComment(req.body?.videoId, req.body?.parentId, req.body?.text)
      .then((file) => res.json({ file, stored: listStoredComments() }), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/comments/draft-reply', (req, res) => {
    draftCommentReply(req.body?.videoId, req.body?.commentId, req.body?.ai, req.body?.title, req.body?.notes)
      .then((draft) => res.json(draft), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/comments/moderate', (req, res) => {
    moderateComment(req.body?.videoId, req.body?.commentId, req.body?.action)
      .then((file) => res.json({ file, stored: listStoredComments() }), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.get('/api/channel/research/topics', handle((_req, res) => { res.json(topicCounts()); }));
  router.get('/api/channel/research', handle(async (req, res) => { res.json(await gatherTopicEvidence(req.query.topic)); }));
  router.get('/api/channel/research/reports', handle((req, res) => { res.json(listTopicReports(req.query.topic)); }));
  router.get('/api/channel/research/report', handle((req, res) => { res.json(readTopicReport(req.query.topic, req.query.reportId)); }));
  router.get('/api/channel/research/outside', handle((req, res) => { res.json(outsideOverview(req.query.topic)); }));
  router.post('/api/channel/research/outside/settings', handle((req, res) => { saveScanSettings(req.body?.topic, req.body?.settings); res.json(outsideOverview(req.body?.topic)); }));
  router.post('/api/channel/research/outside/scan', (req, res) => {
    runYoutubeScan(req.body?.topic)
      .then(() => res.json(outsideOverview(req.body?.topic)), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/research/message', (req, res) => {
    sendResearchMessage(req.body?.topic, req.body?.reportId, req.body?.ai, req.body?.message)
      .then((research) => res.json(research), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/research/run', (req, res) => {
    runTopicResearch(req.body?.topic, req.body?.ai, req.body?.focus)
      .then((research) => res.json(research), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/video-analytics', (req, res) => {
    fetchChannelVideoAnalytics(String(req.body?.videoId ?? '')).then(({ snapshot }) => res.json({ snapshot }), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/channel/video-analysis', (req, res) => {
    startChannelVideoAnalysis(String(req.body?.videoId ?? ''), req.body?.plan).then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.post('/api/youtube/captions/save', handle((req, res) => { res.json(saveYoutubeCaptions(req.body?.piece, req.body?.text)); }));
  router.get('/api/video-profile', handle((req, res) => { res.json(readVideoProfile(String(req.query.piece ?? ''))); }));
  router.post('/api/video-profile', handle((req, res) => { res.json(saveVideoProfile(req.body?.piece, req.body)); }));
  router.post('/api/channel/videos/refresh', (_req, res) => {
    refreshChannelVideos().then(result => res.json(result), (error: unknown) => res.status(400).json({ error: error instanceof Error ? error.message : String(error) }));
  });
  router.get('/api/youtube/analytics/snapshots', handle((req, res) => {
    const piece = String(req.query.piece ?? '');
    res.json(piece && typeof req.query.videoId === 'string' ? videoSnapshotNames(piece, req.query.videoId) : analyticsSnapshots(piece));
  }));
  router.get('/api/channel/reports', handle((_req, res) => { res.json(channelAnalysisReports()); }));
  router.post('/api/channel/reports/trash', handle((req, res) => { res.json(trashChannelReport(req.body?.snapshot, req.body?.id)); }));
  router.get('/api/youtube/analytics/analysis', handle((req, res) => { res.json(analyticsAnalysis(String(req.query.piece ?? ''), String(req.query.snapshot ?? ''), typeof req.query.id === 'string' ? req.query.id : undefined)); }));
  // { piece, snapshot, reach?, plan?: { reviewers, combiner } }: the chosen AIs review independently, then one combines.
  router.post('/api/youtube/analytics/analyze', handle((req, res) => { res.json(startAnalyticsAnalysis(String(req.body?.piece ?? ''), String(req.body?.snapshot ?? ''), undefined, req.body?.reach, parseAnalysisPlan(req.body?.plan)).job); }));
  router.post('/api/youtube/analytics/summarize', handle((req, res) => { res.json(startAnalyticsSummary(String(req.body?.piece ?? ''), String(req.body?.snapshot ?? ''), String(req.body?.id ?? ''), undefined, parseAi(req.body?.ai ?? 'claude')).step); }));
  // How much of today's YouTube quota HeartQuarters has used (it counts its own requests).
  router.get('/api/youtube/quota', handle((_req, res) => { res.json(youtubeQuota()); }));
  router.post('/api/youtube/configure', handle((req, res) => { configureYoutube(req.body?.clientId, req.body?.clientSecret); res.json({ ok: true }); }));
  router.post('/api/youtube/disconnect', handle((_req, res) => { disconnectYoutube(); res.json({ ok: true }); }));
  router.post('/api/youtube/connect', handle((req, res) => {
    const address = req.socket.localAddress;
    if (address !== '127.0.0.1') throw new Error('Connect using 127.0.0.1.');
    res.json({ url: authorizationUrl(req.socket.localPort!) });
  }));
  router.get('/api/youtube/callback', (req, res) => {
    finishYoutubeAuth(String(req.query.state ?? ''), String(req.query.code ?? '')).then(
      () => res.type('text/plain').send('YouTube is connected. You can close this tab and return to HeartQuarters.'),
      () => res.status(400).type('text/plain').send('YouTube sign-in was not completed. Return to HeartQuarters and try again.'),
    );
  });
  router.get('/api/youtube/channel', (_req, res) => { youtubeChannel().then((channel) => res.json(channel), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  // ?ids=a,b,c (up to 50): video details for the review tags, without captions.
  // ?ids=a,b,…: whether the channel's own comment is posted on each video (1 unit per video).
  router.get('/api/youtube/own-comments', (req, res) => { checkOwnComments(req.query.ids).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.get('/api/youtube/check-videos', (req, res) => { checkYoutubeVideos(req.query.ids).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.get('/api/youtube/playlists', (_req, res) => { youtubePlaylists().then((playlists) => res.json(playlists), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.get('/api/youtube/video-settings', (req, res) => { existingYoutubeSettings(String(req.query.piece ?? ''), String(req.query.id ?? ''), req.query.captions !== '0').then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  // ?piece=&id=: the captions on YouTube as text, only when John asks (about 250 units).
  router.get('/api/youtube/captions', (req, res) => { downloadYoutubeCaptions(String(req.query.piece ?? ''), String(req.query.id ?? '')).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  // { piece, id }: deletes the other caption tracks in HeartQuarters' own track's language (the copy Studio's editor makes).
  router.post('/api/youtube/captions/remove-extra', (req, res) => { removeExtraCaptions(String(req.body?.piece ?? ''), String(req.body?.id ?? '')).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.post('/api/youtube/video-settings', (req, res) => { syncYoutubeSettings(String(req.body?.piece ?? ''), String(req.body?.id ?? ''), req.body?.baseline, req.body?.desired, req.body?.before, req.body?.after, req.body?.subtitle, req.body?.cover, req.body?.version).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.post('/api/youtube/download-thumbnail', (req, res) => { downloadYoutubeThumbnail(String(req.body?.piece ?? ''), String(req.body?.id ?? ''), String(req.body?.version ?? '')).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.get('/api/youtube/uploads', handle((req, res) => { res.json(uploadsFor(String(req.query.piece ?? ''))); }));
  router.post('/api/youtube/link', (req, res) => { linkYoutubeVideo(String(req.body?.piece ?? ''), req.body?.url).then((result) => res.json(result), (e) => res.status(400).json({ error: e instanceof Error ? e.message : String(e) })); });
  router.get('/api/youtube/subtitles', handle((req, res) => { res.json(subtitleFiles(String(req.query.piece ?? ''))); }));
  router.get('/api/youtube/related', handle((req, res) => {
    const video = String(req.query.video ?? '');
    const uploaded = uploadsFor(path.posix.join(video, 'Longform')).find((j) => j.videoId && j.status === 'done');
    const url = readLongformUrl(video) ?? (uploaded?.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(uploaded.videoId)}` : null);
    res.json({ url, title: readLongformTitle(video) });
  }));
  router.post('/api/youtube/upload', handle((req, res) => { res.json(startUpload(req.body as UploadInput)); }));
  router.post('/api/youtube/acknowledge', handle((req, res) => { acknowledgeUpload(String(req.body?.piece ?? ''), String(req.body?.id ?? '')); res.json({ ok: true }); }));

  router.get('/api/social-links', handle((req, res) => { res.json(readSocialLinks(String(req.query.piece ?? ''))); }));
  router.post('/api/social-links', handle((req, res) => { res.json(saveSocialLink(String(req.body?.piece ?? ''), req.body?.platform, req.body?.value)); }));

  return router;
}
