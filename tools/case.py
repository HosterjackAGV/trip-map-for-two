"""Le case di Budapest com'e' scritto in OpenStreetMap: piani, eta', tipo. Serve alla vista dalla strada per dare a ogni casa l'altezza e lo stile giusti.

Uso: python -I case.py Budapest.osm.pbf ../app/case.bin
Esce (gzip): numero di punti (uint32), poi in colonna x e y in quarti di metro nel sistema di scene.js (int16), area (8*log2 m2), altezza della facciata e tetto in quarti di metro, stile (un byte ciascuno).
Le tessere della mappa raggruppano le case e i loro numeri non servono: si ritrovano dal punto che cade dentro. Una casa a cavallo di due tessere ha un punto per parte.
Stile: 0 ottocento, 1 moderno, 2 villa o casa bassa, 3 palazzo, 4 chiesa, 5 rimessa o capannone, 6 mattoni a vista anni Trenta, 7 sparisce perche' al suo posto c'e' il monumento.
Chi non ha i piani li prende dai vicini attaccati; chi non ha vicini resta fuori e decide l'app.
"""
import array, collections, gzip, json, math, os, re, sys
sys.path.append(os.path.join(os.environ.get("APPDATA", ""), "Python", "Python%d%d" % sys.version_info[:2], "site-packages"))
import osmium
from shapely import wkb
from shapely.geometry import box
from shapely.ops import transform
from shapely.strtree import STRtree
sys.stdout.reconfigure(encoding="utf-8")
BB = (19.013, 47.468, 19.102, 47.532); SC = 1 / (2 * math.pi * 6371008.8 * math.cos(math.radians(47.4975))); N14 = 16384
mx = lambda lon: (lon + 180) / 360
my = lambda lat: (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2
MX0, MY0 = mx(19.05), my(47.4975); lato = 1 / (N14 * SC)
QUI = os.path.dirname(os.path.abspath(__file__)); VIA = set()
for h in re.findall(r'"hide":\[([\d,]+)\]', open(os.path.join(QUI, "../app/landmarks.js"), encoding="utf-8").read()): VIA |= set(map(int, h.split(",")))
fab, B, PARTI = osmium.geom.WKBFactory(), [], []
# palazzi e case che si guardano da vicino: altezza della facciata in metri, stile (numero OSM -> valori), presi da foto e descrizioni pubbliche
MANO = json.load(open(os.path.join(QUI, "case-a-mano.json"), encoding="utf-8"))
num = lambda s: float(re.match(r"\s*(\d+(?:[.,]\d+)?)", s)[1].replace(",", ".")) if s and re.match(r"\s*\d", s) else None
def anno(s):
    m = re.search(r"(1[5-9]\d\d|20[0-2]\d)", s or ""); return int(m[1]) if m else None
class H(osmium.SimpleHandler):
    def area(s, a):
        t = a.tags; b = t.get("building")
        parte = (not b or b == "no") and t.get("building:part", "no") != "no"
        if (not b or b == "no") and not parte: return
        try: g = wkb.loads(fab.create_multipolygon(a), hex=True)
        except Exception: return
        c = g.centroid
        if not (BB[0] < c.x < BB[2] and BB[1] < c.y < BB[3]): return
        g = transform(lambda x, y, z=None: ([(mx(v) - MX0) / SC for v in x], [(MY0 - my(v)) / SC for v in y]), g).buffer(0)
        if g.is_empty: return
        if parte: PARTI.append((g, a.orig_id())); return
        B.append(dict(g=g, id=a.orig_id(), b=b, n=t.get("name") or "", lv=num(t.get("building:levels")), h=num(t.get("height")), rl=num(t.get("roof:levels")), rs=t.get("roof:shape") or "", y=anno(t.get("start_date")), am=t.get("amenity") or "", A=g.area, buchi=sum(len(p.interiors) for p in (g.geoms if hasattr(g, "geoms") else [g]))))
H().apply_file(sys.argv[1], locations=True, idx="flex_mem")
T = STRtree([x["g"] for x in B])
for g, i in PARTI:
    q = g.representative_point()
    for j in T.query(q, predicate="intersects"): B[j]["parti"] = 1
for i, x in enumerate(B):
    x["vic"] = [j for j in T.query(x["g"].buffer(0.8)) if j != i and B[j]["A"] > 100 and x["g"].distance(B[j]["g"]) < 0.7]
RIM = {"garage", "garages", "shed", "carport", "industrial", "warehouse", "hangar", "roof", "greenhouse", "service", "parking", "kiosk", "hut", "transformer_tower"}
for giro in range(3):
    for x in B:
        if x["lv"] or x["A"] < 110 or x["b"] in RIM: continue
        v = sorted(B[j]["lv"] for j in x["vic"] if B[j]["lv"] and B[j]["A"] > 120 and B[j]["b"] not in RIM)
        if v: x["da"] = v[len(v) // 2]
    for x in B:
        if x.get("da"): x["lv"] = x.pop("da"); x["ind"] = 1
C = collections.Counter(); R = []
def punti(g, H0, r, s):
    b = g.bounds
    for tx in range(math.floor((MX0 + b[0] * SC) * N14), math.floor((MX0 + b[2] * SC) * N14) + 1):
        for ty in range(math.floor((MY0 - b[3] * SC) * N14), math.floor((MY0 - b[1] * SC) * N14) + 1):
            x0, y1 = (tx / N14 - MX0) / SC, (MY0 - ty / N14) / SC; q = g.intersection(box(x0, y1 - lato, x0 + lato, y1))
            for p in q.geoms if hasattr(q, "geoms") else [q]:
                if p.area > 6: k = p.representative_point(); R.append((ty, tx, round(k.x * 4), round(k.y * 4), min(255, round(8 * math.log2(max(1, p.area)))), min(255, round(H0 * 4)), min(255, round(r * 4)), s))
for x in B:
    cx, cy = x["g"].centroid.x, x["g"].centroid.y; pest = cx > -300; core = pest and math.hypot(cx - 700, cy) < 2600
    if x["b"] in RIM or x["A"] < 45: s = 5
    elif x["b"] in ("church", "cathedral", "chapel", "synagogue", "temple", "mosque"): s = 4
    elif x["y"]: s = 1 if x["y"] > 1945 else 0
    elif x["rs"] == "flat" and (x["lv"] or 0) >= 3: s = 1
    elif x["buchi"] or len(x["vic"]) >= 2 or (core and x["A"] > 200): s = 0
    elif (x["lv"] or 9) <= 3 and x["A"] < 500: s = 2
    else: s = 1 if (x["lv"] or 0) >= 6 or x["b"] in ("office", "retail", "supermarket", "sports_centre", "hospital", "commercial") else 0 if x["vic"] else 2
    if s == 0 and (x["lv"] or 0) >= 9: s = 1
    n = x["lv"]; H0 = None
    if s == 0 and n and 2 <= n <= 5 and re.search(r"palota|palace", x["n"], re.I): s = 3
    if n:
        if s in (0, 6): H0 = (4.9 + (n - 1) * 4.05 + 0.9) if x["A"] > 110 else 3.4 + (n - 1) * 3.4 + 0.6
        elif s == 3: H0 = 5.4 + (n - 1) * 4.9 + 0.9
        elif s == 1: H0 = 3.6 + (n - 1) * 3.05 + 0.7
        elif s == 2: H0 = 3.3 + (n - 1) * 3.0 + 0.5
        elif s == 4: H0 = max(9, n * 4.5)
        else: H0 = max(2.6, n * 3)
        if s == 0 and n == 1: H0 = 5.6 if x["A"] > 110 else 3.6
    if x["h"] and (s in (4, 5) or not n): H0 = x["h"] * (0.86 if x["rs"] not in ("", "flat") else 1)
    r = 0 if x["rs"] == "flat" or s == 1 and not x["rl"] and x["rs"] == "" else 3.2 if (x["rl"] or 0) >= 1 else 2.6
    if x["A"] < 70: r = 0
    m = MANO.get(str(x["id"]))
    if m: H0, r, s = m.get("h", H0), m.get("r", r), m.get("s", s)
    if x["id"] in VIA: H0, r, s = 5, 0, 7
    elif x.get("parti") and not m: C["a pezzi"] += 1; continue
    if not H0: C["senza"] += 1; continue
    C[s] += 1; C["dai vicini"] += x.get("ind", 0); punti(x["g"], H0, r, s)
for g, i in PARTI:
    if i in VIA: C["parti di monumenti"] += 1; punti(g, 5, 0, 7)
R.sort(); n = len(R); o = array.array("I", [n]).tobytes() + b"".join(array.array(t, [r[k] for r in R]).tobytes() for k, t in ((2, "h"), (3, "h"), (4, "B"), (5, "B"), (6, "B"), (7, "B")))
z = gzip.compress(o, 9, mtime=0); open(sys.argv[2], "wb").write(z); print("case", len(B), "punti", n, dict(C), "byte", len(o), "->", len(z))
if len(sys.argv) > 3:
    for x in sorted(B, key=lambda x: x["n"]):
        if x["n"] and x["A"] > 300 and re.search(sys.argv[3], x["n"], re.I): print(x["id"], x["n"], "|", x["b"], "piani", x["lv"], "alt", x["h"], "anno", x["y"], "tetto", x["rs"], x["rl"], "m2", round(x["A"]))
