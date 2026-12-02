import { useEffect, useRef, useState } from 'react';
import type { WritingImageDraft } from '../../server/substack-image';
import type { DraftPair } from '../../server/substack-discussion';
import { aiName } from './AiChoice';
import { fileStamp, fileUrl, getJson, postJson, thumbUrl } from './api';
import { NoThumbnail } from './NoThumbnail';
import { PopOutDraft } from './PopOutDraft';
import { TextToggle, ThumbnailChat } from './ThumbnailChat';

type Conversation = WritingImageDraft & { pair: DraftPair | null };

const FEEDBACK_PROMPT = 'Please review this thumbnail and the post title beside it. Do they work as a pair, is the thumbnail readable small in an inbox or feed, and is everything literally true to the post?';

/**
 * The conversations that made a writing's thumbnails, like a video's (DraftsSection.tsx): one box for each ChatGPT or
 * Gemini conversation in Packaging\Thumbnail Drafts, newest first, with its image, the title and thumbnail words of the
 * draft it made the thumbnail for, a Pop Out button and a chat. Ask Claude, ChatGPT or Gemini talks about the thumbnail;
 * Generate asks the AI that began the conversation for a new round, and the new image replaces the draft's thumbnail
 * (the old one moves to the draft's Thumbnail\Backups).
 */
export function WritingConversations({ id, refreshKey, onChanged }: { id: string; refreshKey: number; onChanged: () => void }) {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState('');
  const before = useRef<Record<string, string>>({});

  const load = (isActive: () => boolean = () => true) =>
    getJson<Conversation[]>(`/api/writing/images?id=${encodeURIComponent(id)}`).then((next) => {
      if (!isActive()) return;
      const finished = next.some((c) => before.current[c.conversation] === 'working' && c.job?.state !== 'working');
      before.current = Object.fromEntries(next.map((c) => [c.conversation, c.job?.state ?? 'idle']));
      setList(next);
      if (finished) onChanged(); // its draft's thumbnail has changed
    }, (e: Error) => { if (isActive()) setError(e.message); });

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [id, refreshKey]);

  const working = !!list?.some((c) => c.job?.state === 'working');
  useEffect(() => {
    if (!working) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 4000);
    return () => { active = false; clearInterval(timer); };
  }, [working, id]);

  if (!list?.length) return error ? <p className="error" role="alert">{error}</p> : null;
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <details className="yt-section generated-packages" open>
        <summary>Generated Packages <span className="muted">{list.length} {list.length === 1 ? 'conversation' : 'conversations'} · {list.reduce((n, c) => n + c.images.length, 0)} images{working ? ' · some still being made' : ''}</span></summary>
        <div className="drafts-grid">
          {[...list].reverse().map((c) => <WritingConversation key={c.conversation} id={id} conversation={c} onChange={() => void load()} />)}
        </div>
      </details>
    </>
  );
}

function WritingConversation({ id, conversation, onChange }: { id: string; conversation: Conversation; onChange: () => void }) {
  const rounds = [...conversation.images].reverse(); // newest first
  const [shown, setShown] = useState<string | undefined>(undefined);
  const current = rounds.find((r) => r.path === shown) ?? rounds[0];
  const [error, setError] = useState('');
  const { pair, job } = conversation;
  const working = job?.state === 'working';
  const name = conversation.draft ? `${conversation.name} · Draft ${conversation.draft}` : conversation.name;
  const query = `id=${encodeURIComponent(id)}&conversation=${encodeURIComponent(conversation.conversation)}`;

  const generateRound = (_ai: 'codex' | 'gemini', text: string, pasted: string[], onDone: () => void) => {
    setError('');
    postJson('/api/writing/images/change', { id, conversation: conversation.conversation, text, pasted }).then(
      () => { setShown(undefined); onDone(); onChange(); }, // show the new round when it arrives
      (e: Error) => setError(e.message),
    );
  };

  return (
    <PopOutDraft name={name} windowTitle={pair?.title ? `${name} — ${pair.title}` : name}>
      {current ? (
        <a href={fileUrl('writing', current.path, fileStamp(current))} target="_blank" rel="noreferrer" title="Open full size">
          <img src={thumbUrl('writing', current.path, 640, fileStamp(current))} alt={`${conversation.name}, ${current.name}`} />
        </a>
      ) : (
        <NoThumbnail ratio="1200 / 630" />
      )}
      {rounds.length > 1 && (
        <div className="draft-rounds">
          {rounds.map((r) => (
            <button key={r.path} className={`small version ${r.path === current?.path ? 'active' : ''}`} onClick={() => setShown(r.path)}>
              {r.name.replace(/\.[^.]+$/, '')}
            </button>
          ))}
        </div>
      )}
      {pair?.title && (
        <div className="draft-pair">
          <div className="draft-pair-title">{pair.title}</div>
          {pair.subtitle && <div className="muted">{pair.subtitle}</div>}
          <div className="muted small-text">Thumbnail Text: {pair.thumbnailText ? pair.thumbnailText.toUpperCase() : 'None'}</div>
          <details className="yt-section">
            <summary>Metadata <span className="muted">· {pair.section || 'Section Not Recorded'}</span></summary>
            {([['Section', pair.section || 'Not recorded'], ['SEO Title', pair.seoTitle], ['SEO Description', pair.seoDescription], ['Social Title', pair.socialTitle], ['Social Description', pair.socialDescription], ['Post URL', pair.postUrl], ['Tags', pair.tags]] as const).filter(([, value]) => value).map(([label, value]) => <p key={label} className="small-text"><span className="muted">{label}:</span> {value}</p>)}
          </details>
          {pair.thumbnailIdea && (
            <details className="yt-section">
              <summary>Thumbnail Idea</summary>
              <p>{pair.thumbnailIdea}</p>
            </details>
          )}
        </div>
      )}
      {working && <p className="brief-working small-text">{conversation.ai ? aiName(conversation.ai) : conversation.name.replace(/ \d+$/, '')} is working on it…</p>}
      {job?.state === 'failed' && <p className="error small-text">{job.error}</p>}
      <ThumbnailChat
        key={conversation.conversation}
        loadUrl={`/api/writing/discussion?${query}`}
        sendUrl="/api/writing/discussion"
        sendExtra={{ id, conversation: conversation.conversation }}
        picUrl={(imageName) => `/api/writing/discussion/image?${query}&name=${encodeURIComponent(imageName)}`}
        image={current?.path ?? ''}
        jobState={job?.state}
        generatingAi={working ? conversation.ai ?? undefined : undefined}
        canGenerate={rounds.length > 0 && !working && !!conversation.ai}
        newPhoto={null}
        conversationPhoto={conversation.photo || null}
        sendPhoto={false}
        onSendPhotoChange={() => {}}
        onGenerate={generateRound}
        generateAis={conversation.ai ? [conversation.ai] : []}
        feedbackPrompt={FEEDBACK_PROMPT}
      />
      <div className="draft-use">
        <TextToggle label="Requests" path={`${conversation.conversation}/Requests.md`} root="writing" inline />
      </div>
      {error && <p className="error small-text">{error}</p>}
    </PopOutDraft>
  );
}
