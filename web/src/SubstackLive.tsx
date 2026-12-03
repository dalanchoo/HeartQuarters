import { useCallback, useEffect, useState } from 'react';
import { fileStamp, getJson, openInExplorer, postJson, thumbUrl, type FileRef } from './api';
import { ComparisonRow, isLongComparisonField } from './ComparisonRow';
import { copyValuesMatch, metadataDiff } from './metadataDiff';
import { CopyButton, type LoadedDoc } from './PackagingDoc';
import { undoFieldEdit } from './packaging';
import { useStagedDoc } from './useStagedDoc';
import { DiffText, EditableComparisonValue } from './YouTubeCard';
import type { LiveComparison } from '../../server/substack-live';

// Publishing a post (John, 2026-12-05). HeartQuarters never sends anything to Substack: it has no way in that Substack
// allows. Instead the Publish Checklist puts each field one click from the clipboard, in the order Substack's editor asks
// for them, and Local vs Substack reads the published post's public page and shows it beside the selected version, so
// differences can be copied to Substack by hand or copied down into an unlocked version.

/** The fields a published post shows, in the order Substack's editor and settings ask for them. */
const FIELDS = ['Title', 'Subtitle', 'SEO Title', 'SEO Description', 'Social Title', 'Social Description', 'Post URL', 'Tags'] as const;
type Field = (typeof FIELDS)[number];

const WHERE: Record<Field | 'Section', string> = {
  Title: 'The post editor, the big title line.',
  Subtitle: 'The post editor, under the title.',
  Section: 'Post settings: "This post belongs in".',
  Tags: 'Post settings: "Add tags". Type each tag, then press Enter.',
  'Social Title': 'Post settings: "Social preview", then Edit. This is the title on the card when the link is shared; left alone, it is the post title.',
  'Social Description': 'Post settings: "Social preview", then Edit. The text on that card; left alone, it is the subtitle.',
  'SEO Title': 'Post settings: "SEO Options", SEO title.',
  'SEO Description': 'Post settings: "SEO Options", SEO description. Then click Save.',
  'Post URL': 'Post settings: "Post URL", under SEO Options. Then click Save.',
};

/** Substack's editor with a blank post, on John's publication. */
const NEW_POST_URL = 'https://heartmindfusion.substack.com/publish/post?type=newsletter';

const SUBSTACK_COLOURS= { local: 'local', substack: 'youtube' } as const;

// ---- Publish Checklist ---------------------------------------------------------------------------------------------

/** What to copy and do, in order, to publish the selected version on Substack. Each step's tick is only for this visit. */
export function PublishChecklist({ id, version, locked, thumbnail, hasMedia, onChanged }: { id: string; version: { name: string; path: string }; locked: boolean; thumbnail?: FileRef; hasMedia: boolean; onChanged: () => Promise<void> | void }) {
  const [local, setLocal] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => {
    setError('');
    getJson<LiveComparison>(`/api/writing/substack-live?id=${encodeURIComponent(id)}&version=${encodeURIComponent(version.name)}&live=0`).then(
      (r) => { setLocal(r.local); setNote(r.local.Note ?? ''); },
      (e: Error) => setError(e.message),
    );
  }, [id, version.name]);
  const tick = (key: string) => (
    <input type="checkbox" aria-label={`${key} done`} checked={!!done[key]} onChange={(e) => setDone({ ...done, [key]: e.target.checked })} />
  );
  const saveNote = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await postJson<{ note: string }>('/api/writing/substack-live/note', { id, version: version.name, note });
      setNote(saved.note);
      setLocal((prev) => (prev ? { ...prev, Note: saved.note } : prev));
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const field = (label: Field | 'Section') => {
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
      <p><a className="button-link small" href={NEW_POST_URL} target="_blank" rel="noreferrer">New Post on Substack ↗</a></p>
      {error && <p className="error">{error}</p>}
      {!local && !error && <p className="muted">Reading {version.name}…</p>}
      {local && (
        <ol className="publish-checklist">
          {field('Title')}
          {field('Subtitle')}
          <li className={done.draft ? 'checklist-done' : undefined}>
            {tick('draft')}
            <div className="checklist-body">
              <div className="checklist-head"><strong>Draft</strong></div>
              <div className="muted small-text">In the Draft section above, click Copy Draft, then paste it into the new post in Substack. Check any pictures; they may not come across.</div>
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
          {(['Section', 'Tags'] as const).map(field)}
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
              <div className="muted small-text">Post settings: "Social preview", then Edit. Upload this file.</div>
            </div>
          </li>
          {(['Social Title', 'Social Description', 'SEO Title', 'SEO Description', 'Post URL'] as const).map(field)}
          <li className={done.publish ? 'checklist-done' : undefined}>
            {tick('publish')}
            <div className="checklist-body">
              <div className="checklist-head"><strong>Preview and Publish</strong></div>
              <div className="muted small-text">Look at Substack's preview, then publish it yourself. Afterwards paste the post\'s address into Substack Link above. To check it, open View and Compare Packaging and choose Substack under Compare With.</div>
            </div>
          </li>
          <li className={done.note ? 'checklist-done' : undefined}>
            {tick('note')}
            <div className="checklist-body">
              <div className="checklist-head">
                <strong>Note</strong>
                {note.trim() && <CopyButton text={note.trim()} label="Copy" />}
                <button className="small" disabled={saving || locked || note.trim() === (local.Note ?? '')} title={locked ? `Unlock ${version.name} first` : `Saves the note in ${version.name}`} onClick={() => void saveNote()}>{saving ? 'Saving…' : 'Save Note'}</button>
              </div>
              <textarea className="checklist-note" aria-label="Note" rows={5} value={note} readOnly={locked} onChange={(e) => setNote(e.target.value)} placeholder={locked ? `Unlock ${version.name} to write the note` : 'The Substack Note that goes out after the post'} />
              <div className="muted small-text">On the published or scheduled post's Share tab: "Schedule a note". Set it a few hours after the post goes out.</div>
            </div>
          </li>
        </ol>
      )}
    </details>
  );
}

// ---- The secret draft link ------------------------------------------------------------------------------------------

/** Under the Substack Link: the link that shows a post before it is published, so it can be compared early. */
export function SecretDraftLink({ id }: { id: string }) {
  const [saved, setSaved] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    getJson<{ url: string }>(`/api/writing/draft-link?id=${encodeURIComponent(id)}`).then(
      (r) => { setSaved(r.url); setUrl(r.url); },
      (e: Error) => setError(e.message),
    );
  }, [id]);
  const save = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const r = await postJson<{ url: string }>('/api/writing/draft-link', { id, url });
      setSaved(r.url);
      setUrl(r.url);
      setMessage(r.url ? 'Saved to Substack Draft Link.txt.' : 'Secret draft link removed.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="muted small-text" style={{ margin: '0.5rem 0 0.3rem' }}>Secret Draft Link, for comparing before the post is public. Anyone who has it can read the draft.</p>
      <div className="yt-linkbar-row">
        <input className="yt-link-input" aria-label="Secret Draft Link" value={url} disabled={busy} onChange={(e) => { setUrl(e.target.value); setError(''); setMessage(''); }} placeholder="Paste it from Post settings in Substack" />
        <button className="small" disabled={busy || url.trim() === saved} onClick={() => void save()}>{busy ? 'Saving…' : 'Save Draft Link'}</button>
        {saved && <a className="button-link small" href={saved} target="_blank" rel="noreferrer">Open Draft ↗</a>}
      </div>
      {error && <p className="error small-text" style={{ margin: '0.3rem 0 0' }}>{error}</p>}
      {message && <p className="muted small-text" style={{ margin: '0.3rem 0 0' }}>{message}</p>}
    </>
  );
}

// ---- A version beside Substack --------------------------------------------------------------------------------------

type View = 'diff' | 'local' | 'substack';
const VIEWS: { id: View; label: string }[] = [{ id: 'diff', label: 'Differences' }, { id: 'local', label: 'Local' }, { id: 'substack', label: 'Substack' }];

/** In View and Compare Packaging, a version beside the post on Substack: one switch for all fields, and per field a way to use either side. */
export function SubstackComparison({ id, version, doc: original, locked, thumbnail, onChanged, onDirty }: { id: string; version: { name: string; path: string }; doc: LoadedDoc; locked: boolean; thumbnail?: FileRef; onChanged: () => Promise<void> | void; onDirty: (dirty: boolean) => void }) {
  // Editing works as against YouTube: changes wait in a draft until Apply Changes. Only the selected version can be
  // unlocked, and `original` is its file.
  const draft = useStagedDoc(original);
  const doc = draft.doc;
  const dirty = draft.pending;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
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
  useEffect(() => { void read(); }, [read]);

  const live = data?.live ?? null;
  const rows = FIELDS.map((label) => {
    const local = data?.local[label] ?? null;
    const remote = live ? live.fields[label] : null;
    const same = local !== null && remote !== null && copyValuesMatch(label, local, remote);
    return { label, local, remote, same };
  });
  const apply = async () => {
    setBusy(true);
    setError('');
    try {
      await draft.apply();
      await read();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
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
    <div>
      {live && <p className="muted small-text">{data?.draft ? 'Read from the unpublished draft. ' : ''}{different.length ? `${different.length} different` : 'All the same'}</p>}
      {error && <p className="error">{error}</p>}
      {loading && !data && <p className="muted">Reading the post from Substack…</p>}
      {data && !data.url && <p className="muted">Save the Secret Draft Link or the Substack Link in the Substack section at the top. Then this shows the post beside {version.name}.</p>}
      {data?.url && data.error && <p className="error">{data.error}</p>}
      {data?.url && (
        <div className="lvs-bar">
          <div className="lvy-switch" role="group" aria-label="Show">
            {VIEWS.map((v) => <button key={v.id} type="button" className={`small${view === v.id ? ' active' : ''}`} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>)}
          </div>
          <button className="small" disabled={loading || busy} onClick={() => void read()}>{loading ? 'Reading…' : 'Reload from Substack'}</button>
          {live && different.length > 0 && <button className="small" disabled={busy || locked || dirty} title={locked ? `Unlock ${version.name} first` : dirty ? 'Apply or discard your edits first' : `Puts Substack's value into ${version.name} for every field that is different`} onClick={() => void copyDown(different)}>Use All of Substack's</button>}
          <a className="button-link small" href={data.url} target="_blank" rel="noreferrer">{data.draft ? 'Open Draft' : 'Open Post'} ↗</a>
        </div>
      )}
      {live && locked && different.length > 0 && <p className="lock-hint">Unlock {version.name} to copy Substack's values into it.</p>}
      {live && rows.map(({ label, local, remote, same }) => {
        const diff = local !== null && remote !== null ? metadataDiff(label, local, remote) : null;
        const state = local === null ? 'Not in file' : same ? 'Same' : 'Different';
        const shown = (text: string | null, side: keyof typeof SUBSTACK_COLOURS) => (
          <pre className="lvy-value">{text === null ? '(not provided)' : !text ? '(empty)' : view === 'diff' && diff ? <DiffText parts={side === 'local' ? diff.left : diff.right} side={SUBSTACK_COLOURS[side]} /> : text}</pre>
        );
        const index = locked ? -1 : (doc.fields ?? []).findIndex((f) => f.label.toLowerCase() === label.toLowerCase());
        const edited = draft.changes.some((f) => f.toLowerCase() === label.toLowerCase());
        const mine = () => (index < 0 ? shown(local, 'local') : (
          <EditableComparisonValue doc={doc} index={index} field={doc.fields![index]} current={shown(local, 'local')} savedValue={local ?? ''} edited={edited} copySelected={false} busy={busy} cancelCopy={() => {}} undoEdit={async () => { if (original.text !== null) await doc.save((t) => undoFieldEdit(t, original.text!, label)); }} />
        ));
        return (
          <ComparisonRow
            key={label}
            label={label}
            collapsible={isLongComparisonField(label, local, remote)}
            status={<span className={`comparison-status comparison-${same ? 'same' : 'different'}`}>{state}</span>}
            actions={!same && local !== null ? (
              <>
                {local && <CopyButton text={local} label="Copy Local" />}
                <button className="small" disabled={busy || locked || dirty} title={locked ? `Unlock ${version.name} first` : dirty ? 'Apply or discard your edits first' : `Puts Substack's ${label} into ${version.name}`} onClick={() => void copyDown([label])}>Use Substack's</button>
              </>
            ) : undefined}
          >
            <div className={view === 'diff' ? 'compare-columns' : undefined}>
              {(view !== 'substack') && <div><div className="muted small-text">{version.name}</div>{mine()}</div>}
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
      {dirty && (
        <div className="push-summary has-changes">
          {draft.clashes.length > 0 && <p className="error-note" role="alert">{draft.clashes.join(', ')} also changed outside this page since you started editing. Copy your edit, click Discard Changes, then put it back.</p>}
          <strong>Apply Changes Will:</strong>
          <ul>{draft.changes.map((label) => <li key={label}>Save Edited {label} to {version.name}</li>)}</ul>
        </div>
      )}
      {!locked && <p><button disabled={!dirty || busy} onClick={() => void apply()}>Apply Changes</button>{' '}<button disabled={!dirty || busy} onClick={draft.discard}>Discard Changes</button></p>}
      {live && <p className="muted small-text">HeartQuarters only reads the post. To change Substack, copy a field with Copy Local and paste it into Substack's settings.{live.published && live.date ? ` Published ${live.date.slice(0, 10)}.` : ''}</p>}
    </div>
  );
}
