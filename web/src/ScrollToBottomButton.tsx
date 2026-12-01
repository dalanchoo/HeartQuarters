import type { RefObject } from 'react';

/** Round floating arrow button that smoothly scrolls a message list to the bottom. */
export function ScrollToBottomButton({ listRef }: { listRef: RefObject<HTMLElement | null> }) {
  return (
    <button
      type="button"
      className="chat-scroll-bottom"
      aria-label="Scroll to Bottom"
      title="Scroll to Bottom"
      onClick={() => {
        const el = listRef.current;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 3v10M4 9l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
