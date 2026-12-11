"""Checks for the OST loop's stills.

  python -I tools/ost_check.py grid <png> [px=4]   every px x px block is one colour (render with bloom: false)
  python -I tools/ost_check.py same <a> <b>        the two images are pixel-identical
  python -I tools/ost_check.py diff <a> <b>        mean absolute difference per channel (0-255)
"""

import site
import sys

sys.path.append(site.getusersitepackages())
from PIL import Image, ImageChops, ImageStat  # noqa: E402


def load(p):
    return Image.open(p).convert('RGB')


def grid(path, px=4):
    img = load(path)
    w, h = img.size
    data = img.load()
    bad = 0
    first = None
    for by in range(0, h - h % px, px):
        for bx in range(0, w - w % px, px):
            c = data[bx, by]
            ok = all(data[x, y] == c for y in range(by, by + px) for x in range(bx, bx + px))
            if not ok:
                bad += 1
                first = first or (bx // px, by // px)
    total = (w // px) * (h // px)
    print(f'grid {path}: {bad} of {total} blocks mixed' + (f', first at virtual {first}' if first else ''))
    return bad == 0


def same(a, b):
    diff = ImageChops.difference(load(a), load(b))
    box = diff.getbbox()
    print(f'same {a} {b}: ' + ('identical' if box is None else f'differ inside {box}'))
    return box is None


def mean_diff(a, b):
    stat = ImageStat.Stat(ImageChops.difference(load(a), load(b)))
    m = sum(stat.mean) / 3
    print(f'diff {a} {b}: {m:.2f}')
    return True


if __name__ == '__main__':
    cmd, *args = sys.argv[1:]
    ok = {'grid': lambda: grid(args[0], int(args[1]) if len(args) > 1 else 4), 'same': lambda: same(*args), 'diff': lambda: mean_diff(*args)}[cmd]()
    sys.exit(0 if ok else 1)
