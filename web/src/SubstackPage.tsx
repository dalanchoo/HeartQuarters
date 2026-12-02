import { useCallback, useEffect, useRef, useState } from 'react';
import { SidebarResizer } from './SidebarResizer';
import { DocumentEditor } from './DocumentEditor';
import type { SubmissionStatus, WritingSubmission } from '../../server/writing';
import type { VideoThumbnail } from '../../server/substack-thumbnail';
import { RelatedProjects } from './RelatedProjects';
import { SubstackIcon, SubstackOpenLink } from './SubstackIcon';
import { lockDocs, usePackagingDocs } from './PackagingDoc';
import { ThumbnailImport } from './ThumbnailImport';
import { NoThumbnail } from './NoThumbnail';
import { DraftThumbnail, FacePicker, ThumbnailChanges } from './WritingImages';
import type { PackagingBatchJob } from '../../server/substack-batch';
import { AiSelect, aiName, useAiFor } from './AiChoice';
import { CopyDirectionControls, CopyDirectionFrame, localCopyDirection } from './CopyDirection';
import { LockSwitch } from './LockSwitch';
import { PackagingChoice } from './PackagingChoice';
import { VersionCompare } from './VersionCompare';
import { VersionNotes } from './VersionNotes';
import {
  fileStamp,
  fileUrl,
  formatSize,
  getJson,
  openInExplorer,
  postJson,
  replaceHash,
  thumbUrl,
  type FileRef,
  type WritingDetail,
  type WritingSummary,
} from './api';

interface Section {
  section: string;
  pieces: WritingSummary[];
}

// The selected piece is kept in the address: #Substack/My Journey/2022-02 – Kinbaku
function pieceFromHash(): string | null {
  const rest = location.hash.slice(1).split('/').slice(1).join('/');
  return rest ? decodeURIComponent(rest) : null;
}

export function SubstackPage() {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [selected, setSelected] = useState<string | null>(pieceFromHash);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const selectedRef = useRef(selected);
  const dirty = useRef(false);
  const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  const canLeaveDraft = useCallback(() => !dirty.current ||
    window.confirm('You have unsaved changes to this draft. Discard them and open another piece or draft?'), []);

  useEffect(() => {
    getJson<Section[]>('/api/writing').then(setSections, (e) => setError(e.message));
    // Another tab's address isn't for this page: it stays as it was while hidden.
    const onHash = () => {
      if (!/^#Substack(\/|$)/.test(location.hash)) return;
      const next = pieceFromHash();
      if (next === selectedRef.current) return;
      if (!canLeaveDraft()) {
        replaceHash(selectedRef.current ? `#Substack/${encodeURIComponent(selectedRef.current)}` : '#Substack');
        return;
      }
      selectedRef.current = next;
      setSelected(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [canLeaveDraft]);

  return (
    <div className="split">
      <aside className="sidebar">
        <div className="sidebar-actions">
          <button className="small" disabled={!sections} onClick={() => setCreating(true)}>+ New Writing</button>
        </div>
        {error && <p className="error">{error}</p>}
        {!sections && !error && <p className="muted">Loading…</p>}
        {sections?.map((s) => (
          // Closed until opened, like the Video Projects groups; the one holding the open writing starts open.
          <details key={s.section} className="sidebar-section" open={s.pieces.some((p) => p.id === selected) || undefined}>
            <summary>
              {s.section} <span className="muted">({s.pieces.length})</span>
            </summary>
            <div className="tree-children">
              {s.pieces.map((p) => (
                <a
                  key={p.id}
                  href={`#Substack/${encodeURIComponent(p.id)}`}
                  className={`project-link ${p.id === selected ? 'active' : ''}`}
                >
                  {p.date && <span className="num">{p.date}</span>}
                  <span className="title">{p.title}</span>
                  {p.draftCount === 0 && <span className="muted" title="No drafts">–</span>}
                </a>
              ))}
            </div>
          </details>
        ))}
      </aside>
      <SidebarResizer />
      <section className="content">
        {selected ? <PieceView key={selected} id={selected} canLeaveDraft={canLeaveDraft} setDirty={setDirty} />
          : <p className="muted">Pick a piece on the left.</p>}
      </section>
      {creating && sections && (
        <NewWritingDialog
          sections={sections.map((s) => s.section)}
          onClose={() => setCreating(false)}
          onCreated={async (piece) => {
            try {
              setSections(await getJson<Section[]>('/api/writing'));
              setError(null);
            } catch (e) {
              setSections((current) => current?.map((s) =>
                s.section === piece.section ? { ...s, pieces: [piece, ...s.pieces] } : s,
              ) ?? null);
              setError(e instanceof Error ? e.message : String(e));
            }
            location.hash = `#Substack/${encodeURIComponent(piece.id)}`;
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

function NewWritingDialog({ sections, onClose, onCreated }: {
  sections: string[];
  onClose: () => void;
  onCreated: (piece: WritingSummary) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [section, setSection] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      await onCreated(await postJson<WritingSummary>('/api/writing/create', { title, section, eventDate }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="modal card" aria-labelledby="new-writing-heading" onCancel={(e) => {
      e.preventDefault();
      if (!busy) onClose();
    }}>
      <h3 id="new-writing-heading">New Writing</h3>
      <form onSubmit={(e) => { e.preventDefault(); if (!busy) void create(); }}>
        <fieldset disabled={busy} className="modal-fields">
          <label className="small-text muted" htmlFor="writing-title">Working Title</label>
          <input id="writing-title" className="text-input" value={title} onChange={(e) => setTitle(e.target.value)}
            maxLength={150} autoFocus required />
          <label className="small-text muted" htmlFor="writing-section">Section</label>
          <select id="writing-section" className="text-input" value={section} onChange={(e) => setSection(e.target.value)} required>
            <option value="">Choose a Section</option>
            {sections.map((s) => <option key={s}>{s}</option>)}
          </select>
          <label className="small-text muted" htmlFor="writing-date">Event Date (Optional)</label>
          <input id="writing-date" className="text-input" value={eventDate} onChange={(e) => setEventDate(e.target.value)}
            maxLength={10} placeholder="YYYY-MM or YYYY-MM-DD" />
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="small" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy || !title.trim() || !section}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </dialog>
  );
}

function PieceView({ id, canLeaveDraft, setDirty }: {
  id: string;
  canLeaveDraft: () => boolean;
  setDirty: (dirty: boolean) => void;
}) {
  const [piece, setPiece] = useState<WritingDetail | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSaved, setLinkSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false; // set when you pick another piece before this one has loaded
    setPiece(null);
    setError(null);
    setUrl('');
    setLinkError(null);
    setLinkSaved(false);
    getJson<WritingDetail>(`/api/writing/piece?id=${encodeURIComponent(id)}`).then(
      (p) => {
        if (stale) return;
        setPiece(p);
        setDraft(p.drafts[0]?.path ?? null);
        setUrl(p.substackUrl ?? '');
      },
      (e) => !stale && setError(e.message),
    );
    return () => {
      stale = true;
    };
  }, [id]);

  // Reads the writing again after a packaging change, keeping the open draft as it is.
  const refresh = useCallback(async () => {
    const p = await getJson<WritingDetail>(`/api/writing/piece?id=${encodeURIComponent(id)}`);
    setPiece((prev) => (prev && prev.id === p.id ? p : prev));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!piece) return <p className="muted">Loading…</p>;

  const hasMedia = piece.videos.length > 0 || piece.images.length > 0;
  const hasDrafts = piece.drafts.length > 0 || piece.googleDocs.length > 0;
  const showDraftChoices = piece.drafts.length > 1 || piece.googleDocs.length > 0;
  const saveLink = async () => {
    setSavingLink(true);
    setLinkError(null);
    setLinkSaved(false);
    try {
      const saved = await postJson<{ substackUrl: string }>('/api/writing/link', { id: piece.id, url });
      setPiece((prev) => (prev ? { ...prev, substackUrl: saved.substackUrl } : prev));
      setUrl(saved.substackUrl);
      setLinkSaved(true);
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingLink(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <h1>
          {piece.date && <span className="num">{piece.date}</span>} {piece.title}
          <span className="h1-note">{piece.section}</span>
        </h1>
        <button className="small" onClick={() => openInExplorer('writing', piece.id)}>
          Open Folder
        </button>
      </div>

      <div className="card">
        {/* Like a video's YouTube section: collapsed, with the platform's icon as its heading. */}
        <details className="yt-section">
          <summary aria-label="Substack" title="Substack"><SubstackIcon /></summary>
          <p className="muted small-text" style={{ margin: '0.3rem 0' }}>
            {piece.substackUrl ? 'Published on Substack' : 'Not linked to a Substack post yet'}
          </p>
          <div className="yt-linkbar-row">
            <input
              className="yt-link-input"
              aria-label="Substack Link"
              value={url}
              disabled={savingLink}
              onChange={(e) => { setUrl(e.target.value); setLinkError(null); setLinkSaved(false); }}
              placeholder="Paste the Substack post link"
            />
            <button
              className="small"
              disabled={savingLink || !url.trim() || url.trim() === (piece.substackUrl ?? '')}
              onClick={() => void saveLink()}
            >
              {savingLink ? 'Saving…' : piece.substackUrl ? 'Change Link' : 'Save Link'}
            </button>
            {piece.substackUrl && <SubstackOpenLink href={piece.substackUrl} />}
          </div>
          {linkError && <p className="error small-text" style={{ margin: '0.3rem 0 0' }}>{linkError}</p>}
          {linkSaved && <p className="muted small-text" style={{ margin: '0.3rem 0 0' }}>Saved to Substack Link.txt.</p>}
        </details>

        {!piece.id.includes('/@') && <RelatedProjects key={piece.id} from="writing" id={piece.id} />}

        {/* Right after Related Videos, full width: the drafts (closed until opened, like every section but Versions). */}
        <>
          {(!hasDrafts || showDraftChoices) && <h4>Drafts</h4>}
          {!hasDrafts && <p className="muted">No drafts in this folder.</p>}
          {showDraftChoices && (
            <div className="versions">
              {piece.drafts.map((d) => (
                <button
                  key={d.path}
                  className={`version small ${d.path === draft ? 'active' : ''}`}
                  onClick={() => { if (d.path !== draft && canLeaveDraft()) setDraft(d.path); }}
                >
                  {d.name.split('/').pop()?.replace(/\.docx$/i, '')}
                </button>
              ))}
              {piece.googleDocs.map((g) => (
                <a key={g.url} className="button-link small" href={g.url} target="_blank" rel="noreferrer">
                  {g.name} ↗ <span className="muted">Google Doc</span>
                </a>
              ))}
            </div>
          )}
          {draft && (
            <>
              <DocumentEditor
                key={draft}
                label="Draft"
                reviewLabel="Substack Draft"
                windowTitle={`Draft — ${piece.title}`}
                endpoint="/api/writing/draft"
                idField="path"
                documentId={draft}
                onDirtyChange={setDirty}
              >
                <div className="draft-actions">
                  <button className="small" onClick={() => openInExplorer('writing', draft)}>Select in Explorer</button>
                </div>
                <p className="muted small-text">Save keeps the editor’s formatting. The first save also keeps the original Word file as a .docx.bak copy.</p>
              </DocumentEditor>
            </>
          )}
        </>

        {!piece.id.includes('/@') && <WritingPackaging key={piece.id} piece={piece} onChanged={refresh} />}

        {(piece.submissions.length > 0) && (
          <Submissions id={piece.id} initial={piece.submissions} loadError={piece.submissionStatusError} />
        )}

        {/* Above the draft, collapsed like the other sections: the photos and videos used in the writing. */}
        {hasMedia && (
          <details className="yt-section">
            <summary>
              Images and Videos{' '}
              <span className="muted">
                {[piece.images.length && `${piece.images.length} ${piece.images.length === 1 ? 'image' : 'images'}`,
                  piece.videos.length && `${piece.videos.length} ${piece.videos.length === 1 ? 'video' : 'videos'}`].filter(Boolean).join(' · ')}
              </span>
            </summary>
            {piece.videos.length > 0 && (
              <>
                <h4>Videos ({piece.videos.length})</h4>
                <VideoList files={piece.videos} />
              </>
            )}
            {piece.images.length > 0 && (
              <>
                <h4>Images ({piece.images.length})</h4>
                <ImageGrid files={piece.images} />
              </>
            )}
          </details>
        )}

        {piece.references.length > 0 && <References files={piece.references} />}
      </div>
    </div>
  );
}

const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  unrecorded: 'Unrecorded',
  submitted: 'Submitted',
  accepted: 'Accepted',
  'not-accepted': 'Not Accepted',
  published: 'Published',
};

function Submissions({ id, initial, loadError }: {
  id: string;
  initial: WritingSubmission[];
  loadError?: string;
}) {
  const [submissions, setSubmissions] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(path: string, status: SubmissionStatus) {
    setSaving(true);
    setError('');
    try {
      const saved = await postJson<{ status: SubmissionStatus }>('/api/writing/submission/status', { id, path, status });
      setSubmissions((current) => current.map((file) => file.path === path ? { ...file, status: saved.status } : file));
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="yt-section">
      <summary>Submissions <span className="muted section-detail">{submissions.length}</span></summary>
      {(error || loadError) && <p className="error" role="alert">{error || loadError}</p>}
      <ul className="related-project-list">
        {submissions.map((file) => (
          <li key={file.path} className="yt-linkbar-row">
            <span>{file.name}</span>
            <select aria-label={`Status for ${file.name}`} value={file.status} disabled={saving || !!loadError}
              onChange={(e) => void save(file.path, e.target.value as SubmissionStatus)}>
              {Object.entries(SUBMISSION_STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
            <button type="button" className="small" onClick={() => openInExplorer('writing', file.path)}>Select in Explorer</button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The Reference folder: brainstorms, transcripts and other material behind the post. */
function References({ files }: { files: FileRef[] }) {
  return (
    <details className="yt-section">
      <summary>Reference <span className="muted section-detail">{files.length} {files.length === 1 ? 'file' : 'files'}</span></summary>
      <ul className="related-project-list">
        {files.map((file) => (
          <li key={file.path} className="yt-linkbar-row">
            <span>{file.name}</span>
            <span className="muted">{formatSize(file.size)}</span>
            <button type="button" className="small" onClick={() => openInExplorer('writing', file.path)}>Select in Explorer</button>
          </li>
        ))}
      </ul>
    </details>
  );
}

const THUMBNAIL_RE = /(^|\/)Thumbnail\.(png|jpe?g|webp)$/i;

const SUBSTACK_FILE_RE = /(^|\/)substack\.md$/i;

/**
 * A writing's Packaging\V01, V02... laid out like a video's: a Versions section (thumbnail on the left; Import
 * Thumbnail, the version buttons, folder, delete, clone, lock and notes on the right), then View and Compare Packaging.
 * Older versions are locked, like a video's: unlock one to change it.
 */
function WritingPackaging({ piece, onChanged }: { piece: WritingDetail; onChanged: () => Promise<void> }) {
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
      {piece.drafts.length > 0 && <GenerateWritingPackaging id={piece.id} onDrafts={async (first) => { await onChanged(); setMadeImages((n) => n + 1); if (first) { setChosen(first); setUnlocked(null); } }} />}
      {piece.drafts.length > 0 && <ThumbnailChanges id={piece.id} refreshKey={madeImages} onChanged={() => { void onChanged(); setMadeImages((n) => n + 1); }} />}
      <WritingThumbnailCompare id={piece.id} versions={versions} version={version} locked={locked} unlocked={unlocked} onToggleLock={toggleLock} onUsed={onChanged} sourcesKey={madeImages} />
      {version && <WritingPackagingCompare key={version.path} versions={versions} version={version} locked={locked} unlocked={unlocked} onToggleLock={toggleLock} onChanged={onChanged} />}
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
 * Generate Packaging, like Video Projects' Make All Drafts: the text AI writes several options (title, subtitle, SEO and
 * social text, post URL, tags, and the thumbnail text and idea that pair with the title), and each chosen image AI makes
 * each option's thumbnail. Every option and image AI is a packaging Draft (D01, D02...) holding its Substack.md and its
 * Thumbnail; the drafts appear as soon as the text is back and the thumbnails arrive as they are made. Versions stay as
 * they are: compare a draft with them below and copy fields or the thumbnail in. The audience, comments and section stay
 * Substack settings.
 */
function GenerateWritingPackaging({ id, onDrafts }: { id: string; onDrafts: (first?: string) => Promise<void> }) {
  const [ai, setAi] = useAiFor('substack-packaging');
  const [imageAis, setImageAis] = useState<('codex' | 'gemini')[]>(['codex', 'gemini']);
  const [count, setCount] = useState(3);
  const [photo, setPhoto] = useState('');
  const [job, setJob] = useState<PackagingBatchJob | null>(null);
  const [error, setError] = useState('');
  // What the page was last told: how many drafts exist and how many have their thumbnail, so each new draft or
  // finished thumbnail refreshes the writing once. What was made before this page was opened is not announced.
  const told = useRef('');
  const working = job?.state === 'asking' || job?.state === 'making';
  const progress = (j: PackagingBatchJob | null) => `${j?.drafts.length ?? 0}:${j?.drafts.filter((d) => d.state !== 'making').length ?? 0}`;
  const apply = (j: PackagingBatchJob | null) => {
    setJob(j);
    const now = progress(j);
    if (now === told.current) return;
    const first = j && j.drafts.length > 0 && told.current.startsWith('0:') ? j.drafts[0].draft : undefined;
    told.current = now;
    void onDrafts(first);
  };
  const load = (isActive: () => boolean = () => true) =>
    getJson<PackagingBatchJob | null>(`/api/writing/packaging/batch?id=${encodeURIComponent(id)}`).then((j) => { if (isActive()) apply(j); }, (e: Error) => { if (isActive()) setError(e.message); });

  useEffect(() => {
    let active = true;
    void getJson<PackagingBatchJob | null>(`/api/writing/packaging/batch?id=${encodeURIComponent(id)}`).then((j) => { if (active) { setJob(j); told.current = progress(j); } }, () => {});
    return () => { active = false; };
  }, [id]);
  useEffect(() => {
    if (!working) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 4000);
    return () => { active = false; clearInterval(timer); };
  }, [working, id]);

  const generate = () => {
    setError('');
    told.current = '0:0';
    postJson<PackagingBatchJob>('/api/writing/packaging/generate-batch', { id, textAi: ai, imageAis, count, photo }).then(setJob, (e: Error) => setError(e.message));
  };
  const toggleAi = (name: 'codex' | 'gemini', on: boolean) => setImageAis((list) => (on ? [...list.filter((a) => a !== name), name] : list.filter((a) => a !== name)));
  const total = count * Math.max(1, imageAis.length);

  return (
    <details className="yt-section">
      <summary>Generate Packaging {job && <span className="muted section-detail">{job.state === 'asking' || job.state === 'making' ? 'Working…' : `${job.drafts.length} ${job.drafts.length === 1 ? 'draft' : 'drafts'} made`}</span>}</summary>
      <p className="muted small-text">The text AI reads the draft and writes {count} {count === 1 ? 'option' : 'options'}. Each is a Draft (D01, D02…) with a Substack.md and, if you choose an image AI, a thumbnail made to go with its title. It takes a few minutes. A draft is not a version: compare it in View and Compare Packaging and copy what you like into an unlocked version.</p>
      <div className="yt-linkbar-row">
        <button disabled={working} onClick={generate}>{working ? 'Generating…' : `Generate ${total} ${total === 1 ? 'Draft' : 'Drafts'}`}</button>
        <AiSelect value={ai} onChange={setAi} disabled={working ? { claude: 'Working…', codex: 'Working…', gemini: 'Working…' } : {}} title="Which AI writes the packaging text" label="Text By" />
        <label className="small-text">Options <select value={count} disabled={working} onChange={(e) => setCount(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
      </div>
      <div className="yt-linkbar-row">
        <span className="small-text">Thumbnails By</span>
        <label className="small-text"><input type="checkbox" checked={imageAis.includes('codex')} disabled={working} onChange={(e) => toggleAi('codex', e.target.checked)} /> ChatGPT</label>
        <label className="small-text"><input type="checkbox" checked={imageAis.includes('gemini')} disabled={working} onChange={(e) => toggleAi('gemini', e.target.checked)} /> Gemini</label>
        {imageAis.length === 0 && <span className="muted small-text">No thumbnails: text only.</span>}
      </div>
      {imageAis.length > 0 && <FacePicker value={photo} onChange={setPhoto} />}
      {error && <p className="error" role="alert">{error}</p>}
      {job && (
        <div className="small-text">
          {job.state === 'asking' && <p className="brief-working">{aiName(job.textAi)} is writing {job.count} {job.count === 1 ? 'option' : 'options'}…</p>}
          {job.state === 'failed' && <p className="error" role="alert">{job.error}</p>}
          {job.drafts.map((d) => (
            <p key={d.draft} style={{ margin: '0.15rem 0' }}>
              <strong>{d.draft}</strong> · Option {d.option} · {d.title}{' '}
              {d.ai ? (
                d.state === 'making' ? <span className="muted">{aiName(d.ai)} is making the thumbnail…</span>
                  : d.state === 'failed' ? <span className="error">{aiName(d.ai)}’s thumbnail didn’t finish: {d.error}</span>
                    : <span className="muted">Thumbnail by {aiName(d.ai)}</span>
              ) : <span className="muted">Text only</span>}
            </p>
          ))}
        </div>
      )}
    </details>
  );
}

/**
 * View and Compare Packaging, like a video's: view one version's Substack.md, or put two side by side and copy fields
 * (or the thumbnail) from one into the unlocked one. Substack can't be written to, so there's no Substack column.
 */
function WritingPackagingCompare({ versions, version, locked, unlocked, onToggleLock, onChanged }: {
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
      if (order.indexOf(right) <= order.indexOf(value)) setRight('');
    } else setRight(value);
  };
  const shown = (right ? [left, right] : [left]).map((p) => versions.find((v) => v.path === p)).filter((v): v is typeof version => !!v);

  return (
    <details className="yt-section" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>View and Compare Packaging</summary>
      {!file ? <p className="muted">No Substack.md in {version.name}.</p> : (
        <>
          <div className="compare-columns">
            <div className="packaging-choice-field"><span>First Selection</span><PackagingChoice name="First Selection" value={left} options={order} label={label} onChange={(v) => change('left', v)} /></div>
            <div className="packaging-choice-field"><span>Compare With</span><PackagingChoice name="Compare With" value={right} options={['', ...order.slice(order.indexOf(left) + 1)]} label={(v) => (v ? label(v) : 'Nothing')} onChange={(v) => change('right', v)} /></div>
          </div>
          <div className={right ? 'compare-columns compare-names' : 'compare-names'}>
            {shown.map((v) => (
              <div key={v.path} className="compare-name">
                <strong>{v.name}</strong>
                <LockSwitch locked={unlocked !== v.path} name={v.name} onToggle={() => onToggleLock(v.path)} />
              </div>
            ))}
          </div>
          {shown.length > 0 && !shown.some((v) => v.path === unlocked) && <p className="lock-hint">Unlock {shown.map((v) => v.name).join(' or ')} to edit it or copy into it.</p>}
          <div ref={bodyRef} style={heldHeight ? { minHeight: heldHeight } : undefined}>
            {doc ? (
              <VersionCompare key={`${left}|${right}|${unlocked ?? ''}`} versions={withFile} version={version} doc={doc} locked={locked} onChanged={() => void onChanged()} left={left} right={right} onDirty={setDirty} onReady={(ready) => { if (ready) setHeldHeight(null); }} root="writing" file={SUBSTACK_FILE_RE} />
            ) : <p className="muted">Loading Version…</p>}
          </div>
        </>
      )}
    </details>
  );
}

/** Small square previews; click one for full size. */
function ImageGrid({ files }: { files: FileRef[] }) {
  return (
    <div className="thumb-grid">
      {files.map((f) => (
        <a key={f.path} href={fileUrl('writing', f.path)} target="_blank" rel="noreferrer" title={f.name}>
          <img src={thumbUrl('writing', f.path, 240)} alt={f.name} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

function VideoList({ files }: { files: FileRef[] }) {
  const [playing, setPlaying] = useState<string | null>(null);
  return (
    <div>
      {files.map((f) => (
        <div key={f.path} className="export-row" title={f.name}>
          <button className="small" onClick={() => setPlaying(playing === f.path ? null : f.path)}>
            {playing === f.path ? '■ Hide' : '▶ Play'}
          </button>
          <span className="ellipsis">{f.name}</span>
          <span className="muted">{formatSize(f.size)}</span>
        </div>
      ))}
      {playing && <video className="player" src={fileUrl('writing', playing)} controls autoPlay />}
    </div>
  );
}
