export interface PopoutWindow {
  focus: () => void;
  close: () => void;
  dispose: () => void;
  setTitle: (title: string) => void;
}

interface PopoutOptions {
  title: string;
  bodyClass: string;
  wrapInCard?: boolean;
}

const openWindows = new WeakMap<HTMLElement, PopoutWindow>();

function openPopoutWindow(host: HTMLElement, options: PopoutOptions, onReturn: () => void): PopoutWindow | null {
  const existing = openWindows.get(host);
  if (existing) {
    existing.focus();
    return existing;
  }

  const source = host.ownerDocument;
  const opener = source.defaultView;
  if (!opener) return null;
  const popup = opener.open('', '_blank', 'popup,width=1000,height=800');
  if (!popup) return null;

  const inline = host.parentElement!;
  const page = popup.document;
  page.title = options.title;
  page.documentElement.lang = source.documentElement.lang;
  const sidebarWidth = source.documentElement.style?.getPropertyValue('--sidebar-width');
  if (sidebarWidth) page.documentElement.style?.setProperty('--sidebar-width', sidebarWidth);
  const base = page.createElement('base');
  base.href = source.baseURI;
  page.head.append(base);
  for (const style of source.querySelectorAll('link[rel="stylesheet"], style')) {
    page.head.append(style.cloneNode(true));
  }
  page.body.className = options.bodyClass;
  if (options.wrapInCard) {
    const card = page.createElement('main');
    card.className = 'card';
    page.body.append(card);
    card.append(host);
  } else {
    page.body.append(host);
  }

  const detach = () => {
    if (openWindows.get(host) !== handle) return false;
    openWindows.delete(host);
    popup.removeEventListener('pagehide', returnHost);
    opener.removeEventListener('pagehide', close);
    return true;
  };
  const returnHost = () => {
    if (!detach()) return false;
    // Move the same DOM subtree back before its window goes away.
    inline.append(host);
    onReturn();
    return true;
  };
  const close = () => {
    if (returnHost()) popup.close();
  };
  const handle: PopoutWindow = {
    focus: () => popup.focus(),
    close,
    dispose: () => {
      if (detach()) popup.close();
    },
    setTitle: (title: string) => {
      page.title = title;
    },
  };
  openWindows.set(host, handle);
  opener.addEventListener('pagehide', close);
  popup.addEventListener('pagehide', returnHost);
  return handle;
}

export function openScriptWindow(editor: HTMLElement, title: string, onReturn: () => void) {
  return openPopoutWindow(editor, { title, bodyClass: 'script-window', wrapInCard: true }, onReturn);
}

export function openChatWindow(chat: HTMLElement, title: string, onReturn: () => void) {
  return openPopoutWindow(chat, { title, bodyClass: 'chat-window', wrapInCard: false }, onReturn);
}

export function openDraftWindow(draft: HTMLElement, title: string, onReturn: () => void) {
  return openPopoutWindow(draft, { title, bodyClass: 'script-window draft-window', wrapInCard: true }, onReturn);
}
