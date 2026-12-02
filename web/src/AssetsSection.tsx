import { useEffect, useState } from 'react';
import { fileStamp, fileUrl, formatSize, getJson, getText, openInExplorer } from './api';
import type { AssetFile, AssetGroup } from '../../server/piece-assets';

/**
 * Assets: the raw takes, B-Roll, graded B-Roll, motion graphics, audio and transcripts of a video, each playable or
 * readable here (server/piece-assets.ts lists them; the files come from /api/file, which lets a video seek). Videos
 * look like the video on a version: a picture with a play button, and the file's name and size under it. The list
 * is asked for when the section is first opened.
 */
export function AssetsSection({ piece }: { piece: string }) {
  const [opened, setOpened] = useState(false);
  const [groups, setGroups] = useState<AssetGroup[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!opened) return;
    let current = true;
    setGroups(null);
    setError('');
    getJson<AssetGroup[]>(`/api/piece-assets?piece=${encodeURIComponent(piece)}`).then(
      (g) => { if (current) setGroups(g); },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [opened, piece]);
  const total = groups?.reduce((n, g) => n + g.files.length, 0);
  return (
    <details className="yt-section" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}>
      <summary>Assets{total !== undefined && <span className="muted">  {total} files</span>}</summary>
      {error && <p className="error">{error}</p>}
      {opened && !groups && !error && <p className="muted">Looking…</p>}
      {groups?.length === 0 && <p className="muted">No raw takes, B-Roll, audio, motion graphics or transcripts in this video's folder yet.</p>}
      {groups?.map((g) => <AssetGroupView key={g.id} group={g} />)}
    </details>
  );
}

function AssetGroupView({ group }: { group: AssetGroup }) {
  const [selected, setSelected] = useState<AssetFile | null>(null);
  const summary = <summary>{group.title}<span className="muted">  {group.files.length} {group.files.length === 1 ? 'file' : 'files'}</span></summary>;
  if (group.kind !== 'text') {
    return (
      <details className="yt-section asset-group">
        {summary}
        <div className="asset-grid">{group.files.map((f) => (group.kind === 'video' ? <AssetVideo key={f.path} file={f} /> : <AssetAudio key={f.path} file={f} />))}</div>
      </details>
    );
  }
  return (
    <details className="yt-section asset-group">
      {summary}
      {selected && <AssetText key={selected.path} file={selected} />}
      <div className="asset-list">
        {group.files.map((f) => (
          <button key={f.path} className={`small${selected?.path === f.path ? ' active' : ''}`} onClick={() => setSelected(f)} title={`${f.name} · ${formatSize(f.size)}`}>{f.name}</button>
        ))}
      </div>
    </details>
  );
}

function AssetRow({ file, failed }: { file: AssetFile; failed?: boolean }) {
  return (
    <>
      <div className="export-row" title={file.name}><span className="ellipsis">{file.name}</span><span className="muted">{formatSize(file.size)}</span></div>
      {failed && <p className="muted">This browser can't play this file (some motion graphics have a see-through background). <button className="small" onClick={() => { void openInExplorer('projects', file.path); }}>Show in Folder</button></p>}
    </>
  );
}

function AssetVideo({ file }: { file: AssetFile }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = fileUrl('projects', file.path, fileStamp(file));
  return (
    <div className="video-preview">
      <div className="video-preview-frame">
        <video className="inline-video" src={playing ? src : `${src}#t=0.1`} controls={playing} autoPlay={playing} playsInline preload="metadata" onError={() => setFailed(true)} />
        {!playing && !failed && <button type="button" className="video-preview-play" aria-label={`Play ${file.name}`} onClick={() => setPlaying(true)}><span className="video-preview-play-icon" aria-hidden="true">▶</span></button>}
      </div>
      <AssetRow file={file} failed={failed} />
    </div>
  );
}

function AssetAudio({ file }: { file: AssetFile }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="video-preview">
      <audio src={fileUrl('projects', file.path, fileStamp(file))} controls preload="metadata" onError={() => setFailed(true)} />
      <AssetRow file={file} failed={failed} />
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
      {error ? <p className="error">{error}</p> : <pre className="asset-text">{text ?? 'Loading…'}</pre>}
    </div>
  );
}
