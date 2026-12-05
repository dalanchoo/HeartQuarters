import { describe, expect, it } from 'vitest';
import { packagingDates } from './packagingDates';

describe('packaging dates', () => {
  it('reads the selected version’s observations and dates sent from HeartQuarters', () => {
    const notes = [
      'On YouTube: 2026-11-23 (sent Title, Description, Thumbnail).',
      '## vidIQ YouTube history for V02 (checked 2026-12-05)',
      '- 2026-11-23 — vidIQ logged title “Title” (shared by V01, V02; version uncertain).',
      '- 2026-11-25 — vidIQ logged a matching thumbnail (matching images in V01, V02; version uncertain).',
      '- 2026-11-12 — Saved YouTube snapshot matches this title and description.',
      'Video history with no verified local version:',
      '- 2026-11-26 — vidIQ logged title “Something else” (no matching local title).',
    ].join('\r\n');

    expect(packagingDates(notes, 'V02')).toEqual({
      Title: [{ date: '2026-11-23', possible: false }],
      Thumbnail: [{ date: '2026-11-23', possible: false }, { date: '2026-11-25', possible: true }],
      'Saved Snapshot': [{ date: '2026-11-12', possible: false }],
    });
  });

  it('ignores history copied from another version and dates for other fields', () => {
    const notes = [
      'On YouTube: not yet.',
      'On YouTube: 2026-11-24 (sent Description, Tags).',
      '## vidIQ YouTube history for V01 (checked 2026-12-05)',
      '- 2026-11-23 — vidIQ logged a thumbnail matching this version’s saved image.',
    ].join('\n');

    expect(packagingDates(notes, 'V02')).toEqual({ Title: [], Thumbnail: [], 'Saved Snapshot': [] });
  });

  it('treats a YouTube Studio trim version as new Title and Thumbnail packaging on that date', () => {
    const notes = 'On YouTube: 2026-12-05 (trimmed in YouTube Studio: 0:00.0–0:45.2).\n';
    expect(packagingDates(notes, 'V03')).toEqual({
      Title: [{ date: '2026-12-05', possible: false }],
      Thumbnail: [{ date: '2026-12-05', possible: false }],
      'Saved Snapshot': [],
    });
  });
});
