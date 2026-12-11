import type { RunResult } from '@galaxy/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { clockText } from '../arena/hud/Hud';
import { useMusicScene } from '../audio/music';
import { copy, fmt } from '../copy/es';
import { Icon } from '../ui/Icon';
import { emitTour } from '../tour/bus';
import { useReducedMotion } from '../ui/motion';
import { resourceIcon, resourceLook } from '../ui/resources';
import { RunLine } from '../tournaments/RunLine';

// The results of a run (GDD §5.1, §11.3 bis): how it ended, what each layer paid at its depth, the half without
// extraction and the daily tiers — nothing is cut without saying so — and what reached the wallet; and, since the
// tournaments (plan «temporadas como fichas», part 5), what the run added in each one I am in.

/** A number that counts up once (instant with reduced motion). */
function useCountUp(target: number, ms = 900): number {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced || typeof requestAnimationFrame !== 'function') {
      const id = setTimeout(() => setShown(target), 0);
      return () => clearTimeout(id);
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      setShown(Math.round(target * (1 - (1 - k) * (1 - k))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, reduced]);
  return shown;
}

/** What reached the wallet, each with its resource's icon and colour (DESIGN_SYSTEM §2.1 «Recursos»). */
function Paid({ kind, value }: { kind: 'coins' | 'dust' | 'signal' | 'material' | 'components'; value: number }) {
  const shown = useCountUp(value);
  const label =
    kind === 'coins'
      ? copy.hub.resource.coins(value)
      : kind === 'dust'
        ? copy.hub.resource.dust(value)
        : kind === 'material'
          ? copy.results.material(value)
          : kind === 'components'
            ? copy.results.components(value)
            : copy.results.signals(value);
  return (
    <span className={`result-paid ${kind}`} role="img" aria-label={label}>
      <Icon name={resourceIcon(kind)} />
      <b aria-hidden="true">{fmt(shown)}</b>
    </span>
  );
}

/** `team`: a group run's results by player, under the run's own numbers (phase 6c). */
/** What the level cap's resource cards put in the bags (SIM 1.28.0), in words. */
function capLootLine(c: NonNullable<RunResult['breakdown']['capLoot']>): string {
  const what = (['coins', 'dust', 'components', 'signal'] as const)
    .map((id) => ({ id, n: id === 'signal' ? c.signals : c[id] }))
    .filter((x) => x.n > 0)
    .map((x) => `+${resourceLook(x.id).amount(x.n)}`);
  return copy.results.capLoot(what);
}

export function ResultsScreen({ result, onAgain, team }: { result: RunResult; onAgain: () => void; team?: ReactNode }) {
  // The tour's first run ends here (polish phase 3).
  useEffect(() => emitTour('run:ended'), []);
  // The results' own quiet piece (plan «banda sonora»; in the OST, one for an extraction and one for a fall), and
  // what was below it again after.
  useMusicScene({ kind: 'results', outcome: result.outcome });
  const r = result;
  const title = r.outcome === 'extracted' ? copy.results.extracted : r.outcome === 'died' ? copy.results.died : copy.results.abandoned;
  return (
    <div className={`results ${r.outcome}`}>
      <h1>{title}</h1>
      <dl className="results-stats">
        <div>
          <dt>{copy.results.depth}</dt>
          <dd>{copy.arena.layer(r.depth)}</dd>
        </div>
        <div>
          <dt>{copy.results.time}</dt>
          <dd>{clockText(r.ticks / 60)}</dd>
        </div>
        <div>
          <dt>{copy.results.kills}</dt>
          <dd>{fmt(r.kills)}</dd>
        </div>
        <div>
          <dt>{copy.results.level}</dt>
          <dd>{copy.arena.levelShort(r.level)}</dd>
        </div>
      </dl>
      {team}
      {/* A test run of the admin debug mode (2026-11-15): nothing paid or counted, and it says so instead. */}
      {r.test ? (
        <p className="lip panel results-test" role="status">
          {copy.results.test}
        </p>
      ) : null}
      {/* A result kept from before M5a (a pending run resent across the deploy) has no progress. */}
      {r.progress && !r.test ? (
      <section className="lip panel results-progress" aria-label={copy.social.progressTitle}>
        <span className="results-xp">{copy.social.xp(r.progress.xp)}</span>
        <span className={`results-level${r.progress.levelUp ? ' up' : ''}`}>
          {copy.social.level(r.progress.level)}
          {r.progress.levelUp ? <b>{copy.social.levelUp}</b> : null}
        </span>
        {r.progress.points > 0 ? <span className="results-points">{copy.social.points(r.progress.points)}</span> : null}
        {r.progress.shards ? (
          <span className="results-points results-shards">
            <span aria-hidden="true">{copy.social.shards(r.progress.shards)}</span>
            <span className="sr-only">{copy.social.shardsLabel(r.progress.shards)}</span>
            <Icon name={resourceIcon('shards')} />
          </span>
        ) : null}
      </section>
      ) : null}
      {/* What the run added in my tournaments (plan «temporadas como fichas», part 5). */}
      <RunLine skip={r.test === true} />
      {r.test ? null : (
      <section className="lip panel results-loot" aria-label={copy.results.loot} data-tour="loot">
        <h2>{copy.results.loot}</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">{copy.results.layer}</th>
              <th scope="col">{copy.results.coins}</th>
              <th scope="col">{copy.results.dust}</th>
              <th scope="col">{copy.results.multiplier}</th>
            </tr>
          </thead>
          <tbody>
            {r.breakdown.layers.map((l) => (
              <tr key={l.layer}>
                <th scope="row">{copy.arena.layer(l.layer)}</th>
                <td>{fmt(l.coins)}</td>
                <td>{fmt(l.dust)}</td>
                <td>×{fmt(l.multiplier)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {r.breakdown.capLoot ? <p className="results-note cr-note">{capLootLine(r.breakdown.capLoot)}</p> : null}
        {r.breakdown.share < 1 && <p className="results-note static">{copy.results.share(Math.round(r.breakdown.share * 100), r.outcome === 'extracted')}</p>}
        {r.breakdown.sector && r.breakdown.sector.factor !== 1 ? <p className="results-note static results-sector">{copy.results.sectorPay(r.breakdown.sector.factor)}</p> : null}
        {(r.breakdown.boosts ?? []).length > 0 && (
          <div className="results-daily results-boosts">
            <h3>{copy.boosts.resultsTitle}</h3>
            <ul>
              {(r.breakdown.boosts ?? []).map((b) => (
                <li key={b.id}>{copy.boosts.paid(b.name, copy.boosts.currencies[b.currency] ?? b.currency, b.factor)}</li>
              ))}
            </ul>
          </div>
        )}
        {r.breakdown.daily.length > 0 && (
          <div className="results-daily">
            <h3>{copy.results.dailyTitle}</h3>
            <ul>
              {r.breakdown.daily.map((d, i) => (
                <li key={i} className={d.multiplier < 1 ? 'cut' : ''}>
                  {copy.results.daily(Math.round((d.seconds / 60) * 10) / 10, d.multiplier)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="results-paid">
          <h3>{copy.results.paid}</h3>
          <Paid kind="coins" value={r.payout.coins} />
          <Paid kind="dust" value={r.payout.dust} />
          {r.payout.signals > 0 && <Paid kind="signal" value={r.payout.signals} />}
          {r.payout.satellites ? <span className="result-paid-note">{copy.results.fromSatellites(r.payout.satellites)}</span> : null}
          {r.payout.levels ? <span className="result-paid-note">{copy.results.fromLevels(r.payout.levels)}</span> : null}
          {r.payout.material > 0 && <Paid kind="material" value={r.payout.material} />}
          {(r.payout.components ?? 0) > 0 && <Paid kind="components" value={r.payout.components ?? 0} />}
        </div>
      </section>
      )}
      <div className="results-actions">
        <Link to="/" className="lip pill">
          <Icon name="back" />
          <span>{copy.results.home}</span>
        </Link>
        <button type="button" className="lip pill pill-solar" onClick={onAgain} autoFocus>
          <Icon name="play" />
          <span>{copy.results.again}</span>
        </button>
      </div>
    </div>
  );
}
