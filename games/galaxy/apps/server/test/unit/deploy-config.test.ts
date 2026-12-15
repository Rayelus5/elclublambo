import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Registry, collectDefaultMetrics } from '@prometheus-io/client';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from 'yaml';

// PRE wiring of the game (GDD §18.1): the tunnel must route /galaxy to the game's porter BEFORE the catch-all
// pre.elclub.party rule, the containers must be hardened like `web`, and the pipeline must build, deploy and smoke them.
// Since scaling step 4b the game runs as two colors (galaxy-blue, galaxy-green) behind a Caddy porter (galaxy-proxy).
const root = fileURLToPath(new URL('../../../../../../', import.meta.url));
// merge: docker-compose.yml shares the colors' settings with a YAML anchor (`<<: *galaxy`).
const load = (rel: string) => parse(readFileSync(root + rel, 'utf8'), { merge: true });
const COLORS = ['blue', 'green'] as const;
const PORTS = { blue: '127.0.0.1:8081:8080', green: '127.0.0.1:8082:8080' };

type Rule = { hostname?: string; path?: string; service: string };

test('el túnel manda /galaxy al portero del juego antes que la regla general de pre.elclub.party', () => {
  const ingress = load('deploy/preprod/cloudflared/config.yml').ingress as Rule[];
  const galaxy = ingress.findIndex((r) => r.hostname === 'pre.elclub.party' && r.path === '^/galaxy(/|$)');
  const catchAll = ingress.findIndex((r) => r.hostname === 'pre.elclub.party' && r.path === undefined);
  expect(galaxy).toBeGreaterThanOrEqual(0);
  expect(ingress[galaxy]!.service).toBe('http://galaxy-proxy:8080');
  expect(catchAll).toBeGreaterThan(galaxy);
  expect(ingress[catchAll]!.service).toBe('http://web:3000');
});

test('el túnel manda galaxysurvivor.es y www al portero del juego, sin ruta, justo antes del 404 final', () => {
  const ingress = load('deploy/preprod/cloudflared/config.yml').ingress as Rule[];
  const own = ingress.slice(-3, -1);
  expect(own).toEqual([
    { hostname: 'galaxysurvivor.es', service: 'http://galaxy-proxy:8080' },
    { hostname: 'www.galaxysurvivor.es', service: 'http://galaxy-proxy:8080' },
  ]);
  expect(ingress.at(-1)).toEqual({ service: 'http_status:404' });
  // After every pre.elclub.party rule: the old host's order does not change.
  const lastPre = ingress.findLastIndex((r) => r.hostname === 'pre.elclub.party');
  expect(ingress.length - 3).toBeGreaterThan(lastPre);
});

test('el dominio propio va en el environment de compose, con la mudanza hecha, y cada clave está en DEPLOY_PRE', () => {
  const services = load('deploy/preprod/docker-compose.yml').services;
  const guide = readFileSync(root + 'games/galaxy/docs/DEPLOY_PRE.md', 'utf8');
  for (const color of COLORS) {
    const g = services[`galaxy-${color}`];
    // Public values only (never a secret: those live in galaxy.env).
    // The move is on (the owner, 2026-11-17): pre.elclub.party's page loads show the notice and send to the new domain.
    expect(g.environment, color).toEqual({
      GALAXY_CANONICAL_ORIGIN: 'https://galaxysurvivor.es',
      GALAXY_LEGACY_REDIRECT_FROM: 'pre.elclub.party',
      METRICS_PORT: '9464',
      GALAXY_COLOR: color,
    });
    for (const key of Object.keys(g.environment)) expect(guide, key).toContain(`\`${key}\``);
  }
  expect(guide).toContain('## Dominio propio');
});

test('los dos colores del juego están endurecidos, en la red de Supabase y sin construir nada', () => {
  const compose = load('deploy/preprod/docker-compose.yml');
  for (const color of COLORS) {
    const g = compose.services[`galaxy-${color}`];
    // The deploy builds one image per commit and tags it with the color it goes to (desplegar.sh).
    expect(g.image, color).toBe(`elclub-galaxy:${color}`);
    expect(g.build, color).toBeUndefined();
    expect(g.env_file).toBe('${GALAXY_ENV_FILE:-/opt/elclub/pre/galaxy.env}');
    expect(g.ports).toEqual([PORTS[color]]);
    expect(g.networks).toEqual(expect.arrayContaining(['default', 'supabase_default']));
    expect(g.read_only).toBe(true);
    expect(g.tmpfs).toEqual(expect.arrayContaining(['/tmp']));
    expect(g.cap_drop).toEqual(['ALL']);
    expect(g.security_opt).toEqual(expect.arrayContaining(['no-new-privileges:true']));
    expect(g.restart).toBe('unless-stopped');
  }
  // The tunnel finds the porter by name when it serves a request; it never starts it (nor a color) on its own.
  expect(compose.services.cloudflared.depends_on).toEqual(['web']);
});

test('las migraciones de galaxy no están fechadas en el futuro', () => {
  // `supabase db push` (PRE and production) refuses local migrations older than the newest applied one: a galaxy
  // migration dated ahead would break the deploy of any ElClub migration created before that date but merged later.
  const now = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const galaxy = readdirSync(root + 'supabase/migrations').filter((f) => /_galaxy_/.test(f));
  expect(galaxy.length).toBeGreaterThan(0);
  for (const f of galaxy) expect(f.slice(0, 14) <= now, f).toBe(true);
});

test('la imagen instala las dependencias de producción con el lockfile y la caché de pnpm, sin pnpm deploy', () => {
  // M1 deploy: `pnpm deploy --legacy` re-resolved 91 packages online, ~10 s each from the homelab (17 min).
  const dockerfile = readFileSync(root + 'games/galaxy/Dockerfile', 'utf8');
  expect(dockerfile).not.toMatch(/^RUN [^\n]*pnpm[^\n]* deploy /m);
  expect(dockerfile).toMatch(/pnpm install --prod --frozen-lockfile[^\n]*--filter @galaxy\/server/);
  const pnpmRuns = dockerfile.split('\n').filter((l) => /^RUN .*pnpm install/.test(l));
  expect(pnpmRuns.length).toBeGreaterThanOrEqual(2);
  for (const line of pnpmRuns) expect(line, line).toMatch(/--mount=type=cache/);
});

test('el Dockerfile copia el package.json de cada paquete del workspace (si no, --frozen-lockfile falla en PRE)', () => {
  const dockerfile = readFileSync(root + 'games/galaxy/Dockerfile', 'utf8');
  const galaxy = root + 'games/galaxy/';
  const manifests = ['apps', 'packages'].flatMap((dir) =>
    readdirSync(galaxy + dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `${dir}/${d.name}/package.json`)
      .filter((m) => existsSync(galaxy + m)), // pnpm only treats folders with a manifest as workspace projects
  );
  expect(manifests.length).toBeGreaterThan(0);
  for (const m of manifests) {
    const copies = dockerfile.split('\n').filter((l) => l.startsWith('COPY ') && l.includes(m));
    expect(copies.length, m).toBeGreaterThanOrEqual(1); // in the base stage both installs start from
  }
});

// A broken ENV line stops `docker compose build` on PRE, and galaxy-ci never builds the image (landing review, 2026-11-17:
// a literal «\n» instead of a line break). Every ENV instruction, joined over its continuations, is KEY=value pairs.
test('las instrucciones ENV del Dockerfile son pares CLAVE=valor bien partidos', () => {
  const dockerfile = readFileSync(root + 'games/galaxy/Dockerfile', 'utf8');
  const joined = dockerfile.replace(/\\\r?\n\s*/g, ' ');
  const envs = joined.split('\n').filter((l) => l.startsWith('ENV '));
  expect(envs.length).toBeGreaterThan(0);
  for (const line of envs) {
    for (const pair of line.slice(4).trim().split(/\s+/)) expect(pair, line).toMatch(/^[A-Z_][A-Z0-9_]*=[^\s\\]*$/);
  }
  expect(envs.join(' ')).toContain('LANDING_DIST=/app/landing-dist');
});

test('el despliegue construye una imagen por commit, despliega con desplegar.sh y comprueba el color activo', () => {
  const steps = load('.github/workflows/preproduction.yml').jobs.deploy.steps as Array<{ name?: string; run?: string }>;
  const run = (name: string) => steps.find((s) => s.name === name)?.run ?? '';
  expect(run('Build')).toMatch(/^\$COMPOSE build web$/m);
  expect(run('Build')).toContain('docker build -t "elclub-galaxy:$GITHUB_SHA" games/galaxy');
  const restart = run('Restart');
  const deploy = restart.indexOf('bash deploy/preprod/galaxy/desplegar.sh "$GITHUB_SHA"');
  expect(deploy).toBeGreaterThanOrEqual(0);
  // The game first (the porter must exist before the tunnel is pointed at it), then the rest as before.
  expect(restart.indexOf('up -d --no-build web cron cloudflared')).toBeGreaterThan(deploy);
  expect(restart).not.toMatch(/galaxy-(blue|green|proxy)|--no-build[^\n]* galaxy\b/);
  expect(run('Smoke')).toContain('http://127.0.0.1:8080/galaxy/api/health');
  expect(run('Smoke')).toContain('"ok":true');
  expect(run('Smoke')).toContain('/opt/elclub/pre/galaxy/activo');
});

// Scaling step 2 (2026-12-14): Prometheus, Alertmanager, node-exporter and Grafana watch the game in PRE. Only Grafana
// is published, on the home network (3030: the web has 3000); the tunnel never reaches any of them.
const MONITORING = ['prometheus', 'alertmanager', 'node-exporter', 'grafana'];
const monitoring = (rel: string) => load('deploy/preprod/monitoring/' + rel);

describe('la monitorización de PRE', () => {
  test('no publica nada salvo Grafana en el 3030', () => {
    const services = load('deploy/preprod/docker-compose.yml').services;
    for (const name of ['prometheus', 'alertmanager', 'node-exporter', 'ct-stats']) expect(services[name]?.ports, name).toBeUndefined();
    // Bound to the CT's home-network address (GRAFANA_BIND_IP in web.env, never in the repo); 127.0.0.1 when unset.
    expect(services.grafana.ports).toEqual(['${GRAFANA_BIND_IP:-127.0.0.1}:3030:3000']);
    expect(services['galaxy-proxy'].ports).toEqual(['127.0.0.1:8080:8080']);
  });

  test('el túnel nunca lleva a la monitorización', () => {
    const ingress = load('deploy/preprod/cloudflared/config.yml').ingress as Rule[];
    for (const rule of ingress) expect(JSON.stringify(rule)).not.toMatch(/9464|9090|9093|9100|9180|3030|grafana|prometheus|alertmanager/);
  });

  test('Prometheus lee los dos colores del juego y el portero en sus puertos internos', () => {
    const jobs = monitoring('prometheus.yml').scrape_configs as Array<{ job_name: string; static_configs: Array<{ targets: string[]; labels?: Record<string, string> }> }>;
    // Each color carries its name, so an alert can join it with the active color ct-stats publishes.
    expect(jobs.find((j) => j.job_name === 'galaxy')?.static_configs).toEqual([
      { targets: ['galaxy-blue:9464'], labels: { color: 'blue' } },
      { targets: ['galaxy-green:9464'], labels: { color: 'green' } },
    ]);
    expect(jobs.find((j) => j.job_name === 'galaxy-proxy')?.static_configs[0]?.targets).toEqual(['galaxy-proxy:9180']);
    const services = load('deploy/preprod/docker-compose.yml').services;
    for (const color of COLORS) expect(services[`galaxy-${color}`].environment.METRICS_PORT).toBe('9464');
  });

  test('cada alerta tiene su resumen en castellano', () => {
    const rules = (monitoring('rules.yml').groups as Array<{ rules: Array<{ annotations: { summary: string; description: string } }> }>).flatMap((g) => g.rules);
    expect(rules.map((r) => r.annotations.summary).sort()).toEqual(
      [
        'El juego no responde',
        'El juego va justo de CPU',
        'El juego va a tirones',
        'Las respuestas van lentas',
        'Salas llenas',
        'Sala de espera activa',
        'La base de datos no da abasto',
        'Poca memoria',
        'Disco casi lleno',
        'Las cifras del contenedor no se actualizan',
        'El portero del juego no responde',
        'El color activo del juego no responde',
        'Los dos colores del juego siguen en marcha',
      ].sort(),
    );
    // Labels ({{ $labels.x }}) are filled in by Prometheus; the rest is one sentence with no final period.
    for (const r of rules) expect(r.annotations.description.replace(/\{\{[^}]*\}\}/g, 'x'), r.annotations.summary).toMatch(/^[^.]+[^.\s]$/);
  });

  test('el tablero y las alertas solo usan métricas del juego que existen', () => {
    const source = readFileSync(root + 'games/galaxy/apps/server/src/metrics.ts', 'utf8');
    const used = [readFileSync(root + 'deploy/preprod/monitoring/rules.yml', 'utf8'), readFileSync(root + 'deploy/preprod/monitoring/grafana/dashboards/galaxy.json', 'utf8')]
      .join('\n')
      .match(/galaxy_[a-z0-9_]+/g)!
      .map((m) => m.replace(/_(bucket|count|sum)$/, ''));
    expect(used.length).toBeGreaterThan(10);
    for (const name of new Set(used)) expect(source, name).toContain(`'${name}'`);
  });

  test('el tablero y las alertas solo usan métricas de Node que la librería da', async () => {
    const registry = new Registry();
    collectDefaultMetrics({ register: registry });
    const given = new Set((await registry.getMetricsAsJSON()).map((m) => m.name));
    const used = [readFileSync(root + 'deploy/preprod/monitoring/rules.yml', 'utf8'), readFileSync(root + 'deploy/preprod/monitoring/grafana/dashboards/galaxy.json', 'utf8')]
      .join('\n')
      .match(/\b(nodejs|process)_[a-z0-9_]+/g)!
      .map((m) => m.replace(/_(bucket|count|sum)$/, ''));
    expect(used).toContain('nodejs_eventloop_lag_p99_seconds');
    for (const name of new Set(used)) expect(given.has(name), name).toBe(true);
  });

  test('Grafana encuentra todas las carpetas de provisión que busca al arrancar', () => {
    for (const dir of ['datasources', 'dashboards', 'plugins', 'alerting']) {
      expect(existsSync(root + 'deploy/preprod/monitoring/grafana/provisioning/' + dir), dir).toBe(true);
    }
  });

  test('Alertmanager no abre su puerto de clúster, porque hay uno solo', () => {
    expect(load('deploy/preprod/docker-compose.yml').services.alertmanager.command).toEqual(expect.arrayContaining(['--cluster.listen-address=']));
  });

  test('las PR que solo tocan el despliegue pasan sus pruebas', () => {
    const ci = load('.github/workflows/monitoring-check.yml');
    for (const p of ['deploy/**', 'docs/deploy/**', 'games/galaxy/docs/DEPLOY_PRE.md', '.github/workflows/preproduction.yml']) {
      expect(ci.on.pull_request.paths, p).toContain(p);
    }
    const runs = JSON.stringify(ci.jobs);
    expect(runs).toContain('vitest run tests/unit/deploy');
    expect(runs).toContain('apps/server/test/unit/deploy-config.test.ts apps/server/test/unit/ct-stats.test.ts');
  });

  test('el tablero apunta a la fuente de datos de Prometheus', () => {
    const uid = (monitoring('grafana/provisioning/datasources/prometheus.yml').datasources as Array<{ uid: string }>)[0]!.uid;
    const dash = JSON.parse(readFileSync(root + 'deploy/preprod/monitoring/grafana/dashboards/galaxy.json', 'utf8')) as { title: string; panels: Array<{ title: string; datasource: { uid: string } }> };
    expect(dash.title).toBe('Galaxy Survivor');
    // The referee's step is milliseconds, never a share drawn as a percent.
    const referee = dash.panels.find((p) => JSON.stringify(p).includes('galaxy_referee_step_p99_ms')) as unknown as {
      targets: Array<{ refId: string; expr: string }>;
      fieldConfig: { defaults: { unit: string }; overrides: Array<{ matcher: { id: string; options: string }; properties: Array<{ id: string; value: unknown }> }> };
    };
    const step = referee.targets.find((t) => t.expr.includes('galaxy_referee_step_p99_ms'))!;
    expect(step.expr).not.toContain('/ 1000');
    const unit = referee.fieldConfig.overrides.find((o) => o.matcher.options === step.refId)?.properties.find((p) => p.id === 'unit')?.value ?? referee.fieldConfig.defaults.unit;
    expect(unit).toBe('ms');
    for (const p of dash.panels) {
      expect(p.datasource.uid, p.title).toBe(uid);
      expect(p.title, p.title).not.toMatch(/[.:·—→]|\/\//);
    }
  });

  test('las imágenes van fijadas, con memoria limitada y sin privilegios', () => {
    const services = load('deploy/preprod/docker-compose.yml').services;
    for (const name of MONITORING) {
      const s = services[name];
      expect(s, name).toBeDefined();
      expect(s.image, name).toMatch(/:v?\d+\.\d+\.\d+$/);
      expect(s.mem_limit, name).toBeDefined();
      expect(s.cap_drop, name).toEqual(['ALL']);
      expect(s.security_opt, name).toEqual(expect.arrayContaining(['no-new-privileges:true']));
      expect(s.restart, name).toBe('unless-stopped');
    }
    expect(services.prometheus.mem_limit).toBe('512m');
    // Grafana uses ~270 MB of its own on PRE. On ext4 the files it reads count in its limit too: at 512 MB the kernel
    // killed it on both starts of 2026-12-15.
    expect(services.grafana.mem_limit).toBe('768m');
    expect(services.prometheus.command).toEqual(expect.arrayContaining(['--storage.tsdb.retention.time=30d']));
  });

  test('Grafana solo arranca el conector de Prometheus', () => {
    // Each bundled data source runs its own process; the only one provisioned is Prometheus.
    const grafana = load('deploy/preprod/docker-compose.yml').services.grafana;
    const off = String(grafana.environment.GF_PLUGINS_DISABLE_PLUGINS ?? '').split(',');
    expect(off).toEqual([
      'cloudwatch',
      'elasticsearch',
      'grafana-azure-monitor-datasource',
      'grafana-postgresql-datasource',
      'grafana-pyroscope-datasource',
      'influxdb',
      'jaeger',
      'loki',
      'mssql',
      'mysql',
      'opentsdb',
      'stackdriver',
      'tempo',
      'zipkin',
    ]);
    const sources = monitoring('grafana/provisioning/datasources/prometheus.yml').datasources as Array<{ type: string }>;
    for (const s of sources) expect(off).not.toContain(s.type);
    // CI starts the real image with that list and counts the processes: the docs do not say whether they stop.
    const ci = readFileSync(root + '.github/workflows/monitoring-check.yml', 'utf8');
    expect(ci).toContain(grafana.image);
    expect(ci).toContain('GF_PLUGINS_DISABLE_PLUGINS');
  });

  test('los secretos viven en el servidor y nunca en el repo', () => {
    const services = load('deploy/preprod/docker-compose.yml').services;
    // Not required by compose (a missing file must never stop the game's deploy); the Monitoring step checks it.
    expect(services.grafana.env_file).toEqual([{ path: '/opt/elclub/pre/monitoring.env', required: false }]);
    expect(services.grafana.environment).toMatchObject({ GF_USERS_ALLOW_SIGN_UP: 'false', GF_AUTH_ANONYMOUS_ENABLED: 'false' });
    expect(services.alertmanager.volumes).toEqual(expect.arrayContaining(['/opt/elclub/pre/alertmanager/discord-webhook:/etc/alertmanager/discord-webhook:ro']));
    // The runner (gh-runner) only checks the webhook exists: the folder lets it through (710) but never list or read it.
    const guide = readFileSync(root + 'games/galaxy/docs/DEPLOY_PRE.md', 'utf8');
    expect(guide).toContain('install -d -m 710 -o root -g gh-runner /opt/elclub/pre/alertmanager');
    expect(guide).not.toContain('mkdir -p /opt/elclub/pre/alertmanager');
    expect(guide).toContain('runuser -u gh-runner -- test -s /opt/elclub/pre/alertmanager/discord-webhook');
    for (const f of ['alertmanager.yml', 'prometheus.yml', 'rules.yml']) {
      expect(readFileSync(root + 'deploy/preprod/monitoring/' + f, 'utf8'), f).not.toMatch(/discord(app)?\.com\/api\/webhooks|192\.168\./);
    }
  });

  test('CI comprueba la configuración con las mismas imágenes que corren en PRE', () => {
    const services = load('deploy/preprod/docker-compose.yml').services;
    const ci = readFileSync(root + '.github/workflows/monitoring-check.yml', 'utf8');
    expect(ci).toContain(`${services.prometheus.image} check config`);
    expect(ci).toContain(`${services.prometheus.image} test rules rules.test.yml`);
    expect(ci).toContain(`${services.alertmanager.image} check-config`);
  });

  test('el despliegue levanta la monitorización después de comprobar el juego, sin que pueda frenarlo', () => {
    const steps = load('.github/workflows/preproduction.yml').jobs.deploy.steps as Array<{ name?: string; run?: string }>;
    const names = steps.map((s) => s.name);
    const restart = steps.find((s) => s.name === 'Restart')?.run ?? '';
    const mon = steps.find((s) => s.name === 'Monitoring')?.run ?? '';
    expect(restart).not.toMatch(/prometheus|alertmanager|node-exporter|ct-stats|grafana/);
    expect(names.indexOf('Monitoring')).toBeGreaterThan(names.indexOf('Smoke'));
    expect(mon).toContain('test -s /opt/elclub/pre/monitoring.env');
    expect(mon).toContain('test -s /opt/elclub/pre/alertmanager/discord-webhook');
    expect(mon).toMatch(/up -d --no-build prometheus alertmanager node-exporter ct-stats grafana/);
    expect(mon).toMatch(/--force-recreate prometheus alertmanager ct-stats/);
  });

  test('la memoria y la CPU del contenedor salen de su cgroup, no de lxcfs', () => {
    // lxcfs answers /proc for the reader's cgroup: node-exporter (64 MB limit) would see its own memory.
    const services = load('deploy/preprod/docker-compose.yml').services;
    const ct = services['ct-stats'];
    expect(ct.image).toBe(services['node-exporter'].image);
    expect(ct.volumes).toEqual(
      expect.arrayContaining(['./monitoring/ct-stats.sh:/ct-stats.sh:ro', '/proc/meminfo:/ct/meminfo:ro', '/sys/fs/cgroup:/ct/cgroup:ro', 'node-textfile:/textfile']),
    );
    // The porter's state folder, read-only: activar.sh swaps `activo` with a rename, which a single-file mount would miss.
    expect(ct.volumes).toContain('/opt/elclub/pre/galaxy:/galaxy:ro');
    // Only an unlimited reader sees the container's own limit in lxcfs' MemTotal.
    expect(ct.mem_limit).toBeUndefined();
    expect(ct.pids_limit).toBeGreaterThan(0);
    expect(ct.read_only).toBe(true);
    expect(ct.cap_drop).toEqual(['ALL']);
    const ne = services['node-exporter'];
    expect(ne.volumes).toEqual(expect.arrayContaining(['node-textfile:/textfile:ro']));
    expect(ne.command).toEqual(expect.arrayContaining(['--path.procfs=/host/proc', '--collector.textfile.directory=/textfile', '--no-collector.meminfo']));
    const rules = (monitoring('rules.yml').groups as Array<{ rules: Array<{ alert: string; expr: string }> }>).flatMap((g) => g.rules);
    expect(rules.find((r) => r.alert === 'ContenedorMemoria')?.expr).toMatch(/ct_memory_used_bytes.*\/.*ct_memory_limit_bytes/);
    expect(JSON.stringify(rules)).not.toMatch(/node_memory_|ct_memory_working_set/);
    const board = readFileSync(root + 'deploy/preprod/monitoring/grafana/dashboards/galaxy.json', 'utf8');
    expect(board).toContain('ct_memory_used_bytes');
    expect(board).not.toMatch(/node_memory_|node_cpu_|ct_memory_working_set/);
  });
});

// Scaling step 4b (2026-12-14): blue/green deploys. Two colors of the game, one active, behind a Caddy porter that keeps
// a room's requests on the color in the player's gs_srv cookie and the rest on the active one (deploy/preprod/galaxy).
describe('los despliegues sin cortes', () => {
  // .gitattributes keeps it LF; a Windows checkout made before that rule may still have CRLF.
  const caddyfile = readFileSync(root + 'deploy/preprod/galaxy/Caddyfile', 'utf8').replace(/\r\n/g, '\n');

  test('el portero conserva los sockets al recargar más tiempo que el drenaje', async () => {
    const { DRAIN_MAX_MS } = await import('../../src/drain');
    const delays = [...caddyfile.matchAll(/^\s*stream_close_delay (\d+)m$/gm)].map((m) => Number(m[1]) * 60_000);
    // Both kinds of route (a room's color and the active one) keep their sockets.
    expect(delays.length).toBe(2);
    for (const d of delays) expect(d).toBeGreaterThan(DRAIN_MAX_MS);
    expect(caddyfile).toMatch(/^:8080 \{\n\s*import \/etc\/caddy\/estado\/rutas\.caddy\n\}$/m);
    // A database hiccup makes the game's health answer 503: an active health check would close the whole site.
    expect(caddyfile).not.toMatch(/health_uri|health_interval/);
  });

  test('el portero no publica nada salvo 127.0.0.1:8080, y está endurecido', () => {
    const p = load('deploy/preprod/docker-compose.yml').services['galaxy-proxy'];
    expect(p.image).toMatch(/^caddy:\d+\.\d+\.\d+-alpine$/);
    expect(p.ports).toEqual(['127.0.0.1:8080:8080']);
    // Its routes and Caddyfile live on the host (activar.sh writes them), so a reload never needs a new container.
    expect(p.volumes).toEqual(['/opt/elclub/pre/galaxy:/etc/caddy/estado:ro']);
    expect(p.command).toEqual(['caddy', 'run', '--config', '/etc/caddy/estado/Caddyfile', '--adapter', 'caddyfile']);
    expect(p.read_only).toBe(true);
    expect(p.tmpfs).toEqual(expect.arrayContaining(['/data', '/config']));
    expect(p.cap_drop).toEqual(['ALL']);
    expect(p.cap_add).toEqual(['NET_BIND_SERVICE']);
    expect(p.security_opt).toEqual(expect.arrayContaining(['no-new-privileges:true']));
    // Every player's sockets pass through it (live, queue and play, ~64–80 KB each in Caddy), plus the old ones kept
    // for up to 45 min after a reload; its compose definition only applies when it is created, so it starts roomy.
    expect(p.mem_limit).toBe('512m');
    expect(p.restart).toBe('unless-stopped');
    // Never started with a color: a compose `up` of the porter must not bring a color up.
    expect(p.depends_on).toBeUndefined();
    // Metrics (9180) and the admin API (2019) stay inside.
    expect(caddyfile).toMatch(/^\s*admin localhost:2019$/m);
    expect(caddyfile).toMatch(/^:9180 \{\n\s*metrics\n\}$/m);
  });

  test('compose tiene dos colores iguales salvo color y puerto, y ningún servicio galaxy suelto', () => {
    const services = load('deploy/preprod/docker-compose.yml').services;
    expect(services.galaxy).toBeUndefined();
    const { blue, green } = { blue: { ...services['galaxy-blue'] }, green: { ...services['galaxy-green'] } };
    for (const s of [blue, green]) {
      // The old color drains for up to 40 min after a SIGTERM; compose's own stop (a manual `down`) waits 2 min.
      expect(s.stop_grace_period).toBe('2m');
    }
    // Only the deploy drains (desplegar.sh sends the SIGTERM itself): `docker stop`, a Docker upgrade or a reboot of the
    // CT send SIGINT, which shuts down at once and saves the runs' logs, as before the colors.
    for (const s of [blue, green]) expect(s.stop_signal).toBe('SIGINT');
    expect(readFileSync(root + 'deploy/preprod/galaxy/desplegar.sh', 'utf8')).toContain('docker kill -s TERM "$(C "$ACTIVO")"');
    const strip = (s: Record<string, unknown>) => ({ ...s, image: null, ports: null, environment: { ...(s.environment as object), GALAXY_COLOR: null } });
    expect(strip(blue)).toEqual(strip(green));
  });

  test('las skills y las guías ya no nombran el contenedor viejo', () => {
    const files = [
      ...readdirSync(root + '.claude/skills', { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith('galaxy-'))
        .map((d) => `.claude/skills/${d.name}/SKILL.md`),
      'games/galaxy/AGENTS.md',
      'games/galaxy/docs/BRIEF.md',
      'games/galaxy/docs/CONTENIDO.md',
      'docs/deploy/preproduccion-homelab.md',
    ];
    for (const f of files) expect(readFileSync(root + f, 'utf8'), f).not.toMatch(/elclub-pre-galaxy-1|galaxy:8080/);
    // The deploy guide names it only where it says how the first deploy retires it.
    const guide = readFileSync(root + 'games/galaxy/docs/DEPLOY_PRE.md', 'utf8');
    const old = guide.split('\n').filter((l) => l.includes('elclub-pre-galaxy-1'));
    expect(old.length).toBeGreaterThan(0);
    for (const l of old) expect(l, l).toMatch(/primer despliegue|antiguo|viejo/i);
  });

  test('la guía ya no manda usar el servicio galaxy, que ya no existe', () => {
    const guide = readFileSync(root + 'games/galaxy/docs/DEPLOY_PRE.md', 'utf8').split('\n');
    const stale = guide.filter((l) => /\b(logs|up|restart|stop|recreate)\b[^`\n]* galaxy(?![-\w])|servicio `galaxy`/.test(l));
    expect(stale).toEqual([]);
    // A change of galaxy.env or of the compose reaches the game with a deploy, never by recreating a color in place.
    expect(guide.join('\n')).toMatch(/desplegar\.sh recarga/);
  });

  test('el túnel solo se recrea cuando cambia su configuración', () => {
    const steps = load('.github/workflows/preproduction.yml').jobs.deploy.steps as Array<{ name?: string; run?: string }>;
    const restart = steps.find((s) => s.name === 'Restart')?.run ?? '';
    // Recreating it drops every player's socket for seconds: only when its single bind-mounted file changed.
    expect(restart).not.toContain('--force-recreate cron cloudflared');
    expect(restart).toContain('sha256sum deploy/preprod/cloudflared/config.yml');
    expect(restart).toMatch(/then\n\s*\$COMPOSE up -d --no-build --force-recreate cloudflared\n/);
    expect(restart).toMatch(/^\s*\$COMPOSE up -d --no-build --force-recreate cron$/m);
  });

  test('el tablero suma los dos colores', () => {
    const dash = JSON.parse(readFileSync(root + 'deploy/preprod/monitoring/grafana/dashboards/galaxy.json', 'utf8')) as {
      panels: Array<{ title: string; targets?: Array<{ expr: string }> }>;
    };
    const exprs = dash.panels.flatMap((p) => (p.targets ?? []).map((t) => [p.title, t.expr] as const)).filter(([, e]) => e.includes('job="galaxy"'));
    expect(exprs.length).toBeGreaterThan(20);
    // While one color drains both report: every number is the sum (or the top, for caps and delays) of the two.
    for (const [title, e] of exprs) expect(e, title).toMatch(/^(sum|max|topk)\b/);
  });
});
