import { copy } from '../../copy/es';
import { type Action, type Keybinds, useKeybinds } from '../../settings/keybinds';
import { Icon } from '../../ui/Icon';
import { KeyCapLabel } from '../../ui/KeyCap';
import { type GuideLive, secs } from '../live';
import type { ChapterBody } from '../model';
import { GuideText } from '../text';
import { GuideLink } from '../ui';
import { codexCore, codexRecord, codexSector } from './links';

// Chapter 1, «Primeros pasos» (beta 1.2, G1): the player's own keys (as they are bound now), the dash with its live
// charges and recharge, the view and the first hour. «Cambiar en Controles» opens Ajustes on the controls themselves.

const t = copy.guide.ch.start;
const actions = copy.settings.controlActions;

/** Where the controls are changed: Ajustes, its run tab, scrolled to «Controles». */
export const CONTROLS_HREF = '/ajustes?seccion=incursion#controles';

function Keys({ codes }: { codes: (string | null)[] }) {
  const bound = codes.filter((c): c is string => !!c);
  return (
    <span className="gd-keys">
      {bound.map((c) => (
        <kbd key={c} className="gd-key">
          <KeyCapLabel code={c} />
        </kbd>
      ))}
    </span>
  );
}

function Controls() {
  // The keys as they are now: a change in Ajustes shows here at once.
  const binds: Keybinds = useKeybinds();
  const first = (a: Action) => binds[a][0];
  const second = (a: Action) => binds[a][1];
  const moves = ['up', 'left', 'down', 'right'] as const;
  const rows: { what: string; keys: (string | null)[][] }[] = [
    { what: t.controls.move, keys: [moves.map(first), moves.map(second)] },
    { what: actions.dash, keys: [[first('dash')], [second('dash')]] },
    { what: t.controls.pick, keys: [(['pick1', 'pick2', 'pick3'] as const).map(first)] },
    { what: actions.confirm, keys: [[first('confirm')], [second('confirm')]] },
    { what: actions.pause, keys: [[first('pause')], [second('pause')]] },
    { what: actions.mark, keys: [[first('mark')], [second('mark')]] },
  ];
  return (
    <>
      <p className="gd-lead">{t.controls.lead}</p>
      <ul className="gd-controls">
        {rows.map((r) => {
          const sets = r.keys.filter((k) => k.some(Boolean));
          return (
            <li key={r.what}>
              <b>{r.what}</b>
              <span className="gd-keysets">
                {sets.map((k, i) => (
                  <span key={i} className="gd-keyset">
                    {i > 0 ? <i>{t.controls.or}</i> : null}
                    <Keys codes={k} />
                  </span>
                ))}
              </span>
            </li>
          );
        })}
        {copy.settings.controlFixed.map((f) => (
          <li key={f.what}>
            <b>{f.what}</b>
            <span className="gd-keysets">
              <kbd className="gd-key gd-keywide">{f.keys}</kbd>
            </span>
          </li>
        ))}
      </ul>
      <GuideLink className="lip pill gd-cta gd-rebind" to={CONTROLS_HREF}>
        <Icon name="sliders" />
        {t.controls.change}
      </GuideLink>
    </>
  );
}

export function buildStart(live: GuideLive): ChapterBody {
  const dash = live.content.dash;
  const dashLine = t.dash.lead(dash.charges, secs(dash.recharge));
  return {
    lead: copy.guide.chapters['start']!.hook,
    hero: 'generic',
    essentials: t.essentials,
    sections: [
      { slug: 'controles', title: t.controls.title, icon: 'gear', place: 'main', find: [t.controls.lead, t.controls.change], render: () => <Controls /> },
      { slug: 'dash', title: t.dash.title, icon: 'shield', place: 'main', find: [dashLine], render: () => <p className="gd-lead"><GuideText text={dashLine} /></p> },
      { slug: 'vista', title: t.view.title, icon: 'search', place: 'main', find: [t.view.lead], render: () => <p className="gd-lead">{t.view.lead}</p> },
      {
        slug: 'primera-hora',
        title: t.firstHour.title,
        icon: 'compass',
        place: 'side',
        find: t.firstHour.steps,
        render: () => (
          <ol className="gd-steps">
            {t.firstHour.steps.map((s, i) => (
              <li key={s}>
                <em>{i + 1}</em>
                <span>
                  <GuideText text={s} />
                </span>
              </li>
            ))}
          </ol>
        ),
      },
    ],
    tip: t.tip,
    codex: [
      ...live.content.probes.slice(0, 1).map((p) => codexRecord('probes', p.id, p.name)),
      ...live.sectors.slice(0, 1).flatMap((s) => [codexSector(s), codexCore(s)]),
    ],
  };
}
