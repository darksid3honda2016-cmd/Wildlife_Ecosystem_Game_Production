"""Cut one view from a green-screen (#00FF00) sheet into a transparent, head-up sprite.
Strict key (near-pure green only) so green animals (frogs) survive; only the centre-connected subject is kept.
Usage: python tools/chroma_sprite.py <sheet.png> <out.png> <x0> <y0> <x1> <y1> [rotate_deg=0] [size=256]"""
import sys
from PIL import Image, ImageFilter, ImageDraw

def cut(src, dst, box, rot=0.0, size=256):
    im = Image.open(src).convert("RGBA").crop(box)
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            if g > 170 and r < 90 and b < 90 and g - max(r, b) > 120: px[x, y] = (0, 0, 0, 0)
            elif g > 150 and g - max(r, b) > 90: px[x, y] = (r, (g + max(r, b)) // 2, b, 255)  # despill fringe
    m = im.getchannel("A").point(lambda v: 255 if v else 0)
    ImageDraw.floodfill(m, (m.width // 2, m.height // 2), 200)
    a = m.point(lambda v: 255 if v == 200 else 0).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    im.putalpha(a); im = im.crop(a.point(lambda v: 255 if v > 40 else 0).getbbox())
    if rot: im = im.rotate(rot, expand=True)
    w, h = im.size; s = max(w, h)
    sq = Image.new("RGBA", (s, s)); sq.paste(im, ((s - w) // 2, (s - h) // 2))
    sq.resize((size, size), Image.LANCZOS).save(dst)

if __name__ == "__main__":
    a = sys.argv
    cut(a[1], a[2], tuple(int(v) for v in a[3:7]), float(a[7]) if len(a) > 7 else 0, int(a[8]) if len(a) > 8 else 256)
