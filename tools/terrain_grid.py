"""Griglia delle quote di Budapest per il terreno 3D (Copernicus GLO-30 tramite Mapterhorn), ripulita dai tetti.
Uso: python tools/terrain_grid.py        Scrive app/terrain.js e research/osm/terrain.npz"""
import base64, io, math, os, urllib.request
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "research", "osm", "dem"); os.makedirs(CACHE, exist_ok=True)
LON0, LAT0, STEP = 19.05, 47.4975, 40
S = 1 / (2 * math.pi * 6371008.8 * math.cos(math.radians(LAT0)))
mx = lambda lon: (lon + 180) / 360
my = lambda lat: (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
X0, Y0 = mx(LON0), my(LAT0)
W, H, XA, YA = 456, 408, -9800, 9800          # la griglia parte da nord-ovest: x = XA + i*STEP, y = YA - j*STEP
Z, N = 12, 2 ** 12


def tile(x, y):
    f = os.path.join(CACHE, f"{Z}_{x}_{y}.webp")
    if not os.path.exists(f):
        r = urllib.request.Request(f"https://tiles.mapterhorn.com/{Z}/{x}/{y}.webp", headers={"User-Agent": "budapest-trip-prototype/0.1"})
        open(f, "wb").write(urllib.request.urlopen(r, timeout=40).read())
    a = np.asarray(Image.open(f).convert("RGB")).astype(np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


tx0, ty0 = int((X0 + XA * S) * N), int((Y0 - YA * S) * N)
tx1, ty1 = int((X0 + (XA + W * STEP) * S) * N), int((Y0 - (YA - H * STEP) * S) * N)
big = np.block([[tile(x, y) for x in range(tx0, tx1 + 1)] for y in range(ty0, ty1 + 1)])
px = 1 / (N * 512) / S                        # metri per pixel
gx = ((X0 + (XA + np.arange(W) * STEP) * S) * N - tx0) * 512 - 0.5
gy = ((Y0 - (YA - np.arange(H) * STEP) * S) * N - ty0) * 512 - 0.5


def sample(a, lon, lat):
    return float(nd.map_coordinates(a, [[((my(lat)) * N - ty0) * 512 - .5], [(mx(lon) * N - tx0) * 512 - .5]], order=1)[0])


odd = lambda m: int(round(m / px)) | 1
med = nd.median_filter(big, 3)
flat = nd.gaussian_filter(nd.grey_opening(med, size=(odd(170), odd(170))), 34 / px)     # Pest: via i tetti, resta la pianura
hill = nd.gaussian_filter(nd.grey_opening(med, size=(odd(64), odd(64))), 16 / px)        # colline: si salvano cime e crinali
w = np.clip((nd.gaussian_filter(med, 60 / px) - 122) / 24, 0, 1); w = w * w * (3 - 2 * w)
ground = flat * (1 - w) + hill * w
ck = {"Deak ter 105": (19.0545, 47.4975), "Oktogon 108": (19.0636, 47.5053), "Kalvin ter 107": (19.0619, 47.4895), "Eroi 112": (19.0778, 47.5149),
      "Duna 97": (19.0445, 47.5030), "Citadella 220": (19.0465, 47.4868), "Bastione 165": (19.0348, 47.5022), "Castello 155": (19.0397, 47.4962), "Janos-hegy 527": (18.9592, 47.5181), "Normafa 475": (18.9645, 47.5060)}
for n, (lo, la) in ck.items():
    print(f"{n:18s} grezzo {sample(big, lo, la):6.1f}  suolo {sample(ground, lo, la):6.1f}")
g = nd.map_coordinates(ground, np.meshgrid(gy, gx, indexing="ij"), order=1, mode="nearest")
# il Danubio: letto sotto il pelo dell'acqua, banchine sopra (contorno dalle tessere, tools/river.mjs)
import json
from PIL import ImageDraw
Q = 4; img = Image.new("L", (W * Q, H * Q), 0); dr = ImageDraw.Draw(img)
at = lambda r: [((x - XA) / STEP * Q + Q / 2, (YA - y) / STEP * Q + Q / 2) for x, y in r]
rings = json.load(open(os.path.join(ROOT, "research", "osm", "duna.json")))
for hole in (0, 1):
    for o in rings:
        if o["hole"] == hole: dr.polygon(at(o["r"]), fill=0 if hole else 255)
wet = np.asarray(img).reshape(H, Q, W, Q).mean(axis=(1, 3)) / 255
near = nd.maximum_filter(wet, 3) > 0.02
g = np.where(wet > 0.5, 94.6, np.where(wet > 0.02, 97.2, np.where(nd.maximum_filter(wet, 5) > 0.02, np.maximum(g, 101.6), g)))
np.savez_compressed(os.path.join(ROOT, "research", "osm", "terrain.npz"), g=g)
q = np.clip(np.round((g - 90) * 4), 0, 65535).astype(np.int64)     # quarti di metro sopra quota 90
d = np.diff(q.reshape(-1), prepend=0)
out = bytearray()
for v in d:
    if -127 <= v <= 127:
        out.append(v & 255)
    else:
        out += bytes([128]) + int(v).to_bytes(3, "little", signed=True)
b = base64.b64encode(bytes(out)).decode()
open(os.path.join(ROOT, "app", "terrain.js"), "w").write("/* Quote: Copernicus DEM GLO-30 (ESA), tramite Mapterhorn. Suolo stimato senza edifici. */\nwindow.DEM=" + '{"w":%d,"h":%d,"x":%d,"y":%d,"step":%d,"b":"%s"};\n' % (W, H, XA, YA, STEP, b))
print("griglia", W, "x", H, "min", round(g.min(), 1), "max", round(g.max(), 1), "terrain.js", len(b) // 1024, "KB")
