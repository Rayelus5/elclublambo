import { TIERS } from '@galaxy/shared';
import { PALETTES } from '../../a11y/color-vision';
import { copy, fmt } from '../../copy/es';
import { usePrefs } from '../../settings/prefs';
import { Icon } from '../../ui/Icon';
import { type GuideLive, pct, pityChance } from '../live';
import type { ChapterBody } from '../model';
import { GuideText, LiveValue } from '../text';
import { Res } from '../ui';
import { codexSection } from './links';

// Chapter 7, «Escáner» (beta 1.2, G1): the odds by rarity (gacha.tiers, the mythic apart), the standard Escáner's rising
// luck and guarantee (gacha.standard) with how far this account is, the event banners' featured galaxy (gacha.featured
// and the banners live now) and fusing (galaxies.fusion), by hand or all at once. Every number from the live config.

const t = copy.guide.ch.scanner;
const tierName = (i: number) => copy.tiers[TIERS[i]!] ?? TIERS[i]!;

function Odds({ live }: { live: GuideLive }) {
  const pal = PALETTES[usePrefs((p) => p.colorVision)];
  const { tiers, mythic } = live.facts.scanner;
  const most = Math.max(0.0001, ...tiers);
  const rows = [...tiers.map((k, i) => ({ i, k })), ...(mythic > 0 ? [{ i: 5, k: mythic }] : [])];
  return (
    <>
      <p className="gd-lead">{t.odds.lead}</p>
      <div className="gd-pays">
        {rows.map(({ i, k }) => (
          <div key={i} className="gd-payrow gd-oddrow" style={{ ['--tone' as string]: pal.tier[TIERS[i]!] }}>
            <span className="gd-tierdot" />
            <b>{tierName(i)}</b>
            <span className="gd-paybar">
              <i style={{ inlineSize: `${Math.max(1.5, (k / most) * 100).toFixed(1)}%` }} />
            </span>
            <LiveValue v={pct(k)} />
          </div>
        ))}
      </div>
      {mythic > 0 ? <p className="gd-note">{`${tierName(5)}: ${t.odds.mythic}`}</p> : null}
    </>
  );
}

function Luck({ live }: { live: GuideLive }) {
  const p = live.facts.scanner.pity;
  const pulls = Array.from({ length: p.hard }, (_, i) => i + 1);
  const standard = live.banners?.find((b) => b.kind === 'standard' && !b.welcome);
  const mine = standard ? Math.min(p.hard, standard.sinceLegendary + 1) : null;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.luck.lead(t.luck.pull(p.softStart), t.luck.pull(p.hard))} />
      </p>
      <div className="gd-pity" role="img" aria-label={t.luck.axis}>
        {pulls.map((n) => {
          const k = pityChance(live.facts, n);
          return (
            <span key={n} className={`gd-pbar${n === mine ? ' gd-here' : ''}${n >= p.hard ? ' gd-sure' : ''}`} style={{ ['--k' as string]: String(Math.max(0.04, k)) }}>
              {n === p.softStart || n === p.hard || n === 1 ? <small>{n}</small> : null}
            </span>
          );
        })}
      </div>
      <p className="gd-note">{t.luck.axis}</p>
      {standard ? (
        <p className="gd-text">
          <GuideText text={t.luck.mine(standard.name, standard.sinceLegendary)} />
        </p>
      ) : null}
    </>
  );
}

function Featured({ live }: { live: GuideLive }) {
  const events = (live.banners ?? []).filter((b) => b.kind === 'event');
  return (
    <>
      <p className="gd-text">
        <GuideText text={t.featured.lead(fmt(live.facts.scanner.featuredHard))} />
      </p>
      {events.length ? (
        <ul className="gd-unlocks">
          {events.map((b) => (
            <li key={b.id}>
              <Icon name="star" />
              <b>{b.name}</b>
              <span>{b.untilFeatured !== undefined ? <GuideText text={t.luck.sure(b.untilFeatured)} /> : t.featured.now}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="gd-note">{t.featured.none}</p>
      )}
    </>
  );
}

function Fusion({ live }: { live: GuideLive }) {
  const pal = PALETTES[usePrefs((p) => p.colorVision)];
  const { count, dust } = live.facts.scanner.fusion;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.fusion.lead(count)} />
      </p>
      <ol className="gd-fuse">
        {dust.map((d, i) => (
          <li key={i}>
            <span className="gd-tierchip" style={{ ['--tone' as string]: pal.tier[TIERS[i]!] }}>
              <LiveValue v={`${fmt(count)} ×`} /> {tierName(i)}
            </span>
            <Res kind="dust" n={d} />
            <Icon name="next" className="ico gd-op" />
            <span className="gd-tierchip" style={{ ['--tone' as string]: pal.tier[TIERS[i + 1]!] }}>
              {tierName(i + 1)}
            </span>
          </li>
        ))}
      </ol>
      <p className="gd-text">
        <GuideText text={t.fusion.auto} />
      </p>
    </>
  );
}

export function buildScanner(live: GuideLive): ChapterBody {
  const { scanner } = live.facts;
  return {
    lead: copy.guide.chapters['scanner']!.hook,
    hero: 'generic',
    essentials: t.essentials(scanner.costs.signals),
    sections: [
      { slug: 'que-sale', title: t.odds.title, icon: 'cards', place: 'main', find: [t.odds.lead], render: () => <Odds live={live} /> },
      { slug: 'suerte-creciente', title: t.luck.title, icon: 'star', place: 'main', find: [t.luck.lead(t.luck.pull(scanner.pity.softStart), t.luck.pull(scanner.pity.hard))], render: () => <Luck live={live} /> },
      { slug: 'fusion', title: t.fusion.title, icon: 'fuse', place: 'main', find: [t.fusion.lead(scanner.fusion.count), t.fusion.auto], render: () => <Fusion live={live} /> },
      { slug: 'destacadas', title: t.featured.title, icon: 'trophy', place: 'side', find: [t.featured.lead(fmt(scanner.featuredHard))], render: () => <Featured live={live} /> },
    ],
    tip: t.tip,
    codex: [codexSection('galaxies', 'galaxias')],
  };
}
