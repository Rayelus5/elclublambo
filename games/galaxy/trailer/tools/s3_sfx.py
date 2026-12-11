"""The Season 3 trailer's sound effects, synthesised (numpy only) to public/s3/sfx/<name>.wav (48 kHz, 16-bit stereo).

src/s3/sfx.json says each sound's length and where its hit is, and where the edit places them (cues). This makes the
files to match, then mixes every cue over public/s3/music.wav the way Remotion does (a plain sum) and reports the
peak, so nothing clips; the mix goes to out/s3/sfx-check.wav to listen to.

    python -I tools/s3_sfx.py            # make the sounds and check the mix
    python -I tools/s3_sfx.py --check    # only check the mix

The sounds: whooshes into cuts, ice cracks for the words, a big ice shatter and a sub hit for the drop and the end
card, risers into the drop and the climax, sparkles for the skins, a purchase «cha-ching», the Núcleo's fall and its
landing, ticks for the cold open's glimpses, a crackling frost bed and a chime for «Ya disponible». Everything in the
key of the track (C minor) where it has a pitch.
"""

import site
import sys

sys.path.append(site.getusersitepackages())

import json  # noqa: E402
import math  # noqa: E402
import wave  # noqa: E402
from pathlib import Path  # noqa: E402

import numpy as np  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
FPS = 60
SHEET = json.loads((ROOT / "src/s3/sfx.json").read_text(encoding="utf-8"))
OUT = ROOT / "public/s3/sfx"

# The notes of C minor the pitched sounds use (Hz).
NOTE = {"C5": 523.25, "Eb5": 622.25, "G5": 783.99, "Bb5": 932.33, "C6": 1046.5, "D6": 1174.66, "Eb6": 1244.51,
        "G6": 1567.98, "Bb6": 1864.66, "C7": 2093.0, "D7": 2349.32, "Eb7": 2489.02, "G7": 3135.96}


def t_axis(sec):
    return np.arange(int(round(sec * SR))) / SR


def svf(x, fc, q=0.7, mode="band"):
    """A state-variable filter (TPT), its cutoff `fc` a number or one value per sample."""
    fc = np.broadcast_to(np.asarray(fc, dtype=np.float64), x.shape)
    g = np.tan(np.pi * np.clip(fc, 10, SR * 0.45) / SR)
    k = 1.0 / q
    a1 = 1.0 / (1.0 + g * (g + k))
    a2 = g * a1
    a3 = g * a2
    out = np.empty_like(x)
    ic1 = ic2 = 0.0
    for i in range(len(x)):
        v3 = x[i] - ic2
        v1 = a1[i] * ic1 + a2[i] * v3
        v2 = ic2 + a2[i] * ic1 + a3[i] * v3
        ic1 = 2 * v1 - ic1
        ic2 = 2 * v2 - ic2
        out[i] = v1 if mode == "band" else v2 if mode == "low" else x[i] - k * v1 - v2
    return out


def onepole_hp(x, fc):
    a = math.exp(-2 * math.pi * fc / SR)
    y = np.empty_like(x)
    prev_x = prev_y = 0.0
    for i in range(len(x)):
        prev_y = a * (prev_y + x[i] - prev_x)
        prev_x = x[i]
        y[i] = prev_y
    return y


def lowpass_fft(x, fc):
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    spec *= 1 / (1 + (f / fc) ** 4)
    return np.fft.irfft(spec, len(x))


def highpass_fft(x, fc):
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    spec *= 1 - 1 / (1 + (f / fc) ** 4)
    return np.fft.irfft(spec, len(x))


def place(buf, sig, at):
    i = int(round(at * SR))
    if i >= len(buf):
        return
    n = min(len(sig), len(buf) - i)
    buf[i:i + n] += sig[:n]


def pan(mono, p):
    """Equal-power pan, p in [-1, 1] (a number or one per sample)."""
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([mono * np.cos(a), mono * np.sin(a)], axis=1)


def env_exp(n, tau):
    return np.exp(-np.arange(n) / SR / tau)


def ping(f, dur, decay, partials=((1, 1.0), (2.76, 0.4), (5.4, 0.18)), rng=None):
    """A small bell or glass ping: a few inharmonic partials, each fading faster the higher it is."""
    t = t_axis(dur)
    out = np.zeros_like(t)
    for mult, amp in partials:
        ph = rng.uniform(0, 2 * np.pi) if rng is not None else 0
        out += amp * np.sin(2 * np.pi * f * mult * t + ph) * np.exp(-t / (decay / mult ** 0.5))
    att = np.minimum(1, t / 0.0015)
    return out * att


def grains(length, count, f_lo, f_hi, dec_lo, dec_hi, rng, density_tau=None, start=0.0, spread=1.0):
    """Glassy tinkles scattered over time (denser at the start when density_tau is set), panned around."""
    buf = np.zeros((int(length * SR), 2))
    for _ in range(count):
        if density_tau:
            at = start + min(length - 0.05, rng.exponential(density_tau))
        else:
            at = start + rng.uniform(0, length - start - 0.05)
        f = math.exp(rng.uniform(math.log(f_lo), math.log(f_hi)))
        dec = rng.uniform(dec_lo, dec_hi)
        g = ping(f, min(dec * 5, 0.6), dec, rng=rng) * rng.uniform(0.3, 1.0)
        place(buf, pan(g, rng.uniform(-spread, spread)), at)
    return buf


def click(n_ms, rng, fc=3000):
    n = int(n_ms * SR / 1000)
    x = rng.standard_normal(n) * np.exp(-np.arange(n) / (n / 4))
    return highpass_fft(np.concatenate([x, np.zeros(256)]), fc)[: n + 256]


def crackle(length, count, rng, tau=0.05, f_lo=1800, f_hi=9000):
    """Ice cracking: tiny sharp pops, dense at first."""
    buf = np.zeros((int(length * SR), 2))
    for _ in range(count):
        at = min(length - 0.02, rng.exponential(tau))
        n = int(rng.uniform(0.002, 0.009) * SR)
        f = math.exp(rng.uniform(math.log(f_lo), math.log(f_hi)))
        tt = np.arange(n) / SR
        pop = np.sin(2 * np.pi * f * tt + rng.uniform(0, 6.28)) * np.exp(-tt / (n / SR / 3))
        pop[0] += rng.choice([-1, 1]) * 0.8
        place(buf, pan(pop * rng.uniform(0.3, 1.0), rng.uniform(-0.6, 0.6)), at)
    return buf


def sat(x, drive=1.5):
    return np.tanh(x * drive) / np.tanh(drive)


# The hits on downbeats start this much after the beat: the track's kick owns its first 30 ms (it peaks at 0.8 there,
# then drops to 0.35), and a hit right behind it is heard as one with it, without the two peaks adding up.
BEHIND = 0.03


def fit(x, length, peak=0.7, soft=0.0, delay=0.0):
    """To the file's exact length (`delay` of silence first), a short fade at the end, peak-normalised; `soft` rounds
    off the highest peaks (a gentle limiter)."""
    n = int(round(length * SR))
    if x.ndim == 1:
        x = pan(x, 0)
    if delay > 0:
        x = np.concatenate([np.zeros((int(delay * SR), 2)), x])
    if soft > 0:
        m = np.abs(x).max()
        if m > 0:
            x = np.tanh(x / m * (1 + soft * 3)) / np.tanh(1 + soft * 3)
    if len(x) < n:
        x = np.concatenate([x, np.zeros((n - len(x), 2))])
    x = x[:n].copy()
    fade = min(n, int(0.006 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    m = np.abs(x).max()
    return x * (peak / m) if m > 0 else x


# ——— The sounds ———

def whoosh(length, hit, seed, bright=1.0):
    rng = np.random.default_rng(seed)
    t = t_axis(length)
    noise = rng.standard_normal(len(t))
    # The band rises into the hit and falls after it.
    rise = np.clip(t / hit, 0, 1)
    fall = np.clip((t - hit) / (length - hit), 0, 1)
    fc = np.where(t < hit, 300 * (1 + 10 * bright * rise ** 2), 3300 * bright * (1 - fall) + 500)
    band = svf(noise, fc, q=1.4)
    air = svf(noise, fc * 2.2, q=0.8, mode="high") * 0.25
    amp = np.where(t < hit, (rise ** 2.4), np.exp(-(t - hit) / (0.06 + 0.08 * bright)))
    sig = (band + air) * amp
    # It passes from one side to the other.
    p = np.clip((t - hit * 0.4) / (hit * 1.2), 0, 1) * 1.2 - 0.6
    return fit(pan(sig, p), length, 0.7)


# The track's kick peaks 10-25 ms after each beat: a crack on its own starts past that, while the kick is falling.
CRACK_BEHIND = 0.055


def crack(length, seed, pitch=1.0, delay=CRACK_BEHIND):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    # The snap: a click and a bright burst.
    c = click(4, rng, 2500) * 1.4
    place(buf, pan(c, 0), 0)
    noise = rng.standard_normal(int(0.12 * SR))
    burst = svf(noise, 2600 * pitch, q=1.1) * env_exp(len(noise), 0.03)
    place(buf, pan(burst, -0.1), 0.0)
    # The body: a short low «thock» of the ice.
    tt = t_axis(0.09)
    thock = np.sin(2 * np.pi * 165 * pitch * tt * (1 - tt * 2)) * np.exp(-tt / 0.025)
    place(buf, pan(thock * 0.9, 0), 0)
    # The splinters running away, and a little glass.
    buf += crackle(length, 55, rng, tau=0.045) * 0.55
    buf += grains(length, 10, 2400 * pitch, 6200 * pitch, 0.03, 0.09, rng, density_tau=0.06, spread=0.7) * 0.35
    return fit(buf, length, 0.72, soft=0.4, delay=delay)


def tick(length, seed):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    place(buf, pan(click(2, rng, 4000), 0), 0)
    buf += crackle(length, 12, rng, tau=0.02, f_lo=3000, f_hi=10000) * 0.8
    place(buf, pan(ping(NOTE["G7"], 0.25, 0.05, rng=rng) * 0.35, 0.2), 0.0)
    return fit(buf, length, 0.6, soft=0.4, delay=BEHIND * 0.8)


def sub(length):
    t = t_axis(length)
    f = 38 + 62 * np.exp(-t / 0.05)
    phase = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(phase) * np.exp(-t / 0.32)
    body = sat(body * 1.3, 2.0)
    rng = np.random.default_rng(4)
    thump = lowpass_fft(rng.standard_normal(len(t)), 180) * np.exp(-t / 0.04) * 1.5
    # It swells in over 25 ms: the track's kick owns the first instant, the sub takes over just after it.
    att = np.minimum(1, t / 0.025) ** 2
    return fit((body + thump) * att, length, 0.75, soft=0.3, delay=BEHIND)


def shatter(length, seed):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    # The break: a hard crack and a wide burst of noise.
    place(buf, crack(0.6, seed + 1, 0.8, delay=0) * 1.0, 0)
    noise = rng.standard_normal(int(0.6 * SR))
    burst = highpass_fft(noise, 1200) * env_exp(len(noise), 0.09)
    place(buf, np.stack([burst, np.roll(burst, 37)], axis=1) * 0.5, 0)
    # The shards: hundreds of glassy tinkles, dense first, then the last few falling.
    buf += grains(length, 150, 1800, 7500, 0.04, 0.2, rng, density_tau=0.3) * 0.5
    buf += grains(length, 22, 2500, 6000, 0.06, 0.16, rng, start=0.5) * 0.3
    buf += crackle(length, 120, rng, tau=0.18) * 0.35
    buf *= np.exp(-t_axis(length) / 0.9)[:, None] * 0.7 + 0.3
    return fit(buf, length, 0.75, soft=0.3, delay=BEHIND)


def riser(length, seed):
    rng = np.random.default_rng(seed)
    t = t_axis(length)
    k = t / length
    noise = rng.standard_normal(len(t))
    fc = 220 * (30 ** k)
    band = svf(noise, fc, q=2.0)
    hiss = highpass_fft(noise, 5000) * k ** 3 * 0.4
    # A tone climbing two octaves (C4 to C6), with a fifth above, slightly detuned.
    f = 261.63 * (4 ** k)
    tone = np.zeros_like(t)
    for mult, det, amp in ((1, 0, 0.6), (1, 0.004, 0.5), (1.5, 0, 0.25)):
        ph = 2 * np.pi * np.cumsum(f * mult * (1 + det)) / SR
        tone += amp * (2 / np.pi) * np.arcsin(np.sin(ph))
    tone = svf(tone, 600 + 5000 * k ** 2, q=0.9, mode="low")
    amp = k ** 2.2
    # A stutter in the last beat: gated on eighth notes, then sixteenths.
    beat = 0.5
    gate = np.ones_like(t)
    last = t > length - beat
    sixteenth = (np.floor((t - (length - beat)) / (beat / 4)) % 2 == 0)
    gate[last] = np.where(sixteenth[last], 1.0, 0.35)
    sig = (band * 1.0 + tone * 0.5 + hiss) * amp * gate
    p = np.sin(t * 2 * np.pi * 0.7) * 0.25
    return fit(pan(sig, p), length, 0.65)


def sparkle(length, seed):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    notes = ["C6", "Eb6", "G6", "Bb6", "C7", "Eb7", "G7"]
    for i, name in enumerate(notes):
        g = ping(NOTE[name], 0.7, 0.18 - i * 0.012, partials=((1, 1.0), (2.0, 0.3), (3.01, 0.12)), rng=rng)
        place(buf, pan(g * (0.6 + 0.4 * (i / len(notes))), -0.6 + 1.2 * i / (len(notes) - 1)), i * 0.028)
    buf += grains(length, 30, 4000, 9000, 0.02, 0.07, rng, density_tau=0.18) * 0.3
    return fit(buf, length, 0.65)


def chaching(length, hit, seed):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    # «Cha»: the drawer, a mechanical shuffle of noise.
    noise = rng.standard_normal(int(0.07 * SR))
    cha = svf(noise, 3200, q=1.6) * np.exp(-np.linspace(0, 4, len(noise)))
    place(buf, pan(cha * 0.8, -0.2), 0)
    place(buf, pan(click(3, rng, 2000), -0.2), 0)
    # «Ching»: two bright bells, a third apart, on the hit.
    bell = ((1, 1.0), (2.41, 0.5), (3.92, 0.3), (5.4, 0.18))
    place(buf, pan(ping(NOTE["G6"], 0.9, 0.35, partials=bell, rng=rng), 0.1), hit)
    place(buf, pan(ping(NOTE["C7"], 0.9, 0.4, partials=bell, rng=rng) * 0.9, 0.25), hit + 0.07)
    # And the coins.
    buf += grains(length, 16, 3000, 6500, 0.03, 0.08, rng, start=hit, spread=0.5) * 0.35
    return fit(buf, length, 0.7)


def fall(length, seed):
    rng = np.random.default_rng(seed)
    t = t_axis(length)
    k = t / length
    f = 1800 * (0.12 ** k)
    ph = 2 * np.pi * np.cumsum(f) / SR
    whistle = np.sin(ph) * (0.3 + 0.7 * k)
    noise = rng.standard_normal(len(t))
    hiss = svf(noise, 2500 * (0.2 ** k) + 200, q=1.2) * k ** 1.5
    drone = sat(np.sin(2 * np.pi * np.cumsum(55 * (0.7 ** k)) / SR) * k * 1.5, 2.5) * 0.5
    sig = (whistle * 0.35 + hiss + drone) * (0.15 + 0.85 * k ** 1.6)
    return fit(sig, length, 0.65)


def boom(length, seed):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    t = t_axis(length)
    f = 30 + 50 * np.exp(-t / 0.08)
    body = sat(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.7) * 1.4, 2.2)
    buf += pan(body, 0)
    thump = lowpass_fft(rng.standard_normal(n), 350) * np.exp(-t / 0.12) * 4
    buf += pan(thump, 0)
    place(buf, crack(0.6, seed + 3, 0.6, delay=0) * 0.6, 0)
    # The rumble of debris settling, and a few pieces bouncing.
    rumble = lowpass_fft(rng.standard_normal(n), 140) * np.exp(-t / 0.9) * 2.0
    buf += np.stack([rumble, np.roll(rumble, 400)], axis=1)
    buf += crackle(length, 60, rng, tau=0.5, f_lo=800, f_hi=4000) * 0.3
    buf *= (np.minimum(1, t / 0.02) ** 2)[:, None]
    return fit(buf, length, 0.78, soft=0.4, delay=BEHIND)


def chime(length, seed):
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    for i, name in enumerate(["C5", "G5", "Eb6", "G6", "C7"]):
        g = ping(NOTE[name], length, 0.9 - i * 0.1, partials=((1, 1.0), (2.0, 0.25), (4.0, 0.08)), rng=rng)
        # A slow shimmer.
        g *= 1 + 0.15 * np.sin(2 * np.pi * (5 + i) * t_axis(length)[: len(g)])
        place(buf, pan(g * (1 - i * 0.1), -0.5 + i * 0.25), i * 0.012)
    buf += grains(length, 24, 3500, 8000, 0.03, 0.1, rng, density_tau=0.3) * 0.25
    return fit(buf, length, 0.65)


def frostbed(length, seed):
    """The cold open's frost: soft crackles, bursts of them on every beat (0.5 s), and a high cold air."""
    rng = np.random.default_rng(seed)
    n = int(length * SR)
    buf = np.zeros((n, 2))
    t = t_axis(length)
    for b in range(int(length / 0.5)):
        at = b * 0.5
        grow = (at / length) ** 1.2
        burst = crackle(0.45, int(6 + 30 * grow), rng, tau=0.05, f_lo=2500, f_hi=9000) * (0.25 + 0.75 * grow)
        place(buf, burst, at)
    air = svf(rng.standard_normal(n), 7000, q=0.8) * 0.05 * np.minimum(1, t / 1.5) * (0.6 + 0.4 * t / length)
    buf += np.stack([air, np.roll(air, 999)], axis=1)
    buf *= np.minimum(1, t / 0.8)[:, None]
    return fit(buf, length, 0.5)


def make():
    OUT.mkdir(parents=True, exist_ok=True)
    F = SHEET["files"]
    sounds = {
        "frostbed": lambda: frostbed(F["frostbed"]["len"], 11),
        "tick": lambda: tick(F["tick"]["len"], 12),
        "riser": lambda: riser(F["riser"]["len"], 13),
        "riser-short": lambda: riser(F["riser-short"]["len"], 14),
        "shatter": lambda: shatter(F["shatter"]["len"], 15),
        "sub": lambda: sub(F["sub"]["len"]),
        "whoosh": lambda: whoosh(F["whoosh"]["len"], F["whoosh"]["hit"], 16),
        "whoosh-short": lambda: whoosh(F["whoosh-short"]["len"], F["whoosh-short"]["hit"], 17, bright=1.3),
        "crack-a": lambda: crack(F["crack-a"]["len"], 18, 1.0),
        "crack-b": lambda: crack(F["crack-b"]["len"], 19, 1.22),
        "sparkle": lambda: sparkle(F["sparkle"]["len"], 20),
        "chaching": lambda: chaching(F["chaching"]["len"], F["chaching"]["hit"], 21),
        "fall": lambda: fall(F["fall"]["len"], 22),
        "boom": lambda: boom(F["boom"]["len"], 23),
        "chime": lambda: chime(F["chime"]["len"], 24),
    }
    for name in F:
        if F[name].get("game"):
            continue
        x = sounds[name]()
        write(OUT / f"{name}.wav", x)
        print(f"sfx: {name:13s} {len(x) / SR:5.2f} s  peak {np.abs(x).max():.2f}")


def write(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def read(path):
    with wave.open(str(path), "rb") as w:
        n, ch, sw = w.getnframes(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(n)
    if sw == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3).astype(np.int32)
        a = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        a = np.where(a >= 1 << 23, a - (1 << 24), a) / float(1 << 23)
    else:
        a = np.frombuffer(raw, "<i2") / 32768.0
    return a.reshape(-1, ch)


def check():
    music = read(ROOT / "public/s3/music.wav")
    mix = music.copy()
    sfx_only = np.zeros_like(music)
    worst = []
    for c in SHEET["cues"]:
        f = SHEET["files"][c["sfx"]]
        path = OUT / f"{c['sfx']}.wav"
        if not path.exists() and f.get("game"):
            print(f"check: {c['sfx']} is not there (the game's sounds: tools/capture.sh sfx game); the edit leaves it out")
            continue
        start_in = c.get("from", 0)
        x = read(path)[int(start_in * SR):] * c["vol"] * SHEET.get("master", 1)
        for hit in c["at"]:
            if hit % 15:
                print(f"check: {c['sfx']} at {hit} is off the grid (not a multiple of 15 frames)")
            place(sfx_only, x, hit / FPS - (f["hit"] - start_in))
    mix += sfx_only
    for hit in sorted({h for c in SHEET["cues"] for h in c["at"]}):
        i = int(hit / FPS * SR)
        w = slice(max(0, i - SR // 10), min(len(mix), i + SR // 2))
        worst.append((float(np.abs(mix[w]).max()), hit))
    worst.sort(reverse=True)
    peak = float(np.abs(mix).max())
    print(f"check: music peak {np.abs(music).max():.3f}, with the effects {peak:.3f} ({20 * math.log10(peak):.1f} dBFS)")
    print("check: loudest cues (peak, frame):", ", ".join(f"{p:.3f}@{h}" for p, h in worst[:8]))
    # Loudness, roughly: RMS above 150 Hz (the sub is felt more than heard), per bar, effects against the music.
    rms = lambda a: float(np.sqrt((highpass_fft(a.mean(axis=1), 150) ** 2).mean()))  # noqa: E731
    for b in range(29):
        s = slice(b * 2 * SR, (b + 1) * 2 * SR)
        m_, e_ = rms(music[s]), rms(sfx_only[s])
        print(f"check: bar {b:2d}  music {m_:.3f}  effects {e_:.3f}  ({20 * math.log10(max(e_, 1e-6) / m_):+.1f} dB)")
    out = ROOT / "out/s3"
    out.mkdir(parents=True, exist_ok=True)
    write(out / "sfx-check.wav", mix)
    print(f"check: mix written to {out / 'sfx-check.wav'}")
    return peak


if __name__ == "__main__":
    if "--check" not in sys.argv:
        make()
    p = check()
    if p > 0.97:
        print("check: PEAK TOO HIGH, lower the volumes in src/s3/sfx.json")
        sys.exit(1)
