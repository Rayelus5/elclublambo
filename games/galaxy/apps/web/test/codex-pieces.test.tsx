import type { CodexProgress } from '@galaxy/shared';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CodexScreen } from '../src/codex/CodexScreen';
import { codexEntries } from '../src/codex/entries';
import type { AttackView, CodexEntry, WhereRow } from '../src/codex/model';
import { lockedScene } from '../src/codex/ui/art-galaxias';
import { BlockView } from '../src/codex/ui/blocks';
import { CodexContext, type CodexData } from '../src/codex/ui/context';
import { FightList, Pairs, Stats, WhereList } from '../src/codex/ui/parts';
import { copy } from '../src/copy/es';
import { jsonResponse, mockApi, renderAt } from './render';

// The Códice's small pieces (beta 1.2, M2): lists whose labels repeat keep their rows apart, a locked event's silhouette
// is painted once per scene, and a tile inside its own section does not repeat the section's name.

const t = copy.codex;

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** React's complaints about two rows with the same key. */
const sameKey = () => errors.mock.calls.filter((c: unknown[]) => c.some((x) => typeof x === 'string' && x.includes('same key')));

const data = { byId: new Map(), isOpen: () => false, sections: [], marks: null, scale: 2 } as unknown as CodexData;
const inCodex = (node: ReactNode) =>
  render(
    <MemoryRouter>
      <CodexContext.Provider value={data}>{node}</CodexContext.Provider>
    </MemoryRouter>,
  );

test('una ficha con dos datos de igual nombre (la velocidad y la de embestida) no confunde sus filas', () => {
  inCodex(
    <>
      <Stats
        rows={[
          ['Velocidad', '60'],
          ['Velocidad', '200'],
        ]}
      />
      <Pairs
        rows={[
          ['Capa 1', '10'],
          ['Capa 1', '12'],
        ]}
      />
      <FightList tips={['Muévete', 'Muévete']} />
      <WhereList
        rows={
          [
            { place: 'Nebulosa', detail: 'Capa 1' },
            { place: 'Nebulosa', detail: 'Capa 1' },
          ] as WhereRow[]
        }
      />
    </>,
  );
  expect(screen.getAllByText('Velocidad')).toHaveLength(2);
  expect(sameKey()).toEqual([]);
});

test('los números de un ataque y las élites con nombres repetidos no confunden sus filas', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const attack: AttackView = {
    kind: 'charge',
    name: 'Embestida',
    explain: 'Se lanza contra ti',
    nums: [
      ['Velocidad', '60'],
      ['Velocidad', '220'],
    ],
    raw: { kind: 'charge', windup: 0.6, dashTime: 0.5, dashSpeed: 220, cooldown: 3 },
  };
  const entry = { id: 'beast-x', section: 'bestiary' } as CodexEntry;
  inCodex(
    <>
      <BlockView block={{ kind: 'behavior', attack, sprite: 'mite', place: 'main' }} entry={entry} />
      <BlockView
        block={{
          kind: 'elites',
          rows: [
            ['Blindada', 'Más vida'],
            ['Blindada', 'Más daño'],
          ],
          place: 'side',
        }}
        entry={entry}
      />
    </>,
  );
  expect(screen.getAllByText('Velocidad')).toHaveLength(2);
  expect(screen.getAllByText('Blindada')).toHaveLength(2);
  expect(sameKey()).toEqual([]);
});

test('la silueta de un suceso cerrado se pinta una vez por escena y se reutiliza', () => {
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (o, k) => (k in o ? o[k] : () => ({ addColorStop: () => undefined })),
    set: (o, k, v) => {
      o[k] = v;
      return true;
    },
  });
  const made = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext);
  // jsdom has no ImageData (the sprites are written through one).
  vi.stubGlobal(
    'ImageData',
    class {
      data: Uint8ClampedArray;
      constructor(
        public width: number,
        public height: number,
      ) {
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    },
  );
  const first = lockedScene('wreck', undefined);
  const painted = made.mock.calls.length;
  expect(first).not.toBeNull();
  expect(painted).toBeGreaterThan(0);
  expect(lockedScene('wreck', undefined)).toBe(first);
  expect(made.mock.calls.length).toBe(painted);
  // Another scene (or the same one with another actor) is its own silhouette.
  expect(lockedScene('wreck', 'mite')).not.toBe(first);
  expect(lockedScene('bounty', undefined)).not.toBe(first);
});

const nebula: CodexProgress = { sectors: { 'outer-nebula': { maxSeconds: 400, bossKills: 1, maxBossKills: 1 } }, bossKills: 0, maxDepth: 0, level: 1 };
const routes = { '/codice': <CodexScreen />, '/codice/:seccion': <CodexScreen />, '/codice/:seccion/:id': <CodexScreen /> };

test('en «Relacionado», un registro de la misma sección no repite su nombre y uno de otra sí', async () => {
  mockApi({ 'GET /galaxy/api/codex': () => jsonResponse(200, nebula) });
  renderAt('/codice/nucleos/hive', routes);
  const related = (await screen.findByRole('heading', { name: t.blocks.related })).closest('section')!;
  const minis = [...related.querySelectorAll<HTMLElement>('.cx-mini')];
  // The tiles in the order the record lists them: its other forms (Núcleos), its minions and its sector.
  const all = codexEntries();
  const sections = codexEntries()
    .find((e) => e.id === 'core-hive')!
    .related!.flatMap((id) => all.find((e) => e.id === id)?.section ?? []);
  expect(minis).toHaveLength(sections.length);
  expect(sections).toContain('cores');
  expect(sections.some((s) => s !== 'cores')).toBe(true);
  minis.forEach((m, i) => {
    if (sections[i] === 'cores') expect(m.querySelector('small'), `${i}`).toBeNull();
    else expect(within(m).getByText(t.sections[sections[i]!]!.name)).toBeInTheDocument();
  });
});
