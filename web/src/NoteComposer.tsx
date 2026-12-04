import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { filesFromClipboard, formatSize, postFile, type AiId } from './api';
import type { UploadedChatFile } from '../../server/chat';

/** A "Send to …" button. `disabled` is the reason it can't be used; `isDefault` outlines the one the conversation is with. */
export interface SendTarget {
  id: AiId;
  name: string;
  disabled?: string;
  title?: string;
  isDefault?: boolean;
}

interface Pending {
  id: string;
  file: File;
  previewUrl: string | null;
}

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

/** Saves one file in the Chat files folder (the same place the Chat page keeps its attachments). */
async function uploadFile(file: File): Promise<string> {
  const res = await postFile<UploadedChatFile>(`/api/chat/upload?name=${encodeURIComponent(file.name || 'Pasted File')}`, file);
  return res.name;
}

// The box John types a note to an AI in. With `allowFiles`, he can also paste (Ctrl+V) or drop screenshots and
// other files into it; they're uploaded when he clicks Send, and the AI is given them to open.
export function NoteComposer({
  placeholder,
  disabled,
  rows = 3,
  allowFiles,
  onSend,
  extraButtons,
  sendTo,
}: {
  placeholder: string;
  disabled?: boolean;
  rows?: number;
  allowFiles?: boolean;
  /** `files` are the uploaded files' names, for the server to find. `ai` is the Send to … button clicked (with `sendTo`). */
  onSend: (text: string, files: string[], ai?: AiId) => void;
  extraButtons?: React.ReactNode;
  /** One "Send to …" button per AI instead of a plain Send, like the Chat page. */
  sendTo?: SendTarget[];
}) {
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  // Frees the image previews when the box goes away.
  useEffect(() => () => pendingRef.current.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl)), []);

  const stage = (files: File[]) => {
    if (!files.length) return;
    setError(null);
    const added = files.map((file, idx) => {
      const named = file.name ? file : new File([file], `Pasted Image ${Date.now()}-${idx + 1}.png`, { type: file.type || 'image/png' });
      const isImage = named.type.startsWith('image/') || IMAGE_RE.test(named.name);
      return {
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2)}`,
        file: named,
        previewUrl: isImage ? URL.createObjectURL(named) : null,
      };
    });
    setPending((prev) => [...prev, ...added]);
  };

  const remove = (id: string) =>
    setPending((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!allowFiles) return;
    const files = filesFromClipboard(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    if (!disabled) stage(files);
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!allowFiles || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setDragging(true);
  };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!allowFiles) return;
    e.preventDefault();
    setDragging(false);
    if (!disabled) stage(Array.from(e.dataTransfer.files));
  };

  const send = async (ai?: AiId) => {
    setError(null);
    setUploading(true);
    try {
      const names: string[] = [];
      for (const p of pending) names.push(await uploadFile(p.file));
      onSend(note, names, ai);
      pending.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
      setPending([]);
      setNote('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const busy = disabled || uploading;
  return (
    <div className={`claude-reply${sendTo ? ' claude-reply--multi' : ''}${dragging ? ' note-dragging' : ''}`} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {pending.length > 0 && (
        <div className="chat-pending-files">
          {pending.map((p) => (
            <div key={p.id} className="chat-pending-chip">
              {p.previewUrl && <img src={p.previewUrl} alt={p.file.name} className="chat-file-thumb" />}
              <span>{p.file.name}</span>
              <span className="muted small-text">({formatSize(p.file.size)})</span>
              <button type="button" className="small" disabled={busy} aria-label={`Remove ${p.file.name}`} onClick={() => remove(p.id)}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <textarea
        rows={rows}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onPaste={onPaste}
        placeholder={allowFiles && !disabled ? `${placeholder} (paste or drop screenshots and files here)` : placeholder}
        disabled={disabled}
      />
      <div className={sendTo ? 'chat-send-buttons' : 'claude-buttons'}>
        {sendTo ? (
          sendTo.map((t) => (
            <button
              key={t.id}
              className={`ai-send-btn ai-send-btn--${t.id}${t.isDefault ? ' chat-default-send' : ''}`}
              disabled={busy || !!t.disabled || (!note.trim() && !pending.length)}
              title={t.disabled || t.title}
              onClick={() => void send(t.id)}
            >
              {uploading ? 'Uploading…' : `Send to ${t.name}`}
            </button>
          ))
        ) : (
          <button disabled={busy || (!note.trim() && !pending.length)} onClick={() => void send()}>
            {uploading ? 'Uploading…' : 'Send'}
          </button>
        )}
        {extraButtons}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
