// "Draft" in View and Compare Packaging: the packaging Generate Packaging made for the chosen pair (title,
// description, hashtags, tags, pinned comment, thumbnail text) and one of its draft images. It comes first in the
// menus, like a V00, and is never changed or sent to YouTube directly: John copies it into an unlocked version first.
import type { BriefChoice, BriefPick, DraftConversation, FileRef } from './api';
import { splitHashtags } from './youtubePackaging';

/** Whether the saved choice is still one of the current top 3 (an old choice is for an earlier brief). */
export function isCurrentChoice(choice: BriefChoice | null, picks: BriefPick[] | null): boolean {
  const pick = choice && picks?.[choice.index];
  return !!pick && JSON.stringify(pick) === JSON.stringify(choice?.pick);
}

/** The Draft as a YouTube.md-style text, so it compares and copies like any version's file. */
export function draftText(pick: BriefPick): string {
  const parts = splitHashtags(pick.description ?? '');
  const fields = [
    { label: 'Title', value: pick.title },
    { label: 'Description', value: parts.description },
    { label: 'Hashtags', value: parts.hashtags },
    { label: 'Tags', value: pick.tags },
    { label: 'Pinned Comment', value: pick.pinnedComment },
    { label: 'Thumbnail text', value: pick.thumbnailText.toUpperCase() },
    // The channel's usual YouTube settings (John, 2026-11-17): English (US), not made for kids, no altered content.
    { label: 'Video language', value: 'en-US' },
    { label: 'Made for kids', value: 'No' },
    { label: 'Altered content', value: 'No' },
  ].filter((f): f is { label: string; value: string } => !!f.value);
  return fields.map((f) => `## ${f.label}\n${f.value}`).join('\n\n') + '\n';
}

export type DraftImage = FileRef & { label: string; pick: BriefPick | null };

/** All draft images made across every conversation, newest first, each with the pair it was made for. */
export function draftImages(conversations: DraftConversation[]): DraftImage[] {
  const made = conversations
    .flatMap((c, ci) => c.images.map((image, ii) => ({ ...image, label: `${c.name} · Round ${image.name.replace(/\.[^.]+$/, '')}`, pick: c.pick, order: ci * 1000 + ii })));
  return made.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0) || b.order - a.order).map(({ order: _order, ...image }) => image);
}

function parseDraftName(name: string): { ai: string; num: number } | null {
  const match = name.trim().match(/^(.+?)\s+(\d+)$/);
  if (!match) return null;
  return { ai: match[1].toLowerCase(), num: Number(match[2]) };
}

function aiColumnRank(ai: string): number {
  if (ai === 'chatgpt') return 0;
  if (ai === 'gemini') return 1;
  return 2;
}

/** Orders draft conversations by round number ascending (01, 02, 03...), with ChatGPT before Gemini. */
export function orderDraftConversations(conversations: DraftConversation[]): DraftConversation[] {
  return [...conversations].sort((a, b) => {
    const ap = parseDraftName(a.name);
    const bp = parseDraftName(b.name);
    if (ap && bp) {
      return ap.num - bp.num || aiColumnRank(ap.ai) - aiColumnRank(bp.ai) || a.name.localeCompare(b.name, undefined, { numeric: true });
    }
    if (ap) return -1;
    if (bp) return 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  });
}
