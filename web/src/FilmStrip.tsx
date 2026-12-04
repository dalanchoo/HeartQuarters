import { fileStamp, thumbUrl, type FileRef, type RootId } from './api';

interface StripVersion { name: string; path: string; covers: FileRef[] }

/** A version's thumbnail: its Thumbnail\Thumbnail.png (or .jpg), else its first picture, else nothing. */
export function versionThumbnail(version: { covers: FileRef[] }): FileRef | undefined {
  return version.covers.find((c) => /(^|[\\/])Thumbnail[\\/]Thumbnail\.(png|jpe?g|webp)$/i.test(c.path)) ?? version.covers[0];
}

/**
 * Packaging versions or drafts as a contact sheet (DESIGN.md): each thumbnail a frame on the film with its name
 * underneath, the chosen one ringed in red. Clicking a frame chooses it.
 */
export function FilmStrip({ items, chosen, root, label = (v) => v.name, onPick }: {
  items: StripVersion[];
  chosen: string;
  root: RootId;
  label?: (v: StripVersion) => string;
  onPick: (v: StripVersion) => void;
}) {
  return (
    <div className="film-strip">
      {items.map((v) => {
        const thumb = versionThumbnail(v);
        const on = v.name === chosen;
        return (
          <button key={v.path} className={`film-frame${on ? ' active' : ''}`} aria-pressed={on} title={`Show ${label(v)}`} onClick={() => { if (!on) onPick(v); }}>
            {thumb ? <img src={thumbUrl(root, thumb.path, 240, fileStamp(thumb))} alt="" loading="lazy" /> : <span className="film-empty">No Thumbnail</span>}
            <span className="film-label">{label(v)}</span>
          </button>
        );
      })}
    </div>
  );
}
