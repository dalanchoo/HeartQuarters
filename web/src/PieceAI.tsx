import { useEffect, useRef, useState } from 'react';
import { getJson, postJson, type AiId, type ClaudeRun } from './api';

/** From the engine: whether the button says Generate or Regenerate, and whether it can be used. */
interface PieceState {
  generated: boolean;
  canGenerate: boolean;
  reason?: string;
}
import { AI_OPTIONS, AiSelect, aiName, useAiFor } from './AiChoice';
import { useAi } from './AiPicker';
import { ClaudeChat } from './ClaudeChat';
import { NoteComposer, type SendTarget } from './NoteComposer';
import { EditLists } from './EditLists';

const NO_CAPCUT = "Gemini can't build CapCut projects. Choose Claude or ChatGPT.";

/** The grey text after "AI Chat": who the conversation is with and how long it is, or that it's working. */
export function chatSummary(run: Pick<ClaudeRun, 'ai' | 'messages'> | null, busy: boolean): string {
  if (!run) return busy ? 'starting…' : 'no conversation yet';
  const said = run.messages.filter((m) => m.from !== 'app').length;
  return `${aiName(run.ai ?? 'claude')} · ${said} ${said === 1 ? 'message' : 'messages'}${busy ? ' · working…' : ''}`;
}

/**
 * The Send to … buttons under a piece's conversation, like the Chat page's. `withAi`: the AI the conversation is
 * with, or null before there is one (then the AI chosen above, `chosen`, is outlined). Another AI's button hands the
 * conversation over to it, for example when one has run out of credits. Gemini can't change a CapCut project.
 */
export function pieceSendTargets(withAi: AiId | null, chosen: AiId, installed: (id: AiId) => boolean): SendTarget[] {
  const current = withAi ?? chosen;
  return AI_OPTIONS.map(({ id, name }) => ({
    id,
    name,
    disabled: !installed(id) ? `${name} is not installed` : id === 'gemini' ? NO_CAPCUT : undefined,
    title:
      withAi && id !== withAi
        ? `${name} takes over from ${aiName(withAi)}. It will only know what's written in this conversation and in the files.`
        : undefined,
    isDefault: id === current,
  }));
}

// The AI box at the top of every card on a video's page, the same for the longform and each short: the piece's
// conversation, Generate / Regenerate and "Write YouTube Metadata". Changes to a piece are notes in the conversation. A standalone short has no longform, so no AI jobs yet.
export function PieceAI({
  video,
  piece,
  draft,
  canEdit,
  onFinished,
}: {
  /** The video's id, or undefined for a standalone short. */
  video?: string;
  /** "Longform", or the short's folder name. */
  piece: string;
  /** Its CapCut project. */
  draft: string;
  /** True for a longform, false for a short. */
  canEdit: boolean;
  /** Called when the AI finishes a turn, so the card can show what it wrote. */
  onFinished: () => void;
}) {
  const [run, setRun] = useState<ClaudeRun | null>(null);
  const [state, setState] = useState<PieceState | null>(null);
  const [starting, setStarting] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One choice for every card's AI box: Generate, Regenerate and notes all go to it.
  const [ai, setAi] = useAiFor('piece');
  const { overview } = useAi();
  const name = aiName(ai);
  const query = video ? `video=${encodeURIComponent(video)}&piece=${encodeURIComponent(piece)}` : '';
  const wasBusy = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const fail = (e: Error) => setError(e.message);
  const refresh = () => {
    getJson<PieceState>(`/api/piece-ai/state?${query}`).then(setState, fail);
    return getJson<ClaudeRun | null>(`/api/piece-ai?${query}`).then((r) => {
      setRun(r);
      setLoaded(true);
    }, fail);
  };

  useEffect(() => {
    if (query) refresh();
  }, [query]);

  const busy = run?.status === 'running' || starting;
  // Bumped when the AI finishes a turn, so the B-roll and music lists reload (it may have rewritten them).
  const [listsVersion, setListsVersion] = useState(0);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      onFinished();
      setListsVersion((v) => v + 1);
    }
    wasBusy.current = busy;
    if (!busy) return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [busy, query]);

  if (!video) {
    return (
      <div className="card piece-ai">
        <h4>AI</h4>
        <p className="muted small-text">AI jobs need a longform to work from, so they aren't available for standalone shorts yet.</p>
      </div>
    );
  }
  if (!loaded) return null;

  const act = (url: string, data: object = {}) => {
    setError(null);
    postJson<ClaudeRun>(url, { video, piece, ai, ...data }).then(setRun, fail);
  };

  const generate = () => {
    const regenerate = !!state?.generated;
    const what = canEdit ? 'this longform' : 'this short';
    if (
      regenerate &&
      !window.confirm(
        `Are you sure you want to regenerate ${what}?\n\nThe CapCut project "${draft}" goes to the HeartQuarters Trash folder, ` +
          `and ${name} starts again from scratch. Everything you changed in CapCut is lost from the new project.`,
      )
    )
      return;
    setError(null);
    setStarting(true);
    postJson<ClaudeRun>('/api/piece-ai/generate', { video, piece, regenerate, ai })
      .then(setRun, fail)
      .finally(() => {
        setStarting(false);
        refresh();
      });
  };
  const noCapCut = ai === 'gemini' ? NO_CAPCUT : '';
  // Like the Chat page: a Send to … button per AI. Sending to another AI hands the conversation over to it (handy
  // when one runs out of credits), and makes it the AI chosen above.
  const sendTo = pieceSendTargets(run ? (run.ai ?? 'claude') : null, ai, (id) => overview?.options.find((o) => o.id === id)?.available !== false);
  const sendNote = (text: string, files: string[], to: AiId = ai) => {
    setAi(to);
    act('/api/piece-ai/note', { text, files, ai: to });
  };
  const generateTitle = !state?.canGenerate
    ? state?.reason
    : noCapCut
      ? noCapCut
    : state.generated
      ? `Throws this CapCut project away (to the trash) and makes it again from scratch. Asks first.`
      : 'Makes the CapCut project and the first cut from the takes';

  return (
    <div className="card piece-ai" ref={box}>
      <h4>AI · CapCut project "{draft}"</h4>
      <details className="yt-section" open>
      <summary>
        AI Chat <span className="muted small-text">· {chatSummary(run, busy)}</span>
      </summary>
      <div className="piece-ai-buttons">
        <AiSelect value={ai} onChange={setAi} title="Which AI Generate, Regenerate and your notes go to" label="AI" />
        <button className="main-action" disabled={busy || !state?.canGenerate || !!noCapCut} title={generateTitle} onClick={generate}>
          {starting ? 'Starting…' : state?.generated ? 'Regenerate' : 'Generate'}
        </button>
        {run && !busy && (
          <button
            className="small piece-ai-clear"
            onClick={() => {
              setError(null);
              postJson('/api/piece-ai/clear', { video, piece }).then(() => setRun(null), fail);
            }}
          >
            Clear Conversation
          </button>
        )}
      </div>
      {run ? (
        <ClaudeChat
          run={run}
          ai={ai}
          placeholder="What to change, or what you changed yourself in CapCut"
          allowFiles
          sendTo={sendTo}
          onSend={sendNote}
          onStop={() => act('/api/piece-ai/stop')}
        />
      ) : (
        <NoteComposer
          rows={2}
          allowFiles
          placeholder={`Ask ${name} to change something in this ${canEdit ? 'longform' : 'short'}`}
          sendTo={sendTo}
          onSend={sendNote}
        />
      )}
      {state && !state.canGenerate && <p className="muted small-text">{state.reason}</p>}
      </details>
      {error && <p className="error">{error}</p>}
      {canEdit && <EditLists video={video} version={listsVersion} />}
    </div>
  );
}
