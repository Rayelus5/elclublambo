import { SEASON_TIERS, TOURNAMENT_METRICS } from '@galaxy/shared';
import { copy } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import { type GuideLive, num, pct, times } from '../live';
import type { ChapterBody } from '../model';
import { GuideText, LiveValue } from '../text';

// Chapter 12, «Temporada, eventos y torneos» (beta 1.2, G2): how a run adds season points and their cap per minute,
// the tiers, the route's steps and the shop's currency (live config `season` and `seasonRoute`, from the season record
// open now), the season's anomaly, the events on and their leftovers (config `events`, `gacha`), the multipliers on
// now (GET /boosts) and how a tournament is won (its measures).

const t = copy.guide.ch.season;
const day = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
/** A date as the Guide says it: «13 de diciembre». */
export const dayOf = (iso: string) => day.format(new Date(iso));

function Tiers({ live, state }: { live: GuideLive; state: string }) {
  const s = live.facts.season;
  const most = Math.max(1, ...s.tiers);
  return (
    <>
      <p className="gd-lead">{t.tiers.lead}</p>
      <ol className="gd-tiers">
        {s.tiers.map((need, i) => (
          <li key={i} className={`gd-tier-${SEASON_TIERS[i]}`} style={{ ['--k' as string]: String(Math.max(0.06, need / most)) }}>
            <b>{copy.social.tier[SEASON_TIERS[i]!]}</b>
            <span className="gd-tierbar">
              <i />
            </span>
            <LiveValue v={num(need)} />
          </li>
        ))}
      </ol>
      <p className="gd-note">
        <GuideText text={t.tiers.top(s.top)} />
      </p>
      <p className="gd-note">{state}</p>
    </>
  );
}

function Events({ live }: { live: GuideLive }) {
  const e = live.facts.events;
  const boosts = live.boosts ?? [];
  return (
    <>
      <p className="gd-lead">{t.events.lead}</p>
      {e.live.length ? (
        <ul className="gd-unlocks">
          {e.live.map((ev) => (
            <li key={ev.name} className="gd-isdone">
              <Icon name="calendar" />
              <b>{ev.name}</b>
              <span>
                {t.events.goals(ev.goals, ev.clanGoals)}. {t.events.until(dayOf(ev.endsAt))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="gd-note">{t.events.none}</p>
      )}
      <p className="gd-text">
        <GuideText text={t.events.leftover(e.leftoverDust)} />
      </p>
      <h4 className="gd-sub">{t.events.boosts}</h4>
      <p className="gd-text">
        <GuideText text={t.events.boostsLead(times(e.maxBoost))} />
      </p>
      {boosts.length ? (
        <ul className="gd-chips">
          {boosts.map((b) => (
            <li key={b.id} className="gd-chip">
              <GuideText text={t.events.boost(`${b.name} (${copy.boosts.currencies[b.currency] ?? b.currency})`, times(b.factor))} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Tournaments() {
  return (
    <>
      <p className="gd-lead">{t.tournaments.lead}</p>
      <h4 className="gd-sub">{t.tournaments.measures}</h4>
      <ul className="gd-chips">
        {TOURNAMENT_METRICS.map((m) => (
          <li key={m} className="gd-chip">
            {copy.tournaments.metric[m]}
          </li>
        ))}
      </ul>
      <p className="gd-note">{t.tournaments.rules}</p>
    </>
  );
}

export function buildSeason(live: GuideLive): ChapterBody {
  const s = live.facts.season;
  const cur = s.currency.name;
  const points = t.points.lead(num(s.points.layer), num(s.points.core), num(s.points.extraction), num(s.capPerMinute));
  const state = s.open ? t.points.open(s.name, dayOf(s.endsAt)) : t.points.closed(s.name);
  const route = t.route.lead(s.steps, pct(s.currency.perPoint), cur, s.shop);
  const close = t.route.close(cur, s.currency.dustRate);
  const anomaly = live.anomaly;
  return {
    lead: copy.guide.chapters['season']!.hook,
    hero: 'generic',
    essentials: t.essentials,
    sections: [
      {
        slug: 'puntos',
        title: t.points.title,
        icon: 'trophy',
        show: 'fold',
        find: [points, t.points.note],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={points} />
            </p>
            <p className="gd-text">{t.points.note}</p>
          </>
        ),
      },
      { slug: 'tramos', title: t.tiers.title, icon: 'podium', show: 'open', find: [t.tiers.lead, state], render: () => <Tiers live={live} state={state} /> },
      {
        slug: 'ruta-y-tienda',
        title: t.route.title,
        icon: 'store',
        show: 'fold',
        find: [route, close],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={route} />
            </p>
            <p className="gd-text">
              <GuideText text={close} />
            </p>
          </>
        ),
      },
      { slug: 'eventos', title: t.events.title, icon: 'calendar', show: 'fold', find: [t.events.lead, t.events.boostsLead(times(live.facts.events.maxBoost))], render: () => <Events live={live} /> },
      { slug: 'torneos', title: t.tournaments.title, icon: 'podium', show: 'fold', find: [t.tournaments.lead, ...TOURNAMENT_METRICS.map((m) => copy.tournaments.metric[m])], render: () => <Tournaments /> },
      {
        slug: 'anomalia',
        title: t.anomaly.title,
        icon: 'alert',
        show: 'fold',
        find: [t.anomaly.lead],
        render: () =>
          anomaly ? (
            <>
              <p className="gd-text">{t.anomaly.lead}</p>
              <p className="gd-text">
                <LiveValue v={anomaly.name} /> {anomaly.description}
              </p>
            </>
          ) : (
            <p className="gd-note">{anomaly === null ? t.anomaly.none : t.anomaly.lead}</p>
          ),
      },
    ],
    tip: t.tip,
    codex: [],
  };
}
