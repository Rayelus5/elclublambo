import type { CodexProgress, MeResponse } from '@galaxy/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCatalogAlbum } from '../api/catalog';
import { api } from '../api/client';
import { useLiveContentState } from '../api/content';
import { useHangar } from '../api/runs';
import { ME_KEY, errorText } from '../auth/useMe';
import { copy } from '../copy/es';
import { BackLink } from '../ui/BackLink';
import { useEdges, useWheelSideways } from '../ui/HScroll';
import { Icon } from '../ui/Icon';
import { codexEntries } from './entries';
import type { CodexLive } from './model';
import { CODEX_SECTIONS, sectionBySlug } from './sections';
import { loadSeen, noteOpenBySection, noteRead, saveSeen, type SeenMarks } from './seen';
import { useArtScale } from './ui/Art';
import { CodexContext, type CodexData, type SectionView } from './ui/context';
import { Ring } from './ui/parts';
import { EntryPage, type FromState, Home, ListPane, Results, SectionPage } from './ui/views';

// The Códice as a wiki (GDD §15; 1.1 plan C1; approved demo D0; DESIGN_SYSTEM §8 septvicies): /codice is its home,
// /codice/<sección> a section and /codice/<sección>/<registro> a record, every one reachable by its address. The bar
// keeps the way back to the station, the total and the search (only over what is open); the section rail turns into
// tabs below 1600 px, and a record's page has its section's list beside it. Every number comes from the live content
// (and the hangar's live sectors); a locked record shows how it opens and nothing else.

const t = copy.codex;

/**
 * The sections: a rail from 1600 px; below, a row of tabs that scrolls sideways, its edges faded where there is more and
 * moved by the wheel, as every strip of the game (ui/HScroll; beta 1.2, M2: at 1280 the last tabs were cut with no sign).
 */
function SectionNav({ children, onKeyDown }: { children: ReactNode; onKeyDown: (ev: KeyboardEvent<HTMLElement>) => void }) {
  const tabs = useRef<HTMLDivElement>(null);
  const [edges] = useEdges(tabs);
  useWheelSideways(tabs);
  return (
    <nav className="lip panel cx-nav" aria-label={t.nav} onKeyDown={onKeyDown}>
      <div ref={tabs} className={`cx-navscroll${edges.start ? '' : ' cx-fade-start'}${edges.end ? '' : ' cx-fade-end'}`}>
        {children}
      </div>
    </nav>
  );
}

export function CodexScreen() {
  const { seccion, id } = useParams();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const account = qc.getQueryData<MeResponse | null>(ME_KEY)?.id;
  const progress = useQuery({ queryKey: ['codex'], queryFn: () => api<CodexProgress>('/codex') });
  // What is published (2026-11-16): a sector or a Core retuned from the admin panel reads as it is now; the hangar adds
  // what the live configuration says of each sector (its pay, what opens it).
  const { content, settled } = useLiveContentState();
  const hangar = useHangar();
  // The hangar's probes (C2): which ones the account has, its progress towards the rest, their levels and skins.
  const liveSectors = hangar.data?.sectors;
  const liveProbes = hangar.data?.probes;
  // The Catálogo's album (1.1, C3): the phenomena and finishes found open their records in Galaxias y reliquias.
  const catalog = useCatalogAlbum();
  const album = catalog.data;
  const live = useMemo<CodexLive>(
    () => ({ ...(liveSectors ? { sectors: liveSectors } : {}), ...(liveProbes ? { probes: liveProbes } : {}), ...(album ? { catalog: album } : {}) }),
    [liveSectors, liveProbes, album],
  );
  const entries = useMemo(() => codexEntries(content, live), [content, live]);
  const scale = useArtScale();
  const p = progress.data;

  // The «Nuevo» marks: what opened since the last visit on this device, read again whenever a record is read. A section
  // that opens with live data (the Sondas, Galaxias y reliquias with the Catálogo's album) is only noted once that data
  // arrived, or every probe you have or phenomenon you found would be «Nuevo».
  const [now] = useState(() => Date.now());
  const [reads, setReads] = useState(0);
  const seen = useMemo(() => {
    if (!p) return null;
    const before = loadSeen(account);
    const ready = CODEX_SECTIONS.filter((s) => !s.live || live[s.live] !== undefined);
    const after = noteOpenBySection(
      before,
      ready.map((s) => ({ id: s.id, open: entries.filter((e) => e.section === s.id && e.open(p)).map((e) => e.id) })),
      now,
    );
    return { marks: after, changed: after !== before, reads };
  }, [p, entries, live, account, now, reads]);
  useEffect(() => {
    if (seen?.changed) saveSeen(seen.marks, account);
  }, [seen, account]);
  const marks: SeenMarks | null = seen?.marks ?? null;

  const built = useMemo<CodexData | null>(() => {
    if (!p) return null;
    const isOpen = (e: { open: (x: CodexProgress) => boolean }) => e.open(p);
    const sections: SectionView[] = CODEX_SECTIONS.map((def) => {
      const list = entries.filter((e) => e.section === def.id);
      const own = t.sections[def.id] ?? { name: def.id, blurb: '' };
      return { def, name: own.name, blurb: own.blurb, entries: list, open: list.filter(isOpen).length, fresh: list.filter((e) => marks?.[e.id] && !marks[e.id]!.read).length };
    });
    return { ctx: { content, live }, progress: p, entries, byId: new Map(entries.map((e) => [e.id, e])), sections, isOpen, marks, scale };
  }, [p, entries, marks, scale, content, live]);

  const sec = seccion ? sectionBySlug(seccion) : undefined;
  const secView = sec ? built?.sections.find((s) => s.def.id === sec.id) : undefined;
  const entry = secView && id ? secView.entries.find((e) => e.slug === id) : undefined;
  const entryOpen = !!(entry && p && entry.open(p));
  // An address the built-in content does not know waits for the published content before it is given up (a record the
  // owner added from the panel, opened by a link or a reload): until then the Códice says it is loading.
  const waiting = !!(built && sec && id && !entry && !settled);
  const data = waiting ? null : built;

  // A record read is no longer «Nuevo» once you leave its page (it keeps the badge while you read it). Keyed by the
  // record's id, not the record: the records are built again when the published content or the hangar arrives, and
  // that rebuild is not leaving the page (beta 1.2, M2: the badge dropped mid-read).
  const entryId = entry?.id;
  useEffect(() => {
    if (!entryId || !entryOpen) return;
    return () => {
      const before = loadSeen(account);
      if (!before) return;
      const after = noteRead(before, entryId);
      if (after === before) return;
      saveSeen(after, account);
      setReads((n) => n + 1);
    };
  }, [entryId, entryOpen, account]);

  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroll.current?.scrollTo?.({ top: 0 });
  }, [location.pathname, q]);

  if (seccion && !sec) return <Navigate to="/codice" replace />;
  if (built && sec && id && !entry && settled) return <Navigate to={`/codice/${sec.slug}`} replace />;

  const view = q ? 'search' : entry ? 'entry' : sec ? 'section' : 'home';
  const total = data ? data.sections.reduce((a, s) => a + s.open, 0) : 0;

  const search = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  };
  const keys = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if ((ev.target as HTMLElement).closest('input')) return;
    if (view === 'entry' && sec) {
      const from = (location.state as FromState | null) ?? {};
      ev.preventDefault();
      if (from.from === 'search' && from.q) navigate(`/codice?q=${encodeURIComponent(from.q)}`);
      else navigate(`/codice/${sec.slug}`, { state: { focus: entry?.id } });
    } else if (view === 'search') {
      ev.preventDefault();
      search('');
    } else if (view === 'section') {
      ev.preventDefault();
      navigate('/codice');
    }
  };
  const navKeys = (ev: KeyboardEvent<HTMLElement>) => {
    const keysFor = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    if (!keysFor.includes(ev.key)) return;
    const rows = [...ev.currentTarget.querySelectorAll<HTMLElement>('.cx-navrow')];
    const i = rows.indexOf((ev.target as HTMLElement).closest<HTMLElement>('.cx-navrow')!);
    if (i < 0) return;
    const n = rows[i + (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 1)];
    ev.preventDefault();
    ev.stopPropagation();
    n?.focus();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Esc goes back one level anywhere in the Códice.
    <div className="screen-root cx-root" onKeyDown={keys}>
      <div className="cx-page" data-view={view}>
        <header className="cx-bar">
          <BackLink fallback="/estacion" className="lip pill cx-pill" />
          <h1>{t.title}</h1>
          {data ? (
            <span className="cx-total">
              <Ring k={total / Math.max(1, entries.length)} tone="var(--color-terminal)" icon="book" size="l" />
              <span>
                <b>{t.count(total, entries.length)}</b> {t.countTail}
              </span>
            </span>
          ) : null}
          <label className="lip cx-search">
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
                  const card = scroll.current?.querySelector<HTMLElement>('.cx-card');
                  if (card) {
                    ev.preventDefault();
                    card.focus();
                  }
                }
              }}
            />
          </label>
        </header>
        {progress.error ? (
          <p className="field-error" role="alert">
            {errorText(progress.error, copy.errors)}
          </p>
        ) : null}
        {data ? (
          <CodexContext.Provider value={data}>
            <div className="cx-body" data-view={view}>
              <SectionNav onKeyDown={navKeys}>
                <Link className="cx-navrow" to="/codice" aria-current={view === 'home' ? 'page' : undefined}>
                  <span className="cx-navico">
                    <Icon name="station" />
                  </span>
                  <b>{t.home}</b>
                </Link>
                {data.sections.map((s) => (
                  <Link key={s.def.id} className="cx-navrow" to={`/codice/${s.def.slug}`} aria-current={sec?.id === s.def.id && view !== 'search' ? 'page' : undefined}>
                    <Ring k={s.open / Math.max(1, s.entries.length)} tone={s.def.tone} icon={s.def.icon} />
                    <b>{s.name}</b>
                    <small>
                      {s.open}
                      <i>/</i>
                      {s.entries.length}
                    </small>
                    {s.fresh ? <span className="cx-dot" role="img" aria-label={t.newDot} /> : null}
                  </Link>
                ))}
              </SectionNav>
              {view === 'entry' && secView && entry ? <ListPane sec={secView} current={entry} /> : null}
              <main className="lip panel cx-main">
                <div ref={scroll} className="cx-scroll">
                  {view === 'search' ? <Results q={q} /> : view === 'entry' && entry ? <EntryPage key={entry.id} e={entry} /> : view === 'section' && secView ? <SectionPage key={secView.def.id} sec={secView} /> : <Home />}
                </div>
              </main>
            </div>
          </CodexContext.Provider>
        ) : progress.error ? null : (
          <p className="cx-loading">{t.loading}</p>
        )}
      </div>
    </div>
  );
}
