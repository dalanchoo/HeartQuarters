// A Short's Instagram and TikTok links, kept in its Drive folder as "Instagram Link.txt" and "TikTok Link.txt"
// (one line each: the published URL, or "skip" when John decides not to cross-post that Short).
import fs from 'node:fs';
import path from 'node:path';
import { safeResolve } from './config.js';
import { readText, writable, writeFile } from './safe-files.js';

export type SocialPlatform = 'instagram' | 'tiktok';

export const SOCIAL_LINK_FILES: Record<SocialPlatform, string> = {
  instagram: 'Instagram Link.txt',
  tiktok: 'TikTok Link.txt',
};

export interface SocialLinks {
  instagram: string | null;
  tiktok: string | null;
}

function pieceFolder(piece: string): string {
  const folder = safeResolve('projects', piece);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(folder);
  } catch {
    throw new Error('That video folder no longer exists.');
  }
  if (!stat.isDirectory()) throw new Error('That video folder no longer exists.');
  return folder;
}

function isPlatformHost(host: string, platform: SocialPlatform): boolean {
  const lower = host.toLowerCase();
  if (platform === 'instagram') {
    return lower === 'instagram.com' || lower.endsWith('.instagram.com') || lower === 'instagr.am';
  }
  return lower === 'tiktok.com' || lower.endsWith('.tiktok.com');
}

/** Validates a saved or entered value: a URL for that platform, "skip", or empty string to clear. */
export function normalizeSocialLink(platform: SocialPlatform, raw: unknown): string | null {
  if (typeof raw !== 'string') throw new Error('Enter a link or "skip".');
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'skip') return 'skip';
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`Enter a valid ${platform === 'instagram' ? 'Instagram' : 'TikTok'} link or "skip".`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The link must start with https:// or http://.');
  }
  if (!isPlatformHost(url.hostname, platform)) {
    throw new Error(`That does not look like a ${platform === 'instagram' ? 'Instagram' : 'TikTok'} link.`);
  }
  return url.toString();
}

function readOneSocialLink(folder: string, platform: SocialPlatform): string | null {
  const file = path.join(folder, SOCIAL_LINK_FILES[platform]);
  let text: string;
  try {
    text = readText(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const firstLine = text.split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (!firstLine) return null;
  try {
    return normalizeSocialLink(platform, firstLine);
  } catch {
    return null;
  }
}

export function readSocialLinks(piece: string): SocialLinks {
  const folder = pieceFolder(piece);
  return {
    instagram: readOneSocialLink(folder, 'instagram'),
    tiktok: readOneSocialLink(folder, 'tiktok'),
  };
}

export function saveSocialLink(piece: string, platform: unknown, rawValue: unknown): SocialLinks {
  if (platform !== 'instagram' && platform !== 'tiktok') {
    throw new Error('Choose Instagram or TikTok.');
  }
  const folder = pieceFolder(piece);
  const file = path.join(folder, SOCIAL_LINK_FILES[platform]);
  const value = normalizeSocialLink(platform, rawValue);
  if (value === null) {
    const target = writable(file);
    try {
      fs.rmSync(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  } else {
    writeFile(file, `${value}\n`);
  }
  return readSocialLinks(piece);
}
