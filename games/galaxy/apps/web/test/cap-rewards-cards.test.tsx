import type { RunResult } from '@galaxy/shared';
import { DEFAULT_CONTENT, type HudSnapshot, type Offer } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { LevelUp } from '../src/arena/hud/LevelUp';
import { CoopCards } from '../src/coop/CoopHud';
import { ResultsScreen } from '../src/hangar/ResultsScreen';

// The cards at the level cap (the owner, 2026-12-10; SIM 1.28.0): the repair with its live share, and the resources in
// their own colour, the amount said whole; the signal marked rare. And the results say what they put in the bags.

const S = ' ';
const TEXT_ARROWS = /[→←↑↓›‹➜]|->/;
const offer: Offer[] = [
  { kind: 'heal', id: 'heal', level: 0 },
  { kind: 'loot', id: 'coins', level: 0, amount: 8 },
  { kind: 'loot', id: 'signal', level: 0, amount: 1 },
];

test('en solitario: la Reparación cura lo que diga el contenido y cada recurso dice cuánto da, en su color', () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.capRewards.heal = 0.45;
  render(<LevelUp offer={offer} content={content} onPick={() => {}} />);
  const [heal, coins, signal] = screen.getAllByRole('radio');
  expect(heal).toHaveTextContent(`Recuperas el 45${S}% de la vida`);
  expect(coins).toHaveTextContent('Monedas');
  expect(coins).toHaveTextContent('+8 monedas al botín de esta capa');
  expect(coins).toHaveClass('cr-loot', 'res-coins');
  expect(coins).not.toHaveClass('cr-rare');
  expect(signal).toHaveTextContent('Rara');
  expect(signal).toHaveTextContent('+1 señal de galaxia al botín de esta capa');
  expect(signal).toHaveClass('cr-loot', 'res-signal', 'cr-rare');
  // No numbers before and after: the text says it.
  expect(coins!.querySelector('.gain-rows li')).toBeNull();
  for (const c of [heal, coins, signal]) expect(c!.textContent).not.toMatch(TEXT_ARROWS);
});

test('en grupo, las mismas tarjetas con su color y su texto', () => {
  const hud = { offer: [offer[0], { kind: 'loot', id: 'components', level: 0, amount: 3 }, { kind: 'loot', id: 'dust', level: 0, amount: 12 }], coop: { offerSeq: 1, pickLeft: 9 } } as unknown as HudSnapshot;
  render(<CoopCards hud={hud} content={DEFAULT_CONTENT} pickSeconds={15} onPick={() => {}} />);
  const [, components, dust] = within(screen.getByRole('region')).getAllByRole('button');
  expect(components).toHaveClass('cr-loot', 'res-components');
  expect(components).toHaveAttribute('title', '+3 componentes al botín de esta capa');
  expect(dust).toHaveTextContent('+12 de polvo estelar al botín de esta capa');
});

test('los resultados dicen lo que dieron las tarjetas y la señal que pagaron', () => {
  const result = {
    runId: 'r',
    outcome: 'extracted',
    ticks: 30 * 3600,
    depth: 4,
    kills: 9000,
    bossKills: 4,
    level: 64,
    payout: { coins: 4000, dust: 1500, signals: 2, material: 40, components: 20, satellites: 1, levels: 1 },
    breakdown: {
      layers: [{ layer: 1, coins: 1000, dust: 400, multiplier: 1 }],
      share: 1,
      daily: [],
      capLoot: { picks: 3, coins: 16, dust: 24, components: 0, signals: 1 },
    },
    wallet: { coins: 0, dust: 0, signals: 0, material: 0, components: 0 },
    progress: { xp: 100, level: 10, levelUp: false, points: 0 },
  } as unknown as RunResult;
  // Nothing is fetched here (the tournaments line waits for its data); a client the screen can ask.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ResultsScreen result={result} onAgain={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByText('Al máximo de nivel elegiste +16 monedas, +24 de polvo estelar y +1 señal de galaxia, que ya cuentan en el botín')).toBeInTheDocument();
  expect(screen.getByText('1 de subir de nivel al máximo')).toBeInTheDocument();
});
