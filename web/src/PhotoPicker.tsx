import { useEffect, useRef, useState } from 'react';
import type { PhotoRanking, RankingJob } from '../../server/photo-ranking';
import { isAiExpression } from '../../server/expression-origin';
import { AiSelect, aiName, useAiFor } from './AiChoice';
import { CategoryPicker } from './CategoryPicker';
import { fileUrl, getJson, postJson, thumbUrl, type BriefPick, type ExpressionIndex } from './api';
import { categoriesIn, photosIn } from './expressionPick';
import { readReferences } from './expressionPlanning';

/** Where a picker reads its ranking and sends its requests: a video's pair (/api/brief) or a Substack writing's package. */
export interface PhotoPickerEndpoints {
  rankingUrl: string;
  rankUrl: string;
  rankBody: Record<string, unknown>;
  photoUrl: string;
  photoBody: Record<string, unknown>;
  /** Opens the Shot List look for this pick: only a video has one. */
  pairShotUrl?: string;
}
/**
 * The pick's photos: every photo in the expressions-library categories it names, grouped by category. Clicking
 * one saves it as the photo for this pair.
 */
export function PhotoPicker({ pick, photo: chosenPhoto, endpoints, noun = 'Pair', onChanged }: { pick: BriefPick; photo: string | null; endpoints: PhotoPickerEndpoints; noun?: string; onChanged?: () => void }) {
  const lowerNoun = noun.toLowerCase();
  const [library, setLibrary] = useState<ExpressionIndex | null>(null);
  const [stars, setStars] = useState<string[]>(() => readReferences(localStorage));
  useEffect(() => {
    let active = true;
    const load = () => { void getJson<{ initialized: boolean; paths: string[] }>('/api/expression-references').then(result => { if (active) setStars(result.initialized ? result.paths : readReferences(localStorage)); }, () => {}); };
    load(); window.addEventListener('hq-starred-photos-changed', load);
    return () => { active = false; window.removeEventListener('hq-starred-photos-changed', load); };
  }, []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    getJson<ExpressionIndex>('/api/expressions').then(setLibrary, (e: Error) => setError(e.message));
  }, []);
  // Best Photos for This Pair: the chosen AI ranks the photos once per pair (each pair's ranking is saved in Drafts), started
  // here only when this pair has none. Going back to a pair shows its saved ranking; only Rank Again asks again.
  const [ranking, setRanking] = useState<{ ranking: PhotoRanking | null; job: RankingJob | null; madeFor?: string[] } | null>(null);
  const [rankAi, setRankAi] = useAiFor('rank-photos');
  const loadRanking = (isActive?: () => boolean) =>
    getJson<{ ranking: PhotoRanking | null; job: RankingJob | null; madeFor?: string[] }>(endpoints.rankingUrl).then(
      (r) => { if (!isActive || isActive()) setRanking(r); },
      (e: Error) => { if (!isActive || isActive()) setError(e.message); },
    );
  useEffect(() => {
    let active = true;
    setRanking(null);
    void loadRanking(() => active);
    return () => { active = false; };
  }, [endpoints.rankingUrl, pick.title]);
  const ranked = ranking?.ranking && ranking.ranking.title === pick.title ? ranking.ranking : null;
  // A job belongs to the pair it was started for; one for another pair only means this pair has to wait.
  const forThisPair = !ranking?.job?.title || ranking.job.title === pick.title;
  const anyRanking = ranking?.job?.state === 'working';
  const rankingNow = anyRanking && forThisPair;
  const rank = () => {
    setError('');
    postJson<RankingJob>(endpoints.rankUrl, { ...endpoints.rankBody, ai: rankAi }).then((job) => setRanking((r) => ({ ranking: r?.ranking ?? null, job, madeFor: r?.madeFor })), (e: Error) => setError(e.message));
  };
  // Generate a Look for This Pair: opens the pair's look on the Shot List, where pictures are made, moved to the
  // Inbox and confirmed. Confirmed ones come back here under Made for This Pairing.
  const [opening, setOpening] = useState(false);
  const generateLook = () => {
    setOpening(true);
    setError('');
    postJson<{ id: string }>(endpoints.pairShotUrl ?? '', endpoints.rankBody).then(({ id }) => { location.hash = `#Expressions/~shot/${id}`; }, (e: Error) => setError(e.message)).finally(() => setOpening(false));
  };
  // The library was loaded when this opened: a picture confirmed since then, or a ranking that names one, needs a fresh copy.
  const missing = !!library && [...(ranking?.madeFor ?? []), ...(ranked?.ranked.map(r => r.photo) ?? [])].some(path => !library.photos.some(p => p.path === path));
  useEffect(() => {
    if (missing) getJson<ExpressionIndex>('/api/expressions').then(setLibrary, (e: Error) => setError(e.message));
  }, [missing, ranking?.madeFor?.join('|'), ranked?.at]);
  const madeFor = library ?(ranking?.madeFor ?? []).map(path => library.photos.find(p => p.path === path)).filter((p): p is NonNullable<typeof p> => !!p) : [];
  const asked = useRef('');
  useEffect(() => {
    if (!ranking || ranked || anyRanking || (ranking.job?.state === 'failed' && forThisPair) || asked.current === pick.title) return;
    asked.current = pick.title;
    rank();
  }, [ranking, ranked, anyRanking, pick.title]);
  useEffect(() => {
    if (!anyRanking) return;
    let active = true;
    const timer = setInterval(() => void loadRanking(() => active), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [anyRanking, endpoints.rankingUrl]);
  // The pair's own categories first, then any John adds from the whole library.
  const [added, setAdded] = useState<string[]>([]);
  const categories = [...categoriesIn(pick.expression), ...added.filter((c) => !categoriesIn(pick.expression).includes(c))];
  const choosePhoto = (photo: string) => {
    setSaving(photo);
    setError('');
    postJson(endpoints.photoUrl, { ...endpoints.photoBody, photo }).then(() => onChanged?.(), (e: Error) => setError(e.message)).finally(() => setSaving(null));
  };
  const tile = (p: { path: string; name: string; revision?: string }, place?: number, why?: string, label?: string) => {
    const picked = chosenPhoto === p.path;
    const root = p.path.startsWith('project:') ? 'projects' : 'expressions';
    const photoPath = root === 'projects' ? p.path.slice(8) : p.path;
    return (
      <div key={p.path} className={`photo-tile${picked ? ' picked' : ''}`}>
        <button className="photo-choice" disabled={saving !== null} title={why ? `${why}\n\nClick to use ${p.name}.` : `Use ${p.name}`} onClick={() => choosePhoto(p.path)}>
          <img src={thumbUrl(root, photoPath, 320, p.revision)} alt={p.name} loading="lazy" />
        </button>
        {(place !== undefined || label) && <div className="photo-rank" title={why}>{place !== undefined && `#${place}`}{place !== undefined && label && ' · '}{label}</div>}
        <div className="photo-path" title={p.path}>{(p.path.split('/').pop() ?? p.path).replace(/\.[^.]+$/, '')}</div>
        <div className="photo-tile-foot">
          {picked ? <span className="picked-label">✓ Picked</span> : saving === p.path ? <span className="muted">Saving…</span> : null}
          <a href={fileUrl(root, photoPath, p.revision)} target="_blank" rel="noreferrer">
            Full Size
          </a>
        </div>
      </div>
    );
  };
  return (
    <div className="photo-picker">
      <h4>Pick the Photo</h4>
      <p className="muted small-text">
        Click a photo to use it for this {lowerNoun}. Full Size opens the whole photo.
      </p>
      {chosenPhoto && (
        <div className="photo-group">
          <p className="small-text"><strong>Your photo</strong></p>
          <div className="photo-grid">{tile({ path: chosenPhoto, name: chosenPhoto.split('/').pop() ?? chosenPhoto })}</div>
        </div>
      )}
      <div className="photo-group">
        <p className="small-text">
          <strong>Best Photos for This {noun}</strong>{' '}
          {ranked && <span className="muted">· {ranked.by ?? 'Claude'} looked at {ranked.looked} photos</span>}
          {ranked && !rankingNow && <AiSelect value={rankAi} onChange={setRankAi} title="Which AI ranks the photos" />}
          {ranked && !rankingNow && (
            <button className="small" onClick={rank} title="Searches the library again using current expression tags, folders, cues, ratings and pictures made for this pairing">
              Rank Again
            </button>
          )}
          {endpoints.pairShotUrl && <button className="small" disabled={opening} onClick={generateLook} title="Opens this pair's look on the Shot List, with the pair's photo cues. Generate pictures there, move the one you like to the Expression Inbox and confirm it; it then shows here as Made for This Pairing.">
            {opening ? 'Opening…' : 'Generate a Look for This Pair'}
          </button>}
        </p>
        {!!pick.photoAttributes?.length && <p className="muted small-text">Photo Cues: {pick.photoAttributes.map(tag => tag.replace(/([a-z])([A-Z])/g, '$1 $2')).join(', ')}</p>}
        {rankingNow && <p className="brief-working small-text">{aiName(ranking?.job?.ai ?? 'claude')} is checking {ranking?.job?.looked} photos for a suitable camera photo…</p>}
        {anyRanking && !forThisPair && <p className="brief-working small-text">{aiName(ranking?.job?.ai ?? 'claude')} is still ranking photos for another {lowerNoun}. This {lowerNoun}'s ranking starts when it's done.</p>}
        {ranked?.changed && !rankingNow && <p className="muted small-text">The photos for this {lowerNoun} have changed since this ranking (added, removed, re-rated or re-tagged). Use Rank Again to include the changes.</p>}
        {ranking?.job?.state === 'failed' && forThisPair && !rankingNow && (
          <p className="error small-text">
            {ranking.job.error}{' '}
            <button className="small" onClick={rank}>
              Try Again
            </button>
          </p>
        )}
        {ranked && !ranked.ranked.length && !rankingNow && <p className="muted small-text">There are no suitable photos in this ranking. Choose a photo below, or generate one for this {lowerNoun}.</p>}
        {ranked && !ranked.cameraFirst && !rankingNow && <p className="muted small-text">Use Rank Again to check this older ranking with camera photos first.</p>}
        {library && ((ranked?.ranked.length ?? 0) > 0 || madeFor.length > 0) && (
          <div className="photo-grid">
            {ranked?.ranked.map((r, i) => {
              const found = library.photos.find((p) => p.path === r.photo);
              if (!found) return null;
              const aiLabel = ranking?.madeFor?.includes(found.path) ? 'Made for This Pairing' : isAiExpression(found) ? ranked.cameraFirst ? 'AI Fallback' : 'AI-Generated' : undefined;
              return tile(found, i + 1, r.why, aiLabel);
            })}
            {/* A picture made for this pairing always shows, even when the ranking left it out (John, 2026-11-25). */}
            {madeFor.filter(p => !ranked?.ranked.some(r => r.photo === p.path)).map(p => tile(p, undefined, ranked ? `${ranked.by ?? 'Claude'} didn't put this picture in its ranking. If you confirmed it after the ranking, use Rank Again.` : 'Not ranked yet.', ranked ? 'Not Ranked · Made for This Pairing' : 'Made for This Pairing'))}
          </div>
        )}
      </div>
      {library && <details className="photo-group"><summary>Starred Photos ({library.photos.filter(p => stars.includes(p.path)).length})</summary>
        <div className="photo-grid">{library.photos.filter(p => stars.includes(p.path)).map((p) => tile(p))}</div>
        {!stars.length && <p className="muted">Star photos in Expressions to find them here.</p>}
      </details>}
      {!library && !error && <p className="muted small-text">Loading the expressions library…</p>}
      {library && categories.length === 0 && <p className="muted small-text">This {lowerNoun} names no library category. Add one below.</p>}
      {library &&
        categories.map((c) => {
          const photos = photosIn(library.photos, c);
          const mine = added.includes(c);
          // Suggested categories start folded; one John adds opens, since he added it to look at it.
          return (
            <details key={c} className="photo-group photo-category" open={mine || undefined}>
              <summary className="small-text">
                <strong>{c.split('/').join(' > ')}</strong> <span className="muted">· {mine ? 'added by you' : 'suggested'} · {photos.length} {photos.length === 1 ? 'photo' : 'photos'}</span>
                {mine && (
                  <button className="small" onClick={(e) => { e.preventDefault(); setAdded(added.filter((a) => a !== c)); }}>
                    Remove
                  </button>
                )}
              </summary>
              {photos.length ? (
                <div className="photo-grid">{photos.map((p) => tile(p))}</div>
              ) : (
                <p className="muted small-text">No photos in this category yet. Add another category below.</p>
              )}
            </details>
          );
        })}
      {library && (
        <div className="small-text add-category"><CategoryPicker label="Show Photos From Another Category" value="" onChange={value => setAdded([...added.filter(a => a !== value), value])} options={library.categories.filter(c => c.path && !categories.includes(c.path)).map(c => ({ value: c.path, label: `${c.path.split('/').join(' > ')} (${c.totalCount ? `${c.totalCount} ${c.totalCount === 1 ? 'photo' : 'photos'}` : 'no photos yet'})`, disabled: c.totalCount === 0 }))} /></div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
