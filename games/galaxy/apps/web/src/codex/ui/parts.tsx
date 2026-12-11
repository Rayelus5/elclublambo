import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { copy } from '../../copy/es';
import { PerkinsPortrait } from '../../perkins/Portrait';
import { Icon, type IconName } from '../../ui/Icon';
import type { CodexEntry, SheetRow, WhereRow } from '../model';
import { isNew } from '../seen';
import { Art } from './Art';
import { hrefOf, sectionOf, useCodex } from './context';

// The Códice's small pieces (1.1, C1; approved demo D0): progress rings, tags, blocks with their title, the technical
// sheet, PERKINS's quote, the fight tips, the «where» rows and the related tiles. Values are already formatted by the
// section builders; nothing here computes a number of the game.

const t = copy.codex;

/** A progress ring in the section's tone with its icon (a check when complete). */
export function Ring({ k, tone, icon, size = '' }: { k: number; tone: string; icon: IconName; size?: '' | 'm' | 'l' }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(k) ? k : 0));
  return (
    <span className={`cx-ring${size ? ` cx-ring-${size}` : ''}`} style={{ '--tone': tone } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="16.5" className="cx-ring-bg" />
        <circle cx="20" cy="20" r="16.5" className="cx-ring-fg" pathLength={100} strokeDasharray={`${(v * 100).toFixed(1)} 100`} transform="rotate(-90 20 20)" />
      </svg>
      <Icon name={v >= 1 ? 'check' : icon} />
    </span>
  );
}

export function Tag({ children, kind = '' }: { children: ReactNode; kind?: '' | 'ice' | 'new' }) {
  return <span className={`cx-tag${kind ? ` cx-is${kind}` : ''}`}>{children}</span>;
}

/** A block of a page with its title. */
export function Block({ title, icon, children, className = '' }: { title: string; icon: IconName; children: ReactNode; className?: string }) {
  return (
    <section className={`cx-block ${className}`}>
      <h3>
        <Icon name={icon} />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The technical sheet: one tile per value (a long text takes the whole row). */
export function Stats({ rows }: { rows: readonly SheetRow[] }) {
  return (
    <dl className="cx-stats">
      {rows.map(([k, v], i) => (
        // Two figures can share a label (a charge's speed and its dash's): the row's place keeps them apart.
        <div key={`${i}-${k}`} className={`cx-stat${v.length > 10 || (v.length > 5 && /[a-záéíóúñ]{3,}/i.test(v)) ? ' cx-long' : ''}`}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Key and value rows (growth, the Archivo's notes). */
export function Pairs({ rows }: { rows: readonly SheetRow[] }) {
  return (
    <dl className="cx-pairs">
      {rows.map(([k, v], i) => (
        <div key={`${i}-${k}`} className="cx-kv">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** PERKINS's line about the record, with his face. */
export function PerkinsQuote({ text, by }: { text: string; by: 'radio' | 'station' }) {
  return (
    <figure className="lip cx-pk">
      <PerkinsPortrait className="cx-pkface" />
      <blockquote>«{text}»</blockquote>
      <figcaption>{t.perkins[by]}</figcaption>
    </figure>
  );
}

export function FightList({ tips }: { tips: readonly string[] }) {
  return (
    <ul className="cx-fight">
      {tips.map((f, i) => (
        <li key={`${i}-${f}`}>
          <Icon name="check" />
          <span>{f}</span>
        </li>
      ))}
    </ul>
  );
}

/** A row's names: the open (or already public) ones by name, the rest only counted. */
function namesOf(names: NonNullable<WhereRow['names']>, isOpen: (id: string) => boolean): string {
  const shown = names.filter((n) => n.known || isOpen(n.id)).map((n) => n.name);
  const locked = names.length - shown.length;
  return locked ? copy.codex.whereLocked(shown, locked) : shown.join(', ');
}

/** «Dónde aparece» and «Qué hay»: each row leads to its record when it has one (and it is open). */
export function WhereList({ rows }: { rows: readonly WhereRow[] }) {
  const d = useCodex();
  return (
    <ul className="cx-where">
      {rows.map((r, i) => {
        const to = r.to ? d.byId.get(r.to) : undefined;
        const key = `${i}-${r.place}`;
        const detail = r.names ? namesOf(r.names, (id) => !!d.byId.get(id) && d.isOpen(d.byId.get(id)!)) : r.detail;
        if (to && d.isOpen(to))
          return (
            <li key={key}>
              <Link className="cx-link" to={hrefOf(d, to)}>
                <b>{r.place}</b>
                <span>{detail}</span>
                <Icon name="next" />
              </Link>
            </li>
          );
        return (
          <li key={key}>
            <div className="cx-link cx-static">
              <b>{r.place}</b>
              <span>{detail}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A record as a small tile (related records, results): locked, its silhouette and «Sin descifrar». `showSection` false
 * leaves out its section's name, for a tile inside its own section's page (beta 1.2, M2: it said «Núcleos» on a Núcleo).
 */
export function Mini({ e, showSection = true }: { e: CodexEntry; showSection?: boolean }) {
  const d = useCodex();
  const sec = sectionOf(d, e);
  const open = d.isOpen(e);
  const body = (
    <>
      <Art art={e.art} locked={!open} scale={d.scale - 1} tone={sec.def.tone} className="cx-art-s" />
      <span>
        {showSection ? <small>{sec.name}</small> : null}
        <b>{open ? e.title : t.locked}</b>
      </span>
    </>
  );
  return open ? (
    <Link className="cx-mini" to={hrefOf(d, e)}>
      {body}
    </Link>
  ) : (
    <div className="cx-mini cx-locked" aria-disabled="true">
      {body}
    </div>
  );
}

/** «Relacionado»: the records the page leads to; those of the page's own section (`section`) without its name. */
export function Related({ ids, section }: { ids: readonly string[] | undefined; section?: string }) {
  const d = useCodex();
  const list = (ids ?? []).flatMap((id) => d.byId.get(id) ?? []);
  if (list.length === 0) return null;
  return (
    <Block title={t.blocks.related} icon="list">
      <div className="cx-rel">
        {list.map((e) => (
          <Mini key={e.id} e={e} showSection={e.section !== section} />
        ))}
      </div>
    </Block>
  );
}

/** A record's «Nuevo» badge, while it was opened since the first visit and not read yet. */
export function NewBadge({ e }: { e: CodexEntry }) {
  const d = useCodex();
  return isNew(d.marks, e.id) ? <span className="cx-new">{t.isNew}</span> : null;
}
