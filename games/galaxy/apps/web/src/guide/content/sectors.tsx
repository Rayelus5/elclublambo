import type { SectorDef } from '@galaxy/sim';
import { useState } from 'react';
import { PALETTES } from '../../a11y/color-vision';
import { copy } from '../../copy/es';
import { usePrefs } from '../../settings/prefs';
import { Icon } from '../../ui/Icon';
import { type GuideLive, type GuideSector, levelHp, levelHpTop, num, pct, secs, times, truceLife, unlockText } from '../live';
import type { ChapterBody } from '../model';
import { paintSectorArt } from '../paint/art';
import { paintAnomaly, paintEvents, paintLevel, paintStill, paintTruce } from '../paint/diagrams';
import { GuideText, LiveValue } from '../text';
import { GuideArt, GuideCanvas, Seg } from '../ui';
import { codexEvent, codexSector } from './links';

// Chapter 5, «Sectores y dificultad» (beta 1.2, G1; approved demo «Guía»): the sectors as a ladder (their life and
// pay), how the enemies grow in each (its scaling), the truce (its minutes), the account level's extra life (solo and
// in a group, with its cap at the top level, and each sector's Núcleo), what opens each sector and what changes a run:
// the season's anomaly, the Estática and the events. Every number from the live content and the facts.

const t = copy.guide.ch.sectors;

/** The creatures of a sector (its spawns' sprites). */
export function faunaOf(live: GuideLive, s: GuideSector): string[] {
  const ids = [...new Set(s.def.spawns.map((sp) => sp.enemy))];
  return ids.flatMap((id) => {
    const e = live.content.enemies.find((x) => x.id === id);
    return e ? [e.sprite] : [];
  });
}

/** A sector's own Núcleo scaling by account level (SIM 1.25.0), when its content has one. */
interface CoreAccount {
  hpPerLevel: number;
  hpMax: number;
  damagePerLevel: number;
  damageMax: number;
}
function coreAccountOf(def: SectorDef): CoreAccount | null {
  const v = (def as SectorDef & { coreAccount?: Partial<CoreAccount> | null }).coreAccount;
  if (!v || typeof v.hpPerLevel !== 'number' || typeof v.hpMax !== 'number') return null;
  return { hpPerLevel: v.hpPerLevel, hpMax: v.hpMax, damagePerLevel: v.damagePerLevel ?? 0, damageMax: v.damageMax ?? 0 };
}

/** The most extra life and damage a sector's Núcleo gets from the account level (damage null: none). */
export function coreAtTop(live: GuideLive, s: GuideSector): { hp: number; damage: number | null } {
  const a = live.content.accountScaling;
  const levels = Math.max(0, live.facts.account.maxLevel - a.from);
  const own = coreAccountOf(s.def);
  if (own) return { hp: Math.min(own.hpMax, own.hpPerLevel * levels), damage: own.damagePerLevel > 0 ? Math.min(own.damageMax, own.damagePerLevel * levels) : null };
  return { hp: Math.min(a.hpMax, a.hpPerLevel * levels) * a.core, damage: null };
}

function Ladder({ live }: { live: GuideLive }) {
  return (
    <>
      <p className="gd-lead">{t.ladder.lead}</p>
      <div className="gd-ladder" style={{ ['--n' as string]: String(live.sectors.length) }}>
        {live.sectors.map((s, i) => (
          <article key={s.def.id} className="gd-step" style={{ ['--tone' as string]: s.tone, ['--i' as string]: String(i) }}>
            <div className="gd-stepcard">
              <GuideArt tone={s.tone} paint={(x, env) => paintSectorArt(x, env, s, faunaOf(live, s), i)} />
              <b>{s.def.name}</b>
              <small>{s.def.description}</small>
              <dl>
                <div>
                  <dt>{t.ladder.life}</dt>
                  <dd>
                    <LiveValue v={times(s.def.enemyHp)} />
                  </dd>
                </div>
                <div>
                  <dt>{t.ladder.pay}</dt>
                  <dd>
                    <LiveValue v={times(s.pay)} />
                  </dd>
                </div>
              </dl>
              <p className={`gd-open${s.unlocked ? ' gd-isdone' : ''}`}>
                <Icon name={s.unlocked ? 'check' : 'lock'} />
                <span>{unlockText(s, live.sectors)}</span>
              </p>
            </div>
            <div className="gd-pillar">
              <em>{i + 1}</em>
              {s.def.season ? <small>{t.ladder.season}</small> : null}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

function Growth({ live }: { live: GuideLive }) {
  const [at, setAt] = useState(Math.min(3, live.sectors.length - 1));
  const s = live.sectors[at] ?? live.sectors[0];
  if (!s) return null;
  const k = s.def.scaling;
  const tiles: [string, string][] = [
    [t.growth.hpMinute, `+${pct(k.hpPerMinute)}`],
    [t.growth.dmgMinute, `+${pct(k.damagePerMinute)}`],
    [t.growth.hpLayer, `+${pct(k.hpPerLayer)}`],
    [t.growth.dmgLayer, `+${pct(k.damagePerLayer)}`],
    [t.growth.speedLayer, `+${pct(k.speedPerLayer)}`],
    [t.growth.elites, pct(k.eliteMax)],
  ];
  return (
    <div className="gd-growth">
      {/* biome-ignore lint/a11y/useSemanticElements: a group of toggle chips. */}
      <div className="gd-chips" role="group" aria-label={t.growth.choose}>
        {live.sectors.map((x, i) => (
          <button key={x.def.id} type="button" className="gd-chip" aria-pressed={i === at} style={{ ['--tone' as string]: x.tone }} onClick={() => setAt(i)}>
            {x.def.name}
          </button>
        ))}
      </div>
      <div className="gd-stats">
        {tiles.map(([label, v]) => (
          <div key={label} className="gd-stat">
            <small>{label}</small>
            <LiveValue v={v} tone="big" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Truce({ live }: { live: GuideLive }) {
  const s = live.sectors[0];
  if (!s) return null;
  const k = s.def.scaling;
  const on = k.hpHoldUntil > k.hpHoldFrom;
  return (
    <>
      <p className="gd-lead">{on ? <GuideText text={t.truce.lead(num(k.hpHoldFrom), num(k.hpHoldUntil), `${num(k.hpDoubleEvery)} min`)} /> : t.truce.off}</p>
      <GuideCanvas className="gd-diag" paint={(x, w, h, sz, env) => paintTruce(x, w, h, sz, env, (m) => truceLife(k, m), k.hpHoldFrom, k.hpHoldUntil, k.hpDoubleEvery)} />
    </>
  );
}

function AccountLevel({ live }: { live: GuideLive }) {
  const [mode, setMode] = useState<'solo' | 'group'>('solo');
  const { content, facts } = live;
  const a = content.accountScaling;
  const top = facts.account.maxLevel;
  const clamp = (L: number) => Math.max(1, Math.min(top, L));
  const mine = clamp(live.level ?? 18);
  const group = [mine, 6, 28, 12].map(clamp).slice(0, Math.max(2, facts.coop.maxPlayers));
  const avg = group.reduce((x, y) => x + y, 0) / group.length;
  const cap = levelHpTop(content, top);
  const teamColors = PALETTES[usePrefs((p) => p.colorVision)].team;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.level.lead(num(a.from), pct(a.hpPerLevel * a.fauna))} />
      </p>
      <Seg
        label={t.level.mode}
        className="gd-seg-l"
        value={mode}
        options={[
          { id: 'solo', name: t.level.solo },
          { id: 'group', name: t.level.group },
        ]}
        onChange={setMode}
      />
      <GuideCanvas key={mode} className="gd-diag" paint={(x, w, h, s, env) => paintLevel(x, w, h, s, env, (L) => levelHp(content, L), a.from, top, mine, mode === 'group' ? group : null)} />
      <div className="gd-levelread" aria-live="polite">
        {mode === 'solo' ? (
          <p>
            <GuideText text={t.level.mine(num(mine), `+${pct(levelHp(content, mine))}`)} />
          </p>
        ) : (
          <p>
            {t.level.team}{' '}
            {group.map((L, i) => (
              <span key={i} className="gd-lvl" style={{ ['--c' as string]: teamColors[i % 4] }}>
                {L}
              </span>
            ))}
            . <GuideText text={t.level.avg(num(avg), `+${pct(levelHp(content, avg))}`)} />
          </p>
        )}
      </div>
      <p className="gd-note">
        <GuideText text={t.level.top(`+${pct(cap.extra)}`, num(cap.level))} />
      </p>
      <div className="gd-cores">
        <b>{t.level.cores}</b>
        <p className="gd-note">{t.level.coresLead}</p>
        <ul>
          {live.sectors.map((s) => {
            const c = coreAtTop(live, s);
            return (
              <li key={s.def.id} style={{ ['--tone' as string]: s.tone }}>
                <b>{s.def.name}</b>
                <span>
                  <GuideText text={t.level.core(`+${pct(c.hp)}`, c.damage === null ? null : `+${pct(c.damage)}`)} />
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="gd-note">{t.level.why}</p>
    </>
  );
}

function Changes({ live }: { live: GuideLive }) {
  const { content } = live;
  const st = content.stillness;
  const anomaly = live.anomaly ? content.anomalies.find((x) => x.id === live.anomaly!.id) : undefined;
  const perLayer = content.events.slots.reduce((sum, s) => sum + s.chance, 0);
  const w = content.events.weights;
  const lootW = w.wreck + w.capsule + w.bounty;
  const allW = lootW + w.meteors + w.storm + w.ambush + w.well;
  const forge = live.sectors.find((s) => s.def.biome === 'forge') ?? live.sectors[0];
  const hazard = (forge && copy.arena.events.bySector[forge.def.id]?.meteors) || (copy.arena.events as Record<string, { name?: string } | undefined>)['meteors']?.name || '';
  return (
    <div className="gd-changes">
      <article className="gd-change">
        <GuideCanvas className="gd-mini" paint={(x, cw, h, s, env) => paintAnomaly(x, cw, h, s, env, !!anomaly?.frost)} />
        <div className="gd-chead">
          <b>{t.changes.anomaly}</b>
          {live.anomaly ? <LiveValue v={t.changes.anomalyNow(live.anomaly.name)} /> : null}
        </div>
        <p>{live.anomaly ? `${t.changes.anomalyLead}. ${live.anomaly.description}` : t.changes.anomalyNone}</p>
      </article>
      <article className="gd-change">
        <GuideCanvas className="gd-mini" paint={(x, cw, h, s, env) => paintStill(x, cw, h, s, env, st)} />
        <div className="gd-chead">
          <b>{t.changes.still}</b>
        </div>
        <p>
          <GuideText text={t.changes.stillLead(secs(st.warn), secs(st.hurt), pct(st.damage), pct(st.max))} />
        </p>
      </article>
      <article className="gd-change">
        <GuideCanvas className="gd-mini" paint={(x, cw, h, s, env) => paintEvents(x, cw, h, s, env, { loot: t.changes.wreck, hazard })} />
        <div className="gd-chead">
          <b>{t.changes.events}</b>
          <LiveValue v={t.changes.perLayer(num(perLayer))} />
        </div>
        <p>
          <GuideText text={t.changes.eventsLead(pct(allW > 0 ? lootW / allW : 0))} />
        </p>
      </article>
    </div>
  );
}

export function buildSectors(live: GuideLive): ChapterBody {
  const { content } = live;
  const a = content.accountScaling;
  const first = live.sectors[0];
  const k = first?.def.scaling;
  const st = content.stillness;
  return {
    lead: t.lead,
    hero: 'sectors',
    cta: 'nivel-de-cuenta',
    essentials: t.essentials(live.sectors.length),
    sections: [
      { slug: 'los-sectores', title: t.ladder.title, icon: 'compass', place: 'top', find: [t.ladder.lead, ...live.sectors.map((s) => `${s.def.name}. ${s.def.description}`)], render: () => <Ladder live={live} /> },
      { slug: 'como-crecen', title: t.growth.title, icon: 'target', place: 'main', find: [t.growth.lead], render: () => <Growth live={live} /> },
      ...(k
        ? [{ slug: 'la-tregua', title: t.truce.title, icon: 'shield' as const, place: 'main' as const, find: [t.truce.lead(num(k.hpHoldFrom), num(k.hpHoldUntil), `${num(k.hpDoubleEvery)} min`)], render: () => <Truce live={live} /> }]
        : []),
      { slug: 'nivel-de-cuenta', title: t.level.title, icon: 'star', place: 'main', isNew: true, find: [t.level.lead(num(a.from), pct(a.hpPerLevel * a.fauna)), t.level.coresLead], render: () => <AccountLevel live={live} /> },
      {
        slug: 'abrir-sectores',
        title: t.unlocks.title,
        icon: 'lock',
        place: 'aside',
        find: live.sectors.map((s) => `${s.def.name}: ${unlockText(s, live.sectors)}`),
        render: () => (
          <ul className="gd-unlocks">
            {live.sectors.map((s) => (
              <li key={s.def.id} className={s.unlocked ? 'gd-isdone' : undefined}>
                <Icon name={s.unlocked ? 'check' : 'lock'} />
                <b>{s.def.name}</b>
                <span>{unlockText(s, live.sectors)}</span>
              </li>
            ))}
          </ul>
        ),
      },
      {
        slug: 'lo-que-cambia',
        title: t.changes.title,
        icon: 'alert',
        place: 'bottom',
        find: [t.changes.anomalyLead, t.changes.stillLead(secs(st.warn), secs(st.hurt), pct(st.damage), pct(st.max)), t.changes.eventsLead('')],
        render: () => <Changes live={live} />,
      },
    ],
    tip: t.tip,
    codex: [...live.sectors.slice(-1).map(codexSector), codexEvent('storm'), codexEvent('wreck')],
  };
}
