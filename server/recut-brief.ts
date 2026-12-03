// Multi-AI Recut Shorts: selected AIs independently propose recut Shorts in parallel (written to Shorts\Recut Brief.md),
// then a final picker AI reads the brief alongside the transcript and analytics and writes Shorts\Shorts Plan - Recut.json.
import fs from 'node:fs';
import path from 'node:path';
import { AI_NAMES, type AiId } from './ai.js';
import { parseAnalysisPlan, type AnalysisPlan } from './analytics-analysis.js';
import { askAi, type AskAi } from './brief.js';
import { getRun, recutPickerPrompt, startShortsProposal } from './claude.js';
import { safeResolve } from './config.js';
import { makeFolder, readText, readable, writeFile } from './safe-files.js';
import { ensureLongformAnalytics, hasRetention, keepBeside, keepOldPlan } from './shorts.js';

export type StepState = 'waiting' | 'working' | 'done' | 'failed' | 'skipped';

export interface RecutBriefJob {
  video: string;
  status: 'running' | 'done' | 'failed';
  proposers: Record<AiId, { state: StepState; error?: string }>;
  picker: { ai: AiId; state: Exclude<StepState, 'skipped'>; error?: string };
  startedAt: string;
  error?: string;
}

const jobs = new Map<string, RecutBriefJob>();

function briefFile(video: string): string {
  return safeResolve('projects', path.join(video, 'Shorts', 'Recut Brief.md'));
}

export function readRecutBrief(video: string): string | null {
  const file = briefFile(video);
  if (!fs.existsSync(file)) return null;
  try {
    return readText(readable(file));
  } catch {
    return null;
  }
}

export function getRecutBriefJob(video: string): RecutBriefJob | null {
  const job = jobs.get(video);
  if (!job) return null;
  if (job.status === 'running' && job.picker.state === 'working') {
    const run = getRun(video, 'shorts-recut');
    if (run && run.status !== 'running') {
      if (run.status === 'failed') {
        job.picker.state = 'failed';
        job.picker.error = run.error || 'The picker AI stopped with an error.';
        job.status = 'failed';
        job.error = job.picker.error;
      } else {
        job.picker.state = 'done';
        job.status = 'done';
      }
    }
  }
  return job;
}

function proposerPrompt(
  ai: AiId,
  videoDir: string,
  retentionGraph: boolean,
  analyticsFile: string | null,
): string {
  const name = AI_NAMES[ai];
  return [
    `Use the recut-shorts-from-longform skill to propose recut Shorts for the longform video in "${videoDir}".`,
    "Do NOT write or modify any files (no Shorts Plan - Recut.json, no folders, no CapCut changes).",
    analyticsFile
      ? `YouTube analytics and retention data for this longform are in "${analyticsFile}". Read it first (view count, sample size, and retention curve).`
      : 'No downloaded YouTube analytics file is available for this video yet.',
    retentionGraph
      ? 'John also pasted a retention graph image at Shorts\\Retention Graph.png. Look at it too.'
      : '',
    `Reply ONLY in Markdown starting with the exact heading "## Proposals: ${name}".`,
    'For each proposed Short (and any notable near misses), include:',
    '- Title, structure (`continuous`, `compressed`, or `cold_open`), exact `.words.json` `start` and `end`, and exact `segments` in playback order when `compressed` or `cold_open`.',
    '- `firstLine`, `lastLine`, `kind`, `score`, `why` (including retention signal / sample-size note), and `visuals` (placed B-roll, 9:16 fit, and music choice).',
  ].filter(Boolean).join('\n');
}

export async function startRecutBrief(
  video: string,
  rawPlan: unknown,
  ask: AskAi = askAi,
): Promise<RecutBriefJob> {
  const existing = getRecutBriefJob(video);
  if (existing?.status === 'running' || getRun(video, 'shorts-recut')?.status === 'running') {
    throw new Error('The AI is already proposing recut shorts for this video.');
  }
  const plan: AnalysisPlan = parseAnalysisPlan(rawPlan);
  const videoDir = safeResolve('projects', video);
  const shortsDir = safeResolve('projects', path.join(video, 'Shorts'));
  makeFolder(shortsDir);

  const proposers: RecutBriefJob['proposers'] = {
    claude: { state: plan.reviewers.includes('claude') ? 'working' : 'skipped' },
    codex: { state: plan.reviewers.includes('codex') ? 'working' : 'skipped' },
    gemini: { state: plan.reviewers.includes('gemini') ? 'working' : 'skipped' },
  };
  const job: RecutBriefJob = {
    video,
    status: 'running',
    proposers,
    picker: { ai: plan.combiner, state: 'waiting' },
    startedAt: new Date().toISOString(),
  };
  jobs.set(video, job);

  void runRecutBrief(video, videoDir, plan, job, ask);
  return job;
}

async function runRecutBrief(
  video: string,
  videoDir: string,
  plan: AnalysisPlan,
  job: RecutBriefJob,
  ask: AskAi,
) {
  try {
    const analyticsFile = await ensureLongformAnalytics(video);
    const retentionGraph = hasRetention(video);
    const briefPath = briefFile(video);
    if (fs.existsSync(briefPath)) keepBeside(briefPath, new Date());
    keepOldPlan(video, new Date(), 'recut');

    const answers = await Promise.all(
      plan.reviewers.map(async (ai) => {
        try {
          const text = await ask(ai, proposerPrompt(ai, videoDir, retentionGraph, analyticsFile), videoDir);
          const heading = new RegExp(`^##\\s+Proposals:\\s*${AI_NAMES[ai]}`, 'im');
          const m = heading.exec(text);
          const clean = (m ? text.slice(m.index) : `## Proposals: ${AI_NAMES[ai]}\n\n${text}`).trim();
          job.proposers[ai].state = 'done';
          return clean;
        } catch (e) {
          job.proposers[ai].state = 'failed';
          job.proposers[ai].error = e instanceof Error ? e.message : String(e);
          return null;
        }
      }),
    );

    const sections = answers.filter((a): a is string => !!a);
    if (sections.length === 0) {
      job.picker.state = 'failed';
      job.status = 'failed';
      job.error = 'Every AI failed before proposing any shorts.';
      return;
    }

    const header = [
      `# Recut Shorts Brief — ${path.basename(videoDir)}`,
      `Generated: ${new Date().toISOString()}`,
      analyticsFile ? `Analytics: ${analyticsFile}` : 'Analytics: none available',
      '',
    ].join('\n');
    writeFile(briefPath, `${header}\n${sections.join('\n\n---\n\n')}\n`);

    job.picker.state = 'working';
    const pickerMessage = recutPickerPrompt(videoDir, retentionGraph, analyticsFile, briefPath);
    startShortsProposal(video, retentionGraph, plan.combiner, 'recut', analyticsFile, pickerMessage);
  } catch (e) {
    job.picker.state = 'failed';
    job.status = 'failed';
    job.error = e instanceof Error ? e.message : String(e);
  }
}
