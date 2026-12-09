import type { BiomeId } from '@galaxy/sim';
import { type MouseEvent, type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { artOf } from '../codex/ui/Hero';
import { copy } from '../copy/es';
import type { BiomeImages } from '../hangar/lobby-scene/art';
import { PerkinsPortrait } from '../perkins/Portrait';
import { Icon } from '../ui/Icon';
import { CHAPTERS, chapterNumber, GUIDE_VERSION, hookOf, titleOf } from './chapters';
import { faunaOf } from './content/sectors';
import { coinKeep, type GuideLive, num, pct } from './live';
import type { ChapterBody, ChapterDef, ChapterId, GuideSection, SectionPlace } from './model';
import { CHAPTER_ART } from './paint/art';
import { paintGenericHero, paintLootHero, paintSectorsHero } from './paint/heroes';
import { type GuideHit, markMatch } from './search';
import { GuideText } from './text';
import { Block, CodexLinks, Essentials, GuideArt, GuideCanvas, LiveNote, PerkinsTip, Tag } from './ui';

// The Guide's views (beta 1.2, G1; approved demo «Guía»): its home (PERKINS's three starters, every chapter as a card
// with its picture and read mark, the version's news), the search's results and a chapter's page (crumbs, hero, the
// essentials, the sections in columns, PERKINS, the Códice links, previous and next).

const t = copy.guide;

/** How a chapter page was reached: from the search, it goes back to the results. */
export interface FromState {
  from?: 'search';
  q?: string;
}

/** The address of a chapter (and one of its sections). */
export const chapterHref = (c: ChapterDef, section?: string) => `/guia/${c.slug}${section ? `/${section}` : ''}`;

/** The chapters around `id` that open (none past the ends). */
export function neighbours(id: ChapterId): { prev?: ChapterDef; next?: ChapterDef } {
  const ready = CHAPTERS.filter((c) => c.build);
  const i = ready.findIndex((c) => c.id === id);
  return { prev: ready[i - 1], next: ready[i + 1] };
}

/** A chapter that has not opened yet: a shake and nothing else. */
function nope(ev: MouseEvent<HTMLElement>) {
  ev.preventDefault();
  const el = ev.currentTarget;
  el.classList.remove('gd-nope');
  void el.offsetWidth;
  el.classList.add('gd-nope');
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
      {c.since && c.build ? <span className="gd-new">{t.newIn(c.since)}</span> : null}
      {c.build ? null : <span className="gd-soon">{t.soon}</span>}
    </>
  );
  const style = { ['--tone' as string]: c.tone };
  if (!c.build)
    return (
      <button type="button" className="gd-card gd-locked" style={style} aria-disabled="true" title={t.soonNote} onClick={nope}>
        {inner}
      </button>
    );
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
            <ChapterCard key={c.id} c={c} read={!!c.build && read.includes(c.id)} />
          ))}
        </div>
      </Block>
      <Block title={t.news(GUIDE_VERSION)} icon="star" id="gd-news" isNew version={GUIDE_VERSION} className="gd-newsblock">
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
          <button type="button" className="gd-newcard gd-locked" aria-disabled="true" title={t.soonNote} onClick={nope}>
            <GuideArt tone="#ff6b7a" paint={CHAPTER_ART['layers']!} small />
            <span>
              <b>{t.whatsNew.pause.title}</b>
              <small>{t.whatsNew.pause.text}</small>
            </span>
            <span className="gd-soonpill">{t.soon}</span>
          </button>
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
          <p>{t.resultsFor(q, CHAPTERS.filter((c) => c.build).length)}</p>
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
          const done = !!c.build && read.includes(c.id);
          const inner = (
            <>
              <span className={`gd-navn${done ? ' gd-done' : ''}`}>{done ? <Icon name="check" label={t.read} /> : n}</span>
              <b>{titleOf(c.id)}</b>
              {c.since && c.build ? <span className="gd-dot" role="img" aria-label={t.newDot} /> : null}
              {c.build ? null : <small>{t.soon}</small>}
            </>
          );
          const style = { ['--tone' as string]: c.tone };
          return c.build ? (
            <Link key={c.id} className="gd-navrow" style={style} to={chapterHref(c)} aria-current={c.id === current ? 'page' : undefined}>
              {inner}
            </Link>
          ) : (
            <span key={c.id} className="gd-navrow gd-locked" style={style} aria-disabled="true" title={t.soonNote}>
              {inner}
            </span>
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

function Section({ s }: { s: GuideSection }) {
  return (
    <Block title={s.title} icon={s.icon} id={`gd-${s.slug}`} isNew={s.isNew} version={GUIDE_VERSION} className={s.isNew ? 'gd-newblock' : ''}>
      {s.render()}
    </Block>
  );
}

export function ChapterPage({ c, body, live, back }: { c: ChapterDef; body: ChapterBody; live: GuideLive; back: { to: string; label: string } }) {
  const n = chapterNumber(c.id);
  const { prev, next } = neighbours(c.id);
  const at = (p: SectionPlace) => body.sections.filter((s) => s.place === p).map((s) => <Section key={s.slug} s={s} />);
  const pager = (o: ChapterDef | undefined, dir: 'prev' | 'next') =>
    o ? (
      <Link className={`gd-pn gd-pn-${dir}`} to={chapterHref(o)}>
        {dir === 'prev' ? <Icon name="back" /> : null}
        <GuideArt tone={o.tone} paint={CHAPTER_ART[o.id]!} small />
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
    <article className="gd-chapter" data-ch={c.id}>
      <div className="gd-crumbs">
        <Link className="lip pill gd-back" to={back.to}>
          <Icon name="back" />
          {back.label}
        </Link>
        <span className="gd-pos">
          {t.posLabel} <b>{t.pos(n, CHAPTERS.length)}</b>
        </span>
        {prev ? (
          <Link className="lip pill icon-only gd-stepb" to={chapterHref(prev)} aria-label={t.prevLabel} title={titleOf(prev.id)}>
            <Icon name="back" />
          </Link>
        ) : (
          <span className="lip pill icon-only gd-stepb gd-off" aria-hidden="true">
            <Icon name="back" />
          </span>
        )}
        {next ? (
          <Link className="lip pill icon-only gd-stepb" to={chapterHref(next)} aria-label={t.nextLabel} title={titleOf(next.id)}>
            <Icon name="next" />
          </Link>
        ) : (
          <span className="lip pill icon-only gd-stepb gd-off" aria-hidden="true">
            <Icon name="next" />
          </span>
        )}
      </div>
      <Hero c={c} body={body} live={live}>
        <div className="gd-tags">
          <Tag>{t.chapterN(n)}</Tag>
          {c.since ? <Tag isNew>{t.newIn(c.since)}</Tag> : null}
        </div>
        <h2>{titleOf(c.id)}</h2>
        <p>{body.lead}</p>
        {body.cta ? (
          <Link className="lip pill pill-solar gd-cta" to={chapterHref(c, body.cta)}>
            {t.seeNew}
            <Icon name="next" />
          </Link>
        ) : null}
      </Hero>
      <Essentials lines={body.essentials} version={GUIDE_VERSION} />
      <LiveNote />
      {at('top')}
      <div className="gd-cols">
        <div className="gd-colmain">{at('main')}</div>
        <div className="gd-colside">
          {at('side')}
          <PerkinsTip text={body.tip} />
          {at('aside')}
          {body.codex.length ? (
            <Block title={t.codex} icon="book">
              <CodexLinks links={body.codex} />
            </Block>
          ) : null}
        </div>
      </div>
      {at('bottom')}
      <nav className="gd-pns" aria-label={t.pager}>
        {pager(prev, 'prev')}
        {pager(next, 'next')}
      </nav>
    </article>
  );
}
