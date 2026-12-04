import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { DiscussionJob, DiscussionMessage } from '../../server/thumbnail-discussion';
import type { AiId } from '../../server/ai';
import { filesFromClipboard, getJson, getText, postJson, thumbUrl, type RootId, type ThumbJob } from './api';
import { AI_OPTIONS, aiName } from './AiChoice';
import { readImages, useRevokePreviews, type Reference } from './BriefParts';
import { isChatSendShortcut } from './ChatPage';
import { ScrollToBottomButton } from './ScrollToBottomButton';

const FEEDBACK_PROMPT = 'Please review this thumbnail and its title/text. Does my expression fit the story, is it readable at phone size, and is everything literally true to the transcript?';

/**
 * One persistent chat area per draft: switch between Claude, ChatGPT and Gemini in the same conversation,
 * paste/drop images, insert a feedback prompt to edit, or generate the next round without leaving the chat.
 */
export function ThumbnailChat({
  loadUrl,
  sendUrl,
  sendExtra,
  picUrl,
  image,
  jobState,
  generatingAi,
  canGenerate,
  hasNextExpression = false,
  onGenerate,
  generateAis = ['codex', 'gemini'],
  feedbackPrompt = FEEDBACK_PROMPT,
}: {
  /** Where this conversation's messages are read, and where a new one is sent with `sendExtra`. */
  loadUrl: string;
  sendUrl: string;
  sendExtra: Record<string, unknown>;
  picUrl: (name: string) => string;
  image: string;
  jobState?: ThumbJob['state'];
  generatingAi?: ThumbJob['ai'];
  canGenerate: boolean;
  hasNextExpression?: boolean;
  onGenerate: (ai: 'codex' | 'gemini', text: string, pasted: string[], onDone: () => void) => void;
  /** The image AIs that can make the next round: a Substack conversation can only continue with the AI that began it. */
  generateAis?: Array<'codex' | 'gemini'>;
  feedbackPrompt?: string;
}) {
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [job, setJob] = useState<DiscussionJob | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [pics, setPics] = useState<Reference[]>([]);
  const [pickedAi, setPickedAi] = useState<AiId | null>(null);
  useRevokePreviews(pics.flatMap((p) => (p.kind === 'pasted' ? [p.preview] : [])));
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const defaultSendRef = useRef<HTMLButtonElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const pendingScrollRef = useRef(false);
  const updateScrollBottom = () => {
    const el = logRef.current;
    setShowScrollBottom(!!el && el.scrollHeight - el.scrollTop - el.clientHeight > 40);
  };
  const lastMessageId = messages[messages.length - 1]?.id ?? '';
  useEffect(() => {
    if (lastMessageId) pendingScrollRef.current = true;
    const sync = () => {
      const el = logRef.current;
      const last = el?.lastElementChild as HTMLElement | null;
      if (pendingScrollRef.current && el && last && el.clientHeight > 0) {
        // Align the top of the latest message with the top of the box so long replies start in view.
        el.scrollTop += last.getBoundingClientRect().top - el.getBoundingClientRect().top;
        pendingScrollRef.current = false;
      }
      updateScrollBottom();
    };
    sync();
    const raf = requestAnimationFrame(sync);
    const el = logRef.current;
    if (!el) return () => cancelAnimationFrame(raf);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    ro?.observe(el);
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(sync) : null;
    io?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
    };
  }, [lastMessageId, loadUrl]);
  const replying = job?.state === 'working';
  const waitingAi = replying ? (job?.ai ?? 'claude') : generatingAi;
  const lastMessageAi = [...messages].reverse().find((m): m is DiscussionMessage & { from: AiId } => m.from !== 'john')?.from;
  const defaultAi: AiId = pickedAi ?? lastMessageAi ?? 'claude';
  const addPics = (files: File[]) => {
    if (!files.length) return;
    readImages(files).then((more) => {
      if (!more.length) setError('Only PNG, JPEG or WebP images can be added.');
      setPics((p) => [...p, ...more].slice(0, 4));
    }, (e: Error) => setError(e.message));
  };
  const load = (isActive: () => boolean = () => true) => getJson<{ messages: DiscussionMessage[]; job: DiscussionJob | null }>(loadUrl).then(
    (data) => { if (isActive()) { setMessages(data.messages); setJob(data.job); } },
    (e: Error) => { if (isActive()) setError(e.message); },
  );
  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [loadUrl, image, jobState]);
  useEffect(() => {
    if (!replying) return;
    let active = true;
    const timer = setInterval(() => void load(() => active), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [replying, loadUrl, image]);
  const send = (ai: AiId) => {
    const text = draft.trim();
    const pasted = pics.flatMap((p) => (p.kind === 'pasted' ? [p.data] : []));
    if (!text && !pasted.length) return;
    setError('');
    postJson<DiscussionJob>(sendUrl, { ...sendExtra, image, ai, message: text, pasted }).then(
      (started) => { setDraft(''); setPics([]); setJob(started); void load(); },
      (e: Error) => setError(e.message),
    );
  };
  const latestChangeRequest = [...messages].reverse().find((m) => m.changeRequest && (!m.image || m.image === image))?.changeRequest ?? '';
  const canSubmitRound = canGenerate && !!(draft.trim() || latestChangeRequest || hasNextExpression);
  const changeHint = draft.trim() ? 'Generates a new round from what you typed' : hasNextExpression ? 'Generates a new round with the selected expression' : latestChangeRequest ? 'Generates a new round from the latest Change Request above' : 'Type changes or discuss first';
  const triggerGenerate = (ai: 'codex' | 'gemini') => {
    const pasted = pics.flatMap((p) => (p.kind === 'pasted' ? [p.data] : []));
    const text = draft.trim() || (hasNextExpression ? 'Use the expression from the newly chosen reference photo. Keep the rest of the thumbnail the same.' : latestChangeRequest);
    if (!text) return;
    onGenerate(ai, text, pasted, () => {
      setDraft('');
      setPics([]);
    });
  };
  const insertFeedback = () => {
    setDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${feedbackPrompt}` : feedbackPrompt));
    boxRef.current?.focus();
  };
  const speaker = (from: DiscussionMessage['from']) => (from === 'john' ? 'You' : aiName(from));
  return (
    <div className="thumbnail-chat">
      {messages.length > 0 && (
        <div className="chat-messages-wrap">
          <div className="thumbnail-chat-log" ref={logRef} onScroll={updateScrollBottom}>
            {messages.map((m) => (
              <div key={m.id} className={`discussion-message from-${m.from}`}>
                <div className="small-text">
                  <strong>{speaker(m.from)}</strong> <span className="muted">· {new Date(m.at).toLocaleString()}</span>
                </div>
                {m.from === 'john' ? <p className="discussion-text">{m.text}</p> : <div className="markdown"><Markdown remarkPlugins={[remarkGfm]}>{m.text}</Markdown></div>}
                {!!m.images?.length && (
                  <div className="ref-list">
                    {m.images.map((name) => (
                      <a key={name} className="ref-item" href={picUrl(name)} target="_blank" rel="noreferrer" title="Open full size">
                        <img src={picUrl(name)} alt="Pasted image" />
                      </a>
                    ))}
                  </div>
                )}
                {m.changeRequest && (
                  <div className="claude-buttons">
                    <button className="small" onClick={() => { setDraft(m.changeRequest!); boxRef.current?.focus(); }}>
                      Edit Change Request
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {showScrollBottom && <ScrollToBottomButton listRef={logRef} />}
        </div>
      )}
      {replying && <p className="brief-working small-text">{aiName(job?.ai ?? 'claude')} is replying…</p>}
      {job?.state === 'failed' && <p className="error small-text">{aiName(job.ai)}: {job.error}</p>}
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addPics([...e.dataTransfer.files]); }}>
        <textarea
          ref={boxRef}
          rows={2}
          value={draft}
          maxLength={4000}
          disabled={replying}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (!isChatSendShortcut(e, e.nativeEvent.isComposing)) return;
            e.preventDefault();
            if (!e.repeat) defaultSendRef.current?.click();
          }}
          onPaste={(e) => {
            const files = filesFromClipboard(e.clipboardData);
            if (!files.length) return; // ordinary text
            e.preventDefault();
            addPics(files);
          }}
          placeholder={waitingAi ? `${aiName(waitingAi)} is working…` : 'Chat about this thumbnail, or describe changes for a new round. Paste or drop any image here.'}
        />
        {pics.length > 0 && (
          <div className="ref-list">
            {pics.map((p, i) => (
              <div key={i} className="ref-item">
                <img src={p.kind === 'pasted' ? p.preview : thumbUrl('projects', p.path, 240)} alt="Image to send" />
                <button className="small" title="Remove this image" onClick={() => setPics(pics.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="chat-send-buttons">
        {AI_OPTIONS.map((opt) => {
          const isDefault = opt.id === defaultAi;
          return (
            <button
              key={opt.id}
              type="button"
              ref={isDefault ? defaultSendRef : undefined}
              className={`small ai-send-btn ai-send-btn--${opt.id}${isDefault ? ' chat-default-send' : ''}`}
              disabled={replying || (!draft.trim() && !pics.length)}
              aria-keyshortcuts={isDefault ? 'Enter' : undefined}
              title={isDefault ? 'Press Enter to Send' : undefined}
              onClick={() => { setPickedAi(opt.id); send(opt.id); }}
            >
              Ask {opt.name}
            </button>
          );
        })}
      </div>
      <div className="draft-round-actions">
        <button className="small" type="button" disabled={replying} onClick={insertFeedback} title="Inserts a feedback prompt you can edit before sending">
          Ask for Feedback
        </button>
        {generateAis.includes('codex') && <button className="small ai-send-btn ai-send-btn--codex" type="button" disabled={!canSubmitRound} onClick={() => triggerGenerate('codex')} title={changeHint}>
          Generate With ChatGPT
        </button>}
        {generateAis.includes('gemini') && <button className="small ai-send-btn ai-send-btn--gemini" type="button" disabled={!canSubmitRound} onClick={() => triggerGenerate('gemini')} title={changeHint}>
          Generate With Gemini
        </button>}
      </div>
      {error && <p className="error small-text" role="alert">{error}</p>}
    </div>
  );
}

/** A button that shows or hides a text file from the drafts, as formatted text (headings, bold, lists). */
export function TextToggle({ label, path, inline, root = 'projects' }: { label: string; path: string; inline?: boolean; root?: RootId }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={inline ? 'draft-text draft-text--inline' : 'draft-text'}>
      <button className="small" onClick={() => setOpen(!open)}>
        {open ? `Hide ${label}` : `Show ${label}`}
      </button>
      {open && <FileText path={path} root={root} />}
    </div>
  );
}

/** A text file from the drafts shown as formatted text (headings, bold, lists). */
export function FileText({ path, root = 'projects' }: { path: string; root?: RootId }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setText(null); setError(null);
    getText(root, path).then((t) => { if (active) setText(t.replace(/^﻿/, '')); }, (e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [root, path]);
  return error ? <p className="error">{error}</p> : text === null ? <p className="muted small-text">Loading…</p> : <div className="markdown draft-md"><Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown></div>;
}
