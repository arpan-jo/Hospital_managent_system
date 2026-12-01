import { CollectorJob } from '@app/core';
import { barcodeSvg, tubeLabelsHtml } from './tubeLabels';

jest.mock('@app/core', () => jest.requireActual('../../../packages/core/src/utils/format'));

const job = (over: Partial<CollectorJob>): CollectorJob =>
  ({ orderId: 1, orderCode: 'HC-2612-000001', tubes: [], ...over }) as CollectorJob;

describe('tube labels', () => {
  it('draws the barcode as bars only, sized to its modules', () => {
    const svg = barcodeSvg('ABC123');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('<rect');
    expect(svg).not.toMatch(/undefined|NaN/);
    expect(barcodeSvg('')).toBe('');
  });

  it('prints one 50×25 mm label per tube that has a barcode, as the lab desk prints it', () => {
    const html = tubeLabelsHtml(
      job({
        billCode: 'B-1',
        patientName: 'Abir',
        gender: 'Male',
        patientDob: '1983-06-01',
        tubes: [
          { tubeId: 1, container: 'EDTA', sampleType: 'Blood', tests: 'CBC, ESR', barcode: '2612001' },
          { tubeId: 2, container: 'Plain', sampleType: 'Blood', tests: '', barcode: '' },
        ],
      }),
      new Date(2026, 11, 1),
    );
    expect(html).toContain('@page{size:50mm 25mm');
    expect(html.match(/class="label"/g)).toHaveLength(1);
    expect(html).toContain('B-1/2612001');
    expect(html).toContain('ABIR/Male/43Y');
    expect(html).toContain('CBC, ESR');
  });

  it('escapes what the patient or desk typed, and prints nothing without a barcode', () => {
    const html = tubeLabelsHtml(
      job({ patientName: '<b>x</b>', tubes: [{ tubeId: 1, container: 'EDTA', sampleType: '', tests: 'a & b', barcode: '9' }] }),
    );
    expect(html).toContain('&lt;B&gt;X&lt;/B&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).not.toContain('<b>x</b>');
    expect(tubeLabelsHtml(job({ tubes: [] }))).toBe('');
  });
});
