import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

import {
  fileUrl,
  getJson,
  postJson,
  type ClaudeRun,
  type PlannedShort,
  type ShortSegment,
  type ShortsOverview,
  type ShortsStrategy,
  type TimedWord,
} from './api';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ClaudeChat } from './ClaudeChat';
import { AI_OPTIONS, AiSelect, aiName, useAiFor, useRemembered } from './AiChoice';
import { AnalysisPlanPicker, DEFAULT_PLAN, isPlan, type AnalysisPlan } from './AnalyticsAnalysis';
import type { AiId } from './api';
import { CleanUp } from './CleanUp';
import { groupPlannedShorts } from './shortsGrouping';
import { dragEdge, moveRow, nextShortId, parseTime, rangeOfWords, showTime, trimWindow, wordAt, wordInClip, type TrimWindow } from './shortsTime';

/** Sent when a short in the plan opens, so the others close. */
const PLAN_SHORT_OPENED = 'hq-plan-short-opened';

type Transcript = { file: string; words: TimedWord[] } | null;

// The shorts of a longform, on its page: the AI proposes a list (Shorts\Shorts Plan.json), John edits it here (every
// change is saved to that file straight away) and makes each short from its row.
export function ShortsPlanCard({ video, onChanged }: { video: string; onChanged?: () => void }) {
  const [state, setState] = useState<ShortsOverview | null>(null);
  const [strategy, setStrategy] = useState<ShortsStrategy>('direct');
  const [transcript, setTranscript] = useState<Transcript>(null);
  const [draft, setDraft] = useState('');
  const [making, setMaking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A failed Make or Regenerate shows its message under that short's buttons, not at the top.
  const [makeError, setMakeError] = useState<{ id: string; message: string } | null>(null);
  // The AI for direct clips and notes about the list.
  const [ai, setAi] = useAiFor('shorts');
  // The AI for making each short, regenerating it, and notes on that short.
  const [makeAi, setMakeAi] = useAiFor('shorts-make');
  // Which AIs propose recut shorts independently, and which one makes the final pick.
  const [recutAiPlan, setRecutAiPlan] = useRemembered<AnalysisPlan>('hq-recut-shorts-plan', DEFAULT_PLAN, isPlan);
  const noCapCut = makeAi === 'gemini';

  const fail = (e: Error) => setError(e.message);
  const saveSeq = useRef(0);
  const inFlightSaves = useRef(0);
  const saveQueue = useRef(Promise.resolve());
  const refresh = () => {
    const seq = saveSeq.current;
    return getJson<ShortsOverview>(`/api/shorts?video=${encodeURIComponent(video)}`).then((s) => {
      setState((prev) => {
        if (!prev && !s.plan && !s.run && (s.recut.plan || s.recut.run)) setStrategy('recut');
        if (prev && (saveSeq.current !== seq || inFlightSaves.current > 0)) {
          return strategy === 'recut'
            ? { ...s, recut: { ...s.recut, plan: prev.recut.plan } }
            : { ...s, plan: prev.plan };
        }
        return s;
      });
      return s;
    }, fail);
  };

  useEffect(() => {
    saveSeq.current++;
    setState(null);
    setStrategy('direct');
    setTranscript(null);
    setDraft('');
    setError(null);
    refresh();
  }, [video]);

  const proposingDirect = state?.run?.status === 'running';
  const proposingRecut = state?.recut.run?.status === 'running' || state?.recut.briefJob?.status === 'running';
  const proposing = strategy === 'recut' ? proposingRecut : proposingDirect;
  const hasPlan = !!(state?.plan || state?.recut.plan);
  useEffect(() => {
    getJson<Transcript>(`/api/shorts/transcript?video=${encodeURIComponent(video)}`).then(setTranscript, fail);
  }, [video, hasPlan]);

  // While the AI works on anything here, check for news every 2 seconds.
  const busy = proposingDirect || proposingRecut || Object.values(state?.builds ?? {}).some((b) => b.status === 'running');
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) onChanged?.();
    wasBusy.current = busy;
  }, [busy]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [busy, video]);

  // The retention graph is only a screenshot pasted into its own box, after clicking it. Pasting anywhere on the page
  // used to count, and screenshots meant for other boxes (vidIQ's tags, 2026-11-15 and 16) replaced the real graph.
  const root = useRef<HTMLDivElement>(null);
  const pasteRetention = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const item = [...e.clipboardData.items].find((i) => i.type === 'image/png');
    const file = item?.getAsFile();
    if (!file) return;
    e.preventDefault();
    const reader = new FileReader();
    reader.onload = () => {
      const png = String(reader.result).split(',')[1];
      setError(null);
      postJson('/api/shorts/retention', { video, png }).then(refresh, fail);
    };
    reader.readAsDataURL(file);
  };

  if (!state) return null;

  const { builds, exportFile, retention, drafts } = state;
  const plan = strategy === 'recut' ? state.recut.plan : state.plan;
  const planError = strategy === 'recut' ? state.recut.planError : state.planError;
  const run = strategy === 'recut' ? state.recut.run : state.run;
  const proposeJob = strategy === 'recut' ? 'shorts-recut' : 'shorts';
  const source = draft || drafts[0] || '';
  const groups = groupPlannedShorts(plan?.shorts ?? [], builds, making);

  const propose = (which: ShortsStrategy) => {
    const existing = which === 'recut' ? state.recut.plan : state.plan;
    const label = which === 'recut' ? 'Recut Shorts' : 'Direct Shorts';
    if (existing && !confirm(`Propose a new ${label} list? Your current list is kept as a separate file in the Shorts folder.`)) return;
    setError(null);
    setStrategy(which);
    if (which === 'recut') {
      postJson('/api/shorts/recut-brief', { video, plan: recutAiPlan }).then(refresh, fail);
    } else {
      postJson('/api/shorts/propose', { video, ai, strategy: 'direct' }).then(refresh, fail);
    }
  };
  const stop = (job: string) => postJson('/api/shorts/stop', { video, job }).then(refresh, fail);
  const send = (job: string, text: string, files: string[], targetAi: AiId = ai) => {
    setError(null);
    postJson('/api/shorts/note', { video, job, text, ai: targetAi, files }).then(refresh, fail);
  };
  const save = (shorts: PlannedShort[], rejected: PlannedShort[]) => {
    setError(null);
    const seq = ++saveSeq.current;
    inFlightSaves.current++;
    setState((prev) => {
      if (!prev) return prev;
      return strategy === 'recut'
        ? { ...prev, recut: { ...prev.recut, plan: { shorts, rejected } } }
        : { ...prev, plan: { shorts, rejected } };
    });
    saveQueue.current = saveQueue.current
      .then(async () => {
        await postJson('/api/shorts/plan', { video, shorts, rejected, strategy });
      })
      .catch(async (e) => {
        fail(e);
        if (saveSeq.current === seq) await refresh();
      })
      .finally(() => {
        inFlightSaves.current--;
      });
  };
  const make = (s: PlannedShort, how: 'make' | 'regenerate' = 'make') => {
    setError(null);
    setMakeError(null);
    setMaking(s.id);
    postJson(`/api/shorts/${how}`, { video, id: s.id, draft: source, ai: makeAi, strategy })
      .then(
        () => {
          onChanged?.();
          return refresh();
        },
        (e: Error) => setMakeError({ id: s.id, message: e.message }),
      )
      .finally(() => setMaking(null));
  };

  const card = (s: PlannedShort, nearMiss: boolean) => {
    if (!plan) return null;
    const list = nearMiss ? plan.rejected : plan.shorts;
    const put = (rows: PlannedShort[]) => (nearMiss ? save(plan.shorts, rows) : save(rows, plan.rejected));
    return (
      <ShortCard
        key={s.id}
        short={s}
        nearMiss={nearMiss}
        words={transcript?.words ?? null}
        exportFile={exportFile}
        build={builds[s.id] ?? null}
        making={making === s.id}
        makeError={makeError?.id === s.id ? makeError.message : null}
        canMake={!!source && !making && !noCapCut}
        ai={makeAi}
        onAiChange={setMakeAi}
        onChange={(next) => put(list.map((x) => (x.id === s.id ? next : x)))}
        onDelete={() => put(list.filter((x) => x.id !== s.id))}
        onMove={() => {
          if (nearMiss) {
            const m = moveRow(plan.rejected, plan.shorts, s.id);
            save(m.to, m.from);
          } else {
            const m = moveRow(plan.shorts, plan.rejected, s.id);
            save(m.from, m.to);
          }
        }}
        onMake={() => make(s)}
        onRegenerate={() => make(s, 'regenerate')}
        onSend={(text, files) => send(`short-${s.id}`, text, files, makeAi)}
        onStop={() => stop(`short-${s.id}`)}
      />
    );
  };

  return (
    <div className="card shorts-plan" ref={root}>
      <div className="shorts-proposal-controls">
        <div className="shorts-direct-ai">
          <AiSelect value={ai} onChange={setAi} label="AI" title="Which AI proposes direct shorts and answers notes about the list" />
        </div>
        {proposingDirect ? (
          <button className="shorts-direct-button" onClick={() => stop('shorts')}>Stop Direct Shorts</button>
        ) : (
          <button className="shorts-direct-button" onClick={() => propose('direct')}>
            Propose Direct Shorts <span className="shorts-legacy-label">Legacy</span>
          </button>
        )}
        <AnalysisPlanPicker plan={recutAiPlan} onChange={setRecutAiPlan} />
        {proposingRecut ? (
          state.recut.run?.status === 'running' ? (
            <button onClick={() => stop('shorts-recut')}>Stop Final Picker</button>
          ) : (
            <button disabled>Proposing Recut Shorts…</button>
          )
        ) : (
          <button className="main-action" onClick={() => propose('recut')}>{state.recut.plan ? 'Propose Recut Shorts Again' : 'Propose Recut Shorts'}</button>
        )}
      </div>
      {strategy === 'recut' && state.recut.briefJob && (
        <div className="small-text" style={{ marginBottom: '0.5rem' }}>
          <span>
            {AI_OPTIONS.filter((a) => state.recut.briefJob!.proposers[a.id].state !== 'skipped')
              .map((a) => `${a.name}: ${state.recut.briefJob!.proposers[a.id].state}`)
              .join(' · ')}
            {` · Final Pick (${aiName(state.recut.briefJob.picker.ai)}): ${state.recut.briefJob.picker.state}`}
          </span>
          {AI_OPTIONS.map((a) => {
            const err = state.recut.briefJob!.proposers[a.id].error;
            return err ? <div key={a.id} className="error">{a.name}: {err}</div> : null;
          })}
          {state.recut.briefJob.error && <div className="error">{state.recut.briefJob.error}</div>}
        </div>
      )}

      {(state.plan || state.run || state.recut.plan || state.recut.run) && (
        <div className="yt-linkbar-row" style={{ marginBottom: '0.5rem' }}>
          <button
            type="button"
            className={strategy === 'direct' ? 'version active' : 'version'}
            onClick={() => setStrategy('direct')}
          >
            Direct Clips{state.plan ? ` (${state.plan.shorts.length})` : ''}
          </button>
          <button
            type="button"
            className={strategy === 'recut' ? 'version active' : 'version'}
            onClick={() => setStrategy('recut')}
          >
            Recut Shorts{state.recut.plan ? ` (${state.recut.plan.shorts.length})` : ''}
          </button>
        </div>
      )}

      <div className="retention small-text" tabIndex={0} onPaste={pasteRetention} title="Click here, then paste a screenshot of the retention graph (Ctrl+V)">
        {retention ? (
          <>
            <a href={fileUrl('projects', retention.path)} target="_blank" rel="noreferrer">
              <img src={`${fileUrl('projects', retention.path)}&v=${retention.version}`} alt="Retention graph" />
            </a>
            <div>
              <div>Retention graph. The AI looks at it the next time you click Propose.</div>
              <div className="muted">To replace it, click this box, then paste another screenshot (Ctrl+V).</div>
              <button
                className="small"
                onClick={() => postJson('/api/shorts/retention/remove', { video }).then(refresh, fail)}
              >
                Stop Using It
              </button>
            </div>
          </>
        ) : (
          <span className="muted">Retention graph: copy a screenshot of it, click this box, then press Ctrl+V.</span>
        )}
      </div>

      {!proposing && !plan && run?.status === 'idle' && <p className="error">The AI finished without writing a list.</p>}
      {planError && <p className="error">{planError}</p>}
      {error && <p className="error">{error}</p>}

      {strategy === 'recut' && state.recut.brief && (
        <details className="yt-section">
          <summary className="small-text">Recut Brief</summary>
          <div className="markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{state.recut.brief}</ReactMarkdown>
          </div>
        </details>
      )}

      {run && (
        <details className="shorts-talk" open={proposing || undefined}>
          <summary className="small-text">Talk to the AI About This List</summary>
          <ClaudeChat
            run={run}
            ai={ai}
            placeholder="An answer, or what to change in the list"
            allowFiles
            onSend={(text, files) => send(proposeJob, text, files)}
            onStop={() => stop(proposeJob)}
          />
        </details>
      )}

      {plan && !proposing && (
        <>
          {drafts.length > 1 && (
            <label className="shorts-source small-text">
              Copy each short from the CapCut project{' '}
              <select value={source} onChange={(e) => setDraft(e.target.value)}>
                {drafts.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
          )}
          {drafts.length === 0 && <p className="error small-text">No CapCut project matches this video, so shorts can't be made yet.</p>}
          {!transcript && <p className="muted small-text">This video has no word-by-word transcript, so clips can't show their words.</p>}
          {!exportFile && <p className="muted small-text">Export the longform into Longform\Exports to preview clips here.</p>}

          <details className="unmade-shorts" open>
            <summary>Unmade Shorts ({groups.ready.length})</summary>
            {groups.ready.map((s) => card(s, false))}
            {groups.ready.length === 0 && <p className="muted small-text">No Shorts Awaiting Creation.</p>}
            <button
              className="small"
              onClick={() => {
                const last = plan.shorts[plan.shorts.length - 1];
                const start = last ? last.end : 0;
                const id = nextShortId([...plan.shorts, ...plan.rejected].map((s) => s.id));
                save([...plan.shorts, { id, title: 'New Short', start, end: start + 45, proposed: null }], plan.rejected);
              }}
            >
              Add a Short
            </button>
          </details>

          {/* A made short is simply one of the video's Shorts (in the Shorts list above), so it isn't listed here. */}

          {plan.rejected.length > 0 && (
            <details className="near-misses" open>
              <summary>Near Misses ({plan.rejected.length})</summary>
              {plan.rejected.map((s) => card(s, true))}
            </details>
          )}
        </>
      )}
      <CleanUp
        piece={`${video}/Shorts`}
        onDone={refresh}
        intro="When you've made all the Shorts you want from this video: the Shorts Plan (with its earlier copies) and the retention graphs go to HeartQuarters Trash, and Unmade Shorts and Near Misses go with them. The Shorts themselves stay."
      />
    </div>
  );
}

type Clip = { start: number; end: number };

function ShortCard({
  short,
  nearMiss,
  words,
  exportFile,
  build,
  making,
  makeError,
  canMake,
  ai,
  onAiChange,
  onChange,
  onDelete,
  onMove,
  onMake,
  onRegenerate,
  onSend,
  onStop,
}: {
  short: PlannedShort;
  nearMiss: boolean;
  words: TimedWord[] | null;
  exportFile: string | null;
  build: ClaudeRun | null;
  making: boolean;
  makeError: string | null;
  canMake: boolean;
  ai: AiId;
  onAiChange: (ai: AiId) => void;
  onChange: (next: PlannedShort) => void;
  onDelete: () => void;
  onMove: () => void;
  onMake: () => void;
  onRegenerate: () => void;
  onSend: (text: string, files: string[]) => void;
  onStop: () => void;
}) {
  // The insides, the video above all, exist only while the card is open.
  const [open, setOpen] = useState(false);
  // One short open at a time across Unmade Shorts and Near Misses: opening one closes the others.
  const card = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const other = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== short.id && card.current?.open) card.current.open = false;
    };
    window.addEventListener(PLAN_SHORT_OPENED, other);
    return () => window.removeEventListener(PLAN_SHORT_OPENED, other);
  }, [short.id]);
  // Where the handles are during a drag. Saved to the plan only when the mouse lets go.
  const [dragged, setDragged] = useState<Clip | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const clip = dragged ?? short;
  const segments: ShortSegment[] = !dragged && short.segments?.length ? short.segments : [{ start: clip.start, end: clip.end }];
  const length = segments.reduce((sum, seg) => sum + (seg.end - seg.start), 0);
  const total = Math.max(clip.end, duration ?? words?.[words.length - 1]?.end ?? clip.end + 60);
  // The engine remembers the AI's times too (and has the last word). This shows the button straight away.
  const proposed = short.proposed === undefined ? { start: short.start, end: short.end } : short.proposed;
  const setClip = ({ start, end }: Clip) => {
    setDragged(null);
    if (start !== short.start || end !== short.end) {
      const { segments: _segments, structure: _structure, ...rest } = short;
      onChange({ ...rest, start, end, proposed });
    }
  };
  const made = !!short.made;
  const status = making
    ? 'copying the CapCut project…'
    : build?.status === 'running'
      ? 'AI is working…'
      : build?.status === 'failed'
        ? 'AI stopped · needs attention'
      : made
        ? 'made'
        : null;

  return (
    <details
      ref={card}
      className="short-card"
      onToggle={(e) => {
        const now = e.currentTarget.open;
        setOpen(now);
        if (now) window.dispatchEvent(new CustomEvent(PLAN_SHORT_OPENED, { detail: short.id }));
      }}
    >
      <summary>
        <span className="muted">{short.id}</span>
        <span className="short-card-title">{short.title}</span>
        <span className="muted small-text">
          {showTime(segments[0].start)} · {Math.round(length)} s
          {segments.length > 1 && ` · ${short.structure === 'cold_open' ? 'cold open' : 'compressed'}`}
          {short.score !== undefined && ` · score ${short.score}`}
          {nearMiss && short.reason && ` · ${short.reason}`}
        </span>
        {status && <span className={`short-status small-text ${making || build?.status === 'running' ? 'in-progress' : build?.status === 'failed' ? 'error' : 'short-made'}`}>{status}</span>}
      </summary>
      {open && (
        <div className="short-card-body">
          {made && <p className="small-text">Made as "{short.made}". To change it now, tell the AI below.</p>}
          <div className="short-fields">
            <label>
              Title
              <TextField
                className="shorts-title"
                value={short.title}
                disabled={made}
                onCommit={(title) => onChange({ ...short, title })}
              />
            </label>
            <label>
              Number
              <TextField
                className="shorts-number"
                value={short.id}
                disabled={made}
                onCommit={(id) => onChange({ ...short, id })}
              />
            </label>
            <label>
              Start
              <TimeField value={clip.start} disabled={made} onCommit={(start) => setClip({ start, end: short.end })} />
            </label>
            <label>
              End
              <TimeField value={clip.end} disabled={made} onCommit={(end) => setClip({ start: short.start, end })} />
            </label>
            <div className="short-length">
              Length
              <span>
                {length.toFixed(1)} seconds{segments.length > 1 ? ` (${segments.length} segments)` : ''}
              </span>
            </div>
          </div>
          {short.why && <p className="small-text">{short.why}</p>}
          {short.visuals && <p className="small-text">On screen: {short.visuals}</p>}
          {nearMiss && short.reason && <p className="muted small-text">Not chosen: {short.reason}</p>}

          <div className="short-preview">
            {exportFile && (
              <ClipPlayer
                videoRef={videoRef}
                src={fileUrl('projects', exportFile)}
                segments={segments}
                onDuration={setDuration}
              />
            )}
            {words && <TranscriptPicker words={words} segments={segments} disabled={made} videoRef={videoRef} onPick={setClip} />}
          </div>
          {!made && (exportFile || words) && (
            <TrimBar clip={clip} total={total} words={words} videoRef={videoRef} onMove={setDragged} onDone={setClip} />
          )}
          {!made && proposed && (proposed.start !== clip.start || proposed.end !== clip.end) && (
            <button className="small" onClick={() => setClip(proposed)}>
              Back to the Proposed Clip ({showTime(proposed.start)} to {showTime(proposed.end)})
            </button>
          )}

          <div className="short-buttons">
            {!made && (
              <>
                <AiSelect
                  value={ai}
                  onChange={onAiChange}
                  disabled={{ gemini: "Gemini can't build CapCut projects. Choose Claude or ChatGPT." }}
                  label="AI"
                  title="Which AI makes this short and answers notes"
                />
                <button className="main-action" disabled={!canMake} onClick={onMake} title={ai === 'gemini' ? "Gemini can't build CapCut projects. Choose Claude or ChatGPT." : undefined}>
                  {making ? 'Copying the CapCut Project…' : 'Make This Short'}
                </button>
                <button className="small" onClick={onMove}>
                  {nearMiss ? 'Move to Shorts' : 'Move to Near Misses'}
                </button>
                <button className="small" onClick={() => confirm(`Remove "${short.title}" from the list?`) && onDelete()}>
                  Remove
                </button>
              </>
            )}
            {made && build?.status !== 'running' && (
              <>
                <AiSelect
                  value={ai}
                  onChange={onAiChange}
                  disabled={{ gemini: "Gemini can't build CapCut projects. Choose Claude or ChatGPT." }}
                  label="AI"
                  title="Which AI makes this short and answers notes"
                />
                <button
                  disabled={!canMake}
                  onClick={() =>
                    confirm(
                      `Throw away "${short.made}" and make it again from a fresh copy of the longform? Anything you changed in that CapCut project is lost from the project, and its conversation starts over. The old folder and CapCut project go to the HeartQuarters Trash folder.`,
                    ) && onRegenerate()
                  }
                >
                  {making ? 'Copying the CapCut Project…' : 'Regenerate'}
                </button>
              </>
            )}
          </div>
          {makeError && <ErrorNote message={makeError} />}

          {build && (
            <ClaudeChat
              run={build}
              ai={ai}
              placeholder="What to change, or what you changed yourself in CapCut"
              allowFiles
              onSend={onSend}
              onStop={onStop}
            />
          )}
        </div>
      )}
    </details>
  );
}

/** The longform's export, queued up at the clip. "Play This Clip" plays each segment in order and stops at the end. */
function ClipPlayer({
  videoRef,
  src,
  segments,
  onDuration,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  src: string;
  segments: ShortSegment[];
  onDuration: (seconds: number) => void;
}) {
  const stopTimer = useRef(0);
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const segmentIndex = useRef(0);
  const firstStart = segments[0]?.start ?? 0;

  // Moves to the new start when John changes it (once the video has loaded, onLoadedMetadata does the first move).
  useEffect(() => {
    const v = videoRef.current;
    if (v && v.readyState > 0 && v.paused) v.currentTime = firstStart;
  }, [firstStart]);

  useEffect(() => () => cancelAnimationFrame(stopTimer.current), []);

  // Checked every screen refresh, because judging a cut needs the video to jump or stop right on it.
  const stepPlayback = () => {
    const v = videoRef.current;
    const list = segmentsRef.current;
    const current = list[segmentIndex.current];
    if (!v || v.paused || !current) return;
    if (v.currentTime >= current.end) {
      if (segmentIndex.current + 1 < list.length) {
        segmentIndex.current += 1;
        v.currentTime = list[segmentIndex.current].start;
        stopTimer.current = requestAnimationFrame(stepPlayback);
      } else {
        v.pause();
      }
    } else {
      stopTimer.current = requestAnimationFrame(stepPlayback);
    }
  };

  return (
    <div className="clip-player">
      <video
        ref={videoRef}
        src={src}
        controls
        preload="metadata"
        onLoadedMetadata={(e) => {
          onDuration(e.currentTarget.duration);
          e.currentTarget.currentTime = firstStart;
        }}
        onPlay={(e) => {
          // One clip at a time.
          document.querySelectorAll('.clip-player video').forEach((o) => {
            if (o !== e.currentTarget) (o as HTMLVideoElement).pause();
          });
        }}
        onPause={() => cancelAnimationFrame(stopTimer.current)}
      />
      <button
        className="small"
        onClick={() => {
          const v = videoRef.current;
          if (!v) return;
          cancelAnimationFrame(stopTimer.current);
          segmentIndex.current = 0;
          v.currentTime = firstStart;
          void v.play().then(stepPlayback);
        }}
      >
        Play This Clip
      </button>
    </div>
  );
}

/**
 * The trim bar under the video: drag a handle to move the start or end, and the video shows that frame.
 * The pale marks are the words, so the gaps show where John pauses. Click the bar to jump the video there.
 */
function TrimBar({
  clip,
  total,
  words,
  videoRef,
  onMove,
  onDone,
}: {
  clip: Clip;
  total: number;
  words: TimedWord[] | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  onMove: (next: Clip) => void;
  onDone: (next: Clip) => void;
}) {
  const [shown, setShown] = useState<TrimWindow>(() => trimWindow(clip.start, clip.end, total));
  const [dragging, setDragging] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const latest = useRef(clip);
  const waiting = useRef<number | null>(null);

  useEffect(() => {
    if (!dragging) setShown((was) => trimWindow(clip.start, clip.end, total, was));
  }, [clip.start, clip.end, total, dragging]);

  const percent = (t: number) => `${((t - shown.from) / (shown.to - shown.from)) * 100}%`;
  const timeAt = (x: number) => {
    const box = track.current!.getBoundingClientRect();
    return shown.from + (Math.max(0, Math.min(x - box.left, box.width)) / box.width) * (shown.to - shown.from);
  };

  // A big export is slow to seek, so a drag asks for one frame at a time: the newest once the last has arrived.
  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v || v.readyState === 0) return;
    if (v.seeking) waiting.current = t;
    else v.currentTime = t;
  };
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const next = () => {
      if (waiting.current === null) return;
      v.currentTime = waiting.current;
      waiting.current = null;
    };
    v.addEventListener('seeked', next);
    return () => v.removeEventListener('seeked', next);
  }, []);

  // The playhead follows the video directly, so playing doesn't redraw the rest of the card. Runs only while playing.
  useEffect(() => {
    const v = videoRef.current;
    let timer = 0;
    const update = () => {
      const line = playhead.current;
      if (line) {
        const inView = !!v && v.readyState > 0 && v.currentTime >= shown.from && v.currentTime <= shown.to;
        line.style.display = inView ? 'block' : 'none';
        if (v && inView) line.style.left = percent(v.currentTime);
      }
    };
    const follow = () => {
      update();
      if (v && !v.paused && !v.ended) timer = requestAnimationFrame(follow);
    };
    const start = () => {
      cancelAnimationFrame(timer);
      follow();
    };
    const stop = () => {
      cancelAnimationFrame(timer);
      update();
    };
    update();
    if (!v) return;
    if (!v.paused && !v.ended) start();
    v.addEventListener('play', start);
    v.addEventListener('pause', stop);
    v.addEventListener('ended', stop);
    v.addEventListener('seeked', update);
    v.addEventListener('loadedmetadata', update);
    return () => {
      cancelAnimationFrame(timer);
      v.removeEventListener('play', start);
      v.removeEventListener('pause', stop);
      v.removeEventListener('ended', stop);
      v.removeEventListener('seeked', update);
      v.removeEventListener('loadedmetadata', update);
    };
  }, [shown.from, shown.to]);

  const handle = (edge: 'start' | 'end') => ({
    role: 'slider',
    tabIndex: 0,
    title: 'Drag, or use the arrow keys for a tenth of a second',
    'aria-label': edge === 'start' ? 'Clip start' : 'Clip end',
    'aria-valuemin': 0,
    'aria-valuemax': total,
    'aria-valuenow': clip[edge],
    'aria-valuetext': showTime(clip[edge]),
    className: `trim-handle trim-handle-${edge}`,
    style: { left: percent(clip[edge]) },
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      videoRef.current?.pause();
      latest.current = clip;
      setDragging(true);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      latest.current = dragEdge(edge, timeAt(e.clientX), latest.current, total, words);
      onMove(latest.current);
      seek(latest.current[edge]);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      setDragging(false);
      onDone(latest.current);
    },
    onPointerCancel: () => {
      setDragging(false);
      onDone(clip);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const step = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = dragEdge(edge, clip[edge] + step, clip, total, null);
      onDone(next);
      seek(next[edge]);
    },
  });

  return (
    <div className="trim">
      <div className="trim-track" ref={track} onPointerDown={(e) => seek(timeAt(e.clientX))}>
        {words && (
          <svg className="trim-words" viewBox={`${shown.from} 0 ${shown.to - shown.from} 1`} preserveAspectRatio="none" aria-hidden>
            {words
              .filter((w) => w.end > shown.from && w.start < shown.to)
              .map((w, i) => (
                <rect key={i} x={w.start} width={w.end - w.start} y={0.3} height={0.4} />
              ))}
          </svg>
        )}
        <div className="trim-range" style={{ left: percent(clip.start), right: `calc(100% - ${percent(clip.end)})` }} />
        <div className="trim-playhead" ref={playhead} />
        <div {...handle('start')} />
        <div {...handle('end')} />
      </div>
      <div className="trim-scale muted small-text">
        <span>{showTime(shown.from)}</span>
        <span>Drag the handles. Near the edge, let go and the bar moves along.</span>
        <span>{showTime(shown.to)}</span>
      </div>
    </div>
  );
}

/**
 * The whole transcript, scrolled to the clip, with the clip's words highlighted. Words selected with the mouse,
 * inside or outside the clip, can become the clip with one click.
 */
function TranscriptPicker({
  words,
  segments,
  disabled,
  videoRef,
  onPick,
}: {
  words: TimedWord[];
  segments: ShortSegment[];
  disabled: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onPick: (next: Clip) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<[number, number] | null>(null);

  const inClip = words.map((w) => segments.some((seg) => wordInClip(w, seg.start, seg.end)));
  const first = inClip.indexOf(true);
  const last = inClip.lastIndexOf(true);

  // Keeps the edge being moved in view. Scrolls only this box, never the page.
  const reveal = (i: number) => {
    const list = box.current;
    const word = list?.children[i] as HTMLElement | undefined;
    if (!list || !word) return;
    const margin = 2 * word.offsetHeight;
    if (word.offsetTop < list.scrollTop + margin) list.scrollTop = word.offsetTop - margin;
    else if (word.offsetTop + word.offsetHeight > list.scrollTop + list.clientHeight - margin) {
      list.scrollTop = word.offsetTop + word.offsetHeight + margin - list.clientHeight;
    }
  };
  useEffect(() => reveal(last), [last]);
  useEffect(() => reveal(first), [first]);

  // Lights the word being said. Runs only while playing (plus seeks), so idle cards use no CPU.
  useEffect(() => {
    const v = videoRef.current;
    let timer = 0;
    let lit = -1;
    const update = () => {
      const list = box.current;
      if (list && v && v.readyState > 0) {
        const now = wordAt(words, v.currentTime);
        if (now !== lit) {
          list.children[lit]?.removeAttribute('data-speaking');
          list.children[now]?.setAttribute('data-speaking', '');
          lit = now;
          if (now >= 0 && !v.paused) reveal(now);
        }
      }
    };
    const follow = () => {
      update();
      if (v && !v.paused && !v.ended) timer = requestAnimationFrame(follow);
    };
    const start = () => {
      cancelAnimationFrame(timer);
      follow();
    };
    const stop = () => {
      cancelAnimationFrame(timer);
      update();
    };
    update();
    if (!v) return;
    if (!v.paused && !v.ended) start();
    v.addEventListener('play', start);
    v.addEventListener('pause', stop);
    v.addEventListener('ended', stop);
    v.addEventListener('seeked', update);
    v.addEventListener('loadedmetadata', update);
    return () => {
      cancelAnimationFrame(timer);
      v.removeEventListener('play', start);
      v.removeEventListener('pause', stop);
      v.removeEventListener('ended', stop);
      v.removeEventListener('seeked', update);
      v.removeEventListener('loadedmetadata', update);
    };
  }, [words]);

  useEffect(() => {
    if (disabled) return;
    const onSelect = () => {
      const list = box.current;
      const selection = getSelection();
      const range = selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      if (!list || !range || !list.contains(range.commonAncestorContainer)) return setPicked(null);
      let from = -1;
      let to = -1;
      for (let i = 0; i < list.children.length; i++) {
        const span = list.children[i];
        if (!range.intersectsNode(span)) continue;
        const text = span.firstChild as Text;
        // A selection that merely touches a word, ending just before it or starting just after it, doesn't include it.
        if ((range.endContainer === span || range.endContainer === text) && range.endOffset === 0) continue;
        if (range.startContainer === text && range.startOffset >= text.length) continue;
        if (from < 0) from = i;
        to = i;
      }
      setPicked((was) => (from < 0 ? null : was && was[0] === from && was[1] === to ? was : [from, to]));
    };
    document.addEventListener('selectionchange', onSelect);
    return () => document.removeEventListener('selectionchange', onSelect);
  }, [disabled, words]);

  const range = picked && rangeOfWords(words, picked[0], picked[1]);

  return (
    <div className="short-transcript">
      <div className="short-words small-text" ref={box}>
        {words.map((w, i) => (
          <span key={i} className={inClip[i] ? 'in-clip' : undefined}>
            {`${w.word} `}
          </span>
        ))}
      </div>
      {!disabled &&
        (range ? (
          // Stops the click from clearing the selection before it's read.
          <button
            className="small"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              getSelection()?.removeAllRanges();
              setPicked(null);
              onPick(range);
            }}
          >
            Use the Selected Words as the Clip ({showTime(range.start)} to {showTime(range.end)},{' '}
            {(range.end - range.start).toFixed(1)} seconds)
          </button>
        ) : (
          <p className="muted small-text">Select words with the mouse to make them the clip.</p>
        ))}
    </div>
  );
}

/** A text box that saves when you leave it. */
function TextField({
  className,
  value,
  disabled,
  placeholder,
  onCommit,
}: {
  className: string;
  value: string;
  disabled: boolean;
  placeholder?: string;
  onCommit: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      className={className}
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
    />
  );
}

/** A minutes:seconds box. What isn't a time goes back to the saved value. */
function TimeField({ value, disabled, onCommit }: { value: number; disabled: boolean; onCommit: (v: number) => void }) {
  const [text, setText] = useState(showTime(value));
  useEffect(() => setText(showTime(value)), [value]);
  return (
    <input
      className="shorts-time"
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const t = parseTime(text);
        if (t === null) setText(showTime(value));
        else if (showTime(t) !== showTime(value)) onCommit(t);
      }}
    />
  );
}

/** An error that needs to be noticed: a red box with a red circle-X icon, placed next to the button that failed. */
function ErrorNote({ message }: { message: string }) {
  return (
    <div className="error-note" role="alert">
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="currentColor" />
        <path d="M8 8l8 8M16 8l-8 8" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <span>{message}</span>
    </div>
  );
}
