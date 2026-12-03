import { useEffect, useRef, useState } from 'react';
import { NoThumbnail } from './NoThumbnail';
import { BriefBox, BriefPlanPicker, DEFAULT_BRIEF_SLOTS, STATE_WORDS, ThumbnailWords, briefPlan, isBriefSlots, readImages, useRevokePreviews, type BriefSlots, type Pasted, type Reference } from './BriefParts';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fileUrl, filesFromClipboard, getJson, getText, openInExplorer, postJson, thumbUrl, type BatchThumbJob, type BriefChoice, type BriefJob, type BriefPick, type BriefSource, type DraftConversation, type Drafts, type ExpressionIndex, type ThumbJob } from './api';
import { PopOutDraft } from './PopOutDraft';
import { ScrollToBottomButton } from './ScrollToBottomButton';
import { categoriesIn, photosIn } from './expressionPick';
import { CopyButton } from './PackagingDoc';
import { combineNotes, researchQuestion, type ResearchFacts } from './researchPrompt';
import { isCurrentChoice, orderDraftConversations } from './draftPackaging';
import { readReferences } from './expressionPlanning';
import { CategoryPicker } from './CategoryPicker';
import type { DiscussionJob, DiscussionMessage } from '../../server/thumbnail-discussion';
import type { PhotoRanking, RankingJob } from '../../server/photo-ranking';
import { isAiExpression } from '../../server/expression-origin';
import type { AiId } from '../../server/ai';
import type { ExpressionShot } from '../../server/expression-shot-list';
import { expressionShotSuggestions } from '../../server/expression-shot-suggestions';
import { YouTubeOpenLink } from './YouTubeOpenLink';
import { AI_OPTIONS, AiSelect, aiName, useAiFor, useRemembered } from './AiChoice';
import { FileText, TextToggle, ThumbnailChat } from './ThumbnailChat';
import { PhotoPicker } from './PhotoPicker';

// The card's "Thumbnail & Title Drafts" section: the brainstorming in Packaging\Drafts before a version is made.
// At the top, Write Brief: the AIs John chose write Brief.md and review it, each with vidIQ if ticked, and the summary
// AI picks the top 3 title and thumbnail pairs (server/brief.ts). The top 3 show as cards to choose from; the full brief opens below them, then one
// box per AI conversation with every image it made, newest first, and what was asked. Once a pair and its photo are
// chosen, Make Thumbnail asks ChatGPT or Gemini for one (server/thumbnails.ts), and each draft has a box for changes.
export function DraftsSection({ piece, drafts, research, onChanged }: { piece: string; drafts: Drafts | null; research?: Research; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  const thumbs = useThumbJobs(piece, open, onChanged);
  const images = drafts?.conversations.reduce((n, c) => n + c.images.length, 0) ?? 0;
  const conversations = drafts?.conversations.length ?? 0;
  // The brief, the top 3 and the photos take a lot of room; once there are drafts, they start folded away.
  const [briefOpen, setBriefOpen] = useState(conversations === 0);
  const briefSummary = [drafts?.brief ? 'brief written' : 'no brief yet', drafts?.choice ? `pair ${drafts.choice.index + 1} chosen` : null, drafts?.choice?.photo ? `photo ${drafts.choice.photo.split('/').pop()}` : null].filter(Boolean).join(', ');
  return (
    <details className="drafts" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        Generate Packaging{' '}
        <span className="muted small-text">
          ·{' '}
          {drafts
            ? `${drafts.brief ? 'brief, ' : ''}${conversations} ${conversations === 1 ? 'conversation' : 'conversations'}, ${images} ${images === 1 ? 'image' : 'images'}`
            : 'none yet'}
        </span>
      </summary>
      {open && (
        <details className="brief-area" open={briefOpen} onToggle={(e) => setBriefOpen(e.currentTarget.open)}>
          <summary>
            Brief, Top 3, Photo and Make Thumbnail <span className="muted small-text">· {briefSummary}</span>
          </summary>
          <WriteBrief piece={piece} hasBrief={!!drafts?.brief} hasPicks={!!drafts?.picks} folder={drafts?.path} briefFile={drafts?.brief ?? null} research={research} onChanged={onChanged} />
          {drafts && (drafts.brief || drafts.picks) && <ShotListSuggestions piece={piece} brief={drafts.brief} picks={drafts.picks ?? []} />}
          {drafts?.picks && <TopPicks piece={piece} picks={drafts.picks} choice={drafts.choice} thumbs={thumbs} onChanged={onChanged} />}
          {drafts?.choice?.photo && <MakeThumbnail piece={piece} choice={drafts.choice} thumbs={thumbs} onChanged={onChanged} />}
        </details>
      )}
      {drafts && (
        <>
          {conversations > 0 && (
            <details className="yt-section generated-packages" open>
              <summary>Generated Packages <span className="muted">{conversations} {conversations === 1 ? 'conversation' : 'conversations'} · {images} {images === 1 ? 'image' : 'images'}{thumbs.jobs.some((j) => j.state === 'working') ? ' · some still being made' : ''}</span></summary>
              <div className="drafts-grid">
                {orderDraftConversations(drafts.conversations).map((c) => (
                  <Conversation key={c.path} piece={piece} conversation={c} chosenPhoto={drafts.choice?.photo ?? null} job={thumbs.jobs.find((j) => j.conversation === c.path)} thumbs={thumbs} onChanged={onChanged} />
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </details>
  );
}

function ShotListSuggestions({ piece, brief, picks }: { piece: string; brief: { path: string; modified?: number } | null; picks: BriefPick[] }) {
  const [text, setText] = useState('');
  const [shots, setShots] = useState<ExpressionShot[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  // Which AI compares new looks with the ones already on the list. Remembered in this browser.
  const [ai, setAi] = useAiFor('shot-list-add');
  useEffect(() => {
    let active = true;
    setText(''); setError(''); setMessage('');
    if (brief) void getText('projects', brief.path).then(value => { if (active) setText(value); }, (e: Error) => { if (active) setError(`Could Not Read the Brief: ${e.message}`); });
    const load = () => { void getJson<ExpressionShot[]>('/api/expressions/shot-list').then(value => { if (active) setShots(value); }, (e: Error) => { if (active) setError(e.message); }); };
    load(); window.addEventListener('hq-expression-shot-list-changed', load);
    return () => { active = false; window.removeEventListener('hq-expression-shot-list-changed', load); };
  }, [piece, brief?.path, brief?.modified]);
  const suggestions = expressionShotSuggestions(text, picks);
  const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  // A suggestion's words stay on the look it became or was merged into.
  const onList = (expression: string) => shots.some(shot => shot.sources.some(source => source.text !== undefined && normalized(source.text) === normalized(expression)));
  const missing = suggestions.filter(item => !onList(item.expression));
  const add = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await postJson<{ shots: ExpressionShot[]; added: number; merged: number; error?: string }>('/api/expressions/shot-list/add', { piece, shots: missing, ai });
      setShots(result.shots); setMessage(shotListMessage(result));
      if (result.error) setError(result.error);
      window.dispatchEvent(new Event('hq-expression-shot-list-changed'));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return <details className="yt-section shot-suggestions"><summary>Expression Suggestions for the Shot List <span className="muted">{suggestions.length} suggestions · {suggestions.length - missing.length} on the list</span></summary>
    <p className="muted small-text">Every expression the brief and its picks suggest goes onto the Shot List in Expressions by itself when the top 3 are picked. A look the list already has, worded differently, is merged into it.</p>
    <ul className="shot-suggestion-list">
      {suggestions.map(item => <li key={item.expression} className="shot-suggestion"><strong>{item.context}</strong> · {item.expression}<span className="muted"> · {onList(item.expression) ? 'On Shot List' : 'Not on Shot List'}</span></li>)}
    </ul>
    {!suggestions.length && !error && <p className="muted small-text">No labelled expression suggestions found.</p>}
    {missing.length > 0 && <div className="expression-inbox-actions">
      <button disabled={busy} onClick={() => void add()}>{busy ? 'Adding…' : `Add ${missing.length} to Shot List`}</button>
      <AiSelect value={ai} onChange={setAi} title="Which AI checks the new looks against the ones already on the Shot List" />
    </div>}
    {message && <p role="status">{message}</p>}{error && <p className="error" role="alert">{error}</p>}
  </details>;
}
/** "2 new looks added to the Shot List; 1 merged into a look it already had." */
export function shotListMessage({ added, merged }: { added: number; merged: number }): string {
  const looks = (n: number) => `${n} ${n === 1 ? 'look' : 'looks'}`;
  const parts = [added ? `${added === 1 ? '1 new look' : `${added} new looks`} added to the Shot List` : '', merged ? `${looks(merged)} merged into ${merged === 1 ? 'a look' : 'looks'} it already had` : ''].filter(Boolean);
  return parts.length ? `${parts.join('; ')}.` : 'Nothing new for the Shot List.';
}
interface ThumbJobs {
  jobs: ThumbJob[];
  /** Call after starting one: checks again, and keeps checking while any is working. */
  refresh: () => void;
}

/** The thumbnails being made for this piece. While any is working, checks every few seconds; when one finishes, the card reloads. */
function useThumbJobs(piece: string, open: boolean, onChanged?: () => void): ThumbJobs {
  const [jobs, setJobs] = useState<ThumbJob[]>([]);
  const before = useRef<Record<string, string>>({});
  const load = (isActive?: () => boolean) =>
    getJson<ThumbJob[]>(`/api/thumbs?piece=${encodeURIComponent(piece)}`).then((list) => {
      if (isActive && !isActive()) return;
      const finished = list.some((j) => before.current[j.conversation] === 'working' && j.state !== 'working');
      before.current = Object.fromEntries(list.map((j) => [j.conversation, j.state]));
      setJobs(list);
      if (finished) onChanged?.();
    }, () => undefined);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [open, piece]);
  const working = jobs.some((j) => j.state === 'working');
  useEffect(() => {
    if (!working || !open) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 4000);
    return () => { active = false; clearInterval(timer); };
  }, [working, open, piece]);
  return { jobs, refresh: () => void load() };
}

/** Make Thumbnail: sends the chosen pair and photo to ChatGPT or Gemini. Each go becomes a new draft below. */
function MakeThumbnail({ piece, choice, thumbs, onChanged }: { piece: string; choice: BriefChoice; thumbs: ThumbJobs; onChanged?: () => void }) {
  const [error, setError] = useState('');
  const make = (ai: 'codex' | 'gemini') => {
    setError('');
    postJson('/api/thumbs/make', { piece, ai }).then(
      () => {
        thumbs.refresh();
        onChanged?.(); // the new draft's box appears at once, marked as working
      },
      (e: Error) => setError(e.message),
    );
  };
  return (
    <div className="make-thumbnail">
      <h4>Make Thumbnail</h4>
      <p className="muted small-text">
        For {choice.pick.thumbnailText.toUpperCase()} with {choice.photo?.split('/').pop()}. Each go is a new draft below, and takes a minute or two.
        In tests, ChatGPT kept your likeness better than Gemini.
      </p>
      <div className="claude-buttons">
        <button className="small" onClick={() => make('codex')}>
          Make with ChatGPT
        </button>
        <button className="small" onClick={() => make('gemini')}>
          Make with Gemini
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** The top 3 title and thumbnail pairs, as cards. Choose saves one (Choice.json); then its photos appear to pick from. */
function TopPicks({ piece, picks, choice, thumbs, onChanged }: { piece: string; picks: BriefPick[]; choice: BriefChoice | null; thumbs: ThumbJobs; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rankAi, setRankAi] = useAiFor('rank-photos');
  const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
  const [useCodex, setUseCodex] = useRemembered('hq-batch-codex', true, isBool);
  const [useGemini, setUseGemini] = useRemembered('hq-batch-gemini', true, isBool);
  const [batch, setBatch] = useState<BatchThumbJob | null>(null);
  const lastPairs = useRef('');
  const loadBatch = (isActive?: () => boolean) =>
    getJson<BatchThumbJob | null>(`/api/thumbs/batch?piece=${encodeURIComponent(piece)}`).then(
      (job) => {
        if (isActive && !isActive()) return;
        setBatch(job);
        const signature = job ? job.pairs.map((p) => `${p.state}:${p.conversations?.length ?? 0}`).join('|') : '';
        if (signature && signature !== lastPairs.current) {
          lastPairs.current = signature;
          thumbs.refresh();
          onChanged?.();
        }
      },
      () => undefined,
    );
  useEffect(() => {
    let active = true;
    lastPairs.current = '';
    void loadBatch(() => active);
    return () => { active = false; };
  }, [piece]);
  useEffect(() => {
    if (batch?.state !== 'working') return;
    let active = true;
    const timer = setInterval(() => void loadBatch(() => active), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [batch?.state, piece]);
  const selectedAis = [...(useCodex ? ['codex' as const] : []), ...(useGemini ? ['gemini' as const] : [])];
  /** Makes the drafts of every pair, or of the pairs numbered from 0 in `only`. */
  const makeAll = (only?: number[]) => {
    if (!selectedAis.length) return;
    setError('');
    postJson<BatchThumbJob>('/api/thumbs/make-all', { piece, ai: rankAi, ais: selectedAis, ...(only ? { only } : {}) }).then(
      (job) => {
        lastPairs.current = '';
        setBatch(job);
        thumbs.refresh();
      },
      (e: Error) => setError(e.message),
    );
  };
  // The saved choice counts only while it's still one of these picks (a new brief brings new picks).
  const chosen = isCurrentChoice(choice, picks) ? choice!.index : null;
  const choose = (index: number) => {
    setBusy(true);
    setError('');
    postJson('/api/brief/choose', { piece, index }).then(() => onChanged?.(), (e: Error) => setError(e.message)).finally(() => setBusy(false));
  };
  const batchWorking = batch?.state === 'working';
  const totalDrafts = picks.length * selectedAis.length;
  const aiLabel = useCodex && useGemini ? `All ${totalDrafts}` : useCodex ? `${totalDrafts} ChatGPT` : useGemini ? `${totalDrafts} Gemini` : '0';
  return (
    <div className="top-picks">
      <h4>Top 3 Title and Thumbnail Pairs</h4>
      <div className="batch-thumbs-bar">
        <label className="small-text batch-ai-check">
          <input type="checkbox" checked={useCodex} disabled={batchWorking} onChange={(e) => setUseCodex(e.target.checked)} /> ChatGPT
        </label>
        <label className="small-text batch-ai-check">
          <input type="checkbox" checked={useGemini} disabled={batchWorking} onChange={(e) => setUseGemini(e.target.checked)} /> Gemini
        </label>
        <button className="small" disabled={batchWorking || !selectedAis.length} onClick={() => makeAll()}>
          {batchWorking ? `Making ${batch.ais.length === 2 ? `All ${picks.length * 2}` : `${picks.length} ${batch.ais[0] === 'codex' ? 'ChatGPT' : 'Gemini'}`} Drafts…` : `Make ${aiLabel} Drafts`}
        </button>
        <AiSelect value={rankAi} onChange={setRankAi} title="Which AI picks the best photo for each pair" />
        <span className="muted small-text">Picks the #1 photo for each pair and makes drafts with the checked AIs.</span>
      </div>
      {batch && (
        <ul className="batch-thumbs-status small-text">
          {batch.pairs.map((p) => (
            <li key={p.index}>
              <strong>Pair {p.index + 1}</strong> ({p.thumbnailText.toUpperCase()}):{' '}
              {p.state === 'pending' && <span className="muted">Waiting…</span>}
              {p.state === 'ranking' && <span>Picking best photo…</span>}
              {p.state === 'generating' && <span>Making ChatGPT &amp; Gemini drafts with {p.photo?.split('/').pop()}…</span>}
              {p.state === 'done' && (
                <span>
                  Done with {p.photo?.split('/').pop()}
                  {p.reason ? <span className="error"> · {p.reason}</span> : null}
                </span>
              )}
              {p.state === 'skipped' && <span className="muted">Skipped — {p.reason}</span>}
              {p.state === 'failed' && <span className="error">Failed — {p.reason}</span>}
            </li>
          ))}
        </ul>
      )}
      {batch?.state === 'failed' && batch.error && <p className="error small-text">{batch.error}</p>}
      <div className="top-picks-grid">
        {picks.map((p, i) => (
          <div key={i} className={`top-pick${chosen === i ? ' chosen' : ''}`}>
            <div className="top-pick-actions"><button className="small" disabled={busy || chosen === i} onClick={() => choose(i)}> {chosen === i ? 'Choosing Photo' : 'Choose Photo'} </button> <button className="small" disabled={batchWorking || !selectedAis.length} onClick={() => makeAll([i])} title="Picks the #1 photo for this pair and makes its drafts with the checked AIs">Make {selectedAis.length || 1} {selectedAis.length === 1 ? 'Draft' : 'Drafts'}</button></div>
            <div className="top-pick-text">
              <ThumbnailWords text={p.thumbnailText} accent={p.accent} />
            </div>
            <p className="top-pick-title">{p.title}</p>
            <details className="yt-section">
              <summary>Expression, Concept and Why</summary>
              <p className="small-text"><span className="muted">Expression:</span> {p.expression}</p>
              <p className="small-text"><span className="muted">Visual Concept:</span> {p.background}</p>
              <p className="small-text"><span className="muted">Why:</span> {p.why}</p>
              {p.backedBy.length > 0 && <p className="muted small-text">Backed by {p.backedBy.join(', ')}</p>}
            </details>
            {(p.description || p.tags || p.pinnedComment) && (
              <details className="yt-section">
                <summary>Metadata</summary>
                {p.description && <p className="small-text" style={{ whiteSpace: 'pre-wrap' }}><span className="muted">Description:</span> {p.description}</p>}
                {p.tags && <p className="small-text"><span className="muted">Tags:</span> {p.tags}</p>}
                {p.pinnedComment && <p className="small-text" style={{ whiteSpace: 'pre-wrap' }}><span className="muted">Pinned Comment:</span> {p.pinnedComment}</p>}
              </details>
            )}
          </div>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {chosen !== null && choice && <PhotoPicker key={chosen} pick={choice.pick} photo={choice.photo} endpoints={{ rankingUrl: `/api/brief/ranking?piece=${encodeURIComponent(piece)}`, rankUrl: '/api/brief/rank-photos', rankBody: { piece }, photoUrl: '/api/brief/photo', photoBody: { piece }, pairShotUrl: '/api/brief/pair-shot' }} onChanged={onChanged} />}
    </div>
  );
}

/** Write Brief: the source it will use, the question for vidIQ and Ask Studio, boxes for John's notes and their answers, the button, and each AI's progress. */
/** What the research question for vidIQ and Ask Studio is filled in with, and the video's ID once it's on YouTube. */
export interface Research extends ResearchFacts { videoId?: string }

/** The three boxes, kept in this browser per video so pasted research isn't lost on a reload. */
function useBriefBoxes(piece: string) {
  const key = `hq-brief-notes:${piece}`;
  const [boxes, setBoxes] = useState<{ notes: string; vidiq: string; studio: string }>(() => {
    try {
      return { notes: '', vidiq: '', studio: '', ...JSON.parse(localStorage.getItem(key) ?? '{}') };
    } catch {
      return { notes: '', vidiq: '', studio: '' };
    }
  });
  const set = (part: 'notes' | 'vidiq' | 'studio', value: string) =>
    setBoxes((b) => {
      const next = { ...b, [part]: value };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* kept only until the page is reloaded */
      }
      return next;
    });
  return [boxes, set] as const;
}

type BoxName = 'notes' | 'vidiq' | 'studio';

function WriteBrief({ piece, hasBrief, hasPicks, folder, briefFile, research, onChanged }: { piece: string; hasBrief: boolean; hasPicks: boolean; /** The drafts folder, and Brief.md when there is one: their buttons sit with Write Brief. */ folder?: string; briefFile: { path: string; size?: number } | null; research?: Research; onChanged?: () => void }) {
  const [showBrief, setShowBrief] = useState(false);
  const [plan, setPlan] = useRemembered<BriefSlots>('hq-brief-plan', DEFAULT_BRIEF_SLOTS, isBriefSlots);
  // Screenshots pasted into the boxes. Unlike the text, they aren't kept over a reload (too big for the browser's storage).
  const [shots, setShots] = useState<Record<BoxName, Pasted[]>>({ notes: [], vidiq: [], studio: [] });
  const images = { notes: shots.notes.map((s) => s.data), vidiq: shots.vidiq.map((s) => s.data), studio: shots.studio.map((s) => s.data) };
  const [source, setSource] = useState<BriefSource | null | undefined>(undefined);
  const [job, setJob] = useState<BriefJob | null>(null);
  const [boxes, setBox] = useBriefBoxes(piece);
  // The AIs get the three boxes as one text, each part under its own heading.
  const notes = combineNotes(boxes.notes, boxes.vidiq, boxes.studio);
  // Not on YouTube yet: vidIQ and Ask Studio can't watch it, so the question carries its transcript (or script).
  const [sourceText, setSourceText] = useState<{ kind: 'transcript' | 'script'; text: string } | null>(null);
  const onYoutube = !!research?.url;
  useEffect(() => {
    if (onYoutube) return setSourceText(null);
    let active = true;
    getJson<{ kind: 'transcript' | 'script'; text: string } | null>(`/api/brief/source-text?piece=${encodeURIComponent(piece)}`).then(
      (r) => active && setSourceText(r),
      () => active && setSourceText(null),
    );
    return () => {
      active = false;
    };
  }, [piece, onYoutube, source?.path]);
  const question = research ? researchQuestion({ ...research, source: sourceText ?? undefined }) : '';
  const [error, setError] = useState('');
  const wasRunning = useRef(false);

  const load = (isActive?: () => boolean) =>
    getJson<{ source: BriefSource | null; job: BriefJob | null }>(`/api/brief?piece=${encodeURIComponent(piece)}`).then(
      (r) => {
        if (isActive && !isActive()) return;
        setSource(r.source);
        setJob(r.job);
      },
      (e: Error) => { if (!isActive || isActive()) setError(e.message); },
    );
  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [piece]);

  // While the AIs work, check every few seconds. When they finish, the card reloads to show the new brief.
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
  }, [running, piece]);

  const start = () => {
    if (hasBrief && !window.confirm('Write a new brief? The current Brief.md is kept, renamed with its date and time.')) return;
    setError('');
    postJson<BriefJob>('/api/brief/start', { piece, notes, images, plan: briefPlan(plan) }).then(setJob, (e: Error) => setError(e.message));
  };
  // For a brief written before there were picks, or to pick again: only the last step, about a minute.
  const pick = () => {
    setError('');
    postJson<BriefJob>('/api/brief/picks', { piece, notes, images, picker: plan.picker }).then(setJob, (e: Error) => setError(e.message));
  };
  const steps = briefPlan(plan).steps;
  const usesVidiq = steps.some((s) => s.vidiq);

  if (source === undefined) return error ? <p className="error">{error}</p> : null;
  return (
    <div className="write-brief">
      <p className="muted small-text">
        {source
          ? `Made from the ${source.kind}: ${source.path.split('/').pop()}. ${aiName(steps[0].ai)} writes the brief${steps.length > 1 ? `, ${steps.slice(1).map((s) => aiName(s.ai)).join(' and ')} ${steps.length > 2 ? 'each add' : 'adds'} a review` : ''}, and ${aiName(plan.picker)} picks the top 3.${usesVidiq ? ' Each AI with vidIQ ticked uses a few vidIQ credits.' : ''} It takes several minutes.`
          : 'There is no transcript in Subtitles and no script (a file with "script" in its name) to make a brief from yet.'}
      </p>
      {source && !running && (
        <>
          <details className="yt-section">
            <summary>YouTube AIs <span className="muted">vidIQ and Ask Studio</span></summary>
              {question && (
                <details className="research-question">
                  <summary>Question for vidIQ and Ask Studio</summary>
                  <p className="muted small-text">Paste it into vidIQ and into Ask Studio, then paste each answer into its box below.</p>
                  <pre className="lvy-value">{question}</pre>
                  <div className="draft-use">
                    <CopyButton text={question} label="Copy Question" />
                    {research?.videoId && (
                      <YouTubeOpenLink href={`https://studio.youtube.com/video/${encodeURIComponent(research.videoId)}/edit`} studio />
                    )}
                  </div>
                </details>
              )}
            <details className="yt-section">
              <summary>Notes and Answers <span className="muted">{[boxes.notes, boxes.vidiq, boxes.studio].filter((v) => v.trim()).length} of 3 filled in</span></summary>
              <BriefBox label="Notes for the AIs" value={boxes.notes} onText={(v) => setBox('notes', v)} images={shots.notes} onImages={(i) => setShots({ ...shots, notes: i })} placeholder="Optional: for example what you don't like about the current thumbnail, or which version is on YouTube" />
              <BriefBox label="vidIQ's answer" value={boxes.vidiq} onText={(v) => setBox('vidiq', v)} images={shots.vidiq} onImages={(i) => setShots({ ...shots, vidiq: i })} placeholder="Paste what vidIQ suggested, such as its title and tag scores" />
              <BriefBox label="Ask Studio's answer" value={boxes.studio} onText={(v) => setBox('studio', v)} images={shots.studio} onImages={(i) => setShots({ ...shots, studio: i })} placeholder="Paste what Ask Studio suggested" />
            </details>
          </details>
          <BriefPlanPicker
            value={plan}
            onChange={setPlan}
            actions={[
              <button className="small" onClick={start}>{hasBrief ? 'Write New Brief' : 'Write Brief'}</button>,
              hasBrief && (
                <button className="small" onClick={pick} title={`${aiName(plan.picker)} reads the brief and its reviews and picks the top 3 pairs again (about a minute)`}>
                  {hasPicks ? 'Pick Top 3 Again' : 'Pick Top 3'}
                </button>
              ),
              folder && <button className="small" onClick={() => openInExplorer('projects', folder)}>Open Drafts Folder</button>,
              briefFile && <button className="small" onClick={() => setShowBrief(!showBrief)}>{showBrief ? 'Hide Full Brief' : 'Show Full Brief'}</button>,
            ]}
          />
          {showBrief && briefFile && <FileText key={briefFile.path + briefFile.size} path={briefFile.path} />}
        </>
      )}
      {job && (
        <ul className="brief-steps">
          {job.steps.map((s, i) => (
            <li key={i} className={`brief-step brief-${s.state}`}>
              {s.name} {s.role === 'writes' ? 'writes the brief' : s.role === 'reviews' ? 'reviews it' : 'picks the top 3'}{s.vidiq ? ' (with vidIQ)' : ''}: {STATE_WORDS[s.state]}
              {s.error && <span className="error"> {s.error}</span>}
            </li>
          ))}
        </ul>
      )}
      {job?.kept && <p className="muted small-text">The earlier brief was kept as {job.kept}.</p>}
      {job?.status === 'running' && job.steps.at(-1)?.state === 'done' && <p className="muted small-text">Adding the expressions to the Shot List…</p>}
      {job?.shotList && <p className="muted small-text">{shotListMessage(job.shotList)}</p>}
      {job?.shotList?.error && <p className="error small-text">{job.shotList.error}</p>}
      {job?.error && <p className="error">{job.error}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}


function Conversation({ piece, conversation, chosenPhoto, job, thumbs, onChanged }: { piece: string; conversation: DraftConversation; chosenPhoto: string | null; job?: ThumbJob; thumbs: ThumbJobs; onChanged?: () => void }) {
  // A photo of John chosen since this conversation started can go with a new round, as its new identity reference.
  const newPhoto = chosenPhoto && chosenPhoto !== conversation.photo ? chosenPhoto : null;
  const [sendPhoto, setSendPhoto] = useState(false);
  const rounds = [...conversation.images].reverse(); // newest first
  const [shown, setShown] = useState<string | undefined>(undefined);
  const current = rounds.find((r) => r.path === shown) ?? rounds[0];
  const pick = (current && conversation.roundPicks?.[current.name]) ?? conversation.pick;
  const [using, setUsing] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [used, setUsed] = useState('');
  const [error, setError] = useState('');
  const [copiedPath, setCopiedPath] = useState('');
  const windowTitle = pick?.title ? `${conversation.name} — ${pick.title}` : conversation.name;
  const discussionUrl = `/api/thumbs/discussion?piece=${encodeURIComponent(piece)}&image=${encodeURIComponent(current?.path ?? '')}&conversation=${encodeURIComponent(conversation.path)}`;
  const working = job?.state === 'working';
  const withPhoto = !!newPhoto && sendPhoto;
  const generateRound = (ai: 'codex' | 'gemini', text: string, pasted: string[], onDone: () => void) => {
    setError('');
    postJson('/api/thumbs/change', { piece, conversation: conversation.path, text, pasted, drafts: [], photo: withPhoto, ai }).then(
      () => {
        setSendPhoto(false);
        setShown(undefined); // show the new round when it arrives
        onDone();
        thumbs.refresh();
      },
      (e: Error) => setError(e.message),
    );
  };
  const savePastedFile = (file: File) => {
    setPasting(true);
    setError('');
    const reader = new FileReader();
    reader.onerror = () => { setPasting(false); setError('Could not read the pasted image.'); };
    reader.onload = () => {
      postJson<{ round: string }>('/api/thumbs/paste', { piece, conversation: conversation.path, data: String(reader.result ?? '') })
        .then(
          (res) => {
            setShown(undefined);
            setUsed(`Pasted round ${res.round}.`);
            thumbs.refresh();
            onChanged?.();
          },
          (e: Error) => setError(e.message),
        )
        .finally(() => setPasting(false));
    };
    reader.readAsDataURL(file);
  };
  const onPasteImage = (e: React.ClipboardEvent) => {
    if (working || pasting) return;
    const item = [...e.clipboardData.items].find((i) => /^image\/(png|jpeg|webp)$/i.test(i.type));
    const file = item?.getAsFile();
    if (!file) return;
    e.preventDefault();
    savePastedFile(file);
  };
  const pasteFromClipboard = async () => {
    if (working || pasting) return;
    setError('');
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => /^image\/(png|jpeg|webp)$/i.test(t));
        if (type) {
          const blob = await item.getType(type);
          savePastedFile(new File([blob], 'pasted', { type }));
          return;
        }
      }
      setError('No PNG, JPEG, or WebP image found in clipboard. Copy the image first, or click the thumbnail area and press Ctrl+V.');
    } catch {
      setError('Click the thumbnail area above and press Ctrl+V to paste.');
    }
  };
  const draftContent = (
    <>
      <div onPaste={onPasteImage} tabIndex={0} title="Click here and press Ctrl+V to paste a thumbnail image">
        {current ? (
          <a href={fileUrl('projects', current.path)} target="_blank" rel="noreferrer" title="Open full size">
            <img src={thumbUrl('projects', current.path, 640)} alt={`${conversation.name}, ${current.name}`} />
          </a>
        ) : (
          <NoThumbnail />
        )}
      </div>
      {rounds.length > 1 && (
        <div className="draft-rounds">
          {rounds.map((r) => (
            <button key={r.path} className={`small version ${r.path === current?.path ? 'active' : ''}`} onClick={() => setShown(r.path)}>
              {r.name.replace(/\.[^.]+$/, '')}
            </button>
          ))}
        </div>
      )}
      {pick && (
        <div className="draft-pair">
          <div className="draft-pair-title">{pick.title}</div>
          <div className="muted small-text">Thumbnail Text: {pick.thumbnailText.toUpperCase()}</div>
          {pick.thumbnailIdea && (
            <details className="yt-section">
              <summary>Thumbnail Idea</summary>
              <p>{pick.thumbnailIdea}</p>
            </details>
          )}
        </div>
      )}
      {working && <p className="brief-working small-text">{job?.ai ? aiName(job.ai) : conversation.name.replace(/ \d+$/, '')} is working on it…</p>}
      {job?.state === 'failed' && <p className="error small-text">{job.error}</p>}
      <ThumbnailChat
        key={conversation.path}
        loadUrl={discussionUrl}
        sendUrl="/api/thumbs/discussion"
        sendExtra={{ piece, conversation: conversation.path }}
        picUrl={(name) => `/api/thumbs/discussion/image?piece=${encodeURIComponent(piece)}&image=${encodeURIComponent(current?.path ?? '')}&conversation=${encodeURIComponent(conversation.path)}&name=${encodeURIComponent(name)}`}
        image={current?.path ?? ''}
        jobState={job?.state}
        generatingAi={working ? job?.ai : undefined}
        canGenerate={rounds.length > 0 && !working}
        newPhoto={newPhoto}
        conversationPhoto={conversation.photo}
        sendPhoto={sendPhoto}
        onSendPhotoChange={setSendPhoto}
        onGenerate={generateRound}
      />
      <div className="draft-use">
        <button className="small" disabled={working || pasting} onClick={() => void pasteFromClipboard()}>
          {pasting ? 'Pasting…' : 'Paste Image'}
        </button>
        <button
          className="small"
          disabled={!current || working || using || copiedPath === current.path}
          onClick={() => {
            if (!current) return;
            setUsing(true);
            setError('');
            postJson<{ path: string }>('/api/expressions/inbox/copy-thumbnail', { piece, image: current.path })
              .then(
                (result) => {
                  setCopiedPath(current.path);
                  setUsed(`Copied to Expression Inbox: ${result.path}`);
                  window.dispatchEvent(new Event('hq-expression-inbox-changed'));
                },
                (e: Error) => setError(e.message),
              )
              .finally(() => setUsing(false));
          }}
        >
          Copy to Expression Inbox
        </button>
        {conversation.requests && <TextToggle label="Requests" path={conversation.requests.path} inline />}
      </div>
      {used && <p className="small-text picked-label">{used}</p>}
      {error && <p className="error small-text">{error}</p>}
    </>
  );
  return <PopOutDraft name={conversation.name} windowTitle={windowTitle}>{draftContent}</PopOutDraft>;
}
