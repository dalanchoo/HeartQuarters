import { expect, it } from 'vitest';
import { versionThumbnail } from './ProjectsPage';

const file = (path: string) => ({ name: path.split('/').pop() ?? path, path, size: 1, modified: 1 });
const version = (covers: string[]) => ({ name: 'V01', path: 'P/Packaging/V01', docs: [], notes: null, covers: covers.map(file) });

it('picks the Thumbnail.png inside a version for its film-strip frame', () => {
  const v = version(['P/Packaging/V01/Thumbnail/Backups/old.png', 'P/Packaging/V01/Thumbnail/Thumbnail.png']);
  expect(versionThumbnail(v)?.path).toBe('P/Packaging/V01/Thumbnail/Thumbnail.png');
});

it('also finds a .jpg thumbnail and Windows-style paths', () => {
  const v = version(['P\\Packaging\\V01\\cover.png', 'P\\Packaging\\V01\\Thumbnail\\Thumbnail.jpg']);
  expect(versionThumbnail(v)?.path).toBe('P\\Packaging\\V01\\Thumbnail\\Thumbnail.jpg');
});

it('falls back to the first picture, or nothing when the version has none', () => {
  expect(versionThumbnail(version(['P/Packaging/V01/cover.png']))?.path).toBe('P/Packaging/V01/cover.png');
  expect(versionThumbnail(version([]))).toBeUndefined();
});
