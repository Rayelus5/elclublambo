import { type AdminBalance, type BalanceGroup, type BalanceMode, type BalanceSector, balanceRange } from '@galaxy/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, useId, useMemo } from 'react';
import { ADMIN_KEY } from '../api/admin';
import { api } from '../api/client';
import { useLiveContent } from '../api/content';
import { errorText } from '../auth/useMe';
import { copy, fmt } from '../copy/es';
import { DateField } from '../ui/DateField';
import { HScroll } from '../ui/HScroll';
import { Segmented } from '../ui/Segmented';
import { BalanceCalculator } from './BalanceCalculator';
import { useParamsChange } from './referrals/parts';

// «Equilibrio» (beta 1.2, E1; the owner tests difficulty with real runs): finished runs by sector and by the account
// level the player started with, so a change shows where it lands before and after. The range and the mode live in the
// address (`?desde=&hasta=&modo=`, replaced), so a reload or a shared link keeps them; without them, the last 7 days of
// every run. E2 adds the «Calculadora» tab (BalanceCalculator.tsx): the difficulty of every sector at a point of a run.
// The tab lives in `?pestana=` too; each keeps its own fields in the address, so coming back finds them as they were.
// Admins only (App.tsx: AdminOnly).

const t = copy.admin.balance;
type Tab = 'runs' | 'calc';
const TABS: { tab: Tab; slug: string }[] = [
  { tab: 'runs', slug: 'partidas' },
  { tab: 'calc', slug: 'calculadora' },
];
const MODE_URL: Record<BalanceMode, string> = { all: 'todas', solo: 'solo', coop: 'grupo' };
const modeFromUrl = (v: string | null): BalanceMode => (Object.entries(MODE_URL) as [BalanceMode, string][]).find(([, slug]) => slug === v)?.[0] ?? 'all';

const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const twoDecimals = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

/** The page's default range: the last 7 UTC days, today included (the server's own default). */
const defaults = () => balanceRange({}, new Date())!;

export function BalanceScreen() {
  const ids = useId();
  const [params, change] = useParamsChange();
  const tab = TABS.find((x) => x.slug === params.get('pestana'))?.tab ?? 'runs';
  const choose = (next: Tab) => change({ pestana: next === 'runs' ? null : TABS.find((x) => x.tab === next)!.slug });
  // WAI-ARIA tabs: the arrows, Home and End move between them (and choose), Tab leaves for the panel.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex((x) => x.tab === tab);
    const to = e.key === 'ArrowRight' ? (at + 1) % TABS.length : e.key === 'ArrowLeft' ? (at - 1 + TABS.length) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(TABS[to]!.tab);
    document.getElementById(`${ids}-${TABS[to]!.tab}`)?.focus();
  };
  return (
    <section className="admin-page eq-page">
      <h1>{copy.admin.sections.balance}</h1>
      <p className="stats-sub">{t.intro}</p>
      <HScroll className="tabs admin-tabs" role="tablist" aria-label={t.tabsLabel} onKeyDown={onKey}>
        {TABS.map((x) => (
          <button
            key={x.tab}
            id={`${ids}-${x.tab}`}
            type="button"
            role="tab"
            aria-selected={tab === x.tab}
            aria-controls={`${ids}-panel`}
            tabIndex={tab === x.tab ? 0 : -1}
            onClick={() => choose(x.tab)}
          >
            {t.tabs[x.tab]}
          </button>
        ))}
      </HScroll>
      <div role="tabpanel" id={`${ids}-panel`} aria-labelledby={`${ids}-${tab}`} className="eq-panel">
        {tab === 'runs' ? <RunsTab params={params} change={change} /> : <BalanceCalculator params={params} change={change} />}
      </div>
    </section>
  );
}

/** «Partidas»: real runs by sector and account level over a range of days. */
function RunsTab({ params, change }: { params: URLSearchParams; change: (next: Record<string, string | null>) => void }) {
  const ids = useId();
  const fallback = useMemo(() => defaults(), []);
  const from = params.get('desde') ?? fallback.from;
  const to = params.get('hasta') ?? fallback.to;
  const mode = modeFromUrl(params.get('modo'));
  // An empty or broken date is the default one; a range backwards or over a year is never asked for.
  const range = balanceRange({ ...(from ? { from } : {}), ...(to ? { to } : {}) }, new Date());
  const search = range ? `from=${range.from}&to=${range.to}&mode=${mode}` : null;
  const balance = useQuery({
    queryKey: [...ADMIN_KEY, 'balance', search],
    queryFn: () => api<AdminBalance>(`/admin/balance?${search}`),
    enabled: search !== null,
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <div className="eq-filters">
        {(['from', 'to'] as const).map((k) => (
          <div key={k} className="eq-filter">
            <label htmlFor={`${ids}-${k}`}>{t[k]}</label>
            <DateField
              id={`${ids}-${k}`}
              value={k === 'from' ? from : to}
              onChange={(v) => change({ [k === 'from' ? 'desde' : 'hasta']: v || null })}
              aria-invalid={range ? undefined : true}
              aria-describedby={range ? undefined : `${ids}-range`}
            />
          </div>
        ))}
        <div className="eq-filter">
          <span id={`${ids}-mode`}>{t.modeLabel}</span>
          <Segmented<BalanceMode>
            aria-labelledby={`${ids}-mode`}
            value={mode}
            options={(['all', 'solo', 'coop'] as const).map((m) => ({ value: m, label: t.modes[m] }))}
            onChange={(m) => change({ modo: m === 'all' ? null : MODE_URL[m] })}
          />
        </div>
        {search ? (
          <a className="lip pill small eq-csv" href={`/galaxy/api/admin/balance.csv?${search}`} download>
            {t.csv}
          </a>
        ) : null}
      </div>
      {range ? null : (
        <p className="field-error" role="alert" id={`${ids}-range`}>
          {t.badRange}
        </p>
      )}
      {balance.error ? (
        <p className="field-error" role="alert">
          {errorText(balance.error, copy.errors)}
        </p>
      ) : null}
      <p className="stats-sub eq-explain">{t.explain}</p>
      {balance.data && range ? <BalanceTable b={balance.data} /> : null}
      <ul className="eq-notes">
        <li>{t.notes.none}</li>
        <li>{t.notes.causes}</li>
      </ul>
    </>
  );
}

const COLS = ['runs', 'players', 'seconds', 'depth', 'extracted', 'cores', 'withCore', 'causes'] as const;

function BalanceTable({ b }: { b: AdminBalance }) {
  const content = useLiveContent();
  // Who did it, by the live content's names (an enemy, an elite, a Núcleo); its id when it is no longer there.
  const names = useMemo(() => new Map<string, string>([...content.enemies, ...content.elites, ...content.bosses].map((x) => [x.id, x.name])), [content]);
  return (
    <HScroll variant="table" className="admin-table-wrap eq-table-wrap">
      <table className="admin-table eq-table">
        <caption className="sr-only">{t.tableLabel}</caption>
        <thead>
          <tr>
            <th scope="col">{t.cols.level}</th>
            {COLS.map((c) => (
              <th key={c} scope="col" className={c === 'causes' ? undefined : 'eq-num'}>
                {t.cols[c]}
              </th>
            ))}
          </tr>
        </thead>
        {b.sectors.map((s) => (
          <SectorRows key={s.id} s={s} names={names} />
        ))}
      </table>
    </HScroll>
  );
}

function SectorRows({ s, names }: { s: BalanceSector; names: Map<string, string> }) {
  return (
    <tbody className="eq-sector">
      <tr className="eq-sector-row">
        <th scope="row">
          <span className="eq-sector-name">{s.name}</span>{' '}
          <span className="eq-sector-all">{t.allLevels}</span>
        </th>
        {s.total ? (
          <Figures g={s.total} names={names} />
        ) : (
          <td colSpan={COLS.length} className="eq-empty">
            {t.noRuns}
          </td>
        )}
      </tr>
      {s.buckets.map((g) => (
        <tr key={g.bucket} className="eq-bucket-row" data-bucket={g.bucket}>
          <th scope="row">{t.buckets[g.bucket]}</th>
          <Figures g={g} names={names} />
        </tr>
      ))}
    </tbody>
  );
}

function Figures({ g, names }: { g: BalanceGroup; names: Map<string, string> }) {
  return (
    <>
      <td className="eq-num">{fmt(g.runs)}</td>
      <td className="eq-num">{fmt(g.players)}</td>
      <td className="eq-num">{t.duration(g.seconds)}</td>
      <td className="eq-num">{oneDecimal.format(g.depth)}</td>
      <td className="eq-num">{percent.format(g.extracted)}</td>
      <td className="eq-num">{twoDecimals.format(g.cores)}</td>
      <td className="eq-num">{percent.format(g.withCore)}</td>
      <td className="eq-causes-cell">
        {g.causes.length === 0 ? (
          <span className="eq-none">{t.noCauses}</span>
        ) : (
          <ul className="eq-causes">
            {g.causes.map((c) => (
              <li key={`${c.cause}:${c.source ?? ''}`}>
                <b>{t.causes[c.cause] ?? c.cause}</b>{' '}
                {c.source ? <span className="eq-source">{names.get(c.source) ?? c.source}</span> : null}{' '}
                <span className="eq-count">{t.causeRuns(c.runs)}</span>
              </li>
            ))}
          </ul>
        )}
      </td>
    </>
  );
}
