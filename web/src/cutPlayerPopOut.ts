type DocumentPictureInPicture = {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
};

export function cutPlayerPopOut() {
  if (typeof window === 'undefined') return;
  return (window as Window & { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture;
}

/** Keep the same React portal and media element in either document. */
export function moveCutPlayer(player: HTMLElement, home: HTMLElement, popup: Window, onReturn: () => void) {
  const source = player.ownerDocument;
  const target = popup.document;
  for (const node of source.head.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style')) {
    const copy = target.importNode(node, true);
    if (node.tagName === 'LINK') (copy as HTMLLinkElement).href = (node as HTMLLinkElement).href;
    target.head.append(copy);
  }
  target.title = 'HeartQuarters Video Player';
  const base = target.createElement('base');
  base.href = source.baseURI;
  target.head.prepend(base);
  target.documentElement.classList.add('cut-player-window');
  target.body.classList.add('cut-player-window');
  popup.addEventListener('pagehide', () => {
    if (!home.isConnected) return;
    home.append(player);
    onReturn();
  }, { once: true });
  target.body.append(player);
}
