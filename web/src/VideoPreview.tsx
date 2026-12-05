import { useEffect, useState } from 'react';
import { fileStamp, fileUrl, formatSize, thumbUrl, type FileRef } from './api';
import type { VideoExport, YoutubeCut } from '../../server/projects';
import { VideoPlayback } from './VideoPlayback';

/** Plays the selected export in the same space as its cover. */
export function VideoPreview({ exports, covers, poster, cut, captionCuts = [] }: {
  exports: VideoExport[]; covers: FileRef[]; poster?: { src: string; alt: string };
  cut?: { versionPath: string; details: YoutubeCut };
  captionCuts?: YoutubeCut[];
}) {
  const [selected, setSelected] = useState(exports[0]?.path ?? '');
  const [cutVersion, setCutVersion] = useState<string | null>(null);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const cutExport = cut && exports.find((item) => item.path === cut.details.sourcePath);
  const useCut = !!cutExport && cut?.versionPath === cutVersion;
  const current = useCut ? cutExport : exports.find((item) => item.path === selected);
  const cover = covers[0];
  const coverSrc = cover ? thumbUrl('projects', cover.path, 640, fileStamp(cover)) : poster?.src;
  const thumbnail = coverSrc && !coverFailed
    ? <img className="video-preview-cover" src={coverSrc} alt={cover?.name ?? poster?.alt ?? ''} onError={() => setCoverFailed(true)} />
    : <span className="video-preview-placeholder"><span aria-hidden="true">▧</span><span>No thumbnail</span></span>;
  useEffect(() => { setCoverFailed(false); }, [coverSrc]);
  useEffect(() => { if (!exports.some((item) => item.path === selected)) setSelected(exports[0]?.path ?? ''); }, [exports, selected]);
  const captionCut = useCut ? cut?.details : captionCuts.find((item) => item.sourcePath === current?.path);
  return <div className="video-preview">
    {cutExport && cut && <div className="versions video-playback-versions" role="group" aria-label="Video playback version">
      <button type="button" aria-pressed={!useCut} onClick={() => setCutVersion(null)}>Original</button>
      <button type="button" aria-pressed={useCut} onClick={() => setCutVersion(cut.versionPath)}>YouTube Cut</button>
    </div>}
    {current ? <VideoPlayback key={useCut ? cut?.versionPath : current.path} file={current} src={fileUrl('projects', current.path)}
      thumbnail={thumbnail} cut={useCut ? cut?.details : undefined} captionCut={captionCut}
      captionsOn={captionsOn} toggleCaptions={() => setCaptionsOn((value) => !value)} /> :
      <div className="video-preview-frame">{thumbnail}</div>}
    {exports.length > 1 && !useCut ? <label className="video-preview-select">Video <select value={selected} onChange={(e) => setSelected(e.target.value)}>{exports.map((item) => <option key={item.path} value={item.path}>{item.name} · {formatSize(item.size)}</option>)}</select></label> : current && <div className="export-row" title={current.name}><span className="ellipsis">{current.name}</span><span className="muted">{formatSize(current.size)}</span></div>}
    {covers.length > 0 && <div className="cover-stack">{covers.map((item, i) => <a key={`${item.path}-${fileStamp(item)}`} className="cover-extra" href={fileUrl('projects', item.path, fileStamp(item))} target="_blank" rel="noreferrer" title={`${item.name} (open full size)`}><img src={thumbUrl('projects', item.path, 240, fileStamp(item))} alt={`Open cover ${i + 1}: ${item.name}`} loading="lazy" /></a>)}</div>}
  </div>;
}
