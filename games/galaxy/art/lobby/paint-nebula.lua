-- Galaxy Survivor: the lobby's key art for the Nebulosa Exterior (biome «nebula», 2026-11-28). Painted in code inside
-- Aseprite, saved as editable .aseprite files with named layers and exported as PNG strips the lobby's canvas draws.
--   sky       960×360    the deep: one dithered cloud field, dust lanes, the pink emission behind the probe, stars
--   pillars   960×360    dust pillars that frame the launch pad, lit across toward the glow, with wisps at their tips
--   landmark  104×104×8  the sector's Núcleo, the Colmena, colossal and far: its cells light in a wave, its core beats
--   flash     64×48×6    violet lightning deep in the clouds (the director fires it now and then)
--   rocks     40×32×3    foreground rocks, three of them, rim-lit from the glow
-- Run from games/galaxy:
--   aseprite -b --script-param out=art/lobby/nebula --script-param web=apps/web/src/hangar/lobby-art/nebula --script art/lobby/paint-nebula.lua
local OUT = app.params['out']
local WEB = app.params['web']
local L = dofile(app.fs.joinPath(app.fs.filePath(debug.getinfo(1, 'S').source:sub(2)), 'lib.lua'))
local bayer, fbm, ridged, noise, dither, hash = L.bayer, L.fbm, L.ridged, L.noise, L.dither, L.hash

-- Ramps, dark to light, hue-shifted (BIOME_LOOK.nebula: #251d5a #171845 #0d1534; stars #bfe3ff #8890c4).
local SKY = { '#03040c', '#05060f', '#070a1c', '#0b0e26', '#0d1534', '#12133d', '#171845', '#1e1a52', '#251d5a', '#31236e', '#3f2b85', '#53379e', '#6a46b8' }
local EMIS = { '#2a1040', '#45185a', '#6a2474', '#93318a', '#c04a9c', '#e070b0', '#f59ac6', '#ffc6dc', '#fff0f6' }
local DUST = { '#04040d', '#07071a', '#0c0b24', '#141232', '#1d1842', '#28204f' }
local PIL = { '#04040d', '#07071a', '#0c0b24', '#141232', '#1d1842', '#2a1f52', '#432463', '#6a2a7e', '#a8409a' }
local RIM = { '#3a1a5a', '#6a2a7e', '#a8409a', '#e06aa8', '#ffa4c8', '#ffe0ec' }
local STAR = { '#2a2f5e', '#8890c4', '#bfe3ff', '#f3f5ff' }
local OUTLINE = '#0b0c24'

local W, H = 960, 360
-- The glow sits behind the launch pad: the panorama's x 445 is the middle of the 640-wide view.
local GX, GY = 445, 150

local function glow(x, y)
  local ex, ey = (x - GX) / 300, (y - GY) / 165
  local e = 1 - math.sqrt(ex * ex + ey * ey)
  return e > 0 and e * e or 0
end
local function smoothstep(a, b, t)
  t = math.max(0, math.min(1, (t - a) / (b - a)))
  return t * t * (3 - 2 * t)
end

-- ——— The deep: one continuous cloud field (no hard edges: every step between shades is dithered), dark dust lanes,
-- the pink emission round the glow with brighter filaments, and painted stars.
L.build(OUT, WEB, 'sky', W, H, 1, { 'nubes', 'emision', 'estrellas' }, function(K)
  local clouds, emis, stars = K.layer(), K.layer(), K.layer()
  local density = {}
  for y = 0, H - 1 do
    density[y] = {}
    local v = y / H
    for x = 0, W - 1 do
      local u = x / W
      local wx = fbm(u * 3.1, v * 2.2, 11, 3)
      local wy = fbm(u * 3.1 + 5.2, v * 2.2 + 1.7, 12, 3)
      local d = fbm(u * 4.2 + wx * 1.7, v * 3.4 + wy * 1.7, 13, 6)
      local band = 1 - math.min(1, math.abs(v - 0.52 - (u - 0.5) * 0.22) * 1.7)
      local lane = ridged(u * 5.5 + wx * 1.2, v * 4.5 + wy * 1.2, 21, 4)
      local e = glow(x, y)
      local vig = math.min(1, math.abs(u - 0.46) * 1.1 + math.abs(v - 0.5) * 0.9)
      local t = d * (0.55 + 0.7 * band) - lane * 0.28 + e * 0.3 - vig * 0.35
      density[y][x] = t
      K.put(clouds, x, y, dither(SKY, smoothstep(0.08, 0.78, t), x, y))
      -- The emission: soft, its edge dithered into the clouds; filaments brighter, the core never blown out.
      local fil = ridged(u * 9 + wx, v * 7 + wy, 41, 3)
      local em = e * (0.45 + fil * 0.8) * (0.3 + d) - lane * e * 0.5
      local a = smoothstep(0.06, 0.3, em)
      if a > 0 and bayer(x, y) < a then K.put(emis, x, y, dither(EMIS, math.min(0.78, (em - 0.06) * 1.5), x, y)) end
    end
  end
  -- Stars: more in the gaps, fewer in the thick of the clouds, a few bright ones with a cross.
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local h = hash(x, y, 99)
      local thick = math.max(0, density[y][x])
      if h < 0.004 * (1 - math.min(0.85, thick)) then
        local b = hash(x, y, 7)
        K.put(stars, x, y, b > 0.92 and STAR[4] or (b > 0.6 and STAR[3] or STAR[2]))
        if b > 0.985 then
          K.put(stars, x - 1, y, STAR[2]); K.put(stars, x + 1, y, STAR[2])
          K.put(stars, x, y - 1, STAR[2]); K.put(stars, x, y + 1, STAR[2])
          if b > 0.995 then
            K.put(stars, x - 2, y, STAR[1]); K.put(stars, x + 2, y, STAR[1])
            K.put(stars, x, y - 2, STAR[1]); K.put(stars, x, y + 2, STAR[1])
          end
        end
      end
    end
  end
  return { nubes = clouds, emision = emis, estrellas = stars }
end)

-- ——— The pillars: dust columns rising from below that frame the launch pad. Each is a volume: dark at its back,
-- lit across toward the glow (dithered), a bright rim on the lit edge and on its rounded tip, folds of noise inside,
-- and wisps blown off its tip toward the light.
local PILLARS = {
  { x = 276, top = 104, w = 44, seed = 3 },
  { x = 352, top = 206, w = 17, seed = 5 },
  { x = 618, top = 88, w = 52, seed = 7 },
  { x = 548, top = 214, w = 15, seed = 9 },
}
L.build(OUT, WEB, 'pillars', W, H, 1, { 'columnas', 'borde', 'vapor' }, function(K)
  local body, rim, wisps = K.layer(), K.layer(), K.layer()
  local mask = K.layer()
  for _, p in ipairs(PILLARS) do
    for y = p.top - 16, H - 1 do
      local k = math.max(0, (y - p.top) / (H - p.top))
      local wy = p.w * (0.3 + 0.7 * k ^ 0.5)
      local cx = p.x + math.sin(y / 41 + p.seed) * 7 + (fbm(y / 70, p.seed, 50 + p.seed, 3) - 0.5) * 22
      for x = math.floor(cx - wy - 12), math.ceil(cx + wy + 12) do
        local dx = (x - cx) / wy
        local n = fbm(x / 18, y / 18, 60 + p.seed, 4)
        local field = 1 - math.abs(dx) + (n - 0.5) * 0.7
        -- A rounded tip: the field also falls off near the top.
        local tip = (y - p.top + 14) / 14 - (dx * dx) * 0.8 + (n - 0.5) * 1.2
        if field > 0 and tip > 0 and y >= 0 then mask[y][x] = { p = p, dx = dx, n = n, k = k, cx = cx, w = wy } end
      end
    end
  end
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local c = mask[y][x]
      if c then
        local toward = (GX - c.cx) > 0 and 1 or -1
        local across = math.max(0, math.min(1, (c.dx * toward + 1) / 2))
        local fold = ridged(x / 14, y / 30, 70 + c.p.seed, 3)
        local t = 0.08 + across ^ 1.6 * 0.55 + fold * 0.12 + c.n * 0.1 - c.k * 0.18
        K.put(body, x, y, dither(PIL, t, x, y))
        local litEdge = not mask[y][x + toward]
        local topEdge = not (mask[y - 1] and mask[y - 1][x])
        if (litEdge and across > 0.5) or (topEdge and across > 0.25) then
          K.put(rim, x, y, dither(RIM, 0.62 + (topEdge and 0.18 or 0) - c.k * 0.55, x, y))
        elseif mask[y][x + toward] and not mask[y][x + 2 * toward] and across > 0.5 and bayer(x, y) < 0.6 - c.k then
          K.put(rim, x, y, RIM[3])
        end
      end
    end
  end
  for _, p in ipairs(PILLARS) do
    for i = 0, 34 do
      local x = p.x + (hash(i, p.seed, 77) - 0.5) * p.w * 1.1
      local y = p.top - 4 - hash(i, p.seed, 78) * 20
      local len = 3 + math.floor(hash(i, p.seed, 79) * 6)
      local dir = (GX - x) > 0 and 1 or -1
      for j = 0, len do
        if j < 2 or bayer(math.floor(x + j * dir), math.floor(y - j * 0.35)) < 0.7 - j / (len + 1) then
          K.put(wisps, x + j * dir, y - j * 0.35, j == 0 and RIM[3] or RIM[2])
        end
      end
    end
  end
  return { columnas = body, borde = rim, vapor = wisps }
end)

-- ——— The landmark: the Colmena, the sector's Núcleo, colossal and far away. The same creature as in the arena (an
-- orb of hexagonal cells, a burning core, three cracks of the Static), on a sphere: cells shrink toward the limb,
-- light from the top left, the glow's pink on its lower limb, the haze of distance over it. A wave of light runs
-- through the cells and the core beats. 8 frames.
L.build(OUT, WEB, 'landmark', 104, 104, 8, { 'colmena', 'celdas', 'nucleo' }, function(K, f, n)
  local orb, cells, core = K.layer(), K.layer(), K.layer()
  local cx, cy, R = 52, 52, 44
  local HULL = { '#0a0820', '#110d2c', '#191338', '#221a46', '#2d2256', '#3a2c68', '#4b387e', '#5e4694' }
  local BIO = { '#2a1a4a', '#4a2a7a', '#7a3ec0', '#b06ae0', '#e0a8ff', '#fff0ff' }
  local HOT = { '#6a2474', '#c04a9c', '#ff9ac4', '#ffe0ec', '#ffffff' }
  local wave = f / n
  local beat = 0.5 + 0.5 * math.sin(wave * math.pi * 2)
  for y = cy - R - 1, cy + R + 1 do
    for x = cx - R - 1, cx + R + 1 do
      local dx, dy = (x + 0.5 - cx) / R, (y + 0.5 - cy) / R
      local r2 = dx * dx + dy * dy
      if r2 <= 1 then
        local dz = math.sqrt(1 - r2)
        -- Light from the top left (and a pink bounce from the glow at the lower left).
        local lit = (-dx * 0.55 - dy * 0.6 + dz * 0.55)
        local bounce = math.max(0, -dx * 0.6 + dy * 0.7) * (1 - dz) * 1.4
        -- Hex cells on the sphere: (longitude, latitude) tiled; smaller toward the limb by projection.
        local lon = math.atan(dx, dz) * 7.5
        local lat = math.asin(dy) * 7.5
        local row = math.floor(lat)
        local col = math.floor(lon + (row % 2) * 0.5)
        local fx, fy = (lon + (row % 2) * 0.5) - col, lat - row
        local wall = fx < 0.16 or fy < 0.2 or (math.abs(fx - 0.5) * 0.9 + fy) > 1.05
        local edge = r2 > 0.9
        local haze = r2 > 0.8 and 0.12 or 0
        if wall or edge then
          K.put(orb, x, y, dither(HULL, 0.08 + lit * 0.4 + haze, x, y))
        else
          K.put(orb, x, y, dither(HULL, 0.28 + lit * 0.55 + haze, x, y))
          -- The wave: cells light in turn from the core outward.
          local ring = math.sqrt(r2)
          local phase = (ring * 1.4 - wave + (hash(col, row, 5) * 0.15)) % 1
          if phase < 0.14 then
            K.put(cells, x, y, dither(BIO, 0.45 + (0.14 - phase) * 3.5 - ring * 0.25, x, y))
          elseif hash(col, row, 6) > 0.86 then
            K.put(cells, x, y, dither(BIO, 0.25 + lit * 0.2, x, y))
          end
        end
        if bounce > 0.25 and bayer(x, y) < bounce - 0.25 then K.put(cells, x, y, dither(RIM, 0.3 + bounce * 0.3, x, y)) end
        -- Three cracks of the Static from the core.
        local ang = math.atan(dy, dx)
        for _, a in ipairs({ 0.4, 2.5, 4.3 }) do
          local da = math.abs(((ang - a + math.pi * 3) % (math.pi * 2)) - math.pi)
          local jag = (math.floor(math.sqrt(r2) * 20) % 3 == 0) and 0.05 or 0
          if da < 0.045 + jag and r2 < 0.75 and r2 > 0.04 then K.put(core, x, y, dither(HOT, 0.75 - math.sqrt(r2) * 0.7 + beat * 0.15, x, y)) end
        end
      end
    end
  end
  -- The core: it swells and fades with the beat.
  local cr = 7 + beat * 3
  K.ellipse(core, cx, cy, cr, cr, function(dx, dy, d, x, y)
    return dither(HOT, 1 - d * 0.9 + beat * 0.1, x, y)
  end)
  K.outline(orb, cells, OUTLINE)
  return { colmena = orb, celdas = cells, nucleo = core }
end, 0.18)

-- ——— Lightning deep in the clouds: a branching bolt that strikes and fades. 6 frames.
L.build(OUT, WEB, 'flash', 64, 48, 6, { 'rayo' }, function(K, f)
  local bolt = K.layer()
  local C = { '#5a43d6', '#9b86ff', '#d6ccff', '#ffffff' }
  if f >= 4 then
    -- Afterglow: only a dim trace.
    for i = 0, 40 do
      local x, y = 8 + hash(i, f, 1) * 48, 4 + hash(i, f, 2) * 40
      if bayer(math.floor(x), math.floor(y)) < 0.2 then K.put(bolt, x, y, C[1]) end
    end
    return { rayo = bolt }
  end
  local x, y = 14 + hash(f, 1, 3) * 6, 2
  local bright = f == 1 and 4 or (f == 0 and 3 or 2)
  while y < 46 do
    local nx = x + (hash(math.floor(y), f, 9) - 0.45) * 10
    local ny = y + 3 + hash(math.floor(y), f, 10) * 4
    K.line(bolt, x, y, nx, ny, C[bright])
    K.line(bolt, x + 1, y, nx + 1, ny, C[math.max(1, bright - 2)])
    if hash(math.floor(y), f, 11) > 0.7 then
      local bx, by = nx, ny
      for _ = 1, 3 do
        local tx, ty = bx + (hash(math.floor(bx), math.floor(by), 12) - 0.2) * 9, by + 3
        K.line(bolt, bx, by, tx, ty, C[math.max(1, bright - 1)])
        bx, by = tx, ty
      end
    end
    x, y = nx, ny
  end
  return { rayo = bolt }
end, 0.07)

-- ——— Foreground rocks: three silhouettes with a rim of the glow's light and a few craters (a strip of 3 variants).
L.build(OUT, WEB, 'rocks', 40, 32, 3, { 'roca', 'borde' }, function(K, f)
  local rock, rim = K.layer(), K.layer()
  local sizes = { { 18, 13 }, { 13, 10 }, { 9, 7 } }
  local rx, ry = sizes[f + 1][1], sizes[f + 1][2]
  K.ellipse(rock, 20, 16, rx, ry, function(dx, dy, d, x, y)
    local bump = fbm(x / 5, y / 5, 30 + f, 3)
    if d > 0.82 + (bump - 0.5) * 0.45 then return nil end
    local lit = dx * 0.5 - dy * 0.5 + (bump - 0.5) * 0.6
    local crater = noise(x / 3, y / 3, 40 + f) > 0.78
    return dither(DUST, 0.35 + lit * 0.5 - (crater and 0.25 or 0), x, y)
  end)
  for y = 0, 31 do
    for x = 0, 39 do
      if rock[y][x] and not (rock[y][x + 1]) then K.put(rim, x, y, RIM[4]) end
      if rock[y][x] and not (rock[y - 1] and rock[y - 1][x]) and x > 20 then K.put(rim, x, y, RIM[3]) end
    end
  end
  K.outline(rock, rim, OUTLINE)
  return { roca = rock, borde = rim }
end)
