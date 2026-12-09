import type { AdminBalance, BalanceGroup, MeResponse } from '@galaxy/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { AdminLayout } from '../src/admin/AdminLayout';
import { BalanceScreen } from '../src/admin/BalanceScreen';
import { copy } from '../src/copy/es';
import { jsonResponse, mockApi, renderAt } from './render';

// «Equilibrio» in the panel (beta 1.2, E1): real runs by sector and account level bucket over a range of days, solo,
// in a group or both; readable figures, the live sector names, a CSV with the same filters, and one tab for now.
afterEach(() => vi.unstubAllGlobals());

const t = copy.admin.balance;
const admin: MeResponse = { id: 'ad1', username: 'rayelus', roles: ['superadmin'], mfa: true, level: 30 };
const A = '/galaxy/api/admin/balance';
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);
const WEEK_AGO = day(-6);

const group = (over: Partial<BalanceGroup> = {}): BalanceGroup => ({ runs: 8, players: 5, seconds: 754.5, depth: 2.5, extracted: 0.25, cores: 0.75, withCore: 0.5, causes: [], ...over });
const balance = (over: Partial<AdminBalance> = {}): AdminBalance => ({
  from: WEEK_AGO,
  to: TODAY,
  mode: 'all',
  sectors: [
    {
      id: 'outer-nebula',
      name: 'Nebulosa del panel',
      total: group({ runs: 12345, players: 310, seconds: 3725 }),
      buckets: [
        { bucket: '1-4', ...group({ causes: [{ cause: 'fauna', source: 'mite', runs: 12 }, { cause: 'core', source: 'hive', runs: 3 }, { cause: 'static', source: null, runs: 1 }] }) },
        { bucket: '30', ...group({ runs: 3, players: 1, seconds: 42, depth: 1, extracted: 1, cores: 2, withCore: 1 }) },
        { bucket: 'none', ...group({ runs: 1, players: 1 }) },
      ],
    },
    { id: 'frost-rings', name: 'Anillos del panel', total: null, buckets: [] },
  ],
  ...over,
});
const query = (mode = 'all', from = WEEK_AGO, to = TODAY) => `GET ${A}?from=${from}&to=${to}&mode=${mode}`;
const base = { 'GET /galaxy/api/auth/me': () => jsonResponse(200, admin), 'GET /galaxy/api/content': () => jsonResponse(503, { error: 'internal' }) };

test('la barra lateral lleva a Equilibrio, justo después de Estadísticas', async () => {
  mockApi(base);
  renderAt('/admin', { '/admin': <AdminLayout /> });
  const nav = await screen.findByRole('navigation', { name: copy.admin.nav });
  const links = within(nav).getAllByRole('link');
  const at = links.findIndex((l) => l.textContent === copy.admin.sections.stats);
  expect(links[at + 1]).toHaveAccessibleName(copy.admin.sections.balance);
  expect(links[at + 1]).toHaveAttribute('href', '/admin/equilibrio');
});

test('pide los últimos 7 días de todas las partidas, con su pestaña «Partidas» y su explicación', async () => {
  const fetch = mockApi({ ...base, [query()]: () => jsonResponse(200, balance()) });
  renderAt('/admin/equilibrio', { '/admin/equilibrio': <BalanceScreen /> });
  expect(await screen.findByRole('heading', { level: 1, name: copy.admin.sections.balance })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: t.tabs.runs })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText(t.explain)).toBeInTheDocument();
  await screen.findByRole('table', { name: t.tableLabel });
  expect(fetch.mock.calls.some(([u]) => u === `${A}?from=${WEEK_AGO}&to=${TODAY}&mode=all`)).toBe(true);
  expect(screen.getByRole('link', { name: t.csv })).toHaveAttribute('href', `${A}.csv?from=${WEEK_AGO}&to=${TODAY}&mode=all`);
});

test('cada sector con su nombre vivo y su total, y sus tramos de nivel con cifras legibles', async () => {
  mockApi({ ...base, [query()]: () => jsonResponse(200, balance()) });
  renderAt('/admin/equilibrio', { '/admin/equilibrio': <BalanceScreen /> });
  const table = await screen.findByRole('table', { name: t.tableLabel });
  const sector = within(table).getByRole('rowheader', { name: /Nebulosa del panel/ }).closest('tr')!;
  expect(within(sector).getByText('12.345')).toBeInTheDocument();
  expect(within(sector).getByText('310')).toBeInTheDocument();
  expect(within(sector).getByText('1 h 02 min')).toBeInTheDocument();
  const low = within(table).getByRole('rowheader', { name: t.buckets['1-4'] }).closest('tr')!;
  expect(within(low).getByText('12 min 35 s')).toBeInTheDocument();
  expect(within(low).getByText('2,5')).toBeInTheDocument();
  expect(within(low).getByText('25 %')).toBeInTheDocument();
  expect(within(low).getByText('0,75')).toBeInTheDocument();
  expect(within(low).getByText('50 %')).toBeInTheDocument();
  const top = within(table).getByRole('rowheader', { name: t.buckets['30'] }).closest('tr')!;
  expect(within(top).getByText('42 s')).toBeInTheDocument();
  expect(within(top).getAllByText('100 %')).toHaveLength(2);
  expect(within(table).getByRole('rowheader', { name: t.buckets.none })).toBeInTheDocument();
  // A sector without runs in the range says so.
  const empty = within(table).getByRole('rowheader', { name: /Anillos del panel/ }).closest('tr')!;
  expect(empty).toHaveTextContent(t.noRuns);
});

test('las causas de caída dicen qué fue, con el nombre vivo de quien lo hizo y cuántas partidas', async () => {
  mockApi({ ...base, [query()]: () => jsonResponse(200, balance()) });
  renderAt('/admin/equilibrio', { '/admin/equilibrio': <BalanceScreen /> });
  const table = await screen.findByRole('table', { name: t.tableLabel });
  const low = within(table).getByRole('rowheader', { name: t.buckets['1-4'] }).closest('tr')!;
  const causes = within(low).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s+/g, ' ').trim());
  expect(causes).toEqual([`${t.causes.fauna} Ácaro de estática ${t.causeRuns(12)}`, `${t.causes.core} La Colmena Rota ${t.causeRuns(3)}`, `${t.causes.static} ${t.causeRuns(1)}`]);
});

test('el modo y las fechas cambian la consulta y el CSV', async () => {
  const fetch = mockApi({
    ...base,
    [query()]: () => jsonResponse(200, balance()),
    [query('coop')]: () => jsonResponse(200, balance({ mode: 'coop' })),
  });
  renderAt('/admin/equilibrio', { '/admin/equilibrio': <BalanceScreen /> });
  await screen.findByRole('table', { name: t.tableLabel });
  await userEvent.click(screen.getByRole('radio', { name: t.modes.coop }));
  await waitFor(() => expect(fetch.mock.calls.some(([u]) => u === `${A}?from=${WEEK_AGO}&to=${TODAY}&mode=coop`)).toBe(true));
  expect(screen.getByRole('link', { name: t.csv })).toHaveAttribute('href', `${A}.csv?from=${WEEK_AGO}&to=${TODAY}&mode=coop`);
});

test('unas fechas al revés no se piden: lo dice junto a las fechas', async () => {
  const fetch = mockApi({ ...base, [query()]: () => jsonResponse(200, balance()) });
  renderAt('/admin/equilibrio?desde=2026-12-08&hasta=2026-12-01', { '/admin/equilibrio': <BalanceScreen /> });
  expect(await screen.findByRole('alert')).toHaveTextContent(t.badRange);
  expect(fetch.mock.calls.some(([u]) => String(u).startsWith(A))).toBe(false);
});

test('las fechas y el modo viven en la dirección, así que recargar no los pierde', async () => {
  const fetch = mockApi({ ...base, [query('solo', '2026-11-01', '2026-11-30')]: () => jsonResponse(200, balance({ mode: 'solo', from: '2026-11-01', to: '2026-11-30' })) });
  renderAt('/admin/equilibrio?desde=2026-11-01&hasta=2026-11-30&modo=solo', { '/admin/equilibrio': <BalanceScreen /> });
  await screen.findByRole('table', { name: t.tableLabel });
  expect(fetch.mock.calls.some(([u]) => u === `${A}?from=2026-11-01&to=2026-11-30&mode=solo`)).toBe(true);
  expect(screen.getByRole('radio', { name: t.modes.solo })).toHaveAttribute('aria-checked', 'true');
});
