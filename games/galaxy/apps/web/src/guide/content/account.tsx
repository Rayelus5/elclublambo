import { copy } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import { type GuideLive, mins, num, secs } from '../live';
import type { ChapterBody } from '../model';
import { GuideText } from '../text';

// Chapter 14, «Tu cuenta» (beta 1.2, G2): the experience a run gives (live config `account.xp`, never cut by the day's
// yield nor by a group), what each level asks for up to the top, with the player's own level marked, what waits for an
// account level (chat, clans, the market, groups, the «corrimiento»), missions and achievements, and the profile.

const t = copy.guide.ch.account;

/** The experience each level asks for on its own (the config keeps the totals). */
export function levelSteps(totals: readonly number[]): number[] {
  return totals.map((v, i) => Math.max(0, v - (i ? totals[i - 1]! : 0)));
}

function Levels({ live }: { live: GuideLive }) {
  const steps = levelSteps(live.facts.account.levels);
  const most = Math.max(1, ...steps);
  const mine = live.level;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.levels.lead(live.facts.account.maxLevel)} />
      </p>
      <div className="gd-pity gd-xpbars" role="img" aria-label={t.levels.axis}>
        {steps.map((xp, i) => {
          const level = i + 2;
          return (
            <span key={level} className={`gd-pbar${level === mine ? ' gd-here' : ''}`} style={{ ['--k' as string]: String(Math.max(0.04, xp / most)) }} title={`${t.unlocks.level(level)}: ${num(xp)}`}>
              {level === 2 || level === live.facts.account.maxLevel || level === mine ? <small>{level}</small> : null}
            </span>
          );
        })}
      </div>
      <p className="gd-note">
        {t.levels.axis}
        {mine ? `. ${t.levels.mine(mine)}` : ''}
      </p>
    </>
  );
}

function Unlocks({ live }: { live: GuideLive }) {
  const f = live.facts;
  const gates = [
    { what: t.unlocks.coop, level: f.coop.minLevel },
    { what: t.unlocks.chat, level: f.social.chatMinLevel },
    { what: t.unlocks.clan, level: f.social.clanMinLevel },
    { what: t.unlocks.market, level: f.market.minLevel },
    { what: t.unlocks.redshift, level: f.redshift.minLevel },
  ].sort((a, b) => a.level - b.level);
  return (
    <>
      <p className="gd-text">{t.unlocks.lead}</p>
      <ul className="gd-unlocks">
        {gates.map((g) => {
          const done = live.level !== null && live.level >= g.level;
          return (
            <li key={g.what} className={done ? 'gd-isdone' : undefined}>
              <Icon name={done ? 'check' : 'lock'} label={done ? t.unlocks.done : undefined} />
              <b>{g.what}</b>
              <span>
                <GuideText text={`{v:${t.unlocks.level(g.level)}}`} />
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function buildAccount(live: GuideLive): ChapterBody {
  const a = live.facts.account;
  const xp = t.xp.lead(num(a.xp.perMinute), num(a.xp.perLayer), num(a.xp.perCore), num(a.xp.extraction), num(a.xp.capPerMinute));
  const missions = t.missions.lead(a.missions.daily, a.missions.weekly, a.missions.season);
  const achievements = t.achievements.lead(a.achievements);
  const min = a.minRunSeconds >= 60 && a.minRunSeconds % 60 === 0 ? mins(a.minRunSeconds / 60) : secs(a.minRunSeconds);
  return {
    lead: copy.guide.chapters['account']!.hook,
    hero: 'generic',
    essentials: t.essentials(min),
    sections: [
      {
        slug: 'experiencia',
        title: t.xp.title,
        icon: 'star',
        place: 'main',
        find: [xp, t.xp.note],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={xp} />
            </p>
            <p className="gd-note">{t.xp.note}</p>
          </>
        ),
      },
      { slug: 'niveles', title: t.levels.title, icon: 'up', place: 'main', find: [t.levels.lead(a.maxLevel)], render: () => <Levels live={live} /> },
      { slug: 'lo-que-abre-tu-nivel', title: t.unlocks.title, icon: 'lock', place: 'main', find: [t.unlocks.lead, t.unlocks.chat, t.unlocks.clan, t.unlocks.market, t.unlocks.coop, t.unlocks.redshift], render: () => <Unlocks live={live} /> },
      { slug: 'misiones', title: t.missions.title, icon: 'list', place: 'side', find: [missions], render: () => <p className="gd-text"><GuideText text={missions} /></p> },
      { slug: 'logros', title: t.achievements.title, icon: 'trophy', place: 'side', find: [achievements], render: () => <p className="gd-text"><GuideText text={achievements} /></p> },
      { slug: 'perfil', title: t.profile.title, icon: 'book', place: 'aside', find: [t.profile.lead], render: () => <p className="gd-text">{t.profile.lead}</p> },
    ],
    tip: t.tip,
    codex: [],
  };
}
