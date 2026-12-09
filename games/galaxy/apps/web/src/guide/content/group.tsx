import { copy } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import { type GuideLive, mins, num, pct, secs, times } from '../live';
import type { ChapterBody } from '../model';
import { GuideText, LiveValue } from '../text';
import { GuideLink } from '../ui';

// Chapter 11, «En grupo» (beta 1.2, G2): the rooms (from 2 to ROOM_MAX probes, the level they ask for, the wait for
// leaving often), what each extra probe changes (live config `coop`: the enemies' life, each one's share of the loot
// and of the season points, by players), the group's average account level (content.accountScaling), falling and
// reviving, and the cards that never stop the world.

const t = copy.guide.ch.group;

function Size({ live }: { live: GuideLive }) {
  const c = live.facts.coop;
  const players = Array.from({ length: c.maxPlayers }, (_, i) => i + 1);
  const at = (list: readonly number[], i: number) => list[Math.min(i, list.length - 1)] ?? 1;
  return (
    <>
      <p className="gd-lead">{t.size.lead}</p>
      <div className="gd-grouptable" role="table" aria-label={t.size.title}>
        <div role="row" className="gd-ghead">
          <span role="columnheader" />
          {players.map((n) => (
            <span key={n} role="columnheader">
              {t.size.players(n)}
            </span>
          ))}
        </div>
        {(
          [
            [t.size.life, (i: number) => times(at(c.enemyHp, i))],
            [t.size.loot, (i: number) => pct(at(c.loot, i))],
            [t.size.points, (i: number) => pct(at(c.points, i))],
          ] as const
        ).map(([name, value]) => (
          <div key={name} role="row">
            <span role="rowheader">{name}</span>
            {players.map((n) => (
              <span key={n} role="cell">
                <LiveValue v={value(n - 1)} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <p className="gd-note">{t.size.note}</p>
    </>
  );
}

export function buildGroup(live: GuideLive): ChapterBody {
  const c = live.facts.coop;
  const a = live.content.accountScaling;
  const rooms = t.rooms.lead(c.minPlayers, c.maxPlayers, c.minLevel);
  const leave = c.abandon.limit > 0 ? t.rooms.leave(c.abandon.limit, mins(c.abandon.windowMinutes), mins(c.abandon.waitMinutes)) : null;
  const level = t.level.lead(num(a.from), pct(a.hpPerLevel * a.fauna));
  const revive = t.revive.lead(secs(c.downSeconds), secs(c.reviveSeconds), pct(c.reviveHp), secs(c.reviveInvuln));
  const picks = t.picks.lead(secs(c.pickSeconds));
  return {
    lead: copy.guide.chapters['group']!.hook,
    hero: 'generic',
    essentials: t.essentials(Math.max(0, c.maxPlayers - 1), secs(c.reviveSeconds)),
    sections: [
      {
        slug: 'salas',
        title: t.rooms.title,
        icon: 'clan',
        place: 'main',
        find: leave ? [rooms, leave] : [rooms],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={rooms} />
            </p>
            {leave ? (
              <p className="gd-note">
                <GuideText text={leave} />
              </p>
            ) : null}
          </>
        ),
      },
      { slug: 'cuantos-mas', title: t.size.title, icon: 'list', place: 'main', find: [t.size.lead, t.size.note], render: () => <Size live={live} /> },
      { slug: 'levantar', title: t.revive.title, icon: 'shield', place: 'main', find: [revive], render: () => <p className="gd-lead"><GuideText text={revive} /></p> },
      {
        slug: 'nivel-del-grupo',
        title: t.level.title,
        icon: 'star',
        place: 'side',
        find: [level],
        render: () => (
          <>
            <p className="gd-text">
              <GuideText text={level} />
            </p>
            <GuideLink className="gd-link" to="/guia/sectores/nivel-de-cuenta">
              <b>{t.level.more}</b>
              <span />
              <Icon name="next" />
            </GuideLink>
          </>
        ),
      },
      { slug: 'mejoras-en-grupo', title: t.picks.title, icon: 'up', place: 'aside', find: [picks], render: () => <p className="gd-text"><GuideText text={picks} /></p> },
    ],
    tip: t.tip,
    codex: [],
  };
}
