import path from 'node:path';
import { safeResolve } from './config.js';
import { listProjects, readProject, type ProjectNode } from './projects.js';
import { readText, writable, writeFile } from './safe-files.js';
import { listWriting, writingFolderDir } from './writing.js';

export const RELATED_WRITING_FILE = 'Related Writing.json';

interface ProjectChoice {
  id: string;
  label: string;
  unavailable?: boolean;
}

export interface RelatedProjects {
  linked: ProjectChoice[];
  choices: ProjectChoice[];
}

function videoChoices(nodes = listProjects()): ProjectChoice[] {
  return nodes.flatMap((node: ProjectNode) => [
    ...(node.kind === 'group' ? [] : [{ id: node.id, label: node.id.split('/').at(-1)! }]),
    ...videoChoices(node.children),
  ]);
}

function writingChoices(): ProjectChoice[] {
  return listWriting().flatMap(({ section, pieces }) => pieces
    .filter(({ id }) => !id.includes('/@'))
    .map(({ id, title, date }) => ({ id, label: [section, date ? `${date} – ${title}` : title].join(' · ') })));
}

function relatedFile(projectId: string) {
  return path.join(safeResolve('projects', projectId), RELATED_WRITING_FILE);
}

function readLinks(file: string): string[] {
  let raw: string;
  try {
    raw = readText(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const ids: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string' && id.length > 0)) {
    throw new Error('The related writing file has an unexpected format.');
  }
  return [...new Set<string>(ids)];
}

export function readRelatedProjects(from: unknown, id: string): RelatedProjects {
  if (from === 'writing') {
    const { folder } = writingFolderDir(id);
    if (folder.startsWith('@')) throw new Error('Choose a Substack piece.');
    const projects = videoChoices();
    const linked = projects.filter((project) => readLinks(relatedFile(project.id)).includes(id));
    const ids = new Set(linked.map((project) => project.id));
    return { linked, choices: projects.filter((project) => !ids.has(project.id)) };
  }
  if (from !== 'video') throw new Error('Choose a video or writing project.');
  const project = readProject(id);
  if (project.kind === 'group') throw new Error('Choose a video project.');
  const ids = new Set(readLinks(relatedFile(project.id)));
  const pieces = writingChoices();
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));
  return {
    linked: [...ids].map((writingId) => byId.get(writingId) ?? { id: writingId, label: writingId, unavailable: true }),
    choices: pieces.filter((piece) => !ids.has(piece.id)),
  };
}

/** One Drive file on the video project serves both views and follows the video folder on a rename. */
export function setRelatedProject(projectId: unknown, writingId: unknown, linked: unknown): void {
  if (typeof projectId !== 'string' || typeof writingId !== 'string' || typeof linked !== 'boolean') {
    throw new Error('Choose a video and a Substack piece.');
  }
  if (!videoChoices().some((project) => project.id === projectId)) throw new Error('Choose a video project.');
  if (linked) {
    const { folder, dir } = writingFolderDir(writingId);
    if (folder.startsWith('@')) throw new Error('Choose a Substack piece.');
    writable(dir, 'writing');
  }
  const file = writable(relatedFile(projectId));
  const ids = readLinks(file);
  if (ids.includes(writingId) === linked) return;
  const next = linked ? [...ids, writingId] : ids.filter((id) => id !== writingId);
  // No await between reading and writing, so requests in this engine can't drop each other's changes.
  writeFile(file, JSON.stringify(next, null, 2) + '\n');
}
