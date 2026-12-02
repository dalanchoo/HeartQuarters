// "Generate Packaging" for a Substack writing: an AI reads the writing's draft and answers with the post's packaging
// (title, subtitle, SEO and social preview text, post URL, tags). HeartQuarters saves the answer as a DRAFT (Packaging\D01,
// D02...), like a video's drafts: it is never a version until John copies its fields into an unlocked one in View and
// Compare Packaging. The AI only answers; it never touches a file. Audience, comments, section and delivery stay John's
// choices in Substack, and the image is imported separately.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { AI_NAMES, parseAi, type AiId } from './ai.js';
import { config } from './config.js';
import { askAi, type AskAi } from './brief.js';
import { draftText, newWritingDraft, readWriting } from './writing.js';

/** The Substack.md fields Generate Packaging fills, in order, with Substack's recommended lengths (its Post settings and Edit social preview). */
export const SUBSTACK_FIELDS = [
  { label: 'Title', max: 150 },
  { label: 'Subtitle', max: 250 },
  { label: 'SEO Title', max: 60 },
  { label: 'SEO Description', min: 50, max: 160 },
  { label: 'Social Title', max: 60 },
  { label: 'Social Description', max: 160 },
  { label: 'Post URL', max: 80 },
  { label: 'Tags', max: 200 },
] as const;

export type SubstackFields = Record<(typeof SUBSTACK_FIELDS)[number]['label'], string>;

/** Past this many characters of the draft, the rest is left out of the prompt (a very long post still fits). */
const DRAFT_LIMIT = 60_000;

/** The substack-packaging skill John keeps in his Drive, when it is there. Without it the built-in notes below are used. */
export function substackSkillFile(): string | null {
  const file = path.join(config.skillsDir, 'HMF_Skills', 'substack-packaging', 'SKILL.md');
  return fs.existsSync(file) ? file : null;
}

export function substackPrompt(title: string, draft: string, skill: string | null = null): string {
  const fields = SUBSTACK_FIELDS.map((f) => `- ${f.label}${'min' in f ? ` (${f.min}-${f.max} characters)` : ` (up to ${f.max} characters)`}`).join('\n');
  return [
    `Write the Substack packaging for the Heart Mind Fusion post "${title}". The post's full text is below.`,
    ...(skill ? [`First read the skill "${skill}". Where it and the notes below differ on style, follow the skill.`] : []),
    'Heart Mind Fusion is John\'s publication about emotional growth, healing and wisdom, written in the first person. Describe the post honestly: every claim in a title, subtitle or description must be supported by the text. No clickbait, no hype words, no emoji, no hashtags.',
    'Fields, each as a "## Label" heading with its value on the next line:',
    fields,
    'Notes on the fields:',
    '- Title: if the text opens with a clear headline, keep it; otherwise write one.',
    '- Subtitle: one line that adds to the title rather than repeating it.',
    '- SEO Title and Social Title: under 60 characters, so they are not cut off. They may differ from the Title.',
    '- SEO Description and Social Description: a plain-language summary a stranger would want to read on. Social Description is shown under the Social Title when the post is shared on other platforms.',
    '- Post URL: a short lowercase slug of two to five words joined with hyphens, no dates.',
    '- Tags: five to seven, comma-separated, each a short topic phrase in Title Case.',
    "Don't create or change any file. Reply with only those headings and values, nothing before or after them.",
    '--- THE POST ---',
    draft.length > DRAFT_LIMIT ? `${draft.slice(0, DRAFT_LIMIT)}\n[The rest of the post is left out.]` : draft,
  ].join('\n\n');
}

/** Reads "## Label" blocks from an AI's answer. Anything outside a known heading (a greeting, a code fence) is ignored. */
export function parseSubstackAnswer(answer: string): Partial<SubstackFields> {
  const known = new Map(SUBSTACK_FIELDS.map((f) => [f.label.toLowerCase(), f.label]));
  const out: Partial<SubstackFields> = {};
  let current: keyof SubstackFields | null = null;
  for (const raw of answer.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^#{1,3}\s*(.+?):?\s*$/.exec(line);
    if (heading) {
      const label = known.get(heading[1].toLowerCase().replace(/\*+/g, '').replace(/:$/, '').trim());
      current = (label as keyof SubstackFields | undefined) ?? null;
      continue;
    }
    if (!current || !line || line.startsWith('```')) continue;
    out[current] = out[current] ? `${out[current]} ${line}` : line;
  }
  return out;
}

/** A URL slug: lowercase letters, digits and single hyphens. */
export function slugify(text: string): string {
  return text.toLowerCase().replace(/^.*\/p\//, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
}

/** Tags in Title Case with no stray spaces and no repeats ("psychedelics " becomes "Psychedelics"); acronyms such as SDAM stay as written. */
export function tidyTags(text: string): string {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of text.split(',')) {
    const tag = raw.trim().replace(/\s+/g, ' ').split(' ')
      .map((w) => (w === w.toUpperCase() && /[A-Z]{2,}/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ');
    if (tag && !seen.has(tag.toLowerCase())) { seen.add(tag.toLowerCase()); tags.push(tag); }
  }
  return tags.join(', ');
}

/** The fields tidied for Substack.md, and a warning for each one that is missing or outside Substack's recommended length. */
export function checkFields(parsed: Partial<SubstackFields>): { fields: SubstackFields; warnings: string[] } {
  const warnings: string[] = [];
  const fields = {} as SubstackFields;
  for (const f of SUBSTACK_FIELDS) {
    let value = (parsed[f.label] ?? '').replace(/^\*+|\*+$/g, '').trim();
    if (f.label === 'Post URL') value = slugify(value);
    if (f.label === 'Tags') value = tidyTags(value);
    fields[f.label] = value;
    if (!value) warnings.push(`${f.label} was left blank.`);
    else if (value.length > f.max) warnings.push(`${f.label} is ${value.length} characters (recommended up to ${f.max}).`);
    else if ('min' in f && value.length < f.min) warnings.push(`${f.label} is ${value.length} characters (recommended ${f.min}-${f.max}).`);
  }
  return { fields, warnings };
}

export function substackMarkdown(fields: SubstackFields): string {
  return `# Substack Info\n\n${SUBSTACK_FIELDS.map((f) => `## ${f.label}\n${fields[f.label]}`).join('\n\n')}\n`;
}

export interface GeneratedPackaging { name: string; path: string; warnings: string[] }

/**
 * Asks `ai` for packaging from the writing's newest Word draft and saves it as the writing's next packaging draft. The
 * draft folder is made only after the AI has answered, so a failed run leaves nothing behind. Missing fields are written blank and
 * reported, so a half-useful answer still lands in a version John can compare and edit.
 */
export async function generateSubstackPackaging(id: string, aiChoice: unknown, ask: AskAi = askAi, today = new Date()): Promise<GeneratedPackaging> {
  const ai: AiId = parseAi(aiChoice);
  const piece = readWriting(id);
  const draft = piece.drafts[0];
  if (!draft) throw new Error('This writing has no Word draft to read.');
  const text = await draftText(draft.path);
  if (!text) throw new Error('The draft is empty. Write the post first.');

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-substack-'));
  let answer: string;
  try {
    answer = await ask(ai, substackPrompt(piece.title, text, substackSkillFile()), work);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  const parsed = parseSubstackAnswer(answer);
  if (!Object.values(parsed).some(Boolean)) throw new Error("The AI's answer wasn't in the expected form. Try again.");
  const { fields, warnings } = checkFields(parsed);

  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const notes = [`Packaging generated by ${AI_NAMES[ai]} from the draft on ${day}.`, ...warnings.map((w) => `- ${w}`)].join('\n');
  return { ...newWritingDraft(id, substackMarkdown(fields), `${notes}\n`), warnings };
}
