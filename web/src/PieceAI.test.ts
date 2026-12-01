import { describe, expect, it } from 'vitest';
import { chatSummary, pieceSendTargets } from './PieceAI';

describe('chatSummary', () => {
  const at = '2026-11-30T00:00:00Z';
  it("says who the chat is with and how many messages, leaving out the app's own lines", () => {
    const run = { ai: 'codex' as const, messages: [{ from: 'john' as const, text: 'hi', at }, { from: 'app' as const, text: 'Claude takes over', at }, { from: 'claude' as const, text: 'ok', at }] };
    expect(chatSummary(run, false)).toBe('ChatGPT · 2 messages');
    expect(chatSummary(run, true)).toBe('ChatGPT · 2 messages · working…');
  });
  it('says when there is no conversation yet', () => {
    expect(chatSummary(null, false)).toBe('no conversation yet');
  });
});

const all = () => true;

describe('pieceSendTargets', () => {
  it('offers a Send to button per AI, outlining the one the conversation is with', () => {
    const t = pieceSendTargets('codex', 'claude', all);
    expect(t.map((x) => x.name)).toEqual(['Claude', 'ChatGPT', 'Gemini']);
    expect(t.filter((x) => x.isDefault).map((x) => x.id)).toEqual(['codex']);
  });

  it('explains that another AI takes over the conversation', () => {
    const claude = pieceSendTargets('codex', 'codex', all).find((x) => x.id === 'claude')!;
    expect(claude.disabled).toBeUndefined();
    expect(claude.title).toContain('Claude takes over from ChatGPT');
    expect(pieceSendTargets('codex', 'codex', all).find((x) => x.id === 'codex')!.title).toBeUndefined();
  });

  it('outlines the chosen AI before there is a conversation', () => {
    const t = pieceSendTargets(null, 'claude', all);
    expect(t.find((x) => x.isDefault)?.id).toBe('claude');
    expect(t.every((x) => !x.title)).toBe(true);
  });

  it("can't send to Gemini or to an AI that isn't installed", () => {
    const t = pieceSendTargets('claude', 'claude', (id) => id !== 'codex');
    expect(t.find((x) => x.id === 'gemini')!.disabled).toContain("can't build CapCut");
    expect(t.find((x) => x.id === 'codex')!.disabled).toBe('ChatGPT is not installed');
    expect(t.find((x) => x.id === 'claude')!.disabled).toBeUndefined();
  });
});
