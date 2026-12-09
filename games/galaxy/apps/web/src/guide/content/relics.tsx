import { TIERS } from '@galaxy/shared';
import { diminish, type FamilyId, type PhenomenonId, TYPE_FAMILY } from '@galaxy/sim';
import { PALETTES } from '../../a11y/color-vision';
import { copy } from '../../copy/es';
import { setBonusLines } from '../../hangar/relic-sheet';
import { usePrefs } from '../../settings/prefs';
import { Icon } from '../../ui/Icon';
import { type GuideLive, pct, secs, times } from '../live';
import type { ChapterBody } from '../model';
import { GuideText, LiveValue } from '../text';
import { Res } from '../ui';
import { codexSection } from './links';

// Chapter 8, «Reliquias y conjuntos» (beta 1.2, G2): what a galaxy does as a relic, from the published content — the
// family its type gives, the power its phenomenon adds, how strong it is (rarity × size × core × level), the sets and
// how several of one family stack — and from the live config `relics`: its levels in dust and the slots that open.

const t = copy.guide.ch.relics;
const h = copy.hangar;
const tv = copy.traitValues as Record<string, Record<string, string> | undefined>;
const traitName = (trait: string, value: string) => tv[trait]?.[value] ?? value;
const tierName = (i: number) => copy.tiers[TIERS[i]!] ?? TIERS[i]!;

/** What a relic's level adds, as the sim adds it (one step per level above 1, with diminishing returns). */
export const relicLevelBonus = (step: number, cap: number, level: number) => diminish(Array.from({ length: Math.max(0, level - 1) }, () => step), cap);

function Families({ live }: { live: GuideLive }) {
  const types = Object.entries(TYPE_FAMILY) as [string, FamilyId][];
  const echo = live.content.relics.families.echo.share;
  return (
    <>
      <p className="gd-lead">{t.families.lead}</p>
      <ul className="gd-items">
        {types.map(([type, family]) => (
          <li key={type}>
            <span className="gd-ibadge">{traitName('galaxy_type', type)}</span>
            <span className="gd-itxt">
              <b>{h.families[family]}</b>
              <small>{h.skillInfo.family[family]}</small>
            </span>
          </li>
        ))}
      </ul>
      <p className="gd-note">
        <GuideText text={t.families.echo(pct(echo))} />
      </p>
    </>
  );
}

function Phenomena({ live }: { live: GuideLive }) {
  const ph = live.content.relics.phenomena as Record<PhenomenonId, { cooldown?: number }>;
  const ids = Object.keys(ph) as PhenomenonId[];
  return (
    <>
      <p className="gd-lead">{t.phenomena.lead}</p>
      <ul className="gd-items">
        {ids.map((id) => {
          const cd = ph[id]?.cooldown;
          return (
            <li key={id}>
              <span className="gd-ibadge">{traitName('phenomenon', id)}</span>
              <span className="gd-itxt">
                <b>{h.phenomena[id]}</b>
                <small>{h.skillInfo.phenomenon[id]}</small>
              </span>
              {cd ? (
                <span className="gd-iend">
                  <GuideText text={t.phenomena.every(secs(cd))} />
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Factors({ title, rows }: { title: string; rows: { name: string; v: string; tone?: string }[] }) {
  return (
    <div className="gd-factor">
      <b>{title}</b>
      <ul>
        {rows.map((r) => (
          <li key={r.name} style={r.tone ? { ['--tone' as string]: r.tone } : undefined}>
            {r.tone ? <span className="gd-tierdot" /> : null}
            <span>{r.name}</span>
            <LiveValue v={r.v} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Power({ live }: { live: GuideLive }) {
  const pal = PALETTES[usePrefs((p) => p.colorVision)];
  const r = live.content.relics;
  const top = live.facts.relics.levels.length + 1;
  const levels = [2, Math.ceil((top + 1) / 2), top].filter((l, i, a) => l >= 2 && a.indexOf(l) === i);
  const factor = (rec: Record<string, number>, trait: string) => Object.entries(rec).map(([k, f]) => ({ name: traitName(trait, k), v: times(f) }));
  return (
    <>
      <p className="gd-lead">{t.power.lead}</p>
      <div className="gd-factors">
        <Factors title={t.power.tier} rows={r.tier.map((f, i) => ({ name: tierName(i), v: times(f), tone: pal.tier[TIERS[i]!] }))} />
        <Factors title={t.power.size} rows={factor(r.size, 'size')} />
        <Factors title={t.power.core} rows={factor(r.core, 'core')} />
        <Factors title={t.power.level} rows={levels.map((l) => ({ name: t.power.levelAt(l), v: `+${pct(relicLevelBonus(r.level.step, r.level.cap, l))}` }))} />
      </div>
      <div className="gd-factors gd-factors-one">
        <Factors title={t.power.density} rows={factor(r.density, 'star_density')} />
        <p className="gd-note">{t.power.densityNote}</p>
      </div>
    </>
  );
}

function Sets({ live }: { live: GuideLive }) {
  return (
    <>
      <p className="gd-lead">{t.sets.lead}</p>
      <ul className="gd-items">
        {live.content.relics.sets.map((s) => (
          <li key={s.id}>
            <span className="gd-ibadge gd-ibadge-uv">
              <Icon name="star" />
            </span>
            <span className="gd-itxt">
              <b>{s.name}</b>
              {s.kind === 'same' ? (
                s.tiers.map((tier) => (
                  <small key={tier.count}>
                    <em>{t.sets.same(tier.count, t.sets.traits[s.trait] ?? s.trait)}</em> {setBonusLines(tier.bonus).join('. ')}
                  </small>
                ))
              ) : (
                <small>
                  <em>{t.sets.combo(traitName('galaxy_type', s.type), traitName('phenomenon', s.phenomenon))}</em> {setBonusLines(s.bonus).join('. ')}
                </small>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Slots({ live }: { live: GuideLive }) {
  const { start, next } = live.facts.relics.slots;
  return (
    <>
      <p className="gd-text">
        <GuideText text={t.slots.lead(start)} />
      </p>
      <ul className="gd-unlocks gd-costs">
        {next.map((s, i) => (
          <li key={i}>
            <Icon name="lock" />
            <b>{t.slots.slot(start + i + 1)}</b>
            <span>{h.unlock[s.stat](s.value)}</span>
            <Res kind="dust" n={s.dust} />
          </li>
        ))}
      </ul>
    </>
  );
}

function Levels({ live }: { live: GuideLive }) {
  const { levels, refund } = live.facts.relics;
  const most = Math.max(1, ...levels);
  return (
    <>
      <p className="gd-text">
        <GuideText text={t.levels.lead(levels.length + 1, pct(refund))} />
      </p>
      <div className="gd-bars" role="list">
        {levels.map((d, i) => (
          <div key={i} className="gd-barrow" role="listitem">
            <span>{t.levels.to(i + 2)}</span>
            <span className="gd-paybar">
              <i style={{ inlineSize: `${Math.max(3, (d / most) * 100).toFixed(1)}%` }} />
            </span>
            <Res kind="dust" n={d} />
          </div>
        ))}
      </div>
    </>
  );
}

export function buildRelics(live: GuideLive): ChapterBody {
  const r = live.content.relics;
  const stack = t.stacking.lead(r.stacking.from, pct(r.stacking.decay));
  const families = Object.values(TYPE_FAMILY).map((f) => h.families[f]);
  return {
    lead: copy.guide.chapters['relics']!.hook,
    hero: 'generic',
    essentials: t.essentials,
    sections: [
      { slug: 'familias', title: t.families.title, icon: 'star', place: 'main', find: [t.families.lead, ...families], render: () => <Families live={live} /> },
      { slug: 'fenomenos', title: t.phenomena.title, icon: 'comet', place: 'main', find: [t.phenomena.lead, ...Object.values(h.phenomena)], render: () => <Phenomena live={live} /> },
      { slug: 'potencia', title: t.power.title, icon: 'up', place: 'main', find: [t.power.lead, t.power.densityNote], render: () => <Power live={live} /> },
      { slug: 'conjuntos', title: t.sets.title, icon: 'cards', place: 'main', find: [t.sets.lead, ...r.sets.map((s) => s.name)], render: () => <Sets live={live} /> },
      { slug: 'ranuras', title: t.slots.title, icon: 'lock', place: 'side', find: [t.slots.lead(live.facts.relics.slots.start)], render: () => <Slots live={live} /> },
      { slug: 'apilado', title: t.stacking.title, icon: 'list', place: 'side', find: [stack], render: () => <p className="gd-text"><GuideText text={stack} /></p> },
      { slug: 'niveles', title: t.levels.title, icon: 'coin', place: 'aside', find: [t.levels.lead(live.facts.relics.levels.length + 1, pct(live.facts.relics.refund))], render: () => <Levels live={live} /> },
    ],
    tip: t.tip,
    codex: [codexSection('galaxies', 'galaxias')],
  };
}
