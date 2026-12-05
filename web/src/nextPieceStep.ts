export type PieceNextStep = 'export' | 'upload' | 'generate-packaging' | 'upload-packaging';

export interface NextPieceStepInput {
  kind: 'longform' | 'short' | 'reel';
  exported: boolean;
  uploading: boolean;
  linked: boolean;
  linkKnown: boolean;
  hasOverview: boolean;
  metadataMissing: string[];
  hasLocalThumbnail: boolean;
  youtubeIssues?: string[];
}

/**
 * Determines the next step banner to show at the top of a video or short card:
 * Export -> Upload to YouTube -> Generate Packaging (metadata + thumbnail) -> Upload Packaging.
 */
export function nextPieceStep(input: NextPieceStepInput): PieceNextStep | null {
  if (input.kind === 'reel') return null;
  if (!input.exported) return 'export';
  if (input.uploading) return null;
  if (!input.linked) return input.linkKnown ? 'upload' : null;
  if (!input.hasOverview) return null;
  if (input.metadataMissing.length > 0 || !input.hasLocalThumbnail) return 'generate-packaging';
  if (input.youtubeIssues && input.youtubeIssues.length > 0) return 'upload-packaging';
  return null;
}
