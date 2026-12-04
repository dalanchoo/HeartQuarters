import { useEffect, useState } from 'react';
import { getJson, postJson, type Piece } from './api';
import type { UploadJob } from '../../server/youtube';
import { existingYoutubeJob, preferredYoutubeJob, rememberYoutubeJob, shouldLinkLongform, youtubeVideoUrl } from './youtubePanel';
import { cachedYoutube } from './youtubeCache';
import { YouTubeIcon, YouTubeOpenLink } from './YouTubeOpenLink';
import { isQuotaError, plainYoutubeError, quotaMessage, quotaUsedUp, units, useYoutubeQuota } from './youtubeQuota';

// A video's YouTube metadata in one place (John, 2026-11-14): the link to YouTube sits on the card's status line, and
// "Local vs YouTube" (YouTubeCompare.tsx) shows every field of YouTube.md, with one switch for all of them.
// A video not on YouTube yet shows only the local file, with the Upload button (YouTubeNewUpload.tsx).

type Status = { configured: boolean; connected: boolean; captionAccess: boolean };

// ---- The link to YouTube, shared by the status line and Local vs YouTube ------------------------------------

export interface YoutubeLink {
  status: Status | null;
  jobs: UploadJob[] | null;
  /** The linked video (an upload that finished, or one linked by its link), or the upload in progress. */
  job: UploadJob | undefined;
  channel: string;
  /** Goes up by one on Reload from YouTube: what was read from YouTube is read again. */
  reloads: number;
  reload: () => void;
  error: string;
  setError: (e: string) => void;
  busy: boolean;
  action: (fn: () => Promise<void>) => Promise<void>;
  refreshJobs: () => Promise<UploadJob[]>;
  refreshStatus: () => Promise<void>;
  setMode: (id: string) => void;
}

/** `enabled`: false while the card is closed, so a closed card reads nothing. */
export function useYoutubeLink(piece: Piece, longformProject?: string, enabled = true): YoutubeLink {
  const [status, setStatus] = useState<Status | null>(null);
  const [jobs, setJobs] = useState<UploadJob[] | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [channel, setChannel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reloads, setReloads] = useState(0);
  const refreshStatus = async () => setStatus(await getJson<Status>('/api/youtube/status'));
  const refreshJobs = async () => {
    const items = await getJson<UploadJob[]>(`/api/youtube/uploads?piece=${encodeURIComponent(piece.path)}`);
    setJobs(items);
    return items;
  };
  const action = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!enabled) return;
    let stale = false;
    const start = async () => {
      const [connection, items] = await Promise.all([getJson<Status>('/api/youtube/status'), getJson<UploadJob[]>(`/api/youtube/uploads?piece=${encodeURIComponent(piece.path)}`)]);
      if (stale) return;
      setStatus(connection);
      setJobs(items);
      const existing = existingYoutubeJob(items, preferredYoutubeJob(localStorage, piece.path));
      if (existing) return setMode(existing.id);
      if (shouldLinkLongform(items, connection.connected, longformProject)) {
        try {
          const related = await getJson<{ url: string | null }>(`/api/youtube/related?video=${encodeURIComponent(longformProject!)}`);
          if (related.url) {
            const linked = await postJson<UploadJob>('/api/youtube/link', { piece: piece.path, url: related.url });
            if (!stale) {
              setJobs([...items, linked]);
              setMode(linked.id);
              rememberYoutubeJob(localStorage, piece.path, linked.id);
            }
            return;
          }
        } catch (e) {
          if (!stale) setError(`Couldn't connect the saved long-form link: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (!stale) setMode('new');
    };
    void start().catch((e: Error) => {
      if (!stale) setError(e.message);
    });
    return () => {
      stale = true;
    };
  }, [piece.path, longformProject, enabled]);
  useEffect(() => {
    if (!status?.connected) return setChannel('');
    cachedYoutube<{ title: string }>('/api/youtube/channel', reloads > 0).then(
      (c) => setChannel(c.title),
      (e: Error) => {
        setChannel('(not available right now)');
        setError(e.message);
      },
    );
  }, [status?.connected, reloads]);
  useEffect(() => {
    if (!jobs?.some((j) => j.status === 'uploading')) return;
    const timer = setInterval(() => void refreshJobs().catch((e: Error) => setError(e.message)), 1500);
    return () => clearInterval(timer);
  }, [jobs]);
  const job = jobs?.find((j) => j.id === mode);
  useEffect(() => {
    if (job?.status === 'done') window.dispatchEvent(new CustomEvent('hq-video-status-changed'));
  }, [job?.status, job?.videoId]);
  return {
    status,
    jobs,
    job,
    channel,
    reloads,
    reload: () => {
      setError('');
      setReloads((n) => n + 1);
    },
    error,
    setError,
    busy,
    action,
    refreshJobs,
    refreshStatus,
    setMode: (id) => {
      setMode(id);
      rememberYoutubeJob(localStorage, piece.path, id);
    },
  };
}

export function uploadingStatusText(job: UploadJob): string {
  if (job.phase === 'waiting-thumbnail') return 'Video uploaded. Waiting for YouTube to finish processing before sending its thumbnailâ€¦ Please keep HeartQuarters running.';
  if (job.total > 0 && job.sent >= job.total) return 'Video uploaded (100%). Finishing settings on YouTubeâ€¦ Please keep HeartQuarters running.';
  const pct = job.total > 0 ? Math.round((job.sent / job.total) * 100) : 0;
  return `Uploading ${pct}%â€¦ Please keep HeartQuarters running.`;
}

/** On the card's status line: the channel, the linked video, and the buttons that change the link. */
export function YouTubeLinkBar({ piece, link }: { piece: Piece; link: YoutubeLink }) {
  const { status, jobs, job, channel, busy, action } = link;
  const [url, setUrl] = useState('');
  const [connectUrl, setConnectUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const short = piece.kind === 'short';
  useEffect(() => setUrl(job?.videoId ? youtubeVideoUrl(job.videoId, short) : ''), [job?.id, job?.videoId, short]);
  const quota = useYoutubeQuota();
  const out = quotaUsedUp(quota);
  const shownError = out && isQuotaError(link.error) ? '' : plainYoutubeError(link.error, quota);
  const linked = job?.status === 'done';
  const completed = jobs?.filter((j) => j.status === 'done' && j.videoId) ?? [];
  const signIn = (
    <>
      <button className="small" aria-label="Start YouTube Sign-In" disabled={busy} onClick={() => void action(async () => setConnectUrl((await postJson<{ url: string }>('/api/youtube/connect')).url))}>
        Start <YouTubeIcon /> Sign-In
      </button>{' '}
      {connectUrl && (
        <a href={connectUrl} target="_blank" rel="noreferrer">
          Open Google sign-in â†—
        </a>
      )}{' '}
      <button className="small" onClick={() => void action(link.refreshStatus)}>
        Iâ€™ve Signed In
      </button>
    </>
  );
  if (!status) return null;
  return (
    <div className="yt-linkbar">
      {out && <p className="error">{quotaMessage(quota)}</p>}
      {shownError && <p className="error">{shownError}</p>}
      {!status.connected && (
        <div>
          <p className="small-text">Connect your YouTube channel. Credentials are kept in Windows Credential Manager.</p>
          {!status.configured ? (
            <>
              <label>
                Client ID <input value={clientId} onChange={(e) => setClientId(e.target.value)} />
              </label>
              <label>
                Client secret <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
              </label>
              <button
                className="small"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await postJson('/api/youtube/configure', { clientId, clientSecret: secret });
                    setSecret('');
                    await link.refreshStatus();
                  })
                }
              >
                Save Google Setup
              </button>
            </>
          ) : (
            signIn
          )}
        </div>
      )}
      {status.connected && (
        <>
          <div className="yt-linkbar-row">
            <span className="small-text">
              Channel: <strong>{channel || 'Checkingâ€¦'}</strong>
            </span>
            <input className="yt-link-input" value={url} disabled={job?.status === 'uploading'} onChange={(e) => setUrl(e.target.value)} placeholder="Paste the YouTube link if this video is already on YouTube" />
            <button
              className="small"
              disabled={busy || out || job?.status === 'uploading' || !url.trim() || (!!job?.videoId && url.trim() === youtubeVideoUrl(job.videoId, short))}
              onClick={() => {
                if (linked && !window.confirm('Link a different YouTube video? Anything marked to push is cleared.')) return;
                void action(async () => {
                  const result = await postJson<UploadJob>('/api/youtube/link', { piece: piece.path, url });
                  await link.refreshJobs();
                  link.setMode(result.id);
                  window.dispatchEvent(new CustomEvent('hq-video-status-changed', { detail: piece.path }));
                });
              }}
            >
              {linked ? 'Change Linked Video' : 'Link Existing Video'}
            </button>
            <span className="muted small-text">{units(2)}</span>
          </div>
          {linked && job && (
            <div className="yt-linkbar-row">
              <YouTubeOpenLink href={youtubeVideoUrl(job.videoId!, short)} />
              <YouTubeOpenLink href={`https://studio.youtube.com/video/${encodeURIComponent(job.videoId!)}/edit`} studio />
              <button className="small" aria-label="Reload from YouTube" disabled={busy || out} onClick={link.reload} title="Reads this video's settings from YouTube again">
                Reload from <YouTubeIcon />
              </button>
              <a className="button-link small" href={`#Channel/Video/${encodeURIComponent(job.videoId!)}`}>Open in Channel â†—</a>
            </div>
          )}
          {!status.captionAccess && (
            <p className="small-text">
              To save playlists and captions, reconnect and grant Googleâ€™s additional permission. {signIn}
            </p>
          )}
          {new Set(completed.map((j) => j.videoId)).size > 1 && <p className="error">More than one YouTube video was linked to this project before. Check the link above before pushing changes.</p>}
          {job?.status === 'uploading' && (
            <p className="small-text">{uploadingStatusText(job)}</p>
          )}
          {job?.status === 'failed' && (
            <p className="error">
              Upload failed: {job.error}{' '}
              <button className="small" onClick={() => link.setMode('new')}>
                Try Again
              </button>
            </p>
          )}
          {job?.status === 'done' && job.warning && <p className="error">{job.warning}</p>}
          {jobs
            ?.filter((j) => j.status === 'unknown')
            .map((j) => (
              <p className="error" key={j.id}>
                An earlier upload has an unknown result. Check YouTube Studio before uploading another copy.{' '}
                <YouTubeOpenLink href="https://studio.youtube.com/" studio />{' '}
                <button
                  className="small"
                  onClick={() =>
                    void action(async () => {
                      await postJson('/api/youtube/acknowledge', { piece: piece.path, id: j.id });
                      await link.refreshJobs();
                    })
                  }
                >
                  I Checked Studio
                </button>
              </p>
            ))}
        </>
      )}
    </div>
  );
}

export { DiffText, EditableComparisonValue, FieldEditor, LocalVsYouTube } from './YouTubeCompare';
