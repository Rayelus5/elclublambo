-- Galaxy Survivor: the arena's light effects (2026-11-28, «Rayos que se ven»; DESIGN_SYSTEM §8 quater). The spark
-- on an enemy a jump strikes (four frames, played once), the flare that twinkles where a laser breaks up and the flash
-- at its nozzle. They take the colour of what makes them (the shock's lilac, the chain's cyan, the beam's element), so
-- each is drawn twice: its body in three greys that the arena tints (lit to the top left), and its white-hot core,
-- drawn untinted over it. The spark is drawn over the fauna, so its solid frames carry the 1 px #0b0c24 contour; the
-- flare and the flash add light on the beam and have none (a dark edge adds nothing to light). The boom (lote 1.1,
-- the Núcleo's fall): the small blasts that break out on a falling Núcleo's body and around its burst, six frames
-- played once, tinted by the biome's accent; it adds light too, so it has no contour.
--
-- Run from games/galaxy:
--   aseprite -b --script-param out=art/fx --script-param web=apps/web/src/arena/sprites \
--     [--script-param preview=<folder>] --script art/fx/paint-fx.lua
-- It saves art/fx/<id>.aseprite (layers «cuerpo» and «nucleo»), its strip art/fx/<id>.png, an 8× preview sheet tinted
-- lilac and cyan when asked, and the generated module apps/web/src/arena/sprites/fx-art.ts the game draws from.
local OUT = app.params['out']
local WEB = app.params['web']
local PREVIEW = app.params['preview']
local OUTLINE = '#0b0c24'
local WHITE = '#ffffff'
-- The body's greys (tinted by the arena): lit, fill, shade.
local TONE = { L = '#ffffff', M = '#c2c2c2', D = '#7f7f7f' }

-- ── The drawings, frame by frame: W white-hot core, L M D the body's tones, '.' nothing ──────────────────────────
-- The spark (15×15): the hit, a jagged burst, its arms breaking off and flying out, the last embers.
local SPARK = {
  {
    '...............',
    '...............',
    '...............',
    '.......L.......',
    '.......L.......',
    '......LWM......',
    '.....LWWWM.....',
    '...LLWWWWWMD...',
    '.....MWWWD.....',
    '......MWD......',
    '.......M.......',
    '.......D.......',
    '...............',
    '...............',
    '...............',
  },
  {
    '...............',
    '........M......',
    '........L......',
    '...M...L.......',
    '....L..L.......',
    '.......L.......',
    '.ML...LWM......',
    '...LLLWWWMMM...',
    '......MWD...DD.',
    '.......M.......',
    '.......M..M....',
    '.......D...D...',
    '......D........',
    '......D........',
    '...............',
  },
  {
    '.........M.....',
    '........L......',
    '..M.....L......',
    '...L.......D...',
    '...............',
    'M..............',
    '.LL....M.......',
    '......MW.......',
    '............MM.',
    '..............D',
    '...............',
    '...D.......M...',
    '......M.....D..',
    '......M........',
    '.....D.........',
  },
  {
    '.........D.....',
    '...............',
    '..D.........D..',
    '...............',
    '...............',
    'D..............',
    '...............',
    '...............',
    '...............',
    '..............D',
    '...............',
    '...............',
    '..D.........D..',
    '...............',
    '.....D.........',
  },
}
-- The flare (9×9): a small star twinkling where the laser comes apart.
local FLARE = {
  {
    '.........',
    '.........',
    '....M....',
    '...MLM...',
    '..MLWLM..',
    '...MLM...',
    '....M....',
    '.........',
    '.........',
  },
  {
    '....D....',
    '....M....',
    '....L....',
    '...DLD...',
    'DMLLWLLMD',
    '...DLD...',
    '....L....',
    '....M....',
    '....D....',
  },
  {
    '.........',
    '.D.....D.',
    '..D.M.D..',
    '...MLM...',
    '..MLWLM..',
    '...MLM...',
    '..D.M.D..',
    '.D.....D.',
    '.........',
  },
  {
    '.........',
    '....D....',
    '....M....',
    '...MLM...',
    '.DMLWLMD.',
    '...MLM...',
    '....M....',
    '....D....',
    '.........',
  },
}
-- The muzzle flash (9×9): a burst at the nozzle, the beam leaving to the right (the arena turns it with the beam).
local MUZZLE = {
  {
    '.........',
    '....D....',
    '...MM.D..',
    '..MLLM...',
    '.MLWWLLMD',
    '..MLLM...',
    '...MM.D..',
    '....D....',
    '.........',
  },
  {
    '.....D...',
    '...D.M.D.',
    '...MLM...',
    '.DMLWLLD.',
    'DMLWWWLLM',
    '.DMLWLLD.',
    '...MLM...',
    '...D.M.D.',
    '.....D...',
  },
  {
    '.........',
    '.........',
    '....M.D..',
    '...MLM...',
    '..MLWWLMD',
    '...MLM...',
    '....M.D..',
    '.........',
    '.........',
  },
  {
    '.........',
    '...D.M...',
    '...MLM.D.',
    '.DMLWLLM.',
    'DMLWWWLLD',
    '.DMLWLLM.',
    '...MLM.D.',
    '...D.M...',
    '.........',
  },
}
-- The boom (16×16; lote 1.1): a hot flash, the ball swelling to its ragged peak, its heart burning out into a ring,
-- the ring breaking into smoke, the last embers.
local BOOM = {
  {
    '................',
    '................',
    '................',
    '................',
    '.......MM.......',
    '......MLLM......',
    '.....MLWWLM.....',
    '....MLWWWWLM....',
    '....MLWWWWLM....',
    '.....MLWWLM.....',
    '......MLLM......',
    '.......MM.......',
    '................',
    '................',
    '................',
    '................',
  },
  {
    '................',
    '................',
    '......M..M......',
    '.....MLMMLM.....',
    '....MLLWWLLM....',
    '...MLWWWWWWLM...',
    '..MLWWWWWWWWLM..',
    '..MLWWWWWWWWLD..',
    '..MLWWWWWWWWLD..',
    '...LWWWWWWWLMD..',
    '...MLWWWWWLMD...',
    '....MLLWWLMD....',
    '.....DMLLMD.....',
    '......DMMD......',
    '................',
    '................',
  },
  {
    '.....M....M.....',
    '....MLM..MLM....',
    '...MLLLMMLLLM...',
    '..MLLWWLLWWLLM..',
    '.MLLWWWWWWWWLLM.',
    '.MLWWWWWWWWWWLMD',
    'MLWWWWWWWWWWWLMD',
    'MLLWWWWWWWWWWLMD',
    '.MLWWWWWWWWWWLD.',
    '.MLLWWWWWWWWLLD.',
    '..MLLWWWWWWLLMD.',
    '..DMLLWWWWLLMD..',
    '...DMMLLLLMMD...',
    '....DDMMMMDD....',
    '.....D.DD.D.....',
    '................',
  },
  {
    '....M......M....',
    '...MLM.MM.MLM...',
    '..MLL.MLLM.LLM..',
    '.ML.LLLWWLLL.LM.',
    '.L.LLWWWWWWLL.D.',
    'ML.LWWMMMMWWL.MD',
    'L.LWWM....MWWL.D',
    'MLLWM......MWLMD',
    '.LLWM......MWLD.',
    '.MLWWM....MWWLD.',
    '..MLWWMMMMWWLMD.',
    '..D.LLWWWWLL.D..',
    '...DM.LLLL.MD...',
    '....DD.MM.DD....',
    '......D..D......',
    '................',
  },
  {
    '................',
    '....D.D..D.D....',
    '...DMD.DD.DMD...',
    '..DM.MD..DM.MD..',
    '.DM.D......D.MD.',
    '.D.M........M.D.',
    'D.ML........LM.D',
    'DM.M........M.MD',
    '.DM..........MD.',
    '.D.M........M.D.',
    '..DM.D....D.MD..',
    '...DMD.DD.DMD...',
    '....DD.D..DD....',
    '.......D........',
    '................',
    '................',
  },
  {
    '................',
    '...D.......D....',
    '................',
    '.D.....D......D.',
    '................',
    'D..............D',
    '................',
    '.......D........',
    'D..............D',
    '................',
    '..D..........D..',
    '................',
    '....D.....D.....',
    '.........D......',
    '................',
    '................',
  },
}

-- ── Layers of one frame: the body (greys, with its contour when asked) and the core ─────────────────────────────────
local function layersOf(rows, contour)
  local h, w = #rows, #rows[1]
  local body, core = {}, {}
  for y = 0, h - 1 do
    body[y], core[y] = {}, {}
    for x = 0, w - 1 do
      local c = rows[y + 1]:sub(x + 1, x + 1)
      if c == 'W' then
        body[y][x] = TONE.L
        core[y][x] = WHITE
      elseif TONE[c] then
        body[y][x] = TONE[c]
      end
    end
  end
  if contour then
    local add = {}
    for y = 0, h - 1 do
      for x = 0, w - 1 do
        if not body[y][x] then
          for _, d in ipairs({ { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } }) do
            local qx, qy = x + d[1], y + d[2]
            if qx >= 0 and qy >= 0 and qx < w and qy < h and body[qy][qx] and body[qy][qx] ~= OUTLINE then
              add[#add + 1] = { x, y }
              break
            end
          end
        end
      end
    end
    for _, p in ipairs(add) do body[p[2]][p[1]] = OUTLINE end
  end
  return body, core, w, h
end

-- ── Output ──────────────────────────────────────────────────────────────────────────────────────────────────────
local COLOURS = {}
local function colour(c)
  local v = COLOURS[c]
  if not v then
    v = app.pixelColor.rgba(tonumber(c:sub(2, 3), 16), tonumber(c:sub(4, 5), 16), tonumber(c:sub(6, 7), 16), 255)
    COLOURS[c] = v
  end
  return v
end
local function image(L, w, h, scale, tint)
  scale = scale or 1
  local img = Image(w * scale, h * scale, ColorMode.RGB)
  for y = 0, h - 1 do
    for x = 0, w - 1 do
      local c = L[y][x]
      if c then
        local v = colour(c)
        if tint and c ~= OUTLINE then
          local t = colour(tint)
          v = app.pixelColor.rgba(
            app.pixelColor.rgbaR(v) * app.pixelColor.rgbaR(t) // 255,
            app.pixelColor.rgbaG(v) * app.pixelColor.rgbaG(t) // 255,
            app.pixelColor.rgbaB(v) * app.pixelColor.rgbaB(t) // 255,
            255
          )
        end
        for sy = 0, scale - 1 do for sx = 0, scale - 1 do img:drawPixel(x * scale + sx, y * scale + sy, v) end end
      end
    end
  end
  return img
end
local KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
local generated = {}
local previews = {}
--- Rows of a layer as palette keys, growing `palette`/`keyOf`.
local function encode(L, w, h, palette, keyOf)
  local rows = {}
  for y = 0, h - 1 do
    local row = {}
    for x = 0, w - 1 do
      local c = L[y][x]
      if c then
        if not keyOf[c] then
          palette[#palette + 1] = { KEYS:sub(#palette + 1, #palette + 1), c }
          keyOf[c] = palette[#palette][1]
        end
        row[#row + 1] = keyOf[c]
      else
        row[#row + 1] = '.'
      end
    end
    rows[#rows + 1] = table.concat(row)
  end
  return rows
end
--- `contoured(f)`: whether frame f (0-based) carries the contour.
local function build(id, frames, fps, anchor, contoured)
  local W, H = #frames[1][1], #frames[1]
  local spr = Sprite(W, H, ColorMode.RGB)
  local layers = { spr.layers[1], spr:newLayer() }
  layers[1].name = 'cuerpo'
  layers[2].name = 'nucleo'
  local body = { frames = {}, palette = {}, keyOf = {} }
  local core = { frames = {}, palette = {}, keyOf = {} }
  for f = 1, #frames do
    if f > 1 then spr:newEmptyFrame() end
    spr.frames[f].duration = 1 / fps
    local b, c = layersOf(frames[f], contoured(f - 1))
    spr:newCel(layers[1], f, image(b, W, H), Point(0, 0))
    spr:newCel(layers[2], f, image(c, W, H), Point(0, 0))
    body.frames[f] = encode(b, W, H, body.palette, body.keyOf)
    core.frames[f] = encode(c, W, H, core.palette, core.keyOf)
    previews[#previews + 1] = { id = id, f = f, body = b, core = c, w = W, h = H }
  end
  spr:saveAs(OUT .. '/' .. id .. '.aseprite')
  local sheet = Image(W * #frames, H, ColorMode.RGB)
  for f = 1, #frames do
    local frame = Image(W, H, ColorMode.RGB)
    frame:drawSprite(spr, f)
    sheet:drawImage(frame, Point((f - 1) * W, 0))
  end
  sheet:saveAs(OUT .. '/' .. id .. '.png')
  spr:close()
  generated[#generated + 1] = { id = id, palette = body.palette, frames = body.frames, fps = fps, w = W, h = H, anchor = anchor }
  generated[#generated + 1] = { id = id .. '-core', palette = core.palette, frames = core.frames, fps = fps, w = W, h = H, anchor = anchor }
end

build('fx-spark', SPARK, 20, { 0.5, 0.5 }, function(f) return f < 2 end)
build('fx-flare', FLARE, 14, { 0.5, 0.5 }, function() return false end)
-- The nozzle is the middle of the flash's hot core (its fifth column).
build('fx-muzzle', MUZZLE, 20, { 4.5 / 9, 0.5 }, function() return false end)
build('fx-boom', BOOM, 16, { 0.5, 0.5 }, function() return false end)

-- ── The module the game draws from ──────────────────────────────────────────────────────────────────────────────
local function num(v)
  local s = string.format('%.4f', v):gsub('0+$', ''):gsub('%.$', '')
  return s
end
if WEB then
  local out = {
    '// Generated by art/fx/paint-fx.lua (2026-11-28, «Rayos que se ven»). Do not edit by hand: change the script and run',
    '// it again (the command is at its top).',
    "import type { SpriteDef } from './types';",
    '',
    '/**',
    ' * The arena\'s light effects: the spark on an enemy a jump strikes (`fx-spark`, four frames played once), the flare',
    ' * where a laser breaks up (`fx-flare`), the flash at its nozzle (`fx-muzzle`) and the small blasts of a falling',
    ' * Núcleo (`fx-boom`, six frames played once). Each body is in greys the arena tints; its `-core` is the white-hot',
    ' * heart drawn over it untinted.',
    ' */',
    'export const FX_ART: Record<string, SpriteDef> = {',
  }
  for _, g in ipairs(generated) do
    out[#out + 1] = "  '" .. g.id .. "': {"
    out[#out + 1] = '    w: ' .. g.w .. ','
    out[#out + 1] = '    h: ' .. g.h .. ','
    out[#out + 1] = '    fps: ' .. g.fps .. ','
    out[#out + 1] = '    anchor: [' .. num(g.anchor[1]) .. ', ' .. num(g.anchor[2]) .. '],'
    local pal = {}
    for _, p in ipairs(g.palette) do pal[#pal + 1] = p[1] .. ": '" .. p[2] .. "'" end
    out[#out + 1] = '    palette: { ' .. table.concat(pal, ', ') .. ' },'
    out[#out + 1] = '    frames: ['
    for _, rows in ipairs(g.frames) do
      out[#out + 1] = '      ['
      for _, r in ipairs(rows) do out[#out + 1] = "        '" .. r .. "'," end
      out[#out + 1] = '      ],'
    end
    out[#out + 1] = '    ],'
    out[#out + 1] = '  },'
  end
  out[#out + 1] = '};'
  local file = io.open(WEB .. '/fx-art.ts', 'w')
  file:write(table.concat(out, '\n') .. '\n')
  file:close()
end

-- An 8× preview sheet: one row per drawing and tint (lilac, cyan), its frames, on a panel blue that shows the contour.
if PREVIEW then
  local TINTS = { '#b39dff', '#6fe3ff' }
  local order, ids, cw, ch, cols = {}, {}, 0, 0, 0
  for _, p in ipairs(previews) do
    cw = math.max(cw, p.w * 8)
    ch = math.max(ch, p.h * 8)
    cols = math.max(cols, p.f)
    if not ids[p.id] then
      order[#order + 1] = p.id
      ids[p.id] = #order
    end
  end
  local sheet = Image(cols * (cw + 8), #order * #TINTS * (ch + 8), ColorMode.RGB)
  sheet:clear(colour('#20244a'))
  for _, p in ipairs(previews) do
    for t, tint in ipairs(TINTS) do
      local at = Point((p.f - 1) * (cw + 8), ((ids[p.id] - 1) * #TINTS + t - 1) * (ch + 8))
      sheet:drawImage(image(p.body, p.w, p.h, 8, tint), at, 255, BlendMode.NORMAL)
      sheet:drawImage(image(p.core, p.w, p.h, 8), at, 255, BlendMode.NORMAL)
    end
  end
  sheet:saveAs(PREVIEW .. '/fx-preview.png')
end
