import { useEffect, useRef, useState } from 'react';
import type { VideoThumbnail } from '../../server/substack-thumbnail';
import { PublishChecklist, SubstackComparison } from './SubstackLive';
import { lockDocs, usePackagingDocs } from './PackagingDoc';
import { ThumbnailImport } from './ThumbnailImport';
import { NoThumbnail } from './NoThumbnail';
import { WritingBrief } from './WritingBrief';
import { DraftThumbnail } from './WritingImages';
import { WritingConversations } from './WritingConversations';
import { CopyDirectionControls, CopyDirectionFrame, localCopyDirection } from './CopyDirection';
import { LockSwitch } from './LockSwitch';
import { PackagingChoice } from './PackagingChoice';
import { VersionCompare } from './VersionCompare';
import { VersionNotes } from './VersionNotes';
import {
  fileStamp,
  fileUrl,
  getJson,
  openInExplorer,
  postJson,
  thumbUrl,
  type FileRef,
  type WritingDetail,
} from './api';

const THUMBNAIL_RE = /(^|\/)Thumbnail\.(png|jpe?g|webp)$/i;
const SUBSTACK_FILE_RE = /(^|\/)substack\.md$/i;

/**
 * A writing's Packaging\V01, V02... laid out like a video's: a Versions section (thumbnail on the left; Import
 * Thumbnail, the version buttons, folder, delete, clone, lock and notes on the right), then View and Compare Packaging.
 * Older versions are locked, like a video's: unlock one to change it.
 */
export function WritingPackaging({ piece, onChanged }: { piece: WritingDetail; onChanged: () => Promise<void> }) {
  const versions = piece.packaging; // drafts (D01...) first, then versions (V01...)
  const isDraftName = (name: string) => /^D\d+/i.test(name);
  const realVersions = versions.filter((v) => !isDraftName(v.name));
  const draftVersions = versions.filter((v) => isDraftName(v.name));
  const [chosen, setChosen] = useState<string | null>(null);
  const version = versions.find((v) => v.name === chosen) ?? realVersions.at(-1) ?? versions.at(-1) ?? null;
  const isDraft = !!version && isDraftName(version.name);
  // One version at most is unlocked, and it's the selected one. A version just made starts unlocked.
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const locked = !!version && unlocked !== version.path;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [madeImages, setMadeImages] = useState(0); // goes up when an image finishes, so Compare Thumbnails lists it
  const thumbnail = version?.covers.find((c) => THUMBNAIL_RE.test(c.name));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const makeVersion = (source?: string) => run(async () => {
    const made = await postJson<{ name: string; path: string }>('/api/writing/packaging/new-version', { id: piece.id, source });
    await onChanged();
    setChosen(made.name);
    setUnlocked(made.path);
  });
  const deleteVersion = () => {
    if (!version || !window.confirm(`Delete packaging ${isDraft ? 'draft' : 'version'} ${version.name}? It moves to HeartQuarters Trash with all its files. The writing and the other versions stay.`)) return;
    void run(async () => {
      await postJson('/api/packaging/trash-version', { piece: piece.id, source: version.path, root: 'writing' });
      setChosen(null);
      setUnlocked(null);
      await onChanged();
    });
  };
  const select = (name: string) => {
    setChosen(name);
    setUnlocked(null);
  };
  // The buttons for a group of versions or drafts, and what you can do with the selected one. A draft can't be cloned:
  // copy its fields into an unlocked version instead.
  const choices = (items: typeof versions, current: (typeof versions)[number]) => (
    <div className="versions">
      {items.map((v) => (
        <div key={v.path} className="version-choice">
          <button className={`version small ${v === current ? 'active' : ''}`} onClick={() => { if (v !== current) select(v.name); }}>{v.name}</button>
        </div>
      ))}
    </div>
  );
  const actions = (current: (typeof versions)[number], clone: boolean) => (
    <>
      <div className="versions version-actions">
        <button className="small" onClick={() => openInExplorer('writing', current.path)}>Open {current.name} Folder</button>
        <button className="small danger-outline" disabled={busy || locked} onClick={deleteVersion}>Delete {clone ? 'Version' : 'Draft'}</button>
        {clone && (
          <button className="small" disabled={busy} title={`Copies ${current.name}'s Substack.md into a new version. Add its own thumbnail there.`} onClick={() => void makeVersion(current.path)}>
            {busy ? 'Copying…' : `Clone ${current.name}`}
          </button>
        )}
        <LockSwitch locked={locked} name={current.name} onToggle={() => toggleLock(current.path)} />
      </div>
      <VersionNotes key={`notes-${current.path}`} version={current} locked={locked} root="writing" />
    </>
  );
  const toggleLock = (path: string) => {
    const v = versions.find((x) => x.path === path);
    if (!v) return;
    if (unlocked === path) return setUnlocked(null);
    setChosen(v.name);
    setUnlocked(path);
  };

  return (
    <>
      <details className="yt-section" open>
        <summary>Versions</summary>
        {/* Two columns: the thumbnail on the left; its versions, notes and folder buttons on the right. */}
        <div className="piece-body">
          <div className="piece-media">
            {thumbnail ? (
              <a className="cover-main" href={fileUrl('writing', thumbnail.path, fileStamp(thumbnail))} target="_blank" rel="noreferrer" title="Thumbnail (click for full size)">
                <img src={thumbUrl('writing', thumbnail.path, 640, fileStamp(thumbnail))} alt={`${version!.name} thumbnail`} />
              </a>
            ) : version && isDraft ? (
              <DraftThumbnail key={version.path} id={piece.id} draft={version.name} onChanged={() => { void onChanged(); setMadeImages((n) => n + 1); }} />
            ) : (
              <NoThumbnail ratio="1200 / 630" />
            )}
            <div className="versions piece-actions">
              <button className="small" onClick={() => openInExplorer('writing', piece.id)}>Open Writing Folder</button>
            </div>
          </div>

          <div className="piece-docs">
            {version && <ThumbnailImport key={version.path} piece={piece.id} version={version.path} versions={versions} locked={locked} onSaved={() => void onChanged()} root="writing" />}
            {!version && (
              <div>
                <p className="muted">No packaging yet.</p>
                <button disabled={busy} onClick={() => void makeVersion()}>{busy ? 'Creating…' : 'Create V01'}</button>
              </div>
            )}
            {version && realVersions.length > 0 && (
              <details className="yt-section version-drafts" open>
                <summary>Versions ({realVersions.length})</summary>
                {choices(realVersions, version)}
                {!isDraft && actions(version, true)}
              </details>
            )}
            {version && realVersions.length === 0 && (
              <div>
                <p className="muted">No versions yet, only drafts. Make V01, then copy the draft’s fields into it.</p>
                <button disabled={busy} onClick={() => void makeVersion()}>{busy ? 'Creating…' : 'Create V01'}</button>
              </div>
            )}
            {version && draftVersions.length > 0 && (
              <details className="yt-section version-drafts" open={realVersions.length === 0 || undefined}>
                <summary>Drafts ({draftVersions.length})</summary>
                {choices(draftVersions, version)}
                {isDraft && actions(version, false)}
              </details>
            )}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
      </details>
      {piece.drafts.length > 0 && <GenerateWritingPackaging id={piece.id} refreshKey={madeImages} onImageChanged={() => { void onChanged(); setMadeImages((n) => n + 1); }} onDrafts={async (first) => { await onChanged(); setMadeImages((n) => n + 1); if (first) { setChosen(first); setUnlocked(null); } }} />}
      <WritingThumbnailCompare id={piece.id} versions={versions} version={version} locked={locked} unlocked={unlocked} onToggleLock={toggleLock} onUsed={onChanged} sourcesKey={madeImages} />
      {version && <WritingPackagingCompare key={version.path} id={piece.id} versions={versions} version={version} locked={locked} unlocked={unlocked} onToggleLock={toggleLock} onChanged={onChanged} />}
      {version && !isDraft && <PublishChecklist key={`publish-${version.path}`} id={piece.id} version={version} locked={locked} thumbnail={thumbnail} hasMedia={piece.images.length > 0} onChanged={onChanged} />}
    </>
  );
}

/** The shapes Substack cuts one image into: the middle of the image is shown, never stretched. */
const SUBSTACK_CROPS = [
  { ratio: 1200 / 630, className: 'crop-wide', label: '1.91:1 · Post List and Social Previews' },
  { ratio: 3 / 2, className: 'crop-archive', label: '3:2 · Public Archive' },
];

/** The two ways a video's thumbnail can be used for Substack (server/substack-thumbnail.ts): the whole picture, or a 1.91:1 area of it. */
const THUMBNAIL_MODES = [
  { id: 'fit', label: 'Fit Whole Image' },
  { id: 'crop', label: 'Crop to 1.91:1' },
] as const;
type ThumbnailMode = (typeof THUMBNAIL_MODES)[number]['id'];

/** What an OutlinedImage can show: the whole image (nothing), a 1.91:1 area, the whole image on a blurred 3:2 canvas, or a 1.91:1 area on one. */
type ResultShape = 'crop' | 'fit' | 'cropblur';

/**
 * An image with an outline for each shape Substack shows of it that is ticked. By default it is the whole image; with
 * `result` it is a picture as it would be saved. A 'crop' (a 1.91:1 area) can be dragged up or down (or moved with the
 * arrow keys) to choose which part of the original is kept: `offset` is how far the picture has moved down (positive) or
 * up, as a share of the frame's height. The other shapes only show where `offset` has put the area.
 */
function OutlinedImage({ src, alt, shown, result, offset = 0, onOffset }: { src: string; alt: string; shown: string[]; result?: ResultShape; offset?: number; onOffset?: (offset: number) => void }) {
  const [natural, setNatural] = useState<number | null>(null);
  const drag = useRef<{ y: number; start: number } | null>(null);
  const wide = SUBSTACK_CROPS[0].ratio;
  const ratio = result === 'crop' ? wide : result ? 3 / 2 : natural;
  // The area can only move as far as the picture's spare height: the picture is that much taller than the 1.91:1 frame.
  const spare = (result === 'crop' || result === 'cropblur') && natural ? Math.max(0, wide / natural - 1) : 0;
  const limit = result === 'crop' ? spare / 2 : 0;
  const move = (next: number) => onOffset?.(Math.max(-limit, Math.min(limit, next)));
  const movable = !!result && !!onOffset && limit > 0;
  const position = { objectPosition: `50% ${(spare > 0 ? 0.5 - offset / spare : 0.5) * 100}%` };
  const picture = (className: string, style?: { objectPosition: string }) => (
    <img className={className} src={src} alt={alt} draggable={false} style={style} onLoad={(e) => setNatural(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
  );
  return (
    <span
      className={result ? `thumb-outlined thumb-result${movable ? ' thumb-movable' : ''}` : 'thumb-outlined'}
      style={result ? { aspectRatio: String(ratio) } : undefined}
      tabIndex={movable ? 0 : undefined}
      title={movable ? 'Drag up or down to move the picture' : undefined}
      onPointerDown={movable ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, start: offset }; } : undefined}
      onPointerMove={movable ? (e) => { if (drag.current) move(drag.current.start + (e.clientY - drag.current.y) / e.currentTarget.getBoundingClientRect().height); } : undefined}
      onPointerUp={movable ? () => { drag.current = null; } : undefined}
      onPointerCancel={movable ? () => { drag.current = null; } : undefined}
      onKeyDown={movable ? (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(offset + (e.key === 'ArrowDown' ? 0.01 : -0.01)); }
      } : undefined}
    >
      {(result === 'fit' || result === 'cropblur') && <img className="thumb-fit-bg" src={src} alt="" aria-hidden="true" draggable={false} />}
      {result === 'cropblur'
        ? <span className="thumb-window">{picture('thumb-result-crop', position)}</span>
        : picture(result === 'crop' ? 'thumb-result-crop' : result === 'fit' ? 'thumb-fit-fg' : 'thumb-whole', result === 'crop' ? position : undefined)}
      {ratio && SUBSTACK_CROPS.filter((c) => shown.includes(c.className)).map((c) => {
        // The part of this image that has the shape: full height when the image is wider, full width when it is taller.
        const width = ratio > c.ratio ? c.ratio / ratio : 1;
        const height = ratio > c.ratio ? 1 : ratio / c.ratio;
        return <span key={c.className} className={`crop-outline ${c.className}`} style={{ left: `${(1 - width) * 50}%`, top: `${(1 - height) * 50}%`, width: `${width * 100}%`, height: `${height * 100}%` }} />;
      })}
    </span>
  );
}

/**
 * Compare Thumbnails: the thumbnails of this writing's versions and of its related videos (each video's newest version
 * with one), one or two at a time, shown the way Substack cuts them (1.91:1 and 3:2). It copies like View and Compare
 * Packaging: with the selected, unlocked version on one side and a video's thumbnail on the other, choose the copy
 * direction, and the version's side becomes the result as it will be saved, with every control above it: how it is saved
 * (fitted whole or cropped), where (drag it), Apply Changes and Discard Changes. The engine keeps
 * the video's original in the version's Source folder and backs up any thumbnail it replaces.
 */
interface ThumbnailChoice {
  key: string;
  label: string;
  root: 'writing' | 'projects';
  /** null for the selected version when it has no thumbnail yet. */
  file: FileRef | null;
  video: VideoThumbnail | null;
}

function WritingThumbnailCompare({ id, versions, version, locked, unlocked, onToggleLock, onUsed, sourcesKey }: {
  id: string;
  /** Changes when an image was made for the writing, so its list of pictures to copy from is read again. */
  sourcesKey: number;
  versions: WritingDetail['packaging'];
  version: WritingDetail['packaging'][number] | null;
  locked: boolean;
  unlocked: string | null;
  onToggleLock: (path: string) => void;
  onUsed: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [videos, setVideos] = useState<VideoThumbnail[] | null>(null);
  const [left, setLeft] = useState('');
  const [right, setRight] = useState<string | null>(null); // null: pick one for me; '': nothing
  const [outlines, setOutlines] = useState(SUBSTACK_CROPS.map((c) => c.className)); // which outlines are drawn
  const [copy, setCopy] = useState(false); // a video's thumbnail is selected to go into the version
  const [mode, setMode] = useState<ThumbnailMode>('crop'); // the whole picture, or a 1.91:1 area of it
  const [blur, setBlur] = useState(true); // a crop is centred on a blurred background (off: saved on its own)
  // How far the 1.91:1 area was moved: the picture dragged down (positive) or up, as a share of the frame's height.
  const [offset, setOffset] = useState(0);
  const centre = () => setOffset(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError('');
    getJson<VideoThumbnail[]>(`/api/writing/video-thumbnails?id=${encodeURIComponent(id)}`).then(
      (list) => { if (active) setVideos(list); },
      (e: Error) => { if (active) setError(e.message); },
    );
    return () => { active = false; };
  }, [id, open, sourcesKey]);

  // The order is fixed, like View and Compare Packaging: the related videos' thumbnails first (before even any drafts), then
  // the writing's drafts, then its versions, oldest first. The lower one is always on the left. The selected version is
  // always there to choose, even with no thumbnail yet; other drafts and versions only with one.
  const current = version ? `version:${version.path}` : '';
  const choices: ThumbnailChoice[] = [
    ...(videos ?? []).map((t): ThumbnailChoice => ({ key: `video:${t.file.path}`, label: `${t.label} ${t.version}`, root: t.root, file: t.file, video: t })),
    ...versions.flatMap((v): ThumbnailChoice[] => {
      const file = v.covers.find((c) => THUMBNAIL_RE.test(c.name)) ?? null;
      return file || v.path === version?.path ? [{ key: `version:${v.path}`, label: v.name, root: 'writing', file, video: null }] : [];
    }),
  ];
  const keys = choices.map((c) => c.key);
  // A video's thumbnail starts on the left and the selected version on the right: the usual copy.
  const shownLeft = keys.includes(left) ? left : keys[0] ?? '';
  const later = keys.slice(keys.indexOf(shownLeft) + 1);
  const autoRight = later.includes(current) ? current : '';
  const shownRight = right !== null && (right === '' || later.includes(right)) ? right : autoRight;
  const leftOptions = keys.filter((_, i) => i < keys.length - 1 || keys.length === 1);
  const labelOf = (key: string) => choices.find((c) => c.key === key)?.label ?? key;
  const leftChoice = choices.find((c) => c.key === shownLeft);
  const rightChoice = choices.find((c) => c.key === shownRight);
  const currentThumbnail = version?.covers.find((c) => THUMBNAIL_RE.test(c.name));

  // Only the selected version can be copied into, and only from a video's thumbnail on the other side.
  const targetIsLeft = !!version && shownLeft === current;
  const targetIsRight = !!version && shownRight === current;
  const source = targetIsLeft ? rightChoice?.video && rightChoice : targetIsRight ? leftChoice?.video && leftChoice : null;
  const canCopy = !!source && !locked;
  const direction = copy && canCopy ? localCopyDirection(true, targetIsRight) : null;
  // What Apply Changes will make: the picture on the right shows it.
  const resultShape: ResultShape = mode === 'fit' ? 'fit' : blur ? 'cropblur' : 'crop';
  const resultWords = mode === 'fit' ? 'the whole picture centered on a blurred background' : blur ? 'the selected 1.91:1 area centered on a blurred background' : 'the selected 1.91:1 area, cropped';

  // A different pair starts with nothing selected and the area centred again.
  useEffect(() => { setCopy(false); setOffset(0); }, [shownLeft, shownRight]);

  const apply = async () => {
    if (!version || !source || !source.video || !source.file) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await postJson('/api/writing/packaging/use-video-thumbnail', {
        id, version: version.path, cover: source.file.path, mode, blur, offset: Math.round(offset * 10000) / 10000,
        expected: currentThumbnail ? { size: currentThumbnail.size, modified: currentThumbnail.modified } : undefined,
      });
      await onUsed();
      setCopy(false);
      centre();
      setMessage(`${version.name} now uses ${source.label}'s thumbnail: ${resultWords}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // The pair is laid out in rows, so the two pictures always start level: the names, then the controls (above the video's
  // original, where you choose what to keep), then the pictures. The original is dragged to choose the area; the version's
  // side shows what Apply Changes will make.
  const sourceKey = direction && source?.file && version ? source.key : '';
  const targetKey = sourceKey ? current : '';
  const hint = mode === 'fit'
    ? 'The whole thumbnail, centered on a blurred background, so nothing is cut in the public archive.'
    : `Drag the picture up or down to choose the 1.91:1 area to keep. ${blur ? 'The area is centered on a blurred background.' : 'The area is saved on its own, without a blurred background.'}`;
  const nameCell = (key: string) => (
    <div key={`name-${key}`}>
      <strong>{labelOf(key)}</strong>
      {key === sourceKey && <> <span className="muted small-text">{mode === 'fit' ? 'whole picture' : 'selected area'}</span></>}
      {key === targetKey && <> <span className="muted small-text">as saved</span></>}
    </div>
  );
  const controlsCell = (key: string) => (
    <div key={`controls-${key}`}>
      {key === sourceKey && (
        <>
          <div className="thumb-controls" role="group" aria-label="Use As">
            {THUMBNAIL_MODES.map((m) => (
              <button key={m.id} className={`version small ${mode === m.id ? 'active' : ''}`} disabled={busy} onClick={() => setMode(m.id)}>{m.label}</button>
            ))}
            <button className="small" disabled={busy || mode === 'fit' || offset === 0} onClick={centre}>Reset Position</button>
          </div>
          {mode === 'crop' && (
            <div className="thumb-controls">
              <label className="small-text"><input type="checkbox" checked={blur} disabled={busy} onChange={(e) => setBlur(e.target.checked)} /> Blurred Background</label>
            </div>
          )}
        </>
      )}
      {key === targetKey && (
        <div className="thumb-controls">
          <button disabled={busy} onClick={() => void apply()}>{busy ? 'Saving…' : 'Apply Changes'}</button>
        </div>
      )}
    </div>
  );
  const imageCell = (key: string) => {
    const c = choices.find((x) => x.key === key);
    if (!c) return <div key={`image-${key}`} />;
    const picture = (file: FileRef, root: ThumbnailChoice['root']) => thumbUrl(root, file.path, 480, fileStamp(file));
    // The video's original: drag it to choose the area (a crop), or see the whole picture (a fit).
    if (key === sourceKey && source?.file) {
      return (
        <div key={`image-${key}`}>
          <OutlinedImage src={picture(source.file, source.root)} alt={`${source.label}, the area to keep`} shown={[]} result={mode === 'crop' ? 'crop' : undefined} offset={offset} onOffset={mode === 'crop' ? setOffset : undefined} />
          <p className="muted small-text" style={{ margin: '0 0 0.3rem' }}>{hint}</p>
        </div>
      );
    }
    // The version: what Apply Changes will make.
    if (key === targetKey && source?.file && version) {
      return (
        <div key={`image-${key}`}>
          <OutlinedImage src={picture(source.file, source.root)} alt={`${source.label} as saved in ${version.name}`} shown={outlines} result={resultShape} offset={offset} />
          {currentThumbnail && <p className="muted small-text" style={{ margin: '0 0 0.3rem' }}>It replaces {version.name}’s current thumbnail; the old one moves to Thumbnail\Backups.</p>}
        </div>
      );
    }
    return (
      <div key={`image-${key}`}>
        {c.file ? (
          <a href={fileUrl(c.root, c.file.path, fileStamp(c.file))} target="_blank" rel="noreferrer" title="Full size">
            <OutlinedImage src={picture(c.file, c.root)} alt={`${c.label} thumbnail`} shown={outlines} />
          </a>
        ) : <NoThumbnail ratio="1200 / 630" width={480} />}
      </div>
    );
  };
  const sides = shownRight ? [shownLeft, shownRight] : [shownLeft];

  const toggle = () => { setCopy((on) => !on); setMessage(''); };

  return (
    <details className="yt-section" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Compare Thumbnails {videos && <span className="muted section-detail">{videos.length} to copy from</span>}</summary>
      {error && <p className="error" role="alert">{error}</p>}
      {open && !videos && !error && <p className="muted small-text">Loading…</p>}
      {videos && choices.length === 0 && <p className="muted">No thumbnails yet. Link a video under Related Videos, generate one above, or import one.</p>}
      {choices.length > 0 && (
        <>
          <p className="muted small-text">Substack never stretches an image. It cuts it to each place’s shape: 1.91:1 in your post list and in social previews (Substack recommends 1200 × 630), and 3:2 in the public archive. Substack chooses which part to keep itself, favoring faces and busy areas, so the boxes show the middle and the real edges can shift a little. The outlines (red and white dashes for 1.91:1, blue and black dashes for 3:2) show on every thumbnail, and on the result when you copy a video’s thumbnail into the version. The checkboxes below turn each outline on or off.</p>
          <div className="compare-columns">
            <div className="packaging-choice-field"><span>First Selection</span><PackagingChoice name="Thumbnail First Selection" value={shownLeft} options={leftOptions} label={labelOf} onChange={(k) => { setLeft(k); setRight(null); }} /></div>
            <div className="packaging-choice-field"><span>Compare With</span><PackagingChoice name="Thumbnail Compare With" value={shownRight} options={['', ...later]} label={(k) => (k ? labelOf(k) : 'Nothing')} onChange={setRight} /></div>
          </div>
          {/* The name of each side, with a lock switch under a version's, like View and Compare Packaging. */}
          <div className={shownRight ? 'compare-columns compare-names' : 'compare-names'}>
            {[leftChoice, shownRight ? rightChoice : undefined].flatMap((c) => (c ? [c] : [])).map((c) => (
              <div key={c.key} className="compare-name">
                <strong>{c.label}</strong>
                {!c.video && <LockSwitch locked={unlocked !== c.key.slice('version:'.length)} name={c.label} onToggle={() => onToggleLock(c.key.slice('version:'.length))} />}
              </div>
            ))}
          </div>
          <p className="small-text crop-legend">
            {SUBSTACK_CROPS.map((c) => (
              <label key={c.className}>
                <input type="checkbox" checked={outlines.includes(c.className)} onChange={(e) => setOutlines(e.target.checked ? [...outlines, c.className] : outlines.filter((n) => n !== c.className))} />
                {' '}<span className={`crop-key ${c.className}`} /> {c.label}
              </label>
            ))}
          </p>
          <div className="lvy-row-head">
            <span className="comparison-label"><strong>Thumbnail</strong>{direction && <span className="comparison-status comparison-waiting">Waiting to Apply</span>}</span>
            {shownRight && (
              <span className="comparison-actions">
                <CopyDirectionControls left={leftChoice?.label ?? 'Left'} right={rightChoice?.label ?? 'Right'} selected={direction} disabled={busy} showCopyRight={targetIsRight} showCopyLeft={targetIsLeft} canCopyRight={canCopy && targetIsRight} canCopyLeft={canCopy && targetIsLeft} copyRight={toggle} copyLeft={toggle} />
              </span>
            )}
          </div>
          <CopyDirectionFrame left={leftChoice?.label ?? 'Left'} right={rightChoice?.label ?? 'Right'} selected={direction}>
            <div className={shownRight ? 'compare-columns thumb-pair' : undefined}>
              {sides.map(nameCell)}
              {direction && sides.map(controlsCell)}
              {sides.map(imageCell)}
            </div>
          </CopyDirectionFrame>
          {shownRight && source && locked && version && <p className="lock-hint">Unlock {version.name} to copy a video’s thumbnail into it.</p>}
          {shownRight && !source && <p className="muted small-text">To copy, put the selected version ({version?.name ?? 'a version'}) on one side and a related video’s thumbnail, or a generated image, on the other.</p>}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </details>
  );
}

/**
 * Generate Packaging, like Video Projects': Write Brief, the top 3 packages, and Make Drafts. Each package and each chosen
 * image AI is a packaging Draft (D01, D02...) holding its Substack.md and its Thumbnail; the drafts appear at once and the
 * thumbnails arrive as they are made. Versions stay as they are: compare a draft with them below and copy fields or the
 * thumbnail in. The audience, comments and section stay Substack settings.
 */
function GenerateWritingPackaging({ id, refreshKey, onImageChanged, onDrafts }: { id: string; refreshKey: number; onImageChanged: () => void; onDrafts: (first?: string) => Promise<void> }) {
  const [briefOpen, setBriefOpen] = useState(false);
  return (
    <details className="yt-section" style={{ containerType: 'inline-size' }}>
      <summary>Generate Packaging</summary>
      <p className="muted small-text">The AIs write a brief from the draft and pick the top 3 packages: a title and a thumbnail that work as a pair, with the subtitle, search and social text and tags. Make Drafts then turns each package into a Draft (D01, D02…) with its Substack.md and a thumbnail. A draft is not a version: compare it in View and Compare Packaging and copy what you like into an unlocked version.</p>
      <details className="brief-area" open={briefOpen} onToggle={(e) => setBriefOpen(e.currentTarget.open)}>
        <summary>Brief, Top 3 and Make Drafts</summary>
        {briefOpen && (
          <>
            <WritingBrief id={id} onChanged={() => void onDrafts()} onDrafts={onDrafts} />
          </>
        )}
      </details>
      <WritingConversations id={id} refreshKey={refreshKey} onChanged={onImageChanged} />
    </details>
  );
}

/** The "Compare With" choice that is the post on Substack rather than a version. */
const SUBSTACK = 'substack';

/**
 * View and Compare Packaging, like a video's: view one version's Substack.md, or put two side by side and copy fields
 * (or the thumbnail) from one into the unlocked one. Substack can't be written to: choosing it under Compare With only reads the post.
 */
function WritingPackagingCompare({ id, versions, version, locked, unlocked, onToggleLock, onChanged }: {
  id: string;
  versions: WritingDetail['packaging'];
  version: WritingDetail['packaging'][number];
  locked: boolean;
  unlocked: string | null;
  onToggleLock: (path: string) => void;
  onChanged: () => Promise<void>;
}) {
  const withFile = versions.filter((v) => v.docs.some((d) => SUBSTACK_FILE_RE.test(d.name)));
  const order = withFile.map((v) => v.path);
  const [left, setLeft] = useState(version.path);
  const [right, setRight] = useState('');
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState(false);
  // Changing the selection loads the versions again, which would shrink the page and move the scroll position, so the
  // body keeps its height until the new versions are on screen (as in a video's View and Compare Packaging).
  const [heldHeight, setHeldHeight] = useState<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const file = version.docs.find((d) => SUBSTACK_FILE_RE.test(d.name));
  const loaded = usePackagingDocs(file ? [file] : [], 0, 'writing');
  const doc = locked ? lockDocs(loaded)[0] : loaded[0];
  const label = (path: string) => {
    const v = versions.find((x) => x.path === path);
    return v ? `${v.name} ${v.path === unlocked ? '🔓' : '🔒'}${v.path === version.path ? ' (Selected)' : ''}` : path;
  };
  const change = (side: 'left' | 'right', value: string) => {
    if (dirty && !window.confirm('You have unapplied changes. Discard them and change the comparison?')) return;
    const height = bodyRef.current?.offsetHeight ?? 0;
    if (height > 0) setHeldHeight(height);
    setDirty(false);
    if (side === 'left') {
      setLeft(value);
      if (right !== SUBSTACK && order.indexOf(right) <= order.indexOf(value)) setRight('');
    } else setRight(value);
  };
  const leftVersion = versions.find((v) => v.path === left);
  const shown = (right ? [left, right] : [left]).map((p) => versions.find((v) => v.path === p)).filter((v): v is typeof version => !!v);

  return (
    <details className="yt-section" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>View and Compare Packaging</summary>
      {!file ? <p className="muted">No Substack.md in {version.name}.</p> : (
        <>
          <div className="compare-columns">
            <div className="packaging-choice-field"><span>First Selection</span><PackagingChoice name="First Selection" value={left} options={order} label={label} onChange={(v) => change('left', v)} /></div>
            <div className="packaging-choice-field"><span>Compare With</span><PackagingChoice name="Compare With" value={right} options={['', SUBSTACK, ...order.slice(order.indexOf(left) + 1)]} label={(v) => (v === SUBSTACK ? 'Substack' : v ? label(v) : 'Nothing')} onChange={(v) => change('right', v)} /></div>
          </div>
          <div className={right ? 'compare-columns compare-names' : 'compare-names'}>
            {shown.map((v) => (
              <div key={v.path} className="compare-name">
                <strong>{v.name}</strong>
                <LockSwitch locked={unlocked !== v.path} name={v.name} onToggle={() => onToggleLock(v.path)} />
              </div>
            ))}
            {right === SUBSTACK && <div className="compare-name"><strong>Substack</strong></div>}
          </div>
          {right !== SUBSTACK && shown.length > 0 && !shown.some((v) => v.path === unlocked) && <p className="lock-hint">Unlock {shown.map((v) => v.name).join(' or ')} to edit it or copy into it.</p>}
          <div ref={bodyRef} style={heldHeight ? { minHeight: heldHeight } : undefined}>
            {right === SUBSTACK && leftVersion && doc ? (
              <SubstackComparison key={left} id={id} version={leftVersion} doc={doc} onDirty={setDirty} locked={unlocked !== left} thumbnail={leftVersion.covers.find((c) => /(^|\/)thumbnail\.(png|jpe?g)$/i.test(c.name))} onChanged={onChanged} />
            ) : doc ? (
              <VersionCompare key={`${left}|${right}|${unlocked ?? ''}`} versions={withFile} version={version} doc={doc} locked={locked} onChanged={() => void onChanged()} left={left} right={right} onDirty={setDirty} onReady={(ready) => { if (ready) setHeldHeight(null); }} root="writing" file={SUBSTACK_FILE_RE} />
            ) : <p className="muted">Loading Version…</p>}
          </div>
        </>
      )}
    </details>
  );
}
