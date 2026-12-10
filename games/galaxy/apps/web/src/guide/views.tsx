import type { BiomeId } from '@galaxy/sim';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { artOf } from '../codex/ui/Hero';
import { copy } from '../copy/es';
import type { BiomeImages } from '../hangar/lobby-scene/art';
import { PerkinsPortrait } from '../perkins/Portrait';
import { Icon } from '../ui/Icon';
import { CHAPTERS, chapterNumber, GUIDE_VERSION, hookOf, titleOf } from './chapters';
import { faunaOf } from './content/sectors';
import { coinKeep, type GuideLive, num, pct } from './live';
import type { ChapterBody, ChapterDef, ChapterId, GuideSection } from './model';
import { CHAPTER_ART } from './paint/art';
import { paintGenericHero, paintLootHero, paintSectorsHero } from './paint/heroes';
import { type GuideHit, markMatch } from './search';
import { GuideText } from './text';
import { Block, CodexLinks, Essentials, Fold, GuideArt, GuideCanvas, LiveFoot, PerkinsTip } from './ui';

// The Guide's views (beta 1.2, G1; approved demo «Guía»; Guía limpia, G1): its home (PERKINS's three starters, every
// chapter as a card with its picture and read mark, the version's news), the search's results and a chapter's page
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

function ChapterCard({ c, read }: { c: ChapterDef; read: boolean }) {
  const n = chapterNumber(c.id);
  const inner = (
    <>
      <GuideArt tone={c.tone} paint={CHAPTER_ART[c.id]!} />
      <span className="gd-cardtxt">
        <i>{t.chapterN(n)}</i>
        <b>{titleOf(c.id)}</b>
        <small>{hookOf(c.id)}</small>
      </span>
      {read ? (
        <span className="gd-read" role="img" aria-label={t.read}>
          <Icon name="check" />
        </span>
      ) : null}
    </>
  );
  const style = { ['--tone' as string]: c.tone };
  return (
    <Link className="gd-card" style={style} to={chapterHref(c)}>
      {inner}
    </Link>
  );
}

export function Home({ live, read }: { live: GuideLive; read: readonly string[] }) {
  const steps = live.content.lootDecay.coins;
  const a = live.content.accountScaling;
  const news = [
    { id: 'loot' as ChapterId, section: 'incursiones-largas', art: 'loot', title: t.whatsNew.long.title, text: t.whatsNew.long.text(steps.map((s) => ({ minute: num(s.minute), keep: pct(coinKeep(live.content, s.minute)) }))) },
    { id: 'sectors' as ChapterId, section: 'nivel-de-cuenta', art: 'sectors', title: t.whatsNew.level.title, text: t.whatsNew.level.text(num(a.from), pct(a.hpPerLevel * a.fauna)) },
    { id: 'run' as ChapterId, section: 'la-pausa', art: 'layers', title: t.whatsNew.pause.title, text: t.whatsNew.pause.text },
  ];
  return (
    <>
      <section className="gd-start" aria-label={t.starts}>
        <figure className="gd-hello">
          <PerkinsPortrait mood="happy" className="gd-pkface gd-big" />
          <figcaption>
            <small>{copy.perkins.name}</small>
            <span>{t.hello}</span>
          </figcaption>
        </figure>
        <div className="gd-starts">
          {t.starters.map((s, i) => {
            const c = CHAPTERS.find((x) => x.id === s.id)!;
            return (
              <Link key={s.id} className="gd-startcard" to={chapterHref(c)}>
                <GuideArt tone={c.tone} paint={CHAPTER_ART[c.id]!} scale={2} />
                <span className="gd-starttxt">
                  <span className="gd-stepn">{i + 1}</span>
                  <b>{s.title}</b>
                  <small>{s.text}</small>
                  <i>
                    {read.includes(c.id) ? (
                      <>
                        <Icon name="check" />
                        {t.read}
                      </>
                    ) : (
                      t.chapterN(chapterNumber(c.id))
                    )}
                  </i>
                </span>
              </Link>
            );
          })}
        </div>
      </section>
      <Block title={t.all} icon="book" id="gd-all">
        <div className="gd-grid">
          {CHAPTERS.map((c) => (
            <ChapterCard key={c.id} c={c} read={read.includes(c.id)} />
          ))}
        </div>
      </Block>
      <Block title={t.news(GUIDE_VERSION)} icon="star" id="gd-news" className="gd-newsblock">
        <div className="gd-news">
          {news.map((n) => {
            const c = CHAPTERS.find((x) => x.id === n.id)!;
            return (
              <Link key={n.title} className="gd-newcard" to={chapterHref(c, n.section)}>
                <GuideArt tone={c.tone} paint={CHAPTER_ART[n.art]!} small />
                <span>
                  <b>{n.title}</b>
                  <small>
                    <GuideText text={n.text} />
                  </small>
                </span>
                <Icon name="next" />
              </Link>
            );
          })}
        </div>
      </Block>
    </>
  );
}

export function Results({ q, hits }: { q: string; hits: GuideHit[] }) {
  const chapters = new Set(hits.map((h) => h.chapter.id)).size;
  return (
    <>
      <header className="gd-sechead">
        <span className="gd-ring gd-ring-l gd-ring-plain">
          <Icon name="search" />
        </span>
        <div>
          <h2>{t.results}</h2>
          <p>{t.resultsFor(q, CHAPTERS.length)}</p>
        </div>
        <span className="gd-secn">
          <b>{hits.length}</b> {t.hits(hits.length)} {t.hitsIn} <b>{chapters}</b> {t.inChapters(chapters)}
        </span>
      </header>
      {hits.length ? (
        <div className="gd-rows">
          {hits.map((h, i) => {
            const [a, b, c] = markMatch(h.line, q);
            return (
              <Link key={i} className="gd-row" to={chapterHref(h.chapter, h.section)} state={{ from: 'search', q } satisfies FromState}>
                <GuideArt tone={h.chapter.tone} paint={CHAPTER_ART[h.chapter.id]!} small />
                <span className="gd-rowtxt">
                  <small>{t.resultOf(chapterNumber(h.chapter.id), titleOf(h.chapter.id))}</small>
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

/** The chapters as a rail (from 1600 px) or a strip of tabs (below), the current one marked. */
export function ChapterNav({ current, read }: { current: ChapterId; read: readonly string[] }) {
  return (
    <nav className="lip panel gd-nav" aria-label={t.nav}>
      <div className="gd-navscroll">
        <Link className="gd-navrow gd-navhome" to="/guia">
          <span className="gd-navico">
            <Icon name="book" />
          </span>
          <b>{t.home}</b>
        </Link>
        {CHAPTERS.map((c) => {
          const n = chapterNumber(c.id);
          const done = read.includes(c.id);
          const inner = (
            <>
              <span className={`gd-navn${done ? ' gd-done' : ''}`}>{done ? <Icon name="check" label={t.read} /> : n}</span>
              <b>{titleOf(c.id)}</b>
            </>
          );
          return (
            <Link key={c.id} className="gd-navrow" style={{ ['--tone' as string]: c.tone }} to={chapterHref(c)} aria-current={c.id === current ? 'page' : undefined}>
              {inner}
            </Link>
          );
        })}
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
      <div className={`gd-cols${side.length ? '' : ' gd-solo'}`}>
        <div className="gd-reading">
          <Essentials lines={body.essentials} />
          {open.map(block)}
          {folded.length ? (
            <section className="gd-details" aria-labelledby="gd-details-t">
              <h3 className="gd-detailst" id="gd-details-t">
                {t.details}
              </h3>
              {folded.map((s) => (
                <Fold
                  key={s.slug}
                  id={`gd-${s.slug}`}
                  title={s.title}
                  open={isOpen(s, focus, toggled)}
                  onToggle={() => setToggled((m) => ({ ...m, [s.slug]: !isOpen(s, focus, m) }))}
                >
                  {s.render()}
                </Fold>
              ))}
            </section>
          ) : null}
          <PerkinsTip text={body.tip} />
          {body.codex.length ? <CodexLinks links={body.codex} /> : null}
          <LiveFoot />
        </div>
        {side.length ? <div className="gd-colside">{side.map(block)}</div> : null}
      </div>
      <nav className="gd-pns" aria-label={t.pager}>
        {pager(prev, 'prev')}
        {pager(next, 'next')}
      </nav>
    </article>
  );
}
