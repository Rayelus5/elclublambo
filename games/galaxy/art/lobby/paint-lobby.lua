-- Galaxy Survivor: key art of the lobby «Escenario» (/incursion, the owner's chosen direction).
-- Paints, in editable layers, the launch pad the probe floats over (rim lights chasing, holo emitter breathing), and
-- exports it as a horizontal strip of frames for CSS steps(). Each sector's backdrop is painted apart
-- (art/lobby/paint-<bioma>.lua, 2026-11-28). Run from games/galaxy:
--   aseprite -b --script-param out=art/lobby --script-param web=apps/web/src/hangar/lobby-art --script art/lobby/paint-lobby.lua
local OUT = app.params['out']
local WEB = app.params['web']

-- Ramps, dark to light, hue-shifted (the station's ramps, art/station/paint-rooms.lua).
local R = {
  steel = { '#07081a', '#0b0c24', '#151838', '#1f2350', '#2a2f5e', '#3a4278', '#4b5390', '#6670b0', '#8890c4', '#b9bfe6' },
  ice = { '#101a4a', '#26389a', '#3a58e0', '#6fb7ff', '#6fe3ff', '#bfe3ff', '#f3f5ff' },
  solar = { '#3a1410', '#5a1d10', '#c25f1c', '#ff9a3c', '#ffc94a', '#ffe9a8', '#fff8e0' },
  term = { '#06302a', '#0b7352', '#17b07e', '#45e3a6', '#a6ffd9' },
  uv = { '#1c1450', '#3a2a9a', '#5a43d6', '#7259ee', '#b39dff', '#e0d6ff' },
  nova = { '#2a0814', '#4a0f22', '#9c2238', '#e8435a', '#ff4d6d', '#ff8fa0' },
}
local S = R.steel
local BAYER = { { 0, 8, 2, 10 }, { 12, 4, 14, 6 }, { 3, 11, 1, 9 }, { 15, 7, 13, 5 } }
local function bayer(x, y) return (BAYER[y % 4 + 1][x % 4 + 1] + 0.5) / 16 end

local COLOURS = {}
local function colour(c)
  local v = COLOURS[c]
  if not v then
    v = app.pixelColor.rgba(tonumber(c:sub(2, 3), 16), tonumber(c:sub(4, 5), 16), tonumber(c:sub(6, 7), 16), 255)
    COLOURS[c] = v
  end
  return v
end

-- A canvas: layers are tables of hex colours (nil: transparent).
local function canvas(W, H)
  local K = { W = W, H = H }
  function K.layer()
    local t = {}
    for y = 0, H - 1 do t[y] = {} end
    return t
  end
  function K.put(L, x, y, c)
    x, y = math.floor(x), math.floor(y)
    if c and x >= 0 and y >= 0 and x < W and y < H then L[y][x] = c end
  end
  function K.get(L, x, y)
    x, y = math.floor(x), math.floor(y)
    if x >= 0 and y >= 0 and x < W and y < H then return L[y][x] end
  end
  function K.rect(L, x0, y0, x1, y1, c)
    for y = y0, y1 do for x = x0, x1 do K.put(L, x, y, c) end end
  end
  function K.line(L, x0, y0, x1, y1, c)
    local n = math.max(math.abs(x1 - x0), math.abs(y1 - y0), 1)
    for i = 0, n do K.put(L, math.floor(x0 + (x1 - x0) * i / n + 0.5), math.floor(y0 + (y1 - y0) * i / n + 0.5), c) end
  end
  --- A filled ellipse, its colour chosen per pixel by `f(dx, dy, d)` (d: 0 at the centre, 1 at the edge).
  function K.ellipse(L, cx, cy, rx, ry, f)
    for y = math.floor(cy - ry) - 1, math.ceil(cy + ry) + 1 do
      for x = math.floor(cx - rx) - 1, math.ceil(cx + rx) + 1 do
        local dx, dy = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
        local d = math.sqrt(dx * dx + dy * dy)
        if d <= 1 then
          local c = f(dx, dy, d, x, y)
          if c then K.put(L, x, y, c) end
        end
      end
    end
  end
  function K.image(L)
    local img = Image(W, H, ColorMode.RGB)
    for y = 0, H - 1 do
      for x = 0, W - 1 do
        local c = L[y][x]
        if c then img:drawPixel(x, y, colour(c)) end
      end
    end
    return img
  end
  return K
end

--- Saves the editable .aseprite (named layers, frames) and the web strip.
local function build(name, W, H, frames, names, paint, duration)
  local K = canvas(W, H)
  local spr = Sprite(W, H, ColorMode.RGB)
  local layers = { spr.layers[1] }
  layers[1].name = names[1]
  for i = 2, #names do
    layers[i] = spr:newLayer()
    layers[i].name = names[i]
  end
  for f = 1, frames do
    if f > 1 then spr:newEmptyFrame() end
    spr.frames[f].duration = duration or 0.12
    local out = paint(K, f - 1, frames)
    for i, n in ipairs(names) do
      if out[n] then spr:newCel(layers[i], f, K.image(out[n]), Point(0, 0)) end
    end
  end
  spr:saveAs(OUT .. '/' .. name .. '.aseprite')
  local sheet = Image(W * frames, H, ColorMode.RGB)
  for f = 1, frames do
    local frame = Image(W, H, ColorMode.RGB)
    frame:drawSprite(spr, f)
    sheet:drawImage(frame, Point((f - 1) * W, 0))
  end
  sheet:saveAs(WEB .. '/' .. name .. '.png')
  spr:close()
end

-- ——— The launch pad: a round deck seen from above at an angle, its rim, the hazard ring, eight lights chasing
-- around it and the holo emitter in the middle. 8 frames.
build('launchpad', 160, 64, 8, { 'estructura', 'cubierta', 'luces', 'holo' }, function(K, f, n)
  local cx, cy = 80, 26
  local base, deck, lights, holo = K.layer(), K.layer(), K.layer(), K.layer()
  -- Under the deck: the column and the struts, fading into the dark.
  for y = cy + 6, 63 do
    local t = (y - cy - 6) / (63 - cy - 6)
    local half = 26 - t * 12
    for x = math.floor(cx - half), math.ceil(cx + half) do
      local side = (x - cx) / half
      local i = math.max(2, math.floor(6 - t * 4 - math.abs(side) * 2 + 0.5))
      if bayer(x, y) > t * 0.9 then K.put(base, x, y, S[i]) end
    end
  end
  for _, sx in ipairs({ -54, 54 }) do K.line(base, cx + sx, cy + 6, cx + sx * 0.45, 60, S[4]) end
  -- The deck's side (thickness), then its top: rim, hazard ring, plates, the inner ring.
  K.ellipse(deck, cx, cy + 5, 74, 22, function(dx, dy) return dy > 0 and S[3] or nil end)
  K.ellipse(deck, cx, cy, 74, 22, function(dx, dy, d, x, y)
    if d > 0.93 then return dy < 0 and S[9] or S[6] end
    if d > 0.82 then
      -- The hazard ring: slanted stripes.
      local a = math.atan(dy, dx)
      local k = math.floor((a + math.pi) / (math.pi * 2) * 40 + (x - y) * 0.0)
      return (k % 2 == 0) and R.solar[5] or S[2]
    end
    if d > 0.78 then return S[2] end
    -- Plates: radial seams, lit toward the upper left.
    local a = math.atan(dy, dx)
    local seam = math.abs(((a + math.pi) / (math.pi * 2) * 12) % 1 - 0.5) < 0.04
    if seam then return S[3] end
    local lit = 0.5 - dx * 0.35 - dy * 0.45
    local i = 5 + (bayer(x, y) < lit and 1 or 0) + (d < 0.45 and 1 or 0)
    if d < 0.36 and d > 0.3 then return S[3] end
    return S[i]
  end)
  -- Eight rim lights; one runs around (the chase), the others glow softly.
  for i = 0, 15 do
    local a = i / 16 * math.pi * 2
    local x, y = cx + math.cos(a) * 70, cy + math.sin(a) * 20.5
    local on = (i % 8) == f
    local c = on and R.ice[7] or R.ice[4]
    K.rect(lights, x - 1, y, x + 1, y, c)
    if on then
      K.put(lights, x, y - 1, R.ice[6])
      K.put(lights, x, y + 1, R.ice[6])
    end
  end
  -- The holo emitter: a cyan disc that breathes, its rings expanding by frame.
  local breathe = 0.5 + 0.5 * math.sin(f / n * math.pi * 2)
  K.ellipse(holo, cx, cy, 22, 6.5, function(dx, dy, d, x, y)
    if d > 0.86 then return R.ice[5] end
    if bayer(x, y) < (1 - d) * (0.55 + breathe * 0.35) then return R.ice[4 + (d < 0.4 and 2 or 0)] end
  end)
  local ring = 0.4 + (f / n) * 0.6
  K.ellipse(holo, cx, cy, 22 * ring + 6, 6.5 * ring + 2, function(dx, dy, d, x, y)
    if d > 0.9 and bayer(x, y) < 0.8 - ring * 0.6 then return R.ice[6] end
  end)
  return { estructura = base, cubierta = deck, luces = lights, holo = holo }
end, 0.1)
