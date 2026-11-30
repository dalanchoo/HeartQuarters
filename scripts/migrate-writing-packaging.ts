// Moves older writings' Substack Metadata into Packaging\V01 (see server/writing-migration.ts).
//
//   npm run migrate-writing-packaging                      (preview only, changes nothing)
//   npm run migrate-writing-packaging -- --apply           (does the moves shown as "Move")
//   npm run migrate-writing-packaging -- --choose "My Reflections/Hulks All The Way Down=Manual.png" [--apply]
//
// --choose picks the thumbnail for a writing marked "Choose"; repeat it for several writings.
import { applyWritingMigration, planWritingMigration } from '../server/writing-migration.js';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const choices: Record<string, string> = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--choose') continue;
  const [id, image] = (args[++i] ?? '').split('=');
  if (!id || !image) { console.error('Use --choose "<Section>/<Writing>=<image in Substack Metadata>"'); process.exit(1); }
  choices[id] = image;
}

const plans = apply ? applyWritingMigration(choices) : planWritingMigration(choices);
const label = { move: apply ? 'Moved' : 'Move', choose: 'Choose', skip: 'Skip' } as const;
for (const status of ['move', 'choose', 'skip'] as const) {
  const group = plans.filter((p) => p.status === status);
  if (group.length === 0) continue;
  console.log(`\n== ${label[status]} (${group.length}) ==`);
  for (const p of group) {
    console.log(`\n${p.id}${p.reason ? ` — ${p.reason}` : ''}`);
    if (p.thumbnail) console.log(`  Thumbnail: ${p.thumbnail}`);
    for (const m of p.moves) console.log(`  ${m.from}  →  ${m.to}`);
    for (const c of p.candidates ?? []) console.log(`  • ${c}`);
  }
}
console.log(apply ? '\nDone.' : '\nPreview only; nothing was changed. Add --apply to do the moves.');
