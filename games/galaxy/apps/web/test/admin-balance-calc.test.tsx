import type { MeResponse } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT, DEFAULT_COOP_RULES, difficultyAt, type DifficultyPoint } from '@galaxy/sim';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { BalanceScreen } from '../src/admin/BalanceScreen';
import { copy, fmt } from '../src/copy/es';
import { jsonResponse, LocationProbe, locationOf, mockApi, renderAt } from './render';

// «Equilibrio», tab «Calculadora» (beta 1.2, E2): one row per sector with the fauna's life and damage, every Núcleo
// form's life and the coins at a point of a run, all from the published content and group rules through the sim's
// `difficultyAt`; the point lives in the address.
afterEach(() => vi.unstubAllGlobals());

const t = copy.admin.balance.calc;
const admin: MeResponse = { id: 'ad1', username: 'rayelus', roles: ['superadmin'], mfa: true, level: 30 };
const two = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const stepOf = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });
const times = (v: number) => t.times(two.format(v));
/** The page's own point when the address says nothing. */
const DEFAULT_POINT: DifficultyPoint = { minute: 10, layer: 2, teamLevel: 20, accountLevels: [10], players: 1, anomaly: null };

function serve(content: Content = DEFAULT_CONTENT, coop: Record<string, unknown> = {}) {
  return mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, admin),
    'GET /galaxy/api/content': () => jsonResponse(200, { version: 12, content }),
    'GET /galaxy/api/admin/config/coop': () => jsonResponse(200, { key: 'coop', version: 3, data: coop, createdAt: null, author: null, note: null }),
  });
}

const open = (search = '') =>
  renderAt(`/admin/equilibrio?pestana=calculadora${search}`, {
    '/admin/equilibrio': (
      <>
        <BalanceScreen />
        <LocationProbe />
      </>
    ),
  });

const table = () => screen.findByRole('table', { name: t.tableLabel });
const rowOf = (tbl: HTMLElement, id: string) => tbl.querySelector<HTMLElement>(`tr[data-sector="${id}"]`)!;
const cell = (row: HTMLElement, col: string) => row.querySelector<HTMLElement>(`[data-col="${col}"]`)!;

test('la pestaña Calculadora: una fila por sector con lo que da la simulación en ese momento', async () => {
  serve();
  open();
  expect(await screen.findByRole('tab', { name: copy.admin.balance.tabs.calc })).toHaveAttribute('aria-selected', 'true');
  const tbl = await table();
  expect(tbl.querySelectorAll('tbody tr')).toHaveLength(DEFAULT_CONTENT.sectors.length);
  for (const s of DEFAULT_CONTENT.sectors) {
    const d = difficultyAt(DEFAULT_CONTENT, s.id, DEFAULT_POINT);
    const row = rowOf(tbl, s.id);
    expect(within(row).getByRole('rowheader')).toHaveTextContent(s.name);
    expect(cell(row, 'hp')).toHaveTextContent(times(d.hp));
    expect(cell(row, 'damage')).toHaveTextContent(times(d.damage));
    expect(cell(row, 'coreDamage')).toHaveTextContent(times(d.coreDamage));
    expect(cell(row, 'coins')).toHaveTextContent('100 %');
    // Every form with its life and name; the one of this layer marked in words.
    for (const c of d.cores) {
      const td = row.querySelector<HTMLElement>(`td[data-core="${c.id}"]`)!;
      expect(td).toHaveTextContent(fmt(Math.round(c.hp)));
      expect(td).toHaveTextContent(DEFAULT_CONTENT.bosses.find((b) => b.id === c.id)!.name);
      expect(td.textContent?.includes(t.now)).toBe(c.id === d.core);
    }
  }
  // A sector without a deep Núcleo says so.
  expect(rowOf(tbl, 'signal-rift')).toHaveTextContent(t.noDeep);
});

test('cada cifra lleva cuánto sube respecto al sector de arriba', async () => {
  serve();
  open();
  const tbl = await table();
  const [first, second] = DEFAULT_CONTENT.sectors;
  const a = difficultyAt(DEFAULT_CONTENT, first!.id, DEFAULT_POINT);
  const b = difficultyAt(DEFAULT_CONTENT, second!.id, DEFAULT_POINT);
  // The first sector has nothing above it.
  expect(rowOf(tbl, first!.id).querySelector('.eq-step')).toBeNull();
  const chip = cell(rowOf(tbl, second!.id), 'hp').querySelector<HTMLElement>('.eq-step')!;
  expect(chip.firstChild?.textContent).toBe(stepOf.format(Math.round((b.hp / a.hp - 1) * 100) / 100));
  expect(chip).toHaveTextContent(t.vsPrevious(first!.name));
  expect(chip).toHaveAttribute('data-step', b.hp > a.hp ? 'up' : 'down');
  // The same form position compares with the same position above.
  const formChip = rowOf(tbl, second!.id).querySelector<HTMLElement>(`td[data-core="${b.cores[0]!.id}"] .eq-step`)!;
  expect(formChip.firstChild?.textContent).toBe(stepOf.format(Math.round((b.cores[0]!.hp / a.cores[0]!.hp - 1) * 100) / 100));
});

// Beta 1.2 S2: the Núcleo's damage, which grows with the account level in a sector with `coreAccount`, sector by sector.
test('el daño del Núcleo de cada sector, con lo que sube respecto al de arriba y según el nivel de cuenta', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  const owner: [number, number, number, number][] = [
    [0.01, 0.25, 0, 0],
    [0.015, 0.375, 0.005, 0.125],
    [0.02, 0.5, 0.01, 0.25],
    [0.025, 0.625, 0.015, 0.375],
    [0.03, 0.75, 0.02, 0.5],
  ];
  content.sectors.forEach((s, i) => {
    const [hpPerLevel, hpMax, damagePerLevel, damageMax] = owner[i]!;
    s.coreAccount = { hpPerLevel, hpMax, damagePerLevel, damageMax };
  });
  serve(content);
  open('&cuentas=30');
  const tbl = await table();
  expect(within(tbl).getByRole('columnheader', { name: t.cols.coreDamage })).toBeInTheDocument();
  const point = { ...DEFAULT_POINT, accountLevels: [30] };
  const rows = content.sectors.map((s) => ({ s, d: difficultyAt(content, s.id, point) }));
  rows.forEach(({ s, d }, i) => {
    const td = cell(rowOf(tbl, s.id), 'coreDamage');
    expect(td).toHaveTextContent(times(d.coreDamage));
    const chip = td.querySelector<HTMLElement>('.eq-step');
    if (i === 0) {
      expect(chip).toBeNull();
      return;
    }
    const above = rows[i - 1]!;
    expect(chip!.firstChild?.textContent).toBe(stepOf.format(Math.round((d.coreDamage / above.d.coreDamage - 1) * 100) / 100));
    expect(chip).toHaveTextContent(t.vsPrevious(above.s.name));
  });
  // The account level is in it: the hardest sector's Núcleo hits harder at 30 than at 1.
  const rift = (level: number) => difficultyAt(content, 'signal-rift', { ...DEFAULT_POINT, accountLevels: [level] }).coreDamage;
  expect(rift(30)).toBeGreaterThan(rift(1));
  expect(cell(rowOf(tbl, 'signal-rift'), 'coreDamage')).toHaveTextContent(times(rift(30)));
  expect(screen.getByText(t.notes.core)).toBeInTheDocument();
});

test('las entradas cambian la tabla y viven en la dirección', async () => {
  serve();
  open();
  let tbl = await table();
  const first = DEFAULT_CONTENT.sectors[0]!;
  const before = cell(rowOf(tbl, first.id), 'hp').textContent;
  const minute = screen.getByRole('textbox', { name: t.minute });
  await userEvent.clear(minute);
  await userEvent.type(minute, '45');
  await waitFor(() => expect(locationOf(screen.getByTestId('location')).search).toContain('minuto=45'));
  tbl = await table();
  const late = difficultyAt(DEFAULT_CONTENT, first.id, { ...DEFAULT_POINT, minute: 45 });
  expect(cell(rowOf(tbl, first.id), 'hp')).toHaveTextContent(times(late.hp));
  expect(cell(rowOf(tbl, first.id), 'hp').textContent).not.toBe(before);
  expect(cell(rowOf(tbl, first.id), 'coins')).toHaveTextContent('10 %');
  // Two players: a level field each, the group's rules on top.
  await userEvent.click(screen.getByRole('radio', { name: '2' }));
  const fields = within(screen.getByRole('group', { name: t.accountsLabel })).getAllByRole('textbox');
  expect(fields).toHaveLength(2);
  fireEvent.change(fields[1]!, { target: { value: '40' } });
  await waitFor(() => expect(locationOf(screen.getByTestId('location')).search).toContain('cuentas=10%2C40'));
  const group = difficultyAt(DEFAULT_CONTENT, first.id, { ...DEFAULT_POINT, minute: 45, players: 2, accountLevels: [10, 40], coop: DEFAULT_COOP_RULES });
  expect(cell(rowOf(await table(), first.id), 'hp')).toHaveTextContent(times(group.hp));
});

test('recargar con el momento en la dirección lo conserva, con las reglas de grupo publicadas', async () => {
  // The published rules: a group of three is much tougher than the built-in ones say.
  const coop = { enemyHp: [1, 2, 4, 6], enemyDamage: [1, 1.5, 2, 2.5], bossHp: [1, 3, 5, 7] };
  serve(DEFAULT_CONTENT, coop);
  open('&minuto=40&capa=5&nivel=50&jugadores=3&cuentas=12,30,99&anomalia=iron-static');
  const tbl = await table();
  expect(screen.getByRole('textbox', { name: t.minute })).toHaveValue('40');
  expect(screen.getByRole('textbox', { name: t.layer })).toHaveValue('5');
  expect(screen.getByRole('textbox', { name: t.teamLevel })).toHaveValue('50');
  expect(screen.getByRole('radio', { name: '3' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('textbox', { name: t.account(3) })).toHaveValue('99');
  const rules = { ...DEFAULT_COOP_RULES, ...coop };
  const point: DifficultyPoint = { minute: 40, layer: 5, teamLevel: 50, players: 3, accountLevels: [12, 30, 99], anomaly: 'iron-static', coop: rules };
  for (const s of DEFAULT_CONTENT.sectors) {
    const d = difficultyAt(DEFAULT_CONTENT, s.id, point);
    expect(cell(rowOf(tbl, s.id), 'hp')).toHaveTextContent(times(d.hp));
    expect(cell(rowOf(tbl, s.id), 'damage')).toHaveTextContent(times(d.damage));
    const core = rowOf(tbl, s.id).querySelector<HTMLElement>(`td[data-core="${d.core}"]`)!;
    expect(core).toHaveTextContent(fmt(Math.round(d.cores.find((c) => c.id === d.core)!.hp)));
  }
});

test('el contenido publicado manda: un sector más duro y un Núcleo con otra vida se ven en la tabla', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  const reef = content.sectors.find((s) => s.id === 'hollow-reef')!;
  reef.enemyHp = 3;
  reef.name = 'Arrecife del panel';
  const anemone = content.bosses.find((b) => b.id === reef.boss)!;
  anemone.hp *= 5;
  serve(content);
  open();
  const tbl = await table();
  const row = rowOf(tbl, 'hollow-reef');
  expect(within(row).getByRole('rowheader')).toHaveTextContent('Arrecife del panel');
  const live = difficultyAt(content, 'hollow-reef', DEFAULT_POINT);
  const built = difficultyAt(DEFAULT_CONTENT, 'hollow-reef', DEFAULT_POINT);
  expect(live.hp).not.toBeCloseTo(built.hp, 2);
  expect(cell(row, 'hp')).toHaveTextContent(times(live.hp));
  expect(row.querySelector(`td[data-core="${reef.boss}"]`)).toHaveTextContent(fmt(Math.round(live.cores[0]!.hp)));
  // And the sector below compares with the tougher one.
  const next = content.sectors[content.sectors.indexOf(reef) + 1]!;
  expect(cell(rowOf(tbl, next.id), 'hp').querySelector('.eq-step')).toHaveAttribute('data-step', 'down');
});

test('las pestañas se cambian con un clic o con las flechas, y cada una conserva lo suyo en la dirección', async () => {
  const fetch = mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, admin),
    'GET /galaxy/api/content': () => jsonResponse(503, { error: 'internal' }),
    'GET /galaxy/api/admin/config/coop': () => jsonResponse(503, { error: 'internal' }),
    'GET /galaxy/api/admin/balance?from=2026-11-01&to=2026-11-30&mode=solo': () => jsonResponse(200, { from: '2026-11-01', to: '2026-11-30', mode: 'solo', sectors: [] }),
  });
  renderAt('/admin/equilibrio?desde=2026-11-01&hasta=2026-11-30&modo=solo', {
    '/admin/equilibrio': (
      <>
        <BalanceScreen />
        <LocationProbe />
      </>
    ),
  });
  const runs = await screen.findByRole('tab', { name: copy.admin.balance.tabs.runs });
  expect(runs).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: copy.admin.balance.tabs.calc }));
  // Without the published content or rules, the built-in ones stand.
  await table();
  const search = locationOf(screen.getByTestId('location')).search;
  expect(search).toContain('pestana=calculadora');
  expect(search).toContain('modo=solo');
  screen.getByRole('tab', { name: copy.admin.balance.tabs.calc }).focus();
  await userEvent.keyboard('{ArrowLeft}');
  expect(screen.getByRole('tab', { name: copy.admin.balance.tabs.runs })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: copy.admin.balance.tabs.runs })).toHaveFocus();
  expect(screen.getByRole('radio', { name: copy.admin.balance.modes.solo })).toHaveAttribute('aria-checked', 'true');
  expect(fetch.mock.calls.filter(([u]) => String(u).startsWith('/galaxy/api/admin/balance?')).length).toBeGreaterThan(0);
});

test('la tabla espera a las reglas de grupo publicadas: nunca enseña cifras con las del código', async () => {
  let answer: (r: Response) => void = () => undefined;
  const late = new Promise<Response>((resolve) => (answer = resolve));
  const coop = { enemyHp: [1, 3, 5, 7] };
  mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, admin),
    'GET /galaxy/api/content': () => jsonResponse(200, { version: 12, content: DEFAULT_CONTENT }),
    'GET /galaxy/api/admin/config/coop': (() => late) as unknown as () => Response,
  });
  open('&jugadores=2');
  expect(await screen.findByText(t.loading)).toBeInTheDocument();
  // The content is in; the rules are not: still waiting.
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.queryByRole('table', { name: t.tableLabel })).toBeNull();
  answer(jsonResponse(200, { key: 'coop', version: 3, data: coop, createdAt: null, author: null, note: null }));
  const tbl = await table();
  const first = DEFAULT_CONTENT.sectors[0]!;
  const d = difficultyAt(DEFAULT_CONTENT, first.id, { ...DEFAULT_POINT, players: 2, accountLevels: [10, 10], coop: { ...DEFAULT_COOP_RULES, ...coop } });
  expect(cell(rowOf(tbl, first.id), 'hp')).toHaveTextContent(times(d.hp));
});
