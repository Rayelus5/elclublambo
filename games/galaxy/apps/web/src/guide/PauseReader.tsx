import { useEffect, useRef, useState } from 'react';
import { errorText } from '../auth/useMe';
import { copy } from '../copy/es';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { CHAPTERS, chapterById, chapterBySlug, sectionIs, titleOf } from './chapters';
import type { ChapterBody, ChapterId, GuideSection } from './model';
import { CHAPTER_ART } from './paint/art';
import { markPauseGuideSeen, type PauseFocus } from './pause';
import { markRead } from './read';
import { Block, Details, Essentials, GuideArt, PerkinsTip, ReaderNav } from './ui';
import { useGuideLive } from './useGuideLive';

// The Guide from the run's pause (beta 1.2, G2; Guía limpia, G3; approved demo «La Guía desde la pausa»): the reader
// opens in the pause's own overlay, so the run's route and its world stay as they are. It starts on the chapter that
// fits what the player has in front of them, with those sections open first and the rest folded under «Detalles», as
// on the chapter's page; the side index switches chapter in place, and so do the chapters' own Guide links (the focus
// then goes to the page). Esc and «Volver a la pausa» go back to the pause; «Continuar» resumes the run.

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

/** The sections a reader's page shows open, in order: the ones asked for (what is in front of the player, or a link's section) first, then the chapter's own. */
export function inFront(sections: readonly GuideSection[], asked: readonly string[]): GuideSection[] {
  const first = [...asked.flatMap((slug) => sections.filter((s) => sectionIs(s, slug))), ...sections.filter((s) => s.show !== 'fold')];
  return first.filter((s, i) => first.indexOf(s) === i);
}

/** One chapter in the reader: what is in front of the player, the art and its line, the essentials, the open sections, «Detalles» and PERKINS. */
function Page({ id, body, open, now }: { id: ChapterId; body: ChapterBody; open: readonly string[]; now: string | null }) {
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const c = chapterById(id);
  const first = inFront(body.sections, open);
  const rest = body.sections.filter((s) => !first.includes(s));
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
      <Essentials lines={body.essentials} />
      {first.map((s) => (
        <Block key={s.slug} title={s.title} id={`gd-${s.slug}`}>
          {s.render()}
        </Block>
      ))}
      <Details sections={rest} open={(s) => toggled[s.slug] ?? false} onToggle={(s) => setToggled((m) => ({ ...m, [s.slug]: !(m[s.slug] ?? false) }))} />
      <PerkinsTip text={body.tip} />
    </>
  );
}

/** The Guide inside the pause: `onBack` returns to the pause menu, `onResume` resumes the run. */
export function PauseReader({ focus, onBack, onResume }: { focus: PauseFocus; onBack: () => void; onResume: () => void }) {
  const { built, error, account } = useGuideLive();
  const [at, setAt] = useState<At>({ chapter: focus.chapter });
  const scroll = useRef<HTMLDivElement>(null);
  /** A link inside the page took the reader somewhere: the link is gone with its page, so the focus goes to the page. */
  const followed = useRef(false);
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
    if (followed.current) {
      followed.current = false;
      el.focus({ preventScroll: true });
    }
  }, [at, ready]);

  return (
    <Dialog title={copy.guide.title} hideTitle onClose={onBack} onEscape={onBack} className="gd-reader">
      <div className="gd-root gd-rwrap">
        <header className="gd-rhead">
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
            {CHAPTERS.map((c) => (
              <button key={c.id} type="button" className="gd-rrowb" aria-current={c.id === at.chapter ? 'true' : undefined} onClick={() => setAt({ chapter: c.id })}>
                <span>{titleOf(c.id)}</span>
                {c.id === focus.chapter ? <i>{t.here}</i> : null}
              </button>
            ))}
          </nav>
          <div className="gd-rscroll" ref={scroll} tabIndex={-1} data-autofocus>
            <ReaderNav.Provider
              value={(href) => {
                followed.current = true;
                setAt(placeOf(href, focus.chapter));
              }}
            >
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
