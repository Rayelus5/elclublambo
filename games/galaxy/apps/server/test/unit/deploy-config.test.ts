import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Registry, collectDefaultMetrics } from '@prometheus-io/client';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from 'yaml';

// PRE wiring of the game (GDD §18.1): the tunnel must route /galaxy to the game container BEFORE the catch-all
// pre.elclub.party rule, the container must be hardened like `web`, and the pipeline must build, restart and smoke it.
const root = fileURLToPath(new URL('../../../../../../', import.meta.url));
const load = (rel: string) => parse(readFileSync(root + rel, 'utf8'));

type Rule = { hostname?: string; path?: string; service: string };

test('el túnel manda /galaxy al contenedor galaxy antes que la regla general de pre.elclub.party', () => {
  const ingress = load('deploy/preprod/cloudflared/config.yml').ingress as Rule[];
  const galaxy = ingress.findIndex((r) => r.hostname === 'pre.elclub.party' && r.path === '^/galaxy(/|$)');
  const catchAll = ingress.findIndex((r) => r.hostname === 'pre.elclub.party' && r.path === undefined);
  expect(galaxy).toBeGreaterThanOrEqual(0);
  expect(ingress[galaxy]!.service).toBe('http://galaxy:8080');
  expect(catchAll).toBeGreaterThan(galaxy);
  expect(ingress[catchAll]!.service).toBe('http://web:3000');
});

test('el túnel manda galaxysurvivor.es y www al contenedor galaxy, sin ruta, justo antes del 404 final', () => {
  const ingress = load('deploy/preprod/cloudflared/config.yml').ingress as Rule[];
  const own = ingress.slice(-3, -1);
  expect(own).toEqual([
    { hostname: 'galaxysurvivor.es', service: 'http://galaxy:8080' },
    { hostname: 'www.galaxysurvivor.es', service: 'http://galaxy:8080' },
  ]);
  expect(ingress.at(-1)).toEqual({ service: 'http_status:404' });
  // After every pre.elclub.party rule: the old host's order does not change.
  const lastPre = ingress.findLastIndex((r) => r.hostname === 'pre.elclub.party');
  expect(ingress.length - 3).toBeGreaterThan(lastPre);
});

test('el dominio propio va en el environment de compose, con la mudanza hecha, y cada clave está en DEPLOY_PRE', () => {
  const g = load('deploy/preprod/docker-compose.yml').services.galaxy;
  // Public values only (never a secret: those live in galaxy.env).
  // The move is on (the owner, 2026-11-17): pre.elclub.party's page loads show the notice and send to the new domain.
  expect(g.environment).toEqual({ GALAXY_CANONICAL_ORIGIN: 'https://galaxysurvivor.es', GALAXY_LEGACY_REDIRECT_FROM: 'pre.elclub.party', METRICS_PORT: '9464' });
  const guide = readFileSync(root + 'games/galaxy/docs/DEPLOY_PRE.md', 'utf8');
  for (const key of Object.keys(g.environment)) expect(guide, key).toContain(`\`${key}\``);
  expect(guide).toContain('## Dominio propio');
});

test('el servicio galaxy de compose está endurecido y en la red de Supabase', () => {
  const compose = load('deploy/preprod/docker-compose.yml');
  const g = compose.services.galaxy;
  expect(g.build.context).toBe('../../games/galaxy');
  expect(g.env_file).toBe('${GALAXY_ENV_FILE:-/opt/elclub/pre/galaxy.env}');
  expect(g.ports).toEqual(['127.0.0.1:8080:8080']);
  expect(g.networks).toEqual(expect.arrayContaining(['default', 'supabase_default']));
  expect(g.read_only).toBe(true);
  expect(g.tmpfs).toEqual(expect.arrayContaining(['/tmp']));
  expect(g.cap_drop).toEqual(['ALL']);
  expect(g.security_opt).toEqual(expect.arrayContaining(['no-new-privileges:true']));
  expect(g.restart).toBe('unless-stopped');
  expect(compose.services.cloudflared.depends_on).toEqual(expect.arrayContaining(['web', 'galaxy']));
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

test('el pipeline de PRE construye, reinicia y comprueba galaxy', () => {
  const steps = load('.github/workflows/preproduction.yml').jobs.deploy.steps as Array<{ name?: string; run?: string }>;
  const run = (name: string) => steps.find((s) => s.name === name)?.run ?? '';
  expect(run('Build')).toMatch(/\$COMPOSE build web galaxy/);
  expect(run('Restart')).toMatch(/up -d --no-build web galaxy cron cloudflared/);
  expect(run('Restart')).not.toMatch(/--force-recreate[^\n]*galaxy/);
  expect(run('Smoke')).toContain('http://127.0.0.1:8080/galaxy/api/health');
  expect(run('Smoke')).toContain('"ok":true');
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
    expect(services.galaxy.ports).toEqual(['127.0.0.1:8080:8080']);
  });

  test('el túnel nunca lleva a la monitorización', () => {
    const ingress = load('deploy/preprod/cloudflared/config.yml').ingress as Rule[];
    for (const rule of ingress) expect(JSON.stringify(rule)).not.toMatch(/9464|9090|9093|9100|3030|grafana|prometheus|alertmanager/);
  });

  test('Prometheus lee el juego en su puerto interno', () => {
    const jobs = monitoring('prometheus.yml').scrape_configs as Array<{ job_name: string; static_configs: Array<{ targets: string[] }> }>;
    expect(jobs.find((j) => j.job_name === 'galaxy')?.static_configs[0]?.targets).toEqual(['galaxy:9464']);
    expect(load('deploy/preprod/docker-compose.yml').services.galaxy.environment.METRICS_PORT).toBe('9464');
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
    // Grafana 13 uses ~180 MB of its own on PRE; at 256 MB it hit its limit thousands of times while starting (2026-12-14).
    expect(services.grafana.mem_limit).toBe('512m');
    expect(services.prometheus.command).toEqual(expect.arrayContaining(['--storage.tsdb.retention.time=30d']));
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
    // Only an unlimited reader sees the container's own limit in lxcfs' MemTotal.
    expect(ct.mem_limit).toBeUndefined();
    expect(ct.pids_limit).toBeGreaterThan(0);
    expect(ct.read_only).toBe(true);
    expect(ct.cap_drop).toEqual(['ALL']);
    const ne = services['node-exporter'];
    expect(ne.volumes).toEqual(expect.arrayContaining(['node-textfile:/textfile:ro']));
    expect(ne.command).toEqual(expect.arrayContaining(['--path.procfs=/host/proc', '--collector.textfile.directory=/textfile', '--no-collector.meminfo']));
    const rules = (monitoring('rules.yml').groups as Array<{ rules: Array<{ alert: string; expr: string }> }>).flatMap((g) => g.rules);
    expect(rules.find((r) => r.alert === 'ContenedorMemoria')?.expr).toMatch(/ct_memory_working_set_bytes.*\/.*ct_memory_limit_bytes/);
    expect(JSON.stringify(rules)).not.toContain('node_memory_');
    expect(readFileSync(root + 'deploy/preprod/monitoring/grafana/dashboards/galaxy.json', 'utf8')).not.toMatch(/node_memory_|node_cpu_/);
  });
});
