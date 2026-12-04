// Uploads only a selected export. Original files are opened for reading, never changed.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { appDir, isInside, safeResolve } from './config.js';
import { writeFileSafely } from './files.js';
import { youtubeAccessToken, youtubeStatus } from './youtube-auth.js';
import { deleteCaptionTrack, extraCaptionTracks, HQ_TRACK_NAME, readSubtitle, sendSubtitle, uploadSubtitle } from './youtube-captions.js';
import { setVideoLanguage, videoLanguage } from './youtube-language.js';
import { addYoutubePlaylist, checkPlaylistIds, listYoutubePlaylists, playlistVideoItems, removePlaylistVideoItem } from './youtube-playlists.js';
import { checkPublishAt, readYoutubeVideo, updateYoutubeVideo, youtubeCaptionTracks, youtubeVideoId, type YoutubeVideoSettings, readYoutubeVideos } from './youtube-video.js';
import { fetchYoutubeThumbnail, firstWorkingThumbnail, savePackagingThumbnail } from './thumbnail-files.js';
import { isShortPiece, waitForShortProcessing, youtubeProcessingStatus } from './youtube-processing.js';
import { youtubeFetch } from './youtube-quota.js';
import { saveLinkFile } from './link-files.js';
import { recordYoutubePackaging, versionFolder } from './packaging-version.js';

/** The largest thumbnail YouTube takes from a computer (50 MB since September 2026), for uploads and pushes alike. */
export const MAX_THUMBNAIL_BYTES = 50_000_000;

export interface UploadInput { piece: string; video: string; cover: string; version?: string; subtitle?: string; language?: string; playlistIds?: string[]; title: string; description: string; tags: string[]; privacy: 'private' | 'unlisted' | 'public'; publishAt?: string | null; madeForKids: boolean; synthetic: boolean }
export interface UploadJob { id: string; piece: string; video: string; status: 'uploading' | 'done' | 'failed' | 'unknown' | 'checked'; sent: number; total: number; createdAt?: string; phase?: 'waiting-thumbnail'; videoId?: string; error?: string; warning?: string; subtitleStatus?: 'uploading' | 'sent' | 'error'; subtitleError?: string; /** The captions file last sent, and whether it added a track or replaced one. */ subtitleFile?: string; subtitleAction?: 'added' | 'replaced'; playlistResults?: { id: string; status: 'added' | 'error'; error?: string }[] }
const jobs = new Map<string, UploadJob>();
const fileCache = new Map<string, { mtimeMs: number; ctimeMs: number; size: number; job: UploadJob }>();
const jobsDir = () => process.env.HQ_YOUTUBE_JOBS_DIR ?? path.join(appDir, 'data', 'youtube-uploads');
function record(job: UploadJob) {
  fs.mkdirSync(jobsDir(), { recursive: true });
  const file = path.join(jobsDir(), `${job.id}.json`);
  writeFileSafely(file, JSON.stringify(job, null, 2));
  fileCache.delete(file);
}
function readUploadRecord(file: string, st: fs.Stats): UploadJob | null {
  const cached = fileCache.get(file);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.ctimeMs === st.ctimeMs && cached.size === st.size) {
    return { ...cached.job };
  }
  try {
    const job = JSON.parse(fs.readFileSync(file, 'utf8')) as UploadJob;
    fileCache.set(file, { mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size, job });
    return { ...job };
  } catch {
    return null;
  }
}
export function uploadsFor(piece: string): UploadJob[] {
  const dir = jobsDir();
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir).filter((f) => /^[\da-f-]+\.json$/i.test(f)).flatMap((f) => {
    try {
      const file = path.join(dir, f);
      const st = fs.statSync(file);
      const j = readUploadRecord(file, st);
      if (!j || j.piece !== piece) return [];
      const order = j.createdAt ? Date.parse(j.createdAt) || st.mtimeMs : st.mtimeMs;
      const live = jobs.get(j.id); if (live) return [{ job: live, order }];
      if (j.status === 'uploading') { j.status = j.videoId ? 'done' : 'unknown'; if (j.videoId) j.warning = 'The upload completed, but the remaining steps may have been interrupted. Check YouTube Studio.'; }
      if (j.subtitleStatus === 'uploading') { j.subtitleStatus = 'error'; j.subtitleError = 'HeartQuarters restarted while sending subtitles'; }
      return [{ job: j, order }];
    } catch { return []; }
  });
  return entries.sort((a, b) => b.order - a.order).map((e) => e.job);
}
/** Every finished upload or link: the project piece folder and its YouTube video id, oldest first. */
export function linkedVideos(): { piece: string; videoId: string }[] {
  const dir = jobsDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^[\da-f-]+\.json$/i.test(f)).flatMap((f) => {
    try {
      const file = path.join(dir, f);
      const st = fs.statSync(file);
      const j = readUploadRecord(file, st);
      if (!j || j.status !== 'done' || !j.videoId) return [];
      return [{ piece: j.piece, videoId: j.videoId, order: (j.createdAt ? Date.parse(j.createdAt) : NaN) || st.mtimeMs }];
    } catch { return []; }
  }).sort((a, b) => a.order - b.order).map(({ piece, videoId }) => ({ piece, videoId }));
}

/** Make a finished-link record from a piece's Drive link file (used when data/ was lost). Does nothing if one already exists. */
export function restoreLinkRecord(piece: string, videoId: string): void {
  if (uploadsFor(piece).some((j) => j.videoId === videoId && j.status === 'done')) return;
  const job: UploadJob = { id: randomUUID(), piece, video: '', status: 'done', videoId, sent: 0, total: 0, createdAt: new Date().toISOString() };
  record(job); jobs.set(job.id, job);
}

/** Keep the piece's Drive link file in step with its newest link. A failure here must never fail the link or upload itself. */
function saveLinkFileQuietly(piece: string, videoId: string) {
  try { saveLinkFile(piece, videoId, true); } catch (e) { console.warn(`Could not save YouTube Link.txt for ${piece}: ${e instanceof Error ? e.message : String(e)}`); }
}
/** A piece (or file) path inside a folder: the folder itself or anything under it. */
const inFolder = (p: string | undefined, folder: string) => !!p && (p === folder || p.startsWith(`${folder}/`));

/** Whether an upload of something inside this folder is running now (a rename must wait for it). */
export function uploadingInside(folder: string): boolean {
  return [...jobs.values()].some((j) => j.status === 'uploading' && inFolder(j.piece, folder));
}

/**
 * After a folder is renamed: the upload records of everything inside it point at the new path, so its videos and
 * Shorts keep their YouTube link (John, 2026-11-18). Returns how many records changed.
 */
export function moveUploadRecords(oldFolder: string, newFolder: string): number {
  const moved = (p: string | undefined) => (p && inFolder(p, oldFolder) ? newFolder + p.slice(oldFolder.length) : p);
  const fix = (j: UploadJob) => {
    j.piece = moved(j.piece)!;
    j.video = moved(j.video)!;
    if (j.subtitleFile) j.subtitleFile = moved(j.subtitleFile);
  };
  for (const job of jobs.values()) if (inFolder(job.piece, oldFolder)) fix(job);
  if (!fs.existsSync(jobsDir())) return 0;
  let changed = 0;
  for (const f of fs.readdirSync(jobsDir()).filter((name) => /^[\da-f-]+\.json$/i.test(name))) {
    const file = path.join(jobsDir(), f);
    let job: UploadJob;
    try {
      job = JSON.parse(fs.readFileSync(file, 'utf8')) as UploadJob;
    } catch {
      continue; // an unreadable record is left as it is
    }
    if (!inFolder(job.piece, oldFolder)) continue;
    if (!job.createdAt) job.createdAt = new Date(fs.statSync(file).mtimeMs).toISOString();
    fix(job);
    writeFileSafely(file, JSON.stringify(job, null, 2));
    fileCache.delete(file);
    changed++;
  }
  return changed;
}

function checkPackagingVersion(piece: string, version: unknown, cover: string): string | undefined {
  if (version === undefined) return undefined;
  if (typeof version !== 'string') throw new Error('Choose a packaging version.');
  const folder = versionFolder(piece, version);
  if (cover && !isInside(folder, cover)) throw new Error('Choose a thumbnail from the selected packaging version.');
  return version;
}

function savePackagingHistory(piece: string, version: string, fields: string[]): string | undefined {
  try { recordYoutubePackaging(piece, version, fields); }
  catch (e) { return `YouTube accepted ${fields.join(', ')}, but the version’s Notes could not be saved: ${e instanceof Error ? e.message : String(e)}.`; }
}

function isRealFileInside(folder: string, file: string): boolean {
  if (!isInside(folder, file)) return false;
  try {
    if (fs.lstatSync(file).isSymbolicLink()) return false;
    return isInside(fs.realpathSync.native(folder), fs.realpathSync.native(file));
  } catch {
    return false;
  }
}

function checkedCover(pieceRel: string, coverRel: string): string {
  const folder = safeResolve('projects', path.join(pieceRel, 'Packaging'));
  const coverPath = safeResolve('projects', coverRel);
  if (!isRealFileInside(folder, coverPath) || !/\.(png|jpe?g)$/i.test(coverPath) || !fs.statSync(coverPath).isFile() || fs.statSync(coverPath).size > MAX_THUMBNAIL_BYTES) {
    throw new Error('Choose a PNG or JPEG thumbnail under 50 MB from this project’s packaging.');
  }
  return coverPath;
}

export function validateUpload(input: UploadInput) {
  if (!input || typeof input.piece !== 'string' || !input.piece || typeof input.video !== 'string' || typeof input.cover !== 'string') throw new Error('Choose a video and packaging.');
  safeResolve('projects', input.piece);
  const video = safeResolve('projects', input.video);
  const exports = safeResolve('projects', path.join(input.piece, 'Exports'));
  if (!isRealFileInside(exports, video) || !/\.(mp4|mov|mkv|webm)$/i.test(video) || !fs.statSync(video).isFile()) throw new Error('Choose a video from this project’s Exports folder.');
  const cover = input.cover ? checkedCover(input.piece, input.cover) : '';
  if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 100 || typeof input.description !== 'string' || input.description.length > 5000) throw new Error('A title is required (up to 100 characters); descriptions can be up to 5,000 characters.');
  if (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== 'string') || input.tags.join(',').length > 500) throw new Error('Tags must be text, with at most 500 characters in total.');
  if (!['private', 'unlisted', 'public'].includes(input.privacy) || typeof input.madeForKids !== 'boolean' || typeof input.synthetic !== 'boolean') throw new Error('Choose visibility, audience and altered-content settings.');
  const publishAt = checkPublishAt(input.publishAt, input.privacy);
  const stat = fs.statSync(video);
  if (!stat.size || stat.size > 256 * 1024 ** 3) throw new Error('The video is empty or larger than YouTube’s 256 GB limit.');
  if (input.subtitle !== undefined && typeof input.subtitle !== 'string') throw new Error('Choose a subtitle file.');
  videoLanguage(input.language);
  checkPlaylistIds(input.playlistIds);
  if (input.subtitle) readSubtitle(input.piece, input.subtitle);
  return { video, cover, size: stat.size, version: checkPackagingVersion(input.piece, input.version, cover) };
}
async function responseError(res: Response) { const s = await res.text(); try { const j = JSON.parse(s) as { error?: { message?: string } }; return j.error?.message ?? `YouTube returned ${res.status}`; } catch { return `YouTube returned ${res.status}`; } }
export async function youtubeChannel() {
  const token = await youtubeAccessToken();
  const res = await youtubeFetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(await responseError(res));
  const data = await res.json() as { items?: { id: string; snippet: { title: string } }[] };
  if (data.items?.length !== 1) throw new Error('Google did not return one YouTube channel. Check which channel you selected when signing in.');
  return { id: data.items[0].id, title: data.items[0].snippet.title };
}
export function startUpload(input: UploadInput): UploadJob {
  const files = validateUpload(input);
  if (input.subtitle && !youtubeStatus().captionAccess) throw new Error('Reconnect YouTube and grant caption permission before uploading subtitles.');
  if (input.playlistIds?.length && !youtubeStatus().captionAccess) throw new Error('Reconnect YouTube and grant playlist permission first.');
  if (uploadsFor(input.piece).some((j) => j.video === input.video && (j.status === 'uploading' || j.status === 'unknown'))) throw new Error('An upload of this file is still running or its result is unknown. Check YouTube Studio before trying again.');
  const job: UploadJob = { id: randomUUID(), piece: input.piece, video: input.video, status: 'uploading', sent: 0, total: files.size, createdAt: new Date().toISOString() };
  record(job); jobs.set(job.id, job);
  void upload(job, input, files);
  return job;
}
export async function youtubePlaylists() { return listYoutubePlaylists(await youtubeAccessToken()); }

/**
 * Read-only review of many videos (up to 50) in one YouTube request. Captions aren't read here: YouTube charges 50 units
 * per video for them, so they're checked only on one video's card, in its YouTube Upload & Settings.
 */
export async function checkYoutubeVideos(value: unknown) {
  const ids = String(value ?? '').split(',').filter(Boolean).map(youtubeVideoId);
  if (!ids.length || ids.length > 50) throw new Error('Check between 1 and 50 videos at a time.');
  return { videos: await readYoutubeVideos(await youtubeAccessToken(), ids) };
}

/** Link a video the owner identifies, after verifying it belongs to the connected channel. */
export async function linkYoutubeVideo(piece: string, value: unknown): Promise<UploadJob> {
  if (!piece || !fs.statSync(safeResolve('projects', piece), { throwIfNoEntry: false })?.isDirectory()) throw new Error('Choose a project folder.');
  const videoId = youtubeVideoId(value);
  const existing = uploadsFor(piece).find((j) => j.videoId === videoId && j.status === 'done');
  if (existing) return existing;
  const [video, channel] = await Promise.all([readYoutubeVideo(await youtubeAccessToken(), videoId), youtubeChannel()]);
  if (video.resource.snippet?.channelId !== channel.id) throw new Error('That video is not on the connected YouTube channel.');
  const job: UploadJob = { id: randomUUID(), piece, video: '', status: 'done', videoId, sent: 0, total: 0, createdAt: new Date().toISOString() };
  record(job); jobs.set(job.id, job); saveLinkFileQuietly(piece, videoId); return job;
}

async function playlistSnapshot(token: string, videoId: string) {
  const playlists = await listYoutubePlaylists(token);
  const items = await Promise.all(playlists.map((p) => playlistVideoItems(token, p.id, videoId)));
  return { playlists, entries: new Map(playlists.map((p, i) => [p.id, items[i]])) };
}

function completedUpload(piece: string, id: string): UploadJob {
  const job = uploadsFor(piece).find((j) => j.id === id);
  if (!job?.videoId || job.status !== 'done') throw new Error('That completed upload was not found.');
  return job;
}

export async function downloadYoutubeThumbnail(piece: string, id: string, version: string) {
  const job = completedUpload(piece, id);
  const video = await readYoutubeVideo(await youtubeAccessToken(), job.videoId!);
  const url = await firstWorkingThumbnail(video.settings.thumbnails ?? []);
  if (!url) throw new Error('YouTube did not provide a thumbnail for this video.');
  const data = await fetchYoutubeThumbnail(url);
  return savePackagingThumbnail(piece, version, data);
}

/** A linked video's settings and playlists. Captions cost 50 units more, so they're read only when asked for. */
export async function existingYoutubeSettings(piece: string, id: string, withCaptions = true) {
  const job = completedUpload(piece, id); const token = await youtubeAccessToken();
  const [video, snapshot] = await Promise.all([readYoutubeVideo(token, job.videoId!), playlistSnapshot(token, job.videoId!)]);
  const playlists = { playlists: snapshot.playlists, selected: snapshot.playlists.filter((p) => snapshot.entries.get(p.id)!.length > 0).map((p) => p.id) };
  video.settings.thumbnail = await firstWorkingThumbnail(video.settings.thumbnails ?? []);
  let captions: Awaited<ReturnType<typeof youtubeCaptionTracks>> | null = null;
  let captionError: string | null = null;
  if (withCaptions) { try { captions = await youtubeCaptionTracks(token, job.videoId!); } catch (e) { captionError = e instanceof Error ? e.message : String(e); } }
  return { video: video.settings, ...playlists, captions, captionError };
}

/**
 * The captions YouTube has for a linked video, as text (about 250 units: 50 to find the track, 200 to download it).
 * The uploaded track is preferred; YouTube's automatic one is used only when there's no other.
 */
export async function downloadYoutubeCaptions(piece: string, id: string): Promise<{ track: { language: string; kind: string; name: string } | null; text: string | null; extra: { name: string; language: string }[] }> {
  const job = completedUpload(piece, id); const token = await youtubeAccessToken();
  const tracks = await youtubeCaptionTracks(token, job.videoId!);
  // HeartQuarters' own track first; any other copy in its language is reported, so it can be removed.
  const track = tracks.find((t) => t.name === HQ_TRACK_NAME && t.kind.toLowerCase() !== 'asr') ?? tracks.find((t) => t.kind.toLowerCase() !== 'asr') ?? tracks[0];
  const extra = extraCaptionTracks(tracks).map((t) => ({ name: t.name, language: t.language }));
  if (!track) return { track: null, text: null, extra };
  const res = await youtubeFetch(`https://www.googleapis.com/youtube/v3/captions/${encodeURIComponent(track.id)}?tfmt=srt`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`YouTube didn't send the captions (${res.status}). Captions YouTube made automatically may not be downloadable.`);
  return { track: { language: track.language, kind: track.kind, name: track.name }, text: await res.text(), extra };
}

/**
 * Deletes the other caption tracks in the language of HeartQuarters' own track (see extraCaptionTracks), after
 * listing them again, so only those are touched. 50 units to list, 50 per track deleted. Returns how many went.
 */
export async function removeExtraCaptions(piece: string, id: string): Promise<{ removed: number }> {
  const job = completedUpload(piece, id); const token = await youtubeAccessToken();
  const extra = extraCaptionTracks(await youtubeCaptionTracks(token, job.videoId!));
  for (const t of extra) await deleteCaptionTrack(token, t.id);
  return { removed: extra.length };
}

export async function syncYoutubeSettings(piece: string, id: string, baseline: YoutubeVideoSettings, desired: YoutubeVideoSettings, before: unknown, after: unknown, subtitle: unknown, cover: unknown, versionChoice?: unknown) {
  const job = completedUpload(piece, id);
  if (!youtubeStatus().captionAccess) throw new Error('Reconnect YouTube to save changes.');
  if (typeof subtitle !== 'string' || typeof cover !== 'string') throw new Error('Check the subtitle and thumbnail choices.');
  if (!Array.isArray(before) || !Array.isArray(after)) throw new Error('Load the current YouTube playlists first.');
  if (subtitle && job.subtitleStatus === 'uploading') throw new Error('Subtitles are still being sent to this video. Wait for that to finish.');
  if (subtitle) readSubtitle(piece, subtitle);
  const coverPath = cover ? checkedCover(piece, cover) : '';
  const version = checkPackagingVersion(piece, versionChoice, coverPath);
  const oldIds = checkPlaylistIds(before); const newIds = checkPlaylistIds(after);
  const playlistsChanged = oldIds.length !== newIds.length || oldIds.some((p) => !newIds.includes(p));
  const token = await youtubeAccessToken();
  let snapshot: Awaited<ReturnType<typeof playlistSnapshot>> | null = null;
  if (playlistsChanged) {
    snapshot = await playlistSnapshot(token, job.videoId!);
    const available = new Set(snapshot.playlists.map((p) => p.id));
    if ([...oldIds, ...newIds].some((p) => !available.has(p))) throw new Error('Your playlist list changed. Reload the YouTube settings before saving.');
    if (snapshot.playlists.some((p) => oldIds.includes(p.id) !== newIds.includes(p.id) && (snapshot!.entries.get(p.id)!.length > 0) !== oldIds.includes(p.id))) throw new Error('A playlist changed in Studio. Reload the YouTube settings before saving.');
  }
  const confirmed = await updateYoutubeVideo(token, job.videoId!, baseline, desired);
  const errors: string[] = [];
  if (snapshot) {
    try { const result = await applyPlaylistChanges(token, job.videoId!, snapshot, oldIds, newIds); errors.push(...result.errors); }
    catch (e) { errors.push(`Playlists: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const fields = (['title', 'description', 'tags'] as const)
    .filter(key => confirmed?.[key] !== undefined && JSON.stringify(desired[key]) !== JSON.stringify(baseline[key]) && JSON.stringify(confirmed[key]) !== JSON.stringify(baseline[key]))
    .map(key => key[0].toUpperCase() + key.slice(1));
  if (coverPath) {
    try {
      if (isShortPiece(piece) && await youtubeProcessingStatus(token, job.videoId!) !== 'succeeded') throw new Error('YouTube is still processing this Short. Choose the thumbnail again after processing finishes.');
      const response = await youtubeFetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(job.videoId!)}&uploadType=media`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': coverPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg' }, body: new Uint8Array(await fs.promises.readFile(coverPath)) });
      if (!response.ok) throw new Error(await responseError(response));
      fields.push('Thumbnail');
    } catch (e) { errors.push(`Thumbnail: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const notesWarning = version && fields.length ? savePackagingHistory(piece, version, fields) : undefined;
  const notesRecorded = !!(version && fields.length && !notesWarning);
  if (subtitle) {
    try { await addSubtitle(piece, id, subtitle, desired.language ?? 'en-US'); const updated = uploadsFor(piece).find((j) => j.id === id); if (updated?.subtitleStatus !== 'sent') throw new Error(updated?.subtitleError ?? 'YouTube did not confirm the subtitle upload.'); }
    catch (e) { errors.push(`Subtitles: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return { errors, confirmed, ...(notesRecorded && { notesRecorded }), ...(notesWarning && { notesWarning }) };
}

export async function videoPlaylists(piece: string, id: string) {
  const job = completedUpload(piece, id);
  const snapshot = await playlistSnapshot(await youtubeAccessToken(), job.videoId!);
  return { playlists: snapshot.playlists, selected: snapshot.playlists.filter((p) => snapshot.entries.get(p.id)!.length > 0).map((p) => p.id) };
}

async function applyPlaylistChanges(token: string, videoId: string, snapshot: Awaited<ReturnType<typeof playlistSnapshot>>, oldIds: string[], newIds: string[]) {
  const changed = snapshot.playlists.filter((p) => oldIds.includes(p.id) !== newIds.includes(p.id));
  const errors: string[] = [];
  const applied: typeof changed = [];
  for (const playlist of changed) {
    try {
      if (newIds.includes(playlist.id)) await addYoutubePlaylist(token, playlist.id, videoId);
      else for (const entry of snapshot.entries.get(playlist.id)!) await removePlaylistVideoItem(token, entry);
      applied.push(playlist);
    } catch (e) { errors.push(`${playlist.title}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  // YouTube's playlist reads can briefly lag behind a successful change.
  let pending = applied;
  for (let attempt = 0; pending.length && attempt < 4; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1000));
    const checks = await Promise.all(pending.map(async (p) => {
      try { return (await playlistVideoItems(token, p.id, videoId)).length > 0 === newIds.includes(p.id); }
      catch { return false; }
    }));
    pending = pending.filter((_p, i) => !checks[i]);
  }
  for (const playlist of pending) errors.push(`${playlist.title}: YouTube has not confirmed the change yet; reload the playlists shortly`);
  return { errors };
}

/** Apply only the boxes the user changed, after checking for changes made in Studio. */
export async function saveVideoPlaylists(piece: string, id: string, before: unknown, after: unknown) {
  if (before === undefined || after === undefined) throw new Error('Load the video’s current playlists first.');
  const oldIds = checkPlaylistIds(before); const newIds = checkPlaylistIds(after);
  const job = completedUpload(piece, id);
  if (!youtubeStatus().captionAccess) throw new Error('Reconnect YouTube to allow playlist changes.');
  const token = await youtubeAccessToken();
  const snapshot = await playlistSnapshot(token, job.videoId!);
  const allowed = new Set(snapshot.playlists.map((p) => p.id));
  if ([...oldIds, ...newIds].some((id) => !allowed.has(id))) throw new Error('Your playlist list changed. Reload it and try again.');
  const changed = snapshot.playlists.filter((p) => oldIds.includes(p.id) !== newIds.includes(p.id));
  if (changed.some((p) => (snapshot.entries.get(p.id)!.length > 0) !== oldIds.includes(p.id))) throw new Error('A selected playlist changed in YouTube Studio. Reload the playlists and try again.');
  return applyPlaylistChanges(token, job.videoId!, snapshot, oldIds, newIds);
}

async function putInPlaylists(job: UploadJob, token: string, ids: string[]) {
  const allowed = new Set((await listYoutubePlaylists(token)).map((p) => p.id));
  for (const id of ids) {
    try {
      if (!allowed.has(id)) throw new Error('This playlist is no longer available on the connected channel.');
      await addYoutubePlaylist(token, id, job.videoId!);
      job.playlistResults = [...(job.playlistResults ?? []).filter((r) => r.id !== id), { id, status: 'added' }];
    } catch (e) {
      job.playlistResults = [...(job.playlistResults ?? []).filter((r) => r.id !== id), { id, status: 'error', error: e instanceof Error ? e.message : String(e) }];
    }
    record(job);
  }
}

export async function addPlaylists(piece: string, id: string, value: unknown): Promise<void> {
  const ids = checkPlaylistIds(value);
  if (!ids.length) throw new Error('Choose at least one playlist.');
  const job = uploadsFor(piece).find((j) => j.id === id);
  if (!job?.videoId || job.status !== 'done') throw new Error('That completed upload was not found.');
  if (!youtubeStatus().captionAccess) throw new Error('Reconnect YouTube to allow playlist changes.');
  await putInPlaylists(job, await youtubeAccessToken(), ids);
}
/** Add or replace captions on a video already on YouTube, without re-uploading the video (see sendSubtitle). */
export async function addSubtitle(piece: string, id: string, subtitle: string, language: unknown = 'en-US'): Promise<void> {
  const job = uploadsFor(piece).find((j) => j.id === id);
  if (!job?.videoId || job.status !== 'done') throw new Error('That completed upload was not found.');
  if (job.subtitleStatus === 'uploading') throw new Error('Subtitles are still being sent to this video. Wait for that to finish.');
  if (!youtubeStatus().captionAccess) throw new Error('Reconnect YouTube and grant caption permission first.');
  const bytes = readSubtitle(piece, subtitle); const selectedLanguage = videoLanguage(language);
  job.subtitleStatus = 'uploading'; job.subtitleError = undefined; jobs.set(job.id, job); record(job);
  try { const token = await youtubeAccessToken(); await setVideoLanguage(token, job.videoId, selectedLanguage); job.subtitleAction = await sendSubtitle(token, job.videoId, bytes, selectedLanguage); job.subtitleFile = subtitle; job.subtitleStatus = 'sent'; }
  catch (e) { job.subtitleStatus = 'error'; job.subtitleError = e instanceof Error ? e.message : String(e); }
  record(job);
}
/** Explicitly acknowledge an uncertain upload only after checking YouTube Studio. */
export function acknowledgeUpload(piece: string, id: string) {
  const job = uploadsFor(piece).find((j) => j.id === id);
  if (!job || job.status !== 'unknown') throw new Error('That upload is not awaiting a check.');
  job.status = 'checked';
  jobs.delete(job.id);
  record(job);
}
async function upload(job: UploadJob, input: UploadInput, files: ReturnType<typeof validateUpload>) {
  let putStarted = false;
  try {
    await runUpload(job, input, files, () => { putStarted = true; });
  } catch (e: unknown) {
    job.status = job.videoId ? 'done' : putStarted ? 'unknown' : 'failed';
    job.error = e instanceof Error ? e.message : String(e);
    record(job);
  }
}
async function runUpload(job: UploadJob, input: UploadInput, files: ReturnType<typeof validateUpload>, markPutStarted: () => void) {
  let token: string;
  try { token = await youtubeAccessToken(); } catch (e) { job.status = 'failed'; job.error = e instanceof Error ? e.message : String(e); record(job); return; }
  const init = await youtubeFetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(files.size), 'X-Upload-Content-Type': 'application/octet-stream' },
    body: JSON.stringify({ snippet: { title: input.title.trim(), description: input.description, tags: input.tags, categoryId: '22', defaultAudioLanguage: videoLanguage(input.language), defaultLanguage: videoLanguage(input.language) }, status: { privacyStatus: input.privacy, ...(checkPublishAt(input.publishAt, input.privacy) ? { publishAt: checkPublishAt(input.publishAt, input.privacy) } : {}), selfDeclaredMadeForKids: input.madeForKids, containsSyntheticMedia: input.synthetic } }),
  });
  if (!init.ok) { job.status = 'failed'; job.error = await responseError(init); record(job); return; }
  const url = init.headers.get('location'); if (!url || !url.startsWith('https://www.googleapis.com/')) throw new Error('YouTube did not return a valid upload address.');
  const handle = await fs.promises.open(files.video, 'r');
  try {
    const chunk = Buffer.alloc(8 * 1024 * 1024);
    while (job.sent < files.size) {
      const n = Math.min(chunk.length, files.size - job.sent);
      const { bytesRead } = await handle.read(chunk, 0, n, job.sent);
      if (bytesRead !== n) throw new Error('The export changed or could not be read during upload.');
      markPutStarted();
      const res = await youtubeFetch(url, { method: 'PUT', headers: { 'Content-Length': String(n), 'Content-Range': `bytes ${job.sent}-${job.sent + n - 1}/${files.size}` }, body: new Uint8Array(chunk.buffer, chunk.byteOffset, n) });
      if (res.status === 308) { const range = /^bytes=0-(\d+)$/.exec(res.headers.get('range') ?? ''); if (!range || Number(range[1]) + 1 !== job.sent + n) throw new Error('YouTube reported an unexpected upload position.'); job.sent += n; }
      else if (res.ok) { const result = await res.json() as { id?: string }; if (!result.id) throw new Error('YouTube did not return a video ID.'); job.videoId = result.id; job.sent = files.size; record(job); }
      else throw new Error(await responseError(res));
    }
  } finally { await handle.close(); }
  if (!job.videoId) throw new Error('YouTube did not confirm the completed upload.');
  // Long uploads (> 60 min) outlive the first OAuth access token; refresh if expired before follow-up steps.
  if (input.playlistIds?.length || files.cover || input.subtitle) {
    try { token = await youtubeAccessToken(); } catch { /* keep the original token and let the step report any 401 */ }
  }
  if (input.playlistIds?.length) {
    try { await putInPlaylists(job, token, checkPlaylistIds(input.playlistIds)); }
    catch (e) { job.playlistResults = input.playlistIds.map((id) => ({ id, status: 'error', error: e instanceof Error ? e.message : String(e) })); record(job); }
  }
  const fields = ['Title', 'Description', 'Tags'];
  if (files.cover) {
    try {
      if (isShortPiece(job.piece)) {
        job.phase = 'waiting-thumbnail'; record(job);
        await waitForShortProcessing(() => youtubeProcessingStatus(token, job.videoId!), () => new Promise((resolve) => setTimeout(resolve, 5000)));
        delete job.phase; record(job);
      }
      const res = await youtubeFetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(job.videoId)}&uploadType=media`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': files.cover.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg' }, body: new Uint8Array(await fs.promises.readFile(files.cover)) });
      if (!res.ok) throw new Error(await responseError(res));
      fields.push('Thumbnail');
    } catch (e) { delete job.phase; job.warning = `The video uploaded, but its thumbnail did not: ${e instanceof Error ? e.message : String(e)}. Try the thumbnail again after processing or set it in YouTube Studio.`; }
  }
  if (files.version) {
    const warning = savePackagingHistory(job.piece, files.version, fields);
    if (warning) job.warning = [job.warning, warning].filter(Boolean).join(' ');
  }
  if (input.subtitle) {
    job.subtitleStatus = 'uploading'; record(job);
    try { const language = videoLanguage(input.language); await setVideoLanguage(token, job.videoId, language); await uploadSubtitle(token, job.videoId, readSubtitle(input.piece, input.subtitle), language); job.subtitleFile = input.subtitle; job.subtitleAction = 'added'; job.subtitleStatus = 'sent'; }
    catch (e) { job.subtitleStatus = 'error'; job.subtitleError = e instanceof Error ? e.message : String(e); }
  }
  job.status = 'done'; record(job);
  if (job.videoId) saveLinkFileQuietly(job.piece, job.videoId);
}
