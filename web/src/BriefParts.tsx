import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AiId } from '../../server/ai';
import { filesFromClipboard, type BriefJob } from './api';
import { AI_OPTIONS, AiSelect } from './AiChoice';

// The small parts a brief is made of, shared by a video's Write Brief (DraftsSection.tsx) and a writing's (WritingBrief.tsx):
// the thumbnail words, each AI's progress words, the boxes for John's notes and pasted screenshots, and the choice of who
// writes, reviews and picks.

/** An image pasted or dropped into a box: its data (base64) and a preview address. */
export type Pasted = { data: string; preview: string };

/** The thumbnail's words in capitals, with the accent word in the accent colour. */
export function ThumbnailWords({ text, accent }: { text: string; accent: string }) {
  const at = accent ? text.toUpperCase().indexOf(accent.toUpperCase()) : -1;
  if (at < 0) return <>{text.toUpperCase()}</>;
  return (
    <>
      {text.slice(0, at).toUpperCase()}
      <span className="accent-word">{text.slice(at, at + accent.length).toUpperCase()}</span>
      {text.slice(at + accent.length).toUpperCase()}
    </>
  );
}

export const STATE_WORDS: Record<BriefJob['steps'][number]['state'], string> = {
  waiting: 'waiting',
  working: 'working…',
  done: 'done',
  failed: 'failed',
  skipped: 'skipped',
};

/** Revokes blob: preview URLs when items are removed or the component unmounts. */
export function useRevokePreviews(urls: string[]) {
  const prevRef = useRef<string[]>([]);
  useEffect(() => {
    const current = new Set(urls);
    for (const url of prevRef.current) {
      if (!current.has(url)) URL.revokeObjectURL(url);
    }
    prevRef.current = urls;
  }, [urls]);
  useEffect(() => () => {
    for (const url of prevRef.current) URL.revokeObjectURL(url);
  }, []);
}

/** One of the brief's boxes: text, plus screenshots pasted or dropped into it, shown small with a ✕ each. */
export function BriefBox({ label, value, onText, images, onImages, placeholder }: { label: string; value: string; onText: (v: string) => void; images: Pasted[]; onImages: (i: Pasted[]) => void; placeholder: string }) {
  const [error, setError] = useState('');
  useRevokePreviews(images.map((img) => img.preview));
  const add = (files: File[]) => {
    if (!files.length) return;
    setError('');
    readImages(files).then((more) => {
      const ok = more.flatMap((m) => (m.kind === 'pasted' ? [{ data: m.data, preview: m.preview }] : []));
      if (!ok.length) setError('Only PNG, JPEG or WebP images can be pasted here.');
      onImages([...images, ...ok]);
    }, (e: Error) => setError(e.message));
  };
  return (
    <div className="brief-box" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}>
      <span>{label}</span>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onText(e.target.value)}
        onPaste={(e) => {
          const files = filesFromClipboard(e.clipboardData);
          if (!files.length) return; // ordinary text
          e.preventDefault();
          add(files);
        }}
        placeholder={`${placeholder}. You can paste or drop screenshots here too.`}
      />
      {images.length > 0 && (
        <div className="ref-list">
          {images.map((img, i) => (
            <div key={i} className="ref-item">
              <a href={img.preview} target="_blank" rel="noreferrer" title="Open full size">
                <img src={img.preview} alt={`${label}, image ${i + 1}`} />
              </a>
              <button className="small" title="Remove this image" onClick={() => onImages(images.filter((_, j) => j !== i))}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {error && <p className="error small-text">{error}</p>}
    </div>
  );
}

/** Who does the brief, as the page keeps it: three slots (the 2nd and 3rd can be empty) and the summary AI. */
export interface BriefSlots { slots: { ai: AiId | ''; vidiq: boolean }[]; picker: AiId }

export const DEFAULT_BRIEF_SLOTS: BriefSlots = {
  slots: [{ ai: 'claude', vidiq: true }, { ai: 'codex', vidiq: false }, { ai: 'gemini', vidiq: false }],
  picker: 'claude',
};

export const isBriefSlots = (v: unknown): v is BriefSlots => {
  const s = v as BriefSlots;
  const ai = (a: unknown) => a === 'claude' || a === 'codex' || a === 'gemini';
  return !!s && Array.isArray(s.slots) && s.slots.length === 3 && ai(s.slots[0]?.ai) && s.slots.every((x) => x && (x.ai === '' || ai(x.ai)) && typeof x.vidiq === 'boolean') && ai(s.picker);
};

/** The plan the engine wants: the chosen AIs in order, without the empty slots. */
export const briefPlan = (b: BriefSlots) => ({ steps: b.slots.filter((s) => s.ai).map((s) => ({ ai: s.ai as AiId, vidiq: s.vidiq })), picker: b.picker });

const SLOT_LABELS = ['1st (Writes)', '2nd (Reviews)', '3rd (Reviews)'];

/** Choose the AI for each step of the brief, whether it may use vidIQ, and who picks the top 3. */
export function BriefPlanPicker({ value, onChange, vidiq = true, picksWhat = 'pairs', actions }: { value: BriefSlots; onChange: (b: BriefSlots) => void; /** Whether an AI may research with vidIQ: a video's brief can; a writing's can't. */ vidiq?: boolean; picksWhat?: string; /** Up to four buttons to the right of Picks Top 3, in a grid of two across: the first row lines up with the dropdowns. A missing one leaves its place empty. */ actions?: ReactNode[] }) {
  const setSlot = (i: number, part: Partial<BriefSlots['slots'][number]>) =>
    onChange({ ...value, slots: value.slots.map((s, j) => (j === i ? { ...s, ...part, ...(part.ai === '' ? { vidiq: false } : {}) } : s)) });
  return (
    <div className="brief-plan">
      {value.slots.map((s, i) => (
        <div key={i} className="brief-plan-step">
          <span className="muted small-text">{SLOT_LABELS[i]}</span>
          <select className="ai-select" value={s.ai} onChange={(e) => setSlot(i, { ai: e.target.value as AiId | '' })}>
            {i > 0 && <option value="">None</option>}
            {AI_OPTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {vidiq && (
            <label className="small-text" title="Let this AI research with vidIQ (up to 4 calls, which cost vidIQ credits)">
              <input type="checkbox" checked={s.vidiq} disabled={!s.ai} onChange={(e) => setSlot(i, { vidiq: e.target.checked })} /> vidIQ
            </label>
          )}
        </div>
      ))}
      <div className="brief-plan-step">
        <span className="muted small-text">Picks Top 3</span>
        <AiSelect value={value.picker} onChange={(picker) => onChange({ ...value, picker })} title={`Which AI reads the brief and its reviews and picks the top 3 ${picksWhat}`} />
      </div>
      {actions && (
        <div className="brief-plan-step">
          <span className="muted small-text">&nbsp;</span>
          {/* An empty dropdown, hidden, gives the first row the dropdowns' height, so its buttons are centred on them. */}
          <div className="brief-plan-actions">
            <select className="ai-select" aria-hidden="true" tabIndex={-1} disabled />
            {actions.slice(0, 4).map((button, i) => button && <span key={i} style={{ gridArea: `${Math.floor(i / 2) + 1} / ${(i % 2) + 1}` }}>{button}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}

/** A reference image for a change request: pasted or dropped (sent as image data), or one of this video's drafts. */
export type Reference = { kind: 'pasted'; data: string; preview: string } | { kind: 'draft'; path: string; label: string };

/** Reads pasted or dropped image files as references. */
export function readImages(files: File[]): Promise<Reference[]> {
  return Promise.all(
    files
      .filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type))
      .map(
        (f) =>
          new Promise<Reference>((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Could not read the image.'));
            reader.onload = () => {
              const url = String(reader.result);
              resolve({ kind: 'pasted', data: url.split(',')[1] ?? '', preview: URL.createObjectURL(f) });
            };
            reader.readAsDataURL(f);
          }),
      ),
  );
}


/** The plan a writing starts with: the same three AIs, none with vidIQ (a writing has none). */
export const DEFAULT_WRITING_SLOTS: BriefSlots = {
  slots: [{ ai: 'claude', vidiq: false }, { ai: 'codex', vidiq: false }, { ai: 'gemini', vidiq: false }],
  picker: 'claude',
};
