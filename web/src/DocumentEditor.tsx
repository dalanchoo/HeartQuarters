import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useUnsavedWarning } from './unsavedEdits';
import DOMPurify from 'dompurify';
import { getJson, postJson } from './api';
import { AiWritingChecker } from './AiWritingChecker';
import { CopyButton } from './PackagingDoc';
import type { DocumentFile } from '../../server/script';
import { documentLinkUrl } from '../../server/document-link';
import { imageHtml, type EditorImage } from './insertImage';
import { openScriptWindow } from './scriptWindow';
import { PopInIcon, PopOutIcon } from './PopoutIcons';
import { defaultScriptFormatting, readScriptFormatting } from './scriptFormatting';
import { fieldKey } from './fieldSuggestions';
import { ScriptSuggestions } from './ScriptSuggestions';

const SCRIPT_COLORS = [
  ['Black', '#000000'], ['Charcoal', '#374151'], ['Gray', '#6b7280'], ['Silver', '#9ca3af'], ['Light Gray', '#e5e7eb'], ['White', '#ffffff'],
  ['Red', '#b91c1c'], ['Orange', '#c2410c'], ['Yellow', '#ca8a04'], ['Green', '#166534'], ['Blue', '#1d4ed8'], ['Purple', '#7e22ce'],
  ['Light Red', '#fecaca'], ['Light Orange', '#fed7aa'], ['Light Yellow', '#fef08a'], ['Light Green', '#bbf7d0'], ['Light Blue', '#bfdbfe'], ['Light Purple', '#e9d5ff'],
];

export function DocumentEditor({ label, reviewLabel, windowTitle, endpoint, idField, documentId, initiallyOpen = false, onSaved, onDirtyChange, images, children }: {
  label: 'Script' | 'Draft';
  reviewLabel: string;
  windowTitle: string;
  endpoint: string;
  idField: 'piece' | 'path';
  documentId: string;
  initiallyOpen?: boolean;
  /** Shown at the bottom of the section, inside it (e.g. a draft's Select in Explorer button). */
  children?: ReactNode;
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Pictures that can be inserted (an Image button appears when this is given, even if it is empty). */
  images?: EditorImage[];
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [file, setFile] = useState<DocumentFile | null>(null);
  const [html, setHtml] = useState('');
  const [plain, setPlain] = useState('');
  const [{ blockTag, active }, setFormatting] = useState(defaultScriptFormatting);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');
  const [lockedByOther, setLockedByOther] = useState(false);
  const [openAttempt, setOpenAttempt] = useState(0);
  const [linkEdit, setLinkEdit] = useState<{ range: Range; original: string | null; url: string; text: string } | null>(null);
  const [linkError, setLinkError] = useState('');
  const [pickImage, setPickImage] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState('');
  const linkFieldId = useId();
  const editorRef = useRef<HTMLDivElement>(null);
  const colorsId = useId();
  const colorsRef = useRef<HTMLDivElement>(null);
  const initialHtml = useRef('');
  const attachEditor = useCallback((editor: HTMLDivElement | null) => {
    editorRef.current = editor;
    if (editor) editor.innerHTML = initialHtml.current;
  }, []);
  const inlineRef = useRef<HTMLDivElement>(null);
  const windowButton = useRef<HTMLButtonElement>(null);
  // Keep the portal target the same when moving the editor between windows.
  const [editorHost] = useState(() => document.createElement('div'));
  const [popup, setPopup] = useState<ReturnType<typeof openScriptWindow>>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);

  useLayoutEffect(() => {
    inlineRef.current?.append(editorHost);
  }, [editorHost]);

  useEffect(() => () => popup?.dispose(), [popup]);

  const popOut = () => {
    const next = openScriptWindow(editorHost, windowTitle, () => {
      setPopup(null);
      requestAnimationFrame(() => windowButton.current?.focus());
    });
    setPopupBlocked(!next);
    setPopup(next);
  };

  const loadIntoEditor = (rawHtml: string, rawText: string) => {
    const clean = DOMPurify.sanitize(rawHtml);
    setHtml(clean);
    setPlain(rawText);
    if (editorRef.current) editorRef.current.innerHTML = clean;
  };

  const editing = open || file !== null;
  useEffect(() => {
    if (!editing) return;
    let active = true;
    let release!: () => void;
    const released = new Promise<void>(resolve => { release = resolve; });
    setLockedByOther(false);
    setError('');

    const load = async () => {
      const res = await getJson<DocumentFile>(`${endpoint}?${idField}=${encodeURIComponent(documentId)}`);
      if (!active) return;
      const clean = DOMPurify.sanitize(res.html);
      initialHtml.current = clean;
      setFile({ ...res, html: clean });
      setHtml(clean);
      setPlain(res.text);
    };
    const showError = (e: unknown) => { if (active) setError(e instanceof Error ? e.message : String(e)); };
    if (navigator.locks) {
      const key = `heartquarters-${label.toLowerCase()}:${documentId.toLowerCase()}`;
      void navigator.locks.request(key, { ifAvailable: true }, async lock => {
        if (!active) return;
        if (!lock) {
          setLockedByOther(true);
          return;
        }
        void load().catch(showError);
        await released;
      }).catch(showError);
    } else {
      // The engine still checks the saved revision when Web Locks are unavailable.
      void load().catch(showError);
    }
    return () => {
      active = false;
      release();
    };
  }, [editing, endpoint, idField, documentId, label, openAttempt]);

  const updateFormatting = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const next = readScriptFormatting(editor);
    setFormatting(current => current.blockTag === next.blockTag && current.active.join() === next.active.join() ? current : next);
  }, []);

  const hasFile = file !== null;
  useEffect(() => {
    const page = editorRef.current?.ownerDocument;
    if (!page) return;
    // The editor changes documents when it pops out or back in.
    updateFormatting();
    page.addEventListener('selectionchange', updateFormatting);
    return () => page.removeEventListener('selectionchange', updateFormatting);
  }, [hasFile, popup, updateFormatting]);

  const syncFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    setHtml(DOMPurify.sanitize(el.innerHTML));
    setPlain(el.innerText);
    updateFormatting();
  };

  const runCmd = (command: string, value?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    el.ownerDocument.execCommand(command, false, value);
    syncFromDom();
  };

  const dirty = file !== null && html !== file.html;
  const suggestionKey = fieldKey(`${label.toLowerCase()}:${documentId}`, reviewLabel);
  useUnsavedWarning(dirty);
  useEffect(() => {
    if (!dirty || !onDirtyChange) return;
    onDirtyChange(true);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const save = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setSavedNotice(false);
    try {
      const currentHtml = editorRef.current ? DOMPurify.sanitize(editorRef.current.innerHTML) : html;
      const updated = await postJson<DocumentFile>(endpoint, { [idField]: documentId, html: currentHtml, revision: file.revision });
      const clean = DOMPurify.sanitize(updated.html);
      setFile({ ...updated, html: clean });
      if (currentHtml === DOMPurify.sanitize(editorRef.current?.innerHTML ?? currentHtml)) {
        setHtml(clean);
        setPlain(updated.text);
      }
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const insertImage = (image: EditorImage) => {
    setImageBusy(true);
    setImageError('');
    imageHtml(image).then(
      (html) => { runCmd('insertHTML', html); setPickImage(false); },
      (e: Error) => setImageError(e.message),
    ).finally(() => setImageBusy(false));
  };

  const editLink = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const page = editor.ownerDocument;
    const selection = page.getSelection();
    const range = selection?.rangeCount && editor.contains(selection.getRangeAt(0).commonAncestorContainer)
      ? selection.getRangeAt(0).cloneRange()
      : page.createRange();
    if (!editor.contains(range.commonAncestorContainer)) {
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    const start = range.startContainer;
    const anchor = (start.nodeType === Node.ELEMENT_NODE ? start as Element : start.parentElement)?.closest('a[href]');
    const original = anchor && editor.contains(anchor) && anchor.contains(range.endContainer) ? anchor.getAttribute('href') : null;
    if (original && anchor) range.selectNodeContents(anchor);
    setLinkError('');
    setLinkEdit({ range, original, url: original ?? '', text: '' });
  };

  const applyLink = (action: 'save' | 'remove' | 'cancel') => {
    const editor = editorRef.current;
    if (!editor || !linkEdit) return;
    const { range, text } = linkEdit;
    const url = action === 'save' ? documentLinkUrl(linkEdit.url) : null;
    if (action === 'save' && !url) {
      setLinkError('Enter a full web address (https:// or http://) or a mailto: link.');
      return;
    }
    const page = editor.ownerDocument;
    editor.focus();
    const selection = page.getSelection();
    if (editor.contains(range.commonAncestorContainer) && selection) {
      selection.removeAllRanges();
      selection.addRange(range);
      if (action === 'remove') runCmd('unlink');
      if (url && !range.collapsed) runCmd('createLink', url);
      else if (url) {
        const anchor = page.createElement('a');
        anchor.href = url;
        anchor.textContent = text.trim() || url;
        runCmd('insertHTML', anchor.outerHTML);
      }
    }
    setLinkEdit(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      editLink();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (dirty) void save();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      runCmd(e.shiftKey ? 'outdent' : 'indent');
    }
  };

  const paste = (event: ClipboardEvent<HTMLDivElement>) => {
    const formatted = event.clipboardData.getData('text/html');
    if (!formatted) return;
    event.preventDefault();
    const clean = DOMPurify.sanitize(formatted, { FORBID_TAGS: ['style'] });
    const page = event.currentTarget.ownerDocument;
    // Insert through the editor so the browser keeps the paste in its undo history.
    if (!clean || !page.execCommand('insertHTML', false, clean)) {
      page.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
    }
    syncFromDom();
  };

  const keepFocus = (e: React.MouseEvent) => e.preventDefault();
  const applyColor = (command: 'foreColor' | 'hiliteColor', color?: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    const value = color ?? (command === 'hiliteColor'
      ? 'transparent'
      : editor.ownerDocument.defaultView?.getComputedStyle(editor).color);
    colorsRef.current?.hidePopover();
    if (value) runCmd(command, value);
  };
  const windowAction = popup ? `Focus ${label} Window` : `Pop Out ${label}`;
  const popOutButton = (
    <button ref={windowButton} type="button" className="script-icon-button" aria-label={windowAction} title={windowAction} onClick={popup ? popup.focus : popOut}>
      <PopOutIcon />
    </button>
  );

  const editor = (
    <>
      {popup && (
        <header className="script-window-actions">
          <h1>{label}</h1>
          {dirty && <span className="unsaved-label">Unsaved Changes</span>}
        </header>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {lockedByOther && (
        <div className="script-window-actions">
          <span role="status">This {label.toLowerCase()} is already open for editing in another HeartQuarters tab.</span>
          <button type="button" className="small" onClick={() => setOpenAttempt(attempt => attempt + 1)}>Try Again</button>
        </div>
      )}
      {!file && !error && !lockedByOther && <p className="muted small-text">Loading {label.toLowerCase()}…</p>}
      {file && (
        <div className="script-editor">
          <div className="script-file muted small-text" role="status">
            {file.name}
            {!file.exists && ' (will be created on save)'}
            {busy ? ' · Saving…' : savedNotice && !dirty && ' · Saved ✓'}
          </div>
          <div className="script-toolbar-row">
            <div className="script-formatting">
              <div className="script-toolbar" role="toolbar" aria-label={`${label} Formatting`}>
                <button type="button" className="script-tool" disabled={!dirty || busy} onMouseDown={keepFocus} onClick={() => void save()} aria-label={`Save ${label}`} title={`Save ${label} (Ctrl+S)`}>
                  Save
                </button>
                <span className="script-divider" aria-hidden="true" />
                <button type="button" className="script-tool" onMouseDown={keepFocus} onClick={() => runCmd('undo')} title="Undo (Ctrl+Z)">
                  ↶
                </button>
                <button type="button" className="script-tool" onMouseDown={keepFocus} onClick={() => runCmd('redo')} title="Redo (Ctrl+Y)">
                  ↷
                </button>
                <span className="script-divider" aria-hidden="true" />
                <select
                  className="script-heading-select"
                  aria-label="Text Style"
                  value={blockTag}
                  onChange={(e) => runCmd('formatBlock', `<${e.target.value.toLowerCase()}>`)}
                >
                  <option value="P">Normal Text</option>
                  <option value="H1">Heading 1</option>
                  <option value="H2">Heading 2</option>
                  <option value="H3">Heading 3</option>
                  <option value="BLOCKQUOTE">Quote</option>
                </select>
                <span className="script-divider" aria-hidden="true" />
                <button type="button" className="script-tool" aria-pressed={active.includes('bold')} aria-label="Bold" onMouseDown={keepFocus} onClick={() => runCmd('bold')} title="Bold (Ctrl+B)">
                  <strong>B</strong>
                </button>
                <button type="button" className="script-tool" aria-pressed={active.includes('italic')} aria-label="Italic" onMouseDown={keepFocus} onClick={() => runCmd('italic')} title="Italic (Ctrl+I)">
                  <em>I</em>
                </button>
                <button type="button" className="script-tool" aria-pressed={active.includes('underline')} aria-label="Underline" onMouseDown={keepFocus} onClick={() => runCmd('underline')} title="Underline (Ctrl+U)">
                  <u>U</u>
                </button>
                <button type="button" className="script-tool" aria-pressed={active.includes('strikeThrough')} aria-label="Strikethrough" onMouseDown={keepFocus} onClick={() => runCmd('strikeThrough')} title="Strikethrough">
                  <s>S</s>
                </button>
                <button type="button" className="script-tool" aria-expanded={!!linkEdit} onMouseDown={keepFocus} onClick={editLink} title="Link (Ctrl+K)">Link</button>
                {images && <button type="button" className="script-tool" aria-expanded={pickImage} onMouseDown={keepFocus} onClick={() => { setPickImage(!pickImage); setImageError(''); }} title="Insert Image">Image</button>}
                <button type="button" className="script-tool" popoverTarget={colorsId} onMouseDown={keepFocus}>Colors</button>
                <div id={colorsId} ref={colorsRef} className="script-colors" popover="auto">
                  {([
                    { label: 'Text Color', command: 'foreColor', reset: 'Default Color' },
                    { label: 'Background Color', command: 'hiliteColor', reset: 'No Background' },
                  ] as const).map(({ label, command, reset }) => (
                    <div key={command} role="group" aria-label={label}>
                      <div className="script-colors-label">{label}</div>
                      <div className="script-colors-grid">
                        {SCRIPT_COLORS.map(([name, color]) => (
                          <button key={color} type="button" className="script-color-swatch" aria-label={name} title={name}
                            style={{ backgroundColor: color }} onMouseDown={keepFocus} onClick={() => applyColor(command, color)} />
                        ))}
                      </div>
                      <button type="button" className="small" onMouseDown={keepFocus} onClick={() => applyColor(command)}>{reset}</button>
                    </div>
                  ))}
                </div>
                <span className="script-divider" aria-hidden="true" />
                <button type="button" className="script-tool" aria-pressed={active.includes('insertOrderedList')} aria-label="Numbered List" onMouseDown={keepFocus} onClick={() => runCmd('insertOrderedList')} title="Numbered List">
                  1.☰
                </button>
                <button type="button" className="script-tool" aria-pressed={active.includes('insertUnorderedList')} aria-label="Bulleted List" onMouseDown={keepFocus} onClick={() => runCmd('insertUnorderedList')} title="Bulleted List">
                  •☰
                </button>
                <button type="button" className="script-tool" onMouseDown={keepFocus} onClick={() => runCmd('outdent')} title="Indent Less (Shift+Tab)">
                  ⇤
                </button>
                <button type="button" className="script-tool" onMouseDown={keepFocus} onClick={() => runCmd('indent')} title="Indent More (Tab)">
                  ⇥
                </button>
                <button
                  type="button"
                  className="script-tool"
                  aria-pressed={blockTag === 'BLOCKQUOTE'}
                  aria-label="Quote"
                  onMouseDown={keepFocus}
                  onClick={() => runCmd('formatBlock', blockTag === 'BLOCKQUOTE' ? '<p>' : '<blockquote>')}
                  title="Quote"
                >
                  ❝
                </button>
                <span className="script-divider" aria-hidden="true" />
                <button type="button" className="script-tool" onMouseDown={keepFocus} onClick={() => runCmd('removeFormat')} title="Clear Formatting">
                  Tₓ
                </button>
              </div>
            </div>
            <div className="script-actions">
              {dirty && (
                <button type="button" className="small" disabled={busy} onClick={() => loadIntoEditor(file.html, file.text)}>
                  Discard Changes
                </button>
              )}
              {plain.trim() && <CopyButton text={plain} html={html} label={`Copy ${label}`} />}
              {popup ? (
                <button type="button" className="script-icon-button" aria-label={`Pop In ${label}`} title={`Pop In ${label}`} onClick={popup.close}>
                  <PopInIcon />
                </button>
              ) : popOutButton}
            </div>
          </div>
          {popupBlocked && <p className="error" role="alert">Allow pop-ups for HeartQuarters and try again.</p>}
          {linkEdit && (
            <form className="script-link-form" onSubmit={(e) => { e.preventDefault(); applyLink('save'); }} onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); applyLink('cancel'); }
            }}>
              {linkEdit.range.collapsed && <label>Link Text (Optional)
                <input value={linkEdit.text} onChange={(e) => setLinkEdit({ ...linkEdit, text: e.target.value })} />
              </label>}
              <label htmlFor={linkFieldId}>Link Address
                <input id={linkFieldId} value={linkEdit.url} autoFocus onChange={(e) => setLinkEdit({ ...linkEdit, url: e.target.value })}
                  placeholder="https://example.com" />
              </label>
              <button type="submit" className="small">{linkEdit.original ? 'Update Link' : 'Insert Link'}</button>
              {linkEdit.original && <button type="button" className="small" onClick={() => applyLink('remove')}>Remove Link</button>}
              {linkEdit.original && documentLinkUrl(linkEdit.original) && (
                <a href={documentLinkUrl(linkEdit.original)!} target="_blank" rel="noreferrer">Open Link</a>
              )}
              <button type="button" className="small" onClick={() => applyLink('cancel')}>Cancel</button>
              {linkError && <p className="error" role="alert">{linkError}</p>}
            </form>
          )}

          {pickImage && images && (
            <div className="script-image-form">
              {images.length === 0 && <p className="muted">No pictures in this writing yet. Save a still from Related Video Assets, or put a picture in the writing's folder.</p>}
              <div className="script-image-grid">
                {images.map((image) => (
                  <button key={image.src} type="button" className="script-image-choice" disabled={imageBusy} onMouseDown={keepFocus} onClick={() => insertImage(image)} title={`Insert ${image.name}`}>
                    <img src={image.thumb} alt={image.name} loading="lazy" />
                    <span>{image.name.replace(/^.*\//, '')}</span>
                  </button>
                ))}
              </div>
              {imageBusy && <p className="muted">Preparing the picture…</p>}
              {imageError && <p className="error" role="alert">{imageError}</p>}
              <button type="button" className="small" onMouseDown={keepFocus} onClick={() => setPickImage(false)}>Cancel</button>
            </div>
          )}

          {/* Cleaned with DOMPurify before display. */}
          <ScriptSuggestions editorRef={editorRef} suggestionKey={suggestionKey} version={popup ? `${html}\u0000window` : html} onChanged={syncFromDom}>
          <div
            ref={attachEditor}
            className="script-rich-editor"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={`${label} Editor`}
            data-placeholder={`Write your ${label.toLowerCase()} here…`}
            onInput={syncFromDom}
            onPaste={paste}
            onKeyUp={updateFormatting}
            onKeyDown={onKeyDown}
          />
          </ScriptSuggestions>
          <AiWritingChecker text={plain} label={reviewLabel} suggestionKey={suggestionKey} marksInEditor />
        </div>
      )}
    </>
  );

  return (
    <details className={`yt-section${dirty ? ' unsaved' : ''}`} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{label}{dirty && <span className="unsaved-label">Unsaved Changes</span>}</summary>
      {popup && <div className="script-toolbar-row"><div className="script-actions">{popOutButton}</div></div>}
      <div ref={inlineRef} />
      {createPortal(editor, editorHost)}
      {children}
    </details>
  );
}
