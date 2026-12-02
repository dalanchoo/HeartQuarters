// Pictures inside a .docx written from the editor's HTML: reading a picture's size from its bytes and the Word XML that
// places it in a paragraph. Only PNG, JPEG and GIF are kept (the formats Word shows); the editor makes JPEGs.

export type ImageKind = 'png' | 'jpeg' | 'gif';
export interface DocxImage { kind: ImageKind; bytes: Buffer; width: number; height: number }

/** The picture in a `data:image/...;base64,...` address, with its size in pixels. Null for anything else or a damaged picture. */
export function parseDataImage(src: string): DocxImage | null {
  const m = /^data:image\/(png|jpe?g|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(src.trim());
  if (!m) return null;
  const kind: ImageKind = m[1].toLowerCase() === 'png' ? 'png' : m[1].toLowerCase() === 'gif' ? 'gif' : 'jpeg';
  const bytes = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
  const size = imageSize(kind, bytes);
  return size ? { kind, bytes, ...size } : null;
}

function imageSize(kind: ImageKind, b: Buffer): { width: number; height: number } | null {
  if (kind === 'png') {
    if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
    return positive(b.readUInt32BE(16), b.readUInt32BE(20));
  }
  if (kind === 'gif') {
    if (b.length < 10 || b.toString('latin1', 0, 3) !== 'GIF') return null;
    return positive(b.readUInt16LE(6), b.readUInt16LE(8));
  }
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    const length = b.readUInt16BE(i + 2);
    // The start-of-frame markers hold the size (not 0xC4, 0xC8 and 0xCC, which are other tables).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return positive(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
    i += 2 + length;
  }
  return null;
}

function positive(width: number, height: number): { width: number; height: number } | null {
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Word's units: 9,525 per pixel at 96 dpi. A picture is never wider than 6 inches (the text width of a page). */
const EMU_PER_PIXEL = 9525;
const MAX_WIDTH_EMU = 6 * 914400;

export function pictureExtent(width: number, height: number): { cx: number; cy: number } {
  let cx = width * EMU_PER_PIXEL;
  let cy = height * EMU_PER_PIXEL;
  if (cx > MAX_WIDTH_EMU) {
    cy = Math.round((cy * MAX_WIDTH_EMU) / cx);
    cx = MAX_WIDTH_EMU;
  }
  return { cx, cy };
}

/** The Word run that shows picture number `n` (its file is related to the document by `rId`). */
export function drawingRun(n: number, rId: string, fileName: string, alt: string, image: DocxImage): string {
  const { cx, cy } = pictureExtent(image.width, image.height);
  const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${n}" name="Picture ${n}" descr="${text(alt)}"/>` +
    '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${text(fileName)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}
