"""Le regole vere delle strade di Budapest, da OpenStreetMap, per la vista dalla strada.

Uso: python -I strade.py Budapest.osm.pbf ../app/strade.bin
Esce un JSON compresso (gzip). Coordinate in decimetri dall'angolo sud-ovest, spezzate come differenze.
  o   angolo in metri nel sistema di scene.js        n   nomi delle vie
  J   incroci: x,y (assoluti)
  E   tratti: [da, a, classe, segni, corsie avanti, corsie indietro, km/h, nome, larghezza corsie dm, sosta destra dm, sosta sinistra dm, controlli[], frecce avanti[], frecce indietro[], punti[]]
      segni: 1 senso unico, 2 ponte, 4 pavé, 8 solo mezzi pubblici, 16 accesso limitato, 32 rotatoria, 64 marciapiede a destra, 128 marciapiede a sinistra, 256 corsia preferenziale avanti, 512 indietro
      controlli: [dm dall'inizio, tipo, verso, gruppo, asse]   tipo 1 precedenza, 2 stop, 3 semaforo, 4 strisce, 5 strisce con semaforo, 6 attraversamento senza strisce; verso 1 avanti, -1 indietro, 0 tutti e due
  R   svolte: [tratto da, incrocio, tratto a, 0 vietata | 1 obbligatoria]
  F   vie pedonali e vialetti: [classe 0 pedonale 1 vialetto 2 scale 3 ciclabile, larghezza dm, segni (1 ponte, 4 pavé), nome, punti[]]
  T   binari del tram: [punti[]]
  G   gruppi di semafori: [x, y, asse principale in gradi, quanti approcci asse 0, asse 1]
  L   lampioni, A alberi, O oggetti (vedi OGG): x,y per differenze, con tipo e direzione quando servono
"""
import collections
import gzip
import json
import math
import sys
import time

import os

sys.path.append(os.path.join(os.environ.get("APPDATA", ""), "Python", "Python%d%d" % sys.version_info[:2], "site-packages"))
import osmium

sys.stdout.reconfigure(encoding="utf-8")
BB = (19.013, 47.468, 19.102, 47.532)
LON0, LAT0 = 19.05, 47.4975
RAD = math.pi / 180
S = 1 / (2 * math.pi * 6371008.8 * math.cos(LAT0 * RAD))
mx = lambda lon: (lon + 180) / 360
my = lambda lat: (1 - math.log(math.tan(math.pi / 4 + lat * RAD / 2)) / math.pi) / 2
MX0, MY0 = mx(LON0), my(LAT0)
loc = lambda lon, lat: ((mx(lon) - MX0) / S, (MY0 - my(lat)) / S)
X0, Y0 = loc(BB[0], BB[1])
dm = lambda p: (round((p[0] - X0) * 10), round((p[1] - Y0) * 10))
CLS = {"motorway": 6, "trunk": 6, "primary": 5, "secondary": 4, "tertiary": 3, "unclassified": 2, "residential": 2, "living_street": 2, "road": 2, "busway": 2, "service": 1}
OGG = {("amenity", "bench"): 0, ("amenity", "waste_basket"): 1, ("advertising", "column"): 2, ("amenity", "post_box"): 3, ("amenity", "bicycle_parking"): 4, ("amenity", "drinking_water"): 5, ("barrier", "bollard"): 6,
       ("railway", "subway_entrance"): 7, ("man_made", "flagpole"): 8, ("emergency", "fire_hydrant"): 9, ("amenity", "telephone"): 10, ("amenity", "fountain"): 11, ("man_made", "street_cabinet"): 12, ("amenity", "vending_machine"): 13, ("highway", "bus_stop"): 14, ("amenity", "shelter"): 15, ("amenity", "bicycle_rental"): 16}
YES = ("yes", "1", "true")


def num(s, d=None):
    try:
        return float(str(s).split(";")[0].replace(",", ".").replace("m", "").strip())
    except (ValueError, AttributeError):
        return d


class Read(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.pt, self.sp, self.ways, self.foot, self.tram, self.rows, self.rel, self.lamp, self.tree, self.obj = {}, {}, [], [], [], [], [], [], [], []
        self.unk = collections.Counter()

    def node(self, n):
        t = n.tags
        if not t or not n.location.valid():
            return
        x, y = n.location.lon, n.location.lat
        if not (BB[0] < x < BB[2] and BB[1] < y < BB[3]):
            return
        h = t.get("highway")
        if h in ("traffic_signals", "crossing", "stop", "give_way", "mini_roundabout") or t.get("crossing"):
            self.sp[n.id] = {k: t[k] for k in ("highway", "crossing", "crossing:markings", "crossing:signals", "traffic_signals:direction", "traffic_signals", "direction", "crossing:island", "button_operated") if k in t}
        p = loc(x, y)
        if h == "street_lamp":
            self.lamp.append((*p, 1 if t.get("support") in ("wall", "wall_mounted") or t.get("lamp_mount") == "wall_mounted" else 2 if t.get("support") in ("suspended", "catenary", "wire") or t.get("lamp_mount") in ("suspended",) else 0, num(t.get("height"), 0) or 0))
        if t.get("natural") == "tree":
            self.tree.append((*p, 1 if t.get("leaf_type") == "needleleaved" else 0, num(t.get("height"), 0) or 0))
        for (k, v), c in OGG.items():
            if t.get(k) == v:
                d = num(t.get("direction"), -1)
                self.obj.append((*p, c, int(d) % 360 if d is not None and d >= 0 else -1, t.get("name", "") if c in (7, 14) else ""))
                break

    def way(self, w):
        t = w.tags
        h, rail = t.get("highway"), t.get("railway")
        row = t.get("natural") == "tree_row"
        if not (h or rail in ("tram", "light_rail") or row):
            return
        P = []
        for n in w.nodes:
            if not n.location.valid():
                return
            P.append((n.ref, n.location.lon, n.location.lat))
        if len(P) < 2 or not any(BB[0] < p[1] < BB[2] and BB[1] < p[2] < BB[3] for p in P):
            return
        # i cavalcavia non hanno un piano loro nella vista: si saltano; restano i ponti sul Danubio
        if t.get("bridge") in YES and h and num(t.get("layer"), 1) >= 1 and "híd" not in t.get("name", "").lower() and "lánchíd" not in t.get("name", "").lower():
            self.unk["cavalcavia"] += 1
            return
        if t.get("tunnel") in ("yes", "building_passage") and h not in ("footway", "pedestrian", "path"):
            return
        if num(t.get("layer"), 0) < 0 or t.get("indoor") in YES or t.get("level", "0").startswith("-") or t.get("location") == "underground":
            return
        for r, x, y in P:
            self.pt.setdefault(r, loc(x, y))
        ids = [p[0] for p in P]
        g = dict((k.k, k.v) for k in t)
        if rail in ("tram", "light_rail"):
            self.tram.append((ids, g))
        elif row:
            self.rows.append(ids)
        elif h in ("pedestrian", "footway", "path", "steps", "cycleway", "bridleway", "corridor"):
            if t.get("area") in YES or h == "corridor":
                return
            self.foot.append((ids, g))
        else:
            c = CLS.get(h.replace("_link", ""))
            if c is None or t.get("area") in YES:
                self.unk[h] += 1
                return
            self.ways.append((w.id, ids, g, c))

    def relation(self, r):
        t = r.tags
        k = t.get("restriction") or t.get("restriction:motorcar")
        if t.get("type") != "restriction" or not k:
            return
        a, v, b = [], [], []
        for m in r.members:
            (a if m.role == "from" else b if m.role == "to" else v if m.role == "via" else []).append((m.type, m.ref))
        self.rel.append((k, a, v, b))


def delta(P):
    o, a, b = [], 0, 0
    for x, y in P:
        o += [x - a, y - b]
        a, b = x, y
    return o


def park(g, side):
    """larghezza della sosta sulla carreggiata, in dm"""
    v = g.get(f"parking:{side}") or g.get("parking:both")
    o = g.get(f"parking:{side}:orientation") or g.get("parking:both:orientation")
    old = g.get(f"parking:lane:{side}") or g.get("parking:lane:both")
    if v is None and old:
        v, o = ("lane", old) if old in ("parallel", "diagonal", "perpendicular") else (old, None)
    if v in ("lane", "street_side", "half_on_kerb", "on_street", "yes"):
        k = {"diagonal": 44, "perpendicular": 48}.get(o, 20)
        return k if v != "half_on_kerb" else 12
    return 0


def turns(s, n):
    if not s or not n:
        return []
    o = []
    for l in s.split("|"):
        b = 0
        for k in l.split(";"):
            b |= 1 if "left" in k and "merge" not in k else 4 if "right" in k and "merge" not in k else 2 if k in ("through", "none", "") else 0
        o.append(b or 2)
    return o if len(o) == n else []


def main(src, dst):
    t0 = time.time()
    R = Read()
    R.apply_file(src, locations=True)
    P, SP = R.pt, R.sp
    use = collections.Counter()
    for _, ids, _, _ in R.ways:
        for i, r in enumerate(ids):
            use[r] += 2 if i in (0, len(ids) - 1) else 1
    names, nix = [], {}

    def nm(s):
        if not s:
            return -1
        if s not in nix:
            nix[s] = len(names)
            names.append(s)
        return nix[s]

    J, jix = [], {}

    def jn(r):
        if r not in jix:
            jix[r] = len(J)
            J.append(P[r])
        return jix[r]

    E, meta, byway = [], [], collections.defaultdict(list)
    for wid, ids, g, c in R.ways:
        ow = g.get("oneway")
        rnd = g.get("junction") in ("roundabout", "circular")
        if ow == "-1":
            ids = ids[::-1]
            sw = {"forward": "backward", "backward": "forward"}
            g = {k.replace("forward", "#").replace("backward", "forward").replace("#", "backward"): v for k, v in g.items()}
            g.update({"parking:right": g.get("parking:left", ""), "parking:left": g.get("parking:right", "")})
        one = ow in YES or ow == "-1" or rnd or (g.get("highway", "").startswith("motorway") and ow != "no")
        psv = g.get("highway") == "busway" or (g.get("motor_vehicle", g.get("vehicle", g.get("access", ""))) in ("no", "private", "permit", "destination;permit") and (g.get("bus") in ("yes", "designated") or g.get("psv") in ("yes", "designated") or g.get("taxi") == "yes"))
        shut = not psv and (g.get("access") in ("no", "private", "customers", "permit") or g.get("motor_vehicle") in ("no", "private", "permit", "agricultural") or g.get("vehicle") in ("no", "private", "permit")) or g.get("service") in ("driveway", "parking_aisle", "drive-through")
        L = num(g.get("lanes"))
        nf, nb = num(g.get("lanes:forward")), num(g.get("lanes:backward"))
        if one:
            nf, nb = int(L or nf or (2 if c >= 5 else 1)), 0
        else:
            L = L or (nf or 1) + (nb or 1)
            if nf is None and nb is None:
                nf, nb = (max(1, math.ceil(L / 2)), max(1, int(L) // 2)) if L > 1 else (1, 1)
            nf = int(nf if nf is not None else max(1, L - nb))
            nb = int(nb if nb is not None else max(1, L - nf))
        nf, nb = min(6, max(1, nf)), min(6, max(0, nb))
        pr, pl = park(g, "right"), park(g, "left")
        n = nf + nb
        lw = 31 if c >= 4 else 30 if c == 3 else 29 if n > 1 else 34
        if c == 1:
            lw = 28 if n > 1 else 32
        w = num(g.get("width"))
        if w and 2.4 < w < 40:
            tot = w * 10
            if tot > n * 24 + pr + pl:
                lw = min(42, (tot - pr - pl) / n)
            else:
                pr, pl = (0, 0) if tot < n * 24 + 10 else (pr * 0.8, pl * 0.8)
                lw = max(24, (tot - pr - pl) / n)
        narrow = not one and L is not None and L <= 1
        if narrow:
            lw = 24
        v = num(g.get("maxspeed"), 0) or (20 if g.get("highway") == "living_street" else 20 if c == 1 else 30 if c == 2 else 50)
        cob = g.get("surface") in ("sett", "cobblestone", "unhewn_cobblestone", "paving_stones", "bricks")
        sd = g.get("sidewalk") or g.get("sidewalk:both") or ""
        wr = not (sd in ("no", "none", "left") or g.get("sidewalk:right") in ("no", "none"))
        wl = not (sd in ("no", "none", "right") or g.get("sidewalk:left") in ("no", "none"))
        fl = (1 if one else 0) | (2 if g.get("bridge") in YES + ("viaduct",) else 0) | (4 if cob else 0) | (8 if psv else 0) | (16 if shut else 0) | (32 if rnd else 0) | (64 if wr else 0) | (128 if wl else 0)
        bl = g.get("bus:lanes") or g.get("psv:lanes") or g.get("bus:lanes:forward") or g.get("psv:lanes:forward") or ""
        if "designated" in bl or num(g.get("lanes:psv") or g.get("lanes:bus") or g.get("lanes:psv:forward"), 0) or g.get("busway") in ("lane",) or g.get("busway:right") == "lane":
            fl |= 256
        if not one and (num(g.get("lanes:psv:backward"), 0) or "designated" in (g.get("bus:lanes:backward") or g.get("psv:lanes:backward") or "")):
            fl |= 512
        tf = turns(g.get("turn:lanes") if one else g.get("turn:lanes:forward"), nf)
        tb = turns(g.get("turn:lanes:backward"), nb)
        a = 0
        for i in range(1, len(ids)):
            if use[ids[i]] < 2 and i < len(ids) - 1:
                continue
            part = ids[a:i + 1]
            a = i
            Q = [P[r] for r in part]
            if len(set(part)) < 2 or not any(-60 < x - X0 and -60 < y - Y0 for x, y in Q):
                continue
            k = len(E)
            E.append([jn(part[0]), jn(part[-1]), c, fl, nf, nb, int(v), nm(g.get("name")), round(lw), round(pr), round(pl), [], tf, tb, None])
            meta.append((part, Q, g))
            byway[wid].append(k)

    # controlli lungo i tratti
    ends = collections.defaultdict(list)
    for k, e in enumerate(E):
        ends[e[0]].append((k, 0))
        ends[e[1]].append((k, 1))
    seen = collections.Counter()
    sig = []        # (x, y, tratto, indice controllo, angolo)
    for k, e in enumerate(E):
        part, Q, g = meta[k]
        acc = [0.0]
        for i in range(1, len(Q)):
            acc.append(acc[-1] + math.dist(Q[i], Q[i - 1]))
        L = acc[-1]
        e.append(L)
        for i, r in enumerate(part):
            d = SP.get(r)
            if not d:
                continue
            h, s = d.get("highway"), acc[i]
            edge_end = i in (0, len(part) - 1)
            deg = len(ends[jix[r]]) if r in jix else 0
            way = {"forward": 1, "backward": -1, "both": 0}.get(d.get("traffic_signals:direction") or d.get("direction") or "", None)
            if g.get("oneway") == "-1" and way:
                way = -way
            if way is None:
                way = 1 if e[3] & 1 else (1 if s > L / 2 else -1)
                if h == "traffic_signals" and not e[3] & 1 and min(s, L - s) > 45:
                    way = 0
            if e[3] & 1 and way == -1:
                way = 1 if h == "traffic_signals" else way
            if h == "traffic_signals":
                if d.get("traffic_signals") in ("tram_priority", "level_crossing", "blinker", "emergency"):
                    continue
                if edge_end and deg > 1:
                    # semaforo sull'incrocio stesso: vale per chi ci arriva
                    if deg == 2:
                        o = [q for q in ends[jix[r]] if q[0] != k]
                        if i == 0 and o:
                            continue        # lo prende il tratto che finisce qui
                    if i == 0:
                        if e[3] & 1:
                            continue
                        way = -1
                    else:
                        way = 1
                    if deg > 2:
                        s = 9.0 if i == 0 else L - 9.0
                        s = min(max(s, L * 0.4 if i else 0), L * 0.6 if not i else L)
                e[11].append([s, 3, way])
                seen[3] += 1
            elif h == "stop" or h == "give_way":
                if e[3] & 1:
                    way = 1
                if edge_end and deg > 2:
                    s = L - 5 if i else 5
                    way = 1 if i else -1
                e[11].append([s, 2 if h == "stop" else 1, way])
                seen[h] += 1
            if h == "crossing" or (h == "traffic_signals" and d.get("crossing") not in (None, "no")):
                if edge_end and i == 0 and deg > 1:
                    continue
                c = d.get("crossing", "")
                m = d.get("crossing:markings", "")
                t = 5 if c == "traffic_signals" or d.get("crossing:signals") == "yes" else 6 if c == "unmarked" or m == "no" else 4
                if h == "traffic_signals":
                    t = 5
                e[11].append([s, t, 0])
                seen[t] += 1

    def ang(k, s):
        Q = meta[k][1]
        a = 0
        for i in range(1, len(Q)):
            l = math.dist(Q[i], Q[i - 1])
            if a + l >= s - 1e-6 or i == len(Q) - 1:
                t = max(0, min(1, (s - a) / (l or 1)))
                return (Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * t, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * t, math.atan2(Q[i][1] - Q[i - 1][1], Q[i][0] - Q[i - 1][0]))
            a += l

    # le strisce con semaforo lontano da un semaforo per auto fermano anche le auto
    add = 0
    for k, e in enumerate(E):
        L = e[15]
        for c in list(e[11]):
            if c[1] != 5:
                continue
            for way in ((1,) if e[3] & 1 else (1, -1)):
                pos = c[0] if way > 0 else L - c[0]           # distanza già percorsa da chi arriva
                if any(o[1] == 3 and o[2] in (way, 0) and -3 < (c[0] - o[0]) * way < 32 for o in e[11]):
                    continue
                j = e[0] if way > 0 else e[1]
                deg = len(ends[j])
                if pos < 34 and deg > 2:
                    continue                                   # uscita dall'incrocio: lì le auto danno la precedenza e basta
                if pos < 34:
                    prev = [q for q in ends[j] if q[0] != k]
                    if any(o[1] in (3, 5) and (E[q][15] - o[0] if z else o[0]) + pos < 34 for q, z in prev for o in E[q][11]):
                        continue
                e[11].append([max(0.5, min(L - 0.5, c[0] - 3.4 * way)), 3, way])
                add += 1

    # gruppi di semafori
    pts = []
    for k, e in enumerate(E):
        for i, c in enumerate(e[11]):
            if c[1] in (3, 5):
                x, y, a = ang(k, c[0])
                pts.append((x, y, k, i, a, c[1]))
    par = list(range(len(pts)))

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a

    box = [[p[0], p[1], p[0], p[1]] for p in pts]
    pairs = []
    cell = collections.defaultdict(list)
    for i, p in enumerate(pts):
        cell[int(p[0] // 50), int(p[1] // 50)].append(i)
    for (cx, cy), l in cell.items():
        for i in l:
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    for j in cell.get((cx + a, cy + b), ()):
                        if j > i:
                            d = math.dist(pts[i][:2], pts[j][:2])
                            if d < 42:
                                pairs.append((d, i, j))
    # prima quelli che devono stare insieme per forza: semaforo e strisce dello stesso tratto, tutto ciò che sta attorno allo stesso incrocio
    byedge, bynode = collections.defaultdict(list), collections.defaultdict(list)
    for i, (x, y, k, q, a, t) in enumerate(pts):
        byedge[k].append(i)
        s0, L = E[k][11][q][0], E[k][15]
        for z, j in ((s0, E[k][0]), (L - s0, E[k][1])):
            if z < 30 and len(ends[j]) > 2:
                bynode[j].append((i, z))
    must = []
    for l in byedge.values():
        must += [(l[0], i) for i in l if abs(E[pts[i][2]][11][pts[i][3]][0] - E[pts[l[0]][2]][11][pts[l[0]][3]][0]) < 36]
        must += [(i, j) for i in l for j in l if i < j and abs(E[pts[i][2]][11][pts[i][3]][0] - E[pts[j][2]][11][pts[j][3]][0]) < 36]
    for l in bynode.values():
        must += [(l[0][0], i) for i, z in l]
    for i, j in must:
        a, b = find(i), find(j)
        if a != b:
            A, B = box[a], box[b]
            par[b] = a
            box[a] = [min(A[0], B[0]), min(A[1], B[1]), max(A[2], B[2]), max(A[3], B[3])]
    for d, i, j in sorted(pairs):
        a, b = find(i), find(j)
        if a == b:
            continue
        A, B = box[a], box[b]
        C = [min(A[0], B[0]), min(A[1], B[1]), max(A[2], B[2]), max(A[3], B[3])]
        if math.hypot(C[2] - C[0], C[3] - C[1]) < 88:
            par[b] = a
            box[a] = C
    grp = collections.defaultdict(list)
    for i in range(len(pts)):
        grp[find(i)].append(i)
    G = []
    for l in grp.values():
        gi = len(G)
        cx, cy = sum(pts[i][0] for i in l) / len(l), sum(pts[i][1] for i in l) / len(l)
        c2 = s2 = 0
        for i in l:
            x, y, k, q, a, t = pts[i]
            w = (E[k][2] ** 2) * (E[k][4] + E[k][5]) * (1 if t == 3 else 0.3)
            c2 += w * math.cos(2 * a)
            s2 += w * math.sin(2 * a)
        main_ = math.atan2(s2, c2) / 2
        # l'asse principale è la direzione vera della strada più importante, non la media
        best = max((i for i in l), key=lambda i: (E[pts[i][2]][2], E[pts[i][2]][4] + E[pts[i][2]][5], math.cos(2 * (pts[i][4] - main_))))
        main_ = pts[best][4]
        cnt = [0, 0]
        for i in l:
            x, y, k, q, a, t = pts[i]
            ax = 0 if abs(math.cos(a - main_)) > 0.7072 else 1
            c = E[k][11][q]
            c[3:] = [gi, ax]
            if t == 3:
                cnt[ax] += 1
        # le strisce seguono l'asse del semaforo delle auto sullo stesso tratto
        for i in l:
            if pts[i][5] == 5:
                k, q = pts[i][2], pts[i][3]
                o = [E[k][11][pts[j][3]] for j in l if pts[j][2] == k and pts[j][5] == 3 and len(E[k][11][pts[j][3]]) > 4]
                if o:
                    E[k][11][q][4] = min(o, key=lambda c: abs(c[0] - E[k][11][q][0]))[4]
        G.append([round((cx - X0) * 10), round((cy - Y0) * 10), round(math.degrees(main_)) % 180, *cnt])

    # svolte
    T, miss, seenr = [], 0, set()
    kind = {"no_left_turn": 0, "no_right_turn": 0, "no_straight_on": 0, "no_u_turn": 0, "no_entry": 0, "no_exit": 0, "only_straight_on": 1, "only_right_turn": 1, "only_left_turn": 1, "only_u_turn": 1}
    nodeof = {jix[r]: r for r in jix}
    for k, a, v, b in R.rel:
        if k not in kind or len(v) != 1 or v[0][0] != "n" or not a or not b:
            miss += 1
            continue
        j = jix.get(v[0][1])
        if j is None:
            continue
        for _, fa in a:
            for _, to in b:
                for ka in byway.get(fa, ()):
                    if j not in (E[ka][0], E[ka][1]):
                        continue
                    for kb in byway.get(to, ()):
                        if j in (E[kb][0], E[kb][1]) and (kb != ka or "u_turn" in k) and (ka, j, kb) not in seenr:
                            seenr.add((ka, j, kb))
                            T.append([ka, j, kb, kind[k]])

    for k, e in enumerate(E):
        L = e.pop()
        e[11] = [[round(c[0] * 10), *c[1:]] for c in sorted(e[11], key=lambda c: c[0])]
        e[14] = delta([dm(p) for p in meta[k][1]])

    F = []
    for ids, g in R.foot:
        h = g["highway"]
        if g.get("footway") in ("sidewalk", "crossing", "traffic_island", "access_aisle") or g.get("cycleway") in ("crossing",) or g.get("path") == "crossing" or g.get("tunnel") in ("yes",) or g.get("access") in ("private", "no"):
            continue
        c = 0 if h == "pedestrian" else 2 if h == "steps" else 3 if h == "cycleway" else 1
        w = num(g.get("width"), 0)
        F.append([c, round(10 * (w if w and w < 30 else (6 if c == 0 else 2.6 if c == 2 else 2))), (1 if g.get("bridge") in YES else 0) | (4 if g.get("surface") in ("sett", "cobblestone", "paving_stones") else 0), nm(g.get("name")) if c == 0 else -1, delta([dm(P[r]) for r in ids])])
    M = [delta([dm(P[r]) for r in ids]) for ids, g in R.tram if g.get("service") not in ("yard", "siding", "spur")]
    for ids in R.rows:
        Q = [P[r] for r in ids]
        for i in range(1, len(Q)):
            l = math.dist(Q[i], Q[i - 1])
            for j in range(int(l // 8) + 1):
                t = j * 8 / (l or 1)
                R.tree.append((Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * t, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * t, 0, 0))

    key = lambda p: (int((p[0] - X0) // 100), int((p[1] - Y0) // 100), p[0])

    def pack(L, extra):
        L = sorted(L, key=key)
        D = delta([dm(p) for p in L])
        return [D[::2], D[1::2], *[[e(p) for p in L] for e in extra]]

    out = {"v": 1, "o": [round(X0, 3), round(Y0, 3)], "b": [round(v, 1) for v in (*loc(BB[0], BB[1]), *loc(BB[2], BB[3]))], "n": names, "J": delta([dm(p) for p in J]), "E": E, "R": T, "F": F, "T": M, "G": G,
           "L": pack(R.lamp, [lambda p: p[2]]), "A": pack(R.tree, [lambda p: p[2], lambda p: round(p[3])]), "O": pack(R.obj, [lambda p: p[2], lambda p: p[3], lambda p: nm(p[4]) if p[4] else -1])}
    raw = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode()
    with open(dst, "wb") as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    print("tratti", len(E), "| incroci", len(J), "| semafori", len(G), "gruppi, controlli", dict(seen), "+", add, "| svolte", len(T), "saltate", miss, "| pedonali", len(F), "| binari", len(M), "| lampioni", len(R.lamp), "| alberi", len(R.tree), "| oggetti", len(R.obj), "| nomi", len(names))
    print("altro:", dict(R.unk.most_common(6)), "|", len(raw) // 1024, "KB,", os.path.getsize(dst) // 1024, "KB compressi |", round(time.time() - t0), "s")


main(sys.argv[1], sys.argv[2])
