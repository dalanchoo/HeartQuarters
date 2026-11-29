import { readAnalysisTranscript } from './analytics-context.js';
import { substackDraftText } from './writing.js';

/**
 * The video pieces a HeartQuarters `#Videos/` link may point to, most likely first. It is the reverse of
 * `videoProjectsHash` in web/src/channelRows.ts: `#Videos/<project>` is a project (its Longform, or the
 * project itself for a standalone Short), and `#Videos/<project>/<piece>` is a Short inside a project.
 */
export function linkedPieces(url: string): string[] {
  if (!url.startsWith('#Videos/')) return [];
  let parts: string[];
  try {
    parts = url.slice('#Videos/'.length).split('/').map(decodeURIComponent).filter(Boolean);
  } catch {
    return [];
  }
  if (parts.length === 0) return [];
  if (parts.length > 1) return [parts[parts.length - 1]];
  return [`${parts[0]}/Longform`, parts[0]];
}

/** A linked video's transcript (or its script when there is no transcript), or null when none is found. */
export async function linkedTranscript(url: string): Promise<{ text: string; source: 'transcript' | 'script' } | null> {
  for (const piece of linkedPieces(url)) {
    try {
      const found = await readAnalysisTranscript(piece);
      if (found) return found;
    } catch {
      // A link to a video that was renamed or moved: try the next guess, then give up quietly.
    }
  }
  return null;
}

/** A linked local Substack entry's main .docx draft text, or null when none is found. */
export async function linkedSubstackText(url: string): Promise<string | null> {
  if (!url.startsWith('#Substack/')) return null;
  let id: string;
  try {
    id = decodeURIComponent(url.slice('#Substack/'.length));
  } catch {
    return null;
  }
  try {
    return await substackDraftText(id);
  } catch {
    return null;
  }
}
