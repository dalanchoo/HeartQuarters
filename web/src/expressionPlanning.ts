import type { ExpressionCategory, ExpressionPhoto } from './api';

const KEY = 'hq-expression-reference-photos';
export type CategoryOption = { value: string; label: string; disabled?: boolean };
export function filterCategoryOptions(options: CategoryOption[], query: string): CategoryOption[] {
  const term = query.trim().toLocaleLowerCase();
  return options.filter(option => option.label.toLocaleLowerCase().includes(term));
}
export function nextCategoryIndex(options: CategoryOption[], current: number, direction: 1 | -1): number {
  for (let index = current + direction; index >= 0 && index < options.length; index += direction) if (!options[index].disabled) return index;
  return current >= 0 && current < options.length && !options[current].disabled ? current : -1;
}
export function readReferences(storage: Pick<Storage, 'getItem'>): string[] {
  try { const value: unknown = JSON.parse(storage.getItem(KEY) ?? '[]'); return Array.isArray(value) ? [...new Set(value.filter((p): p is string => typeof p === 'string'))] : []; } catch { return []; }
}
export function saveReferences(storage: Pick<Storage, 'setItem'>, paths: string[]): void { storage.setItem(KEY, JSON.stringify([...new Set(paths)])); }

/** The likeness photos last picked in Generate & Review, remembered in this browser (at most five). */
const CHOSEN_KEY = 'hq-likeness-chosen';
export function readChosenLikeness(storage: Pick<Storage, 'getItem'>): string[] {
  try { const value: unknown = JSON.parse(storage.getItem(CHOSEN_KEY) ?? '[]'); return Array.isArray(value) ? [...new Set(value.filter((p): p is string => typeof p === 'string'))].slice(0, 5) : []; } catch { return []; }
}
export function saveChosenLikeness(storage: Pick<Storage, 'setItem'>, paths: string[]): void { try { storage.setItem(CHOSEN_KEY, JSON.stringify([...new Set(paths)].slice(0, 5))); } catch { /* only a convenience */ } }

export function generationCategories(categories: ExpressionCategory[]): ExpressionCategory[] {
  const parents = new Set(categories.map(c => c.parent));
  return categories.filter(c => !!c.path && !parents.has(c.path));
}

export function generationCategoryOnSwitch(categories: ExpressionCategory[], libraryPath: string, previous: string): string {
  return generationCategories(categories).some(c => c.path === libraryPath) ? libraryPath : previous;
}

export function readyCandidateCount(jobs: { state: string }[]): number {
  return jobs.filter(job => job.state === 'ready').length;
}

/** A starting suggestion, not an assessment of whether existing photos are good. */
export function suggestedCategories(categories: ExpressionCategory[]): ExpressionCategory[] {
  const useful = /^(curiosity|confusion|skepticism|concern|surprise|thinking|joy|sadness|confidence|disbelief|frustration|warmth)$/i;
  const parents = new Set(categories.map((c) => c.parent));
  return categories.filter((c) => c.path && !parents.has(c.path) && useful.test(c.name) && c.ownCount < 5)
    .sort((a, b) => a.ownCount - b.ownCount || a.name.localeCompare(b.name)).slice(0, 12);
}

export function filterSelectablePhotos(photos: ExpressionPhoto[], stars: string[], filter: { scope: 'starred' | 'all'; category: string | string[]; query: string; attributes?: string[]; excludeAttributes?: string[]; includeSub?: boolean }): ExpressionPhoto[] {
  const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '').replace(/lookingoffcamera/g, 'lookoffcamera').replace(/lookingatcamera/g, 'lookatcamera');
  const term = normalize(filter.query); const starred = new Set(stars);
  const hasAttribute = (photo: ExpressionPhoto, attribute: string) => photo.tags.some(tag => !tag.disconfirmed && tag.tag.toLowerCase() === attribute.toLowerCase());
  const categories = Array.isArray(filter.category) ? filter.category : [filter.category];
  return photos.filter(photo => (filter.scope === 'all' || starred.has(photo.path)) && (filter.attributes ?? []).every(attribute => !attribute || hasAttribute(photo, attribute)) && (filter.excludeAttributes ?? []).every(attribute => !attribute || !hasAttribute(photo, attribute)) && (!categories.length || categories.some(category => category === '*' || photo.category === category || (filter.includeSub !== false && photo.category.startsWith(category + '/')))) && (!term || normalize([photo.name, photo.category, ...photo.tags.filter(t => !t.disconfirmed).map(t => t.tag)].join(' ')).includes(term)));
}

/** Keep the open photo by its path even if its updated tags remove it from the current results. */
export function openPhotoSelection(all: ExpressionPhoto[], shown: ExpressionPhoto[], path: string | null): { photo: ExpressionPhoto | undefined; index: number } {
  return { photo: all.find(photo => photo.path === path), index: shown.findIndex(photo => photo.path === path) };
}
