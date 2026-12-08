/**
 * How a visit prescription is laid out as a sheet: what goes above the
 * medicines and what below, the vitals pulled out into their own strip, and the
 * medicine names written the way a printed prescription writes them.
 */
import { PrescriptionMedicine, PrescriptionSection } from '@app/core';

/**
 * A value the sheet prints: text as it is, a finite number as text, anything
 * else (null, an object, an array…) as nothing — so data of the wrong type
 * reads as missing instead of breaking the screen.
 */
export const asText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' && Number.isFinite(value)
      ? String(value)
      : '';

export interface PadVital {
  label: string;
  value: string;
}

/**
 * What was found — written above the medicines on a printed sheet. Everything
 * else (the plan, advice, follow-up, a referral…) is an instruction and goes
 * below them. Each half keeps the order the API sends.
 */
const FINDINGS_KEYS = [
  'physicalExamination',
  'history',
  'chiefComplaint',
  'investigation',
  'investigationFindings',
  'diagnosis',
  'allergy',
];

export const splitPadSections = (sections: PrescriptionSection[] | null | undefined) => {
  const list = sections ?? [];
  return {
    findings: list.filter(section => FINDINGS_KEYS.includes(section?.key ?? '')),
    instructions: list.filter(section => !FINDINGS_KEYS.includes(section?.key ?? '')),
  };
};

/** An item of the right-hand column: a section, or "rx" — the medicines. */
export type PadRightItem = PrescriptionSection | 'rx';

/**
 * The sheet's two columns in the doctor's own order when their section setup is
 * known (the print data's left and right keys, "rx" marking the medicines),
 * else the fixed split above with the medicines first on the right. A section
 * the setup does not list still shows — with the findings or the instructions,
 * as the fixed split would put it.
 */
export const arrangePadSections = (
  sections: PrescriptionSection[] | null | undefined,
  setup?: { left?: string[] | null; right?: string[] | null } | null,
): { left: PrescriptionSection[]; right: PadRightItem[] } => {
  const list = sections ?? [];
  const leftKeys = setup?.left ?? [];
  const rightKeys = setup?.right ?? [];

  if (!leftKeys.length && !rightKeys.length) {
    const { findings, instructions } = splitPadSections(list);
    return { left: findings, right: ['rx', ...instructions] };
  }

  const withKey = (key: string) => list.filter(section => section?.key === key);
  const left = leftKeys.flatMap(withKey);
  const right: PadRightItem[] = rightKeys.flatMap<PadRightItem>(key => (key === 'rx' ? ['rx'] : withKey(key)));
  if (!rightKeys.includes('rx')) right.unshift('rx');

  const placed = new Set([...leftKeys, ...rightKeys]);
  list
    .filter(section => !placed.has(section?.key ?? ''))
    .forEach(section => {
      if (FINDINGS_KEYS.includes(section?.key ?? '')) left.push(section);
      else right.push(section);
    });

  return { left, right };
};

/** "Pulse (R): 33" — a name, a colon, a reading. */
const VITAL_LINE = /^([^:]{1,40}):\s*(.+)$/;
/** "Height Unit" — the unit of another reading, not a reading itself. */
const UNIT_SUFFIX = /\s+unit$/i;

/**
 * The examination's vitals group, read out as name / reading pairs for the
 * vitals strip, and the sections without them. A line that is not a
 * "name: reading" stays where it was; a "<name> Unit" line goes onto that
 * reading ("Height: 160" + "Height Unit: CM" → "160 CM"), and is dropped when
 * there is no such reading — a unit alone says nothing.
 */
export const takeVitals = (
  sections: PrescriptionSection[] | null | undefined,
): { vitals: PadVital[]; sections: PrescriptionSection[] } => {
  const vitals: PadVital[] = [];
  const units: { name: string; unit: string }[] = [];

  const rest = (sections ?? [])
    .map(section => {
      if (section?.key !== 'physicalExamination') return section;
      const groups = (section?.groups ?? [])
        .map(group => {
          if (!/vital/i.test(group?.groupName ?? '')) return group;
          const kept = (group?.lines ?? []).filter(line => {
            const match = VITAL_LINE.exec(asText(line?.text).trim());
            if (!match) return true;
            const name = match[1].trim();
            const reading = match[2].trim();
            if (UNIT_SUFFIX.test(name)) {
              units.push({ name: name.replace(UNIT_SUFFIX, '').toLowerCase(), unit: reading });
            } else {
              vitals.push({ label: name, value: asText(line?.note) ? `${reading} (${asText(line?.note)})` : reading });
            }
            return false;
          });
          return { ...group, lines: kept };
        })
        .filter(group => (group?.lines ?? []).length > 0);
      return { ...section, groups };
    })
    .filter(section => (section?.groups ?? []).length > 0);

  units.forEach(({ name, unit }) => {
    const vital = vitals.find(item => item.label.toLowerCase() === name);
    if (vital && !vital.value.toLowerCase().endsWith(unit.toLowerCase())) {
      vital.value = `${vital.value} ${unit}`;
    }
  });

  return { vitals, sections: rest };
};

/** How a printed prescription shortens a dosage form. */
const FORM_SHORT: Record<string, string> = {
  tablet: 'Tab.',
  tab: 'Tab.',
  capsule: 'Cap.',
  cap: 'Cap.',
  syrup: 'Syp.',
  syp: 'Syp.',
  suspension: 'Susp.',
  injection: 'Inj.',
  inj: 'Inj.',
  ointment: 'Oint.',
  suppository: 'Supp.',
  inhaler: 'Inh.',
};

/** "Tablet" as "Tab.", as on paper; a form it does not know is kept as it came. */
export const medicineForm = (type: string | null | undefined): string => {
  const text = asText(type).trim();
  return FORM_SHORT[text.toLowerCase().replace(/\.$/, '')] ?? text;
};

/** "1+0+1" as "1 + 0 + 1", so the times of day read apart. */
export const formatDose = (dose: string | null | undefined): string =>
  asText(dose).trim().replace(/\s*\+\s*/g, ' + ');

/** The medicine's form and name on one line: "Tab. Napa 500 mg". */
export const medicineTitle = (medicine: Pick<PrescriptionMedicine, 'type' | 'brand'> | null | undefined) =>
  [medicineForm(medicine?.type), asText(medicine?.brand).trim()].filter(Boolean).join(' ');

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * How old the patient was on the day of the prescription — whole years, and
 * months for a baby. Null when either date cannot be read or the birth is later.
 */
export const ageOnDay = (
  dateOfBirth: string | null | undefined,
  day: string | null | undefined,
): { years: number; months: number } | null => {
  const birth = DAY.exec(asText(dateOfBirth).trim());
  const on = DAY.exec(asText(day).trim());
  if (!birth || !on) return null;
  let months = (Number(on[1]) - Number(birth[1])) * 12 + (Number(on[2]) - Number(birth[2]));
  if (Number(on[3]) < Number(birth[3])) months -= 1;
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
};

/**
 * The age as the server words it: "29Y 3M 5D" with the empty parts left out ("3M 5D"),
 * or whole years alone ("29") as it sent before 2026-12-02. Null for anything else.
 */
export const serverAgeOf = (age: string | null | undefined): { years: number; months: number } | null => {
  const text = asText(age).trim();
  if (/^\d+$/.test(text)) return Number(text) > 0 ? { years: Number(text), months: 0 } : null;
  const parts = /^(?:(\d+)\s*Y)?\s*(?:(\d+)\s*M)?\s*(?:(\d+)\s*D)?$/i.exec(text);
  if (!text || !parts) return null;
  return { years: Number(parts?.[1] ?? 0), months: Number(parts?.[2] ?? 0) };
};

/** "#2F45E5" at the given opacity — for the sheet's hairlines and tints, drawn from the theme. */
export const withAlpha = (hex: string | null | undefined, alpha: number): string => {
  const match = /^#?([0-9a-f]{6})$/i.exec(asText(hex).trim());
  if (!match) return hex ?? 'transparent';
  const value = parseInt(match[1], 16);
  // eslint-disable-next-line no-bitwise
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
};

/** Any Bangla letter. */
const BANGLA = /[ঀ-৿]/;

/**
 * The doctor's page-layout header split by script, as the pad prints it: the
 * first column written in Bangla, and the first one that is not. A column is
 * judged by its own text, not its place, so the layout's order does not matter.
 */
export const splitHeaderColumns = (columns: unknown): { bangla: string[]; english: string[] } => {
  const list = (Array.isArray(columns) ? columns : [])
    .map(column => (Array.isArray(column) ? column.map(asText).map(line => line.trim()).filter(Boolean) : []))
    .filter(column => column.length > 0);
  const bangla = list.find(column => BANGLA.test(column.join(' '))) ?? [];
  const english = list.find(column => column !== bangla && !BANGLA.test(column.join(' '))) ?? [];
  return { bangla, english };
};

/**
 * The day the sheet carries. For a patient upload it is the date on the paper
 * (`sourceDate` — read by the AI and checked on review), as the printed copy's
 * "Prescription date"; the upload day only when it has none or it cannot be
 * read. A doctor's prescription keeps the day it was written.
 */
export const sheetDate = (
  rx?: { isUploaded?: boolean | null; sourceDate?: unknown; prescribedAt?: unknown } | null,
): string => {
  const source = asText(rx?.sourceDate).trim();
  if (rx?.isUploaded && source && !Number.isNaN(new Date(source).getTime())) return source;
  return asText(rx?.prescribedAt).trim();
};
