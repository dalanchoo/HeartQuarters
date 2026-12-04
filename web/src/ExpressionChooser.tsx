import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PhotoRanking, RankingJob } from '../../server/photo-ranking';
import { getJson, fileUrl, postJson, thumbUrl, type BriefPick, type ExpressionIndex } from './api';
import { AiSelect, useAiFor } from './AiChoice';
import { ExpressionCategoryTree } from './ExpressionCategoryTree';
import { emptyLibraryFilters, ExpressionLibraryFilters, filterLibraryPhotos } from './ExpressionLibraryFilters';
import { expressionCategoryNames } from './expressionFolderReview';
import { readReferences } from './expressionPlanning';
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
  const heading = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const id = useId();
  const [library, setLibrary] = useState<ExpressionIndex | null>(null);
  const [stars, setStars] = useState(() => readReferences(localStorage));
  const [references, setReferences] = useState<string[]>([]);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const [rankAi, setRankAi] = useAiFor('rank-photos');
  const [filters, setFilters] = useState(emptyLibraryFilters);
  const [categories, setCategories] = useState<string[]>([]);
  const [includeSub, setIncludeSub] = useState(true);
  const [tileSize, setTileSize] = useState('compact');
  const [selected, setSelected] = useState(photo);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rankingRequested, setRankingRequested] = useState(false);
  const [error, setError] = useState('');
  const rankingUrl = '/api/brief/ranking?' + new URLSearchParams(Object.entries(target).map(([key, value]) => [key, String(value)]));
  const rankingBusy = ranking?.job?.state === 'working';
  const thisJob = ranking?.job?.title === pick?.title ? ranking?.job : null;

  useEffect(() => {
    dialog.current?.showModal();
    heading.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    let active = true;
    getJson<ExpressionIndex>('/api/expressions').then(result => { if (active) setLibrary(result); }, (e: Error) => { if (active) setError(e.message); });
    getJson<{ initialized: boolean; paths: string[] }>('/api/expression-references').then(result => { if (active && result.initialized) setStars(result.paths); }, () => {});
    getJson<{ paths: string[] }>('/api/likeness-references').then(result => { if (active) setReferences(result.paths); }, (e: Error) => { if (active) setError(e.message); });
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
  const suggested = categoriesIn(pick?.expression ?? '');
  const categoryNames = useMemo(() => expressionCategoryNames(library?.categories ?? []), [library]);
  const shown = useMemo(() => filterLibraryPhotos(library?.photos ?? [], filters, categories, includeSub, stars, references, categoryNames), [library, filters, categories, includeSub, stars, references, categoryNames]);
  const categoryFilter = categories.length === 1 ? categories[0] : categories.length ? '' : '*';
  const browse = (next: string[]) => {
    setCategories(next);
    content.current?.scrollTo({ top: 0 });
  };
  const ranked = ranking?.ranking?.ranked;
  const reason = ranked?.find(item => item.photo === selected) ?? ranked?.[0];
  const tile = (photo: string, label?: string, ranked = false) => {
    const file = photoFile(photo);
    const name = file.path.split('/').pop();
    return <div key={photo} className="expression-chooser-tile">
      <button type="button" className={selected === photo ? 'active' : ''} aria-pressed={selected === photo} aria-label={`Select ${name}`} onClick={() => {
        setSelected(photo);
        if (ranked) setReasonOpen(true);
      }}>
        <img src={thumbUrl(file.root, file.path, label || tileSize === 'compact' ? 240 : 480)} alt="" loading="lazy" />
        <span>{label && <><strong>{label}</strong><br /></>}{name}</span>
      </button>
      <a className="small-text" href={fileUrl(file.root, file.path)} target="_blank" rel="noreferrer" aria-label={`Full Size: ${name}`}>Full Size</a>
    </div>;
  };

  return <dialog ref={dialog} className="card expression-chooser" aria-labelledby={id} onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
    <div className="expression-chooser-browser">
      <header className="expression-chooser-heading">
        <h3 ref={heading} id={id} tabIndex={-1}>Choose Expression</h3>
        {pick && <div className="muted">{pick.title}</div>}
      </header>
      <aside className="expression-chooser-categories" aria-label="Expression Categories">
        <h4>Categories</h4>
        {suggested.length > 0 && <p className="small-text"><span className="suggested-category">Suggested Categories</span></p>}
        {library && <ExpressionCategoryTree categories={library.categories} selected={categories} suggested={suggested}
          onChoose={path => browse(path ? [path] : [])}
          onToggle={path => browse(categories.includes(path) ? categories.filter(category => category !== path) : [...categories, path])}
        />}
      </aside>
      <div className="expression-chooser-main">
        {pick && <section className="expression-chooser-recommendations">
          <div className="expression-chooser-ranked">
            <h4>AI Recommendations</h4>
            <div className="expression-chooser-strip">
              {ranked?.map(({ photo }, i) => tile(photo, i === 0 ? 'AI’s Top Pick' : `#${i + 1}`, true))}
              {ranking?.madeFor?.filter(path => !ranked?.some(p => p.photo === path)).map(path => tile(path, 'Made for This Pair'))}
            </div>
          </div>
          <div className="expression-chooser-ranking-details">
            <div className="expression-chooser-actions">
              <AiSelect value={rankAi} onChange={setRankAi} title="Which AI ranks the expressions" />
              <button type="button" className="small" disabled={rankingBusy || rankingRequested} onClick={() => void rank()}>{ranking?.ranking ? 'Rank Again' : 'Rank Expressions'}</button>
              {'index' in target && <button type="button" className="small" onClick={() => void openShot()}>Generate a Look for This Pair</button>}
            </div>
            {reason && <details className="yt-section expression-chooser-reason" open={reasonOpen} onToggle={e => setReasonOpen(e.currentTarget.open)}>
              <summary>Why This Photo? <span className="muted">{reason.photo.split('/').pop()}</span></summary>
              <p className="small-text" aria-live="polite">{reason.why}</p>
            </details>}
            {rankingBusy && <p className="muted small-text">{thisJob ? 'Ranking expressions…' : 'Ranking expressions for another pair…'}</p>}
            {thisJob?.state === 'failed' && <p className="error small-text">{thisJob.error}</p>}
            {ranking?.ranking?.changed && <p className="muted small-text">The library has changed since this ranking.</p>}
          </div>
        </section>}
        <div className="expression-chooser-content" ref={content}>
          <h4>Expressions Library</h4>
          {library && <>
            <ExpressionLibraryFilters categories={library.categories} filters={{ ...filters, attributes: { ...filters.attributes, category: categoryFilter } }} onChange={next => {
              const category = next.attributes.category;
              if (category !== categoryFilter) setCategories(category === '*' ? [] : [category]);
              setFilters(next);
            }} />
            <div className="expression-chooser-actions expression-chooser-view">
              {categories.length > 0 && <label className="small-label"><input type="checkbox" checked={includeSub} onChange={e => setIncludeSub(e.target.checked)} /> Include Sub-Expressions</label>}
              <label>Search Photos <input type="search" value={filters.query} onChange={e => setFilters({ ...filters, query: e.target.value })} /></label>
              <label>Photo Size <select value={tileSize} onChange={e => setTileSize(e.target.value)}><option value="compact">Compact</option><option value="large">Large</option></select></label>
            </div>
          </>}
          {library ? <p className="muted small-text">{shown.length ? `${shown.length} reference ${shown.length === 1 ? 'photo' : 'photos'}` : 'No reference photos match these filters.'}</p> : <p className="muted">Loading Expressions…</p>}
          <div className={`expression-chooser-grid expression-chooser-grid--${tileSize}`}>{shown.map(p => tile(p.path))}</div>
        </div>
      </div>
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
