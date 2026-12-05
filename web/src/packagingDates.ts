export type PackagingDateKind = 'Title' | 'Thumbnail' | 'Saved Snapshot';
export type PackagingDate = { date: string; possible: boolean };

/** Read dated evidence from this version's notes, including dates written when HeartQuarters sent packaging. */
export function packagingDates(notes: string, version: string): Record<PackagingDateKind, PackagingDate[]> {
  const dates: Record<PackagingDateKind, Map<string, boolean>> = {
    Title: new Map(),
    Thumbnail: new Map(),
    'Saved Snapshot': new Map(),
  };
  const add = (kind: PackagingDateKind, date: string, possible = false) => {
    if (dates[kind].get(date) === false) return;
    dates[kind].set(date, possible);
  };
  let ownHistory = false;
  for (const raw of notes.split(/\r?\n/)) {
    const line = raw.trim();
    const sent = /^On YouTube: (\d{4}-\d{2}-\d{2}) \(sent ([^)]+)\)\./.exec(line);
    if (sent) {
      const fields = sent[2].split(',').map((field) => field.trim());
      if (fields.includes('Title')) add('Title', sent[1]);
      if (fields.includes('Thumbnail')) add('Thumbnail', sent[1]);
    }
    const trimmed = /^On YouTube: (\d{4}-\d{2}-\d{2}) \(trimmed in YouTube Studio: [^)]+\)\./.exec(line);
    if (trimmed) {
      add('Title', trimmed[1]);
      add('Thumbnail', trimmed[1]);
    }

    if (line.startsWith('## ') || line === 'Video history with no verified local version:') {
      ownHistory = line.startsWith('## vidIQ YouTube history for ' + version + ' (');
    }
    if (!ownHistory) continue;
    const event = /^- (\d{4}-\d{2}-\d{2}) — (vidIQ logged title |vidIQ logged a thumbnail matching |vidIQ logged a matching thumbnail |Saved YouTube snapshot matches )/.exec(line);
    if (!event) continue;
    const kind = event[2].startsWith('vidIQ logged title') ? 'Title'
      : event[2].startsWith('Saved YouTube snapshot') ? 'Saved Snapshot' : 'Thumbnail';
    add(kind, event[1], line.endsWith('; version uncertain).'));
  }
  const entries = (kind: PackagingDateKind) =>
    [...dates[kind]].sort(([a], [b]) => a.localeCompare(b)).map(([date, possible]) => ({ date, possible }));
  return { Title: entries('Title'), Thumbnail: entries('Thumbnail'), 'Saved Snapshot': entries('Saved Snapshot') };
}
