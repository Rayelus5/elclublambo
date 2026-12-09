import { defaultGuideConfigs, guideFacts, NEWS_ROUTES } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { copy } from '../src/copy/es';
import { CHAPTERS, chapterById, chapterBySlug } from '../src/guide/chapters';
import { type GuideLive, guideSectors } from '../src/guide/live';
import { pauseFocus } from '../src/guide/pause';
import { TIPS } from '../src/tour/tips';

// The Guide's addresses from the rest of the game (beta 1.2, G2): the news cards' and popups' screens, PERKINS's
// «Más en la Guía» under a screen's tip, and the pause's reader all land on a chapter and a section that exist.

const facts = guideFacts(defaultGuideConfigs(DEFAULT_CONTENT));
const live: GuideLive = { facts, content: DEFAULT_CONTENT, sectors: guideSectors(DEFAULT_CONTENT, facts, undefined), banners: null, anomaly: undefined, level: null, wallet: null, daily: null, probes: null, boosts: null };
const sections = (slug: string) => chapterBySlug(slug)!.build(live).sections.map((s) => s.slug);

test('cada capítulo es una pantalla de las noticias y los avisos, con su nombre en el panel', () => {
  const routes = copy.admin.news.routes as Record<string, string>;
  for (const c of CHAPTERS) {
    expect(NEWS_ROUTES).toContain(`/guia/${c.slug}`);
    expect(routes[`/guia/${c.slug}`]).toBe(`Guía - ${copy.guide.chapters[c.id]!.title}`);
  }
  expect(NEWS_ROUTES.filter((r) => r.startsWith('/guia/'))).toHaveLength(CHAPTERS.length);
});

test('«Más en la Guía» de cada consejo de PERKINS lleva a una sección que existe', () => {
  const linked = TIPS.filter((tip) => tip.guide);
  expect(linked.map((tip) => tip.id)).toEqual(['taller', 'colisionador', 'laboratorio', 'comunicaciones', 'temporada']);
  for (const tip of linked) {
    const [, , slug, section] = tip.guide!.split('/');
    expect(chapterBySlug(slug), tip.id).toBeDefined();
    expect(sections(slug!), tip.id).toContain(section);
  }
});

const calm = { fall: null, boss: null, beacon: null, still: { level: 0 }, events: [], keep: { coins: 1 }, layer: 2 } as unknown as Parameters<typeof pauseFocus>[0];

test('la pausa abre la Guía en lo que tienes delante, y sus secciones existen', () => {
  const cases: [Partial<typeof calm>, string, string][] = [
    [{ fall: {} as never }, 'layers', copy.guide.reader.things.fall],
    [{ boss: {} as never }, 'layers', copy.guide.reader.things.core],
    [{ beacon: {} as never }, 'layers', copy.guide.reader.things.beacon],
    [{ still: { level: 2 } as never }, 'sectors', copy.guide.reader.things.still],
    [{ events: [{}] as never }, 'sectors', copy.guide.reader.things.event],
    [{ keep: { coins: 0.6 } as never }, 'loot', copy.guide.reader.things.long],
    [{}, 'run', copy.guide.reader.things.layer(2)],
  ];
  for (const [over, chapter, now] of cases) {
    const f = pauseFocus({ ...calm, ...over });
    expect(f.chapter).toBe(chapter);
    expect(f.now).toBe(now);
    const slugs = sections(chapterById(f.chapter).slug);
    for (const s of f.sections) expect(slugs, `${chapter}/${s}`).toContain(s);
  }
});
