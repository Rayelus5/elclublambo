-- Galaxy Survivor: the lobby's key art for the Anillos de Escarcha (biome «ice», 2026-11-28). Painted in code inside
-- Aseprite (editable .aseprite with named layers) and exported as PNG strips the lobby's canvas draws.
--   sky       960×360    a frozen night: deep blue, curtains of aurora (green below, violet fringe above), a cold glow
--                         behind the launch pad and a dense, clear field of stars
--   front     960×360    spires of ice, faceted, that frame the pad: a lit face, a shadow face, cracks and glints
--   landmark  168×112×8  the ice giant whose rings name the sector: banded, its rings of ice grains turning
--   breathe   960×360    the aurora alone: the lobby makes it shimmer
--   flash     32×32×6    a glint that flares on the ice and fades
--   rocks     40×32×3    floating ice chunks, faceted
-- Run from games/galaxy:
--   aseprite -b --script-param out=art/lobby/ice --script-param web=apps/web/src/hangar/lobby-art/ice --script art/lobby/paint-ice.lua
local OUT = app.params['out']
local WEB = app.params['web']
local L = dofile(app.fs.joinPath(app.fs.filePath(debug.getinfo(1, 'S').source:sub(2)), 'lib.lua'))
local bayer, fbm, ridged, noise, dither, hash, smoothstep = L.bayer, L.fbm, L.ridged, L.noise, L.dither, L.hash, L.smoothstep

-- Ramps (BIOME_LOOK.ice: nebula #1c3560 #132849 #0b1b36; stars #f3f5ff #9fc4e8 #2a3f66).
local SKY = { '#02040b', '#040815', '#06101f', '#081629', '#0b1b36', '#0f2342', '#132849', '#173156', '#1c3560', '#244270', '#2e5384' }
local AUR = { '#0a2a33', '#0d4a4a', '#137a6a', '#1fb08a', '#45e3a6', '#8cf5c8', '#d4fff0' }
local FRINGE = { '#1c1a5a', '#3a2a9a', '#6a4ad6', '#9b86ff', '#c9b8ff' }
local ICE = { '#06102a', '#0b1b44', '#13306a', '#1f4c94', '#2f6dbc', '#4b92dc', '#73b8f0', '#a6d8ff', '#d6f0ff', '#f3fbff' }
local STAR = { '#2a3f66', '#9fc4e8', '#d6ecff', '#ffffff' }
local OUTLINE = '#0b0c24'
local W, H = 960, 360
local GX, GY = 445, 150

-- ——— The frozen night: a deep blue sky lit from behind the launch pad, a field of distant ice floes adrift at the
-- horizon (hazed into the sky with distance), and two aurora ribbons in their own layer ('breathe': the lobby makes
-- them shimmer): a bright green curtain with a mint hem, and a fainter violet one behind and above it.
local AURORA
local FLOES = {}
for i = 0, 25 do
  FLOES[#FLOES + 1] = { x = hash(i, 1, 61) * W, y = 238 + hash(i, 2, 61) * 64, h = 2 + hash(i, 4, 61) * 7, s = i }
end
local function ribbon(aurora, x, y, u, hem, tall, seed, ramp, gain)
  -- The hem ripples in small folds, so the curtain never reads as a hill.
  hem = hem + math.sin(u * 52 + L.noise(u * 9, 0, seed) * 7) * 5
  local above = hem - y
  if above < -2 or above > tall * 1.3 then return end
  -- Rays: vertical, irregular in strength and in height (noise across x only, so they stay straight up).
  local r = ridged(u * 58, 0.5, seed, 3)
  local rays = 0.15 + 0.85 * r * r
  local reach = tall * (0.35 + r * 0.95)
  local k = above < 0 and (1 + above / 2) or math.exp(-above / (reach * 0.42))
  -- The hem itself is a thin bright line where the curtain is thickest.
  if above >= 0 and above < 3 then k = k * (1.15 + r * 0.4) end
  local i = k * rays * gain
  if i > 0.08 and bayer(x, y) < smoothstep(0.08, 0.4, i) then
    local c = dither(ramp, 0.25 + math.min(1, i) * 0.75, x, y)
    if ramp == AUR and above > reach * 0.6 then c = dither(FRINGE, 0.3 + i * 0.7, x, y) end
    aurora[y][x] = c
  end
end
L.build(OUT, WEB, 'sky', W, H, 1, { 'noche', 'hielos', 'estrellas' }, function(K)
  local night, floes, aurora, stars = K.layer(), K.layer(), K.layer(), K.layer()
  AURORA = aurora
  for y = 0, H - 1 do
    local v = y / H
    for x = 0, W - 1 do
      local u = x / W
      local d = fbm(u * 3.5, v * 2.8, 101, 5)
      local e = L.glow(x, y, GX, GY + 60, 340, 210)
      local t = 0.1 + v * 0.38 + d * 0.32 + e * 0.38
      K.put(night, x, y, dither(SKY, smoothstep(0.1, 0.95, t), x, y))
      -- The violet ribbon, high and faint, then the green one in front.
      local patchB = smoothstep(0.3, 0.6, fbm(u * 2.6, 13, 109, 3))
      if patchB > 0 then ribbon(aurora, x, y, u * 1.3, 70 + math.sin(u * 5.1 + 2) * 16 + math.sin(u * 17) * 4, 54, 111, FRINGE, patchB * 0.75) end
      local patch = smoothstep(0.18, 0.5, fbm(u * 3.1, 9, 106, 3))
      if patch > 0 then
        local hem = 128 + math.sin(u * 6.3) * 20 + math.sin(u * 15.7 + 1) * 7 + (fbm(u * 2.2, 3, 103, 3) - 0.5) * 36
        ribbon(aurora, x, y, u, hem, 96, 105, AUR, patch * 1.15)
      end
    end
  end
  -- The floes: distant ice shards adrift, pointed, lit on their upper-left faces, hazed toward the sky with distance
  -- (the higher on screen, the farther).
  for _, f in ipairs(FLOES) do
    local haze = 1 - (f.y - 238) / 64
    local sz = f.h * 0.9 + 3
    local tilt = (hash(f.s, 6, 61) - 0.5) * 0.9
    for yy = -sz, sz do
      local half = (sz - math.abs(yy)) * (0.55 + hash(f.s, 7, 61) * 0.5)
      for xx = -half, half do
        local px, py = math.floor(f.x + xx + yy * tilt), math.floor(f.y + yy)
        local face = (xx + yy * 0.8 < 0) and 0.55 or 0.3
        K.put(floes, px % W, py, dither(ICE, face - haze * 0.2, px, py))
      end
    end
  end
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local h = hash(x, y, 199)
      if h < 0.0058 and not floes[y][x] then
        local b = hash(x, y, 17)
        K.put(stars, x, y, b > 0.9 and STAR[4] or (b > 0.55 and STAR[3] or STAR[2]))
        if b > 0.985 then
          for _, o in ipairs({ { -1, 0 }, { 1, 0 }, { 0, -1 }, { 0, 1 } }) do K.put(stars, x + o[1], y + o[2], STAR[2]) end
          if b > 0.995 then for _, o in ipairs({ { -2, 0 }, { 2, 0 }, { 0, -2 }, { 0, 2 } }) do K.put(stars, x + o[1], y + o[2], STAR[1]) end end
        end
      end
    end
  end
  return { noche = night, hielos = floes, estrellas = stars }
end)
L.build(OUT, WEB, 'breathe', W, H, 1, { 'aurora' }, function()
  return { aurora = AURORA }
end)

-- ——— Spires of ice: crystals of three faces (lit, middle, shadow) split by lines from the tip, a cold light inside
-- along the middle, cracks, broken tips on some, small crystals at their feet; two groves frame the launch pad.
local SPIRES = {
  { x = 250, top = 108, w = 30, lean = -0.1, broken = false }, { x = 292, top = 158, w = 22, lean = 0.1, broken = true },
  { x = 212, top = 184, w = 19, lean = -0.22, broken = false }, { x = 330, top = 214, w = 14, lean = 0.2, broken = false },
  { x = 642, top = 92, w = 36, lean = 0.08, broken = false }, { x = 598, top = 150, w = 23, lean = -0.14, broken = true },
  { x = 692, top = 172, w = 21, lean = 0.24, broken = false }, { x = 562, top = 222, w = 13, lean = -0.2, broken = false },
}
L.build(OUT, WEB, 'front', W, H, 1, { 'cristales', 'luz', 'filo' }, function(K)
  local body, light, edge = K.layer(), K.layer(), K.layer()
  local mask = K.layer()
  local function crystal(i, s)
    local cut = s.broken and 10 or 0
    for y = math.floor(s.top + cut), H - 1 do
      local k = (y - s.top) / (H - s.top)
      local half = s.w * math.max(0, math.min(1, k * 3.4)) ^ 0.75
      local cx = s.x + s.lean * (y - s.top) * 0.45
      for x = math.floor(cx - half), math.ceil(cx + half) do
        local f = (x - (cx - half)) / math.max(1, 2 * half)
        local prev = mask[y][x]
        if not prev or prev.k > k then mask[y][x] = { i = i, k = k, f = f, cx = cx, half = half, top = y == math.floor(s.top + cut) } end
      end
    end
  end
  for i, s in ipairs(SPIRES) do crystal(i, s) end
  -- Small crystals at the feet of each grove.
  for j = 0, 15 do
    local base = j < 8 and 270 or 625
    crystal(100 + j, { x = base + (hash(j, 1, 31) - 0.5) * 150, top = 268 + hash(j, 2, 31) * 50, w = 5 + hash(j, 3, 31) * 6, lean = (hash(j, 4, 31) - 0.5) * 0.8, broken = false })
  end
  for y = 0, H - 1 do
    for x = 0, W - 1 do
      local c = mask[y][x]
      if c then
        local t
        if c.f < 0.36 then t = 0.72 - c.f * 0.4 elseif c.f < 0.68 then t = 0.48 else t = 0.22 - (c.f - 0.68) * 0.2 end
        t = t - c.k * 0.32
        local crack = ridged(x / 5 + c.i, y / 11, 120 + c.i % 7, 2) > 0.93
        if crack then t = t + 0.2 end
        K.put(body, x, y, dither(ICE, t, x, y))
        -- The cold light inside, along the middle face, strongest near the tip.
        if c.f > 0.4 and c.f < 0.62 and bayer(x, y) < (1 - c.k * 1.6) * 0.55 then K.put(light, x, y, c.k < 0.12 and ICE[10] or ICE[8]) end
        local left = not mask[y][x - 1]
        local up = not (mask[y - 1] and mask[y - 1][x])
        if (left and c.f < 0.4) or (up and c.f < 0.6) or c.top then K.put(edge, x, y, c.k < 0.2 and ICE[10] or ICE[9]) end
        -- The face lines from the tip.
        if math.abs(c.f - 0.36) < 0.025 or math.abs(c.f - 0.68) < 0.02 then K.put(edge, x, y, c.f < 0.5 and ICE[8] or ICE[3]) end
      end
    end
  end
  K.outline(body, edge, OUTLINE)
  return { cristales = body, luz = light, filo = edge }
end)

-- ——— The ice giant: banded blue, its night side dithered away, with rings of ice grains in front and behind that
-- turn (the grains move along the rings), and a thin glint on its limb. 8 frames.
L.build(OUT, WEB, 'landmark', 168, 112, 8, { 'anillo_atras', 'planeta', 'anillo_delante' }, function(K, f, n)
  local back, body, front = K.layer(), K.layer(), K.layer()
  local cx, cy, r = 84, 58, 38
  local turn = f / n
  local BANDS = { ICE[3], ICE[4], ICE[5], ICE[4], ICE[6], ICE[5], ICE[3], ICE[4] }
  local function ring(L2, wantFront)
    for y = 0, 111 do
      for x = 0, 167 do
        local dx, dy = (x + 0.5 - cx) / 82, (y + 0.5 - cy) / 18
        local d = math.sqrt(dx * dx + dy * dy)
        if d > 0.6 and d < 0.99 and ((dy >= 0) == wantFront) then
          -- Bands: an inner dim ring, a gap, the bright main ring, a thin outer one.
          local band = d < 0.68 and 0.32 or (d < 0.71 and nil or (d < 0.88 and 0.6 or (d < 0.9 and nil or 0.45)))
          if band then
            local a = math.atan(dy, dx) / (math.pi * 2) + turn * 0.25
            local grain = hash(math.floor(a * 220), math.floor(d * 40), 9)
            local lit = band + (dx < 0 and 0.12 or -0.06) + (L.noise(d * 30, 0, 12) - 0.5) * 0.18
            local c = dither(ICE, lit, x, y)
            if grain > 0.94 then c = ICE[10] elseif grain > 0.86 then c = ICE[9] end
            K.put(L2, x, y, c)
          end
        end
      end
    end
  end
  ring(back, false)
  K.ellipse(body, cx, cy, r, r, function(dx, dy, d, x, y)
    local band = BANDS[math.floor((dy * 0.5 + 0.5) * #BANDS + math.sin(dx * 5 + turn * math.pi * 2) * 0.4) % #BANDS + 1]
    local lit = -dx * 0.6 - dy * 0.5 + 0.4
    if lit < 0 and bayer(x, y) > lit + 1 then return ICE[1] end
    if lit < 0.18 and bayer(x, y) > (lit + 0.3) * 2 then return ICE[2] end
    if d > 0.93 and dx < -0.2 then return ICE[9] end
    -- A storm: a pale oval that drifts with the bands.
    local sx, sy = dx - 0.25 + math.sin(turn * math.pi * 2) * 0.05, dy - 0.28
    if sx * sx * 4 + sy * sy * 16 < 0.05 then return sx * sx * 4 + sy * sy * 16 < 0.02 and ICE[8] or ICE[7] end
    return band
  end)
  -- The rings' shadow across the planet.
  for x = cx - r, cx + r do
    local y = cy + 2 + math.floor((x - cx) * 0.03)
    if body[y] and body[y][x] then K.put(body, x, y, ICE[2]) end
  end
  ring(front, true)
  K.outline(body, back, OUTLINE)
  return { anillo_atras = back, planeta = body, anillo_delante = front }
end, 0.16)

-- ——— A glint on the ice: a four-pointed flare that grows and fades. 6 frames.
L.build(OUT, WEB, 'flash', 32, 32, 6, { 'destello' }, function(K, f)
  local g = K.layer()
  local size = ({ 3, 7, 12, 9, 5, 2 })[f + 1]
  local c = 16
  for i = -size, size do
    local t = 1 - math.abs(i) / (size + 1)
    local col = t > 0.7 and ICE[10] or (t > 0.4 and ICE[8] or ICE[6])
    K.put(g, c + i, c, col)
    K.put(g, c, c + i, col)
    if math.abs(i) < size / 2.5 then
      K.put(g, c + i, c + i, ICE[7])
      K.put(g, c + i, c - i, ICE[7])
    end
  end
  K.put(g, c, c, '#ffffff')
  return { destello = g }
end, 0.07)

-- ——— Floating ice chunks: faceted, a lit face and a shadow face. A strip of 3 variants.
L.build(OUT, WEB, 'rocks', 40, 32, 3, { 'hielo', 'filo' }, function(K, f)
  local chunk, rim = K.layer(), K.layer()
  local sizes = { { 17, 12 }, { 12, 9 }, { 8, 6 } }
  local rx, ry = sizes[f + 1][1], sizes[f + 1][2]
  K.ellipse(chunk, 20, 16, rx, ry, function(dx, dy, d, x, y)
    -- Facets: a polygonal edge from noise in angle steps.
    local a = math.floor((math.atan(dy, dx) + math.pi) / (math.pi * 2) * 7)
    if d > 0.72 + hash(a, f, 3) * 0.25 then return nil end
    local face = (dx + dy < 0) and 0.62 or 0.3
    return dither(ICE, face + (hash(a, f, 4) - 0.5) * 0.15 - d * 0.1, x, y)
  end)
  for y = 0, 31 do
    for x = 0, 39 do
      if chunk[y][x] and (not chunk[y][x - 1] or not (chunk[y - 1] and chunk[y - 1][x])) and x < 24 then K.put(rim, x, y, ICE[9]) end
    end
  end
  K.outline(chunk, rim, OUTLINE)
  return { hielo = chunk, filo = rim }
end)
