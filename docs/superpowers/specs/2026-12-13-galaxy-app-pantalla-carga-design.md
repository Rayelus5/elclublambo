# App de Windows: pantalla de carga «Salto»

**Fecha:** 2026-12-13.

**Maqueta aprobada:** el lienzo «Pantalla de carga de la app de Windows» (https://claude.ai/artifact/KmQfkqckjjqbP3k1fzmYmS), tablero «Salto».

**Decisiones del propietario:**
- **Opción B, una carga continua:** la pantalla sigue encima del juego mientras arranca y se funde cuando su primera pantalla está pintada.
- **Estilo «Salto»**, de entre las tres propuestas (Salto, Galaxia, Amanecer).
- **Paso nuevo de Edge** en el aviso de descarga de la portada.
- **Los tres fallos menores de la revisión** van en la misma versión, la 1.0.2.

## Por qué

La app abre hoy una página sobria («Conectando con la estación») y, tras ella, el juego se ve un momento en negro mientras arranca su código. El propietario quiere un inicio a la altura de un juego: el logo bien grande, una barra de carga justo debajo y, sin conexión, el aviso en esa misma pantalla. Dura siempre 5 segundos como mínimo, aunque parte de la barra sea de adorno.

La revisión final de la app (2026-12-13) encontró dos fallos importantes que caen en los mismos archivos, así que se arreglan aquí:
1. **Con nuestro servidor caído,** la app acaba en la página de error de Cloudflare, sin forma de recargar. La sonda de hoy usa `no-cors` y da por buena cualquier respuesta.
2. **En modo ventana, la ventana no cabe** en portátiles con la escala de Windows al 125 o 150 %.

## Qué ve el jugador

**La escena «Salto»** (como el tablero de la maqueta):
- Fondo #070a1c con estrellas en 3D que vienen hacia la pantalla. Aceleran con la barra y, al terminar, dan un último salto.
- Dos nebulosas suaves (UV y Sky) y una viñeta oscura en los bordes.
- El logo enorme, como en el juego: «Galaxy» en Ink y «Survivor» en Solar, Bungee con su contorno #15163f. Debajo, la línea braille en Ice con su brillo.
- La barra, ancha y con labio:
  - pista #0b0c24 y relleno Solar en degradado, con labio #c25f1c;
  - la sonda Lumen (sus 4 fotogramas, 24×24 a ×4) montada en la punta del relleno, con su llama;
  - el porcentaje a la derecha, en Bungee.
- Debajo de la barra, la línea de estado y, abajo a la derecha, «Versión 1.0.2».
- Al abrir, sale de negro. Al terminar, el salto final y un fundido al juego.

**La barra cuenta pasos reales, estirados a 5 segundos como mínimo:**

| Estado | Paso real |
|---|---|
| «Comprobando la señal» | la app pregunta al servidor si está vivo |
| «Buscando actualizaciones» | la app busca una versión nueva |
| «Cargando la estación» | el juego arranca debajo de la escena |
| «Abriendo la estación» | el juego ya ha pintado su primera pantalla |

**En la misma pantalla:**
- **«Sin conexión»,** cuando falla la red del jugador:
  - la barra se para, roja a rayas;
  - las estrellas casi se detienen y la sonda parpadea sin señal;
  - un panel dice «Tu sonda ha perdido la señal con la estación. Comprueba tu conexión a internet», con «Lo volvemos a intentar en N s» y «Reintentar».
- **«La estación no responde»,** cuando la red va pero nuestro servidor no contesta (caído, o reiniciándose en un despliegue). Mismo aspecto, con el texto «Nuestro servidor no contesta ahora mismo. Suele volver en unos minutos».
- **«Actualizando la app»:** la barra es la descarga real, con «Se abrirá sola al terminar».
- **Si el juego no llega a cargar:**
  - si lo que carga no es el juego (por ejemplo, la página de error de Cloudflare), sale «La estación no responde» y «Reintentar» vuelve a la página de inicio;
  - si es el juego pero no avisa de que está listo en 20 segundos, la escena se funde igualmente. La app nunca se queda colgada.
- **Con el movimiento reducido de Windows,** las estrellas se quedan quietas y la barra sigue.

## Cómo funciona

1. **La escena es un solo script, `start/scene.js`.** La usan dos sitios:
   - la página de inicio, que es local en la app;
   - el puente, que la pinta encima del juego.

   Construye su DOM con JavaScript y sus estilos por CSSOM, porque la CSP del juego no admite estilos en línea. Carga Bungee y Fredoka con `FontFace`.
2. **La página de inicio comprueba la red en dos pasos:**
   1. `GET https://galaxysurvivor.es/galaxy/api/health` con CORS. Si responde `ok`, hay estación.
   2. Si falla, una petición `no-cors` al favicon. Si contesta, el que falla es nuestro servidor («La estación no responde»). Si tampoco contesta, es la red del jugador («Sin conexión»).

   Después busca actualizaciones, como hoy, con un máximo de 4 segundos. Al terminar, pasa al juego con `?arranque=<ms en que empezó la escena>`.
3. **El servidor deja que la app pregunte por la salud:** `/galaxy/api/health` responde con `Access-Control-Allow-Origin: http://tauri.localhost` y `Cache-Control: no-store`, tanto en el 200 como en el 503.
4. **El puente, en el juego:**
   1. Si la dirección trae `arranque`, quita el parámetro con `history.replaceState` antes de que el juego lea la dirección.
   2. Monta la escena encima, en cuanto existe el documento, y la barra sigue donde iba.
   3. Espera al aviso de «listo» del juego y a que pasen 5 segundos desde `arranque`. Entonces llega el salto final, el fundido y la escena se va.

   Sin `arranque` (una recarga dentro del juego), no pinta nada.
5. **El juego avisa de que está listo:** cuando su primera pantalla de verdad (título o acceso) ya está pintada, dispara una vez el evento `galaxy-ready` en `window`. Solo dentro de la app.
6. **La app (Rust):**
   - el script inyectado es la escena más el puente, dentro de una misma función, para no dejar variables globales en páginas de terceros;
   - la ventana nunca es más grande que su pantalla: cuando no está a pantalla completa ni maximizada, si se sale de la pantalla se encoge al 90 % y se centra;
   - el tamaño por defecto pasa a 1280×720 y el mínimo a 960×540;
   - y los tres fallos menores:
     - el aviso de incursión se apaga en cada carga de página;
     - el aviso de cerrar no se abre dos veces, y antes de mostrarse la ventana se restaura y pasa al frente;
     - la búsqueda y la descarga de actualizaciones tienen un tiempo máximo de 120 segundos.

## Portada

El aviso de descarga gana un primer paso: «Si el navegador te avisa, elige **Conservar** y luego **Conservar de todos modos**». Edge retiene los programas sin firma que aún no tienen reputación.

## Orden

1. **PR del juego, el servidor y la portada,** que no hacen nada sin la app nueva. Se fusiona y se despliega en PRE.
2. **PR de la app 1.0.2.** Se fusiona, se etiqueta `desktop-v1.0.2`, se prueba el borrador instalado y se publica. Las apps instaladas se actualizan solas.

La nota de versión de hoy (1.7) gana una línea sobre la pantalla de carga si sale el 13/12. Si sale después, va en la nota de ese día.

## Fuera

- Las incursiones en grupo, que siguen sin aviso de cerrar.
- El resto de fallos menores de la revisión, que quedan apuntados para más adelante:
  - la navegación https;
  - el nombre del acceso directo;
  - el endurecimiento de la publicación;
  - la regla de Windows de la portada.
- Una pantalla de carga en el navegador.
