import { useEffect, useRef, useState } from 'react';
import type { PackagingBatchJob } from '../../server/substack-batch';
import type { WritingBrief as WritingBriefState } from '../../server/substack-brief';
import type { BriefJob, BriefPick } from './api';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getJson, getText, openInExplorer, postJson, thumbUrl } from './api';
import { AiSelect, aiName, useAiFor, useRemembered } from './AiChoice';
import { PhotoPicker } from './PhotoPicker';
import { BriefBox, BriefPlanPicker, DEFAULT_WRITING_SLOTS, STATE_WORDS, ThumbnailWords, briefPlan, isBriefSlots, useRevokePreviews, type BriefSlots, type Pasted } from './BriefParts';

/**
 * Write Brief and Top 3 for a Substack writing, like a video's (DraftsSection.tsx): the AIs John chooses write the
 * packaging brief from the post, review it, and the last one picks the top 3 packages. Each package is a title and a
 * thumbnail that work as a pair, with the rest of the Substack.md fields. Choose saves one (Choice.json). There is no
 * vidIQ or Ask Studio here: a writing has neither.
 */
/** The sections of the publication. Only a My Journey post has John's face on its thumbnail (see server/substack-brief.ts). */
const SECTIONS = ['My Journey', 'My Wisdom', 'My Reflections'];
const isSection = (v: unknown): v is string => typeof v === 'string' && SECTIONS.includes(v);

export function WritingBrief({ id, onChanged, onDrafts }: { id: string; onChanged?: () => void; onDrafts?: (first?: string) => Promise<void> }) {
  const [state, setState] = useState<(WritingBriefState & { photos?: (string | null)[] }) | null>(null);
  const [plan, setPlan] = useRemembered<BriefSlots>('hq-brief-plan-writing', DEFAULT_WRITING_SLOTS, isBriefSlots);
  const [notes, setNotes] = useRemembered<string>(`hq-brief-notes:writing:${id}`, '', (v): v is string => typeof v === 'string');
  // Which section this post will go in: it decides whether John's face is on the thumbnail. Starts as the writing's own folder.
  const [section, setSection] = useRemembered<string>(`hq-writing-section:${id}`, SECTIONS.find((s) => id.startsWith(`${s}/`)) ?? 'My Wisdom', isSection);
  const [shots, setShots] = useState<Pasted[]>([]); // screenshots pasted into the notes: not kept over a reload (too big for the browser's storage)
  useRevokePreviews(shots.map((s) => s.preview));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const wasRunning = useRef(false);

  const load = (isActive: () => boolean = () => true) =>
    getJson<WritingBriefState & { photos?: (string | null)[] }>(`/api/writing/brief?id=${encodeURIComponent(id)}`).then(
      (r) => { if (isActive()) setState(r); },
      (e: Error) => { if (isActive()) setError(e.message); },
    );
  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [id]);

  // While the AIs work, check every few seconds. When they finish, the writing reloads to show the new brief.
  const job: BriefJob | null = state?.job ?? null;
  const running = job?.status === 'running';
  useEffect(() => {
    if (running) wasRunning.current = true;
    else if (wasRunning.current) {
      wasRunning.current = false;
      onChanged?.();
    }
    if (!running) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [running, id]);

  const steps = briefPlan(plan).steps;
  const images = { notes: shots.map((s) => s.data) };
  const hasBrief = !!state?.brief;
  const start = () => {
    if (hasBrief && !window.confirm('Write a new brief? The current Brief.md is kept, renamed with its date and time.')) return;
    setError('');
    postJson<BriefJob>('/api/writing/brief/start', { id, notes, images, plan: briefPlan(plan), section }).then((j) => setState((s) => (s ? { ...s, job: j } : s)), (e: Error) => setError(e.message));
  };
  const pick = () => {
    setError('');
    postJson<BriefJob>('/api/writing/brief/picks', { id, notes, images, picker: plan.picker, section }).then((j) => setState((s) => (s ? { ...s, job: j } : s)), (e: Error) => setError(e.message));
  };
  const choose = (index: number) => {
    setBusy(true);
    setError('');
    postJson('/api/writing/brief/choose', { id, index }).then(() => load(), (e: Error) => setError(e.message)).finally(() => setBusy(false));
  };

  if (!state) return error ? <p className="error">{error}</p> : null;
  const chosen = state.choice && state.picks && state.picks[state.choice.index]?.title === state.choice.pick.title ? state.choice.index : null;
  return (
    <div className="write-brief">
      <div className="thumb-controls">
        <label className="small-text">Which Section Will This Post Go In?{' '}
          <select value={section} disabled={running} onChange={(e) => setSection(e.target.value)}>{SECTIONS.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <span className="muted small-text">{section === 'My Journey' ? 'Your face is on the thumbnail, with one of your expressions.' : 'Your face is not on the thumbnail: a scene, objects or a symbol, and never a close-up of one person.'}</span>
      </div>
      <p className="muted small-text">
        {state.source
          ? `Made from the post: ${state.source.path.split('/').pop()}. ${aiName(steps[0].ai)} writes the brief${steps.length > 1 ? `, ${steps.slice(1).map((s) => aiName(s.ai)).join(' and ')} ${steps.length > 2 ? 'each add' : 'adds'} a review` : ''}, and ${aiName(plan.picker)} picks the top 3 packages. It takes several minutes.`
          : 'There is no Word draft to make a brief from yet.'}
      </p>
      {state.source && !running && (
        <>
          <BriefBox label="Notes for the AIs" value={notes} onText={setNotes} images={shots} onImages={setShots} placeholder="Optional: for example what you want the post to do, or what you don't like about its current title" />
          <BriefPlanPicker
            value={plan}
            onChange={setPlan}
            vidiq={false}
            picksWhat="packages"
            actions={
              <>
                <button className="small" onClick={start}>{hasBrief ? 'Write New Brief' : 'Write Brief'}</button>
                {hasBrief && (
                  <button className="small" onClick={pick} title={`${aiName(plan.picker)} reads the brief and its reviews and picks the top 3 packages again (about a minute)`}>
                    {state.picks ? 'Pick Top 3 Again' : 'Pick Top 3'}
                  </button>
                )}
              </>
            }
          />
        </>
      )}
      {job && (
        <ul className="brief-steps">
          {job.steps.map((s, i) => (
            <li key={i} className={`brief-step brief-${s.state}`}>
              {s.name} {s.role === 'writes' ? 'writes the brief' : s.role === 'reviews' ? 'reviews it' : 'picks the top 3'}: {STATE_WORDS[s.state]}
              {s.error && <span className="error"> {s.error}</span>}
            </li>
          ))}
        </ul>
      )}
      {job?.kept && <p className="muted small-text">The earlier brief was kept as {job.kept}.</p>}
      {job?.error && <p className="error">{job.error}</p>}
      {error && <p className="error">{error}</p>}
      {state.picks && <TopPackages id={id} section={section} madeFor={state.section} picks={state.picks} photos={state.photos ?? []} chosen={chosen} busy={busy} onChoose={choose} onDrafts={onDrafts} onChanged={() => void load()} />}
    </div>
  );
}

/** The top 3 packages, as cards: the title and its thumbnail as a pair, and the Substack text that goes with them. */
function TopPackages({ id, section, madeFor, picks, photos, chosen, busy, onChoose, onDrafts, onChanged }: { id: string; section: string; madeFor: string | null; picks: BriefPick[]; photos: (string | null)[]; chosen: number | null; busy: boolean; onChoose: (index: number) => void; onDrafts?: (first?: string) => Promise<void>; onChanged: () => void }) {
  const face = section === 'My Journey';
  // The brief and top 3 describe John in the picture or not, depending on the section they were written for (older ones assumed he is in it).
  const wroteFace = (madeFor ?? 'My Journey') === 'My Journey';
  const stale = wroteFace !== face;
  const query = (index: number) => `id=${encodeURIComponent(id)}&index=${index}`;
  return (
    <div className="top-picks">
      <h4>Top 3 Packages <span className="muted small-text">· {section}: {face ? 'your face is on the thumbnail' : 'no face on the thumbnail'}</span></h4>
      {stale && <p className="error small-text" role="alert">The brief and these packages were written for a post {wroteFace ? 'with your face on the thumbnail' : 'with no face on the thumbnail'}, but this post is now set to {section}. Use Write New Brief so the AIs write them for {section}. Make Drafts waits until you do.</p>}
      <div className="top-picks-grid">
        {picks.map((p, i) => (
          <div key={i} className={`top-pick${chosen === i ? ' chosen' : ''}`}>
            <div className="top-pick-text">
              {p.thumbnailText ? <ThumbnailWords text={p.thumbnailText} accent={p.accent} /> : <span className="muted small-text">No words on the thumbnail</span>}
            </div>
            <p className="top-pick-title">{p.title}</p>
            {p.substack?.subtitle && <p className="small-text">{p.substack.subtitle}</p>}
            {face && <p className="small-text"><span className="muted">Expression:</span> {p.expression}</p>}
            {face && <PackagePhoto photo={photos[i] ?? null} />}
            <p className="small-text"><span className="muted">Visual Concept:</span> {p.background}</p>
            <p className="small-text">{p.why}</p>
            {p.substack && (
              <details className="small-text">
                <summary>Search and Social Text, Tags</summary>
                <p><span className="muted">SEO Title:</span> {p.substack.seoTitle}</p>
                <p><span className="muted">SEO Description:</span> {p.substack.seoDescription}</p>
                <p><span className="muted">Social Title:</span> {p.substack.socialTitle}</p>
                <p><span className="muted">Social Description:</span> {p.substack.socialDescription}</p>
                <p><span className="muted">Post URL:</span> {p.substack.postUrl}</p>
                <p><span className="muted">Tags:</span> {p.substack.tags}</p>
                {p.substack.section && <p><span className="muted">Section:</span> {p.substack.section}</p>}
              </details>
            )}
            {p.backedBy.length > 0 && <p className="muted small-text">Backed by {p.backedBy.join(', ')}</p>}
            <button className="small" disabled={busy || chosen === i} onClick={() => onChoose(i)}>{face ? (chosen === i ? 'Choosing Its Photo Below' : 'Choose Its Photo') : chosen === i ? 'Chosen' : 'Choose'}</button>
          </div>
        ))}
      </div>
      {face && chosen !== null && picks[chosen] && (
        <details className="yt-section" open key={chosen}>
          <summary>Photo for Package {chosen + 1} <span className="muted">{photos[chosen] ? photos[chosen]!.split('/').pop() : 'none picked yet: the top-ranked photo is used'}</span></summary>
        <PhotoPicker
          noun="Package"
          pick={picks[chosen]}
          photo={photos[chosen] ?? null}
          endpoints={{ rankingUrl: `/api/writing/brief/ranking?${query(chosen)}`, rankUrl: '/api/writing/brief/rank-photos', rankBody: { id, index: chosen }, photoUrl: '/api/writing/brief/photo', photoBody: { id, index: chosen } }}
          onChanged={onChanged}
        />
        </details>
      )}
      <MakeDrafts id={id} section={section} count={picks.length} blocked={stale} onDrafts={onDrafts} />
    </div>
  );
}

/** The photo of John picked for a package: a small picture and its name, or a note that the top-ranked photo will be used. */
function PackagePhoto({ photo }: { photo: string | null }) {
  if (!photo) return <p className="small-text"><span className="muted">Photo:</span> none picked yet: the top-ranked one is used</p>;
  const project = photo.startsWith('project:');
  return (
    <p className="small-text">
      <span className="muted">Photo:</span>{' '}
      <img src={thumbUrl(project ? 'projects' : 'expressions', project ? photo.slice(8) : photo, 120)} alt="" style={{ height: '2.5rem', width: 'auto', verticalAlign: 'middle', borderRadius: 4 }} />{' '}
      {photo.split('/').pop()}
    </p>
  );
}

/**
 * Make Drafts, like a video's Make All Drafts: each of the top 3 packages and each ticked image AI becomes a packaging
 * Draft with its Substack.md and a thumbnail made from that package's title, words and idea. In a My Journey post each package has your face: the photo you picked for it, else its top-ranked photo.
 */
function MakeDrafts({ id, section, count, blocked, onDrafts }: { id: string; section: string; count: number; blocked?: boolean; onDrafts?: (first?: string) => Promise<void> }) {
  const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
  const [useCodex, setUseCodex] = useRemembered('hq-batch-codex', true, isBool);
  const [useGemini, setUseGemini] = useRemembered('hq-batch-gemini', true, isBool);
  const [rankAi, setRankAi] = useAiFor('rank-photos');
  const [job, setJob] = useState<PackagingBatchJob | null>(null);
  const [error, setError] = useState('');
  // What the page was last told: how many drafts exist and how many have their thumbnail, so each new draft or finished
  // thumbnail refreshes the writing once. Drafts made before this page was opened are not announced.
  const told = useRef('');
  const progress = (j: PackagingBatchJob | null) => `${j?.drafts.length ?? 0}:${j?.drafts.filter((d) => d.state !== 'making').length ?? 0}`;
  const working = job?.state === 'making';
  const apply = (j: PackagingBatchJob | null) => {
    setJob(j);
    const now = progress(j);
    if (now === told.current) return;
    const first = j && j.drafts.length > 0 && told.current.startsWith('0:') ? j.drafts[0].draft : undefined;
    told.current = now;
    void onDrafts?.(first);
  };
  const url = `/api/writing/packaging/batch?id=${encodeURIComponent(id)}`;
  useEffect(() => {
    let active = true;
    void getJson<PackagingBatchJob | null>(url).then((j) => { if (active) { setJob(j); told.current = progress(j); } }, () => {});
    return () => { active = false; };
  }, [id]);
  useEffect(() => {
    if (!working) return;
    let active = true;
    const timer = setInterval(() => void getJson<PackagingBatchJob | null>(url).then((j) => { if (active) apply(j); }, (e: Error) => { if (active) setError(e.message); }), 4000);
    return () => { active = false; clearInterval(timer); };
  }, [working, id]);

  const imageAis = [...(useCodex ? ['codex' as const] : []), ...(useGemini ? ['gemini' as const] : [])];
  const total = count * Math.max(1, imageAis.length);
  const face = section === 'My Journey';
  const make = () => {
    setError('');
    told.current = '0:0';
    postJson<PackagingBatchJob>('/api/writing/packaging/make-drafts', { id, imageAis, section, rankAi }).then(setJob, (e: Error) => setError(e.message));
  };
  return (
    <div>
      <div className="batch-thumbs-bar">
        <label className="small-text batch-ai-check"><input type="checkbox" checked={useCodex} disabled={working} onChange={(e) => setUseCodex(e.target.checked)} /> ChatGPT</label>
        <label className="small-text batch-ai-check"><input type="checkbox" checked={useGemini} disabled={working} onChange={(e) => setUseGemini(e.target.checked)} /> Gemini</label>
        <button className="small" disabled={working || blocked} onClick={make}>{working ? 'Making Drafts…' : `Make ${total} ${total === 1 ? 'Draft' : 'Drafts'}`}</button>
        {face && imageAis.length > 0 && <AiSelect value={rankAi} onChange={setRankAi} title="Which AI ranks the photos for a package that has none picked" />}
        <span className="muted small-text">{!imageAis.length ? 'No AI is checked, so the drafts have their text only.' : face ? 'Makes a draft with a thumbnail for each package and checked AI, with the photo picked for the package or its top-ranked one.' : 'Makes a draft with a thumbnail for each package and checked AI.'}</span>
      </div>
      {error && <p className="error small-text" role="alert">{error}</p>}
      {job?.state === 'failed' && job.error && <p className="error small-text">{job.error}</p>}
      {job?.choosing && <p className="brief-working small-text">Choosing a photo of you for each package that has none picked…</p>}
      {job && (
        <ul className="batch-thumbs-status small-text">
          {job.drafts.map((d) => (
            <li key={d.draft}>
              <strong>{d.draft}</strong> (Package {d.option}): {d.title}{' '}
              {d.ai ? (
                d.state === 'making' ? <span className="muted">{aiName(d.ai)} is making the thumbnail{d.photo ? ` with ${d.photo.split('/').pop()}` : ''}…</span>
                  : d.state === 'failed' ? <span className="error">{aiName(d.ai)}’s thumbnail didn’t finish: {d.error}</span>
                    : <span className="muted">Thumbnail by {aiName(d.ai)}</span>
              ) : <span className="muted">Text only</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Open Drafts Folder and Show Full Brief, always visible under the Generate Packaging heading like a video's. */
export function BriefLinks({ id }: { id: string }) {
  const [brief, setBrief] = useState<WritingBriefState['brief']>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getJson<WritingBriefState>(`/api/writing/brief?id=${encodeURIComponent(id)}`).then((r) => { if (active) setBrief(r.brief); }, () => {});
    return () => { active = false; };
  }, [id]);
  useEffect(() => {
    setText(null); setError('');
    if (!open || !brief) return;
    let active = true;
    getText('writing', brief.path).then((t) => { if (active) setText(t.replace(/^﻿/, '')); }, (e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [open, brief?.path, brief?.size, brief?.modified]);
  return (
    <>
      <div className="drafts-top">
        <button className="small" onClick={() => void openInExplorer('writing', `${id}/Packaging/Drafts`)}>Open Drafts Folder</button>
        {brief && (
          <div className="draft-text">
            <button className="small" onClick={() => setOpen(!open)}>{open ? 'Hide Full Brief' : 'Show Full Brief'}</button>
            {open && (error ? <p className="error">{error}</p> : text === null ? <p className="muted small-text">Loading…</p> : <div className="markdown draft-md"><Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown></div>)}
          </div>
        )}
      </div>
    </>
  );
}
