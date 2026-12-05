import { describe, expect, it, vi } from 'vitest';
import { moveCutPlayer } from './cutPlayerPopOut';

function setup(connected = true) {
  const style = { tagName: 'STYLE' };
  const link = { tagName: 'LINK', href: 'http://localhost/assets/player.css' };
  const home = { isConnected: connected, append: vi.fn() };
  const host = { ownerDocument: { baseURI: 'http://localhost/', head: { querySelectorAll: () => [style, link] } } };
  const nextDocument = {
    title: '',
    importNode: vi.fn((node: typeof style | typeof link) => ({ tagName: node.tagName })),
    createElement: vi.fn(() => ({ href: '' })),
    head: { append: vi.fn(), prepend: vi.fn() },
    documentElement: { classList: { add: vi.fn() } },
    body: { classList: { add: vi.fn() }, append: vi.fn() },
  };
  const popup = Object.assign(new EventTarget(), { document: nextDocument });
  const onReturn = vi.fn();
  moveCutPlayer(host as unknown as HTMLElement, home as unknown as HTMLElement, popup as unknown as Window, onReturn);
  return { host, home, popup, nextDocument, onReturn };
}

describe('cut player pop-out', () => {
  it('carries styles and returns the same player exactly once when closed', () => {
    const { host, home, popup, nextDocument, onReturn } = setup();
    expect(nextDocument.head.append).toHaveBeenCalledWith({ tagName: 'LINK', href: 'http://localhost/assets/player.css' });
    expect(nextDocument.head.prepend).toHaveBeenCalledWith({ href: 'http://localhost/' });
    expect(nextDocument.body.append).toHaveBeenCalledWith(host);
    popup.dispatchEvent(new Event('pagehide'));
    popup.dispatchEvent(new Event('pagehide'));
    expect(home.append).toHaveBeenCalledExactlyOnceWith(host);
    expect(onReturn).toHaveBeenCalledOnce();
  });

  it('does not dock a player into a version the user has left', () => {
    const { home, popup, onReturn } = setup(false);
    popup.dispatchEvent(new Event('pagehide'));
    expect(home.append).not.toHaveBeenCalled();
    expect(onReturn).not.toHaveBeenCalled();
  });
});
