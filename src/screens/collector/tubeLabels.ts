/**
 * A job's tube labels, printed from the phone as the portal prints them: one
 * 50×25 mm label a page (a Bluetooth or portable label printer set up as the
 * phone's printer) — CODE128, "<bill no>/<barcode>", NAME/Gender/Age, the
 * tests. Only tubes that already have a barcode are printed.
 */
import { CollectorJob } from '@app/core';
import { encodeCode128 } from '../../components/code128';
import { ageOf } from './collectorUi';

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

/** The barcode as an SVG of bars — the modules from the app's own CODE128 encoder. */
export const barcodeSvg = (value: string, height = 34): string => {
  const modules = encodeCode128(value) ?? [];
  if (!modules.length) return '';
  let x = 0;
  const bars: string[] = [];
  modules.forEach((width, index) => {
    if (index % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${width}" height="${height}"/>`);
    x += width;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} ${height}" preserveAspectRatio="none">${bars.join('')}</svg>`;
};

/** The printable page; '' when no tube has a barcode yet. */
export const tubeLabelsHtml = (job: CollectorJob | null | undefined, today = new Date()): string => {
  const tubes = (job?.tubes ?? []).filter(tube => !!tube?.barcode);
  if (!tubes.length) return '';
  const age = ageOf(job?.patientDob, today);
  const line = [(job?.patientName ?? '').toUpperCase(), job?.gender, age === null ? '' : `${age}Y`].filter(Boolean).join('/');
  const labels = tubes
    .map(
      tube =>
        `<div class="label"><div class="bc">${barcodeSvg(tube?.barcode ?? '')}</div>` +
        `<div class="id">${escapeHtml(job?.billCode || job?.orderCode)}/${escapeHtml(tube?.barcode)}</div>` +
        `<div class="row">${escapeHtml(line)}</div>` +
        `<div class="test">${escapeHtml(tube?.tests || tube?.container)}</div></div>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Tube labels</title><style>
*{box-sizing:border-box;margin:0;padding:0}@page{size:50mm 25mm;margin:0}
body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff}
.label{width:50mm;height:25mm;padding:1.2mm 2mm .8mm;overflow:hidden;line-height:1.1;break-after:page;page-break-after:always}
.label:last-child{break-after:auto;page-break-after:auto}
.bc{text-align:center;margin-bottom:.6mm}.bc svg{height:8.5mm;width:42mm;display:block;margin:0 auto;fill:#000}
.id,.row{font-size:7.5pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.3mm}
.test{font-size:7pt;margin-top:.3mm;overflow:hidden;max-height:6mm}
</style></head><body>${labels}</body></html>`;
};

interface PrintModule {
  print?: (options: { html: string; jobName?: string }) => Promise<unknown>;
}

let printModule: PrintModule | null | undefined;
const loadPrint = (): PrintModule | null => {
  if (printModule === undefined) {
    try {
      const module = require('react-native-print');
      printModule = (module?.default ?? module) as PrintModule;
    } catch (error: any) {
      console.log('print unavailable ==>', error?.message);
      printModule = null;
    }
  }
  return printModule ?? null;
};

/** Opens the phone's print screen with the labels. False when nothing could be printed. */
export const printTubeLabels = async (job: CollectorJob | null | undefined): Promise<boolean> => {
  const html = tubeLabelsHtml(job);
  const module = loadPrint();
  if (!html || typeof module?.print !== 'function') return false;
  try {
    await module.print({ html, jobName: `Tube labels ${job?.billCode || job?.orderCode || ''}`.trim() });
    return true;
  } catch (error: any) {
    console.log('print labels error ==>', error?.message);
    return false;
  }
};
