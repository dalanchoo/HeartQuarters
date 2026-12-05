import { describe, expect, it } from 'vitest';
import { nextPieceStep, type NextPieceStepInput } from './nextPieceStep';

const base: NextPieceStepInput = {
  kind: 'short',
  exported: true,
  uploading: false,
  linked: true,
  linkKnown: true,
  hasOverview: true,
  metadataMissing: [],
  hasLocalThumbnail: true,
  youtubeIssues: [],
};

describe('nextPieceStep', () => {
  it('returns null for reels', () => {
    expect(nextPieceStep({ ...base, kind: 'reel', exported: false })).toBeNull();
  });

  it('returns export when nothing is in Exports', () => {
    expect(nextPieceStep({ ...base, exported: false, linked: false })).toBe('export');
  });

  it('returns null while an upload is in progress', () => {
    expect(nextPieceStep({ ...base, uploading: true, linked: false })).toBeNull();
  });

  it('returns upload after export when not linked to YouTube yet', () => {
    expect(nextPieceStep({ ...base, linked: false, linkKnown: true })).toBe('upload');
  });

  it('waits until link status is known before suggesting upload', () => {
    expect(nextPieceStep({ ...base, linked: false, linkKnown: false })).toBeNull();
  });

  it('returns generate-packaging after upload when metadata or thumbnail is missing', () => {
    expect(nextPieceStep({ ...base, metadataMissing: ['Tags'] })).toBe('generate-packaging');
    expect(nextPieceStep({ ...base, hasLocalThumbnail: false })).toBe('generate-packaging');
  });

  it('returns upload-packaging when local packaging is complete and YouTube has issues', () => {
    expect(nextPieceStep({ ...base, youtubeIssues: ['no tags', 'no custom thumbnail'] })).toBe('upload-packaging');
  });

  it('returns null when everything is complete', () => {
    expect(nextPieceStep(base)).toBeNull();
    expect(nextPieceStep({ ...base, youtubeIssues: undefined })).toBeNull();
  });
});
