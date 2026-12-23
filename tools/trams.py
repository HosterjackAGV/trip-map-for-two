"""Corse dei tram nei giorni del viaggio (orario ufficiale BKK) in forma compatta per la scena 3D.
Uso: python -I tools/trams.py       Scrive app/trams.js"""
import bisect, json, math, os, pickle

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys; sys.stdout.reconfigure(encoding="utf-8")
net = pickle.load(open(os.path.join(ROOT, "research", "gtfs", "net.pkl"), "rb"))
shapes = pickle.load(open(os.path.join(ROOT, "research", "gtfs", "shapes.pkl"), "rb"))
KX, KY = 75200.0, 111200.0
LONG = {"4": 6, "6": 6, "1": 6, "3": 4, "14": 4, "19": 4, "56": 4, "56A": 4, "61": 4, "17": 4, "42": 3}


def enc(pts):
    o, pa, pb = [], 0, 0
    for a, b in pts:
        for v, p in ((round(a * 1e5), pa), (round(b * 1e5), pb)):
            d = v - p; d = ~(d << 1) if d < 0 else d << 1
            while d >= 32: o.append(chr((32 | (d & 31)) + 63)); d >>= 5
            o.append(chr(d + 63))
        pa, pb = round(a * 1e5), round(b * 1e5)
    return "".join(o)


def thin(p, tol=1.2):                          # Douglas-Peucker in metri
    if len(p) < 3: return p
    keep = {0, len(p) - 1}; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop(); ax, ay = p[a][1] * KX, p[a][0] * KY; bx, by = p[b][1] * KX, p[b][0] * KY; L = math.hypot(bx - ax, by - ay) or 1e-9; m, k = tol, 0
        for i in range(a + 1, b):
            d = abs((p[i][1] * KX - ax) * (by - ay) - (p[i][0] * KY - ay) * (bx - ax)) / L
            if d > m: m, k = d, i
        if k: keep.add(k); st += [(a, k), (k, b)]
    return [p[i] for i in sorted(keep)]


def along(shape, stops):
    """distanza di ogni fermata lungo il tracciato, sempre crescente"""
    cum = [0]
    for a, b in zip(shape, shape[1:]): cum.append(cum[-1] + math.hypot((b[1] - a[1]) * KX, (b[0] - a[0]) * KY))
    out, k0 = [], 0
    for la, lo in stops:
        best = (1e18, 0, k0)
        for i in range(k0, len(shape) - 1):
            ax, ay = shape[i][1] * KX, shape[i][0] * KY; dx, dy = shape[i + 1][1] * KX - ax, shape[i + 1][0] * KY - ay; L = dx * dx + dy * dy or 1e-9
            t = max(0, min(1, ((lo * KX - ax) * dx + (la * KY - ay) * dy) / L)); d = math.hypot(ax + dx * t - lo * KX, ay + dy * t - la * KY)
            if d < best[0] - 0.5: best = (d, cum[i] + t * math.sqrt(L), i)
            if best[0] < 30 and cum[i] > best[1] + 700: break
        out.append(round(max(best[1], out[-1] if out else 0))); k0 = best[2]
    return out, cum[-1]


pats, index, days = [], {}, [[] for _ in range(4)]
for day, lst in enumerate(net["net"]):
    acc = {}
    for rid, seq, arr, dep, head, shp in lst:
        name, typ = net["routes"][rid]
        if typ not in (0, 900) and name != "60": continue
        pts = shapes.get(shp)
        if not pts or not any(47.465 < a < 47.545 and 18.96 < b < 19.11 for a, b in pts): continue
        key = (rid, seq, shp)
        if key not in index:
            t = thin(pts); d, L = along(t, [net["stops"][s][1:3] for s in seq])
            index[key] = len(pats); pats.append({"r": name, "g": enc(t), "d": [b - a for a, b in zip([0] + d, d)], "n": LONG.get(name, 3), "f": []})
        p = index[key]
        for a, b in zip(arr, dep):
            s0 = b[0] // 60; prof = ",".join(str(x) for x in [round(y / 60) - s0 for y in a[1:]])
            fs = pats[p]["f"]
            if prof not in fs: fs.append(prof)
            acc.setdefault((p, fs.index(prof)), []).append(s0)
    for (p, f), st in sorted(acc.items()):
        st.sort(); days[day].append([p, f] + [b - a for a, b in zip([0] + st, st)])
quay = []
for want in ("2", "19", "41"):
    c = [p for p in pats if p["r"] == want]
    if c:
        key = [k for k, v in index.items() if v == pats.index(c[0])][0]; s = [(b, a) for a, b in thin(shapes[key[2]], 3) if 47.478 < a < 47.515 and 19.034 < b < 19.066]
        if len(s) > 1: quay.append([[round(x, 5), round(y, 5)] for x, y in s])
js = "/* Tram: orario ufficiale BKK (GTFS). */\nwindow.TRAMS=" + json.dumps({"p": pats, "days": days, "quay": quay}, separators=(",", ":")) + ";\n"
open(os.path.join(ROOT, "app", "trams.js"), "w", encoding="utf-8").write(js)
print(len(pats), "percorsi,", [sum(len(x) - 2 for x in d) for d in days], "corse,", len(js) // 1024, "KB, linee", sorted({p["r"] for p in pats}, key=lambda x: (len(x), x)))
