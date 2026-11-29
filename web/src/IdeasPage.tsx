import { useEffect, useRef, useState } from 'react';
import { filesFromClipboard, formatSize, getJson, postFile, postJson } from './api';
import { aiName } from './AiChoice';
import { reportLabel } from './AnalyticsAnalysis';
import { formatWhen } from './ChannelResearch';
import { TOPIC_LABELS } from './videoProfile';
import { useAutosavedText } from './unsavedEdits';
import { channelRows, rowName, videoProjectsHash } from './channelRows';
import { ALL_VIDEO_FILTERS, VideoFilterBar, type VideoSearchFilters } from './VideoFinder';
import type { ChannelVideo } from '../../server/channel-videos';
import type { ChannelAnalysisReport } from '../../server/analytics-analysis';
import type { ResearchReportSummary, ResearchTopic } from '../../server/channel-research';
import type { WritingSummary } from '../../server/writing';
import type { IdeaAttachment, IdeaCategory, IdeaFormat, IdeaReference, IdeaSection, IdeaStatus, VideoIdea } from '../../server/video-ideas';
import type { ChatIndex, ChatSummary, ChatThread } from '../../server/chat';

/** A filter dropdown value: "all" shows everything. */
type Filter<T extends string> = 'all' | T;

// The Ideas tab: John's own list of videos he might make, kept in Video Projects\Video Ideas.json.
// The order is his: the top is what he'd make next.
export const STATUS_LABELS: Record<IdeaStatus, string> = { raw: 'Raw', processed: 'Processed' };
const SECTION_LABELS: Record<IdeaSection, string> = { active: 'Active', backlog: 'Backlog', done: 'Done' };
export const CATEGORY_LABELS: Record<IdeaCategory, string> = { unassigned: 'Unassigned', sdam: 'SDAM', aphantasia: 'Aphantasia', psychedelics: 'Psychedelics', emotions: 'Emotions', relationships: 'Relationships', kink: 'Kink', healing: 'Healing', meaning: 'Meaning', wisdom: 'Wisdom', story: 'My Story' };
export const FORMAT_LABELS: Record<IdeaFormat, string> = { undecided: 'Undecided', longform: 'Longform', short: 'Short' };

/**
 * The grey details after an idea's title. Values nobody has chosen yet (Unassigned, Undecided,
 * Raw) are left out: on almost every row they only add noise.
 */
export function ideaLabels(idea: Pick<VideoIdea, 'category' | 'format' | 'status' | 'notes' | 'references' | 'attachments'>): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return [
    idea.category !== 'unassigned' && CATEGORY_LABELS[idea.category],
    idea.format !== 'undecided' && FORMAT_LABELS[idea.format],
    idea.status !== 'raw' && STATUS_LABELS[idea.status],
    idea.notes.trim() && 'Has Notes',
    idea.references.length > 0 && plural(idea.references.length, 'Link'),
    idea.attachments.length > 0 && plural(idea.attachments.length, 'File'),
  ].filter(Boolean).join(' · ');
}

interface WritingSection { section: string; pieces: WritingSummary[]; }

function ideaIdFromHash(): string {
  if (!location.hash.startsWith('#Ideas/')) return '';
  try {
    return decodeURIComponent(location.hash.slice('#Ideas/'.length));
  } catch {
    return '';
  }
}

export function IdeasPage() {
  const [ideas, setIdeas] = useState<VideoIdea[] | null>(null);
  const [videos, setVideos] = useState<ChannelVideo[]>([]);
  const [writing, setWriting] = useState<WritingSection[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<Filter<IdeaCategory>>('all');
  const [format, setFormat] = useState<Filter<IdeaFormat>>('all');
  const [status, setStatus] = useState<Filter<IdeaStatus>>('all');
  const [text, setText] = useState('');
  const [targetIdeaId, setTargetIdeaId] = useState<string>(ideaIdFromHash);
  const [chats, setChats] = useState<ChatSummary[]>([]);

  const load = () => {
    void getJson<ChatIndex>('/api/chat/list').then((index) => setChats(index.chats), () => {});
    return getJson<VideoIdea[]>('/api/ideas').then(setIdeas, (e: Error) => setError(e.message));
  };
  useEffect(() => {
    void load();
    void getJson<ChannelVideo[]>('/api/ideas/videos').then(setVideos, () => {});
    void getJson<WritingSection[]>('/api/writing').then(setWriting, () => {});
  }, []);

  /** Send one change; the server replies with the whole updated list. */
  useEffect(() => {
    const onHash = () => {
      const id = ideaIdFromHash();
      if (!id) return;
      setCategory('all');
      setFormat('all');
      setStatus('all');
      setText('');
      setTargetIdeaId(id);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!targetIdeaId || !ideas) return;
    const found = ideas.find((i) => i.id === targetIdeaId);
    if (!found) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(`idea-${found.id}`);
      if (el instanceof HTMLDetailsElement) {
        const section = el.parentElement?.closest('details');
        if (section) section.open = true;
        el.open = true;
        el.scrollIntoView({ block: 'nearest' });
      }
      setTargetIdeaId('');
    });
  }, [targetIdeaId, ideas]);

  const send = async (url: string, data: unknown) => {
    setBusy(true); setError(null);
    try { setIdeas(await postJson<VideoIdea[]>(url, data)); return true; }
    catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  };

  const uploadAttachment = async (ideaId: string, file: File, note: string) => {
    setBusy(true); setError(null);
    try {
      const body = await postFile<VideoIdea[]>(
        `/api/ideas/attachment/upload?id=${encodeURIComponent(ideaId)}&name=${encodeURIComponent(file.name)}&note=${encodeURIComponent(note)}`,
        file,
      );
      setIdeas(body);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!title.trim()) return;
    if (await send('/api/ideas/add', { title })) setTitle('');
  };

  const all = ideas ?? [];
  const matches = (idea: VideoIdea) =>
    (category === 'all' || idea.category === category)
    && (format === 'all' || idea.format === format)
    && (status === 'all' || idea.status === status)
    && (!text.trim() || `${idea.title} ${idea.notes}`.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()));
  const sections = { active: [] as VideoIdea[], backlog: [] as VideoIdea[], done: [] as VideoIdea[] };
  for (const idea of all) {
    if (matches(idea)) sections[idea.section].push(idea);
  }

  const list = (items: VideoIdea[]) => items.map((idea, index) => (
    <IdeaCard
      key={idea.id}
      idea={idea}
      videos={videos}
      writing={writing}
      chats={chats}
      busy={busy}
      send={send}
      uploadAttachment={uploadAttachment}
      prevId={items[index - 1]?.id}
      nextId={items[index + 1]?.id}
    />
  ));

  return (
    <div className="content wide card">
      <div className="page-head">
        <h1>Video Ideas</h1>
        <button type="button" className="small" disabled={busy} onClick={() => void load()}>Reload</button>
      </div>
      <p className="muted">Videos you might make. Put the one you'd make next at the top. Saved in Video Projects\Video Ideas.json.</p>
      {error && <p className="error">{error}</p>}

      <form className="idea-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input type="text" value={title} maxLength={300} placeholder="A new video idea" onChange={(e) => setTitle(e.target.value)} />
        <button type="submit" disabled={busy || !title.trim()}>Add Idea</button>
      </form>

      {ideas && (
        <div className="idea-filters">
          <label>Category
            <select value={category} onChange={(e) => setCategory(e.target.value as Filter<IdeaCategory>)}>
              <option value="all">All Categories</option>
              {Object.entries(CATEGORY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>Format
            <select value={format} onChange={(e) => setFormat(e.target.value as Filter<IdeaFormat>)}>
              <option value="all">All Formats</option>
              {Object.entries(FORMAT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>Status
            <select value={status} onChange={(e) => setStatus(e.target.value as Filter<IdeaStatus>)}>
              <option value="all">All Statuses</option>
              {Object.entries(STATUS_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="idea-filter-text">Filter
            <input type="text" value={text} placeholder="Words in the title or notes" onChange={(e) => setText(e.target.value)} />
          </label>
        </div>
      )}

      {ideas && !ideas.length && <p className="muted">No ideas yet. Type one above.</p>}

      {ideas && (
        <details className="yt-section idea-section" open>
          <summary>Active <span className="muted">({sections.active.length})</span></summary>
          {sections.active.length ? list(sections.active) : <p className="muted">Open an idea and choose Active from its Section dropdown.</p>}
        </details>
      )}

      {ideas && (
        <details className="yt-section idea-section">
          <summary>Backlog <span className="muted">({sections.backlog.length})</span></summary>
          {sections.backlog.length ? list(sections.backlog) : <p className="muted">No backlog ideas match.</p>}
        </details>
      )}

      {ideas && (
        <details className="yt-section idea-section">
          <summary>Done <span className="muted">({sections.done.length})</span></summary>
          {sections.done.length ? list(sections.done) : <p className="muted">No done ideas match.</p>}
        </details>
      )}
    </div>
  );
}

/**
 * The idea's brainstorming chats, newest first. Clicking one carries on in it; New Brainstorm starts
 * a separate thread (with the idea's notes, links and files, but none of the old conversation),
 * for when an old thread has grown past what an AI will read.
 */
function IdeaBrainstorms({ idea, chats, busy }: { idea: VideoIdea; chats: ChatSummary[]; busy: boolean }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = chats
    .filter((c) => c.ideaId === idea.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const open = (id: string) => { location.hash = `#Chat/${encodeURIComponent(id)}`; };
  const start = async () => {
    setStarting(true); setError(null);
    try {
      const res = await postJson<{ index: ChatIndex; chat: ChatThread }>('/api/chat/new', {
        folderName: 'Brainstorming',
        title: mine.length ? `Brainstorming ${mine.length + 1}: ${idea.title}` : `Brainstorming: ${idea.title}`,
        ideaId: idea.id,
        fresh: true,
      });
      open(res.chat.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };
  return (
    <div className="idea-brainstorms">
      <div className="idea-refs-head">Brainstorms</div>
      {mine.length > 0 && (
        <ul className="idea-brainstorm-list">
          {mine.map((chat) => (
            <li key={chat.id}>
              <a href={`#Chat/${encodeURIComponent(chat.id)}`}>{chat.title}</a>
              <span className="muted small-text">
                {' '}{new Date(chat.updatedAt).toLocaleDateString()} · {chat.messageCount} message{chat.messageCount === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div>
        <button type="button" className="small" disabled={busy || starting} onClick={() => void start()}>
          {mine.length ? 'New Brainstorm' : 'Brainstorm'}
        </button>
      </div>
      {error && <p className="error small-text">{error}</p>}
    </div>
  );
}

function IdeaCard({ idea, videos, writing, chats, busy, send, uploadAttachment, prevId, nextId }: {
  idea: VideoIdea; videos: ChannelVideo[]; writing: WritingSection[]; chats: ChatSummary[]; busy: boolean; prevId?: string; nextId?: string;
  send: (url: string, data: unknown) => Promise<boolean>;
  uploadAttachment: (ideaId: string, file: File, note: string) => Promise<boolean>;
}) {
  // Title and notes save themselves a moment after typing stops, like the dropdowns.
  const title = useAutosavedText(idea.title, (value) => send('/api/ideas/update', { id: idea.id, title: value }), (value) => !!value.trim());
  const notes = useAutosavedText(idea.notes, (value) => send('/api/ideas/update', { id: idea.id, notes: value }));

  const remove = () => {
    if (!window.confirm(`Delete the idea “${idea.title}”? This cannot be undone.`)) return;
    void send('/api/ideas/delete', { id: idea.id });
  };

  return (
    <details id={`idea-${idea.id}`} className={`card idea-card${idea.section === 'done' ? ' finished' : ''}`}>
      <summary>
        <span className="idea-title">{idea.title}</span>
        <span className="muted small-text">{ideaLabels(idea)}</span>
      </summary>
      <div className="idea-body">
        <input className={`idea-title-input${title.dirty ? ' unsaved' : ''}`} type="text" value={title.value} maxLength={300} aria-label="Title" onChange={(e) => title.setValue(e.target.value)} onBlur={title.flush} />
        <div className="idea-fields">
          <select aria-label="Status" value={idea.status} disabled={busy} onChange={(e) => void send('/api/ideas/update', { id: idea.id, status: e.target.value })}>
            {Object.entries(STATUS_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select aria-label="Category" value={idea.category} disabled={busy} onChange={(e) => void send('/api/ideas/update', { id: idea.id, category: e.target.value })}>
            {Object.entries(CATEGORY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select aria-label="Format" value={idea.format} disabled={busy} onChange={(e) => void send('/api/ideas/update', { id: idea.id, format: e.target.value })}>
            {Object.entries(FORMAT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <span className="spacer" />
          <select aria-label="Section" title="Section" value={idea.section} disabled={busy} onChange={(e) => void send('/api/ideas/update', { id: idea.id, section: e.target.value })}>
            {Object.entries(SECTION_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <button type="button" className="small danger-outline" disabled={busy} onClick={remove}>Delete</button>
          <button type="button" className="small idea-move-btn" aria-label="Move up" title="Move up" disabled={busy || !prevId} onClick={() => void send('/api/ideas/move', { id: idea.id, step: -1, targetId: prevId })}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V5" />
              <path d="M5 12l7-7 7 7" />
            </svg>
          </button>
          <button type="button" className="small idea-move-btn" aria-label="Move down" title="Move down" disabled={busy || !nextId} onClick={() => void send('/api/ideas/move', { id: idea.id, step: 1, targetId: nextId })}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12l7 7 7-7" />
            </svg>
          </button>
        </div>
        <textarea className={notes.dirty ? 'unsaved' : undefined} rows={3} aria-label="Notes" value={notes.value} maxLength={20000} placeholder="Why this video, who it's for, what you'd say…" onChange={(e) => notes.setValue(e.target.value)} onBlur={notes.flush} />
        {/* The finder sits on the left at its own width; links, files and the idea's buttons fill the rest. */}
        <div className="idea-lower">
        <VideoFinder ideaId={idea.id} videos={videos} busy={busy} send={send} />
        <div className="idea-lower-main">
        <div className="idea-refs-split">
          <div className="idea-refs">
            <div className="idea-refs-head">Links</div>
            <IdeaLinkList idea={idea} videos={videos} busy={busy} send={send} />
            <AddLink ideaId={idea.id} busy={busy} send={send} />
            <AddSubstackLink ideaId={idea.id} writing={writing} busy={busy} send={send} />
          </div>
          <div className="idea-refs">
            <AttachmentsSection idea={idea} busy={busy} send={send} uploadAttachment={uploadAttachment} />
            <IdeaBrainstorms idea={idea} chats={chats} busy={busy} />
            <div className="idea-actions">
              <span className="muted small-text">{title.dirty || notes.dirty ? 'Saving…' : `Saved · Changed ${new Date(idea.updatedAt).toLocaleDateString()}`}</span>
            </div>
          </div>
        </div>
        <AddResearchLink ideaId={idea.id} busy={busy} send={send} />
        </div>
        </div>
      </div>
    </details>
  );
}

/** How a link reads in the list: its note, or else the address (a HeartQuarters video or Substack link without its prefix). */
export function linkLabel(reference: Pick<IdeaReference, 'url' | 'note'>): string {
  if (reference.note.trim()) return reference.note.trim();
  if (reference.url.startsWith('#Channel/Recommendations/')) return 'What to Make Next Report';
  if (reference.url.startsWith('#Channel/Research/')) {
    const topic = TOPIC_LABELS[reference.url.split('/')[2] as ResearchTopic];
    return topic ? `${topic} Research Report` : 'Topic Research Report';
  }
  if (reference.url.startsWith('#Videos/')) {
    try { return decodeURIComponent(reference.url.slice('#Videos/'.length).split('/').pop() ?? reference.url); } catch { return reference.url; }
  }
  if (reference.url.startsWith('#Substack/')) {
    try { return decodeURIComponent(reference.url.slice('#Substack/'.length)).split('/').pop() ?? reference.url; } catch { return reference.url; }
  }
  return reference.url;
}

/** Readable tooltip for a link: the video's actual title for #Videos/ links, the section/piece for #Substack/, or the full URL for web links. */
export function linkTitle(reference: Pick<IdeaReference, 'url' | 'note'>, videos: Pick<ChannelVideo, 'piece' | 'title'>[] = []): string | undefined {
  if (reference.url.startsWith('#Videos/')) {
    const video = videos.find((v) => v.piece && videoProjectsHash(v.piece) === reference.url);
    if (video?.title.trim()) return video.title.trim();
    try {
      const clean = decodeURIComponent(reference.url.slice('#Videos/'.length)).replace(/\//g, ' / ');
      return clean === linkLabel(reference) ? undefined : clean;
    } catch {
      return undefined;
    }
  }
  if (reference.url.startsWith('#Substack/')) {
    try {
      const clean = decodeURIComponent(reference.url.slice('#Substack/'.length)).replace(/\//g, ' / ');
      return clean === linkLabel(reference) ? undefined : clean;
    } catch {
      return undefined;
    }
  }
  return reference.url;
}

/** The web site a link goes to, shown in grey underneath a link that has a note. */
function linkSite(url: string): string {
  if (url.startsWith('#Videos/') || url.startsWith('#Substack/')) return '';
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** The idea's links: each one clickable and left-aligned, with its web site underneath and a small × to remove it. */
function IdeaLinkList({ idea, videos, busy, send }: {
  idea: VideoIdea; videos: ChannelVideo[]; busy: boolean; send: (url: string, data: unknown) => Promise<boolean>;
}) {
  if (!idea.references.length) return <p className="muted small-text idea-refs-empty">No links yet.</p>;
  const removeLink = (ref: IdeaReference) => {
    if (!window.confirm(`Remove the link “${linkLabel(ref)}”?`)) return;
    void send('/api/ideas/reference/delete', { id: idea.id, referenceId: ref.id });
  };
  return (
    <ul className="idea-link-list">
      {idea.references.map((ref) => {
        const internal = ref.url.startsWith('#');
        const site = ref.note.trim() ? linkSite(ref.url) : '';
        return (
          <li key={ref.id}>
            <div className="idea-link-item">
              <div className="idea-link-row">
                <a href={ref.url} title={linkTitle(ref, videos)} target={internal ? undefined : '_blank'} rel={internal ? undefined : 'noreferrer'}>{linkLabel(ref)}</a>
                <button type="button" className="remove-x" disabled={busy} aria-label={`Remove ${linkLabel(ref)}`} title="Remove" onClick={() => removeLink(ref)}>×</button>
              </div>
              {site && <span className="muted small-text">{site}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The idea's attached files: each one clickable and left-aligned, with a small × to remove it. */
function IdeaFileList({ idea, busy, send }: {
  idea: VideoIdea; busy: boolean; send: (url: string, data: unknown) => Promise<boolean>;
}) {
  if (!idea.attachments.length) return <p className="muted small-text idea-refs-empty">No files yet.</p>;
  const removeFile = (att: IdeaAttachment) => {
    if (!window.confirm(`Remove “${att.name}”? It will be moved to HeartQuarters Trash.`)) return;
    void send('/api/ideas/attachment/delete', { id: idea.id, attachmentId: att.id });
  };
  return (
    <ul className="idea-link-list">
      {idea.attachments.map((att) => (
        <li key={att.id}>
          <a href={`/api/ideas/attachment?id=${encodeURIComponent(idea.id)}&attachmentId=${encodeURIComponent(att.id)}`} target="_blank" rel="noreferrer">{att.name}</a>
          <span className="muted small-text">{[att.note.trim(), formatSize(att.size)].filter(Boolean).join(' · ')}</span>
          <button type="button" className="remove-x" disabled={busy} aria-label={`Remove ${att.name}`} title="Remove" onClick={() => removeFile(att)}>×</button>
        </li>
      ))}
    </ul>
  );
}

/** A box for pasting a web address; Enter or Add Link adds it to the end of the list. */
function AddLink({ ideaId, busy, send }: {
  ideaId: string; busy: boolean; send: (url: string, data: unknown) => Promise<boolean>;
}) {
  const [url, setUrl] = useState('');
  const add = async () => {
    if (url.trim() && await send('/api/ideas/reference/add', { id: ideaId, url: url.trim(), note: '' })) setUrl('');
  };
  return (
    <form className="idea-add-link" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <input type="text" aria-label="New link address" placeholder="Paste a link (https://…)" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} />
      <button type="submit" className="small" disabled={busy || !url.trim()}>Add Link</button>
    </form>
  );
}

/** Picker to link an idea to a local Substack entry in HeartQuarters. */
function AddSubstackLink({ ideaId, writing, busy, send }: {
  ideaId: string; writing: WritingSection[]; busy: boolean; send: (url: string, data: unknown) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState('');
  const allPieces = writing.flatMap((s) => s.pieces);
  if (!allPieces.length) return null;
  const picked = allPieces.find((p) => p.id === selected) ?? null;
  const add = async () => {
    if (!picked) return;
    const label = picked.date ? `${picked.date} – ${picked.title}` : picked.title;
    if (await send('/api/ideas/reference/add', { id: ideaId, url: `#Substack/${encodeURIComponent(picked.id)}`, note: label })) {
      setSelected('');
    }
  };
  return (
    <form className="idea-add-link" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <select aria-label="Local Substack entry" value={selected} disabled={busy} onChange={(e) => setSelected(e.target.value)}>
        <option value="">Substack entry…</option>
        {writing.map((s) => s.pieces.length > 0 && (
          <optgroup key={s.section} label={s.section}>
            {s.pieces.map((p) => (
              <option key={p.id} value={p.id}>{p.date ? `${p.date} – ${p.title}` : p.title}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <button type="submit" className="small" disabled={busy || !picked}>Add Substack</button>
    </form>
  );
}

function AddResearchLink({ ideaId, busy, send }: {
  ideaId: string; busy: boolean; send: (url: string, data: unknown) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<'recommendations' | ResearchTopic>('recommendations');
  const [reports, setReports] = useState<{ url: string; label: string }[] | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    const load = async () => {
      if (source === 'recommendations') {
        const items = await getJson<ChannelAnalysisReport[]>('/api/channel/reports');
        return items.filter(item => item.state === 'saved').map(item => ({
          url: `#Channel/Recommendations/${item.id}`,
          label: `What to Make Next · ${reportLabel(item)}`,
        }));
      }
      const items = await getJson<ResearchReportSummary[]>(`/api/channel/research/reports?topic=${encodeURIComponent(source)}`);
      return items.map(item => ({
        url: `#Channel/Research/${source}/${item.id}`,
        label: `${TOPIC_LABELS[source]} · ${aiName(item.ai)} · ${formatWhen(item.at)}`,
      }));
    };
    void load().then(items => { if (active) setReports(items); }, (e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [open, source]);
  const picked = reports?.find(item => item.url === selected);
  const add = async () => {
    if (picked && await send('/api/ideas/reference/add', { id: ideaId, url: picked.url, note: picked.label })) setSelected('');
  };
  return <details className="yt-section" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Link a Research Report</summary>
    {open && <form className="idea-add-link idea-report-picker" onSubmit={e => { e.preventDefault(); void add(); }}>
      <select aria-label="Report Source" disabled={busy} value={source} onChange={e => {
        setSelected(''); setReports(null); setError(''); setSource(e.target.value as typeof source);
      }}>
        <option value="recommendations">What to Make Next</option>
        <optgroup label="Topic Research">
          {Object.entries(TOPIC_LABELS).filter(([id]) => id !== 'unassigned').map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </optgroup>
      </select>
      <select aria-label="Saved Research Report" value={selected} disabled={busy || !reports?.length} onChange={e => setSelected(e.target.value)}>
        <option value="">{error ? 'Reports Unavailable' : reports === null ? 'Loading Reports…' : reports.length ? 'Choose a Saved Report…' : 'No Saved Reports'}</option>
        {reports?.map(item => <option key={item.url} value={item.url}>{item.label}</option>)}
      </select>
      <button type="submit" className="small" disabled={busy || !picked}>Add Report Link</button>
    </form>}
    {open && error && <p className="error" role="alert">{error}</p>}
  </details>;
}

/** A collapsible Video Finder matching Channel → Video Detail: click a video to choose it, then Add Video. */
function VideoFinder({ ideaId, videos, busy, send }: {
  ideaId: string; videos: ChannelVideo[]; busy: boolean; send: (url: string, data: unknown) => Promise<boolean>;
}) {
  const [filters, setFilters] = useState<VideoSearchFilters>(ALL_VIDEO_FILTERS);
  const [chosen, setChosen] = useState<string | null>(null);
  const matching = channelRows(videos, filters, 'title', false);
  const filtering = filters.kind !== 'all' || filters.topic !== 'all' || filters.angle !== 'all' || !!filters.text;
  const picked = videos.find((v) => v.id === chosen) ?? null;
  // John can drag the finder's right edge; the width is remembered in this browser (a convenience only).
  const finderRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = finderRef.current;
    if (!el) return;
    try { const saved = Number(localStorage.getItem('hq-idea-finder-width')); if (saved >= 200) el.style.width = `${saved}px`; } catch { /* convenience */ }
    const watch = new ResizeObserver(() => {
      if (!el.style.width) return;
      try { localStorage.setItem('hq-idea-finder-width', String(Math.round(el.offsetWidth))); } catch { /* convenience */ }
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [videos.length]);

  const add = async () => {
    if (!picked) return;
    const done = await send('/api/ideas/reference/add', { id: ideaId, url: videoProjectsHash(picked.piece ?? ''), note: rowName(picked) });
    if (done) setChosen(null);
  };

  if (!videos.length) return null;
  return (
    <section className="idea-video-finder" ref={finderRef}>
      <div className="idea-refs-head">Find a Video in HeartQuarters</div>
      <div className="idea-video-finder-body">
        <VideoFilterBar
          filters={filters}
          onChange={setFilters}
          searchAction={<button type="button" className="small" disabled={busy || !picked} title={picked ? `Add ${rowName(picked)}` : 'Click a video below first'} onClick={() => void add()}>Add Video</button>}
        />
        <p className="muted small-text idea-video-count">
          {matching.length} {filtering ? 'Matching ' : ''}{matching.length === 1 ? 'Video' : 'Videos'} · click one, then Add Video
        </p>
        <div className="idea-video-list">
          {matching.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`idea-video-option${v.id === chosen ? ' chosen' : ''}`}
              aria-pressed={v.id === chosen}
              title={v.title}
              onClick={() => setChosen((cur) => (cur === v.id ? null : v.id))}
              onDoubleClick={() => void add()}
            >
              {rowName(v)}
            </button>
          ))}
          {matching.length === 0 && <p className="muted small-text">No videos match these filters.</p>}
        </div>
      </div>
    </section>
  );
}

/** Files attached to an idea (such as PDFs), saved in Video Projects\_IdeaResources\<ideaId>\. */
function AttachmentsSection({ idea, busy, send, uploadAttachment }: {
  idea: VideoIdea;
  busy: boolean;
  send: (url: string, data: unknown) => Promise<boolean>;
  uploadAttachment: (ideaId: string, file: File, note: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);

  const attachFiles = async (files: File[]) => {
    if (!files.length || busy) return;
    let allOk = true;
    for (const file of files) {
      const ok = await uploadAttachment(idea.id, file, note);
      if (!ok) {
        allOk = false;
        break;
      }
    }
    if (allOk) setNote('');
  };

  return (
    <div className="idea-refs">
      <div className="idea-refs-head">Files</div>
      <IdeaFileList idea={idea} busy={busy} send={send} />
      <div
        className={`idea-attach-drop${dragging ? ' dragging' : ''}`}
        tabIndex={0}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length) void attachFiles(files);
        }}
        onPaste={(e) => {
          const files = filesFromClipboard(e.clipboardData);
          if (!files.length) return;
          e.preventDefault();
          void attachFiles(files);
        }}
      >
        <div className="idea-attach-new">
          <input
            type="text"
            aria-label="New attachment note"
            placeholder="Optional note for the file (e.g. SDAM PDF)"
            maxLength={20000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <input
            ref={pickerRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) void attachFiles(files);
            }}
          />
          <button type="button" className="small" disabled={busy} onClick={() => pickerRef.current?.click()}>
            Attach File
          </button>
        </div>
        <div className="muted small-text idea-attach-hint">
          {dragging ? 'Drop to attach…' : 'Drop files here, or click here and press Ctrl+V to paste a file or image.'}
        </div>
      </div>
    </div>
  );
}
