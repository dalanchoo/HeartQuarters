import type { ExpressionCategory, ExpressionPhoto } from './api';
import { matchesExpressionOrigin, matchesMotionFilter } from '../../server/expression-origin';
import { emptyPhotoFilters, ExpressionPhotoFilters, selectedAttributes, type PhotoFilters } from './ExpressionPhotoFilters';
import { threeAiDisagreements } from './expressionAttributes';
import { expressionCategoryNames, reviewExpressionFolder, type FolderReviewMode } from './expressionFolderReview';
import { filterSelectablePhotos } from './expressionPlanning';
import { matchesMarkFilter, matchesRatingFilter, type RatingChoice } from './expressionRating';
import { PhotoMarkFilters } from './PhotoMarks';

type LibraryFilters = {
  attributes: PhotoFilters;
  query: string;
  marks: { starred: boolean; reference: boolean; ratings: RatingChoice[] };
  origin: 'all' | 'real' | 'ai';
  motion: 'all' | 'motion' | 'still';
  assessment: 'all' | 'three-ais' | 'not-three-ais';
  reviewFolders: 'all' | FolderReviewMode;
  conflictsOnly: boolean;
};

export const emptyLibraryFilters: LibraryFilters = {
  attributes: emptyPhotoFilters,
  query: '',
  marks: { starred: false, reference: false, ratings: [] },
  origin: 'all',
  motion: 'all',
  assessment: 'all',
  reviewFolders: 'all',
  conflictsOnly: false,
};

export function filterLibraryPhotos(photos: ExpressionPhoto[], filters: LibraryFilters, categories: string[], includeSub: boolean, stars: string[], references: string[], categoryNames: ReturnType<typeof expressionCategoryNames>, keptInView: string[] = []) {
  const { include, exclude } = selectedAttributes(filters.attributes);
  return filterSelectablePhotos(photos, [], { scope: 'all', category: categories, includeSub, query: filters.query, attributes: include, excludeAttributes: exclude }).filter(photo =>
    (keptInView.includes(photo.path) || (matchesMarkFilter(photo.path, filters.marks, stars, references) && matchesRatingFilter(photo, filters.marks.ratings)))
    && matchesExpressionOrigin(photo, filters.origin)
    && matchesMotionFilter(photo, filters.motion)
    && (filters.assessment === 'all' || !!photo.assessedByThreeAIs === (filters.assessment === 'three-ais'))
    && (!filters.conflictsOnly || threeAiDisagreements(photo).length > 0)
    && (filters.reviewFolders === 'all' || reviewExpressionFolder(photo, categoryNames, filters.reviewFolders) !== null),
  );
}

export function ExpressionLibraryFilters({ categories, filters, onChange }: {
  categories: ExpressionCategory[];
  filters: LibraryFilters;
  onChange: (filters: LibraryFilters) => void;
}) {
  return <>
    <div className="generation-photo-filters expression-library-filters">
      <div className="photo-mark-filter-field"><span>Show Only</span><PhotoMarkFilters {...filters.marks} onChange={marks => onChange({ ...filters, marks })} /></div>
      <ExpressionPhotoFilters categories={categories} filters={filters.attributes} onChange={attributes => onChange({ ...filters, attributes })} />
      <label>Photo Type <select value={filters.origin} onChange={e => onChange({ ...filters, origin: e.target.value as LibraryFilters['origin'] })}><option value="all">All Photos</option><option value="real">Real / Unmarked Photos</option><option value="ai">AI Photos</option></select></label>
      <label>Motion Image <select value={filters.motion} onChange={e => onChange({ ...filters, motion: e.target.value as LibraryFilters['motion'] })}><option value="all">All Photos</option><option value="motion">Motion Images Only</option><option value="still">Still Photos Only</option></select></label>
      <label>Assessment <select value={filters.assessment} onChange={e => onChange({ ...filters, assessment: e.target.value as LibraryFilters['assessment'] })}><option value="all">All Photos</option><option value="three-ais">Assessed by All Three AIs</option><option value="not-three-ais">Not Assessed by All Three AIs</option></select></label>
    </div>
    <div className="expression-review-row">
      <label className="expression-review-filter">Folder Review <select value={filters.reviewFolders} onChange={e => onChange({ ...filters, reviewFolders: e.target.value as LibraryFilters['reviewFolders'] })}><option value="all">All Photos</option><option value="missing">Folder Expression Not Among Guesses</option><option value="higher">Another Expression Has a Higher Score</option></select></label>
      <label className="small-label"><input type="checkbox" checked={filters.conflictsOnly} onChange={e => onChange({ ...filters, conflictsOnly: e.target.checked })} /> 3-AI Disconfirmed / Removed</label>
    </div>
    {filters.reviewFolders !== 'all' && <p className="muted">{filters.reviewFolders === 'missing' ? 'Shows photos with recorded expression guesses, but none matching the folder. Photos without expression guesses are not included.' : 'Shows photos where the folder expression and another expression have scores, and the other score is higher. Photos without comparable scores are not included.'} Other filters still apply. AI guesses can be wrong.</p>}
  </>;
}
