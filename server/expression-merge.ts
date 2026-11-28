// Merge one expression into another (e.g. Composure/Acceptance -> Composure/Calm): photos and sidecars move over
// (reusing expression-manage.ts), tag guesses and the Shot List are rewritten, the definitions are joined, the name
// leaves ExpressionCategories.txt, and the emptied folder goes to the trash. Preview first; apply does it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, safeResolve } from './config.js';
import { buildExpressionIndex, clearExpressionIndex } from './expressions.js';
import { applyExpressionChange, previewExpressionChange } from './expression-manage.js';
import { changeShotList, readShotList } from './expression-shot-list.js';
import { keepCopy } from './expression-shot-merge.js';
import { writeFileSafely } from './files.js';

export interface MergePlan {
  from: string; to: string; photos: string[];
  sidecars: { file: string; action: string }[];
  shots: { id: string; change: string }[];
  /** Free-text mentions of the old name that are left as written, for John to look at. */
  mentions: string[];
  definition: { before: string; after: string } | null;
  categoriesChange: boolean;
}

const nameOf = (p: string) => p.split('/').pop()!;
const definitionFile = (category: string) => path.join(safeResolve('expressions', category), `${nameOf(category)}.txt`);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rewrites tag lines named `from` in a sidecar: renamed to `to`, or dropped if `to` is already there (the better one stays). */
export function rewriteSidecar(text: string, from: string, to: string): string | null {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const tagOf = (line: string) => /^#/.test(line.trimStart()) ? null : /^([^,:]+)[,:]/.exec(line)?.[1].trim() ?? null;
  const rank = (line: string) => /CONFIRMED/i.test(line) && !/UNCONFIRMED|DISCONFIRMED/i.test(line) ? 1000 : parseInt(/,\s*(\d+)%/.exec(line)?.[1] ?? '0', 10);
  const oldAt = lines.findIndex(l => tagOf(l)?.toLowerCase() === from.toLowerCase());
  if (oldAt < 0) return null;
  const newAt = lines.findIndex(l => tagOf(l)?.toLowerCase() === to.toLowerCase());
  const renamed = lines[oldAt].replace(new RegExp(`^(\\s*)${escape(from)}`, 'i'), `$1${to}`);
  if (newAt < 0) lines[oldAt] = renamed;
  else {
    if (rank(renamed) > rank(lines[newAt])) lines[newAt] = renamed;
    lines.splice(oldAt, 1);
  }
  return lines.join(nl);
}

function sidecarFiles(dir: string, skip: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink()) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith('_ShotReferences')) out.push(...sidecarFiles(full, skip)); }
    else if (/\.txt$/i.test(e.name) && full !== skip && e.name !== 'ExpressionCategories.txt') out.push(full);
  }
  return out;
}

const withoutName = (text: string, name: string) => text
  .replace(new RegExp(`\\b${escape(name)},\\s*`), '')
  .replace(new RegExp(`,\\s*${escape(name)}\\b(?=\\s*(?:\\r?\\n(?!\\s)|$))`), '');

/** Works out the whole merge without touching anything. */
export function previewMerge(from: string, to: string): MergePlan {
  if (from === to) throw new Error('Choose two different expressions.');
  const index = buildExpressionIndex();
  const src = index.categories.find(c => c.path === from), dst = index.categories.find(c => c.path === to);
  if (!src || !dst) throw new Error('Both expressions must exist in the library.');
  const photos = index.photos.filter(p => p.category === from).map(p => p.path);
  const fromName = nameOf(from), toName = nameOf(to);
  const sidecars = sidecarFiles(config.expressionsDir, definitionFile(from)).flatMap(file => {
    const text = fs.readFileSync(file, 'utf8');
    if (rewriteSidecar(text, fromName, toName) === null) return [];
    return [{ file: path.relative(config.expressionsDir, file).replace(/\\/g, '/'), action: `${fromName} guess → ${toName}` }];
  });
  const word = new RegExp(`\\b${escape(fromName)}\\b`, 'i');
  const shots: MergePlan['shots'] = [], mentions: string[] = [];
  for (const shot of readShotList()) {
    if (shot.category === from) shots.push({ id: shot.id, change: `folder ${from} → ${to}` });
    else if (shot.alsoFits.includes(from)) shots.push({ id: shot.id, change: `also fits ${from} → ${to}` });
    if ([shot.description, shot.title, ...shot.sources.map(s => s.text ?? '')].some(t => word.test(t))) mentions.push(`Shot ${shot.id}: ${shot.description.slice(0, 120)}`);
  }
  const a = src.definition?.trim() ?? '', b = dst.definition?.trim() ?? '';
  const joined = !a || b.toLowerCase().includes(a.toLowerCase()) ? b : b ? `${b} ${a}` : a;
  const catFile = path.join(config.expressionsDir, 'ExpressionCategories.txt');
  const categoriesChange = fs.existsSync(catFile) && fs.readFileSync(catFile, 'utf8') !== withoutName(fs.readFileSync(catFile, 'utf8'), fromName);
  return { from, to, photos, sidecars, shots, mentions, definition: joined !== b ? { before: b, after: joined } : null, categoriesChange };
}

/** Does the merge. Photos go one at a time through the same checked path as Move; the old folder goes to the trash last. */
export function applyMerge(from: string, to: string): MergePlan {
  const plan = previewMerge(from, to);
  const fromName = nameOf(from), toName = nameOf(to);
  if (!config.trashDir) throw new Error('No trash folder is configured. Nothing was changed.');
  const catFile = path.join(config.expressionsDir, 'ExpressionCategories.txt');
  keepCopy(fromName);
  changeShotList(list => {
    for (const shot of list) {
      if (shot.category === from) shot.category = to;
      shot.alsoFits = [...new Set(shot.alsoFits.map(c => c === from ? to : c))].filter(c => c !== shot.category);
    }
  });
  for (let n = plan.photos.length; n > 0; n--) {
    const photo = buildExpressionIndex().photos.find(p => p.category === from);
    if (!photo) break;
    applyExpressionChange(photo.path, to, previewExpressionChange(photo.path, to).token);
  }
  for (const file of sidecarFiles(config.expressionsDir, definitionFile(from))) {
    const next = rewriteSidecar(fs.readFileSync(file, 'utf8'), fromName, toName);
    if (next !== null) writeFileSafely(file, next);
  }
  if (plan.definition) writeFileSafely(path.join(safeResolve('expressions', to), `${toName}.txt`), plan.definition.after + '\n');
  if (plan.categoriesChange) writeFileSafely(catFile, withoutName(fs.readFileSync(catFile, 'utf8'), fromName));
  const dir = safeResolve('expressions', from);
  const left = fs.readdirSync(dir).filter(f => f !== `${fromName}.txt` && f !== `_${fromName}.png`);
  if (left.length) throw new Error(`Merged, but ${from} still holds ${left.join(', ')}, so the folder was left in place.`);
  const trash = path.join(config.trashDir, `Expression ${fromName} ${crypto.randomUUID()}`);
  fs.mkdirSync(path.dirname(trash), { recursive: true });
  fs.renameSync(dir, trash);
  clearExpressionIndex();
  return plan;
}
