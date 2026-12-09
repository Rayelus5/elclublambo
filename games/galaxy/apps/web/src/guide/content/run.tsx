import type { WeaponDef } from '@galaxy/sim';
import { spriteDataUrl } from '../../arena/sprites';
import { copy } from '../../copy/es';
import { useKeybinds } from '../../settings/keybinds';
import { Icon } from '../../ui/Icon';
import { KeyCapLabel } from '../../ui/KeyCap';
import { type GuideLive, layerMinutes, secs } from '../live';
import type { ChapterBody } from '../model';
import { CHAPTER_ART } from '../paint/art';
import { paintGenericHero } from '../paint/heroes';
import { GuideText } from '../text';
import { GuideCanvas, GuideLink } from '../ui';
import { codexRecord, codexSection } from './links';

// Chapter 2, «La incursión» (beta 1.2, G1): moving while the probe shoots, levelling up (with the player's own keys
// and three real weapons as cards), the layers' length from the live content and the pay. The beacon is chapter 4's.

const t = copy.guide.ch.run;

/** The weapons a run offers as new ones (not evolutions, not starting variants). */
export const baseWeapons = (live: GuideLive): WeaponDef[] => live.content.weapons.filter((w) => !w.evolution && !w.variant);

function LevelUp({ weapons }: { weapons: WeaponDef[] }) {
  const binds = useKeybinds();
  const picks = (['pick1', 'pick2', 'pick3'] as const).map((a) => binds[a][0]);
  return (
    <div className="gd-picks">
      {weapons.slice(0, 3).map((w, i) => (
        <div key={w.id} className={`gd-pick${i === 1 ? ' gd-on' : ''}`}>
          <img src={spriteDataUrl(w.icon, 3)} alt="" draggable={false} />
          <b>{w.name}</b>
          {picks[i] ? (
            <kbd className="gd-key">
              <KeyCapLabel code={picks[i]!} />
            </kbd>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function buildRun(live: GuideLive): ChapterBody {
  const len = layerMinutes(live.sectors);
  const weapons = baseWeapons(live);
  const tone = '#bfe3ff';
  return {
    lead: copy.guide.chapters['run']!.hook,
    hero: 'generic',
    essentials: t.essentials(secs(live.content.dash.recharge)),
    sections: [
      {
        slug: 'como-se-juega',
        title: t.play.title,
        icon: 'probe',
        place: 'main',
        find: [t.play.lead],
        render: () => (
          <>
            <p className="gd-lead">{t.play.lead}</p>
            <GuideCanvas className="gd-diag" unit={66} paint={(x, w, h, s, env) => paintGenericHero(x, w, h, s, env, tone, CHAPTER_ART['run']!, 'run-play', 0.5)} />
          </>
        ),
      },
      {
        slug: 'subir-de-nivel',
        title: t.levelUp.title,
        icon: 'up',
        place: 'main',
        find: [t.levelUp.lead],
        render: () => (
          <>
            <p className="gd-lead">
              <GuideText text={t.levelUp.lead} />
            </p>
            <LevelUp weapons={weapons} />
          </>
        ),
      },
      { slug: 'capas', title: t.layers.title, icon: 'list', place: 'main', find: [t.layers.lead(len)], render: () => <p className="gd-lead"><GuideText text={t.layers.lead(len)} /></p> },
      { slug: 'la-pausa', title: t.pause.title, icon: 'pause', place: 'main', isNew: true, find: [t.pause.lead], render: () => <p className="gd-lead"><GuideText text={t.pause.lead} /></p> },
      {
        slug: 'al-terminar',
        title: t.end.title,
        icon: 'coin',
        place: 'side',
        find: [t.end.lead],
        render: () => (
          <>
            <p className="gd-text">
              <GuideText text={t.end.lead} />
            </p>
            <GuideLink className="gd-link" to="/guia/botin">
              <b>{t.end.link}</b>
              <span />
              <Icon name="next" />
            </GuideLink>
          </>
        ),
      },
    ],
    tip: t.tip,
    codex: [...weapons.slice(0, 2).map((w) => codexRecord('arsenal', w.id, w.name)), codexSection('arsenal', 'arsenal')],
  };
}
