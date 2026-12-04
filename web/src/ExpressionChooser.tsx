import { useEffect, useId, useRef, useState } from 'react';
import type { PhotoRanking, RankingJob } from '../../server/photo-ranking';
import { matchesExpressionOrigin } from '../../server/expression-origin';
import { getJson, fileUrl, postJson, thumbUrl, type BriefPick, type ExpressionIndex } from './api';
import { AiSelect, useAiFor } from './AiChoice';
import { emptyPhotoFilters, ExpressionPhotoFilters, selectedAttributes } from './ExpressionPhotoFilters';
import { filterSelectablePhotos, readReferences } from './expressionPlanning';
import { categoriesIn } from './expressionPick';

function photoFile(photo: string) {
  return photo.startsWith('project:')
    ? { root: 'projects' as const, path: photo.slice(8) }
    : { root: 'expressions' as const, path: photo };
}

export function ExpressionReference({ photo, label }: { photo: string; label: string }) {
  const file = photoFile(photo);
  const parts = file.path.split('/');
  const name = parts.pop();
  return <div className="packaging-expression-reference">
    <a href={fileUrl(file.root, file.path)} target="_blank" rel="noreferrer" title="Open Full-Size Reference Photo">
      <img src={thumbUrl(file.root, file.path, 120)} alt={name} loading="lazy" />
    </a>
    <div><strong>{label}</strong><br />{file.root === 'expressions' && parts.length > 0 && <>{parts.join(' › ')}<br /></>}{name}</div>
  </div>;
}

type Target = { piece: string } & ({ index: number } | { conversation: string });
type Ranking = { ranking: PhotoRanking | null; job: RankingJob | null; madeFor?: string[] };

export function ExpressionChooser({ target, pick, photo, onClose, onSave, resetLabel }: {
  target: Target;
  pick: BriefPick | null;
  photo: string | null;
  onClose: () => void;
  onSave: (photo: string | null) => Promise<void>;
  resetLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [library, setLibrary] = useState<ExpressionIndex | null>(null);
  const [stars, setStars] = useState(() => readReferences(localStorage));
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const [rankAi, setRankAi] = useAiFor('rank-photos');
  const [filters, setFilters] = useState(emptyPhotoFilters);
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState<'all' | 'real' | 'ai'>('all');
  const [starred, setStarred] = useState(false);
  const [limit, setLimit] = useState(60);
  const [selected, setSelected] = useState(photo);
  const [saving, setSaving] = useState(false);
  const [rankingRequested, setRankingRequested] = useState(false);
  const [error, setError] = useState('');
  const rankingUrl = '/api/brief/ranking?' + new URLSearchParams(Object.entries(target).map(([key, value]) => [key, String(value)]));
  const rankingBusy = ranking?.job?.state === 'working';
  const thisJob = ranking?.job?.title === pick?.title ? ranking?.job : null;

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    getJson<ExpressionIndex>('/api/expressions').then(result => { if (active) setLibrary(result); }, (e: Error) => { if (active) setError(e.message); });
    getJson<{ initialized: boolean; paths: string[] }>('/api/expression-references').then(result => { if (active && result.initialized) setStars(result.paths); }, () => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!pick) return;
    let active = true;
    const load = () => void getJson<Ranking>(rankingUrl).then(result => { if (active) setRanking(result); }, (e: Error) => { if (active) setError(e.message); });
    load();
    const timer = rankingBusy ? setInterval(load, 3000) : undefined;
    return () => { active = false; clearInterval(timer); };
  }, [rankingUrl, rankingBusy, pick?.title]);
  useEffect(() => { setLimit(60); }, [filters, query, origin, starred]);

  const rank = async () => {
    setError('');
    setRankingRequested(true);
    try {
      const job = await postJson<RankingJob>('/api/brief/rank-photos', { ...target, ai: rankAi });
      setRanking(previous => ({ ...previous, ranking: previous?.ranking ?? null, job }));
    } catch (e) { setError((e as Error).message); }
    finally { setRankingRequested(false); }
  };
  const save = async (next: string | null) => {
    setSaving(true);
    setError('');
    try { await onSave(next); onClose(); }
    catch (e) { setError((e as Error).message); setSaving(false); }
  };
  const openShot = async () => {
    setError('');
    try {
      const { id } = await postJson<{ id: string }>('/api/brief/pair-shot', target);
      window.location.hash = `#Expressions/~shot/${id}`;
      onClose();
    } catch (e) { setError((e as Error).message); }
  };
  const categories = categoriesIn(pick?.expression ?? '');
  const attributes = selectedAttributes(filters);
  const shown = filterSelectablePhotos(library?.photos ?? [], stars, { scope: starred ? 'starred' : 'all', category: filters.category, query, attributes: attributes.include, excludeAttributes: attributes.exclude }).filter(p => matchesExpressionOrigin(p, origin));
  const tile = (photo: string, label?: string, reason?: string) => {
    const file = photoFile(photo);
    const name = file.path.split('/').pop();
    return <div key={photo} className="expression-chooser-tile">
      <button type="button" className={selected === photo ? 'active' : ''} aria-pressed={selected === photo} aria-label={`Select ${name}`} onClick={() => setSelected(photo)}>
        <img src={thumbUrl(file.root, file.path, 240)} alt="" loading="lazy" />
        <span>{label && <><strong>{label}</strong><br /></>}{name}</span>
      </button>
      {reason && <p className="small-text">{reason}</p>}
    </div>;
  };

  return <dialog ref={dialog} className="card expression-chooser" aria-labelledby={id} onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
    <header><h3 id={id}>Choose Expression</h3>{pick && <div className="muted">{pick.title}</div>}</header>
    <div className="expression-chooser-content">
      {pick && <section className="expression-chooser-recommendations">
        <div className="expression-chooser-actions">
          <h4>AI Recommendations</h4>
          <AiSelect value={rankAi} onChange={setRankAi} title="Which AI ranks the expressions" />
          <button type="button" className="small" disabled={rankingBusy || rankingRequested} onClick={() => void rank()}>{ranking?.ranking ? 'Rank Again' : 'Rank Expressions'}</button>
          {'index' in target && <button type="button" className="small" onClick={() => void openShot()}>Generate a Look for This Pair</button>}
        </div>
        {rankingBusy && <p className="muted">{thisJob ? 'Ranking expressions…' : 'Ranking expressions for another pair…'}</p>}
        {thisJob?.state === 'failed' && <p className="error">{thisJob.error}</p>}
        {ranking?.ranking?.changed && <p className="muted small-text">The library has changed since this ranking.</p>}
        <div className="expression-chooser-grid">
          {ranking?.ranking?.ranked.map(({ photo, why }, i) => tile(photo, i === 0 ? 'AI’s Top Pick' : `#${i + 1}`, why))}
          {ranking?.madeFor?.filter(path => !ranking.ranking?.ranked.some(p => p.photo === path)).map(path => tile(path, 'Made for This Pair'))}
        </div>
        {categories.length > 0 && <div className="expression-chooser-actions"><strong>Related Categories</strong>{categories.map(category => <button type="button" className={`small${filters.category === category ? ' active' : ''}`} key={category} onClick={() => setFilters({ ...filters, category: filters.category === category ? '*' : category })}>{category.replaceAll('/', ' › ')}</button>)}</div>}
      </section>}
      <h4>Expressions Library</h4>
      {library && <div className="generation-photo-filters expression-library-filters">
        <label>Search <input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <ExpressionPhotoFilters categories={library.categories} filters={filters} onChange={setFilters} />
        <label>Photo Type <select value={origin} onChange={e => setOrigin(e.target.value as typeof origin)}><option value="all">All Photos</option><option value="real">Real / Unmarked Photos</option><option value="ai">AI Photos</option></select></label>
        <label className="small-label"><input type="checkbox" checked={starred} onChange={e => setStarred(e.target.checked)} /> Starred Only</label>
      </div>}
      {library ? <p className="muted small-text">{shown.length ? `${shown.length} reference ${shown.length === 1 ? 'photo' : 'photos'}` : 'No reference photos match these filters.'}</p> : <p className="muted">Loading Expressions…</p>}
      <div className="expression-chooser-grid">{shown.slice(0, limit).map(p => tile(p.path))}</div>
      {shown.length > limit && <button type="button" onClick={() => setLimit(limit + 60)}>Show More</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <footer className="expression-chooser-actions">
      <span className="muted expression-chooser-selection">{selected?.split('/').pop() ?? 'Choose a reference photo'}</span>
      {resetLabel && <button type="button" disabled={saving} onClick={() => void save(null)}>{resetLabel}</button>}
      <button type="button" disabled={saving} onClick={onClose}>Cancel</button>
      <button type="button" className="active" disabled={saving || !selected} onClick={() => void save(selected)}>{saving ? 'Saving…' : 'Use This Expression'}</button>
    </footer>
  </dialog>;
}
