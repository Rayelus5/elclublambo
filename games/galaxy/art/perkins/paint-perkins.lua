-- Galaxy Survivor: PERKINS, the station's AI, as a 32×32 pixel-art portrait (tutorial v2, approved demo 2026-12-04).
-- A compact terminal: a steel bezel, a Terminal-green screen with scanlines and his face (two eyes and a waveform
-- mouth), an antenna whose tip blinks, a short neck. Flat, few tones per material, 1 px #0b0c24 outline.
-- Frames: 0 idle, 1 blink, 2-4 talk, 5 thinking, 6 happy, 7 idle (antenna tip off).
-- Run (from games/galaxy):
--   aseprite -b --script-param out=art/perkins --script-param web=apps/web/src/perkins --script art/perkins/paint-perkins.lua
local OUT = app.params['out']
local WEB = app.params['web'] or OUT
local here = app.fs.filePath(debug.getinfo(1, 'S').source:sub(2))
local L = dofile(app.fs.joinPath(app.fs.joinPath(app.fs.filePath(here), 'lobby'), 'lib.lua'))

local O = '#0b0c24'
local BEZ = { '#151838', '#20234f', '#2a2f5e', '#3a4278', '#6670b0', '#8890c4' }
local SCR = { '#04281c', '#06362a', '#0b7352', '#17b07e', '#45e3a6', '#a6ffd9', '#e6fff6' }
local TIP_ON, TIP_OFF = '#ff6b7a', '#9c2238'

local function rounded(x, y, x0, y0, x1, y1, r)
  if x < x0 or x > x1 or y < y0 or y > y1 then return false end
  local cx = x < x0 + r and x0 + r or (x > x1 - r and x1 - r or x)
  local cy = y < y0 + r and y0 + r or (y > y1 - r and y1 - r or y)
  local dx, dy = x - cx, y - cy
  return dx * dx + dy * dy <= r * r + 0.5
end

L.build(OUT, WEB, 'portrait', 32, 32, 8, { 'cuerpo', 'pantalla', 'cara', 'luz' }, function(K, f)
  local body, screen, face, light = K.layer(), K.layer(), K.layer(), K.layer()
  -- Neck and base.
  K.rect(body, 13, 26, 18, 27, BEZ[2])
  K.rect(body, 14, 26, 15, 27, BEZ[3])
  K.rect(body, 9, 28, 22, 29, BEZ[3])
  K.rect(body, 9, 28, 22, 28, BEZ[4])
  -- Antenna, top right of the bezel.
  K.rect(body, 23, 2, 23, 6, BEZ[4])
  -- Bezel: rounded, lit from the top left.
  for y = 0, 31 do
    for x = 0, 31 do
      if rounded(x, y, 3, 6, 28, 25, 4) then
        local t = (y < 9 and 4) or (x < 6 and 4) or (y > 22 and 2) or 3
        if (x == 4 or x == 5) and y > 9 and y < 22 then t = 4 end
        K.put(body, x, y, BEZ[t])
      end
    end
  end
  -- Side bolts.
  K.rect(body, 1, 13, 2, 17, BEZ[3])
  K.put(body, 1, 13, BEZ[5])
  K.rect(body, 29, 13, 30, 17, BEZ[2])
  -- Screen, with scanlines and a soft glow toward its centre.
  for y = 9, 22 do
    for x = 6, 25 do
      if rounded(x, y, 6, 9, 25, 22, 2) then
        -- Soft scanlines: two close tones, and a slightly brighter centre.
        local dx, dy = (x - 15.5) / 10, (y - 15.5) / 7
        local centre = dx * dx + dy * dy < 0.6
        local c = centre and SCR[2] or SCR[1]
        if y % 3 == 0 and not centre then c = SCR[2] end
        K.put(screen, x, y, c)
      end
    end
  end
  -- A glare on the glass, top left.
  K.rect(light, 7, 10, 9, 10, SCR[4])
  K.put(light, 7, 11, SCR[4])
  -- The face.
  local EYE = SCR[6]
  local function eye(x0, open)
    if open == 'open' then
      K.rect(face, x0, 12, x0 + 2, 15, EYE)
      K.put(face, x0, 12, SCR[7])
    elseif open == 'blink' then
      K.rect(face, x0, 14, x0 + 2, 14, EYE)
    elseif open == 'up' then
      K.rect(face, x0 + 1, 12, x0 + 2, 13, EYE)
    elseif open == 'happy' then
      K.put(face, x0, 14, EYE)
      K.rect(face, x0 + 1, 13, x0 + 1, 13, EYE)
      K.put(face, x0 + 2, 14, EYE)
    end
  end
  local eyes = ({ 'open', 'blink', 'open', 'open', 'open', 'up', 'happy', 'open' })[f + 1]
  eye(10, eyes)
  eye(19, eyes)
  -- The mouth: a flat line at rest, an equaliser of bars while he talks, three dots while he thinks, a smile when
  -- he is pleased.
  local BARS = {
    [2] = { 1, 2, 3, 2, 1, 2, 1 },
    [3] = { 2, 3, 1, 3, 2, 3, 2 },
    [4] = { 1, 1, 2, 3, 2, 1, 1 },
  }
  if BARS[f] then
    for i, h in ipairs(BARS[f]) do
      local x = 9 + i * 2
      K.rect(face, x, 20 - h, x, 20, i % 2 == 0 and SCR[6] or SCR[5])
    end
  elseif f == 5 then
    for i = 0, 2 do K.rect(face, 12 + i * 3, 19, 13 + i * 3, 20, i == 1 and SCR[7] or SCR[5]) end
  elseif f == 6 then
    K.rect(face, 12, 20, 19, 20, SCR[5])
    K.put(face, 11, 19, SCR[5])
    K.put(face, 20, 19, SCR[5])
    K.rect(face, 13, 21, 18, 21, SCR[4])
  else
    K.rect(face, 12, 19, 19, 20, SCR[5])
    K.rect(face, 12, 19, 19, 19, SCR[6])
  end
  -- Antenna tip: lit on most frames.
  local tip = (f == 7 or f == 1) and TIP_OFF or TIP_ON
  K.rect(light, 22, 0, 24, 1, tip)
  if tip == TIP_ON then K.put(light, 22, 0, '#ffb3bd') end
  K.outline(body, screen, O)
  return { cuerpo = body, pantalla = screen, cara = face, luz = light }
end, 0.12)
