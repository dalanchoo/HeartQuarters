/** A picture the editor can put into the document: its name, where to load it from and a small copy to choose it by. */
export interface EditorImage { name: string; src: string; thumb: string }

const MAX_WIDTH = 1280;

const escapeAttribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The HTML for putting `image` into the document: the picture made no wider than 1,280 pixels (so a draft stays small)
 * and kept inside the HTML as a JPEG, which is how it is stored in the Word file. The original is never changed.
 */
export async function imageHtml(image: EditorImage): Promise<string> {
  const response = await fetch(image.src);
  if (!response.ok) throw new Error(`Couldn't load ${image.name}.`);
  const bitmap = await createImageBitmap(await response.blob());
  const scale = Math.min(1, MAX_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error("This browser can't prepare the picture.");
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const alt = image.name.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
  return `<img src="${canvas.toDataURL('image/jpeg', 0.9)}" alt="${escapeAttribute(alt)}">`;
}
