import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FileRef, VideoExport, YoutubeCut } from '../../server/projects';
import { getText } from './api';
import { parseCues, type Cue } from './captionCompare';
import { cutElapsed, cutSeek, isRemovedTime, keptRanges, videoTime } from './cutTimeline';
import { cutPlayerPopOut, moveCutPlayer } from './cutPlayerPopOut';
import { captionAt, sourceTimedCaptions } from './playbackCaptions';

const readCaptions = (file?: FileRef) =>
  file ? getText('projects', file.path).then(parseCues) : Promise.resolve([]);

export function VideoPlayback({ file, src, thumbnail, cut, captionCut, captionsOn, toggleCaptions }: {
  file: VideoExport; src: string; thumbnail: ReactNode; cut?: YoutubeCut; captionCut?: YoutubeCut;
  captionsOn: boolean; toggleCaptions: () => void;
}) {
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [playThrough, setPlayThrough] = useState(false);
  const [cues, setCues] = useState<Cue[]>([]);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [poppedOut, setPoppedOut] = useState(false);
  const [host] = useState(() => {
    if (typeof document === 'undefined') return null;
    const element = document.createElement('div');
    element.className = 'cut-player';
    return element;
  });
  const home = useRef<HTMLDivElement>(null);
  const popup = useRef<Window | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const frame = useRef<{ view: Window; id: number } | null>(null);
  const skip = useRef(true);
  const originalCaptions = file.exportCaptions ?? (captionCut?.publishedCaptions ? undefined : file.captions);
  const publishedCaptions = originalCaptions ? undefined : captionCut?.publishedCaptions;
  const removedCaptions = originalCaptions ? undefined : captionCut?.removedCaptions;
  const hasCaptions = !!(originalCaptions || publishedCaptions || removedCaptions);
  const duration = cut?.sourceDurationSeconds ?? 0;
  const kept = cut ? keptRanges(duration, cut.removed) : [];
  const first = kept[0]?.startSeconds ?? 0;
  const total = cutElapsed(duration, kept);
  const reviewing = !!cut && isRemovedTime(position, cut.removed);
  const words = captionsOn ? captionAt(cues, position) : '';
  const rangeLabel = (start: number, end: number) => videoTime(start, true) + '–' + videoTime(end, true);

  useEffect(() => {
    if (!started || !captionsOn) return;
    let current = true;
    const load = async () => {
      if (originalCaptions) return readCaptions(originalCaptions);
      if (!captionCut) return [];
      const [published, removed] = await Promise.all([readCaptions(publishedCaptions), readCaptions(removedCaptions)]);
      return [...sourceTimedCaptions(published, keptRanges(captionCut.sourceDurationSeconds, captionCut.removed)), ...removed];
    };
    void load().then((result) => { if (current) setCues(result); },
      () => { if (current) { setCues([]); setError('Could not load captions for this export.'); } });
    return () => { current = false; };
  }, [started, captionsOn, originalCaptions, publishedCaptions, removedCaptions, captionCut]);

  useEffect(() => {
    if (!host) return;
    home.current?.append(host);
    const changed = () => setFullscreen(document.fullscreenElement === host);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (frame.current) frame.current.view.cancelAnimationFrame(frame.current.id);
      popup.current?.close();
      host.remove();
    };
  }, [host]);

  const cancelFrame = () => {
    if (frame.current) frame.current.view.cancelAnimationFrame(frame.current.id);
    frame.current = null;
  };
  const skipAtPlayhead = (video: HTMLVideoElement) => {
    const next = cutSeek(video.currentTime, kept);
    if (next.finished) video.pause();
    const time = Math.min(next.time, video.duration);
    if (Number.isFinite(time) && Math.abs(video.currentTime - time) > 0.001) video.currentTime = time;
  };
  const watch = () => {
    const video = player.current;
    if (!video || video.paused) return;
    if (cut && skip.current && !video.seeking) skipAtPlayhead(video);
    const view = video.ownerDocument.defaultView;
    if (cut && view && !video.paused) frame.current = { view, id: view.requestAnimationFrame(watch) };
  };
  const stop = () => {
    cancelFrame();
    setStarted(false);
    setReady(false);
    setPosition(0);
    setError('');
  };
  const scrub = (time: number) => {
    const video = player.current;
    if (!video || !cut) return;
    if (skip.current && isRemovedTime(time, cut.removed)) video.pause();
    video.currentTime = Math.min(time, video.duration);
    setPosition(video.currentTime);
  };
  const togglePlayThrough = () => {
    skip.current = !skip.current;
    setPlayThrough(!skip.current);
    const video = player.current;
    if (cut && skip.current && video && !video.paused) skipAtPlayhead(video);
  };

  const toggleFullscreen = async () => {
    if (!host) return;
    try {
      if (document.fullscreenElement === host) await document.exitFullscreen();
      else await host.requestFullscreen();
    } catch {
      setError('Could not open the player in full screen.');
    }
  };
  const popOut = async () => {
    const api = cutPlayerPopOut();
    if (!host || popup.current) return;
    let opened: Window | undefined;
    try {
      if (!api) {
        await player.current?.requestPictureInPicture();
        return;
      }
      opened = await api.requestWindow({ width: 680, height: 460 });
      if (!home.current?.isConnected) { opened.close(); return; }
      popup.current = opened;
      moveCutPlayer(host, home.current, opened, () => {
        popup.current = null;
        setPoppedOut(false);
        cancelFrame();
        watch();
      });
      setPoppedOut(true);
      cancelFrame();
      watch();
    } catch {
      opened?.close();
      popup.current = null;
      setError('Could not pop out the player.');
    }
  };
  const canPopOut = cutPlayerPopOut() || (!cut && !hasCaptions && typeof document !== 'undefined' && document.pictureInPictureEnabled);
  const movie = <>
    <div className="video-preview-frame">
      {started ? <>
        <video ref={player} className="inline-video" src={src} controls={ready} playsInline preload="metadata"
          disablePictureInPicture={!!cut || hasCaptions} controlsList="nofullscreen"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            if (cut && (!Number.isFinite(video.duration) || Math.abs(video.duration - duration) > 0.75)) {
              setError('This export’s duration differs from the saved cut. Choose Original to watch it.');
              return;
            }
            const start = skip.current ? first : 0;
            video.currentTime = start;
            setPosition(start);
            setReady(true);
            void video.play().catch(() => { /* The browser's Play button stays available. */ });
          }}
          onPlay={(event) => {
            const video = event.currentTarget;
            if (cut && skip.current && cutSeek(video.currentTime, kept).finished) video.currentTime = first;
            cancelFrame();
            watch();
          }}
          onPause={cancelFrame}
          onSeeking={(event) => {
            const video = event.currentTarget;
            if (cut && skip.current && isRemovedTime(video.currentTime, cut.removed)) video.pause();
            setPosition(video.currentTime);
          }}
          onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
          onError={() => setError('This video could not be played in the browser.')}
        />
        {words && <div className="playback-caption"><span>{words}</span></div>}
        {reviewing && <div className="removed-video-section"><span>Removed Section</span></div>}
      </> : (
        <button type="button" className="video-preview-play" aria-label={cut ? 'Play YouTube cut' : 'Play ' + file.name} onClick={() => setStarted(true)}>
          {thumbnail}<span className="video-preview-play-icon" aria-hidden="true">▶</span>
        </button>
      )}
    </div>
    {(started || cut || poppedOut || fullscreen) && <div className="versions playback-actions">
      {hasCaptions && <button type="button" aria-pressed={captionsOn} onClick={toggleCaptions}>Captions</button>}
      {cut && <button type="button" aria-pressed={playThrough} onClick={togglePlayThrough}>Play Through Cuts</button>}
      {!poppedOut && (started || fullscreen) && document.fullscreenEnabled && <button type="button" onClick={toggleFullscreen}>{fullscreen ? 'Exit Full Screen' : 'Full Screen'}</button>}
      {!fullscreen && (poppedOut || (started && canPopOut)) && (
        <button type="button" onClick={() => { if (poppedOut) popup.current?.close(); else void popOut(); }}>
          {poppedOut ? 'Return to Tab' : 'Pop Out'}
        </button>
      )}
      {started && <button type="button" onClick={stop}>Stop</button>}
    </div>}
    {cut && <div className="cut-timeline">
      <div className="cut-timeline-labels">
        <span>Original Timeline {videoTime(position)} / {videoTime(duration)}</span>
        <span>Cut Playback {videoTime(cutElapsed(position, kept))} / {videoTime(total)}</span>
      </div>
      <div className="cut-timeline-track">
        <div className="cut-timeline-rail" aria-hidden="true">
          {cut.removed.map(({ startSeconds, endSeconds }) => (
            <span key={startSeconds} style={{ left: startSeconds / duration * 100 + '%', width: (endSeconds - startSeconds) / duration * 100 + '%' }} />
          ))}
        </div>
        <input type="range" aria-label="Seek on the original timeline" aria-valuetext={videoTime(position)}
          min={0} max={duration} step="any" value={position} disabled={!ready}
          onChange={(event) => scrub(Number(event.target.value))}
        />
      </div>
      <p className="cut-timeline-ranges">
        <span aria-hidden="true" className="cut-timeline-key" /> Removed{' '}
        {cut.removed.map((range) => rangeLabel(range.startSeconds, range.endSeconds)).join(', ')}
      </p>
    </div>}
    {error && <p className="error">{error}</p>}
  </>;
  return <div ref={home}>
    {poppedOut && <button type="button" className="text-action" onClick={() => popup.current?.close()}>Bring Back Player</button>}
    {host ? createPortal(movie, host) : movie}
  </div>;
}
