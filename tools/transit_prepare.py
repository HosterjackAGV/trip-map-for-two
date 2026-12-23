"""Riduce gli orari ufficiali BKK (GTFS) ai soli quattro giorni del viaggio.

Legge  research/gtfs/budapest_gtfs.zip
Scrive research/gtfs/net.pkl : fermate, linee e, per ogni data, i percorsi con tutte le corse.
Uso: python -I transit_prepare.py
"""
import collections
import csv
import io
import os
import pickle
import sys
import time
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GTFS = os.path.join(ROOT, "research", "gtfs", "budapest_gtfs.zip")
DATES = ["20300601", "20300602", "20300603", "20300604"]


def secs(t):
    h, m, s = t.split(":")
    return int(h) * 3600 + int(m) * 60 + int(s)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    z = zipfile.ZipFile(GTFS)

    def rows(name):
        return csv.DictReader(io.TextIOWrapper(z.open(name), "utf-8-sig", newline=""))

    # calendar_dates elenca ogni servizio attivo in ogni data (exception_type 1)
    active = {d: set() for d in DATES}
    for r in rows("calendar_dates.txt"):
        if r["date"] in active and r.get("exception_type", "1") == "1":
            active[r["date"]].add(r["service_id"])
    routes = {r["route_id"]: (r["route_short_name"], int(r["route_type"])) for r in rows("routes.txt")}
    stops = {}
    for r in rows("stops.txt"):
        stops[r["stop_id"]] = (r["stop_name"], float(r["stop_lat"]), float(r["stop_lon"]), r["parent_station"])
    trips = {}
    for r in rows("trips.txt"):
        days = [i for i, d in enumerate(DATES) if r["service_id"] in active[d]]
        if days:
            trips[r["trip_id"]] = (r["route_id"], r["trip_headsign"], days, r["shape_id"])
    print(f"{len(stops)} fermate, {len(routes)} linee, {len(trips)} corse nei 4 giorni, {time.time()-t0:.0f}s")

    # stop_times e' ordinato per corsa: basta uno scorrimento
    st = collections.defaultdict(list)
    f = io.TextIOWrapper(z.open("stop_times.txt"), "utf-8-sig", newline="")
    head = f.readline().strip().split(",")
    ix = {k: head.index(k) for k in ("trip_id", "stop_id", "arrival_time", "departure_time", "stop_sequence")}
    ti, si, ai, di, qi = (ix[k] for k in ("trip_id", "stop_id", "arrival_time", "departure_time", "stop_sequence"))
    last, keep = None, False
    for line in f:
        tid = line[:line.index(",")]
        if tid != last:
            last, keep = tid, tid in trips
        if not keep:
            continue
        # i primi cinque campi non contengono virgole
        p = line.split(",", 6)
        st[p[ti]].append((int(p[qi]), p[si], secs(p[ai]), secs(p[di])))
    print(f"orari letti, {time.time()-t0:.0f}s")

    # percorsi: stessa linea e stessa sequenza di fermate
    net = []
    for day in range(len(DATES)):
        pats = collections.defaultdict(list)
        for tid, seq in st.items():
            rid, headsign, days, shape = trips[tid]
            if day not in days:
                continue
            seq = sorted(seq)
            pats[(rid, tuple(s[1] for s in seq))].append((headsign, [s[2] for s in seq], [s[3] for s in seq], shape))
        out = []
        for (rid, stop_seq), tr in pats.items():
            tr.sort(key=lambda x: x[2][0])
            out.append((rid, stop_seq, [t[1] for t in tr], [t[2] for t in tr], tr[0][0], tr[0][3]))
        net.append(out)
        print(f"{DATES[day]}: {len(out)} percorsi, {sum(len(o[2]) for o in out)} corse")
    used = {s for day in net for o in day for s in o[1]}
    want, shapes = {o[5] for day in net for o in day}, collections.defaultdict(list)
    for r in rows("shapes.txt"):
        if r["shape_id"] in want:
            shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
    shapes = {k: [(a, b) for _, a, b in sorted(v)] for k, v in shapes.items()}
    pickle.dump(shapes, open(os.path.join(ROOT, "research", "gtfs", "shapes.pkl"), "wb"), protocol=5)
    print(f"{len(shapes)} tracciati")
    pickle.dump({"dates": DATES, "routes": routes, "stops": {s: stops[s] for s in used}, "net": net},
                open(os.path.join(ROOT, "research", "gtfs", "net.pkl"), "wb"), protocol=5)
    print(f"{len(used)} fermate servite. Fatto in {time.time()-t0:.0f}s")


main()
