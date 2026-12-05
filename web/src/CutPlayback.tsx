import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { YoutubeCut } from '../../server/projects';
import { cutElapsed, cutSeek, keptRanges, videoTime } from './cutTimeline';

/** Play the original file, with a second scrubber laid out on the uncut timeline. */
export function CutPlayback({ cut, src, thumbnail }: { cut: YoutubeCut; src: string; thumbnail: ReactNode }) {
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');
  const player = useRef<HTMLVideoElement>(null);
  const frame = useRef(0);
  const duration = cut.sourceDurationSeconds;
  const kept = keptRanges(duration, cut.removed);
  const first = kept[0].startSeconds;
  const total = cutElapsed(duration, kept);
  const rangeLabel = (start: number, end: number) => videoTime(start, true) + '–' + videoTime(end, true);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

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
    if (!video.paused) frame.current = requestAnimationFrame(watch);
  };
  const stop = () => {
    cancelAnimationFrame(frame.current);
    setStarted(false);
    setReady(false);
    setPosition(0);
    setError('');
  };

  return <>
    <div className="video-preview-frame">
      {started ? <>
        <video ref={player} className="inline-video" src={src} controls={ready} playsInline preload="metadata"
          disablePictureInPicture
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
            cancelAnimationFrame(frame.current);
            watch();
          }}
          onPause={() => cancelAnimationFrame(frame.current)}
          onSeeking={(event) => { if (ready) setPosition(adjust(event.currentTarget)); }}
          onTimeUpdate={(event) => { if (ready) setPosition(adjust(event.currentTarget)); }}
          onError={() => setError('This video could not be played in the browser.')}
        />
        <div className="video-preview-tools"><button type="button" onClick={stop}>■ Stop</button></div>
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
  </>;
}
