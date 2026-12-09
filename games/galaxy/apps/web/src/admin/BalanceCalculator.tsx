import { ACCOUNT_LEVEL_MAX, coopRulesOf, parseConfig } from '@galaxy/shared';
import { type Content, type CoopRules, coreForms, type Difficulty, difficultyAt } from '@galaxy/sim';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { useConfigKey } from '../api/config';
import { useLiveContentState } from '../api/content';
import { copy, fmt } from '../copy/es';
import { HScroll } from '../ui/HScroll';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';

// «Equilibrio», tab «Calculadora» (beta 1.2, E2; the owner tunes difficulty): every sector at a point of a run — its
// minute, layer and team level, the players and their account levels, and the anomaly — read with the simulation's own
// `difficultyAt` on the published content and the published group rules. One row per sector, each figure with how much
// it steps up from the sector above. S2: the damage of the Núcleo of that layer too, which grows with the account level
// in a sector with its own rule (`coreAccount`). The point lives in the address (`?minuto=&capa=&nivel=&jugadores=&cuentas=&anomalia=`,
// replaced), so a reload or a shared link keeps it. Nothing here knows a formula or a tunable number.

const t = copy.admin.balance.calc;
type Change = (next: Record<string, string | null>) => void;

/** The point shown before any is chosen: mid-run, a mid-level team, one player. */
const DEFAULTS = { minute: 10, layer: 2, teamLevel: 20, players: 1, account: 10 } as const;
/** What the fields accept: a run of hours, the deepest layers, any level the probes reach. */
const BOUNDS = { minute: [0, 600], layer: [1, 99], teamLevel: [1, 999], account: [1, ACCOUNT_LEVEL_MAX] } as const;
const PLAYERS = ['1', '2', '3', '4'] as const;

const twoDecimals = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });
const step = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });

/** A whole number from the address, inside its bounds; `fallback` when it is missing or not a number. */
function whole(v: string | null | undefined, [min, max]: readonly [number, number], fallback: number): number {
  if (v === null || v === undefined || !/^\d+$/.test(v)) return fallback;
  return Math.max(min, Math.min(max, Number(v)));
}

/** The point the address asks for. */
function pointFrom(params: URLSearchParams, content: Content) {
  const players = whole(params.get('jugadores'), [1, 4], DEFAULTS.players);
  const given = (params.get('cuentas') ?? '').split(',');
  const accountLevels = Array.from({ length: players }, (_, i) => whole(given[i], BOUNDS.account, DEFAULTS.account));
  const anomaly = params.get('anomalia');
  return {
    minute: whole(params.get('minuto'), BOUNDS.minute, DEFAULTS.minute),
    layer: whole(params.get('capa'), BOUNDS.layer, DEFAULTS.layer),
    teamLevel: whole(params.get('nivel'), BOUNDS.teamLevel, DEFAULTS.teamLevel),
    players,
    accountLevels,
    // One the content no longer has is no anomaly.
    anomaly: anomaly && content.anomalies.some((a) => a.id === anomaly) ? anomaly : null,
  };
}

type Point = ReturnType<typeof pointFrom>;
interface Row {
  id: string;
  name: string;
  /** Null when the content cannot be read at that point (a broken reference). */
  d: Difficulty | null;
}

/** Every sector at `point`, in the content's order. */
function rowsAt(content: Content, rules: CoopRules, point: Point): Row[] {
  return content.sectors.map((s) => {
    try {
      return { id: s.id, name: s.name, d: difficultyAt(content, s.id, { ...point, coop: rules }) };
    } catch {
      return { id: s.id, name: s.name, d: null };
    }
  });
}

export function BalanceCalculator({ params, change }: { params: URLSearchParams; change: Change }) {
  const ids = useId();
  const { content, settled } = useLiveContentState();
  const coop = useConfigKey('coop');
  // The published group rules; the built-in ones while they load or if they cannot.
  const rules = useMemo(() => coopRulesOf(parseConfig('coop', coop.data?.data ?? {})), [coop.data]);
  // Read again only when the address changes (`params` is a new object on every render).
  const search = params.toString();
  const point = useMemo(() => pointFrom(new URLSearchParams(search), content), [search, content]);
  const rows = useMemo(() => rowsAt(content, rules, point), [content, rules, point]);
  // As many form columns as the sector with the most forms; the deep ones apart.
  const width = useMemo(() => {
    const forms = content.sectors.map((s) => coreForms(s));
    return { forms: Math.max(1, ...forms.map((f) => f.filter((x) => !x.deep).length)), deep: Math.max(0, ...forms.map((f) => f.filter((x) => x.deep).length)) };
  }, [content]);
  const names = useMemo(() => new Map(content.bosses.map((b) => [b.id, b.name])), [content]);
  const setLevel = (i: number, v: number) => {
    const next = point.accountLevels.slice();
    next[i] = v;
    change({ cuentas: next.join(',') });
  };
  return (
    <div className="eq-calc">
      <p className="stats-sub eq-explain">{t.intro}</p>
      <div className="eq-filters eq-calc-inputs" role="group" aria-label={t.inputsLabel}>
        <NumberField label={t.minute} value={point.minute} bounds={BOUNDS.minute} onChange={(v) => change({ minuto: String(v) })} />
        <NumberField label={t.layer} value={point.layer} bounds={BOUNDS.layer} onChange={(v) => change({ capa: String(v) })} />
        <NumberField label={t.teamLevel} hint={t.teamLevelHint} value={point.teamLevel} bounds={BOUNDS.teamLevel} onChange={(v) => change({ nivel: String(v) })} />
        <div className="eq-filter">
          <span id={`${ids}-players`}>{t.players}</span>
          <Segmented
            aria-labelledby={`${ids}-players`}
            value={String(point.players)}
            options={PLAYERS.map((n) => ({ value: n, label: n }))}
            onChange={(n) => change({ jugadores: n === '1' ? null : n, cuentas: point.accountLevels.join(',') })}
          />
        </div>
        <div className="eq-filter">
          <label htmlFor={`${ids}-anomaly`}>{t.anomaly}</label>
          <Select
            id={`${ids}-anomaly`}
            size="sm"
            value={point.anomaly ?? ''}
            options={[{ value: '', label: t.noAnomaly }, ...content.anomalies.map((a) => ({ value: a.id, label: a.name }))]}
            onChange={(v) => change({ anomalia: v || null })}
          />
        </div>
        <fieldset className="eq-accounts">
          <legend>{t.accountsLabel}</legend>
          {point.accountLevels.map((level, i) => (
            <NumberField key={i} label={t.account(i + 1)} value={level} bounds={BOUNDS.account} onChange={(v) => setLevel(i, v)} />
          ))}
        </fieldset>
      </div>
      {/* Both published sources first (or their failure, then the built-in ones): never a table from the wrong rules. */}
      {settled && coop.status !== 'pending' ? <CalcTable rows={rows} width={width} names={names} /> : <p className="stats-sub">{t.loading}</p>}
      <ul className="eq-notes">
        {(['what', 'core', 'group', 'truce', 'coins'] as const).map((k) => (
          <li key={k}>{t.notes[k]}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A whole number field bound to the address. What is typed stays as typed while it is being written (an empty field
 * or one past its bounds is not snapped back mid-word); a valid number goes to the address at once, and leaving the
 * field shows the value in use.
 */
function NumberField({ label, hint, value, bounds, onChange }: { label: string; hint?: string; value: number; bounds: readonly [number, number]; onChange: (v: number) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="eq-filter eq-number">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={draft ?? String(value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => {
          const raw = e.target.value.replace(/\D/g, '').slice(0, 3);
          setDraft(raw);
          if (raw !== '') onChange(whole(raw, bounds, value));
        }}
        onBlur={() => setDraft(null)}
      />
      {hint ? (
        <span className="eq-hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function CalcTable({ rows, width, names }: { rows: Row[]; width: { forms: number; deep: number }; names: Map<string, string> }) {
  const forms = Array.from({ length: width.forms }, (_, i) => i);
  const deep = Array.from({ length: width.deep }, (_, i) => i);
  return (
    <HScroll variant="table" className="admin-table-wrap eq-table-wrap">
      <table className="admin-table eq-table eq-calc-table">
        <caption className="sr-only">{t.tableLabel}</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              {t.cols.sector}
            </th>
            <th scope="colgroup" colSpan={2} className="eq-group">
              {t.cols.fauna}
            </th>
            <th scope="col" rowSpan={2} className="eq-num">
              {t.cols.coreDamage}
            </th>
            <th scope="colgroup" colSpan={width.forms} className="eq-group">
              {t.cols.cores}
            </th>
            {width.deep > 0 ? (
              <th scope="colgroup" colSpan={width.deep} className="eq-group">
                {t.cols.deep}
              </th>
            ) : null}
            <th scope="col" rowSpan={2} className="eq-num">
              {t.cols.coins}
            </th>
          </tr>
          <tr>
            <th scope="col" className="eq-num">
              {t.cols.hp}
            </th>
            <th scope="col" className="eq-num">
              {t.cols.damage}
            </th>
            {[...forms, ...deep].map((n, k) => (
              <th key={k} scope="col" className="eq-num">
                {t.cols.form(n + 1)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <SectorRow key={row.id} row={row} above={rows[r - 1] ?? null} width={width} names={names} />
          ))}
        </tbody>
      </table>
    </HScroll>
  );
}

/** A sector's forms (or its deep Núcleo's) in order, with their life there. */
const formsOf = (d: Difficulty, deep: boolean) => d.cores.filter((c) => c.deep === deep);

function SectorRow({ row, above, width, names }: { row: Row; above: Row | null; width: { forms: number; deep: number }; names: Map<string, string> }) {
  const d = row.d;
  const prev = above?.d ?? null;
  const vs = above?.name ?? '';
  if (!d) {
    return (
      <tr data-sector={row.id}>
        <th scope="row">{row.name}</th>
        <td colSpan={4 + width.forms + width.deep} className="eq-empty">
          {t.broken}
        </td>
      </tr>
    );
  }
  const cores = (deep: boolean, n: number) => {
    const mine = formsOf(d, deep);
    const theirs = prev ? formsOf(prev, deep) : [];
    if (deep && mine.length === 0)
      return n > 0 ? (
        <td colSpan={n} className="eq-empty">
          {t.noDeep}
        </td>
      ) : null;
    return Array.from({ length: n }, (_, i) => {
      const c = mine[i];
      if (!c)
        return (
          <td key={i} className="eq-empty eq-num">
            {t.noForm}
          </td>
        );
      const now = c.id === d.core;
      return (
        <td key={i} className={`eq-num eq-core${now ? ' eq-now' : ''}`} data-core={c.id}>
          <Figure value={fmt(Math.round(c.hp))} before={theirs[i]?.hp} after={c.hp} vs={vs} />
          <span className="eq-form">{names.get(c.id) ?? c.id}</span>
          {now ? <span className="eq-now-tag">{t.now}</span> : null}
        </td>
      );
    });
  };
  return (
    <tr data-sector={row.id}>
      <th scope="row">{row.name}</th>
      <td className="eq-num" data-col="hp">
        <Figure value={t.times(twoDecimals.format(d.hp))} before={prev?.hp} after={d.hp} vs={vs} />
      </td>
      <td className="eq-num" data-col="damage">
        <Figure value={t.times(twoDecimals.format(d.damage))} before={prev?.damage} after={d.damage} vs={vs} />
      </td>
      <td className="eq-num eq-core" data-col="coreDamage">
        <Figure value={t.times(twoDecimals.format(d.coreDamage))} before={prev?.coreDamage} after={d.coreDamage} vs={vs} />
        <span className="eq-form">{names.get(d.core) ?? d.core}</span>
      </td>
      {cores(false, width.forms)}
      {cores(true, width.deep)}
      <td className="eq-num" data-col="coins">
        {percent.format(d.coinKeep)}
      </td>
    </tr>
  );
}

/** A figure, and its step from the sector above as a chip («+12 %»), with the sector it compares to for screen readers. */
function Figure({ value, before, after, vs }: { value: ReactNode; before: number | undefined; after: number; vs: string }) {
  const change = before !== undefined && before > 0 ? after / before - 1 : null;
  const rounded = change === null ? 0 : Math.round(change * 100);
  const tone = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'same';
  return (
    <span className="eq-figure">
      <span className="eq-value">{value}</span>
      {change !== null ? (
        <span className={`eq-step ${tone}`} data-step={tone}>
          {step.format(rounded / 100)}
          <span className="sr-only"> {t.vsPrevious(vs)}</span>
        </span>
      ) : null}
    </span>
  );
}
