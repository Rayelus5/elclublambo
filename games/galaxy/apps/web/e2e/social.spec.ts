import { randomBytes, randomUUID } from 'node:crypto';
import type { HangarView, Leaderboard, RunResult, RunStart } from '@galaxy/shared';
import { encodeLog, SIM_VERSION, toBase64 } from '@galaxy/sim';
import { type Page, expect, skipProbeTest, test } from './fixtures';

// The season, the leaderboard and the profiles against the real server (GDD §14.1, §14.2, §12.1; M5a): a new account
// plays a one-minute run (started and finished through the API, one layer: a run counts from a minute; 25 experience
// and 8 points: 10 × the Nebulosa's pay, ×0,8, 2026-11-16), finds itself in the leaderboard marked as its own row, and a second account opens its profile, sees
// its level and season, and goes into its collection and its planetarium. The live season has dates: when none is open
// (the default season 1 ends on 2026-12-13), the same run gives its experience but no points, and the screens say the
// season is closed. Writes e2e_* accounts only.
const PASS = 'una-clave-larga-e2e';

async function newAccount(page: Page): Promise<string> {
  const username = `e2e_${randomBytes(4).toString('hex')}`;
  await page.goto('/galaxy/crear-cuenta');
  await page.getByLabel('Usuario').fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASS);
  await page.getByLabel('Repite la contraseña').fill(PASS);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await skipProbeTest(page);
  await expect(page.locator('.hud').getByText(username, { exact: true })).toBeVisible();
  return username;
}

function watchCsp(page: Page): string[] {
  const csp: string[] = [];
  page.on('console', (msg) => {
    if (/Content Security Policy/i.test(msg.text())) csp.push(msg.text());
  });
  return csp;
}

/** A one-minute run in the first layer, through the API: what a player who dies at the minute sends. */
async function shortRun(page: Page, origin: string): Promise<RunResult> {
  const hangar = (await (await page.request.get('/galaxy/api/hangar')).json()) as HangarView;
  const start = await page.request.post('/galaxy/api/runs', {
    headers: { origin, 'idempotency-key': randomUUID() },
    data: { sector: hangar.sector, probe: hangar.probe, simVersion: SIM_VERSION },
  });
  expect(start.status()).toBe(200);
  const run = (await start.json()) as RunStart;
  await page.waitForTimeout(61_500);
  const finish = await page.request.post(`/galaxy/api/runs/${run.id}/finish`, {
    headers: { origin, 'idempotency-key': randomUUID() },
    data: { outcome: 'died', ticks: 61 * 60, depth: 1, kills: 0, bossKills: 0, level: 1, loot: [{ coins: 0, dust: 0 }], hash: '0123456789abcdef', inputs: toBase64(encodeLog({ probes: 1, events: [] })) },
  });
  expect(finish.status()).toBe(200);
  return (await finish.json()) as RunResult;
}

test('jugar una incursión, verse en la clasificación y que otro abra tu perfil', async ({ page, baseURL, browser }) => {
  test.setTimeout(180_000);
  const csp = watchCsp(page);
  const player = await newAccount(page);
  const open = ((await (await page.request.get('/galaxy/api/leaderboard')).json()) as Leaderboard).season !== null;
  const result = await shortRun(page, baseURL!);
  // One whole minute (10) and a layer (15); 10 points while a season is open, × the Nebulosa's pay (0,8: 8 points;
  // experience never below ×1). While a season is open, half the points also come in its currency (M7d-1).
  expect(result.progress).toEqual({ xp: 25, level: 1, levelUp: false, points: open ? 8 : 0, ...(open ? { shards: 4 } : {}) });

  if (!open) {
    await page.goto('/galaxy/');
    await expect(page.getByRole('complementary', { name: 'Clasificación' })).toContainText('No hay ninguna temporada abierta');
    await page.goto('/galaxy/clasificacion');
    await expect(page.getByText('No hay ninguna temporada abierta')).toBeVisible();
    await page.goto(`/galaxy/perfil/${player}`);
    await expect(page.getByText('Todavía no ha puntuado esta temporada')).toBeVisible();
    expect(csp).toEqual([]);
    return;
  }

  // The title screen's season column has your place; the leaderboard marks your row.
  await page.goto('/galaxy/');
  const season = page.getByRole('complementary', { name: /Temporada/ });
  await expect(season.getByRole('region', { name: 'Tu puesto' })).toContainText('8 puntos');
  await season.getByRole('link', { name: 'Ver clasificación completa' }).click();
  await expect(page).toHaveURL(/\/galaxy\/clasificacion$/);
  await expect(page.getByRole('navigation', { name: 'Pestañas de la clasificación' }).getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page');
  const mine = page.locator('tr[aria-current="true"], .podium li[aria-current="true"]');
  await expect(mine).toContainText(player);
  await page.getByRole('link', { name: 'Profundidad' }).click();
  await expect(page).toHaveURL(/pestana=profundidad/);
  await expect(page.locator('tr[aria-current="true"], .podium li[aria-current="true"]')).toContainText(player);

  // Someone else opens that profile by its address and goes into the collection and the planetarium.
  const b = randomBytes(3);
  const other = await browser.newContext({ baseURL, extraHTTPHeaders: { 'cf-connecting-ip': `10.${b[0]}.${b[1]}.${b[2]}` } });
  const visitor = await other.newPage();
  const visitorCsp = watchCsp(visitor);
  await newAccount(visitor);
  await visitor.goto(`/galaxy/perfil/${player}`);
  await expect(visitor.getByRole('heading', { level: 1, name: player })).toBeVisible();
  // The player's level (the «Sondas» panel shows each probe's level too).
  await expect(visitor.locator('.profile-level-chip')).toHaveText('Nivel 1');
  await expect(visitor.getByRole('region', { name: 'Esta temporada' })).toContainText('8');
  await expect(visitor.getByRole('region', { name: 'Récords' })).toContainText('1');
  await visitor.getByRole('link', { name: 'Ver su colección' }).click();
  await expect(visitor.getByRole('heading', { level: 1, name: `Colección de ${player}` })).toBeVisible();
  await expect(visitor.getByText('Todavía no tiene galaxias')).toBeVisible();
  await visitor.getByRole('link', { name: 'Volver al perfil' }).click();
  await visitor.getByRole('link', { name: 'Visitar su planetario' }).click();
  await expect(visitor.getByRole('heading', { level: 1, name: `Planetario de ${player}` })).toBeVisible();
  await visitor.goto('/galaxy/perfil/nadie_aqui_e2e');
  await expect(visitor.getByText('No hay ningún jugador con ese nombre')).toBeVisible();
  await other.close();

  // The avatar leads to one's own profile.
  await page.goto('/galaxy/');
  await page.getByRole('link', { name: /tu perfil/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: player })).toBeVisible();
  expect(csp).toEqual([]);
  expect(visitorCsp).toEqual([]);
});

// Friends live (plan «amigos en vivo», 2026-12-12), the owner's case with real players on the real server: whoever
// sends a request hears the answer, yes or no, at once and sees the panel right, with no reload.
test('quien envía una solicitud se entera al momento de que se la aceptan o rechazan, sin recargar', async ({ page, baseURL, browser }) => {
  test.setTimeout(120_000);
  const player = async () => {
    const b = randomBytes(3);
    const ctx = await browser.newContext({ baseURL, extraHTTPHeaders: { 'cf-connecting-ip': `10.${b[0]}.${b[1]}.${b[2]}` } });
    const p = await ctx.newPage();
    return { ctx, page: p, name: await newAccount(p) };
  };
  const a = { page, name: await newAccount(page) };
  const b = await player();
  const c = await player();
  const sheet = (p: Page) => p.getByRole('dialog', { name: 'Amigos' });
  const openSheet = async (p: Page) => {
    if (!(await sheet(p).isVisible())) await p.getByRole('button', { name: /^Amigos:/ }).click();
    await expect(sheet(p)).toBeVisible();
  };
  const ask = async (to: string) => {
    await openSheet(a.page);
    await sheet(a.page).getByLabel('Nombre de usuario').fill(to);
    await sheet(a.page).getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(sheet(a.page)).toContainText(`Solicitud enviada a ${to}`);
  };
  const toast = (p: Page, text: string) => p.getByRole('listitem').filter({ hasText: text });

  // B accepts from the toast: A hears it and sees B under Amigos.
  await ask(b.name);
  await toast(b.page, `${a.name} quiere ser tu amigo`).getByRole('button', { name: 'Aceptar' }).click();
  await expect(toast(a.page, `${b.name} ha aceptado tu solicitud`)).toBeVisible();
  await sheet(a.page).getByRole('tab', { name: /^Amigos/ }).click();
  await expect(sheet(a.page).getByRole('tabpanel')).toContainText(b.name);

  // C declines in its sheet: A hears it, and the request leaves A's list.
  await ask(c.name);
  await sheet(a.page).getByRole('tab', { name: /^Solicitudes/ }).click();
  await expect(sheet(a.page).getByRole('tabpanel')).toContainText(c.name);
  await openSheet(c.page);
  await sheet(c.page).getByRole('tab', { name: /^Solicitudes/ }).click();
  await sheet(c.page).getByRole('tabpanel').getByRole('button', { name: 'Rechazar' }).click();
  await expect(toast(a.page, `${c.name} ha rechazado tu solicitud`)).toBeVisible();
  await expect(sheet(a.page).getByRole('tabpanel')).not.toContainText(c.name);
  await b.ctx.close();
  await c.ctx.close();
});
