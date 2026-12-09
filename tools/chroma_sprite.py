"""Cut one view from a green-screen sheet into a transparent sprite.
Usage: python tools/chroma_sprite.py <sheet.png> <out.png> <x0> <x1> [size=256]"""
import sys
from PIL import Image, ImageFilter

def cut(src, dst, x0, x1, size=256):
    im = Image.open(src).convert("RGBA").crop((x0, 0, x1, Image.open(src).height))
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            if g > 120 and g > r * 1.4 and g > b * 1.4: px[x, y] = (0, 0, 0, 0)
            elif g > max(r, b): px[x, y] = (r, max(r, b), b, 255)  # despill green fringe
    a = im.getchannel("A").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    im.putalpha(a); im = im.crop(a.point(lambda v: 255 if v > 40 else 0).getbbox())
    w, h = im.size; s = max(w, h)
    sq = Image.new("RGBA", (s, s)); sq.paste(im, ((s - w) // 2, (s - h) // 2))
    sq.resize((size, size), Image.LANCZOS).save(dst)

if __name__ == "__main__":
    a = sys.argv; cut(a[1], a[2], int(a[3]), int(a[4]), int(a[5]) if len(a) > 5 else 256)
