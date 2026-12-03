import { useId, useState, type ReactNode } from 'react';
import { ANGLE_LABELS, TOPIC_LABELS } from './videoProfile';
import { channelRows, rowName, type RowFilters } from './channelRows';
import type { ChannelVideo } from '../../server/channel-videos';

export type VideoFacets = Pick<RowFilters, 'kind' | 'topic' | 'angle'>;
export type VideoSearchFilters = Pick<RowFilters, 'kind' | 'topic' | 'angle' | 'text'>;

export const ALL_VIDEO_FACETS: VideoFacets = { kind: 'all', topic: 'all', angle: 'all' };
export const ALL_VIDEO_FILTERS: VideoSearchFilters = { ...ALL_VIDEO_FACETS, text: '' };

function splitNumberAndTitle(name: string): { num?: string; title: string } {
  const m = /^(\d+[A-Za-z]?)\s*-\s*(.+)$/.exec(name.trim());
  return m ? { num: m[1], title: m[2] } : { title: name };
}

type VideoGroup =
  | { kind: 'project'; id: string; label: string; longform?: ChannelVideo; shorts: ChannelVideo[] }
  | { kind: 'leaf'; video: ChannelVideo };

function groupSidebarVideos(videos: ChannelVideo[]): VideoGroup[] {
  const groups: VideoGroup[] = [];
  const byProject = new Map<string, Extract<VideoGroup, { kind: 'project' }>>();
  const getProject = (id: string, label: string) => {
    let group = byProject.get(id);
    if (!group) {
      group = { kind: 'project', id, label, shorts: [] };
      byProject.set(id, group);
      groups.push(group);
    }
    return group;
  };
  for (const video of videos) {
    const piece = video.piece;
    if (!piece) {
      groups.push({ kind: 'leaf', video });
      continue;
    }
    if (piece.endsWith('/Longform')) {
      const id = piece.slice(0, -'/Longform'.length);
      const label = id.split('/').pop() ?? id;
      getProject(id, label).longform = video;
    } else if (piece.includes('/Shorts/')) {
      const id = piece.split('/Shorts/')[0];
      const label = id.split('/').pop() ?? id;
      getProject(id, label).shorts.push(video);
    } else if (piece.startsWith('999 - Shorts/')) {
      getProject('999 - Shorts', '999 - Shorts').shorts.push(video);
    } else {
      groups.push({ kind: 'leaf', video });
    }
  }
  for (const g of byProject.values()) {
    g.shorts.sort((a, b) => (a.piece ?? '').localeCompare(b.piece ?? '', undefined, { numeric: true }));
  }
  return groups;
}

/** Reusable sidebar with Find a Video filters and a Video Projects-style collapsible tree. */
export function VideoSidebar({
  videos,
  selectedId,
  filters,
  onFiltersChange,
  videoHref,
  allItem,
  counts,
}: {
  videos?: ChannelVideo[];
  selectedId?: string;
  filters: VideoSearchFilters;
  onFiltersChange: (filters: VideoSearchFilters) => void;
  videoHref: (videoId: string) => string;
  allItem?: { label: string; href: string; active: boolean };
  counts?: ReadonlyMap<string, number>;
}) {
  const catalog = videos ?? [];
  const matching = channelRows(catalog, filters, 'title', true);
  const filtering = filters.kind !== 'all' || filters.topic !== 'all' || filters.angle !== 'all' || !!filters.text;
  const groups = groupSidebarVideos(matching);

  const videoLink = (video: ChannelVideo, className: string, shortCount = 0) => {
    const count = counts?.get(video.id);
    const { num, title } = splitNumberAndTitle(rowName(video));
    return (
      <a
        className={`${className}${video.id === selectedId ? ' active' : ''}`}
        key={video.id}
        href={videoHref(video.id)}
        aria-current={video.id === selectedId ? 'page' : undefined}
        title={video.title}
      >
        {num && <span className="num">{num}</span>}
        <span className="title">{title}</span>
        {(shortCount > 0 || count !== undefined) && (
          <span className="badges">
            {shortCount > 0 && <span title="Shorts">{shortCount}▮</span>}
            {count !== undefined && <span>({count})</span>}
          </span>
        )}
      </a>
    );
  };

  return (
    <aside aria-label="Video Browser" className="channel-video-sidebar">
      <VideoFilterBar filters={filters} onChange={onFiltersChange} />
      <p className="muted small-text" role="status">
        {videos ? `${matching.length} ${filtering ? 'Matching ' : ''}${matching.length === 1 ? 'Video' : 'Videos'}` : 'Use Refresh YouTube Data to load the video list.'}
      </p>
      <nav aria-label="Matching Videos" className="channel-video-list">
        {allItem && (
          <a
            className={`project-link${allItem.active ? ' active' : ''}`}
            href={allItem.href}
            aria-current={allItem.active ? 'page' : undefined}
          >
            <span className="title">{allItem.label}</span>
          </a>
        )}
        {groups.map((group) => {
          if (group.kind === 'leaf') {
            return <div className="tree-leaf" key={group.video.id}>{videoLink(group.video, 'project-link')}</div>;
          }
          if (group.longform && group.shorts.length === 0) {
            return <div className="tree-leaf" key={group.id}>{videoLink(group.longform, 'project-link')}</div>;
          }
          const holdsSelection = group.longform?.id === selectedId || group.shorts.some((s) => s.id === selectedId);
          const { num, title } = splitNumberAndTitle(group.label);
          return (
            <details className="tree-node" key={group.id} open={holdsSelection || filtering || undefined}>
              <summary>
                {group.longform ? (
                  videoLink(group.longform, 'project-link', group.shorts.length)
                ) : (
                  <span className="project-link">
                    {num && <span className="num">{num}</span>}
                    <span className="title">{title}</span>
                    <span className="badges"><span title="Shorts">{group.shorts.length}▮</span></span>
                  </span>
                )}
              </summary>
              <div className="tree-children">
                {group.shorts.map((short) => videoLink(short, 'project-link short-tree-link'))}
              </div>
            </details>
          );
        })}
      </nav>
    </aside>
  );
}

/** Kind, Topic, and Angle dropdowns shared by Channel and Ideas. */
export function VideoFacetControls({ filters, onChange, hideKind }: { filters: VideoFacets; onChange: (filters: VideoFacets) => void; hideKind?: boolean }) {
  return (
    <>
      {!hideKind && <label>Kind
        <select value={filters.kind} onChange={(e) => onChange({ ...filters, kind: e.target.value as VideoFacets['kind'] })}>
          <option value="all">All Videos</option>
          <option value="longform">Longform</option>
          <option value="short">Shorts</option>
          <option value="standalone">Standalone</option>
          <option value="reel">Portrait Longform</option>
        </select>
      </label>}
      <label>Topic
        <select value={filters.topic} onChange={(e) => onChange({ ...filters, topic: e.target.value as VideoFacets['topic'] })}>
          <option value="all">All Topics</option>
          {Object.entries(TOPIC_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>Angle
        <select value={filters.angle} onChange={(e) => onChange({ ...filters, angle: e.target.value as VideoFacets['angle'] })}>
          <option value="all">All Angles</option>
          {Object.entries(ANGLE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </>
  );
}

/** Reusable "Find a Video" search box + Kind/Topic/Angle dropdowns + Clear Filters button. */
/** `searchAction` (for example an Add button) sits to the right of the search box. */
export function VideoFilterBar({ filters, onChange, searchAction, hideKind }: { filters: VideoSearchFilters; onChange: (filters: VideoSearchFilters) => void; searchAction?: ReactNode; hideKind?: boolean }) {
  const searchId = useId();
  const filtering = filters.kind !== 'all' || filters.topic !== 'all' || filters.angle !== 'all' || !!filters.text;
  return (
    <>
      <div className="channel-video-search">
        <label htmlFor={searchId}>Find a Video</label>
        <span className="channel-video-search-row">
          <input
            type="search"
            id={searchId}
            value={filters.text}
            placeholder="Project name or YouTube title"
            onChange={(e) => onChange({ ...filters, text: e.target.value })}
          />
          {searchAction}
        </span>
      </div>
      <div className="idea-filters">
        <VideoFacetControls filters={filters} hideKind={hideKind} onChange={(next) => onChange({ ...next, text: filters.text })} />
        {filtering && <button type="button" className="small" onClick={() => onChange(ALL_VIDEO_FILTERS)}>Clear Filters</button>}
      </div>
    </>
  );
}

export function VideoPicker({ videos, busy, action, onPick, hideKind }: {
  videos: ChannelVideo[];
  busy: boolean;
  action: string;
  onPick: (video: ChannelVideo) => Promise<boolean>;
  hideKind?: boolean;
}) {
  const [filters, setFilters] = useState<VideoSearchFilters>(ALL_VIDEO_FILTERS);
  const [chosen, setChosen] = useState<string | null>(null);
  const matching = channelRows(videos, filters, 'title', false);
  const picked = matching.find((video) => video.id === chosen);
  async function pick(video: ChannelVideo) {
    if (!busy && await onPick(video)) setChosen(null);
  }
  return (
    <div className="idea-video-finder-body">
      <VideoFilterBar filters={filters} onChange={setFilters} hideKind={hideKind}
        searchAction={<button type="button" className="small" disabled={busy || !picked}
          title={picked ? `${action}: ${rowName(picked)}` : 'Choose a video below first'}
          onClick={() => { if (picked) void pick(picked); }}>{action}</button>}
      />
      <p className="muted small-text idea-video-count" role="status">{matching.length} {matching.length === 1 ? 'Video' : 'Videos'}</p>
      <div className="idea-video-list">
        {matching.map((video) => (
          <button key={video.id} type="button" className={`idea-video-option${video.id === chosen ? ' chosen' : ''}`}
            aria-pressed={video.id === chosen} title={video.title}
            onClick={() => setChosen((current) => current === video.id ? null : video.id)} onDoubleClick={() => void pick(video)}>
            {rowName(video)}
          </button>
        ))}
        {matching.length === 0 && <p className="muted small-text">No videos match these filters.</p>}
      </div>
    </div>
  );
}
