import type { MeResponse } from '@galaxy/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useBoosts } from '../api/boosts';
import { useLiveContentState } from '../api/content';
import { useGacha } from '../api/economy';
import { useGuideFacts } from '../api/guide';
import { useHangar } from '../api/runs';
import { ME_KEY, errorText } from '../auth/useMe';
import { copy } from '../copy/es';
import { BackLink } from '../ui/BackLink';
import { Icon } from '../ui/Icon';
import { CHAPTERS, chapterBySlug, readyChapters, titleOf } from './chapters';
import { type GuideLive, guideSectors } from './live';
import type { ChapterBody, ChapterId } from './model';
import { markRead, useRead } from './read';
import { searchGuide } from './search';
import { ChapterNav, ChapterPage, chapterHref, type FromState, Home, neighbours, Results } from './views';

// The Guide (beta 1.2, G1; DESIGN_SYSTEM §8 octovicies; approved demo «Guía»): /guia is its home, /guia/<capítulo> a
// chapter and /guia/<capítulo>/<sección> a chapter opened at one of its sections, every one reachable by its address.
// The bar keeps the way back, how many chapters were read and the search (?q=, over the chapters that open). On a
// chapter the arrows go to the previous and next one and Esc goes back to the Guide's home (or to the results it came
// from). Every number comes from the live game: the facts (GET /guide), the content, the hangar, the Escáner, the boosts.

const t = copy.guide;

export function GuideScreen() {
  const { capitulo, seccion } = useParams();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeResponse | null>(ME_KEY);
  const account = me?.id;
  const facts = useGuideFacts();
  const { content } = useLiveContentState();
  const hangar = useHangar();
  const gacha = useGacha();
  const boosts = useBoosts();
  const read = useRead(account);

  const cards = hangar.data?.sectors;
  const live = useMemo<GuideLive | null>(() => {
    if (!facts.data) return null;
    return {
      facts: facts.data,
      content,
      sectors: guideSectors(content, facts.data, cards),
      banners: gacha.data?.banners ?? null,
      anomaly: boosts.data ? boosts.data.anomaly : undefined,
      level: me?.level ?? null,
      wallet: gacha.data ? (gacha.data.wallet as Record<string, number>) : null,
      daily: hangar.data?.daily ?? null,
    };
  }, [facts.data, content, cards, gacha.data, boosts.data, me?.level, hangar.data?.daily]);
  const built = useMemo(() => (live ? new Map<ChapterId, ChapterBody>(readyChapters().map((c) => [c.id, c.build!(live)])) : null), [live]);

  const chapter = capitulo ? chapterBySlug(capitulo) : undefined;
  const body = chapter && built ? built.get(chapter.id) : undefined;
  const section = seccion && body ? body.sections.find((s) => s.slug === seccion) : undefined;
  const view = q ? 'search' : chapter ? 'chapter' : 'home';
  const from = (location.state as FromState | null) ?? {};

  // Opening a chapter counts it as read.
  const readId = chapter?.build ? chapter.id : undefined;
  useEffect(() => {
    if (readId && built) markRead(readId, account);
  }, [readId, built, account]);

  // A new chapter starts at its top; a section's address scrolls to it.
  const scroll = useRef<HTMLDivElement>(null);
  const ready = !!built;
  const sectionSlug = section?.slug;
  useEffect(() => {
    const box = scroll.current;
    if (!box) return;
    const target = sectionSlug ? box.querySelector<HTMLElement>(`#gd-${sectionSlug}`) : null;
    if (target) target.scrollIntoView?.({ block: 'start' });
    else box.scrollTo?.({ top: 0 });
  }, [location.pathname, q, ready, sectionSlug]);

  if (capitulo && (!chapter || !chapter.build)) return <Navigate to="/guia" replace />;
  if (chapter && built && seccion && !section) return <Navigate to={chapterHref(chapter)} replace />;

  const search = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  };
  const back =
    from.from === 'search' && from.q
      ? { to: `/guia?q=${encodeURIComponent(from.q)}`, label: t.backResults }
      : seccion && chapter
        ? { to: chapterHref(chapter), label: t.backTo(titleOf(chapter.id)) }
        : { to: '/guia', label: t.backHome };
  const keys = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const target = ev.target as HTMLElement;
    if (target.closest('input, textarea, select')) return;
    if (ev.key === 'Escape') {
      if (view === 'chapter') {
        ev.preventDefault();
        navigate(back.to === chapterHref(chapter!) ? '/guia' : back.to);
      } else if (view === 'search') {
        ev.preventDefault();
        search('');
      }
      return;
    }
    if (view !== 'chapter' || !chapter || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
    const { prev, next } = neighbours(chapter.id);
    const to = ev.key === 'ArrowLeft' ? prev : next;
    if (!to) return;
    ev.preventDefault();
    navigate(chapterHref(to));
  };

  const readReady = CHAPTERS.filter((c) => c.build && read.includes(c.id)).length;
  const total = readyChapters().length;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the arrows and Esc move through the Guide anywhere in it.
    <div className="screen-root gd-root" onKeyDown={keys}>
      <div className="gd-page" data-view={view}>
        <header className="gd-bar">
          <BackLink fallback="/" className="lip pill gd-pill" />
          <h1>{t.title}</h1>
          {built ? (
            <span className="gd-total">
              <span className="gd-ring gd-ring-l" style={{ ['--tone' as string]: 'var(--color-terminal)' }}>
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <circle cx="20" cy="20" r="16.5" className="gd-ring-bg" />
                  <circle cx="20" cy="20" r="16.5" className="gd-ring-fg" pathLength={100} strokeDasharray={`${((readReady / Math.max(1, total)) * 100).toFixed(1)} 100`} transform="rotate(-90 20 20)" />
                </svg>
                <Icon name="book" />
              </span>
              <span>
                <b>{t.count(readReady, total)}</b> {t.countTail}
              </span>
            </span>
          ) : null}
          <label className="lip gd-search">
            <Icon name="search" />
            <input
              type="search"
              value={q}
              placeholder={t.search}
              aria-label={t.searchLabel}
              autoComplete="off"
              spellCheck={false}
              onChange={(ev) => search(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Escape') {
                  ev.preventDefault();
                  search('');
                } else if (ev.key === 'ArrowDown') {
                  const row = scroll.current?.querySelector<HTMLElement>('.gd-row');
                  if (row) {
                    ev.preventDefault();
                    row.focus();
                  }
                }
              }}
            />
          </label>
        </header>
        {facts.error ? (
          <p className="field-error" role="alert">
            {errorText(facts.error, copy.errors)}
          </p>
        ) : null}
        {live && built ? (
          <div className="gd-body" data-view={view}>
            {view === 'chapter' && chapter ? <ChapterNav current={chapter.id} read={read} /> : null}
            <main className="lip panel gd-main">
              <div ref={scroll} className="gd-scroll" tabIndex={-1}>
                {view === 'search' ? (
                  <Results q={q} hits={searchGuide(q, built)} />
                ) : view === 'chapter' && chapter && body ? (
                  <ChapterPage key={chapter.id} c={chapter} body={body} live={live} back={back} />
                ) : (
                  <Home live={live} read={read} />
                )}
              </div>
            </main>
          </div>
        ) : facts.error ? null : (
          <p className="gd-loading">{t.loading}</p>
        )}
      </div>
    </div>
  );
}
