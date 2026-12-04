import { useCallback, useEffect, useRef, useState } from 'react';
import { SidebarResizer } from './SidebarResizer';
import { DocumentEditor } from './DocumentEditor';
import type { SubmissionStatus, WritingSubmission } from '../../server/writing';
import { RelatedProjects } from './RelatedProjects';
import { WritingAssets } from './WritingAssets';
import { SecretDraftLink } from './SubstackLive';
import { SubstackIcon, SubstackOpenLink } from './SubstackIcon';
import { FacePicker } from './WritingImages';
import { WritingPackaging } from './WritingPackaging';
import { AiSelect, aiName, useAiFor } from './AiChoice';
import {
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
          <button className="main-action" type="submit" disabled={busy || !title.trim() || !section}>{busy ? 'Creating…' : 'Create'}</button>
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
        <button className="text-action" onClick={() => openInExplorer('writing', piece.id)}>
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
          <SecretDraftLink key={piece.id} id={piece.id} />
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
                  {g.name} â†— <span className="muted">Google Doc</span>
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
                images={piece.images.map((f) => ({ name: f.name, src: fileUrl('writing', f.path), thumb: thumbUrl('writing', f.path, 240) }))}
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

        {!piece.id.includes('/@') && <WritingAssets key={`assets-${piece.id}`} id={piece.id} onSaved={() => void refresh()} />}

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
            {playing === f.path ? 'â–  Hide' : 'â–¶ Play'}
          </button>
          <span className="ellipsis">{f.name}</span>
          <span className="muted">{formatSize(f.size)}</span>
        </div>
      ))}
      {playing && <video className="player" src={fileUrl('writing', playing)} controls autoPlay />}
    </div>
  );
}
