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
  it('writes formatted and plain versions to the editor window clipboard', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    class ClipboardItem {
      constructor(public types: Record<string, Blob>) {}
    }
    const page = { defaultView: { ClipboardItem, navigator: { clipboard: { write } } } } as unknown as Document;
    const html = '<p>First paragraph</p><p><strong>Second paragraph</strong></p>';
    const text = 'First paragraph\n\nSecond paragraph';

    expect(await copyText(text, page, html)).toBe(true);
    const [item] = write.mock.calls[0][0] as ClipboardItem[];
    expect(await item.types['text/plain'].text()).toBe(text);
    expect(await item.types['text/html'].text()).toBe(html);
  });

  it('keeps rich formatting when using the copy event fallback', async () => {
    let listener: ((event: ClipboardEvent) => void) | undefined;
    const setData = vi.fn();
    const preventDefault = vi.fn();
    const area = {
      value: '', style: {}, select: vi.fn(), remove: vi.fn(),
      addEventListener: (_name: string, fn: (event: ClipboardEvent) => void) => { listener = fn; },
    };
    const page = {
      defaultView: {},
      createElement: () => area,
      body: { appendChild: vi.fn() },
      execCommand: () => { listener?.({ clipboardData: { setData }, preventDefault } as unknown as ClipboardEvent); return true; },
    } as unknown as Document;
    expect(await copyText('Bold', page, '<p><b>Bold</b></p>')).toBe(true);
    expect(setData).toHaveBeenCalledWith('text/plain', 'Bold');
    expect(setData).toHaveBeenCalledWith('text/html', '<p><b>Bold</b></p>');
    expect(preventDefault).toHaveBeenCalled();
    expect(area.remove).toHaveBeenCalled();
  });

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
