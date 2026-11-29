import { useEffect, useState, type Ref } from 'react';
import { getJson, postJson } from './api';
import type { RelatedProjects as ProjectLinks } from '../../server/related-projects';

export const RELATED_PROJECTS_CHANGED = 'hq-related-projects-changed';
export type RelatedProjectsChange = { projectId: string; count: number };
const ENDPOINT = '/api/related-projects';

export function RelatedProjects({ from, id, sectionRef, standalone }: {
  from: 'writing' | 'video';
  id: string;
  sectionRef?: Ref<HTMLDetailsElement>;
  standalone?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<ProjectLinks | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const target = from === 'writing' ? 'Video' : 'Writing';
  const title = from === 'writing' ? 'Related Videos' : 'Related Writing';
  const targetTab = from === 'writing' ? 'Videos' : 'Substack';

  useEffect(() => {
    if (!open) return;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      setLoadError('');
      getJson<ProjectLinks>(`${ENDPOINT}?from=${from}&id=${encodeURIComponent(id)}`).then(
        (result) => { if (current === request) setLinks(result); },
        (error: Error) => { if (current === request) setLoadError(error.message); },
      );
    };
    refresh();
    window.addEventListener(RELATED_PROJECTS_CHANGED, refresh);
    return () => { request++; window.removeEventListener(RELATED_PROJECTS_CHANGED, refresh); };
  }, [from, id, open]);

  async function change(otherId: string, linked: boolean) {
    if (busy) return;
    setBusy(true);
    setSaveError('');
    try {
      const [projectId, writingId] = from === 'writing' ? [otherId, id] : [id, otherId];
      const detail = await postJson<RelatedProjectsChange>(ENDPOINT, { projectId, writingId, linked });
      if (linked) setSelected('');
      window.dispatchEvent(new CustomEvent(RELATED_PROJECTS_CHANGED, { detail }));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details ref={sectionRef} className={standalone ? 'card yt-section related-projects' : 'yt-section related-projects'} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{title} {links && <span className="muted section-detail">{links.linked.length}</span>}</summary>
      {open && (
        <>
          {loadError && <p className="error" role="alert">{loadError}</p>}
          {saveError && <p className="error" role="alert">{saveError}</p>}
          {!links && !loadError && <p className="muted small-text">Loading…</p>}
          {!!links?.linked.length && (
            <ul className="related-project-list">
              {links.linked.map((link) => (
                <li key={link.id}>
                  {link.unavailable
                    ? <span className="muted">{link.label} (Missing)</span>
                    : <a href={`#${targetTab}/${encodeURIComponent(link.id)}`}>{link.label}</a>}
                  <button type="button" className="small" disabled={busy} aria-label={`Unlink ${link.label}`} onClick={() => void change(link.id, false)}>
                    Unlink
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!!links?.choices.length && (
            <form className="yt-linkbar-row" onSubmit={(e) => {
              e.preventDefault();
              if (links.choices.some((choice) => choice.id === selected)) void change(selected, true);
            }}>
              <select aria-label={`Choose ${target}`} value={selected} onChange={(e) => setSelected(e.target.value)} disabled={busy}>
                <option value="">Choose {target}</option>
                {links.choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
              </select>
              <button className="small" type="submit" disabled={busy || !links.choices.some((choice) => choice.id === selected)}>Link {target}</button>
            </form>
          )}
          {links && !links.linked.length && !links.choices.length && <p className="muted small-text">No {target.toLowerCase()} projects available.</p>}
        </>
      )}
    </details>
  );
}
