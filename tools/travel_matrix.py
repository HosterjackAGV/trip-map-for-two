"""Calcola i tempi di spostamento tra tutti i luoghi: a piedi, con i mezzi (orari ufficiali BKK) e in taxi.

Uso: python -I travel_matrix.py PLACES.json OUT.json [--slots] [--procs N]
PLACES.json: lista di oggetti con id, lat, lon e, se si riparte da un altro punto (trenini, tram), out: {lat, lon, alt}. Rete: research/gtfs/net.pkl (vedi transit_prepare.py)
OUT.json: {ids, walk (minuti), taxi (minuti), taxi_huf, slots, transit [giorno][fascia] minuti, legs {giorno: ..., notte: ...}}
"""
import bisect
import collections
import json
import math
import multiprocessing as mp
import os
import pickle
import statistics
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = "Mozilla/5.0 (compatible; trip-research/1.0)"
WALK = 1.30            # m/s
DETOUR = 1.28          # strada reale rispetto alla linea d'aria
ACCESS_M = 1000        # raggio massimo per raggiungere una fermata
TRANSFER_M = 260
DEEP = 100             # secondi per scendere/risalire nelle metro profonde
INF = 10 ** 9
# fascia: (nome, ora di partenza campione in minuti dalla mezzanotte)
SLOTS = [("giorno", [9 * 60 + 40, 12 * 60 + 12, 15 * 60 + 7, 17 * 60 + 33]),
         ("sera", [19 * 60 + 10, 20 * 60 + 37, 21 * 60 + 48]),
         ("tardi", [22 * 60 + 40, 23 * 60 + 12, 23 * 60 + 41]),
         ("notte", [24 * 60 + 35, 25 * 60 + 10, 26 * 60 + 20])]
G = {}


def dist(a, b, c, d):
    x = math.radians(d - b) * math.cos(math.radians((a + c) / 2))
    return 6371000 * math.hypot(x, math.radians(c - a))


def load(places):
    net = pickle.load(open(os.path.join(ROOT, "research", "gtfs", "net.pkl"), "rb"))
    ids = list(net["stops"])
    ix = {s: i for i, s in enumerate(ids)}
    pos = [net["stops"][s][1:3] for s in ids]
    name = [net["stops"][s][0] for s in ids]
    grid = collections.defaultdict(list)
    for i, (la, lo) in enumerate(pos):
        grid[(int(la * 250), int(lo * 170))].append(i)

    def near(la, lo, r):
        k = max(1, math.ceil(r / 440))
        a, b = int(la * 250), int(lo * 170)
        out = []
        for i in range(a - k, a + k + 1):
            for j in range(b - k, b + k + 1):
                for s in grid.get((i, j), ()):
                    m = dist(la, lo, *pos[s])
                    if m <= r:
                        out.append((s, int(m * DETOUR / WALK)))
        return out

    foot = [[(t, w + 20) for t, w in near(*pos[i], TRANSFER_M) if t != i] for i in range(len(ids))]
    days = []
    for d in range(4):
        pats, at = [], collections.defaultdict(list)
        # corse del giorno, piu' quelle del giorno dopo spostate di 24 ore (per il dopo mezzanotte)
        for off, src in ((0, net["net"][d]), (86400, net["net"][d + 1] if d < 3 else [])):
            for rid, seq, arr, dep, head, shape in src:
                if off:
                    keep = [k for k, x in enumerate(dep) if x[0] < 5 * 3600]
                    if not keep:
                        continue
                    arr = [[t + off for t in arr[k]] for k in keep]
                    dep = [[t + off for t in dep[k]] for k in keep]
                sh, typ = net["routes"][rid]
                deep = DEEP if typ == 1 and sh in ("M2", "M3", "M4") else 0
                p = len(pats)
                cols = [[x[i] for x in dep] for i in range(len(seq))]
                pats.append((sh, [ix[s] for s in seq], arr, cols, deep, typ, shape))
                for i, s in enumerate(seq[:-1]):
                    at[ix[s]].append((p, i))
        days.append((pats, dict(at)))
    def around(la, lo):
        c = near(la, lo, ACCESS_M)
        return c if len(c) >= 3 else near(la, lo, 1800)
    acc = [around(q["lat"], q["lon"]) for q in places]
    acx = [around(q["out"]["lat"], q["out"]["lon"]) if q.get("out") else acc[i] for i, q in enumerate(places)]
    G.update(foot=foot, days=days, acc=acc, acx=acx, name=name, n=len(ids), places=places)


def query(day, src, t0, rounds=4):
    """Orario di arrivo migliore in ogni luogo, con il percorso."""
    pats, at = G["days"][day]
    n, foot = G["n"], G["foot"]
    best = [INF] * n
    layers, par = [], []
    cur, prev = {}, {}
    for s, w in G["acx"][src]:
        t = t0 + w
        if t < cur.get(s, INF):
            cur[s] = t
            prev[s] = ("A", w)
            best[s] = min(best[s], t)
    layers.append(cur)
    par.append(prev)
    marked = set(cur)
    for k in range(1, rounds + 1):
        q = {}
        for s in marked:
            for p, i in at.get(s, ()):
                if i < q.get(p, INF):
                    q[p] = i
        new, pr, last = {}, {}, layers[-1]
        for p, i0 in q.items():
            line, seq, arr, cols, deep = pats[p][:5]
            trip, on = -1, None
            for i in range(i0, len(seq)):
                s = seq[i]
                if trip >= 0:
                    a = arr[trip][i] + deep
                    if a < best[s]:
                        best[s] = a
                        new[s] = a
                        pr[s] = ("R", line, on, s, a - deep, p)
                t = last.get(s)
                if t is not None and i < len(seq) - 1:
                    ready = t + deep + 25
                    if trip < 0 or ready < cols[i][trip]:
                        j = bisect.bisect_left(cols[i], ready)
                        if j < len(cols[i]) and (trip < 0 or j < trip):
                            trip, on = j, s
        for s in list(new):
            b = new[s]
            for t, w in foot[s]:
                if b + w < best[t]:
                    best[t] = b + w
                    new[t] = b + w
                    pr[t] = ("W", s, w)
        if not new:
            break
        layers.append(new)
        par.append(pr)
        marked = set(new)
    res = []
    for d in range(len(G["places"])):
        b = None
        for k in range(1, len(layers)):
            for s, w in G["acc"][d]:
                t = layers[k].get(s)
                if t is not None:
                    cost = t + w + 200 * (k - 1)
                    if b is None or cost < b[0]:
                        b = (cost, t + w, k, s)
        res.append(b)
    return res, par


def legs(par, k, s, day):
    pats, out = G['days'][day][0], []
    while k > 0:
        p = par[k].get(s)
        if p is None:
            break
        if p[0] == "W":
            s = p[1]
            continue
        out.append((p[1], pats[p[5]][5], p[2], p[3], pats[p[5]][6]))
        s, k = p[2], k - 1
    return out[::-1]


def work(job):
    day, src = job
    n = len(G["places"])
    mins, path = [], []
    for name, times in SLOTS:
        durs, opts = [[] for _ in range(n)], [collections.Counter() for _ in range(n)]
        for m in times:
            t0 = m * 60
            res, par = query(day, src, t0)
            for d, b in enumerate(res):
                if b and d != src:
                    durs[d].append((b[1] - t0) / 60)
                    opts[d][tuple(legs(par, b[2], b[3], day))] += 1
        mins.append([round(statistics.mean(x)) if len(x) >= max(1, len(times) - 1) else None for x in durs])
        path.append([c.most_common(1)[0][0] if c else None for c in opts])
    return day, src, mins, path


def init(places):
    load(places)


def osrm(profile, places):
    out = [i for i, p in enumerate(places) if p.get("out")]
    c = ";".join(f"{p['lon']:.5f},{p['lat']:.5f}" for p in places + [places[i]["out"] for i in out])
    u = f"https://routing.openstreetmap.de/routed-{profile}/table/v1/driving/{c}?annotations=duration,distance"
    r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60))
    n, row = len(places), {i: len(places) + k for k, i in enumerate(out)}      # si parte dall'uscita, si arriva all'ingresso
    return tuple([[r[k][row.get(i, i)][j] for j in range(n)] for i in range(n)] for k in ("durations", "distances"))


def simplify(pts, tol=9):
    if len(pts) < 3:
        return pts
    (a, b), (c, d) = pts[0], pts[-1]
    k = math.cos(math.radians(a))
    dx, dy = (d - b) * k, c - a
    L = math.hypot(dx, dy) or 1e-12
    m, im = 0, 0
    for i in range(1, len(pts) - 1):
        px, py = (pts[i][1] - b) * k, pts[i][0] - a
        t = max(0, min(1, (px * dx + py * dy) / (L * L)))
        e = math.hypot(px - t * dx, py - t * dy) * 111320
        if e > m:
            m, im = e, i
    return simplify(pts[:im + 1], tol)[:-1] + simplify(pts[im:], tol) if m > tol else [pts[0], pts[-1]]


def encode(pts):
    out, la, lo = [], 0, 0
    for a, b in pts:
        for v, o in ((round(a * 1e5), la), (round(b * 1e5), lo)):
            x = v - o
            x = ~(x << 1) if x < 0 else x << 1
            while x >= 0x20:
                out.append(chr((0x20 | (x & 0x1f)) + 63))
                x >>= 5
            out.append(chr(x + 63))
        la, lo = round(a * 1e5), round(b * 1e5)
    return "".join(out)


def geometry(shapes, pos, shape, a, b):
    """Tratto del tracciato ufficiale tra due fermate, semplificato."""
    pts = shapes.get(shape) or []
    if len(pts) < 2:
        return encode([pos[a], pos[b]])
    da = [dist(*pos[a], *p) for p in pts]
    db = [dist(*pos[b], *p) for p in pts]
    best = None
    lo, li = INF, 0
    for i in range(len(pts)):          # miglior coppia con partenza prima dell'arrivo
        if da[i] < lo:
            lo, li = da[i], i
        c = lo + db[i]
        if i > li and (best is None or c < best[0]):
            best = (c, li, i)
    seg = pts[best[1]:best[2] + 1] if best else [pos[a], pos[b]]
    return encode(simplify([pos[a]] + seg + [pos[b]]))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    places = json.load(open(sys.argv[1], encoding="utf-8"))
    n = len(places)
    fd, fm = osrm("foot", places)
    cd, cm = osrm("car", places)
    up = [p.get("alt", 0) for p in places]
    ux = [p["out"].get("alt", p.get("alt", 0)) if p.get("out") else p.get("alt", 0) for p in places]
    # a piedi: 4,7 km/h piu' un minuto ogni 10 metri di salita
    walk = [[round(fm[i][j] / 78 + max(0, up[j] - ux[i]) / 10) if i != j else 0 for j in range(n)] for i in range(n)]
    # taxi: tariffa ufficiale dal 1/8/2026 (1300 + 520/km + 130/min lento, stimato 25% del tempo; base 2100 da e per l'aeroporto) piu' 4 min di attesa
    taxi = [[round(cd[i][j] / 60 * 1.25) + 4 if i != j else 0 for j in range(n)] for i in range(n)]
    air = [p["id"] == "aeroporto" for p in places]
    fare = [[int(round(((2100 if air[i] or air[j] else 1300) + 520 * cm[i][j] / 1000 + 130 * 0.25 * cd[i][j] / 60) / 100) * 100) if i != j else 0
             for j in range(n)] for i in range(n)]
    procs = int(sys.argv[sys.argv.index("--procs") + 1]) if "--procs" in sys.argv else 9
    jobs = [(d, s) for d in range(4) for s in range(n)]
    S = len(SLOTS)
    mins = [[[[None] * n for _ in range(n)] for _ in range(S)] for _ in range(4)]
    var, vix = [None], {}
    vi = [[[[0] * n for _ in range(n)] for _ in range(S)] for _ in range(4)]
    with mp.Pool(procs, initializer=init, initargs=(places,)) as pool:
        for day, src, mm, path in pool.imap_unordered(work, jobs, chunksize=2):
            for k in range(S):
                mins[day][k][src] = mm[k]
                for d, p in enumerate(path[k]):
                    if p:
                        if p not in vix:
                            vix[p] = len(var)
                            var.append(p)
                        vi[day][k][src][d] = vix[p]
    load_names = pickle.load(open(os.path.join(ROOT, "research", "gtfs", "net.pkl"), "rb"))["stops"]
    ids = list(load_names)
    pos, name = [load_names[s][1:3] for s in ids], [load_names[s][0] for s in ids]
    shapes = pickle.load(open(os.path.join(ROOT, "research", "gtfs", "shapes.pkl"), "rb"))
    lines, stops, geo = [], [], []
    li, si, gi = {}, {}, {}

    def idx(d, l, k, v):
        if k not in d:
            d[k] = len(l)
            l.append(v)
        return d[k]
    packed = [None]
    for p in var[1:]:
        packed.append([[idx(li, lines, (ln, ty), [ln, ty]), idx(si, stops, name[a], name[a]), idx(si, stops, name[b], name[b]),
                        idx(gi, geo, (ln, a, b), geometry(shapes, pos, sh, a, b))] for ln, ty, a, b, sh in p])
    json.dump({"ids": [p["id"] for p in places], "slots": [s[0] for s in SLOTS], "walk": walk, "taxi": taxi,
               "taxi_huf": fare, "transit": mins, "route": vi, "routes": packed, "lines": lines, "stops": stops, "geo": geo},
              open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{n} luoghi, {len(jobs)} ricerche, {len(var)-1} percorsi, {len(geo)} tratti, {os.path.getsize(sys.argv[2])//1024} KB, {time.time()-t0:.0f}s")


if __name__ == "__main__":
    main()
