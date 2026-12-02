import { useEffect, useState } from 'react';
import { fileStamp, fileUrl, formatSize, getJson, getText, openInExplorer } from './api';
import type { AssetFile, AssetGroup } from '../../server/piece-assets';

/**
 * Assets: the B-Roll, graded B-Roll, motion graphics, audio and transcripts of a video, each playable or readable
 * here (server/piece-assets.ts lists them; the files come from /api/file, which lets a video seek). The list is
 * asked for when the section is first opened.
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
  return (
    <details className="yt-section asset-group">
      <summary>{group.title}<span className="muted">  {group.files.length} {group.files.length === 1 ? 'file' : 'files'}</span></summary>
      {selected && <AssetPlayer key={selected.path} file={selected} kind={group.kind} />}
      <div className="asset-list">
        {group.files.map((f) => (
          <button key={f.path} className={`small${selected?.path === f.path ? ' active' : ''}`} onClick={() => setSelected(f)} title={`${f.name} · ${formatSize(f.size)}`}>
            {f.name}
          </button>
        ))}
      </div>
    </details>
  );
}

function AssetPlayer({ file, kind }: { file: AssetFile; kind: AssetGroup['kind'] }) {
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (kind !== 'text') return;
    let current = true;
    getText('projects', file.path).then((t) => { if (current) setText(t); }, (e: Error) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [kind, file.path]);
  const src = fileUrl('projects', file.path, fileStamp(file));
  return (
    <div className="asset-player">
      <div className="asset-player-bar">
        <strong>{file.name}</strong>
        <span className="muted">{formatSize(file.size)}</span>
        <button className="small" onClick={() => { void openInExplorer('projects', file.path); }}>Show in Folder</button>
      </div>
      {kind === 'video' && <video src={src} controls preload="metadata" onError={() => setFailed(true)} />}
      {kind === 'audio' && <audio src={src} controls preload="metadata" onError={() => setFailed(true)} />}
      {kind === 'text' && (error ? <p className="error">{error}</p> : <pre className="asset-text">{text ?? 'Loading…'}</pre>)}
      {failed && <p className="muted">This browser can't play this file (some motion graphics are made with a see-through background). Use Show in Folder to open it.</p>}
    </div>
  );
}
