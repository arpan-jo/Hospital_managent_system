import { repeatsSpecialty, splitOnMatch } from './doctorText';

describe('splitOnMatch', () => {
  it('cuts the text around the first match, ignoring case', () => {
    expect(splitOnMatch('Dr. Mahmuda Rahman Dipu', 'rahman')).toEqual([
      'Dr. Mahmuda ',
      'Rahman',
      ' Dipu',
    ]);
    expect(splitOnMatch('DR. MD. MIJANUR RAHMAN', 'Rahman')).toEqual([
      'DR. MD. MIJANUR ',
      'RAHMAN',
      '',
    ]);
  });

  it('ignores spaces around what was typed', () => {
    expect(splitOnMatch('Oncology', '  onco ')).toEqual(['', 'Onco', 'logy']);
  });

  it('gives null when nothing was typed or nothing matches', () => {
    expect(splitOnMatch('Oncology', '')).toBeNull();
    expect(splitOnMatch('Oncology', '   ')).toBeNull();
    expect(splitOnMatch('Oncology', 'zzqx')).toBeNull();
    expect(splitOnMatch(null, 'onco')).toBeNull();
  });
});

describe('repeatsSpecialty', () => {
  it('treats spelling variants of one field as the same', () => {
    expect(repeatsSpecialty('Pediatrics', 'Paediatrics')).toBe(true);
    expect(repeatsSpecialty('Gastroenterology', 'Gastroenterology')).toBe(true);
    expect(repeatsSpecialty('Physical Medicine & Rehabilitation', 'Physical Medicine & Rehabilitation')).toBe(true);
  });

  it('keeps a department that adds something', () => {
    expect(repeatsSpecialty('Medicine Specialist', 'General Medicine')).toBe(false);
    expect(repeatsSpecialty('Scientific Officer', 'Laboratory Services')).toBe(false);
    expect(repeatsSpecialty('Doctor', 'Nephrology')).toBe(false);
  });

  it('says nothing repeats when either is missing', () => {
    expect(repeatsSpecialty('', 'Oncology')).toBe(false);
    expect(repeatsSpecialty('Oncology', null)).toBe(false);
  });
});
