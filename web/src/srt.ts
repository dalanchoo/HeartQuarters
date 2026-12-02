export interface Cue { start: string; text: string }

/** The cues of an SRT subtitle file: the time each starts (like "0:22" or "1:02:05") and its words. Text with no cues in it gives none. */
export function parseSrt(source: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of source.replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const lines = block.trim().split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const m = /^(\d+):(\d\d):(\d\d)/.exec(lines[at].trim());
    if (!m) continue;
    const hours = Number(m[1]);
    const start = `${hours ? `${hours}:` : ''}${hours ? m[2] : String(Number(m[2]))}:${m[3]}`;
    const text = lines.slice(at + 1).join(' ').trim();
    if (text) cues.push({ start, text });
  }
  return cues;
}
