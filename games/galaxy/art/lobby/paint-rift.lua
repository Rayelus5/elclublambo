-- Galaxy Survivor: the lobby's key art for the Fisura de la Señal (biome «rift», 2026-11-28). Painted in code inside
-- Aseprite (editable .aseprite with named layers) and exported as PNG strips the lobby's canvas draws.
--   sky       960×360    a violet void under scanlines, torn by the Fissure: a jagged crack of white light down the sky,
--                         its edges split cyan and magenta, blocks of signal broken off it
--   breathe   960×360    the Fissure's glow and bands of static across the sky, which the lobby makes flicker
--   front     960×360    broken antenna towers (lattice, a bent top, beacons) on the left; monoliths of the signal
--                         (faceted crystal, edges lit cyan) and a tilted dish on the right
--   landmark  160×136×8  the Señal, the sector's Núcleo, colossal and far: a diamond with a mast, rings broadcast upward,
--                         its core beating, glitching into shifted slices on some frames
--   flash     48×32×6    a burst of glitch: blocks of cyan and magenta that flicker and vanish
--   rocks     40×32×3    shards of the signal adrift
--   drifter   16×16×6    a fragment of corrupted signal: a cluster of pixels that flickers
-- Run from games/galaxy:
--   aseprite -b --script-param out=art/lobby/rift --script-param web=apps/web/src/hangar/lobby-art/rift --script art/lobby/paint-rift.lua
local OUT = app.params['out']
local WEB = app.params['web']
local L = dofile(app.fs.joinPath(app.fs.filePath(debug.getinfo(1, 'S').source:sub(2)), 'lib.lua'))
local bayer, fbm, ridged, dither, hash, smoothstep = L.bayer, L.fbm, L.ridged, L.dither, L.hash, L.smoothstep

-- Ramps (BIOME_LOOK.rift: nebula #3a1050 #1f0d3a #0f0b26; stars #f0b8ff #6fe3ff #2a2050; dust #b39dff).
local VOID = { '#040309', '#070512', '#0a071a', '#0f0b26', '#150e30', '#1f0d3a', '#2a0f46', '#3a1050', '#4c1664', '#5e1e78' }
local CYAN = { '#0b2a40', '#11506a', '#1f8aa6', '#3fbfdc', '#6fe3ff', '#bff4ff', '#ffffff' }
local MAG = { '#3a0a40', '#6a1270', '#a02aa8', '#d45ad8', '#f0b8ff', '#fde6ff' }
local CRYS = { '#08061a', '#120c2e', '#1f1446', '#2e1e62', '#40297e', '#55389a', '#7050ba', '#9277d8', '#b39dff', '#dcd0ff' }
local METAL = { '#05040c', '#0c0a18', '#151226', '#1f1b34', '#2b2644', '#3a3456', '#4c456a', '#625a82' }
local STAR = { '#2a2050', '#6fe3ff', '#f0b8ff', '#ffffff' }
local BEACON = '#ff4d6d'
local OUTLINE = '#0b0c24'
local W, H = 960, 360
local GX, GY = 445, 150

-- The Fissure: a jagged line down the sky (x at each row), from the top to the horizon, left of the launch pad.
local FISSURE = {}
do
  local x = 262
  for y = 0, 300 do
    x = x + (L.noise(y / 9, 0, 401) - 0.5) * 3.2 + 0.14
    FISSURE[y] = x
  end
end
local function fissureWidth(y)
  -- Widest in the middle, closing at both ends.
  local k = y / 300
  return 1 + math.sin(k * math.pi) * 6 * (0.6 + L.noise(y / 14, 1, 403) * 0.8)
end

-- ——— The void, torn.
L.build(OUT, WEB, 'sky', W, H, 1, { 'vacio', 'fisura', 'bloques', 'estrellas' }, function(K)
  local void, rift, blocks, stars = K.layer(), K.layer(), K.layer(), K.layer()
  for y = 0, H - 1 do
    local v = y / H
    for x = 0, W - 1 do
      local u = x / W
      local e = L.glow(x, y, GX, GY + 40, 360, 220)
      local d = fbm(u * 3.6 + fbm(u * 2, v * 2, 405, 3) * 0.7, v * 3, 407, 5)
      -- The Fissure lights the void round it.
      local fx = FISSURE[math.min(300, y)] or FISSURE[300]
      local near = math.max(0, 1 - math.abs(x - fx) / 110) * smoothstep(314, 236, y)
      local t = 0.08 + v * 0.22 + d * 0.34 + e * 0.28 + near * near * 0.3
      -- Scanlines: every other row a touch darker.
      if y % 2 == 1 then t = t - 0.035 end
      K.put(void, x, y, dither(VOID, smoothstep(0.06, 1, t), x, y))
    end
  end
  -- The crack: a white core, cyan on its left edge, magenta on its right (the signal split apart), with branches.
  for y = 0, 300 do
    local fx = FISSURE[y]
    local wd = fissureWidth(y)
    for x = math.floor(fx - wd - 2), math.ceil(fx + wd + 2) do
      local dx = x - fx
      if math.abs(dx) <= wd * 0.4 then K.put(rift, x, y, CYAN[7])
      elseif math.abs(dx) <= wd * 0.75 then K.put(rift, x, y, dx < 0 and CYAN[6] or MAG[6])
      elseif math.abs(dx) <= wd then K.put(rift, x, y, dx < 0 and CYAN[5] or MAG[5])
      elseif math.abs(dx) <= wd + 2 and bayer(x, y) < 0.5 then K.put(rift, x, y, dx < 0 and CYAN[3] or MAG[3]) end
    end
  end
  for b = 0, 9 do
    local y0 = math.floor(20 + hash(b, 1, 409) * 260)
    local dir = hash(b, 2, 409) < 0.5 and -1 or 1
    local x, y = FISSURE[y0], y0
    local len = 14 + hash(b, 3, 409) * 34
    for i = 0, len do
      x = x + dir * (0.8 + L.noise(i / 4, b, 411) * 0.8)
      y = y + (L.noise(i / 5, b, 413) - 0.5) * 2.2
      K.put(rift, x, y, i < len * 0.5 and (dir < 0 and CYAN[6] or MAG[5]) or (dir < 0 and CYAN[4] or MAG[4]))
    end
  end
  -- Blocks of signal broken off the crack: small rectangles drifting away from it.
  for b = 0, 26 do
    local y = math.floor(10 + hash(b, 4, 415) * 280)
    local side = hash(b, 5, 415) < 0.5 and -1 or 1
    local x = math.floor(FISSURE[y] + side * (10 + hash(b, 6, 415) ^ 2 * 120))
    local bw, bh = 2 + math.floor(hash(b, 7, 415) * 7), 1 + math.floor(hash(b, 8, 415) * 3)
    local c = side < 0 and CYAN[4 + math.floor(hash(b, 9, 415) * 2)] or MAG[4 + math.floor(hash(b, 9, 415) * 2)]
    K.rect(blocks, x, y, x + bw - 1, y + bh - 1, c)
  end
  -- Stars, some of them crosses.
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local h = hash(x, y, 417)
      if h < 0.004 and not rift[y][x] then
        local b = hash(x, y, 419)
        K.put(stars, x, y, b > 0.9 and STAR[4] or (b > 0.6 and STAR[3] or STAR[2]))
        if b > 0.985 then for _, o in ipairs({ { -1, 0 }, { 1, 0 }, { 0, -1 }, { 0, 1 } }) do K.put(stars, x + o[1], y + o[2], STAR[1]) end end
      end
    end
  end
  return { vacio = void, fisura = rift, bloques = blocks, estrellas = stars }
end)

-- ——— The Fissure's glow, and bands of static: rows where the void shifts cyan or magenta, broken into runs.
L.build(OUT, WEB, 'breathe', W, H, 1, { 'estatica' }, function(K)
  local g = K.layer()
  for y = 0, H - 1 do
    local band = hash(math.floor(y / 3), 0, 421)
    local fx = FISSURE[math.min(300, y)]
    for x = 0, W - 1 do
      local near = math.max(0, 1 - math.abs(x - fx) / 46) * smoothstep(306, 250, y)
      if near > 0 and bayer(x, y) < near * near * 0.6 then K.put(g, x, y, x < fx and CYAN[3] or MAG[3]) end
      if band < 0.07 and y % 3 == 0 then
        local run = L.noise(x / 18, y, 423)
        if run > 0.62 then K.put(g, x, y, band < 0.035 and CYAN[2] or MAG[2]) end
        if run > 0.8 and hash(x, y, 425) < 0.3 then K.put(g, x, y, band < 0.035 and CYAN[4] or MAG[4]) end
      end
    end
  end
  return { estatica = g }
end)

-- ——— The front. Left: two lattice antenna towers, one bent and broken, with dishes, cables and red beacons. Right:
-- monoliths of the signal (tall faceted crystals, the face toward the pad lit, edges cyan) and a tilted dish.
L.build(OUT, WEB, 'front', W, H, 1, { 'torres', 'monolitos', 'luces' }, function(K)
  local towers, monos, lights = K.layer(), K.layer(), K.layer()
  -- A lattice tower: two legs converging, cross braces, its top bent by `bend` from row `kink`.
  local function tower(xb, half, top, bend, kink, seed)
    for y = top, H - 1 do
      local k = (y - top) / (H - top)
      local hw = 2 + half * k
      local off = y < kink and (kink - y) * bend or 0
      local cx = xb + off
      local l, r = math.floor(cx - hw), math.floor(cx + hw)
      K.put(towers, l, y, METAL[6])
      K.put(towers, l + 1, y, METAL[5])
      K.put(towers, r, y, METAL[4])
      K.put(towers, r - 1, y, METAL[3])
      -- Cross braces every 12 rows: an X between the legs.
      local p = (y - top) % 14
      local f = p / 14
      local x1 = math.floor(l + (r - l) * f)
      local x2 = math.floor(r - (r - l) * f)
      K.put(towers, x1, y, METAL[5])
      K.put(towers, x2, y, METAL[4])
      if p == 0 then for x = l, r do K.put(towers, x, y, METAL[5]) end end
    end
    -- Beacons at the top and halfway.
    for _, by in ipairs({ top, math.floor((top + H) / 2) }) do
      local off = by < kink and (kink - by) * bend or 0
      K.put(lights, xb + off, by - 1, BEACON)
      K.put(lights, xb + off - 1, by - 1, '#ff9aae')
    end
  end
  tower(170, 26, 96, 0, 0, 1)
  tower(312, 20, 150, 0.55, 196, 2)
  -- Dishes on the first tower.
  for _, d in ipairs({ { 150, 168, -1 }, { 192, 214, 1 } }) do
    K.ellipse(towers, d[1], d[2], 12, 7, function(dx, dy, dd, x, y)
      if dx * d[3] > 0.25 then return nil end
      return dither(METAL, 0.55 - dd * 0.3 + (d[3] < 0 and 0.15 or 0), x, y)
    end)
  end
  -- Cables sagging between the towers.
  for i = 0, 140 do
    local k = i / 140
    local x = 170 + (312 + 0.55 * 46 - 170) * k
    local y = 118 + (176 - 118) * k + math.sin(k * math.pi) * 22
    K.put(towers, x, y, METAL[3])
  end
  -- The monoliths: tall prisms with a pointed top, two faces (lit toward the pad, dark), a cyan edge, glyphs.
  local function monolith(cx, top, half, tilt)
    for y = top, H - 1 do
      local k = math.min(1, (y - top) / (half * 1.6))
      local hw = half * k
      local x0 = cx + (y - top) * tilt
      for x = math.floor(x0 - hw), math.ceil(x0 + hw) do
        local f = (x - (x0 - hw)) / math.max(1, 2 * hw)
        local litFace = f < 0.45
        local t = litFace and 0.56 - f * 0.3 or 0.24 - (f - 0.45) * 0.2
        t = t - (y - top) / 900
        K.put(monos, x, y, dither(CRYS, t, x, y))
        if math.abs(f - 0.45) < 0.03 then K.put(monos, x, y, CYAN[5]) end
        -- Glyphs of the signal on the lit face.
        if litFace and y % 13 < 3 and hash(math.floor(x / 3), math.floor(y / 13), 431 + cx) < 0.16 and f > 0.14 and f < 0.38 then
          K.put(lights, x, y, CYAN[5])
        end
      end
      if y == top then K.put(lights, x0, y - 1, CYAN[7]) end
    end
  end
  monolith(640, 96, 26, 0.04)
  monolith(588, 170, 16, -0.03)
  monolith(714, 156, 18, 0.07)
  monolith(560, 246, 10, -0.06)
  -- Rubble along the foot.
  for x = 0, W - 1 do
    local hgt = math.max(L.glow(x, 360, 240, 360, 170, 30), L.glow(x, 360, 660, 360, 190, 30)) * 26 + (fbm(x / 14, 1, 433, 3) - 0.5) * 6
    for y = math.floor(H - hgt), H - 1 do
      if hgt > 2 then K.put(monos, x, y, dither(CRYS, 0.14 + (y == math.floor(H - hgt) and 0.25 or 0), x, y)) end
    end
  end
  K.outline(monos, lights, OUTLINE)
  return { torres = towers, monolitos = monos, luces = lights }
end)

-- ——— The Señal: a colossal diamond with a mast, far away. Its core beats cyan to white, rings broadcast upward from it,
-- and on frames 3 and 6 it glitches: slices shift sideways, split cyan and magenta. 8 frames.
L.build(OUT, WEB, 'landmark', 160, 136, 8, { 'anillos', 'senal', 'nucleo' }, function(K, f, n)
  local rings, body, core = K.layer(), K.layer(), K.layer()
  local cx, cy = 80, 84
  -- Rings broadcast upward: arcs above the diamond, moving out with each frame.
  for i = 0, 2 do
    local r = 34 + ((f / n + i / 3) % 1) * 46
    local fade = 1 - ((f / n + i / 3) % 1)
    for a = 0, 180 do
      local ang = math.pi + a / 180 * math.pi
      local x, y = cx + math.cos(ang) * r, cy + math.sin(ang) * r * 0.85
      if math.abs(math.cos(ang)) < 0.92 and bayer(x, y) < fade then K.put(rings, x, y, fade > 0.6 and CYAN[6] or CYAN[4]) end
    end
  end
  -- The diamond: |dx| + |dy| <= 36, lit from the upper left, facets along its diagonals.
  for y = cy - 40, cy + 40 do
    for x = cx - 40, cx + 40 do
      local dx, dy = x + 0.5 - cx, y + 0.5 - cy
      local dd = math.abs(dx) + math.abs(dy) * 1.05
      if dd <= 38 then
        local facet = (dx < 0 and 0.18 or 0) + (dy < 0 and 0.12 or -0.04)
        local t = 0.3 + facet + (1 - dd / 38) * 0.12
        local c = dither(CRYS, t, x, y)
        if dd > 36.5 then c = CRYS[9] end
        if math.abs(dx) < 0.6 or math.abs(dy) < 0.6 then c = dither(CRYS, t + 0.12, x, y) end
        K.put(body, x, y, c)
      end
    end
  end
  -- The mast and its tip.
  for y = cy - 66, cy - 37 do
    for x = cx - 1, cx + 1 do K.put(body, x, y, x == cx - 1 and METAL[8] or METAL[6]) end
  end
  K.put(core, cx, cy - 68, f % 2 == 0 and CYAN[7] or BEACON)
  K.put(core, cx, cy - 67, CYAN[6])
  -- The core beats.
  local beat = 0.5 + 0.5 * math.sin(f / n * math.pi * 2)
  local cr = 7 + math.floor(beat * 2)
  for y = cy - cr, cy + cr do
    for x = cx - cr, cx + cr do
      local dd = math.abs(x + 0.5 - cx) + math.abs(y + 0.5 - cy)
      if dd <= cr then K.put(core, x, y, dd < cr * 0.4 and CYAN[7] or (dd < cr * 0.75 and CYAN[6] or CYAN[4])) end
    end
  end
  K.outline(body, rings, OUTLINE)
  -- The glitch: on frames 3 and 6, slices of the diamond shift sideways, cyan and magenta ghosts split off.
  if f == 3 or f == 6 then
    local shifted = K.layer()
    for y = 0, 135 do
      local slice = hash(math.floor(y / 5), f, 441)
      local dx = slice < 0.3 and (f == 3 and 6 or -8) or (slice > 0.85 and (f == 3 and -4 or 5) or 0)
      for x = 0, 159 do
        local c = core[y][x] or body[y][x]
        if c then
          K.put(shifted, x + dx, y, c)
          if dx ~= 0 then
            K.put(rings, x + dx - 2, y, CYAN[5])
            K.put(rings, x + dx + 2, y, MAG[5])
          end
        end
      end
    end
    return { anillos = rings, senal = shifted }
  end
  return { anillos = rings, senal = body, nucleo = core }
end, 0.13)

-- ——— A burst of glitch: blocks of cyan and magenta that flicker and vanish. 6 frames.
L.build(OUT, WEB, 'flash', 48, 32, 6, { 'fallo' }, function(K, f)
  local g = K.layer()
  local n = ({ 6, 10, 8, 5, 3, 1 })[f + 1]
  for i = 0, n - 1 do
    local x = math.floor(hash(i, f, 451) * 40)
    local y = math.floor(hash(i, f, 453) * 28)
    local bw = 2 + math.floor(hash(i, f, 455) * 10)
    local c = hash(i, f, 457) < 0.5 and CYAN[5 + (f < 2 and 1 or 0)] or MAG[5]
    K.rect(g, x, y, math.min(47, x + bw), y, c)
    if hash(i, f, 459) < 0.4 then K.rect(g, x + 1, y + 1, math.min(47, x + bw - 2), y + 1, c) end
  end
  return { fallo = g }
end, 0.07)

-- ——— Shards of the signal adrift: faceted crystal, an edge lit cyan. A strip of 3 variants.
L.build(OUT, WEB, 'rocks', 40, 32, 3, { 'cristal', 'filo' }, function(K, f)
  local c, e = K.layer(), K.layer()
  local sizes = { 13, 9, 6 }
  local r = sizes[f + 1]
  for y = 0, 31 do
    for x = 0, 39 do
      local dx, dy = (x + 0.5 - 20) / r, (y + 0.5 - 16) / (r * 0.8)
      local d = math.abs(dx) * (0.8 + hash(f, 1, 461) * 0.4) + math.abs(dy)
      if d <= 1 then
        local litFace = dx < 0.1
        K.put(c, x, y, dither(CRYS, litFace and 0.55 - d * 0.2 or 0.22, x, y))
        if math.abs(dx - 0.1) < 0.1 then K.put(e, x, y, CYAN[5]) end
      end
    end
  end
  K.outline(c, e, OUTLINE)
  return { cristal = c, filo = e }
end)

-- ——— A fragment of corrupted signal: a cluster of pixels that flickers between cyan and magenta. 6 frames.
L.build(OUT, WEB, 'drifter', 16, 16, 6, { 'fragmento' }, function(K, f)
  local g = K.layer()
  for i = 0, 13 do
    local x = 4 + math.floor(hash(i, 1, 471) * 8)
    local y = 4 + math.floor(hash(i, 2, 471) * 8)
    if hash(i, f, 473) < 0.75 then
      local c = (hash(i, f, 475) < 0.5) and CYAN[5] or MAG[5]
      K.put(g, x, y, c)
      if hash(i, 3, 471) < 0.3 then K.put(g, x + 1, y, c) end
    end
  end
  K.put(g, 8, 8, f % 3 == 0 and CYAN[7] or CYAN[6])
  return { fragmento = g }
end, 0.1)
