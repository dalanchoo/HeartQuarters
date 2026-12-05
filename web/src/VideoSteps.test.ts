import { describe, expect, it } from 'vitest';
import type { VideoOverview } from '../../server/video-overview';
import { videoStepEntries } from './VideoSteps';

const base: VideoOverview = {
  path: '023 - Test/Shorts/023_S04 - Why I Wrote It Down',
  projectId: '023 - Test',
  name: '023_S04 - Why I Wrote It Down',
  kind: 'short',
  link: 'linked',
  videoId: 'abc123',
  localThumbnail: true,
  capcut: true,
  exported: true,
  metadataMissing: [],
};

describe('videoStepEntries', () => {
  it('orders the 5 bars as CapCut, Exported, Uploaded, Packaging, Pkg Uploaded', () => {
    const labels = videoStepEntries(base, { issues: [], unknown: [] }).map(([label]) => label);
    expect(labels).toEqual(['CapCut', 'Exported', 'Uploaded', 'Packaging', 'Pkg Uploaded']);
  });

  it('requires both metadata and thumbnail for Packaging', () => {
    const missingMeta = videoStepEntries({ ...base, metadataMissing: ['Tags'] });
    expect(missingMeta[3][1]).toBe(false);

    const missingThumb = videoStepEntries({ ...base, localThumbnail: false });
    expect(missingThumb[3][1]).toBe(false);

    const bothDone = videoStepEntries(base);
    expect(bothDone[3][1]).toBe(true);
  });

  it('marks Pkg Uploaded only when uploaded, packaged, and YouTube checks have no issues', () => {
    expect(videoStepEntries(base)[4][1]).toBe(false);
    expect(videoStepEntries(base, { issues: ['no tags'], unknown: [] })[4][1]).toBe(false);
    expect(videoStepEntries(base, { issues: [], unknown: [] })[4][1]).toBe(true);
  });
});
