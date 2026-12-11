// Many stills of several compositions from one bundle, one browser, one tab at a time.
//   node many-stills.cjs <bundleDir> <outDir> <scale> <Comp>:<prefix>:<f,f,...> [...]
const path = require('node:path');
const trailer = path.resolve(__dirname, '..');
const { openBrowser, selectComposition, renderStill } = require(require.resolve('@remotion/renderer', { paths: [trailer] }));
(async () => {
  const [bundleDir, outDir, scale, ...jobs] = process.argv.slice(2);
  const serveUrl = path.resolve(bundleDir);
  const browser = await openBrowser('chrome', { chromiumOptions: {} });
  try {
    for (const job of jobs) {
      const [id, prefix, list] = job.split(':');
      const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser, logLevel: 'error' });
      for (const f of list.split(',').map(Number)) {
        const output = path.join(outDir, `${prefix}-${String(f).padStart(4, '0')}.png`);
        const t = Date.now();
        try {
          await renderStill({ serveUrl, composition, frame: f, output, puppeteerInstance: browser, scale: Number(scale), overwrite: true, logLevel: 'error' });
          console.log(`still: ${output} ${Date.now() - t} ms`);
        } catch (e) {
          console.log(`still: FAILED ${output} ${String(e).slice(0, 300)}`);
        }
      }
    }
  } finally {
    await browser.close({ silent: true });
  }
})();
