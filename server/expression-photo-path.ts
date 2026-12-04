import fs from 'node:fs';
import { safeResolve } from './config.js';

/** Project-owned copies continue working when the library photo is removed. */
export function resolveExpressionPhoto(photo: string): string {
  return photo.startsWith('project:') ? safeResolve('projects', photo.slice(8)) : safeResolve('expressions', photo);
}

/** User-selected reference photos must be images in the Expressions library. */
export function checkedLibraryReference(value: unknown): { name: string; full: string } {
  if (typeof value !== 'string' || !/\.(png|jpe?g|webp)$/i.test(value)) throw new Error('Choose a reference photo from Expressions.');
  const full = safeResolve('expressions', value);
  if (!fs.statSync(full, { throwIfNoEntry: false })?.isFile()) throw new Error('That reference photo is no longer in Expressions.');
  return { name: value, full };
}
