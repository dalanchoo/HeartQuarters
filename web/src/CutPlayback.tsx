import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { YoutubeCut } from '../../server/projects';
import { cutElapsed, cutSeek, keptRanges, videoTime } from './cutTimeline';
import { cutPlayerPopOut, moveCutPlayer } from './cutPlayerPopOut';

/** Play the original file, with a second scrubber laid out on the uncut timeline. */
export function CutPlayback({ cut, src, thumbnail }: { cut: YoutubeCut; src: string; thumbnail: ReactNode }) {
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [poppedOut, setPoppedOut] = useState(false);
  const [host] = useState(() => {
    const element = document.createElement('div');
    element.className = 'cut-player';
    return element;
  });
  const home = useRef<HTMLDivElement>(null);
  const popup = useRef<Window | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const frame = useRef<{ view: Window; id: number } | null>(null);
  const duration = cut.sourceDurationSeconds;
  const kept = keptRanges(duration, cut.removed);
  const first = kept[0].startSeconds;
  const total = cutElapsed(duration, kept);
  const rangeLabel = (start: number, end: number) => videoTime(start, true) + '–' + videoTime(end, true);
  useEffect(() => {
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

  const adjust = (video: HTMLVideoElement, requested = video.currentTime, backwards = false) => {
    const next = cutSeek(requested, kept, backwards);
    if (next.finished) video.pause();
    const time = Math.min(next.time, video.duration);
    if (Number.isFinite(time) && Math.abs(video.currentTime - time) > 0.001) video.currentTime = time;
    return next.time;
  };
  const watch = () => {
    const video = player.current;
    if (!video || video.paused) return;
    if (!video.seeking) adjust(video);
    const view = video.ownerDocument.defaultView;
    if (view && !video.paused) frame.current = { view, id: view.requestAnimationFrame(watch) };
  };
  const stop = () => {
    cancelFrame();
    setStarted(false);
    setReady(false);
    setPosition(0);
    setError('');
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === host) await document.exitFullscreen();
      else await host.requestFullscreen();
    } catch {
      setError('Could not open the player in full screen.');
    }
  };
  const popOut = async () => {
    const api = cutPlayerPopOut();
    if (!api || popup.current) return;
    let opened: Window | undefined;
    try {
      opened = await api.requestWindow({ width: 640, height: 450 });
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

  return <div ref={home}>
    {poppedOut && <button type="button" className="text-action" onClick={() => popup.current?.close()}>Bring Back Player</button>}
    {createPortal(<>
    <div className="video-preview-frame">
      {started ? <>
        <video ref={player} className="inline-video" src={src} controls={ready} playsInline preload="metadata"
          disablePictureInPicture controlsList="nofullscreen"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            if (!Number.isFinite(video.duration) || Math.abs(video.duration - duration) > 0.75) {
              setError('This export’s duration differs from the saved cut. Choose Original to watch it.');
              return;
            }
            video.currentTime = first;
            setPosition(first);
            setReady(true);
            void video.play().catch(() => { /* The browser's Play button stays available. */ });
          }}
          onPlay={(event) => {
            const video = event.currentTarget;
            if (cutSeek(video.currentTime, kept).finished) video.currentTime = first;
            cancelFrame();
            watch();
          }}
          onPause={cancelFrame}
          onSeeking={(event) => { if (ready) setPosition(adjust(event.currentTarget)); }}
          onTimeUpdate={(event) => { if (ready) setPosition(adjust(event.currentTarget)); }}
          onError={() => setError('This video could not be played in the browser.')}
        />
        <div className="video-preview-tools">
          {!poppedOut && document.fullscreenEnabled && <button type="button" onClick={toggleFullscreen}>{fullscreen ? 'Exit Full Screen' : 'Full Screen'}</button>}
          {!fullscreen && (poppedOut || cutPlayerPopOut()) && (
            <button type="button" onClick={() => { if (poppedOut) popup.current?.close(); else void popOut(); }}>
              {poppedOut ? 'Return to Tab' : 'Pop Out'}
            </button>
          )}
          <button type="button" onClick={stop}>■ Stop</button>
        </div>
      </> : (
        <button type="button" className="video-preview-play" aria-label="Play YouTube cut" onClick={() => setStarted(true)}>
          {thumbnail}<span className="video-preview-play-icon" aria-hidden="true">▶</span>
        </button>
      )}
    </div>
    <div className="cut-timeline">
      <div className="cut-timeline-labels">
        <span>Original Timeline</span>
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
          onChange={(event) => {
            const time = Number(event.target.value);
            if (player.current) setPosition(adjust(player.current, time, time < position));
          }}
        />
      </div>
      <p className="cut-timeline-ranges">
        <span aria-hidden="true" className="cut-timeline-key" /> Removed{' '}
        {cut.removed.map((range) => rangeLabel(range.startSeconds, range.endSeconds)).join(', ')}
      </p>
    </div>
    {error && <p className="error">{error}</p>}
    </>, host)}
  </div>;
}
