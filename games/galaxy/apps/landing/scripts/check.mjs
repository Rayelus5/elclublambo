// Local check of the built landing (plan «galaxysurvivor.es», PR 4), in a real Chromium, with the game server's CSP:
// every size without sideways overflow nor console or CSP errors, the page whole without JavaScript, nothing moving or
// playing with reduced motion, no clip downloaded before it is reached, and the phone notice for «Jugar gratis».
// Portada v2: the live sky (it fades in, covers the screen, moves, stays still with reduced motion, costs under 2 ms a
// frame) and the winter (snow and frost on 15 December, none on 15 March). Portada v2, PR 2: the home as the server
// fills it with Season 3 (its real records in ops/launch), coming and open: the countdown ticks and opens the season by
// itself, the skins' carousel turns, holds and pauses, nothing overflows. PR 3: nothing of YouTube before a click; the
// click opens the privacy-enhanced player with the right video (the Short on a phone held upright), closing removes it.
// The Windows app: its links only on Windows, the download and its notice.
// Screenshots go to __shots__/ (ignored). Run after `pnpm build`:  node scripts/check.mjs
import { createReadStream, existsSync, readFileSync, statSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, devices } from 'playwright';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const dist = here('../dist/');
const shots = here('../__shots__/');
mkdirSync(shots, { recursive: true });
// The game server's CSP, read from its source so this check follows it.
const headers = readFileSync(here('../../server/src/security/headers.ts'), 'utf8');
const CSP = [...headers.matchAll(/^\s+"([a-z-]+ [^"]+)",?$/gm)].map((m) => m[1]).join('; ');
if (!CSP.includes("style-src 'self'")) throw new Error('could not read the CSP');
// The home's own: the game's and the trailer's frame (LANDING_CSP); the other pages keep the game's.
const TRAILER_FRAME = headers.match(/TRAILER_FRAME = '([^']+)'/)?.[1];
if (!TRAILER_FRAME) throw new Error('could not read the trailer frame');
const HOME_CSP = CSP.replace(/frame-src [^;]+/, (d) => `${d} ${TRAILER_FRAME}`);
const routes = Object.fromEntries(JSON.parse(readFileSync(dist + 'routes.json', 'utf8')).files.filter((f) => f.route).map((f) => [f.route, f.file]));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain', '.xml': 'application/xml' };

// The home as the server fills it (apps/server/src/landing.ts) with Season 3, at a moment of each state: /?temporada=llega
// on 15 December, /?temporada=disponible on 10 January.
const { fillLandingSeason, landingSeasonView } = await import(pathToFileURL(here('../dist-ssr/entry.js')).href);
const launch = (f) => JSON.parse(readFileSync(here(`../../../ops/launch/2027-01-01-temporada-3/${f}.json`), 'utf8'));
const S3 = { ...launch('temporada'), state: 'scheduled' };
// As on PRE: the Season 2 stays open until the 3 starts (stretched for the Torneo Navideño); the landing shows the 3.
const S2 = { ...JSON.parse(readFileSync(here('../../../ops/launch/2026-12-01-torneo-navideno/temporada.json'), 'utf8')), state: 'scheduled' };
const SEASON_AT = { llega: new Date('2026-12-15T12:00:00Z'), disponible: new Date('2027-01-10T12:00:00Z') };
const seasonHome = (now) =>
  fillLandingSeason(
    readFileSync(dist + 'index.html', 'utf8'),
    landingSeasonView({ now, seasons: [S2, S3], anomalies: launch('content').anomalies, skins: launch('cosmetics').skins, events: launch('events').list }),
    now,
  );

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = decodeURIComponent(url.pathname);
  const season = SEASON_AT[url.searchParams.get('temporada')];
  if (path === '/' && season) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': HOME_CSP });
    res.end(seasonHome(season));
    return;
  }
  let file = routes[path] ?? path.slice(1);
  let status = 200;
  if (!file || !existsSync(dist + file) || statSync(dist + file).isDirectory()) [file, status] = ['404.html', 404];
  res.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-security-policy': path === '/' ? HOME_CSP : CSP });
  createReadStream(join(dist, file)).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.log(`  ✗ ${msg}`);
};

async function open(page, path) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`)));
  await page.goto(base + path, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return errors;
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// 1. Every size: no overflow, no errors, the H1 seen, no clip downloaded at the top; screenshots of every stop.
for (const [w, h] of [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const mp4 = [];
  page.on('request', (r) => r.url().endsWith('.mp4') && mp4.push(r.url()));
  const errors = await open(page, '/');
  await page.waitForTimeout(600);
  if (mp4.length) fail(`${w}: clips requested at the top (${mp4.length})`);
  if (!(await page.evaluate(() => document.documentElement.classList.contains('sky-on')))) fail(`${w}: the live sky did not start`);
  if (!(await page.locator('h1').isVisible())) fail(`${w}: H1 not visible`);
  const n = await page.evaluate(() => document.querySelectorAll('main > section').length);
  for (let i = 0; i < n; i++) {
    await page.evaluate((i) => {
      const s = document.querySelectorAll('main > section')[i];
      scrollTo({ top: s.offsetTop + s.offsetHeight / 2 - innerHeight / 2, behavior: 'instant' });
    }, i);
    await page.waitForTimeout(i === 0 ? 300 : 1300);
    if ((await overflow(page)) > 0) fail(`${w}: overflow at section ${i}`);
    await page.screenshot({ path: `${shots}home-${w}-${String(i).padStart(2, '0')}.png` });
  }
  // At the bottom of the page every star layer still fills the screen (landing review: they ran out further down).
  const bare = await page.evaluate(() =>
    [...document.querySelectorAll('.sky i')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top > 1 || r.bottom < innerHeight - 1;
    }).length,
  );
  if (bare) fail(`${w}: ${bare} star layers no longer cover the screen at the bottom`);
  const canvas = await page.evaluate(() => {
    const r = document.querySelector('.sky-canvas')?.getBoundingClientRect();
    return r && r.top <= 0 && r.left <= 0 && r.bottom >= innerHeight - 1 && r.right >= innerWidth - 1;
  });
  if (!canvas) fail(`${w}: the sky canvas does not cover the screen at the bottom`);
  if (errors.length) fail(`${w}: ${errors.join(' | ')}`);
  console.log(`${w}×${h}: ${n} sections`);
  await page.close();
}

// 2. Phone: whole page, no overflow, «Jugar gratis» opens the notice instead of the game.
{
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors = await open(page, '/');
  if ((await overflow(page)) > 0) fail('phone: overflow');
  await page.screenshot({ path: `${shots}phone-top.png` });
  await page.locator('.hero [data-play]').click();
  if (!(await page.locator('#desktop-only').isVisible())) fail('phone: notice not shown');
  if (!page.url().endsWith('/')) fail(`phone: navigated to ${page.url()}`);
  await page.screenshot({ path: `${shots}phone-notice.png` });
  await page.keyboard.press('Escape');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${shots}phone-middle.png` });
  if (errors.length) fail(`phone: ${errors.join(' | ')}`);
  await ctx.close();
}

// 3. Without JavaScript: every section title is visible (reveals only hide under html.js).
{
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(base + '/');
  const hidden = await page.evaluate(() => [...document.querySelectorAll('h1, h2, .gcard, .tile, .ping')].filter((e) => getComputedStyle(e).opacity === '0' || getComputedStyle(e).clipPath.includes('0%')).length);
  if (hidden) fail(`no JS: ${hidden} elements hidden`);
  await ctx.close();
}

// 4. Reduced motion: no clip plays, nothing hidden, no route.
{
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  await open(page, '/');
  for (const id of ['incursion', 'nucleo', 'grupo']) {
    await page.evaluate((id) => document.getElementById(id).scrollIntoView(), id);
    await page.waitForTimeout(700);
  }
  const playing = await page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => !v.paused).length);
  if (playing) fail(`reduced motion: ${playing} clips playing`);
  if (await page.locator('#route').isVisible()) fail('reduced motion: the route is shown');
  // Nothing moves with the scroll either: no parallax in the sky, the planet or the station (landing review).
  const moved = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.sky i')) if (getComputedStyle(el).backgroundPositionY.split(',').some((v) => !/^0(px|%)?$/.test(v.trim()))) out.push(el.className);
    for (const el of document.querySelectorAll('.planet, .station')) if (getComputedStyle(el).transform !== 'none') out.push(el.className);
    return out;
  });
  if (moved.length) fail(`reduced motion: moving with the scroll: ${moved.join(', ')}`);
  await ctx.close();
}

// 6. The sky: it moves, stays still with reduced motion, and costs under 2 ms a frame with the snow on (1920, winter).
const skyPixels = (page) => page.evaluate(() => document.querySelector('.sky-canvas').toDataURL());
const inkOf = (page, sel) =>
  page.evaluate((sel) => {
    const c = document.querySelector(sel);
    if (!c) return -1;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  }, sel);
{
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00'));
  await open(page, '/');
  await page.waitForTimeout(1000);
  const a = await skyPixels(page);
  await page.waitForTimeout(700);
  if (a === (await skyPixels(page))) fail('sky: not moving');
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const script = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
  const s0 = await script();
  await page.waitForTimeout(3000);
  const perFrame = ((await script()) - s0) * 1000 / (3 * 30);
  console.log(`sky + snow: ${perFrame.toFixed(2)} ms of script per frame (headless, no GPU)`);
  if (perFrame > 2) fail(`sky: ${perFrame.toFixed(2)} ms per frame, over 2`);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00'));
  await open(page, '/');
  await page.waitForTimeout(1000);
  const a = await skyPixels(page);
  await page.evaluate(() => scrollTo(0, 300));
  await page.waitForTimeout(800);
  if (a !== (await skyPixels(page))) fail('reduced motion: the sky moves');
  if ((await inkOf(page, '.wi-snow')) > 0) fail('reduced motion: it snows');
  await ctx.close();
}

// 7. Winter: snow and frost on 15 December, none on 15 March (the visitor's own date).
for (const [day, want] of [['2026-12-15T12:00:00', true], ['2027-01-31T20:00:00', true], ['2027-03-15T12:00:00', false]]) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(day));
  const errors = await open(page, '/');
  await page.waitForTimeout(1500);
  const winter = await page.evaluate(() => document.documentElement.classList.contains('winter'));
  const frost = await page.locator('.wi-tl').isVisible();
  const snow = await inkOf(page, '.wi-snow');
  if (winter !== want || frost !== want || (want ? snow <= 0 : snow !== -1)) fail(`winter on ${day}: class ${winter}, frost ${frost}, snow ${snow}`);
  if (want && day.startsWith('2026')) {
    await page.screenshot({ path: `${shots}winter-top.png` });
    await page.evaluate(() => scrollTo(0, innerHeight * 1.2));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${shots}winter-scrolled.png` });
  }
  if (errors.length) fail(`winter ${day}: ${errors.join(' | ')}`);
  await ctx.close();
}

// 8. The season, as the server fills the home.
const pressed = (page) => page.evaluate(() => [...document.querySelectorAll('.ss-opt')].findIndex((b) => b.getAttribute('aria-pressed') === 'true'));
for (const [w, h] of [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const mp4 = [];
  page.on('request', (r) => r.url().endsWith('.mp4') && mp4.push(r.url()));
  // The visitor's clock a little before the server's moment, then stopped on it: the countdown is then exact.
  await page.clock.install({ time: new Date(SEASON_AT.llega.getTime() - 5000) });
  const errors = await open(page, '/?temporada=llega');
  if ((await page.locator('h1').innerText()).trim() !== 'El Gran Frío') fail(`season ${w}: the hero is not the season's`);
  if (mp4.length) fail(`season ${w}: clips requested at the top`);
  await page.clock.pauseAt(SEASON_AT.llega);
  await page.clock.runFor(1000);
  const cd = () => page.evaluate(() => [...document.querySelectorAll('[data-cd]')].map((b) => b.textContent).join(':'));
  if ((await cd()) !== '16:10:59:59') fail(`season ${w}: countdown ${await cd()}`);
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${shots}season-${w}-hero.png` });
  // Every section without overflow; the season's own section shot whole.
  const n = await page.evaluate(() => document.querySelectorAll('main > section').length);
  for (let i = 0; i < n; i++) {
    await page.evaluate((i) => document.querySelectorAll('main > section')[i].scrollIntoView({ block: 'center', behavior: 'instant' }), i);
    if ((await overflow(page)) > 0) fail(`season ${w}: overflow at section ${i}`);
  }
  await page.locator('#temporada').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.locator('#temporada').screenshot({ path: `${shots}season-${w}-section.png` });
  // The strips step through their frames (Escarcha: six).
  const n6 = await page.evaluate(() => getComputedStyle(document.querySelector('.ss-big')).getPropertyValue('--n').trim());
  if (n6 !== '6' || !(await page.locator('.ss-big.run').count())) fail(`season ${w}: the big skin is not animated (--n ${n6})`);
  // The carousel turns by itself (a real 2.6 s), holds under the pointer, and the controls move it.
  await page.locator('[data-skins]').scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3000);
  if ((await pressed(page)) !== 1) fail(`season ${w}: the carousel did not turn (${await pressed(page)})`);
  await page.locator('.ss-stage').hover();
  await page.waitForTimeout(3000);
  if ((await pressed(page)) !== 1) fail(`season ${w}: the carousel turned under the pointer`);
  await page.locator('[data-next]').click();
  if ((await pressed(page)) !== 2 || (await page.locator('.ss-name').innerText()) !== 'Chispa escarcha') fail(`season ${w}: «next» shows ${await page.locator('.ss-name').innerText()}`);
  await page.locator('[data-prev]').click();
  await page.locator('[data-prev]').click();
  await page.locator('[data-prev]').click();
  if ((await pressed(page)) !== 7) fail(`season ${w}: «previous» does not wrap (${await pressed(page)})`);
  // The visitor's pick stops the turning (WAI-ARIA carousel): it waits for «play», which turns it again; pause stops it.
  const label = () => page.locator('[data-pause]').getAttribute('aria-label');
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3000);
  if ((await pressed(page)) !== 7 || (await label()) !== 'Reanudar el carrusel') fail(`season ${w}: a pick does not stop the carousel (${await pressed(page)})`);
  await page.locator('[data-pause]').click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3000);
  if ((await pressed(page)) !== 0 || (await label()) !== 'Pausar el carrusel') fail(`season ${w}: «play» does not turn it again (${await pressed(page)})`);
  await page.locator('[data-pause]').click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3000);
  if ((await pressed(page)) !== 0 || (await label()) !== 'Reanudar el carrusel') fail(`season ${w}: pause does not stop it`);
  // From the keyboard, the focus on the panel holds it.
  await page.locator('[data-pause]').click();
  await page.mouse.move(2, 2);
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(3000);
  if ((await pressed(page)) !== 0) fail(`season ${w}: the keyboard focus does not hold the carousel`);
  // The countdown ticks, and opens the season at zero without a reload.
  await page.clock.runFor(3000);
  if ((await cd()) !== '16:10:59:56') fail(`season ${w}: the countdown does not tick (${await cd()})`);
  await page.clock.fastForward(Date.parse(S3.startsAt) - SEASON_AT.llega.getTime());
  await page.waitForTimeout(100);
  if ((await page.locator('.ss-soon').isVisible()) || !(await page.locator('.ss-hero .ss-live').isVisible())) fail(`season ${w}: the countdown did not open the season`);
  if (errors.length) fail(`season ${w}: ${errors.join(' | ')}`);
  console.log(`season ${w}×${h}: ok`);
  await ctx.close();
}
// The season's hero is taller than the evergreen one: on short laptop screens its buttons still clear the launchpad.
for (const [w, h] of [[1280, 720], [1366, 768], [1536, 864], [1600, 900], [1920, 1080]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(base + '/?temporada=llega', { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  const gap = await page.evaluate(() => {
    const ctas = Math.max(...[...document.querySelectorAll('.hero .ctas .btn')].map((e) => e.getBoundingClientRect().bottom));
    return Math.round(document.querySelector('.hero .pad').getBoundingClientRect().top - ctas);
  });
  if (gap < 32) fail(`season hero ${w}x${h}: the buttons are ${gap} px from the launchpad`);
  await ctx.close();
}

// The trailer card: its play button sits on the poster's middle and never on the card's title, phone to desktop.
for (const opts of [devices['iPhone SE'], devices['iPhone 13'], { viewport: { width: 700, height: 900 } }, { viewport: { width: 900, height: 900 } }, { viewport: { width: 1600, height: 900 } }]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(base + '/?temporada=llega', { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  await page.locator('.ss-trailer').scrollIntoViewIfNeeded();
  const m = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const play = r('.ss-bigplay'), title = r('.ss-tr-t b'), img = r('.ss-trailer img');
    return { clear: Math.round(title.top - play.bottom), off: Math.round(Math.abs(play.top + play.height / 2 - (img.top + img.height / 2))) };
  });
  const w = opts.viewport.width;
  if (m.clear < 8) fail(`trailer card ${w}: the play button is ${m.clear} px from the title`);
  if (m.off > 4) fail(`trailer card ${w}: the play button is ${m.off} px off the poster's middle`);
  await ctx.close();
}

// The header keeps one line with the season's link in the menu, down to where the menu hides.
for (const w of [1081, 1100, 1180]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(base + '/?temporada=llega', { waitUntil: 'load' });
  // Every web font loaded before measuring (a fallback font is narrower and hides the wrap).
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  const bad = await page.evaluate(() => {
    const tops = [...document.querySelectorAll('.top nav a, .top .acts > *')].map((a) => [a.textContent, a.getBoundingClientRect()]);
    return tops.filter(([, r]) => r.height > 48 || r.top < 0 || r.bottom > 76).map(([t]) => t);
  });
  if (bad.length) fail(`season header ${w}: wraps or overflows (${bad.join(', ')})`);
  await page.screenshot({ path: `${shots}season-header-${w}.png`, clip: { x: 0, y: 0, width: w, height: 90 } });
  await ctx.close();
}

// Open: «Ya disponible» and no countdown; on a phone, upright, whole; without JavaScript, whole; with reduced motion,
// the carousel waits for a press.
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: SEASON_AT.disponible });
  const errors = await open(page, '/?temporada=disponible');
  if (!(await page.locator('.ss-live').isVisible()) || (await page.locator('.ss-soon').count())) fail('season open: not «Ya disponible»');
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${shots}season-open-hero.png` });
  if (errors.length) fail(`season open: ${errors.join(' | ')}`);
  await ctx.close();
}
for (const [label, opts] of [['phone', { ...devices['iPhone 13'] }], ['no JS', { javaScriptEnabled: false, viewport: { width: 1600, height: 900 } }], ['reduced motion', { reducedMotion: 'reduce', viewport: { width: 1600, height: 900 } }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  if (opts.javaScriptEnabled !== false) await page.clock.install({ time: SEASON_AT.llega });
  await page.goto(base + '/?temporada=llega', { waitUntil: 'load' });
  if ((await overflow(page)) > 0) fail(`season ${label}: overflow`);
  if (!(await page.locator('.ss-cd').isVisible())) fail(`season ${label}: no countdown`);
  const slug = label.replace(/ /g, '-');
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${shots}season-${slug}-hero.png` });
  await page.locator('#temporada').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${shots}season-${slug}-section.png`, fullPage: false });
  if (label === 'no JS' && (await page.locator('.ss-ctl').isVisible())) fail('season no JS: carousel controls shown');
  if (label === 'reduced motion') {
    await page.locator('[data-skins]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(3000);
    if ((await pressed(page)) !== 0 || !(await page.locator('[data-skins].paused').count())) fail('season reduced motion: the carousel turns by itself');
  }
  await ctx.close();
}

// 9. The trailer: YouTube answers here with a stand-in page (nothing leaves this machine).
async function trailerPage(opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const outside = [];
  // On the context, so the tabs «Abrir en YouTube» opens stay here too.
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => {
    outside.push(r.request().url());
    return r.request().url().startsWith('https://www.youtube-nocookie.com/embed/') ? r.fulfill({ contentType: 'text/html', body: '<p>player</p>' }) : r.abort();
  });
  const errors = await open(page, '/?temporada=llega');
  await page.waitForTimeout(800);
  return { ctx, page, outside, errors };
}
const playerSrc = (page) => page.locator('.tr-dlg iframe').getAttribute('src');
{
  const { ctx, page, outside, errors } = await trailerPage({ viewport: { width: 1600, height: 900 } });
  if (outside.length) fail(`trailer: requests before a click: ${outside.join(', ')}`);
  if ((await page.locator('iframe').count())) fail('trailer: an iframe before a click');
  await page.locator('.ss-hero [data-trailer]').click();
  if (!(await page.locator('.tr-dlg').isVisible())) fail('trailer: the hero button opens no dialog');
  if ((await playerSrc(page)) !== 'https://www.youtube-nocookie.com/embed/BplLUfiuIM8?autoplay=1&rel=0&playsinline=1') fail(`trailer: player ${await playerSrc(page)}`);
  if ((await page.locator('.tr-dlg iframe').getAttribute('referrerpolicy')) !== 'strict-origin-when-cross-origin') fail('trailer: the player sends no referrer');
  if (!page.url().includes('127.0.0.1')) fail(`trailer: navigated to ${page.url()}`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}trailer-1600.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if ((await page.locator('.tr-dlg').isVisible()) || (await page.locator('iframe').count())) fail('trailer: closing leaves the player');
  // The section's card opens it too; a click outside closes it.
  await page.locator('.ss-trailer').scrollIntoViewIfNeeded();
  await page.locator('.ss-trailer').click();
  if (!(await page.locator('.tr-dlg iframe').count())) fail('trailer: the card opens no player');
  await page.mouse.click(5, 5);
  await page.waitForTimeout(200);
  if (await page.locator('.tr-dlg').isVisible()) fail('trailer: a click outside does not close it');
  if (outside.some((u) => !u.startsWith('https://www.youtube-nocookie.com/embed/'))) fail(`trailer: other requests: ${outside.join(', ')}`);
  // «Abrir en YouTube» takes the video to a new tab: the player here closes, so it does not play behind it.
  await page.locator('.ss-trailer').click();
  await Promise.all([ctx.waitForEvent('page'), page.locator('.tr-alt a').click()]);
  await page.waitForTimeout(200);
  if ((await page.locator('.tr-dlg').isVisible()) || (await page.locator('iframe').count())) fail('trailer: the player keeps playing behind «Abrir en YouTube»');
  if (errors.length) fail(`trailer: ${errors.join(' | ')}`);
  await ctx.close();
}
{
  // A browser without <dialog>: the link opens YouTube as it is and no hidden player stays in the page.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    HTMLDialogElement.prototype.showModal = () => {
      throw new Error('no dialog');
    };
  });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  await open(page, '/?temporada=llega');
  await Promise.all([ctx.waitForEvent('page'), page.locator('.ss-hero [data-trailer]').click()]);
  await page.waitForTimeout(200);
  if (await page.locator('iframe').count()) fail('trailer without dialog: a hidden player stays in the page');
  await ctx.close();
}
{
  const { ctx, page, errors } = await trailerPage({ ...devices['iPhone 13'] });
  await page.locator('.ss-hero [data-trailer]').click();
  if (!(await playerSrc(page))?.includes('/embed/1YjlwP1uPtY?')) fail(`trailer phone: player ${await playerSrc(page)}`);
  if ((await page.locator('.tr-alt a').getAttribute('href')) !== 'https://www.youtube.com/shorts/1YjlwP1uPtY') fail('trailer phone: «Abrir en YouTube» is not the Short');
  if ((await overflow(page)) > 0) fail('trailer phone: overflow');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}trailer-phone.png` });
  if (errors.length) fail(`trailer phone: ${errors.join(' | ')}`);
  await ctx.close();
}

// 5. The legal pages and the 404.
for (const path of ['/aviso-legal', '/privacidad', '/cookies', '/condiciones', '/nada']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = await open(page, path);
  if ((await overflow(page)) > 0) fail(`${path}: overflow`);
  // The 404 page itself is answered with a 404, which Chromium logs.
  const real = errors.filter((e) => !(path === '/nada' && e.includes('status of 404')));
  if (real.length) fail(`${path}: ${real.join(' | ')}`);
  await page.screenshot({ path: `${shots}page${path.replace(/\//g, '-')}.png`, fullPage: path === '/privacidad' });
  await page.close();
}

// 6. The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13): its links show on a Windows computer, under
// «Jugar gratis» and at the end, also in the season's hero; a click downloads (here a stand-in file for our redirect)
// and opens the notice, the page stays and «Cerrar» closes it. On a Mac, a phone or without JavaScript they stay hidden.
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const standInInstaller = (route) =>
  route.fulfill({ status: 200, headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="GalaxySurvivor-Windows.exe"' }, body: 'MZ' });
for (const [w, h] of [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]]) {
  const ctx = await browser.newContext({ userAgent: WIN_UA, viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.route('**/descargar/windows', standInInstaller);
  const errors = await open(page, '/');
  const hero = page.locator('.hero [data-desktop-download]');
  if ((await page.locator('[data-desktop-download]').count()) !== 2) fail(`windows ${w}: not two download links`);
  if (!(await hero.isVisible())) fail(`windows ${w}: the hero's link is hidden`);
  await page.screenshot({ path: `${shots}windows-${w}-hero.png` });
  const download = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await hero.click();
  const file = await download;
  if (file?.suggestedFilename() !== 'GalaxySurvivor-Windows.exe') fail(`windows ${w}: no download`);
  const notice = page.locator('#desktop-download');
  if (!(await notice.isVisible())) fail(`windows ${w}: the notice did not open`);
  if (!page.url().endsWith('/')) fail(`windows ${w}: navigated to ${page.url()}`);
  if ((await overflow(page)) > 0) fail(`windows ${w}: overflow with the notice`);
  await page.screenshot({ path: `${shots}windows-${w}-notice.png` });
  await notice.locator('.dl-close button').click();
  if (await notice.isVisible()) fail(`windows ${w}: «Cerrar» did not close the notice`);
  const final = page.locator('.final [data-desktop-download]');
  await final.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1300);
  if (!(await final.isVisible())) fail(`windows ${w}: the final link is hidden`);
  await page.screenshot({ path: `${shots}windows-${w}-final.png` });
  if (errors.length) fail(`windows ${w}: ${errors.join(' | ')}`);
  console.log(`windows ${w}×${h}: ok`);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ userAgent: WIN_UA, viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  const errors = await open(page, '/?temporada=llega');
  await page.waitForTimeout(600);
  if (!(await page.locator('.hero [data-desktop-download]').isVisible())) fail("windows: the season's hero has no link");
  if ((await overflow(page)) > 0) fail('windows: overflow in the season hero');
  await page.screenshot({ path: `${shots}windows-season-1600.png` });
  if (errors.length) fail(`windows season: ${errors.join(' | ')}`);
  await ctx.close();
}
for (const [label, opts] of [['mac', { userAgent: MAC_UA, viewport: { width: 1600, height: 900 } }], ['phone', { ...devices['iPhone 13'] }], ['no JS', { javaScriptEnabled: false, userAgent: WIN_UA, viewport: { width: 1600, height: 900 } }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await open(page, '/');
  const shown = await page.locator('[data-desktop-download]').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).length);
  if (shown) fail(`${label}: ${shown} download links shown`);
  await ctx.close();
}
console.log('windows app: ok');

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} problems` : '\nall good');
process.exit(failures.length ? 1 : 0);
