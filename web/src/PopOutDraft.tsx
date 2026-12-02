import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PopInIcon, PopOutIcon } from './PopoutIcons';
import { openDraftWindow, type PopoutWindow } from './scriptWindow';

/**
 * One draft box (its name, a Pop Out button, and the content) that can move to a window of its own and back. The same
 * box a video's drafts and a Substack writing's thumbnail conversations use. While it is popped out, a note holds its place.
 */
export function PopOutDraft({ name, windowTitle, children }: { name: string; windowTitle: string; children: ReactNode }) {
  const [draftHost] = useState(() => document.createElement('div'));
  const inlineRef = useRef<HTMLDivElement>(null);
  const windowButton = useRef<HTMLButtonElement>(null);
  const [popup, setPopup] = useState<PopoutWindow | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  useLayoutEffect(() => {
    inlineRef.current?.append(draftHost);
  }, [draftHost]);
  useEffect(() => () => popup?.dispose(), [popup]);
  useEffect(() => {
    popup?.setTitle(windowTitle);
  }, [popup, windowTitle]);
  const popOut = () => {
    const next = openDraftWindow(draftHost, windowTitle, () => {
      setPopup(null);
      requestAnimationFrame(() => windowButton.current?.focus());
    });
    setPopupBlocked(!next);
    setPopup(next);
  };
  const content = (
    <div className="thumb-draft">
      <div className="draft-head">
        <h4>{name}</h4>
        {popup ? (
          <button type="button" className="script-icon-button" aria-label={`Pop In ${name}`} title={`Pop In ${name}`} onClick={popup.close}>
            <PopInIcon />
          </button>
        ) : (
          <button ref={windowButton} type="button" className="script-icon-button" aria-label={`Pop Out ${name}`} title={`Pop Out ${name}`} onClick={popOut}>
            <PopOutIcon />
          </button>
        )}
      </div>
      {popupBlocked && <p className="error small-text" role="alert">Allow pop-ups for HeartQuarters and try again.</p>}
      {children}
    </div>
  );
  return (
    <>
      {popup && (
        <div className="thumb-draft thumb-draft--popped">
          <div className="draft-head">
            <h4>{name}</h4>
            <div className="chat-popped-actions">
              <button ref={windowButton} type="button" className="script-icon-button" aria-label={`Focus ${name} Window`} title={`Focus ${name} Window`} onClick={popup.focus}>
                <PopOutIcon />
              </button>
              <button type="button" className="small" onClick={popup.close}>
                Pop In
              </button>
            </div>
          </div>
          <p className="muted small-text">{name} is open in a separate window.</p>
        </div>
      )}
      <div ref={inlineRef} hidden={!!popup} />
      {createPortal(content, draftHost)}
    </>
  );
}
