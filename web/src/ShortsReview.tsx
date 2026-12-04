import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AI_OPTIONS, aiName, useRemembered } from './AiChoice';
import { analyticsSummarySections } from './analyticsSummary';
import { AnalysisPlanPicker, DEFAULT_PLAN, isPlan, type AnalysisPlan } from './AnalyticsAnalysis';
import { getJson, openInExplorer, postJson } from './api';
import { rowName } from './channelRows';
import type { ReviewedShort, ShortsReview } from '../../server/shorts-review';
import type { GroupSize, SavedShortsReport, shortsAnalysis } from '../../server/shorts-analysis';

type SortKey = 'viewsIndex' | 'views' | 'percentViewed' | 'percentDiff' | 'seconds' | 'publishedAt';
const COLUMNS: [SortKey, string][] = [
  ['viewsIndex', 'Compared With Its Time'], ['views', 'Views'], ['percentViewed', 'Avg. Viewed'],
  ['percentDiff', 'Compared With Its Length'], ['seconds', 'Seconds'], ['publishedAt', 'Published'],
];
const times = (n: number | null) => (n === null ? '–' : `${n.toFixed(2)}×`);
const points = (n: number | null) => (n === null ? '–' : `${n > 0 ? '+' : ''}${n.toFixed(0)} pts`);

type Analyses = ReturnType<typeof shortsAnalysis>;
const Markdown = ({ children }: { children: string }) => <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown></div>;
const reportLabel = (report: SavedShortsReport) => `${report.name}${report.state === 'saved' ? '' : report.state === 'running' ? ' · Running' : ' · Incomplete'}`;
/** What tells reports apart when they are closed: how much was compared, and who reviewed. */
function reportFacts(report: SavedShortsReport): string {
  const counts = /Compared (\d+) Strong and (\d+) Weak/.exec(report.recommendations ?? '');
  const reviewers = ([['Claude', report.claude], ['ChatGPT', report.codex], ['Gemini', report.gemini]] as const).filter(([, text]) => text).map(([name]) => name);
  return [counts && `${counts[1]} Strong, ${counts[2]} Weak`, reviewers.join(', ')].filter(Boolean).join(' · ');
}

function Report({ report, latest, busy, onTrash, onDiscuss }: { report: SavedShortsReport; latest: boolean; busy: boolean; onTrash: () => void; onDiscuss: () => void }) {
  return (
    <details className="yt-section" open={latest || undefined}>
      <summary style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span>Report {reportLabel(report)} <span className="muted small-text">{reportFacts(report)}</span></span>
        <span className="yt-linkbar-row" style={{ marginLeft: 'auto' }}>
          <button type="button" disabled={busy || report.state === 'running'} onClick={(e) => { e.preventDefault(); onDiscuss(); }}>Discuss in Chat</button>
          <button type="button" className="danger-outline" disabled={busy || report.state === 'running'} onClick={(e) => { e.preventDefault(); onTrash(); }}>Move Report to Trash</button>
          <button type="button" onClick={(e) => { e.preventDefault(); void openInExplorer('projects', `_HeartQuarters/Shorts Review/${report.name}`); }}>Open Analysis Folder</button>
        </span>
      </summary>
      {report.failure && <p className="error">{report.failure}</p>}
      {report.state === 'incomplete' && !report.failure && <p className="small-text">This run ended before recommendations were saved.</p>}
      {report.summary && (
        <details className="yt-section" open>
          <summary>Summary for John</summary>
          {analyticsSummarySections(report.summary).map((section, i) => section.title
            ? <details className="yt-section" open key={i}><summary>{section.title}</summary><Markdown>{section.body}</Markdown></details>
            : <Markdown key={i}>{section.body}</Markdown>)}
        </details>
      )}
      {([['Detailed Recommendations', report.recommendations], ['Claude Review', report.claude], ['ChatGPT Review', report.codex], ['Gemini Review', report.gemini]] as const)
        .map(([name, content]) => content && (
          <details className="yt-section" key={name} open={name === 'Detailed Recommendations' && !report.summary ? true : undefined}>
            <summary>{name}</summary><Markdown>{content}</Markdown>
          </details>
        ))}
    </details>
  );
}

function Analysis() {
  const [data, setData] = useState<Analyses | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [plan, setPlan] = useRemembered<AnalysisPlan>('hq-shorts-plan', DEFAULT_PLAN, isPlan);
  const [size, setSize] = useRemembered<GroupSize>('hq-shorts-group', 40, (v): v is GroupSize => v === 20 || v === 40 || v === 'all');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const job = data?.job;
  const working = job?.state === 'working';

  const load = () => getJson<Analyses>('/api/channel/shorts-analysis').then(setData, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [working]);

  /** Do one thing on the engine, then show what it saved. */
  const act = async (work: () => Promise<string | void>) => {
    setBusy(true); setError(''); setNotice('');
    try { setNotice(await work() ?? ''); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const start = () => act(async () => { await postJson('/api/channel/shorts-analysis', { plan, size }); });
  const saveHistory = () => act(async () => { await postJson('/api/channel/shorts-analysis/style-history', { text: history ?? '' }); setHistory(null); return 'Style history saved.'; });
  const trash = (name: string) => {
    if (!window.confirm(`Move this report to HeartQuarters Trash?\n\n${name}`)) return;
    void act(async () => { await postJson('/api/channel/shorts-analysis/trash', { name }); return 'Report moved to HeartQuarters Trash.'; });
  };

  const discuss = (name: string) => act(async () => {
    const { chatId } = await postJson<{ chatId: string }>('/api/channel/shorts-analysis/discuss', { name });
    location.hash = `#Chat/${encodeURIComponent(chatId)}`;
  });

  if (!data) return error ? <p className="error" role="alert">{error}</p> : <p className="muted">Loading reports…</p>;
  return (
    <section className="card" aria-label="What Separates Strong From Weak">
      <h2>What Separates Strong From Weak</h2>
      {!data.reports.length && <p className="muted">No saved reports yet.</p>}
      <details className="yt-section" open={data.reports.length === 0 || working ? true : undefined}>
        <summary>New Report</summary>
        <p className="muted small-text">Each chosen AI compares the Strong and Weak Shorts on its own, then one combines their reviews and writes the summary. Nothing in your skills is changed.</p>
        <div className="yt-linkbar-row">
          <AnalysisPlanPicker plan={plan} onChange={setPlan} />
          <label className="small-text">Shorts in Each Group <select value={size} onChange={(e) => setSize(e.target.value === 'all' ? 'all' : Number(e.target.value) as GroupSize)}>
            <option value={20}>20</option><option value={40}>40</option><option value="all">All</option>
          </select></label>
          <button type="button" disabled={busy || working} onClick={() => void start()}>Generate New Report</button>
        </div>
        {job && working && <p role="status" className="in-progress">{job.progress} <span className="muted">{AI_OPTIONS.filter((a) => job.models[a.id].match(/working|done|failed/)).map((a) => `${aiName(a.id)}: ${job.models[a.id]}`).join('; ')}</span></p>}
      </details>
      <details className="yt-section">
        <summary>Style History <span className="muted">when the look of your Shorts changed</span></summary>
        <textarea aria-label="Style History" rows={4} style={{ width: '100%', font: 'inherit' }} value={history ?? data.styleHistory} onChange={(e) => setHistory(e.target.value)} />
        <button type="button" disabled={busy || history === null || history === data.styleHistory} onClick={() => void saveHistory()}>Save Style History</button>
      </details>
      {notice && <p className="muted small-text" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {job?.state === 'failed' && <p className="error" role="alert">The analysis failed: {job.error}</p>}
      {data.reports.map((r, i) => (
        <Report key={r.name} report={r} latest={i === 0} busy={busy} onTrash={() => trash(r.name)} onDiscuss={() => void discuss(r.name)} />
      ))}
    </section>
  );
}

export function ShortsReviewView({ refresh }: { refresh: number }) {
  const [review, setReview] = useState<ShortsReview | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<'All' | ReviewedShort['verdict']>('All');
  const [key, setKey] = useState<SortKey>('viewsIndex');
  const [descending, setDescending] = useState(true);

  useEffect(() => {
    let active = true;
    getJson<ShortsReview | null>('/api/channel/shorts-review').then(
      (r) => { if (active) { setReview(r); setError(null); } },
      (e: Error) => { if (active) setError(e.message); },
    );
    return () => { active = false; };
  }, [refresh]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (review === undefined) return <p className="muted">Comparing Shorts…</p>;
  if (review === null) return <p className="muted">Use Refresh YouTube Data to load your videos.</p>;

  const value = (s: ReviewedShort) => (key === 'publishedAt' ? Date.parse(s.publishedAt) : s[key] ?? -Infinity);
  const rows = review.shorts.filter((s) => verdict === 'All' || s.verdict === verdict)
    .sort((a, b) => (descending ? -1 : 1) * (value(a) - value(b)));
  const sortBy = (next: SortKey) => { if (next === key) setDescending(!descending); else { setKey(next); setDescending(true); } };

  return (
    <>
    <Analysis />
    <div className="card">
      <p className="muted">
        {review.shorts.length} public Shorts, from YouTube data saved {new Date(review.updatedAt).toLocaleString()}.
        {review.tooNew > 0 && ` ${review.tooNew} published in the 14 days before that are left out.`}
        {' '}“Compared With Its Time” is views divided by the typical views of Shorts published within 45 days: 1.00× is typical,
        1.5× or more is Strong, 0.67× or less is Weak. “Compared With Its Length” is average percentage viewed against Shorts of a similar length.
      </p>
      <details className="yt-section" open>
        <summary>By Length</summary>
        <table className="channel-table shorts-review">
          <thead><tr><th>Length</th><th className="num">Shorts</th><th className="num">Typical Score</th><th className="num">Strong</th><th className="num">Weak</th></tr></thead>
          <tbody>
            {review.lengths.map((band) => (
              <tr key={band.name}>
                <td>{band.name}</td><td className="num">{band.count}</td><td className="num">{times(band.medianViewsIndex)}</td>
                <td className="num">{band.strong}</td><td className="num">{band.weak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <details className="yt-section" open>
        <summary>Every Short <span className="muted">{rows.length} shown</span></summary>
        <p className="video-stats-periods">
          {(['All', 'Strong', 'Typical', 'Weak'] as const).map((choice) => (
            <button key={choice} type="button" className="small" aria-pressed={verdict === choice}
              onClick={() => setVerdict(choice)}>{choice}</button>
          ))}
        </p>
        <div className="shorts-review-scroll">
          <table className="channel-table shorts-review">
            <thead>
              <tr>
                <th>Short</th>
                {COLUMNS.map(([column, label]) => (
                  <th key={column} className="num" aria-sort={key === column ? (descending ? 'descending' : 'ascending') : undefined}>
                    <button type="button" className="sort" onClick={() => sortBy(column)}>{label}<span className="sort-icon">{key === column ? (descending ? '▼' : '▲') : ''}</span></button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className="title"><a href={`#Channel/Video/${encodeURIComponent(s.id)}`}>{rowName(s)}</a></td>
                  <td className="num">{times(s.viewsIndex)}</td>
                  <td className="num">{s.views.toLocaleString()}</td>
                  <td className="num">{s.percentViewed.toFixed(0)}%</td>
                  <td className="num">{points(s.percentDiff)}</td>
                  <td className="num">{s.seconds}</td>
                  <td className="num">{s.publishedAt.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
    </>
  );
}
