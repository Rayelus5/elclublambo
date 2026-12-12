# Galaxy Survivor · Sistema de diseño

> Versión 1 · 2026-11-06 · Fuente: la demo de título aprobada por el usuario (`.superpowers/brainstorm/1011-1793971787/content/titulo-v2.html`), el GDD §17 y la consulta a ui-ux-pro-max. Todo el frontend del juego sale de aquí: si algo no está, se añade a este documento antes de usarlo.

## 1. Idea

**Una consola de juego con relieve sobre un cielo vivo.** La interfaz son piezas gruesas y táctiles que se hunden al pulsarlas, pintadas con los colores de las paletas del motor de galaxias. Debajo, un fondo pixel art que nunca se queda quieto: el cielo tramado, la estación y la galaxia braille calculada en tiempo real.

Tres reglas mandan sobre todo lo demás:
1. **La interfaz se separa del fondo.** Paneles opacos (94 %) con borde y labio; el fondo nunca compite con el texto.
2. **Pulsar se siente.** Cada control tiene relieve, se levanta al pasar el ratón y se hunde al pulsar.
3. **Un solo momento orquestado por pantalla.** La entrada (escaneo, logo, paneles en cascada) o un revelado. El resto del movimiento solo responde a acciones.

Es distinta de la web de ElClub a propósito: nada de Base Blue, Cerulean ni Archivo.

## 2. Color

### 2.1 Tokens

| Token | Valor | Uso |
|---|---|---|
| `--void` | `#070a1c` | Fondo base de la página |
| `--panel` | `#181a3d` | Paneles (al 94 %) |
| `--panel-2` | `#20234f` | Superficies dentro de paneles, píldoras oscuras, campos |
| `--panel-lip` | `#0b0c24` | Labio de los paneles y controles oscuros |
| `--ink` | `#f3f5ff` | Texto principal |
| `--ink-soft` | `#b9bfe6` | Texto secundario |
| `--ink-mute` | `#8890c4` | Texto terciario, ayudas, etiquetas de datos |
| `--solar` / `--solar-2` / `--solar-lip` | `#ffc94a` / `#ff9a3c` / `#c25f1c` | Acción principal (Jugar), escáner, temporada |
| `--on-solar` | `#3a1700` | Tinta sobre Solar |
| `--nova` / `--nova-2` / `--nova-lip` | `#ff6b7a` / `#e8435a` / `#9c2238` | Supervivencia, avisos, contadores |
| `--on-nova` | `#2b0712` | Tinta sobre Nova |
| `--terminal` / `--terminal-2` / `--terminal-lip` | `#45e3a6` / `#17b07e` / `#0b7352` | Hogar, éxito, en línea |
| `--on-terminal` | `#04281c` | Tinta sobre Terminal |
| `--uv` / `--uv-2` / `--uv-lip` | `#7259ee` / `#5a43d6` / `#3a2a9a` | Eventos |
| `--sky` / `--sky-2` / `--sky-lip` | `#4767f2` / `#3a58e0` / `#26389a` | Acciones secundarias de navegación («Ver clasificación completa») |
| `--ice` | `#bfe3ff` | Galaxia braille, foco |
| `--static` | `#ff4d6d` | Errores, la Estática |
| `--uv-soft` | `#9b86ff` | Iconos UV sobre paneles oscuros (el UV de superficie es demasiado oscuro ahí) y el polvo estelar |
| `--res-coins` / `--res-dust` / `--res-signal` / `--res-material` / `--res-components` / `--res-shards` / `--res-shards-text` | ver «Recursos» | El color de cada recurso, el mismo en todo el juego |
| `--tier-common` / `--tier-uncommon` / `--tier-rare` / `--tier-epic` / `--tier-legendary` | `#c9d0ea` / `#45e3a6` / `#6fb7ff` / `#b39dff` / `#ffc94a` | Rarezas de las galaxias. Cualquier elemento con `data-tier` recibe su color en `--tc` |

**Regla de tinta:** las superficies brillantes (Solar, Nova, Terminal) llevan **tinta oscura** (`--on-*`); las profundas (UV, Sky) llevan **blanco**. Ningún componente usa hex sueltos: solo tokens.

**Recursos [U, 2026-12-04].** Cada recurso tiene **un color y un icono**, los mismos en todo el juego: la barra de recursos, los resultados, la tienda, los regalos y el buzón, las misiones, la ruta de temporada, los torneos, el Laboratorio, la estación, el HUD de la incursión, las noticias y el tutorial. Esta es la única tabla; las demás secciones remiten aquí.

| Recurso | Clave | Token | Color | Icono |
|---|---|---|---|---|
| Monedas | `coins` | `--res-coins` (Solar) | `#ffc94a` | `coin` |
| Polvo estelar | `dust` | `--res-dust` (`--uv-soft`, el morado de la tienda) | `#9b86ff` | `dust` |
| Señales de galaxia | `signal` | `--res-signal` (Nova) | `#ff6b7a` | `ticket`, siempre |
| Señales de evento | `signal:<id>` | `--res-event-signal` (`--uv-soft`, morado como siempre, con un brillo UV), con una estrella Solar en la esquina del ticket | `#9b86ff` | `ticket` |
| Material en bruto | `material` | `--res-material` (`--solar-2`) | `#ff9a3c` | `cube`, siempre |
| Componentes | `components` | `--res-components` (Terminal) | `#45e3a6` | `nut` |
| Moneda de temporada (Esquirlas) | `season:<id>` | `--res-shards` (Sky) y, para su texto sobre fondo oscuro, `--res-shards-text` | `#4767f2` / `#8ea4ff` | `shard` |

- **El registro** es `apps/web/src/ui/resources.ts`: `resourceLook(moneda)` da el tono, el icono, el token, la clase `res-<tono>`, el nombre en singular y en plural (de `copy.resources` en `es.ts`) y `amount(n)`; `resourceIcon(moneda)` da solo el icono. Ninguna pantalla guarda su propio mapa de moneda a icono.
- **En el CSS:** el chip del monedero es `.res.<tono>` (el icono lleva el color y la cifra sigue en tinta); cualquier otra ficha, coste, estadística o regalo lleva `res-<tono>`, que pone el color en `--k`. Los tokens siguen a su familia, así que las paletas para daltonismo (§2.1 bis) también los cambian.
- **Las señales de evento, moradas** (el propietario, 2026-12-04): junto a las señales de galaxia en Nova nunca se confunden. Comparten el morado con el polvo, pero no el icono (el ticket con su estrella frente al destello).
- **Cada ficha de señales lleva a su escáner:** las señales al Escáner profundo, las de evento al de evento, también desde la otra pestaña del escáner. La pestaña elegida va en la dirección (`?tipo=evento`), así que la ficha del escáner en pantalla no es enlace.
- **La tuerca** (`nut`), el icono nuevo de los componentes: una tuerca hexagonal de lado plano arriba, con su agujero, en la rejilla de 24×24 y el trazo de 2,2 de todos los iconos (relleno al 22 % y contorno). Es la pieza que cae en las incursiones. **La llave** (`wrench`) queda solo para las acciones «Reparar» y «Mejorar».

### 2.1 bis Visión del color

Plan «escáner pro», parte C. En Ajustes → Accesibilidad, «Visión del color» (Normal, Protanopía, Deuteranopía, Tritanopía) cambia solo los colores que significan algo. El arte de las galaxias y los sprites decorativos no cambian.
- **Qué cambia:** los tokens de rareza, Terminal (a favor), Nova (daño) y Estática (peligro); los cuatro colores de jugador y los elementos.
- **De dónde salen:** una sola fuente, `a11y/color-vision.ts`. La aplican:
  - el CSS, con las variables puestas en `<html>`;
  - la arena, con `stagePalette`, que cambia al momento;
  - el escáner pro;
  - los tonos de rareza en JS.
- **Con qué criterio:**
  - Rojo-verde (protanopía y deuteranopía) pasa el significado al eje azul–naranja, al estilo Okabe–Ito; tritanopía, al rojo–turquesa.
  - Cada grupo (rarezas, jugadores, bien y peligro), simulado (Machado 2009, severidad total), queda a una ΔE2000 de 12 o más entre pares, con contraste de 3:1 o más sobre el fondo. Lo comprueba `test/color-vision.test.ts`.
  - Hoy, sin este modo, rara y épica quedan a ΔE 0,6 con deuteranopía.
- **Forma además de color:**
  - cada elemento lleva su glifo de 3×3 en la marca del enemigo;
  - la rareza lleva rombos (1–5);
  - la cuenta atrás de un compañero caído es discontinua y su reanimación lleva un «+»;
  - la vida de un compañero tiene una muesca al 30 % y parpadea cuando baja de ahí.

### 2.2 Contraste medido (WCAG 2.2)

| Texto sobre fondo | Relación | Nivel |
|---|---|---|
| `--ink` / `--panel` | 15,40 | AA |
| `--ink-soft` / `--panel-2` | 8,24 | AA |
| `--ink-mute` / `--panel-2` (peor caso) | 4,83 | AA |
| `--on-solar` / `--solar-2` (peor caso) | 7,63 | AA |
| `--on-nova` / `--nova-2` (peor caso) | 4,71 | AA |
| `--on-terminal` / `--terminal-2` (peor caso) | 5,69 | AA |
| blanco / `--uv` (peor caso) | 4,80 | AA |
| blanco / `--sky` (peor caso) | 4,68 | AA |
| `--static` / `--panel-2` (errores) | 4,62 | AA |

Cambios frente a la demo aprobada, para cumplir 4,5:1 con texto pequeño: el texto sobre coral pasa de blanco a `--on-nova`; el violeta de eventos y el azul de navegación se oscurecen un tono. Los colores siguen siendo los mismos de la demo a la vista.

## 3. Tipografía

| Familia | Uso | Pesos |
|---|---|---|
| **Bungee** | Logo, la palabra «Jugar», cabeceras de temporada. Siempre en mayúsculas (es su diseño), nunca en párrafos | 400 |
| **Fredoka** | Todo lo demás | 400, 500, 600, 700 |
| Braille | Glifos del bloque Unicode U+2800 con la pila `'Segoe UI Symbol', 'Noto Sans Symbols 2', 'DejaVu Sans'`, para las esperas (⠋⠙⠹) y los adornos de texto. **El relieve del reverso de las cartas no usa fuente:** en esas fuentes los glifos braille no son monoespaciados (en Segoe UI Symbol el blanco U+2800 mide 0,651 em y las otras 255 celdas 0,753 em) y el texto se salía de su cuadrado y se torcía. Se pinta punto a punto en una rejilla calculada desde la caja (`cards/braille-dots.ts`: el paso sale de las 48 columnas y las 24 líneas, nunca de una fuente), así llena la caja y nunca se sale | — |

Ambas son OFL y se **autoalojan** en `apps/web/public/fonts/` (la CSP no permite fuentes externas). Cubren ñ, ¿ y ¡.

**En la Guía** (Guía y Códice limpios, 10/12/2026): Bungee solo en el título de la página y del capítulo. Los títulos de sección van en Fredoka 600, en minúsculas normales y sin icono delante, como en la Colección y el Hangar. Ningún párrafo en Bungee. El Códice se queda como está (el propietario comparó las dos versiones y eligió la actual).

**Escala** (px; la interfaz escala en pantallas grandes, ver §6):

| Paso | Tamaño | Uso |
|---|---|---|
| `--fs-cap` | 12 | Etiquetas de datos mínimas (nunca texto de lectura) |
| `--fs-xs` | 13.5 | Ayudas bajo campos, metadatos |
| `--fs-sm` | 15 | Texto secundario |
| `--fs-md` | 16 | Texto base, campos |
| `--fs-lg` | 18 | Títulos de tarjeta |
| `--fs-xl` | 21 | Títulos de modo y de panel |
| `--fs-2xl` | 28 | Títulos de pantalla |
| `--fs-display` | 54 | «Jugar» y llamadas grandes (Bungee) |
| `--fs-logo` | 92 | Logo (Bungee) |

Interlineado 1,45 en texto, 1,1 en títulos, 0,9 en el logo. Números con `font-variant-numeric: tabular-nums`. Sin MAYÚSCULAS forzadas en etiquetas.

## 4. Forma y profundidad

**Radio según jerarquía** (nunca uno solo para todo):

| Nivel | Radio | Ejemplos |
|---|---|---|
| Héroe | 30 | Botón Jugar, panel de acceso |
| Tarjeta | 22 | Modos, evento, misiones, clasificación (26) |
| Ficha | 18 | Accesos de la rejilla, botón de navegación |
| Campo | 14 | Inputs, selectores |
| Píldora | 999 | Píldoras, iconos, chips |

**El labio** es la sombra sólida inferior que da relieve. Se acompaña de un brillo interior arriba y una sombra suave de caída:

```css
box-shadow:
  inset 0 2px 0 rgb(255 255 255 / .28),   /* brillo superior */
  inset 0 -3px 0 rgb(0 0 0 / .18),         /* peso inferior */
  0 var(--lip-h) 0 var(--lip-c),           /* labio sólido */
  0 14px 26px rgb(0 0 0 / .35);            /* caída */
```

| Nivel | `--lip-h` |
|---|---|
| Héroe | 8 |
| Modo / tarjeta pulsable | 6 |
| Ficha | 5 |
| Píldora, icono, campo | 4 |

**Textura braille:** las superficies de color llevan una rejilla de puntos (`radial-gradient` de 1,3 px cada 11 px, blanco al 20–28 %). Es la firma del juego; los paneles oscuros no la llevan.

**Espaciado** (escala de 4): 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 56. Huecos entre piezas hermanas: 12–16; entre bloques: 22–24.

## 5. Movimiento

| Token | Valor |
|---|---|
| `--bounce` | `cubic-bezier(.34, 1.56, .64, 1)` |
| `--t-hover` | 180 ms con `--bounce` |
| `--t-press` | 60 ms |
| `--t-enter` | opacidad 450 ms + desplazamiento 550 ms con `--bounce` |

- **Hover:** sube 3 px y el labio crece 3 px.
- **Pulsar:** baja hasta casi tapar el labio (60 ms). Es la sensación que el usuario aprobó: no se toca.
- **Entrada de pantalla:** una sola coreografía; el fondo primero, el logo cae, los paneles entran en cascada (40–60 ms entre piezas). Después la pantalla queda quieta salvo el fondo.
- **Fondo:** galaxia girando, estrellas titilando, sondas y cometas ocasionales; la Estática corrompe la galaxia unos 300 ms cada 7–12 s.
- **Carga:** el indicador es un **spinner braille** (`⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏` a 80 ms por paso).
- **Movimiento reducido:** sin desplazamientos ni rebotes; la galaxia queda fija; la entrada es instantánea; el spinner pasa a tres puntos que cambian de opacidad.
  - Lo decide Ajustes → Accesibilidad → Movimiento (plan «escáner pro», parte A): «Sistema» sigue el `prefers-reduced-motion` del ordenador, «Reducido» y «Completo» mandan sobre él.
  - El CSS lo lee de `<html data-motion="reduced">` (bloques `:where(:root[data-motion='reduced'])`, nunca `@media (prefers-reduced-motion)`); React, de `useReducedMotion()`; el resto, de `prefersReduced()` (`settings/prefs.ts`). La arena lo cambia sin reiniciar la incursión.

## 6. Composición y pantallas anchas

- **Diseñado para** 1280×720 en adelante; una ventana más pequeña en un ordenador juega con scroll. **Solo ordenador:** lo decide el dispositivo, no el tamaño de la pantalla (2026-11-27). En un móvil o una tablet sale el aviso: la partida de fondo moviéndose despacio, el logo, tres sondas flotando con su llama detrás y una tarjeta con «Solo en ordenador» en Solar, «Galaxy Survivor se juega en ordenador», la dirección del juego para apuntarla, «Enviarme el enlace» (la hoja de compartir del móvil) y «Copiar el enlace», y «Conoce el juego» a la portada. En vertical es una columna; tumbado, el logo y la flota a la izquierda y la tarjeta a la derecha.
- **Anclajes:** la columna principal se ancla al borde izquierdo (56 px de margen) y los paneles laterales al derecho (40 px). El centro es de la escena: allí viven la estación y la galaxia.
- **Anchas (21:9, 32:9):** los paneles no se estiran; crece el cielo. A partir de 2560 px de ancho la interfaz escala con `clamp()` hasta un 125 %.
- **En la arena de combate** la zona jugable tiene un tope de 21:9 y lo que sobra es decoración (GDD §17.2).
- Texto alineado a la izquierda; números a la derecha en tablas.

## 7. Componentes

Todos los controles: área mínima 44×44, `cursor: pointer`, foco visible con anillo `--ice` de 3 px separado 3–4 px, y estado deshabilitado (opacidad 50 %, sin labio, `cursor: not-allowed`).

**Sin barras de desplazamiento [U, 2026-11-11].** No hay barras en ningún sitio, aunque todo sigue desplazándose con la rueda, el dedo o el teclado. Lo que se desplaza de lado usa `ui/HScroll.tsx`:
- una flecha en el lado donde hay más contenido, y ese borde difuminado;
- en las tiras, la rueda del ratón lo mueve de lado hasta el final, y después la rueda vuelve a ser de la página;
- en las tablas (`variant="table"`), la rueda sigue siendo de la página y las flechas van arriba.

| Componente | Variantes | Notas |
|---|---|---|
| **Button** | `primary` (Solar, héroe), `mode` (Nova, Terminal), `event` (UV), `nav` (Sky), `pill` (oscura o Solar), `icon` (redondo oscuro 48 px) | Estados: reposo, hover, pulsado, foco, deshabilitado, cargando (spinner braille + `aria-busy`). `icon` siempre con `aria-label` |
| **Panel** | normal, cabecera de color (Solar en la temporada) | Opaco 94 %, borde blanco al 6 %, labio `--panel-lip` |
| **Field** | texto, contraseña (con mostrar/ocultar), código de 6 dígitos | Etiqueta visible encima (nunca solo placeholder); 48 px de alto; fondo `--panel-2` con sombra interior; error debajo en `--static` enlazado con `aria-describedby`; `autocomplete` correcto (`username`, `current-password`, `new-password`, `one-time-code`); se puede pegar siempre |
| **Deslizador** (`ui/Slider.tsx`) | con o sin valor | Un `range` nativo (teclas, táctil y lectores como siempre) dibujado por el juego: pista hundida de 12 px, relleno Solar hasta `--fill`, mando de 28 px con borde Solar y labio, que crece al pasar por encima; el valor en un pocillo a la derecha y en `aria-valuetext`. Deshabilitado al 45 % |
| **Interruptor** (`ui/Switch.tsx`) | encendido, apagado | `button role="switch"` de 62×36: pista hundida; encendido, verde Terminal con labio y el mando con una marca, que se desliza con rebote. Siempre con una etiqueta visible que lo nombra |
| **Elección segmentada** (`ui/Segmented.tsx`) | 2–4 opciones | `radiogroup` de WAI-ARIA con la apariencia de `.segmented`: una sola parada de Tab y las flechas, Inicio y Fin eligen (saltan las deshabilitadas) |
| **Select** (`ui/Select.tsx`) | `sm` 40 px (filtros, barras y tablas del admin), `md` 44 px (juego), `lg` 50 px (formularios junto a campos de 50 px); `block` a todo el ancho | Nunca el desplegable del sistema [U, 2026-11-12]. Combobox de solo selección de WAI-ARIA: el botón (Panel 2, labio de 4 px, chevrón que gira al abrir) se nombra por su `<label htmlFor>`, `aria-label` o `aria-labelledby` y es tan ancho como su opción más larga. La lista vive en `<body>` con posición fija (ningún panel ni diálogo la recorta), sale debajo o encima según el sitio, mide como mucho 320 px y se desplaza por dentro; sigue al botón al desplazarse y lleva el zoom de las pantallas grandes. Opción activa con fondo hielo y barra a la izquierda; elegida con la marca Solar; deshabilitadas al 55 %. Teclado: flechas, Inicio, Fin, páginas, buscar al escribir (sin acentos), Intro, Espacio, Tab elige y sigue, Escape cierra solo la lista. Entrada corta (150 ms) que desaparece con movimiento reducido. Con `name` lleva un `input` oculto para los formularios |
| **DateField** (`ui/DateField.tsx`) | fecha, fecha y hora (`time`) | Las fechas del admin sin el calendario del sistema. Campo de texto en español (`dd/mm/aaaa` y `hh:mm`; también acepta ISO pegado) con un botón de calendario dentro. El calendario (diálogo de WAI-ARIA, sobre `<body>`) empieza en lunes: mes con flechas a los lados, día elegido en Solar, hoy con borde hielo; flechas por día y semana, Inicio y Fin de la semana, páginas por mes (con Mayúsculas, por año), Intro elige, Escape cierra solo el calendario, Tab no sale de él. Con hora, hora y minutos con las flechas y «Listo». Se ve entero: si no cabe ni arriba ni abajo, tapa su campo. El valor conserva el formato del `input` nativo (`2026-11-12`, `2026-11-12T10:30`) |
| **Badge** | contador (Nova), novedad (tinta Solar), en línea (punto Terminal) | Contadores con `aria-label` que diga el número |
| **Tabs** | segmentadas en píldora | `role="tablist"`, flechas del teclado |
| **Toast** | info, éxito, error | Región `aria-live="polite"`; errores críticos con `role="alert"` |
| **Error de formulario** | resumen arriba + errores en línea | Tras enviar con errores, el foco va al resumen; cada error enlaza a su campo |

| **Bloqueado** (en desarrollo) | `mini` (candado en la esquina), `tag` (candado y texto), `text` (solo texto) | Lo que llega en otro hito se ve pero no se pulsa: su color con `saturate(.6) brightness(.84)`, sin labio ni hover, `disabled` y el texto «En desarrollo» siempre presente (en `mini`, solo para lectores de pantalla y en el `title`) |
| **Barra superior** | accesos (izquierda), operador y saldo (derecha) | Escáner en píldora Solar; con la tirada gratis del día lleva una bolita Nova en la esquina de arriba a la derecha (y «Tirada gratis» para lectores de pantalla y en el `title`), así el botón mide lo mismo con ella y sin ella. Saldo: polvo, monedas y señales, cada uno con su color y su icono de «Recursos» (§2.1), `role="img"` y un `aria-label` que dice la frase entera («1250 monedas»). Por debajo de 1600 px los accesos bloqueados se quedan en icono. En el lobby, «Volver» es solo la flecha (su nombre sigue en el `aria-label` y el `title`). **La misma altura en todas las pantallas:** cada página deja encima de su barra el mismo hueco que el inicio (`--bar-top`) y la barra mide al menos 52 px, así los botones y el monedero no saltan al cambiar de pantalla; desde 2560 px la barra crece un cuarto, como la del inicio, también en las páginas que no crecen enteras. El monedero cierra la barra por la derecha |
| **Menú principal** | Jugar (héroe Solar), modos (Nova, Terminal), evento (UV), misiones (panel), seis losas y pie | Las losas llevan un icono del color de su sección y una línea debajo (dato o «En desarrollo») |
| **Carta de galaxia** | anverso, reverso; acabados Normal, Holo, Prismático, Relieve braille, Corrupto | 5:7, todo en `cqw` (igual a cualquier ancho). Marco del color de su rareza (`data-tier`) con el relieve de siempre; Épica y Legendaria brillan. Ventana cuadrada con la imagen del motor, nivel («Nv 3», «Nivel 3» para lectores) y acabado arriba; placa oscura con nombre, designación y rareza. Interactiva: se inclina hasta 11° hacia el puntero y el brillo lo sigue; con movimiento reducido no se mueve. El acabado vive entre el marco y la placa, que siempre queda limpia: Holo, bandas de arcoíris finas que se deslizan; Prismático, espectro que gira y puntos de luz; Relieve braille, el marco y la placa con puntos en relieve; Corrupto, líneas de escaneo, sangrado rojo y cian y un fallo solo mientras el puntero está encima. La imagen se carga solo cerca de la pantalla (máximo 12 peticiones al Worker) y se suelta al salir. Desde 240 px de ancho (`BIG_CARD`: el detalle de la colección, el revelado del escáner y la carta plana del inspector) la galaxia se dibuja a 192 columnas, con el doble de detalle; las rejillas y las cartas pequeñas, a 96, más baratas (2026-11-29, tras la demo). Reverso (2026-11-28): el marco de su rareza con una ranura grabada, un remache en cada esquina y un brillo que lo cruza. Arriba, una ventana hundida en un bisel de su metal con el braille de 48 columnas de su semilla en relieve, pintado como puntos (no con la fuente, §3) en una rejilla de 96 × 96 que llena la caja sin salirse: celdas de 2 × 4 con su separación, cada punto alzado con luz arriba a la izquierda, su sombra, el color de su rareza (las cuatro tonalidades de la Mítica, repartidas en giro) y un leve resplandor; las posiciones vacías son marcas hundidas apenas visibles, como papel gofrado. Papel oscuro con un halo de su color detrás de la galaxia, o papel claro con los puntos en tinta si su paleta es Antimateria. El lienzo se pinta a los píxeles reales de la pantalla y se repinta si cambia de tamaño; el texto braille sigue en la página, oculto, para lectores de pantalla y líneas braille. Debajo, la placa oscura del anverso con el sello de Galaxy Survivor (una moneda de su metal, con el canto estriado y los seis puntos de la marca), el nombre en tinta clara (legible en todas las rarezas, también sobre el vacío de la Mítica), la designación, la rareza y los nueve rasgos unidos por guías de puntos; lo que no cabe acaba en puntos suspensivos. El inspector 3D pinta el mismo reverso en su textura (`inspector/textures.ts`, `drawBack`), y `drawBrailleNormal` da la misma rejilla como mapa de normales, con el que la luz del estudio levanta sus puntos |
| **Inspector 3D** | WebGL2 pro, clásico, plano | Se abre desde el detalle («Inspeccionar en 3D», Solar). three.js llega solo entonces (su propio fragmento) y al cerrar devuelve el contexto WebGL. Desde el 2026-11-28 es una carta física (`inspector/card-body.ts`): un bloque de 5 × 7 y 0,12 de grosor, con el canto biselado en el metal de su rareza (el de la Mítica, iridiscente) y el anverso y el reverso impresos bajo un barniz suave. La ventana es un portal (`inspector/card-window.ts`): escribe su forma en el stencil y lo de dentro solo se pinta ahí, así que nada asoma fuera de la carta en ningún ángulo ni al girarla. Dentro, de la superficie al fondo: el filo cortado de la ventana (paredes oscuras con un hilo de luz de su rareza en el borde), motas de polvo, el resplandor de la galaxia, la galaxia en su plano (mezcla aditiva), una bruma en los colores de su paleta, estrellas a varias profundidades y una cúpula de espacio que cierra cualquier mirada, sin franjas vacías. Cada capa tiene su paralaje. Antimateria: papel blanco cálido (`#ECE8DF`, el del motor), paredes claras, motas oscuras en lugar de estrellas, y la galaxia y su bruma como imagen. Luz de estudio hecha en código (`inspector/studio.ts`, sin archivos de fuera por la CSP): un mapa de entorno con cajas de luz suaves da los reflejos del barniz, del canto y de un cristal tenue sobre la ventana (no sobre el papel de Antimateria, cuya tinta agrisaría), pequeños y suaves, que se mueven al inclinarla. Ningún reflejo sale de un punto de luz, que quemaba la ventana de blanco. Una luz de cielo desde arriba a la izquierda ilumina la impresión y levanta el relieve, que se lee por su sombra. Tone mapping Neutral, que respeta los colores de la impresión. Detrás, un halo de su rareza y su sombra suave. Cámara de 24°. Se inclina hasta unos 19° con el puntero (5° con movimiento reducido), entra con un leve giro (sin él con movimiento reducido) y descansa un poco girada, nunca de frente, para que su acabado coja la luz y se vea su canto (2026-11-29). «Ver el reverso» la gira. Se mueve por tiempo, no por fotograma, y deja de dibujar en cuanto está quieta; vuelve con cualquier gesto. Acabados en un shader que depende del ángulo de la mirada y del puntero, delante de toda la carta como la película de una carta holográfica: a toda su fuerza en el marco, al 85 % sobre el cristal de la ventana y al 30 % sobre la placa, para que su texto se lea (nada sobre el papel de Antimateria). El 2026-11-29 el propietario los vio apagados («los acabados no se aprecian… tiene que estar en primer plano») y son la primera capa de la carta, también de frente: Holo, un arcoíris de difracción con su cresta brillante que se desliza al inclinarla o mover el ratón; Prismático, purpurina cuyas motas destellan cuando la carta se inclina hacia ellas; Relieve braille, celdas braille completas en relieve con un mapa de normales y solo un leve brillo cálido; Corrupto, líneas de escaneo y filas que fallan partidas en magenta y cian (más con el puntero); Fisura, estática violeta y vetas de cristal que se encienden al inclinarla. Si el equipo no puede crear la vista pro, la clásica: la misma carta con luces simples, sin reflejos, bruma, resplandor ni polvo. Sin WebGL2, la carta plana por las dos caras con un aviso |
| **Ficha de reliquia** (`hangar/RelicSheet.tsx`) | equipar, ver | Plan «escáner pro», parte D. A la izquierda la carta en 3D (`InspectorView`); a la derecha la rareza, el acabado, la designación, el nivel y, al equipar, «Va a la ranura N» o «Sustituye a X». «Lo que hace» con cada poder y sus números de la configuración viva (`GET /content`): pasiva y su potencia, proyectiles, forma, frecuencia, elemento, fenómeno, núcleo cuásar o doble y fondo. Después los conjuntos (los que estrena, «Nuevo») y el aviso de apilado. La columna de poderes se desplaza por dentro, así «Equipar» y «Volver a la lista» quedan siempre a mano. Se abre al elegir una galaxia en el selector de reliquias (que filtra por fenómeno y rareza) y al pulsar la carta del detalle de la colección (solo ver). Desde el lote 1.1 también la abren el chip de poderes de una reliquia equipada (solo ver, contada con el equipo en el que está: sus conjuntos y su apilado), la vista previa del mercado y las cartas de los trueques y del Tablón (§8 quindecies) |
| **Filtros** | chips de rareza, botón «Filtros», selector de orden, acciones | Una barra de dos filas (2026-11-14). Arriba, chips de 40 px con su rombo y su recuento; el pulsado lleva el borde de su rareza (`aria-pressed`). Debajo, a la izquierda: «Filtros», con el número de activos en una pastilla solar, que abre una fila con Tipo, Paleta, Fenómeno, Acabado, Favoritas y «Limpiar filtros»; y el orden en nuestro desplegable («Más raras» por defecto, Más nuevas, Más antiguas, Más polvo, Menos polvo, Nombre A–Z y Z–A). A la derecha, las acciones Fusionar (solar), Automática y Desintegrar. La pista del modo activo va tras el orden. Todo vive en la URL (`?tier=rare&sort=new`; «Más raras» no se escribe). La fila de filtros se abre sola si la dirección ya trae alguno |
| **Rejilla de cartas** | normal, elegir | Cartas de 200 px, huecos de 24–30 px, anclada a la izquierda; páginas de 30 con «Cargar más». La acción cubre la carta dentro de su inclinación (enlace al detalle o botón de elegir con `aria-pressed`); elegida: anillo Solar y marca; no elegible: velada y `disabled` |
| **Bandeja de fusión** | — | Fija abajo y centrada: «3 de 5», de qué nivel a cuál, el coste en polvo (en `--static` y «No tienes bastante polvo estelar» si falta), Cancelar y «Fusionar ahora» (Solar), deshabilitado hasta que todo cuadra. Todo se ve antes de pedir nada |
| **Modal** | diálogo, confirmación (`alertdialog`) | Panel con labio sobre velo `rgb(2 3 10 / .84)`, sin desenfoque (se recalcula en cada fotograma detrás de lo animado); nombre por su título; el foco entra, no sale con Tab, vuelve al cerrar; Escape y el velo cierran. Lo que no se puede deshacer pide confirmación con lo que da («Se convierte en 113 de polvo estelar. No se puede deshacer») y el foco empieza en Cancelar |
| **Panel de colección** | con galaxias, vacío | Cabecera Sky. Recuento por rareza con rombos (`data-tier`; hueco si no hay ninguna), las más raras (6, o 4 por debajo de 820 px de alto y 3 por debajo de 680) con la primera resaltada, y botón Sky «Abrir colección» o, sin galaxias, «Escanear el cielo» |

Iconos: SVG de trazo redondeado (2,2 px), nunca emojis. Los decorativos con `aria-hidden`. Sobre un color (la barra del lobby, una píldora, una ficha o un botón de color) el icono va **blanco sobre un contorno grueso** (`<Icon outline>`: el mismo dibujo detrás, con un trazo mucho más ancho en `--color-panel-lip` al 30 %, desplazado abajo a la izquierda), que da una profundidad de dibujo animado y se tiñe del color de la ficha. Así se lee igual en cualquier tono y todos se ven iguales (2026-11-17). El texto de al lado conserva su color `--on-*`.

**Pantalla de título.** Barra superior arriba; debajo, el menú anclado a la izquierda (56 px, hasta 660 px de ancho) y el panel de colección a la derecha (40 px, 340–400 px). El bloque se coloca un poco por encima del centro del alto libre y escala con el alto de la ventana (`clamp()` en `vh`: logo 44–100 px, Jugar 128–230 px, losas 84–120 px); si no cabe, se desplaza. En el centro, el cielo muestra las galaxias del propio jugador (§8).

## 8. Fondo vivo

Desde M2a el fondo de acceso son **galaxias reales del motor** (`packages/engine`), sin estación ni planeta: una cada vez, que aparece, se queda y se funde con la siguiente. Lo dibuja `GalaxyBackdrop` con la secuencia pura de `backdrop-schedule.ts`.

- **Cielo:** negro profundo con un leve azul (`#0a0d22` → `#020309`) y un polvo tramado casi imperceptible (ruido de valor con umbral Bayer 4×4 y algo de azar, al 40 %).
- **Galaxias:** semilla nueva en cada una (`crypto.getRandomValues`), fondo `deep_void` o `starfield`. Se descartan Antimatter (papel claro) y Anomaly (parecería un fallo). 96 columnas, o 192 si `devicePixelRatio × ancho ≥ 2400`. Se calculan en el Worker del motor y se componen en un único lienzo WebGL2 fuera de la página, que se copia al lienzo 2D de cada capa (o en 2D sin brillo si no hay WebGL2). No se guardan en caché: cada semilla es nueva y no se volvería a usar.
- **Composición:** la galaxia a la derecha del panel (centro en 64 % × 50 %, lado `min(80vw, 124vh)`), con máscara radial y fusión `screen` para que el lienzo no tenga bordes. La viñeta oscurece el lado del panel y sus bordes toman un 24 % del color de la galaxia, que cambia en 5 s.
- **Secuencia:** escaneo 3,2 s → se ve 14 s → fundido 5 s con la siguiente, que entra con su propio escaneo. El escaneo es una línea braille del color de acento que resuelve los puntos de arriba abajo. Nunca hay más de dos galaxias montadas.
- **Movimiento:** solo transformaciones rígidas de la imagen compuesta, así que la forma no cambia: gira 7° y se acerca un 4,5 % a lo largo de toda su vida, y el brillo respira ±6 % cada 7 s. Con la pestaña oculta el reloj se para.
- **Movimiento reducido:** una sola galaxia, quieta, sin escaneo ni fundido.
- **En la pantalla de título** el cielo muestra las galaxias del jugador, de la más rara a la menos, tal como son (sin fijar el fondo), y se turnan; se descartan igual Antimatter y Anomaly. Sin galaxias, semillas al azar. La galaxia va más al centro (57 % × 46 %, lado `min(66vw, 110vh)`) y la viñeta oscurece los dos lados.

## 8 bis. Escáner profundo y revelado

El momento orquestado del juego (GDD §9). Antes de pagar se ve todo: probabilidades de cada rareza en la próxima tirada (suerte creciente incluida), cuánto falta para la Legendaria segura con su barra, la suerte de bienvenida y, en eventos, la destacada y su garantía. Se paga con el escaneo gratis del día (Terminal), señales (Solar) o monedas (oscuro); sin saldo, el botón se ve apagado antes de pulsar.

- **Terminal CRT:** bisel con relieve y pantalla curva oscura con líneas de escaneo y viñeta, a todo el ancho del panel (un panorama). En reposo, **cielo vivo** (2026-11-17): estrellas que se desplazan, un radar que barre cada 4 s (1,1 s mientras se escanea) y 12 destellos del color de cada rareza, tantos como dicen las probabilidades del próximo escaneo y siempre una legendaria; se encienden al paso del barrido. «Listo para escanear» abajo, sin título encima. En el de evento, en violeta y con la misma altura (2026-11-17).
- **Detrás de la página:** una nebulosa que se mueve despacio (azul; violeta y rosa en el de evento), en su capa recortada para no ensanchar la página.
- **Garantía:** un núcleo (anillo que se llena con los escaneos sin Legendaria y un orbe que brilla más cuanto más cerca); desde el 80 % se calienta y late. `progressbar` con su nombre.
- **Botones «Sobres»** (2026-11-17, elegidos por el propietario entre tres maquetas):
  - «Escanear» sale una vez, como título del bloque, con tus señales y monedas al lado (icono y número). No hay etiquetas por fila.
  - Cada botón lleva el dibujo de lo que abre (una carta, cinco en abanico o un mazo de diez; el abanico se abre al pasar el ratón), «×1», «×5» o «×10» en la letra de título y el precio en una pastilla oscura con el icono de la moneda, sin su nombre.
  - Señales en Solar con labio naranja (UV con labio violeta en el de evento); monedas en azul con labio azul oscuro. Un brillo pasa de vez en cuando.
  - «Mejor precio», una cinta Nova, solo en el tamaño que de verdad ahorra por escaneo. Si no te llega, debajo de la fila sale «Te faltan N … para la de X», con la tirada más pequeña que no llega.
  - Para el lector de pantalla, cada botón dice «Escanear 10, 10 señales».
  - El brillo del núcleo de la garantía sale del cuadrado (`overflow: visible`).
- **«Puede salirte»:** tarjetas de 92 px en una tira que se desplaza por dentro, con su nombre, su rareza y su rasgo más llamativo; los ejemplos llevan «Ejemplo». En el de evento, la galaxia destacada sale en grande en su tarjeta.
- **«Últimos hallazgos»:** una cinta bajo el escáner que avanza sola de derecha a izquierda («vega encontró una Legendaria Aena, hace 2 min») y se para al pasar el ratón o con el teclado; al final, «Tus mejores» de la semana. Es una lista de verdad para el lector de pantalla (la copia que hace el bucle va oculta) y nada se anuncia al moverse. Con movimiento reducido, todo queda quieto.
- **Secuencia** (`revealSequence`, pura y probada), por tirada:
  1. **Estática:** ruido tenue redibujado unas 12 veces por segundo (0,9 s la primera, 0,32 s las siguientes; nunca un destello).
  2. **Señal:** suben tantas barras como pasos de rareza (1 Común … 5 Legendaria), en su color; más barras, más espera (0,52 s + 0,17 s por paso) y suena el clac de la Perkins.
  3. **Escaneo:** la línea del color de la rareza resuelve la imagen real del motor de arriba abajo (1 s + 0,32 s por paso). Espera a que la imagen exista.
  4. **Fenómeno detectado** con su nombre, si lo tiene (1,3 s).
  5. **Fallo de pantalla** solo en Legendaria: dos sacudidas con separación RGB en 0,9 s, por debajo de 3 destellos por segundo (WCAG 2.3.1).
  6. **Carta:** sale de la pantalla girando, por encima del bisel, sobre un halo de su rareza, y suena su acorde (más brillante cuanto más rara; arpegio en Legendaria).
- **Ritmo:** una tirada espera al jugador en su carta; en una de cinco o de diez las cartas siguen solas (1,9 s). Pulsar la pantalla o «Seguir» lleva a la carta de la tirada actual o a la siguiente; «Saltar» va al resumen. El resumen ordena de más a menos rara.
- **Accesibilidad:** cada carta revelada se anuncia («Legendaria: Kathra») en una región educada; el sonido se silencia con un botón y se recuerda; todo con teclado.
- **Movimiento reducido:** sin fallo de pantalla ni sacudidas, estática quieta, la imagen aparece con un fundido y cada carta espera al jugador.
- **Sonido:** sintetizado con WebAudio (sin archivos, la CSP no cambia), siempre después de un clic del jugador.
- **Fusión:** la galaxia nueva de una fusión usa este mismo revelado.


### Presentación pro (escáner y fusiones)

Plan «escáner pro», parte B. Activada por defecto [U, 2026-11-12]; se apaga en Ajustes → Pantalla.

**Cuándo sale la clásica:** sin WebGL2, mientras el tutorial guiado está en el escáner, o con el ajuste apagado. La fusión automática no tiene revelación.

**Fusión** (plan «fusión pro»): en vez del salto, las galaxias que entran aparecen en anillo alrededor de un núcleo (`ignicion`), giran cada vez más rápido y más cerca mientras el núcleo anticipa la rareza (`orbita`, con `ascenso` a veces), se hunden en él una a una (`colapso`) y la nueva nace de la explosión (`impacto`, `carta`). Con movimiento reducido, el anillo se funde en su sitio.

**Cómo está hecha:**
- **Línea de tiempo:** una sola de GSAP, en pausa, construida a partir de un guion de datos (`scanner/pro/script.ts`, `GUION`).
- **Rig:** la línea de tiempo no mueve elementos. Mueve un «rig» de números, que leen en cada fotograma la escena 3D (three.js, en su propio trozo) y las capas del DOM (variables CSS).
- **Reloj:** el reloj de audio lleva el tiempo, así imagen y sonido no se separan.

**Fases:**
1. **Cierre:** al pulsar, dos bandas negras cierran la pantalla, de arriba abajo y de abajo arriba, hasta el negro absoluto. Ocurre mientras la petición viaja.
2. **Ignición:** nace un punto de luz con un destello anamórfico y las bandas se abren a formato cine (12 % arriba y abajo).
3. **Salto:** viaje warp entre estrellas que se estiran. Desde rara, la estela toma el color de la rareza máxima.
4. **Ascenso:** a veces, una épica finge acabar y una legendaria rompe de violeta a dorado, con un solo destello.
5. **Caída:** una estrella fugaz, o diez en lluvia, la primera del color máximo.
6. **Impacto:** un parón, dos ondas expansivas, un resplandor y chispas.
7. **Las cartas:**
   - **Una tirada:** la carta sube boca abajo y gira. En la banda inferior, el nombre se escribe letra a letra y la rareza se estampa con sus rombos (1–5).
   - **Cinco** (2026-11-17): igual que diez, en una sola fila centrada y un poco más grandes.
   - **Diez:** las cartas caen boca abajo en una rejilla de 5×2, de menor a mayor rareza. Giran en cascada, con el canto encendido en su color justo antes. Épicas y legendarias pasan a primer plano, la legendaria con rayos dorados.
   - **«¡Destacada!»** bajo la banda superior y **«Fenómeno detectado»** dentro de ella.
8. **Resumen:** el mismo de la clásica, sobre el cielo apagado.

**Durante la cinemática:**
- **Controles:**
  - «Seguir» (clic, Espacio) va a la siguiente parada y nunca se salta una revelación;
  - «Saltar» y Escape van al resumen;
  - los dos se ignoran 400 ms al empezar y 250 ms tras cada salto.
- **Una tirada** espera en su carta («Pulsa para seguir»).
- **Imagen que no llega:** la carta espera hasta 4 s antes de girar.

**Sonido:**
- cada momento tiene su sonido sintetizado;
- se puede cambiar por un archivo en `src/assets/audio/escaner/` (ver su `LEEME.md`);
- la música son cuatro capas de un mismo bucle, que entran según la rareza más alta vista;
- la música del juego espera mientras tanto.

**Movimiento reducido:**
- sin salto, ascenso, temblores, destellos ni parones;
- las cartas aparecen y se descubren con fundidos.

**Fotosensibilidad** (comprobada por test): como máximo 2 destellos por segundo, con opacidad de 0,6 o menos y ninguno rojo.

**Rendimiento:**
- un contexto WebGL que se devuelve al cerrar;
- resolución de 1,5 como mucho, que baja a la versión ligera si los primeros fotogramas pasan de 20 ms.

**Ensayo** (`/admin/escaner-ensayo`): la reproduce con tiradas inventadas, para dirigirla. Detalle en el plan.

## 8 ter bis. Fondo del lobby

El fondo de `/incursion` (2026-11-28, el propietario: «muchísimo más currado y animado para cada sector»). Es un lienzo 2D (`hangar/LobbyScene.tsx`) de unas 360 filas escalado por un número entero, con todos los fotogramas de cada sprite y a 30 fotogramas por segundo. Se pausa con la pestaña oculta.

- **El arte de cada sector** se pinta en Aseprite (`art/lobby/paint-<bioma>.lua`, librería `art/lobby/lib.lua`) y se exporta a `hangar/lobby-art/<bioma>/`. Solo se carga el del sector elegido. Cada sector lleva:
  - **panorámicas de 960×360**, más anchas que la vista para el paralaje y las pantallas ultrapanorámicas:
    - el cielo (`sky`);
    - una capa delantera que enmarca la plataforma (`front`);
    - opcional, una luz que respira (`breathe`, con su brillo animado);
  - **su hito animado** (`landmark`): su Núcleo, colosal y a lo lejos;
  - **sus destellos** (`flash`);
  - **rocas en primer plano** (`rocks`);
  - opcional, **criaturas o restos a la deriva** (`drifter`);
  - **motas** de su color y su viento.

  Cómo se anima cada tira (fotogramas, ritmo, sitio del hito) está en `SCENE_SPEC` (`hangar/lobby-scene/art.ts`). Un bioma aún sin arte usa el cielo pintado en código.
- **Los cinco sectores:**

  | Sector | Cielo y luz | Capa delantera | Hito | Destellos y deriva |
  | --- | --- | --- | --- | --- |
  | **Nebulosa Exterior** | nubes violetas con la emisión rosa tras la sonda | pilares de polvo | la Colmena, con una ola de luz en sus celdas y el núcleo latiendo | relámpagos violetas |
  | **Anillos de Escarcha** | noche azul con hielos a la deriva; aurora verde y violeta que respira | agujas de cristal de tres caras con luz fría por dentro | el gigante helado con sus anillos girando | destellos en el hielo |
  | **Arrecife Hueco** | abismo violeta y verde azulado con redes cáusticas, el arrecife hueco en el horizonte (arcos con luz y chimeneas); haces de luz que respiran | coral cuerno de ciervo, esponjas de tubo con la boca encendida, coral cerebro y abanicos | la Anémona, con su corona de tentáculos meciéndose y las puntas encendidas por turnos | pulsos de esporas; medusas que suben |
  | **Forja Rota** | humo y ceniza sobre un horizonte fundido, la rueda rota y las chimeneas en silueta; el resplandor de la forja respira | un pilar roto con grúa y un engranaje colosal medio enterrado, con grietas de metal fundido | el Yunque, con su núcleo fundido latiendo y un martillo que cuelga de lo alto y golpea con chispas | chispas lejanas; trozos de engranaje que giran |
  | **Fisura de la Señal** | vacío violeta con líneas de barrido rasgado por la Fisura (blanca, con bordes cian y magenta); bandas de estática que parpadean | torres de antena rotas y monolitos de la señal | la Señal, que emite anillos, late y se rompe en franjas | ráfagas de fallo; fragmentos de señal |

- **Composición:** la luz del bioma brilla detrás de la plataforma, la capa delantera la enmarca y el hito queda arriba a la derecha del escenario. Las flotas vuelan por encima de la plataforma, nunca detrás de la sonda del jugador. La galaxia de la reliquia queda arriba a la izquierda.
- **El director** (`hangar/lobby-scene/director.ts`, con semilla) decide qué pasa y cuándo. Nunca pasa lo mismo dos veces seguidas.
  - **Flotas:** en formación de V, línea o escolta, con sondas distintas: las del jugador, con sus skins, mezcladas con el resto. Van separadas al menos su ancho más 6 px y a escala entera (×1, o ×2 si pasan cerca), cada una con su llama y su estela, en tres profundidades y en los dos sentidos.
  - **Además:** convoyes lejanos de luces, naves que salen del hiperespacio, cometas y los destellos del bioma.
  - **La escaramuza:** la fauna del sector contra tres sondas, a la derecha de la plataforma.
- **Movimiento reducido:** una imagen fija compuesta con una flota y la escaramuza, que se vuelve a pintar cuando llega el arte o cambia el tamaño.

## 8 ter. Hangar y resultados

Antes y después de cada incursión (GDD §5.1, §8.4, §11.3 bis). Consulta de ui-ux-pro-max: indicador de carga accesible en la acción principal, números con formato español, tablas estrechas y conteos que desaceleran al llegar.

- **Hangar:** la misma cabecera que la colección (volver, título y saldo) y tres paneles (en dos columnas por debajo de 1400 px, con las reliquias debajo):
  - **Sector** (M3b-3, GDD §5.5).
    - **Arriba, el elegido:** nombre, la insignia «Temporada» en Ultravioleta si lo es, la descripción, el Núcleo con su sprite en una caja roja suave y la fauna en losas de 56 px.
    - **Debajo, las losas de los 5 sectores:** las mismas que las de las sondas, con el sprite de su Núcleo a 1× (40 px).
      - **Abiertos:** su línea es «Elegido» (Solar), «Temporada» (Ultravioleta suave) o «N especies».
      - **Cerrados:** lo que los abre, «Derrota a <Núcleo del sector anterior>», con su barra 0/1. Una temporada cerrada dice «Fuera de temporada», sin barra.
  - **Sonda** (M3b-2, GDD §6). Consulta de ui-ux-pro-max: el estado elegido no se marca solo con color, y el progreso se muestra con una barra.
    - **Arriba, la elegida:** su sprite a 7× a la izquierda y, a la derecha, el nombre, la descripción, vida, velocidad y su peculiaridad en una losa.
    - **Nivel** (M4b-1, GDD §6). Consulta de ui-ux-pro-max: el estado activo se marca con color y borde, el estado final no depende de una animación, y los botones desactivados dicen por qué.
      - Una losa con «Nivel 3 de 10» y diez pips: los conseguidos en Terminal con brillo y los que faltan en `--panel-lip`.
      - Debajo, lo que da el nivel en Terminal («+6 % de vida y +4 % de daño»).
      - El botón Solar «Subir a nivel 4», con su coste («60 componentes y 1000 monedas»). Sin fondos está desactivado y dice «Te faltan…»; al 10 dice «Nivel máximo».
    - **Arma inicial:** un grupo de tarjetas de radio (la base y sus dos variantes), con nombre y qué hace. Las tarjetas van en columnas de 260 px como mínimo: una por fila cuando el panel es estrecho.
      - Cada tarjeta lleva la escena del arma en acción, pintada en Aseprite: 32×32 a ×2, cuatro fotogramas con `steps(4)`, quieta con movimiento reducido. Las fuentes están en `art/weapons` y las genera `paint-weapons.lua`.
      - Las variantes de doble, amplia o cadena enseñan su diferencia. Las de elemento usan la rampa de su elemento y sus partículas (copos, llamas, chispas, gotas, burbujas, prisma, grietas o glifos).
      - En la incursión, el icono de 12×12 de una variante es el de su base:
        - teñido con las dos tintas de su elemento;
        - o con una marca de 4×4 en la esquina: dos barras para la doble, un anillo para la amplia, puntos para la cadena y un galón para la rápida.
      - La elegida lleva borde y brillo Solar y una marca.
      - Una cerrada lleva borde discontinuo, el icono en gris, un candado y «Se abre en el nivel 8».
      - El foco es un anillo hielo alrededor de la tarjeta.
      - Elegir otra se ve al instante, y si el servidor la rechaza vuelve la anterior con su error.
    - **Debajo, las ocho sondas** en losas horizontales: sprite a 3×, nombre y una línea. Van en columnas automáticas de 168 px como mínimo, para que haya dos también con tres paneles en portátiles de 1440–1600 px; el texto pasa a dos líneas si no cabe.
    - **Desbloqueadas:** son botones con relieve, cuya línea es el arma inicial. La elegida lleva borde y brillo Solar, «Elegida» en Solar y una marca. Al pulsar otra, su borde late en Solar mientras se guarda.
    - **Bloqueadas:** borde discontinuo, el sprite en gris oscuro con un candado y lo que la gana («Juega 3 incursiones», «Derrota 3 Núcleos», «Llega a la capa 4», «Extrae 5 veces», «Elimina 2000 enemigos»). Debajo, una barra Terminal con el conteo «1/3» al lado. Sin condición, «Llega pronto».
    - El panel de la sonda es algo más ancho que el del sector (1,15 fr frente a 1 fr) para que quepan dos columnas de losas.
  - **Reliquias:** seis ranuras en 3 × 2, con estos estados:
    - **Abiertas:** borde discontinuo y «Elegir reliquia».
    - **Cerradas:** candado y «Se abre más adelante».
    - **La siguiente** (M4c-1): borde discontinuo Solar, candado Solar, lo que la abre («Juega 5 incursiones»), una barra Solar y «2/5». Con el hito cumplido el borde pasa a continuo y late despacio (quieto con movimiento reducido), y aparece «Abrir ranura» con su polvo. Ver §8 nonies.
    - **Ocupadas:** la carta, el nombre, la familia (hielo), el elemento (chip de su color), el fenómeno y la potencia, con un botón para quitarla.
    - **La misma familia apilada** (M4c-1, §8.6): la potencia de cada carta ya cuenta la regla, y si una familia llega a tres se explica debajo de las ranuras, en tinta apagada: «Desde la tercera reliquia de la misma familia, cada una rinde la mitad que la anterior».
  - **Conjuntos** (M3b-1, GDD §8.3), bajo las ranuras, en columnas automáticas de 260 px como mínimo:
    - **Activos:** losa con borde Solar y un leve brillo, con el nombre, la condición («Dos o tres galaxias de la misma paleta») y el bonus en Solar («Potencia elemental +25 %»). Si hay un escalón mayor, una pista apagada dentro («Con una tercera galaxia de Oro solar»).
    - **A una galaxia:** losa con borde discontinuo y texto apagado (color, no opacidad, para no bajar el contraste): «Falta una galaxia con Galaxia satélite».
    - **Ninguno:** una línea que explica cómo se consiguen.
    - Un cambio de equipo rechazado (409) se dice debajo de las ranuras, en rojo y con `role="alert"`.
- **Elegir reliquia:** un diálogo con la colección por rareza. Las galaxias de otra ranura muestran «Equipada» y no se eligen.
- **Barra de lanzamiento:** fija abajo para que se vea siempre, también a 1280×720. A la izquierda va el rendimiento del día, en Terminal con «Premio completo: te quedan 2 h 40 min hoy» o en Solar con el tramo actual, y su explicación. A la derecha, «Lanzar incursión»: Solar, de 76 px, con relieve y `aria-busy` mientras se prepara.
- **Resultados:**
  - **Título:** «Extracción completada» en Terminal, «Sonda perdida» en rojo o «Incursión abandonada» en Solar.
  - **Datos de la partida:** cuatro datos (profundidad, tiempo, bajas y nivel).
  - **Botín:** una tabla con una fila por capa y su multiplicador, «Sin extracción se cobra la mitad» en rojo cuando toca, y los tramos del día como píldoras (las recortadas, en Solar).
  - **Cobrado:** grande, con contadores que suben (fijos con movimiento reducido).
  - **Acciones:** «Volver al inicio» y «Otra incursión», que tiene el foco.
- **Resultado sin enviar:** «Enviando el resultado». Si no llega, «No se pudo enviar el resultado. Se guarda hasta que llegue» con «Reintentar».
- **Colección:** una galaxia equipada lleva la chapa Terminal «Equipada». En su detalle, Desintegrar está deshabilitado y debajo se explica por qué. En la fusión no se puede elegir.

## 8 quater. Arena de las incursiones

La pantalla del juego en sí (GDD §5, §17.2–17.3). PixiJS v8 solo dibuja la simulación; el HUD es React encima (§8 quinquies). Consulta de ui-ux-pro-max: estilo *pixel art* (nitidez sin suavizado, paleta limitada, animación por fotogramas), contraste ≥ 4,5:1 en todo texto, poco movimiento a la vez y respeto de `prefers-reduced-motion`.

- **Escala:** zoom entero (`round(alto / 340)`, mínimo 1) con muestreo `nearest`; la cámara se redondea a píxeles de pantalla. Se ve una altura de mundo de ~340 u (300–400 según el monitor) y como mucho **21:9** de ancho; lo que sobra son **bandas laterales** con estática tramada oscura y un filete `--panel-lip`, sin ventaja de visión.
- **Zoom con la rueda [U, 2026-11-11]:** en solitario y en grupo, la rueda del ratón acerca la vista a pasos enteros, hasta el doble de cerca (a 1080 px, de ×3 a ×6), y la devuelve. La vista de siempre es la más lejana. Entre pasos se desliza unos fotogramas (al instante con movimiento reducido), y el nivel se recuerda en el navegador para la próxima incursión. Solo cambia el dibujo: la simulación y el lockstep no se enteran, y cada jugador del grupo tiene el suyo.
- **Suelo:** `--void` con nubes de nebulosa tramadas (Bayer 4×4) en violeta y azul muy apagados (contraste ≤ 1,6:1 con el fondo), motas braille muy tenues (32 %) y un leve paralaje de estrellas al 50 %. Las rocas, el hielo, el coral, la escoria y los cristales del bioma son **objetos rompibles** de la simulación (SIM 1.7.0): opacos, con un destello blanco de vez en cuando que dice «se puede romper», una barra de vida roja de 2 px encima en cuanto reciben daño y grietas al bajar del 66 % y del 33 %. Al romperse estallan en partículas del polvo del bioma y sueltan componentes y polvo. Todo es determinista por trozos de 256 u y sin colisión.
- **Sprites (pixel art en código, contorno de 1 px `#0b0c24`, luz arriba a la izquierda):**
  - **Sonda Lumen:** cuerpo hielo y blanco con visor cian y propulsor Solar que parpadea; mira hacia donde se mueve (volteo horizontal).
  - **Fauna de la Estática:** cada especie con su tono para reconocerla al vuelo, con acentos magenta y cian de la Estática. Ácaro: magenta. Célula: violeta. Manta: azul tinta con bordes magenta. Coral: coral y naranja. Caparazón: placas acero con núcleo magenta, y su frente blindado es un arco claro visible. Jefe: colmena de 40 px con celdas, grietas y núcleo que late.
  - **Proyectiles:** los propios son claros y fríos (hielo, Solar, violeta del arco); los enemigos son círculos `--static` con centro blanco y contorno, siempre distinguibles por forma y color de los propios.
  - **Botín:** fragmentos de datos como gemas braille en **verde Terminal** (1 y 5; el 25 en Solar), lo único verde del suelo. Monedas Solar, polvo hielo centelleante, kit de reparación rojo Nova con cruz blanca, **imán** de herradura roja con puntas blancas que parpadean (al recogerlo, onda verde y todos los datos del mapa vuelan hacia quien lo cogió) y **componente** como tuerca de acero con núcleo Terminal.
  - **Botín que caduca** (2026-11-22, SIM 1.21.0): un fragmento de datos o un kit de reparación que nadie recoge avisa en sus últimos `pickups.fadeSeconds` antes de desaparecer. Parpadea suave y cada vez más deprisa (de menos de 1 a menos de 3 veces por segundo) mientras se apaga hasta un tercio. Con movimiento reducido solo se apaga, sin parpadeo. El resto del botín, y lo que ya vuela hacia una sonda, no cambia. Lo que queda fuera de la vista no se dibuja.
  - **Dash** (el del jugador, SIM 1.12.0: SHIFT, Espacio, A o RB): la sonda recorre su distancia en 0,15 s, deja 5 imágenes fantasma cian (o del color de su skin) que se apagan en 0,28 s, chispas en el origen y el destino y un «whoosh» de ruido filtrado, más largo con un Cometa. La invulnerabilidad es un brillo suave con un aro cian, no un parpadeo. Con movimiento reducido no hay estela.
  - **Medidor del dash** (HUD, junto a la vida): la primera tecla del dash del jugador («SHIFT» por defecto) y un rombo por carga en el cian del dash, encendido si está lista. La siguiente se llena de abajo arriba mientras vuelve (se desliza entre lecturas del HUD) y salta un poco al llegar. Durante la pausa entre dos dashes las listas se atenúan y la tecla se apaga. Para lectores de pantalla dice «Dash con SHIFT o Clic izquierdo: 1 de 2 cargas, la siguiente en 3 s», con sus teclas. Con movimiento reducido no hay saltos ni deslizamientos.
  - **Carta elegida en grupo:** brilla en solar, crece, sube un poco y vuela al kit (abajo a la izquierda) en 0,52 s mientras las otras se apagan y la tira se desvanece; suena la confirmación. Con movimiento reducido, solo un fundido de 0,16 s.
  - **Carga de una incursión en grupo:** a pantalla completa sobre la arena, con el degradado del bioma del sector, «Incursión en grupo», el nombre del sector, una tarjeta por jugador (su sonda con su skin, su nombre o «Tú» con borde solar, su sonda) y los pasos Conectando › Preparando la arena › Esperando al equipo › Despegue con una barra solar. Desde el 2026-11-17 tapa la salida de verdad:
    - en cada tarjeta, «Conectado» (verde) o «Conectando» (latiendo) según quién tiene ya la partida abierta;
    - en cuanto la arena está dibujada, la pantalla se vuelve un velo translúcido del bioma (`.see`), más oscuro bajo la tarjeta, y el mundo en su primer fotograma se ve alrededor;
    - con todos dentro (o pasados 10 s), un 3-2-1 grande en Solar contado con el reloj del servidor;
    - se va, con un fundido de 0,3 s, cuando la partida corre de verdad en este navegador (el primer tick dado y al día), nunca antes de 1,2 s.

    Al volver a una partida en marcha no hay cuenta atrás: se va al ponerse al día. Es un `status` con `aria-busy`; con movimiento reducido no hay animaciones.
  - **Controles (Ajustes › Incursión):** una cuadrícula de dos columnas con cada acción y sus dos huecos. Al pulsar un hueco, se vuelve solar y dice «Pulsa una tecla»; Esc cancela. La línea de estado avisa si una tecla se quitó de otra acción. La × de cada hueco aparece al pasar el ratón o con el foco. En la pausa se ocultan la ayuda y la línea del mando.
- **Lienzos que solo se leen** (lote 1.1): un sprite que se vuelve imagen (`spriteDataUrl`, `spriteSilhouetteUrl`: el glifo de las tarjetas del mundo, el hangar, el Códice) y la tira de una sala que se enciende al repararla (`stripPixels`) se pintan en un lienzo en memoria (`willReadFrequently`). Leer uno de la GPU espera a que acabe todo lo que tiene en cola: con la arena dibujando, la tarjeta de la baliza congelaba la página varios segundos en una GPU por software. Los lienzos que se vuelven a dibujar en pantalla siguen en la GPU. También viven en memoria las caras del inspector 3D (`inspectorFaces`: frente, chips, relieves, dorso, máscara y bruma, que solo se suben a WebGL como texturas), las capas de trabajo del relieve braille cuando el lienzo en que se dibujan está en memoria (en una carta en pantalla siguen en la GPU) y el polvo del fondo de acceso (`dustImage`). En una GPU por software, las caras tardaban más de un segundo en cada ficha y frenaban las demás páginas.
- **Capas:** suelo → decoración → recogidas → áreas (charcos, novas, auras, campo lento) → avisos → enemigos → sondas → disparos → efectos y números.
- ***Juice*:**
  - **Golpe:** destello blanco de 6 ticks y número de daño (Fredoka 700 blanco con contorno oscuro; crítico Solar y más grande) que sube 18 px y se apaga en 0,6 s. Como mucho 60 números a la vez; los demás se suman al último.
  - **Bajas:** explosión de 6–10 partículas del color de la especie.
  - **Elementos:** partículas de su color (quemadura naranja, ralentización azul, corrosión verde, descarga violeta, hackeo ámbar, robo de vida rojo, escudo esmeralda, rebote neón).
  - **Daño recibido:** sacudida de 3 a 6 px que decae al 85 % por fotograma, más un borde rojo en la pantalla (HUD).
  - **Élites y jefe:** cada 0,8 s, durante 80 ms, glitch de la Estática con copias desplazadas 1 px en rojo y cian.
  - **Anomalía de una reliquia** (`arena/stage/anomaly.ts`): un fallo a propósito, en el lenguaje del glitch de la Estática y la rasgadura de la Fisura, a saltos de 1/20 s y siempre local. Sobre la sonda sale «¡Anomalía!» en magenta, con una sacudida de 2 y un chasquido de estática seguido de dos pasos cuadrados que bajan.
    - **Salto:** donde estaba quedan sus copias roja y cian temblando 0,3 s, una línea rota de estática hasta el destino y una rasgadura de cuatro franjas lila y magenta. La sonda y la cámara se deslizan 0,12 s y la sonda aparece en escalones con sus copias juntándose.
    - **Congelación:** un anillo de estática en arcos rotos que se cierra sobre su radio, con un velo lila de 0,07.
    - **Descarga:** un rayo quebrado magenta o cian hasta cada enemigo golpeado.
    - **Fotosensibilidad y grupo:** la rasgadura no pasa de 0,35 ni sale más de 2 veces por segundo, y solo en la tuya. La de un compañero se ve con la mitad de chispas, sin rasgadura ni sonido.
    - **Movimiento reducido:** sin deslizamiento, temblor ni rasgadura; contornos quietos que se apagan.
- **Avisos (siempre antes del golpe):**
  - **Embestida:** banda roja translúcida que late, con flecha.
  - **Ráfaga del jefe:** anillo que se cierra.
  - **Explosión de Inestable** (2026-11-14): todo su alcance con un borde rojo grueso que parpadea cada vez más rápido y un relleno que crece hasta que estalla (1,2 s). Su mecha pita cada vez más seguido. Al estallar: un destello naranja con el centro blanco, una onda naranja hasta su alcance, chispas naranjas, rojas y amarillas, una sacudida de 5 px y un «bum» grave. Con movimiento reducido el borde no parpadea y no hay sacudida.
  - **Lanza** (tiradores `lancer`, M3b-3): la misma banda que la embestida, del largo de su alcance, mientras apuntan.
  - **Salto** (`blink` de fauna y Núcleos): círculo rojo que se llena donde va a aparecer. Al saltar, chispas lila donde estaba y violeta donde llega. Un Núcleo que salta queda como un fantasma (20 % de opacidad) hasta aparecer.
  - **Minas** de los Núcleos: el mismo aviso de la explosión de Inestable, uno por mina, y el mismo estallido.
- **Apoyo** (`support`, M3b-3): anillo verde Terminal si cura y lila si escuda. Cualquier enemigo con escudo lleva el círculo hielo, sea élite o no.
- **Biomas** (M3b-3, GDD §5.5). Cada sector cambia los tres tonos de la nebulosa, las estrellas, las motas y las rocas, siempre oscuros y de poco contraste; los avisos son del mismo rojo en todos. Consulta de ui-ux-pro-max: la legibilidad de los avisos no depende del fondo.
  - **Nebulosa Exterior:** la de M3a.
  - **Anillos de Escarcha:** bruma azul fría y cristales de hielo.
  - **Arrecife Hueco:** violeta y turquesa, con corales rosa y turquesa.
  - **Forja Rota:** humo pardo con estrellas de brasa y escoria con ascuas, lejos del rojo de los avisos.
  - **Fisura de la Señal:** estática violeta y esquirlas flotantes.
- **Tormenta del Núcleo** (plan «banda sonora, skins, perfil y entorno», parte E): solo dibujo, en un registro de efectos de entorno (`arena/stage/environment.ts`) donde cada evento del mundo futuro es una entrada más. Mientras hay un Núcleo, el fondo entra en tormenta en 2 s y sale en los 2 primeros segundos de su caída (lote 1.1), antes de que estalle; el nivel sale de la fase de la simulación, así que una repetición que salta se ve bien. La nebulosa vira al color de peligro de la paleta activa, el velo oscurece, salen ondas de choque lejanas del Núcleo, las estrellas se estiran un poco hacia él y los bordes laten en rojo (un latido cada 2,6 s). Cada bioma añade lo suyo: relámpagos violeta (Nebulosa Exterior), ventisca de esquirlas (Anillos de Escarcha), pulsos bioluminiscentes (Arrecife Hueco), lluvia de ascuas (Forja Rota) y desgarros de glitch (Fisura de la Señal). Vive bajo el mundo, en luz que se suma, y nada tapa la fauna ni los disparos.
  - **Fotosensibilidad:** como mucho 2 destellos en un segundo, nada por encima de 0,35 de opacidad y nunca rojo a pantalla completa.
  - **Movimiento reducido:** solo el tinte y la viñeta, quietos.
- **Fauna y Núcleos de M3b-3:** se dibujan por regla con la forma, tres tonos del bioma con luz arriba a la izquierda, rasgos a mano y un contorno de 1 px. Llevan dos fotogramas, y los Núcleos se pintan en 40×40 como la Colmena. En la arena, cada Núcleo se escala para que el lado mayor de su dibujo (su caja opaca, la de todos sus fotogramas) mida el diámetro de su cuerpo en píxeles de pantalla enteros, centrado en esa caja; el anillo de peligro y las copias de glitch siguen la misma escala (lote 1.1, `stage/boss-scale.ts`). PERKINS presenta cada sector y cada Núcleo nuevos la primera vez, con una línea.
- **Baliza de extracción (lote 1.1, `stage/beacon.ts`):** llega del cielo con un haz que cae en 0,35 s y una onda de choque en el suelo; su plataforma se despliega por 12 segmentos, con un anillo braille que gira y 8 luces de aterrizaje. Una columna de luz Terminal (las texturas de rayo de `beams.ts`) sube de ella con motas; cada sonda dentro le manda un hilo de luz, y al aguantar los segmentos se llenan en el sentido de las agujas del reloj y la columna se ensancha. En sus últimos 10 s los segmentos parpadean en rojo, las luces corren y la columna titubea (como mucho 2 bajadas por segundo). Al extraer, la columna estalla en blanco y la sonda sube por ella; si se cierra sin nadie, se apaga en medio segundo. Con movimiento reducido aparece entera y quieta: sin haz que cae, sin giro, sin motas ni parpadeo y sin despegue.
- **Sonidos de la baliza:** al llegar, un silbido que cae, un golpe al posarse, un tic por segmento al desplegarse y una campanilla; cada segmento que se llena suena una nota más aguda; en sus últimos 10 s, un tic por segundo, más agudo en los 3 últimos; al extraer, un silbido que sube sobre el arpegio.
- **Caída del Núcleo** (lote 1.1, SIM 1.22.0; `arena/stage/core-fall.ts`, la demo «caída» que aprobó el propietario). El golpe final ya no suelta el botín: la simulación para la pelea `coreFall.seconds` (`deepSeconds` en un Núcleo profundo) y el escenario hace el espectáculo en la cámara del juego y a su escala de píxel:
  - **Golpe:** el Núcleo se queda blanco 0,14 s, un anillo blanco y chispas Solar y Nova, y una sacudida de 7 px.
  - **Onda:** un anillo de luz sale del Núcleo a la velocidad de la simulación (`coreFall.wave`). Cada enemigo que alcanza se deshace en sus propios píxeles (sin el contorno), que flotan y se apagan; no dan botín.
  - **Estelas:** el Núcleo se llena de luz blanca y tiembla. Lanza anillos del color del bioma, estelas blancas que se deshacen en la punta como los rayos (`beams.ts`) y pequeños estallidos pintados en Aseprite (`fx-boom`, 6 fotogramas de 16 px, teñidos del bioma). Un velo oscuro de 0,2 cubre el campo para que la luz se lea, y la cámara se inclina un 35 % del camino de la sonda al Núcleo, 120 unidades como mucho, para que una sonda lejos del Núcleo, en grupo, no salga de su pantalla (la puntería sigue saliendo de la sonda).
  - **Implosión:** estelas y motas vuelven hacia él, encoge hasta un punto blanco y aguanta la respiración.
  - **Estallido:** un destello blanco a pantalla completa (0,9, 0,35 con movimiento reducido) que se apaga en 0,35 s, tres anillos, cien chispas, sus píxeles volando, estallidos grandes y una sacudida de 10 px. Después la cámara vuelve a la sonda en 1,5 s y el botín de siempre (cofre, imán) espera en el suelo.
  - **Color del bioma:** lila en la Nebulosa, cian en la Escarcha, turquesa en el Arrecife, naranja en la Forja y magenta en la Fisura.
  - **Topes:** como mucho 1600 píxeles de luz y restos a la vez (800 con movimiento reducido).
  - **Sonido:** un crujido grave al golpe, un zumbido que sube de tono y de filtro mientras se llena (se calla en pausa y a más de ×2), un siseo por cada enemigo que se deshace y un estallido con un acorde mayor brillante. La música baja a la mitad sin pararse y suenan dos remates (`coreFall` al caer, `coreDown` al estallar). PERKINS lo celebra una vez por jugador en su canal (`Comms.tsx`), detrás del aviso de la baliza y antes de su línea, que espera en la cola.
  - **Movimiento reducido:** la luz y los anillos se quedan, sin cámara, temblor ni parpadeo y con la mitad de partículas.
- **La muerte de la sonda** (2026-12-12; `arena/stage/probe-death.ts` y `mosaic-filter.ts`, el storyboard del propietario). Antes la sonda desaparecía bajo «Sonda perdida»; ahora se ve en 5 s como mucho, solo en las partidas propias (nunca en las repeticiones ni al mirar en directo). La simulación no cambia: la escena lee cuándo cae tu sonda y dibuja. El letrero «Sonda perdida» ya no sale encima (lo dice el resultado; un lector de pantalla lo oye igual) y el HUD se funde mientras dura (`.arena.dying`), sin coger clics: todos van al campo y saltan el final:
  - **Golpe** (0–0,3 s): la sonda se queda blanca (su silueta del atlas, también con skin), un anillo, chispas blancas y una sacudida pequeña de la cámara, y los efectos van a cámara lenta (0,3×, que vuelve a 1× en 0,8 s).
  - **Carga** (0,3–2 s): la cámara se acerca a la sonda (hasta el doble), la lleva hacia el centro y se inclina 3°. El mundo pierde el color y después la luz (filtro de matriz de color en el fondo, el velo, el cielo, el mundo y las cifras) mientras una viñeta negra de píxeles (bandas del tamaño de un píxel del arte) se cierra desde los bordes. La sonda, sin filtro, es la única luz: brilla, tiembla y suelta destellos blancos.
  - **Implosión y destello** (2–2,2 s): su luz se encoge hasta un punto y la pantalla se queda blanca como al caer un Núcleo (0,9, o 0,35 con movimiento reducido). Desde aquí, una tecla, un clic o A o B del mando saltan al mosaico. F1–F12 y los atajos con Ctrl, Alt o Meta siguen siendo del navegador y no saltan.
  - **Estallido** (2,2–3,4 s): un disco de luz que se hincha y se apaga, una sacudida fuerte, tres anillos y cuatro estallidos más pequeños a su alrededor (como los de un Núcleo), chispas blancas y Solar, sus píxeles volando (blancos al soltarse, luego de su color) y las monedas y el polvo que pierde la muerte (la mitad del botín, GDD §5) saltando a su alrededor; como mucho 24 monedas y 16 de polvo. El color, el zoom y la inclinación vuelven en 1,2 s.
  - **Mosaico** (3,4–4,8 s): toda la pantalla se rompe en cuadros que crecen de 1 a 32 px mientras se funde a negro, y sale el resultado.
  - **En grupo:** cada uno ve solo la suya. Al caer, una versión corta (2 s, a media fuerza, sin cámara lenta porque el mundo sigue): el blanco, un destello pequeño y chispas, y la sonda se queda en el suelo con su aspecto de caída y sus arcos de reanimar; el aviso «Has caído» sale al acabar. Si cae todo el grupo, la tuya estalla donde está (3,2 s); si caíste la última, la secuencia entera; si ya mirabas a un compañero, solo el mosaico (1,4 s). Al agotarse la cuenta atrás, tu sonda se deshace en sus píxeles (0,8 s). Si te reviven a media caída, o vuelves en la capa siguiente mientras se deshace, se acaba al momento. Mientras la cámara se acerca, las tarjetas del mundo se apartan; las flechas hacia los compañeros siguen en el borde.
  - **Topes:** como mucho 700 píxeles de luz y restos a la vez (350 con movimiento reducido).
  - **Sonido:** un crujido y un golpe grave al caer, un tono que sube con la carga hasta el destello, el estallido (un golpe profundo, su retumbo, un acorde oscuro y el tintineo del botín) y un soplo que se apaga con el mosaico. En grupo, la caída suena más suave y acaba en una campanita.
  - **El reloj:** la muerte avanza con el tiempo real (un fotograma lento no la retrasa respecto al temporizador de la pantalla, que espera lo mismo), y sus filtros se compilan al crear la escena.
  - **Movimiento reducido:** se fija al empezar cada muerte (cambiarlo a media muerte vale para la siguiente). Unos 2,2 s, sin zoom, inclinación, temblor, sacudidas ni cámara lenta, dos estallidos pequeños en vez de cuatro, la mitad de partículas, el destello a 0,35 y un fundido en vez del mosaico.
  - **Probarla:** en una partida de prueba en solitario, el panel de depuración (F2) tiene «Perder la sonda».
- **Escarcha** (anomalía `frost-trail`, SIM 1.22.0): placas de hielo tramadas en el suelo, por debajo de todo, con su borde brillante y seis púas de cristal, en hielo `#bfe3ff`. Encogen y se apagan mientras se derriten. Un enemigo con escarcha lleva un tinte frío. Una sonda que patina sobre el hielo levanta esquirlas blancas y azules, y al pisarlo la tuya suelta un crujido y un destello de cristal.
- **Arsenal (M3b-1):**
  - **Luz aditiva:** rayos, llamas y estallidos van en una capa que suma luz, para que brillen sobre el fondo oscuro en vez de enturbiarlo.
  - **Láseres que se deshacen en su punta** («Rayos que se ven», 2026-11-28; `arena/stage/beams.ts`). El propietario: «el final de dicho láser… que no se sienta algo tan sólido». Valen para el Rayo continuo, el Rayo de iones y los dos Faros.
    - **La textura:** pixel art hecho en código, un texel por unidad del mundo (nítida a cualquier zoom entero) y pocos niveles de luz. A lo ancho lleva el núcleo, su color y un halo tenue con las filas del borde tramadas. A lo largo, su último 30 % adelgaza (primero las filas de fuera) y se rompe en una trama Bayer 4×4 hasta no dejar nada.
    - **El dibujo:** cada rayo son dos sprites a lo largo de su línea, en luz que se suma: el halo, teñido del color de su elemento (lila sin elemento; Solar en los Faros), y el núcleo blanco de 2 px (1 px y crema en los Faros), que se acaba antes que el halo.
    - **Boquilla y punta:** en la boquilla, un destello de 4 fotogramas girado con el rayo. Al 80 % del alcance, un destello pequeño que titila. En la punta, motas de su luz que siguen su dirección y se apagan.
    - **Encendido y apagado:** sale disparado desde la boquilla hasta su alcance y se enciende en 80 ms. Se apaga en sus últimos 9 ticks. El halo conserva su leve parpadeo.
    - **Faros:** detrás de su giro dejan tres copias del rayo cada vez más tenues, en vez del abanico de antes, y ya no tienen el punto duro en la punta.
    - **Movimiento reducido:** sin parpadeo y el rayo entero desde el principio, que solo se funde al encenderse.
  - **Lanzallamas:** abanico naranja muy tenue, cinco lenguas de fuego que se alargan y encogen desfasadas, y un núcleo Solar y crema junto a la boquilla. Desde el 2026-11-28 no tiene borde duro. El abanico llega al 70 % de su alcance y de ahí al final se deshace en una trama de puntos, igual de brillante donde empieza y cada vez más rala. Las lenguas y el núcleo se apagan en tres pasos hacia su punta.
  - **Saltos entre enemigos** («Rayos que se ven», 2026-11-28; `arena/stage/zaps.ts`). El propietario: «que se note que realmente funciona». Cada golpe que salta de un enemigo a otro dice en la simulación de dónde sale (`fx`, `fy` y `fe` en el evento `hit`; solo dibujo, sin cambiar la partida). Saltan el efecto `chain` de las evoluciones, los elementos descarga y rebote, las reacciones en cadena (Cortocircuito, Tormenta) y los rebotes del Arco voltaico y la Tormenta iónica.
    - **El rayo:** quebrado, desde donde salta hasta el enemigo alcanzado. Lleva tres trazos (halo, color y núcleo blanco) y una rama pequeña, y sus quiebros saltan a 20 pasos por segundo, como la anomalía. Se queda unos 0,4 s: entero el primer tercio y luego se funde (antes duraba 140 ms y el propietario lo vio «demasiado deprisa»).
    - **Saltos en un tick** (los elementos, las reacciones y el efecto `chain`): el rayo crece desde donde salta hasta el enemigo en 80 ms, y la chispa salta cuando llega. Así se ve viajar en vez de aparecer de golpe.
    - **Su color:** el de quien salta, de la paleta de visión del color. La descarga, el Arco voltaico y el efecto `chain` van en lila. El rebote y las reacciones en cadena, en cian.
    - **Sobre el enemigo:** una chispa pintada en Aseprite (`art/fx/paint-fx.lua`, 4 fotogramas en 0,28 s, con contorno en los dos primeros) y un aro eléctrico roto que crece y se apaga. Después el enemigo se queda **electrificado** medio segundo: dos microrrayos le cruzan el cuerpo y cambian de sitio a saltos, y su tinte del color del salto (entero unos 7 ticks, y el destello del golpe sale de ese color) parpadea mientras se apaga. Todo le sigue si se mueve.
    - **Arco voltaico:** vuela atado por un rayo al enemigo del que salió (o a la sonda que lo disparó), así que se le ve ir de uno a otro, y deja unas motas. De un vuelo largo solo se dibuja el último tramo.
    - **Sonido:** un chasquido eléctrico corto y bajo. Muchos saltos a la vez suenan como uno.
    - **Topes:** como mucho 40 rayos y 40 chispas a la vez. El mismo salto repetido (el Rayo de iones salta cada 0,15 s) renueva el que ya está. Con muchos a la vez se dibujan más tenues y su núcleo blanco se apaga antes, así que un enjambre se lee en su color.
    - **Fotosensibilidad:** todo es pequeño y local, sin rellenos ni destellos a pantalla completa.
    - **Movimiento reducido:** rayos rectos y sin rama que se funden sin parpadear, sin microrrayos, y el tinte se apaga poco a poco.
    - **Movimiento reducido:** el rayo es recto, sin rama ni parpadeo, y el aro no gira.
  - **Pozo gravitatorio:** desde la beta 1.2, un núcleo oscuro con su anillo de luz y un disco de acreción en espiral del color del elemento (ver «Lenguaje visual de los ataques»).
  - **Bombardeo orbital:** durante el aviso, una retícula del jugador en el color del elemento, que gira con marcas en las esquinas y nunca se cierra (hasta la 1.2 era roja, como las de los enemigos). Al acabar, la explosión del jugador. Minas y misiles estallan igual.
  - **Sprites:** misil con estela y punta blanca, esquirla de cristal, fragmento Solar, mina con luz cian que parpadea, disco cian que gira, torreta acero que apunta, y la evolución dorada de cada icono. Desde la 1.2 ninguno lleva rojo ni naranja, y el señuelo se apaga en blanco frío en vez de en rojo.
- **Reacciones y estados:**
  - **Reacción:** su nombre (Fredoka 700 de 15 px con contorno oscuro) sube sobre el enemigo y se apaga en 0,9 s, con un destello. El color va por efecto: cadena cian, explosión naranja, rotura hielo, aturdimiento Solar, contagio Terminal y drenaje rojo. Nunca solo color: siempre lleva el nombre. Como mucho 6 a la vez.
  - **Marca de elemento:** una gota de 3 px del color del elemento sobre la cabeza.
  - **Aturdido:** dos estrellas Solar que giran sobre la cabeza.
  - **Roto:** cuatro grietas hielo alrededor.
  - **Evolución:** un anillo dorado que crece desde la sonda y una lluvia de chispas Solar.
- **Movimiento reducido:** sin sacudida ni glitch (un tinte fijo marca élites y jefe), mitad de partículas, números y nombres de reacción sin desplazamiento (solo fundido), y lenguas, remolinos y discos quietos. Los láseres no parpadean ni salen disparados, y los saltos son rayos rectos sin rama.

### Lenguaje visual de los ataques

Desde la beta 1.2 (V1), tus ataques y los de los enemigos no se confunden ni de un vistazo. La regla la aprobó el propietario el 2026-12-09 con la demo de la versión 1.2.

| | Tus ataques (y los de tu grupo) | Los de los enemigos |
|---|---|---|
| **Color** | Hielo, cian, blanco y oro Solar, teñidos del color del elemento. Lila en la gravedad | Rojo y magenta Nova |
| **Luz** | Luz que se suma, con el centro blanco | Plana, sin brillo |
| **Movimiento** | Estelas, chispas y motas | Sin estelas |
| **Anillos** | Retículas que giran con marcas en las esquinas y nunca se cierran | Anillos que se cierran y parpadean (solo ellos) |
| **Rojo** | Nunca | Sí |
| **Naranja** | Solo la quemadura, siempre con el centro blanco | No |

- **Con daltonismo:** un color de elemento que se acerca al de peligro o al de daño se empuja hacia el oro Solar.
- **Drenaje:** sus estelas siguen en cian, y sus motas de vida van en el color de lo bueno.
- **Tus compañeros:** la mitad de partículas y el 70 % de la luz. Las tuyas van primero: las suyas solo salen mientras quede más del 40 % del presupuesto, que es de 600 partículas para todos los efectos del jugador.
- **Movimiento reducido:** la mitad de partículas, estelas más cortas, sin sacudida ni parpadeo, y las retículas no giran.
- **La explosión del jugador**, compartida por todas tus armas: un destello blanco, el estallido de píxeles en la luz del elemento, un anillo de choque, chispas, un brillo tramado que se apaga y unas brasas. Tiene tres tamaños. Solo la grande sacude, un poco, y nunca hay más de dos grandes a la vez: las demás bajan a medianas.
- **Las cuatro armas de la 1.2:**
  - **Pozo gravitatorio y Horizonte de sucesos:** un núcleo oscuro con su anillo de luz y un disco de acreción en espiral, del color del elemento, que traga motas. Sin elemento es lila; la evolución, oro con cuatro brazos y una lente de luz alrededor. Dentro de su alcance el suelo se hunde en una trama oscura, con seis arcos que giran en el borde. Los enemigos atrapados dejan rayas hacia el centro, y al cerrarse colapsa con un destello.
  - **Estela iónica y Estela de plasma:** una cinta de luz que sale de la sonda, ondula y se apaga por la cola, con chasquidos y motas que suben. La de plasma es crema y oro con un halo magenta, y suelta brasas.
  - **Mortero de racimo y Mortero de asedio:** un bólido con estela y chispas que vuela en arco hacia una retícula que gira sobre su destino (doble en la evolución). Las bombitas saltan del impacto y brillan antes de estallar. El de asedio estalla en grande.
  - **Misiles buscadores y Enjambre de misiles:** misiles que serpentean con una estela de fuego y humo. Los del enjambre se parten en micromisiles, cada uno con su estela fina.
- **El resto del arsenal (V2):** cada evolución añade un detalle a su arma base.
  - **Pulso láser y Tormenta de pulsos:** un dardo de luz con su cola; la tormenta, más largo, y sus fragmentos salen en oro con un destello en cruz.
  - **Onda de choque y Colapso estelar:** un frente blanco sobre una banda tramada que se abre alrededor de la sonda, con destellos en cruz. El colapso, además, se cierra hacia dentro y traga motas.
  - **Lanza de plasma y Lanza de neutrones:** la lanza con tres ecos detrás y un fogonazo en lo que atraviesa. La de neutrones dispara un raíl que se ve un instante.
  - **Satélites y Cinturón de asteroides:** cada satélite con su arco de luz detrás. El cinturón une su órbita con puntos.
  - **Dron centinela y Enjambre centinela:** drones con chispas de propulsor. El enjambre los une con enlaces de luz.
  - **Esquirlas y Corona de cristal:** esquirlas con estela que salen en un anillo. La corona une sus puntas en un polígono que gira.
  - **Minas y Campo minado:** una luz cian fija que se aviva al parpadear, y su alcance en puntos cuando está armada. El campo minado deja escarcha donde estalla.
  - **Disco de retorno y Disco segador:** un disco con tres ecos y una estela en puntos, y un tajo en lo que golpea. El segador roba vida: estela cian y motas de vida en el color de lo bueno que vuelan a tu sonda.
  - **Bombardeo orbital y Lanza orbital:** una mira cian y blanca con esquinas (nunca roja), un rayo de luz que cae y tu explosión. En la evolución, dos raíles se cierran sobre la marca.
  - **Torreta y Batería defensiva:** la torreta con su fogonazo al disparar. La batería une sus torretas en un perímetro.
  - **Arpón y Arpón de remolque:** una cadena de eslabones de hielo y acero con un destello que la recorre.
  - **Honda y Catapulta de singularidad:** el proyectil envuelto en luz lila. La catapulta abre un pozo pequeño donde cae.
  - **Señuelo y Legión de espejismos:** un holograma cian con su señuelo en puntos, que al estallar se deshace en píxeles. La legión une sus hologramas en una red.
- **La supernova** (el fenómeno de una reliquia) estalla como una estrella, más grande y especial que cualquier explosión de un arma: un destello blanco en el centro, una estrella de cuatro puntas, dos anillos de choque (blanco y oro) que llegan a su alcance real, chispas y restos que salen despedidos, y un halo del color de su elemento (oro sin elemento) que se apaga despacio. Sigue a su sonda mientras dura su área. Nunca sacude la pantalla, porque se repite a menudo. La de un compañero va sin diagonales ni luz tramada y con menos halo. Se dibuja en `relic-fx.ts`.
- **Cada golpe** enciende una chispa breve en la luz del arma, y un crítico, además, una estrella dorada de cuatro puntas que sube y se va.
- **Las salvas pesadas** de las evoluciones (Campo minado, Lanza orbital, la catapulta y la legión): una explosión mediana por impacto, y la grande, con su pequeña sacudida, solo para la última de la salva. Nunca hay más de dos grandes a la vez.
- **Tus compañeros, más ligeros:** además de la mitad de partículas, sus pozos, cintas, retículas, ondas y explosiones dejan fuera su luz más amplia, para que cuatro sondas quepan en el fotograma.
- **Los ataques enemigos, planos:** la explosión de un enemigo es un solo anillo del color de peligro y unos pocos píxeles cuadrados, sin destello ni sacudida. El pulso de gravedad de un Núcleo son anillos planos de peligro que se cierran. Los avisos no cambian. Con protan y deutan se usa el color de peligro de su paleta.
- **Cada arma declara su estilo** en `apps/web/src/arena/stage/weapon-style.ts`: `LOOK_BY_KIND` da el aspecto de cada tipo de arma y `weaponStyleOf` sus colores, su rampa de luz y el tamaño de su explosión. El kit de dibujo está en `player-fx.ts`, las armas en `weapon-fx.ts` y `arsenal-fx.ts`, las explosiones enemigas en `foe-fx.ts`, y los texels en `texel-layer.ts`. Lanzallamas, Faro, Rayo continuo y Arco voltaico ya tenían su aspecto en la arena y usan `polished`: siguen como estaban.

## 8 quinquies. HUD, mejoras, pausa y radio

React encima de la arena, sin capturar el ratón salvo en sus botones. Se lee de la simulación 10 veces por segundo, nunca a cada fotograma. La única excepción son las tarjetas del mundo: su texto también va a 10 Hz, pero su sitio sigue al mundo en cada fotograma.

- **Experiencia:** barra de 10 px de lado a lado arriba, de Terminal a hielo.
- **Fila superior** (anclada a los bordes, también en ultrapanorámicas):
  - **Izquierda:** nivel («Nv 13» en Solar) y vida (barra Nova con «101/130»; el escudo, en hielo encima; late en rojo por debajo del 30 %).
  - **Centro:** tiempo (Bungee), capa (píldora UV) y fase («Núcleo en 0:59», «Núcleo de la Estática» en rojo, «Cierra en 42 s» en Terminal).
  - **Derecha:** botín (monedas, polvo) y bajas, cada uno con `role="img"` y la frase entera, y el botón de pausa de 44 px. En una partida larga en la que los enemigos ya sueltan menos monedas (beta 1.2, `lootDecay`), una pastilla Nova pequeña después de las monedas, con la moneda y «−50 %» o lo que diga la simulación, y la frase entera en su `aria-label` y su `title` (`.hud-res.coin-fade`). Mientras está, los huecos de la derecha bajan de 14 a 10 px, así la fila cabe a 1280 px con todas las cuentas de cinco cifras.
- **Equipo:** abajo a la izquierda, armas (44 px) y pasivas (36 px) con su icono pixel y su nivel en una chapa hielo. Un arma evolucionada lleva borde Solar con un leve brillo y su icono de contorno dorado.
- **Jefe:** debajo del centro, «Núcleo de la Estática» en rojo, el nombre en Bungee y una barra roja.
- **Caída del Núcleo** (lote 1.1): en el mismo sitio, «Núcleo purgado» en blanco con un halo, el nombre y una barra de luz blanca y hielo que se vacía mientras el Núcleo se llena. Al estallar se funde en 0,5 s (sin animación con movimiento reducido). Clases con el prefijo `cine-`. Sigue siendo `.hud-boss`, así que el canal de PERKINS baja debajo de ella y las tarjetas del mundo la cuentan en los márgenes del HUD (`measureHud`).
- **Tarjetas del mundo** (lote 1.1, la demo «Flechas» que aprobó el propietario; `arena/hud/pins.ts`, `WorldPins.tsx`, prefijos `pin-` y `edge-`): la baliza, el satélite, los eventos de la incursión y los avisos del grupo.
  - **Fuera de la pantalla:** una tarjeta compacta en el tono de su objetivo (Terminal la baliza y la cápsula, cian el satélite, Solar la nave abandonada, Estática el cazarrecompensas, los meteoritos y la emboscada, magenta la tormenta y el pozo, el color del jugador en sus avisos). Lleva su dibujo o icono, su nombre y una línea con qué hacer, la distancia desde donde mira la cámara y el tiempo que le queda («Llega a ella · 380 u · 42 s», «Extrayendo · 60 %»). Fuera de la tarjeta va el icono `arrow` de contorno, con la punta en el borde y apuntando justo al objetivo; crece un 20 % al acercarse y se mece 4 px (quieta con movimiento reducido).
  - **En la pantalla:** la baliza y una nave que estás saqueando llevan encima una tarjeta con su barra («Llega a la baliza» o «Quédate dentro», con lo que lleva). Un aviso del grupo es su chincheta con el nombre de quien lo puso.
  - **Cómo se mueven:** el texto se redibuja a 10 Hz con el HUD; el sitio lo escribe `pins.frame` en cada fotograma con la misma transformación con la que el escenario pinta el mundo (`stage.view()`, con temblor y zoom). Solo escribe por el CSSOM (`translate`, `--pin-a`, `--pin-s`, `data-edge`), nunca lee el layout ni hace pintar a React.
  - **En el borde:** pasa al borde a 16 px del lado libre, con 8 px de histéresis para que no parpadee. Las tarjetas de un mismo lado se reparten y nunca se pisan. Nunca se meten bajo el HUD (fila de arriba, barra del Núcleo, equipo, kit y tira de cartas) ni bajo lo que cuelga arriba al centro: la tarjeta de PERKINS mientras habla, el aviso de la Estática y la barra de a quién miras. Cuando una de esas piezas llega o se va, las tarjetas y flechas del borde se deslizan a su sitio nuevo en vez de saltar (`createInsetsGlide`).
  - **Para lectores de pantalla:** cada una es `role="img"` con su frase entera. En grupo, cada aviso nuevo se anuncia.
- **Canal de PERKINS** (lote 1.1, la demo «perkins» del propietario; `arena/hud/Comms.tsx` y la cola en `arena/notices.ts`, prefijo `rn-`): todo lo que PERKINS dice en la incursión, solo y en grupo, en una sola tarjeta arriba al centro, debajo de la fila superior (92 px), de la barra del Núcleo o del aviso de caído. Como mucho 560 px de ancho y nunca coge el puntero. Lo que vivía ahí (el aviso de la Estática, la barra de a quién miras) baja debajo de la tarjeta (`--rn-bottom`).
  - **Tarjeta:** el lenguaje de las del tutorial: azul profundo, su cara de 32 px a 2× en una caja iluminada con líneas de pantalla, «PERKINS» en Terminal y la etiqueta del canal en Bungee. Debajo, su texto rico (palabras clave en su tono y fichas de recurso, `perkins/rich.ts`) y una línea fina con el tiempo que le queda.
  - **Canales:** **ALERTA** (rojo Estática, 3,2 s: el Núcleo despierta, la Estática se acerca, un peligro), **BOTÍN** (Solar: lo que ganas, con fichas grandes por recurso; lo que llega en 1,5 s se junta en la misma tarjeta y sus números suben), **AVISO** (hielo, 3,2 s: capa nueva, baliza, satélite, un suceso) y **RADIO** (Terminal, al menos 7 s: su línea, que se escribe sola mientras su cara habla, una vez por jugador).
  - **Cola:** una tarjeta cada vez, por prioridad (alerta, botín, aviso, radio). Una alerta corta la radio, y la radio vuelve después con «Sigue». La radio nunca corta una alerta. Unos puntos en la cabecera dicen lo que espera (hueco el de una radio cortada). Un aviso que lleva 9 s esperando ya no se dice.
  - **Movimiento:** entra como una pantalla CRT que se enciende (una línea que se abre y una franja de luz que baja), con un temblor de señal si es alerta; se va plegándose a una línea. Con movimiento reducido entra y sale fundida y el texto sale entero.
  - **Cuándo calla:** mientras la arena carga, y con la elección de mejora, la pausa o una pregunta abiertas, se oculta y su reloj se para. Con los avisos de la incursión apagados (Ajustes) solo habla la radio. En grupo solo dice lo que pasa al ponerse al día (nada de lo que se repite al volver) y quien mira en directo no oye su radio.
  - **Sonido:** su pitido de radio, un clic corto para las alertas y un chasquido de estática cuando una alerta corta la radio; son su voz (los sonidos de la interfaz en Ajustes).
  - **Lectores de pantalla:** la radio se lee una vez entera (`role="status"`); las alertas las lee la región viva del HUD.
- **Mejora:** diálogo con tres cartas (número, icono pixel de 64 px, nombre en Bungee, «Nueva» en Solar o «Nivel 3», qué hace y qué da ese nivel). **Qué da cada nivel** (el diseño C que eligió el propietario, 2026-11-27): filas de antes y después debajo de la descripción, cada una con el nombre del número en Tinta tenue, lo que tienes, el icono `arrow` y lo que te llevas en Terminal (`arena/hud/gains.ts` y `GainRows`). Salen solas de los niveles del contenido: un arma, los números de su tipo que cambian; una pasiva, su total antes y después; una evolución, primero su rasgo en Terminal; un arma nueva, sus números de partida. Para los lectores de pantalla cada fila es una frase («+20 % de daño»). En grupo, la carta pone arriba su número, icono, nombre y nivel, y debajo todas las filas, sin recortar ninguna; la descripción solo sale en las cartas nuevas y en la reparación. En pantallas bajas (hasta 820 px de alto) la tira se aprieta un poco para que las cartas más largas quepan en un tercio de la pantalla. **Nunca hay flechas de texto (→, ›, ↑):** entre valores va el icono `arrow`; las teclas de dirección dibujan los iconos `up`, `down`, `back` y `next` (`KeyCapLabel`), y un lugar de los menús dentro de un texto («Ajustes › Incursión») pinta un icono pequeño (`withCrumbs`). Las cartas son un `radiogroup`: 1–3 eligen, las flechas mueven, Enter o un clic confirman; con mando, la cruceta o el stick mueven y A confirma. El mundo espera congelado y Escape no hace nada. Una elección solo vale para la oferta que estaba en pantalla.
  - **Al máximo de nivel** (SIM 1.28.0, `capRewards`): la Reparación, con la cura que diga el contenido, y hasta tres cartas de recursos. Cada una lleva el sprite pixel del recurso (`coin`, `dust`, `component`, `signal-ticket`), su nombre, la etiqueta «Recurso» y solo la cantidad («+8 monedas»), sin filas de antes y después. El borde y el fondo van en el color del recurso (`--k` de `.res-<tono>`); la señal lleva la etiqueta «Rara» en Solar y un halo Solar. Los textos, cortos: nada de lo que se ve ya. La primera vez que salen, PERKINS lo dice una vez por radio. Las clases llevan el prefijo `cr-`, también en la sección «Todo al máximo» de la Guía (capítulo Mejoras), que enseña los valores vivos en baldosas con el mismo color.
- **Evolución:** cuando un arma puede evolucionar, su carta sale primera: borde Solar, un lavado cálido desde arriba y un brillo, la etiqueta «Evolución» y «Evoluciona tu Pulso láser» antes de lo que hace.
- **Pausa:** Escape, P o Start, y sola al ocultar la pestaña o perder el foco. Ofrece Continuar (Solar), apuntado manual, sonido y «Abandonar incursión» (Nova), que confirma en un `alertdialog` con «Se cobra la mitad del botín. No se puede deshacer» y el foco en «Seguir jugando».
- **Final:** «Extracción completada» (Terminal) o «Sonda perdida» (rojo) en grande sobre un velo durante 1,5 s, y después los resultados.
- **Accesibilidad:** vida y experiencia son `progressbar` con su valor. Una región educada anuncia solo lo importante (nivel, jefe, baliza, capa, vida baja, cada evolución y la primera vez de cada reacción en la partida), nunca cada golpe. Con movimiento reducido no hay latidos ni entradas animadas.

## 8 sexies. Test de la sonda

Justo después de crear la cuenta, y desde el Hangar si falta (GDD §6, §12.2). PERKINS pregunta; tú no eliges la sonda, la descubres. Consulta de ui-ux-pro-max: indicar el progreso en cada paso, dejar volver atrás y dejar saltar el test.

- **Fondo:** `--void` con un resplandor UV arriba, a pantalla completa y centrado, como un momento aparte del juego.
- **Entrada:** «Test de la sonda» en Bungee, el mensaje de PERKINS en una losa con borde Terminal, «Empezar» (botón Solar grande, con el foco) y «Saltar el test» como enlace discreto, que responde al azar y revela igualmente la sonda.
- **Pregunta:**
  - «Pregunta 2 de 5» y cinco barras de progreso: hechas en Terminal, la actual en Solar.
  - La pregunta en Bungee (24–34 px, como mucho 30 caracteres por línea).
  - Tres cartas de respuesta con relieve (texto de 20 px y su número 1–3 en una chapa). 1–3 o un clic eligen y pasan a la siguiente. Una tecla mantenida, una tecla con modificador o el segundo clic de un doble clic no responden.
  - El foco va al título de cada pregunta (sin anillo), nunca a una respuesta: así un Enter mantenido no recorre el test.
  - Abajo, «Atrás» y «Saltar el test».
- **Desempate:** solo si las cinco empatan. Encima, «Hay un empate», y la sexta pregunta igual que las demás.
- **Confirmar:** al terminar no se envía nada todavía. «Listo, ya sé con quién viajo» y el aviso de PERKINS de que no hay vuelta atrás, con «Descubrir mi sonda» (Solar grande) y «Atrás», que vuelve a la última pregunta. «Saltar el test» lleva a la misma pantalla con «¿Saltar el test?» y «Volver al test», que deja las respuestas como estaban.
- **Envío:** «Calibrando tu sonda». Si falla, «No se pudo enviar el test» y «Reintentar» con las mismas respuestas. Nada se guarda antes de enviar: recargar empieza de nuevo.
- **Revelado:** el fondo toma el color de la sonda (hielo, Solar o lila) y la sonda sube y crece desde el resplandor (0,9 s, quieta con movimiento reducido). Debajo van:
  - «Tu sonda»;
  - el nombre en Bungee;
  - el perfil («Eres de los que…»);
  - vida, velocidad y arma inicial;
  - la peculiaridad en una losa;
  - «Ir al hangar» (Solar).

## 8 septies. Estación

El Hogar de la portada lleva a la estación (GDD §10): la base es el menú. Consulta de ui-ux-pro-max: cada sala responde al pasar el ratón, el foco se ve siempre, un botón sin recursos está desactivado y dice cuánto falta, y los números de un campo no se confunden con el texto.

- **Corte lateral:** dos cubiertas de cinco salas dentro de un casco de acero remachado (degradado de `#1d2148` a `#12153a`, borde de `--panel-lip`, una fila de remaches arriba y abajo). Por debajo de 1100 px, tres salas por fila.
- **Sala:** su escena pixel art pintada en Aseprite y una placa con el nombre en negrita y una línea debajo.
  - **La escena:** 64×44, cuatro fotogramas a 0,18 s. Las reproduce el CSS con `steps(4)`, a ×3, ×4 o ×5 en píxeles enteros, y queda quieta en el primero con movimiento reducido.
  - **El pintor:** `art/station/paint-rooms.lua` deja cada sala en `art/station/<variante>.aseprite`, con las capas casco, maquina, efectos y averia, y exporta la tira a `apps/web/src/station/rooms/`.
  - **Lo que se ve:** cada sala es una celda del casco, con techo y tubería, una lámpara con su cono de luz tramado, paneles biselados con remaches, ventana al espacio con estrellas que titilan, suelo de rejilla y mamparos. La máquina tiñe la pared con su luz.
  - **Rota:** la luz apagada, la máquina quieta y más oscura, una luz de emergencia roja que parpadea, una grieta, un cable suelto que echa chispas y la Estática en ráfagas.
  - **Herramienta** (Escáner, Planetario, Hangar, Colisionador): enlace a su pantalla; la línea dice para qué sirve.
  - **Máquina** (Refinería, Antena): botón que abre su panel; la línea dice el nivel en Terminal. El Laboratorio (M4b-2) se repara así y, arreglado, es una herramienta que enlaza a `/laboratorio`.
  - **Rota** (la Antena al empezar): la escena oscurecida, cruzada por una grieta y el ruido de la Estática, que se mueve; borde rojo tenue y «Rota» en rojo.
  - **De más adelante** (Comunicaciones, Archivo, Trofeos): la escena rota al 62 % de opacidad, sin botón ni enlace, y «En reparación».
  - Al pasar el ratón la sala sube 3 px con un borde y un brillo Terminal; el foco es un anillo hielo de 3 px. Con movimiento reducido no sube.
- **Barra:** material en bruto, componentes, polvo, monedas y señales, leídos como frases, cada uno con su color y su icono de «Recursos» (§2.1): el material con su cubo naranja y los componentes con su tuerca Terminal.
- **Panel de la Refinería:** diálogo con qué hace, nivel, ritmo («20 por hora», con el cubo del material) y listos (con la tuerca de los componentes); la cola como barra naranja a Solar con «En cola · 30/100»; el campo «Cantidad» (por defecto todo lo que cabe, y nunca más de lo que cabe), «Cargar», «Recoger 20 componentes» (Solar) y la mejora.
- **Panel de la Antena:** rota, «La Estática la tiene muda» y «Reparar». Funcionando: nivel, ritmo («Una señal cada 8 h»), lo que espera y a qué hora se llena, y «Recoger».
- **Mejora:** botón Solar con la llave, «Reparar» o «Mejorar a nivel 2» y su coste («40 componentes y 500 monedas»), cada recurso con su icono y su color (§2.1; los componentes ya no van en Solar); desactivado sin recursos, con «Te faltan 8 componentes» debajo, y «Al máximo» al final. Cada error de la API sale en el panel con su texto.
- **Los momentos** (lote 1.1, `station/StationFx.tsx`, prefijos `repair-` y `st-fx-`). Reparar, mejorar o recoger cierra el panel para que se vea la sala.
  - **Reparar:** la estación se oscurece alrededor de la sala (un foco con borde hielo) y la sala se enciende luz a luz durante 2 s con la placa aún en «Rota»: sus luces son los píxeles brillantes de la sala arreglada (`station/lightup.ts`), cada una con un parpadeo, un halo y una nota de la escala pentatónica, sobre un zumbido que sube. Después una franja de luz la barre de izquierda a derecha y un destello blanco la deja arreglada. Con el destello salen el confeti y los anillos de la estación desde la sala (`burstFor`), las chispas y el destello de `Celebration`, el cartel «¡Antena reparada!» con lo que ya hace (debajo de la sala si está arriba en la pantalla), el acorde de subir de nivel y, medio segundo después, PERKINS contento con una frase. Durante el tutorial no sale su tarjeta, y la del tutorial espera a que se vaya el cartel.
  - **Recoger:** la sala late en Solar y lo recogido vuela de la sala a su ficha de la barra (`data-wallet`), una ficha por unidad entre 4 y 12. La barra no cuenta lo que vuela hasta que llega la primera ficha, que hace botar la ficha de la barra. La cantidad es la de la respuesta del servidor.
  - **Mejorar:** la sala chispea con un anillo Terminal y su «Nivel 3» con la estrella sube sobre ella, con el acorde. No hay cartel.
  - **Movimiento reducido:** solo el cartel (o el nivel nuevo, quieto sobre la sala), que se desvanece en su sitio, y los sonidos. Nada vuela y la barra cambia de golpe.

## 8 octies. Laboratorio

Se entra desde su sala en la estación (GDD §10.6, M4b-2). Rota, abre un panel con qué es y «Reparar» con su coste. Arreglada, enlaza a `/laboratorio`.

Consulta de ui-ux-pro-max: no hubo resultado para «árbol de mejoras». Se aplicó la guía de estados desactivados (menos opacidad, otro cursor, y nunca parecerse al estado normal) y cada nodo cerrado dice qué le falta.

- **El plano:** cuatro ramas en columnas (dos por debajo de 1300 px y una en el móvil).
  - Cada rama es un panel de vidrio oscuro con la retícula de un plano y un borde del color de su rama: Sonda hielo, Reliquias ultravioleta, Estación Solar y Extracción Terminal.
  - Encima va su nombre en la tipografía de títulos con su icono.
- **Nodos:** un árbol de verdad. Cada nodo lleva dentro la lista de los que abre, sangrada bajo él, con una línea vertical del color de la rama y un brazo corto hasta cada tarjeta.
- **Cada nodo:**
  - su icono de 48 px;
  - el nombre;
  - qué da por nivel («+2 % de vida por nivel», «La refinería va un 5 % más rápida por nivel»);
  - «Nivel 2 de 5» con sus pips, del color de la rama;
  - lo que da ahora («Ahora +4 %»).
- **El botón:** Solar a todo lo ancho, con «Mejorar a nivel 3» y debajo su coste («102 de polvo y 38 componentes») en la tinta del botón. Sin fondos está desactivado y dice «Te faltan…».
- **Estados:**
  - **Cerrado:** borde discontinuo, el icono en gris y «Necesita Blindaje reforzado», sin botón.
  - **Al máximo:** borde y brillo del color de la rama, y «Al máximo».
- **Cabecera:** «Volver a la estación», el título y el saldo de polvo y componentes.
- **Sin reparar:** «Repara el laboratorio en la estación para usarlo» y «Ir a la estación».

**La pizarra** (plan de tienda y laboratorio, F3; la maqueta aprobada en F0) es la vista de siempre; la de arriba queda como «Lista» (`?vista=lista`).
- **Un tablero que llena la pantalla bajo la cabecera**, con una retícula de puntos que se mueve con él.
- **El núcleo permanente** («Para siempre», solar) y, mientras hay una temporada abierta con su árbol, **el de temporada** a su derecha (ultravioleta, con su nombre y «Se reinicia el…»).
- **Colocación:** cada núcleo es un árbol radial. Las ramas salen en diagonal y su ancho va según sus hojas; cada profundidad es un anillo más afuera, y un árbol grande abre sus anillos hasta que ningún nodo se apiña. La pista `at` de un nodo manda.
- **Nodos:** su icono, un disco y un aro con un tramo por nivel (`pathLength` igual al máximo).
  - Bloqueado: borde discontinuo y el icono en gris.
  - Disponible: late.
  - Puedes pagarlo: borde del color de la rama.
  - Al máximo: dorado.
  - Debajo, su nombre y «N / máx». Con el zoom lejos, sin rótulos.
- **Aristas:** curvas suaves desde quien lo abre. Se iluminan con el color de la rama al abrirse.
- **Moverse:**
  - arrastrar, a partir de 5 px para que un clic siga siendo un clic;
  - la rueda o dos dedos acercan hacia el puntero, de ×0,3 a ×2,5;
  - teclado: +, − y 0; las flechas van de nodo a nodo, y [ y ] suben y bajan por la rama;
  - herramientas abajo a la izquierda: acercar, alejar, «Ver todo», ir a cada núcleo, «Leyenda» y «Corrimiento al rojo» (en un diálogo);
  - el minimapa, abajo a la derecha, lleva a donde se pulse.
- **Panel del nodo**, a la derecha:
  - núcleo y rama;
  - nombre y qué da por nivel;
  - las barras de nivel;
  - «Ahora» y «Siguiente nivel», calculados en el servidor;
  - coste, con lo que falta en Nova;
  - qué lo abre;
  - en los de temporada, «Se reinicia el…»;
  - «Mejorar a nivel N», o por qué no se puede.
- **Subir de nivel:**
  - el tramo se llena, el disco da un bote y saltan chispas;
  - la energía corre por las aristas de los nodos que se abren, cada uno con su campanilla;
  - suena un arpegio que sube con el nivel, y un acorde y «… al máximo» al llegar arriba.
  - Con movimiento reducido: sin movimiento, solo el sonido.

## 8 nonies. Niveles de las reliquias

Una galaxia sube de nivel con polvo estelar desde su detalle, y la siguiente ranura de reliquia se abre desde el Hangar (GDD §8.4 y §8.4 bis, M4c-1).

Consulta de ui-ux-pro-max: se aplicaron dos guías, «enseñar el progreso de lo que tiene varios pasos» (barra con su conteo) y «un estado desactivado nunca se parece al normal». Cada botón sin fondos dice además cuánto falta.

- **En el detalle de una galaxia:** un bloque bajo sus datos con:
  - «Nivel 3 de 10» y diez pips Terminal;
  - «Subir a nivel 4», Solar, con su coste debajo («55 de polvo»). Sin polvo está desactivado y dice «Te faltan 20 de polvo». En el 10, «Nivel máximo»;
  - si ya tiene niveles, lo que devuelve: «Al desintegrarla o fusionarla devuelve 27 de polvo de sus niveles».
- **En el Hangar:** la ranura que sigue a las abiertas enseña su hito y su barra (§8 ter). Las demás siguen con su candado.
- **Errores:** debajo del botón, en rojo y con `role="alert"`. Una vista vieja vuelve a leer y lo dice («Esa galaxia ya había cambiado de nivel. Mírala y vuelve a intentarlo»).
- **Lectores de pantalla:** «Te faltan…» es la descripción del botón desactivado (`aria-describedby`), y la barra de la ranura se nombra con su hito y dice «2 de 5» (`aria-valuetext`).

## 8 decies. Planetario

Cada jugador expone hasta seis galaxias en la cúpula de su estación, y cualquiera puede visitarla por su nombre o desde los destacados (GDD §10.5 y §14.2, M4c-2). La sala Planetario de la estación lleva a `/planetario`, y una visita a `/planetario/<nombre>`.

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- «un estado vacío guía con un mensaje y una acción»: el planetario vacío invita a exponer y cada pedestal vacío es un botón;
- «una búsqueda sin resultados no es un callejón sin salida»: un nombre sin planetario lo dice y ofrece buscar otra vez;
- «navegación completa con el teclado y el foco visible».

El autocompletado de nombres no se hizo: listaría usuarios a cualquiera.

- **La cúpula:**
  - Es una escena de Aseprite de 192×96 en ocho fotogramas (`art/planetarium/paint-planetarium.lua`). Contiene la retícula de la cúpula, nebulosas y constelaciones que giran, el proyector de estrellas, las luces del borde y seis pedestales con su haz holográfico.
  - Se pinta a escala entera: ×5 hasta 1559 px de ancho, ×6 desde 1560 y ×7 desde 1880 con al menos 1000 de alto.
  - Con `steps(8)` se mueve y con movimiento reducido se queda quieta.
- **Los pedestales** son una lista («Pedestales»):
  - Cada carta flota sobre el suyo, centrada en su pedestal, con un brillo cian, y mide 24 píxeles de arte de ancho.
  - Un pedestal vacío es un hueco discontinuo cian con «Exponer galaxia». Su nombre accesible dice cuál es («Exponer galaxia en el pedestal 2»).
  - Uno lleno tiene su carta, que se pulsa para cambiarla, y «Retirar» sobre la cara del pedestal.
  - Elegir usa el mismo diálogo que las reliquias del Hangar: la colección por rareza, y las que ya están en otro pedestal llevan «Expuesta» y no se eligen dos veces.
- **Al lado:**
  - **El prestigio:** el número grande en Solar, el bonus en Terminal («+2,9 % de experiencia en las incursiones»), cómo se suma y su tope, y las visitas con el icono del ojo.
  - **El campo «Visitar un planetario»** (`role="search"`). Con la columna estrecha su botón baja debajo.
- **Debajo, los destacados:** cartas pequeñas con la portada (la galaxia de más prestigio), el dueño y su prestigio. Enlazan a su planetario.
- **La visita:**
  - «Planetario de vega», sus cartas sin acciones, su prestigio y sus visitas, y el campo para visitar otro.
  - Sin nada expuesto dice «Todavía no ha expuesto ninguna galaxia».
  - Un nombre sin planetario dice «No hay ningún planetario con ese nombre».
- **En la colección:** una galaxia expuesta lleva «Expuesta». No se desintegra (el botón está desactivado y su descripción dice por qué) ni se elige para fusionar.

## 8 undecies. Temporada, clasificación y perfiles

La temporada se ve desde el inicio y tiene su clasificación. Cada jugador tiene un perfil público con su colección (GDD §4, §12.1, §14.1 y §14.2; M5a).

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **Enlaces profundos:** la pestaña va en la dirección (`/clasificacion?pestana=profundidad`), así que una vista se puede compartir.
- **Estado activo visible:** la pestaña actual, tu fila y tu tramo se marcan.
- **Teclado completo con el foco visible.** Las pestañas son enlaces del patrón `.tabs` (`aria-current="page"`), no un `tablist`: no hay flechas que aprender.

**Los emblemas de los tramos:**
- Son cinco escenas de Aseprite de 32×32 en cuatro fotogramas (`art/seasons/paint-tiers.lua`), cada una más rica que la anterior:
  - **Bronce:** un escudo heráldico con su borde y un chevrón;
  - **Plata:** el escudo con alas y un chevrón doble;
  - **Oro:** una estrella biselada con una gema;
  - **Platino:** un cristal tallado que destella;
  - **Estelar:** un medallón coronado con una galaxia espiral que gira.
- Un brillo recorre cada uno. Se pintan siempre a escala entera, ×1 en la lista de tramos y ×2 en el inicio y el perfil, y se quedan quietos con movimiento reducido.
- Son decorativos: el nombre del tramo va siempre al lado.

**El inicio:** la columna derecha es la temporada (§7), con cabecera Nova y el nombre de la temporada y los días que quedan. Debajo:
- el podio con los tres primeros;
- «Tu puesto», con el emblema y el nombre de tu tramo y «Te faltan 1395 puntos para Plata»;
- los jugadores;
- «Tienda de temporada» (UV), con una bolita Nova en la esquina de arriba a la derecha mientras haya algo por recoger en la temporada: un escalón de la ruta alcanzado y sin recoger, o los premios de cierre de la anterior. Su nombre lo dice también («Tienda de temporada, tienes recompensas por recoger»);
- «Ver clasificación completa».

Sin temporada abierta dice «No hay ninguna temporada abierta». El mosaico «Ranking» lleva a la clasificación, y el avatar de la barra superior lleva a tu perfil y dice tu nivel en Terminal.

**La clasificación:**
- **Pestañas:** General (puntos), Profundidad (la capa más honda de la temporada) y Purgas (los Núcleos). Clanes está desactivada con «Llega con los clanes».
- **El podio:** el primero en el medio y más alto, el segundo a la izquierda y el tercero a la derecha. Cada escalón va en su metal (oro, plata, bronce) y cada nombre lleva a su perfil. En el código el orden es 1, 2, 3, para los lectores de pantalla.
- **La tabla** sigue desde el cuarto, con puesto, jugador con su avatar, nivel y valor (las cifras alineadas a la derecha).
  - En General lleva además «Partidas» y «Mejor capa» de cada jugador (y el podio, «31 partidas, mejor capa 9»). Si la columna principal se estrecha por debajo de 640 px, esas dos columnas se esconden (consulta de contenedor) y la tabla hace scroll dentro de su panel, nunca la página.
  - Tu fila va resaltada en Hielo con «Tú».
  - Fuera de la tabla, tu fila se fija debajo con el borde Hielo («Tu puesto»).
  - Los empates comparten puesto.
- **Al lado, la tarjeta de la temporada** (2026-11-21). Entera lleva a `/temporada`: un solo enlace, «Ver ruta y tienda» en píldora Solar al pie, cuyo `::after` cubre la tarjeta. Al pasar el ratón se levanta como un botón con labio, y con el teclado lleva el anillo Hielo (`:has(:focus-visible)`). Dentro no hay nada más que se pueda pulsar. Lleva:
  - el nombre y la cuenta atrás en vivo en Nova («Termina en 9 d 22 h 15 min», con segundos el último día). Es un `<time>` y no una región viva, para que el lector de pantalla no la lea cada segundo;
  - tu puesto («Puesto 37 de 412»), tus puntos y tu tramo con su emblema ×2, y la barra Solar desde tu tramo hasta el siguiente con «Te faltan 3600 puntos para Oro». Sin puntos, el emblema del primer tramo en gris; en Estelar, «Has alcanzado el tramo más alto»;
  - «Tramos y premios»: cada tramo con su emblema ×1, desde cuántos puntos y lo que paga al cerrar en fichas de color (cada recurso con el suyo, §2.1 «Recursos», y las piezas en Terminal). Las fichas son decorativas: el lector de pantalla oye el premio en una frase. El tuyo lleva «Tu tramo»;
  - el podio con cuántos puestos entran y su premio, con su trofeo;
  - los jugadores de la temporada.
- Los umbrales, los premios y el tamaño del podio vienen de la configuración viva: ningún texto los lleva escritos.

**Las temporadas pasadas** (2026-11-22):
- **El selector** va en la cabecera, entre el título y «Salón de la fama» (el `Select` del juego): «Temporada actual» y cada temporada cerrada con sus días («Del 13 nov al 22 nov 2026»). Lo elegido va en la dirección (`/clasificacion?temporada=season-1`). Sin temporadas cerradas no sale.
- **Una temporada pasada** enseña su clasificación General final: el podio, la tabla con el tramo de cada jugador (su emblema ×1 y su nombre) y «Ver más» para la página siguiente; tu fila marcada o fijada debajo. Las otras pestañas se ven desactivadas, con la nota «De las temporadas pasadas se guarda la clasificación General».
- **Al lado**, su tarjeta (no es un enlace: ya terminó): el nombre con «Terminada», sus días, tu puesto, tu tramo y tus puntos (o «No puntuaste en esta temporada»), «Subiste al podio» en Solar si fue así, y lo que pagó cada tramo al cerrar. Debajo, «Estadísticas»: cifras en baldosas (jugadores, partidas, enemigos eliminados, Núcleos, extracciones, capa más profunda; el sector y la sonda más jugados a lo ancho) y cuántos llegaron a cada tramo, con una barra en el metal del tramo.
- **Vista previa de un admin** (`?temporada=` con una temporada que aún no ha empezado): una franja de borde Hielo discontinuo con el ojo, «Vista previa de Temporada 3, empieza el 21 dic 2026», qué deja fuera la vista previa y «Volver a Temporadas». La tarjeta enseña sus días en lugar de la cuenta atrás y lleva a la tienda en vista previa. La misma franja sale en `/temporada?vista=`, donde nada se recoge ni se compra, nada vuela y no hay cuenta atrás. Los jugadores nunca la ven.

**El perfil** (`/perfil/<nombre>`):
- avatar grande, nombre, nivel y «Miembro desde noviembre de 2026»;
- cuatro paneles:
  - **Esta temporada:** el tramo con su emblema, puntos, puesto, capa, Núcleos y extracciones;
  - **Récords;**
  - **Colección:** el recuento por rareza y «Ver su colección»;
  - **Planetario:** la portada, el prestigio y «Visitar su planetario».
- Un nombre sin jugador dice «No hay ningún jugador con ese nombre».

**La colección pública** (`/perfil/<nombre>/coleccion`): las cartas sin acciones, con los filtros por rareza (con su recuento) y «Cargar más».

**Los resultados de una incursión:** una franja con:
- «+200 de experiencia» en Terminal;
- el nivel, con «Subes de nivel» en Solar si sube (con un pequeño salto que se queda quieto con movimiento reducido);
- «+95 puntos de temporada» en Nova, si los hay.

## 8 duodecies. Clanes

Los jugadores crean clanes, se unen a ellos (abiertos, o pidiéndolo si son cerrados) y los gestionan por roles. La clasificación estrena su pestaña de Clanes (GDD §14.3 y §14.1, M5b-1). El mosaico «Clan» del inicio lleva a `/clanes`.

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **Confirmar lo que no se deshace:** expulsar, pasar el liderazgo y salir (o disolver, si eres el último) piden confirmación en un diálogo de alerta;
- **Estado al pasar el ratón:** cada tarjeta y cada opción cambian;
- **Etiquetas en una línea:** los nombres largos se cortan con puntos suspensivos.

**Los emblemas:**
- Son ocho figuras de Aseprite a 32×32 (`art/clans/paint-emblems.lua`), cada una sobre una insignia biselada de su color:
  - escudo, cometa, nebulosa en espiral, estrella, planeta con anillos, corona, ojo y rayo;
- Cada emblema es una tira con sus seis colores: Solar, Nova, Terminal, Hielo, Ultravioleta y Coral. El color se elige con la posición del fondo.
- Se pintan a ×1 (listas, clasificación, perfil, selector), ×2 (tarjetas, tu clan) o ×3 (la cabecera del clan), siempre a escala entera.
- Son decorativos: el nombre del clan va siempre al lado.

**La lista** (`/clanes`):
- tu clan arriba, si tienes uno;
- la búsqueda por nombre o etiqueta, que espera a que dejes de escribir;
- «Crear clan» en Solar, con su coste. Sin nivel o sin monedas está desactivado y su descripción dice qué falta;
- las tarjetas, cada una con su emblema, nombre, etiqueta, «Abierto» (Terminal) o «Cerrado» (Solar), los miembros y los puntos, más «Unirse», «Solicitar» o «Lleno».

**El diálogo de crear:**
- nombre, etiqueta (en mayúsculas mientras escribes) y descripción con su contador;
- el emblema y el color en rejillas de radios con nombre. Cada opción enseña el emblema en el color elegido;
- la entrada: abierta o cerrada, explicada;
- el coste junto a «Crear clan».

**La página del clan** (`/clanes/<etiqueta>`):
- **La cabecera:** el emblema a ×3, el nombre, la etiqueta, abierto o cerrado, los miembros, la descripción, y los puntos con el puesto de la temporada;
- **Las acciones del visitante:** «Unirse» o «Solicitar», o «Solicitud enviada» con «Cancelar solicitud». Un miembro ve «Salir del clan», y el líder también «Editar»;
- **Las solicitudes**, para el líder y los oficiales, cada una con «Aceptar» y «Rechazar»;
- **Los miembros**, en una tabla con avatar, nombre y su enlace, el rol (Líder en Solar, Oficial en Hielo), el nivel y los puntos.
  - Cada fila lleva lo que tu rol puede hacerle: «Ascender», «Degradar», «Liderazgo» o «Expulsar» (en Nova). Cada botón dice en su nombre accesible a quién se lo hace.
  - Tu fila va marcada con «Tú».

**En la clasificación**, la pestaña Clanes lista los clanes por los puntos de sus miembros con su emblema, y el tuyo marcado (o fijado debajo).

**En el perfil**, el clan va bajo el nombre como una cápsula con su emblema y su etiqueta, enlazada al clan.

## 8 terdecies. Chat

El chat de la comunidad y el de cada clan (GDD §14.4, M5b-2). Lo abre «Comunidad» en la barra de arriba, o «Chat del clan» en la página de tu clan.

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **Un solo aviso en vivo:** la lista es un registro (`role="log"`) y el estado de la conexión, un `status`;
- **El foco siempre visible:** contorno Hielo en pestañas, enlaces, acciones y el campo;
- **Desactivado con su porqué:** si no puedes escribir, el campo se apaga y dice por qué.

**La hoja** se abre a la derecha y no bloquea la pantalla (es un diálogo no modal):
- **Medidas:** 420 px de ancho y fondo opaco, pegada al borde derecho con 16 px de margen y bajo la barra de arriba (que sigue a la vista). Queda por debajo de los diálogos modales.
- **«Comunidad»:** se tiñe de Hielo mientras la hoja está abierta, y vuelve a pulsarse para cerrarla.
- **Al abrir:** entra deslizándose 28 px en 0,24 s (sin animación con movimiento reducido). El foco va al campo, o a las pestañas si no puedes escribir.
- **Al cerrar:** con Escape o con la X; el foco vuelve a quien la abrió.
- **En directo:** los mensajes llegan por el socket vivo, abierto en todo el juego. Cada vez que vuelve, se releen los canales sin perder lo que llegue entretanto. Si se cae, «Reconectando».
- **Pantalla completa:** un botón junto a la X la abre centrada en grande (hasta 1100 px) sobre un velo, con las mismas piezas. Vuelve a pulsarse para salir (`aria-pressed`).
- **En una incursión** la hoja se cierra: el teclado es del juego.

**Las pestañas:** Comunidad y, si tienes clan o sala, Clan y Sala. Las flechas cambian de una a otra.

**Sin leer (petición del propietario, 2026-11-14):**
- **La pastilla:** pequeña, en Nova, con lo que no has leído («99+» a partir de 100). Va en Comunidad (arriba, sumando todos tus chats; en la esquina cuando el botón se pliega), en cada pestaña que no es la abierta y en «Chat de la sala».
- **Si te nombran:** la pastilla es «@» en Solar.
- **Lo que dice:** el nombre accesible de cada botón, por ejemplo «Comunidad, 5 sin leer, con menciones».
- **«Chat de la sala»:** se enciende entero en Nova mientras hay algo sin leer.
- **«Salir de la sala»:** en Nova siempre.
- **Abrir:** Comunidad abre el canal que tiene algo nuevo (primero el clan, luego la sala).
- **Leer:** lo que ves al fondo de la lista cuenta como leído un momento después (nunca con la pestaña del navegador oculta).
- **Avisos:** con un chat cerrado, un aviso dice quién escribió, dónde y qué, con «Responder».
  - Los del mismo canal se juntan en uno que cuenta («3 mensajes nuevos en el clan»); una mención va siempre aparte.
  - Se eligen en Ajustes › Sonido › Avisos del chat. Vienen encendidos el clan, la sala y las menciones; Comunidad, apagada.

**La lista:**
- separadores de día («Hoy», «Ayer», «14 de noviembre») en mayúsculas pequeñas entre dos líneas;
- los mensajes seguidos de un mismo autor (menos de 5 minutos) se juntan: sin avatar ni nombre otra vez, con la hora al pasar el ratón;
- «Ver anteriores» arriba trae la página de antes sin mover lo que estás leyendo; sin más, «No hay mensajes anteriores»;
- leyendo más arriba, una pastilla «2 mensajes nuevos» baja al final.

**Cada mensaje:**
- el avatar a 28 px, el nombre enlazado a su perfil (en Solar si es tuyo), «Nivel N», la etiqueta del clan (solo en Comunidad) y la hora;
- cada «@nombre» va en Hielo; el tuyo, sobre Solar, y el mensaje que te nombra lleva un fondo Solar tenue con una barra a la izquierda;
- «Bloquear» pregunta antes, en un diálogo de alerta, lo que hace un bloqueo (y, si era tu amigo, que deja de serlo). Sus mensajes desaparecen y no vuelven;
- el texto conserva sus saltos de línea;
- tus mensajes llevan un fondo Solar muy tenue;
- al pasar el ratón o con el foco aparece «Denunciar» y, para moderadores, «Ocultar» y «Silenciar 1 hora» (en Nova). Cada acción dice en su nombre accesible a quién se hace;
- «Denunciar» pide confirmación en un diálogo de alerta, que cita el mensaje. Después queda «Denunciado» en Terminal;
- «Silenciar 1 hora» pide el motivo;
- sin el nivel para escribir no aparece «Denunciar»: las denuncias solo cuentan desde ese nivel.

**Escribir:**
- **El campo:** dos líneas (52 px) que se estiran arrastrando hasta 140 px, con «Enviar» en Solar.
- **Debajo:** la ayuda «Enter envía y Mayúsculas con Enter salta de línea» y el contador «12 de 280», que se pone en Nova al pasarse.
- **Si no puedes escribir:** en su lugar, en Solar, «Necesitas nivel 5 para escribir» o «Te han silenciado hasta las 14:05».
- **Si vas muy deprisa:** «Vas muy deprisa. Espera un poco», sin borrar lo escrito.
- **Nombrar:** «@» y el principio de un nombre abre encima del campo una lista de hasta 8 jugadores (con su avatar).
  - Salen primero quienes escribieron en el canal, tu sala y tus amigos; con dos letras, también los del servidor.
  - Es un combobox de WAI-ARIA: las flechas mueven, Enter o Tab eligen (sin enviar) y Escape la cierra sin cerrar la hoja.

## 8 quattuordecies. Mercado

El mercado de galaxias (GDD §14.6 y §14.7, M5c-1). El botón «Mercado» de la barra de arriba lleva a `/mercado`, y «Vender» en el detalle de una galaxia lleva a vender esa misma.

Consulta de ui-ux-pro-max: se aplicaron cuatro guías:
- **Confirmar lo que no se deshace:** comprar pide confirmación con el precio y el saldo que deja; retirar un anuncio, también;
- **Éxito visible:** «Es tuya» al comprar, y «… está en venta durante 7 días» al vender;
- **Validar al salir del campo:** el precio dice el mínimo de su rareza y, al salir, qué está mal;
- **Teclado numérico:** el precio usa `inputmode="numeric"`.

**El puesto orbital:**
- Es una tira de Aseprite de 256×48 en cuatro fotogramas (`art/market/paint-market.lua`, capas en `post.aseprite`).
- Se ve a ×3, o a ×4 en pantallas de al menos 1500×860.
- Muestra la pared de la estación, un ojo de buey con un planeta anillado, el cartel con una moneda y dos mostradores cuyos emisores proyectan cartas de galaxia. Las cartas flotan y giran, y las luces de la viga se persiguen.
- Es decorativo, y sin animación con movimiento reducido.

**Las pestañas:** Comprar, Vender, Mis anuncios, Ofertas, Trueques y Estadísticas, cada una con su URL (`?pestana=vender|mios|ofertas|trueques|estadisticas`). No se parten en dos líneas.

**Arriba, lo que tienes** (petición del propietario, 2026-11-14): polvo, monedas y señales (la barra de recursos de siempre), donde antes decía «El mercado se queda el 7 %». La comisión se dice al vender.

**Quién puede comerciar:** sin nivel 10 o sin 3 días de cuenta, un aviso con candado y borde Solar dice qué falta. Todo se ve, pero los botones de comprar y vender se desactivan y su descripción es ese aviso.

**Comprar:**
- **Filtros** (2026-11-14: «profesional para 100.000 anuncios»):
  - las rarezas como chips con su rombo de color, «Todas» primero;
  - la búsqueda por nombre o designación, que espera a que dejes de escribir;
  - el orden: Más recientes, Más baratas, Más caras, Más raras, Acaban antes y Más nivel;
  - «Filtros (N)», que abre un panel con acabado, tipo, paleta, fenómeno, nivel desde y hasta, precio desde y hasta, y «Quitar filtros».
- **Cuántas:** «24 galaxias, y hay más», y al final «Cargar más», que sigue desde la última sin mover lo que ya se ve.
- **Ver de cerca:** pulsar la carta abre la ficha de reliquia (la carta 3D y lo que hace), titulada con su nombre. Lleva el precio, el vendedor y hasta cuándo está a la venta, con «Cerrar» y «Comprar». Comprar abre la confirmación encima; al cerrarla se vuelve a la ficha.
- **Cada carta:** la galaxia con su nombre, la rareza (Solar si es legendaria), el precio en Solar con moneda y el vendedor enlazado.
- **El botón «Comprar»** dice en su nombre qué compra. Sin monedas se apaga y cuántas faltan va solo en su descripción, sin aviso bajo la carta (2026-11-14). En lo tuyo pone «Tuya».
- **Las cantidades de monedas** (2026-11-14): el icono de moneda y el número agrupado («1.000.000.000»), sin la palabra «monedas», que queda solo para los lectores de pantalla (`CoinAmount`). Caben en una línea en la carta. Las frases completas («Recibes 930 monedas después de la comisión») la mantienen.
- **El diálogo** confirma con el precio y el saldo que deja. Después dice «Es tuya», con «Verla en tu colección». Si alguien se adelantó, lo dice y el escaparate se vuelve a leer.

**Estadísticas:**
- «El mercado en cifras», contado cada 5 minutos.
- Las últimas 24 horas y los últimos 7 días, en recuadros: ventas, monedas movidas, comisión retirada, en venta ahora y trueques cerrados.
- Una tabla por rareza (ventas y precio medio de la semana).
- La venta más cara de la semana, sobre un fondo Solar tenue.

**Vender:**
- **«Elegir galaxia»** abre el selector de la colección. Las equipadas, expuestas o ya en venta salen marcadas como «No disponible».
- **El precio** empieza en el mínimo de su rareza. Debajo, «Recibirás N monedas después de la comisión» en Terminal y los anuncios que quedan hoy.

**Mis anuncios:**
- **En venta:** cada anuncio con hasta cuándo y «Retirar», que se confirma.
- **Vendidas:** cada venta con el comprador enlazado, el precio y «Cobraste N monedas».

**En la colección:**
- una galaxia en venta lleva la insignia «En venta»;
- no se desintegra, fusiona ni mejora, y su detalle dice por qué.

**Ofertas** (2026-11-14, GDD §14.6):
- **En la ficha de un anuncio:** «Hacer oferta» (o «Subir oferta» si ya tienes una) junto a «Comprar», con las ofertas que lleva y la tuya en Solar.
- **El diálogo:** se abre encima de la ficha, con la carta, el precio y el campo numérico «Tu oferta en monedas». Debajo dice entre cuánto y cuánto, cuánto falta si no llega, que las monedas se reservan y cuánto dura, y las ofertas que quedan. El botón dice «Ofrecer N monedas». Enviada, «Oferta enviada».
- **Cada carta del escaparate:** «Tu oferta: N» en Solar, o «N ofertas».
- **La pestaña Ofertas** (`?pestana=ofertas`):
  - «Ofertas por lo tuyo», con «Aceptar» en Solar y «Rechazar»;
  - «Tus ofertas», con «Retirar» y el chip de lo reservado;
  - cada fila con su carta, la cantidad, quién, lo que se pide, el estado en un chip (Abierta en Terminal) y hasta cuándo.
- **Aceptar** se confirma diciendo lo que cobras tras la comisión y que las demás ofertas se cierran.
- **Arriba, junto a lo que tienes:** el chip «N en ofertas», que lleva a la pestaña.

## 8 quindecies. Trueque

Galaxias y monedas entre dos jugadores (GDD §14.5, M5c-2; trueques 2.0 el 2026-11-14). Se propone desde el perfil de otro jugador («Proponer trueque») y se sigue en la pestaña «Trueques» del mercado (`/mercado?pestana=trueques`).

Consulta de ui-ux-pro-max: se aplicaron dos guías:
- **Confirmar lo que no se deshace:** cancelar un trueque pide confirmación;
- **El estado siempre a la vista:** cada trueque dice a quién le toca.

**Componer el trueque** (proponer o «Contraoferta»):
- **Las columnas:** «Doy» y «Quiero», una junto a otra con ⇄ en Solar entre ambas. Cada una tiene sus cartas (a 120 px cuando hay varias), cada carta con su × para quitarla («Quitar …»), o un hueco punteado que dice «Nada todavía».
- **Añadir:** «Elegir lo que doy» y «Elegir lo que pido», con «+», hasta el límite por lado. Con el lado lleno, el botón deja paso a «Hasta N galaxias por lado».
- **Doy:** el selector de tu colección marca lo equipado, expuesto, en venta o en otro trueque como «No disponible».
- **Quiero:** un selector con la colección pública del otro, sin las que ya pides.
- **Las monedas:** un campo numérico por columna, «Monedas que das» y «Monedas que pides». Con monedas en un lado, el campo del otro se apaga y dice «Las monedas van en un solo lado del trato».
  - **Si das monedas:** «Se reservan de tu saldo», o cuántas te faltan, y entonces no se envía.
  - **Si las pides:** «Recibes N monedas después de la comisión del mercado».
- **El aviso:** el límite por lado y «Lo que das queda reservado hasta que el trato se cierre o caduque en 3 días».
- **Enviar:** «Proponer» (desactivado mientras no des nada) o «Enviar contraoferta» (desactivado si no cambias nada).

**Cada trueque abierto:**
- **La cabecera:** «Con» y el otro jugador enlazado a su perfil, y hasta cuándo sigue abierto.
- **Las cartas:** «Tú das» y «Recibes», lado a lado. Varias cartas van a 112 px. Las monedas, en un chip Solar con moneda; las que recibes dicen cuánto queda tras la comisión.
- **El estado:**
  - «… ha confirmado. Te toca», en Solar y con el borde de la tarjeta en Solar;
  - «Has confirmado. Esperando a …»;
  - «Cada parte tiene que dar algo: galaxias o monedas».
- **Las acciones:**
  - «Confirmar trato» confirma la versión que ves. Si el trato cambió entretanto, lo dice y se vuelve a leer;
  - «Contraoferta», que abre el compositor con el trato que ves;
  - «Cancelar», en Nova, que pide confirmación.
- **Historial (N):** un desplegable bajo una línea fina, del paso más nuevo al más viejo. Cada paso lleva:
  - su versión («v2»);
  - quién hizo qué, en negrita: «Propusiste», «lyra hizo una contraoferta», «Trato hecho» en Terminal o «… canceló» en Nova;
  - el trato de las propuestas y contraofertas: «Tú das … · lyra da …»;
  - la hora.

**Cerrados:** una lista con «Hecho» (en Terminal), «Cancelado» o «Caducado», el otro jugador y lo que dio cada lado («Diste Vega y Orión», «Recibiste 500 monedas»).

**Tablón** (2026-11-14, GDD §14.5):
- **Dos vistas:** «Mis trueques» y «Tablón», como pastillas bajo las pestañas, cada una con su URL (`?pestana=trueques&vista=tablon`). La activa lleva el borde Solar.
- **La barra:** las rarezas como chips («Da galaxias» de esa rareza) y «Publicar» en Solar con «+». Debajo, cuántas puedes tener abiertas y publicar hoy; sin hueco, el botón se apaga y lo dice.
- **Tus publicaciones**, arriba, con el borde Solar, «Tuya», sus respuestas y «Retirar» en Nova, que pide confirmación.
- **Cada publicación:**
  - una tarjeta con el autor enlazado y hasta cuándo dura;
  - «Da»: sus cartas (a 104 px cuando hay varias) y el chip Solar de monedas;
  - «Busca»: chips de rareza con su rombo, de tipo, de paleta, de fenómeno y «Acepta monedas» en Solar; o «Escucha propuestas» en cursiva;
  - la nota, citada con una raya a la izquierda;
  - abajo, las respuestas y «Responder» en Solar, o «Ver tu respuesta» si ya respondiste.
- **Cargar más**, como en Comprar.
- **Publicar:** el mismo compositor de dos columnas, «Doy» (cartas y monedas) y «Busco» (chips de rareza, los tres desplegables de rasgos y el chip «Acepto monedas»). Debajo, la nota con su cuenta de letras y que nada se reserva hasta aceptar una respuesta. Las monedas siguen yendo en un solo lado.
- **Responder:** el compositor de trueques titulado «Respuesta a …». Arriba, lo que busca la publicación y su nota. «Quiero» lleva lo que da, fijo («Lo que da la publicación»), sin quitar ni añadir. Se envía con «Enviar respuesta» y lleva a «Mis trueques».
- **En Mis trueques**, un trueque que responde a una publicación lleva la etiqueta «Respuesta a una publicación del tablón» en Hielo.

**Ver una galaxia del trato** (lote 1.1, PR1): cada carta de un trueque, del Tablón y de sus compositores es un botón (`.gcard-hit.trade-see`, con la lupa como cursor y la inclinación de la colección) que abre su ficha de reliquia en modo ver.
- **El título dice de quién es:** «Vega, de lyra» o «Vega, tuya».
- **Encima de «Lo que hace»,** una franja (`.trade-see-side`) dice en qué lado está, con el icono de trueque y un filo Solar si es tuya o Hielo si es del otro: «La das tú en este trueque», «Te la da lyra en este trueque», «Se la pides a lyra en este trueque», «La ofreces tú en el Tablón» o «La ofrece lyra en el Tablón».
- **En el selector de lo que pides,** la carta abre su ficha («De la colección de lyra…») y es allí donde «Pedir …», en Solar, la añade, como «Equipar» en el selector de reliquias. Cerrarla vuelve al selector sin pedir nada.
- La × de quitar sigue encima de la carta.

**En la colección:**
- una galaxia ofrecida lleva la insignia «En trueque»;
- no se desintegra, fusiona, mejora ni vende, y su detalle dice por qué.

## 8 sedecies. Panel de administración

`/admin`, para el equipo que entró con TOTP (GDD §16, M6a). Admins y superadmins ven todo; los moderadores, solo Moderación (§8 octodecies, desde M6c-1). Se llega con el escudo de la barra de arriba. Quien no es del equipo vuelve al inicio.

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **Tablas densas pero legibles:** 14 px y su propio desplazamiento horizontal;
- **Contraste de 4,5:1;**
- **Éxito visible tras cada cambio:** «Hecho. Queda en la auditoría».

**Estilo:**
- sobrio, con los tokens del juego;
- fondo Void y paneles Panel;
- el título en Bungee;
- sin animaciones de entrada.

**La barra lateral:**
- Jugadores y Auditoría;
- Configuración (desde M6b);
- Comunicación (desde M6d-1);
- Moderación (desde M6c-1);
- Estadísticas (desde M6d-2). Ya no queda nada en «Próximamente»;
- la sección activa, con una barra Solar a la izquierda.

**Jugadores:**
- **La búsqueda:** por nombre, IP o etiqueta de clan, con una tabla de resultados que enlaza a la ficha.
- **La ficha:**
  - el nombre y las etiquetas de estado: Activo (Terminal), Baneado (Nova), Silenciado y Fuera de la clasificación (Solar), Equipo (Hielo);
  - las monedas en Solar;
  - la fila de acciones;
  - las pestañas Resumen, Galaxias, Movimientos, Tiradas, Partidas, Comercio, Chat y Sesiones e IPs. Cada historial es una tabla con sus páginas.
- **Cada acción abre un diálogo** con sus campos y siempre un motivo:
  - las que no se deshacen solas (quitar moneda, retirar una galaxia, experiencia, nombre, código de recuperación y baneo) piden además tu contraseña, y su botón «Aplicar» pasa a Nova;
  - el código de recuperación se enseña una sola vez, grande en Solar, con «Copiar».

**Auditoría:**
- filtros por quién, qué, objetivo y fechas;
- una tabla en la que cada cambio se despliega con su antes y su después;
- «Exportar CSV» con los mismos filtros.

## 8 septendecies. Configuración viva

`/admin/configuracion` y `/admin/configuracion/<clave>`, dentro del panel (GDD §16.3 y §16.6, M6b). Nada se publica sin motivo y sin tu contraseña, y cada versión queda en la auditoría.

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **El estado de un interruptor se dice en palabras** («Encendido», «Apagado»), no solo con el color;
- **Validación en vivo junto al campo:** el editor se marca en rojo y sus problemas salen al lado, cada uno con su ruta;
- **El botón dice lo que hace:** «Apagar Mercado», «Encender Chat», «Publicar».

**Interruptores:**
- uno por parte del juego: Registro, Mantenimiento, Gachapón, Incursiones, Mercado, Trueque y Chat;
- cada uno es un interruptor de 52 × 30 px: Terminal cuando está encendido y gris cuando no, con la bola desplazada;
- su estado va escrito debajo del nombre, en Terminal o en gris;
- pulsarlo abre un diálogo con el motivo y la contraseña; no cambia nada hasta confirmar.

**Claves:** cada clave con su versión («Valores por defecto» si nunca se publicó) y quién la cambió por última vez y cuándo; el nombre lleva a su editor.

**El editor de una clave:**
- a la izquierda, el borrador en JSON, en monoespaciada de 13,5 px. Lo que no se ponga se queda como está publicado;
- a la derecha, en un panel:
  - si el borrador está mal, «Problemas», con la ruta en una etiqueta Nova;
  - si está bien, «Qué cambia», con una línea Solar por valor: «maxLength pasa de 280 a 300»;
- debajo, el motivo, la contraseña y «Publicar» en Nova, que solo se activa si hay cambios válidos;
- con menos de 1100 px de ancho, el panel baja debajo del editor.

**El historial:** de la versión más nueva a la más vieja, con quién, cuándo y su nota. «Cargar la versión N en el editor» la carga para publicarla como una versión nueva.

**El simulador del gachapón:**
- solo en la clave `gacha`;
- tira el borrador en el navegador sin publicarlo, 1000, 10.000 o 100.000 veces, con el escáner que se elija;
- una tabla de 640 px como máximo, con la rareza en su color, lo que salió y lo que se esperaba (decimales con coma);
- debajo, cada cuántas tiradas sale una legendaria, la racha más larga sin ella y el reparto de acabados.

## 8 octodecies. Moderación

`/admin/moderacion`, dentro del panel (GDD §16.1 y §16.4, M6c-1). Es lo único que ve un moderador: el escudo le lleva aquí, su barra lateral solo tiene Moderación y cualquier otra sección le devuelve aquí. En la barra de arriba, su etiqueta dice «Moderador».

Consulta de ui-ux-pro-max: se aplicaron cuatro guías:
- **El estado no se dice solo con color:** un mensaje oculto se atenúa y lleva una barra Nova a la izquierda, pero sobre todo dice «Oculto por denuncias» u «Oculto por <nombre>»;
- **Lo nuevo no mueve lo que lees:** desde el 14/11 nada se relee solo. El socket vivo avisa de lo que llega («2 mensajes nuevos» con «Ver», en Terminal) y la cola de denuncias se relee al llegar una;
- **Cada acción se confirma y se ve hecha:** cada una abre un diálogo con motivo y termina con «Hecho. Queda en la auditoría»;
- **Un vacío orienta:** «No hay denuncias pendientes. Las nuevas aparecen aquí», «Nadie está silenciado ahora».

**Apartados:** una fila de pastillas bajo el título, con nombre de navegación «Apartados de moderación»: Denuncias, Mensajes, Silencios y, solo para admins, Clanes, Comercio y Alertas (§8 novodecies). La activa, en Panel 2 con su labio, como las pestañas de la ficha.

**Un mensaje** es una tarjeta Panel de 920 px como mucho:
- arriba, el autor en negrita, el canal en una etiqueta Hielo y la hora en gris;
- el texto tal cual se escribió, a 15 px, saltos de línea incluidos;
- sus etiquetas: oculto (Nova) y cuántas denuncias tiene (Solar);
- sus botones, que dicen lo que hacen: «Ocultar» (Nova) o «Restaurar», y «Silenciar a <nombre>»;
- uno eliminado dice «Eliminado» y no tiene «Restaurar» ni «Eliminar».

**Carga del servidor** (2026-11-17, petición del propietario), encima de Salas en vivo:
- **Fichas** con lo de ahora: salas abiertas «5/10» (esperando y jugando), jugadores en salas, partidas en grupo y sus conectados, partidas en solitario, conexiones en vivo, CPU del servidor y del árbitro (en % de un núcleo, con el p99 por paso), retraso del bucle de eventos (p99, con p50 y máximo), memoria y tiempo encendido.
- **Líneas de la última hora** en las cuatro que más se mueven (salas, jugadores, CPU, bucle): una sola serie cada una, sin leyenda (la ficha la nombra), de 2 px en tinta apagada con el último punto en hielo. Al pasar el ratón, una línea fina y el valor con su hora. Cada una se resume para el lector de pantalla («entre X e Y, N muestras»).
- **«Ver la tabla»:** toda la hora en una tabla, la más reciente arriba.
- El servidor toma una muestra cada 15 s y guarda la última hora en memoria: un despliegue la empieza de cero. Lo ven moderadores y admins (`GET /galaxy/api/admin/load`).

**Denuncias:** arriba, cuántos mensajes esperan revisión; lo denunciado más recientemente va primero (una denuncia nueva lo sube) y la cola va de 50 en 50 con «Anterior» y «Siguiente». Cada tarjeta suma un recuadro con «N denuncias sin revisar» en Solar y lo que escribieron. Sus botones se nombran según el estado del mensaje: «Ocultar» y «Dejar visible» si está a la vista, «Dejar oculto» y «Restaurar» si las denuncias ya lo ocultaron.

**Mensajes** (petición del propietario, 2026-11-14: «más sencilla y completa, que soporte 100.000 mensajes»):
- **Los filtros:** una rejilla (`role="search"`) que se parte según el ancho y nunca empuja la página hacia los lados.
  - El chat: «Todos los chats», Comunidad, los clanes y las salas recientes.
  - El texto: tres letras como mínimo, en cualquier parte.
  - La cuenta, el estado (Todos, Visibles, Ocultos), «Solo los denunciados» y Desde y Hasta con el calendario del juego.
  - «Quitar filtros» y, para admins, «Filtro de palabras».
- **La lista:** debajo, cuántos hay y lo más nuevo primero, con «Ver anteriores». Con «Todos los chats», cada tarjeta dice el suyo.
- **Cada mensaje visible:** a la izquierda, una casilla para marcarlo. Con alguno marcado, una barra pegada arriba dice cuántos y ofrece «Ocultar los N seleccionados» (100 como mucho) y «Quitar la selección».
- **Los botones:**
  - «Ocultar» o «Restaurar»;
  - «Ocultar y silenciar», en Nova, con la duración y el motivo en un solo diálogo;
  - «Eliminar», que avisa de que no se deshace;
  - «Historial».
- **El historial de una cuenta:** sus mensajes, con una cabecera Hielo con «Ocultar lo último» (la última hora, 24 horas o 7 días, 500 como mucho), «Silenciar a <nombre>» y «Todos los mensajes».

**Silencios:** «Silenciar una cuenta» (cuenta, duración de 10 minutos a 30 días y motivo) y la tabla de los que siguen en curso, cada uno con «Levantar».

**Clanes:**
- la búsqueda por etiqueta o nombre (sin texto, los más nuevos) en una tabla que lleva a cada clan;
- la página de un clan: «[GX] Galácticos» en Bungee, abierto o cerrado, su descripción y «Renombrar», «Borrar la descripción» y «Disolver» (Nova, con contraseña);
- la tabla de miembros con su rango y «Hacer líder» y «Expulsar» en cada fila.

## 8 novodecies. Comercio y alertas

Dos apartados más de Moderación, solo para admins (GDD §16.4, M6c-2): `/admin/moderacion/comercio` y `/admin/moderacion/alertas`.

Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **Las tablas anchas se desplazan solas**, sin romper la página;
- **Los filtros viven en la dirección** (`tipo`, `cuenta`, `estado`, `pagina`), así que «atrás» los conserva y una alerta puede enlazar a Comercio ya filtrado;
- **Un botón apagado dice por qué:** «Revertir» se apaga cuando alguna galaxia no puede volver, y el diálogo lo explica en palabras.

Las acciones en bloque sobre alertas quedan fuera, porque en la beta habrá pocas.

**Comercio:**
- arriba, dos pastillas para elegir Anuncios o Trueques (la elegida, con borde Solar), el campo Cuenta y el selector Estado;
- **la tabla de anuncios:** fecha, galaxia (en el color de su rareza), quién vende, quién compra, precio, estado (con «Revertido» en Solar si lo está) y acciones;
- **la de trueques:** fecha, quién propone y qué da, quién recibe la propuesta y qué da, estado y acciones;
- **las acciones dicen lo que hacen:**
  - «Retirar» un anuncio activo;
  - «Anular» un trueque abierto («Cancelar» ya es cerrar el diálogo);
  - «Revertir» (Nova) una venta o un trueque cerrado.

**El diálogo de revertir:**
- un recuadro «Qué pasa con cada galaxia» con una línea por galaxia:
  - en Terminal, «Nebulosa Vega vuelve de nova a vega»;
  - si no puede, el porqué: «nova la pasó a orion el 8 nov», «se fusionó en …», «ya no existe»;
- si alguna no puede, «No se puede revertir. Corrígelo a mano desde la ficha de cada jugador» en Nova, y el botón apagado;
- debajo, el motivo y la contraseña;
- en una venta, una nota recuerda que el comprador recupera el precio y el vendedor devuelve lo cobrado hasta donde le lleguen las monedas.

**Alertas:**
- Pendientes o Revisadas, con dos pastillas;
- **la tabla:** fecha, tipo (IP compartida o Desequilibrado), las dos cuentas, el detalle en palabras (la IP, el precio frente al mínimo o la diferencia de rarezas), «Ver en Comercio» y «Marcar revisada». Las revisadas dicen quién y por qué.

## 8 vicies. Buzón y avisos

El buzón de la barra de arriba, los avisos de la pantalla de título, `/admin/comunicacion` y la biblioteca de packs (GDD §4 y §16.5; M6d-1; buzón v2, 2026-11-16).

Consulta de ui-ux-pro-max (M6d-1 y buzón v2): se aplicaron estas guías:
- **Un contador se dice en una sola etiqueta:** el botón se llama «Buzón, 2 sin leer», y la insignia es solo visual, sin una región en vivo que compita.
- **Cada acción se ve hecha:** «Recoger» pasa a «Recogido» con su marca Terminal, y lo recogido se revela regalo a regalo.
- **Un aviso se puede cerrar,** con su propio botón «Cerrar aviso».
- **Pestañas y grupos con teclado:** las pestañas y los grupos de opciones siguen el patrón WAI-ARIA (flechas, Inicio y Fin); los tipos y los dibujos son radios nativos.
- **El color nunca va solo:** cada tipo, rareza y acabado lleva también su nombre.
- **Avisos al momento y junto a su causa:** el regalo grande y los regalos que fallan se dicen en una región en vivo.

### Tipos de mensaje

Cada mensaje tiene un tipo con su icono y su color (`apps/web/src/mail/types.ts`):

| Tipo | Icono | Color | Para qué |
|---|---|---|---|
| Anuncio | megáfono | Cielo | Noticias y novedades |
| Regalo | estrella | Solar | Un detalle del equipo |
| Compensación | llave | Terminal | Un fallo, una caída o una espera |
| Evento | calendario | Nova | El anuncio y los premios de un evento |
| Recompensa | trofeo | UV | Un premio ganado |
| Personal | carta | Hielo | Un mensaje para uno o unos pocos |
| Referidos | invitar | Terminal | Los regalos por invitar (los envía el juego) |
| Tienda | tienda | Solar | Lo que pasa con una compra (los envía el juego) |
| Sistema | información | Hielo | Lo que el juego avisa por su cuenta |

El tipo sale en la tarjeta del panel, en el sello de la carta, en la lista y el filtro del buzón, y en el aviso en directo.

### Regalos y packs

**Un regalo siempre va dibujado y con sus palabras** (`apps/web/src/gifts/GiftArt.tsx`, `words.ts`):
- **una moneda:** su icono en su color, los de «Recursos» (§2.1), con la clase `res-<tono>`; las señales de evento llevan además la estrella Solar en la esquina;
- **una pieza:**
  - el avatar o la skin dibujados;
  - el marco alrededor de una cara;
  - un título, como un pergamino, con su texto en sus palabras;
- **una galaxia:** una carta sellada en el color de su rareza, con el brillo de su acabado (holo, prismático, braille, corrupto o fisura) y «×N» si son varias;
- **una sonda:** volando; **experiencia y puntos de temporada:** su insignia.

En tiras pequeñas (packs, lista de enviados) las piezas y las sondas van como icono.

**Un pack** es un grupo de regalos de la biblioteca, con su nombre y su dibujo:
- seis dibujos de 32×32 en cuatro fotogramas, quietos con movimiento reducido: paquete (`paint-gift.lua`), cofre, cápsula, estrella, caja de suministros y regalo (`art/mail/paint-packs.lua`);
- al enviarlo, se copia en el mensaje: cambiar el pack después no toca lo ya enviado.

### El buzón

**El botón:** el icono de carta y, con mensajes sin leer, una insignia Solar de 22 px con el número (9+ desde 10).

**El diálogo** mide 1040 px como mucho:
- **arriba:**
  - las pestañas Bandeja y Archivo;
  - con regalos por recoger, «Recoger todo (N)» en Solar;
  - los tipos que hay, como fichas con su icono y cuántos, más «Todos»: filtran la lista;
- **a la izquierda, la lista:**
  - cada mensaje con el icono de su tipo, su título y su fecha;
  - en palabras: «Nuevo» (Solar, con una barra del color de su tipo), «Con regalo» (Terminal) y «Caduca pronto» (Nova);
  - «Cargar más» si hay más;
- **a la derecha, la carta:**
  - el sello de su tipo, el título en Bungee, la fecha, cuándo caduca y el texto tal cual se escribió;
  - **el regalo, en un recuadro con brillo Solar:** el paquete animado, cada regalo dibujado y, debajo de su nombre, los de cada pack, y «Recoger»; recogido, el paquete se apaga y dice «Recogido»;
  - si caduca pronto, una línea Nova;
  - abajo, «Archivar» (o «Devolver a la bandeja») y «Borrar», que no se puede con un regalo sin recoger y lo explica;
- **vacío:** «Tu buzón está vacío…»; el archivo vacío dice para qué sirve;
- con menos de 720 px de ancho, la carta baja bajo la lista.

**La revelación** (`GiftReveal`) se abre al recoger:
- cada regalo entra uno tras otro, dibujado y con un brillo Solar;
- lo que ya tenía el jugador dice «Ya lo tenías» y lo que no se pudo dar, «No se pudo dar» en Nova;
- las galaxias salen como su carta, con «Ver en la colección», que cierra el buzón;
- con movimiento reducido, todo a la vez y quieto.

**El aviso en directo** de un correo lleva el icono de su tipo y dice «Tienes un regalo en el buzón» cuando lo trae.

**Los avisos de la pantalla de título:** sobre el logo, una línea cada uno:
- los importantes en Solar, con el icono de alerta;
- los informativos en Hielo, con un cometa;
- cada uno con su botón de cerrar.

### Comunicación (panel)

**«Enviar un mensaje»** se reparte en dos columnas desde 1240 px: el formulario a la izquierda y, fija a la derecha, la carta tal como la verá el jugador.

- **El formulario:**
  1. si hay plantillas, «Empezar con una plantilla»;
  2. el tipo, en tarjetas con su icono, color y para qué sirve;
  3. título, mensaje y para quién, con «Llega a N cuentas» en Hielo;
  4. **los regalos:**
     - la bandeja con lo elegido, cuántos caben y, en Nova, qué falla de cada uno, con «Quitar»;
     - el selector por pestañas:
       - Recursos: una fila por moneda, con su cantidad y «Añadir»;
       - Estilo: la galería de piezas dibujadas, filtrada por pieza, por origen y por nombre;
       - Galaxias: la rareza y el acabado, en muestras con su color y su nombre; el rasgo, cuántas y una muestra a petición;
       - Sondas, Progreso y Packs, con el enlace a la biblioteca;
  5. cuándo: «Ahora» o «Programar», con la fecha y la hora;
  6. la caducidad y el motivo.
- **La columna de la carta:**
  - la vista previa;
  - el aviso de regalo grande:
    - en Nova, «Solo lo puede enviar un superadmin», si no lo eres;
    - en Solar, «Lo puedes enviar porque eres superadmin», si lo eres;
    - en los dos casos, con cada motivo y su límite;
  - la contraseña, si da algo;
  - el botón («Enviar a N cuentas» o «Programar el envío»), en Nova cuando da algo;
  - «Guardar como plantilla».
- **La tabla de enviados:**
  - el tipo en su ficha, para quién y los regalos dibujados, con «Grande» si lo era;
  - las barras de leídos y recogidos («600 de 1200»), con cuántos regalos ya tenían los jugadores y cuántos no se pudieron dar;
  - el estado: En el buzón (Terminal), Programado (Hielo, con su hora), Caducado o Retirado;
  - «Duplicar» y «Retirar».
- **«Publicar un aviso» y la tabla de avisos:** sin cambios. Cada aviso dice En curso (Terminal), Programado (Hielo) o Terminado, y se puede terminar.

**La biblioteca de packs** (`/admin/configuracion/mail`, la página de la clave `mail`):
- una rejilla de tarjetas: el dibujo animado, el nombre, cuántos regalos lleva con su tira, «Apagado» si lo está, «Editar» y la papelera; al final, la tarjeta de rayas «Nuevo pack»;
- **el editor:**
  - el dibujo grande, el nombre y el identificador, que sale del nombre y no cambia después;
  - «Activo»;
  - los seis dibujos como radios con su nombre;
  - lo que da, con la misma bandeja y el mismo selector, sin packs;
  - abajo, el motivo, la contraseña y «Guardar y publicar», con «Cancelar» al lado;
- **cada cambio se publica al momento** (2026-11-17; antes era un borrador que se perdía al recargar): guardar un pack, quitar un pack o una plantilla («Quitar «…»», con su motivo, su contraseña y «Quitar y publicar») y cambiar los días de aviso (su «Guardar y publicar» sale al cambiarlos). Al acabar dice «Guardado y publicado como versión N»;
- **si otro admin publicó antes**, un aviso arriba lo dice con «Cargar lo publicado»; lo escrito se queda, y guardarlo otra vez va sobre la versión nueva sin pisarla.

## 8 unvicies. Estadísticas

`/admin/estadisticas`, solo para admins (GDD §16.6, M6d-2). Lee cada 30 segundos y dice a qué hora se actualizó.

**Método:**
- se siguió la guía de visualización de datos (`dataviz`): primero la forma, luego el color y una paleta validada con su script;
- y la consulta de ui-ux-pro-max: separadores de miles y abreviaturas («1,5 M»), fechas en formato local, y el número escrito junto a cada marca, nunca solo el color.

**El periodo:** tres pastillas (Últimas 24 horas, Últimos 7 días, Últimos 30 días); la elegida, con borde Solar.

**Las cifras de arriba** son recuadros Panel:
- la etiqueta en tinta suave y el número en 30 px seminegrita;
- a veces, un detalle debajo («5 conexiones al chat», «2 alertas y 3 denuncias»).

**Partidas:**
- **las barras:**
  - una sola serie en azul `#3b86d4`, desde una base, de 24 px como mucho, con la punta redondeada 4 px y una rejilla de líneas finas;
  - cada barra se puede enfocar y se llama con su número («13 h, 5 partidas»);
  - al pasar o enfocar, un globo con el número en grande y el tramo debajo;
- debajo, cómo terminaron;
- y, para lectores de pantalla, una tabla con lo mismo.

**Monedas que entran y salen:**
- una tabla por moneda: entra (barra azul), sale (barra ámbar `#c98314`) y neto, cada barra con su número;
- debajo, su desglose por motivo en letra más pequeña;
- la leyenda junto al título.

**Rarezas reales frente a las esperadas:**
- una fila por rareza, con su rombo de color y su nombre;
- lo real en una barra azul y lo esperado en una marca vertical del color de la tinta;
- los dos porcentajes, escritos;
- sin tiradas, lo esperado sigue a la vista y la fila lo dice.

**Mercado y trueques:** recuadros pequeños.

**«Exportar CSV»** a la derecha de cada título.

**La paleta:** azul y ámbar pasan las seis comprobaciones del validador sobre el Panel `#181a3d`, también con daltonismo. El verde y el rojo del juego fallaban la separación con deuteranopía y se descartaron.

## 8 duovicies. Partidas y reproductor

**La lista** (`/admin/partidas`): la tabla del panel con fecha, jugador, sector, sonda, final, duración, capa, bajas y si está marcada. Una fila sospechosa lleva un tinte Nova muy suave y la etiqueta «Sospechosa» en píldora. Filtros arriba (jugador exacto y «Solo sospechosas», con `aria-pressed`), guardados en la URL. «Ver» lleva a la repetición.

**El reproductor** (`/admin/partidas/:id`):
- **cabecera:** título con el jugador, los datos en píldoras (sector, sonda, final, duración, marca) y, a la derecha, «Marcar como sospechosa» (botón Nova, el peligroso) o «Quitar la marca»;
- **escenario:** la arena de la partida en un marco 16:9 con bordes redondeados y labio, el HUD de la partida encima (sin su botón de pausa) y la barra del jefe. «Fin de la repetición» y «Avanzando» aparecen en una píldora abajo, en el centro;
- **transporte**, debajo, en un panel con labio:
  - «Reproducir» y «Pausar», con ancho fijo para que no salte;
  - velocidades 1x, 2x, 4x y 8x, con `aria-pressed` y nombre completo para el lector;
  - la línea de tiempo, un `range` con la parte jugada en Solar, el pulgar Solar con labio y el foco hielo, y `aria-valuetext` («0:12 de 0:20»);
  - «Al principio» y «Al final»;
- **teclado:** espacio reproduce o pausa y las flechas mueven 5 s; la línea de tiempo conserva sus propias flechas cuando tiene el foco;
- **nunca empieza solo** (pauta de no reproducir automáticamente) y no suena.

**Al lado** (debajo por debajo de 1560 px, en dos columnas):
- **Comprobación:** «Comprobar» repite la partida aparte hasta su último tick, con el progreso escrito. El veredicto va en Terminal con su icono si coincide y en rosa `#ff8fa3` (7,7:1 sobre el Panel) si no. Debajo, la tabla dato, guardado, repetición y resultado, con la huella en dos grupos de 8 en monoespaciada y las filas distintas en rosa;
- **Datos de la partida:** lista de definiciones (empezó, duración, semilla, versión de la simulación y del contenido, reliquias, marcas con su nombre) y el enlace a la ficha del jugador.

**Sin entradas:** una partida sin terminar, o terminada sin entradas guardadas, dice por qué no se reproduce, en lugar del escenario.

## 8 tervicies. Pestaña Progreso

La pestaña «Progreso» de la ficha del jugador, la segunda tras «Resumen». Son tablas del panel con un título cada una:
- **Suerte del gachapón:** una fila por grupo.
- **Sondas:** cada sonda con su nivel «n de máx», su arma inicial y su estado en píldora:
  - «Desbloqueada», en Terminal;
  - «Desbloqueada por un admin», en Terminal;
  - «Bloqueada», en Solar.
- **Máquinas de la estación**, con la **Temporada** debajo, en la columna izquierda.
- **Laboratorio**, en la columna derecha.

Las dos columnas pasan a una sola cuando no caben (mínimo 380 px cada una).

**Cada fila tiene su cambio:**
- un botón «Cambiar», que el lector de pantalla oye con su nombre completo («Cambiar el nivel de Refinería»);
- en las sondas, además, «Desbloquear» o «Bloquear». «Bloquear» va en Nova, porque quita.

**El diálogo** es el `ActionDialog` de siempre:
- los campos llegan con el valor de ahora ya puesto;
- la ayuda dice el rango;
- la contraseña aparece en cuanto el valor baja: un nivel menor, puntos en negativo o bloquear una sonda.

**Los encabezados de fila** son `th scope="row"` sin el fondo de los de columna, y las celdas van centradas en vertical con sus botones.

## 8 quatervicies. Multiplicadores y simulador de economía

**Multiplicadores en marcha:** una píldora por multiplicador, con el icono de su moneda, en la pantalla de título bajo los avisos y en el hangar bajo el rendimiento diario. El texto es «Doble polvo, polvo x2 hasta el domingo 23:59». Va en Terminal suave y no sale nada si no hay ninguno.

**Simulador de la economía:** un panel bajo el editor de `runs` y `boosts`:
- arriba, sus selectores: sector, duración de cada partida y juego al día;
- «Simular» y «Parar», con el progreso escrito;
- debajo, una tabla con lo publicado, el borrador y la diferencia (con su porcentaje), por partida y al día. Es una tabla y no un gráfico porque la tarea es comparar cifras exactas.

**Inspector 3D:**
- el aviso «no puede generar la vista 3D pro» y el de la carta plana van en una nota Solar con su motivo, encima del lienzo;
- en un planetario visitado, toda la carta es el botón que la abre en 3D.

## 8 quinvicies. Misiones y logros

**`/misiones`:** pestañas Diarias, Semanales, Temporada y Logros. Cada misión es una tarjeta con labio:
- su nombre y lo que da;
- una barra de progreso Terminal con «n de m» escrito, que es un `progressbar` con nombre;
- «Recoger», que solo se activa al completarla.

Una tarjeta lista para recoger lleva un borde Solar, y una ya recogida se atenúa y dice «Recogida».

**Logros:** la píldora del rango (Bronce, Plata, Oro), la descripción y lo que dan en Terminal. Encima, «Tu título y tu marco» con dos selectores entre lo ganado.

**Barra de arriba:** un trofeo con el número de recompensas por recoger, como el del buzón.

**Perfil:** el título en Solar bajo el nombre, y el marco como un anillo alrededor del avatar (bronce, plata, oro, nebulosa o abismo; por ahora con CSS).

## 8 sexvicies. Catálogo ECN

**`/catalogo`**, desde la colección.
- Arriba, la barra del álbum completado y los premios de cada tramo («Al 10 %»), cada uno con «Recoger».
- Debajo, cuatro rejillas: tipos, paletas, fenómenos y acabados. Lo descubierto lleva su nombre con una marca Terminal; lo que falta es un «?» atenuado.

## 8 septvicies. Códice

Una enciclopedia del juego (1.1, C1, C2 y C3; demo D0 aprobada). Estilos en `apps/web/src/styles/codex.css`, todo con el prefijo `cx-`; el Arsenal y las Sondas, en `codex-arsenal.css` (`cx-ars-`, `cx-son-`); Galaxias y reliquias y Sucesos, en `codex-galaxias.css` (`cx-gal-`, `cx-suc-`).

**Direcciones**, desde la sala Archivo. Todas se pueden abrir directamente y «Volver» dice adónde va:
- `/codice`: la portada;
- `/codice/:seccion`: una sección (`cronica`, `sectores`, `nucleos`, `bestiario`, `arsenal`, `sondas`, `galaxias`, `sucesos`, `fragmentos`);
- `/codice/:seccion/:id`: un registro (el id del contenido, o `registro-N`, `temporada-N`, `fragmento-N`; una pasiva cuyo id ya tiene un arma, `pasiva-<id>`);
- `?q=` guarda la búsqueda.

**Paneles.** La página nunca crece de lado: cada panel hace scroll por dentro.
- Desde 1600 px son tres: el carril de secciones a la izquierda (cada una con su anillo de progreso en su color y su punto de «nuevo»), la lista de la sección, y la página.
- Por debajo de 1600 px, el carril pasa a pestañas arriba y un registro deja su lista al lado.
- Desde 2560 px, zoom ×1,25 como la colección.

**Portada:**
- el capítulo de la temporada en grande, sobre su escena del hangar animada, con «Leer el capítulo»;
- «Tu Códice»: una tarjeta por sección con su anillo, «n de m» y «1 nuevo»;
- «Desbloqueado hace poco» (Hoy, Ayer, Hace N días);
- «Lo próximo»: lo cerrado más cerca de abrirse, con su barra Solar.

**Sección:** su nombre en su color, «n de m descifrados», los filtros en chips (sector, familia, historia) y una rejilla de tarjetas con el arte animado a escala entera.
- Lo cerrado es una silueta (`spriteSilhouetteUrl`) sobre rayas oscuras, con «Sin descifrar» y cómo se abre.
- Al pulsarla tiembla y no abre nada.

**Registro:**
- arriba, la escena de su sector con el sujeto animado, sus etiquetas y su título;
- debajo, dos columnas: a la izquierda, la cita de PERKINS por radio y los bloques del registro; a la derecha, la «Ficha técnica» con números del contenido publicado (nunca escritos a mano), lo que crece por capa y los datos de lado;
- **los bloques según el tipo:**
  - Núcleo: fases y ataques, con la barra de vida cortada por fases y un diagrama animado por ataque;
  - criatura: cómo se mueve, sus élites y cómo crece;
  - todos: «Cómo combatirlo» en Terminal, «Dónde aparece» y «Relacionado».
- Un registro cerrado enseña su silueta, cómo se abre y su progreso, y nunca un número ni su nombre.

**Arsenal** (C2), siempre abierto: cada arma, evolución, variante de arma inicial y pasiva del contenido publicado.
- Chips por tipo (Todo, Armas, Evoluciones, Variantes, Pasivas) y, en una segunda fila, por elemento, cada uno con su glifo en su color (el de la paleta de visión del color elegida).
- La escena del registro es la pintura animada del arma del hangar si la tiene, o su icono grande en el brillo de su tipo: Solar el arma, magenta la evolución, cian la variante, Terminal la pasiva.
- Un arma: la ficha con sus números al nivel 1, los niveles en una tabla (las columnas son lo que lee su tipo; en Solar lo que cambia respecto a la fila de arriba; si no cabe, la tabla hace scroll dentro de su caja), «Su evolución» (base al nivel máximo, más la pasiva o la reliquia que pide, da la evolución, cada pieza con enlace), «Variantes de su sonda» con su pintura y el nivel que las abre, «Cómo usarla» y «Relacionado».
- Una evolución compara su nivel con su base al máximo y dice «De dónde sale»; una pasiva enseña su total en cada nivel, su tope en la incursión y «Lo que hace evolucionar».

**Sondas** (C2): una por sonda del contenido. Se abre cuando la sonda es tuya, cosa que dice el hangar; sin él, todas siguen cerradas.
- Chips Iniciales y Por desbloquear. Cerrada, dice cómo se consigue (la condición viva del hangar) y cuánto te falta.
- La escena es la sonda volando entre estrellas y girando por sus ocho direcciones (los dibujos de la arena), con su llama.
- Bloques: «Su rasgo» en una tarjeta Solar con sus números, «Su arma» con sus variantes (comprobado o candado según el nivel de tu sonda), «Sus aspectos» (las que tienes en color; las demás en silueta, sin nombre, con de dónde salen) y «Cómo se consigue» con su nivel.

**Galaxias y reliquias** (C3): rarezas, acabados, fenómenos, familias, núcleos y conjuntos, con un chip por grupo.
- Rarezas, familias, núcleos y conjuntos están siempre abiertos; un fenómeno o un acabado, al conseguirlo (el álbum del Catálogo; sin él, siguen cerrados).
- El arte son cartas de verdad (`GalaxyCard`) de semillas de muestra fijas (`codex/samples.ts`; un test comprueba que cada una sigue teniendo su rasgo); un conjunto abre dos o tres en abanico. Cerrado, dorsos de carta sin color.
- La cabecera: un cielo estrellado en el color de su rareza y la carta grande a la derecha, que se inclina con el ratón.
- Bloques: «Según la rareza» con una barra por rareza en su color y la de la página marcada, «Cómo se usa» en Terminal, lo que cambia según la galaxia, «De qué sale la potencia» y «Todos los …» con los registros de su grupo.

**Sucesos de incursión** (C3): los sucesos, el satélite, la baliza, la Estática que te alcanza y las anomalías de temporada.
- Se abren jugando: cada suceso tras las incursiones que suele tardar en salir según sus pesos publicados, la baliza con el primer Núcleo, la Estática con la primera incursión, las anomalías al jugar una temporada. Una anomalía nueva del contenido sale sola, con sus consejos según sus valores.
- El arte es su sprite o una escena propia de 64×44 (`codex/ui/scenes.ts`), animada; la cabecera, el cielo de su sector con la escena en grande.
- Bloques: «Botín por capa» con el icono y el color de cada recurso, «Cuándo y dónde» (su parte de los sucesos, los sectores que lo prefieren con su nombre propio, sus franjas) y «Cómo combatirlo».

**Teclado:**
- las flechas pasan de tarjeta (Inicio y Fin, a los extremos);
- en un registro, ← y → pasan al anterior y al siguiente abierto;
- Esc sube un nivel.

**La búsqueda** solo encuentra lo descifrado, y desde un resultado «Volver» lleva a los resultados.

**Nuevo:** lo que se abre después de la primera visita sale como «Nuevo» hasta que lees su página. Se guarda en el dispositivo, por cuenta.
- Va por secciones: una sección que el dispositivo no había visto (el Arsenal y las Sondas al llegar C2) entra entera como conocida, sin llenar lo nuevo.
- Las Sondas solo se apuntan cuando el hangar ha contestado, y Galaxias y reliquias cuando ha contestado el álbum del Catálogo, para que tus sondas y lo que ya encontraste no salgan como nuevos mientras carga.

**Movimiento:** solo se anima lo que está a la vista. Con movimiento reducido, todo queda quieto.

## 8 octovicies. Primeros pasos y Guía

**Primeros pasos:** una tarjeta en el inicio, encima del logo.
- Cada paso lleva un compás o una marca. El siguiente va en Solar y enlaza a donde se hace; los hechos van tachados y atenuados.
- Se puede ocultar y desaparece al completarlo todo.

**La Guía** (beta 1.2, G1 y G2; demo «Guía» aprobada): un manual con el aspecto del Códice. Estilos en `apps/web/src/styles/guide.css`, todo con el prefijo `gd-`; el código, en `apps/web/src/guide/` (un archivo por capítulo en `content/`, sus dibujos en `paint/`).

**Direcciones.** Todas se pueden abrir directamente y «Volver» dice adónde va:
- `/guia`: la portada (ver **La portada**, abajo);
- `/guia/:capitulo`: un capítulo (`primeros-pasos`, `incursion`, `mejoras`, `capas-y-nucleos`, `sectores`, `botin`, `escaner`, `reliquias`, `estacion`, `sondas`, `en-grupo`, `temporada`, `social`, `tu-cuenta`); una dirección que no existe vuelve a la portada;
- `/guia/:capitulo/:seccion`: el capítulo abierto en una sección; vuelve al capítulo;
- `?q=` busca en los capítulos; un resultado abre su sección y vuelve a los resultados. Cada resultado dice el nombre de su capítulo, y la cabecera, cuántos hay y en cuántos capítulos.

**La portada** (Guía limpia, G4; demo aprobada con los grupos «Jugar, Progresar, Con otros»):
1. **«Empieza por aquí»**, solo hasta leer los tres capítulos para empezar: PERKINS, una frase y tres tarjetas (el dibujo y su título). Una raya la separa del resto.
2. **Los catorce capítulos en tres grupos**, en tres columnas (Jugar, Progresar, Con otros), cada uno con su título en Fredoka 600. Cada capítulo es una fila sin caja: el dibujo pequeño, su nombre en negrita y una frase corta. Mientras no lo has leído, un cuadrado Solar de 8 px va tras su nombre (y «Sin leer» para los lectores de pantalla). Sin números ni marcas de leído.
3. **«Lo nuevo»**, abajo, en una línea: tres píldoras que abren las secciones que añadieron las últimas versiones.

La cabecera dice «N de 14 capítulos leídos», en texto, sin anillo. El orden de los capítulos es el de sus grupos, así anterior y siguiente los recorren como la portada y el índice los enseñan.

**Un capítulo** (Guía limpia, 10/12/2026; demo «Guía y Códice limpios» aprobada). Ocupa todo el ancho del panel (el propietario, el mismo día: «debe aprovechar todo el ancho»). Arriba, «Volver» y la cabecera animada, con el título en Bungee y una frase. Debajo, dos columnas:
- **Lectura**, todo el ancho que deja la otra:
  1. «Lo esencial»: tres líneas, cada una con un cuadrado Solar, sin números ni tarjetas;
  2. una o dos secciones abiertas;
  3. **Detalles**: el resto de secciones plegadas.
  
  Los dibujos, las tablas y los pliegues usan todo el ancho; un párrafo para en 100 caracteres.
- **Al lado**, en 360 px (300 por debajo de 1600, 400 desde 1900):
  1. la sección `side` si la hay (un ejemplo, una lista de tareas), abierta;
  2. PERKINS en una línea;
  3. «En el Códice», una fila de enlaces;
  4. la línea «Los números salen del juego y se actualizan solos».

Al final, anterior y siguiente. Las flechas del teclado pasan de capítulo y Esc vuelve a la portada.
- **Títulos:** Bungee solo en el título de la página y del capítulo. Las secciones, en Fredoka 600 de 21 px (19 px por debajo de 1600), sin icono y en minúsculas normales.
- **Detalles:** el título de cada sección plegada es el botón que la abre (`aria-expanded`; su nombre es solo el título). Lo plegado sigue en la página, oculto, así que su dirección y la búsqueda lo encuentran.
  - La dirección de una sección (`/guia/<capítulo>/<sección>`) la abre, venga de donde venga: los consejos, la pausa, las novedades, la búsqueda o la propia Guía.
  - Abrir o cerrar a mano no cambia la dirección.
  - Una sección que absorbe a otra guarda la dirección vieja en `aliases`.
- **Sin marcas de versión:** sin «Capítulo N», sin «Novedad» en secciones ni en lo esencial, y sin la posición ni las flechas arriba.
- **Datos en directo:** cada número de la Guía sale del juego (`GET /guide`, el contenido publicado, el hangar, el Escáner) y va en negrita, sin marco ni luz. Como mucho dos por frase; si hay más, van a una tabla dentro de Detalles. Nunca se escribe un número ajustable en el texto.
- **Cuánto dice:** un test cuenta las palabras visibles de cada capítulo (sin lo plegado, el índice ni el pie). Antes de la limpieza eran 4.521 en los catorce; ahora son 1.210. Cada capítulo dice como mucho un tercio de lo que decía, con cuatro palabras de color como mucho, ninguna repetida y ninguna etiqueta visible.
- **Leídos:** abrir un capítulo lo marca en este dispositivo («N de 14 capítulos leídos»).
- **Capítulos 8 a 14** (G2), con los mismos datos en directo: familias, fenómenos, factores, conjuntos, ranuras y niveles de reliquia; las salas, la Refinería y la Antena por niveles, y los dos árboles del Laboratorio nodo a nodo (con «Para siempre» o «De temporada» y su rama); cada sonda con su arma, su rasgo, cómo se gana y «Tuya»; la tabla de cuántas sondas por vida, botín y puntos; los tramos en barras, los eventos y multiplicadores de ahora y las medidas de los torneos; el mercado y los clanes; la experiencia, los niveles en barras con el tuyo marcado y lo que abre cada nivel, en orden.
- **Desde el resto del juego:** las noticias y los avisos enlazan a cualquier capítulo (`/guia/<capítulo>`); los consejos de PERKINS de una pantalla acaban en «Más en la Guía», que lleva a su sección y da el consejo por visto; Ajustes › Ayuda tiene «Abrir la Guía», el inicio del Códice «Las reglas, en la Guía», y en «¿Saltar el tutorial?» la palabra «Guía» es un enlace.
- **Paneles:** desde 1600 px los capítulos van en una columna a la izquierda, en sus tres grupos con su nombre pequeño encima; por debajo, en una tira de pestañas encima, con una raya entre grupo y grupo, y la del capítulo abierto se centra sola. Los nombres van sin número ni icono; el abierto, con borde Ice, y los que no has leído, con el cuadrado Solar. Cada panel hace scroll por dentro y la página nunca crece de lado. Desde 2560 px, zoom ×1,25.
- Con movimiento reducido los dibujos se quedan quietos y no hay barras que crecen ni saltos.

**La Guía en la pausa** (G2; demo «La Guía desde la pausa»). Solo en incursiones a solas, porque en grupo el mundo no se para.
- **Entrada:** el menú de pausa lleva «Guía» bajo «Continuar», con un borde Ice que late y la píldora «Nuevo» hasta que se abre una vez en este navegador.
- **El lector:** se abre en la misma capa de la pausa, sin cambiar de dirección, sobre un velo más claro que deja ver la incursión congelada.
  - Cabecera (Guía limpia, G3): el capítulo, «En pausa» y cerrar.
  - Debajo, el índice de los catorce capítulos sin números (220 px), con «Ahora» en el de lo que tienes delante, y la página a la derecha, cada uno con su scroll.
  - La página empieza por el capítulo de lo que tienes delante, con la píldora Nova «Lo que tienes delante: un Núcleo» (o la baliza, la Estática, un suceso, una incursión larga, la capa). Siguen el dibujo con su frase en Fredoka, «Lo esencial» como en el capítulo, las secciones de lo que tienes delante abiertas y primero, las abiertas del capítulo, «Detalles» con el resto plegado (el mismo pliegue que en la página) y PERKINS.
  - Los enlaces de la Guía cambian de capítulo dentro del lector y dejan el foco en la página; los que saldrían de la incursión no se muestran.
  - El foco con Tab salta lo que está plegado (`ui/Dialog.tsx` deja fuera lo que va dentro de `[hidden]`).
  - Pie: «Volver a la pausa», «Esc vuelve a la pausa» (oculto por debajo de 1400 px) y «Continuar» en Solar.
- Esc y «Volver a la pausa» vuelven al menú de pausa, nunca a la incursión, y el foco vuelve a «Guía». «Continuar» reanuda. Mientras se lee, la incursión no avanza.
- Mide como mucho 1120 × 860 px y nunca más que la ventana. Desde 2560 px, zoom ×1,25.

## 8 novovicies. Temporada: ruta y tienda

**`/temporada`** es más ancha que las otras listas (hasta 1240 px), porque la ruta es una pista.
- **Cabecera, como la de Misiones:** el nombre de la temporada, el tiempo que queda en vivo y la barra de recursos con la moneda de temporada al final (su esquirla Sky, §2.1 «Recursos»). Lo que se recoge o se compra vuela desde su botón hasta su chip, con su sonido, y la cifra sube; una pieza (título, marco, avatar o skin) sale como una tarjeta Terminal con su nombre, y lo grande se celebra.
- **La puntuación**, en una tarjeta a lo ancho: el emblema de su tramo (o el del siguiente, atenuado), los puntos y, a la derecha, una barra Solar hasta el siguiente tramo y lo que falta para el siguiente escalón.
- **La ruta:** una pista horizontal que se desplaza dentro de su sección, nunca la página. Lleva botones de anterior y siguiente, sus bordes se difuminan donde queda más por ver, y abre en el siguiente escalón por recoger.
  - Cada escalón es un nodo numerado sobre una línea que se pinta Solar hasta donde llega la puntuación. Debajo van el icono de su premio en su color (cada recurso con el suyo, §2.1 «Recursos»; los cosméticos en Terminal), el premio y sus puntos.
  - El estado se lee: «Faltan N puntos», «Recoger» Solar con borde y halo si está listo, o «Recogido» Terminal, atenuado.
  - Con dos o más escalones listos, «Recoger todo» los recoge uno tras otro.
- **La tienda:** una fila de artículos con su icono, su premio, «n de m» comprados y el botón con el precio en esquirlas.
  - Lo que puedes pagar lleva un borde Solar; lo que no, un candado con «Te faltan N»; lo agotado se atenúa y dice «Agotado».
  - Una compra que se lleva más de la mitad de lo que tienes pide confirmación.
  - Al pie, el aviso de que lo que sobra pasa a polvo.

## 8 tricies. Cierre de temporada, Trofeos y salón de la fama

**Cierre:** una tarjeta en `/temporada` con un halo Solar. Lleva el emblema del tramo, «Temporada N ha terminado», el puesto y los puntos, los premios y «Recoger los premios». Si subiste al podio, lo dice y la tarjeta lleva un borde Solar.

**`/trofeos`**, desde la sala Trofeos:
- «Tus temporadas»: una fila por temporada, con un trofeo Oro, Plata o Bronce si subiste al podio, o el emblema del tramo si no.
- «Salón de la fama»: una tarjeta por temporada con su podio enlazado al perfil y «Ver la clasificación final». En «Tus temporadas», el nombre de cada una lleva a lo mismo.

El perfil enseña el mismo historial. El marco **Corona** es un doble anillo Solar y violeta con brillo.

## 8 untricies. Eventos

**Pestaña «Evento»** en `/misiones`, solo con un evento en marcha.
- **Cabecera:** un cometa violeta, el nombre, la descripción y cuándo termina.
- **Metas:** tarjetas de misión. Las de clan llevan la etiqueta «De clan» y un filo violeta; sin clan dicen cómo sumarse.

**Inicio:** el botón de evento lleva el nombre y la descripción del evento en marcha. Sin evento queda quieto con «Ningún evento en marcha ahora».

**Anomalía de temporada:** una píldora violeta junto a los multiplicadores, con su nombre y lo que cambia.

## 8 duotricies. Corrimiento al rojo

Un panel al pie del Laboratorio, solo a partir del nivel en que se abre:
- un orbe que va del blanco al rojo, el rango y el bonus;
- los requisitos, con su marca o su candado;
- lo que da el siguiente rango;
- el botón rojo «Hacer el corrimiento».

La confirmación es un `alertdialog` que dice qué vuelve a cero y qué se queda. Con movimiento reducido, el orbe no late.

### Avatares en el podio y el perfil, y el cielo del menú

Plan «escáner pro», parte E.
- **Sin caja detrás:** `.podium-avatar` y `.profile-avatar` no tienen fondo, borde ni aro; el marco hace de borde.
- **Misma huella:** `Avatar` con `fit="outer"` toma `size` como huella exterior (96/72 en el podio, 144 en el perfil). Con marco, la imagen mide size·32/48 y el marco la rodea; sin marco, la imagen llena la huella. Así todos miden lo mismo por fuera.
- **El cielo del menú:**
  - en «Personalizar» → «Fondo» se eligen hasta 12 galaxias propias (`galaxy.backdrops`, `GET /profile/backdrop`);
  - salen barajadas en cada visita y en cada vuelta, sin repetir la misma dos veces seguidas;
  - sin elegir ninguna, salen las 6 más raras;
  - la paleta antimateria y la anomalía no se pueden elegir (se verían como una pantalla rota);
  - las que se venden o se cambian desaparecen solas.

## 8 tertricies. Ajustes

**`/ajustes`**, desde el pie del menú (rediseño del plan «escáner pro», parte A; el propietario: «un estilo y organización mucho más intuitiva»): un solo panel con una columna de pestañas con icono y, al lado, la pestaña elegida con su nombre, una línea de lo que contiene y sus filas. Cada fila dice qué es el ajuste y, debajo, qué hace; su control va a la derecha.
- **Pestañas** (`?seccion=`, que se sustituye, así «Volver» sigue llevando a donde estabas):
  - **Sonido:** Música y Efectos (deslizadores), sonidos de la interfaz y «Silenciar todo» (interruptores), la prueba de sonido y «Avisos» de la cuenta.
  - **Pantalla:** la presentación pro, «Instalar el juego» (el botón «Instalar» cuando el navegador lo ofrece, «Ya la tienes instalada» en verde Terminal o dónde está el icono de Chrome y Edge; solo donde se puede instalar) y «Pantalla completa» (interruptor; Esc sigue pausando), fuera de la pausa; y el cursor del juego, su tamaño y su color.
  - **Accesibilidad:** Movimiento (Sistema, Reducido, Completo), con lo que pide ahora el ordenador, y Visión del color con su vista previa (rarezas, jugadores, a favor y peligro, elementos con su glifo; en la pausa, sin la vista previa).
  - **Incursión:** apuntar con el ratón.
  - **Ayuda:** PERKINS, los primeros pasos y el tutorial, con su confirmación escrita.
- **La elegida:** fondo Panel 2 con labio, icono Solar y una barra Solar con brillo en el borde. Las pestañas siguen el patrón de WAI-ARIA (flechas, Inicio, Fin).
- **En la pausa:** el mismo panel, algo más apretado y sin la fila de «Avisos», cabe sin barra a 1280×720; la Ayuda espera al menú de inicio.
- **Pantallas estrechas:** las pestañas pasan arriba en fila y los controles bajan bajo su texto.
- **La píldora «Instalar»** (galaxysurvivor.es): al final del pie del menú, solo mientras el navegador ofrece instalar y fuera de la app instalada. Icono en Ice y una × redonda en su esquina, como las insignias del pie, que la oculta para siempre en ese navegador. Ocupa el hueco que queda: con la tienda abierta se queda en el icono, para que el pie siga en una línea.

**Acabado Fisura:** estática violeta con dos vetas de cristal que cruzan la carta despacio. En el inspector, vetas que se encienden al inclinar la carta y destellos sueltos, solo en el marco.

## 8 quattricies. Tienda de recursos

**`/tienda`** (GDD §11.5), según la maqueta aprobada en F0:
- **Cabecera:** «Volver», el título y el monedero con componentes (clase `shop-wallet`, adonde vuelan las fichas).
- **Arriba:** la oferta destacada, con rayos que giran, un brillo que la cruza, sus etiquetas («+X % de regalo», «Rebajado», «Primera ×2») y una cuenta atrás real hasta su fin. Al lado, el pack de bienvenida (mientras no se haya comprado) y la tarjeta del extra de primera compra.
- **Pestañas:** Monedas, Polvo, Componentes y Packs, en la dirección (`?pestana=monedas|polvo|componentes|packs`).
- **Rejilla de 3×2:** cada pack con su arte de píxel y centelleos, su nombre, lo que da, «N + M de regalo», el extra en solar, la cinta («Más popular», «Mejor valor») y el precio en el botón.
- **Arte de los packs [U, 2026-11-11]:** 22 sprites de 84×84, sobre el brillo de su recurso: a ×2 en las tarjetas, a ×3 en la oferta destacada (×2 en pantallas pequeñas) y a ×1 en el pack de bienvenida y en el resumen del pago. Siguen el nombre de cada producto:

  | Pack | Monedas | Polvo | Componentes |
  |---|---|---|---|
  | 1 | Puñado | Pizca | Caja de piezas |
  | 2 | Bolsa | Frasco | Kit |
  | 3 | Saco | Tarro | Cajón técnico |
  | 4 | Cofre | Ánfora | Palé |
  | 5 | Arca | Nebulosa embotellada | Contenedor de carga |
  | 6 | Bóveda estelar | Galaxia de polvo | Fábrica en una caja |

  - Estilo: contorno de tinta por fuera y del tono oscuro de cada material por dentro, sombreado por bandas con la luz arriba a la izquierda, brillo en el metal y el cristal, y destellos.
  - Detrás van el pack de bienvenida (una caja de regalo) y los kits: de arranque (caja de suministros), del explorador (mochila con brújula) y del comandante (cofre real con los tres recursos). Un combinado nuevo toma el kit de su tamaño.
  - Fuente: `art/shop/tienda-packs.aseprite`, un fotograma por pack. Se generan con `art/shop/gen/` (`build.py` escribe la tira `apps/web/src/shop/packs.png`; `preview.py` saca la hoja de aprobación).
- **El precio de antes** se tacha solo si lo manda el servidor (directiva Ómnibus). Lo que no se puede comprar dice por qué en su botón apagado.
- **Pie:** «IVA incluido», «Condiciones de compra» (diálogo con el vendedor y el límite) y el límite diario. Nada crece de lado.

**Diálogo de pago** (`Dialog`, 560 px):
1. Resumen con el arte, lo que da, el extra y el precio, y la casilla, desmarcada.
2. El formulario de Stripe con su tema `night` en nuestros colores: Apple Pay y Google Pay arriba, el correo para el recibo y la tarjeta. El velo no cierra el diálogo mientras se paga.
3. La espera, con una ruedecita y «Confirmando el pago con tu banco».

**Celebración:** velo, destello y chispas (`Celebration`), el cartel con lo que llegó y las fichas de cada recurso volando al monedero. Vuelan más cuanto más grande es el pack, de 4 a 18. Cada una suena con un tic que sube, y al final hay una fanfarria. El monedero sube contando. Con movimiento reducido: el cartel y un único sonido suave. Un pack de skins dice «N skins nuevas en tu Taller».

**Packs de skins** (2026-11-17, pestaña Estilo)
- **La tarjeta** (`SetArt`):
  - Las ocho sondas del pack a ×2 (48 px), en dos filas de cuatro, cada una en su casilla oscura.
  - Se mueve una cada vez, por turnos cada 1,4 s, y todas mientras se apunta a la tarjeta o tiene el foco. Con movimiento reducido, ninguna.
  - Las que el jugador ya tiene salen atenuadas, con un tic terminal, y su nombre dice «ya la tienes».
  - Debajo: el nombre del pack, «8 skins animadas» en grande y «Una para cada sonda · solo en este pack», o «Tienes 3 de 8: te damos las otras 5».
  - Con fecha de fin, la etiqueta «A la venta hasta el 10 de enero». La cinta `limited` dice «Edición limitada».
- **El pago** enseña las ocho a ×3, todas en movimiento.
- **Las skins** (`art/probes/paint-probes.lua`): 8 fotogramas a 10 fps, planas como las demás, cada pack con formas propias y su llama, chispas y estela (`FLAMES`):

  | Pack | Forma | Lo que se mueve |
  |---|---|---|
  | Navidad | cuerpo verde acebo, gorro de Papá Noel, bastón de caramelo, espumillón | borla, bombillas en cadena, copos |
  | Fuego | roca carbonizada, grietas de lava, piezas de ascua | grietas que laten, lenguas de fuego, ascuas |
  | Agua | azul de mar, espuma, aleta dorsal y cola de pez | onda de luz, burbujas |
  | Galáctico | espacio con estrellas, rosa nebulosa, anillo de planeta | estrellas que titilan, una luna en el anillo |
  | Carbono | fibra de carbono, alerón, filos de neón | un pulso que recorre el neón |
  | Rubí | cuerpo tallado, cristales de rubí, platino | un destello por las facetas, chispas |

**Colección Escarcha** (Temporada 3 «El Gran Frío», lote 1.1; se vende en la tienda de temporada)
- **Paleta:** la de hielo de la demo aprobada (el azul pálido `#8ec7ef` del cuerpo, placas de escarcha casi blancas, cristal blanco con su cara cian `#6fe3ff`, cristal y luces cian y el núcleo lila).
- **Forma propia** (`art/probes/paint-probes.lua`): parte de las hojas barridas del concepto, pero son de hielo: dos cuchillas que acaban en punta, talladas en una cara clara y otra cian. La de arriba lleva púas de escarcha en el lomo y de la de abajo cuelgan carámbanos con la punta cian.
- **Movimiento:** 6 fotogramas a 7 fps. Un brillo sube por la cuchilla de arriba hasta la punta, que destella con una cruz de luz, y el viento arranca polvo de escarcha de las dos puntas.
- **Llama** (`FLAMES`): de cristal, blanca y cian, que suelta copos blancos, cian y lilas. El dash deja fantasmas cian.

## 8 quinquatricies. Perfil: avatar, marco, título, banner y «Personalizar» (plan de noviembre C2–C4)

**Avatar**
- Pixel art de 32×32 a escala entera (×1 en listas y barra, ×2 en el perfil y en «Personalizar»).
- Un avatar animado es una tira de 4 fotogramas a 6 fps; con movimiento reducido se queda quieto.
- Sin avatar se ve «Tu firma»: la figura de 5×5 que sale del nombre.

**Marco**
- Pixel art de 48×48 con una ventana transparente de 32×32: el avatar va en (8, 8).
- Los épicos y legendarios son tiras de 6 fotogramas a 8 fps.
- Si a un marco le falta el arte, se ve un aro de su color.
- El componente es `hub/Avatar.tsx`, con `name`, `avatar`, `frame` y `size`.

**Título**
- Se escribe con el estilo del catálogo: `plain`, `shine` (un brillo que lo recorre), `aurora` (un degradado que fluye) o `flare` (un resplandor solar).
- Con movimiento reducido, sin animación.

**«Personalizar»**
- Se abre desde tu perfil. Es un diálogo con una vista previa arriba («Así te verán») y pestañas Avatar, Marco, Título y Banner.
- Cada pestaña es una rejilla de piezas con su rareza en su color de rareza.
- Lo que no tienes sale bloqueado (gris, con candado), con el texto de cómo conseguirlo y, si es de la tienda, un enlace a «Estilo».
- «Guardar» manda solo lo que cambió.

**Banner**
- Una galaxia del jugador arriba en su perfil: dibujada una vez en un canvas, difuminada y oscurecida, y fundida con la página.
- Un acabado especial la recorre (holo, prismático, braille, corrupto o fisura). Una copia más suave tiñe toda la página detrás de los paneles, que conservan su fondo para que todo se lea.
- Nunca se usa `backdrop-filter` encima de capas que se mueven.

## 8 sexquatricies. Notas de versión

- **Una versión cada vez** (2026-11-14): la del enlace (`?version=`) o la más nueva, con «Versión anterior» y «Siguiente versión» debajo, cada una con su número pequeño.
- **Índice por categorías** a la izquierda, la más nueva arriba:
  - **2027, 2028…**, con sus meses dentro (v27.01…);
  - **BETA**, con las 1.x, al final.
- **Cada categoría** es un botón con su flecha, su nombre (el año y BETA en la letra de títulos), cuántas versiones tiene y un punto solar si trae alguna nueva. Se abre y se cierra (`aria-expanded`); de entrada solo está abierta la que lleva la versión que se ve.
- **La versión que se ve** lleva el borde de hielo (`aria-current="page"`). Las versiones se escriben «v1.24».
- **La beta, en una** (2026-12-05): las 69 notas de la beta se juntaron en una sola 1.0, con lo más reciente primero en cada tipo. Mientras sea la única, la portada de galaxysurvivor.es la pone a lo ancho (hasta 760 px) con sus cuatro primeros cambios; con tres o más, van tres en fila.

## 8 septquatricies. Tablón de noticias

- **Dónde:** el botón «Noticias» de la barra superior (con su cuenta de lo nuevo) abre el tablón, un diálogo de hasta 1180 px que nunca crece hacia los lados.
- **De arriba abajo:**
  - los **avisos** del equipo (el importante, marcado);
  - el **carrusel «Destacado»**: la imagen grande a la izquierda (16:9 en estrecho) y el título, el texto y el botón sólido a la derecha. Pasa solo cada 8 s, pero nunca con movimiento reducido ni mientras el ratón o el foco están encima. Tiene flechas y puntos (`aria-current`);
  - las **secciones** como columnas de un tablón: Comunidad, Eventos y torneos y Novedades, cada una con su color (lila, solar, terminal) y sus tarjetas una bajo otra. Son tres en ancho y una en móvil.
- **La tarjeta:** imagen 16:9, una etiqueta pequeña («v1.26», «Evento»), «Nueva», el título en la letra de títulos, el texto, unas líneas en su color y el botón con flecha.
  - El enlace la cubre entera: dentro del juego navega y cierra el tablón; una URL se abre en otra pestaña (`noopener`) y lo dice su nombre accesible.
  - Las clases de variante llevan prefijo (`news-card-hero`, `news-card-tile`), porque `.tile` y otras son globales.
- **Arte:** las imágenes de la galería (`apps/web/src/news/art/*.png`, 960×540) se dibujan con las piezas del juego: sus sondas y skins, la fauna, los Núcleos, las galaxias reales y los iconos, sobre fondo de espacio y sin texto. Se regeneran con `VITE_NEWS_ART=1` y la prueba `news-art.browser.test.ts`.
- **Admin › Tablón:**
  - cada sección con sus filas: flechas de orden a la izquierda, miniatura, título, estado («En el tablón», «Oculta», «Programada», «Terminada», «Ahora no tiene nada que contar») y adónde lleva, con las acciones a la derecha;
  - el editor con el formulario a la izquierda y la tarjeta tal como la verán a la derecha;
  - la imagen se elige en una rejilla de miniaturas o se sube arrastrando;
  - el enlace se elige entre tres opciones (ninguno, una pantalla de una lista cerrada o una página https).

## 8 octoquatricies. Editor de contenido

`/admin/configuracion/content`: las incursiones enteras (`content`) se editan sin tocar JSON, pensado para admins que no conocen el código (plan del editor de contenido, 2026-11-16).

- **Borradores en el servidor:** la portada lista los borradores abiertos, uno nuevo y el historial (cualquier versión vuelve como borrador). Un borrador se guarda solo campo a campo, se junta con lo publicado si otro admin publicó entretanto (por entrada, eligiendo qué lado se queda) y se prueba en una incursión de prueba antes de publicarlo.
- **Encima, «Crear…»:** una fila de botones pequeños, uno por tipo (enemigo, Núcleo, sector, arma, sonda, pasiva, reacción, anomalía, conjunto). Cada asistente va por pasos en pestañas con su recuento de problemas (etiqueta Nova): nombre y «Basado en…», una sección por paso con los textos al final, lo que necesita para formar parte del juego y una revisión con «Añadir al borrador» en Solar. Nunca publica.
- **Las zonas:** pestañas con icono (Arsenal, Sondas, Fauna, Núcleos, Sectores, Elementos, Reliquias, Eventos de incursión, Reglas de la incursión, Técnico); la elegida en Solar. Debajo, su frase y, si tiene varias listas, sus pastillas.
- **Lista y ficha:**
  - a la izquierda, de 240 a 300 px y fija al desplazar, la búsqueda sin tildes y las entradas con su dibujo (32 px, pixelado), su nombre y su identificador en monoespaciada; la elegida con una barra Solar, la que tiene problemas con una Nova, lo nuevo con la etiqueta «Nueva»;
  - a la derecha, la ficha: dibujo de 48 px, el nombre en la letra de títulos, «Duplicar» y «Quitar» (apagado en lo publicado, o en lo que se usa en otro sitio, que dice dónde);
  - los campos se agrupan por secciones con un rótulo en versalitas, y los técnicos van al final, bajo «Más ajustes» (cerrado salvo si tienen un problema);
  - por debajo de 900 px la lista sube encima de la ficha.
- **Controles propios:**
  - el dibujo se elige en una galería por grupos (Fauna, Núcleos, Sondas, Iconos, Otros, Todos) con búsqueda; el elegido se anima salvo con movimiento reducido;
  - los selectores de entradas y de tipos llevan su dibujo o su explicación debajo de cada opción; «Otro: necesita programación» se ve y no se elige;
  - las listas de ids se ordenan por nombre con flechas (las formas de un Núcleo);
  - la tabla de niveles de un arma: una fila por nivel, una columna por número con su minigráfico Solar, lo que el tipo no usa apagado y al final;
  - los gráficos sobre su editor: la vida de un Núcleo por fases (Terminal, Solar, Nova, UV), cuándo sale cada enemigo de un sector y sus oleadas, la parte de cada evento y la tabla de reacciones;
  - un texto vacío enseña en gris, en cursiva, el que se ve hoy en el juego.
- **El panel lateral:** Problemas, Avisos (con «He leído los avisos» para poder publicar), Qué cambia (con los nombres del editor), Probar en incursión, la simulación rápida del bot (lo publicado frente al borrador), dónde se notará y la publicación.
- **El JSON** sigue en su pestaña; mientras no es válido no se vuelve al editor, para no perder lo escrito. Si el editor no puede enseñar un borrador roto, lo dice y ofrece el JSON.

## 8 novoquatricies. La portada de galaxysurvivor.es

La portada pública (`apps/landing`, aprobada el 17/11/2026 como «Viaje de la sonda») usa estos mismos tokens, fuentes y labios. Tiene su propia hoja (`src/styles/landing.css`) y una prueba que vigila que los colores coincidan con los del juego.

- **La idea:** la sonda despega de la plataforma y baja por la página siguiendo una ruta de puntos que se ilumina a su paso. Cada parada es un sector con su luz (`data-biome`), y al final atraca en la estación.
- **La ruta** cruza el carril central de las paradas a dos columnas y se aparta a un lado en las centradas (`data-anchor`), nunca por encima del texto.
- **Los clips del juego** van en bucle y sin sonido. Se abren como un ping de radar, se descargan al llegar y se paran fuera de pantalla.
- **Sin JS** todo se ve, y con movimiento reducido nada se mueve.
- **A partir de 2400 px** todo es un 25 % más grande, como el juego.
- **En el móvil,** «Jugar gratis» abre el aviso «Se juega en ordenador», que deja compartir o copiar el enlace.

## 8 quinquagies. Torneos en el panel

`/admin/torneos` (plan «temporadas como fichas», parte 5). Consulta de ui-ux-pro-max: se aplicaron tres guías:
- **Progreso en los pasos:** el asistente enseña sus seis pasos con su número y un aviso Nova en el que tiene problemas;
- **Confirmar lo que no se deshace:** cancelar, desprogramar, publicar, decidir, descalificar y marcar pagado abren un diálogo que dice qué pasará, con motivo y contraseña;
- **Tablas que hacen scroll por dentro:** la clasificación y las comprobaciones nunca empujan la página.

**La lista:**
- **Arriba,** «Premios en metálico pendientes» con un filo Solar mientras quede algo por pagar; los pagados, detrás de «Ver los pagados».
- **Grupos por estado,** primero lo que pide un admin: En curso, En revisión, Programados, Borradores, Terminados y Cancelados.
- **Una tarjeta por fila,** con el banner en miniatura (8:3), la etiqueta de su estado (Hielo programado, Terminal en curso, Solar en revisión, UV terminado, Nova cancelado) y sus datos en cuatro columnas que pasan a dos por debajo de 1400 px. Sus avisos, en Solar.

**El asistente:**
- **Controles del juego:** DateField con hora, el número del panel, Select, Switch y Segmented. Nunca los del sistema.
- **Cómo se gana:** una tarjeta por medida con su icono, qué cuenta y un ejemplo en Terminal. La elegida lleva el filo Solar.
- **Fechas:** la temporada en la que cae y una barra con el torneo dentro de ella, Solar a Terminal, o Nova si se sale.
- **Premios:** cada tramo es una tarjeta con su puesto como medalla (oro, plata y bronce para los tres primeros), sus regalos en píldoras y su dinero en Solar. Los regalos se eligen con el selector del buzón, solo con los que no caducan.
- **Skins a elegir** (plan «Torneo Navideño», C2): cada tramo tiene un interruptor en UV que abre el pack, cuántas recibe (con todas no se elige) y la moneda y la cantidad por cada una que falte (con 0, nada). La revisión, la lista y el panel de revisión lo dicen con la frase de los jugadores.
- **Revisión:** los datos de un vistazo y «Así lo verá el jugador»: la tarjeta con su banner (o un cielo estrellado), su cuenta atrás y el premio del 1.º, y al lado la tabla de premios y las reglas.

**El panel de revisión:** cabecera con el banner, cuatro fichas (inscritos, por comprobar, por decidir y dinero por pagar), la clasificación con los tres primeros en sus colores, «Decidir en bloque» por motivo y por jugador, y «Publicar ya» a la derecha, o arriba del todo por debajo de 1500 px.

## 8 quinquagies bis. Torneos del jugador

Plan «temporadas como fichas», parte 5 (22/11/2026). Las pantallas siguen la clasificación y la temporada: el mismo podio, las mismas tablas y la barra de recursos de Misiones. Consulta de ui-ux-pro-max: confirmación antes de lo que no se deshace, estado activo visible y enlaces profundos.

- **Color por estado** (`--k`): en curso Terminal, con un punto que late; próximo Hielo; en revisión Solar; terminado UV; cancelado Nova. Estar dentro es un anillo Solar en la tarjeta.
- **`/torneos`:**
  - las pestañas En curso, Próximos y Terminados van en la dirección (`?pestana=`), con cuántos hay. Sin pestaña, abre la primera que tiene alguno;
  - las tarjetas, tres por fila desde 1280 (360 px como mínimo), igual de altas en su fila, con su pie abajo;
  - arriba de cada una, el banner (8:3, recortado al centro) o, sin él, un dibujo del color de su estado con la trama braille y un gran trofeo inclinado. Encima, el estado y «Exclusivo»;
  - debajo, el título (enlace a su página), el resumen en dos líneas, la cuenta atrás, la medida, los inscritos y los tres primeros tramos de premios con sus regalos dibujados en pequeño (el primero en oro). El dinero es una ficha verde «50 €»;
  - tu estado («Estás dentro», tu puesto y tu puntuación) y la acción: «Inscribirme» en Solar, con la entrada en una ficha; «Salir»; o por qué no puedes, con un candado.
- **Inscribirse y salir** se explican antes en un diálogo, punto por punto y cada uno con su icono: la entrada (que no se devuelve), con quién es exclusivo, desde cuándo cuentan las partidas y que salir borra la puntuación. El foco empieza en «Cancelar» o «Quedarme». Si no te llega para la entrada, lo dice y no deja pagar.
- **La página de un torneo:**
  - el banner es el héroe, con un velo oscuro a la izquierda: el estado, el título en grande, el resumen, la medida, los inscritos, la entrada, tu estado y la acción;
  - debajo, el panel del momento: la cuenta atrás grande al empezar o al acabar, la revisión explicada en sencillo, el resultado final con tu premio y «Recoger» (que late en Solar), o la cancelación con su devolución;
  - la clasificación con el podio grande de la clasificación general, la tabla desde el cuarto (un trofeo en los puestos con premio; «Sin premio» en las cuentas que no pueden ganar) y tu fila fijada debajo si no está entre los primeros;
  - tus partidas que cuentan, con las cifras a la derecha y, en las medidas de mejor marca, la mejor en oro;
  - a la derecha, los premios por puesto con sus regalos dibujados (el tuyo con el anillo Hielo) y la imagen de premios, y «Cómo se gana» en frases sencillas con su icono, más las reglas del organizador.
- **Recoger** suena, vuela a la barra de recursos y se celebra con `Celebration`, como los premios de cierre de la temporada.
- **Skins a elegir** (plan «Torneo Navideño», C2; clases `tch-`). Un premio puede dar skins de un pack a elegir al recoger. Consulta de ui-ux-pro-max: foco visible en cada opción, ningún estado solo por color y un único aviso del contador que dice la frase entera.
  - **En los premios,** una tira de sus primeras skins moviéndose, con su frase («Pack Navidad completo», «Elige 3 skins del Pack Navidad») y lo que vale cada una que falte. En las tarjetas y en el inicio, la primera skin en una ficha UV con «×3».
  - **En mi premio,** cuántas me quedan por tener o, si se dan solas, cuáles ya tengo y lo que recibo a cambio. El botón dice «Elegir y recoger» cuando abre la ventana; si quedan justo las que tocan, «Recoger» las da sin preguntar.
  - **La ventana** (`Dialog`, a 1,25 desde 2400 px como la página): una rejilla de cuatro botones `aria-pressed` con la skin a 96 px sobre un halo UV y su nombre. Elegida, anillo Solar y una marca en la esquina; las que ya tienes, apagadas y en gris con «Ya la tienes» en Terminal, y las desactivadas con «Ya no está». Todas siguen en el orden de Tab (`aria-disabled`) y el foco empieza en la primera que se puede elegir.
  - **Abajo,** el contador con sus puntos («2 de 3», en Solar al completarse; «Has elegido 2 de 3» para lectores) y «Recoger con estas», que espera a tener justo las que tocan. Con una sola, otra pulsación la cambia; con varias, al llenarse las demás esperan («Quita una para elegir otra»).
  - **Si al recoger una ya es tuya** (la compraste entretanto), la página se vuelve a leer, la ventana sigue abierta con ella apagada y el aviso dentro.
  - **Movimiento reducido:** las skins quietas, sin entrada en cascada ni rebotes.
- **En el inicio, su propio panel** (el propietario, 22/11/2026) bajo el de la temporada, en la columna de la derecha: los dos juntos ocupan el alto del menú. Enseña el torneo que más te importa ahora (premios por recoger, el que juegas, uno con inscripción abierta, el tuyo en revisión, el tuyo por empezar, cualquier otro vivo o el último terminado) sobre su banner, oscurecido abajo para las letras:
  - arriba, la píldora Solar «Torneos» con el trofeo (y el punto Nova si hay inscripción abierta), cuántos hay en curso o próximos y «Ver todos»;
  - abajo, el estado y la cuenta atrás, el título en grande (todo el panel lleva a su página), tu puesto con tu puntuación en Solar o por qué está ahí, y la acción en una píldora Solar («Ver torneo», «Inscríbete», «Recoger premios», «Ver resultados»). Con premios esperando, el marco respira en oro;
  - es un contenedor de tamaño: en pantallas bajas queda en una línea (la píldora, el título con tu puesto y la flecha de «Ver todos»), con más alto suma el estado y la cuenta atrás, y con más aún el primer premio. Hasta 900 px de alto el panel de la temporada se aprieta un poco (sin los niveles del podio) para que quepa sin que el inicio haga scroll.
- **Otros accesos, sin banners:** «Torneos» en el raíl del lobby (en ámbar), con el mismo punto Nova. En la clasificación, un bloque «Torneos en curso» bajo la temporada, con tu puesto en cada uno.
- **Al terminar una partida,** una línea por torneo con lo que sumó y tu puesto, con la flecha Terminal de los puestos que subes.
- **A partir de 2400 px** todo es un 25 % más grande, como el inicio.

## 8 quinquagies ter. Encuestas y avisos

Lo que ve el jugador de las campañas que publica un admin (plan del 22/11/2026, parte A; maquetas del propietario en `wireframes_popups`). El código vive en `apps/web/src/popups/` y las clases llevan el prefijo `pop-`. Consulta de ui-ux-pro-max: se aplicaron estas guías:
- **Teclado completo y foco visible:** cada grupo de respuestas es un `radiogroup` de WAI-ARIA (una parada de Tab; flechas, Inicio y Fin eligen, `ui/useRadioKeys.ts`), las casillas son `checkbox` y el foco empieza en la respuesta y la sigue al cambiar de pregunta.
- **Etiqueta visible, nunca solo el marcador:** el texto se nombra por su pregunta y dice cuánto llevas («120 de 500»).
- **El estado final no depende de la animación:** elegir cambia el estado al momento; el salto del elegido es decoración.

**Cuándo sale:**
- solo en la pantalla de título (`PopupHost` en `hub/TitleScreen.tsx`), nunca en una partida ni en el lobby;
- una vez por apertura del juego (`sessionStorage`, `galaxy.popup.session`);
- y solo cuando nada más pide al jugador: ni el tutorial guiado, ni el aviso de señales sobrantes, ni otro diálogo abierto (`ui/dialogs.ts`, el mismo que usa el tutorial), y después de la entrada del inicio (al momento con movimiento reducido).
- Al abrirse avisa al servidor (`shown`), que es quien lleva las tres veces y la de cada día.

**Cómo se ve:**
- **Encuesta** (maquetas 1 y 2): sin panel, sobre el velo con una luz UV en el centro. El nombre de la campaña en una etiqueta Solar pequeña con su marca braille, la pregunta como protagonista en Bungee con el contorno del logo y, si la tiene, la ficha de su tema. Debajo la escala, y «Más tarde» y «Enviar», este en Bungee.
- **La escala:** botones redondos con su labio, de 72 px (hasta 86 en pantallas grandes) del 1 al 5 y de 60 px del 0 al 10, que caben en 1280 px. El elegido es Solar, un 10 % más grande y con brillo. Las palabras de los extremos van debajo del primero y del último, y los lectores de pantalla las oyen como «1 es Poco probable y 5 es Muy probable».
- **El tema** (un enemigo, un Núcleo, una sonda o un sector): su dibujo de la arena en una ventana de 96 px, vivo y quieto con movimiento reducido, con una etiqueta de su tipo en su color (Nova, UV, Hielo, Terminal) y su nombre.
- **Valoración** (maqueta de reseña): un panel con el título en Bungee y la explicación. Las estrellas y el texto van en la misma pantalla. Son cinco estrellas gordas de 76 px con su labio, doradas hasta la elegida o hasta la que está bajo el puntero, y la elegida da un saltito. El texto es una caja hundida con su contador, y «Opcional» cuando lo es.
- **Formulario:** el mismo panel, una pregunta por pantalla, con su progreso (una píldora por pregunta: las hechas Terminal, la de ahora Solar, y «2 de 3»), «Anterior» y «Siguiente», que espera a que esté contestada.
- **Las opciones** son tarjetas con labio, en dos columnas desde cuatro, o en una fila hasta tres. Las elegidas llevan el filo Solar, un degradado cálido y su marca (punto o visto). La múltiple dice «Puedes elegir varias».
- **Premio:** en la última pantalla, «Al enviarla recibes» con los regalos dibujados (`GiftArt`) y sus palabras, en una franja con brillo Solar. Al enviar suena y se abre la revelación del buzón (`GiftReveal`). Sin premio, las gracias salen en la misma caja: una insignia Terminal con su visto, «Gracias por contestar» en Bungee y «Cerrar».
- **Promoción** (maqueta 3): la imagen arriba (16:9, como mucho el 40 % del alto), el título en Bungee Solar y el texto, que se desvanece si no cabe en cuatro líneas. En la esquina, el botón redondo Solar de 72 px, montado sobre el borde, y la cruz para cerrar sobre la imagen.
  - Con enlace, el botón lleva a una pantalla del juego o a una web en otra pestaña (y lo dice su nombre). Sus palabras salen a su lado al pasar el ratón o con el foco.
  - Sin enlace, enseña el texto entero, o cierra si ya se ve todo.
  - Al cerrarla, por el botón o sin él, cuenta como vista y no vuelve. El velo, Escape y la cruz la cierran.
- **Más tarde:** Escape equivale a «Más tarde» en las preguntas. El velo no cierra una encuesta, para no perderla con un clic suelto.

**Tamaños y movimiento:**
- El velo es un contenedor (`container: pop`), así que la letra y los huecos siguen a la pantalla. La vista previa del panel dibuja lo mismo dentro de `.pop-scene` (`CampaignPopup` con `inline`).
- Desde 2560 px todo es un 25 % más grande (`zoom`, como el inicio). Lo que se mide en `vh` lleva `--unzoom` para seguir siendo la misma parte de la pantalla.
- Nunca crece de lado de 1280×720 a 2560×1440, y si no cabe, hace scroll por dentro.
- **Entrada:** la caja sube con rebote, y el cambio de pregunta se desliza desde el lado al que vas. Con movimiento reducido, nada se mueve.

**En el panel** (`/admin/encuestas`, `apps/web/src/admin/popups/`, clases con el prefijo `apop-`). Sigue a Torneos (§8 quinquagies) y se aplicaron las mismas guías de ui-ux-pro-max, más dos: los errores junto a su campo además de en la lista de «Qué falta», y ningún dato solo por color.
- **El color de cada tipo** (`--k`): Encuesta Sky (sus letras, aclaradas para leerse sobre el panel), Valoración Solar, Formulario Terminal y Promoción UV. Va en su etiqueta con icono, en el filo izquierdo de la tarjeta y en su miniatura.
- **La lista:** En curso, Programadas, Borradores y Terminadas. Cada tarjeta lleva su imagen en 16:9 (o el icono del tipo sobre su color), el tipo y el estado, las fechas en hora de Madrid con su cuenta atrás, el público con sus condiciones y su prioridad, «N respuestas de M vistas» («Ver más» en las promociones) y el premio en píldoras. Borrar, volver a borrador y terminar abren el diálogo del panel con motivo (y contraseña, salvo al borrar un borrador).
- **El asistente:** los pasos de Torneos, con su número o el aviso Nova y cuántos problemas tiene; una promoción no tiene Preguntas ni Premio. Los tipos son tarjetas en su color (un `radiogroup`) y debajo, las plantillas. Cada pregunta de un formulario es una tarjeta con su tipo en un `Segmented`, subir, bajar y quitar, y el tema de una escala se elige en dos `Select` con el dibujo de cada uno.
- **«Así lo verá el jugador»:** el `CampaignPopup` real, sin enviar nada, en un escenario que es una pantalla entera de 1280, 1920 o 2560 px con su velo. Se maqueta a ese tamaño y se escala al ancho del asistente (o se centra a tamaño real si cabe). Sus alturas en `vh` pasan a la del escenario (`cqh`) y desde 2560 px va un 25 % más grande, como en el juego. En la revisión ocupa todo el ancho bajo los pasos.
- **Resultados:** las cifras de Estadísticas (§8 unvicies) y una tarjeta por pregunta. Las barras son de un solo azul, con su número y su porcentaje al lado y una tabla para lectores de pantalla. A la derecha, la media y, en las escalas de 0 a 10, el NPS con su barra de tres tramos (detractores ámbar, pasivos gris, promotores azul), cada uno con su nombre, su cuenta y su porcentaje. Los textos van en tarjetas con el nombre enlazado a su ficha y «Cargar más» de 50 en 50.

## 8 quinquagies quater. PERKINS y el tutorial

La IA de la estación tiene cara y voz (tutorial v2, 2026-12-04, sobre la demo que aprobó el propietario). Habla igual en el tour, en los consejos, en el briefing de la primera incursión y en la radio. Código en `apps/web/src/perkins/`, clases con el prefijo `pk-`.

- **Retrato:** una tira de 8 fotogramas de 32×32 pintada en Aseprite (`art/perkins/paint-perkins.lua`, que escribe `perkins/portrait.png`): marco de acero, pantalla Terminal con líneas de barrido, dos ojos y una antena con la punta Nova.
  - Fotogramas: 0 en reposo, 1 parpadeo, 2–4 hablando (la boca es un ecualizador), 5 pensando, 6 contento, 7 en reposo con la antena apagada.
  - Siempre a escala entera: 64 px en la tarjeta (2×), 96 px en la celebración (3×) y 64 px en el canal de la incursión (2×). Un solo bucle mueve todos los retratos; con movimiento reducido cada ánimo es un fotograma quieto.
- **La tarjeta** (`PerkinsCard`): retrato en su losa redondeada con un halo Terminal, «PERKINS» en Terminal, **el nombre del capítulo** en una píldora a la derecha (nunca un contador de pasos), el texto, una pista y los botones.
  - Tamaños: normal (410 px), compacta (350 px, para la acoplada en una esquina) y ancha (900 px, para diagramas).
  - Botones: el secundario es un enlace discreto en Tinta suave («Saltar tutorial», «Ahora no»); el principal, Solar con el icono `next`.
  - Entra subiendo 14 px con rebote.
- **El texto se escribe solo:** una letra cada 17 ms, un respiro tras una coma o un punto, y cada ficha de recurso entra entera con un pequeño salto. Un cursor Terminal parpadea al final. Una pulsación en el texto o en el botón principal lo termina; la siguiente pulsación avanza. La tarjeta guarda desde el principio el tamaño del texto entero, así que nunca crece mientras escribe. El lector de pantalla oye el texto completo una vez. Con movimiento reducido sale entero.
- **Texto enriquecido** (`perkins/rich.ts`, dibujado como elementos React, nunca HTML):
  - `{res:components}` o `{res:components:30}` es una **ficha de recurso**: su icono en su color, el nombre en una mezcla de su color con blanco, sobre un fondo de su color al 18 % con un borde al 45 %.
  - `[[Reparar]]` es una **palabra clave**: una acción o un botón, en hielo. `[[Refinería|solar]]` es un lugar o una sala, en Solar. También hay `nova`, `terminal`, `uv` y `sky`.
  - Las cantidades que cambia el admin llegan como argumento y nunca se escriben en el texto.
- **El foco del tour:** un velo del 73 % con un hueco redondeado alrededor de lo que importa, un anillo Solar que late y un puntero que va y viene. La tarjeta se pone debajo, encima, a la derecha o a la izquierda, en el primer lado donde cabe entera según su tamaño medido; si no cabe en ninguno, va a la esquina inferior derecha.
- **Sonidos** (`perkins/perkins-sfx.ts`, sintetizados, con un poco de eco): un pitido suave al aparecer, un tic muy flojo cada tres letras, un pop por ficha, un acorde breve para «Siguiente», otro de cuatro notas al terminar un capítulo y una escala completa al acabar el tutorial. La radio suena a radio. Su voz sigue el interruptor de sonidos de la interfaz en Ajustes; todo sigue el volumen de efectos y el silencio general.
- **El capítulo de la estación** (`tour/steps.ts`, GDD §12.2):
  - **El ciclo:** en la tarjeta ancha, Incursión, Material, Refinería (su sala en pixel art, animada) y Componentes, unidos por enlaces por los que corre lo que llevan en su color, y a la derecha sus tres usos. Cada pieza se enciende por turno con un pop (`perkins/StationDiagrams.tsx`).
  - **Material frente a componentes:** dos columnas en su color, con su icono, de dónde salen y para qué sirven.
  - **Dentro de un panel** la tarjeta va a la esquina y lo que hay que pulsar (Cargar, Recoger, Reparar) lleva un anillo Solar que late (`.pk-glow`). Si el jugador cierra el panel a medias, al medio segundo la tarjeta señala la sala para abrirlo otra vez.
  - **El acelerón de PERKINS:** con su cara pensativa, deja leer su tarjeta, y la cola de la refinería se vacía en 1,8 s con un avance rápido junto a la barra y su sonido. Después suenan las notas de recoger. Con movimiento reducido no hay animación, solo la pausa para leer.
  - Lo que el jugador ya tiene decide los pasos: sin nada que cargar no hay carga, sin acelerón la refinería «trabaja sola», con la antena reparada se salta su reparación. Quien repite el capítulo (veteranos) no oye lo del regalo y acaba con la píldora de capítulo, sin celebración.
- **Capítulo terminado:** la píldora Terminal de arriba, «La estación: hecho», con su ráfaga de estrellas. **Tutorial completado:** un diálogo con PERKINS contento a 3×, el título en Bungee Terminal, una línea, «Buen viaje» y confeti que cae detrás (sin confeti con movimiento reducido).

**El paso exacto** (entrega E): cada paso al que llega el jugador se guarda en el servidor (`PUT /tutorial {action:'step'}`, una vez por paso; su respuesta nunca pisa la vista, por si llega después de un avance). Al recargar, el tour sigue en ese paso o, si en su partida ya no toca (las tiradas de bienvenida hechas, nada que cargar), en el primero que le sigue. Los pasos acoplados de la estación señalan su sala si el panel está cerrado, así que también se retoman bien.

**Los consejos** (entrega F): fuera del tutorial, la primera visita a seis pantallas trae la tarjeta de PERKINS con la etiqueta «Consejo», el foco sobre lo que importa ahí y «Entendido» (o «Siguiente» si son dos). Escape también la cierra. No lleva «Saltar tutorial».
- **El registro** es `tour/tips.ts`: Taller (`workshop-upgrade`), Colisionador en `/coleccion` (`collider-actions`, dos tarjetas: fusionar y desintegrar, y la automática), Laboratorio (`lab-hud`), Comunicaciones en `/mercado` (`market-tabs`), Planetario (`planetarium-dome`) y Temporada (`season-score`). Los ids son los de `TUTORIAL_TIPS`, y el servidor guarda los vistos, así que no se repiten en otro dispositivo.
- **Cuándo sale:** nunca durante el tutorial, y solo con su marca dibujada y sin otra ventana abierta durante un momento. Por eso una pantalla que aún carga, o una temporada cerrada, lo dejan para luego.
- **Los textos** no escriben cifras ni nombres que cambia el admin (cuántas galaxias se fusionan, el nombre de la moneda de temporada). Una prueba lo comprueba.
- **Ajustes › Ayuda › Consejos de PERKINS** («Volver a ver los consejos») los vacía; «Repetir el tutorial» también.

**La oferta a los veteranos** (entrega G): quien terminó o saltó el tutorial antes de la estación nueva (`stationOffer` del servidor, que marcó la migración) ve una vez, en el centro del inicio, la tarjeta «Novedad»: «He rehecho la explicación de la estación…». Lleva dos botones:
- **«Ver»** juega solo ese capítulo (`{action:'replay', chapter:'station'}`) y lleva a la estación;
- **«Ahora no»** (o Escape) no vuelve a preguntar (`{action:'offer'}`).

Espera a que el inicio tenga dibujado su «Jugar» y a que no haya otra ventana abierta, y va antes que cualquier consejo. Vive en `tour/TipHost.tsx`, con los consejos.

## 8 quinquagies quinquies. La banda sonora original (OST)

Lote 1.1, PR13: el juego queda listo para la OST que compone un compositor, con la guía que aprobó el propietario (`docs/ost/guia-compositor.html`, en PDF con `node scripts/ost-guide-pdf.mjs`). Hasta que lleguen las pistas, nada cambia: suena la música generada.

- **El estilo «OST»** sale en Ajustes › Sonido › Estilo de música solo cuando está el mínimo: una pieza de menú, un sector con sus 4 capas, un Núcleo con sus 2 y los dos resultados. Elegido y sin el mínimo (porque se quitó un archivo), suena Ambiente espacial.
- **Cada pantalla dice su contexto** con `useMusicScene` en su raíz: menú, tienda (también el mercado y el trueque, que comparten pieza), estación (y el laboratorio), escáner, sala de incursión (con su sector, para tener sus capas listas al lanzar), resultados (extracción o caída) y la incursión (sector, intensidad, Núcleo con su fase y su caída). Manda la pantalla de dentro; al salir queda la de fuera, y al final el menú. Los estilos generados tocan la música del menú en todas las nuevas, igual que antes.
- **Cómo suena** (`audio/music/ost.ts`):
  - los bucles se decodifican y se repiten al sample; el menú va en streaming (`HTMLAudioElement`), una pieza tras otra;
  - las capas de un sector siguen la intensidad: el cambio espera a la siguiente línea de compás y entra con un fundido de igual potencia de algo más de un segundo, en el mismo punto del bucle;
  - un cambio de contexto espera también a la línea de compás (1,5 s como mucho) y funde una pieza en la otra; se asienta 400 ms antes, así que pasar por una pantalla de paso no cambia nada;
  - los remates bajan la base 8 dB mientras suenan, y con la OST no suena ningún remate sintetizado; la caída de un Núcleo toca «Núcleo cayendo», que se corta con «Núcleo derrotado» cuando estalla;
  - lo que falta se cubre así: una pantalla sin su pieza toca el menú; un Núcleo sin su tema, otro tema o el sector a máxima intensidad; un sector sin las suyas, otro sector. Solo si no hay nada de la OST suena la música generada;
  - lo decodificado se guarda hasta unos 240 MB (lo más viejo sale primero; los remates no salen nunca) y lo que probablemente viene después se prepara antes: en la sala, las capas del sector; en la incursión, el tema del Núcleo y los remates.
- **El revelado del escáner** usa sus capas de la OST (base, rara, épica, legendaria y la mítica, opcional) cuando es el estilo; si no, sus archivos o los sintetizados de siempre.
- **El Ensayo** (`/admin/musica`) tiene dos pestañas, «Música generada» y «OST» (`?pestana=ost`), siempre visible:
  - arriba, cuántos de los 51 archivos están listos (los dos formatos y su entrada en `pistas.json`), si Ajustes ya ofrece el estilo o qué le falta, los problemas de `pistas.json` y los archivos con un nombre que no es de la guía (en Solar, con su icono);
  - el **reproductor**: la pieza, la intensidad (sectores), la fase (Núcleos) o la rareza (revelado), una capa sola, Reproducir, «Saltar al empalme» (5 s antes del punto de bucle), los remates y la caída entera de 5, 7 o 9 s;
  - el **nivel de salida** (`role="meter"`, se lee en voz cuatro veces por segundo): la media en verde Terminal que pasa a Solar y Nova al acercarse a 0, el pico en una raya de Tinta y el objetivo de la guía, −16, en Hielo sobre la escala;
  - la **lista de archivos** por carpeta, cada uno con su icono y su palabra (Listo, Falta, «Falta el .m4a», «Sin entrada en pistas.json»), nunca solo el color. En pantallas anchas, el reproductor a la izquierda, fijo al desplazar, y la lista en columnas a la derecha.

## 9. Copy

- Tú, frases cortas, verbos claros. Botones que dicen lo que pasa («Entrar», «Crear cuenta», «Verificar código»).
- Títulos cortos y directos, **sin símbolos especiales** (·, :, —, →, //) y **sin punto final**. Los títulos importantes se le preguntan al usuario.
- Errores: qué ha pasado y qué hacer, sin disculpas ni vaguedades («Usuario o contraseña incorrectos», «Demasiados intentos. Prueba otra vez en unos minutos»).
- Cada código de error de la API tiene su texto en `apps/web/src/copy/es.ts`.

**Títulos elegidos por el usuario (2026-11-06):**

| Pantalla | Título |
|---|---|
| Entrar | Vuelve a tu estación |
| Crear cuenta | Únete al ECN |
| Verificar (TOTP de admins) | Confirma que eres tú |
| Recuperar contraseña | Recupera tu cuenta |

Referencia de las pantallas de acceso: la demo `.superpowers/brainstorm/1011-1793971787/content/acceso-v1.html`.

## 10. No

- Degradados morados por defecto, glassmorphism sin motivo, tarjetas idénticas con la misma sombra gris, Inter con azul.
- Hex sueltos en componentes; texto por debajo de 4,5:1; quitar el foco.
- Animar todo: un momento por pantalla y respuesta a acciones.
- Mayúsculas forzadas en etiquetas, etiquetas encima de cada título, flechas «→» en botones.
