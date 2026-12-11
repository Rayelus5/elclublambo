import { HScroll } from '../../ui/HScroll';
import type { GalaxySummary, HangarView } from '@galaxy/shared';
import { activeSets, describeRelic } from '@galaxy/sim';
import { useLiveContent } from '../../api/content';
import { type CSSProperties, useId, useLayoutEffect, useRef, useState } from 'react';
import { useGacha } from '../../api/economy';
import { useSetLoadout, useUnlockSlot } from '../../api/runs';
import { errorText } from '../../auth/useMe';
import { useGalaxyImage } from '../../cards/useGalaxyImage';
import { copy } from '../../copy/es';
import { emitTour } from '../../tour/bus';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { RelicPicker } from '../RelicPicker';
import { RelicSheet } from '../RelicSheet';
import { relicInput } from '../relic-sheet';
import { SetsPanel } from '../SetsPanel';
import { SkillsChip, skillTags } from '../SkillTags';
import { StepHead } from './WherePanel';
import { tierHex } from '../../a11y/color-vision';
import { usePrefs } from '../../settings/prefs';

// Step 3, with what (GDD §8.4): the relic slots along the lobby's foot. A relic is a card with its galaxy as the
// backdrop coming in from the side, edged in its tier's colour: its name, tier and power, and one chip with its powers
// that opens its whole sheet (pressing the card changes the relic); an empty slot asks for one; the next slot shows what opens it (and «Abrir
// ranura» once it is earned); the rest are small locks. The sets the relics make open in their own window.

/** The relic's galaxy as the card's backdrop: big, turned, coming in from the right edge and fading into the card. */
function RelicArt({ seed }: { seed: string }) {
  const { ref, canvas, state } = useGalaxyImage(seed, 96, 180);
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!host.current || !canvas) return;
    host.current.prepend(canvas);
    return () => canvas.remove();
  }, [canvas]);
  return (
    <span ref={ref} className="lobby-slot-art" data-state={state} aria-hidden="true">
      <span ref={host} className="lobby-slot-art-host" />
    </span>
  );
}

/** The next relic slot (M4c-1): what opens it with its bar, then «Abrir ranura» with its dust. */
function NextSlot({ next }: { next: NonNullable<HangarView['nextSlot']> }) {
  const unlock = useUnlockSlot();
  const dust = useGacha().data?.wallet.dust;
  const short = dust === undefined ? null : Math.max(0, next.dust - dust);
  const have = Math.min(next.condition.value, Math.round(next.progress * next.condition.value));
  const condition = copy.hangar.unlock[next.condition.stat](next.condition.value);
  const missing = useId();
  return (
    <li className={`lobby-slot next${next.ready ? ' ready' : ''}`} role="group" aria-label={copy.hangar.slot(next.slot)}>
      <span className="lobby-slot-lock" aria-hidden="true">
        <Icon name="lock" />
      </span>
      <span className="lobby-slot-condition">{condition}</span>
      <span
        className="lobby-slot-bar"
        role="progressbar"
        aria-label={condition}
        aria-valuemin={0}
        aria-valuemax={next.condition.value}
        aria-valuenow={have}
        aria-valuetext={copy.hangar.slotProgress(have, next.condition.value)}
      >
        <i style={{ inlineSize: `${next.progress * 100}%` }} />
      </span>
      <small className="lobby-slot-count">
        {have}/{next.condition.value}
      </small>
      {next.ready ? (
        <>
          <button
            type="button"
            className="lip pill pill-solar small"
            disabled={short === null || short > 0 || unlock.isPending}
            aria-busy={unlock.isPending || undefined}
            aria-describedby={short !== null && short > 0 ? missing : undefined}
            onClick={() => unlock.mutate(next.slot)}
          >
            <span>{copy.hangar.openSlot}</span>
            <small>{copy.collection.levelCost(next.dust)}</small>
          </button>
          {short !== null && short > 0 ? (
            <small className="lobby-slot-short" id={missing}>
              {copy.lab.missing(short, 0)}
            </small>
          ) : null}
        </>
      ) : null}
      {unlock.error ? (
        <small className="field-error" role="alert">
          {errorText(unlock.error, copy.errors)}
        </small>
      ) : null}
    </li>
  );
}

export function RelicStrip({ view }: { view: HangarView }) {
  const colorVision = usePrefs((p) => p.colorVision);
  // The content published on PRE (plan «escáner pro», part D): a retuned relic reads right here too.
  const content = useLiveContent();
  const setLoadout = useSetLoadout();
  const [picking, setPicking] = useState<number | null>(null);
  // The galaxy picked for that slot, shown in its sheet before it is equipped (plan «escáner pro», part D).
  const [preview, setPreview] = useState<GalaxySummary | null>(null);
  const [sets, setSets] = useState(false);
  const ids = view.loadout.map((g) => g?.id ?? null);
  // What flies: the relics in the open slots. A loadout can be longer than them (a slot taken back), and those relics
  // neither stack nor make sets (beta 1.2, M2).
  const equipped = view.loadout.slice(0, view.slots);
  const all = equipped.filter((g): g is GalaxySummary => g !== null).map(relicInput);
  // The same family stacked (GDD §8.6): said when some family has as many relics as the rule starts at.
  const families = all.map((r) => describeRelic(r, all, content).family);
  const stacked = families.some((f) => families.filter((x) => x === f).length >= content.relics.stacking.from);
  const active = activeSets(all, content).length;
  const save = (next: (string | null)[]) => setLoadout.mutate(next, { onSuccess: () => (next.some((x) => x !== null) ? emitTour('hangar:relicEquipped') : undefined) });
  const firstEmpty = view.loadout.findIndex((x, i) => i < view.slots && !x);
  const locked = Math.max(0, view.maxSlots - view.slots - (view.nextSlot ? 1 : 0));

  return (
    <section className="lip panel lobby-relics" aria-labelledby="lobby-relics">
      <header className="lobby-relics-head">
        <StepHead>{copy.lobby.what}</StepHead>
        <span className="lobby-step-sep" aria-hidden="true">
          ·
        </span>
        <h2 id="lobby-relics">{copy.hangar.relics}</h2>
        <button type="button" className={`lip pill small lobby-sets-btn${active ? ' on' : ''}`} aria-haspopup="dialog" onClick={() => setSets(true)}>
          <Icon name="cards" />
          <span>{copy.hangar.sets}</span>
          {active ? <span className="lobby-sets-count">{copy.lobby.setsCount(active)}</span> : null}
        </button>
      </header>
      <HScroll as="ol" className="lobby-slots" label={copy.hangar.relics}>
        {Array.from({ length: view.slots }, (_, i) => {
          const g = view.loadout[i];
          if (!g) {
            return (
              <li key={i} className="lobby-slot empty" data-tour={i === firstEmpty ? 'relic-slot' : undefined}>
                <button type="button" className="lobby-slot-add" onClick={() => setPicking(i)}>
                  <Icon name="plus" outline />
                  <span>{copy.hangar.chooseRelic}</span>
                </button>
              </li>
            );
          }
          const skill = describeRelic(relicInput(g), all, content);
          const names = skillTags(skill, content)
            .filter((x) => x.kind !== 'power')
            .map((x) => x.name);
          return (
            <li key={i} className="lobby-slot filled" role="group" aria-label={copy.hangar.slot(i + 1)} style={{ '--tier': tierHex(g.tier, colorVision) } as CSSProperties}>
              <RelicArt seed={g.seed} />
              <button type="button" className="lobby-slot-swap" onClick={() => setPicking(i)} aria-label={copy.lobby.swapRelic(g.name)} title={copy.lobby.swapRelic(g.name)} />
              <span className="lobby-slot-body">
                <b className="lobby-slot-name">{g.name}</b>
                <span className="lobby-slot-meta">
                  <i aria-hidden="true" />
                  {copy.tiers[g.tier]}
                  <span className="lobby-slot-power">{copy.hangar.power(skill.magnitude)}</span>
                </span>
                <SkillsChip skill={skill} galaxy={g} loadout={equipped} slot={i} content={content} />
                <span className="sr-only">{names.join(', ')}</span>
              </span>
              <button
                type="button"
                className="lobby-slot-remove"
                onClick={() => {
                  const next = [...ids];
                  next[i] = null;
                  save(next);
                }}
                aria-label={copy.hangar.unequip(g.name)}
              >
                <Icon name="close" />
              </button>
            </li>
          );
        })}
        {view.nextSlot ? <NextSlot next={view.nextSlot} /> : null}
        {Array.from({ length: locked }, (_, k) => (
          <li key={`locked-${k}`} className="lobby-slot locked" title={copy.hangar.lockedSlot}>
            <Icon name="lock" />
            <span className="sr-only">{copy.hangar.lockedSlot}</span>
          </li>
        ))}
      </HScroll>
      {stacked ? <p className="lobby-relics-note">{copy.hangar.stacking}</p> : null}
      {setLoadout.error ? (
        <p className="field-error" role="alert">
          {errorText(setLoadout.error, copy.errors)}
        </p>
      ) : null}
      {sets ? (
        <Dialog title={copy.hangar.sets} hideTitle onClose={() => setSets(false)} className="lobby-sets-dialog">
          <SetsPanel relics={all} content={content} />
        </Dialog>
      ) : null}
      {picking !== null && !preview ? (
        <RelicPicker taken={new Set(ids.filter((x): x is string => x !== null && x !== ids[picking]))} onClose={() => setPicking(null)} onPick={setPreview} />
      ) : null}
      {picking !== null && preview ? (
        <RelicSheet
          mode="equip"
          galaxy={preview}
          loadout={equipped}
          slot={picking}
          busy={setLoadout.isPending}
          onBack={() => setPreview(null)}
          onClose={() => {
            setPreview(null);
            setPicking(null);
          }}
          onEquip={() => {
            const next = ids.map((x) => (x === preview.id ? null : x));
            next[picking] = preview.id;
            save(next);
            setPreview(null);
            setPicking(null);
          }}
        />
      ) : null}
    </section>
  );
}
