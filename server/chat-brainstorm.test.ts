import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { createChat } from './chat';
import { makeTree, removeTree } from './testing';

let root: string;
let savedProjects: string;
let savedTrash: string;

beforeEach(() => {
  root = makeTree({ 'Projects/': '', 'Trash/': '' });
  savedProjects = config.videoProjectsDir;
  savedTrash = config.trashDir;
  config.videoProjectsDir = path.join(root, 'Projects');
  config.trashDir = path.join(root, 'Trash');
});

afterEach(() => {
  config.videoProjectsDir = savedProjects;
  config.trashDir = savedTrash;
  removeTree(root);
});

describe('brainstorming threads for an idea', () => {
  it('starts a fresh thread on request and reopens the newest one otherwise', () => {
    const first = createChat(null, 'Brainstorming: Video One', 'Brainstorming', 'idea-123');
    expect(createChat(null, 'again', 'Brainstorming', 'idea-123').chat.id).toBe(first.chat.id);

    const fresh = createChat(null, 'Brainstorming 2: Video One', 'Brainstorming', 'idea-123', true);
    expect(fresh.chat.id).not.toBe(first.chat.id);
    expect(fresh.chat.ideaId).toBe('idea-123');
    expect(fresh.chat.folderId).toBe(first.chat.folderId);
    expect(fresh.index.chats.filter((c) => c.ideaId === 'idea-123')).toHaveLength(2);

    expect(createChat(null, 'again', 'Brainstorming', 'idea-123').chat.id).toBe(fresh.chat.id);
  });
});
