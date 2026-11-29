import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText, replaceHash } from './api';

describe('replaceHash', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('updates history and dispatches hq-hash-replace when hash changes', () => {
    const replaceState = vi.fn();
    const dispatchEvent = vi.fn();
    vi.stubGlobal('location', { hash: '#Chat/old' });
    vi.stubGlobal('history', { replaceState });
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal('Event', class { constructor(public type: string) {} });

    replaceHash('#Chat/new');

    expect(replaceState).toHaveBeenCalledWith(null, '', '#Chat/new');
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect((dispatchEvent.mock.calls[0][0] as { type: string }).type).toBe('hq-hash-replace');
  });

  it('does nothing when the hash already matches', () => {
    const replaceState = vi.fn();
    const dispatchEvent = vi.fn();
    vi.stubGlobal('location', { hash: '#Chat/same' });
    vi.stubGlobal('history', { replaceState });
    vi.stubGlobal('window', { dispatchEvent });

    replaceHash('#Chat/same');

    expect(replaceState).not.toHaveBeenCalled();
    expect(dispatchEvent).not.toHaveBeenCalled();
  });
});

describe('copyText', () => {
  it('uses the supplied page clipboard and fallback instead of the main document', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const page = { defaultView: { navigator: { clipboard: { writeText } } } } as unknown as Document;

    expect(await copyText('hello', page)).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');

    const area = { value: '', style: { position: '', opacity: '' }, select: vi.fn(), remove: vi.fn() };
    const appendChild = vi.fn();
    const execCommand = vi.fn().mockReturnValue(true);
    const fallbackPage = {
      defaultView: { navigator: { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('not focused')) } } },
      createElement: vi.fn(() => area),
      body: { appendChild },
      execCommand,
    } as unknown as Document;

    expect(await copyText('fallback', fallbackPage)).toBe(true);
    expect(area.value).toBe('fallback');
    expect(appendChild).toHaveBeenCalledWith(area);
    expect(area.select).toHaveBeenCalled();
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(area.remove).toHaveBeenCalled();
  });
});
