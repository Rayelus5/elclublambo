/** Inline SVG icons (DESIGN_SYSTEM §7): 24×24, round 2.2 px strokes, decorative unless given a label. The title-screen
 * set comes from the approved demo's sprite (titulo-v2.html). */
const PATHS = {
  // The Discord mascot's face, drawn in the set's own strokes (the community button of the home screen).
  discord: (
    <>
      <path d="M8.6 6.2c-1.7.3-3.2.8-4.5 1.7C2.3 10.8 1.8 13.8 2 16.8c1.5 1.1 3.1 1.9 4.7 2.3l1-1.7" />
      <path d="M15.4 6.2c1.7.3 3.2.8 4.5 1.7 1.8 2.9 2.3 5.9 2.1 8.9-1.5 1.1-3.1 1.9-4.7 2.3l-1-1.7" />
      <path d="M6.8 16.4c3.4 1.5 7 1.5 10.4 0" />
      <path d="M8.6 6.2l.7 1.5c1.8-.3 3.6-.3 5.4 0l.7-1.5" />
      <circle cx="9.2" cy="12.6" r="1.3" />
      <circle cx="14.8" cy="12.6" r="1.3" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.6A9.9 9.9 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 01-3.2 4M6.6 6.7C3.9 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1" />
      <path d="M9.9 9.9a3 3 0 004.2 4.2" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.7 2.7L16.2 9.5" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5l9.5 16.5h-19z" />
      <path d="M12 10v4.5M12 17.5v.5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
  exit: (
    <>
      <path d="M14 4h5v16h-5" />
      <path d="M9.5 8l-4 4 4 4" />
      <path d="M5.5 12H15" />
    </>
  ),
  wrench: (
    <>
      <path d="M14.5 6.5a4 4 0 00-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 005.2-5.2l-2.5 2.5-2.5-.5-.5-2.5z" />
    </>
  ),
  radar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12l6.5-6.5" />
    </>
  ),
  store: (
    <>
      <path d="M3.5 9L5.5 4h13l2 5z" />
      <path d="M5 9v11h14V9" />
      <path d="M10 20v-5.5h4V20" />
    </>
  ),
  chat: (
    <>
      <path d="M4 5h16v11H10l-5 4v-4H4z" />
      <path d="M8 10h8" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3.5 7.5l8.5 6 8.5-6" />
    </>
  ),
  dust: (
    <>
      <path d="M12 3l1.9 6.1L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-1.9z" fill="currentColor" stroke="none" />
      <path d="M19 3v4M17 5h4" />
    </>
  ),
  /** The season currency (M7d-1): a crystal shard of the Fisura. */
  shard: (
    <>
      <path d="M12 2.5l5 6.5-5 12.5-5-12.5z" fill="currentColor" stroke="none" opacity=".25" />
      <path d="M12 2.5l5 6.5-5 12.5-5-12.5zM7 9h10M12 2.5v19" />
    </>
  ),
  /** More information (M8 polish): an «i» in a ring. */
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.6" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" opacity=".22" />
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v9M9.5 9.5h4a1.5 1.5 0 010 3h-3a1.5 1.5 0 000 3h4" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 7h18v3.2a2 2 0 000 3.6V17H3v-3.2a2 2 0 000-3.6z" />
      <path d="M14.5 7.5v9" strokeDasharray="1.6 2.2" />
    </>
  ),
  cards: (
    <>
      <rect x="8" y="3" width="12" height="16" rx="2.2" />
      <path d="M5 6.5v12a2.5 2.5 0 002.5 2.5H16" />
      <circle cx="14" cy="11" r="2.2" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5a4 4 0 01-8 0z" />
      <path d="M8 6H5a3 3 0 003 3.5M16 6h3a3 3 0 01-3 3.5" />
      <path d="M12 13v4M8.5 20h7" />
    </>
  ),
  clan: (
    <>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="M12 8v8M8.5 11.5h7" />
    </>
  ),
  podium: (
    <>
      <path d="M9 21V9h6v12" />
      <path d="M3 21v-7h6" />
      <path d="M15 12h6v9" />
      <path d="M2 21h20" />
      <path d="M12 3.5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 5.6l2-.3z" />
    </>
  ),
  book: (
    <>
      <path d="M4 4.5h6.5A2.5 2.5 0 0113 7v13a2 2 0 00-2-2H4z" />
      <path d="M20 4.5h-6.5A2.5 2.5 0 0011 7v13a2 2 0 012-2h7z" />
    </>
  ),
  probe: (
    <>
      <path d="M12 3c3 2.5 4.5 6 4.5 10l-2 3h-5l-2-3C7.5 9 9 5.5 12 3z" />
      <circle cx="12" cy="10" r="1.8" />
      <path d="M9.5 16l-2.5 4M14.5 16l2.5 4M12 16v5" />
    </>
  ),
  /** Settings: a cog of eight teeth round its hub (the owner's request: the old rays read as a sun). */
  gear: (
    <>
      <path d="M10.2 4.7L10.4 2.1L13.6 2.1L13.8 4.7A7.5 7.5 0 0 1 15.9 5.6L17.9 3.9L20.1 6.1L18.4 8.1A7.5 7.5 0 0 1 19.3 10.2L21.9 10.4L21.9 13.6L19.3 13.8A7.5 7.5 0 0 1 18.4 15.9L20.1 17.9L17.9 20.1L15.9 18.4A7.5 7.5 0 0 1 13.8 19.3L13.6 21.9L10.4 21.9L10.2 19.3A7.5 7.5 0 0 1 8.1 18.4L6.1 20.1L3.9 17.9L5.6 15.9A7.5 7.5 0 0 1 4.7 13.8L2.1 13.6L2.1 10.4L4.7 10.2A7.5 7.5 0 0 1 5.6 8.1L3.9 6.1L6.1 3.9L8.1 5.6A7.5 7.5 0 0 1 10.2 4.7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  comet: (
    <>
      <circle cx="16.5" cy="7.5" r="3.5" />
      <path d="M13.8 10.2L4 20M11.5 7.5L5.5 13.5M16.5 12.5l-6 6" />
    </>
  ),
  // Three sliders (a collection's filters).
  sliders: (
    <>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  list: (
    <>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <path d="M3.5 6l1.4 1.4L7.5 4.8M3.5 12l1.4 1.4 2.6-2.6M3.5 18l1.4 1.4 2.6-2.6" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22" />
    </>
  ),
  station: (
    <>
      <path d="M3 20h18" />
      <path d="M5 20v-5h14v5" />
      <path d="M7.5 15a4.5 4.5 0 019 0" />
      <path d="M12 10.5V6.5l3.5-3" />
    </>
  ),
  back: (
    <>
      <path d="M14.5 5.5L8 12l6.5 6.5" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12M18 6L6 18" />
    </>
  ),
  fuse: (
    <>
      <path d="M5 5l5.5 5.5M19 5l-5.5 5.5M12 13v7" />
      <circle cx="12" cy="11" r="2.4" fill="currentColor" stroke="none" />
    </>
  ),
  sound: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  display: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="2.2" />
      <path d="M9 20h6M12 16.5V20" />
    </>
  ),
  /** Full screen (the home's round button, 2026-12-13): a square's four corners, pointing out. */
  fullscreen: <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />,
  /** Leaving full screen: the same corners, pointing in. */
  fullscreenExit: <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" />,
  /** Ajustes › Controles (2026-12-13): a keyboard, its keys as dots and the space bar. */
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.2" />
      <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M6.5 14h.01M17.5 14h.01M9.5 14h5" />
    </>
  ),
  access: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <circle cx="12" cy="7.4" r="1.3" />
      <path d="M7.6 10.2h8.8M12 10.2v4M12 14.2l-2.4 3.8M12 14.2l2.4 3.8" />
    </>
  ),
  // The waiting room's wait (scaling spec, step 3): a clock face with its two hands.
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </>
  ),
  flip: (
    <>
      <path d="M4.5 10.5a7.6 7.6 0 0 1 13.2-3.6L20 9M20 4.5V9h-4.5" />
      <path d="M19.5 13.5a7.6 7.6 0 0 1-13.2 3.6L4 15M4 19.5V15h4.5" />
    </>
  ),
  cube: (
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </>
  ),
  /** The components (2026-12-04, the approved tutorial demo): a flat-top hex nut with its hole, the piece that drops in
   * the runs. The wrench stays for the «Reparar» and «Mejorar» actions. */
  nut: (
    <>
      <path d="M7.6 4.4h8.8L20.8 12l-4.4 7.6H7.6L3.2 12z" fill="currentColor" stroke="none" opacity=".22" />
      <path d="M7.6 4.4h8.8L20.8 12l-4.4 7.6H7.6L3.2 12z" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  star: (
    <>
      <path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.5l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" strokeLinejoin="round" />
    </>
  ),
  starOn: (
    <>
      <path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.5l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" fill="currentColor" strokeLinejoin="round" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.6" />
      <path d="M8.3 10.5V8a3.7 3.7 0 0 1 7.4 0v2.5" />
    </>
  ),
  play: (
    <>
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />
    </>
  ),
  pause: (
    <>
      <path d="M8.5 6v12M15.5 6v12" />
    </>
  ),
  // The config forms' list actions (polish phase 4).
  plus: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  // «Añadir amigo» (Nov plan A3): a person with a plus.
  addFriend: (
    <>
      <circle cx="9.5" cy="8" r="3.5" />
      <path d="M3 19.5c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M18.5 8v6M15.5 11h6" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5" />
    </>
  ),
  // A computer (the phone notice, 2026-11-27).
  monitor: (
    <>
      <rect x="3.5" y="4.5" width="17" height="11.5" rx="2" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
  // Send to another app or person (the phone notice, 2026-11-27).
  share: (
    <>
      <path d="M12 14.5V4M7.5 8.2 12 3.7l4.5 4.5" />
      <path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H16" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.4" />
      <path d="M15.5 8.5V6.4a1.9 1.9 0 0 0-1.9-1.9H6.4a1.9 1.9 0 0 0-1.9 1.9v7.2a1.9 1.9 0 0 0 1.9 1.9h2.1" />
    </>
  ),
  megaphone: (
    <>
      <path d="M4 10.2v3.6a1.7 1.7 0 0 0 1.7 1.7H8l8.5 4.2V4.3L8 8.5H5.7A1.7 1.7 0 0 0 4 10.2z" />
      <path d="M8.2 15.6l1.3 4.4" />
      <path d="M19.4 9.2a4 4 0 0 1 0 5.6" />
    </>
  ),
  up: (
    <>
      <path d="M6.5 14.5L12 9l5.5 5.5" />
    </>
  ),
  down: (
    <>
      <path d="M6.5 9.5L12 15l5.5-5.5" />
    </>
  ),
  // The Códice's search (1.1, C1): a magnifying glass.
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.2" />
      <path d="M15.2 15.2L20 20" />
    </>
  ),
  next: (
    <>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </>
  ),
  // From one value to the next (2026-11-27, the owner: icons, never «→» as text): «12 [arrow] 15».
  arrow: (
    <>
      <path d="M4.5 12h14" />
      <path d="M13 6.5L18.5 12 13 17.5" />
    </>
  ),
  tick: (
    <>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </>
  ),
  /** «Notas de versión»: a scroll with its lines. */
  scroll: (
    <>
      <path d="M7 4.5h10.5A2.5 2.5 0 0120 7v.5h-3" />
      <path d="M17 7v11.5a2 2 0 01-2 2H6.5A2.5 2.5 0 014 18v-.5h9.5V7A2.5 2.5 0 0016 4.5" />
      <path d="M7 4.5A2.5 2.5 0 004.5 7v8" />
      <path d="M8 9h5M8 12.5h5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
    </>
  ),
  // Installing the game as an app (galaxysurvivor.es plan, PR 3): an arrow down into a tray.
  install: (
    <>
      <path d="M12 3.5v11M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4 15.5v2.8a2.2 2.2 0 002.2 2.2h11.6a2.2 2.2 0 002.2-2.2v-2.8" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

/**
 * An interface icon. `outline` (2026-11-17, the owner: icons on a colour white, «pero que se sigan viendo, añadir un
 * contorno») draws the same strokes twice: a much wider dark copy behind (`.ico-back`, half see-through and shifted down
 * and to the left, a cartoon depth) and the icon on top, so it reads on any tone.
 */
export function Icon({ name, label, className = 'ico', outline = false }: { name: IconName; label?: string; className?: string; outline?: boolean }) {
  return (
    <svg
      className={outline ? `${className} ico-ol` : className}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {outline ? <g className="ico-back">{PATHS[name]}</g> : null}
      {PATHS[name]}
    </svg>
  );
}
