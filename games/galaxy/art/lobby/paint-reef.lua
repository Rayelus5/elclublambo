-- Galaxy Survivor: the lobby's key art for the Arrecife Hueco (biome «reef», 2026-11-28). Painted in code inside
-- Aseprite (editable .aseprite with named layers) and exported as PNG strips the lobby's canvas draws.
--   sky       960×360    the deep: violet clouds over a teal abyss, caustic webs of light, and the hollow reef on the
--                         horizon (a colossal coral mass full of holes, dotted with living lights)
--   breathe   960×360    shafts of pale light falling from above, which the lobby makes breathe
--   front     960×360    coral groves framing the launch pad: branching coral lit toward the pad, sea fans, glowing polyps
--   landmark  176×136×8  the Anémona, the sector's Núcleo, colossal and far: tentacles swaying, their tips pulsing
--   flash     40×40×6    a bioluminescent pulse: a ring of spores that opens and fades
--   rocks     40×32×3    coral fragments adrift, with polyps
--   drifter   20×28×6    a medusa: its bell beats, its tentacles trail
-- Run from games/galaxy:
--   aseprite -b --script-param out=art/lobby/reef --script-param web=apps/web/src/hangar/lobby-art/reef --script art/lobby/paint-reef.lua
local OUT = app.params['out']
local WEB = app.params['web']
local L = dofile(app.fs.joinPath(app.fs.filePath(debug.getinfo(1, 'S').source:sub(2)), 'lib.lua'))
local bayer, fbm, ridged, dither, hash, smoothstep = L.bayer, L.fbm, L.ridged, L.dither, L.hash, L.smoothstep

-- Ramps (BIOME_LOOK.reef: nebula #3a1a4c #16304a #0c2230; stars #ffd6e6 #5fc9bb #2a2f5e).
local DEEP = { '#030410', '#050818', '#070c1e', '#091326', '#0c1b2e', '#0c2230', '#10293a', '#163345', '#1b3f52' }
local VIOLET = { '#0a0820', '#150d30', '#22123e', '#2f1748', '#3a1a4c', '#4b2160', '#5e2a74' }
local TEAL = { '#0c2230', '#12403f', '#1b6258', '#2a8a78', '#5fc9bb', '#a6ffd9', '#e6fff6' }
local CORAL = { '#12061c', '#22082e', '#3a0d40', '#5a1452', '#7e1f62', '#a83070', '#d04a82', '#f2789e', '#ffb0c4', '#ffe2ea' }
local FAN = { '#071420', '#0d2532', '#143a46', '#1f5560', '#2f7a7e', '#4ba39c', '#7fd0bf' }
local GLOWP = { '#ff6b9a', '#ffb0c4', '#ffe2ea', '#ffffff' }
local GLOWT = { '#5fc9bb', '#a6ffd9', '#e6fff6', '#ffffff' }
local STAR = { '#2a2f5e', '#5fc9bb', '#ffd6e6', '#ffffff' }
local OUTLINE = '#0b0c24'
local W, H = 960, 360
local GX, GY = 445, 150

-- The hollow reef's chimneys (x, top, half-width) and arches cut through it (x, y, rx, ry).
local CHIMNEYS = { { 96, 206, 9 }, { 300, 196, 11 }, { 330, 222, 7 }, { 610, 188, 12 }, { 640, 214, 8 }, { 858, 204, 10 } }
local ARCHES = { { 180, 300, 34, 26 }, { 520, 296, 42, 30 }, { 790, 306, 30, 22 } }

-- ——— The deep.
L.build(OUT, WEB, 'sky', W, H, 1, { 'abismo', 'nubes', 'causticas', 'arrecife', 'luces' }, function(K)
  local deep, clouds, caustic, reef, lights = K.layer(), K.layer(), K.layer(), K.layer(), K.layer()
  for y = 0, H - 1 do
    local v = y / H
    for x = 0, W - 1 do
      local u = x / W
      local e = L.glow(x, y, GX, GY + 50, 330, 220)
      local d = fbm(u * 3, v * 2.6, 201, 5)
      K.put(deep, x, y, dither(DEEP, smoothstep(0.05, 1, 0.12 + v * 0.42 + d * 0.22 + e * 0.32), x, y))
      -- Violet clouds, thickest up high.
      local c = fbm(u * 4.2 + fbm(u * 2, v * 2, 203, 3) * 0.8, v * 3.4, 205, 5)
      local ca = smoothstep(0.42, 0.78, c) * (1 - v * 0.9)
      if ca > 0 and bayer(x, y) < ca * 1.4 then K.put(clouds, x, y, dither(VIOLET, 0.25 + ca * 0.8 + e * 0.3, x, y)) end
      -- Caustic webs: thin bright filaments, as if light came through water far above.
      local w1 = ridged(u * 11 + fbm(u * 3, v * 3, 207, 2) * 1.5, v * 7, 209, 3)
      local wa = smoothstep(0.83, 0.97, w1) * smoothstep(0.75, 0.15, v)
      if wa > 0 and bayer(x, y) < wa * 0.45 then K.put(caustic, x, y, dither(TEAL, 0.35 + wa * 0.5, x, y)) end
    end
  end
  -- The hollow reef on the horizon: a long, far mass of coral, hazed into the deep, riddled with small pores you see
  -- the abyss through, its ragged top lit teal, dotted with living lights.
  for x = 0, W - 1 do
    local u = x / W
    local top = 268 + (fbm(u * 7, 1, 211, 4) - 0.5) * 40 + math.sin(u * 9.4) * 8
    -- Chimneys rising from the mass.
    for _, ch in ipairs(CHIMNEYS) do
      local dx = math.abs(x - ch[1]) / ch[3]
      if dx < 1 then top = math.min(top, ch[2] + dx * dx * 30) end
    end
    for y = math.floor(top), H - 1 do
      local v = y / H
      local pore = ridged(u * 70, v * 22, 213, 2)
      local depth = (y - top) / 50
      local arch = false
      for _, ar in ipairs(ARCHES) do
        local ax, ay = (x - ar[1]) / ar[3], (y - ar[2]) / ar[4]
        if ax * ax + ay * ay < 1 and y < ar[2] + ar[4] * 0.6 then arch = ax * ax + ay * ay end
      end
      if arch and arch > 0.86 then K.put(reef, x, y, dither(FAN, 0.55, x, y)) end
      -- Through an arch, the glow of the deep beyond.
      if arch and arch <= 0.86 and bayer(x, y) < (1 - arch) * 0.5 then K.put(reef, x, y, dither(TEAL, 0.2 + (1 - arch) * 0.35, x, y)) end
      if not arch and (pore < 0.86 or depth < 0.08) then
        local t = 0.12 + math.min(1, depth) * 0.08 + (fbm(u * 40, v * 30, 215, 2) - 0.5) * 0.1
        K.put(reef, x, y, dither(FAN, t, x, y))
        if y - top < 1.5 then K.put(reef, x, y, dither(FAN, 0.5, x, y)) end
        if hash(x, y, 217) < 0.003 then K.put(lights, x, y, hash(x, y, 219) < 0.5 and GLOWP[1] or GLOWT[1]) end
      end
    end
  end
  for y = 0, 230 do
    for x = 0, W - 1 do
      local h = hash(x, y, 221)
      if h < 0.0035 and not clouds[y][x] then
        local b = hash(x, y, 223)
        K.put(lights, x, y, b > 0.9 and STAR[4] or (b > 0.5 and STAR[3] or STAR[2]))
      end
    end
  end
  return { abismo = deep, nubes = clouds, causticas = caustic, arrecife = reef, luces = lights }
end)

-- ——— Shafts of light falling from above (to the right), faint, with spores caught in them.
L.build(OUT, WEB, 'breathe', W, H, 1, { 'haces' }, function(K)
  local shafts = K.layer()
  local ca, sa = math.cos(0.32), math.sin(0.32)
  for y = 0, 300 do
    for x = 0, W - 1 do
      local p = x * ca - y * sa
      local band = L.noise(p / 22, 0, 231)
      local strength = smoothstep(0.62, 0.92, band) * (1 - y / 300) ^ 1.6
      if strength > 0 and bayer(x, y) < strength * 0.16 then K.put(shafts, x, y, dither(TEAL, 0.45 + strength * 0.4, x, y)) end
      if strength > 0.2 and hash(x, y, 233) < 0.004 then K.put(shafts, x, y, TEAL[7]) end
    end
  end
  return { haces = shafts }
end)

-- ——— Coral groves framing the pad. Every shape is a body of pixels with a normal, shaded toward the light behind
-- the pad: brain-coral mounds at the foot (grooved), tube sponges (open, glowing mouths), bushy branching coral (knobby
-- tips with polyps) and sea fans behind (a filled lattice). Depth-buffered, so nearer limbs cover farther ones.
L.build(OUT, WEB, 'front', W, H, 1, { 'abanicos', 'coral', 'polipos' }, function(K)
  local fans, coral, polyps = K.layer(), K.layer(), K.layer()
  local buf = K.layer()
  local function stamp(cx, cy, rx, ry, kind, z0)
    for y = math.floor(cy - ry), math.ceil(cy + ry) do
      for x = math.floor(cx - rx), math.ceil(cx + rx) do
        local dx, dy = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
        local d2 = dx * dx + dy * dy
        if d2 <= 1 and y >= 0 and y < H and x >= 0 and x < W then
          local z = math.sqrt(1 - d2) + (z0 or 0)
          local prev = buf[y][x]
          if not prev or prev.z < z then buf[y][x] = { z = z, nx = dx, ny = dy, kind = kind } end
        end
      end
    end
  end
  local tips = {}
  local function branch(x, y, angle, len, r, depth, seed, z0)
    local steps = math.max(2, math.floor(len))
    local a = angle
    for i = 0, steps do
      a = a + (L.noise(i * 0.1, seed, 241) - 0.5) * 0.1
      x = x + math.cos(a)
      y = y + math.sin(a)
      stamp(x, y, r, r, 'branch', z0)
    end
    if depth <= 0 or r < 1.6 then
      stamp(x, y, r + 0.8, r + 0.8, 'branch', z0 + 0.1)
      tips[#tips + 1] = { x = math.floor(x), y = math.floor(y) }
      return
    end
    local n = 2 + (hash(seed, depth, 243) < 0.25 and 1 or 0)
    for j = 1, n do
      -- Antler-like: the limbs part a little and bend back toward the light above.
      local spread = (j - (n + 1) / 2) * (0.62 + hash(seed, j, 245) * 0.3)
      local na = a + spread
      na = na + (-math.pi / 2 - na) * 0.3
      branch(x, y, na, len * (0.74 + hash(seed, j, 247) * 0.16), r * 0.74, depth - 1, seed * 7 + j, z0)
    end
  end
  -- Sea fans behind: a filled fan with a lattice of holes, its ribs brighter.
  local function fan(cx, cy, rad, tilt)
    for y = math.floor(cy - rad), math.floor(cy) do
      for x = math.floor(cx - rad), math.ceil(cx + rad) do
        local dx, dy = x - cx, (y - cy) / 0.9
        local d = math.sqrt(dx * dx + dy * dy)
        local a = math.atan(dy, dx) + math.pi / 2 - tilt
        if d < rad * (0.86 + L.noise(a * 4, 0, 249) * 0.14) and math.abs(a) < 1.15 then
          local rib = math.abs(((a * 13) % 1) - 0.5) < 0.12
          local ring = math.abs(((d / 5) % 1) - 0.5) < 0.14
          if rib or ring or bayer(x, y) < 0.2 then
            K.put(fans, x, y, dither(FAN, 0.22 + (rib and 0.18 or 0.08) + (1 - d / rad) * 0.1 + (x < GX and 0.06 or 0), x, y))
          end
        end
      end
    end
  end
  fan(150, 300, 84, -0.35)
  fan(774, 288, 90, 0.4)
  fan(352, 330, 46, 0.25)
  -- Brain-coral mounds at the foot.
  stamp(236, 372, 96, 58, 'brain', 0)
  stamp(150, 382, 60, 44, 'brain', 0)
  stamp(668, 372, 104, 60, 'brain', 0)
  stamp(770, 384, 64, 46, 'brain', 0)
  -- Tube sponges: columns with an open mouth.
  local TUBES = { { 322, 236, 8, 0.12 }, { 340, 270, 7, -0.1 }, { 304, 290, 6, 0.2 }, { 586, 226, 9, -0.14 }, { 566, 268, 7, 0.1 },
    { 604, 288, 6, -0.22 }, { 112, 262, 7, 0.16 }, { 96, 296, 5, -0.1 } }
  for _, tb in ipairs(TUBES) do
    local x0, top, r0, bend = tb[1], tb[2], tb[3], tb[4]
    for y = top, 352 do
      local k = (y - top) / (352 - top)
      stamp(x0 + bend * (1 - k) * (1 - k) * 40, y, r0 * (0.8 + k * 0.45), r0 * 0.5, 'tube', 0.3)
    end
    stamp(x0 + bend * 40, top, r0 * 0.82, r0 * 0.4, 'mouth', 0.9)
  end
  -- Branching coral, bushy.
  local CORALS = { { 214, 344, -1.62, 40, 9, 4, 11 }, { 268, 350, -1.25, 30, 7, 4, 13 }, { 162, 352, -1.98, 32, 7, 4, 17 },
    { 650, 340, -1.52, 44, 10, 4, 19 }, { 722, 348, -1.9, 32, 7, 4, 23 }, { 604, 354, -1.18, 26, 6, 3, 29 } }
  for _, c in ipairs(CORALS) do branch(c[1], c[2], c[3], c[4], c[5], c[6], c[7], 0.5) end
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local p = buf[y][x]
      if p then
        local lx = x < GX and 1 or -1
        local lit = (p.nx * lx * 0.75 - p.ny * 0.55) * 0.5 + 0.5
        local c
        if p.kind == 'brain' then
          local groove = ridged(x / 7 + L.noise(y / 9, 0, 257) * 1.4, y / 7, 259, 2) > 0.82
          c = dither(FAN, 0.2 + lit * 0.45 - (groove and 0.16 or 0), x, y)
          if hash(x, y, 261) < 0.004 then K.put(polyps, x, y, GLOWT[2]) end
        elseif p.kind == 'tube' then
          local pore = hash(math.floor(x / 2), math.floor(y / 3), 265) < 0.12
          c = dither(VIOLET, 0.25 + lit * 0.62 - (pore and 0.2 or 0), x, y)
        elseif p.kind == 'mouth' then
          c = p.nx * p.nx + p.ny * p.ny < 0.45 and dither(GLOWT, 0.1 + (1 - p.ny) * 0.3, x, y) or VIOLET[7]
        else
          c = dither(CORAL, 0.2 + lit * 0.55 + (p.z - 0.5) * 0.1 - (y / H) * 0.12, x, y)
          if p.nx * lx > 0.75 and p.z < 1 then c = CORAL[9] end
        end
        K.put(coral, x, y, c)
      end
    end
  end
  for _, tp in ipairs(tips) do
    K.put(polyps, tp.x, tp.y, hash(tp.x, tp.y, 263) < 0.3 and GLOWT[3] or GLOWP[3])
  end
  K.outline(coral, fans, OUTLINE)
  return { abanicos = fans, coral = coral, polipos = polyps }
end)

-- ——— The Anémona: a colossal anemone on a floating rock, far away. Its stalk rises from the rock into an oral disc
-- with a glowing mouth; a crown of tentacles sways (a wave runs through them), their tips pulsing in turn. 8 frames.
L.build(OUT, WEB, 'landmark', 176, 136, 8, { 'roca', 'tentaculos', 'cuerpo', 'brillo' }, function(K, f, n)
  local rock, tent, body, glow = K.layer(), K.layer(), K.layer(), K.layer()
  local ph = f / n * math.pi * 2
  local cx = 88
  -- The rock: a floating island, flat on top, jagged below.
  K.ellipse(rock, cx, 112, 46, 18, function(dx, dy, d, x, y)
    if dy < -0.35 then return nil end
    if dy > 0.1 and L.noise(x / 4, 0, 261) * 0.7 + 0.2 < dy then return nil end
    local lit = -dx * 0.5 - dy * 0.6
    return dither(VIOLET, 0.3 + lit * 0.4, x, y)
  end)
  -- The stalk, a tapering column, slightly bent.
  for y = 62, 108 do
    local k = (y - 62) / 46
    local half = 9 + k * 5
    local sx = cx + math.sin(k * 2 + ph * 0.25) * 1.5
    for x = math.floor(sx - half), math.ceil(sx + half) do
      local nx = (x - sx) / half
      local t = 0.5 - nx * 0.25 - k * 0.15
      K.put(body, x, y, dither(CORAL, t + (math.floor(y / 4) % 2 == 0 and 0.04 or 0), x, y))
    end
  end
  -- The oral disc.
  K.ellipse(body, cx, 60, 20, 7, function(dx, dy, d, x, y)
    if d < 0.35 then return dither(GLOWP, 0.5 + 0.3 * math.sin(ph), x, y) end
    return dither(CORAL, 0.62 - d * 0.2 - dy * 0.1, x, y)
  end)
  -- The crown: 17 tentacles, each a curve from the disc's rim, tapering, swaying with a wave that runs round.
  for i = 0, 16 do
    local spread = (i / 16 - 0.5) * 2.8
    local a0 = -math.pi / 2 + spread
    local len = 34 + hash(i, 1, 263) * 14 - math.abs(spread) * 4
    local x, y = cx + math.cos(a0) * 18, 60 + math.sin(a0) * 6
    local a = a0
    for s = 0, len do
      local k = s / len
      a = a0 + math.sin(ph + i * 0.55 + k * 2.2) * 0.45 * k + spread * 0.12 * k
      x = x + math.cos(a)
      y = y + math.sin(a) * 0.95 + k * 0.25
      local r = 2.6 * (1 - k) + 0.6
      for oy = -math.ceil(r), math.ceil(r) do
        for ox = -math.ceil(r), math.ceil(r) do
          if ox * ox + oy * oy <= r * r then
            local t = 0.38 + k * 0.42 + (ox < 0 and 0.08 or -0.08)
            K.put(tent, x + ox, y + oy, dither(CORAL, t, x + ox, y + oy))
          end
        end
      end
    end
    -- The tip glows; the glow runs round the crown.
    local pulse = 0.5 + 0.5 * math.sin(ph * 2 - i * 0.7)
    K.put(glow, x, y, pulse > 0.5 and GLOWT[4] or GLOWT[2])
    if pulse > 0.35 then for _, o in ipairs({ { -1, 0 }, { 1, 0 }, { 0, -1 }, { 0, 1 } }) do K.put(glow, x + o[1], y + o[2], GLOWT[1]) end end
    if pulse > 0.8 then for _, o in ipairs({ { -2, 0 }, { 2, 0 }, { 0, -2 }, { 0, 2 } }) do K.put(glow, x + o[1], y + o[2], TEAL[4]) end end
  end
  -- Spots of light along the stalk.
  for j = 0, 5 do
    local y = 70 + j * 7
    local on = math.sin(ph - j * 0.9) > 0
    K.put(glow, cx - 4 + (j % 2) * 7, y, on and GLOWP[3] or CORAL[7])
  end
  K.outline(body, rock, OUTLINE)
  K.outline(tent, rock, OUTLINE)
  return { roca = rock, tentaculos = tent, cuerpo = body, brillo = glow }
end, 0.14)

-- ——— A bioluminescent pulse: a ring of spores that opens and fades. 6 frames.
L.build(OUT, WEB, 'flash', 40, 40, 6, { 'pulso' }, function(K, f)
  local g = K.layer()
  local rr = 3 + f * 3
  local fade = 1 - f / 6
  for i = 0, 23 do
    local a = i / 24 * math.pi * 2 + f * 0.1
    local x, y = 20 + math.cos(a) * rr, 20 + math.sin(a) * rr
    if hash(i, f, 271) < 0.4 + fade * 0.6 then K.put(g, x, y, fade > 0.6 and GLOWT[3] or GLOWT[1]) end
  end
  if f < 3 then
    K.put(g, 20, 20, '#ffffff')
    for _, o in ipairs({ { -1, 0 }, { 1, 0 }, { 0, -1 }, { 0, 1 } }) do K.put(g, 20 + o[1], 20 + o[2], GLOWT[2]) end
  end
  return { pulso = g }
end, 0.09)

-- ——— Coral fragments adrift: a knot of limbs with polyps. A strip of 3 variants.
L.build(OUT, WEB, 'rocks', 40, 32, 3, { 'coral', 'polipos' }, function(K, f)
  local c, p = K.layer(), K.layer()
  local sizes = { 13, 9, 6 }
  local r = sizes[f + 1]
  K.ellipse(c, 20, 16, r, r * 0.75, function(dx, dy, d, x, y)
    if d > 0.7 + L.noise(math.atan(dy, dx) * 3, f, 273) * 0.35 then return nil end
    return dither(CORAL, 0.28 + (-dx - dy) * 0.25, x, y)
  end)
  for y = 0, 31 do
    for x = 0, 39 do
      if c[y][x] and hash(x, y, 275 + f) < 0.06 then K.put(p, x, y, hash(x, y, 277) < 0.5 and GLOWT[2] or GLOWP[2]) end
    end
  end
  K.outline(c, p, OUTLINE)
  return { coral = c, polipos = p }
end)

-- ——— A medusa: a translucent bell that beats (contracts and opens), its rim glowing, tentacles trailing in waves.
L.build(OUT, WEB, 'drifter', 20, 28, 6, { 'campana', 'tentaculos' }, function(K, f, n)
  local bell, tent = K.layer(), K.layer()
  local ph = f / n * math.pi * 2
  local squeeze = 0.5 + 0.5 * math.sin(ph)
  local rx, ry = 7 - squeeze * 1.5, 5 + squeeze * 1.2
  K.ellipse(bell, 10, 8, rx, ry, function(dx, dy, d, x, y)
    if dy > 0.15 then return nil end
    if d > 0.82 then return GLOWP[2] end
    if d < 0.35 and dy < -0.1 then return GLOWP[3] end
    return bayer(x, y) < 0.55 and CORAL[7] or CORAL[6]
  end)
  for i = 0, 4 do
    local x0 = 10 - rx * 0.7 + i * (rx * 1.4 / 4)
    for s = 0, 14 do
      local x = x0 + math.sin(ph - s * 0.5 + i) * (s / 14) * 2
      local y = 9 + s
      if bayer(x, y) < 1 - s / 18 then K.put(tent, x, y, s < 5 and GLOWP[2] or TEAL[5]) end
    end
  end
  return { campana = bell, tentaculos = tent }
end, 0.13)
