import { DEFAULT_CONTENT, type SimEvent } from '@galaxy/sim';
import { expect, test } from 'vitest';
import {
  ALERT_MS,
  type CommsLine,
  CUT_MS,
  createComms,
  MERGE_MS,
  noticesFor,
  OUT_MS,
  RADIO_MS,
  radioFor,
  radioLine,
  STALE_MS,
  typedAt,
  typingMs,
} from '../src/arena/notices';
import { copy } from '../src/copy/es';
import { parseRich } from '../src/perkins/rich';
import { richPlain } from '../src/perkins/RichText';

// PERKINS's channel in a run (lote 1.1, the owner's demo «perkins»): what happens in the run, said by him one card at a
// time under the HUD. Alerts (ALERTA, BOTÍN, AVISO) and his radio share one queue: an alert cuts the radio and the radio
// picks up after it, loot within 1.5 s joins one card, the radio never cuts an alert, the channel's clock stops while
// the cards or the pause are open, and with the alerts off the radio still talks. Only my own pickups speak (in a group,
// the others' are theirs); the Static's warning is the HUD's pill alone.

const t = copy.arena.notices;
const boss = DEFAULT_CONTENT.bosses[0]!;
const plain = (s: string) => richPlain(parseRich(s));

test('cada suceso de la partida tiene su aviso, en texto rico y con su canal', () => {
  const events: SimEvent[] = [
    { t: 'layer', layer: 3 },
    { t: 'bossSpawn', boss: boss.id, layer: 3 },
    { t: 'beaconOpen', x: 0, y: 0 } as SimEvent,
    { t: 'satellite', what: 'appear', x: 0, y: 0 },
    { t: 'pickup', probe: 0, kind: 'signal', value: 2 },
  ];
  expect(noticesFor(events, 0, DEFAULT_CONTENT)).toEqual([
    { kind: 'info', text: t.layer(3) },
    { kind: 'danger', text: t.boss(boss.name) },
    { kind: 'info', text: t.beacon },
    { kind: 'info', text: t.satellite },
    { kind: 'loot', text: t.loot.signal.title, tail: t.loot.signal.tail, loot: { signal: 2 } },
  ]);
  // Rich: the Núcleo's name is a keyword in its tone, and nothing of the markup is left in what is read.
  expect(parseRich(t.boss(boss.name)).some((p) => p.t === 'kw' && p.v === boss.name)).toBe(true);
  expect(plain(t.layer(3))).not.toMatch(/[[\]|]/);
});

test('un nombre del contenido nunca rompe el texto rico', () => {
  const content = { ...DEFAULT_CONTENT, bosses: [{ ...boss, name: 'El [[Raro|uv]] {res:coins:9}' }, ...DEFAULT_CONTENT.bosses.slice(1)] };
  const [line] = noticesFor([{ t: 'bossSpawn', boss: boss.id, layer: 1 }], 0, content);
  const parts = parseRich(line!.text);
  expect(parts.filter((p) => p.t === 'res')).toEqual([]);
  expect(parts.some((p) => p.t === 'kw' && p.v === 'El Raro uv res:coins:9')).toBe(true);
});

test('en grupo, solo mi señal', () => {
  const events: SimEvent[] = [
    { t: 'pickup', probe: 1, kind: 'signal', value: 1 },
    { t: 'pickup', probe: 0, kind: 'coin', value: 1 },
  ];
  expect(noticesFor(events, 0, DEFAULT_CONTENT)).toEqual([]);
});

// Beta 1.2: the Static's warning was said twice, by the HUD's pill and by an alert on the channel. Only the pill says it
// now (arena/hud/Hud.tsx), mine or a teammate's.
test('la Estática no sale en el canal: la avisa solo la pastilla del HUD', () => {
  const events: SimEvent[] = [
    { t: 'static', probe: 0, what: 'warn' },
    { t: 'static', probe: 0, what: 'start' },
    { t: 'static', probe: 1, what: 'warn' },
  ];
  expect(noticesFor(events, 0, DEFAULT_CONTENT)).toEqual([]);
});

// In-run events (2026-11-16): one comes, what it dropped, or that it was lost; the whole group hears them. The amounts
// are the event's, never written in the copy.
test('los eventos dicen que llegan, lo que sueltan con sus cantidades y si se pierden', () => {
  const events: SimEvent[] = [
    { t: 'worldEvent', kind: 'wreck', what: 'appear', x: 0, y: 0 },
    { t: 'worldEvent', kind: 'wreck', what: 'done', x: 0, y: 0, coins: 18, dust: 7, components: 1 },
    { t: 'worldEvent', kind: 'capsule', what: 'done', x: 0, y: 0, coins: 8, dust: 0, components: 0 },
    { t: 'worldEvent', kind: 'bounty', what: 'fail', x: 0, y: 0 },
    { t: 'worldEvent', kind: 'bounty', what: 'end', x: 0, y: 0 },
  ];
  expect(noticesFor(events, 1, DEFAULT_CONTENT)).toEqual([
    { kind: 'info', text: t.event.wreck },
    { kind: 'loot', text: t.loot.wreck.title, tail: t.loot.wreck.tail, loot: { coins: 18, dust: 7, components: 1 } },
    { kind: 'loot', text: t.loot.capsule.title, tail: t.loot.capsule.tail, loot: { coins: 8 } },
    { kind: 'info', text: t.eventFail.bounty },
  ]);
});

test('un peligro avisa con el nombre de su sector y no dice nada al terminar', () => {
  const events: SimEvent[] = [
    { t: 'worldEvent', kind: 'meteors', what: 'appear', x: 0, y: 0 },
    { t: 'worldEvent', kind: 'meteors', what: 'done', x: 0, y: 0 },
    { t: 'worldEvent', kind: 'ambush', what: 'appear', x: 0, y: 0 },
  ];
  expect(noticesFor(events, 0, DEFAULT_CONTENT, 'broken-forge')).toEqual([
    { kind: 'danger', text: t.hazard.meteors(copy.arena.events.bySector['broken-forge']!.meteors!) },
    { kind: 'danger', text: t.hazard.ambush() },
  ]);
  expect(noticesFor(events.slice(0, 1), 0, DEFAULT_CONTENT, 'outer-nebula')[0]!.text).toBe(t.hazard.meteors(copy.arena.events.meteors.name));
});

test('PERKINS tiene una línea de radio para el Núcleo, la baliza, el satélite, cada evento y cada capa', () => {
  const events: SimEvent[] = [
    { t: 'bossSpawn', boss: 'glacier', layer: 1 },
    { t: 'bossSpawn', boss: 'no-such-core', layer: 1 },
    { t: 'beaconOpen', x: 0, y: 0 } as SimEvent,
    { t: 'satellite', what: 'appear', x: 0, y: 0 },
    { t: 'worldEvent', kind: 'storm', what: 'appear', x: 0, y: 0 },
    { t: 'layer', layer: 2 },
    { t: 'kill', x: 0, y: 0, enemy: 'mite', elite: false },
  ];
  expect(radioFor(events, DEFAULT_CONTENT)).toEqual([
    { id: 'boss:glacier', text: copy.arena.radio.bosses['glacier'] },
    { id: 'boss', text: copy.arena.radio.boss },
    { id: 'beacon', text: copy.arena.radio.beacon },
    { id: 'satellite', text: copy.arena.radio.satellite },
    { id: 'event:storm', text: copy.arena.radio.events.storm },
    { id: 'layer', text: copy.arena.radio.layer(2) },
  ]);
});

// Lote 1.1 (SIM 1.23.0): PERKINS warns about each new attack of the Núcleos the first time it comes (the channel says a
// line once per id), and about the first combo; the old attacks and the fauna's warnings say nothing.
test('PERKINS avisa de cada ataque nuevo de los Núcleos y del primer combo', () => {
  const at = { x: 0, y: 0, angle: 0, ticks: 60, radius: 30 };
  const events: SimEvent[] = [
    { t: 'telegraph', kind: 'gravity', ...at, arc: 36, count: 18 },
    { t: 'telegraph', kind: 'shadows', ...at, count: 3 },
    { t: 'telegraph', kind: 'cross', ...at, count: 4, arc: 683 },
    { t: 'telegraph', kind: 'rain', ...at },
    { t: 'telegraph', kind: 'laser', ...at },
    { t: 'telegraph', kind: 'explode', ...at },
    { t: 'bossCombo', phase: 2 },
  ];
  expect(radioFor(events, DEFAULT_CONTENT)).toEqual([
    { id: 'attack:gravity', text: copy.arena.radio.attacks['gravity'] },
    { id: 'attack:shadows', text: copy.arena.radio.attacks['shadows'] },
    { id: 'attack:cross', text: copy.arena.radio.attacks['cross'] },
    { id: 'attack:rain', text: copy.arena.radio.attacks['rain'] },
    { id: 'combo', text: copy.arena.radio.combo },
  ]);
});

// Lote 1.1: the Núcleo's fall. Its burst opens the beacon in the same tick; PERKINS celebrates first, and the channel's
// queue says the beacon's line after.
test('PERKINS celebra el estallido del Núcleo antes de hablar de la baliza', () => {
  const events: SimEvent[] = [
    { t: 'bossDown', x: 0, y: 0, boss: 'glacier', ticks: 420 },
    { t: 'coreBurst', x: 0, y: 0, boss: 'glacier' },
    { t: 'beaconOpen', x: 0, y: 0 } as SimEvent,
  ];
  expect(radioFor(events, DEFAULT_CONTENT)).toEqual([
    { id: 'coreDown', text: copy.arena.radio.coreDown },
    { id: 'beacon', text: copy.arena.radio.beacon },
  ]);
});

test('una línea de radio dice quién habla: PERKINS si no lleva nombre', () => {
  expect(radioLine('PERKINS: Hola, [[piloto|solar]]', 'x')).toEqual({ kind: 'radio', id: 'x', who: 'PERKINS', text: 'Hola, [[piloto|solar]]' });
  expect(radioLine('Te queda poca vida', 'y')).toEqual({ kind: 'radio', id: 'y', who: 'PERKINS', text: 'Te queda poca vida' });
  expect(radioLine('KOVAK: Aquí estoy')).toMatchObject({ who: 'KOVAK', text: 'Aquí estoy' });
});

// The radio types itself out as the tutorial does: a letter every 17 ms, a breath after a comma or a full stop, a chip
// popping in whole.
test('la radio se escribe sola al ritmo del tutorial', () => {
  const parts = parseRich('Ab, {res:coins:3}c');
  expect(typedAt(parts, 0)).toBe(0);
  expect(typedAt(parts, 17)).toBe(1);
  expect(typedAt(parts, 51)).toBe(3);
  // After the comma, a breath.
  expect(typedAt(parts, 51 + 69)).toBe(3);
  expect(typedAt(parts, 51 + 70)).toBe(4);
  // The space, then the chip whole, then a longer beat before the next letter.
  expect(typedAt(parts, 51 + 70 + 17)).toBe(5);
  expect(typedAt(parts, 51 + 70 + 17 + 89)).toBe(5);
  expect(typedAt(parts, 51 + 70 + 17 + 90)).toBe(6);
  expect(typingMs(parts)).toBe(51 + 70 + 17 + 90);
  expect(typedAt(parts, 99_999)).toBe(6);
});

const alert = (text: string, kind: CommsLine['kind'] = 'info'): CommsLine => ({ kind, text });
const radio = (text: string, id = text): CommsLine => ({ kind: 'radio', text, id });
const loot = (text: string, l: CommsLine['loot']): CommsLine => ({ kind: 'loot', text, tail: text.toLowerCase(), loot: l });

/** A queue driven by hand: `at(ms)` moves its clock there and returns what it shows. */
function channel() {
  const c = createComms();
  let now = 0;
  c.tick(0);
  return {
    c,
    at(ms: number, opts?: { hidden?: boolean; reduced?: boolean }) {
      // In small steps, as the screen does.
      while (now + 16 < ms) {
        now += 16;
        c.tick(now, opts);
      }
      now = ms;
      return c.tick(now, opts);
    },
  };
}

test('una tarjeta cada vez: una alerta dura lo suyo, se pliega y entra la siguiente', () => {
  const q = channel();
  q.c.push([alert('a'), alert('b')]);
  const first = q.at(0).card!;
  expect(first).toMatchObject({ kind: 'info', text: 'a', leaving: null, who: 'PERKINS' });
  expect(q.at(ALERT_MS - 20).card?.text).toBe('a');
  // Time up: it folds away, and only then the next comes in.
  expect(q.at(ALERT_MS + 10).card).toMatchObject({ text: 'a', leaving: 'out' });
  const next = q.at(ALERT_MS + OUT_MS + 40).card!;
  expect(next).toMatchObject({ text: 'b', leaving: null });
  expect(next.id).not.toBe(first.id);
  expect(q.at(2 * ALERT_MS + 2 * OUT_MS + 100).card).toBeNull();
});

test('lo que espera va por orden: alerta, botín, aviso y radio', () => {
  const q = channel();
  q.c.push([alert('x')]);
  q.at(10);
  q.c.push([radio('r'), alert('i'), loot('L', { coins: 1 }), alert('d', 'danger')]);
  const v = q.at(20);
  expect(v.card?.text).toBe('x');
  expect(v.queue.map((w) => w.kind)).toEqual(['danger', 'loot', 'info', 'radio']);
});

test('una alerta corta la radio, y la radio sigue después donde iba, con «Sigue»', () => {
  const q = channel();
  q.c.push([radio('PERKINS habla mucho rato')]);
  const first = q.at(1500).card!;
  expect(first).toMatchObject({ kind: 'radio', t: 1500, resumed: false });
  q.c.push([alert('¡Peligro!', 'danger')]);
  const cut = q.at(1510);
  expect(cut.card).toMatchObject({ kind: 'radio', leaving: 'cut' });
  expect(cut.queue).toEqual([
    { kind: 'danger', held: false },
    { kind: 'radio', held: true },
  ]);
  expect(q.at(1500 + CUT_MS + 40).card).toMatchObject({ kind: 'danger', text: '¡Peligro!' });
  expect(q.c.radioBusy()).toBe(true);
  // The alert ends: the radio comes back where it was, as a new card that says it goes on.
  const back = q.at(1500 + CUT_MS + ALERT_MS + OUT_MS + 100).card!;
  expect(back).toMatchObject({ kind: 'radio', text: 'PERKINS habla mucho rato', resumed: true, leaving: null });
  expect(back.id).not.toBe(first.id);
  expect(back.t).toBeGreaterThanOrEqual(1500);
  expect(back.t).toBeLessThan(1700);
  // It has its time left, and never less than a moment to finish.
  expect(back.duration).toBe(RADIO_MS);
});

test('la radio retomada tarde aún tiene un rato para acabar', () => {
  const q = channel();
  q.c.push([radio('casi acabo')]);
  q.at(RADIO_MS - 300);
  q.c.push([alert('¡Peligro!', 'danger')]);
  const back = q.at(RADIO_MS - 300 + CUT_MS + ALERT_MS + OUT_MS + 100).card!;
  expect(back).toMatchObject({ kind: 'radio', resumed: true });
  expect(back.duration - back.t).toBeGreaterThan(2000);
});

test('la radio nunca corta una alerta: espera a que acabe', () => {
  const q = channel();
  q.c.push([alert('aviso')]);
  q.at(100);
  q.c.push([radio('hola')]);
  expect(q.at(200).card?.text).toBe('aviso');
  expect(q.at(ALERT_MS - 10).card?.text).toBe('aviso');
  expect(q.at(ALERT_MS + OUT_MS + 40).card).toMatchObject({ kind: 'radio', text: 'hola' });
});

test('el botín que llega en 1,5 s se junta en una tarjeta, con todas sus fichas', () => {
  const q = channel();
  q.c.push([loot('Nave saqueada', { coins: 120, dust: 18 })]);
  const first = q.at(400).card!;
  q.c.push([loot('Cápsula abierta', { coins: 40, components: 3 })]);
  const joined = q.at(420).card!;
  expect(joined.id).toBe(first.id);
  expect(joined.loot).toEqual({ coins: 160, dust: 18, components: 3 });
  expect(joined.text).toBe(t.joined(['Nave saqueada', 'cápsula abierta']));
  expect(joined.rev).toBeGreaterThan(first.rev);
  // It stays long enough to read what joined.
  expect(joined.duration).toBeGreaterThanOrEqual(400 + 2600);
  // Later than that, a card of its own.
  q.c.push([loot('Señal recogida', { signal: 1 })]);
  q.at(420 + MERGE_MS + 50);
  q.c.push([loot('Otra', { coins: 1 })]);
  const v = q.at(420 + MERGE_MS + 60);
  expect(v.card?.loot).toEqual({ coins: 160, dust: 18, components: 3, signal: 1 });
  expect(v.queue).toEqual([{ kind: 'loot', held: false }]);
});

test('el botín que espera también se junta, y tres se nombran con comas', () => {
  const q = channel();
  q.c.push([radio('una línea')]);
  q.at(100);
  q.c.push([loot('A', { coins: 1 })]);
  q.at(600);
  q.c.push([loot('B', { coins: 2 }), loot('C', { dust: 3 })]);
  const v = q.at(700);
  expect(v.queue).toEqual([{ kind: 'loot', held: false }]);
  const card = q.at(100 + RADIO_MS + OUT_MS + 60).card!;
  expect(card).toMatchObject({ kind: 'loot', loot: { coins: 3, dust: 3 } });
  expect(card.text).toBe(t.joined(['A', 'b', 'c']));
  expect(t.joined(['A', 'b', 'c'])).toBe('A, b y c');
});

test('con la elección de mejora o la pausa abiertas el canal se para', () => {
  const q = channel();
  q.c.push([alert('aviso'), radio('hola')]);
  q.at(1000);
  // Hidden for a long while: nothing moves.
  const still = q.at(60_000, { hidden: true }).card!;
  expect(still).toMatchObject({ text: 'aviso', t: 1000, leaving: null });
  // Back: it goes on from there.
  expect(q.at(60_000 + ALERT_MS - 1000 - 50).card).toMatchObject({ text: 'aviso', leaving: null });
  expect(q.at(60_000 + ALERT_MS - 1000 + OUT_MS + 60).card?.kind).toBe('radio');
});

test('con los avisos apagados solo habla la radio', () => {
  const q = channel();
  q.c.push([alert('aviso')]);
  q.at(10);
  q.c.push([loot('Botín', { coins: 1 }), radio('hola')]);
  q.at(100);
  q.c.setAlertsOff(true);
  // The alert on screen goes at once, the waiting ones are dropped, new ones never come in.
  expect(q.at(110).card).toMatchObject({ text: 'aviso', leaving: 'cut' });
  q.c.push([alert('¡Peligro!', 'danger')]);
  expect(q.at(110 + CUT_MS + 60).card).toMatchObject({ kind: 'radio', text: 'hola' });
  expect(q.at(200 + OUT_MS + 60).queue).toEqual([]);
  q.c.setAlertsOff(false);
  q.c.push([alert('de nuevo')]);
  expect(q.at(300 + OUT_MS).queue).toEqual([{ kind: 'info', held: false }]);
});

test('con los avisos apagados, una alerta no corta la radio', () => {
  const q = channel();
  q.c.setAlertsOff(true);
  q.c.push([radio('hola')]);
  q.at(100);
  q.c.push([alert('¡Peligro!', 'danger')]);
  expect(q.at(200).card).toMatchObject({ kind: 'radio', leaving: null });
});

test('el mismo aviso seguido no se repite, pero puede volver más tarde', () => {
  const q = channel();
  q.c.push([alert('quieto', 'danger')]);
  q.at(100);
  q.c.push([alert('quieto', 'danger')]);
  expect(q.at(200).queue).toEqual([]);
  q.at(20_000);
  q.c.push([alert('quieto', 'danger')]);
  expect(q.at(20_010).card).toMatchObject({ text: 'quieto', leaving: null });
});

test('la cola no crece sin fin: si se acumulan muchos avisos, quedan los últimos', () => {
  const q = channel();
  q.c.push([alert('1')]);
  q.at(10);
  q.c.push(['2', '3', '4', '5', '6', '7'].map((s) => alert(s)));
  const v = q.at(20);
  expect(v.card?.text).toBe('1');
  expect(v.queue).toHaveLength(4);
  expect(q.at(ALERT_MS + OUT_MS + 60).card?.text).toBe('4');
});

test('si la cola se llena, se pierden los avisos menos importantes y más viejos, nunca un peligro ni un botín', () => {
  const q = channel();
  q.c.push([alert('1')]);
  q.at(10);
  q.c.push(['2', '3', '4', '5'].map((s) => alert(s)));
  q.c.push([loot('Botín', { coins: 3 })]);
  q.c.push([alert('¡Peligro!', 'danger')]);
  expect(q.at(20).queue.map((w) => w.kind)).toEqual(['danger', 'loot', 'info', 'info']);
  expect(q.at(ALERT_MS + OUT_MS + 60).card?.text).toBe('¡Peligro!');
});

test('un aviso que espera demasiado ya no se da: habla de lo que pasa ahora', () => {
  const q = channel();
  q.c.push([radio('una línea larga')]);
  q.at(100);
  q.c.push([alert('ya pasó'), loot('Botín', { coins: 2 })]);
  const v = q.at(100 + STALE_MS + 50);
  // The loot stays (it is what you got); the stale notice is gone.
  expect(v.card?.kind).toBe('loot');
  expect(v.queue).toEqual([]);
});

test('una línea de radio que ya espera no se encola dos veces', () => {
  const q = channel();
  q.c.push([alert('aviso'), radio('hola', 'layer'), radio('hola', 'layer')]);
  expect(q.at(10).queue).toEqual([{ kind: 'radio', held: false }]);
  expect(q.c.radioBusy()).toBe(true);
});

test('con movimiento reducido la tarjeta se funde antes', () => {
  const q = channel();
  q.c.push([alert('a'), alert('b')]);
  q.at(ALERT_MS + 10, { reduced: true });
  expect(q.at(ALERT_MS + 260, { reduced: true }).card?.text).toBe('b');
});

// Beta 1.2 (SIM 1.24.0): in long runs the enemies drop fewer coins. PERKINS says it once (one id for every step: the
// channel says a line once per id), with the share the simulation sends; the dust says nothing.
test('PERKINS avisa una vez de que los enemigos sueltan menos monedas, con lo que manda la simulación', () => {
  const first: SimEvent[] = [
    { t: 'lootFade', res: 'coins', keep: 0.5 },
    { t: 'lootFade', res: 'dust', keep: 0.5 },
  ];
  expect(radioFor(first, DEFAULT_CONTENT)).toEqual([{ id: 'lootFade', text: copy.arena.radio.lootFade(0.5) }]);
  expect(radioFor([{ t: 'lootFade', res: 'coins', keep: 0.1 }], DEFAULT_CONTENT)).toEqual([{ id: 'lootFade', text: copy.arena.radio.lootFade(0.1) }]);
  expect(richPlain(parseRich(copy.arena.radio.lootFade(0.1)))).toContain('90');
  expect(richPlain(parseRich(copy.arena.radio.lootFade(0.5)))).toContain('50');
});
