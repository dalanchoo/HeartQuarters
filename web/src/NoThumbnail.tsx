/**
 * The empty thumbnail Video Projects shows where a video has none: a dark frame with the ▧ icon and "No thumbnail".
 * `ratio` is the frame's shape (a video's thumbnail is 16 / 9; a Substack thumbnail is 1200 / 630); `width` limits how
 * wide it is, like the thumbnails beside it.
 */
export function NoThumbnail({ ratio = '16 / 9', width }: { ratio?: string; width?: number | string }) {
  return (
    <div className="no-thumbnail" style={{ aspectRatio: ratio, ...(width ? { maxWidth: width } : {}) }}>
      <span className="video-preview-placeholder">
        <span aria-hidden="true">▧</span>
        <span>No thumbnail</span>
      </span>
    </div>
  );
}
