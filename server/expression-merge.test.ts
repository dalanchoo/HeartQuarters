import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { config } from './config';
import { applyMerge, previewMerge, rewriteSidecar } from './expression-merge';
import { readShotList } from './expression-shot-list';
import { readExpressionReferences, saveExpressionReferences } from './expression-references';
import { makeTree, removeTree } from './testing';

const shot = (id: string, category: string, alsoFits: string[], description = 'A look') => ({
  id, category, title: id, description, framing: [], pose: [], morphology: [], alsoFits, sources: [], addedAt: '', done: false,
});
let tmp: string;
let old: { expressions: string; projects: string; trash: string; refs?: string };
beforeEach(() => {
  tmp = makeTree({
    'Expressions/ExpressionCategories.txt': 'Composure: Acceptance, Calm, Confidence,\n  Patience\n',
    'Expressions/Composure/Acceptance/Acceptance.txt': 'At peace.',
    'Expressions/Composure/Acceptance/_Acceptance.png': 'ref',
    'Expressions/Composure/Acceptance/Acceptance_001.jpg': 'one',
    'Expressions/Composure/Acceptance/Acceptance_001.txt': 'Smile, 80%, UNCONFIRMED\nCalm, 60%, UNCONFIRMED\nAcceptance, 90%, UNCONFIRMED\n# Rating: Liked\n',
    'Expressions/Composure/Acceptance/Acceptance_001_GPT.txt': 'extra',
    'Expressions/Composure/Acceptance/Acceptance_002.png': 'two',
    'Expressions/Composure/Acceptance/Acceptance_002.txt': 'Acceptance, N/A, CONFIRMED\n',
    'Expressions/Composure/Calm/Calm.txt': 'Settled.',
    'Expressions/Composure/Calm/Calm_001.jpg': 'calm',
    'Expressions/Composure/Calm/Calm_001.txt': 'Calm, 70%, UNCONFIRMED\n',
    'Expressions/Distress/Sadness/Sadness_001.jpg': 'sad',
    'Expressions/Distress/Sadness/Sadness_001.txt': 'Acceptance, 60%, UNCONFIRMED\nSmile, 50%, UNCONFIRMED\n',
    'Expressions/Distress/Sadness/Sadness.txt': 'Sad.',
    'Projects/': '',
  });
  old = { expressions: config.expressionsDir, projects: config.videoProjectsDir, trash: config.trashDir, refs: process.env.HQ_EXPRESSION_REFS_FILE };
  config.expressionsDir = path.join(tmp, 'Expressions'); config.videoProjectsDir = path.join(tmp, 'Projects'); config.trashDir = path.join(tmp, 'Trash');
  process.env.HQ_EXPRESSION_REFS_FILE = path.join(tmp, 'refs.json');
  saveExpressionReferences(['Composure/Acceptance/Acceptance_002.png'], true);
  fs.writeFileSync(path.join(tmp, 'Expressions/Expression Shot List.json'), JSON.stringify({ version: 2, shots: [
    shot('a', 'Composure/Acceptance', ['Composure/Calm']),
    shot('b', 'Positive/Joy', ['Composure/Acceptance', 'Composure/Calm', 'Cognitive/Thinking'], 'Calm or Acceptance'),
  ] }));
});
afterEach(() => { config.expressionsDir = old.expressions; config.videoProjectsDir = old.projects; config.trashDir = old.trash; if (old.refs === undefined) delete process.env.HQ_EXPRESSION_REFS_FILE; else process.env.HQ_EXPRESSION_REFS_FILE = old.refs; removeTree(tmp); });

describe('rewriteSidecar', () => {
  it('renames a guess, or drops it when the target is already there and keeps the better one', () => {
    expect(rewriteSidecar('Acceptance, 60%, UNCONFIRMED\nSmile, 50%, UNCONFIRMED\n', 'Acceptance', 'Calm')).toBe('Calm, 60%, UNCONFIRMED\nSmile, 50%, UNCONFIRMED\n');
    expect(rewriteSidecar('Smile, 80%, UNCONFIRMED\nCalm, 60%, UNCONFIRMED\nAcceptance, 90%, UNCONFIRMED\n# R\n', 'Acceptance', 'Calm')).toBe('Smile, 80%, UNCONFIRMED\nCalm, 90%, UNCONFIRMED\n# R\n');
    expect(rewriteSidecar('Calm, N/A, CONFIRMED\nAcceptance, 90%, UNCONFIRMED\n', 'Acceptance', 'Calm')).toBe('Calm, N/A, CONFIRMED\n');
    expect(rewriteSidecar('Smile, 80%, UNCONFIRMED\n', 'Acceptance', 'Calm')).toBeNull();
  });
});

describe('merging expressions', () => {
  it('previews without changing anything', () => {
    const plan = previewMerge('Composure/Acceptance', 'Composure/Calm');
    expect(plan.photos).toHaveLength(2);
    expect(plan.sidecars.map(s => s.file).sort()).toEqual(['Composure/Acceptance/Acceptance_001.txt', 'Composure/Acceptance/Acceptance_002.txt', 'Distress/Sadness/Sadness_001.txt']);
    expect(plan.shots).toHaveLength(2);
    expect(plan.mentions).toHaveLength(1);
    expect(plan.definition?.after).toBe('Settled. At peace.');
    expect(fs.existsSync(path.join(tmp, 'Expressions/Composure/Acceptance/Acceptance_001.jpg'))).toBe(true);
  });

  it('moves photos and sidecars, rewrites guesses, list, shot list and definition, and trashes the folder', () => {
    applyMerge('Composure/Acceptance', 'Composure/Calm');
    const calm = path.join(tmp, 'Expressions/Composure/Calm');
    expect(fs.readdirSync(calm).sort()).toEqual(['Calm.txt', 'Calm_001.jpg', 'Calm_001.txt', 'Calm_002.jpg', 'Calm_002.txt', 'Calm_002_GPT.txt', 'Calm_003.png', 'Calm_003.txt']);
    expect(fs.readFileSync(path.join(calm, 'Calm_002.txt'), 'utf8')).toBe('Smile, 80%, UNCONFIRMED\nCalm, 90%, UNCONFIRMED\n# Rating: Liked\n# Motion: No\n');
    expect(fs.readFileSync(path.join(calm, 'Calm_003.txt'), 'utf8')).toBe('Calm, N/A, CONFIRMED\n');
    expect(fs.readFileSync(path.join(tmp, 'Expressions/Distress/Sadness/Sadness_001.txt'), 'utf8')).toBe('Calm, 60%, UNCONFIRMED\nSmile, 50%, UNCONFIRMED\n# Motion: No\n');
    expect(fs.readFileSync(path.join(calm, 'Calm.txt'), 'utf8').trim()).toBe('Settled. At peace.');
    expect(readExpressionReferences().paths).toEqual(['Composure/Calm/Calm_003.png']);
    expect(fs.readFileSync(path.join(tmp, 'Expressions/ExpressionCategories.txt'), 'utf8')).toBe('Composure: Calm, Confidence,\n  Patience\n');
    const shots = readShotList();
    expect(shots[0]).toMatchObject({ category: 'Composure/Calm', alsoFits: [] });
    expect(shots[1].alsoFits).toEqual(['Composure/Calm', 'Cognitive/Thinking']);
    expect(fs.existsSync(path.join(tmp, 'Expressions/Composure/Acceptance'))).toBe(false);
    expect(fs.readdirSync(path.join(tmp, 'Trash'))).toHaveLength(1);
    expect(fs.readdirSync(path.join(tmp, 'Expressions/_Backups')).some(f => f.startsWith('Expression Shot List (Before Merging Acceptance'))).toBe(true);
  });
});
