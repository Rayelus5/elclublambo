import { useState } from 'react';
import { spriteDataUrl } from '../../arena/sprites';
import { copy, fmt } from '../../copy/es';
import { coinKeep, depthAt, type GuideLive, mins, num, pct, times } from '../live';
import type { ChapterBody } from '../model';
import { paintCoins, paintExtract, paintFall } from '../paint/diagrams';
import { GuideText, LiveValue } from '../text';
import { GuideCanvas, Res, Seg } from '../ui';
import { codexEvent, codexSector } from './links';

// Chapter 6, «Botín y pago» (beta 1.2, G1; approved demo «Guía»): the resources (with what the account holds), what
// extracting and falling keep (runs.deathShare), depth (runs.depth), the long runs' coin decay (content.lootDecay,
// new in 1.2), what each sector pays (sectors.pay), the day's yield (runs.daily, with today's play from the hangar)
// and an example receipt that multiplies them all. Every number from the live config.

const t = copy.guide.ch.loot;
const KINDS = ['coins', 'dust', 'signal', 'material', 'components'] as const;
/** The example run of the receipt: what it picked up, the layer it reached and how long the day's play was. */
const SAMPLE = { coins: 184, dust: 62, layer: 3, hours: 1 };

/** The day's rate after `hours` of play (runs.daily). */
const dayRate = (live: GuideLive, hours: number) => {
  const d = live.facts.runs.daily;
  const k = d.hours.findIndex((h) => hours < h);
  return d.multipliers[k < 0 ? d.multipliers.length - 1 : k] ?? 1;
};

/** «3 h 20 min» from seconds. */
const hoursText = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? (m ? `${fmt(h)} h ${fmt(m)} min` : `${fmt(h)} h`) : mins(m);
};

function Resources({ live }: { live: GuideLive }) {
  return (
    <>
      <div className="gd-resrows">
        {KINDS.map((k) => {
          const r = t.resources.rows[k];
          return (
            <div key={k} className="gd-resrow">
              <Res kind={k} n={live.wallet ? (live.wallet[k] ?? 0) : null} />
              <div>
                <b>{r.name}</b>
                <span>
                  <em>{t.resources.for}</em>
                  <GuideText text={r.use} />
                </span>
                <span>
                  <em>{t.resources.from}</em>
                  <GuideText text={r.from} />
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {live.wallet ? <p className="gd-note">{t.resources.note}</p> : null}
    </>
  );
}

function Fates({ live }: { live: GuideLive }) {
  const share = live.facts.runs.deathShare;
  return (
    <div className="gd-fates">
      <article className="gd-fate gd-ok">
        <GuideCanvas className="gd-mini" paint={(x, w, h, s, env) => paintExtract(x, w, h, s, env)} />
        <div>
          <b>{t.fates.ok}</b>
          <p>{t.fates.okText}</p>
          <div className="gd-loot">
            <Res kind="coins" n={SAMPLE.coins} />
            <Res kind="dust" n={SAMPLE.dust} />
          </div>
        </div>
      </article>
      <article className="gd-fate gd-bad">
        <GuideCanvas className="gd-mini" paint={(x, w, h, s, env) => paintFall(x, w, h, s, env, share)} />
        <div>
          <b>{t.fates.bad}</b>
          <p>
            <GuideText text={t.fates.badText(pct(share))} />
          </p>
          <div className="gd-loot">
            <Res kind="coins" n={SAMPLE.coins * share} />
            <Res kind="dust" n={SAMPLE.dust * share} />
          </div>
        </div>
      </article>
    </div>
  );
}

function Depth({ live }: { live: GuideLive }) {
  const { table, step } = live.facts.runs.depth;
  const layers = Array.from({ length: Math.min(8, table.length + 2) }, (_, i) => i + 1);
  const top = depthAt(live.facts, layers.length);
  return (
    <>
      <p className="gd-lead">{t.depth.lead}</p>
      <div className="gd-depth">
        {layers.map((L) => (
          <div key={L} className={`gd-dcol${L === SAMPLE.layer ? ' gd-here' : ''}`}>
            <span className="gd-dbar" style={{ ['--h' as string]: `${((depthAt(live.facts, L) / Math.max(0.01, top)) * 100).toFixed(1)}%` }}>
              <LiveValue v={times(depthAt(live.facts, L))} />
            </span>
            <small>{t.depth.layer(L)}</small>
          </div>
        ))}
        <div className="gd-dcol gd-dmore">
          <span className="gd-dbar" style={{ ['--h' as string]: '100%' }}>
            <b>+{num(step)}</b>
          </span>
          <small>{t.depth.more}</small>
        </div>
      </div>
      <p className="gd-note">
        <GuideText text={t.depth.note(table.length + 1, `+${num(step)}`)} />
      </p>
    </>
  );
}

function LongRuns({ live }: { live: GuideLive }) {
  const steps = live.content.lootDecay.coins;
  const layerMin = (live.sectors[0]?.def.layerSeconds ?? 0) / 60;
  if (!steps.length) return <p className="gd-lead">{t.long.none}</p>;
  const marks = [{ minute: 0, keep: 1 }, ...steps];
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.long.lead(num(steps[0]!.minute))} />
      </p>
      <GuideCanvas className="gd-diag gd-diag-wide" paint={(x, w, h, s, env) => paintCoins(x, w, h, s, env, steps, layerMin)} />
      <div className="gd-legend">
        {marks.map((m, i) => (
          <div key={m.minute} className="gd-lstep">
            <small>
              <GuideText text={i === 0 ? t.long.until(num(steps[0]!.minute)) : t.long.since(num(m.minute))} />
            </small>
            <b>
              <LiveValue v={pct(coinKeep(live.content, m.minute))} tone="big" />
            </b>
            <span>{t.long.ofEach}</span>
          </div>
        ))}
        <div className="gd-lstep gd-lchest">
          <small>{t.long.always}</small>
          <b>
            <LiveValue v={pct(1)} tone="big" />
          </b>
          <span>{t.long.alwaysText}</span>
        </div>
      </div>
      <p className="gd-note">{t.long.note}</p>
    </>
  );
}

function SectorPay({ live }: { live: GuideLive }) {
  const most = Math.max(0.01, ...live.sectors.map((s) => s.pay));
  const here = Math.min(3, live.sectors.length - 1);
  return (
    <>
      <div className="gd-pays">
        {live.sectors.map((s, i) => (
          <div key={s.def.id} className={`gd-payrow${i === here ? ' gd-here' : ''}`} style={{ ['--tone' as string]: s.tone }}>
            <img className="gd-portrait" src={spriteDataUrl(s.boss.sprite, 1)} alt={s.boss.name} draggable={false} />
            <b>{s.def.name}</b>
            <span className="gd-paybar">
              <i style={{ inlineSize: `${((s.pay / most) * 100).toFixed(1)}%` }} />
            </span>
            <LiveValue v={times(s.pay)} />
          </div>
        ))}
      </div>
      <p className="gd-note">{t.pay.note}</p>
    </>
  );
}

function Day({ live }: { live: GuideLive }) {
  const { hours, multipliers } = live.facts.runs.daily;
  const span = (hours.at(-1) ?? 0) + 1.4;
  const marks = [0, ...hours];
  const played = live.daily ? live.daily.playedSeconds / 3600 : null;
  return (
    <>
      <p className="gd-lead">{t.day.lead}</p>
      <div className="gd-day">
        <div className="gd-daybar">
          {multipliers.map((m, i) => (
            <div key={i} className="gd-dseg" style={{ ['--w' as string]: String((hours[i] ?? span) - marks[i]!), ['--k' as string]: String(Math.max(0.15, m)) }}>
              <LiveValue v={times(m)} />
            </div>
          ))}
        </div>
        <div className="gd-dayaxis">
          {marks.map((h) => (
            <span key={h} style={{ ['--at' as string]: `${(h / span) * 100}%` }}>
              {t.day.hours(h)}
            </span>
          ))}
        </div>
        {played !== null ? (
          <div className="gd-daynow" style={{ ['--at' as string]: `${Math.min(100, (played / span) * 100).toFixed(1)}%` }}>
            <span>{t.day.today(hoursText(live.daily!.playedSeconds))}</span>
          </div>
        ) : null}
      </div>
      <p className="gd-note">{t.day.note}</p>
    </>
  );
}

function Receipt({ live }: { live: GuideLive }) {
  const [fate, setFate] = useState<'ok' | 'bad'>('ok');
  const sector = live.sectors[Math.min(3, live.sectors.length - 1)];
  const dep = depthAt(live.facts, SAMPLE.layer);
  const pay = sector?.pay ?? 1;
  const day = dayRate(live, SAMPLE.hours);
  const share = live.facts.runs.deathShare;
  const k = dep * pay * day * (fate === 'bad' ? share : 1);
  const e = t.example;
  return (
    <div className="gd-receipt">
      <Seg
        label={e.fate}
        value={fate}
        options={[
          { id: 'ok', name: e.ok },
          { id: 'bad', name: e.bad },
        ]}
        onChange={setFate}
      />
      <div className="gd-rrow">
        <span>{e.picked}</span>
        <span className="gd-rres">
          <Res kind="coins" n={SAMPLE.coins} />
          <Res kind="dust" n={SAMPLE.dust} />
        </span>
      </div>
      <div className="gd-rrow">
        <span>{e.layer(SAMPLE.layer)}</span>
        <LiveValue v={times(dep)} />
      </div>
      {sector ? (
        <div className="gd-rrow">
          <span>{e.sector(sector.def.name)}</span>
          <LiveValue v={times(pay)} />
        </div>
      ) : null}
      <div className="gd-rrow">
        <span>{e.day(t.day.hours(SAMPLE.hours))}</span>
        <LiveValue v={times(day)} />
      </div>
      {fate === 'bad' ? (
        <div className="gd-rrow gd-rfall">
          <span>{e.fell}</span>
          <LiveValue v={times(share)} tone="bad" />
        </div>
      ) : null}
      <div className="gd-rtotal">
        <span>{e.total}</span>
        <span className="gd-rres">
          <Res kind="coins" n={SAMPLE.coins * k} />
          <Res kind="dust" n={SAMPLE.dust * k} />
        </span>
      </div>
    </div>
  );
}

export function buildLoot(live: GuideLive): ChapterBody {
  const { facts, content } = live;
  const share = pct(facts.runs.deathShare);
  const steps = content.lootDecay.coins;
  const longLead = steps.length ? t.long.lead(num(steps[0]!.minute)) : t.long.none;
  const forge = live.sectors.find((s) => s.def.biome === 'forge') ?? live.sectors.at(-1);
  return {
    lead: t.lead,
    hero: 'loot',
    cta: 'incursiones-largas',
    essentials: t.essentials(share),
    sections: [
      { slug: 'tus-recursos', title: t.resources.title, icon: 'coin', place: 'main', find: KINDS.flatMap((k) => [t.resources.rows[k].use, t.resources.rows[k].from]), render: () => <Resources live={live} /> },
      { slug: 'extraer-o-caer', title: t.fates.title, icon: 'shield', place: 'main', find: [t.fates.okText, t.fates.badText(share)], render: () => <Fates live={live} /> },
      { slug: 'profundidad', title: t.depth.title, icon: 'target', place: 'main', find: [t.depth.lead, t.depth.note(facts.runs.depth.table.length + 1, `+${num(facts.runs.depth.step)}`)], render: () => <Depth live={live} /> },
      { slug: 'incursiones-largas', title: t.long.title, icon: 'alert', place: 'main', isNew: true, find: [longLead, t.long.note], render: () => <LongRuns live={live} /> },
      { slug: 'paga-de-cada-sector', title: t.pay.title, icon: 'compass', place: 'main', find: [t.pay.note], render: () => <SectorPay live={live} /> },
      { slug: 'rendimiento-del-dia', title: t.day.title, icon: 'list', place: 'main', find: [t.day.lead, t.day.note], render: () => <Day live={live} /> },
      { slug: 'un-ejemplo', title: t.example.title, icon: 'star', place: 'side', find: [], render: () => <Receipt live={live} /> },
    ],
    tip: t.tip,
    codex: [codexEvent('bounty'), codexEvent('wreck'), ...(forge ? [codexSector(forge)] : [])],
  };
}
