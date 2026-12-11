# Guía y Códice limpios

**Fecha:** 2026-12-10.

**Plan:** «happy-crunching-toast». Lo aprobó el propietario con estas decisiones:
- **Contenido:** «Recortar y esconder».
- **Proceso:** «Demo primero».
- **Códice:** «Pasada ligera». Al final se descartó: el propietario prefirió el Códice de PRE (ver «Resultado»).
- **Números:** «Número limpio».

## Por qué

El propietario ve la Guía y el Códice como «AI slop»: «demasiado contenido/mucho texto concentrado en un espacio muy reducido». Quiere que se lean mejor para el jugador medio, más claros y profesionales, sin perder la identidad del juego:
- el pixel art;
- Bungee y Fredoka;
- los paneles con labio;
- el Solar.

El problema es la densidad y el exceso de señales, no el estilo.

**Medido en develop** (3fb7ea82, contenido por defecto). Las 14 páginas de capítulo suman:
- **4.521 palabras**;
- **278 números enmarcados** con luz que late;
- **58 palabras coloreadas**.

Botín y pago tiene 396 palabras y 30 números. Sectores tiene 493 palabras y 38 números. Reliquias tiene 653 palabras.

## Auditoría

Se pasaron dos skills: **unslop-ui**, que audita el texto, las etiquetas y los adornos (reglas U), y **no-ai-slop**, que audita los patrones visuales (reglas P). La lista de lo que se conserva es la identidad del juego: Bungee en títulos, labio, Solar, pixel art, tokens, PERKINS, las marcas de estado real (leído, nuevo, tuya, bloqueado) y los datos en directo.

| Dónde | Qué hay | Regla | Decisión |
|---|---|---|---|
| Guía, capítulo | Marco discontinuo con luz verde que late en cada número (hasta 4 por frase) | U10, P17, U14 | **Quitar** el marco y la luz. El número va en negrita. Una línea al pie dice que salen del juego |
| Guía, capítulo | Leyenda «En directo» bajo «Lo esencial» | U5 (nota de diseño) | **Quitar**, y una sola línea discreta al pie |
| Guía, capítulo | «Capítulo 6» y «Novedad 1.2» encima del título | U1, U9 | **Quitar**: la posición la da el índice y la novedad, la portada |
| Guía, capítulo | Migas con «Capítulo 6 de 14» y flechas, más el pie con anterior y siguiente, el índice y el teclado | P11 (sobrecarga), repetición | **Quitar** la posición y las flechas de arriba. Quedan el índice y un solo pie |
| Guía, capítulo | Todos los títulos de sección en Bungee mayúsculas | taste T2, DESIGN_SYSTEM §3 | **Cambiar** a Fredoka 600 en minúsculas normales. Bungee solo en el título del capítulo |
| Guía, capítulo | «Lo esencial» como 3 tarjetas numeradas | U2 (el orden no importa), P2 (todo en caja) | **Cambiar** a 3 líneas sueltas, sin números ni cajas |
| Guía, capítulo | Palabras coloreadas y fichas de recurso dentro de las frases (12 en Primeros pasos) | P3, P5 (un color, un significado) | **Reducir**: color solo la primera vez, como mucho 4 por página. Las fichas, solo en tablas |
| Guía, capítulo | 6 a 9 secciones abiertas en dos columnas | P11 | **Esconder**: 1 o 2 abiertas, el resto plegado en «Detalles» |
| Guía, capítulo | Tabla «Tus recursos» con «Para» y «Sale de» encima de cada celda | U7 (etiqueta repetida) | **Plegada**, con la cabecera una sola vez |
| Guía, capítulo | Notas al pie de cada sección («Así una incursión eterna no paga más…») | U4, U5 | **Quitar** las que explican lo obvio y dejar las que dan un dato |
| Guía, capítulo | Botón «Ver la novedad» en la cabecera | U9 | **Quitar**: la novedad está en la portada |
| Guía, índice | Un círculo verde de leído en los 14 capítulos | P5 (señal que no cambia lo que haces) | **Cambiar** a un punto Solar solo en los no leídos. El total sigue arriba |
| Guía, índice | Punto rojo de novedad | P5 (dos colores para dos marcas) | **Quitar**: un único punto, «sin leer» |
| Guía, portada | 14 tarjetas iguales con «Capítulo N» | U1, U2, P2 | **Cambiar** a 3 grupos con nombre y tarjetas horizontales sin «Capítulo N» |
| Guía, portada | «Lo nuevo en la 1.2» con 3 tarjetas con números en marco | P11 | **Cambiar** a una tira «Lo nuevo» con enlaces |
| Guía, pausa | La etiqueta «Guía», los números 1 a 14 y la frase en Bungee mayúsculas | U1, U2, §3 | **Quitar** la etiqueta y los números. La frase, en Fredoka |
| Guía, pausa | «Más en este capítulo» en mayúsculas | U1 | Pasa a ser «Detalles», como en la página |
| Códice, portada | Una cuadrícula «Tu Códice» con 9 anillos, que repite el índice de la izquierda con los mismos números | repetición, P2, U23 | **Quitar** la cuadrícula: el índice ya es eso |
| Códice, portada | «Temporada 1» encima del título | U1 | **Fundir** en una línea bajo el título |
| Códice, portada | «Lo próximo» con 6 filas | P11 | Se quedan **3** |
| Códice, portada | «Fragmentos», «Núcleos» encima de cada fila | U1 | **Quitar** el rótulo. Lo dice el dibujo y la frase |
| Códice, ficha | Contador «3 de 18», etiquetas y fichas de datos iguales | U2, U9, U23 | **Quitar** el contador y las etiquetas. La ficha técnica pasa a lista con los números a la derecha |
| Las dos | Títulos con labio, Solar y pixel art | Se conserva | **Se queda**: es la identidad |

## Reglas nuevas, que irán a DESIGN_SYSTEM

1. **Tipografía.**
   - Bungee solo en el título de la página o del capítulo. Los títulos de sección, en Fredoka 600 de 20 a 22 px, en minúsculas normales.
   - El texto, en Fredoka 400 de 17 a 18 px, con interlínea de 1,55 y un máximo de 68 caracteres por línea.
2. **Números.** En negrita, en el color del texto, sin marco ni luz. Como mucho 2 por frase. Si hay más, van a una tabla dentro de «Detalles». Al pie, una línea: «Los números salen del juego y se actualizan solos».
3. **Marcas.**
   - Color solo en la primera mención y como mucho 4 por página.
   - Sin «Capítulo N» y sin «Novedad» en secciones.
   - Un punto Solar significa «sin leer». No hay otro punto.
4. **Un capítulo**, de arriba abajo:
   1. «Volver», el título y una frase, con el dibujo al lado (una banda más baja);
   2. «Lo esencial», en 3 líneas;
   3. 1 o 2 secciones abiertas;
   4. «Detalles», con el resto plegado;
   5. PERKINS, en una línea;
   6. el Códice, en una línea de enlaces;
   7. la nota de los números;
   8. el pie con anterior y siguiente.

   Va en una sola columna de lectura, de 760 px como máximo, con el dibujo o el ejemplo al lado si cabe.
5. **Cajas** solo para lo que se abre (capítulos, fichas, pliegues). Lo demás se agrupa con espacio.

## Pantallas

### Portada de la Guía
- **Barra:** «Volver al inicio», GUÍA, el total leído y la búsqueda (igual que hoy).
- **Arriba, solo para quien no ha leído los tres primeros:** PERKINS con una frase y los 3 capítulos para empezar.
- **Capítulos en 3 grupos**, cada uno con título Fredoka:
  - **Jugar:** Primeros pasos, La incursión, Mejoras, Capas y Núcleos, Sectores y dificultad.
  - **Progresar:** Botín y pago, Escáner, Reliquias y conjuntos, Estación y laboratorio, Sondas, Tu cuenta.
  - **Con otros:** En grupo; Temporada, eventos y torneos; Social.

  Cada tarjeta lleva el dibujo pequeño, el título y la frase gancho. Un punto Solar si no se ha leído.
- **«Lo nuevo»:** una tira con 3 enlaces (Incursiones largas, Tu nivel de cuenta, Todo al máximo).

### Botín y pago (Ahora)
- **Título:** Botín y pago.
- **Frase:** «Lo que recoges se cobra al terminar».
- **Lo esencial:**
  - «Cuanto más hondo llegas, más vale»;
  - «Si extraes, te lo llevas todo. Si caes, te quedas con **25 %**»;
  - «En incursiones muy largas, los enemigos sueltan menos monedas».
- **Abiertas:** «Extraer o caer», con las dos tarjetas de dibujo, y «Un ejemplo», el recibo con «Extraes» o «Caes», al lado.
- **Detalles (plegado):** Tus recursos, Cuanto más hondo, Incursiones largas, Lo que paga cada sector, El rendimiento del día.
- **PERKINS:** «¿Vas justo de vida? Extrae».
- **Códice:** Caza de recompensas, Pecio, Forja Rota.

### La Guía en la pausa
- **Cabecera:** el título del capítulo, «En pausa» y cerrar.
- **Índice:** estrecho, sin números, con «Ahora» en el capítulo de lo que tienes delante.
- **Página:** la línea «Lo que tienes delante: una incursión larga», el dibujo con la frase en Fredoka, Lo esencial, la sección de lo que tienes delante abierta, «Detalles» plegado y PERKINS.
- **Pie:** igual.

### Portada del Códice
- El capítulo de la temporada, con su escena, el título, «Capítulo de la temporada 1», dos frases y «Leer el capítulo».
- Debajo, en dos columnas, «Lo próximo» (3 filas con barra) y «Desbloqueado hace poco».
- Al final, el enlace a la Guía.

### Ficha del Códice (un Núcleo)
- «Volver a Núcleos», la escena con el retrato, el nombre y la frase de PERKINS.
- Los bloques «Fases y ataques» y «Cómo combatirlo», con títulos en Fredoka.
- La ficha técnica como lista de dos columnas, con los números a la derecha.

## Preguntas para el propietario, con la demo

1. Los nombres de los grupos de la portada (Jugar, Progresar, Con otros).
2. El nombre del pliegue: «Detalles», «Más sobre este capítulo» o «Los números».

## Objetivo medible

Un test cuenta las palabras visibles de cada capítulo, sin lo plegado, el índice y el pie: ≤ ceil(antes / 3). En el mismo test: como mucho 4 `.pk-kw`, ninguna palabra coloreada dos veces y ninguna `.gd-tag`.

| Capítulo | Palabras antes | Objetivo |
|---|---|---|
| primeros-pasos | 212 | 71 |
| incursion | 213 | 71 |
| mejoras | 393 | 131 |
| capas-y-nucleos | 240 | 80 |
| sectores | 493 | 165 |
| botin | 396 | 132 |
| escaner | 191 | 64 |
| reliquias | 653 | 218 |
| estacion | 297 | 99 |
| sondas | 416 | 139 |
| en-grupo | 273 | 91 |
| temporada | 292 | 98 |
| social | 232 | 78 |
| tu-cuenta | 220 | 74 |

## Resultado (10/12/2026)

La demo se aprobó con «Sí, al juego», los grupos «Jugar, Progresar, Con otros» y el pliegue «Detalles». A mitad del trabajo, el propietario pidió que los capítulos usaran todo el ancho («debe aprovechar todo el ancho»): la columna de lectura estrecha y centrada se cambió por dos columnas a todo lo ancho, la lectura y al lado el ejemplo, PERKINS y el Códice. También pidió una sola nota de versión por día: la 1.4 y la 1.5 se juntaron en la 1.3.

| PR | Qué |
|---|---|
| #353 | G1: la base del capítulo (lo esencial, Detalles, números limpios) |
| #354 | G2 y G3: Botín, Sectores y Capas reescritos, la Guía de la pausa y todo el ancho |
| #355 | G4: la portada en tres grupos, el índice agrupado, la búsqueda sin «Capítulo N», una nota por día |
| #356 | G5 y G6: los otros once capítulos |
| Cierre | Este documento, la regla de tipografía de la Guía y los escalones del botín sin raya de color |

**El Códice se queda como estaba.** C1 y C2 se hicieron (portada sin las tarjetas de «Tu Códice», sin anillos, títulos de bloque en Fredoka, registro sin posición ni flechas, línea de texto en vez de etiquetas, ficha técnica en lista), pero el propietario los comparó con el Códice de PRE en capturas reales y eligió quedarse con el actual: «definitivamente me quedo con la versión actual de PRE». No se integraron.

Palabras visibles al abrir cada capítulo, al final:

| Capítulo | Antes | Ahora |
|---|---|---|
| primeros-pasos | 212 | 67 |
| incursion | 213 | 60 |
| mejoras | 393 | 102 |
| capas-y-nucleos | 240 | 64 |
| sectores | 493 | 126 |
| botin | 396 | 101 |
| escaner | 191 | 55 |
| reliquias | 653 | 198 |
| estacion | 297 | 67 |
| sondas | 416 | 81 |
| en-grupo | 273 | 86 |
| temporada | 292 | 75 |
| social | 232 | 64 |
| tu-cuenta | 220 | 64 |
| **Total** | **4.521** | **1.210** (27 %) |

`apps/web/test/guide-words.test.tsx` lo vigila en cada capítulo: como mucho un tercio, cuatro palabras de color sin repetir y ninguna etiqueta visible.
