import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { VideoPicker, VideoSidebar, ALL_VIDEO_FILTERS } from './VideoFinder';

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

it('groups longforms with their shorts in a collapsible tree like Video Projects', () => {
  const base = {
    publishedAt: '2026-12-01', seconds: 600, privacy: 'public' as const, kindGuessed: false, numbers: null,
    topic: 'unassigned' as const, topic2: 'unassigned' as const, angle: 'unassigned' as const, angle2: 'unassigned' as const, note: '',
  };
  const html = renderToStaticMarkup(createElement(VideoSidebar, {
    videos: [
      { ...base, id: 'lf1', title: 'Longform Title', kind: 'longform', piece: '023 - SDAM & Grief/Longform' },
      { ...base, id: 'sh1', title: 'Short Title', seconds: 40, kind: 'short', piece: '023 - SDAM & Grief/Shorts/023_S01 - Ocean' },
    ],
    selectedId: 'sh1',
    filters: ALL_VIDEO_FILTERS,
    onFiltersChange: () => {},
    videoHref: (id) => `#Channel/Video/${id}`,
  }));
  expect(html).toContain('class="tree-node" open=""');
  expect(html).toContain('class="num">023</span>');
  expect(html).toContain('title="Shorts">1▮</span>');
  expect(html).toContain('short-tree-link active');
});
