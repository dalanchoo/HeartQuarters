// Pictures in a draft's .docx: real PNG and JPEG files made with ffmpeg, written into a document and read back.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseDataImage, pictureExtent } from './docx-images';
import { buildDocx } from './script';
import { makeTree, removeTree } from './testing';

let root: string;
let png: string;
let jpg: string;

beforeAll(() => {
  root = makeTree({ 'keep.txt': 'x' });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=1600x900:d=1', '-frames:v', '1', path.join(root, 'a.png')]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=1', '-frames:v', '1', path.join(root, 'b.jpg')]);
  png = `data:image/png;base64,${fs.readFileSync(path.join(root, 'a.png')).toString('base64')}`;
  jpg = `data:image/jpeg;base64,${fs.readFileSync(path.join(root, 'b.jpg')).toString('base64')}`;
});
afterAll(() => removeTree(root));

describe('reading a picture', () => {
  it('finds the size of a PNG and a JPEG, and refuses anything else', () => {
    expect(parseDataImage(png)).toMatchObject({ kind: 'png', width: 1600, height: 900 });
    expect(parseDataImage(jpg)).toMatchObject({ kind: 'jpeg', width: 640, height: 360 });
    expect(parseDataImage('data:image/png;base64,AAAA')).toBeNull(); // not a real picture
    expect(parseDataImage('data:image/webp;base64,AAAA')).toBeNull();
    expect(parseDataImage('https://example.com/a.png')).toBeNull();
  });

  it('never makes a picture wider than 6 inches, keeping its shape', () => {
    expect(pictureExtent(1600, 900)).toEqual({ cx: 5486400, cy: 3086100 });
    expect(pictureExtent(200, 100)).toEqual({ cx: 1905000, cy: 952500 });
  });
});

describe('a draft with pictures', () => {
  const html = () => `<p>Before.</p><p><img src="${png}" alt="Joshua Tree"></p><p>Between <b>text</b> and <img src="${jpg}" alt=""> a second one.</p><p><img src="https://example.com/x.png"></p>`;

  it('keeps the pictures in the .docx, with their files, relations and types', async () => {
    const zip = await JSZip.loadAsync(buildDocx(html()));
    expect(Object.keys(zip.files).filter((f) => f.startsWith('word/media/')).sort()).toEqual(['word/media/image1.png', 'word/media/image2.jpg']);
    expect((await zip.file('word/media/image1.png')!.async('nodebuffer')).equals(Buffer.from(png.split(',')[1], 'base64'))).toBe(true);
    const types = await zip.file('[Content_Types].xml')!.async('string');
    expect(types).toContain('Extension="png"');
    expect(types).toContain('Extension="jpg"');
    const rels = await zip.file('word/_rels/document.xml.rels')!.async('string');
    expect(rels).toContain('Target="media/image1.png"');
    const doc = await zip.file('word/document.xml')!.async('string');
    expect(doc).toContain('descr="Joshua Tree"');
    expect(doc).toContain('<wp:extent cx="5486400" cy="3086100"/>');
    expect(doc.match(/<w:drawing>/g)).toHaveLength(2); // the picture from another site is left out
  });

  it('comes back as the same pictures when read again', async () => {
    const back = (await mammoth.convertToHtml({ buffer: buildDocx(html()) })).value;
    const srcs = [...back.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(srcs).toHaveLength(2);
    expect(srcs[0]).toBe(png);
    expect(srcs[1]).toBe(jpg);
    expect(back).toContain('Before.');
    expect(back).toContain('second one.');
  });

  it('is unchanged for a draft with no pictures', async () => {
    const zip = await JSZip.loadAsync(buildDocx('<p>Just text.</p>'));
    expect(Object.keys(zip.files).some((f) => f.startsWith('word/media/'))).toBe(false);
    expect(await zip.file('[Content_Types].xml')!.async('string')).not.toContain('Extension="png"');
  });
});
