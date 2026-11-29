// Channel -> Research: topic-level research. "Your Channel Evidence" (comments + transcripts of videos tagged with a
// topic) is kept apart from "Outside Demand" (what other YouTube channels made on the topic).
import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getJson, postJson } from './api';
import type { AiId } from '../../server/ai';
import type { ResearchReport, ResearchReportSummary, ResearchTopic, TopicCount, TopicEvidence } from '../../server/channel-research';
import { OutsideDemand } from './OutsideDemand';
import { TOPIC_LABELS } from './videoProfile';

const AIS: { id: AiId; name: string }[] = [{ id: 'claude', name: 'Claude' }, { id: 'codex', name: 'ChatGPT' }, { id: 'gemini', name: 'Gemini' }];
const aiName = (id: AiId) => AIS.find((a) => a.id === id)?.name ?? id;
const researchHash = (topic: string) => `#Channel/Research/${encodeURIComponent(topic)}`;
const reportUrl = (topic: ResearchTopic, reportId: string) => `/api/channel/research/report?${new URLSearchParams({ topic, reportId })}`;

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function ChannelResearch({ topic: rawTopic, linkedReportId }: { topic?: string; linkedReportId?: string }) {
  const [counts, setCounts] = useState<TopicCount[] | null>(null);
  const [error, setError] = useState('');
  const topic = counts?.some((c) => c.topic === rawTopic) ? rawTopic as ResearchTopic : undefined;

  useEffect(() => {
    getJson<TopicCount[]>('/api/channel/research/topics').then(setCounts, (e: Error) => setError(e.message));
  }, []);

  return (
    <section className="channel-research card">
      <h2>Topic Research</h2>
      <nav className="research-topics" aria-label="Research Topics">
        {counts === null && !error && <span className="muted small-text">Loading Topics…</span>}
        {counts?.map((c) => (
          <button
            key={c.topic}
            type="button"
            className={c.topic === topic ? 'small active' : 'small'}
            aria-current={c.topic === topic ? 'page' : undefined}
            title={`${c.videos} videos, ${c.comments} viewer comments`}
            onClick={() => { window.location.hash = researchHash(c.topic); }}
          >
            {TOPIC_LABELS[c.topic]} <span className="topic-count">{c.videos}</span>
          </button>
        ))}
      </nav>
      {error && <p className="error" role="alert">{error}</p>}
      {!topic && counts && <p className="muted">Choose a topic. Videos count when their Topic or Second Topic (About This Video) is that topic.</p>}

      {topic && (
        <>
          <ChannelEvidence key={`${topic}/${linkedReportId ?? ''}`} topic={topic} linkedReportId={linkedReportId} />
          <details className="yt-section">
            <summary>Outside Demand</summary>
            <OutsideDemand key={topic} topic={topic} />
          </details>
        </>
      )}
    </section>
  );
}

function ChannelEvidence({ topic, linkedReportId }: { topic: ResearchTopic; linkedReportId?: string }) {
  const [evidence, setEvidence] = useState<TopicEvidence | null>(null);
  const [reports, setReports] = useState<ResearchReportSummary[] | null>(null);
  const [selected, setSelected] = useState(linkedReportId ?? '');
  const [saved, setSaved] = useState<ResearchReport | null>(null);
  const [focus, setFocus] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<AiId | null>(null);
  const [chatting, setChatting] = useState(false);
  const [error, setError] = useState('');
  const [reportError, setReportError] = useState('');
  const [evidenceError, setEvidenceError] = useState('');
  const busy = !!asking || chatting;
  const reportId = selected || reports?.[0]?.id;
  const missingLink = !!(linkedReportId && reportId === linkedReportId && reports && !reports.some(item => item.id === reportId));
  const available = !!reports && !missingLink;
  const report = saved?.id === reportId ? saved : null;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ topic });
    getJson<ResearchReportSummary[]>(`/api/channel/research/reports?${params}`).then(
      (items) => { if (active) setReports(items); },
      (e: Error) => { if (active) setError(e.message); },
    );
    getJson<TopicEvidence>(`/api/channel/research?${params}`).then(
      (data) => { if (active) setEvidence(data); },
      (e: Error) => { if (active) setEvidenceError(e.message); },
    );
    return () => { active = false; };
  }, [topic]);

  useEffect(() => {
    if (!reportId || !available) return;
    let active = true;
    getJson<ResearchReport>(reportUrl(topic, reportId)).then(
      (item) => { if (active) setSaved(item); },
      (e: Error) => { if (active) setReportError(e.message); },
    );
    return () => { active = false; };
  }, [topic, reportId, available]);

  const run = async (ai: AiId) => {
    if (!reports || busy) return;
    setAsking(ai);
    setError('');
    try {
      const result = await postJson<ResearchReport>('/api/channel/research/run', { topic, ai, focus });
      const { id, ai: reviewer, at } = result;
      setReports(items => [{ id, ai: reviewer, at }, ...(items ?? [])]);
      setReportError('');
      setSelected(id);
      setSaved(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAsking(null);
    }
  };

  return (
    <details className="yt-section" open>
      <summary>Your Channel Evidence</summary>
      {reports?.length ? <div className="research-actions">
        <label>Saved Report <select value={reportId} disabled={busy} onChange={(e) => { setReportError(''); setSaved(null); setSelected(e.target.value); }}>
          {missingLink && <option value={linkedReportId} disabled>Linked Report Unavailable</option>}
          {reports.map(item => <option key={item.id} value={item.id}>{aiName(item.ai)} · {formatWhen(item.at)}</option>)}
        </select></label>
      </div> : reports && <p className="muted small-text">No saved reports for this topic yet.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <details className="yt-section research-sub" open={reports?.length === 0 || asking ? true : undefined}>
        <summary>New Research Report</summary>
        <p className="muted small-text">
          What Heart Mind Fusion's own viewers said (downloaded comments) and what you said (transcripts), across every video tagged {TOPIC_LABELS[topic]}.
          Sync comments in Channel → Comments first for the freshest evidence.
        </p>
        {evidenceError && <p className="error" role="alert">{evidenceError}</p>}
        {evidence === null && !evidenceError && <p className="muted small-text">Gathering Evidence…</p>}
        {evidence && (
          <>
            <details className="yt-section research-sub">
              <summary>
                Videos Used <span className="muted">{evidence.videos.length} videos · {evidence.commentCount} viewer comments · {evidence.transcriptCount} transcripts</span>
              </summary>
              <ul className="research-videos">
                {evidence.videos.map((v) => (
                  <li key={v.id}>
                    {v.title} <span className="muted">({v.kind === 'short' ? 'Short' : 'Longform'}, {v.comments} comments{v.transcript ? '' : ', no transcript'})</span>{' '}
                    <a href={`#Channel/Comments/${encodeURIComponent(v.id)}`}>Comments</a>
                  </li>
                ))}
              </ul>
            </details>
            <textarea
              rows={2}
              className="research-focus"
              placeholder="Optional question for this run, for example: What do viewers ask about dreams?"
              value={focus}
              maxLength={2000}
              onChange={(e) => setFocus(e.target.value)}
            />
            <div className="research-actions">
              {AIS.map((ai) => (
                <button key={ai.id} type="button" className="small" disabled={!reports || busy || !evidence.videos.length} onClick={() => void run(ai.id)}>
                  {asking === ai.id ? `${ai.name} Is Researching…` : `Research With ${ai.name}`}
                </button>
              ))}
            </div>
            {asking && <p className="muted small-text" role="status">This reads every comment and transcript and can take several minutes.</p>}
          </>
        )}
      </details>
      {reportError && <p className="error" role="alert">{reportError}</p>}
      {missingLink && <p className="muted">This linked report is no longer available.</p>}
      {reportId && available && !report && !reportError && <p className="muted small-text" role="status">Loading Report…</p>}
      {report && <details className="yt-section" key={report.id} open>
        <summary>
          {aiName(report.ai)} Report, {formatWhen(report.at)}{' '}
          <span className="muted small-text">({report.videos.length} Videos, {report.commentCount} Comments)</span>
        </summary>
        {report.focus && <p className="muted small-text">Question: {report.focus}</p>}
        <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{report.text}</ReactMarkdown></div>
        <ReportConversation topic={topic} report={report} busy={busy} setBusy={setChatting} onSaved={setSaved}
          draft={drafts[report.id] ?? ''} setDraft={(value) => setDrafts(items => ({ ...items, [report.id]: value }))} />
      </details>}
    </details>
  );
}

/** The follow-up conversation under a report: John writes, then picks which AI answers this turn. */
function ReportConversation({ topic, report, busy, setBusy, onSaved, draft, setDraft }: {
  topic: ResearchTopic; report: ResearchReport; busy: boolean; setBusy: (busy: boolean) => void; onSaved: (report: ResearchReport) => void;
  draft: string; setDraft: (draft: string) => void;
}) {
  const [asking, setAsking] = useState<AiId | null>(null);
  const [error, setError] = useState('');

  const send = async (ai: AiId) => {
    const message = draft.trim();
    if (!message || busy) return;
    setAsking(ai);
    setBusy(true);
    setError('');
    try {
      onSaved(await postJson<ResearchReport>('/api/channel/research/message', { topic, reportId: report.id, ai, message }));
      setDraft('');
    } catch (e) {
      setError((e as Error).message);
      // John's message may have been saved before the AI failed, so show what Drive has now.
      await getJson<ResearchReport>(reportUrl(topic, report.id)).then(onSaved, () => {});
    } finally {
      setAsking(null);
      setBusy(false);
    }
  };

  return (
    <div className="research-chat">
      <h3>Discuss This Report</h3>
      {report.messages.map((m) => (
        <div key={m.id} className={`brainstorm-msg brainstorm-msg--${m.from}`}>
          <div className="brainstorm-msg-head">
            <strong>{m.from === 'john' ? 'John' : aiName(m.from)}</strong>
            <span className="muted small-text">{formatWhen(m.at)}</span>
          </div>
          {m.from === 'john'
            ? <div className="brainstorm-msg-text">{m.text}</div>
            : <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown></div>}
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <textarea
        rows={2}
        className="research-focus"
        placeholder="Ask a follow-up, push back, or try an idea of your own…"
        value={draft}
        maxLength={20000}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="research-actions">
        {AIS.map((ai) => (
          <button key={ai.id} type="button" className={`small ai-send-btn ai-send-btn--${ai.id}`} disabled={busy || !draft.trim()} onClick={() => void send(ai.id)}>
            {asking === ai.id ? `${ai.name} Is Replying…` : `Send to ${ai.name}`}
          </button>
        ))}
      </div>
      {asking && <p className="muted small-text" role="status">The AI rereads the evidence, so a reply can take a few minutes.</p>}
    </div>
  );
}
