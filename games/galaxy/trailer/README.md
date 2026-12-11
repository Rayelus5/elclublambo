# Tráiler de Galaxy Survivor

Tráiler de 2:23 (1920×1080, 60 fps) y corte vertical del clímax (1080×1920) para redes. Todo lo que se ve es el juego real, grabado fotograma a fotograma, y el montaje va al compás de la música.

## Cómo está hecho

1. **Grabación** (`capture/`). Vitest en modo navegador monta las pantallas reales del juego (`ArenaScreen`, `StationScreen`, `ScannerScreen`…) con datos de ejemplo y un reloj virtual (`vt.ts`). Cada fotograma avanza 1/60 s y se guarda como PNG en `capture/frames/<escena>/`.
2. **Codificación** (`tools/encode.sh`). Cada escena pasa a `public/footage/<escena>.mp4` con ffmpeg.
3. **Montaje** (`src/`). Remotion: `edit.ts` es la lista de planos por compás, con el clip, el segundo de inicio, el movimiento de cámara y el rótulo; `Trailer.tsx` y `Vertical.tsx` los componen.
4. **Ritmo** (`tools/beats.py`). Analiza `public/music.wav` y escribe `src/beats.json` (87,5 BPM). Si cambias la música, vuelve a ejecutarlo y revisa `edit.ts`.

## Comandos

Grabar una escena (desde `games/galaxy`):

```bash
VITE_SCENE=horde pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/arena.capture.tsx
VITE_SCENE=station pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/ui.capture.tsx
```

- Escenas de la arena: `horde`, `cards`, `boss` (graba `boss` y `extract`) y `coop`.
- Escenas de interfaz: `station`, `lab`, `lobby`, `scanner`, `event`, `collection` e `inspector`.
- `VITE_FRAMES=n` cambia la duración. `VITE_SKIP=n` (solo en `scanner`) graba únicamente a partir del fotograma n; así se hizo `scanner-end`, con `VITE_SKIP=2040 VITE_FRAMES=2760`.

## Fotos fijas (capturas de presentación)

Las mismas escenas sirven para sacar capturas sueltas de 1920×1080. Los ajustes:

- `VITE_EVERY=n` guarda solo uno de cada n fotogramas.
- `VITE_STILL=1` (arena) aplica tres cosas:
  - quita el destello blanco de los golpes, que en una foto queda como manchas blancas;
  - activa el modo invulnerable de las partidas de prueba, para que no salga el borde rojo de daño;
  - muestra en la barra la vida real de la sonda.
- `VITE_ZOOM=1` (arena) acerca la cámara un paso, como la rueda del ratón.
- `CAPTURE_SCALE=1.5` (pantallas de menú) hace la captura como una ventana de 1280×720 en pantalla de alta densidad: misma imagen de 1920×1080, con la interfaz más grande.
- `VITE_NOSCROLL=1` (colección) no desplaza la página.

Escenas: `horde-still` (Nebulosa Exterior, minuto 10) y `scanner-summary` (resumen de una tirada de 10).

Las 5 capturas de presentación del 20/11/2026 salieron de:

```bash
VITE_STILL=1 VITE_ZOOM=1 VITE_SCENE=horde-still VITE_FRAMES=240 VITE_EVERY=30 pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/arena.capture.tsx   # f00059
VITE_STILL=1 VITE_ZOOM=1 VITE_SCENE=boss VITE_FRAMES=360 VITE_EVERY=60 pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/arena.capture.tsx          # f00299
CAPTURE_SCALE=1.5 VITE_SCENE=scanner-summary VITE_FRAMES=240 VITE_EVERY=60 pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/ui.capture.tsx     # f00239
VITE_SCENE=collection VITE_NOSCROLL=1 VITE_FRAMES=180 VITE_EVERY=180 pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/ui.capture.tsx         # f00179
VITE_SCENE=lobby VITE_FRAMES=70 VITE_EVERY=70 pnpm -s exec vitest run --config trailer/capture/vitest.config.ts trailer/capture/ui.capture.tsx                                 # f00069
```

Antes de grabar, copia `apps/web/public/*` en `capture/public/galaxy/`: las fuentes y los iconos se sirven desde ahí. Cada foto espera a que carguen Bungee y Fredoka, y falla si no cargan.

Codificar, previsualizar y renderizar (desde `games/galaxy/trailer`):

```bash
bash tools/encode.sh [escena]   # sin argumento, todas
npm run studio                  # editor de Remotion en el navegador
npm run render                  # out/galaxy-survivor-trailer.mp4
npm run render:vertical         # out/galaxy-survivor-vertical.mp4
```

## Bucle del OST: «Club espacial»

Vídeo de 30 s en bucle, cuadrado (1080×1080, 60 fps), sin sonido y sin texto, para presentar el álbum de la banda sonora. La sala de la estación convertida en club: suelo de baldosas de luz, bola de espejos hecha de galaxia, focos con los colores del juego, sondas y enemigos bailando juntos y PERKINS pinchando. Va a 120 BPM fijos (60 tiempos, 15 compases), así que cualquier pista a 120 BPM encaja al publicarlo.

- Todo está en `src/ost/`.
  - `loop.ts` es el reloj: tiempo, compás, el arco y la paleta. El arco es groove, subida, drop y bajón, y vuelve al principio.
  - Cada capa pinta un lienzo de 216×216 a partir del número de fotograma.
  - `paint.ts` lo amplía ×5 sin suavizar y le pone el brillo.
  - Cada movimiento se repite en un divisor de 1800 fotogramas, así que el 1800 es el 0.
- Los sprites salen del kit de marca a 1×: `python -I tools/ost_art.py` escribe `public/ost/*.png` y `src/ost/art.json`.
- `OstSheet` es una hoja de 16 momentos para revisar. Su prop `frames` elige cuáles.

```bash
tools/ost_still.sh OstSheet out/ost/sheet.png out/ost/props.json      # props: {"bloom":true} o {"only":["floor","crowd"]}
tools/ost_still.sh OstLoop out/ost/f960.png out/ost/props.json 960    # un fotograma a 1080
python -I tools/ost_check.py same out/ost/a.png out/ost/b.png         # la costura: offset 0 contra offset 1800
tools/ost_render.sh                                                    # 1800 PNG, el MP4 y una copia con 3 vueltas
```

Los dos scripts de render bajan la prioridad y comparten un candado: nunca corren dos Chrome a la vez.

## Tráiler de la Temporada 3: «El Gran Frío»

58 s en 16:9 (`Temporada3`, 1920×1080) y 9:16 (`Temporada3V`, 1080×1920), a 60 fps, sobre el tema del propietario «7.boss&nova» (120 BPM). Muestra la anomalía Escarcha, las 8 skins de escarcha una por compás, la tienda y la ruta de temporada, los dos eventos (Fuegos de Año Nuevo y Corazones gemelos), La Madre Glaciar con sus ataques nuevos y el cierre «Ya disponible».

- **El contrato:** `src/s3/plan.ts` reúne la línea de tiempo, los clips y todos los textos (`COPY`). `src/s3/beats.ts` tiene la rejilla de la música.
  - El bombo cae en 1,000 s + 0,5 s por tiempo, exacto a la muestra, así que cada compás del tráiler empieza en un múltiplo de 120 fotogramas.
  - `tools/s3_music.sh` corta la pista en dos tramos: de 8 a 44 s y de 92 a 114 s.
- **El montaje:** cada plano, texto y momento de la escarcha está en `src/s3/edit.ts`.
  - Los planos se anclan a los momentos que las capturas apuntan en `src/s3/marks-arena.json` y `marks-ui.json`.
  - Para mover un plano, cambia el momento o su `off` (los fotogramas que tarda en llegar ese momento).
- **El sonido:** `tools/s3_sfx.py` sintetiza los efectos según `src/s3/sfx.json`. Su `master` sube o baja todos los efectos a la vez (0,4 desde que el propietario los pidió más discretos). `capture/sfx.capture.tsx` graba los sonidos del propio juego con un `OfflineAudioContext`.
- **Las capturas:** todas pasan por `tools/capture.sh`, que se encarga del candado, la prioridad baja, la codificación y el borrado de los PNG.
  - **Partidas:** solo el lienzo, en las dos formas, con la misma escala de píxel: 3×, y 6× en los primeros planos.
  - **Menús:** solo 16:9 con `CAPTURE_SCALE=1.5`. El vertical enseña un cuadrado de 1080 donde marca `square`.

```bash
bash tools/s3_music.sh                                        # public/s3/music.wav
python -I tools/s3_sfx.py && python -I tools/s3_sfx.py --check  # efectos y niveles de la mezcla
CAPTURE_PORTRAIT=1 bash tools/capture.sh arena s3-all         # partidas (VITE_ONLY=<ids> para elegir)
CAPTURE_SCALE=1.5 VITE_EPOCH=2027-01-03T19:00:00Z bash tools/capture.sh ui s3-shop
bash tools/s3_stills.sh 0.5 Temporada3:h:480,960 Temporada3V:v:480,960   # fotos para revisar en out/s3
bash tools/s3_render.sh Temporada3 out/s3/galaxy-survivor-temporada-3-1080.mp4
bash tools/s3_render.sh Temporada3V out/s3/galaxy-survivor-temporada-3-vertical.mp4
AUDIO_ONLY=1 bash tools/s3_render.sh Temporada3 out/s3/galaxy-survivor-temporada-3-1080.mp4   # solo el sonido, sobre la imagen que ya hay
```

`s3_render.sh` renderiza los fotogramas, saca el audio aparte y lo lleva a -14 LUFS con picos por debajo de -1 dBTP (ganancia y un limitador suave). Después codifica en H.264 con AAC a 320 kb/s.

## Qué no se sube al repositorio

Los fotogramas, los clips, los vídeos renderizados y la música no se suben (`.gitignore`): pesan mucho y la música viene del vídeo del propietario, sin confirmar sus derechos. Para cambiarla, sustituye `public/music.wav` y vuelve a analizar el ritmo.

La dirección de juego del cierre está en `PLAY_URL` (`src/theme.ts`).
