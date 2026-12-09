import { spriteDataUrl } from '../../arena/sprites';
import { copy } from '../../copy/es';
import { type GuideLive, layerMinutes, pct, secs } from '../live';
import type { ChapterBody } from '../model';
import { paintBeacon } from '../paint/diagrams';
import { GuideText } from '../text';
import { GuideCanvas } from '../ui';
import { codexCore, codexEvent } from './links';

// Chapter 4, «Capas y Núcleos» (beta 1.2, G1): the first sector's Núcleo as the example — its phases at the life marks
// the content gives it, its combos, the fall's seconds, the chest that always pays in full and the deep Núcleo that
// comes every few layers. Everything from the published content.

const t = copy.guide.ch.layers;
const PHASE_TONES = ['#ffc94a', '#ff9a3c', '#ff6b7a', '#e05cff'];

export function buildLayers(live: GuideLive): ChapterBody {
  const { content } = live;
  const first = live.sectors[0];
  const boss = first ? content.bosses.find((b) => b.id === first.def.boss) : undefined;
  const phases = boss?.phases ?? [];
  const marks = phases.slice(1).map((p) => `{v:${pct(p.below)}}`);
  const combo = phases.find((p) => p.combo)?.combo ?? null;
  const deep = first?.def.deepBoss ?? null;
  const deepBoss = deep ? content.bosses.find((b) => b.id === deep.boss) : undefined;
  const len = layerMinutes(live.sectors);
  const hold = secs(first?.def.beacon.hold ?? 0);
  const fall = t.fall.lead(secs(content.coreFall.seconds), secs(content.coreFall.deepSeconds));
  const phasesLead = marks.length ? t.phases.lead(marks.join(copy.guide.and)) : '';
  return {
    lead: copy.guide.chapters['layers']!.hook,
    hero: 'generic',
    essentials: t.essentials(len, hold),
    sections: [
      ...(boss && phases.length > 1
        ? [
            {
              slug: 'fases',
              title: t.phases.title,
              icon: 'target' as const,
              place: 'main' as const,
              find: [phasesLead],
              render: () => (
                <>
                  <p className="gd-lead">
                    <GuideText text={phasesLead} />
                  </p>
                  <div className="gd-phases">
                    <div className="gd-phasehead">
                      <img className="gd-portrait" src={spriteDataUrl(boss.sprite, 1)} alt="" draggable={false} />
                      <b>{t.phases.example(boss.name, first!.def.name)}</b>
                    </div>
                    <div className="gd-pline">
                      {phases.map((p, i) => {
                        const to = phases[i + 1]?.below ?? 0;
                        return (
                          <span key={i} style={{ ['--w' as string]: String(Math.max(0.05, p.below - to)), ['--tone' as string]: PHASE_TONES[i % PHASE_TONES.length]! }}>
                            <b>{t.phases.phase(i + 1)}</b>
                            <small>
                              <GuideText text={t.phases.from(pct(p.below))} />
                            </small>
                            <small>{t.phases.attacks(p.patterns.length)}</small>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </>
              ),
            },
          ]
        : []),
      ...(combo
        ? [
            {
              slug: 'combos',
              title: t.combos.title,
              icon: 'alert' as const,
              place: 'main' as const,
              find: [t.combos.lead(combo.every, secs(combo.gap))],
              render: () => (
                <p className="gd-lead">
                  <GuideText text={t.combos.lead(combo.every, secs(combo.gap))} />
                </p>
              ),
            },
          ]
        : []),
      { slug: 'la-caida', title: t.fall.title, icon: 'down', place: 'main', find: [fall], render: () => <p className="gd-lead"><GuideText text={fall} /></p> },
      {
        slug: 'baliza',
        title: copy.guide.ch.run.beacon.title,
        icon: 'shield',
        place: 'main',
        find: [copy.guide.ch.run.beacon.lead(hold)],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={copy.guide.ch.run.beacon.lead(hold)} />
            </p>
            <GuideCanvas className="gd-diag" paint={(x, w, h, s, env) => paintBeacon(x, w, h, s, env, first?.def.beacon.hold ?? 0, boss?.sprite ?? 'hive')} />
          </>
        ),
      },
      { slug: 'el-cofre', title: t.chest.title, icon: 'coin', place: 'side', find: [t.chest.lead], render: () => <p className="gd-text"><GuideText text={t.chest.lead} /></p> },
      ...(deep && deepBoss && first
        ? [
            {
              slug: 'nucleo-profundo',
              title: t.deep.title,
              icon: 'star' as const,
              place: 'aside' as const,
              find: [t.deep.lead(deep.every, deepBoss.name, first.def.name)],
              render: () => (
                <p className="gd-text">
                  <GuideText text={t.deep.lead(deep.every, deepBoss.name, first.def.name)} />
                </p>
              ),
            },
          ]
        : []),
    ],
    tip: t.tip,
    codex: [...live.sectors.slice(0, 2).map(codexCore), codexEvent('bounty')],
  };
}
