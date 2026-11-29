import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { VideoPicker } from './VideoFinder';

it('shows the shared search and facets while omitting Kind for a Longform-only picker', () => {
  const props = { videos: [], busy: false, action: 'Link Video', onPick: async () => true };
  const general = renderToStaticMarkup(createElement(VideoPicker, props));
  const longform = renderToStaticMarkup(createElement(VideoPicker, { ...props, hideKind: true }));
  expect(general).toContain('>All Videos</option>');
  expect(longform).not.toContain('>All Videos</option>');
  expect(longform).toContain('placeholder="Project name or YouTube title"');
  expect(longform).toContain('>All Topics</option>');
  expect(longform).toContain('>All Angles</option>');
  expect(longform).toMatch(/<button[^>]*disabled=""[^>]*>Link Video<\/button>/);
});
