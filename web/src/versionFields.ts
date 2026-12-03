import { parseFields, setFieldValue } from './packaging';

/** Include fields unique to either version, without duplicating differently cased names. */
export function comparisonLabels(left: string, right: string): string[] {
  const labels: string[] = [];
  for (const field of [...(parseFields(left) ?? []), ...(parseFields(right) ?? [])]) {
    if (!labels.some(label => label.toLowerCase() === field.label.toLowerCase())) labels.push(field.label);
  }
  return labels;
}

/** A writing's comparison always lists the Note, so a version made before there was one can be given it. */
export function withNoteLabel(labels: string[]): string[] {
  return labels.some(label => label.toLowerCase() === 'note') ? labels : [...labels, 'Note'];
}

/** The file with `note` as its Note, adding the field at the end if there is none. */
export function setNoteValue(text: string, note: string): string {
  const index = (parseFields(text) ?? []).findIndex(f => f.label.toLowerCase() === 'note');
  if (index >= 0) return setFieldValue(text, index, note);
  return `${text.replace(/\s+$/, '')}\n\n## Note\n${note}\n`;
}

/** Copy selected fields without changing any others; refuse ambiguous or unparseable files. */
export function copyVersionFields(target: string, source: string, labels: string[]): string {
  const from = parseFields(source); if (!from || !parseFields(target)) throw new Error('Both YouTube files must have recognizable fields.');
  let result = target;
  for (const label of labels) {
    const matches = from.filter(f => f.label.toLowerCase() === label.toLowerCase());
    const current = parseFields(result)!; const positions = current.map((f, i) => ({ f, i })).filter(x => x.f.label.toLowerCase() === label.toLowerCase());
    if (matches.length !== 1 || positions.length > 1) throw new Error(`Cannot copy ${label}: the field is missing or duplicated.`);
    if (positions.length) result = setFieldValue(result, positions[0].i, matches[0].value);
    else result = `${result.replace(/\s+$/, '')}\n\n${label}:\n${matches[0].value}\n`;
  }
  return result;
}
