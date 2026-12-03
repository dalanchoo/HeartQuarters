import { describe, expect, it } from 'vitest';
import type { ChannelVideo, ChannelVideoList } from './channel-videos.js';
import { reviewShorts } from './shorts-review.js';

function short(id: string, publishedAt: string, views: number, extra: Partial<ChannelVideo> = {}): ChannelVideo {
  return {
    id, title: id, publishedAt, seconds: 20, privacy: 'public', kind: 'short', kindGuessed: false, piece: null,
    numbers: { views, minutesWatched: 1, averageViewDuration: 10, averageViewPercentage: 50, likes: 0, subscribersGained: 0 },
    topic: '', topic2: '', angle: '', angle2: '', note: '', ...extra,
  } as ChannelVideo;
}
const list = (videos: ChannelVideo[]): ChannelVideoList => ({ channel: { id: 'c', title: 'c' }, updatedAt: '2026-12-01T00:00:00Z', videos });
const month = (prefix: string, date: string, views: number) => Array.from({ length: 11 }, (_, i) => short(`${prefix}${i}`, date, views));

describe('reviewShorts', () => {
  it('judges views against Shorts published around the same time', () => {
    const result = reviewShorts(list([
      ...month('busy', '2026-01-10T00:00:00Z', 1000), ...month('slow', '2026-06-10T00:00:00Z', 100),
      short('winner', '2026-06-11T00:00:00Z', 300), short('loser', '2026-01-11T00:00:00Z', 300),
    ]));
    const find = (id: string) => result.shorts.find((s) => s.id === id)!;
    expect(find('winner')).toMatchObject({ viewsIndex: 3, verdict: 'Strong' });
    expect(find('loser')).toMatchObject({ viewsIndex: 0.3, verdict: 'Weak' });
    expect(result.shorts[0].id).toBe('winner');
  });

  it('leaves out longforms, unlisted videos and Shorts still collecting views', () => {
    const result = reviewShorts(list([
      ...month('a', '2026-06-10T00:00:00Z', 100),
      short('long', '2026-06-10T00:00:00Z', 100, { kind: 'longform' }),
      short('hidden', '2026-06-10T00:00:00Z', 100, { privacy: 'unlisted' }),
      short('new', '2026-11-30T00:00:00Z', 5),
    ]));
    expect(result.shorts).toHaveLength(11);
    expect(result.tooNew).toBe(1);
  });

  it('puts each length in one band', () => {
    const result = reviewShorts(list([19, 20, 35, 75, 200].map((seconds) => short(`s${seconds}`, '2026-06-10T00:00:00Z', 100, { seconds }))));
    expect(result.lengths.map((band) => band.count)).toEqual([1, 1, 1, 0, 2]);
  });

  it('gives no views score when the comparison has no views', () => {
    const result = reviewShorts(list(month('z', '2026-06-10T00:00:00Z', 0)));
    expect(result.shorts[0]).toMatchObject({ viewsIndex: null, verdict: 'Typical' });
  });
});
