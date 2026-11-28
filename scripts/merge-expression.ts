// npm run merge-expression -- Composure/Acceptance Composure/Calm          (preview only)
// npm run merge-expression -- Composure/Acceptance Composure/Calm --apply  (does it)
import { applyMerge, previewMerge } from '../server/expression-merge.js';

const [from, to, flag] = process.argv.slice(2);
if (!from || !to) { console.error('Usage: merge-expression <from> <to> [--apply]'); process.exit(1); }
const plan = flag === '--apply' ? applyMerge(from, to) : previewMerge(from, to);
console.log(JSON.stringify(plan, null, 2));
console.log(flag === '--apply' ? 'Merged.' : 'Preview only. Add --apply to do it.');
