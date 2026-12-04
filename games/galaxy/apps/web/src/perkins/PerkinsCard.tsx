import { type HTMLAttributes, type ReactNode, type Ref, useEffect, useMemo } from 'react';
import { copy } from '../copy/es';
import { Icon } from '../ui/Icon';
import { useReducedMotion } from '../ui/motion';
import { playPerkins } from './perkins-sfx';
import { type PerkinsMood, PerkinsPortrait } from './Portrait';
import { parseRich, richSlice } from './rich';
import { RichText, richPlain } from './RichText';
import { useTypewriter } from './useTypewriter';

// PERKINS's card (tutorial v2, DESIGN_SYSTEM «PERKINS y el tutorial»): his animated portrait, his name, the chapter's
// name (never a counter), a text that types itself out with resource chips and keywords in colour, an optional extra
// (a diagram), the hint of an action step and its buttons. A press on the text or on the main button finishes the
// typing; the next press does the button's job. The whole text is there for a screen reader from the start, and it
// also holds the card's size, so the card never grows while it types. The tour, the tips, the briefing and the radio
// all speak through it.

export interface PerkinsButton {
  label: string;
  onClick: () => void;
}

export interface PerkinsCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Rich text (perkins/rich.ts). */
  text: string;
  chapter?: string;
  hint?: ReactNode;
  extra?: ReactNode;
  size?: 'normal' | 'compact' | 'wide';
  next?: PerkinsButton;
  /** The main button, to focus it (a modal step). */
  nextRef?: Ref<HTMLButtonElement>;
  secondary?: PerkinsButton;
  /** His face once the text is out (idle unless he is pleased or thinking). */
  doneMood?: PerkinsMood;
  /** His voice: the blip on arriving and the typing (off for a card that is only shown again). */
  voice?: boolean;
  /** The whole text is out (typed or finished by a press); may be called again, it only says so. */
  onDone?: () => void;
  ref?: Ref<HTMLDivElement>;
}

export function PerkinsCard({ text, chapter, hint, extra, size = 'normal', next, nextRef, secondary, doneMood = 'idle', voice = true, onDone, className = '', ref, ...rest }: PerkinsCardProps) {
  const reduced = useReducedMotion();
  const parts = useMemo(() => parseRich(text), [text]);
  const plain = useMemo(() => richPlain(parts), [parts]);
  const { shown, done, finish } = useTypewriter(parts, { instant: reduced, voice });
  const typed = useMemo(() => richSlice(parts, shown), [parts, shown]);

  useEffect(() => {
    if (voice) playPerkins('appear');
  }, [voice, text]);
  useEffect(() => {
    if (done) onDone?.();
  }, [done, onDone]);

  const press = (b: PerkinsButton) => () => {
    if (!done) {
      finish();
      return;
    }
    if (voice) playPerkins('next');
    b.onClick();
  };

  return (
    <div ref={ref} className={`pk-card ${size} ${className}`} {...rest}>
      <span className="pk-por" aria-hidden="true">
        <PerkinsPortrait mood={done ? doneMood : 'talk'} />
      </span>
      <div className="pk-body">
        <div className="pk-head">
          <b className="pk-who">{copy.perkins.name}</b>
          {chapter ? <span className="pk-chap">{chapter}</span> : null}
        </div>
        {/* A press on the text finishes it: a shortcut for the pointer, the main button does it for the keyboard. */}
        <p className="pk-text" onClick={done ? undefined : finish}>
          <span className="sr-only">{plain}</span>
          <span className="pk-ghost" aria-hidden="true">
            <RichText parts={parts} />
          </span>
          <span className="pk-typed" aria-hidden="true">
            <RichText parts={typed} />
            {done ? null : <i className="pk-caret" />}
          </span>
        </p>
        {extra}
        {hint ? (
          <p className="pk-hint">
            <span className="pk-hand" aria-hidden="true">
              <Icon name="target" />
            </span>
            {hint}
          </p>
        ) : null}
        {next || secondary ? (
          <div className="pk-actions">
            {secondary ? (
              <button type="button" className="lip pill small pk-secondary" onClick={secondary.onClick}>
                {secondary.label}
              </button>
            ) : (
              <span />
            )}
            {next ? (
              <button type="button" className="lip pill small pill-solar pk-next" onClick={press(next)} ref={nextRef}>
                {next.label}
                <Icon name="next" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
