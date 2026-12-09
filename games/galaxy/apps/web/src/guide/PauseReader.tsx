import { useEffect, useRef, useState } from 'react';
import { errorText } from '../auth/useMe';
import { copy } from '../copy/es';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { CHAPTERS, chapterById, chapterBySlug, GUIDE_VERSION, titleOf } from './chapters';
import type { ChapterBody, ChapterId, GuideSection } from './model';
import { CHAPTER_ART } from './paint/art';
import { markPauseGuideSeen, type PauseFocus } from './pause';
import { markRead } from './read';
import { GuideText, isNewLine } from './text';
import { Block, GuideArt, PerkinsTip, ReaderNav, Tag } from './ui';
import { useGuideLive } from './useGuideLive';

// The Guide from the run's pause (beta 1.2, G2; approved demo «Guía», «La Guía desde la pausa»): the reader opens in the
// pause's own overlay, so the run's route and its world stay as they are. It starts on the chapter that fits what the
// player has in front of them, with those sections open; the side index switches chapter in place, and so do the
// chapters' own Guide links. Esc and «Volver a la pausa» go back to the pause; «Continuar» resumes the run.

const t = copy.guide.reader;

/** Where the reader is: a chapter, and the section a link asked for. */
interface At {
  chapter: ChapterId;
  section?: string;
}

/** A Guide address (/guia/<capítulo>/<sección>) as a place in the reader; the Guide's home is the chapter in focus. */
function placeOf(href: string, focus: ChapterId): At {
  const [, , slug, section] = href.split('/');
  const c = chapterBySlug(slug);
  return c ? { chapter: c.id, section } : { chapter: focus };
}

function Section({ s }: { s: GuideSection }) {
  return (
    <Block title={s.title} icon={s.icon} id={`gd-${s.slug}`} isNew={s.isNew} version={GUIDE_VERSION} className={s.isNew ? 'gd-newblock' : ''}>
      {s.render()}
    </Block>
  );
}

/** One chapter in the reader: what is in front of the player, the art and its line, the essentials, the open sections, PERKINS and the rest. */
function Page({ id, body, open, now }: { id: ChapterId; body: ChapterBody; open: readonly string[]; now: string | null }) {
  const [more, setMore] = useState<readonly string[]>([]);
  const c = chapterById(id);
  const first = open.flatMap((slug) => body.sections.filter((s) => s.slug === slug));
  const rest = body.sections.filter((s) => !open.includes(s.slug));
  return (
    <>
      {now ? (
        <p className="gd-rnow">
          <Icon name="target" />
          <span>
            {t.now}: <b>{now}</b>
          </span>
        </p>
      ) : null}
      <div className="gd-rart">
        <GuideArt tone={c.tone} paint={CHAPTER_ART[id]!} small />
        <p>{body.lead}</p>
      </div>
      <ol className="gd-rlistess">
        {body.essentials.map((line, i) => (
          <li key={i}>
            <em>{i + 1}</em>
            <p>
              <GuideText text={line} />
            </p>
            {isNewLine(line) ? <Tag isNew>{copy.guide.newIn(GUIDE_VERSION)}</Tag> : null}
          </li>
        ))}
      </ol>
      {first.map((s) => (
        <Section key={s.slug} s={s} />
      ))}
      <PerkinsTip text={body.tip} />
      {rest.length ? (
        <section className="gd-rmore" aria-labelledby="gd-rmore-t">
          <b id="gd-rmore-t">{t.more}</b>
          <ul>
            {rest.map((s) => {
              const on = more.includes(s.slug);
              return (
                <li key={s.slug}>
                  <button type="button" className="gd-rmoreb" aria-expanded={on} onClick={() => setMore((m) => (on ? m.filter((x) => x !== s.slug) : [...m, s.slug]))}>
                    <Icon name={s.icon} />
                    <span>{s.title}</span>
                    <Icon name={on ? 'up' : 'down'} />
                  </button>
                  {on ? <Section s={s} /> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** The Guide inside the pause: `onBack` returns to the pause menu, `onResume` resumes the run. */
export function PauseReader({ focus, onBack, onResume }: { focus: PauseFocus; onBack: () => void; onResume: () => void }) {
  const { built, error, account } = useGuideLive();
  const [at, setAt] = useState<At>({ chapter: focus.chapter });
  const scroll = useRef<HTMLDivElement>(null);
  const atFocus = at.chapter === focus.chapter;
  const open = at.section ? [at.section] : atFocus ? focus.sections : [];
  const body = built?.get(at.chapter);

  useEffect(() => markPauseGuideSeen(), []);
  useEffect(() => markRead(at.chapter, account), [at.chapter, account]);
  const ready = !!body;
  // A new place (or the page arriving): back to the top, or straight to the section a link asked for. Live data read
  // again in the background (the multipliers, every minute) leaves the scroll where it is.
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const target = at.section ? el.querySelector<HTMLElement>(`#gd-${CSS.escape(at.section)}`) : null;
    el.scrollTop = target ? target.offsetTop - el.offsetTop - 12 : 0;
  }, [at, ready]);

  return (
    <Dialog title={copy.guide.title} hideTitle onClose={onBack} onEscape={onBack} className="gd-reader">
      <div className="gd-root gd-rwrap">
        <header className="gd-rhead">
          <span className="gd-rbadge">
            <Icon name="book" />
            {t.open}
          </span>
          <h3>{titleOf(at.chapter)}</h3>
          <span className="gd-rpaused">
            <Icon name="pause" />
            {t.paused}
          </span>
          <button type="button" className="lip pill icon-only gd-rclose" onClick={onBack} aria-label={t.close} title={t.close}>
            <Icon name="close" />
          </button>
        </header>
        <div className="gd-rbody">
          <nav className="gd-rlist" aria-label={copy.guide.nav}>
            {CHAPTERS.map((c, i) => (
              <button key={c.id} type="button" className="gd-rrowb" aria-current={c.id === at.chapter ? 'true' : undefined} onClick={() => setAt({ chapter: c.id })}>
                <em>{i + 1}</em>
                <span>{titleOf(c.id)}</span>
                {c.id === focus.chapter ? <i>{t.here}</i> : null}
              </button>
            ))}
          </nav>
          <div className="gd-rscroll" ref={scroll} tabIndex={-1} data-autofocus>
            <ReaderNav.Provider value={(href) => setAt(placeOf(href, focus.chapter))}>
              {body ? (
                <Page key={`${at.chapter}/${at.section ?? ''}`} id={at.chapter} body={body} open={open} now={atFocus ? focus.now : null} />
              ) : error ? (
                <p className="field-error" role="alert">
                  {errorText(error, copy.errors)}
                </p>
              ) : (
                <p className="gd-loading">{copy.guide.loading}</p>
              )}
            </ReaderNav.Provider>
          </div>
        </div>
        <footer className="gd-rfoot">
          <button type="button" className="lip pill" onClick={onBack}>
            <Icon name="back" />
            <span>{t.back}</span>
          </button>
          <span className="gd-rhint">
            <kbd>Esc</kbd> {t.hint}
          </span>
          <button type="button" className="lip pill pill-solar" onClick={onResume}>
            {copy.arena.resume}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
