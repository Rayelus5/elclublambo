import type { ElementId, StatKey } from '@galaxy/sim';
import { PALETTES } from '../../a11y/color-vision';
import { spriteDataUrl } from '../../arena/sprites';
import { copy } from '../../copy/es';
import { usePrefs } from '../../settings/prefs';
import { Icon } from '../../ui/Icon';
import { resourceLook } from '../../ui/resources';
import { type GuideLive, num, pct } from '../live';
import type { ChapterBody } from '../model';
import { GuideText } from '../text';
import { codexRecord, codexSection } from './links';
import { baseWeapons } from './run';

// Chapter 3, «Mejoras» (beta 1.2, G1): the weapons a run offers and how high they go, every evolution recipe of the
// live content (weapon at its top level plus its passive or a relic's element), the elements in play and the stat caps
// that every bonus stops at. All of it from the published content.

const t = copy.guide.ch.upgrades;
const g = copy.arena.gains;
const elementName = (id: ElementId) => copy.hangar.elements[id] ?? id;
/** The stats whose caps the Guide shows. */
const CAPPED: StatKey[] = ['damage', 'cooldown', 'maxHp', 'speed', 'area', 'crit'];

function Icon32({ sprite }: { sprite: string }) {
  return <img className="gd-wicon" src={spriteDataUrl(sprite, 2)} alt="" draggable={false} />;
}

/** What a level gives once everything is at its top (SIM 1.28.0), from the live `capRewards`: only what can come. */
function capTiles(content: GuideLive['content']) {
  const r = content.capRewards;
  const range = (x: { min: number; max: number }) => (x.min === x.max ? num(x.min) : `${num(x.min)}–${num(x.max)}`);
  const sprites = { coins: 'coin', dust: 'dust', components: 'component' } as const;
  const res = r.cards > 0 ? (['coins', 'dust', 'components'] as const).filter((k) => r[k].weight > 0) : [];
  const signal = r.cards > 0 && r.signal.chance > 0 && r.signal.max > 0;
  return [
    { id: 'heal', sprite: 'repair', cls: '', name: copy.arena.heal, value: pct(r.heal), sub: t.cap.heal },
    ...res.map((k) => ({ id: k, sprite: sprites[k], cls: resourceLook(k).className, name: resourceLook(k).many, value: range(r[k]), sub: '' })),
    ...(signal ? [{ id: 'signal', sprite: 'signal-ticket', cls: 'res-signal cr-rare', name: t.cap.signal, value: pct(r.signal.chance), sub: t.cap.signalMax(r.signal.max) }] : []),
  ];
}

function CapRewards({ live }: { live: GuideLive }) {
  const cards = live.content.capRewards.cards;
  return (
    <>
      <p className="gd-lead">
        <GuideText text={t.cap.lead(cards)} />
      </p>
      <div className="gd-stats cr-gd-cap">
        {capTiles(live.content).map((x) => (
          <div key={x.id} className={`gd-stat cr-gd-tile ${x.cls}`}>
            <img className="gd-wicon" src={spriteDataUrl(x.sprite, 2)} alt="" draggable={false} />
            <small>{x.name}</small>
            <span className="gd-v gd-vbig" title={copy.guide.liveTitle}>
              {x.value}
            </span>
            {x.sub ? <em>{x.sub}</em> : null}
          </div>
        ))}
      </div>
      {cards > 0 ? <p className="gd-note">{t.cap.note}</p> : null}
    </>
  );
}

function Elements({ ids }: { ids: ElementId[] }) {
  const mode = usePrefs((p) => p.colorVision);
  const pal = PALETTES[mode];
  return (
    <div className="gd-chips">
      {ids.map((id) => (
        <span key={id} className="gd-elem" style={{ ['--tone' as string]: pal.element[id] ?? '#b39dff' }}>
          {elementName(id)}
        </span>
      ))}
    </div>
  );
}

export function buildUpgrades(live: GuideLive): ChapterBody {
  const { content } = live;
  const weapons = baseWeapons(live);
  const top = Math.max(1, ...weapons.map((w) => w.levels.length));
  const byId = new Map(content.weapons.map((w) => [w.id, w]));
  const passives = new Map(content.passives.map((p) => [p.id, p]));
  const recipes = content.weapons.flatMap((evo) => {
    const ev = evo.evolution;
    const from = ev ? byId.get(ev.from) : undefined;
    if (!ev || !from) return [];
    const need = 'passive' in ev.requires ? passives.get(ev.requires.passive) : undefined;
    const element = 'element' in ev.requires ? ev.requires.element : null;
    return [{ evo, from, need, element }];
  });
  const elements = [...new Set(content.weapons.flatMap((w) => (w.element ? [w.element] : [])).concat(Object.values(content.elements.palettes ?? {}) as ElementId[]))].filter((id) => copy.hangar.elements[id]);
  const caps = CAPPED.filter((k) => content.caps[k] !== undefined);
  return {
    lead: copy.guide.chapters['upgrades']!.hook,
    hero: 'generic',
    essentials: t.essentials(content.limits.weapons, content.limits.passives),
    sections: [
      {
        slug: 'armas-y-pasivas',
        title: t.weapons.title,
        icon: 'target',
        place: 'main',
        find: [t.weapons.lead(top), t.weapons.note, ...weapons.map((w) => w.name)],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={t.weapons.lead(top)} />
            </p>
            <ul className="gd-weapons">
              {weapons.map((w) => (
                <li key={w.id}>
                  <Icon32 sprite={w.icon} />
                  <b>{w.name}</b>
                </li>
              ))}
            </ul>
            <p className="gd-note">{t.weapons.note}</p>
          </>
        ),
      },
      {
        slug: 'evoluciones',
        title: t.evolutions.title,
        icon: 'up',
        place: 'main',
        find: [t.evolutions.lead, ...recipes.map((r) => r.evo.name)],
        render: () => (
          <>
            <p className="gd-lead">{t.evolutions.lead}</p>
            <ul className="gd-recipes">
              {recipes.map(({ evo, from, need, element }) => (
                <li key={evo.id}>
                  <span className="gd-ing">
                    <Icon32 sprite={from.icon} />
                    <span>
                      <b>{from.name}</b>
                      <small>{t.evolutions.level(from.levels.length)}</small>
                    </span>
                  </span>
                  <Icon name="plus" className="ico gd-op" />
                  <span className="gd-ing">
                    {need ? <Icon32 sprite={need.icon} /> : null}
                    <span>
                      <b>{need ? need.name : element ? elementName(element) : ''}</b>
                      <small>{need ? t.evolutions.any : t.evolutions.relic}</small>
                    </span>
                  </span>
                  <Icon name="next" className="ico gd-op" />
                  <span className="gd-ing gd-evo">
                    <Icon32 sprite={evo.icon} />
                    <b>{evo.name}</b>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ),
      },
      {
        slug: 'al-maximo',
        title: t.cap.title,
        icon: 'coin',
        place: 'main',
        find: [t.cap.lead(content.capRewards.cards), t.cap.note],
        render: () => <CapRewards live={live} />,
      },
      {
        slug: 'elementos',
        title: t.elements.title,
        icon: 'star',
        place: 'side',
        find: [t.elements.lead, ...elements.map(elementName)],
        render: () => (
          <>
            <p className="gd-text">
              <GuideText text={t.elements.lead} />
            </p>
            <Elements ids={elements} />
          </>
        ),
      },
      {
        slug: 'bonos',
        title: t.caps.title,
        icon: 'shield',
        place: 'main',
        find: [t.caps.lead],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={t.caps.lead} />
            </p>
            <div className="gd-stats">
              {caps.map((k) => (
                <div key={k} className="gd-stat">
                  <small>
                    {t.caps.cap} {g.statLabel(k)?.toLowerCase() ?? k}
                  </small>
                  <span className="gd-v gd-vbig" title={copy.guide.liveTitle}>
                    {g.statValue(k, content.caps[k])}
                  </span>
                </div>
              ))}
            </div>
          </>
        ),
      },
    ],
    tip: t.tip,
    codex: [...recipes.slice(0, 2).map((r) => codexRecord('arsenal', r.evo.id, r.evo.name)), codexSection('arsenal', 'arsenal')],
  };
}
