import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Logo } from '../parts';
import { OUTLINE, Skin } from '../promo/kit';
import { C, DISPLAY, SANS } from '../theme';
import { BEAT } from './beats';
import type { Words } from './edit';
import { Pixels, SQUARE_TOP, useVertical } from './layers';
import { paintFlake, paintSnow, paintStars, px } from './pixels';
import { COPY, FOOTAGE, type FootageId, type Probe } from './plan';

// What is written on the picture, in the game's lettering: Bungee outlined like the logo, Fredoka for the small
// lines. Season 3's title extrudes in ice instead of the logo's dark lip. Words slam in on their beat and leave on
// the cut. Also the skin showcases and the end card.

const LIP = '#0c0d2b';
const ICE_LIP = '#5a93cf';

/** Big lettering: Bungee, outlined, with a dark lip. */
export const big = (size: number, color: string = C.ink): CSSProperties => ({
  fontFamily: DISPLAY,
  fontSize: size,
  lineHeight: 1,
  color,
  whiteSpace: 'nowrap',
  textShadow: `${OUTLINE(C.outline, Math.max(4, size / 20))}, 0 ${Math.round(size / 11)}px 0 ${LIP}`,
});

/** The season's title lettering: white, outlined, extruded in ice with the outline under it. */
export const icy = (size: number): CSSProperties => {
  const w = Math.max(4, Math.round(size / 20));
  const l = Math.round(size / 9);
  return {
    fontFamily: DISPLAY,
    fontSize: size,
    lineHeight: 1,
    color: '#ffffff',
    whiteSpace: 'nowrap',
    textShadow: `${OUTLINE(C.outline, w)}, 0 ${l}px 0 ${ICE_LIP}, ${w}px ${l}px 0 ${C.outline}, -${w}px ${l}px 0 ${C.outline}, 0 ${l + w}px 0 ${C.outline}`,
  };
};

/** Small lettering: Fredoka bold in ice, outlined thin. */
export const small = (size: number, color: string = C.ice): CSSProperties => ({
  fontFamily: SANS,
  fontWeight: 700,
  fontSize: size,
  lineHeight: 1.1,
  color,
  whiteSpace: 'nowrap',
  textShadow: `${OUTLINE(C.outline, Math.max(3, size / 14))}, 0 ${Math.round(size / 12)}px 0 ${LIP}`,
});

/** Roughly how wide a line of Bungee is, in ems (its capitals are wide and fairly even). */
const bungeeEms = (text: string) => [...text].reduce((w, ch) => w + (ch === ' ' ? 0.3 : 'IÍiíl1.'.includes(ch) ? 0.42 : 'MWmw'.includes(ch) ? 0.95 : 0.76), 0);

/** The biggest size up to `base` at which a line of Bungee fits `width`. */
export const fitSize = (text: string, base: number, width: number) => Math.min(base, Math.floor(width / bungeeEms(text)));

/** A slam from frame `at`: in fast and big, settling with a little overshoot. Hidden before. */
export function useSlam(at: number, strength = 1): CSSProperties {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame - at;
  if (t < 0) return { opacity: 0 };
  const s = spring({ frame: t, fps, config: { damping: 11, stiffness: 300, mass: 0.55 } });
  return { opacity: t < 1 ? 0.6 : 1, transform: `scale(${1 + 0.5 * strength * (1 - s)})` };
}

function Line({ at, children, strength }: { at: number; children: ReactNode; strength?: number }) {
  return <div style={{ ...useSlam(at, strength), transformOrigin: '50% 60%' }}>{children}</div>;
}

/** A caption (WORDS): the two lines slam one beat apart; one big, one small. Placed for the shot below it. */
export function Caption({ w, clip }: { w: Words; clip?: FootageId }) {
  const v = useVertical();
  const menu = clip ? FOOTAGE[clip].shapes === 'h' : false;
  const second = w.second ?? BEAT;
  const sizes = v ? (menu ? [96, 50] : [112, 58]) : w.band ? [116, 58] : [128, 64];
  const line = (i: 0 | 1) => {
    const text = w.lines[i];
    if (!text) return null;
    const isBig = w.big === 'both' || w.big === i;
    const base = w.big === 'both' ? Math.round(sizes[0] * 0.86) : sizes[0];
    // One line, shrunk to fit; over the vertical's arena, wrapped in balanced lines inside the safe width (above its
    // menu square there is room for one line only, below the top 10 %).
    const wrap = v && !menu;
    const color = i === 1 && w.big === 'both' ? C.ice : C.ink;
    const style = isBig
      ? wrap
        ? { ...big(fitSize(text.split(' ').sort((a, b) => b.length - a.length)[0], base, 960), color), whiteSpace: 'normal' as const, maxWidth: 980, textWrap: 'balance' as const }
        : big(fitSize(text, base, v ? 940 : 1700), color)
      : small(sizes[1]);
    return (
      <Line at={i === 0 ? 0 : second} strength={isBig ? 1 : 0.6}>
        <div style={{ ...style, marginTop: i === 1 ? (isBig ? 10 : 14) : 0 }}>{text}</div>
      </Line>
    );
  };
  // Where: the vertical's menu square has its words above it, its arena words sit in the lower third (both inside the
  // platforms' safe area: clear of the top 10 % and the bottom 20 %); in 16:9, on the frost band over a menu, or low.
  const box: CSSProperties = v
    ? menu
      ? { bottom: 1920 - SQUARE_TOP + 34 }
      : { bottom: 1920 - 1490 }
    : w.band === 'top'
      ? { top: 36 }
      : w.band === 'bottom'
        ? { bottom: 44 }
        : { bottom: 96 };
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', ...box }}>
        {line(0)}
        {line(1)}
      </div>
    </AbsoluteFill>
  );
}

/** The cold open's «Temporada 3», thin and wide, its letters freezing in one by one. */
export function ColdTitle() {
  const frame = useCurrentFrame();
  const v = useVertical();
  const text = COPY.season;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ fontFamily: SANS, fontWeight: 300, fontSize: v ? 70 : 84, letterSpacing: '0.42em', marginRight: '-0.42em', whiteSpace: 'nowrap' }}>
        {[...text].map((ch, i) => {
          const t = frame - i * 3;
          return (
            <span key={i} style={{ color: t < 4 ? '#ffffff' : C.ice, opacity: t < 0 ? 0 : 1, textShadow: t >= 0 && t < 4 ? '0 0 18px rgba(191,230,255,.9)' : 'none' }}>
              {ch}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

/** The drop: «Temporada 3» over «El Gran Frío», slammed on the downbeat. */
export function DropTitle() {
  const v = useVertical();
  const title = COPY.title.split(' ');
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Line at={0} strength={0.5}>
          <div style={{ ...small(v ? 54 : 62), letterSpacing: '0.24em', marginRight: '-0.24em', marginBottom: v ? 28 : 22 }}>{COPY.season}</div>
        </Line>
        <Line at={0} strength={1.2}>
          {v ? (
            <>
              <div style={icy(200)}>{title.slice(0, -1).join(' ')}</div>
              <div style={{ ...icy(260), marginTop: 12 }}>{title[title.length - 1]}</div>
            </>
          ) : (
            <div style={icy(fitSize(COPY.title, 212, 1720))}>{COPY.title}</div>
          )}
        </Line>
      </div>
    </AbsoluteFill>
  );
}

/** A small tag with the skin's name while its run plays. */
export function SkinTag({ name }: { name: string }) {
  const v = useVertical();
  const style = useSlam(0, 0.3);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', ...(v ? { left: 0, right: 0, bottom: 1920 - 1490, textAlign: 'center' } : { left: 64, bottom: 56 }), ...style, transformOrigin: v ? '50% 50%' : '0 100%' }}>
        <span style={small(v ? 56 : 50, C.ink)}>{name}</span>
      </div>
    </AbsoluteFill>
  );
}

/** A skin's showcase: its strip big at a whole scale on the frost, a snowflake growing behind, its name slammed. */
export function Showcase({ probe, name, label }: { probe: Probe; name: string; label: string | null }) {
  const frame = useCurrentFrame();
  const v = useVertical();
  const { width } = useVideoConfig();
  const scale = 18;
  const side = 24 * scale;
  const [cx, cy] = v ? [540, 800] : [600, 540];
  // In from the left, fast, then a bob of one art pixel at the game's 7 fps.
  const enter = Math.min(1, frame / 9);
  const dx = Math.round(-((1 - enter) ** 3) * width * 0.6);
  const step = Math.floor((frame * 7) / 60);
  const bob = step % 4 === 1 || step % 4 === 2 ? -scale : 0;
  const cell = step % 6;
  const words = name.split(' ');
  return (
    <AbsoluteFill style={{ background: C.void }}>
      <Pixels
        paint={(buf, cols, rows) => {
          buf.fill(px('#05061a'));
          paintStars(buf, cols, rows, frame, Math.round((cols * rows) / 600), 21);
          paintFlake(buf, cols, rows, cx / 6, cy / 6, v ? 74 : 72, Math.min(1, frame / 14));
          paintSnow(buf, cols, rows, frame + 300, Math.round((cols * rows) / 500), 7);
        }}
      />
      <div style={{ position: 'absolute', left: cx - side / 2 + dx, top: cy - side / 2 + bob }}>
        <Skin probe={probe} line="escarcha" scale={scale} frame={cell} style={{ filter: `drop-shadow(0 ${scale}px 0 rgba(5,6,26,.6))` }} />
        <Glint at={BEAT} x={side - scale * 5} y={scale * 3} unit={scale / 3} />
      </div>
      <div style={{ position: 'absolute', ...(v ? { left: 0, right: 0, top: 1170, alignItems: 'center', textAlign: 'center' } : { left: 1000, top: 0, bottom: 0, justifyContent: 'center' }), display: 'flex', flexDirection: 'column' }}>
        {label ? (
          <Line at={0} strength={0.4}>
            <div style={{ ...small(v ? 50 : 52), marginBottom: v ? 22 : 26 }}>{label}</div>
          </Line>
        ) : null}
        <Line at={0} strength={1}>
          <div style={big(fitSize(words.slice(0, -1).join(' '), v ? 132 : 136, v ? 960 : 860))}>{words.slice(0, -1).join(' ')}</div>
          <div style={{ ...big(v ? 84 : 84, C.ice), marginTop: 18 }}>{words[words.length - 1]}</div>
        </Line>
      </div>
    </AbsoluteFill>
  );
}

/** A pixel twinkle (a «+» that grows and shrinks) at `at`, in units of `unit` px. */
function Glint({ at, x, y, unit }: { at: number; x: number; y: number; unit: number }) {
  const frame = useCurrentFrame();
  const t = frame - at;
  const size = t < 0 || t >= 12 ? 0 : t < 3 ? 1 : t < 8 ? 2 : 1;
  if (!size) return null;
  const arm = size * 2 + 1;
  const u = unit * 2;
  return (
    <div style={{ position: 'absolute', left: x - (arm * u) / 2, top: y - (arm * u) / 2, width: arm * u, height: arm * u }}>
      <div style={{ position: 'absolute', left: ((arm - 1) / 2) * u, top: 0, width: u, height: arm * u, background: '#ffffff' }} />
      <div style={{ position: 'absolute', left: 0, top: ((arm - 1) / 2) * u, width: arm * u, height: u, background: '#ffffff' }} />
    </div>
  );
}

/** The backdrop around the vertical's menu square: the dark, stars and falling snow, and a pixel frame round it. */
export function SquareBackdrop() {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Pixels
        paint={(buf, cols, rows) => {
          buf.fill(px('#05061a'));
          paintStars(buf, cols, rows, frame, 90, 31);
          paintSnow(buf, cols, rows, frame, 70, 13, 0.8);
        }}
      />
    </AbsoluteFill>
  );
}

export function SquareFrame() {
  return <div style={{ position: 'absolute', left: -6, top: SQUARE_TOP - 6, width: 1080 + 12, height: 1080 + 12, boxShadow: `inset 0 0 0 6px ${C.ice}, 0 0 0 6px ${C.outline}`, pointerEvents: 'none' }} />;
}

/** The end card's backdrop: the dark, stars and slow snow (the frost goes over it, the words over the frost). */
export function EndBack() {
  const frame = useCurrentFrame();
  return (
    <Pixels
      paint={(buf, cols, rows) => {
        buf.fill(px('#05061a'));
        paintStars(buf, cols, rows, frame, Math.round((cols * rows) / 380), 41);
        paintSnow(buf, cols, rows, frame + 900, Math.round((cols * rows) / 700), 17, 0.7);
      }}
    />
  );
}

/** The end card: the logo with no sticker, the season and its title, «Ya disponible» and where to play. */
export function EndCard() {
  const v = useVertical();
  const logo = useSlam(0, 0.6);
  const title = COPY.title.split(' ');
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: v ? -60 : -10 }}>
        <div style={{ ...logo, transformOrigin: '50% 50%' }}>
          <Logo scale={0.5} braille={1} sticker={null} />
        </div>
        <Line at={BEAT * 2} strength={0.5}>
          <div style={{ ...small(v ? 50 : 48), letterSpacing: '0.24em', marginRight: '-0.24em', marginTop: v ? 70 : 46 }}>{COPY.season}</div>
        </Line>
        <Line at={BEAT * 2} strength={1}>
          <div style={{ position: 'relative', marginTop: v ? 22 : 14 }}>
            {v ? (
              <>
                <div style={icy(150)}>{title.slice(0, -1).join(' ')}</div>
                <div style={{ ...icy(190), marginTop: 6 }}>{title[title.length - 1]}</div>
              </>
            ) : (
              <div style={icy(fitSize(COPY.title, 150, 1500))}>{COPY.title}</div>
            )}
            <div style={{ position: 'absolute', ...(v ? { right: -40, bottom: -62 } : { right: -128, top: -58 }) }}>
              <Line at={BEAT * 4} strength={0.8}>
                <Tag text={COPY.out} size={v ? 46 : 42} />
              </Line>
            </div>
          </div>
        </Line>
        <Line at={BEAT * 6} strength={0.6}>
          <div style={{ marginTop: v ? 96 : 62 }}>
            <Pill text={COPY.play} size={v ? 50 : 44} />
          </div>
        </Line>
      </div>
    </AbsoluteFill>
  );
}

/** A tilted ice sticker («Ya disponible»), like the logo's old sticker but in the season's ice. */
function Tag({ text, size }: { text: string; size: number }) {
  return (
    <div style={{ display: 'inline-block', whiteSpace: 'nowrap', transform: 'rotate(-6deg)', fontFamily: SANS, fontWeight: 700, fontSize: size, lineHeight: 1, color: C.outline, background: C.ice, padding: `${size * 0.26}px ${size * 0.6}px`, borderRadius: size * 0.5, boxShadow: `0 ${size * 0.2}px 0 ${ICE_LIP}, 0 0 0 ${size * 0.1}px ${C.outline}` }}>{text}</div>
  );
}

/** Where to play, on the game's Solar pill. */
function Pill({ text, size }: { text: string; size: number }) {
  return (
    <div style={{ display: 'inline-block', whiteSpace: 'nowrap', fontFamily: SANS, fontWeight: 700, fontSize: size, lineHeight: 1, color: '#2a1a00', background: C.solar, padding: `${size * 0.42}px ${size * 1}px`, borderRadius: size, boxShadow: `0 ${size * 0.22}px 0 #a8701a, 0 0 0 ${size * 0.1}px ${C.outline}` }}>{text}</div>
  );
}

/** A cold flash: flat ice, stepping down (in four steps, like the game's own flashes) over `frames`. */
export function IceFlash({ peak = 0.8, frames = 12, color = C.ice }: { peak?: number; frames?: number; color?: string }) {
  const frame = useCurrentFrame();
  if (frame >= frames) return null;
  const step = Math.floor((frame / frames) * 4);
  return <AbsoluteFill style={{ background: color, opacity: peak * (1 - step / 4), pointerEvents: 'none' }} />;
}
