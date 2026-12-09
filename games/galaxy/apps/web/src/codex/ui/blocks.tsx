import { type CSSProperties, type KeyboardEvent, type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { copy } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import type { AttackView, CodexBlock, CodexEntry, PhaseView } from '../model';
import { Art } from './Art';
import { ArsenalBlockView, isArsenalBlock } from './blocks-arsenal';
import { GalaxiesBlock } from './blocks-galaxias';
import { sectionOf, useCodex } from './context';
import { Diagram } from './Diagram';
import { Block, FightList, Pairs, Related, Tag, WhereList } from './parts';

// The blocks an entry page is made of, by kind (1.1, C1; DESIGN_SYSTEM §8 septvicies). A section builder says which
// blocks its records have and where (main column, side column, full width); this registry draws them. C2 and C3 add
// their kinds (a weapon's levels, an evolution's recipe…) here, without touching the page.

const t = copy.codex;
const PHASE_TONE = ['#bfe3ff', '#ffc94a', '#ff6b7a', '#ff4fd8'];

function Nums({ rows }: { rows: AttackView['nums'] }) {
  return (
    <dl className="cx-nums">
      {rows.map(([k, v], i) => (
        // A label can repeat (a charge's speed and its dash's): the row's place keeps them apart.
        <div key={`${i}-${k}`}>
          <dt>{k}</dt>
          <dd className={v.length > 8 ? 'cx-long' : ''}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function AttackCard({ a, actor, big, off, tag, wide }: { a: AttackView; actor: string; big?: boolean; off?: boolean; tag?: ReactNode; wide?: boolean }) {
  const body = (
    <>
      <div className="cx-atkhead">
        <b>{a.name}</b>
        {tag}
      </div>
      <p>{a.explain}</p>
      <Nums rows={a.nums} />
    </>
  );
  return (
    <article className={`cx-atk${off ? ' cx-off' : ''}${wide ? ' cx-atk-wide' : ''}`}>
      <Diagram kind={a.kind} raw={a.raw} actor={actor} big={!!big} label={a.name} />
      {wide ? <div>{body}</div> : body}
    </article>
  );
}

/** A Núcleo's phases: its life bar cut where each begins, the chosen one's pace, and one card per attack it has. */
function Phases({ sprite, phases }: { sprite: string; phases: PhaseView[] }) {
  const [on, setOn] = useState(0);
  const ph = phases[on] ?? phases[0]!;
  const kinds = [...new Set(phases.flatMap((p) => p.attacks.map((a) => a.kind)))];
  const keys = (ev: KeyboardEvent) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    ev.stopPropagation();
    const n = Math.max(0, Math.min(phases.length - 1, on + (ev.key === 'ArrowLeft' ? -1 : 1)));
    setOn(n);
    (ev.currentTarget.querySelector(`[data-ph="${n}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <section className="cx-block cx-phases">
      <h3>
        <Icon name="target" />
        {t.blocks.phases}
      </h3>
      <div className="cx-pline" role="tablist" aria-label={t.phasesLabel} onKeyDown={keys}>
        {phases.map((p, i) => {
          const end = phases[i + 1]?.below ?? 0;
          return (
            <button
              key={p.below}
              type="button"
              role="tab"
              data-ph={i}
              aria-selected={i === on}
              tabIndex={i === on ? 0 : -1}
              className={`cx-pseg${i === on ? ' cx-on' : ''}`}
              style={{ flexGrow: Math.max(1, Math.round((p.below - end) * 100)), '--tone': PHASE_TONE[i % PHASE_TONE.length] } as CSSProperties}
              onClick={() => setOn(i)}
            >
              <b>{t.phase(i + 1)}</b>
              <small>{t.phaseFrom(p.below)}</small>
            </button>
          );
        })}
      </div>
      <div className="cx-pinfo" style={{ '--tone': PHASE_TONE[on % PHASE_TONE.length] } as CSSProperties} role="tabpanel" aria-label={t.phase(on + 1)}>
        <span>
          {t.attacksEvery} <b>{t.secs(ph.interval)}</b>
        </span>
        <span>
          {t.warns} <b>{t.secs(ph.telegraph)}</b> {t.warnsTail}
        </span>
        <span>
          {t.moves} <b>{t.mult(ph.speed)}</b>
        </span>
        <span>
          <b>{t.num(ph.attacks.length)}</b> {t.attacks(ph.attacks.length)}
        </span>
        {ph.combo ? (
          <span className="cx-pcombo">
            {t.comboEvery} <b>{t.comboAttacks(ph.combo.every)}</b> {t.comboChain} <b>{t.secs(ph.combo.gap)}</b>
          </span>
        ) : null}
      </div>
      <div className="cx-atks">
        {kinds.map((kind) => {
          const here = ph.attacks.find((a) => a.kind === kind);
          const firstI = phases.findIndex((p) => p.attacks.some((a) => a.kind === kind));
          const shown = here ?? phases[firstI]!.attacks.find((a) => a.kind === kind)!;
          const tag = here ? (firstI === on && on > 0 ? <Tag kind="new">{t.newInPhase}</Tag> : null) : <Tag>{t.fromPhase(firstI + 1)}</Tag>;
          return <AttackCard key={kind} a={shown} actor={sprite} off={!here} tag={tag} />;
        })}
      </div>
    </section>
  );
}

/** «El siguiente registro»: the first locked record of the section, with how it opens and how far you are. */
function NextRecord({ entry }: { entry: CodexEntry }) {
  const d = useCodex();
  const sec = sectionOf(d, entry);
  const next = sec.entries.find((x) => !d.isOpen(x));
  if (!next) return null;
  const step = next.step?.(d.progress) ?? null;
  return (
    <Block title={entry.section === 'fragments' ? t.blocks.nextFragment : t.blocks.nextRecord} icon="compass">
      <Link className="cx-row cx-next" to={`/codice/${sec.def.slug}`} state={{ focus: next.id }}>
        <Art art={next.art} locked scale={d.scale - 1} tone={sec.def.tone} className="cx-art-s" />
        <span className="cx-rowtxt">
          <small>{sec.name}</small>
          <b>{next.hint}</b>
          {step ? (
            <span className="cx-prog">
              <i style={{ width: `${Math.round((step.cur / Math.max(1, step.max)) * 100)}%` }} />
            </span>
          ) : null}
        </span>
        {step ? <span className="cx-when">{step.label}</span> : null}
      </Link>
    </Block>
  );
}

/** Draws one block of a page. */
export function BlockView({ block, entry }: { block: CodexBlock; entry: CodexEntry }) {
  switch (block.kind) {
    case 'phases':
      return <Phases sprite={block.sprite} phases={block.phases} />;
    case 'behavior':
      return (
        <Block title={t.blocks.behavior} icon="radar">
          <AttackCard a={block.attack} actor={block.sprite} big wide />
        </Block>
      );
    case 'layers': {
      const max = Math.max(1, ...block.rows.map((r) => r.hpValue));
      return (
        <div className="cx-grow">
          <p className="cx-growt">
            {t.grows} <b>{block.grows}</b>
          </p>
          {block.rows.map((r) => (
            <div key={r.layer} className="cx-growrow">
              <span>{t.layerN(r.layer)}</span>
              <span className="cx-growbar">
                <i style={{ width: `${Math.round((r.hpValue / max) * 100)}%` }} />
              </span>
              <b>{r.hp}</b>
              <small>{r.damage}</small>
            </div>
          ))}
          <p className="cx-note">{block.note}</p>
        </div>
      );
    }
    case 'kv':
      return (
        <Block title={block.title} icon={block.icon}>
          <div className="cx-grow">
            {block.lead ? <p className="cx-growt">{block.lead}</p> : null}
            <Pairs rows={block.rows} />
          </div>
        </Block>
      );
    case 'list':
      return (
        <Block title={block.title} icon={block.icon}>
          <WhereList rows={block.rows} />
        </Block>
      );
    case 'elites':
      return (
        <Block title={t.blocks.elites} icon="star">
          <dl className="cx-elites">
            {block.rows.map(([k, v], i) => (
              <div key={`${i}-${k}`} className="cx-elite">
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Block>
      );
    case 'reading':
      return (
        <div className="cx-reading">
          <p>{entry.text}</p>
          <p className="cx-sign">{block.sign}</p>
        </div>
      );
    case 'next':
      return <NextRecord entry={entry} />;
    case 'fight':
      return entry.fight?.length ? (
        <Block title={t.blocks.fight} icon="shield">
          <FightList tips={entry.fight} />
        </Block>
      ) : null;
    case 'where':
      return entry.where?.length ? (
        <Block title={t.blocks.where} icon="compass">
          <WhereList rows={entry.where} />
        </Block>
      ) : null;
    case 'related':
      return <Related ids={entry.related} section={entry.section} />;
    default:
      // The Arsenal's and the Sondas' (C2) are drawn in blocks-arsenal.tsx; Galaxias y reliquias' and Sucesos' (C3) in
      // blocks-galaxias.tsx (anything else: nothing).
      return isArsenalBlock(block) ? <ArsenalBlockView block={block} entry={entry} /> : <GalaxiesBlock block={block} entry={entry} />;
  }
}
