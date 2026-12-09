"""Shrink a GLB by downscaling embedded textures (max side N, PNG->JPEG where no alpha). Geometry, skin, animations untouched.
Usage: python tools/shrink_glb.py <in.glb> <out.glb> [max_side=1024]"""
import io, json, struct, sys
from PIL import Image

def shrink(src, dst, max_side=1024):
    b = open(src, "rb").read()
    jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl])
    bin_off = 20 + jl + 8; binb = b[bin_off:bin_off + struct.unpack("<I", b[20 + jl:24 + jl])[0]]
    views = j["bufferViews"]; data = [binb[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in views]
    for img in j.get("images", []):
        if "bufferView" not in img: continue
        i = img["bufferView"]; im = Image.open(io.BytesIO(data[i])); im.load()
        if max(im.size) > max_side: im.thumbnail((max_side, max_side), Image.LANCZOS)
        out = io.BytesIO()
        if im.mode in ("RGBA", "LA") and im.getchannel("A").getextrema()[0] < 255:
            im.save(out, "PNG", optimize=True); img["mimeType"] = "image/png"
        else:
            im.convert("RGB").save(out, "JPEG", quality=88); img["mimeType"] = "image/jpeg"
        data[i] = out.getvalue()
    nb = bytearray()
    for v, d in zip(views, data):
        while len(nb) % 4: nb.append(0)
        v["byteOffset"] = len(nb); v["byteLength"] = len(d); nb += d
    while len(nb) % 4: nb.append(0)
    j["buffers"][0]["byteLength"] = len(nb)
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(nb)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(nb), 0x004E4942)); f.write(nb)

if __name__ == "__main__":
    a = sys.argv; shrink(a[1], a[2], int(a[3]) if len(a) > 3 else 1024)
