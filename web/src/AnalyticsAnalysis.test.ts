import { describe, expect, it } from 'vitest';
import { selectedChannelReport } from './AnalyticsAnalysis';
import type { ChannelAnalysisReport } from '../../server/analytics-analysis';

const reports: ChannelAnalysisReport[] = [
  { id: 'pending', snapshot: '2026-11-26', createdAt: '2026-11-26T12:00:00Z', state: 'running' },
  { id: 'recent', snapshot: '2026-11-23', createdAt: '2026-11-23T12:00:00Z', state: 'saved' },
  { id: 'older', snapshot: '2026-11-18', createdAt: '2026-11-18T12:00:00Z', state: 'saved' },
];

describe('saved channel report selection', () => {
  it('opens the latest saved report by default even when a newer run is unfinished', () => {
    expect(selectedChannelReport(reports, '')?.id).toBe('recent');
    expect(selectedChannelReport(reports.slice(0, 1), '')?.id).toBe('pending');
    expect(selectedChannelReport([], '')).toBeUndefined();
  });

  it('keeps the explicitly selected report when the list is refreshed', () => {
    expect(selectedChannelReport(reports, 'older')?.id).toBe('older');
    expect(selectedChannelReport(reports, 'pending')?.id).toBe('pending');
  });
});
