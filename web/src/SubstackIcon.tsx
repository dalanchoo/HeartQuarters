/** Substack's mark (orange square, two bars and a ribbon), drawn like YouTubeIcon so the two sit the same way. */
export function SubstackIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="substack-icon">
    <rect fill="#ff6719" x="1" y="1" width="22" height="22" rx="5" />
    <path fill="white" d="M6 5.5h12v2.2H6zM6 9.4h12v2.2H6zM6 13.3h12V19l-6-3.2L6 19z" />
  </svg>;
}

/** A compact "open on Substack" link, like YouTubeOpenLink. */
export function SubstackOpenLink({ href }: { href: string }) {
  return <a className="button-link small substack-open-link" href={href} target="_blank" rel="noopener noreferrer" aria-label="Open on Substack" title="Open on Substack">
    <SubstackIcon />
    <span aria-hidden="true">↗</span>
  </a>;
}
