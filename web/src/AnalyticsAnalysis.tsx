import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getJson, openInExplorer, postJson } from './api';
import type { AnalysisJob, ChannelAnalysisReport } from '../../server/analytics-analysis';
import { analyticsSummarySections } from './analyticsSummary';
import { VideoStats } from './VideoStats';
import { AI_OPTIONS, AiSelect, aiName, useRemembered } from './AiChoice';
import type { AiId } from './api';

/** Which AIs review independently, and which one combines their reviews into recommendations (and writes the summary). */
export type AnalysisPlan = { reviewers: AiId[]; combiner: AiId };
export const DEFAULT_PLAN: AnalysisPlan = { reviewers: ['claude', 'codex', 'gemini'], combiner: 'claude' };
const isAi = (v: unknown): v is AiId => v === 'claude' || v === 'codex' || v === 'gemini';
export const isPlan = (v: unknown): v is AnalysisPlan => !!v && Array.isArray((v as AnalysisPlan).reviewers) && (v as AnalysisPlan).reviewers.length > 0 && (v as AnalysisPlan).reviewers.every(isAi) && isAi((v as AnalysisPlan).combiner);

export function AnalysisPlanPicker({ plan, onChange }: { plan: AnalysisPlan; onChange: (p: AnalysisPlan) => void }) {
  const toggle = (ai: AiId, on: boolean) => {
    const reviewers = AI_OPTIONS.map((a) => a.id).filter((id) => (id === ai ? on : plan.reviewers.includes(id)));
    if (reviewers.length) onChange({ ...plan, reviewers });
  };
  return (
    <span className="analysis-plan small-text">
      <span className="muted">Reviews:</span>
      {AI_OPTIONS.map((a) => (
        <label key={a.id} title={plan.reviewers.length === 1 && plan.reviewers[0] === a.id ? 'At least one AI must review' : `${a.name} reviews the data on its own`}>
          <input type="checkbox" checked={plan.reviewers.includes(a.id)} onChange={(e) => toggle(a.id, e.target.checked)} /> {a.name}
        </label>
      ))}
      <AiSelect value={plan.combiner} onChange={(combiner) => onChange({ ...plan, combiner })} label="Combines:" title="Which AI combines the reviews into recommendations and writes the summary" />
    </span>
  );
}

type Run = { id: string; claude: string | null; codex: string | null; gemini: string | null; recommendations: string | null; summary: string | null; evidenceIds?: string[]; job: AnalysisJob | null; failure: string | null; summaryJob: { state: string; error?: string } | null };
export function selectedChannelReport(reports: ChannelAnalysisReport[], id: string) {
  return reports.find(report => report.id === id) ?? reports.find(report => report.state === 'saved') ?? reports[0];
}

export function reportLabel(report: ChannelAnalysisReport) {
  const date = new Date(report.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
  return `${date} · Snapshot ${report.snapshot}`;
}

export function AnalyticsAnalysis({ piece, videoId, linkedReportId, refresh = 0, evidenceName }: { piece: string; videoId?: string; linkedReportId?: string; refresh?: number; evidenceName?: (id: string) => string | undefined }) {
  const channel = !piece;
  const [snapshots, setSnapshots] = useState<string[]>([]);
  const [selected, setSelected] = useState('');
  const [reports, setReports] = useState<ChannelAnalysisReport[] | null>(null);
  const [reportId, setReportId] = useState(linkedReportId ?? '');
  const [loaded, setLoaded] = useState<{ snapshot: string; id?: string; runs: Run[] } | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [notice, setNotice] = useState('');
  const [tick, setTick] = useState(0);
  const [plan, setPlan] = useRemembered<AnalysisPlan>('hq-analysis-plan', DEFAULT_PLAN, isPlan);
  const missingLink = !!(linkedReportId && reportId === linkedReportId && reports && !reports.some(item => item.id === reportId));
  const report = channel && reports && !missingLink ? selectedChannelReport(reports, reportId) : undefined;
  const reportSnapshot = channel ? report?.snapshot ?? '' : selected;
  const runId = report?.id;
  const current = loaded?.snapshot === reportSnapshot && loaded.id === runId ? loaded : null;
  const runs = current?.runs ?? [];
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ piece, ...(videoId ? { videoId } : {}) });
    getJson<string[]>(`/api/youtube/analytics/snapshots?${params}`).then(list => {
      if (active) { setSnapshots(list); setSelected(current => list.includes(current) ? current : list[0] ?? ''); }
    }, (e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [piece, videoId, refresh, tick]);
  useEffect(() => {
    if (!channel || starting || trashing) return;
    let active = true; let timer: ReturnType<typeof setTimeout>;
    const load = () => {
      void getJson<ChannelAnalysisReport[]>('/api/channel/reports').then(items => {
        if (!active) return;
        setReports(items);
        if (items.some(item => item.state === 'running')) timer = setTimeout(load, 3000);
      }, (e: Error) => { if (active) setError(e.message); });
    };
    load(); return () => { active = false; clearTimeout(timer); };
  }, [channel, refresh, starting, trashing]);
  useEffect(() => {
    if (!reportSnapshot) return;
    let active = true; let timer: ReturnType<typeof setTimeout>;
    const params = new URLSearchParams({ piece, snapshot: reportSnapshot, ...(runId ? { id: runId } : {}) });
    const load = () => { void getJson<Run[]>(`/api/youtube/analytics/analysis?${params}`).then(items => { if (!active) return; setLoaded({ snapshot: reportSnapshot, id: runId, runs: items }); if (items.some(item => item.job?.state === 'working' || item.summaryJob?.state === 'working')) timer = setTimeout(load, 3000); }, (e: Error) => { if (active) setError(e.message); }); };
    load(); return () => { active = false; clearTimeout(timer); };
  }, [piece, reportSnapshot, runId, starting]);
  const fetchStats = async () => {
    if (!videoId) return;
    setFetching(true); setError('');
    try {
      const { snapshot } = await postJson<{ snapshot: string }>('/api/channel/video-analytics', { videoId });
      setSelected(snapshot);
      setSnapshots(list => list.includes(snapshot) ? list : [snapshot, ...list]);
      setTick(n => n + 1);
      window.dispatchEvent(new CustomEvent('hq-video-status-changed', { detail: piece }));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setFetching(false); }
  };
  const start = async () => {
    setStarting(true); setError('');
    try {
      if (videoId) {
        const { snapshot } = await postJson<{ snapshot: string }>('/api/channel/video-analysis', { videoId, plan });
        setSelected(snapshot);
        setSnapshots(list => list.includes(snapshot) ? list : [snapshot, ...list]);
        setTick(n => n + 1);
        window.dispatchEvent(new CustomEvent('hq-video-status-changed', { detail: piece }));
      } else {
        const job = await postJson<AnalysisJob>('/api/youtube/analytics/analyze', { piece, snapshot: selected, plan });
        if (channel) {
          setReports(items => [{ id: job.id, snapshot: selected, createdAt: new Date().toISOString(), state: 'running' }, ...(items ?? [])]);
          setReportId(job.id);
        }
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setStarting(false); }
  };
  const summarize = async (id: string) => { setStarting(true); setError(''); try { await postJson('/api/youtube/analytics/summarize', { piece, snapshot: reportSnapshot, id, ai: plan.combiner }); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setStarting(false); } };
  const trashReport = async () => {
    if (!report || report.state === 'running' || starting || trashing) return;
    if (!window.confirm(`Move this report to HeartQuarters Trash?\n\n${reportLabel(report)}\n\nThe stats snapshot will stay available.`)) return;
    setTrashing(true); setError(''); setNotice('');
    try {
      await postJson('/api/channel/reports/trash', { snapshot: report.snapshot, id: report.id });
      setReports(items => items?.filter(item => item.id !== report.id) ?? []);
      setReportId('');
      setNotice('Report moved to HeartQuarters Trash.');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setTrashing(false); }
  };
  const running = channel ? reports?.some(item => item.snapshot === selected && item.state === 'running') : runs.some(run => run.job?.state === 'working');
  const busy = starting || fetching || trashing;
  const startLabel = videoId ? 'Analyze Video' : 'Generate New Report';
  const analysisControls = !videoId && !snapshots.length ? <p>Use Refresh YouTube Data to get a channel snapshot first.</p> :
    <div className="yt-linkbar-row">
      <AnalysisPlanPicker plan={plan} onChange={setPlan} />
      {!!snapshots.length && <label>{channel ? 'Stats Snapshot' : 'Saved Snapshot'} <select value={selected} onChange={e => { setError(''); setSelected(e.target.value); }}>{snapshots.map(name => <option key={name}>{name}</option>)}</select></label>}
      {videoId && <button type="button" disabled={busy} onClick={() => void fetchStats()}>{fetching ? 'Fetching Video Analytics…' : 'Fetch Video Analytics'}</button>}
      <button className="main-action" type="button" disabled={(!videoId && !selected) || busy || running} onClick={() => void start()}>{starting ? (videoId ? 'Preparing Video Stats…' : 'Starting Analysis…') : startLabel}</button>
    </div>;
  return <section className={channel ? 'card' : undefined} aria-label={piece ? 'Video Analysis' : 'What to Make Next'}>
    {channel && <>
      {reports?.length ? <div className="yt-linkbar-row">
        <label>Saved Report <select value={runId ?? ''} disabled={trashing} onChange={e => { setError(''); setNotice(''); setReportId(e.target.value); }}>
          {missingLink && <option value="" disabled>Linked Report Unavailable</option>}
          {reports.map(item => <option key={item.id} value={item.id}>{reportLabel(item)}{item.state === 'saved' ? '' : item.state === 'running' ? ' · Running' : ' · Incomplete'}</option>)}
        </select></label>
      </div> : reports && <p className="muted">No saved reports yet.</p>}
      {notice && <p className="muted small-text" role="status">{notice}</p>}
      {missingLink && <p className="muted">This linked report is no longer available.</p>}
      {report && !current && !error && <p role="status">Loading report…</p>}
      {report && current && !runs.length && <p className="muted">This report is no longer available.</p>}
    </>}
    {channel ? <details className="yt-section" open={reports?.length === 0 ? true : undefined}><summary>New Report</summary>{analysisControls}</details> : analysisControls}
    {videoId && !selected && <p className="muted small-text">Fetch Video Analytics downloads detailed stats and retention without running an AI analysis.</p>}
    {piece && selected && <VideoStats key={selected} piece={piece} snapshot={selected} />}
    {error && <p className="error" role="alert">{error}</p>}
    {runs.map((run, index) => <details className="yt-section" key={run.id} open={index === 0 ? true : undefined}>
      <summary style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span>{channel ? 'Report' : `Analysis ${runs.length - index}`} · Snapshot {reportSnapshot} {run.job?.state === 'working' ? <span className="in-progress">Running</span> : run.recommendations ? '· Complete' : '· Incomplete'}</span>
        <span className="yt-linkbar-row" style={{ marginLeft: 'auto' }}>
          {channel && <button type="button" className="danger-outline" disabled={!report || report.state === 'running' || starting || trashing} onClick={event => { event.stopPropagation(); void trashReport(); }}>
            {trashing ? 'Moving Report…' : 'Move Report to Trash'}
          </button>}
          <button type="button" onClick={event => { event.stopPropagation(); void openInExplorer('projects', `${piece ? `${piece}/` : '_HeartQuarters/'}Analytics/${reportSnapshot}/Analysis/${run.id}`); }}>Open Analysis Folder</button>
        </span>
      </summary>
      {run.job && <p className="small-text">{AI_OPTIONS.filter((a) => run.job!.models[a.id].state !== 'skipped').map((a) => `${a.name}: ${run.job!.models[a.id].state}; `).join('')}Recommendations{run.job.combiner ? ` (${aiName(run.job.combiner)})` : ''}: {run.job.synthesis.state}.</p>}
      {run.job && [run.job.models.claude.error, run.job.models.codex.error, run.job.models.gemini.error, run.job.synthesis.error].filter(Boolean).map((message, i) => <p key={i} className="error">{message}</p>)}
      {!run.recommendations && run.job?.state !== 'working' && <p className="small-text">
        {!run.job && (run.failure?.trim() || 'This run ended before recommendations were saved. The cause is unknown.')} {'Use '}<strong>{startLabel}</strong> to start a fresh run.
      </p>}
      {!!run.evidenceIds?.length && <div className="yt-linkbar-row">{run.evidenceIds.map(id => <a key={id} href={`#Channel/Video/${encodeURIComponent(id)}`}>{evidenceName?.(id) ?? 'Open Video Evidence'}</a>)}</div>}
      {run.summary ? <details className="yt-section" open><summary>Summary for John</summary>{analyticsSummarySections(run.summary).map((section, i) => section.title ? <details className="yt-section" open key={i}><summary>{section.title}</summary><div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{section.body}</ReactMarkdown></div></details> : <div className="markdown" key={i}><ReactMarkdown remarkPlugins={[remarkGfm]}>{section.body}</ReactMarkdown></div>)}</details> : run.summaryJob?.state === 'working' ? <p role="status">Preparing Summary…</p> : <>{(run.recommendations || run.claude || run.codex || run.gemini) && <button type="button" disabled={starting || trashing || run.job?.state === 'working'} onClick={() => void summarize(run.id)}>Create Readable Summary</button>}{run.summaryJob?.error && <p className="error">{run.summaryJob.error}</p>}</>}
      {([['Detailed Recommendations', run.recommendations], ['Claude Review', run.claude], ['ChatGPT Review', run.codex], ['Gemini Review', run.gemini]] as const).map(([name, content]) => content && <details className="yt-section" key={name} open={channel && name === 'Detailed Recommendations' && !run.summary ? true : undefined}><summary>{name}</summary><div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown></div></details>)}
    </details>)}
  </section>;
}
