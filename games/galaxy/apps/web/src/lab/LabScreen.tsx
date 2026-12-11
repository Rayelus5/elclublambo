import type { LabNodeView, LabView } from '@galaxy/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLab, useUpgradeLabNode } from '../api/lab';
import { errorText } from '../auth/useMe';
import { copy, fmt } from '../copy/es';
import { Resource } from '../hub/WalletBar';
import { Icon, type IconName } from '../ui/Icon';
import { resourceLook } from '../ui/resources';
import { labIconUrl } from './icons';
import { BackLink } from '../ui/BackLink';
import { Dialog } from '../ui/Dialog';
import { useReducedMotion } from '../ui/motion';
import { LabBoard } from './board/LabBoard';
import { Redshift, useRedshiftShown } from './Redshift';
import { useMusicScene } from '../audio/music';

// The Laboratorio (GDD §10.6, DESIGN_SYSTEM §8 octies): a lab blueprint with four branches, each a tree: a node's item
// holds the list of the nodes it opens. Each node says
// what it adds per level and now, shows its pips and offers its next level with the cost; a closed one says which node
// opens it. Closed until the room is repaired in the station.

const t = copy.lab;
const BRANCHES = ['probe', 'relics', 'station', 'extraction'] as const;
const BRANCH_ICON: Record<(typeof BRANCHES)[number], IconName> = { probe: 'probe', relics: 'cards', station: 'station', extraction: 'radar' };
// What the lab costs, drawn as everywhere else (DESIGN_SYSTEM §2.1 «Recursos»).
const DUST = resourceLook('dust');
const COMPONENTS = resourceLook('components');

/** The nodes each node opens, in config order (a node whose requirement is not in the branch is a root). */
function childrenOf(nodes: LabNodeView[]): { roots: LabNodeView[]; kids: Map<string, LabNodeView[]> } {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string, LabNodeView[]>();
  const roots: LabNodeView[] = [];
  for (const n of nodes) {
    if (n.requires && ids.has(n.requires)) kids.set(n.requires, [...(kids.get(n.requires) ?? []), n]);
    else roots.push(n);
  }
  return { roots, kids };
}

function NodeIcon({ node }: { node: LabNodeView }) {
  const url = labIconUrl(node.id);
  if (!url) {
    return (
      <span className="lab-node-icon">
        <Icon name={BRANCH_ICON[node.branch]} />
      </span>
    );
  }
  return <span className="lab-node-art" aria-hidden="true" data-art={node.id} style={{ backgroundImage: `url(${url})` }} />;
}

function NodeCard({ node, view, names, upgrade }: { node: LabNodeView; view: LabView; names: Map<string, string>; upgrade: ReturnType<typeof useUpgradeLabNode> }) {
  const next = node.next;
  const short = next ? { dust: Math.max(0, next.dust - view.wallet.dust), components: Math.max(0, next.components - (view.wallet['components'] ?? 0)) } : null;
  const affordable = short !== null && short.dust === 0 && short.components === 0;
  return (
    <div className={`lab-node${node.unlocked ? '' : ' locked'}${next ? '' : ' maxed'}`}>
      <NodeIcon node={node} />
      <div className="lab-node-body">
        <b>{node.name}</b>
        <small>{t.effect(node.effect, node.per)}</small>
        <div className="lab-node-level">
          <span>{t.level(node.level, node.max)}</span>
          <span className="level-pips" aria-hidden="true">
            {Array.from({ length: node.max }, (_, i) => (
              <i key={i} className={i < node.level ? 'on' : undefined} />
            ))}
          </span>
        </div>
        {node.level > 0 ? <small className="lab-node-now">{t.now(node.effect, node.per * node.level)}</small> : null}
        {!node.unlocked ? (
          <span className="lab-need">
            <Icon name="lock" />
            <span>{t.needs(names.get(node.requires ?? '') ?? node.requires ?? '')}</span>
          </span>
        ) : !next ? (
          <span className="lab-node-max">
            <Icon name="check" />
            <span>{t.maxed}</span>
          </span>
        ) : (
          <>
            <button
              type="button"
              className="lip pill pill-solar lab-buy"
              disabled={!affordable || upgrade.isPending}
              aria-busy={(upgrade.isPending && upgrade.variables?.node === node.id) || undefined}
              onClick={() => upgrade.mutate({ node: node.id, level: node.level + 1 })}
            >
              <span className="lab-buy-text">{t.upgrade(node.level + 1)}</span>
              <span className="lab-cost" aria-hidden="true">
                <span className={short && short.dust > 0 ? 'short' : undefined}>
                  <Icon name={DUST.icon} />
                  {fmt(next.dust)}
                </span>
                {next.components > 0 ? (
                  <span className={short && short.components > 0 ? 'short' : undefined}>
                    <Icon name={COMPONENTS.icon} />
                    {fmt(next.components)}
                  </span>
                ) : null}
              </span>
              <span className="sr-only">{t.cost(next.dust, next.components)}</span>
            </button>
            {short && !affordable ? <p className="panel-note">{t.missing(short.dust, short.components)}</p> : null}
          </>
        )}
      </div>
    </div>
  );
}

/** A node and, inside its item, the list of the nodes it opens (a tree the connectors follow). */
function NodeItem(props: { node: LabNodeView; kids: Map<string, LabNodeView[]>; view: LabView; names: Map<string, string>; upgrade: ReturnType<typeof useUpgradeLabNode>; depth: number }) {
  const { node, kids, depth } = props;
  const children = depth < 8 ? (kids.get(node.id) ?? []) : [];
  return (
    <li>
      <NodeCard node={node} view={props.view} names={props.names} upgrade={props.upgrade} />
      {children.length > 0 ? (
        <ul className="lab-children">
          {children.map((c) => (
            <NodeItem key={c.id} {...props} node={c} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function LabScreen() {
  // The lab plays the station's piece in the OST (lote 1.1).
  useMusicScene({ kind: 'station' });
  const lab = useLab();
  const upgrade = useUpgradeLabNode();
  const reduced = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const [redshift, setRedshift] = useState(false);
  const redshiftShown = useRedshiftShown();
  // The whiteboard by default (shop and lab plan, F3); the list stays one press away (and in the address).
  const list = params.get('vista') === 'lista';
  const v = lab.data;
  const names = new Map((v?.nodes ?? []).map((n) => [n.id, n.name]));
  return (
    <div className={`screen-root lab-root${list ? '' : ' board'}`}>
      <div className="lab">
        <header className="collection-bar">
          <BackLink fallback="/estacion" />
          <h1>{t.title}</h1>
          {v && v.open ? (
            <div className="tabs lab-views" role="group" aria-label={t.board.viewsLabel}>
              {(['board', 'list'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={(k === 'list') === list} onClick={() => setParams(k === 'list' ? { vista: 'lista' } : {}, { replace: true })}>
                  {t.board.views[k]}
                </button>
              ))}
            </div>
          ) : null}
          <div className="lip panel hud" data-tour="lab-hud">
            {v ? (
              <>
                <Resource kind="dust" amount={v.wallet.dust} label={copy.hub.resource.dust(v.wallet.dust)} />
                <Resource kind="components" amount={v.wallet['components'] ?? 0} label={copy.station.resource.components(v.wallet['components'] ?? 0)} />
              </>
            ) : (
              <span className="res pending" role="img" aria-label={copy.loading}>
                ⠋⠙⠹
              </span>
            )}
          </div>
        </header>
        {lab.error || upgrade.error ? (
          <p className="field-error" role="alert">
            {errorText((upgrade.error ?? lab.error)!, copy.errors)}
          </p>
        ) : null}
        {v && !v.open ? (
          <div className="lip panel lab-closed">
            <p>{copy.errors.lab_closed}</p>
            <Link to="/estacion" className="lip pill pill-solar">
              <Icon name="station" />
              <span>{t.goStation}</span>
            </Link>
          </div>
        ) : null}
        {v && v.open && !list ? (
          <LabBoard
            view={v}
            reduced={reduced}
            pending={upgrade.isPending}
            onUpgrade={(n) => upgrade.mutate({ node: n.id, level: n.level + 1, ...(n.core === 'season' && v.season ? { season: v.season.id } : {}) })}
            onRedshift={redshiftShown ? () => setRedshift(true) : null}
          />
        ) : null}
        {v && v.open && list ? (
          <div className="lab-tree">
            {BRANCHES.map((branch) => (
              <section key={branch} className={`lab-branch b-${branch}`} aria-labelledby={`lab-${branch}`}>
                <h2 id={`lab-${branch}`}>
                  <Icon name={BRANCH_ICON[branch]} />
                  {t.branches[branch]}
                </h2>
                {(() => {
                  const nodes = v.nodes.filter((n) => n.branch === branch);
                  const have = nodes.reduce((a, n) => a + n.level, 0);
                  const all = nodes.reduce((a, n) => a + n.max, 0);
                  return (
                    <div className="lab-progress">
                      <span className="lab-progress-bar" role="progressbar" aria-label={t.branchProgress(t.branches[branch])} aria-valuemin={0} aria-valuemax={all} aria-valuenow={have}>
                        <i style={{ inlineSize: `${all > 0 ? (have / all) * 100 : 0}%` }} />
                      </span>
                      <small>{t.levelsOf(have, all)}</small>
                    </div>
                  );
                })()}
                {(() => {
                  const tree = childrenOf(v.nodes.filter((n) => n.branch === branch));
                  return (
                    <ul aria-label={t.branches[branch]} className="lab-roots">
                      {tree.roots.map((node) => (
                        <NodeItem key={node.id} node={node} kids={tree.kids} view={v} names={names} upgrade={upgrade} depth={0} />
                      ))}
                    </ul>
                  );
                })()}
              </section>
            ))}
          </div>
        ) : null}
        {list || (v && !v.open) ? <Redshift /> : null}
        {redshift ? (
          <Dialog title={t.board.redshift} onClose={() => setRedshift(false)} className="lab-redshift-dialog">
            <Redshift />
          </Dialog>
        ) : null}
      </div>
    </div>
  );
}

export default LabScreen;
