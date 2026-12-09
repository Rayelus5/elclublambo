import { type GuideLabNode, ROOM_IDS } from '@galaxy/shared';
import { useState } from 'react';
import { copy } from '../../copy/es';
import { type GuideLive, hrs as hours, num, pct, times } from '../live';
import type { ChapterBody } from '../model';
import { GuideText } from '../text';
import { Res, Seg } from '../ui';

// Chapter 9, «Estación y laboratorio» (beta 1.2, G2): the rooms, the refinery's and the antenna's levels with their
// costs (live config `station`), and both Laboratorio trees node by node — the permanent one and the open season's —
// with what each level adds and what the first costs (live config `lab`, the season's from its record). Then the
// «corrimiento al rojo» that empties the permanent tree for a rank (live config `redshift`).

const t = copy.guide.ch.station;
const BRANCHES = ['probe', 'relics', 'station', 'extraction'] as const;
type Branch = (typeof BRANCHES)[number];

function Rooms() {
  return (
    <>
      <p className="gd-lead">{t.rooms.lead}</p>
      <ul className="gd-items gd-items-2">
        {ROOM_IDS.map((id) => (
          <li key={id}>
            <span className="gd-itxt">
              <b>{copy.station.rooms[id]}</b>
              <small>{copy.station.hints[id]}</small>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Cost({ components, coins, dust }: { components: number; coins?: number; dust?: number }) {
  if (!components && !coins && !dust) return <span className="gd-note">{t.refinery.free}</span>;
  return (
    <span className="gd-cost">
      {dust ? <Res kind="dust" n={dust} /> : null}
      {components ? <Res kind="components" n={components} /> : null}
      {coins ? <Res kind="coins" n={coins} /> : null}
    </span>
  );
}

function Refinery({ live }: { live: GuideLive }) {
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.refinery.lead} />
      </p>
      <ol className="gd-table">
        {live.facts.station.refinery.map((l, i) => (
          <li key={i}>
            <b>{t.refinery.level(i + 1)}</b>
            <span>
              <GuideText text={t.refinery.rate(num(l.rate))} />
            </span>
            <span>
              <GuideText text={t.refinery.queue(num(l.queue))} />
            </span>
            <Cost {...l.cost} />
          </li>
        ))}
      </ol>
    </>
  );
}

function Antenna({ live }: { live: GuideLive }) {
  const a = live.facts.station.antenna;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.antenna.lead(hours(a.capHours))} />
      </p>
      <ol className="gd-table gd-table-3">
        {a.levels.map((l, i) => (
          <li key={i}>
            <b>{i === 0 ? t.antenna.repair : t.refinery.level(i + 1)}</b>
            <span>
              <GuideText text={t.antenna.every(hours(Math.round(10 / l.rate) / 10))} />
            </span>
            <Cost {...l.cost} />
          </li>
        ))}
      </ol>
    </>
  );
}

/** The trees' growth per level, as one value when the nodes agree. */
function growthOf(nodes: readonly GuideLabNode[]): string {
  const all = [...new Set(nodes.map((n) => n.growth))].sort((a, b) => a - b);
  if (all.length <= 1) return times(all[0] ?? 1);
  return copy.guide.range(times(all[0]!), times(all.at(-1)!));
}

function Lab({ live }: { live: GuideLive }) {
  const { nodes, season } = live.facts.lab;
  const [tree, setTree] = useState<'permanent' | 'season'>('permanent');
  const list = tree === 'permanent' ? nodes : season;
  const present = BRANCHES.filter((b) => list.some((n) => n.branch === b));
  const [picked, setBranch] = useState<Branch>('probe');
  const branch = present.includes(picked) ? picked : (present[0] ?? 'probe');
  const shown = list.filter((n) => n.branch === branch);
  const repair = live.facts.station.labRepair;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.lab.lead(growthOf([...nodes, ...season]))} />
      </p>
      <p className="gd-text gd-inline">
        <span>{t.lab.repair}</span>
        <Cost {...repair} />
      </p>
      <div className="gd-segs">
        <Seg
          label={t.lab.kind}
          value={tree}
          options={[
            { id: 'permanent', name: `${t.lab.permanent} (${t.lab.count(nodes.length)})` },
            { id: 'season', name: `${t.lab.season} (${t.lab.count(season.length)})` },
          ]}
          onChange={setTree}
        />
        {present.length > 1 ? <Seg label={t.lab.branch} value={branch} options={present.map((b) => ({ id: b, name: copy.lab.branches[b] }))} onChange={setBranch} /> : null}
      </div>
      {tree === 'season' ? <p className="gd-note">{season.length ? t.lab.seasonLead : t.lab.seasonNone}</p> : null}
      {shown.length ? (
        <ul className="gd-table gd-labrows">
          {shown.map((n, i) => (
            <li key={`${n.name}-${i}`}>
              <b>{n.name}</b>
              <span>{copy.lab.effect(n.effect, n.per)}</span>
              <span className="gd-note">{t.lab.levels(n.max)}</span>
              <Cost components={n.cost.components} dust={n.cost.dust} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Redshift({ live }: { live: GuideLive }) {
  const r = live.facts.redshift;
  return (
    <>
      <p className="gd-text">
        <GuideText text={t.redshift.lead(r.minLevel, r.maxRank, `+${pct(r.bonus.xp)}`, `+${pct(r.bonus.luck)}`)} />
      </p>
      <ul className="gd-unlocks">
        {r.labLevels.slice(0, r.maxRank).map((need, i) => (
          <li key={i}>
            <span>
              <GuideText text={t.redshift.need(i + 1, need)} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function buildStation(live: GuideLive): ChapterBody {
  const { station, lab, redshift } = live.facts;
  return {
    lead: copy.guide.chapters['station']!.hook,
    hero: 'generic',
    essentials: t.essentials(num(station.refinery[0]!.rate)),
    sections: [
      { slug: 'salas', title: t.rooms.title, icon: 'station', place: 'main', find: [t.rooms.lead, ...ROOM_IDS.map((id) => copy.station.rooms[id])], render: () => <Rooms /> },
      { slug: 'refineria', title: t.refinery.title, icon: 'wrench', place: 'main', find: [t.refinery.lead], render: () => <Refinery live={live} /> },
      { slug: 'antena', title: t.antenna.title, icon: 'radar', place: 'main', find: [t.antenna.lead(hours(station.antenna.capHours))], render: () => <Antenna live={live} /> },
      { slug: 'laboratorio', title: t.lab.title, icon: 'up', place: 'main', find: [t.lab.lead(growthOf([...lab.nodes, ...lab.season])), t.lab.seasonLead, ...lab.nodes.map((n) => n.name)], render: () => <Lab live={live} /> },
      { slug: 'corrimiento-al-rojo', title: t.redshift.title, icon: 'star', place: 'side', find: [t.redshift.lead(redshift.minLevel, redshift.maxRank, `+${pct(redshift.bonus.xp)}`, `+${pct(redshift.bonus.luck)}`)], render: () => <Redshift live={live} /> },
    ],
    tip: t.tip,
    codex: [],
  };
}
