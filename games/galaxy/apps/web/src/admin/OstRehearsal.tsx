import { OST_CATALOG, type OstEntry } from '@galaxy/shared';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { audioBus } from '../audio/mixer';
import type { StingerKind } from '../audio/music/engine';
import { createOstEngine, ostLayersOn, type OstEngine, type OstState } from '../audio/music/ost';
import { ostFound, ostManifestProblems } from '../audio/music/ost/found';
import type { OstLibrary, OstStatus } from '../audio/music/ost/library';
import type { Layer } from '../audio/music/styles';
import { copy } from '../copy/es';
import { Icon } from '../ui/Icon';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';

// The OST tab of the music Ensayo (lote 1.1, PR13; the composer's guide, section 10): always there, with or without
// tracks. It lists every file the game expects (from the guide's catalog) and says which are there, which are missing
// and which lack a format or their pistas.json entry; whether Ajustes already offers the style (and what the minimum
// lacks); plays any piece with its own OST engine, any layer alone or the layers of an intensity, a Núcleo phase or a
// reveal rarity; fires the stingers (and a whole Núcleo fall of 5, 7 or 9 s); jumps to 5 s before the loop point to hear
// the seam; and shows the output level against the guide's target.

const t = copy.admin.music.ost;
const STINGERS: StingerKind[] = ['layer', 'extract', 'death', 'coreFall', 'coreDown'];
const FALLS = [5, 7, 9] as const;
const FOLDERS = [...new Set(OST_CATALOG.map((e) => e.folder))];
/** The meter's scale (dBFS): its floor, and the marks drawn under it. */
const FLOOR = -60;
const MARKS = [-48, -36, -24, -16, -6, 0];

/** A piece's name in the panel, from the guide's folder and file names. */
function pieceName(piece: string): string {
  const [folder, name = ''] = piece.split('/');
  if (folder === 'menu') return t.names.menu(name.replace('menu-', ''));
  if (folder === 'sectores') return t.names.sector(t.places[name] ?? name);
  if (folder === 'nucleos') return t.names.nucleo(t.places[name] ?? name);
  if (folder === 'escaner') return name === 'revelado' ? t.names.revelado : t.names.escaner;
  if (folder === 'resultados') return name === 'extraccion' ? t.names.extraccion : t.names.caida;
  const single = t.names[folder as 'tienda' | 'estacion' | 'sala'];
  return typeof single === 'string' ? single : piece;
}

/** The pieces with at least one file to play, in the guide's order (a stinger is fired, not chosen). */
const pieces = (lib: OstLibrary) => [...new Set(OST_CATALOG.filter((e) => e.kind !== 'stinger' && lib.has(e.id)).map((e) => e.piece))];

function statusOf(e: OstEntry, s: OstStatus): { state: 'ok' | 'partial' | 'missing'; label: string } {
  if (!s.ogg && !s.m4a) return { state: 'missing', label: e.optional ? `${t.status.missing}. ${t.status.optional}` : t.status.missing };
  if (!s.entry) return { state: 'partial', label: t.status.noEntry };
  if (!s.ogg || !s.m4a) return { state: 'partial', label: t.status.oneFormat(s.ogg ? 'm4a' : 'ogg') };
  return { state: 'ok', label: t.status.ok };
}

const clock = (s: number) => {
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(1).padStart(4, '0').replace('.', ',')}`;
};
const dbText = (db: number) => (db <= -99 ? '−∞' : db.toFixed(1).replace('.', ',').replace('-', '−'));

function FileList({ lib }: { lib: OstLibrary }) {
  return (
    <section className="lip panel ost-files" aria-label={t.files}>
      <h2>{t.files}</h2>
      <div className="ost-folders">
        {FOLDERS.map((folder) => {
          const files = OST_CATALOG.filter((e) => e.folder === folder);
          const there = files.filter((e) => !e.optional && statusOf(e, lib.status(e.id)).state === 'ok').length;
          return (
            <div key={folder} className="ost-folder">
              <h3>
                <span>{t.folders[folder]}</span>
                <span className="ost-folder-count">{t.folderCount(there, files.filter((e) => !e.optional).length)}</span>
              </h3>
              <ul>
                {files.map((e) => {
                  const s = statusOf(e, lib.status(e.id));
                  return (
                    <li key={e.id} className={`ost-file ${s.state}${e.optional ? ' optional' : ''}`}>
                      {s.state === 'missing' ? <span className="ost-file-dot" aria-hidden="true" /> : <Icon name={s.state === 'ok' ? 'check' : 'alert'} />}
                      <code>{e.name}</code>
                      <span className="ost-file-state">{s.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The output level: RMS fill, peak mark and the guide's −16 target; its value read out a few times a second. */
function Meter({ engine, playing }: { engine: React.RefObject<OstEngine | null>; playing: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState({ rms: -100, peak: -100 });
  useEffect(() => {
    const el = box.current;
    if (!playing || !el) return;
    let frame = 0;
    let shown = 0;
    const draw = (now: number) => {
      const m = engine.current?.meter();
      if (m) {
        const pct = (db: number) => String(Math.max(0, Math.min(1, (db - FLOOR) / -FLOOR)));
        el.style.setProperty('--ost-rms', pct(m.rms));
        el.style.setProperty('--ost-peak', pct(m.peak));
        if (now - shown > 250) {
          shown = now;
          setRead({ rms: m.rms, peak: m.peak });
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      el.style.setProperty('--ost-rms', '0');
      el.style.setProperty('--ost-peak', '0');
      setRead({ rms: -100, peak: -100 });
    };
  }, [engine, playing]);
  const rms = Math.max(FLOOR, Math.round(read.rms));
  return (
    <div className="ost-meter" ref={box}>
      <span className="ost-meter-label" id="ost-meter-label">
        {t.meter}
      </span>
      <div className="ost-meter-track" role="meter" aria-labelledby="ost-meter-label" aria-valuemin={FLOOR} aria-valuemax={0} aria-valuenow={rms} aria-valuetext={t.meterText(dbText(read.rms), dbText(read.peak))}>
        <span className="ost-meter-fill" />
        <span className="ost-meter-peak" />
        <span className="ost-meter-target" title={t.target} />
      </div>
      <div className="ost-meter-scale" aria-hidden="true">
        {MARKS.map((m) => (
          <span key={m} className={m === -16 ? 'target' : undefined}>
            {dbText(m)}
          </span>
        ))}
      </div>
      <output className="ost-meter-read" aria-hidden="true">
        {dbText(read.rms)}
      </output>
    </div>
  );
}

function Deck({ lib }: { lib: OstLibrary }) {
  const ids = useId();
  const list = useMemo(() => pieces(lib), [lib]);
  const [piece, setPiece] = useState(list[0] ?? '');
  const [intensity, setIntensity] = useState<Layer>(2);
  const [phase, setPhase] = useState<0 | 1>(0);
  const [rarity, setRarity] = useState(0);
  const [solo, setSolo] = useState<number | null>(null);
  const [fall, setFall] = useState<(typeof FALLS)[number]>(7);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState<OstState | null>(null);
  const engine = useRef<OstEngine | null>(null);
  const fallTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The takes stopped and still fading out, each disposed when its fade is over (or at once on leaving the page).
  const fading = useRef(new Map<OstEngine, ReturnType<typeof setTimeout>>());

  const folder = piece.split('/')[0];
  const layers = OST_CATALOG.filter((e) => e.piece === piece).map((e) => e.layer);
  const on = useMemo(() => {
    if (solo !== null) return [solo];
    if (folder === 'sectores') return ostLayersOn(piece, intensity);
    if (folder === 'nucleos') return phase === 1 ? [0, 3] : [0];
    if (piece === 'escaner/revelado') return layers.filter((l) => l <= rarity);
    return null;
    // `layers` follows `piece`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solo, folder, piece, intensity, phase, rarity]);
  const onKey = on?.join(',') ?? 'all';

  // One engine per take; the piece and its layers are directed live below.
  useEffect(() => {
    if (!playing) return;
    const bus = audioBus();
    if (!bus) return;
    const e = createOstEngine(bus.ctx, bus.music, { library: lib });
    const takes = fading.current;
    engine.current = e;
    e.direct({ piece, on });
    e.start();
    e.tick();
    const timer = setInterval(() => e.tick(), 25);
    const show = setInterval(() => setNow(e.state()), 250);
    return () => {
      clearInterval(timer);
      clearInterval(show);
      if (fallTimer.current) clearTimeout(fallTimer.current);
      e.stop();
      takes.set(
        e,
        setTimeout(() => {
          takes.delete(e);
          e.dispose();
        }, 1200),
      );
      engine.current = null;
      setNow(null);
    };
    // The take restarts on play; the rest is directed live.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, lib]);
  // Leaving the page: what is still fading goes now (beta 1.2, M2: its timer fired after the page had gone). Declared
  // after the take's effect, so on leaving it runs after the take has stopped and queued its engine.
  useEffect(() => {
    const takes = fading.current;
    return () => {
      for (const [e, timer] of takes) {
        clearTimeout(timer);
        e.dispose();
      }
      takes.clear();
    };
  }, []);
  useEffect(() => {
    engine.current?.direct({ piece, on });
    // `on` is keyed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece, onKey]);

  const fire = (k: StingerKind) => engine.current?.stinger(k);
  const wholeFall = () => {
    if (fallTimer.current) clearTimeout(fallTimer.current);
    fire('coreFall');
    fallTimer.current = setTimeout(() => fire('coreDown'), fall * 1000);
  };
  const hasStinger = (k: StingerKind) => lib.has(`remates/${{ layer: 'capa', extract: 'extraccion', death: 'sonda-caida', coreFall: 'nucleo-cayendo', coreDown: 'nucleo-derrotado' }[k]}`);

  if (list.length === 0) {
    return (
      <section className="lip panel ost-deck" aria-label={t.deck}>
        <h2>{t.deck}</h2>
        <p className="ost-empty">{t.empty}</p>
      </section>
    );
  }

  const status = (() => {
    if (!playing || !now) return t.idle;
    if (!now.key) return now.loading ? t.loading : t.idle;
    const name = pieceName(now.stream ? now.stream : now.key);
    if (now.stream) return t.stream(name, clock(now.position));
    const bars = now.loop && now.bpm ? Math.round((now.loop.end - now.loop.start) / ((60 / now.bpm) * 4)) : 0;
    return t.loop(name, now.bar + 1, Math.max(bars, now.bar + 1), clock(now.position), clock(now.loop?.end ?? 0));
  })();

  return (
    <section className="lip panel ost-deck" aria-label={t.deck}>
      <h2>{t.deck}</h2>
      <div className="ost-deck-grid">
        <div className="rehearsal-field">
          <span id={`${ids}-piece`}>{t.piece}</span>
          <Select
            aria-labelledby={`${ids}-piece`}
            value={piece}
            options={list.map((p) => ({ value: p, label: pieceName(p) }))}
            onChange={(p) => {
              setPiece(p);
              setSolo(null);
            }}
          />
        </div>
        {folder === 'sectores' ? (
          <div className="rehearsal-field">
            <span id={`${ids}-intensity`}>{t.intensity}</span>
            <Segmented aria-labelledby={`${ids}-intensity`} value={String(intensity)} options={([0, 1, 2, 3] as const).map((i) => ({ value: String(i), label: t.intensities[i] }))} onChange={(v) => setIntensity(Number(v) as Layer)} />
          </div>
        ) : null}
        {folder === 'nucleos' ? (
          <div className="rehearsal-field">
            <span id={`${ids}-phase`}>{t.phase}</span>
            <Segmented aria-labelledby={`${ids}-phase`} value={String(phase)} options={[0, 1].map((i) => ({ value: String(i), label: t.phases[i]! }))} onChange={(v) => setPhase(Number(v) as 0 | 1)} />
          </div>
        ) : null}
        {piece === 'escaner/revelado' ? (
          <div className="rehearsal-field">
            <span id={`${ids}-rarity`}>{t.rarity}</span>
            <Segmented aria-labelledby={`${ids}-rarity`} value={String(rarity)} options={layers.map((l) => ({ value: String(l), label: t.rarities[l]! }))} onChange={(v) => setRarity(Number(v))} />
          </div>
        ) : null}
        {layers.length > 1 ? (
          <div className="rehearsal-field">
            <span id={`${ids}-solo`}>{t.solo}</span>
            <Segmented
              aria-labelledby={`${ids}-solo`}
              value={solo === null ? 'all' : String(solo)}
              options={[{ value: 'all', label: t.all }, ...layers.map((l) => ({ value: String(l), label: t.layer(l), disabled: !lib.has(OST_CATALOG.find((e) => e.piece === piece && e.layer === l)!.id) }))]}
              onChange={(v) => setSolo(v === 'all' ? null : Number(v))}
            />
          </div>
        ) : null}
      </div>
      <div className="modal-actions rehearsal-actions ost-transport">
        <button type="button" className="lip pill pill-solar" onClick={() => setPlaying((p) => !p)}>
          <Icon name={playing ? 'pause' : 'play'} />
          <span>{playing ? copy.admin.music.stop : copy.admin.music.play}</span>
        </button>
        <button type="button" className="lip pill" disabled={!playing} title={t.seamHint} aria-describedby={`${ids}-seam`} onClick={() => engine.current?.seekBeforeLoop(5)}>
          <Icon name="next" />
          <span>{t.seam}</span>
        </button>
        <span id={`${ids}-seam`} className="ost-hint">
          {t.seamHint}
        </span>
      </div>
      <fieldset className="rehearsal-durations ost-stingers">
        <legend>{t.stingers}</legend>
        <div className="ost-stinger-row">
          {STINGERS.map((k) => (
            <button key={k} type="button" className="lip pill small" disabled={!playing || !hasStinger(k)} onClick={() => fire(k)}>
              {t.stinger[k]}
            </button>
          ))}
        </div>
        <div className="ost-stinger-row">
          <span id={`${ids}-fall`} className="ost-fall-label">
            {t.fallLength}
          </span>
          <Segmented aria-labelledby={`${ids}-fall`} value={String(fall)} options={FALLS.map((s) => ({ value: String(s), label: t.seconds(s) }))} onChange={(v) => setFall(Number(v) as (typeof FALLS)[number])} />
          <button type="button" className="lip pill small" disabled={!playing || !hasStinger('coreFall')} onClick={wholeFall}>
            {t.fall}
          </button>
        </div>
      </fieldset>
      <Meter engine={engine} playing={playing} />
      <p className="music-now ost-now" role="status" aria-label={copy.admin.music.now}>
        {status}
      </p>
    </section>
  );
}

export function OstRehearsal() {
  const lib = ostFound();
  const problems = ostManifestProblems();
  const required = OST_CATALOG.filter((e) => !e.optional);
  // Ready: both formats and its pistas.json entry (what the game plays everywhere).
  const there = required.filter((e) => statusOf(e, lib.status(e.id)).state === 'ok').length;
  return (
    <div className="ost-rehearsal">
      <div className={`lip panel ost-summary ${lib.ready ? 'ready' : 'waiting'}`}>
        <div className="ost-summary-count">
          <b>{t.count(there, required.length)}</b>
          <span>{t.mythic}</span>
        </div>
        <p className="ost-summary-state" role="note">
          <Icon name={lib.ready ? 'check' : 'info'} />
          <span>{lib.ready ? t.ready : `${t.notReady} ${lib.missingMinimum.map((m) => t.minimum[m]).join(', ')}`}</span>
        </p>
        {problems.length ? (
          <div className="ost-problems" role="alert">
            <b>{t.problems}</b>
            <ul>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {lib.unknown.length ? (
          <div className="ost-problems">
            <b>{t.unknown}</b>
            <ul>
              {lib.unknown.map((p) => (
                <li key={p}>
                  <code>{p}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="ost-board">
        <Deck lib={lib} />
        <FileList lib={lib} />
      </div>
    </div>
  );
}
