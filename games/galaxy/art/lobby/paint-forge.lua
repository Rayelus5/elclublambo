-- Galaxy Survivor: the lobby's key art for the Forja Rota (biome «forge», 2026-11-28). Painted in code inside
-- Aseprite (editable .aseprite with named layers) and exported as PNG strips the lobby's canvas draws.
--   sky       960×360    smoke and ash over a molten horizon: the broken forge's wheel and chimneys in silhouette,
--                         their cracks and windows glowing
--   breathe   960×360    the forge's breath: molten light under the smoke and along the horizon, which the lobby pulses
--   front     960×360    the ruin framing the launch pad: riveted girders and a broken pillar with a crane arm on the
--                         left, a colossal half-buried gear and slag on the right, cracks running with molten metal
--   landmark  176×136×8  the Yunque, the sector's Núcleo, colossal and far: a hammer rises and strikes, sparks burst
--   flash     40×40×6    a burst of sparks far off (welding in the dark)
--   rocks     40×32×3    slag adrift, its cracks glowing
--   drifter   16×16×8    a fragment of gear tumbling
-- Run from games/galaxy:
--   aseprite -b --script-param out=art/lobby/forge --script-param web=apps/web/src/hangar/lobby-art/forge --script art/lobby/paint-forge.lua
local OUT = app.params['out']
local WEB = app.params['web']
local L = dofile(app.fs.joinPath(app.fs.filePath(debug.getinfo(1, 'S').source:sub(2)), 'lib.lua'))
local bayer, fbm, ridged, dither, hash, smoothstep = L.bayer, L.fbm, L.ridged, L.dither, L.hash, L.smoothstep

-- Ramps (BIOME_LOOK.forge: nebula #3a1e1a #2a1519 #170e16; stars #ffd7a8 #b0745a #3a2430).
local SMOKE = { '#07050a', '#0c080e', '#120b12', '#170e16', '#1f1218', '#2a1519', '#331a1b', '#3a1e1a', '#4a2620', '#5a3024' }
local MOLTEN = { '#3a0e10', '#6a1a12', '#a02c10', '#d44a12', '#f07a1c', '#ffb340', '#ffe08a', '#fff6d8' }
local IRON = { '#06050a', '#0e0b12', '#1a1318', '#261b20', '#33242a', '#45302f', '#5a3e36', '#74503f', '#946a4e', '#c08a5e' }
local STAR = { '#3a2430', '#b0745a', '#ffd7a8', '#ffffff' }
local OUTLINE = '#0b0c24'
local W, H = 960, 360
local GX, GY = 445, 150

-- The broken forge on the horizon: its great wheel (cracked, a wedge missing) and its chimneys.
local WHEEL = { x = 520, y = 262, r = 92 }
local CHIMNEYS = { { 214, 196, 8 }, { 246, 220, 6 }, { 760, 186, 9 }, { 792, 214, 6 }, { 116, 230, 5 } }

-- ——— Smoke, ash and the forge in silhouette.
L.build(OUT, WEB, 'sky', W, H, 1, { 'humo', 'forja', 'ascuas' }, function(K)
  local smoke, forge, sparks = K.layer(), K.layer(), K.layer()
  for y = 0, H - 1 do
    local v = y / H
    for x = 0, W - 1 do
      local u = x / W
      local e = L.glow(x, y, GX, 300, 420, 200)
      local d = fbm(u * 3.2 + fbm(u * 2, v * 3, 301, 3) * 0.6, v * 4, 303, 5)
      local t = 0.08 + v * 0.3 + d * 0.38 + e * 0.32
      K.put(smoke, x, y, dither(SMOKE, smoothstep(0.08, 1, t), x, y))
    end
  end
  -- The wheel: a ring with spokes, a wedge broken out, cracks glowing.
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local dx, dy = x - WHEEL.x, y - WHEEL.y
      local d = math.sqrt(dx * dx + dy * dy)
      local a = math.atan(dy, dx)
      local broken = a > -0.95 and a < -0.35
      local rim = d > WHEEL.r - 12 and d < WHEEL.r
      local hub = d < 16
      local spoke = d < WHEEL.r - 10 and math.abs(((a / (math.pi * 2) * 8) % 1) - 0.5) * (d * math.pi * 2 / 8) < 3.5 and d > 14
      local teeth = d >= WHEEL.r and d < WHEEL.r + 6 and math.abs(((a / (math.pi * 2) * 36) % 1) - 0.5) < 0.22
      if (rim or hub or spoke or teeth) and not (broken and d > 20) then
        K.put(forge, x, y, (x + y) % 7 == 0 and IRON[3] or IRON[2])
        if ridged(x / 9, y / 9, 307, 2) > 0.93 then K.put(forge, x, y, dither(MOLTEN, 0.35, x, y)) end
      end
    end
  end
  -- The broken edge of the wheel: molten, dripping.
  for i = 0, 40 do
    local a = -0.95 + (i % 2) * 0.6
    local d = WHEEL.r - 12 + (i / 40) * 12
    local x, y = WHEEL.x + math.cos(a) * d, WHEEL.y + math.sin(a) * d
    K.put(forge, x, y, dither(MOLTEN, 0.6 + hash(i, 1, 309) * 0.3, x, y))
  end
  -- Chimneys and the ground of the ruin along the horizon.
  for x = 0, W - 1 do
    local u = x / W
    local top = 300 + (fbm(u * 8, 3, 311, 4) - 0.5) * 30
    for _, ch in ipairs(CHIMNEYS) do
      if math.abs(x - ch[1]) <= ch[3] then top = math.min(top, ch[2] + (hash(x, ch[1], 313) < 0.15 and 2 or 0)) end
    end
    for y = math.floor(top), H - 1 do
      local t = 0.12 + (fbm(u * 30, y / 20, 315, 2) - 0.5) * 0.12
      K.put(forge, x, y, dither(IRON, t, x, y))
      -- Lit windows and cracks.
      if y % 9 < 2 and hash(math.floor(x / 3), math.floor(y / 9), 317) < 0.05 and y > top + 3 then K.put(forge, x, y, dither(MOLTEN, 0.55, x, y)) end
    end
    if top < 290 then
      -- The chimney's lip glows.
      K.put(forge, x, top, dither(MOLTEN, 0.5, x, top))
    end
  end
  -- Ash and embers in the air; a few dim stars through the smoke.
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local h = hash(x, y, 319)
      if h < 0.0012 and not forge[y][x] then
        local b = hash(x, y, 321)
        K.put(sparks, x, y, b > 0.7 and STAR[3] or STAR[2])
      elseif h > 0.9995 and not forge[y][x] and y < 240 then
        K.put(sparks, x, y, MOLTEN[6])
      end
    end
  end
  return { humo = smoke, forja = forge, ascuas = sparks }
end)

-- ——— The forge's breath: molten light on the smoke's underside and along the horizon, and smoke plumes from the
-- chimneys lit from below.
L.build(OUT, WEB, 'breathe', W, H, 1, { 'resplandor' }, function(K)
  local glow = K.layer()
  for y = 0, H - 1 do
    local v = y / H
    for x = 0, W - 1 do
      local u = x / W
      local horizon = L.glow(x, y, GX + 60, 310, 520, 120)
      local under = smoothstep(0.55, 0.75, fbm(u * 3.2 + fbm(u * 2, v * 3, 301, 3) * 0.6, v * 4, 303, 5)) * smoothstep(0.2, 0.8, v)
      local plume = 0
      for _, ch in ipairs(CHIMNEYS) do
        local dx = (x - ch[1] - (ch[2] - y) * 0.35) / (ch[3] + (ch[2] - y) * 0.22)
        if y < ch[2] and y > ch[2] - 130 and math.abs(dx) < 1 then
          plume = math.max(plume, (1 - math.abs(dx)) * (1 - (ch[2] - y) / 130) * fbm(x / 10, y / 8, 331, 3) * 1.6)
        end
      end
      local a = math.max(horizon * 0.8, under * 0.5, plume)
      if a > 0.04 and bayer(x, y) < a * 0.75 then
        K.put(glow, x, y, plume > horizon and dither(SMOKE, 0.55 + plume * 0.4, x, y) or dither(MOLTEN, 0.05 + a * 0.5, x, y))
      end
    end
  end
  return { resplandor = glow }
end)

-- ——— The ruin framing the pad. Left: a broken pillar of riveted plates with a crane arm reaching over, a hanging chain
-- and hook. Right: a colossal gear half buried, slag heaped at its foot. Cracks run with molten metal; light from the
-- forge behind the pad catches every edge facing it.
L.build(OUT, WEB, 'front', W, H, 1, { 'hierro', 'fundido', 'filo' }, function(K)
  local iron, molten, edge = K.layer(), K.layer(), K.layer()
  local function lit(x, y, base, facing)
    -- facing: +1 the face looks right (toward the pad from the left side), -1 left.
    local t = base + (facing * (GX - x) > 0 and 0.18 or 0)
    return dither(IRON, t + (fbm(x / 12, y / 12, 341, 2) - 0.5) * 0.12, x, y)
  end
  -- The pillar: a tapering column of plates, broken at the top (a jagged edge), with rivets.
  for y = 120, H - 1 do
    local k = (y - 120) / 240
    local half = 30 + k * 16
    local cx = 236 + k * 6
    local topEdge = 120 + math.abs(L.noise(0, y, 343)) * 0
    for x = math.floor(cx - half), math.ceil(cx + half) do
      local jag = 120 + L.noise(x / 5, 0, 345) * 26 + (x - cx) * 0.4
      if y >= jag then
        local f = (x - (cx - half)) / (2 * half)
        local face = f > 0.62 and 1 or 0
        local plate = (math.floor((y - 120) / 22) % 2 == 0)
        local c = lit(x, y, face == 1 and 0.5 or 0.24, face == 1 and 1 or -1)
        if math.abs(((y - 120) % 22)) < 1 then c = IRON[2] end
        if (math.abs(((y - 120) % 22) - 4) < 1 and math.abs(((x - cx) % 9) - 4) < 1) then c = IRON[8] end
        K.put(iron, x, y, c)
        if plate and ridged(x / 8, y / 10, 347, 2) > 0.92 then K.put(molten, x, y, dither(MOLTEN, 0.5, x, y)) end
      end
    end
  end
  -- The crane arm: a lattice girder from the pillar out toward the pad, bent and broken at its end, a chain and hook.
  local ax0, ay0, ax1, ay1 = 250, 150, 372, 118
  for i = 0, 122 do
    local k = i / 122
    local x, y = ax0 + (ax1 - ax0) * k, ay0 + (ay1 - ay0) * k + k * k * 18
    for o = -5, 5 do
      local yy = y + o
      local truss = math.abs(o) >= 4 or math.abs(((i + o * 2) % 12) - 6) < 1
      if truss then K.put(iron, x, yy, dither(IRON, o < 0 and 0.6 or 0.32, x, yy)) end
    end
  end
  for y = 140, 196 do
    local x = 366 + math.sin(y * 0.05) * 1.5
    K.put(iron, x, y, (y % 3 == 0) and IRON[8] or IRON[5])
  end
  for _, p in ipairs({ { 0, 0 }, { 1, 0 }, { 2, 1 }, { 2, 2 }, { 2, 3 }, { 1, 4 }, { 0, 4 }, { -1, 3 } }) do K.put(iron, 366 + p[1], 197 + p[2], IRON[8]) end
  -- The gear: half buried at the right, teeth, spokes, a crack running molten.
  local gx, gy, gr = 690, 330, 108
  for y = gy - gr - 8, H - 1 do
    for x = gx - gr - 8, gx + gr + 8 do
      local dx, dy = x - gx, y - gy
      local d = math.sqrt(dx * dx + dy * dy)
      local a = math.atan(dy, dx)
      local tooth = d >= gr and d < gr + 8 and math.abs(((a / (math.pi * 2) * 28) % 1) - 0.5) < 0.24
      local body = d < gr
      local hole = d > 26 and d < gr - 16 and math.abs(((a / (math.pi * 2) * 6) % 1) - 0.5) > 0.12
      if (tooth or body) and not hole then
        local facing = (dx < 0) and 1 or -1
        local t = 0.3 + (-dx / gr) * 0.2 - (dy / gr) * 0.1
        if d > gr - 6 and d < gr then t = t + 0.12 end
        if d < 24 then t = 0.3 - d / 80 end
        K.put(iron, x, y, lit(x, y, t, facing))
        if math.abs(a + 2.2 + L.noise(d / 10, 0, 349) * 0.2) < 0.02 and d > 30 then K.put(molten, x, y, dither(MOLTEN, 0.6, x, y)) end
      end
    end
  end
  -- Slag heaped at the feet of both, its top crusted, molten seams.
  for x = 0, W - 1 do
    local hgt = math.max(L.glow(x, 360, 230, 360, 150, 40), L.glow(x, 360, 680, 360, 190, 40)) * 46 + (fbm(x / 20, 1, 351, 3) - 0.5) * 6
    for y = math.floor(H - hgt), H - 1 do
      if hgt > 2 then
        K.put(iron, x, y, dither(IRON, 0.1 + (y == math.floor(H - hgt) and 0.2 or 0), x, y))
        if ridged(x / 10, y / 6, 353, 2) > 0.9 then K.put(molten, x, y, dither(MOLTEN, 0.4 + (1 - (H - y) / hgt) * -0.2, x, y)) end
      end
    end
  end
  -- Edges facing the forge glow warm.
  for y = 1, H - 2 do
    for x = 1, W - 2 do
      if iron[y][x] then
        local toward = x < GX and x + 1 or x - 1
        if not iron[y][toward] and not iron[y - 1][x] then K.put(edge, x, y, MOLTEN[5])
        elseif not iron[y][toward] then K.put(edge, x, y, MOLTEN[4]) end
      end
    end
  end
  K.outline(iron, edge, OUTLINE)
  return { hierro = iron, fundido = molten, filo = edge }
end)

-- ——— The Yunque: a colossal anvil on a burning rock, far away, its face white-hot and a molten core in its waist
-- (the Núcleo) that beats. A pile hammer hangs on a shaft from the dark above; it rises and falls, and on the strike
-- the face flares and sparks fan out. 8 frames; the strip's top meets the top of the view, so the shaft runs out of it.
L.build(OUT, WEB, 'landmark', 176, 136, 8, { 'roca', 'yunque', 'nucleo', 'martillo', 'chispas' }, function(K, f)
  local rock, anvil, core, hammer, sparks = K.layer(), K.layer(), K.layer(), K.layer(), K.layer()
  local cx = 90
  local lift = ({ 10, 20, 28, 34, 36, 0, 0, 4 })[f + 1]
  local strike = f == 5 or f == 6
  K.ellipse(rock, cx, 122, 56, 14, function(dx, dy, d, x, y)
    if dy > 0.1 and L.noise(x / 5, 0, 361) * 0.7 + 0.25 < dy then return nil end
    if dy < -0.3 then return dither(IRON, 0.5 - dx * 0.15, x, y) end
    if ridged(x / 6, y / 4, 363, 2) > 0.86 then return dither(MOLTEN, 0.45, x, y) end
    return dither(IRON, 0.24 - dy * 0.1, x, y)
  end)
  -- Rows of the anvil: [left, right] per row: the face and horn, the throat, the waist, the foot.
  local function row(y)
    if y >= 56 and y < 68 then
      local horn = y < 62 and (62 - y) * 0 or (y - 62) * 3.2
      return cx - 60 + horn, cx + 46
    end
    if y >= 68 and y < 78 then return cx - 40 + (y - 68) * 2, cx + 44 - (y - 68) * 0.6 end
    if y >= 78 and y < 96 then return cx - 20, cx + 24 end
    if y >= 96 and y < 116 then return cx - 20 - (y - 96) * 1.7, cx + 24 + (y - 96) * 1.7 end
  end
  for y = 56, 115 do
    local x0, x1 = row(y)
    if x0 then
      for x = math.floor(x0), math.ceil(x1) do
        local f2 = (x - x0) / math.max(1, x1 - x0)
        local t = 0.3 + (1 - f2) * 0.22 - (y - 56) / 140
        local c = dither(IRON, t, x, y)
        if y < 59 then c = dither(MOLTEN, strike and 0.98 or 0.74 - (y - 56) * 0.06, x, y) end
        if y >= 59 and y < 66 and bayer(x, y) < (strike and 0.55 or 0.28) * (1 - (y - 59) / 7) then c = dither(MOLTEN, 0.42, x, y) end
        -- The hardy hole in the face.
        if y < 59 and x >= cx + 26 and x <= cx + 30 then c = IRON[2] end
        K.put(anvil, x, y, c)
      end
    end
  end
  -- The horn's point, tapering to the left.
  for i = 0, 10 do
    for yy = 0, math.max(0, 4 - math.floor(i / 3)) do K.put(anvil, cx - 60 - i, 57 + yy + math.floor(i / 4), dither(IRON, 0.5 - yy * 0.05, cx - 60 - i, 57)) end
  end
  -- The core: a molten eye in the waist, beating; on the strike it flares.
  local beat = strike and 1 or 0.5 + 0.5 * math.sin(f / 8 * math.pi * 2)
  K.ellipse(core, cx + 2, 87, 7, 6, function(dx, dy, d, x, y)
    if d > 0.92 then return IRON[1] end
    return dither(MOLTEN, 0.45 + (1 - d) * 0.4 + beat * 0.15, x, y)
  end)
  -- Cracks running from the core.
  for i = 0, 3 do
    local a = i * 1.6 + 0.4
    for s2 = 7, 14 + math.floor(beat * 4) do
      K.put(core, cx + 2 + math.cos(a) * s2, 87 + math.sin(a) * s2 * 0.8, dither(MOLTEN, 0.35 + beat * 0.2, cx + s2, 87))
    end
  end
  -- The hammer: a heavy head on a shaft from the top of the strip.
  local hy = 38 - lift
  for y = hy, hy + 17 do
    for x = cx - 20, cx + 20 do
      local band = (y == hy + 3 or y == hy + 14)
      K.put(hammer, x, y, dither(IRON, 0.36 + (x < cx and 0.14 or 0) - (y - hy) / 70 + (band and 0.15 or 0), x, y))
    end
  end
  for y = 0, hy - 1 do
    for x = cx - 3, cx + 3 do K.put(hammer, x, y, dither(IRON, 0.5 + (x < cx and 0.12 or -0.05), x, y)) end
  end
  if strike then
    local n = f == 5 and 34 or 24
    local spread = f == 5 and 26 or 46
    for i = 0, n do
      local a = -math.pi + (i / n) * math.pi
      local d = spread * (0.45 + hash(i, f, 365) * 0.65)
      local x, y = cx + math.cos(a) * d * 1.5, 56 + math.sin(a) * d * 0.7
      K.put(sparks, x, y, hash(i, 2, 365) < 0.4 and MOLTEN[8] or MOLTEN[6])
      if f == 6 then K.put(sparks, x - math.cos(a) * 2, y - math.sin(a), MOLTEN[5]) end
    end
  end
  K.outline(anvil, rock, OUTLINE)
  K.outline(hammer, rock, OUTLINE)
  return { roca = rock, yunque = anvil, nucleo = core, martillo = hammer, chispas = sparks }
end, 0.14)

-- ——— Sparks far off: a burst that flies out and dies. 6 frames.
L.build(OUT, WEB, 'flash', 40, 40, 6, { 'chispas' }, function(K, f)
  local g = K.layer()
  for i = 0, 15 do
    local a = hash(i, 1, 371) * math.pi * 2
    local sp = 3 + hash(i, 2, 371) * 3
    local d = sp * (f + 1)
    local x, y = 20 + math.cos(a) * d, 20 + math.sin(a) * d + f * f * 0.4
    if hash(i, f, 373) < 1 - f / 7 then
      K.put(g, x, y, f < 2 and MOLTEN[8] or (f < 4 and MOLTEN[6] or MOLTEN[4]))
      if f < 3 then K.put(g, x - math.cos(a), y - math.sin(a), MOLTEN[5]) end
    end
  end
  if f == 0 then
    K.put(g, 20, 20, '#ffffff')
    for _, o in ipairs({ { -1, 0 }, { 1, 0 }, { 0, -1 }, { 0, 1 } }) do K.put(g, 20 + o[1], 20 + o[2], MOLTEN[7]) end
  end
  return { chispas = g }
end, 0.08)

-- ——— Slag adrift: a crusted lump with glowing cracks. A strip of 3 variants.
L.build(OUT, WEB, 'rocks', 40, 32, 3, { 'escoria', 'grietas' }, function(K, f)
  local c, g = K.layer(), K.layer()
  local sizes = { 14, 10, 6 }
  local r = sizes[f + 1]
  K.ellipse(c, 20, 16, r, r * 0.72, function(dx, dy, d, x, y)
    if d > 0.72 + L.noise(math.atan(dy, dx) * 3, f, 375) * 0.3 then return nil end
    return dither(IRON, 0.2 + (-dx - dy) * 0.2, x, y)
  end)
  for y = 0, 31 do
    for x = 0, 39 do
      if c[y][x] and ridged(x / 4, y / 4, 377 + f, 2) > 0.86 then K.put(g, x, y, dither(MOLTEN, 0.55, x, y)) end
    end
  end
  K.outline(c, g, OUTLINE)
  return { escoria = c, grietas = g }
end)

-- ——— A fragment of gear tumbling: a third of a toothed ring, turning. 8 frames.
L.build(OUT, WEB, 'drifter', 16, 16, 8, { 'pieza' }, function(K, f, n)
  local p = K.layer()
  local rot = f / n * math.pi * 2
  for y = 0, 15 do
    for x = 0, 15 do
      local dx, dy = x + 0.5 - 8, y + 0.5 - 8
      local d = math.sqrt(dx * dx + dy * dy)
      local a = (math.atan(dy, dx) - rot) % (math.pi * 2)
      if a < 2.2 then
        local tooth = d >= 6 and d < 7.6 and math.abs(((a / (math.pi * 2) * 14) % 1) - 0.5) < 0.25
        if (d > 3 and d < 6) or tooth then K.put(p, x, y, dither(IRON, 0.4 + (dy < 0 and 0.15 or 0), x, y)) end
        if d > 5 and d < 6 and a < 0.3 then K.put(p, x, y, MOLTEN[5]) end
      end
    end
  end
  return { pieza = p }
end, 0.12)
