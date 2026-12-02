// Browser-friendly copies of videos a browser can't play (ProRes motion graphics with a see-through background): a
// small H.264 MP4 with the see-through parts filled dark grey, made with FFmpeg the first time it's asked for and kept
// in data/video-previews (outside Drive; safe to delete, they'll be remade). The original is never touched.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { appDir } from './config.js';

const cacheDir = path.join(appDir, 'data', 'video-previews');
const MAX_AT_ONCE = 2;
const pending = new Map<string, Promise<string>>();
let running = 0;
const waiting: (() => void)[] = [];

async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** The FFmpeg arguments: 960 pixels wide, the picture laid over a dark grey fill (so see-through parts show), H.264 and AAC. */
export function previewArgs(source: string, out: string): string[] {
  const filter = '[0:v]scale=960:-2,format=rgba,split[fg][t];[t]drawbox=x=0:y=0:w=iw:h=ih:color=0x2b2b2b:t=fill[bg];[bg][fg]overlay=format=auto,format=yuv420p[v]';
  return ['-v', 'error', '-y', '-i', source, '-filter_complex', filter, '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out];
}

function run(source: string, out: string): Promise<string> {
  const tmp = `${out}.${process.pid}.tmp.mp4`;
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', previewArgs(source, tmp), { windowsHide: true });
    const timer = setTimeout(() => child.kill(), 15 * 60 * 1000);
    let err = '';
    child.stderr.on('data', (b: Buffer) => (err += b.toString()));
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    // Inside a callback, an uncaught error would stop the whole server, so every failure becomes a rejection.
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        if (code === 0 && fs.existsSync(tmp)) {
          fs.renameSync(tmp, out);
          resolve(out);
          return;
        }
        fs.rmSync(tmp, { force: true });
        reject(new Error(`Couldn't make a preview: ${err.trim() || `ffmpeg exit ${code}`}`));
      } catch (e) {
        fs.rmSync(tmp, { force: true });
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  });
}

/** Returns the path of a cached browser-friendly MP4 copy of `source`, making it first when there is none. */
export function videoPreview(source: string): Promise<string> {
  const st = fs.statSync(source);
  const key = crypto.createHash('sha1').update(`${source}|${st.size}|${st.mtimeMs}|v1`).digest('hex');
  const out = path.join(cacheDir, `${key}.mp4`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  let job = pending.get(key);
  if (!job) {
    fs.mkdirSync(cacheDir, { recursive: true });
    job = limited(() => run(source, out)).finally(() => pending.delete(key));
    pending.set(key, job);
  }
  return job;
}
