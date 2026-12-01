import { useEffect, useRef } from 'react';
import type { AiId, ClaudeRun } from './api';
import { aiName } from './AiChoice';
import { NoteComposer, type SendTarget } from './NoteComposer';

// One conversation with an AI: what's been said, what it's doing, and a box to answer in.
// Used by "Edit with Claude", the list of shorts, and each short.
export function ClaudeChat({
  run,
  ai,
  placeholder,
  onSend,
  onStop,
  allowFiles,
  sendTo,
}: {
  run: ClaudeRun;
  /** The AI chosen next to the button: the next note goes to it. */
  ai: AiId;
  placeholder: string;
  /** `files`: names of pasted or dropped files, uploaded to the Chat files folder (only with `allowFiles`). */
  onSend: (text: string, files: string[], ai?: AiId) => void;
  onStop: () => void;
  /** Lets John paste or drop screenshots and files into the box. */
  allowFiles?: boolean;
  /** A "Send to …" button per AI, so John can switch AI with the note itself (like the Chat page). */
  sendTo?: SendTarget[];
}) {
  const who = aiName(run.ai ?? 'claude');
  const switching = ai !== (run.ai ?? 'claude');
  const listRef = useRef<HTMLDivElement>(null);

  // Scrolls the conversation only, never the page around it.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [run.messages.length]);

  const busy = run.status === 'running';
  return (
    <>
      <div className="claude-messages" ref={listRef}>
        {run.messages.map((m, i) => (
          <div key={i} className={`claude-msg ${m.from}`}>
            {m.text}
          </div>
        ))}
      </div>
      {busy && <p className="muted small-text">{who} is working… {run.activity}</p>}
      {!busy && switching && !sendTo && (
        <p className="muted small-text">
          Your next note goes to {aiName(ai)}, which takes over from {who}. It will only know what's written in
          this conversation and in the files.
        </p>
      )}
      {run.status === 'failed' && run.error && <p className="error">{run.error}</p>}
      <NoteComposer
        placeholder={busy ? `${who} is working…` : placeholder}
        disabled={busy}
        allowFiles={allowFiles}
        onSend={onSend}
        sendTo={sendTo}
        extraButtons={busy && <button onClick={onStop}>Stop</button>}
      />
    </>
  );
}
