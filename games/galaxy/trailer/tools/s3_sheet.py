"""Contact sheet: sheet.py <out.png> <cols> <thumb-width> <png>... (each labelled with its frame and bar)."""
import site
import sys

sys.path.append(site.getusersitepackages())
from pathlib import Path  # noqa: E402

from PIL import Image, ImageDraw  # noqa: E402

out, cols, tw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = [Path(p) for p in sys.argv[4:] if Path(p).exists()]
ims = [Image.open(p).convert("RGB") for p in files]
th = round(ims[0].height * tw / ims[0].width)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new("RGB", (cols * (tw + 6) + 6, rows * (th + 26) + 6), (20, 20, 28))
d = ImageDraw.Draw(sheet)
for i, (p, im) in enumerate(zip(files, ims)):
    x = 6 + (i % cols) * (tw + 6)
    y = 6 + (i // cols) * (th + 26)
    sheet.paste(im.resize((tw, th), Image.LANCZOS), (x, y + 20))
    tail = p.stem.split("-")[-1]
    label = f"{p.stem}  bar {int(tail) / 120:.2f}" if tail.isdigit() else p.stem
    d.text((x, y + 4), label, fill=(230, 230, 240))
sheet.save(out)
print(out, sheet.size)
