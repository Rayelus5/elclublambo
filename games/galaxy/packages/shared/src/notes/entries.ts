import type { ReleaseNote } from './schema';

// «Notas de versión» written in the code (plan «notas de versión»): the newest first. Every PR with something a player
// notices adds its change to today's note here (games/galaxy/AGENTS.md); if the top one is not from today, it starts the
// next version. Written for the players: «tú», short sentences, no final full stops, nothing of the admin panel.
// The admin can correct or hide any of these from the panel without a deploy (by id), so ids never change.
//
// The owner, 2026-12-05: the beta's 69 notes (1.0 to 1.68, from 10 November to 4 December) became this single 1.0, the
// game as it is that day with the newest changes first in each kind. The next one is the 1.1; the players' marker of
// the last note read changed with it (`readSinceBeta`).

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  // Season 3 (lote 1.1, PR7): dated ahead, the players read it from 1 January at 00:00 in Madrid (`noteOut`).
  {
    id: 'v27-01-gran-frio',
    version: '27.01',
    date: '2027-01-01',
    title: 'El Gran Frío',
    summary: 'Empieza la Temporada 3 con la anomalía Escarcha, las skins Escarcha en la tienda de temporada y dos eventos',
    items: [
      { kind: 'nuevo', text: 'Empieza la Temporada 3, El Gran Frío, con su ruta de recompensas, su tienda, sus misiones y un núcleo nuevo en el laboratorio' },
      { kind: 'nuevo', text: 'Anomalía Escarcha: algunos enemigos dejan un rastro de hielo que te frena hasta que se derrite' },
      { kind: 'nuevo', text: 'Las skins Escarcha, animadas y una para cada sonda, en la tienda de temporada con la moneda de la temporada' },
      { kind: 'nuevo', text: 'Fuegos de Año Nuevo estrena el año con metas que pagan señales de su escáner, con cometas destacados' },
      { kind: 'nuevo', text: 'Después llega Corazones gemelos, con metas para jugar en grupo, reanimar y con tu clan, y galaxias en fusión destacadas en su escáner' },
      { kind: 'nuevo', text: 'La Crónica del Códice estrena capítulo, El Gran Frío' },
    ],
  },
  {
    id: 'v1-2-reto',
    version: '1.2',
    date: '2026-12-09',
    title: 'Cada sector, un reto',
    summary: 'Más reto según tu nivel de cuenta y cada sector, un laboratorio que se nota y menos monedas en las partidas largas',
    items: [
      { kind: 'mejora', text: 'Los enemigos tienen más vida cuanto más alto es tu nivel de cuenta; en grupo cuenta la media del grupo' },
      { kind: 'mejora', text: 'En las partidas largas los enemigos sueltan menos monedas, y PERKINS te avisa cuando pasa' },
      { kind: 'mejora', text: 'El laboratorio pega mucho más fuerte: cada nivel de cada nodo se nota, también en el de la temporada' },
      { kind: 'mejora', text: 'Cada sector es claramente más duro que el anterior, y la Fisura de la Señal es el verdadero reto' },
      { kind: 'arreglo', text: 'Arreglos en la caída del Núcleo y en el hielo de la Escarcha' },
      { kind: 'arreglo', text: 'En el Códice todas las sondas se ven a la misma escala, y su ficha muestra tu skin equipada' },
      { kind: 'arreglo', text: 'Avisos de la incursión más ligeros y la Estática avisa una sola vez' },
      { kind: 'arreglo', text: 'Pequeños arreglos en el Códice y la Estación' },
    ],
  },
  {
    id: 'v1-1-invierno',
    version: '1.1',
    date: '2026-12-08',
    title: 'La actualización de invierno',
    summary: 'Núcleos épicos, PERKINS por radio, un Códice nuevo y mucho más',
    items: [
      { kind: 'nuevo', text: 'Los Núcleos caen a lo grande: el combate se detiene, sus enemigos se desintegran y el Núcleo estalla en luz antes de soltar su botín' },
      { kind: 'nuevo', text: 'Cuatro ataques nuevos de los Núcleos: pulso gravitatorio, réplicas, cruz de rayos y lluvia dirigida' },
      { kind: 'nuevo', text: 'En sus fases finales los Núcleos encadenan dos ataques. El primero de la Nebulosa no cambia' },
      { kind: 'nuevo', text: 'El Códice, renovado: una enciclopedia con imágenes, enemigos animados, sus ataques, consejos y fichas con números reales' },
      { kind: 'nuevo', text: 'Secciones nuevas en el Códice: Arsenal, Sondas, Galaxias y reliquias, y Sucesos de incursión' },
      { kind: 'nuevo', text: 'Reparar una sala de la Estación se celebra con confeti y sonido, y lo que recoges vuela a tu cartera' },
      { kind: 'nuevo', text: 'Pulsa una galaxia de un trueque o del Tablón para ver su ficha en 3D con todos sus poderes, también antes de pedírsela a otro jugador' },
      { kind: 'nuevo', text: 'PERKINS te habla por radio en la incursión, solo y en grupo: cada aviso con su cara, sus palabras clave y las fichas de lo que ganas, y si una alerta le corta, sigue después' },
      { kind: 'mejora', text: 'La baliza de extracción, rediseñada: un haz de luz cae del cielo y su plataforma se enciende mientras aguantas dentro' },
      { kind: 'mejora', text: 'El botón de habilidades de una reliquia abre su ficha completa, con la carta en 3D y los conjuntos que forma con tu equipo' },
      { kind: 'mejora', text: 'Las galaxias de una ficha del Códice se dibujan antes que las de la lista de al lado' },
      { kind: 'mejora', text: 'Las tarjetas y flechas de la baliza, los eventos y los avisos de tu grupo siguen el mundo sin tirones y apuntan a su objetivo mientras te mueves' },
      { kind: 'arreglo', text: 'Los Núcleos se ven de su tamaño real y ya no te golpean desde fuera de su dibujo' },
    ],
  },
  {
    id: 'v1-0-toda-la-beta',
    version: '1.0',
    date: '2026-12-05',
    title: 'Beta cerrada - Todos los cambios',
    summary: 'Las notas de la beta, juntas en una: todo lo que tiene hoy el juego, con lo más reciente primero',
    items: [
      { kind: 'nuevo', text: 'PERKINS estrena tutorial, con cara y voz: te enseña la estación paso a paso, carga contigo la refinería y retoma el paso exacto en el que lo dejaste' },
      { kind: 'nuevo', text: 'La primera vez que abres el Taller, el Colisionador, el Laboratorio, el mercado, el Planetario o la Temporada, PERKINS te da un consejo corto. En Ajustes, en Ayuda, puedes volver a verlos' },
      { kind: 'nuevo', text: 'El inspector 3D enseña cada galaxia como una carta de verdad, con grosor, canto de metal y profundidad, y su acabado brilla sobre toda la carta y se mueve con el ratón' },
      { kind: 'nuevo', text: 'Un lobby distinto en cada sector: su paisaje en pixel art, su Núcleo a lo lejos, su fauna y flotas de sondas en formación, entre ellas las tuyas' },
      { kind: 'nuevo', text: 'Torneos con su página, su clasificación y sus premios por puesto, que recoges con su animación. Algunos premios te dejan elegir skins entre las que aún no tienes' },
      { kind: 'nuevo', text: 'Las temporadas empiezan y acaban solas y te cuentan cómo quedaste. Sus premios pueden ser galaxias, skins o sondas, y en la clasificación consultas cómo acabó cada temporada pasada' },
      { kind: 'nuevo', text: 'El juego vive en galaxysurvivor.es: se instala en tu ordenador como una app y se juega a pantalla completa sin perder la pausa' },
      { kind: 'nuevo', text: 'Tiradas de 5 en los dos escáneres, un radar que barre el cielo con tus probabilidades, lo que puede salirte y los últimos hallazgos de todos los jugadores' },
      { kind: 'nuevo', text: 'Salas para jugar en grupo, con el ping del servidor y una pantalla de carga que espera a todo el equipo para despegar a la vez' },
      { kind: 'nuevo', text: 'Packs de skins animadas en la pestaña Estilo de la tienda, cada una con su llama y su estela, y un Taller donde pruebas cualquier skin en grande antes de elegirla' },
      { kind: 'nuevo', text: 'El buzón, con bandeja y archivo, mensajes por tipo, «Recoger todo» y regalos de cualquier clase, también galaxias, skins y sondas' },
      { kind: 'nuevo', text: 'Eventos en las incursiones: naves abandonadas que saquear, cápsulas de suministros, cazarrecompensas, satélites que sueltan señales y peligros propios de cada sector, con una flecha que te lleva hasta ellos' },
      { kind: 'nuevo', text: 'Mercado y trueques a lo grande: filtros, ofertas y estadísticas públicas, trueques con varias galaxias y monedas por lado, contraofertas y un Tablón donde publicas lo que das y lo que buscas' },
      { kind: 'nuevo', text: 'Chats al día, con lo que no has leído y menciones con @, y avisos en tiempo real de trueques, ventas, amigos, clan, correo y logros' },
      { kind: 'nuevo', text: 'Noticias en un tablón con imágenes y secciones, y Condiciones de hoy con el premio del día, la anomalía y los multiplicadores' },
      { kind: 'nuevo', text: 'Dash para todas las sondas, con sus cargas junto a tu vida, y cada control a tu gusto en Ajustes, en Incursión, también con mando' },
      { kind: 'nuevo', text: 'La rareza Mítica, por encima de la Legendaria, con su carta iridiscente, su revelado propio y Singularidad, un agujero negro que atrae a los enemigos y después estalla' },
      { kind: 'nuevo', text: 'Códigos de invitación con regalo para los dos, y la comunidad de Discord a un botón desde el inicio' },
      { kind: 'nuevo', text: 'Skins de sondas con diseño propio, como Chatarra, que ganas jugando con cada sonda, y colecciones animadas como Aurora y Leyenda' },
      { kind: 'nuevo', text: 'Tu perfil a tu gusto: avatar, marco, título, una galaxia tuya como banner y tus sondas favoritas en el escaparate' },
      { kind: 'nuevo', text: 'Banda sonora propia: piezas tranquilas para el menú, música en cada sector que crece con el peligro y temas épicos para los Núcleos, en tres estilos a elegir' },
      { kind: 'nuevo', text: 'Presentación pro: el escáner y las fusiones tienen su cinemática, y a veces una tirada asciende de rareza ante tus ojos' },
      { kind: 'nuevo', text: 'Armas y pasivas con sus evoluciones, como el Arpón magnético o el Faro de fotones, y Núcleos con tres formas y ataques que avisan antes' },
      { kind: 'nuevo', text: 'El Laboratorio, una pizarra con más de cien mejoras, y la tienda, con monedas, polvo, componentes y packs' },
      { kind: 'nuevo', text: 'Y la base de todo: incursiones en solitario o en grupo, ocho sondas, galaxias únicas que equipas como reliquias, la Estación, misiones, logros, clanes y amigos' },
      { kind: 'mejora', text: 'Cada recurso tiene su color y su icono, iguales en todo el juego, y las señales de evento son moradas para no confundirlas con las normales' },
      { kind: 'mejora', text: 'Cada carta de mejora dice qué te da ese nivel: cada número que cambia, con lo que tienes y lo que te llevas' },
      { kind: 'mejora', text: 'Rayos y láseres que se ven: los saltos viajan de enemigo en enemigo y los electrifican, y los láseres se deshacen en su punta' },
      { kind: 'mejora', text: 'Galaxias más finas: las cartas grandes con el doble de detalle y el polvo de sus nubes sin bloques' },
      { kind: 'mejora', text: 'La colección empieza por las más raras, filtra por fenómeno y desintegra varias galaxias de una vez, con su polvo volando a tu cartera' },
      { kind: 'mejora', text: 'Las ocho sondas, redibujadas: miran hacia donde van, se mueven en reposo y pueden llevar un brillo que las separa del fondo' },
      { kind: 'mejora', text: 'Tus ajustes te siguen a cualquier dispositivo, con modo para daltónicos, movimiento reducido y un cursor propio' },
      { kind: 'equilibrio', text: 'Tregua de vida: a mitad de incursión los enemigos dejan de ganar vida un buen rato; después crece cada vez más rápido, así que en las largas toca extraer a tiempo' },
      { kind: 'equilibrio', text: 'La Estática: si te quedas quieto en una zona pequeña te hace daño y no te curas hasta que te mueves' },
      { kind: 'equilibrio', text: 'Los enemigos y los Núcleos aguantan más según subes de nivel y de capa, y los sectores más difíciles pagan más' },
      { kind: 'equilibrio', text: 'Menos enemigos amontonados y muchos menos mientras luchas contra un Núcleo. Ningún golpe te quita toda la vida de una vez, tampoco la explosión de un Inestable' },
      { kind: 'equilibrio', text: 'El Sifón y la vida robada curan del daño que de verdad haces, y las legendarias y la supernova pesan menos para que ninguna galaxia decida sola una incursión' },
    ],
  },
];
