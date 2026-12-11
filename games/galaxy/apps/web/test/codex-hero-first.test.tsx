import type { CatalogView, CodexProgress } from '@galaxy/shared';
import { waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { CodexScreen } from '../src/codex/CodexScreen';
import { loadRender } from '../src/galaxy/images';
import { jsonResponse, mockApi, renderAt } from './render';

// A Códice record's own galaxies (its hero's cards) ask the engine first: the list beside it asks for a card per
// record and would otherwise keep the page's main image waiting behind all of them on a slow computer.

vi.mock('../src/galaxy/images', async (original) => ({
  ...(await original<typeof import('../src/galaxy/images')>()),
  loadRender: vi.fn(() => new Promise(() => {})),
}));

const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const catalog: CatalogView = { entries: [], found: 0, total: 40, percent: 0, rewards: [] };
const routes = { '/codice/:seccion/:id': <CodexScreen /> };

test('las cartas de la portada de un registro piden su galaxia antes que las de la lista', async () => {
  mockApi({
    'GET /galaxy/api/codex': () => jsonResponse(200, fresh),
    'GET /galaxy/api/catalog': () => jsonResponse(200, catalog),
  });
  const { container } = renderAt('/codice/galaxias/rareza-legendaria', routes);
  await waitFor(() => expect(container.querySelectorAll('.cx-gal-hslot').length).toBeGreaterThan(0));
  const hero = container.querySelectorAll('.cx-gal-hslot').length;
  const calls = vi.mocked(loadRender).mock.calls;
  await waitFor(() => expect(calls.filter((c) => c[3] === true)).toHaveLength(hero));
  // The list's cards ask too, in their turn.
  expect(calls.filter((c) => !c[3]).length).toBeGreaterThan(0);
});
