import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AiSelect, useAiFor } from './AiChoice';
import { getJson, postJson } from './api';
import { rowName } from './channelRows';
import type { ReviewedShort, ShortsReview } from '../../server/shorts-review';
import type { shortsAnalysis } from '../../server/shorts-analysis';

type SortKey = 'viewsIndex' | 'views' | 'percentViewed' | 'percentDiff' | 'seconds' | 'publishedAt';
const COLUMNS: [SortKey, string][] = [
  ['viewsIndex', 'Compared With Its Time'], ['views', 'Views'], ['percentViewed', 'Avg. Viewed'],
  ['percentDiff', 'Compared With Its Length'], ['seconds', 'Seconds'], ['publishedAt', 'Published'],
];
const times = (n: number | null) => (n === null ? '–' : `${n.toFixed(2)}×`);
const points = (n: number | null) => (n === null ? '–' : `${n > 0 ? '+' : ''}${n.toFixed(0)} pts`);

function Analysis() {
  const [data, setData] = useState<ReturnType<typeof shortsAnalysis> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ai, setAi] = useAiFor('shorts-review');
  const [starting, setStarting] = useState(false);
  const working = data?.job?.state === 'working';

  const load = () => getJson<ReturnType<typeof shortsAnalysis>>('/api/channel/shorts-analysis').then(setData, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [working]);

  const start = async () => {
    setStarting(true); setError(null);
    try { await postJson('/api/channel/shorts-analysis', { ai }); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setStarting(false); }
  };

  return (
    <details className="yt-section" open>
      <summary>What Separates Strong From Weak <span className="muted">{data ? `${data.reports.length} reports` : ''}</span></summary>
      <p className="muted">
        An AI compares up to 20 Strong and 20 Weak Shorts: their transcripts, a frame from the start, titles, lengths and retention.
        It proposes changes to how clips are picked, but changes nothing. This takes several minutes.
      </p>
      <p>
        <AiSelect value={ai} onChange={setAi} disabled={{}} />{' '}
        <button type="button" className="small" disabled={starting || working} onClick={() => void start()}>Analyze Strong and Weak Shorts</button>
        {working && <span className="muted" role="status"> {data!.job!.progress}</span>}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {data?.job?.state === 'failed' && <p className="error" role="alert">The analysis failed: {data.job.error}</p>}
      {data?.reports.map((report, index) => (
        <details key={report.name} className="yt-section" open={index === 0}>
          <summary>Report {report.name}</summary>
          <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{report.text}</ReactMarkdown></div>
        </details>
      ))}
    </details>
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
    <div className="card">
      <p className="muted">
        {review.shorts.length} public Shorts, from YouTube data saved {new Date(review.updatedAt).toLocaleString()}.
        {review.tooNew > 0 && ` ${review.tooNew} published in the 14 days before that are left out.`}
        {' '}“Compared With Its Time” is views divided by the typical views of Shorts published within 45 days: 1.00× is typical,
        1.5× or more is Strong, 0.67× or less is Weak. “Compared With Its Length” is average percentage viewed against Shorts of a similar length.
      </p>
      <Analysis />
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
  );
}
