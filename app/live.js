/* Dati in tempo reale e guida passo passo.
   Mezzi e percorsi: Transitous (dati BKK, ritardi compresi). Strade chiuse: BKK Közút. Traffico: TomTom, solo se c'è la chiave gratuita. */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else { const m = make(); root.Live = m.Live; root.Nav = m.Nav; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const API = "https://api.transitous.org/api", OSRM = "https://routing.openstreetmap.de", KX = 75200, KY = 111200;
  const hot = new Map(), calm = new Map();
  /* un servizio che dice basta (o non risponde) si lascia in pace: pausa che cresce a ogni errore, e mai più di 20 richieste al minuto allo stesso posto */
  function pause(host, e) { const q = calm.get(host) || { n: 0, l: [] }; q.n++; q.until = Date.now() + (e && e.wait ? e.wait * 1000 : Math.min(3e5, (e && e.code === 429 ? 3e4 : 5e3) * 2 ** (q.n - 1))); calm.set(host, q); }
  if (typeof addEventListener === "function") addEventListener("online", () => calm.clear());
  /* richiesta con scadenza, memoria breve e niente doppioni */
  function get(url, ttl, ms) {
    const h = hot.get(url), now = Date.now(); if (h && now - h.t < ttl) return h.p;
    const host = new URL(url).host, q = calm.get(host) || { n: 0, l: [], until: 0 }; q.l = q.l.filter((x) => now - x < 6e4); if (q.l.length >= 20) q.until = Math.max(q.until, q.l[0] + 6e4); if (now < q.until) return Promise.reject(Object.assign(new Error("pausa"), { code: 429, until: q.until })); q.l.push(now); calm.set(host, q);
    const c = new AbortController(), k = setTimeout(() => c.abort(), ms || 12000);
    const p = fetch(url, { signal: c.signal, referrerPolicy: "strict-origin" }).then((r) => { if (!r.ok) throw Object.assign(new Error("rete " + r.status), { code: r.status, wait: +r.headers.get("retry-after") || 0 }); q.n = 0; return r.json(); }).catch((e) => { if (!e.code || e.code === 429 || e.code >= 500) { pause(host, e); e.until = calm.get(host).until; } throw e; }).finally(() => clearTimeout(k));
    hot.set(url, { t: now, p }); p.catch(() => hot.delete(url)); if (hot.size > 60) hot.delete(hot.keys().next().value); return p;
  }
  const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z", ll = (p) => p[1].toFixed(5) + "," + p[0].toFixed(5), dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
  function unpoly(s, prec) { const o = [], f = 10 ** (prec || 5); let i = 0, a = 0, b = 0; while (i < s.length) for (const k of [0, 1]) { let r = 0, m = 1, c; do { c = s.charCodeAt(i++) - 63; r += (c & 31) * m; m *= 32; } while (c >= 32); const v = r % 2 ? -(r + 1) / 2 : r / 2; if (k) { b += v; o.push([b / f, a / f]); } else a += v; } return o; }
  const T = (s) => (s ? Date.parse(s) : null);

  /* --- itinerari --- */
  const TURN = { HARD_LEFT: 3, HARD_RIGHT: 3, LEFT: 2, RIGHT: 2, SLIGHTLY_LEFT: 1, SLIGHTLY_RIGHT: 1, STAIRS: 4, ELEVATOR: 4, UTURN_LEFT: 3, UTURN_RIGHT: 3 };
  const nomeVia = (n) => (/^([A-Z]?\d{0,4}|.)$/.test(n || "") ? "" : n);
  /* il servizio spezza la strada in tanti pezzetti: qui diventano poche indicazioni utili */
  function steps(l) {
    const o = []; let run = 0;
    for (const s of l.steps || []) {
      const d = s.distance || 0, dir = s.relativeDirection || "CONTINUE", st = nomeVia(s.streetName), q = o[o.length - 1];
      if (q && ((dir === "CONTINUE" && (!st || st === q.st || !q.st)) || (q.d < 9 && (TURN[dir] || 0) <= (TURN[q.dir] || 0)))) { q.d += d; if (!q.st) q.st = st; }
      else if (q && q.d < 9 && q.dir !== "STAIRS") { q.d += d; q.dir = dir; q.st = st || q.st; }
      else o.push({ dir: o.length ? dir : "DEPART", st, d, at: run });
      run += d;
    }
    return o;
  }
  /* il servizio dei mezzi sa dire solo «dritto» e «scale»: le svolte si leggono dalla forma del percorso, confrontando la direzione dei 12 metri prima con quella dei 12 dopo */
  const gira = (a, b) => ((b - a + 540) % 360) - 180, lato = (g) => { const a = Math.abs(g), k = g < 0 ? "LEFT" : "RIGHT"; return a > 155 ? "UTURN_" + k : a > 122 ? "HARD_" + k : a > 55 ? k : "SLIGHTLY_" + k; };
  function svolte(o, raw) {
    const W = 12, L = o.L, X = (s) => at(o, s).x, punta = (a, b) => { const p = X(a), q = X(b); return (Math.atan2((q[0] - p[0]) * KX, (q[1] - p[1]) * KY) * 180) / Math.PI; }, netto = (a, b) => gira(punta(Math.max(0, a - W), a), punta(b, Math.min(L, b + W))), P = [];
    for (let s = 5; s < L - 5; s += 1.5) { const d = netto(s, s); if (Math.abs(d) < 35) continue; const u = P[P.length - 1]; if (u && s - u.b < 4 && u.d < 0 === d < 0) { u.b = s; if (Math.abs(d) > Math.abs(u.d)) { u.d = d; u.at = s; } } else P.push({ at: s, a: s, b: s, d }); }
    /* due svolte opposte a pochi metri sono un attraversamento o un cambio di marciapiede: si continua dritti */
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[i + 1]; if (q && q.at - p.at < 14 && p.d < 0 !== q.d < 0) { p.g = netto(p.a, q.b); P.splice(i + 1, 1); } else p.g = netto(p.a, p.b); }
    const T = raw.reduce((a, s) => a + (s.distance || 0), 0) || 1, N = []; let run = 0; for (const s of raw) { N.push({ a: (run * L) / T, st: nomeVia(s.streetName) }); run += s.distance || 0; }
    const G = P.filter((p) => Math.abs(p.g) >= 35), via = (p, k) => { const lim = Math.min(p.at + 28, G[k + 1] ? G[k + 1].at - 2 : L), n = N.filter((x, i) => (N[i + 1] ? N[i + 1].a : L) > p.at + 3 && x.a < lim).find((x) => x.st); return n ? n.st : ""; };
    const E = o.steps.filter((s) => TURN[s.dir] === 4 || s.dir === "DEPART"), vicino = (x, m) => E.some((e) => Math.abs(e.at - x) < m); G.forEach((p, k) => { if (!E.some((e) => TURN[e.dir] === 4 && Math.abs(e.at - p.at) < 6)) E.push({ dir: lato(p.g), st: via(p, k), at: p.at }); });
    for (const s of o.steps) if (!TURN[s.dir] && s.dir !== "DEPART" && !vicino(s.at, 20)) E.push({ ...s }); E.sort((a, b) => a.at - b.at);
    /* «dritto» si dice solo se la via cambia nome */
    let ora = ""; const F = E.filter((e) => { if (e.dir === "CONTINUE" && (!e.st || e.st === ora)) return false; if (e.st) ora = e.st; return true; }); F.forEach((e, i) => { e.d = (F[i + 1] ? F[i + 1].at : L) - e.at; }); return F;
  }
  function leg(l) {
    const pt = l.mode !== "WALK", P = (p) => ({ n: p.name === "START" || p.name === "END" ? "" : p.name, x: [p.lon, p.lat], id: p.stopId || "", tr: p.track || "" });
    const o = { m: pt ? "pt" : "walk", kind: l.mode, a: P(l.from), b: P(l.to), dep: T(l.startTime), arr: T(l.endTime), sdep: T(l.scheduledStartTime), sarr: T(l.scheduledEndTime), d: l.distance || 0, c: l.legGeometry && l.legGeometry.points ? unpoly(l.legGeometry.points, l.legGeometry.precision) : [[l.from.lon, l.from.lat], [l.to.lon, l.to.lat]] };
    if (pt) { Object.assign(o, { line: l.routeShortName || l.displayName || "", head: l.headsign || "", rt: !!l.realTime, late: Math.round((o.dep - o.sdep) / 60000), off: !!l.cancelled, trip: l.tripId, via: (l.intermediateStops || []).filter((p) => !p.cancelled).map((p) => ({ ...P(p), t: T(p.arrival || p.departure) })), alerts: (l.alerts || []).filter((a) => !(a.impactPeriod || []).length || a.impactPeriod.some((p) => T(p.start) <= T(l.endTime) && (!p.end || T(p.end) >= T(l.startTime)))).map((a) => ({ t: a.headerText || "", d: (a.descriptionText || "").replace(/<[^>]*>/g, " ").replace(/&#39;/g, "'").replace(/&nbsp;|&amp;/g, " ").replace(/\s+/g, " ").trim(), u: a.url || "" })).filter((a) => (a.t || a.d) && (!/\bstops?\b/i.test(a.t) || [o.a.n, o.b.n].some((n) => n && a.d.includes(n.replace(/ (M|H|M\+H)$/, ""))))).map((a) => ({ ...a, d: a.d.length > 170 ? a.d.slice(0, 168).replace(/\s\S*$/, "") + "…" : a.d })) }); }
    else o.steps = steps(l);
    let L = 0; o.s = [0]; for (let i = 1; i < o.c.length; i++) { L += dist(o.c[i - 1], o.c[i]); o.s.push(L); } o.L = L; if (o.steps && o.steps.length) { const t = o.steps.reduce((a, s) => a + s.d, 0) || 1; o.steps.forEach((s) => { s.at *= L / t; s.d *= L / t; }); } if (o.steps && !(l.steps || []).some((s) => TURN[s.relativeDirection] < 4)) o.steps = svolte(o, l.steps || []);
    return o;
  }
  function trip(i) { const legs = i.legs.map(leg).filter((l) => l.m === "pt" || l.L > 4 || i.legs.length === 1); return { id: i.id || "", dep: T(i.startTime), arr: T(i.endTime), legs, walk: Math.round(legs.filter((l) => l.m === "walk").reduce((a, l) => a + (l.arr - l.dep), 0) / 60000), bad: legs.some((l) => l.off) }; }
  async function plan(a, b, o) {
    const q = new URLSearchParams({ fromPlace: ll(a), toPlace: ll(b), time: iso(o.time || Date.now()), numItineraries: 5, maxItineraries: 6, detailedTransfers: "true", pedestrianSpeed: "1.25", maxDirectTime: 2700, ...(o.arriveBy ? { arriveBy: "true" } : {}), ...(o.lang ? { language: o.lang } : {}) });
    const j = await get(API + "/v5/plan?" + q, o.ttl == null ? 20000 : o.ttl), all = (j.itineraries || []).map(trip), pt = all.filter((t) => !t.bad && t.legs.some((l) => l.m === "pt")), walk = (j.direct || []).map(trip).sort((x, y) => x.arr - x.dep - (y.arr - y.dep))[0] || null;
    return { pt, walk, no: all.flatMap((i) => i.legs.filter((l) => l.off).map((l) => l.trip)), at: Date.now() };
  }
  /* quello che conviene: arrivare presto, senza camminare più di quanto volete */
  function best(r, o) {
    const cost = (t, w) => (t.arr - (o.time || Date.now())) / 60000 + Math.max(0, w - (o.maxWalk || 20)) * 2 + w * 0.15 + t.legs.filter((l) => l.m === "pt").length * 1.5, l = r.pt.map((t) => ({ t, c: cost(t, t.walk) }));
    if (r.walk) l.push({ t: r.walk, c: cost({ ...r.walk, arr: (o.time || Date.now()) + (r.walk.arr - r.walk.dep) }, (r.walk.arr - r.walk.dep) / 60000) }); return l.sort((x, y) => x.c - y.c).map((x) => x.t);
  }
  async function board(stop, n) { const j = await get(API + "/v5/stoptimes?" + new URLSearchParams({ stopId: stop, n: n || 8, time: iso(Date.now()) }), 25000); return (j.stopTimes || []).map((s) => { const d = T(s.place.departure || s.place.arrival), p = T(s.place.scheduledDeparture || s.place.scheduledArrival); return { line: s.routeShortName || s.displayName, head: s.headsign, kind: s.mode, t: d, late: Math.round((d - p) / 60000), rt: !!s.realTime, off: !!(s.cancelled || s.tripCancelled) }; }); }
  async function vehicles(box) {
    const n = Date.now(), j = await get(API + "/v6/map/trips?" + new URLSearchParams({ min: box[1].toFixed(3) + "," + box[0].toFixed(3), max: box[3].toFixed(3) + "," + box[2].toFixed(3), startTime: iso(n - 30000), endTime: iso(n + 180000), zoom: 14, precision: 3 }), 60000, 20000);
    return j.filter((t) => t.mode === "TRAM").map((t) => ({ r: (t.trips[0] && t.trips[0].displayName) || "", id: t.trips[0] && t.trips[0].tripId, a: [t.from.lon, t.from.lat], b: [t.to.lon, t.to.lat], t0: T(t.departure), t1: T(t.arrival), late: Math.round((T(t.departure) - T(t.scheduledDeparture)) / 60000), rt: t.realTime }));
  }
  /* strade chiuse, corsie bloccate, lavori: avvisi ufficiali del momento */
  async function works() {
    const j = await get("https://kozut.bkkinfo.hu/api/changes", 6e5), n = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Budapest" }), f = [];
    for (const c of j) { if ((c.start_date && c.start_date > n) || (c.end_date && c.end_date < n)) continue; for (const e of c.effects || []) { let p; try { p = JSON.parse(e.coordinates).map((s) => s.split(",").map(Number).reverse()); } catch (x) { continue; } if (p.length < 2 || p.some((q) => !isFinite(q[0]) || !isFinite(q[1]))) continue; f.push({ type: "Feature", properties: { k: e.code || "", s: (e.pivot && e.pivot.street) || "", end: c.end_date || "" }, geometry: { type: "LineString", coordinates: p } }); } }
    return { type: "FeatureCollection", features: f };
  }
  /* taxi: con la chiave TomTom i minuti tengono conto del traffico di adesso; senza, sono quelli tipici */
  async function taxi(a, b, key) {
    if (key) { try { const j = await get(`https://api.tomtom.com/routing/1/calculateRoute/${ll(a)}:${ll(b)}/json?` + new URLSearchParams({ key, traffic: "true", travelMode: "car", computeTravelTimeFor: "all" }), 60000), r = j.routes[0], s = r.summary; return { live: true, min: Math.round(s.travelTimeInSeconds / 60), late: Math.round((s.trafficDelayInSeconds || 0) / 60), free: Math.round((s.noTrafficTravelTimeInSeconds || s.travelTimeInSeconds) / 60), km: s.lengthInMeters / 1000, c: r.legs.flatMap((l) => l.points.map((p) => [p.longitude, p.latitude])) }; } catch (e) { if (e.code === 403 || e.code === 401) throw Object.assign(new Error("chiave"), { key: true }); } }
    const j = await get(`${OSRM}/routed-car/route/v1/driving/${a.map((v) => v.toFixed(5)).join(",")};${b.map((v) => v.toFixed(5)).join(",")}?overview=full&geometries=polyline`, 6e5), r = j.routes[0]; return { live: false, min: Math.round((r.duration / 60) * 1.25), late: 0, km: r.distance / 1000, c: unpoly(r.geometry, 5) };
  }
  const fare = (km, min) => 1300 + 521 * km + 130 * Math.max(0, min - km * 1.6) * 0.55;
  const flow = (key) => `https://api.tomtom.com/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.pbf?key=${encodeURIComponent(key)}`;

  /* --- guida --- */
  /* il punto del tracciato più vicino. Dove la linea si incrocia o torna indietro si resta vicino a s0, il punto di prima: oltre 40 metri ogni metro di salto pesa w */
  function near(l, p, s0, w) { let b = { d: 1e9, s: 0, x: l.c[0], k: 1e9 }; for (let i = 1; i < l.c.length; i++) { const a = l.c[i - 1], c = l.c[i], ax = a[0] * KX, ay = a[1] * KY, dx = c[0] * KX - ax, dy = c[1] * KY - ay, L = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] * KX - ax) * dx + (p[1] * KY - ay) * dy) / L)), x = [(ax + dx * t) / KX, (ay + dy * t) / KY], d = dist(x, p), s = l.s[i - 1] + Math.sqrt(L) * t, k = d + (w ? Math.min(80, Math.max(0, Math.abs(s - s0) - 40) * w) : 0); if (k < b.k - 0.01) b = { d, s, x, i, k }; } return b; }
  const at = (l, s) => { s = Math.max(0, Math.min(l.L, s)); let i = 1; while (i < l.s.length - 1 && l.s[i] < s) i++; const a = l.c[i - 1], b = l.c[i], t = (s - l.s[i - 1]) / (l.s[i] - l.s[i - 1] || 1); return { x: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h: (Math.atan2((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) * 180) / Math.PI }; };
  const stops = (l) => { if (!l.ps) { let s = 0; l.ps = l.via.map((v) => (s = Math.max(s, near(l, v.x, ((v.t - l.dep) / (l.arr - l.dep || 1)) * l.L, v.t ? 0.05 : 0).s))); } return l.ps; };
  /* l'orario lungo una linea, [metri, ora] a ogni fermata: dice dov'è il mezzo quando il GPS tace, e di quanto è in ritardo quando parla */
  function table(l) { if (!l.tt) { l.tt = [[0, l.dep]]; for (const q of [...stops(l).map((s, i) => [s, l.via[i].t]), [l.L, l.arr]]) { const p = l.tt[l.tt.length - 1]; if (q[0] > p[0] && q[1] >= p[1]) l.tt.push(q); } } return l.tt; }
  const along = (t, x, i) => { const o = 1 - i; let k = 1; while (k < t.length - 1 && t[k][i] < x) k++; const a = t[k - 1], b = t[k] || a; return a[o] + (b[o] - a[o]) * Math.max(0, Math.min(1, (x - a[i]) / (b[i] - a[i] || 1))); };

  /* a piedi con le strade di OpenStreetMap, se il servizio dei mezzi non risponde */
  const MOD = { left: "LEFT", right: "RIGHT", "slight left": "SLIGHTLY_LEFT", "slight right": "SLIGHTLY_RIGHT", "sharp left": "HARD_LEFT", "sharp right": "HARD_RIGHT", straight: "CONTINUE", uturn: "UTURN_LEFT" };
  async function foot(a, b, t) {
    const j = await get(`${OSRM}/routed-foot/route/v1/driving/${a.map((v) => v.toFixed(5)).join(",")};${b.map((v) => v.toFixed(5)).join(",")}?overview=full&steps=true&geometries=polyline`, 30000), r = j.routes[0], z = (m) => new Date(m).toISOString();
    return trip({ id: "piedi", startTime: z(t), endTime: z(t + r.duration * 1000), legs: [{ mode: "WALK", from: { name: "START", lon: a[0], lat: a[1] }, to: { name: "END", lon: b[0], lat: b[1] }, startTime: z(t), endTime: z(t + r.duration * 1000), distance: r.distance, legGeometry: { points: r.geometry, precision: 5 }, steps: r.legs[0].steps.map((s) => ({ relativeDirection: s.maneuver.type === "depart" ? "DEPART" : MOD[s.maneuver.modifier] || "CONTINUE", distance: s.distance, streetName: s.name })) }] });
  }
  /* per i soli orari si resta sullo stesso mezzo finché si fa in tempo a prenderlo; se è perso si guarda tra gli altri */
  function pick(r, q) {
    const pt = (i) => i.legs.find((l) => l.m === "pt"), walk = (i) => i.legs.slice(0, i.legs.indexOf(pt(i))).reduce((a, l) => a + l.L, 0), same = (i) => q.next && pt(i).trip === q.next.trip, lost = q.why === "perso", slow = q.why === "orari" && q.next && q.next.dep - q.t < (dist(q.pos, q.next.a.x) / 1.5) * 1000 - 20000, k = q.next && (lost || q.why === "orari" || q.why === "off") && r.pt.find((i) => same(i) && (pt(i).dep - q.t) / 1000 > (lost ? walk(i) / 1.25 - 30 : walk(i) / 1.5 - 20));
    if (k) return k;
    /* il servizio conta un passo tranquillo e lascia fuori le corse al limite: se si può ancora prendere e non è soppressa, il percorso resta com'è */
    if (q.next && q.why === "orari" && !slow && !(r.no || []).includes(q.next.trip)) return q.it;
    const b = best({ ...r, pt: lost ? r.pt.filter((i) => !same(i)) : r.pt }, { time: q.t, maxWalk: q.maxWalk })[0] || r.walk; return b && (lost || slow) ? { ...b, lost: true } : b;
  }
  /* il percorso per la guida. q: pos, to, t, why, via, sim, key, maxWalk; it e i sono il percorso che c'è già: se gli orari non rispondono resta quello */
  async function way(q) {
    const { pos, to, t } = q; if (!q.sim && dist(pos, to) > 70000) throw Object.assign(new Error("lontano"), { far: true });
    if (q.via === "taxi") { const x = await taxi(pos, to, q.key), l = { m: "taxi", kind: "CAR", a: { n: "", x: pos }, b: { n: "", x: to }, dep: t, arr: t + x.min * 60000, d: x.km * 1000, c: x.c.length > 1 ? x.c : [pos, to], via: [], late: x.late, rt: x.live, alerts: [] }; let s = 0; l.s = [0]; for (let i = 1; i < l.c.length; i++) { s += dist(l.c[i - 1], l.c[i]); l.s.push(s); } l.L = s || 1; return { id: "taxi", dep: t, arr: l.arr, legs: [l], walk: 0 }; }
    const next = q.it && q.it.legs.slice(q.i).find((l) => l.m === "pt"); let r;
    try { r = await plan(pos, to, { time: t, ttl: 4000 }); }
    catch (e) { if (q.via !== "walk" && ((q.it && (next || q.why !== "off")) || dist(pos, to) > 2200)) throw Object.assign(e, { busy: typeof navigator === "undefined" || navigator.onLine !== false }); const w = await foot(pos, to, t); return q.via === "walk" ? w : { ...w, temp: true }; }
    return (q.via === "walk" ? r.walk : pick(r, { ...q, next })) || foot(pos, to, t);
  }

  /* comanda la posizione; l'orologio decide solo dove il segnale manca. Oltre 60 m di incertezza una posizione non fa avanzare niente */
  const GOOD = 60, LIFT = /AERIAL|FUNIC|CABLE/;
  function Nav(o) {
    const me = { on: false, it: null, i: 0, s: 0, pos: null, off: 0, done: false, sim: null };
    let watch = null, timer = null, again = null, first = null, perm = null, busy = false, gps = null, net = null, why0 = "via", lastPlan = 0, hold = 0, fails = 0, strays = 0, seen = 0, heard = 0, woke = 0, since = 0, offAt = 0, onAt = 0, hop = 0, quick = 0, dark = false, guess = false, coarse = false, ahead = false, hole = false, odd = null, cand = null, ref = null, trail = [];
    Object.defineProperty(me, "err", { get: () => (gps === "permesso" ? gps : net || gps) });
    const now = () => (me.sim ? me.sim.t : o.now ? o.now() : Date.now()), tell = () => o.on && o.on(me.state());
    const blind = () => !me.sim && Date.now() - Math.max(seen, woke) > 3e4;
    /* la velocità del GPS, oppure quella degli ultimi 20 secondi: a piedi non si passano i 2 metri al secondo */
    const speed = () => { if (me.v != null) return me.v; const a = trail[0], b = trail[trail.length - 1], n = b ? (b.t - a.t) / 1000 : 0; return n > 3 ? Math.max(0, dist(a.p, b.p) - b.acc) / n : 0; };
    const go = (i) => { me.i = i; me.s = me.off = me.lag = hop = 0; me.aboard = false; ref = null; };
    me.state = () => {
      const it = me.it, dim = blind(), base = { on: me.on, err: me.err, pos: me.pos, at: me.at, sim: !!me.sim, blind: dim, acc: !me.sim && me.acc > GOOD && Date.now() - seen > 8000 ? me.acc : 0 }; if (!it) return { ...base, wait: true };
      const l = it.legs[me.i], t = now(), s = me.s || 0, rest = it.legs.slice(me.i), w = rest.slice(1).find((q) => q.m === "pt"), out = { ...base, done: me.done, leg: l, i: me.i, n: it.legs.length, it, off: me.off > 2, eta: it.arr, late: me.goal ? Math.round((it.arr - me.goal) / 60000) : 0 };
      if (l.m === "taxi") { out.kind = "taxi"; out.left = l.L - s; out.eta = t + ((l.arr - l.dep) * out.left) / l.L; }
      else if (l.m === "walk") { const k = l.steps || []; let j = 0; /* la svolta resta a schermo finché non ci si è sopra: prima di quella dopo non si parla */ while (j < k.length - 1 && k[j + 1].at <= s + 2) j++; const nx = k[j + 1]; out.kind = "walk"; out.next = nx ? { dir: nx.dir, st: nx.st, d: Math.max(0, nx.at - s) } : { dir: "ARRIVE", st: l.b.n || "", d: Math.max(0, l.L - s) }; out.now = k[j] ? k[j].st : ""; out.left = l.L - s; const need = Math.max(0, (l.L - s) / 1.25 - (me.sim || !seen ? 0 : Math.min(30, (Date.now() - seen) / 1000))); if (!w) out.eta = t + need * 1000; else { out.board = w; out.spare = Math.round((w.dep - t) / 60000 - need / 60); } }
      else { const ride = me.sim ? t >= l.dep || s > 90 : !!me.aboard, ps = stops(l), left = ps.filter((q) => q > s + 25).length + 1, lag = me.lag || 0; out.kind = ride ? "ride" : "wait"; out.min = Math.max(0, Math.round((l.dep - t) / 60000)); out.stops = left; out.prev = l.via.length ? l.via[l.via.length - 1].n : ""; out.soon = ride && ((left <= 1 && s > (ps[ps.length - 1] || 0) + 20) || (dim && l.arr + lag - t < 75000)); out.down = l.b.n; out.at2 = l.arr + lag; out.by = Math.round((out.at2 - (l.sarr || l.arr)) / 60000); out.live = l.rt || (ride && !dim && !me.sim); if (!w) out.eta = it.arr + (ride ? lag : Math.max(0, t - l.dep)); }
      return out;
    };
    /* ricalcoli da soli: mai due insieme, mai più fitti di `gap`, e dopo un errore a pause sempre più lunghe */
    const ask = (why, gap) => { if (busy || Date.now() < hold || Date.now() - lastPlan < gap) return false; replan(why); return true; };
    const later = (why, e) => { const w = Math.max(Math.min(12e4, 6e3 * 2 ** fails++), ((e && e.until) || 0) - Date.now() + 500); why0 = why; hold = Date.now() + w; clearTimeout(again); again = setTimeout(me.retry, w); };
    me.retry = () => { if (!again) return; clearTimeout(again); again = null; hold = 0; if (me.on && !me.done) replan(why0); };
    async function replan(why) {
      if (busy || !me.pos) return; busy = true; lastPlan = Date.now(); const up = me.aboard;
      try {
        const r = await o.route(me.pos, me.dest, now(), why); if (!me.on) return; clearTimeout(again); again = null; hold = 0; net = null;
        if (r && r.temp) { net = "attesa"; later("via"); } else fails = 0;
        /* se intanto è salito, la risposta non serve più */
        if (r && r !== me.it && !(me.aboard && !up)) { me.it = r; go(0); guess = ahead = false; onAt = Date.now(); if (blind()) { clockwork(); tell(); } else { hole = true; place(me.pos, 0); } } else tell();
      } catch (e) { if (!me.on) return; net = e.far ? "lontano" : e.key ? "chiave" : e.busy ? "attesa" : "rete"; if (!e.far && !e.key) later(why, e); tell(); } finally { busy = false; }
    }
    me.replan = replan;

    /* avanza lungo il percorso con una posizione buona */
    function place(p, acc) {
      me.pos = p; if (!me.it) return tell(); if (me.done) { me.at = p; return tell(); }
      const G = me.it.legs, sim = !!me.sim, T = Date.now(), v = sim ? 0 : speed(), fast = sim || quick > 1, w = sim || !hole ? 0.15 : 0; acc = acc || 0; let l = G[me.i], k = near(l, p, me.s, w);
      /* il segnale è tornato dopo un tratto deciso dall'orologio: si controlla */
      if (guess) {
        guess = false; const q = G[me.i - 1], m = q && near(q, p);
        if (l.m === "pt" && k.s < (v > 2 ? 90 : Math.min(250, l.L / 2))) { me.aboard = false; if (q && q.m === "walk" && m.d < 42 && dist(p, l.a.x) > 60) go(me.i - 1); }
        else if (l.m === "walk" && q && q.m === "pt" && m.d < 60 && m.s > 90 && q.L - m.s > 120 && (v > 2 || (q.kind !== "SUBWAY" && k.d > 60))) { go(me.i - 1); me.aboard = true; }
        l = G[me.i]; k = near(l, p);
      }
      /* già più avanti: è salito senza passare dalla fermata prevista, oppure è già sceso. Servono due posizioni d'accordo */
      let j = me.i + 1; for (; j < G.length && j <= me.i + 2; j++) { const q = G[j], m = near(q, p); if (q.m === "walk" ? m.d < 22 && m.s > 12 && m.d + 12 < k.d && v < 4 : m.d < 45 && m.s > 90 && fast && (k.d > 42 || (v > 4 && l.m === "walk"))) break; }
      if (j < G.length && j <= me.i + 2) { if (sim || ++hop > 1) { go(j); l = G[j]; k = near(l, p); me.aboard = l.m === "pt"; } } else hop = 0;
      const pt = l.m === "pt", walk = l.m === "walk"; if (walk || k.d < 90) me.s = k.s; me.at = walk && k.d < 18 ? k.x : p;
      if (pt && !sim && k.d < 90) {
        /* a bordo è chi si muove lungo la linea più in fretta che a piedi, qualunque ora sia */
        if (!me.aboard && k.s > Math.min(90, l.L / 3) && (fast || LIFT.test(l.kind) || k.s > 300)) me.aboard = true;
        /* fermo da troppo: è sceso prima, o il mezzo non va avanti */
        if (me.aboard) { const g = now() - along(table(l), me.s, 0); me.lag = ref ? me.lag * 0.7 + g * 0.3 : g; if (!ref || Math.abs(me.s - ref.s) > 60) ref = { s: me.s, t: T }; else if (T - ref.t > (l.kind === "SUBWAY" ? 9e4 : 24e4) && ask("off", 3e4)) ref.t = T; }
      }
      const left = l.L - me.s, r = Math.min(dist(p, l.b.x), dist(p, l.c[l.c.length - 1])), wait = pt && !me.aboard && !sim;
      if (walk ? left < Math.max(16, Math.min(30, acc * 0.7)) && r < Math.max(30, Math.min(45, acc)) : (left < 35 && r < 70) || (l.kind === "SUBWAY" && me.aboard && v < 2.5 && r < 250 && me.s > l.L / 2)) { onAt = T; if (me.i === G.length - 1) { me.done = true; me.off = 0; } else { ahead = me.lag < -6e4; go(me.i + 1); } }
      else if ((wait ? dist(p, l.a.x) : k.d) > Math.max(walk ? 42 : wait ? 100 : 160, acc * 1.6)) {
        if (!me.off++) offAt = T;
        /* su un mezzo che non è il suo si aspetta un po': a ogni risposta sarebbe già altrove */
        if (me.off > 3 && !sim && T - offAt > (v > 3 && l.m !== "taxi" ? 45e3 : wait ? 12e3 : 5e3) && ask("off", 15e3 * 2 ** Math.min(3, strays))) strays++;
      } else { if (me.off) onAt = T; me.off = 0; if (T - onAt > 3e4) strays = 0; }
      tell();
    }
    /* una posizione dal GPS: quelle grossolane non muovono il passo, quelle impossibili aspettano una conferma */
    function fix(p, acc) {
      if (me.sim) return place(p, acc); const T = Date.now(); acc = me.acc = acc || 0;
      /* la prima viene spesso dalle antenne: si aspetta qualche secondo che migliori */
      if (!me.pos) { if (acc > 100) { if (!cand || acc < cand.acc) cand = { p, acc }; if (!first) first = setTimeout(() => begin(cand.p, cand.acc), 5000); return tell(); } return begin(p, acc); }
      if (acc > GOOD) { if (blind() && !me.aboard && !guess) me.pos = me.at = p; return tell(); }
      const d = dist(p, me.pos); if (d > 300 && d / ((T - seen) / 1000 + 1) > 60 && !(odd && dist(p, odd) < 200)) { odd = p; return tell(); } odd = null; keep(p, acc);
      if (!me.it) { me.pos = p; if (net === "lontano" && T - lastPlan > 5000) replan("via"); return tell(); }
      if (coarse) { coarse = false; if (dist(p, me.it.legs[0].c[0]) > 100) { me.pos = p; replan("via"); } } place(p, acc);
    }
    const keep = (p, acc) => { const T = Date.now(); hole = T - seen > 2e4; if (T - seen > 3e4) { trail = []; ref = null; quick = 0; } seen = T; since = now(); trail.push({ p, acc, t: T }); while (trail.length > 2 && T - trail[0].t > 2e4) trail.shift(); quick = speed() > 2 ? quick + 1 : 0; };
    const begin = (p, acc) => { clearTimeout(first); first = null; if (!me.on || me.pos) return; me.pos = p; coarse = acc > GOOD; if (!coarse) keep(p, acc); replan("via"); tell(); };

    /* senza segnale: al binario a passo normale, a bordo quando parte, giù all'arrivo. Alla prima posizione buona decide quella */
    function clockwork() {
      const G = me.it.legs, t = now(); let l = G[me.i]; const nx = G[me.i + 1], stay = (l.L - me.s) / 1.25;
      if (l.m === "walk" && nx && nx.m === "pt" && (nx.kind === "SUBWAY" ? l.L - me.s < 350 : l.L - me.s < 250 && t >= Math.max(nx.dep, since + stay * 1000))) { since += stay * 1000; go(me.i + 1); guess = true; l = nx; me.pos = me.at = l.a.x; }
      if (l.m !== "pt") return;
      if (!me.aboard && t >= l.dep) { if (guess && since > l.dep + 3e4) return ask("perso", 2e4); me.aboard = guess = true; }
      if (me.aboard) { me.s = along(table(l), t - me.lag, 1); me.pos = me.at = at(l, me.s).x; if (t > l.arr + me.lag + 2e4) { if (me.i === G.length - 1) me.done = true; else { go(me.i + 1); guess = true; since = t; } } }
    }
    function tick() {
      if (document.hidden || me.done) return; const T = Date.now(); if (gps !== "permesso" && T - heard > 45e3) me.listen(); dark = blind(); if (!me.it) return; if (dark) { clockwork(); return tell(); }
      const q = me.state(), l = q.leg, pt = l.m === "pt" ? l : q.board;
      if (pt && !me.aboard && (pt === l || T - seen < 1e4)) { if (pt === l ? now() > l.dep + (l.rt ? 75e3 : 15e4) : q.spare < 0) ask("perso", 2e4); else if (pt !== l || now() < l.dep) ask(ahead ? "via" : "orari", Math.max(pt === l ? 3e4 : 45e3, Math.min(9e4, (pt.dep - now()) / 4))); }
      tell();
    }
    const got = (p) => { const c = p.coords; heard = Date.now(); gps = null; me.v = c.speed != null && c.speed >= 0 ? c.speed : null; if (c.heading != null && c.speed > 0.7) { me.head = c.heading; me.headAt = heard; } fix([c.longitude, c.latitude], c.accuracy); };
    const lost = (e) => {
      heard = Date.now(); gps = e.code === 1 ? "permesso" : "gps"; if (e.code === 1) { watch = null; if (!perm && navigator.permissions) navigator.permissions.query({ name: "geolocation" }).then((q) => { perm = q; q.onchange = () => { if (me.on && gps === "permesso" && q.state !== "denied") me.listen(); }; }).catch(() => {}); } tell();
    };
    /* si può richiamare: un rifiuto chiude l'ascolto, e su iPhone può zittirlo anche il blocco dello schermo */
    me.listen = () => { if (watch != null) navigator.geolocation.clearWatch(watch); heard = Date.now(); if (gps === "permesso") gps = null; watch = navigator.geolocation.watchPosition(got, lost, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); tell(); };
    /* la pagina torna davanti: si aspetta una posizione fresca prima di dare retta all'orologio */
    me.wake = () => { if (!me.on || me.sim || me.done) return; if (!dark) woke = Date.now() - 18e3; me.listen(); me.retry(); };
    me.start = (dest, goal, sim) => {
      me.stop(); Object.assign(me, { on: true, dest, goal, it: null, sim: null, pos: null, at: null, acc: 0, v: null, head: null, headAt: 0, done: false }); go(0); gps = net = odd = cand = null; trail = []; fails = hold = lastPlan = strays = seen = since = quick = 0; dark = guess = coarse = ahead = false; woke = heard = Date.now();
      if (sim) { me.pos = sim.from; me.sim = { t: sim.t, v: sim.speed || 8 }; const roll = () => { if (!me.on || !me.sim || timer) return; let last = performance.now(); timer = setInterval(() => { if (!me.it) { last = performance.now(); return; } const n = performance.now(), dt = ((n - last) / 1000) * me.sim.v; last = n; const l = me.it.legs[me.i]; me.sim.t += dt * 1000; if (l.m === "walk") me.sim.s = (me.sim.leg === me.i ? me.sim.s : 0) + dt * 1.3; else { if (me.sim.t < l.dep) { me.sim.t = Math.max(me.sim.t, l.dep - 40000 > me.sim.t ? me.sim.t + dt * 4000 : me.sim.t); me.sim.s = 0; } else me.sim.s = l.L * Math.min(1, (me.sim.t - l.dep) / Math.max(1, l.arr - l.dep)); } me.sim.leg = me.i; const q = at(l, me.sim.s); me.head = q.h; const i0 = me.i; place(q.x, 5); if (me.i !== i0) { me.sim.s = 0; me.sim.leg = me.i; } if (me.done) { clearInterval(timer); timer = null; } }, 60); }; replan("via").then(roll); }
      else if (typeof navigator !== "undefined" && navigator.geolocation) { timer = setInterval(tick, 5000); me.listen(); return; }
      else gps = "gps"; tell();
    };
    me.stop = () => { me.on = false; if (watch != null) navigator.geolocation.clearWatch(watch); clearInterval(timer); clearTimeout(again); clearTimeout(first); watch = timer = again = first = null; }; me.feed = fix; return me;
  }
  return { Live: { get, plan, best, board, vehicles, works, taxi, fare, flow, unpoly, dist, steps, trip, near, at, foot, pick, way, API }, Nav };
});
