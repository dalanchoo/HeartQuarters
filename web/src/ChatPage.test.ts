import { describe, expect, it } from 'vitest';
import { chatDefaultAi, isChatSendShortcut } from './ChatPage';

describe('default chat AI', () => {
  const messages = [{ from: 'claude' }, { from: 'codex' }, { from: 'john' }] as const;

  it('uses the latest AI reply in the conversation', () => {
    expect(chatDefaultAi(messages, undefined, 'claude')).toBe('codex');
  });

  it('keeps the AI chosen for the current send', () => {
    expect(chatDefaultAi(messages, 'gemini', 'claude')).toBe('gemini');
  });

  it('uses the first available AI for a conversation without replies', () => {
    expect(chatDefaultAi([], undefined, 'gemini')).toBe('gemini');
    expect(chatDefaultAi([{ from: 'john' }], undefined, undefined)).toBeUndefined();
  });
});

describe('send from the chat composer', () => {
  const enter = { key: 'Enter', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };

  it('sends only on plain Enter outside text composition', () => {
    expect(isChatSendShortcut(enter, false)).toBe(true);
    expect(isChatSendShortcut(enter, true)).toBe(false);
    expect(isChatSendShortcut({ ...enter, key: 'a' }, false)).toBe(false);
    for (const modifier of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey'] as const) {
      expect(isChatSendShortcut({ ...enter, [modifier]: true }, false)).toBe(false);
    }
  });
});
