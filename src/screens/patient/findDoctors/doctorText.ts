/**
 * `text` cut around the first place `query` appears in it, ignoring case —
 * null when it does not appear, or nothing was typed.
 */
export const splitOnMatch = (
  text?: string | null,
  query?: string | null,
): [string, string, string] | null => {
  const needle = (query ?? '').trim().toLowerCase();
  const haystack = text ?? '';
  if (!needle) return null;
  const at = haystack.toLowerCase().indexOf(needle);
  if (at < 0) return null;
  return [
    haystack.slice(0, at),
    haystack.slice(at, at + needle.length),
    haystack.slice(at + needle.length),
  ];
};

/** Spelling and word order aside — "Paediatrics" and "Pediatrics" are one field. */
const fieldKey = (text?: string | null): string =>
  (text ?? '').toLowerCase().replace(/ae/g, 'e').replace(/[^a-z]/g, '');

/** Whether the department only repeats the specialty, so it needs no words of its own. */
export const repeatsSpecialty = (specialty?: string | null, department?: string | null): boolean => {
  const a = fieldKey(specialty);
  const b = fieldKey(department);
  return Boolean(a && b) && (a.includes(b) || b.includes(a));
};
