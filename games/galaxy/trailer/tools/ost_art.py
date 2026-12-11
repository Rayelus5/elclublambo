"""The OST loop's art (src/ost): the brand kit's sprite strips brought back to 1x, plus PERKINS.

The kit (C:/Users/rayel/Downloads/branding-galaxy/assets_galaxy_survivor) scales every strip by a whole number with
nearest-neighbour. This finds that number per strip (the largest k for which every k x k block is one colour), checks
it against the folder's expected scale, keeps one pixel per block and writes public/ost/<id>.png, plus
src/ost/art.json with each sprite's size and frame count.

Run it with `python -I tools/ost_art.py` from the trailer folder. Pillow comes from the user's site-packages, added
explicitly so -I still keeps the current folder out of the import path.
"""

import json
import os
import re
import site
import sys

sys.path.append(site.getusersitepackages())
from PIL import Image  # noqa: E402

KIT = r'C:\Users\rayel\Downloads\branding-galaxy\assets_galaxy_survivor'
PERKINS = r'C:\Users\rayel\Desktop\Proyectos\elclublambo\games\galaxy\apps\web\src\perkins\portrait.png'
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'public', 'ost')
JSON = os.path.join(HERE, 'src', 'ost', 'art.json')

# The kit's probe files carry their Spanish names; the loop uses the game's ids.
PROBES = {'lumen': 'lumen', 'bastion': 'bastion', 'chispa': 'spark', 'vigia': 'sentinel', 'ancora': 'anchor', 'prisma': 'prism', 'cometa': 'comet', 'eco': 'echo'}
# (folder, id prefix, expected scale or None to accept what the pixels say)
FOLDERS = [
    ('05_sondas/animaciones', 'probe', 10),
    ('06_enemigos/animaciones', 'enemy', 10),
    ('07_nucleos/animaciones', 'boss', 8),
    ('08_objetos/animaciones', 'obj', None),
]


def uniform(img, k):
    w, h = img.size
    px = img.load()
    for by in range(0, h, k):
        for bx in range(0, w, k):
            c = px[bx, by]
            for y in range(by, by + k):
                for x in range(bx, bx + k):
                    if px[x, y] != c:
                        return False
    return True


def scale_of(img, frames):
    w, h = img.size
    fw = w // frames
    for k in range(min(fw, h), 0, -1):
        if fw % k == 0 and h % k == 0 and uniform(img, k):
            return k
    return 1


def shrink(img, k):
    w, h = img.size
    return img.resize((w // k, h // k), Image.NEAREST) if k > 1 else img.copy()


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.dirname(JSON), exist_ok=True)
    art = {}
    for folder, prefix, expected in FOLDERS:
        path = os.path.join(KIT, folder)
        for name in sorted(os.listdir(path)):
            m = re.match(r'^(?:\d\d_)?(.+?)_(\d)f\.png$', name)
            if not m:
                continue
            slug, frames = m.group(1), int(m.group(2))
            if prefix == 'probe':
                slug = PROBES[slug]
            img = Image.open(os.path.join(path, name)).convert('RGBA')
            k = scale_of(img, frames)
            if expected is not None and k != expected:
                # A sprite whose own pixels are 2x2 blocks reads as a bigger scale: accept multiples of the expected one.
                if k % expected != 0:
                    raise SystemExit(f'{folder}/{name}: scale {k}, expected {expected}')
                k = expected
            small = shrink(img, k)
            alphas = set(small.getchannel('A').tobytes())
            if not alphas <= {0, 255}:
                raise SystemExit(f'{folder}/{name}: semi-transparent pixels {sorted(alphas)}')
            sid = f'{prefix}-{slug}'
            small.save(os.path.join(OUT, f'{sid}.png'))
            w, h = small.size
            art[sid] = {'w': w // frames, 'h': h, 'frames': frames}
    # PERKINS: already 1x, 32 x 32 frames side by side (idle, blink, talk 1-3, thinking, happy, antenna off).
    p = Image.open(PERKINS).convert('RGBA')
    p.save(os.path.join(OUT, 'perkins.png'))
    art['perkins'] = {'w': 32, 'h': p.size[1], 'frames': p.size[0] // 32}
    with open(JSON, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(art, f, indent=1, sort_keys=True)
        f.write('\n')
    print(f'{len(art)} sprites in {OUT}')
    for sid in sorted(art):
        a = art[sid]
        print(f"  {sid}: {a['w']}x{a['h']} x{a['frames']}")


if __name__ == '__main__':
    main()
