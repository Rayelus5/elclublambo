// The composer's guide as a PDF (lote 1.1, PR13): docs/ost/guia-compositor.html printed by Chromium (Playwright's
// page.pdf), with its own fonts and backgrounds, on the A4 pages its CSS sets. The PDF is what the owner sends the
// composer; it never goes in the repo.
//   node games/galaxy/scripts/ost-guide-pdf.mjs [salida]
// `salida` is a .pdf file or a folder; without it, «Guía de la banda sonora.pdf» in the owner's Downloads, in the folder
// «Galaxy Survivor - Guía de la banda sonora». Playwright's Chromium is needed once: pnpm -C games/galaxy exec playwright install chromium
import { mkdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const NAME = 'Guía de la banda sonora.pdf';
const guide = resolve(import.meta.dirname, '../docs/ost/guia-compositor.html');
const arg = process.argv[2];
const out = !arg
  ? join(homedir(), 'Downloads', 'Galaxy Survivor - Guía de la banda sonora', NAME)
  : statSync(arg, { throwIfNoEntry: false })?.isDirectory() || !arg.toLowerCase().endsWith('.pdf')
    ? join(resolve(arg), NAME)
    : resolve(arg);
mkdirSync(dirname(out), { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(guide).href);
  // The page's own fonts, before printing (this runs in the page).
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true });
} finally {
  await browser.close();
}
process.stdout.write(`Guía en PDF: ${out}\n`);
