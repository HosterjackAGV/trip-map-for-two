"""Le rive vere del Danubio e degli specchi d'acqua grandi, da OpenStreetMap, per la vista dalla strada.

Uso: python -I fiume.py Budapest.osm.pbf ../app/fiume.js
Esce window.FIUME = lista di anelli [x,y,dx,dy,...] in decimetri nel sistema di scene.js; le isole sono anelli a parte, girati al contrario.
"""
import json, math, os, sys
sys.path.append(os.path.join(os.environ.get("APPDATA", ""), "Python", "Python%d%d" % sys.version_info[:2], "site-packages"))
import osmium
from shapely import wkb
from shapely.geometry import box
from shapely.geometry.polygon import orient
from shapely.ops import transform, unary_union
sys.stdout.reconfigure(encoding="utf-8")
LON0, LAT0, R = 19.05, 47.4975, 6371008.8
S = 1 / (2 * math.pi * R * math.cos(math.radians(LAT0)))
mx = lambda lon: (lon + 180) / 360
my = lambda lat: (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2
X0, Y0 = mx(LON0), my(LAT0)
fab, out = osmium.geom.WKBFactory(), []
class H(osmium.SimpleHandler):
    def area(s, a):
        t = a.tags
        if not (t.get("natural") == "water" or t.get("waterway") == "riverbank"): return
        if t.get("water") not in ("river", None) and t.get("waterway") != "riverbank": return
        n = (t.get("name") or "")
        try: g = wkb.loads(fab.create_multipolygon(a), hex=True)
        except Exception as e: print("salto", a.orig_id(), str(e)[:60]); return
        g = transform(lambda xs, ys, z=None: ([(mx(x) - X0) / S for x in xs], [(Y0 - my(y)) / S for y in ys]), g)
        if t.get("water") == "river" or t.get("waterway") == "riverbank" or "Duna" in n:
            out.append(g); print(a.orig_id(), n, t.get("water"), round(g.area / 1e4), "ha")
H().apply_file(sys.argv[1], locations=True, idx="flex_mem")
u = unary_union([g.buffer(0.05) for g in out]).intersection(box(-9799, -6479, 8399, 9799)).simplify(1.0)
P = [orient(p) for p in (u.geoms if hasattr(u, "geoms") else [u]) if p.area > 4000]
r, tot = [], 0
for p in P:
    for ring in [p.exterior, *[i for i in p.interiors]]:
        q = [(round(x * 10), round(y * 10)) for x, y in ring.coords[:-1]]
        if abs(ring.length) < 60: continue
        o = [*q[0]]
        for a, b in zip(q, q[1:]): o += [b[0] - a[0], b[1] - a[1]]
        r.append(o); tot += len(q)
open(sys.argv[2], "w", encoding="utf-8", newline="\n").write("/* Rive del Danubio: dati OpenStreetMap (ODbL), in decimetri. Fatto da tools/fiume.py */\nwindow.FIUME=" + json.dumps(r, separators=(",", ":")) + ";\n")
print("anelli", len(r), "punti", tot, "byte", os.path.getsize(sys.argv[2]), "bordi", [round(v) for v in u.bounds])
