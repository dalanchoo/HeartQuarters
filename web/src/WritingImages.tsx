import { useEffect, useRef, useState } from 'react';
import type { WritingImageDraft } from '../../server/substack-image';
import { NoThumbnail } from './NoThumbnail';
import { fileStamp, fileUrl, getJson, postJson, thumbUrl } from './api';

/**
 * Your Face: John's starred photos from the expressions library, to put him in the thumbnails Generate Packaging makes,
 * or "No Face". A collapsible area; its summary says what is chosen.
 */
export function FacePicker({ value, onChange }: { value: string; onChange: (photo: string) => void }) {
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    getJson<{ initialized: boolean; paths: string[] }>('/api/expression-references').then((r) => { if (active) setStars(r.initialized ? r.paths : []); }, () => {});
    return () => { active = false; };
  }, [open]);
  const tile = (path: string) => {
    const root = path.startsWith('project:') ? 'projects' : 'expressions';
    const rel = root === 'projects' ? path.slice(8) : path;
    return (
      <div key={path} className={`photo-tile${value === path ? ' picked' : ''}`}>
        <button className="photo-choice" title={`Use ${path.split('/').pop()}`} onClick={() => onChange(path)}>
          <img src={thumbUrl(root, rel, 160)} alt={path.split('/').pop() ?? path} loading="lazy" />
        </button>
        {value === path && <div className="photo-tile-foot"><span className="picked-label">✓ Picked</span></div>}
      </div>
    );
  };
  return (
    <details className="yt-section" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Your Face <span className="muted section-detail">{value ? value.split('/').pop() : 'No Face'}</span></summary>
      <div className="thumb-controls" role="group" aria-label="Face">
        <button className={`version small ${value === '' ? 'active' : ''}`} onClick={() => onChange('')}>No Face</button>
      </div>
      <div className="photo-grid">{stars.map(tile)}</div>
      {open && stars.length === 0 && <p className="muted small-text">Star photos in Expressions to choose one here.</p>}
    </details>
  );
}

/**
 * Thumbnail Changes: each thumbnail Generate Packaging made is a conversation with ChatGPT or Gemini, saved in the
 * writing (Packaging\Thumbnail Drafts). Ask for Changes goes to the same conversation, and its new image replaces its
 * draft's thumbnail (the old one moves to the draft's Thumbnail\Backups). The engine is the one Make Thumbnail uses for
 * videos.
 */
export function ThumbnailChanges({ id, refreshKey, onChanged }: { id: string; refreshKey: number; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<WritingImageDraft[]>([]);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<Record<string, string>>({});
  const before = useRef<Record<string, string>>({});

  const load = (isActive: () => boolean = () => true) =>
    getJson<WritingImageDraft[]>(`/api/writing/images?id=${encodeURIComponent(id)}`).then((list) => {
      if (!isActive()) return;
      const finished = list.some((d) => before.current[d.conversation] === 'working' && d.job?.state !== 'working');
      before.current = Object.fromEntries(list.map((d) => [d.conversation, d.job?.state ?? 'idle']));
      setDrafts(list);
      if (finished) onChanged(); // its draft's thumbnail has changed
    }, (e: Error) => { if (isActive()) setError(e.message); });

  useEffect(() => {
    if (!open) return;
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [open, id, refreshKey]);

  const working = drafts.some((d) => d.job?.state === 'working');
  useEffect(() => {
    if (!open || !working) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 4000);
    return () => { active = false; clearInterval(timer); };
  }, [open, working, id]);

  const change = (conversation: string) => {
    const text = (asking[conversation] ?? '').trim();
    if (!text) return;
    setError('');
    postJson('/api/writing/images/change', { id, conversation, text }).then(
      () => { setAsking((a) => ({ ...a, [conversation]: '' })); void load(); },
      (e: Error) => setError(e.message),
    );
  };

  const withDraft = drafts.filter((d) => d.draft);
  return (
    <details className="yt-section" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Thumbnail Changes {withDraft.length > 0 && <span className="muted section-detail">{withDraft.length} {withDraft.length === 1 ? 'thumbnail' : 'thumbnails'}</span>}</summary>
      <p className="muted small-text">Ask ChatGPT or Gemini to change a thumbnail Generate Packaging made, such as “make the speech bubble bigger.” The new picture replaces that draft’s thumbnail, and the old one is kept in its Thumbnail\Backups folder.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {open && drafts.length === 0 && <p className="muted small-text">No generated thumbnails yet. Use Generate Packaging above.</p>}
      {[...drafts].reverse().map((d) => {
        const state = d.job?.state;
        return (
          <div key={d.conversation} className="make-thumbnail">
            <h4>{d.draft ? `Draft ${d.draft}` : d.name} <span className="muted small-text">{d.name}{d.photo ? ` · with ${d.photo.split('/').pop()}` : ''}</span> {state === 'working' && <span className="muted small-text">Working…</span>}{state === 'failed' && <span className="error small-text">Didn’t finish</span>}</h4>
            {state === 'failed' && d.job?.error && <p className="error small-text">{d.job.error}</p>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {d.images.map((image) => (
                <a key={image.path} href={fileUrl('writing', image.path, fileStamp(image))} target="_blank" rel="noreferrer" title={`${image.name}, full size`}>
                  <img src={thumbUrl('writing', image.path, 480, fileStamp(image))} alt={`${d.name} image ${image.name}`} style={{ maxHeight: '10rem', width: 'auto' }} />
                </a>
              ))}
            </div>
            {d.images.length > 0 && d.ai && (
              <div className="yt-linkbar-row">
                <input
                  type="text"
                  value={asking[d.conversation] ?? ''}
                  placeholder="Ask for a change, such as: make the sky darker"
                  disabled={state === 'working'}
                  onChange={(e) => setAsking((a) => ({ ...a, [d.conversation]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') change(d.conversation); }}
                />
                <button className="small" disabled={state === 'working' || !(asking[d.conversation] ?? '').trim()} onClick={() => change(d.conversation)}>Ask for Changes</button>
              </div>
            )}
          </div>
        );
      })}
    </details>
  );
}

/**
 * A packaging draft with no thumbnail: shows that one is being made, or (when it never arrived, because the AI failed
 * or the engine was restarted while it worked) offers to make one from the title, thumbnail text and idea in the draft.
 */
export function DraftThumbnail({ id, draft, onChanged }: { id: string; draft: string; onChanged: () => void }) {
  const [tries, setTries] = useState<WritingImageDraft[] | null>(null);
  const [error, setError] = useState('');
  const was = useRef(false);

  const load = (isActive: () => boolean = () => true) =>
    getJson<WritingImageDraft[]>(`/api/writing/images?id=${encodeURIComponent(id)}`).then((list) => {
      if (!isActive()) return;
      const mine = list.filter((d) => d.draft === draft);
      const working = mine.some((d) => d.job?.state === 'working');
      setTries(mine);
      if (was.current && !working) onChanged(); // its thumbnail is there now, or it failed
      was.current = working;
    }, (e: Error) => { if (isActive()) setError(e.message); });

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [id, draft]);
  const working = !!tries?.some((d) => d.job?.state === 'working');
  useEffect(() => {
    if (!working) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 4000);
    return () => { active = false; clearInterval(timer); };
  }, [working, id, draft]);

  const make = (ai: 'codex' | 'gemini') => {
    setError('');
    postJson('/api/writing/packaging/draft-thumbnail', { id, draft, ai }).then(() => void load(), (e: Error) => setError(e.message));
  };
  const last = tries?.at(-1);
  const failed = last?.job?.state === 'failed';
  return (
    <div>
      <NoThumbnail ratio="1200 / 630" />
      {working && <p className="brief-working small-text">{last?.ai === 'gemini' ? 'Gemini' : 'ChatGPT'} is making the thumbnail…</p>}
      {failed && last?.job?.error && <p className="error small-text">The last try didn’t finish: {last.job.error}</p>}
      {!working && tries && tries.length > 0 && !failed && <p className="muted small-text">The picture never arrived, perhaps because HeartQuarters was restarted while it was being made.</p>}
      {!working && (
        <div className="thumb-controls">
          <button className="small" onClick={() => make('codex')}>Make With ChatGPT</button>
          <button className="small" onClick={() => make('gemini')}>Make With Gemini</button>
        </div>
      )}
      {error && <p className="error small-text" role="alert">{error}</p>}
    </div>
  );
}
