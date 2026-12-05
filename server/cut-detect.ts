import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { RemovedRange } from './projects.js';
import { projectExports } from './projects.js';
import { safeResolve } from './config.js';
import { readable } from './safe-files.js';
import { videoLinks } from './video-links.js';

const exec = promisify(execFile);

const SAMPLE_RATE = 8000;
const FRAME_HZ = 20; // 50ms frames
const SAMPLES_PER_FRAME = SAMPLE_RATE / FRAME_HZ;
const MIN_CUT_SECONDS = 0.3;

export interface DetectedCuts {
  videoId: string;
  sourceExport: string;
  sourceDurationSeconds: number;
  youtubeDurationSeconds: number;
  removed: RemovedRange[];
  liveCaptionsSrt?: string;
}

/** Downsample 8 kHz mono s16le PCM into a 20 Hz log-RMS energy envelope. */
export function rmsEnvelope(pcm: Int16Array): Float64Array {
  const frames = Math.floor(pcm.length / SAMPLES_PER_FRAME);
  const env = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const base = f * SAMPLES_PER_FRAME;
    for (let i = 0; i < SAMPLES_PER_FRAME; i++) {
      const s = pcm[base + i];
      sum += s * s;
    }
    env[f] = Math.log1p(Math.sqrt(sum / SAMPLES_PER_FRAME));
  }
  return env;
}

function windowStats(arr: Float64Array, start: number, len: number): { mean: number; norm: number } {
  let sum = 0;
  for (let i = 0; i < len; i++) sum += arr[start + i];
  const mean = sum / len;
  let sq = 0;
  for (let i = 0; i < len; i++) {
    const d = arr[start + i] - mean;
    sq += d * d;
  }
  return { mean, norm: Math.sqrt(sq) };
}

/** Normalized cross-correlation between a[aStart..aStart+len) and b[bStart..bStart+len). */
function ncc(a: Float64Array, aStart: number, b: Float64Array, bStart: number, len: number, aStats?: { mean: number; norm: number }): number {
  const sa = aStats ?? windowStats(a, aStart, len);
  const sb = windowStats(b, bStart, len);
  if (sa.norm < 1e-3 || sb.norm < 1e-3) return 0;
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += (a[aStart + i] - sa.mean) * (b[bStart + i] - sb.mean);
  }
  return dot / (sa.norm * sb.norm);
}

/** Find the first window in `env` from `fromFrame` onward that has enough variation to match reliably. */
function findActiveWindow(env: Float64Array, fromFrame: number, winLen: number): number {
  const limit = env.length - winLen;
  for (let f = fromFrame; f <= limit; f += 5) {
    if (windowStats(env, f, winLen).norm > 1.0) return f;
  }
  return Math.min(fromFrame, Math.max(0, limit));
}

function findBestMatch(yt: Float64Array, ytStart: number, winLen: number, local: Float64Array, minLocal: number, maxLocal: number): { frame: number; score: number } {
  const stats = windowStats(yt, ytStart, winLen);
  let bestFrame = -1;
  let bestScore = -1;
  const end = Math.min(maxLocal, local.length - winLen);
  for (let f = Math.max(0, minLocal); f <= end; f++) {
    const score = ncc(yt, ytStart, local, f, winLen, stats);
    if (score > bestScore) {
      bestScore = score;
      bestFrame = f;
    }
  }
  return { frame: bestFrame, score: bestScore };
}

const roundTenth = (seconds: number) => Math.round(seconds * 10) / 10;

/**
 * Align a trimmed YouTube audio envelope (`yt`) against the original export (`local`)
 * and return the removed ranges in original export seconds.
 */
export function detectAudioCuts(localPcm: Int16Array, ytPcm: Int16Array): {
  sourceDurationSeconds: number;
  youtubeDurationSeconds: number;
  removed: RemovedRange[];
} {
  const sourceDurationSeconds = localPcm.length / SAMPLE_RATE;
  const youtubeDurationSeconds = ytPcm.length / SAMPLE_RATE;
  const local = rmsEnvelope(localPcm);
  const yt = rmsEnvelope(ytPcm);
  const anchorLen = Math.min(80, Math.floor(yt.length / 2)); // 4s
  const checkLen = Math.min(40, Math.floor(yt.length / 3)); // 2s
  if (anchorLen < 20 || local.length < yt.length - 4) {
    return { sourceDurationSeconds, youtubeDurationSeconds, removed: [] };
  }

  const firstAnchor = findActiveWindow(yt, 0, anchorLen);
  const firstMatch = findBestMatch(yt, firstAnchor, anchorLen, local, 0, local.length - (yt.length - firstAnchor));
  if (firstMatch.frame < 0 || firstMatch.score < 0.7) {
    throw new Error('Could not align the YouTube audio with the local export.');
  }

  const removed: RemovedRange[] = [];
  let offset = firstMatch.frame - firstAnchor;
  if (offset / FRAME_HZ >= MIN_CUT_SECONDS) {
    removed.push({ startSeconds: 0, endSeconds: roundTenth(offset / FRAME_HZ) });
  }

  let ytPos = firstAnchor + anchorLen;
  while (ytPos + checkLen <= yt.length) {
    const localPos = ytPos + offset;
    if (localPos + checkLen > local.length) break;
    const stats = windowStats(yt, ytPos, checkLen);
    if (stats.norm > 0.6 && ncc(yt, ytPos, local, localPos, checkLen, stats) < 0.62) {
      // Pinpoint where alignment broke by finding where a short 0.5s forward window stops matching.
      const probe = 10; // 0.5s
      let cutYt = ytPos;
      for (let t = Math.max(0, ytPos - 60); t <= ytPos + 20 && t + probe <= yt.length; t++) {
        const s = windowStats(yt, t, probe);
        if (s.norm > 0.2 && ncc(yt, t, local, t + offset, probe, s) < 0.65) {
          cutYt = t;
          break;
        }
      }
      const cutStartLocal = cutYt + offset;
      const nextWin = Math.min(anchorLen, yt.length - cutYt);
      if (nextWin < 20) break;
      const resumeYt = findActiveWindow(yt, cutYt, nextWin);
      const maxSearch = local.length - (yt.length - resumeYt);
      const nextMatch = findBestMatch(yt, resumeYt, nextWin, local, cutStartLocal, maxSearch);
      if (nextMatch.frame < 0 || nextMatch.score < 0.7) {
        throw new Error('Alignment was lost after a mid-video cut.');
      }
      const newOffset = nextMatch.frame - resumeYt;
      const cutEndLocal = cutYt + newOffset;
      if (cutEndLocal > cutStartLocal && (cutEndLocal - cutStartLocal) / FRAME_HZ >= MIN_CUT_SECONDS) {
        removed.push({
          startSeconds: roundTenth(cutStartLocal / FRAME_HZ),
          endSeconds: roundTenth(cutEndLocal / FRAME_HZ),
        });
      }
      offset = newOffset;
      ytPos = resumeYt + nextWin;
      continue;
    }
    ytPos += 20; // step 1s
  }

  const endLocalSeconds = (yt.length + offset) / FRAME_HZ;
  if (sourceDurationSeconds - endLocalSeconds >= MIN_CUT_SECONDS) {
    removed.push({
      startSeconds: roundTenth(endLocalSeconds),
      endSeconds: roundTenth(sourceDurationSeconds),
    });
  }

  return { sourceDurationSeconds, youtubeDurationSeconds, removed };
}

/** Decode any media file to 8 kHz mono 16-bit signed PCM using FFmpeg. */
export function decodeAudioPcm8k(filePath: string): Promise<Int16Array> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-v', 'error', '-i', filePath, '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', 'pipe:1'], {
      windowsHide: true,
    });
    const chunks: Buffer[] = [];
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(err.trim() || `ffmpeg failed (${code})`));
      const buf = Buffer.concat(chunks);
      const aligned = buf.byteLength - (buf.byteLength % 2);
      resolve(new Int16Array(buf.buffer, buf.byteOffset, aligned / 2));
    });
  });
}

async function downloadYoutubeAudioAndCaptions(videoId: string, outDir: string): Promise<{ audioPath: string; srt?: string }> {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  await exec('yt-dlp', [
    '--no-playlist',
    '--no-warnings',
    '-f', 'bestaudio[ext=m4a]/bestaudio',
    '--write-subs',
    '--sub-langs', 'en.*,en',
    '--sub-format', 'srt',
    '-o', path.join(outDir, 'yt.%(ext)s'),
    url,
  ], { windowsHide: true, timeout: 120_000 });

  const files = fs.readdirSync(outDir);
  const audio = files.find((f) => /^yt\./i.test(f) && !/\.(srt|vtt|ttml|json3)$/i.test(f));
  if (!audio) throw new Error('yt-dlp did not download an audio file for this YouTube video.');
  const srtFile = files.find((f) => /\.srt$/i.test(f));
  return {
    audioPath: path.join(outDir, audio),
    srt: srtFile ? fs.readFileSync(path.join(outDir, srtFile), 'utf8') : undefined,
  };
}

/** Automatically detect YouTube Studio trims by comparing the live YouTube video's audio to the local export. */
export async function detectYoutubeStudioCuts(piece: string, sourceExport?: string): Promise<DetectedCuts> {
  const exports = projectExports(piece);
  if (!exports.length) throw new Error('No video export found for this project.');
  const exportFile = sourceExport
    ? exports.find((f) => 'Exports/' + f.name === sourceExport || f.path === sourceExport)
    : exports[0];
  if (!exportFile) throw new Error('Choose a video export from this project.');

  const videoId = [...videoLinks().entries()].find(([, link]) => link.piece === piece)?.[0];
  if (!videoId) throw new Error('Link this video to YouTube first so HeartQuarters can compare it.');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-cut-'));
  try {
    const localFull = readable(safeResolve('projects', exportFile.path));
    const [localPcm, yt] = await Promise.all([
      decodeAudioPcm8k(localFull),
      downloadYoutubeAudioAndCaptions(videoId, tmpDir),
    ]);
    const ytPcm = await decodeAudioPcm8k(yt.audioPath);
    const detected = detectAudioCuts(localPcm, ytPcm);
    return {
      videoId,
      sourceExport: 'Exports/' + exportFile.name,
      sourceDurationSeconds: detected.sourceDurationSeconds,
      youtubeDurationSeconds: detected.youtubeDurationSeconds,
      removed: detected.removed,
      ...(yt.srt ? { liveCaptionsSrt: yt.srt } : {}),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
