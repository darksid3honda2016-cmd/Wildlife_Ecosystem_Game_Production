"""Cut one view from a 4-view character sheet (dark smooth background) into a transparent sprite.
Background removal: texture/edge mask + closing + flood-fill from borders (no ML). Usage:
python tools/sheet_to_sprite.py <sheet.png> <out.png> <x0> <x1> [size=256]"""
import sys
from PIL import Image, ImageFilter, ImageDraw, ImageChops

def cut(src, dst, x0, x1, size=256):
    im = Image.open(src).convert("RGB")
    im = im.crop((x0, 0, x1, im.height))
    g = im.convert("L")
    edges = g.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(3)).point(lambda v: 255 if v > 6 else 0)
    bright = g.point(lambda v: 255 if v > 150 else 0)
    m = ImageChops.lighter(edges, bright)
    m = m.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))  # close gaps
    # Flood background from the border; everything not reached is subject (fills holes).
    ff = m.copy()
    for x in range(0, ff.width, 8):
        for y in (0, ff.height - 1):
            if ff.getpixel((x, y)) == 0: ImageDraw.floodfill(ff, (x, y), 128)
    for y in range(0, ff.height, 8):
        for x in (0, ff.width - 1):
            if ff.getpixel((x, y)) == 0: ImageDraw.floodfill(ff, (x, y), 128)
    # Keep only the component at the centre (drops bits of neighbouring views).
    ff = ff.point(lambda v: 0 if v == 128 else 255)
    d = ImageDraw.Draw(ff); d.rectangle((0, 0, ff.width - 1, ff.height - 1), outline=0, width=6)
    ImageDraw.floodfill(ff, (ff.width // 2, int(ff.height * 0.55)), 200)
    alpha = ff.point(lambda v: 255 if v == 200 else 0)
    alpha = alpha.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
    out = im.convert("RGBA"); out.putalpha(alpha)
    out = out.crop(alpha.getbbox())
    w, h = out.size; s = max(w, h)
    sq = Image.new("RGBA", (s, s)); sq.paste(out, ((s - w) // 2, (s - h) // 2))
    sq.resize((size, size), Image.LANCZOS).save(dst)

if __name__ == "__main__":
    a = sys.argv; cut(a[1], a[2], int(a[3]), int(a[4]), int(a[5]) if len(a) > 5 else 256)
