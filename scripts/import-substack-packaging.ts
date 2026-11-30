// Fills each writing's Substack.md and Substack Link.txt from the published posts (see server/substack-import.ts).
//
//   npm run import-substack-packaging                       (preview only, changes nothing)
//   npm run import-substack-packaging -- --apply            (fills the writings marked "Fill")
//   npm run import-substack-packaging -- --match "My Journey/2024-06-08 – Dad's Death=the-journeys-end" [--apply]
//   npm run import-substack-packaging -- --no-post "My Wisdom/SDAM & Grief" [--apply]
//
// --match pairs a writing with a post by the post's slug (the end of its link); --no-post says it has none.
import { applySubstackImport, fetchSubstackPosts, planSubstackImport } from '../server/substack-import.js';

const SUBSTACK = 'https://heartmindfusion.substack.com';
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const matches: Record<string, string> = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--no-post') matches[args[++i] ?? ''] = '';
  if (args[i] !== '--match') continue;
  const value = args[++i] ?? '';
  const at = value.lastIndexOf('=');
  if (at < 1) { console.error('Use --match "<Section>/<Writing>=<post slug>"'); process.exit(1); }
  matches[value.slice(0, at)] = value.slice(at + 1);
}

const posts = await fetchSubstackPosts(SUBSTACK);
console.log(`${posts.length} posts on Substack.`);
const unknown = Object.values(matches).filter((slug) => slug && !posts.some((p) => p.slug === slug));
if (unknown.length) { console.error(`No post with slug: ${unknown.join(', ')}`); process.exit(1); }

const { writings, unmatchedPosts } = apply ? await applySubstackImport(posts, matches) : await planSubstackImport(posts, matches);
const groups = [
  ['fill', apply ? 'Filled' : 'Fill'],
  ['unsure', 'Unsure: confirm with --match, or say --no-post'],
  ['done', 'Already filled'],
  ['skip', 'No Packaging yet (Start Packaging first)'],
  ['none', 'No matching post'],
] as const;
for (const [status, title] of groups) {
  const group = writings.filter((w) => w.status === status);
  if (!group.length) continue;
  console.log(`\n== ${title} (${group.length}) ==`);
  for (const w of group) {
    console.log(`\n${w.id}`);
    if (w.post) console.log(`  → ${w.post.title}  [${w.post.slug}, ${w.post.date}, match ${Math.round(w.score * 100)}%]`);
    if (w.fields.length || w.link) console.log(`  ${[...w.fields, ...(w.link ? ['Substack Link'] : [])].join(', ')}`);
  }
}
if (unmatchedPosts.length) {
  console.log(`\n== Posts with no writing (${unmatchedPosts.length}) ==`);
  for (const p of unmatchedPosts) console.log(`  ${p.date}  ${p.title}  [${p.slug}]`);
}
console.log(apply ? '\nDone.' : '\nPreview only; nothing was changed. Add --apply to fill the writings marked "Fill".');
