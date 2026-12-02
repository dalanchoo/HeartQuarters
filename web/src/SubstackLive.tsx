import { useCallback, useEffect, useState } from 'react';
import { fileStamp, getJson, openInExplorer, postJson, thumbUrl, type FileRef } from './api';
import { ComparisonRow, isLongComparisonField } from './ComparisonRow';
import { copyValuesMatch, metadataDiff } from './metadataDiff';
import { CopyButton } from './PackagingDoc';
import { DiffText } from './YouTubeCard';
import type { LiveComparison } from '../../server/substack-live';

// Publishing a post (John, 2026-12-05). HeartQuarters never sends anything to Substack: it has no way in that Substack
// allows. Instead the Publish Checklist puts each field one click from the clipboard, in the order Substack's editor asks
// for them, and Local vs Substack reads the published post's public page and shows it beside the selected version, so
// differences can be copied to Substack by hand or copied down into an unlocked version.

/** The fields a published post shows, in the order Substack's editor and settings ask for them. */
const FIELDS = ['Title', 'Subtitle', 'SEO Title', 'SEO Description', 'Social Title', 'Social Description', 'Post URL', 'Tags'] as const;
type Field = (typeof FIELDS)[number];

const WHERE: Record<Field, string> = {
  Title: 'The post editor, the big title line.',
  Subtitle: 'The post editor, under the title.',
  'SEO Title': 'Settings, then SEO: Search engine title.',
  'SEO Description': 'Settings, then SEO: Search engine description.',
  'Social Title': 'Settings, then Social: the title shown when the post is shared.',
  'Social Description': 'Settings, then Social: the description shown when the post is shared.',
  'Post URL': 'Settings: the end of the post address (the slug).',
  Tags: 'Settings: type each tag, then press Enter.',
};

const SUBSTACK_COLOURS = { local: 'local', substack: 'youtube' } as const;

// ---- Publish Checklist ---------------------------------------------------------------------------------------------

/** What to copy and do, in order, to publish the selected version on Substack. Each step's tick is only for this visit. */
export function PublishChecklist({ id, version, thumbnail, hasMedia }: { id: string; version: { name: string; path: string }; thumbnail?: FileRef; hasMedia: boolean }) {
  const [local, setLocal] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Record<string, boolean>>({});
  const load = useCallback(() => {
    setError('');
    getJson<LiveComparison>(`/api/writing/substack-live?id=${encodeURIComponent(id)}&version=${encodeURIComponent(version.name)}&live=0`).then(
      (r) => setLocal(r.local),
      (e: Error) => setError(e.message),
    );
  }, [id, version.name]);
  const tick = (key: string) => (
    <input type="checkbox" aria-label={`${key} done`} checked={!!done[key]} onChange={(e) => setDone({ ...done, [key]: e.target.checked })} />
  );
  const field = (label: Field) => {
    const value = local?.[label] ?? '';
    return (
      <li key={label} className={done[label] ? 'checklist-done' : undefined}>
        {tick(label)}
        <div className="checklist-body">
          <div className="checklist-head"><strong>{label}</strong>{value ? <CopyButton text={value} label="Copy" /> : <span className="muted small-text">Empty in {version.name}</span>}</div>
          {value && <div className="checklist-value">{value}</div>}
          <div className="muted small-text">{WHERE[label]}</div>
        </div>
      </li>
    );
  };
  return (
    <details className="yt-section" onToggle={(e) => { if (e.currentTarget.open) load(); }}>
      <summary>Publish Checklist <span className="muted">{version.name}</span></summary>
      <p className="muted small-text">HeartQuarters can't send a post to Substack, so work down this list in Substack's editor. Copy each field with its button.</p>
      {error && <p className="error">{error}</p>}
      {!local && !error && <p className="muted">Reading {version.name}…</p>}
      {local && (
        <ol className="publish-checklist">
          <li className={done.draft ? 'checklist-done' : undefined}>
            {tick('draft')}
            <div className="checklist-body">
              <div className="checklist-head"><strong>Draft</strong></div>
              <div className="muted small-text">In the Draft section above, click Copy Draft, then paste it into the new post in Substack. Check any pictures; they may not come across.</div>
            </div>
          </li>
          {field('Title')}
          {field('Subtitle')}
          <li className={done.thumbnail ? 'checklist-done' : undefined}>
            {tick('thumbnail')}
            <div className="checklist-body">
              <div className="checklist-head">
                <strong>Thumbnail</strong>
                {thumbnail
                  ? <button className="small" onClick={() => { void openInExplorer('writing', thumbnail.path); }}>Show Thumbnail in Folder</button>
                  : <span className="muted small-text">{version.name} has no thumbnail yet</span>}
              </div>
              {thumbnail && <img className="checklist-thumb" src={thumbUrl('writing', thumbnail.path, 320, fileStamp(thumbnail))} alt={`${version.name} thumbnail`} />}
              <div className="muted small-text">Settings, then the post image. Upload this file.</div>
            </div>
          </li>
          {hasMedia && (
            <li className={done.media ? 'checklist-done' : undefined}>
              {tick('media')}
              <div className="checklist-body">
                <div className="checklist-head"><strong>Pictures</strong><button className="small" onClick={() => { void openInExplorer('writing', `${id}/Media`); }}>Open Media Folder</button></div>
                <div className="muted small-text">Add your stills in the post. For a YouTube video, paste its link on its own line to get a player.</div>
              </div>
            </li>
          )}
          {(['SEO Title', 'SEO Description', 'Social Title', 'Social Description', 'Post URL', 'Tags'] as const).map(field)}
          <li className={done.publish ? 'checklist-done' : undefined}>
            {tick('publish')}
            <div className="checklist-body">
              <div className="checklist-head"><strong>Preview and Publish</strong></div>
              <div className="muted small-text">Look at Substack's preview, then publish it yourself. Afterwards paste the post's address into Substack Link above and open Local vs Substack to check it.</div>
            </div>
          </li>
        </ol>
      )}
    </details>
  );
}

// ---- Local vs Substack ----------------------------------------------------------------------------------------------

type View = 'diff' | 'local' | 'substack';
const VIEWS: { id: View; label: string }[] = [{ id: 'diff', label: 'Differences' }, { id: 'local', label: 'Local' }, { id: 'substack', label: 'Substack' }];

/** The selected version beside the published post: one switch for all fields, and per field a way to use either side. */
export function LocalVsSubstack({ id, version, locked, thumbnail, onChanged }: { id: string; version: { name: string; path: string }; locked: boolean; thumbnail?: FileRef; onChanged: () => Promise<void> | void }) {
  const [opened, setOpened] = useState(false);
  const [data, setData] = useState<LiveComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('diff');
  const [busy, setBusy] = useState(false);
  const read = useCallback(() => {
    setLoading(true);
    setError('');
    return getJson<LiveComparison>(`/api/writing/substack-live?id=${encodeURIComponent(id)}&version=${encodeURIComponent(version.name)}`)
      .then(setData, (e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, version.name]);
  useEffect(() => { if (opened) void read(); }, [opened, read]);

  const live = data?.live ?? null;
  const rows = FIELDS.map((label) => {
    const local = data?.local[label] ?? null;
    const remote = live ? live.fields[label] : null;
    const same = local !== null && remote !== null && copyValuesMatch(label, local, remote);
    return { label, local, remote, same };
  });
  const different = rows.filter((r) => live && r.local !== null && !r.same).map((r) => r.label);
  const copyDown = async (labels: Field[]) => {
    setBusy(true);
    setError('');
    try {
      await postJson('/api/writing/substack-live/copy-down', { id, version: version.name, labels });
      await read();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="yt-section" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}>
      <summary>Local vs Substack <span className="muted">{version.name}{live ? ` · ${different.length ? `${different.length} different` : 'all the same'}` : ''}</span></summary>
      {error && <p className="error">{error}</p>}
      {opened && loading && !data && <p className="muted">Reading the post from Substack…</p>}
      {data && !data.url && <p className="muted">Save the Substack Link (the Substack section above) once the post is published. Then this shows the post beside {version.name}.</p>}
      {data?.url && data.error && <p className="error">{data.error}</p>}
      {data?.url && (
        <div className="lvs-bar">
          <div className="lvy-switch" role="group" aria-label="Show">
            {VIEWS.map((v) => <button key={v.id} type="button" className={`small${view === v.id ? ' active' : ''}`} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>)}
          </div>
          <button className="small" disabled={loading || busy} onClick={() => void read()}>{loading ? 'Reading…' : 'Reload from Substack'}</button>
          {live && different.length > 0 && <button className="small" disabled={busy || locked} title={locked ? `Unlock ${version.name} first` : `Puts Substack's value into ${version.name} for every field that is different`} onClick={() => void copyDown(different)}>Use All of Substack's</button>}
          <a className="button-link small" href={data.url} target="_blank" rel="noreferrer">Open Post ↗</a>
        </div>
      )}
      {live && locked && different.length > 0 && <p className="lock-hint">Unlock {version.name} to copy Substack's values into it.</p>}
      {live && rows.map(({ label, local, remote, same }) => {
        const diff = local !== null && remote !== null ? metadataDiff(label, local, remote) : null;
        const state = local === null ? 'Not in file' : same ? 'Same' : 'Different';
        const shown = (text: string | null, side: keyof typeof SUBSTACK_COLOURS) => (
          <pre className="lvy-value">{text === null ? '(not provided)' : !text ? '(empty)' : view === 'diff' && diff ? <DiffText parts={side === 'local' ? diff.left : diff.right} side={SUBSTACK_COLOURS[side]} /> : text}</pre>
        );
        return (
          <ComparisonRow
            key={label}
            label={label}
            collapsible={isLongComparisonField(label, local, remote)}
            status={<span className={`comparison-status comparison-${same ? 'same' : 'different'}`}>{state}</span>}
            actions={!same && local !== null ? (
              <>
                {local && <CopyButton text={local} label="Copy Local" />}
                <button className="small" disabled={busy || locked} title={locked ? `Unlock ${version.name} first` : `Puts Substack's ${label} into ${version.name}`} onClick={() => void copyDown([label])}>Use Substack's</button>
              </>
            ) : undefined}
          >
            <div className={view === 'diff' ? 'compare-columns' : undefined}>
              {(view !== 'substack') && <div><div className="muted small-text">{version.name}</div>{shown(local, 'local')}</div>}
              {(view !== 'local') && <div><div className="muted small-text">Substack</div>{shown(remote, 'substack')}</div>}
            </div>
          </ComparisonRow>
        );
      })}
      {live && (
        <ComparisonRow label="Thumbnail" collapsible={false} status={<span className="muted small-text">Compare by eye</span>}>
          <div className="compare-columns">
            <div>
              <div className="muted small-text">{version.name}</div>
              {thumbnail ? <img className="checklist-thumb" src={thumbUrl('writing', thumbnail.path, 480, fileStamp(thumbnail))} alt={`${version.name} thumbnail`} /> : <p className="muted">No thumbnail yet.</p>}
            </div>
            <div>
              <div className="muted small-text">Substack</div>
              {live.cover ? <a href={live.cover} target="_blank" rel="noreferrer"><img className="checklist-thumb" src={live.cover} alt="The post's picture on Substack" /></a> : <p className="muted">The post has no picture.</p>}
            </div>
          </div>
        </ComparisonRow>
      )}
      {live && <p className="muted small-text">HeartQuarters only reads the post. To change Substack, copy a field with Copy Local and paste it into Substack's settings.{live.date ? ` Published ${live.date.slice(0, 10)}.` : ''}</p>}
    </details>
  );
}
