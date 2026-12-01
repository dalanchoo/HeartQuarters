import { describe, expect, it } from 'vitest';
import { FREE_BROLL, listSummary } from './EditLists';

describe('FREE_BROLL', () => {
  it('links only to the sites themselves, over https', () => {
    expect(FREE_BROLL.length).toBeGreaterThan(0);
    for (const s of FREE_BROLL) expect(s.url).toMatch(/^https:\/\/[a-z.]+\//);
  });
});

describe('listSummary', () => {
  it('says how many shots or tracks, and when the AI last changed the list', () => {
    const list = { file: 'broll.md', text: '', count: 3, changed: '2026-11-30T19:00:00Z' };
    expect(listSummary(list, 'shot', 'shots')).toMatch(/^3 shots · updated /);
    expect(listSummary({ ...list, count: 1 }, 'track', 'tracks')).toMatch(/^1 track · /);
  });
  it('says "none yet" before the AI has written the list', () => {
    expect(listSummary(null, 'shot', 'shots')).toBe('none yet');
  });
});
