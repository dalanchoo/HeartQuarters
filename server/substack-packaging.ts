// "Generate Packaging" for a Substack writing: an AI reads the writing's draft and answers with the post's packaging
// (title, subtitle, SEO and social preview text, post URL, tags). HeartQuarters saves the answer as a DRAFT (Packaging\D01,
// D02...), like a video's drafts: it is never a version until John copies its fields into an unlocked one in View and
// Compare Packaging. The AI only answers; it never touches a file. Audience, comments and delivery stay John's
// choices in Substack, and the image is imported separately. The section is recorded as a field (Make Drafts fills it in).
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
  // The short Substack Note John posts after the post goes out.
  { label: 'Note', max: 600, optional: true },
  // The section the post goes in. HeartQuarters fills it from John's choice; the AIs are not asked for it.
  { label: 'Section', max: 30, optional: true, byApp: true },
  // The picture that goes with the title (see substack-batch.ts). Both may be blank: a thumbnail without words is fine.
  { label: 'Thumbnail Text', max: 40, optional: true },
  { label: 'Thumbnail Idea', max: 700, optional: true },
] as const;

export type SubstackFields = Record<(typeof SUBSTACK_FIELDS)[number]['label'], string>;

/** Past this many characters of the draft, the rest is left out of the prompt (a very long post still fits). */
const DRAFT_LIMIT = 60_000;

/** The substack-packaging skill John keeps in his Drive, when it is there. Without it the built-in notes below are used. */
export function substackSkillFile(): string | null {
  const file = path.join(config.skillsDir, 'HMF_Skills', 'substack-packaging', 'SKILL.md');
  return fs.existsSync(file) ? file : null;
}

export function substackPrompt(title: string, draft: string, skill: string | null = null, options: { count?: number; face?: boolean } = {}): string {
  const count = Math.max(1, Math.floor(options.count ?? 1));
  const fields = SUBSTACK_FIELDS.filter((f) => !('byApp' in f)).map((f) => `- ${f.label}${'min' in f ? ` (${f.min}-${f.max} characters)` : ` (up to ${f.max} characters)`}${'optional' in f ? ', may be left empty' : ''}`).join('\n');
  return [
    `Write the Substack packaging for the Heart Mind Fusion post "${title}". The post's full text is below.`,
    ...(count > 1 ? [`Give ${count} different options. Start each with a heading "# Option 1", "# Option 2" and so on, followed by all of the fields below. The options must differ in angle (what the title promises and what the picture shows), not only in wording.`] : []),
    ...(skill ? [`First read the skill "${skill}". Where it and the notes below differ on style, follow the skill.`] : []),
    'Heart Mind Fusion is John\'s publication about emotional growth, healing and wisdom, written in the first person. Describe the post honestly: every claim in a title, subtitle or description must be supported by the text. No clickbait, no hype words, no emoji, no hashtags.',
    'Fields, each as a "## Label" heading with its value on the next line:',
    fields,
    'Notes on the fields:',
    '- Title: if the text opens with a clear headline, keep it; otherwise write one.',
    '- Subtitle: one line that adds to the title rather than repeating it.',
    '- SEO Title and Social Title: under 60 characters, so they are not cut off. They may differ from the Title.',
    '- SEO Description and Social Description: a plain-language summary a stranger would want to read on. Social Description is shown under the Social Title when the post is shared on other platforms.',
    '- Note: a short Substack Note to promote the post once it is out, two to four sentences in the first person, with a blank line between thoughts. It is shown above the post\'s card, which already has the title and subtitle, so use a different line or idea from the post. No link and no hashtags.',
    '- Post URL: a short lowercase slug of two to five words joined with hyphens, no dates.',
    '- Tags: five to seven, comma-separated, each a short topic phrase in Title Case.',
    "- Thumbnail Text and Thumbnail Idea: the picture shown with the post in the inbox, the post list and social previews. It is half of a pair with the Title: the picture must show what the Title refers to, and any words on it must add to the Title, never repeat it. Words are optional; when used they are short (a few words, or a line of dialogue in a speech bubble), large and in the middle of the picture. Thumbnail Idea describes the picture in two or three sentences: the scene or symbol, where the words sit if there are any, and what the eye sees first. It is shown at small size and cut to 1.91:1, 3:2 and sometimes square, so everything important is in the middle. " + (options.face ? "John's own face will be placed in it, so say what his expression and pose should be." : 'Do not include a real person.'),
    "Don't create or change any file. Reply with only those headings and values, nothing before or after them.",
    '--- THE POST ---',
    draft.length > DRAFT_LIMIT ? `${draft.slice(0, DRAFT_LIMIT)}\n[The rest of the post is left out.]` : draft,
  ].join('\n\n');
}

/** The options in an AI's answer: each "# Option N" block on its own. An answer with no option headings is one option. */
export function parseSubstackOptions(answer: string): Partial<SubstackFields>[] {
  const blocks = answer.split(/^#\s*\**\s*option\s*\d+\b.*$/gim);
  const parts = blocks.length > 1 ? blocks.slice(1) : blocks;
  return parts.map(parseSubstackAnswer).filter((o) => Object.values(o).some(Boolean));
}

/** Reads "## Label" blocks from an AI's answer. Anything outside a known heading (a greeting, a code fence) is ignored. */
export function parseSubstackAnswer(answer: string): Partial<SubstackFields> {
  const known = new Map(SUBSTACK_FIELDS.map((f) => [f.label.toLowerCase(), f.label]));
  const out: Partial<SubstackFields> = {};
  let current: keyof SubstackFields | null = null;
  let paragraph = false;
  for (const raw of answer.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^#{1,3}\s*(.+?):?\s*$/.exec(line);
    if (heading) {
      const label = known.get(heading[1].toLowerCase().replace(/\*+/g, '').replace(/:$/, '').trim());
      current = (label as keyof SubstackFields | undefined) ?? null;
      continue;
    }
    if (!line) { paragraph = true; continue; }
    if (!current || line.startsWith('```')) continue;
    // A Note keeps its paragraphs; every other field is one line.
    out[current] = out[current] ? `${out[current]}${current === 'Note' && paragraph ? '\n\n' : ' '}${line}` : line;
    paragraph = false;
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
    if (!value) { if (!('optional' in f)) warnings.push(`${f.label} was left blank.`); }
    else if (value.length > f.max) warnings.push(`${f.label} is ${value.length} characters (recommended up to ${f.max}).`);
    else if ('min' in f && value.length < f.min) warnings.push(`${f.label} is ${value.length} characters (recommended ${f.min}-${f.max}).`);
  }
  return { fields, warnings };
}

export function substackMarkdown(fields: SubstackFields): string {
  return `# Substack Info\n\n${SUBSTACK_FIELDS.map((f) => `## ${f.label}\n${fields[f.label]}`).join('\n\n')}\n`;
}

export interface GeneratedPackaging { name: string; path: string; warnings: string[] }

/** One option of an AI's answer: its fields tidied, and what is wrong with them. */
export interface PackagingOption { fields: SubstackFields; warnings: string[] }

const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Asks `ai` for `count` packaging options from the writing's newest Word draft. Nothing is saved: a failed run leaves
 * nothing behind. `face`: John's face will be in the picture.
 */
export async function askForOptions(id: string, aiChoice: unknown, count = 1, ask: AskAi = askAi, face = false): Promise<{ ai: AiId; title: string; options: PackagingOption[] }> {
  const ai: AiId = parseAi(aiChoice);
  const piece = readWriting(id);
  const draft = piece.drafts[0];
  if (!draft) throw new Error('This writing has no Word draft to read.');
  const text = await draftText(draft.path);
  if (!text) throw new Error('The draft is empty. Write the post first.');

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-substack-'));
  let answer: string;
  try {
    answer = await ask(ai, substackPrompt(piece.title, text, substackSkillFile(), { count, face }), work);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  const parsed = parseSubstackOptions(answer).slice(0, count);
  if (!parsed.length) throw new Error("The AI's answer wasn't in the expected form. Try again.");
  return { ai, title: piece.title, options: parsed.map(checkFields) };
}

/** Saves one option as the writing's next packaging draft (D01, D02...), with a notes line saying where it came from. */
export function saveOptionDraft(id: string, option: PackagingOption, note: string): { name: string; path: string } {
  const notes = [note, ...option.warnings.map((w) => `- ${w}`)].join('\n');
  return newWritingDraft(id, substackMarkdown(option.fields), `${notes}\n`);
}

/**
 * Asks `ai` for packaging from the writing's newest Word draft and saves it as the writing's next packaging draft. The
 * draft folder is made only after the AI has answered, so a failed run leaves nothing behind. Missing fields are written blank and
 * reported, so a half-useful answer still lands in a version John can compare and edit.
 */
export async function generateSubstackPackaging(id: string, aiChoice: unknown, ask: AskAi = askAi, today = new Date()): Promise<GeneratedPackaging> {
  const { ai, options } = await askForOptions(id, aiChoice, 1, ask);
  const [option] = options;
  return { ...saveOptionDraft(id, option, `Packaging generated by ${AI_NAMES[ai]} from the draft on ${dayOf(today)}.`), warnings: option.warnings };
}
