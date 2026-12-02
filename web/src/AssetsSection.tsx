import { useEffect, useRef, useState } from 'react';
import { fileStamp, fileUrl, formatSize, getJson, getText, openInExplorer } from './api';
import { parseSrt } from './srt';
import type { AssetFile, AssetGroup } from '../../server/piece-assets';

/**
 * Assets: the raw takes, B-Roll, graded B-Roll, motion graphics, audio and transcripts of a video, each playable or
 * readable here (server/piece-assets.ts lists them; the files come from /api/file, which lets a video seek). Videos
 * look like the video on a version: a picture with a play button, and the file's name and size under it. The list
 * is asked for when the section is first opened.
 */
/** What a writing can do with a video file: save a still of the moment shown, or copy the clip. Each returns what it saved: its name and the address to show it from. */
export interface Saved { name: string; src: string }
export interface AssetSaver {
  still: (file: AssetFile, seconds: number) => Promise<Saved>;
  clip: (file: AssetFile) => Promise<Saved>;
}

export function AssetsSection({ piece }: { piece: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="yt-section" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}>
      <summary>Assets</summary>
      {opened && <AssetsBody piece={piece} />}
    </details>
  );
}

/** The groups of a piece's assets (loaded when this is shown). With `save`, each video can give a still or a clip to a writing. */
export function AssetsBody({ piece, save }: { piece: string; save?: AssetSaver }) {
  const [groups, setGroups] = useState<AssetGroup[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setGroups(null);
    setError('');
    getJson<AssetGroup[]>(`/api/piece-assets?piece=${encodeURIComponent(piece)}`).then(
      (g) => { if (current) setGroups(g); },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [piece]);
  return (
    <>
      {error && <p className="error">{error}</p>}
      {!groups && !error && <p className="muted">Looking…</p>}
      {groups?.length === 0 && <p className="muted">No raw takes, B-Roll, audio, motion graphics or transcripts in this video's folder yet.</p>}
      {groups?.map((g) => <AssetGroupView key={g.id} group={g} save={save} />)}
    </>
  );
}

function AssetGroupView({ group, save }: { group: AssetGroup; save?: AssetSaver }) {
  const [selected, setSelected] = useState<AssetFile | null>(null);
  const summary = <summary>{group.title}<span className="muted">  {group.files.length} {group.files.length === 1 ? 'file' : 'files'}</span></summary>;
  if (group.kind !== 'text') {
    return (
      <details className="yt-section asset-group">
        {summary}
        <div className="asset-grid">{group.files.map((f) => (group.kind === 'video' ? <AssetVideo key={f.path} file={f} save={save} /> : <AssetAudio key={f.path} file={f} />))}</div>
      </details>
    );
  }
  return (
    <details className="yt-section asset-group">
      {summary}
      <div className="asset-list">
        {group.files.map((f) => (
          <button key={f.path} className={`small${selected?.path === f.path ? ' active' : ''}`} onClick={() => setSelected(f)} title={`${f.name} · ${formatSize(f.size)}`}>{f.name}</button>
        ))}
      </div>
      {selected && <AssetText key={selected.path} file={selected} />}
    </details>
  );
}

function AssetRow({ file, note }: { file: AssetFile; note?: string }) {
  return (
    <>
      <div className="export-row" title={file.name}>
        <span className="ellipsis">{file.name}</span>
        <span className="muted">{formatSize(file.size)}</span>
        <button className="small" onClick={() => { void openInExplorer('projects', file.path); }}>Show in Folder</button>
      </div>
      {note && <p className="muted asset-failed">{note}</p>}
    </>
  );
}

function AssetVideo({ file, save }: { file: AssetFile; save?: AssetSaver }) {
  const video = useRef<HTMLVideoElement>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [saveError, setSaveError] = useState('');
  const doSave = (what: () => Promise<Saved>) => {
    setSaving(true);
    setSaved(null);
    setSaveError('');
    what().then(setSaved, (e: Error) => setSaveError(e.message)).finally(() => setSaving(false));
  };
  const [playing, setPlaying] = useState(false);
  // 'original' until the browser can't play the file; then a browser-friendly copy is made (server/video-preview.ts).
  const [mode, setMode] = useState<'original' | 'making' | 'copy' | 'failed'>('original');
  const [problem, setProblem] = useState('');
  const original = fileUrl('projects', file.path, fileStamp(file));
  const copy = `/api/video-preview?root=projects&path=${encodeURIComponent(file.path)}&v=${encodeURIComponent(fileStamp(file))}`;
  const src = mode === 'copy' ? copy : original;
  const makeCopy = () => {
    if (mode !== 'original') { setMode('failed'); return; }
    setMode('making');
    // Asking for the copy waits while it is made, so wait with a header-only request, then play it.
    fetch(copy, { method: 'HEAD' }).then(
      (r) => { if (r.ok) setMode('copy'); else { setProblem('A preview could not be made.'); setMode('failed'); } },
      () => { setProblem('A preview could not be made.'); setMode('failed'); },
    );
  };
  const note = mode === 'making' ? 'Making a preview, because this browser can\'t play the original. This takes a little while the first time.'
    : mode === 'copy' ? 'This is a smaller preview; see-through parts show as grey. Show in Folder opens the original.'
    : mode === 'failed' ? `${problem || 'This browser can\'t play this file.'} Use Show in Folder to open it.` : '';
  return (
    <div className="video-preview">
      <div className="video-preview-frame">
        <video ref={video} key={mode === 'copy' ? 'copy' : 'original'} className="inline-video" src={playing ? src : `${src}#t=0.1`} controls={playing} autoPlay={playing} playsInline preload="metadata" onError={makeCopy} />
        {!playing && mode !== 'failed' && <button type="button" className="video-preview-play" aria-label={`Play ${file.name}`} onClick={() => setPlaying(true)}><span className="video-preview-play-icon" aria-hidden="true">▶</span></button>}
      </div>
      <AssetRow file={file} note={note} />
      {save && (
        <div className="asset-save">
          <button className="small" disabled={saving} onClick={() => doSave(() => save.still(file, video.current?.currentTime ?? 0))}>Save Still</button>
          <button className="small" disabled={saving} onClick={() => doSave(() => save.clip(file))}>Copy Clip</button>
        </div>
      )}
      {saved && (
        <div className="asset-saved">
          {/.png$/i.test(saved.name) && <a href={saved.src} target="_blank" rel="noreferrer" title="Open full size"><img src={saved.src} alt={saved.name} /></a>}
          <p className="muted asset-failed">Saved {saved.name} to this writing's Media folder. It is also under Images and Videos.</p>
        </div>
      )}
      {saveError && <p className="error asset-failed">{saveError}</p>}
    </div>
  );
}

function AssetAudio({ file }: { file: AssetFile }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="video-preview">
      <audio src={fileUrl('projects', file.path, fileStamp(file))} controls preload="metadata" onError={() => setFailed(true)} />
      <AssetRow file={file} note={failed ? "This browser can't play this file. Use Show in Folder to open it." : undefined} />
    </div>
  );
}

/** Subtitles as one line per cue with its time in front; any other text as paragraphs. */
function TranscriptText({ file, text }: { file: AssetFile; text: string }) {
  const cues = file.name.toLowerCase().endsWith('.srt') ? parseSrt(text) : [];
  return (
    <div className="asset-text">
      {cues.length > 0
        ? cues.map((c, i) => <div key={i} className="asset-cue"><span className="asset-time">{c.start}</span><span>{c.text}</span></div>)
        : text.split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => <p key={i}>{p.trim()}</p>)}
    </div>
  );
}

function AssetText({ file }: { file: AssetFile }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    getText('projects', file.path).then((t) => { if (current) setText(t); }, (e: Error) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [file.path]);
  return (
    <div className="asset-player">
      <AssetRow file={file} />
      {error ? <p className="error">{error}</p> : text === null ? <p className="muted">Loading…</p> : <TranscriptText file={file} text={text} />}
    </div>
  );
}
