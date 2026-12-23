"""Strade vere a piedi: tra luoghi vicini e da ogni luogo alle fermate usate. Aggiunge "paths" e "acc" a travel.json.
Uso: python -I tools/walk_paths.py content/places.json content/travel.json
Chiede a OSRM percorsi con molte tappe (una richiesta copre decine di tratti), al massimo una al secondo; quello gia' fatto resta in research/walk_cache.json."""
import json, math, os, pickle, sys, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, "tools"))
from travel_matrix import encode, simplify, dist
UA = "travel-planner-test/0.1 (non-commercial)"; MAXMIN = 26; CH = 60
def decode(s):
    o, i, a, b = [], 0, 0, 0
    while i < len(s):
        for k in (0, 1):
            r = m = 0
            while True:
                c = ord(s[i]) - 63; i += 1; r |= (c & 31) << m; m += 5
                if c < 32: break
            v = ~(r >> 1) if r & 1 else r >> 1
            if k: b += v; o.append((a / 1e5, b / 1e5))
            else: a += v
    return o
def main():
    sys.stdout.reconfigure(encoding="utf-8"); P = json.load(open(sys.argv[1], encoding="utf-8")); T = json.load(open(sys.argv[2], encoding="utf-8")); assert T["ids"] == [p["id"] for p in P]
    net = pickle.load(open(os.path.join(ROOT, "research/gtfs/net.pkl"), "rb"))["stops"]; n = len(P); I = [(p["lat"], p["lon"]) for p in P]; O = {i: (p["out"]["lat"], p["out"]["lon"]) for i, p in enumerate(P) if p.get("out")}
    byname = {}
    for s in net.values(): byname.setdefault(s[0], []).append((s[1], s[2]))
    want = {}                                                                          # chiave -> (da, a)
    for i in range(n):
        for j in range(n):
            if i == j or T["walk"][i][j] > MAXMIN: continue
            if i in O: want[f"o{i}_{j}"] = (O[i], I[j])
            elif i < j or j in O: want.setdefault(f"{i}_{j}", (I[i], I[j]))
    use = {}                                                                           # luogo_fermata: la fermata piu' usata con quel nome, vicino al luogo
    for d in range(4):
        for k in range(len(T["slots"])):
            for i in range(n):
                for j in range(n):
                    v = T["routes"][T["route"][d][k][i][j]] if T["route"][d][k][i][j] else None
                    if v: use[("o" if i in O else "") + str(i), v[0][1]] = (O.get(i, I[i]), decode(T["geo"][v[0][3]])[0]); use[str(j), v[-1][2]] = (I[j], decode(T["geo"][v[-1][3]])[-1])
    A = {f"{a}_{s}": q for (a, s), q in use.items()}; cf = os.path.join(ROOT, "research/walk_cache.json"); C = json.load(open(cf)) if os.path.exists(cf) else {}
    key = lambda q: "%.5f,%.5f;%.5f,%.5f" % (*q[0], *q[1]); todo = [q for q in dict.fromkeys(list(want.values()) + list(A.values())) if key(q) not in C]; print(len(want), "tratti tra luoghi,", len(A), "verso fermate,", len(todo), "da chiedere"); t0 = time.time(); lim = float(sys.argv[3]) if len(sys.argv) > 3 else 50
    while todo and time.time() - t0 < lim:
        chain, legs = [], []
        for q in todo[:CH]:
            if not chain or chain[-1] != q[0]: chain.append(q[0])
            legs.append((len(chain) - 1, q)); chain.append(q[1])
        u = "https://routing.openstreetmap.de/routed-foot/route/v1/driving/" + ";".join(f"{b:.5f},{a:.5f}" for a, b in chain) + "?overview=false&steps=true&geometries=polyline"
        r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60))["routes"][0]["legs"]
        for k, q in legs:
            pts = []
            for s in r[k]["steps"]:
                for x in decode(s["geometry"]):
                    if not pts or pts[-1] != x: pts.append(x)
            C[key(q)] = encode(simplify(pts, 4)) if len(pts) > 1 else ""
        todo = todo[CH:]; json.dump(C, open(cf, "w")); time.sleep(1.05)
    T["paths"] = {k: C[key(q)] for k, q in want.items() if C.get(key(q))}; T["acc"] = {k: C[key(q)] for k, q in A.items() if C.get(key(q))}
    json.dump(T, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); print("mancano", len(todo), "|", len(T["paths"]), "+", len(T["acc"]), "tracciati,", os.path.getsize(sys.argv[2]) // 1024, "KB")
if __name__ == "__main__": main()
