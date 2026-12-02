// Write Brief and Top 3 for a Substack writing, the same steps as a video's (brief.ts): one AI writes the packaging brief from the
// post, up to two more review it, and a last AI picks the top 3 packages, saved in the writing's Packaging\Drafts as Brief.md
// and Picks.json. Each package is a title and a thumbnail (words, expression, composition) that work as a pair, with the
// rest of the Substack.md fields (subtitle, SEO and social text, post URL, tags). Nothing from vidIQ or Ask Studio: a
// writing has neither. The AIs only answer; HeartQuarters writes the files. See substack-packaging.ts for the fields.
import fs from 'node:fs';
import path from 'node:path';
import { safeResolve } from './config.js';
import { THUMBNAIL_PHOTO_ATTRIBUTES } from './expression-attribute-vocabulary.js';
import { CATEGORIES_NOTE, THUMBNAIL_CONCEPT_GUIDANCE, THUMBNAIL_EXPRESSION_GUIDANCE, getBrief, type BriefJob, type BriefSource, type BriefSubject } from './brief.js';
import { IMAGE_RULES, NO_FACE_RULE } from './substack-image.js';
import { checkFields, slugify, substackSkillFile, tidyTags, type PackagingOption } from './substack-packaging.js';
import { CHOICE_FILE, DRAFTS_FOLDER, PICKS_FILE, SUBSTACK_PACKAGE_KEYS, parsePicks, readChoice, readPicks, type BriefChoice, type BriefPick, type FileRef } from './projects.js';
import { readText, writeFile } from './safe-files.js';
import { draftText, readWriting, writingFolderDir } from './writing.js';

/** Accuracy is a hard rule for Substack packaging too: every claim in a title, subtitle, description or thumbnail must be true to the post. */
export const POST_ACCURACY_RULE = 'Accuracy is a hard rule. Every claim the title, subtitle, descriptions and thumbnail words make must be literally true to the post (source.txt), read on its own and read together as a pair. Do not inflate amounts, frequency or finality, and do not join separate moments into one. The supporting visual must show the thing the words refer to, as the post describes it. A surprising angle is fine only when it is true. When unsure whether a wording is literally supported, choose one that is.';

/** The sections of the publication. Only a My Journey post has John's face on its thumbnail. */
export const SECTIONS = ['My Journey', 'My Wisdom', 'My Reflections'] as const;
export type Section = (typeof SECTIONS)[number];
/** The section John chose, or the one the writing's folder is in. */
export function sectionOf(value: unknown, id: string): Section {
  return SECTIONS.find((s) => s === value) ?? SECTIONS.find((s) => id.startsWith(`${s}/`)) ?? 'My Wisdom';
}
export const hasFace = (section: Section) => section === 'My Journey';

/** Which section the brief and top 3 were written for, so the page can say when John has since chosen one with or without his face. */
export const SECTION_FILE = 'Section.json';

function saveBriefSection(drafts: string, section: Section): void {
  writeFile(path.join(drafts, SECTION_FILE), JSON.stringify({ section }) + '\n', undefined, 'writing');
}

function readBriefSection(drafts: string): Section | null {
  try {
    const value = (JSON.parse(readText(path.join(drafts, SECTION_FILE), 'writing')) as { section?: unknown }).section;
    return SECTIONS.find((s) => s === value) ?? null;
  } catch {
    return null;
  }
}

const sectionNote = (section: Section) => hasFace(section)
  ? "This post goes in My Journey, so John's own face is on its thumbnail, shown with an expression from his expressions library."
  : `This post goes in ${section}. ${NO_FACE_RULE} Leave "expression" and photoAttributes empty and don't suggest expressions.`;

const skills = () => {
  const skill = substackSkillFile();
  return skill ? `First read the skill "${skill}" (it says Claude where it means any AI).` : '';
};

const NOTES_NOTE = "John's notes for this brief (what he wants, what he doesn't like, what he wants the post to do) are in notes.txt in the current folder. Read them and follow them.";

const COMPARISON_NOTE = (comparison: string) => (comparison ? comparison : '');

const THUMBNAIL_FOR_SUBSTACK = `The thumbnail is the picture shown with the post in the inbox, the post list and social previews. It pairs with the title: the picture shows what the title refers to, and any words on it add to the title and never repeat it. Words are optional and short. ${IMAGE_RULES.join(' ')}`;

export function substackWriterPrompt(title: string, source: BriefSource, hasNotes: boolean, today: string, comparison = '', section: Section = 'My Journey'): string {
  const face = hasFace(section);
  return [
    `Write a Substack packaging brief for the Heart Mind Fusion post "${title}". ${skills()}`,
    `The source is the post's text, copied into source.txt in the current folder (from ${source.path}). Read all of it.`,
    ...(hasNotes ? [NOTES_NOTE] : []),
    sectionNote(section),
    ...(face ? [CATEGORIES_NOTE()] : []),
    COMPARISON_NOTE(comparison),
    POST_ACCURACY_RULE,
    THUMBNAIL_FOR_SUBSTACK,
    ...(face ? [THUMBNAIL_EXPRESSION_GUIDANCE, THUMBNAIL_CONCEPT_GUIDANCE] : []),
    face
      ? 'Give the thumbnail ideas different compositions. Vary where John and the words sit, or which element leads the image. A thumbnail idea may have no words.'
      : 'Give the thumbnail ideas different compositions. Vary which element leads the image and where the words sit. A thumbnail idea may have no words.',
    ...(face ? ['For each thumbnail idea, put the complete suggested expression on its own line beginning "Expression:", including category paths and the detailed look to photograph.'] : []),
    "The goal is that as many people as possible read the post, so write for a stranger who sees only the title, the subtitle and the picture. Titles are Title Case. Don't invent search volumes or metrics: where you have none, say so.",
    `Today is ${today}. Don't create or change any file. Reply with only the brief in Markdown, starting with the line "# Brief:", with these sections: "## The post" (what it is and who it is for), "## The tension" (why a stranger would click and how the post pays it off), "## Search words" (phrases a reader would type), "## Title options" (five, Title Case, with why), "## Subtitle options" (three), "## Thumbnail ideas" (three, each with its words if any, ${face ? 'expression, ' : ''}composition and supporting visual, and why it fits its title), "## Tags" (five to seven, Title Case), "## SEO and social text" (an SEO description of 120 to 160 characters, a social description), and the empty "## John's notes" section last.`,
  ].filter(Boolean).join('\n\n');
}

export function substackReviewerPrompt(name: string, source: BriefSource, hasNotes = false, comparison = '', section: Section = 'My Journey'): string {
  const face = hasFace(section);
  return [
    `Review a Substack packaging brief for the Heart Mind Fusion publication. ${skills()}`,
    `Read all of the post, in source.txt in the current folder, then the brief, in brief.md in the current folder (with any earlier reviews at its end).`,
    ...(hasNotes ? [NOTES_NOTE] : []),
    sectionNote(section),
    ...(face ? [CATEGORIES_NOTE()] : []),
    COMPARISON_NOTE(comparison),
    POST_ACCURACY_RULE,
    THUMBNAIL_FOR_SUBSTACK,
    ...(face ? [THUMBNAIL_EXPRESSION_GUIDANCE, THUMBNAIL_CONCEPT_GUIDANCE] : []),
    `Don't create or change any file, and don't make images. Reply with only your review in Markdown, starting with the line "## Review: ${name}":`,
    '- an "### Accuracy" section first: every title, subtitle, description, thumbnail text or supporting visual in the brief whose claim is not literally supported by source.txt, each with the words from source.txt that contradict it or are missing, or "None found.";',
    '- your ranking of the title options, best first, one line each on why;',
    '- your ranking of the thumbnail ideas, one line each, and whether each pairs well with the title it goes with;',
    '- what is weak or wrong in the brief, and why;',
    `- at least one fresh title with a thumbnail idea of your own (words if any, ${face ? 'expression categories from the expressions library, ' : ''}composition and supporting visual, why a stranger would click). Give the thumbnail a different composition from the ideas in the brief.`,
    ...(face ? ['For each thumbnail idea of your own, put the complete suggested expression on its own line beginning "Expression:", including category paths and the detailed look to photograph.'] : []),
  ].filter(Boolean).join('\n');
}

export function substackPicksPrompt(hasNotes: boolean, comparison = '', section: Section = 'My Journey'): string {
  const face = hasFace(section);
  return [
    `In brief.md in the current folder is a Substack packaging brief for the Heart Mind Fusion publication, with reviews by other AIs at its end. Read it, and source.txt (the post). ${skills()}`,
    ...(hasNotes ? [NOTES_NOTE] : []),
    sectionNote(section),
    ...(face ? [CATEGORIES_NOTE()] : []),
    COMPARISON_NOTE(comparison),
    "Choose the top 3 packages, best first. A package is a title with its subtitle, search and social text, tags and a thumbnail that work as a pair. Favour ideas the reviewers agreed on and follow John's notes. A package may combine a title from one place with a thumbnail from another.",
    THUMBNAIL_FOR_SUBSTACK,
    ...(face ? [THUMBNAIL_EXPRESSION_GUIDANCE, THUMBNAIL_CONCEPT_GUIDANCE] : []),
    POST_ACCURACY_RULE,
    "Leave out any package that breaks the accuracy rule, including those named in the reviews' Accuracy sections, or fix its wording so it is literally true. Check every pick, alone and as a title and thumbnail pair, before replying.",
    'Make the top three easy to tell apart at inbox size: vary the angle of the title and the composition of the thumbnail.',
    ...(face ? [`Use photoAttributes only when a particular gaze or mouth position helps the concept; leave the array empty when any natural look that fits the expression will work. Allowed tags: ${THUMBNAIL_PHOTO_ATTRIBUTES.join(', ')}.`] : ['Leave "expression" empty and photoAttributes an empty array: there is no face on this thumbnail.']),
    'Titles are Title Case. Tags are five to seven, comma-separated, each in Title Case with no spaces at the start or end. SEO title and social title are under 60 characters; SEO description is 120 to 160 characters; social description is up to 160; the post URL is a short lowercase slug of two to five words joined with hyphens. thumbnailText may be empty when the picture needs no words.',
    "Don't create or change any file. Reply with only this JSON, nothing before or after it:",
    `{"picks":[{"title":"the exact title","thumbnailText":"THE EXACT WORDS ON THE THUMBNAIL, or empty","accent":"the word in the accent colour, or empty","expression":"${face ? 'one to three of the library categories above, then a few words on the look, e.g. Composure > Calm (open eyes, slight smile)' : ''}","photoAttributes":[],"background":"the composition, background and story-specific supporting visual with its placement","why":"one or two sentences: why a stranger would click, and how the post pays it off","backedBy":["Claude","ChatGPT","Gemini"],"substack":{"subtitle":"","seoTitle":"","seoDescription":"","socialTitle":"","socialDescription":"","postUrl":"","tags":""}}]}`,
  ].filter(Boolean).join('\n\n');
}

/** The top 3 packages in the picker's answer: the JSON between its first { and last }, every package complete and tidied. */
export function substackPicksFromAnswer(answer: string): BriefPick[] {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  let picks: BriefPick[] | null = null;
  try {
    picks = start >= 0 && end > start ? parsePicks(JSON.parse(answer.slice(start, end + 1))) : null;
  } catch {
    picks = null;
  }
  if (!picks) throw new Error("The top 3 weren't in the expected form.");
  for (const pick of picks) {
    const s = pick.substack;
    if (!s || SUBSTACK_PACKAGE_KEYS.some((k) => !s[k])) throw new Error('A package is missing its subtitle, SEO or social text, post URL or tags. Try Pick Top 3 Again.');
    s.tags = tidyTags(s.tags);
    s.postUrl = slugify(s.postUrl);
  }
  return picks;
}

/** A Substack writing as the subject of a brief: its newest Word draft is the source. */
export function substackSubject(id: string, chosenSection?: unknown): BriefSubject {
  const section = sectionOf(chosenSection, id);
  const { dir } = writingFolderDir(id);
  const draft = () => readWriting(id).drafts[0];
  const title = readWriting(id).title;
  return {
    piece: id,
    noun: 'writing',
    root: 'writing',
    drafts: path.join(dir, 'Packaging', DRAFTS_FOLDER),
    noSourceMessage: 'This writing has no Word draft to make the brief from.',
    findSource: () => { const f = draft(); return f ? { kind: 'post', path: f.path } : null; },
    readSource: async () => {
      const f = draft();
      const text = f ? await draftText(f.path) : '';
      if (!text) throw new Error('The draft is empty. Write the post first.');
      return { text };
    },
    stage: () => ({ images: [], comparison: '' }),
    writerPrompt: (source, hasNotes, today, comparison) => substackWriterPrompt(title, source, hasNotes, today, comparison, section),
    reviewerPrompt: (name, source, hasNotes, comparison) => substackReviewerPrompt(name, source, hasNotes, comparison, section),
    picksPrompt: (hasNotes, comparison) => substackPicksPrompt(hasNotes, comparison, section),
    picks: substackPicksFromAnswer,
    afterPicks: async () => saveBriefSection(path.join(dir, 'Packaging', DRAFTS_FOLDER), section),
  };
}

/** What the page shows of a writing's brief: what it would be made from, the job, Brief.md, the top 3 and the one John chose. */
export interface WritingBrief {
  source: BriefSource | null;
  job: BriefJob | null;
  brief: FileRef | null;
  picks: BriefPick[] | null;
  choice: BriefChoice | null;
  /** The section the top 3 were written for; null when saved before the section was asked (those assumed John's face). */
  section: Section | null;
}

export function readWritingBrief(id: string): WritingBrief {
  const subject = substackSubject(id);
  const file = path.join(subject.drafts, 'Brief.md');
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  return {
    source: subject.findSource(),
    job: getBrief(subject),
    brief: stat?.isFile() ? { name: 'Brief.md', path: path.relative(safeResolve('writing', ''), file).split(path.sep).join('/'), size: stat.size, modified: Math.round(stat.mtimeMs) } : null,
    picks: readPicks(path.join(subject.drafts, PICKS_FILE)),
    choice: readChoice(path.join(subject.drafts, CHOICE_FILE)),
    section: readBriefSection(subject.drafts),
  };
}

/**
 * One of the top 3 packages as the fields of a Substack.md, tidied and checked like any package. The thumbnail idea is the
 * pick's composition (or its revised idea) with the expression it wants.
 */
export function packageFromPick(pick: BriefPick): PackagingOption {
  const s = pick.substack;
  if (!s) throw new Error('This pick has no Substack package. Write the brief again.');
  const idea = [pick.thumbnailIdea || pick.background, pick.expression ? `Expression: ${pick.expression}.` : ''].filter(Boolean).join(' ');
  return checkFields({
    Title: pick.title,
    Subtitle: s.subtitle,
    'SEO Title': s.seoTitle,
    'SEO Description': s.seoDescription,
    'Social Title': s.socialTitle,
    'Social Description': s.socialDescription,
    'Post URL': s.postUrl,
    Tags: s.tags,
    'Thumbnail Text': pick.thumbnailText,
    'Thumbnail Idea': idea,
  });
}
