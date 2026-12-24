"""Build the grass tuft sprite used by the InstancedMesh grass cards.

Source: assets/models/src/grass_tuft_v2.png (420x420 RGB on a flat blue-grey backdrop).
The backdrop is keyed out (soft matte + colour un-premultiply so no blue fringe remains),
the tuft is cropped to its content box, padded to a square and resized to 256x256.
Output: assets/textures/grass_tuft.webp (RGBA, alpha-tested in-game at 0.42).

Run: python tools/build_grass.py
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'models', 'src', 'grass_tuft_v2.png')
OUT = os.path.join(ROOT, 'assets', 'textures', 'grass_tuft.webp')


def build():
    rgb = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = border.mean(0)
    # flat backdrop -> channel distance matte, smooth ramp avoids hard keying jaggies
    d = np.abs(rgb - bg).max(-1)
    alpha = np.clip((d - 7.0) / 20.0, 0.0, 1.0)
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)
    # remove the backdrop contribution from semi-transparent edge pixels
    clean = np.clip((rgb - bg * (1.0 - alpha[..., None])) / np.maximum(alpha[..., None], 0.08), 0, 255)

    ys, xs = np.where(alpha > 0.06)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    side = max(y1 - y0, x1 - x0) + 6
    cy, cx = (y0 + y1) // 2, (x0 + x1) // 2
    top, left = cy - side // 2, cx - side // 2
    rgba = np.dstack([clean, alpha * 255.0]).astype(np.uint8)
    canvas = np.zeros((side, side, 4), dtype=np.uint8)
    sy0, sx0 = max(0, top), max(0, left)
    sy1, sx1 = min(rgba.shape[0], top + side), min(rgba.shape[1], left + side)
    canvas[sy0 - top:sy1 - top, sx0 - left:sx1 - left] = rgba[sy0:sy1, sx0:sx1]

    img = Image.fromarray(canvas, 'RGBA').resize((256, 256), Image.LANCZOS)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img.save(OUT, 'WEBP', quality=88, method=6)
    print('wrote', OUT, img.size, round(os.path.getsize(OUT) / 1024, 1), 'KB')


if __name__ == '__main__':
    build()
