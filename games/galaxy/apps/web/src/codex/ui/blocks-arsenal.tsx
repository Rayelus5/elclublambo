import { DEFAULT_COSMETICS, skinParts } from '@galaxy/shared';
import { type CSSProperties, useRef } from 'react';
import { Link } from 'react-router';
import { PALETTES } from '../../a11y/color-vision';
import { useCosmeticsView } from '../../api/cosmetics';
import { ELEMENT_GLYPH } from '../../arena/stage/palette';
import { spriteDataUrl, spriteDef, spriteSilhouetteUrl } from '../../arena/sprites';
import { copy } from '../../copy/es';
import { weaponArtUrl } from '../../hangar/weapons';
import { usePrefs } from '../../settings/prefs';
import { Icon } from '../../ui/Icon';
import { useLoopsOn } from '../../ui/in-view';
import type { ArsenalBlock, ArsenalTile, LevelsTable, VariantTile } from '../arsenal-model';
import type { CodexEntry } from '../model';
import { hrefOf, useCodex } from './context';
import { fitScale } from './draw';
import { Block, FightList } from './parts';
import { probeScale } from './probe-scale';

// The Arsenal's and the Sondas' blocks (1.1, C2; approved demo D0; DESIGN_SYSTEM §8 septvicies): a weapon's level table,
// a passive's steps, an evolution's recipe, the variants a probe's level opens, how to use it, a probe's quirk, its
// starting weapon, its skins and how it is earned. Every value comes already formatted from the section builders.

const t = copy.codex;
const a = t.arsenal;
const pr = t.probes;
const ELEMENTS = copy.hangar.elements as Record<string, string>;

/** The kinds of block drawn here. */
const KINDS = new Set<string>(['levels', 'steps', 'recipe', 'variants', 'use', 'quirk', 'kit', 'skins', 'how']);
export const isArsenalBlock = (b: { kind: string }): b is ArsenalBlock => KINDS.has(b.kind);

/** An element's 3×3 glyph in its colour (the colour-vision palette the player chose), as the settings show it. */
export function ElementGlyph({ el, className = '', decorative }: { el: string; className?: string; decorative?: boolean }) {
  const vision = usePrefs((p) => p.colorVision);
  const colour = PALETTES[vision]?.element[el] ?? PALETTES.none.element[el] ?? '#f3f5ff';
  const glyph = ELEMENT_GLYPH[el] ?? '000010000';
  return (
    <span className={`cx-ars-glyph ${className}`} {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ELEMENTS[el] ?? el })} style={{ '--el': colour } as CSSProperties}>
      {[...glyph].map((cell, k) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the nine cells of a fixed grid.
        <span key={k} data-on={cell === '1' || undefined} />
      ))}
    </span>
  );
}

/** A 12×12 icon at a whole scale (nothing when the drawing does not exist). */
function Ico({ id, size = 36 }: { id: string | undefined; size?: number }) {
  if (!id || !spriteDef(id)) return <span className="cx-ars-ico" aria-hidden="true" />;
  const s = fitScale(id, size, size);
  return <img className="cx-ars-ico" src={spriteDataUrl(id, s)} alt="" draggable={false} />;
}

/** A weapon, a passive or an element in a recipe: its icon, its name and its note; a link when it is a record. */
function Tile({ tile, hot }: { tile: ArsenalTile; hot?: boolean }) {
  const d = useCodex();
  const to = tile.to ? d.byId.get(tile.to) : undefined;
  const body = (
    <>
      {tile.element ? <ElementGlyph el={tile.element} className="cx-ars-ico" decorative /> : <Ico id={tile.icon} />}
      <span>
        <b>{tile.name}</b>
        <small>{tile.note}</small>
      </span>
    </>
  );
  const cls = `cx-ars-tile${hot ? ' cx-ars-hot' : ''}${tile.kind ? ` cx-ars-${tile.kind}` : ''}`;
  return to ? (
    <Link className={cls} to={hrefOf(d, to)}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Levels({ table }: { table: LevelsTable }) {
  return (
    <Block title={a.levels} icon="list">
      <div className="cx-ars-tablewrap">
        <table className="cx-ars-table">
          <thead>
            <tr>
              <th scope="col">{table.head}</th>
              {table.cols.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {r.cells.map((c, k) => (
                  <td key={table.cols[k]} className={c.up ? 'cx-ars-up' : undefined}>
                    {c.v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note ? <p className="cx-note">{table.note}</p> : null}
    </Block>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <Block title={a.levels} icon="up">
      <ol className="cx-ars-steps">
        {steps.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one tile per level, in order.
          <li key={i} className={i === steps.length - 1 ? 'cx-ars-top' : undefined}>
            <small>{a.levelN(i + 1)}</small>
            <b>{s}</b>
          </li>
        ))}
      </ol>
    </Block>
  );
}

function Recipe({ block }: { block: Extract<ArsenalBlock, { kind: 'recipe' }> }) {
  return (
    <Block title={block.title} icon="fuse">
      <div className="cx-ars-recipes">
        {block.recipes.map((r) => (
          <div key={`${r.base.to}-${r.result.to}`} className="cx-ars-recipe">
            <Tile tile={r.base} />
            <span className="cx-ars-op" role="img" aria-label={a.plus}>
              <Icon name="plus" />
            </span>
            <Tile tile={r.need} />
            <span className="cx-ars-op" role="img" aria-label={a.gives}>
              <Icon name="arrow" />
            </span>
            <Tile tile={r.result} hot />
          </div>
        ))}
      </div>
      <p className="cx-note">{a.recipeNote}</p>
    </Block>
  );
}

/** A weapon's painted scene from the hangar, playing only while it is seen (beta 1.2, M2). */
function Scene({ url }: { url: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const on = useLoopsOn(ref);
  return <span ref={ref} className={`cx-ars-scene${on ? '' : ' cx-paused'}`} style={{ backgroundImage: `url(${url})` }} aria-hidden="true" />;
}

/** A variant's card: its painted scene (or its icon), its name, the level that opens it and, if known, whether it is yours. */
function VariantCard({ v, lockText }: { v: VariantTile; lockText?: (n: number) => string }) {
  const d = useCodex();
  const to = v.to ? d.byId.get(v.to) : undefined;
  const scene = weaponArtUrl(v.weapon);
  const body = (
    <>
      {scene ? <Scene url={scene} /> : <Ico id={v.icon} size={48} />}
      <span className="cx-ars-vtxt">
        <small>{v.note}</small>
        <b>{v.name}</b>
        {v.text ? <span>{v.text}</span> : null}
        {v.open === false && lockText ? <em>{lockText(v.at)}</em> : null}
      </span>
      {v.open === null ? null : <Icon name={v.open ? 'check' : 'lock'} className={`ico cx-ars-state${v.open ? ' cx-ars-yes' : ''}`} />}
    </>
  );
  return to ? (
    <Link className="cx-ars-variant" to={hrefOf(d, to)}>
      {body}
    </Link>
  ) : (
    <div className="cx-ars-variant">{body}</div>
  );
}

function Quirk({ block }: { block: Extract<ArsenalBlock, { kind: 'quirk' }> }) {
  return (
    <Block title={pr.quirk} icon="star">
      <div className="cx-son-quirk">
        <b>{block.name}</b>
        <p>{block.text}</p>
        {block.nums.length ? (
          <dl className="cx-nums">
            {block.nums.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className={v.length > 8 ? 'cx-long' : ''}>{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </Block>
  );
}

function Kit({ block }: { block: Extract<ArsenalBlock, { kind: 'kit' }> }) {
  return (
    <Block title={pr.weapon} icon="target">
      <div className="cx-son-kit">
        <Tile tile={block.weapon} hot />
        {block.weapon.text ? <p className="cx-note">{block.weapon.text}</p> : null}
        {block.variants.length ? (
          <div className="cx-ars-variants">
            {block.variants.map((v) => (
              <VariantCard key={v.to ?? v.name} v={v} lockText={pr.variantLocked} />
            ))}
          </div>
        ) : null}
      </div>
    </Block>
  );
}

/** A probe's skins: its own drawing, the ones you have in colour and the rest as silhouettes with where they come from. */
function Skins({ block, entry }: { block: Extract<ArsenalBlock, { kind: 'skins' }>; entry: CodexEntry }) {
  const catalog = useCosmeticsView().data?.catalog?.skins ?? DEFAULT_COSMETICS.skins;
  const owned = new Set(block.owned ?? []);
  const mine = catalog.filter((k) => skinParts(k.id)?.probe === block.probe && (k.enabled !== false || owned.has(k.id)));
  const list = [...mine.filter((k) => owned.has(k.id)), ...mine.filter((k) => !owned.has(k.id))];
  const art = (id: string, have: boolean) => {
    if (!spriteDef(id)) return <span className="cx-son-skinart" aria-hidden="true" />;
    // One scale for the probe's own drawing and every skin, of every probe (1.2, P1).
    const s = probeScale(72, 72);
    return <img className="cx-son-skinart" src={have ? spriteDataUrl(id, s) : spriteSilhouetteUrl(id, s)} alt="" draggable={false} />;
  };
  return (
    <Block title={pr.skins} icon="star">
      <ul className="cx-son-skins" aria-label={pr.skinsLabel(entry.title)}>
        <li className="cx-son-skin cx-son-have">
          {art(block.base, true)}
          <b>{pr.skinBase}</b>
          <small>{pr.skinBaseHint}</small>
        </li>
        {list.map((k) => {
          const have = owned.has(k.id);
          return (
            <li key={k.id} className={`cx-son-skin${have ? ' cx-son-have' : ''}`} data-rarity={k.rarity}>
              {art(k.id, have)}
              <b>{have ? k.name : pr.skinLocked}</b>
              <small>{have ? pr.skinYours : k.hint}</small>
              {have ? null : <Icon name="lock" className="ico cx-son-lock" />}
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

function How({ block }: { block: Extract<ArsenalBlock, { kind: 'how' }> }) {
  return (
    <Block title={pr.how} icon="compass">
      <div className="cx-son-how">
        {block.done === null ? null : (
          <p className={`cx-son-done${block.done ? ' cx-son-yes' : ''}`}>
            <Icon name={block.done ? 'check' : 'lock'} />
            <b>{block.done ? pr.yours : t.locked}</b>
            {block.level ? <small>{block.level}</small> : null}
          </p>
        )}
        {block.text ? <p className="cx-son-cond">{block.text}</p> : null}
        {block.step ? (
          <div className="cx-lockstep">
            <span className="cx-prog">
              <i style={{ width: `${Math.round((block.step.cur / Math.max(1, block.step.max)) * 100)}%` }} />
            </span>
            <small>{block.step.label}</small>
          </div>
        ) : null}
      </div>
    </Block>
  );
}

/** Draws one of the Arsenal's or the Sondas' blocks. */
export function ArsenalBlockView({ block, entry }: { block: ArsenalBlock; entry: CodexEntry }) {
  switch (block.kind) {
    case 'levels':
      return <Levels table={block.table} />;
    case 'steps':
      return <Steps steps={block.steps} />;
    case 'recipe':
      return <Recipe block={block} />;
    case 'variants':
      return (
        <Block title={a.variants} icon="probe">
          <p className="cx-note cx-ars-lead">{a.variantsLead}</p>
          <div className="cx-ars-variants">
            {block.tiles.map((v) => (
              <VariantCard key={v.to ?? v.name} v={v} />
            ))}
          </div>
        </Block>
      );
    case 'use':
      return entry.fight?.length ? (
        <Block title={a.use} icon="shield">
          <FightList tips={entry.fight} />
        </Block>
      ) : null;
    case 'quirk':
      return <Quirk block={block} />;
    case 'kit':
      return <Kit block={block} />;
    case 'skins':
      return <Skins block={block} entry={entry} />;
    case 'how':
      return <How block={block} />;
    default:
      return null;
  }
}
