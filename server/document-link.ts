/** Only web and email links can be opened or written to a document. */
export function documentLinkUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    if (url.protocol === 'mailto:' && url.pathname) return url.href;
  } catch {
    // An invalid URL leaves the text unlinked.
  }
  return null;
}
