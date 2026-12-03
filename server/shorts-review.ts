// How each Short did against comparable ones, so age and slow months don't decide the winners.
import type { ChannelVideo, ChannelVideoList } from './channel-videos.js';

const DAY = 86_400_000;
/** Younger Shorts are still collecting views. */
const MIN_AGE_DAYS = 14;
/** "Around the same time": published this many days before or after. */
const WINDOW_DAYS = 45;
const MIN_PEERS = 10;
export const STRONG = 1.5;
export const WEAK = 0.67;

export interface ReviewedShort {
  id: string; title: string; piece: string | null; publishedAt: string; seconds: number;
  views: number; percentViewed: number;
  /** Views divided by the median views of Shorts published around the same time. 1 is typical. */
  viewsIndex: number | null;
  /** Percentage points above or below Shorts of a similar length. */
  percentDiff: number | null;
  verdict: 'Strong' | 'Typical' | 'Weak';
}
export interface LengthBand { name: string; count: number; medianViewsIndex: number | null; strong: number; weak: number }
export interface ShortsReview { updatedAt: string; shorts: ReviewedShort[]; lengths: LengthBand[]; tooNew: number }

const BANDS: [string, number][] = [['Under 20s', 20], ['20–34s', 35], ['35–49s', 50], ['50–74s', 75], ['75s and Up', Infinity]];

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2;
}

/** Everything within `limit` of the video, or the nearest few when that is too small a group. */
function peers<T>(others: T[], distance: (other: T) => number, limit: number): T[] {
  const near = others.filter((other) => distance(other) <= limit);
  return near.length >= MIN_PEERS ? near : [...others].sort((a, b) => distance(a) - distance(b)).slice(0, MIN_PEERS);
}

export function reviewShorts(list: ChannelVideoList): ShortsReview {
  const asOf = Date.parse(list.updatedAt);
  const all = list.videos.filter((v): v is ChannelVideo & { numbers: NonNullable<ChannelVideo['numbers']> } =>
    v.kind === 'short' && v.privacy === 'public' && !!v.numbers);
  const settled = all.filter((v) => asOf - Date.parse(v.publishedAt) >= MIN_AGE_DAYS * DAY);
  const shorts = settled.map((video): ReviewedShort => {
    const others = settled.filter((other) => other.id !== video.id);
    const published = Date.parse(video.publishedAt);
    const sameTime = peers(others, (o) => Math.abs(Date.parse(o.publishedAt) - published), WINDOW_DAYS * DAY);
    // Similar length: within about a third shorter or longer.
    const sameLength = peers(others, (o) => Math.abs(Math.log(Math.max(o.seconds, 1) / Math.max(video.seconds, 1))), Math.log(1.35));
    const typicalViews = median(sameTime.map((o) => o.numbers.views));
    const typicalPercent = median(sameLength.map((o) => o.numbers.averageViewPercentage));
    const viewsIndex = typicalViews ? video.numbers.views / typicalViews : null;
    return {
      id: video.id, title: video.title, piece: video.piece, publishedAt: video.publishedAt, seconds: video.seconds,
      views: video.numbers.views, percentViewed: video.numbers.averageViewPercentage, viewsIndex,
      percentDiff: typicalPercent === null ? null : video.numbers.averageViewPercentage - typicalPercent,
      verdict: viewsIndex === null ? 'Typical' : viewsIndex >= STRONG ? 'Strong' : viewsIndex <= WEAK ? 'Weak' : 'Typical',
    };
  }).sort((a, b) => (b.viewsIndex ?? -1) - (a.viewsIndex ?? -1));
  const lengths = BANDS.map(([name, below], i): LengthBand => {
    const group = shorts.filter((s) => s.seconds < below && s.seconds >= (BANDS[i - 1]?.[1] ?? 0));
    return {
      name, count: group.length,
      medianViewsIndex: median(group.flatMap((s) => (s.viewsIndex === null ? [] : [s.viewsIndex]))),
      strong: group.filter((s) => s.verdict === 'Strong').length,
      weak: group.filter((s) => s.verdict === 'Weak').length,
    };
  });
  return { updatedAt: list.updatedAt, shorts, lengths, tooNew: all.length - settled.length };
}
