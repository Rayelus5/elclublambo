import { type CSSProperties, Fragment, type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { copy } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import { currentChapter } from '../chapters';
import { type CodexEntry, inFilter } from '../model';
import { searchCodex } from '../search';
import { isNew, recentlyOpened, whenLabel } from '../seen';
import { Art } from './Art';
import { GalaxyHero, SceneHero } from './art-galaxias';
import { BlockView } from './blocks';
import { ElementGlyph } from './blocks-arsenal';
import { type CodexData, type SectionView, hrefOf, sectionOf, useCodex } from './context';
import { Hero } from './Hero';
import { Block, NewBadge, PerkinsQuote, Ring, Stats, Tag } from './parts';

// The Códice's views (1.1, C1; approved demo D0; DESIGN_SYSTEM §8 septvicies): the home (the season's chapter, every
// section's progress, what opened lately and what comes next), a section (its filter chips and its grid of cards), the
// search results (only what is open), an entry page (its hero, its sheet and its blocks) and the list of a section
// beside the page. Everything reads the records the shell built; nothing here knows a section by name.

const t = copy.codex;

/** Where a page came from, so its «Volver» says it: the results of a search, or (by default) its section. */
export interface FromState {
  from?: 'search';
  q?: string;
  focus?: string;
}

/** The cards of a grid move with the arrows by rows and columns, Home and End (approved demo D0). */
function gridKeys(ev: KeyboardEvent<HTMLElement>): void {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ev.key)) return;
  const card = (ev.target as HTMLElement).closest<HTMLElement>('.cx-card');
  if (!card) return;
  const cards = [...ev.currentTarget.querySelectorAll<HTMLElement>('.cx-card')];
  const i = cards.indexOf(card);
  const top0 = cards[0]!.offsetTop;
  const cols = Math.max(1, cards.filter((c) => c.offsetTop === top0).length);
  const j = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - cols, ArrowDown: i + cols, Home: 0, End: cards.length - 1 }[ev.key]!;
  ev.preventDefault();
  ev.stopPropagation();
  const next = cards[j];
  if (!next) return;
  next.focus({ preventScroll: true });
  next.scrollIntoView?.({ block: 'nearest' });
}

/** A locked card shakes: it says how it opens, it does not open. */
function shake(ev: MouseEvent<HTMLElement>): void {
  const el = ev.currentTarget;
  el.classList.remove('cx-nope');
  void el.offsetWidth;
  el.classList.add('cx-nope');
}

/** A record's card: open, its art and its name; locked, its silhouette and how it opens. */
export function Card({ e, showSection, state }: { e: CodexEntry; showSection?: boolean; state?: FromState }) {
  const d = useCodex();
  const sec = sectionOf(d, e);
  const open = d.isOpen(e);
  const body = (
    <>
      <Art art={e.art} locked={!open} scale={d.scale} tone={sec.def.tone} />
      <span className="cx-cardtxt">
        {showSection ? <i>{sec.name}</i> : null}
        <b>{open ? e.title : t.locked}</b>
        <small>{open ? e.sub : e.hint}</small>
      </span>
      {open ? <NewBadge e={e} /> : null}
    </>
  );
  return open ? (
    <Link className="cx-card" data-id={e.id} to={hrefOf(d, e)} state={state}>
      {body}
    </Link>
  ) : (
    <button type="button" className="cx-card cx-locked" data-id={e.id} aria-disabled="true" onClick={shake}>
      {body}
    </button>
  );
}

function Grid({ list, showSection, state }: { list: CodexEntry[]; showSection?: boolean; state?: FromState }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the cards inside move with the arrows.
    <ul className="cx-grid" onKeyDown={gridKeys}>
      {list.map((e) => (
        <li key={e.id}>
          <Card e={e} showSection={showSection} state={state} />
        </li>
      ))}
    </ul>
  );
}

/** «Lo próximo»: the locked records with the most progress towards opening. */
function nextUp(d: CodexData, limit = 5) {
  const out: { e: CodexEntry; cur: number; max: number; label: string }[] = [];
  for (const e of d.entries) {
    if (d.isOpen(e)) continue;
    const s = e.step?.(d.progress);
    if (s && s.max > 0) out.push({ e, ...s });
  }
  return out.sort((a, b) => b.cur / b.max - a.cur / a.max).slice(0, limit);
}

function Row({ e, side, children, to, state }: { e: CodexEntry; side: string; children?: ReactNode; to: string; state?: FromState }) {
  const d = useCodex();
  const sec = sectionOf(d, e);
  const open = d.isOpen(e);
  return (
    <Link className={`cx-row${open ? '' : ' cx-next'}`} to={to} state={state}>
      <Art art={e.art} locked={!open} scale={d.scale - 1} tone={sec.def.tone} className="cx-art-s" />
      <span className="cx-rowtxt">
        <small>{sec.name}</small>
        <b>{open ? e.title : e.hint}</b>
        {children}
      </span>
      <span className="cx-when">{side}</span>
    </Link>
  );
}

/** The home: the season's chapter, the sections, what opened lately and what comes next. */
export function Home() {
  const d = useCodex();
  const chapterDef = currentChapter(d.progress);
  const chapter = chapterDef ? d.byId.get(chapterDef.id) : undefined;
  const recent = recentlyOpened(d.marks).flatMap((r) => {
    const e = d.byId.get(r.id);
    return e && d.isOpen(e) ? [{ e, at: r.at }] : [];
  });
  const next = nextUp(d);
  const [now] = useState(() => Date.now());
  const chapterOpen = chapter ? d.isOpen(chapter) : false;
  return (
    <>
      {chapter && chapterDef ? (
        chapterOpen ? (
          <Hero art={chapter.art} kind="chapter">
            <div className="cx-tags">
              <Tag kind="ice">{t.tags.season(chapterDef.number)}</Tag>
              {isNew(d.marks, chapter.id) ? <Tag kind="new">{t.chapterNew}</Tag> : null}
            </div>
            <h2>{chapter.title}</h2>
            <p>{chapter.text.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.')}</p>
            <Link className="lip pill pill-solar cx-cta" to={hrefOf(d, chapter)}>
              {t.chapterRead}
              <Icon name="next" />
            </Link>
          </Hero>
        ) : (
          <section className="cx-hero cx-hero-chapter cx-hero-locked">
            <Art art={chapter.art} locked scale={d.scale + 1} tone="var(--color-ice)" className="cx-art-hero" />
            <div className="cx-hero-txt">
              <div className="cx-tags">
                <Tag kind="ice">{t.tags.season(chapterDef.number)}</Tag>
              </div>
              <h2>{t.chapterLocked}</h2>
              <p>{chapter.hint}</p>
            </div>
          </section>
        )
      ) : null}
      <Block title={t.yours} icon="book">
        <div className="cx-secgrid">
          {d.sections.map((s) => (
            <Link key={s.def.id} className="cx-sectile" to={`/codice/${s.def.slug}`} style={{ '--tone': s.def.tone } as CSSProperties}>
              <Ring k={s.open / Math.max(1, s.entries.length)} tone={s.def.tone} icon={s.def.icon} size="m" />
              <span className="cx-sectxt">
                <b>{s.name}</b>
                <small>
                  {t.of(s.open, s.entries.length)}
                  {s.fresh ? <em className="cx-newn">{t.newCount(s.fresh)}</em> : null}
                </small>
              </span>
            </Link>
          ))}
        </div>
      </Block>
      <div className="cx-duo">
        <Block title={t.recent} icon="star">
          {recent.length ? (
            <div className="cx-rows">
              {recent.map(({ e, at }) => (
                <Row key={e.id} e={e} side={whenLabel(at, now)} to={hrefOf(d, e)} />
              ))}
            </div>
          ) : (
            <p className="cx-note cx-emptyrow">{t.recentEmpty}</p>
          )}
        </Block>
        <Block title={t.next} icon="compass">
          {next.length ? (
            <div className="cx-rows">
              {next.map((n) => (
                <Row key={n.e.id} e={n.e} side={n.label} to={`/codice/${sectionOf(d, n.e).def.slug}`} state={{ focus: n.e.id }}>
                  <span className="cx-prog">
                    <i style={{ width: `${Math.round((n.cur / n.max) * 100)}%` }} />
                  </span>
                </Row>
              ))}
            </div>
          ) : (
            <p className="cx-note cx-emptyrow">{t.nextEmpty}</p>
          )}
        </Block>
      </div>
      <Link className="cx-row cx-guide" to="/guia">
        <span className="cx-guideico">
          <Icon name="book" />
        </span>
        <span className="cx-rowtxt">
          <b>{t.guide.title}</b>
          <small>{t.guide.text}</small>
        </span>
        <Icon name="next" />
      </Link>
    </>
  );
}

/** A section: its head, its filter chips and its cards. */
export function SectionPage({ sec }: { sec: SectionView }) {
  const d = useCodex();
  const location = useLocation();
  const [filter, setFilter] = useState('all');
  const ref = useRef<HTMLDivElement>(null);
  const filters = useMemo(() => (sec.def.filters?.(sec.entries, d.ctx) ?? []).filter((f) => f.id === 'all' || sec.entries.some((e) => inFilter(e, f.id))), [sec, d.ctx]);
  const list = sec.entries.filter((e) => inFilter(e, filter));
  const focus = (location.state as FromState | null)?.focus;
  useEffect(() => {
    if (!focus) return;
    const card = ref.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(focus)}"]`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView?.({ block: 'nearest' });
  }, [focus]);
  return (
    <div ref={ref} className="cx-section">
      <header className="cx-sechead" style={{ '--tone': sec.def.tone } as CSSProperties}>
        <Ring k={sec.open / Math.max(1, sec.entries.length)} tone={sec.def.tone} icon={sec.def.icon} size="l" />
        <div>
          <h2>{sec.name}</h2>
          <p>{sec.blurb}</p>
        </div>
        <span className="cx-secn">
          <b>{t.of(sec.open, sec.entries.length)}</b> {t.decoded}
        </span>
      </header>
      {filters.length > 1 ? (
        <div className="cx-chips" role="toolbar" aria-label={t.filter}>
          {filters.map((f) => (
            <Fragment key={f.id}>
              {f.split ? <span className="cx-ars-break" aria-hidden="true" /> : null}
              <button type="button" className="cx-chip" aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>
                {f.el ? <ElementGlyph el={f.el} decorative /> : null}
                {f.label}
                <i>{sec.entries.filter((e) => inFilter(e, f.id)).length}</i>
              </button>
            </Fragment>
          ))}
        </div>
      ) : null}
      <Grid list={list} />
    </div>
  );
}

/** The search's results: only open records. */
export function Results({ q }: { q: string }) {
  const d = useCodex();
  const hits = searchCodex(d.entries, d.progress, q);
  return (
    <div className="cx-section">
      <header className="cx-sechead" style={{ '--tone': 'var(--color-ice)' } as CSSProperties}>
        <span className="cx-ring cx-ring-l cx-ring-plain" aria-hidden="true">
          <Icon name="radar" />
        </span>
        <div>
          <h2>{t.results}</h2>
          <p>{t.resultsLead}</p>
        </div>
        <span className="cx-secn">
          <b>{t.resultsCount(hits.length)}</b>
        </span>
      </header>
      {hits.length ? <Grid list={hits} showSection state={{ from: 'search', q }} /> : <p className="cx-empty">{t.resultsEmpty}</p>}
    </div>
  );
}

/** The list of a section beside an entry page (three panes from 1600 px, two below). */
export function ListPane({ sec, current }: { sec: SectionView; current: CodexEntry }) {
  const d = useCodex();
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current.id]);
  return (
    <aside className="lip panel cx-list" aria-label={sec.name}>
      <h2>
        <Ring k={sec.open / Math.max(1, sec.entries.length)} tone={sec.def.tone} icon={sec.def.icon} />
        <span>{sec.name}</span>
        <small>{t.of(sec.open, sec.entries.length)}</small>
      </h2>
      <ul ref={ref}>
        {sec.entries.map((e) => {
          const open = d.isOpen(e);
          return (
            <li key={e.id}>
              {open ? (
                <Link className="cx-li" to={hrefOf(d, e)} aria-current={e.id === current.id ? 'page' : undefined}>
                  <Art art={e.art} locked={false} scale={1} tone={sec.def.tone} className="cx-art-xs" />
                  <span>{e.title}</span>
                  {isNew(d.marks, e.id) ? <i className="cx-dot" aria-label={t.isNew} /> : null}
                </Link>
              ) : (
                <div className={`cx-li cx-locked${e.id === current.id ? ' cx-here' : ''}`} aria-disabled="true">
                  <Art art={e.art} locked scale={1} tone={sec.def.tone} className="cx-art-xs" />
                  <span>{t.locked}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

const HERO_KIND = { cores: 'core', bestiary: 'beast', sectors: 'sector', arsenal: 'weapon', probes: 'probe', events: 'beast' } as const;

/** The hero of a record by its art: a galaxy's cards and an event's scene have their own (C3), the rest the sprite's. */
function OwnHero({ art, kind, scale, children }: { art: CodexEntry['art']; kind: Parameters<typeof Hero>[0]['kind']; scale: number; children: ReactNode }) {
  if (art.kind === 'galaxy')
    return (
      <GalaxyHero art={art} scale={scale}>
        {children}
      </GalaxyHero>
    );
  if (art.kind === 'scene') return <SceneHero art={art}>{children}</SceneHero>;
  return (
    <Hero art={art} kind={kind}>
      {children}
    </Hero>
  );
}

/** An entry page: where it sits, its hero, its sheet and its blocks; locked, how it opens and nothing else. */
export function EntryPage({ e }: { e: CodexEntry }) {
  const d = useCodex();
  const location = useLocation();
  const navigate = useNavigate();
  const sec = sectionOf(d, e);
  const from = (location.state as FromState | null) ?? {};
  const open = d.isOpen(e);
  const openList = sec.entries.filter((x) => d.isOpen(x));
  const i = openList.indexOf(e);
  const prev = i > 0 ? openList[i - 1] : undefined;
  const next = i >= 0 ? openList[i + 1] : undefined;
  const back = from.from === 'search' && from.q ? { to: `/codice?q=${encodeURIComponent(from.q)}`, label: t.backResults, state: undefined } : { to: `/codice/${sec.def.slug}`, label: t.backTo(sec.name), state: { focus: e.id } };
  const keys = (ev: KeyboardEvent<HTMLElement>) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    if ((ev.target as HTMLElement).closest('input, textarea, [role="tablist"]')) return;
    const to = ev.key === 'ArrowLeft' ? prev : next;
    if (!to) return;
    ev.preventDefault();
    navigate(hrefOf(d, to), { state: from });
  };
  const side = e.blocks.filter((b) => b.place === 'side');
  const layers = side.filter((b) => b.kind === 'layers');
  const kind = HERO_KIND[e.section as keyof typeof HERO_KIND] ?? (e.season ? 'chapter' : 'text');
  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the arrows step between records on the page.
    <article className="cx-entry" data-sec={e.section} onKeyDown={keys}>
      <div className="cx-crumbs">
        <Link className="lip pill small cx-back" to={back.to} state={back.state}>
          <Icon name="back" />
          {back.label}
        </Link>
        {i >= 0 ? (
          <span className="cx-pos">
            {sec.name} <b>{t.position(i + 1, openList.length)}</b>
          </span>
        ) : null}
        <Link className={`lip iconbtn small cx-step${prev ? '' : ' cx-disabled'}`} to={prev ? hrefOf(d, prev) : '#'} state={from} aria-label={t.prev} aria-disabled={!prev} tabIndex={prev ? 0 : -1} onClick={(ev) => !prev && ev.preventDefault()}>
          <Icon name="back" />
        </Link>
        <Link className={`lip iconbtn small cx-step${next ? '' : ' cx-disabled'}`} to={next ? hrefOf(d, next) : '#'} state={from} aria-label={t.nextEntry} aria-disabled={!next} tabIndex={next ? 0 : -1} onClick={(ev) => !next && ev.preventDefault()}>
          <Icon name="next" />
        </Link>
      </div>
      {open ? (
        <>
          <OwnHero art={e.art} kind={kind} scale={d.scale}>
            <div className="cx-tags">
              {e.tags.map((x, k) => (
                <Tag key={x} kind={k === 0 && (e.season || e.art.biome === 'ice') ? 'ice' : ''}>
                  {x}
                </Tag>
              ))}
              {isNew(d.marks, e.id) ? <Tag kind="new">{t.isNew}</Tag> : null}
            </div>
            <h2>{e.title}</h2>
            {e.blocks.some((b) => b.kind === 'reading') ? null : <p>{e.text}</p>}
          </OwnHero>
          <div className="cx-cols">
            <div className="cx-colmain">
              {e.radio ? <PerkinsQuote text={e.radio.text} by={e.radio.by} /> : null}
              {e.blocks
                .filter((b) => b.place === 'main')
                .map((b, k) => (
                  <BlockView key={`${b.kind}-${k}`} block={b} entry={e} />
                ))}
            </div>
            <div className="cx-colside">
              {e.sheet?.length || layers.length ? (
                <Block title={t.blocks.sheet} icon="list">
                  {e.sheet?.length ? <Stats rows={e.sheet} /> : null}
                  {layers.map((b, k) => (
                    <BlockView key={`layers-${k}`} block={b} entry={e} />
                  ))}
                </Block>
              ) : null}
              {side
                .filter((b) => b.kind !== 'layers')
                .map((b, k) => (
                  <BlockView key={`${b.kind}-${k}`} block={b} entry={e} />
                ))}
            </div>
          </div>
          {e.blocks
            .filter((b) => b.place === 'wide')
            .map((b, k) => (
              <BlockView key={`${b.kind}-${k}`} block={b} entry={e} />
            ))}
        </>
      ) : (
        <LockedPage e={e} />
      )}
    </article>
  );
}

/** A locked record's page (reached by its address): its silhouette, how it opens and how far you are. No numbers. */
function LockedPage({ e }: { e: CodexEntry }) {
  const d = useCodex();
  const sec = sectionOf(d, e);
  const step = e.step?.(d.progress) ?? null;
  return (
    <section className="cx-hero cx-hero-locked">
      <Art art={e.art} locked scale={d.scale + 1} tone={sec.def.tone} className="cx-art-hero" />
      <div className="cx-hero-txt">
        <div className="cx-tags">
          <Tag>{sec.name}</Tag>
        </div>
        <h2>{t.locked}</h2>
        <p>{t.lockedLead}</p>
        <p className="cx-kick">{e.hint}</p>
        {step ? (
          <div className="cx-lockstep">
            <span className="cx-prog">
              <i style={{ width: `${Math.round((step.cur / Math.max(1, step.max)) * 100)}%` }} />
            </span>
            <small>{step.label}</small>
          </div>
        ) : null}
      </div>
    </section>
  );
}
