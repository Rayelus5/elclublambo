import type { BiomeId } from '@galaxy/sim';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { artOf } from '../codex/ui/Hero';
import { copy } from '../copy/es';
import type { BiomeImages } from '../hangar/lobby-scene/art';
import { PerkinsPortrait } from '../perkins/Portrait';
import { Icon } from '../ui/Icon';
import { CHAPTERS, chapterById, GROUPS, hookOf, titleOf } from './chapters';
import { faunaOf } from './content/sectors';
import type { GuideLive } from './live';
import type { ChapterBody, ChapterDef, ChapterId, GuideSection } from './model';
import { CHAPTER_ART } from './paint/art';
import { paintGenericHero, paintLootHero, paintSectorsHero } from './paint/heroes';
import { type GuideHit, markMatch } from './search';
import { Block, CodexLinks, Details, Essentials, GuideArt, GuideCanvas, LiveFoot, PerkinsTip } from './ui';

// The Guide's views (beta 1.2, G1; approved demo «Guía»; Guía limpia, G1 and G4): its home («Empieza por aquí» until
// PERKINS's three starters are read, the chapters in three groups with a Solar mark while unread, «Lo nuevo»), the
// index beside a chapter, the search's results (each named by its chapter) and a chapter's page
// (the way back, the hero, the essentials, its open sections, the rest folded under «Detalles», PERKINS, the Códice
// links, the line that says the numbers are the game's, previous and next).

const t = copy.guide;

/** How a chapter page was reached: from the search, it goes back to the results. */
export interface FromState {
  from?: 'search';
  q?: string;
}

/** The address of a chapter (and one of its sections). */
export const chapterHref = (c: ChapterDef, section?: string) => `/guia/${c.slug}${section ? `/${section}` : ''}`;

/** The chapters around `id` (none past the ends). */
export function neighbours(id: ChapterId): { prev?: ChapterDef; next?: ChapterDef } {
  const i = CHAPTERS.findIndex((c) => c.id === id);
  return { prev: CHAPTERS[i - 1], next: CHAPTERS[i + 1] };
}

/** A chapter's name, with a small Solar square while it is unread (its name says so to screen readers). */
function Named({ id, read }: { id: ChapterId; read: boolean }) {
  return (
    <>
      <b>{titleOf(id)}</b>
      {read ? null : (
        <i className="gd-dot">
          <span className="sr-only">{t.unread}</span>
        </i>
      )}
    </>
  );
}

/** A chapter on the home: its small picture, its name and its hook. */
function ChapterRow({ c, read }: { c: ChapterDef; read: boolean }) {
  return (
    <Link className="gd-card" style={{ ['--tone' as string]: c.tone }} to={chapterHref(c)}>
      <GuideArt tone={c.tone} paint={CHAPTER_ART[c.id]!} small />
      <span className="gd-cardtxt">
        <span className="gd-cardname">
          <Named id={c.id} read={read} />
        </span>
        <small>{hookOf(c.id)}</small>
      </span>
    </Link>
  );
}

/** Where «Lo nuevo» leads: the sections the latest versions added. */
const NEWS: readonly { id: ChapterId; section: string; title: string }[] = [
  { id: 'loot', section: 'incursiones-largas', title: t.whatsNew.long },
  { id: 'sectors', section: 'nivel-de-cuenta', title: t.whatsNew.level },
  { id: 'upgrades', section: 'al-maximo', title: t.whatsNew.max },
];

export function Home({ read }: { read: readonly string[] }) {
  const fresh = t.starters.some((s) => !read.includes(s.id));
  return (
    <>
      {fresh ? (
        <section className="gd-start" aria-labelledby="gd-start-t">
          <div className="gd-hello">
            <PerkinsPortrait mood="happy" className="gd-pkface" />
            <div>
              <h2 id="gd-start-t">{t.starts}</h2>
              <p>{t.hello}</p>
            </div>
          </div>
          <div className="gd-starts">
            {t.starters.map((s) => {
              const c = chapterById(s.id as ChapterId);
              return (
                <Link key={s.id} className="gd-startcard" style={{ ['--tone' as string]: c.tone }} to={chapterHref(c)}>
                  <GuideArt tone={c.tone} paint={CHAPTER_ART[c.id]!} small />
                  <b>{s.title}</b>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
      <div className="gd-groups">
        {GROUPS.map((g) => (
          <section key={g.id} className="gd-group" aria-labelledby={`gd-g-${g.id}`}>
            <h2 id={`gd-g-${g.id}`}>{t.groups[g.id]}</h2>
            <div className="gd-grid">
              {g.chapters.map((id) => (
                <ChapterRow key={id} c={chapterById(id)} read={read.includes(id)} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <nav className="gd-news" aria-labelledby="gd-news-t">
        <b id="gd-news-t">{t.news}</b>
        {NEWS.map((n) => (
          <Link key={n.section} className="gd-chip" to={chapterHref(chapterById(n.id), n.section)}>
            {n.title}
          </Link>
        ))}
      </nav>
    </>
  );
}

export function Results({ q, hits }: { q: string; hits: GuideHit[] }) {
  const chapters = new Set(hits.map((h) => h.chapter.id)).size;
  return (
    <>
      <header className="gd-sechead">
        <h2>{t.results}</h2>
        <p>{t.hits(hits.length, chapters)}</p>
      </header>
      {hits.length ? (
        <div className="gd-rows">
          {hits.map((h, i) => {
            const [a, b, c] = markMatch(h.line, q);
            return (
              <Link key={i} className="gd-row" to={chapterHref(h.chapter, h.section)} state={{ from: 'search', q } satisfies FromState}>
                <GuideArt tone={h.chapter.tone} paint={CHAPTER_ART[h.chapter.id]!} small />
                <span className="gd-rowtxt">
                  <small>{titleOf(h.chapter.id)}</small>
                  <b>
                    {a}
                    {b ? <mark className="gd-mark">{b}</mark> : null}
                    {c}
                  </b>
                </span>
                <Icon name="next" />
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="gd-empty">{t.empty}</p>
      )}
    </>
  );
}

/** The chapters as a rail (from 1600 px) or a strip of tabs (below), in their groups, the current one marked. */
export function ChapterNav({ current, read }: { current: ChapterId; read: readonly string[] }) {
  const strip = useRef<HTMLDivElement>(null);
  // In the strip of tabs, the chapter you are on comes to the middle (the rail stacks them all, so it never moves).
  useEffect(() => {
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
  }, [current]);
  return (
    <nav className="lip panel gd-nav" aria-label={t.nav}>
      <div className="gd-navscroll" ref={strip}>
        {GROUPS.map((g) => (
          <div key={g.id} className="gd-navgroup" role="group" aria-labelledby={`gd-ng-${g.id}`}>
            <span className="gd-navgt" id={`gd-ng-${g.id}`}>
              {t.groups[g.id]}
            </span>
            {g.chapters.map((id) => {
              const c = chapterById(id);
              return (
                <Link key={id} className="gd-navrow" style={{ ['--tone' as string]: c.tone }} to={chapterHref(c)} aria-current={id === current ? 'page' : undefined}>
                  <Named id={id} read={read.includes(id)} />
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

const arts = new Map<BiomeId, BiomeImages>();

/** The lobby's art of every sector's biome, as it loads. */
function useBiomeArts(biomes: readonly BiomeId[]): ReadonlyMap<BiomeId, BiomeImages> {
  const [, bump] = useState(0);
  const key = biomes.join(',');
  useEffect(() => {
    let alive = true;
    for (const b of key.split(',') as BiomeId[]) {
      if (!b || arts.has(b)) continue;
      void artOf(b).then((img) => {
        arts.set(b, img);
        if (alive) bump((n) => n + 1);
      });
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return arts;
}

function Hero({ c, body, live, children }: { c: ChapterDef; body: ChapterBody; live: GuideLive; children: ReactNode }) {
  const art = useBiomeArts(body.hero === 'sectors' ? live.sectors.map((s) => s.def.biome) : []);
  return (
    <section className={`gd-hero gd-hero-${body.hero}`}>
      <GuideCanvas
        className="gd-herocv"
        unit={90}
        min={2}
        paint={(x, w, h, s, env) => {
          if (body.hero === 'loot') paintLootHero(x, w, h, s, env);
          else if (body.hero === 'sectors') paintSectorsHero(x, w, h, s, env, live.sectors, (sec) => faunaOf(live, sec), art);
          else paintGenericHero(x, w, h, s, env, c.tone, CHAPTER_ART[c.id]!, `hero-${c.id}`);
        }}
      />
      <div className="gd-hero-txt">{children}</div>
    </section>
  );
}

/** Whether a section shows open: as the player left it, else open by the chapter or by its address. */
export function isOpen(s: GuideSection, focus: string | undefined, toggled: Readonly<Record<string, boolean>>): boolean {
  return toggled[s.slug] ?? (s.show === 'open' || s.slug === focus);
}

/**
 * A chapter's page. `focus` is the section its address names: folded, it shows open. What the player opens or closes
 * by hand stays as they left it until the address changes (the page is keyed by it), and never changes the address.
 */
export function ChapterPage({ c, body, live, back, focus }: { c: ChapterDef; body: ChapterBody; live: GuideLive; back: { to: string; label: string }; focus?: string }) {
  const { prev, next } = neighbours(c.id);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const open = body.sections.filter((s) => s.show === 'open');
  const side = body.sections.filter((s) => s.show === 'side');
  const folded = body.sections.filter((s) => s.show === 'fold');
  const block = (s: GuideSection) => (
    <Block key={s.slug} title={s.title} id={`gd-${s.slug}`}>
      {s.render()}
    </Block>
  );
  const pager = (o: ChapterDef | undefined, dir: 'prev' | 'next') =>
    o ? (
      <Link className={`gd-pn gd-pn-${dir}`} to={chapterHref(o)}>
        {dir === 'prev' ? <Icon name="back" /> : null}
        <span>
          <small>{dir === 'prev' ? t.prev : t.next}</small>
          <b>{titleOf(o.id)}</b>
        </span>
        {dir === 'next' ? <Icon name="next" /> : null}
      </Link>
    ) : (
      <span />
    );
  return (
    <article className="gd-chapter" data-ch={c.id} style={{ ['--tone' as string]: c.tone }}>
      <div className="gd-crumbs">
        <Link className="lip pill gd-back" to={back.to}>
          <Icon name="back" />
          {back.label}
        </Link>
      </div>
      <Hero c={c} body={body} live={live}>
        <h2>{titleOf(c.id)}</h2>
        <p>{body.lead}</p>
      </Hero>
      {/* The chapter takes the panel's whole width: what to read on the left; beside it the example, PERKINS, the
          Códice and the foot line. */}
      <div className="gd-cols">
        <div className="gd-reading">
          <Essentials lines={body.essentials} />
          {open.map(block)}
          <Details sections={folded} open={(s) => isOpen(s, focus, toggled)} onToggle={(s) => setToggled((m) => ({ ...m, [s.slug]: !isOpen(s, focus, m) }))} />
        </div>
        <div className="gd-colside">
          {side.map(block)}
          <PerkinsTip text={body.tip} />
          {body.codex.length ? <CodexLinks links={body.codex} /> : null}
          <LiveFoot />
        </div>
      </div>
      <nav className="gd-pns" aria-label={t.pager}>
        {pager(prev, 'prev')}
        {pager(next, 'next')}
      </nav>
    </article>
  );
}
