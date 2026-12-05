import { useEffect, useState } from 'react';
import { getText, postJson, type PackagingVersion, type RootId } from './api';
import { packagingDates, type PackagingDateKind } from './packagingDates';

const dateLabels: PackagingDateKind[] = ['Title', 'Thumbnail', 'Saved Snapshot'];
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function VersionDates({ notes, version }: { notes: string; version: string }) {
  const dates = packagingDates(notes, version);
  const shown = dateLabels.filter((label) => dates[label].length);
  return (
    <div className="version-dates">
      <h4>YouTube Packaging Dates</h4>
      {shown.length === 0 ? <p className="muted small-text">No dates recorded for this version.</p> : (
        <dl>
          {shown.map((label) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{dates[label].map(({ date, possible }, index) => {
                const day = new Date(date + 'T00:00:00Z');
                return <span key={date}>{index > 0 && ', '}<time dateTime={date}>{Number.isNaN(day.getTime()) ? date : dateFormat.format(day)}</time>{possible && ' (possible)'}</span>;
              })}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

// The Notes box under a card's packaging versions: John's own notes about that version (what it tried, where it came
// from), kept in Notes.md inside the version folder. Shown as plain text; Edit turns it into a box to type in.
export function VersionNotes({ version, locked = false, root = 'projects', showYoutubeDates = false }: {
  version: PackagingVersion; locked?: boolean; root?: RootId; showYoutubeDates?: boolean;
}) {
  // What the file says now: "" when the version has no Notes.md yet. null while loading.
  const [saved, setSaved] = useState<string | null>(version.notes ? null : '');
  const [draft, setDraft] = useState<{ text: string; was: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const notesPath = version.notes?.path;
  const notesModified = version.notes?.modified;
  useEffect(() => {
    if (!notesPath) return;
    let current = true;
    getText(root, notesPath).then(
      (t) => { if (current) setSaved(t.replace(/^﻿/, '')); },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [root, notesPath, notesModified]);

  if (saved === null) return error ? <p className="error">{error}</p> : null;

  const save = () => {
    if (draft === null || locked) return;
    setSaving(true);
    setError(null);
    postJson('/api/packaging/notes', { version: version.path, ...draft, root })
      .then(() => {
        setSaved(draft.text);
        setDraft(null);
      }, (e: Error) => setError(e.message))
      .finally(() => setSaving(false));
  };

  return (
    <>
      {showYoutubeDates && <VersionDates notes={saved} version={version.name} />}
      <details className="yt-section version-notes">
        <summary>Notes</summary>
        {draft === null ? (
          <>
            <div className="version-notes-head">
              <button className="text-action" disabled={locked} onClick={() => setDraft({ text: saved, was: saved })}>
                {saved.trim() ? 'Edit' : 'Add Notes'}
              </button>
            </div>
            {saved.trim() ? <p className="version-notes-text">{saved.trim()}</p> : <p className="muted small-text">No notes for this version.</p>}
          </>
        ) : (
          <>
            <textarea rows={4} disabled={locked} value={draft.text} autoFocus onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="What this version tried, where it came from…" />
            <div className="claude-buttons">
              <button className="small" disabled={locked || saving || draft.text === draft.was} onClick={save}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button className="small" disabled={saving} onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </details>
    </>
  );
}
