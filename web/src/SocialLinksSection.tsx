import { useEffect, useState } from 'react';
import { getJson, postJson } from './api';
import type { SocialLinks, SocialPlatform } from '../../server/social-links';

const LABELS: Record<SocialPlatform, { name: string; placeholder: string }> = {
  instagram: { name: 'Instagram', placeholder: 'https://www.instagram.com/reel/...' },
  tiktok: { name: 'TikTok', placeholder: 'https://www.tiktok.com/@.../video/...' },
};

function summaryStatus(value: string | null): string {
  if (!value) return 'Not Posted';
  if (value === 'skip') return 'Skipped';
  return 'Linked';
}

/** Tracks Instagram Link.txt and TikTok Link.txt in a Short's Drive folder. */
export function SocialLinksSection({ piecePath, enabled = true }: { piecePath: string; enabled?: boolean }) {
  const [links, setLinks] = useState<SocialLinks | null>(null);
  const [drafts, setDrafts] = useState<Record<SocialPlatform, string>>({ instagram: '', tiktok: '' });
  const [busy, setBusy] = useState<SocialPlatform | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getJson<SocialLinks>(`/api/social-links?piece=${encodeURIComponent(piecePath)}`).then(
      (data) => {
        if (cancelled) return;
        setLinks(data);
        setDrafts({
          instagram: data.instagram && data.instagram !== 'skip' ? data.instagram : '',
          tiktok: data.tiktok && data.tiktok !== 'skip' ? data.tiktok : '',
        });
      },
      (e: Error) => { if (!cancelled) setError(e.message); },
    );
    return () => { cancelled = true; };
  }, [piecePath, enabled]);

  const save = async (platform: SocialPlatform, value: string) => {
    setBusy(platform);
    setError('');
    try {
      const updated = await postJson<SocialLinks>('/api/social-links', { piece: piecePath, platform, value });
      setLinks(updated);
      const next = updated[platform];
      setDrafts((prev) => ({ ...prev, [platform]: next && next !== 'skip' ? next : '' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const summaryText = links
    ? `Instagram: ${summaryStatus(links.instagram)} · TikTok: ${summaryStatus(links.tiktok)}`
    : 'Instagram & TikTok';

  return (
    <details className="yt-section">
      <summary>
        Cross-Post <span className="muted">{summaryText}</span>
      </summary>
      <div className="yt-linkbar" style={{ display: 'grid', gap: '0.45rem', marginTop: '0.45rem', marginBottom: 0 }}>
        {(['instagram', 'tiktok'] as const).map((platform) => {
          const current = links?.[platform] ?? null;
          const draft = drafts[platform];
          const isSkipped = current === 'skip';
          const isLinked = !!current && !isSkipped;
          const unchanged = isLinked ? draft.trim() === current : !draft.trim();
          const isBusy = busy !== null;

          return (
            <div className="yt-linkbar-row" key={platform}>
              <strong style={{ minWidth: '5.5rem', fontSize: '0.9rem' }}>{LABELS[platform].name}</strong>
              <input
                type="url"
                style={{ flex: '1 1 16rem', minWidth: '12rem' }}
                placeholder={isSkipped ? 'Skipped' : LABELS[platform].placeholder}
                value={draft}
                disabled={isBusy}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [platform]: e.target.value }))}
              />
              <button
                className="small"
                disabled={isBusy || !draft.trim() || unchanged}
                onClick={() => void save(platform, draft)}
              >
                {isLinked ? 'Change Link' : 'Save Link'}
              </button>
              {!isSkipped && (
                <button
                  className="small"
                  disabled={isBusy}
                  onClick={() => void save(platform, 'skip')}
                  title="Mark this Short as not needed on this platform"
                >
                  Skip
                </button>
              )}
              {current && (
                <button
                  className="small"
                  disabled={isBusy}
                  onClick={() => void save(platform, '')}
                >
                  Clear
                </button>
              )}
              {isLinked && (
                <a className="button-link small" href={current} target="_blank" rel="noreferrer">
                  Open ↗
                </a>
              )}
            </div>
          );
        })}
        {error && <p className="error" style={{ margin: '0.2rem 0 0' }}>{error}</p>}
      </div>
    </details>
  );
}
