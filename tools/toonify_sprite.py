"""Toon post-process for top-down sprites: flatten colours (smooth + palette quantize) and add a dark outline.
Usage: python tools/toonify_sprite.py <in.png> <out.png> [colors=14] [outline_px=3]"""
import sys
from PIL import Image, ImageFilter, ImageChops

def toonify(src, dst, colors=14, outline=3):
    im = Image.open(src).convert("RGBA")
    a = im.getchannel("A")
    rgb = im.convert("RGB").filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.SMOOTH_MORE)
    # Flat colour regions: quantize to a small palette (cel look), slight saturation lift.
    flat = rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    from PIL import ImageEnhance
    flat = ImageEnhance.Color(flat).enhance(1.15)
    # Inner ink lines: edges between colour regions, kept subtle.
    edges = flat.convert("L").filter(ImageFilter.FIND_EDGES).point(lambda v: 255 if v > 40 else 0)
    ink = Image.new("RGB", flat.size, (40, 30, 35))
    flat = Image.composite(ink, flat, edges.point(lambda v: 90 if v else 0))
    # Outer outline: dilate alpha, paint ink under the sprite.
    hard = a.point(lambda v: 255 if v > 100 else 0)
    grown = hard.filter(ImageFilter.MaxFilter(outline * 2 + 1))
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste((30, 22, 28, 255), (0, 0), grown)
    body = flat.convert("RGBA"); body.putalpha(hard)
    out.alpha_composite(body)
    out.save(dst)

if __name__ == "__main__":
    toonify(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 14, int(sys.argv[4]) if len(sys.argv) > 4 else 3)
