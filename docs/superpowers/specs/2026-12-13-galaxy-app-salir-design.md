# Salir del juego con Esc en la app de Windows

Aprobado por el propietario el 2026-12-13 («todo OK, continua»).

## Por qué

En la app de Windows, a pantalla completa, no hay forma de cerrar el juego sin quitar antes la pantalla completa (F11). El propietario quiere que **Esc en la pantalla principal** ofrezca salir.

## Qué ve el jugador

- En la app, en la **pantalla principal** (el título con el menú) y en la de **entrar** (la que ve en /galaxy quien no tiene sesión), Esc abre la confirmación del juego, con el estilo de «Abandonar incursión»:
  - título «¿Salir del juego?»;
  - botones «Seguir jugando» (primero, con el foco: un Enter sin querer no cierra) y «Salir» (en rojo).
- Esc otra vez, o «Seguir jugando», cierra la confirmación. «Salir» cierra la app.
- Si hay algo abierto encima (un aviso, el chat, un menú, un consejo del tutorial o la pantalla de carga de la app), Esc hace lo de siempre y no pregunta.
- En el navegador nada cambia. Una app anterior a la 1.0.3 no lo enseña (no sabe cerrarse desde el juego).

## Enfoques

- **Elegido:** confirmación del propio juego, y la app aprende a cerrarse cuando el juego se lo pide (permiso nuevo, app 1.0.3).
- Descartado: el aviso nativo de Windows desde el puente. Se ve extraño encima del juego, y el puente tendría que adivinar en qué pantalla está y si hay algo abierto.
- Descartado: cerrar directamente con Esc. Haría salir a quien solo quería cerrar un aviso.

## Cómo

- **Juego** (`apps/web`):
  - el puente gana un `quit()` opcional;
  - una pieza `ExitPrompt` se monta en la pantalla principal y en la de entrar. Escucha Esc en captura y no hace nada si hay una ventana, un menú o la pantalla de carga encima.
- **App** (`apps/desktop`):
  - `galaxyDesktop.quit()` cierra la ventana. El cierre pasa por lo de siempre: fuera de una incursión, cierra al momento;
  - la capacidad del juego gana `core:window:allow-close`;
  - la versión pasa a 1.0.3.
- Nota de versión: se amplía la de hoy (1.7).
- Orden: primero el juego, que sin la 1.0.3 no cambia nada; después la app y su publicación, como la 1.0.2.

## Fuera

- El mando (gamepad) y otras pantallas: Esc sigue haciendo lo de siempre allí.
- Un botón visible de salir: el propietario pidió Esc.
