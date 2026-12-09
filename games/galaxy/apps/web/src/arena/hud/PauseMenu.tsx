import { useState } from 'react';
import { copy } from '../../copy/es';
import { PauseReader } from '../../guide/PauseReader';
import { type PauseFocus, pauseGuideSeen } from '../../guide/pause';
import { SettingsPanel, type SettingsTab } from '../../settings/SettingsPanel';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';

// Pause (GDD §5.2): continue, the Guide (beta 1.2, G2: read in the pause itself, from what is in front of the player),
// the same settings as the home menu (the same tabs; help waits for the menu), and abandoning the run — a retreat that
// pays half, so it asks first.

export function PauseMenu({
  manualAim,
  onManualAim,
  onResume,
  onAbandon,
  onSkipTutorial,
  onDebug,
  title = copy.arena.pause,
  abandonBody = copy.arena.abandonBody,
  guide,
}: {
  manualAim: boolean;
  onManualAim: (on: boolean) => void;
  onResume: () => void;
  onAbandon: () => void;
  /** In the tutorial's run: leave the tutorial and keep playing (polish phase 3). */
  onSkipTutorial?: () => void;
  /** The admin debug mode (2026-11-15), solo runs only: opens its side panel. */
  onDebug?: () => void;
  /** Co-op (multiplayer plan): the world does not stop, so it is a menu, and abandoning says what it means there. */
  title?: string;
  abandonBody?: string;
  /** Solo runs (their world stops): the Guide's reader, opened on what fits the run's moment. */
  guide?: PauseFocus;
}) {
  const [confirming, setConfirming] = useState(false);
  const [settings, setSettingsOpen] = useState(false);
  const [reading, setReading] = useState(false);
  /** Back from the reader: the focus returns to the Guide's button. */
  const [read, setRead] = useState(false);
  const [seen, setSeen] = useState(pauseGuideSeen);
  const [tab, setTab] = useState<SettingsTab>('sonido');
  if (confirming) {
    return (
      <Dialog title={copy.arena.abandon} role="alertdialog" onClose={() => setConfirming(false)} className="pause confirm">
        <p>{abandonBody}</p>
        <div className="modal-actions">
          <button type="button" className="lip pill" onClick={() => setConfirming(false)} data-autofocus>
            {copy.arena.keepPlaying}
          </button>
          <button type="button" className="lip pill danger" onClick={onAbandon}>
            {copy.arena.abandonConfirm}
          </button>
        </div>
      </Dialog>
    );
  }
  if (reading && guide) {
    return (
      <PauseReader
        focus={guide}
        onBack={() => {
          setReading(false);
          setRead(true);
          setSeen(true);
        }}
        onResume={onResume}
      />
    );
  }
  if (settings) {
    return (
      <Dialog title={copy.settings.title} onClose={onResume} className="pause pause-settings">
        {/* The same tabs as the home menu, so everything fits without scrolling on a 1280×720 screen. */}
        <SettingsPanel tab={tab} onTab={setTab} inRun aim={manualAim} onAim={onManualAim} />
        <div className="modal-actions">
          <button type="button" className="lip pill" onClick={() => setSettingsOpen(false)} data-autofocus>
            {copy.settings.back}
          </button>
          <button type="button" className="lip pill pill-solar" onClick={onResume}>
            {copy.arena.resume}
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={title} onClose={onResume} className="pause">
      <div className="pause-actions">
        <button type="button" className="lip pill pill-solar pause-resume" onClick={onResume} data-autofocus={read ? undefined : true}>
          {copy.arena.resume}
        </button>
        {guide ? (
          <button type="button" className={`lip pill gd-pzguide${seen ? '' : ' gd-fresh'}`} onClick={() => setReading(true)} data-autofocus={read ? true : undefined}>
            <Icon name="book" />
            <span>{copy.guide.reader.open}</span>
            {seen ? null : <em>{copy.guide.reader.fresh}</em>}
          </button>
        ) : null}
        <button type="button" className="lip pill" onClick={() => setSettingsOpen(true)}>
          <Icon name="gear" />
          <span>{copy.settings.title}</span>
        </button>
        {onDebug ? (
          <button type="button" className="lip pill" onClick={onDebug}>
            {copy.arena.debug.open}
          </button>
        ) : null}
        {onSkipTutorial ? (
          <button type="button" className="lip pill" onClick={onSkipTutorial}>
            {copy.tour.skip}
          </button>
        ) : null}
        <button type="button" className="lip pill danger" onClick={() => setConfirming(true)}>
          {copy.arena.abandon}
        </button>
      </div>
    </Dialog>
  );
}
