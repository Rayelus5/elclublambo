import { STARTERS } from '@galaxy/shared';
import type { ProbeDef } from '@galaxy/sim';
import { spriteDataUrl } from '../../arena/sprites';
import { copy, quirkText } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import { type GuideLive, pct } from '../live';
import type { ChapterBody } from '../model';
import { GuideText, LiveValue } from '../text';
import { Res, Tag } from '../ui';
import { codexRecord } from './links';

// Chapter 10, «Sondas» (beta 1.2, G2): every probe of the published content with its weapon, its quirk (its live
// numbers) and what earns it (live config `probes`: the test's starters, the other starters' milestone, each one's
// own), marked when the account has it; the Taller's levels with what each adds and costs; the weapon variants the
// content opens at its levels; and the skins on offer by collection (live config `cosmetics`).

const t = copy.guide.ch.probes;
const quirkName = (kind: string) => copy.codex.probes.quirks[kind] ?? kind;

/** A quirk's name and what it does; a text that already starts with the name keeps it once. */
function QuirkLine({ quirk }: { quirk: NonNullable<ProbeDef['quirk']> }) {
  const name = quirkName(quirk.kind);
  const text = quirkText(quirk);
  if (text.startsWith(name)) return <>{text}</>;
  return (
    <>
      <em>{name}</em> {text}
    </>
  );
}

/** What earns a probe, in words. */
function howToEarn(p: ProbeDef, live: GuideLive): string {
  const { starter, unlocks } = live.facts.probes;
  if ((STARTERS as readonly string[]).includes(p.id)) return t.all.starter(copy.hangar.unlock[starter.stat](starter.value));
  const u = unlocks.find((x) => x.probe === p.id);
  return u ? copy.hangar.unlock[u.stat](u.value) : copy.hangar.unlockSoon;
}

/** The levels at which the content opens weapon variants, in order. */
export function variantLevels(live: GuideLive): number[] {
  return [...new Set(live.content.weapons.flatMap((w) => (w.variant ? [w.variant.unlockAt] : [])))].sort((a, b) => a - b);
}

/** The probes at a glance (Guía limpia, G6): each one's picture, name, weapon and quirk; the full cards fold. */
function Roster({ live }: { live: GuideLive }) {
  const weapons = new Map(live.content.weapons.map((w) => [w.id, w]));
  const mine = new Map((live.probes ?? []).map((p) => [p.id, p.unlocked]));
  return (
    <ul className="gd-roster">
      {live.content.probes.map((p) => {
        const w = weapons.get(p.weapon);
        const yours = mine.get(p.id);
        return (
          <li key={p.id} className={yours ? 'gd-isdone' : undefined}>
            <img className="gd-psprite" src={spriteDataUrl(p.sprite, 3)} alt="" draggable={false} />
            <span className="gd-rostertxt">
              <b>
                {p.name}
                {yours ? <span className="sr-only">, {t.all.yours}</span> : null}
              </b>
              <small>
                {w ? <img className="gd-wicon" src={spriteDataUrl(w.icon, 2)} alt="" draggable={false} /> : null}
                {w?.name ?? p.weapon}
              </small>
              {p.quirk ? <small className="gd-rostertrait">{quirkName(p.quirk.kind)}</small> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function All({ live }: { live: GuideLive }) {
  const weapons = new Map(live.content.weapons.map((w) => [w.id, w]));
  const mine = new Map((live.probes ?? []).map((p) => [p.id, p.unlocked]));
  return (
    <ul className="gd-probes">
      {live.content.probes.map((p) => {
        const w = weapons.get(p.weapon);
        const bonus = Object.entries(p.bonus).flatMap(([stat, value]) => (typeof value === 'number' && value > 0 ? [{ stat, value }] : []));
        return (
          <li key={p.id} className={mine.get(p.id) ? 'gd-isdone' : undefined}>
            <img className="gd-psprite" src={spriteDataUrl(p.sprite, 3)} alt="" draggable={false} />
            <div className="gd-ptxt">
              <b>{p.name}</b>
              {mine.get(p.id) ? <Tag>{t.all.yours}</Tag> : null}
              <dl>
                <dt>{t.all.weapon}</dt>
                <dd>
                  {w ? <img className="gd-wicon" src={spriteDataUrl(w.icon, 2)} alt="" draggable={false} /> : null}
                  {w?.name ?? p.weapon}
                </dd>
                {p.quirk ? (
                  <>
                    <dt>{t.all.quirk}</dt>
                    <dd>
                      <QuirkLine quirk={p.quirk} />
                    </dd>
                  </>
                ) : null}
                {bonus.length ? <dd className="gd-pbonus">{copy.hangar.bonuses(bonus)}</dd> : null}
                <dt>{t.all.opens}</dt>
                <dd>{howToEarn(p, live)}</dd>
              </dl>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function gainsText(live: GuideLive): string {
  const parts = Object.entries(live.facts.probes.perLevel).map(([stat, v]) => t.levels.gain(pct(v), copy.hangar.statNames[stat] ?? stat));
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`;
}

function Levels({ live }: { live: GuideLive }) {
  const levels = live.facts.probes.levels;
  const most = Math.max(1, ...levels.map((l) => l.coins));
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.levels.lead(gainsText(live))} />
      </p>
      <div className="gd-bars" role="list">
        {levels.map((l, i) => (
          <div key={i} className="gd-barrow gd-barrow-2" role="listitem">
            <span>{t.levels.to(i + 2)}</span>
            <span className="gd-paybar">
              <i style={{ inlineSize: `${Math.max(3, (l.coins / most) * 100).toFixed(1)}%` }} />
            </span>
            <Res kind="components" n={l.components} />
            <Res kind="coins" n={l.coins} />
          </div>
        ))}
      </div>
    </>
  );
}

function Variants({ live }: { live: GuideLive }) {
  const at = variantLevels(live);
  const weapons = live.content.weapons;
  const starters = [...new Set(live.content.probes.map((p) => p.weapon))].flatMap((id) => {
    const base = weapons.find((w) => w.id === id);
    return base ? [{ base, variants: weapons.filter((w) => w.variant?.of === id) }] : [];
  });
  return (
    <>
      <p className="gd-lead">{t.variants.lead}</p>
      <ul className="gd-table gd-variants" style={{ ['--n' as string]: String(at.length) }}>
        {starters.map(({ base, variants }) => (
          <li key={base.id}>
            <b>
              <img className="gd-wicon" src={spriteDataUrl(base.icon, 2)} alt="" draggable={false} />
              {base.name}
            </b>
            {at.map((lvl) => {
              const v = variants.find((x) => x.variant!.unlockAt === lvl);
              return (
                <span key={lvl}>
                  <LiveValue v={t.variants.at(lvl)} /> {v?.name ?? ''}
                </span>
              );
            })}
          </li>
        ))}
      </ul>
    </>
  );
}

function Skins({ live }: { live: GuideLive }) {
  const { skins, scrapRuns } = live.facts.probes;
  return (
    <>
      <p className="gd-text">{t.skins.lead}</p>
      <ul className="gd-unlocks">
        {skins.map((s) => (
          <li key={s.line}>
            <Icon name="probe" />
            <b>
              {t.skins.lines[s.line] ?? s.line} <span className="gd-note">{t.skins.count(s.count)}</span>
              {s.animated ? <Tag>{t.skins.moves}</Tag> : null}
            </b>
            <span>{s.line === 'chatarra' ? <GuideText text={t.skins.scrap(scrapRuns)} /> : s.hint}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function buildProbes(live: GuideLive): ChapterBody {
  const at = variantLevels(live);
  const probes = live.content.probes;
  return {
    lead: copy.guide.chapters['probes']!.hook,
    hero: 'generic',
    essentials: t.essentials,
    sections: [
      { slug: 'las-sondas', title: t.all.title, icon: 'probe', show: 'open', find: probes.map((p) => p.name), render: () => <Roster live={live} /> },
      { slug: 'rasgos', title: t.traits, icon: 'probe', show: 'fold', find: probes.flatMap((p) => (p.quirk ? [quirkText(p.quirk)] : [])), render: () => <All live={live} /> },
      { slug: 'niveles', title: t.levels.title, icon: 'up', show: 'fold', find: [t.levels.lead(gainsText(live))], render: () => <Levels live={live} /> },
      ...(at.length ? [{ slug: 'variantes', title: t.variants.title, icon: 'cards' as const, show: 'fold' as const, find: [t.variants.lead], render: () => <Variants live={live} /> }] : []),
      { slug: 'skins', title: t.skins.title, icon: 'star', show: 'fold', find: [t.skins.lead], render: () => <Skins live={live} /> },
    ],
    tip: t.tip,
    codex: probes.slice(0, 3).map((p) => codexRecord('probes', p.id, p.name)),
  };
}
