-- Galaxy Survivor: shared helpers for the lobby's per-sector key art (art/lobby/paint-<bioma>.lua, 2026-11-28).
-- Layers are tables of hex colours (nil: transparent) painted in code inside Aseprite, saved as editable .aseprite
-- files with named layers and exported as PNG strips (one row of frames) for the lobby's canvas.
local L = {}

L.BAYER = { { 0, 8, 2, 10 }, { 12, 4, 14, 6 }, { 3, 11, 1, 9 }, { 15, 7, 13, 5 } }
--- The Bayer 4×4 threshold of a pixel, 0..1.
function L.bayer(x, y) return (L.BAYER[math.floor(y) % 4 + 1][math.floor(x) % 4 + 1] + 0.5) / 16 end

local COLOURS = {}
function L.colour(c)
  local v = COLOURS[c]
  if not v then
    v = app.pixelColor.rgba(tonumber(c:sub(2, 3), 16), tonumber(c:sub(4, 5), 16), tonumber(c:sub(6, 7), 16), 255)
    COLOURS[c] = v
  end
  return v
end

-- ——— Noise: hashed value noise, smooth, with fbm and a warp. Deterministic (no math.random).
local function hash(ix, iy, seed)
  local h = (ix * 374761393 + iy * 668265263 + seed * 2246822519) % 4294967296
  h = ((h ~ (h >> 13)) * 1274126177) % 4294967296
  h = h ~ (h >> 16)
  return (h % 1000003) / 1000003
end
L.hash = hash
local function smooth(t) return t * t * (3 - 2 * t) end
function L.noise(x, y, seed)
  local ix, iy = math.floor(x), math.floor(y)
  local fx, fy = smooth(x - ix), smooth(y - iy)
  local a, b = hash(ix, iy, seed), hash(ix + 1, iy, seed)
  local c, d = hash(ix, iy + 1, seed), hash(ix + 1, iy + 1, seed)
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy
end
--- Fractal noise, 0..1-ish.
function L.fbm(x, y, seed, octaves)
  local sum, amp, freq, norm = 0, 0.5, 1, 0
  for o = 1, octaves or 5 do
    sum = sum + L.noise(x * freq, y * freq, seed + o * 17) * amp
    norm = norm + amp
    amp = amp * 0.5
    freq = freq * 2.03
  end
  return sum / norm
end
--- Ridged noise (thin bright filaments), 0..1.
function L.ridged(x, y, seed, octaves)
  local sum, amp, freq, norm = 0, 0.5, 1, 0
  for o = 1, octaves or 4 do
    local n = 1 - math.abs(L.noise(x * freq, y * freq, seed + o * 31) * 2 - 1)
    sum = sum + n * n * amp
    norm = norm + amp
    amp = amp * 0.5
    freq = freq * 2.1
  end
  return sum / norm
end

--- 0..1 with a smooth start and end between `a` and `b`.
function L.smoothstep(a, b, t)
  t = math.max(0, math.min(1, (t - a) / (b - a)))
  return t * t * (3 - 2 * t)
end

--- How much of a radial glow centred on (gx, gy) with radii (rx, ry) reaches a pixel, 0..1, squared falloff.
function L.glow(x, y, gx, gy, rx, ry)
  local ex, ey = (x - gx) / rx, (y - gy) / ry
  local e = 1 - math.sqrt(ex * ex + ey * ey)
  return e > 0 and e * e or 0
end

--- A ramp lookup with Bayer dithering: `t` 0..1 picks between neighbouring shades of `ramp`.
function L.dither(ramp, t, x, y)
  if t <= 0 then return ramp[1] end
  if t >= 1 then return ramp[#ramp] end
  local f = t * (#ramp - 1)
  local i = math.floor(f)
  local frac = f - i
  if L.bayer(x, y) < frac then i = i + 1 end
  return ramp[i + 1]
end

-- ——— A canvas of layers.
function L.canvas(W, H)
  local K = { W = W, H = H }
  function K.layer()
    local t = {}
    for y = 0, H - 1 do t[y] = {} end
    return t
  end
  function K.put(Ly, x, y, c)
    x, y = math.floor(x), math.floor(y)
    if c and x >= 0 and y >= 0 and x < W and y < H then Ly[y][x] = c end
  end
  function K.get(Ly, x, y)
    x, y = math.floor(x), math.floor(y)
    if x >= 0 and y >= 0 and x < W and y < H then return Ly[y][x] end
  end
  function K.rect(Ly, x0, y0, x1, y1, c)
    for y = y0, y1 do for x = x0, x1 do K.put(Ly, x, y, c) end end
  end
  function K.line(Ly, x0, y0, x1, y1, c)
    local n = math.max(math.abs(x1 - x0), math.abs(y1 - y0), 1)
    for i = 0, n do K.put(Ly, math.floor(x0 + (x1 - x0) * i / n + 0.5), math.floor(y0 + (y1 - y0) * i / n + 0.5), c) end
  end
  --- A filled ellipse, its colour chosen per pixel by `f(dx, dy, d, x, y)` (d: 0 at the centre, 1 at the edge).
  function K.ellipse(Ly, cx, cy, rx, ry, f)
    for y = math.floor(cy - ry) - 1, math.ceil(cy + ry) + 1 do
      for x = math.floor(cx - rx) - 1, math.ceil(cx + rx) + 1 do
        local dx, dy = (x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry
        local d = math.sqrt(dx * dx + dy * dy)
        if d <= 1 then
          local c = f(dx, dy, d, x, y)
          if c then K.put(Ly, x, y, c) end
        end
      end
    end
  end
  --- A 1 px outline in `c` round every painted pixel of `src`, written into `dst` where it is empty.
  function K.outline(src, dst, c)
    for y = 0, H - 1 do
      for x = 0, W - 1 do
        if not src[y][x] then
          local n = (x > 0 and src[y][x - 1]) or (x < W - 1 and src[y][x + 1]) or (y > 0 and src[y - 1][x]) or (y < H - 1 and src[y + 1][x])
          if n and not dst[y][x] then dst[y][x] = c end
        end
      end
    end
  end
  function K.image(Ly)
    local img = Image(W, H, ColorMode.RGB)
    for y = 0, H - 1 do
      local row = Ly[y]
      for x = 0, W - 1 do
        local c = row[x]
        if c then img:drawPixel(x, y, L.colour(c)) end
      end
    end
    return img
  end
  return K
end

--- Saves the editable .aseprite (named layers, frames) to `out` and the web strip (frames in one row) to `web`.
function L.build(out, web, name, W, H, frames, names, paint, duration)
  local K = L.canvas(W, H)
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
    local res = paint(K, f - 1, frames)
    for i, n in ipairs(names) do
      if res[n] then spr:newCel(layers[i], f, K.image(res[n]), Point(0, 0)) end
    end
  end
  spr:saveAs(out .. '/' .. name .. '.aseprite')
  local sheet = Image(W * frames, H, ColorMode.RGB)
  for f = 1, frames do
    local frame = Image(W, H, ColorMode.RGB)
    frame:drawSprite(spr, f)
    sheet:drawImage(frame, Point((f - 1) * W, 0))
  end
  sheet:saveAs(web .. '/' .. name .. '.png')
  spr:close()
end

return L
