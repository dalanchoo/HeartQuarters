import { useEffect, useState } from 'react';
import { getJson, postJson, type FileRef, type Piece } from './api';
import { CopyButton, type LoadedDoc } from './PackagingDoc';
import type { UploadJob } from '../../server/youtube';
import type { YoutubeVideoSettings } from '../../server/youtube-video';
import { SHORTS_PLAYLIST, VIDEO_LANGUAGES, type YoutubePlaylist } from '../../server/youtube-constants';
import { localValue, type SyncField } from './youtubePackaging';
import { YouTubeIcon } from './YouTubeOpenLink';
import { cachedYoutube } from './youtubeCache';
import { defaultSubtitle } from './subtitleChoice';
import { isQuotaError, plainYoutubeError, quotaUsedUp, units, useYoutubeQuota } from './youtubeQuota';
import type { YoutubeLink } from './YouTubeCard';

export type FileChoice = { path: string; name: string };
export type VisibilityChoice = YoutubeVideoSettings['privacy'] | 'scheduled';

const pad2 = (n: number) => String(n).padStart(2, '0');
export function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function fromLocalDateTimeInput(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
export function VisibilityFields({
  visibility,
  scheduledAt,
  onVisibilityChange,
  onScheduledAtChange,
}: {
  visibility: VisibilityChoice;
  scheduledAt: string;
  onVisibilityChange: (v: VisibilityChoice) => void;
  onScheduledAtChange: (v: string) => void;
}) {
  return (
    <>
      <label>
        Visibility
        <select value={visibility} onChange={(e) => onVisibilityChange(e.target.value as VisibilityChoice)}>
          <option value="private">Private</option>
          <option value="scheduled">Scheduled</option>
          <option value="unlisted">Unlisted</option>
          <option value="public">Public</option>
        </select>
      </label>
      {visibility === 'scheduled' && (
        <label>
          Publish At
          <input type="datetime-local" value={scheduledAt} onChange={(e) => onScheduledAtChange(e.target.value)} />
        </label>
      )}
    </>
  );
}

export function PlaylistChoices({ playlists, selected, setSelected }: { playlists: YoutubePlaylist[]; selected: string[]; setSelected: (ids: string[]) => void }) {
  const names = playlists.filter((p) => selected.includes(p.id)).map((p) => p.title);
  return (
    <div className="playlist-select">
      <span className="setting-label">Playlists</span>
      <details>
        <summary>{names.length ? `${names.length} selected · ${names.join(', ')}` : 'Select Playlists'}</summary>
        <div className="playlist-options">
          {playlists.length === 0 && <p>No playlists found.</p>}
          {playlists.map((p) => (
            <label key={p.id}>
              <input type="checkbox" checked={selected.includes(p.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))} /> {p.title}
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

export function Related({ longform }: { longform?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    if (longform) getJson<{ url: string | null; title?: string | null }>(`/api/youtube/related?video=${encodeURIComponent(longform)}`).then((r) => { setUrl(r.url); setTitle(r.title ?? null); }).catch(() => undefined);
  }, [longform]);
  if (!longform) return null;
  return (
    <p className="small-text">
      Related video must be chosen in YouTube Studio.{' '}
      {title && <>{<CopyButton text={title} label="Copy Long-Form Title" />}{' '}</>}
      {url ? <CopyButton text={url} label="Copy Long-Form Link" /> : 'Add the long-form YouTube link on its video page to have it handy here.'}
    </p>
  );
}

/** For a video not on YouTube yet: Upload sends the local file's values, with the video, thumbnail, captions and playlists chosen here. */
export function NewUpload({ piece, version, doc, covers, link, longform, localThumb, subtitles }: { piece: Piece; version?: string; doc: LoadedDoc; covers: FileRef[]; link: YoutubeLink; longform?: string; localThumb?: FileRef; subtitles: FileChoice[] }) {
  const [open, setOpen] = useState(false);
  const [video, setVideo] = useState(piece.exports[0]?.path ?? '');
  const [cover, setCover] = useState(localThumb?.path ?? '');
  const [subtitle, setSubtitle] = useState(defaultSubtitle(subtitles));
  const [visibility, setVisibility] = useState<VisibilityChoice>('unlisted');
  const [scheduledAt, setScheduledAt] = useState('');
  const [playlists, setPlaylists] = useState<YoutubePlaylist[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const quota = useYoutubeQuota();
  useEffect(() => setSubtitle(defaultSubtitle(subtitles)), [subtitles]);
  useEffect(() => {
    if (!open || playlists) return;
    cachedYoutube<YoutubePlaylist[]>('/api/youtube/playlists').then((p) => {
      setPlaylists(p);
      setSelected(longform && piece.kind === 'short' && p.some((x) => x.id === SHORTS_PLAYLIST) ? [SHORTS_PLAYLIST] : []);
    }, (e: Error) => setError(e.message));
  }, [open]);
  if (!piece.exports.length) return <div className="next-step" role="status"><strong>Can't Upload Yet: Export the Video First</strong><p>There's no video in Exports yet. Export it from CapCut into this {piece.kind === 'short' ? "short's" : "video's"} Exports folder (the notice at the top of this card has the buttons), then come back here to upload.</p></div>;
  const value = (label: SyncField) => {
    try {
      return localValue(doc.text ?? '', label) ?? '';
    } catch {
      return '';
    }
  };
  const answer = (label: SyncField) => (/^yes$/i.test(value(label)) ? 'yes' : /^no$/i.test(value(label)) ? 'no' : '');
  const title = value('Title');
  const language = VIDEO_LANGUAGES.some((l) => l.value === value('Video language')) ? value('Video language') : 'en-US';
  const kids = answer('Made for kids') || 'no';
  const synthetic = answer('Altered content');
  return (
    <details className="yt-section lvy-upload" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary aria-label="Upload to YouTube">Upload to <YouTubeIcon /></summary>
      <p className="small-text">Upload sends the title, description, tags and settings above, as they are in the file.</p>
      {!title.trim() && <p className="error small-text">The file has no title yet.</p>}
      {!synthetic && <p className="error small-text">Answer Altered content (Yes or No) in the file first.</p>}
      <div className="yt-grid">
        <label>
          Video
          <select value={video} onChange={(e) => setVideo(e.target.value)}>
            {piece.exports.map((f) => (
              <option key={f.path} value={f.path}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Thumbnail
          <select value={cover} onChange={(e) => setCover(e.target.value)}>
            <option value="">No custom thumbnail</option>
            {covers
              .filter((c) => /\.(png|jpe?g)$/i.test(c.name))
              .map((c) => (
                <option key={c.path} value={c.path}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Captions
          <select value={subtitle} onChange={(e) => setSubtitle(e.target.value)}>
            <option value="">No captions</option>
            {subtitles.map((s) => (
              <option key={s.path} value={s.path}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <VisibilityFields visibility={visibility} scheduledAt={scheduledAt} onVisibilityChange={setVisibility} onScheduledAtChange={setScheduledAt} />
        {playlists ? <PlaylistChoices playlists={playlists} selected={selected} setSelected={setSelected} /> : <p className="small-text">Loading playlists…</p>}
      </div>
      <Related longform={longform} />
      <button className="main-action"
        disabled={busy || !playlists || !title.trim() || !synthetic || (visibility === 'scheduled' && !fromLocalDateTimeInput(scheduledAt)) || ((!!subtitle || selected.length > 0) && !link.status?.captionAccess)}
        onClick={async () => {
          if (link.jobs?.some((j) => j.status === 'done') && !window.confirm('This project already has a video linked on YouTube. Upload another copy?')) return;
          setBusy(true);
          setError('');
          try {
            const job = await postJson<UploadJob>('/api/youtube/upload', {
              piece: piece.path,
              version,
              video,
              cover,
              subtitle,
              language,
              playlistIds: selected,
              title,
              description: value('Description'),
              tags: value('Tags').split(',').map((t) => t.trim()).filter(Boolean),
              privacy: visibility === 'scheduled' ? 'private' : visibility,
              publishAt: visibility === 'scheduled' ? fromLocalDateTimeInput(scheduledAt) : null,
              madeForKids: kids === 'yes',
              synthetic: synthetic === 'yes',
            });
            await link.refreshJobs();
            link.setMode(job.id);
            window.dispatchEvent(new CustomEvent('hq-video-status-changed', { detail: piece.path }));
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Upload
      </button>{' '}
      <span className="muted small-text">
        uses 1 of today’s 100 uploads{cover || subtitle || selected.length ? `, plus ${units((cover ? 50 : 0) + (subtitle ? 400 : 0) + 50 * selected.length)}` : ''}
      </span>
      {error && !(quotaUsedUp(quota) && isQuotaError(error)) && <p className="error">{plainYoutubeError(error, quota)}</p>}
    </details>
  );
}
