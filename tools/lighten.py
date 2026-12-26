"""Smaller copies of the surface pictures, for the web.

    python3 tools/lighten.py            (needs Pillow 11.3 or later, with AVIF)

Every picture in public/surface keeps its original, which stays the source and is what a browser
without AVIF gets. Beside it this writes name.avif, and name.phone.avif for handhelds: the distant
panoramas and the architecture atlases at half size (the size a phone has always shown them in),
the rest at full size and a little harder pressed. The colour channels of the stone, bark and gravel
maps hold slopes, not colours, so they are kept in 4:4:4 and at a higher quality.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
HERE = Path(__file__).resolve().parent.parent / 'public' / 'surface'
DATA = ['weather.png', 'chip.png', 'fields.png', 'beads.png', 'bark.png', 'schist.png', 'slate.png', 'groves.png']
# The same list as `compact` in src/surface-images.js.
HALF = ['luce.webp', 'tramonto.webp', 'aretes.webp', 'treeline.webp', 'villages.webp', 'stella.webp', 'bridges.webp', 'forte.webp', 'tunnels.webp']
FULL = ['botany.webp']

def half(im):
    a = np.asarray(im).astype(np.float32)
    h, w, c = a.shape
    return Image.fromarray((a.reshape(h // 2, 2, w // 2, 2, c).mean((1, 3)) + .5).astype(np.uint8), im.mode)

def save(im, name, quality, sampling):
    out = HERE / name
    im.save(out, 'AVIF', quality=quality, subsampling=sampling, range='full', speed=4)
    return out.stat().st_size

before = wide = small = 0
for name in DATA + HALF + FULL:
    im = Image.open(HERE / name)
    im = im.convert('RGBA' if 'A' in im.mode else 'RGB')
    stem = name.split('.')[0]
    old = (HERE / name).stat().st_size
    if name in DATA:
        a, b = save(im, stem + '.avif', 90, '4:4:4'), save(im, stem + '.phone.avif', 78, '4:4:4')
    elif name in HALF:
        sharp = '4:4:4' if stem == 'villages' else '4:2:0'
        a, b = save(im, stem + '.avif', 85, sharp), save(half(im), stem + '.phone.avif', 84, sharp)
    else:
        a, b = save(im, stem + '.avif', 85, '4:4:4'), save(im, stem + '.phone.avif', 78, '4:4:4')
    before += old; wide += a; small += b
    print(f'{name:16} {old/1e6:6.2f}  {a/1e6:6.2f}  {b/1e6:6.2f}', flush=True)
print(f'{"together":16} {before/1e6:6.2f}  {wide/1e6:6.2f}  {small/1e6:6.2f}  MB')
