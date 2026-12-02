import { useState } from 'react';
import { getJson, postJson } from './api';
import { AssetsBody, type AssetSaver } from './AssetsSection';
import type { RelatedPiece } from '../../server/writing-media';

/**
 * Video Assets of a writing: the B-Roll, motion graphics, audio and transcripts of the videos it is linked to, played in
 * place like on Video Projects. Nothing is copied until John asks: Save Still saves the frame he paused on as a PNG,
 * and Copy Clip copies one clip, both into the writing's Media folder (server/writing-media.ts).
 */
export function WritingAssets({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [pieces, setPieces] = useState<RelatedPiece[] | null>(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState('');
  const load = () => {
    setError('');
    getJson<RelatedPiece[]>(`/api/writing/related-pieces?id=${encodeURIComponent(id)}`).then(
      (list) => { setPieces(list); setChosen((now) => (list.some((p) => p.piece === now) ? now : list[0]?.piece ?? '')); },
      (e: Error) => setError(e.message),
    );
  };
  const saver: AssetSaver = {
    still: async (file, seconds) => { const r = await postJson<{ name: string }>('/api/writing/still', { id, file: file.path, seconds }); onSaved(); return r.name; },
    clip: async (file) => { const r = await postJson<{ name: string }>('/api/writing/clip', { id, file: file.path }); onSaved(); return r.name; },
  };
  const label = (p: RelatedPiece) => `${p.label} · ${p.kind === 'longform' ? 'Longform' : p.name}`;
  return (
    <details className="yt-section" onToggle={(e) => { if (e.currentTarget.open) load(); }}>
      <summary>Video Assets</summary>
      {error && <p className="error">{error}</p>}
      {pieces?.length === 0 && <p className="muted">Link a related video above to use its B-Roll and other assets here.</p>}
      {pieces && pieces.length > 0 && (
        <>
          <label className="asset-picker small-text">Video{' '}
            <select value={chosen} onChange={(e) => setChosen(e.target.value)}>{pieces.map((p) => <option key={p.piece} value={p.piece}>{label(p)}</option>)}</select>
          </label>
          {chosen && <AssetsBody key={chosen} piece={chosen} save={saver} />}
        </>
      )}
    </details>
  );
}
