import { useEffect, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getJson } from './api';
import type { EditList, EditLists as Lists } from '../../server/edit-lists';

/** "3 shots · updated 30 Nov", or "none yet". */
export function listSummary(list: EditList | null, one: string, many: string): string {
  if (!list) return 'none yet';
  const when = new Date(list.changed);
  const date = Number.isNaN(when.getTime()) ? '' : ` · updated ${when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  return `${list.count} ${list.count === 1 ? one : many}${date}`;
}

/** Free stock B-roll, for shots that don't need to be John's own (John, 2026-11-30). */
export const FREE_BROLL: { name: string; url: string; what: string }[] = [
  { name: 'Pexels', url: 'https://www.pexels.com/videos/', what: 'videos and photos' },
  { name: 'Pixabay', url: 'https://pixabay.com/videos/', what: 'videos and photos' },
  { name: 'Mixkit', url: 'https://mixkit.co/free-stock-video/', what: 'videos' },
  { name: 'Coverr', url: 'https://coverr.co/', what: 'videos' },
  { name: 'Unsplash', url: 'https://unsplash.com/', what: 'photos' },
];

function FreeSources() {
  return (
    <div className="free-sources">
      <p className="small-text">
        <strong>Free B-Roll Sources:</strong>{' '}
        {FREE_BROLL.map((s, i) => (
          <span key={s.name}>
            {i > 0 && ' · '}
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.name} ↗
            </a>{' '}
            <span className="muted">({s.what})</span>
          </span>
        ))}
      </p>
      <p className="muted small-text">All free to use in videos; check the licence on each clip's page before downloading.</p>
    </div>
  );
}

function ListSection({ title, list, one, many, empty, children }: { title: string; list: EditList | null; one: string; many: string; empty: string; children?: ReactNode }) {
  return (
    <details className="yt-section">
      <summary>
        {title} <span className="muted small-text">· {listSummary(list, one, many)}</span>
      </summary>
      {list ? (
        <>
          <div className="markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{list.text}</ReactMarkdown>
          </div>
          <p className="muted small-text">From Longform\AI\{list.file}</p>
        </>
      ) : (
        <p className="muted small-text">{empty}</p>
      )}
      {children}
    </details>
  );
}

// What the longform-edit skill suggests John adds to the video: the B-roll still missing and the music to make in
// Suno. The AI writes both while editing (Longform\AI\broll.md and the music brief); `version` changes when it finishes
// a turn, so the lists reload.
export function EditLists({ video, version }: { video: string; version: number }) {
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getJson<Lists>(`/api/piece-ai/edit-lists?video=${encodeURIComponent(video)}`).then(
      (l) => {
        setLists(l);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [video, version]);
  if (error) return <p className="error">{error}</p>;
  if (!lists) return null;
  return (
    <div className="edit-lists">
      <ListSection
        title="B-Roll to Add"
        list={lists.broll}
        one="shot"
        many="shots"
        empty="The AI writes this list after the first cut: the shots that would help, with the line, what to show, how long, and where to save each one."
      >
        <FreeSources />
      </ListSection>
      <ListSection
        title="Music to Make"
        list={lists.music}
        one="track"
        many="tracks"
        empty="The AI writes a Suno brief while editing: one track per part, with every field to set."
      />
    </div>
  );
}
