import type { Content, RelicSkill } from '@galaxy/sim';
import { useState } from 'react';
import { singularityOf } from '../api/content-read';
import { copy } from '../copy/es';
import { RelicSheet } from './RelicSheet';
import type { SheetGalaxy } from './relic-sheet';

// A relic's skills (the owner: «no se muestran las habilidades… permitir pulsar en cada tag», then «en una sola»): its
// passive (from the galaxy's type), its element (palette), its phenomenon, a mythic's own power (plan «rareza Mítica»
// M2, with its time from the live content) and its power, behind one chip. The chip opens the relic's whole sheet
// (plan «lote 1.1», PR1: «the skills chip is thin, it opens a text-only dialog»): the card in 3D and every power, told
// with the loadout it is in — its sets, its stacking, which passive an echo copies now.

const h = copy.hangar;
const i = h.skillInfo;

type Kind = keyof typeof i.kinds;
export interface SkillTag {
  kind: Kind;
  id: string;
  name: string;
  text: string;
  extra?: string;
}

export function skillTags(skill: RelicSkill, content: Content): SkillTag[] {
  const tags: SkillTag[] = [
    {
      kind: 'family',
      id: skill.family,
      name: h.families[skill.family],
      text: i.family[skill.family],
      ...(skill.family === 'echo' && skill.copies ? { extra: i.echoCopies(h.families[skill.copies]) } : {}),
    },
  ];
  if (skill.element) tags.push({ kind: 'element', id: skill.element, name: h.elements[skill.element], text: i.element[skill.element] });
  if (skill.phenomenon) tags.push({ kind: 'phenomenon', id: skill.phenomenon, name: h.phenomena[skill.phenomenon], text: i.phenomenon[skill.phenomenon] });
  if (skill.mythic) tags.push({ kind: 'mythic', id: 'singularity', name: i.mythicName, text: i.singularity(singularityOf(content).cooldown) });
  tags.push({ kind: 'power', id: 'power', name: h.power(skill.magnitude), text: i.power });
  return tags;
}

/**
 * A relic's powers in one chip (the owner: «todas las etiquetas… en una sola»): its passive's name and how many more
 * it has. Pressing it opens the relic's sheet, told among the relics of `loadout` from its `slot`.
 */
export function SkillsChip({
  skill,
  galaxy,
  loadout,
  slot,
  content,
}: {
  skill: RelicSkill;
  galaxy: SheetGalaxy;
  /** The relics equipped now, by slot. */
  loadout: readonly (SheetGalaxy | null)[];
  /** The slot it is in. */
  slot: number;
  content: Content;
}) {
  const [open, setOpen] = useState(false);
  const tags = skillTags(skill, content).filter((x) => x.kind !== 'power');
  const first = tags[0]!;
  return (
    <>
      <button type="button" className="skills-chip" aria-haspopup="dialog" aria-label={i.open(galaxy.name)} title={i.open(galaxy.name)} onClick={() => setOpen(true)}>
        <span className="skills-chip-name">{first.name}</span>
        {tags.length > 1 ? <span className="skills-chip-more">+{tags.length - 1}</span> : null}
      </button>
      {open ? <RelicSheet mode="view" galaxy={galaxy} loadout={loadout} slot={slot} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
