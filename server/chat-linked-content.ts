import { readAnalysisTranscript } from './analytics-context.js';
import { AI_NAMES } from './ai.js';
import { analyticsAnalysis, channelAnalysisReports } from './analytics-analysis.js';
import { checkTopic, readTopicReport, topicLabel } from './channel-research.js';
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

/**
 * The text of a saved Channel report an idea links to, or null when it can't be found.
 * `#Channel/Research/<topic>/<id>` is a topic research report (with its follow-up conversation), and
 * `#Channel/Recommendations/<id>` is a What to Make Next report (its Recommendations, or its Summary).
 */
export function linkedReportText(url: string): string | null {
  let parts: string[];
  try {
    parts = url.split('/').map(decodeURIComponent);
  } catch {
    return null;
  }
  try {
    if (parts[0] === '#Channel' && parts[1] === 'Research' && parts.length === 4) {
      const topic = checkTopic(parts[2]);
      const report = readTopicReport(topic, parts[3]);
      const lines = [`${topicLabel(topic)} research report by ${AI_NAMES[report.ai]} (${report.at.slice(0, 10)})`];
      if (report.focus) lines.push(`Question: ${report.focus}`);
      lines.push('', report.text);
      if (report.messages.length) {
        lines.push('', 'Follow-up conversation:');
        for (const m of report.messages) lines.push('', `${m.from === 'john' ? 'John' : AI_NAMES[m.from]}:`, m.text);
      }
      return lines.join('\n');
    }
    if (parts[0] === '#Channel' && parts[1] === 'Recommendations' && parts.length === 3) {
      const found = channelAnalysisReports().find(r => r.id === parts[2]);
      if (!found) return null;
      const [analysis] = analyticsAnalysis('', found.snapshot, found.id);
      const text = analysis?.recommendations ?? analysis?.summary;
      return text ? `What to Make Next report (snapshot ${found.snapshot})\n\n${text}` : null;
    }
  } catch {
    // A report that was moved to Trash or renamed: report it as not found.
  }
  return null;
}
