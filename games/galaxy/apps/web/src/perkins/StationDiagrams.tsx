import { type CSSProperties, useEffect } from 'react';
import { copy } from '../copy/es';
import { roomSheetUrl } from '../station/art';
import { Icon, type IconName } from '../ui/Icon';
import { useReducedMotion } from '../ui/motion';
import { resourceIcon } from '../ui/resources';
import { playPerkins } from './perkins-sfx';

// The station chapter's two pictures (tutorial v2, the approved demo), shown inside PERKINS's wide card:
// - the cycle: a run gives material, the refinery turns it into components, and the components repair and upgrade the
//   rooms, level up probes and pay the Laboratorio. Each piece lights up in turn with a soft pop, and what flows
//   between them runs along its link in the colour of what it carries;
// - material against components, side by side in their colours: where each comes from and what it is for.
// With reduced motion everything is lit at once and silent.

const c = copy.tour.station.cycle;
const v = copy.tour.station.vs;

/** How long each piece waits before lighting up, in steps of the sequence. */
const STEP_MS = 260;
const FIRST_MS = 350;
/** The pops follow the pieces as they light up: the four nodes, then the three uses (the links are silent). */
const POPS = [0, 2, 4, 6, 8, 9, 10];

interface Node {
  key: string;
  label: string;
  tone: string;
  icon?: IconName;
  art?: string;
}

export function CycleDiagram() {
  const reduced = useReducedMotion();
  const nodes: Node[] = [
    { key: 'run', label: c.run, tone: 'run', icon: 'probe' },
    { key: 'material', label: c.material, tone: 'material', icon: resourceIcon('material') },
    { key: 'refinery', label: c.refinery, tone: 'refinery', art: roomSheetUrl('refinery', 'working', 1) },
    { key: 'components', label: c.components, tone: 'components', icon: resourceIcon('components') },
  ];
  const uses: [IconName, string][] = [
    ['wrench', c.uses.rooms],
    ['probe', c.uses.probes],
    ['gear', c.uses.lab],
  ];
  useEffect(() => {
    if (reduced) return;
    const ids = POPS.map((n) => setTimeout(() => playPerkins('pop'), FIRST_MS + n * STEP_MS));
    return () => ids.forEach(clearTimeout);
  }, [reduced]);
  const at = (n: number) => ({ '--at': `${FIRST_MS + n * STEP_MS}ms` }) as CSSProperties;
  return (
    <div className="pk-cycle" role="img" aria-label={c.label}>
      {nodes.map((node, i) => (
        <div key={node.key} className="pk-cycle-step">
          <div className={`pk-node t-${node.tone}`} style={at(i * 2)}>
            {node.art ? <i className="pk-node-art" style={{ backgroundImage: `url(${node.art})` }} /> : <Icon name={node.icon!} />}
            <b>{node.label}</b>
          </div>
          <i className={`pk-flow t-${i < 2 ? 'material' : 'components'}`} style={at(i * 2 + 1)} />
        </div>
      ))}
      <ul className="pk-uses">
        {uses.map(([icon, label], i) => (
          <li key={label} style={at(8 + i)}>
            <Icon name={icon} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MaterialVsComponents() {
  return (
    <div className="pk-vs">
      {(['material', 'components'] as const).map((kind) => (
        <section key={kind} className={`pk-vs-side t-${kind}`}>
          <h4>
            <Icon name={resourceIcon(kind)} />
            {v[kind].title}
          </h4>
          <ul>
            {v[kind].points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
