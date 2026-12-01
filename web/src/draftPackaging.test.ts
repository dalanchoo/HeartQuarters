import { describe, expect, it } from 'vitest';
import { draftImages, draftText, isCurrentChoice, orderDraftConversations } from './draftPackaging';
import type { BriefChoice, BriefPick, DraftConversation } from './api';

const PICK = { title: 'T', thumbnailText: 'Remember me?', accent: 'ME?', expression: 'Positive > Warmth', background: 'dark', why: 'w', backedBy: [], description: 'About it.\n\n#SDAM #Memory', tags: 'a, b', pinnedComment: 'Question?' } as BriefPick;
const choice: BriefChoice = { pick: PICK, index: 0, photo: null };
const img = (name: string, modified: number) => ({ name, path: `D/${name}`, size: 1, modified });

describe('the Draft', () => {
  it("is written like a YouTube.md, with the hashtags in their own field", () => {
    const settings = '\n\n## Video language\nen-US\n\n## Made for kids\nNo\n\n## Altered content\nNo\n';
    expect(draftText(PICK)).toBe('## Title\nT\n\n## Description\nAbout it.\n\n## Hashtags\n#SDAM #Memory\n\n## Tags\na, b\n\n## Pinned Comment\nQuestion?\n\n## Thumbnail text\nREMEMBER ME?' + settings);
    expect(draftText({ ...PICK, description: undefined, tags: undefined, pinnedComment: undefined })).toBe('## Title\nT\n\n## Thumbnail text\nREMEMBER ME?' + settings);
  });
  it('lists all draft images newest first across pairs, carrying each image’s pair', () => {
    const otherPick = { ...PICK, title: 'Other' };
    const conversations = [
      { name: 'ChatGPT 01', path: 'c1', images: [img('01.png', 10), img('02.png', 30)], requests: null, pick: PICK, photo: null },
      { name: 'Gemini 01', path: 'g1', images: [img('01.png', 20)], requests: null, pick: PICK, photo: null },
      { name: 'ChatGPT 02', path: 'c2', images: [img('01.png', 99)], requests: null, pick: otherPick, photo: null },
    ] as DraftConversation[];
    const list = draftImages(conversations);
    expect(list.map((i) => i.label)).toEqual(['ChatGPT 02 · Round 01', 'ChatGPT 01 · Round 02', 'Gemini 01 · Round 01', 'ChatGPT 01 · Round 01']);
    expect(list.map((i) => i.pick?.title)).toEqual(['Other', 'T', 'T', 'T']);
  });
  it('is only offered for a choice that is still in the top 3', () => {
    expect(isCurrentChoice(choice, [PICK])).toBe(true);
    expect(isCurrentChoice(choice, [{ ...PICK, title: 'New' }])).toBe(false);
    expect(isCurrentChoice(null, [PICK])).toBe(false);
  });
  it('orders draft conversations by number (01, 02, 03...) with ChatGPT before Gemini', () => {
    const convs = ['ChatGPT 01', 'ChatGPT 02', 'ChatGPT 03', 'Gemini 01', 'Gemini 02', 'Gemini 03'].map(
      (name) => ({ name, path: name, images: [], requests: null, pick: null, photo: null }) as DraftConversation,
    );
    expect(orderDraftConversations(convs).map((c) => c.name)).toEqual([
      'ChatGPT 01', 'Gemini 01',
      'ChatGPT 02', 'Gemini 02',
      'ChatGPT 03', 'Gemini 03',
    ]);
  });
});
