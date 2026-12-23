/* Prove del motore con dati finti e casuali. Uso: node engine.test.js [quante]  Stampa solo i difetti e una riga finale. */
const { create } = require("../engine.js");
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; if (bad < 25) console.log("DIFETTO", m); } };

let seed = +process.argv[3] || 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (a) => a[ri(0, a.length - 1)];

function world(n) {
  const places = [{ id: "hotel", n: 0, hidden: true, open: [[[0, 1800]], [[0, 1800]], [[0, 1800]], [[0, 1800]]], dur: 60, romance: 0, secret: 0, x: 5, y: 5, cat: "base" }];
  for (let i = 1; i <= n; i++) {
    const p = { id: "p" + i, n: i, cat: pick(["terme", "segreti", "vista", "esperienza"]), dur: ri(4, 24) * 5, romance: ri(1, 5), secret: ri(1, 5), two: ri(0, 60), x: rnd() * 10, y: rnd() * 10 };
    p.min = Math.max(20, Math.round((p.dur * 0.6) / 5) * 5);
    const win = () => { if (rnd() < 0.2) return null; const a = ri(8, 15) * 60, b = Math.min(1620, a + ri(3, 11) * 60); return [[a, b]]; };
    if (rnd() < 0.15) p.starts = [0, 1, 2, 3].map(() => (rnd() < 0.3 ? [] : [ri(150, 260) * 5, ri(261, 280) * 5]));
    else p.open = [win(), win(), win(), win()];
    if (rnd() < 0.3) { p.meal = pick([["pranzo", "cena"], ["colazione"], ["cena"], ["merenda"], ["pranzo"]]); p.cat = "mangiare"; p.two = { pranzo: 25, cena: 45, colazione: 15, merenda: 12 }; }
    if (rnd() < 0.2) p.best = [ri(180, 200) * 5, ri(201, 230) * 5];
    places.push(p);
  }
  const m = places.length, D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mat = (f) => places.map((a) => places.map((b) => (a === b ? 0 : Math.round(f(D(a, b))))));
  const pt = mat((d) => 8 + d * 4);
  return { places, travel: { walk: mat((d) => 2 + d * 13), taxi: mat((d) => 5 + d * 2), taxi_huf: mat((d) => 1300 + d * 500), transit: [0, 1, 2, 3].map(() => [pt, pt, pt, pt]) } };
}
const base = () => ({
  days: [[], [], [], []], hearts: [[], []], prefs: { maxWalk: 18 },
  frames: [{ start: 600, end: 1500, from: "hotel", to: "hotel" }, { start: 540, end: 1530, from: "hotel", to: "hotel" }, { start: 540, end: 1530, from: "hotel", to: "hotel" }, { start: 540, end: 900, from: "hotel", to: "hotel", hard: true }],
});

function invariants(E, plan, tag) {
  plan.days.forEach((items, d) => {
    const r = E.dayPlan(plan, d), f = plan.frames[d];
    ok(r.stops.length + r.dropped.length === items.filter((x) => !x.done).length, `${tag} g${d}: attivita' perse`);
    let t = f.start, from = f.from;
    for (const s of r.stops) {
      const p = E.P[s.id], g = E.leg(from, s.id, d, t, s.item.via, plan.prefs);
      ok(s.start >= t + s.leg.min - 2, `${tag} g${d} ${s.id}: parte prima di arrivare (${s.start} < ${t}+${s.leg.min})`);
      ok(Math.abs(g.min - s.leg.min) <= 14, `${tag} g${d} ${s.id}: tragitto diverso ${g.min}/${s.leg.min}`);
      ok(s.end > s.start, `${tag} g${d} ${s.id}: durata nulla`);
      if (s.item.pin == null && !p.starts) ok(s.start % 5 === 0 && s.end % 5 === 0, `${tag} g${d} ${s.id}: orario non tondo ${s.start}-${s.end}`);
      if (s.item.pin != null) ok(s.start === s.item.pin, `${tag} g${d} ${s.id}: orario bloccato non rispettato`);
      else if (p.starts) ok(p.starts[d].includes(s.start), `${tag} g${d} ${s.id}: orario inesistente`);
      else ok(p.open[d].some((w) => s.start >= w[0] && s.end <= w[1]), `${tag} g${d} ${s.id}: fuori orario ${s.start}-${s.end} ${JSON.stringify(p.open[d])}`);
      if (!s.item.dur && !p.starts && s.item.pin == null) ok(s.end - s.start >= Math.min(p.min || 0, p.dur || 1e9) - 0.1 || p.meal, `${tag} g${d} ${s.id}: troppo corta`);
      t = s.end; from = s.id;
    }
    if (f.hard && r.stops.length) ok(r.home <= f.end, `${tag} g${d}: rientro oltre l'ora limite`);
  });
}

/* confronto con la forza bruta sulle giornate piccole */
function brute(E, day, items, frame, prefs) {
  let best = Infinity;
  const rec = (left, order) => {
    if (!left.length) {
      const r = E.scheduleDay(day, order, frame, prefs);
      best = Math.min(best, r.cost);
      return;
    }
    left.forEach((x, i) => rec(left.filter((_, k) => k !== i), order.concat([x])));
  };
  rec(items, []);
  return best;
}

const rounds = +process.argv[2] || 120, t0 = Date.now();
let slowest = 0, slowDay = 0, fullest = 0;
for (let r = 0; r < rounds; r++) {
  const E = create(world(ri(30, 60))), ids = Object.keys(E.P).filter((x) => x !== "hotel");
  const plan = base();
  for (let k = 0; k < ri(4, 26); k++) {
    const id = pick(ids);
    if (plan.days.flat().some((x) => x.id === id)) continue;
    const b = E.placeBest(plan, id);
    if (b && plan.days[b.day].length < 9) plan.days[b.day].push(b.item);
  }
  /* un piano su due viene riempito fino a 8-10 attivita' al giorno, come nella realta' */
  if (r % 2) for (let d = 0; d < 4; d++) {
    const want = d === 3 ? 6 : ri(8, 10);
    for (let k = 0; k < 60 && plan.days[d].length < want; k++) {
      const id = pick(ids);
      if (E.openOn(id, d) && !plan.days.flat().some((x) => x.id === id)) { const as = E.roleFor(plan, d, id); plan.days[d].push(as ? { id, as } : { id }); }
    }
  }
  fullest = Math.max(fullest, ...plan.days.map((x) => x.length));
  { const q = Date.now(); plan.days.forEach((_, d) => E.dayPlan(plan, d)); slowDay = Math.max(slowDay, Date.now() - q); }
  invariants(E, plan, "base" + r);
  /* cambi d'idea a caso */
  for (let k = 0; k < 4; k++) {
    const d = ri(0, 3), x = plan.days[d][ri(0, Math.max(0, plan.days[d].length - 1))];
    if (!x) continue;
    const s = E.dayPlan(plan, d).stops.find((q) => q.id === x.id);
    if (rnd() < 0.4 && s) x.pin = s.start;
    else if (rnd() < 0.5) plan.days[d] = plan.days[d].filter((q) => q !== x);
    else x.dur = ri(4, 20) * 5;
    invariants(E, plan, "cambio" + r);
  }
  const t = Date.now(), before = E.total(plan), o = E.optimize(plan, 800);
  slowest = Math.max(slowest, Date.now() - t);
  invariants(E, o.plan, "ottimizza" + r);
  ok(o.plan.days.flat().length === plan.days.flat().length, `ottimizza${r}: attivita' perse o doppie`);
  ok(new Set(o.plan.days.flat().map((x) => x.id)).size === o.plan.days.flat().length, `ottimizza${r}: doppioni`);
  const drops = (p) => p.days.reduce((a, _, d) => a + E.dayPlan(p, d).dropped.length, 0);
  ok(drops(o.plan) <= drops(plan), `ottimizza${r}: ora ne restano fuori di piu'`);
  /* link: andata e ritorno identici, anche con tappe fatte, ore cambiate e preferenze */
  plan.days.flat().forEach((x) => { if (rnd() < 0.15) { x.done = true; x.t0 = ri(100, 200) * 5; x.t1 = x.t0 + ri(3, 20) * 5; } if (rnd() < 0.2) x.via = pick(["walk", "pt", "taxi"]); });
  plan.frames[1].start = ri(100, 150) * 5; plan.frames[2].from = pick(ids); plan.prefs = { maxWalk: ri(2, 9) * 5, taxi: pick(["", "notte", "sempre"]) }; plan.hearts = [[pick(ids)], [pick(ids)]];
  const link = E.encode(plan), back = E.decode(link, base()); ok(/^[0-9a-zA-Z-]+$/.test(link), `link${r}: caratteri a rischio ${link.slice(0, 60)}`);
  ok(JSON.stringify([back.frames, back.prefs, back.hearts]) === JSON.stringify([plan.frames, plan.prefs, plan.hearts]), `link${r}: ore, preferenze o cuori persi`);
  ok(JSON.stringify(back.days) === JSON.stringify(plan.days.map((d) => d.map((x) => { const y = { id: x.id }; for (const k of ["as", "pin", "dur", "via", "booked", "done", "t0", "t1", "stay"]) if (x[k] != null && x[k] !== false) y[k] = x[k]; return y; }))), `link${r}: diverso dopo il giro`);
  /* suggerimenti sempre realizzabili */
  for (const s of E.suggest(plan, 1, { limit: 5 })) {
    const q = { ...plan, days: plan.days.map((d, i) => (i === 1 ? d.concat([s.item]) : d)) };
    ok(E.dayPlan(q, 1).stops.some((x) => x.id === s.id), `suggerimento${r}: ${s.id} non ci sta`);
  }
  const c = E.costs(plan);
  ok(Math.abs(c.host + c.guest - (c.treat + c.shared + c.taxi)) < 1e-6, `costi${r}: la somma non torna`);
}
/* l'ordine di inserimento non deve cambiare il risultato */
for (let r = 0; r < 40; r++) {
  const E = create(world(10)), ids = Object.keys(E.P).filter((x) => x !== "hotel" && E.openOn(x, 1)).slice(0, 5), pl = base();
  const its = ids.map((id) => ({ id })).filter((x) => !E.P[x.id].meal);
  const a = E.scheduleDay(1, its, pl.frames[1], pl.prefs).cost, b = brute(E, 1, its, pl.frames[1], pl.prefs);
  ok(Math.abs(a - b) < 1e-6, `ordine${r}: ${a} contro ${b}`);
}
/* durante il viaggio: si programma solo da adesso in poi e quello che è fatto resta fatto (L01, L02, L09, L13, L14, L15, L20, L21, L29) */
for (let r = 0; r < Math.max(40, rounds); r++) {
  seed = (r * 48271 + 977) % 2147483647; const E = create(world(ri(30, 45))), ids = Object.keys(E.P).filter((x) => x !== "hotel"), plan = base(), D = 1, now = ri(560, 1480), T = `viaggio${r} ore ${now}`, find = (p, id) => p.days.flat().find((x) => x.id === id), size = (p) => p.days.flat().length;
  for (let d = 0; d < 3; d++) for (let k = 0, w = ri(4, 7); k < 40 && plan.days[d].length < w; k++) { const id = pick(ids); if (E.openOn(id, d) && !find(plan, id)) { const as = E.roleFor(plan, d, id); plan.days[d].push(as ? { id, as } : { id }); } }
  if (rnd() < 0.5) { const s = E.dayPlan(plan, D).stops.pop(); if (s) find(plan, s.id).pin = s.start; }
  const S = E.dayPlan(plan, D).stops, F = E.frozen(plan, D, now), soon = (p, m) => E.dayPlan(p, D).stops.forEach((s) => ok(s.item.t0 != null || s.start >= now, `${T}: ${m} mette ${s.id} alle ${s.start}, prima di adesso`)), one = (p, m) => ok(new Set(p.days.flat().map((x) => x.id)).size === size(p), `${T}: ${m} lascia una tappa doppia`);
  soon(F, "fissare"); ok(size(F) === size(plan) && S.every((s) => { const x = find(F, s.id); return s.end <= now ? x.done && x.t0 === s.start && x.t1 === s.end : !x.done; }), `${T}: fatte solo le tappe finite, alle loro ore`); ok(JSON.stringify(E.frozen(F, D, now)) === JSON.stringify(F), `${T}: fissare due volte cambia qualcosa`);
  const cur = S.find((s) => s.start <= now && s.end > now), f0 = E.dayPlan(F, D).stops[0]; if (cur) ok(f0 && f0.id === cur.id && f0.start === cur.start, `${T}: la tappa in corso si sposta`);
  for (let k = 0; k < 3; k++) { const id = pick(ids), b = !find(F, id) && E.placeBest(F, id); if (b) { ok(b.day >= D, `${T}: aggiunta in un giorno passato`); if (b.ok) soon(E.put(F, b.day, b.item), "aggiungere"); } }
  const x = pick(F.days[D].filter((y) => !y.done).concat([{}])); if (x.id) { soon(E.without(F, x.id), "togliere"); const p = E.put(F, 2, { id: x.id }); one(p, "spostare"); soon(p, "spostare"); }
  if (r % 8 === 0) { const o = E.optimize(F, 250).plan; ok(JSON.stringify(o.days[0]) === JSON.stringify(F.days[0]) && F.days[D].filter((y) => y.done).every((y) => o.days[D].includes(y)), `${T}: riorganizzare tocca il passato`); soon(o, "riorganizzare"); one(o, "riorganizzare"); }
  /* in ritardo: la tappa verso cui vanno non è mai fatta, le altre non si perdono */
  const R = E.replan(plan, D, now); soon(R, "il ritardo"); ok(S.every((s) => !!find(R, s.id).done === (s.end <= now)) && size(R) === size(plan) && R.frames[D].end === plan.frames[D].end, `${T}: in ritardo, fatta una tappa non ancora finita`);
  if (S.length) { const go = pick(S), eta = now + ri(3, 60), Z = E.replan(plan, D, now, go.id, eta), z = find(Z, go.id), i = S.indexOf(go); ok(!z.done && size(Z) === size(plan) && S.every((s, k) => (k < i && s.end <= now) === !!find(Z, s.id).done), `${T}: verso ${go.id}, segnata fatta una tappa dove non sono arrivati`); if (z.t0 != null) { const q = E.dayPlan(Z, D).stops[0]; ok(q.id === go.id && q.start === Math.ceil(eta / 5) * 5, `${T}: l'arrivo vero non conta (${q.id} ${q.start})`); } ok(z.pin == null || z.t0 == null || z.t0 > z.pin, `${T}: orario bloccato anticipato`); soon(Z, "il ritardo con la meta"); }
  soon(E.stay(F, D, now), "restare in hotel"); { const v = E.leave(F, D, now); soon(v, "andare via"); if (cur) ok(!!find(v, cur.id).done === now - cur.start >= (cur.end - cur.start) / 2, `${T}: andare via segna fatta una tappa appena cominciata, o il contrario`); }
  const q = E.nowAt(plan, D, now); if (q.cur && q.cur.leg.min && now < q.cur.start + 20) ok(q.to === q.cur, `${T}: il bottone salta la tappa del titolo`); else if (q.nx && q.nx.leg.min) ok(q.to === q.nx, `${T}: il bottone non porta alla prossima`); if (q.to) { const i = S.findIndex((s) => s.id === q.to.id); ok(q.from === (i ? S[i - 1].id : "hotel"), `${T}: partenza sbagliata per il bottone`); }
  /* finito tutto resta la strada per l'albergo, e i soldi spesi restano contati */
  const W = E.replan(plan, D, 1700), w = E.dayPlan(W, D); ok(!w.stops.length && w.back && w.home === W.frames[D].start + w.back.min && (!S.length || !!E.nowAt(W, D, 1700).back === w.back.min > 0), `${T}: a fine giornata manca il rientro`);
  const a = E.costs(plan), b = E.costs(W); ok(Math.abs(a.treat - b.treat) < 1e-6 && Math.abs(a.shared - b.shared) < 1e-6 && Math.abs(b.host - b.treat - b.guest) < 1e-6, `${T}: segnate fatte, i soldi cambiano (${a.treat}/${b.treat}, ${a.shared}/${b.shared})`); ok(S.every((s) => E.costOf(s.item).treat === !!E.P[s.id].meal), `${T}: un pasto non risulta offerto`);
}
/* L16, L36, L37 su casi scritti a mano */
{
  const all = [0, 1, 2, 3].map(() => [[480, 1600]]), mk = (id, n, x, o) => ({ id, n, cat: "vista", dur: 60, romance: 3, secret: 3, open: all, x, y: 5, ...o }), W = { places: [mk("hotel", 0, 5, { hidden: true, cat: "base" }), mk("a", 1, 5.2), mk("b", 2, 9), mk("c", 3, 8.8), mk("bar", 4, 5.1, { meal: ["pranzo", "merenda", "cena", "dopocena"], cat: "mangiare" }), mk("caffe", 5, 5.1, { meal: ["colazione", "merenda"], cat: "mangiare" })] };
  const m = (f) => W.places.map((p) => W.places.map((q) => (p === q ? 0 : Math.round(f(Math.abs(p.x - q.x)))))), pt = m((d) => 8 + d * 4); W.travel = { walk: m((d) => 2 + d * 13), taxi: m((d) => 5 + d * 2), taxi_huf: m((d) => 1300 + d * 500), transit: [0, 1, 2, 3].map(() => [pt, pt, pt, pt]) }; const E = create(W), P = (l, f) => { const p = base(); p.days[1] = l; Object.assign(p.frames[1], f); return p; };
  ok(["pranzo", "merenda", "cena", "dopocena"].join() === [790, 990, 1200, 1400].map((t) => E.roleAt("bar", t)).join() && E.roleAt("caffe", 1230) === "merenda", "il ruolo del pasto non segue l'ora");
  const p = P([{ id: "b", pin: 600 }, { id: "c", via: "taxi", vf: "a" }]), q = P([{ id: "b", pin: 600 }, { id: "c", via: "taxi", vf: "b" }]), g = (x) => E.dayPlan(x, 1).stops.find((s) => s.id === "c").leg.mode; ok(g(p) === "walk" && g(q) === "taxi", "il mezzo scelto vale anche partendo da un altro posto");
  const o = E.dayPlan(P([{ id: "c" }, { id: "a", pin: 1200 }], { from: "b", start: 900 }), 1).stops[0]; ok(o.id === "c" && o.start <= 915, `partiti da un altro posto, la prima tappa aspetta fino alle ${o.start}`); const h = E.dayPlan(P([{ id: "c" }, { id: "a", pin: 1200 }], { start: 900 }), 1); ok(h.leave > 1000, "dall'albergo si esce più tardi invece di aspettare fuori");
}
/* link rotti o manomessi non devono far cadere l'app */
{
  const E = create(world(12));
  for (const s of ["", "2", "1Za", "2Zzz-zzY%%Ya", "2Z01-01-01Y02", "2Z01PYYZx-yYZYYY", "2Z01YYYZzzzzzzZ", "2Z" + "01-".repeat(500)]) {
    let r; try { r = E.decode(s, base()); } catch (e) { ok(false, `link rotto ${JSON.stringify(s).slice(0, 30)}: ${e.message}`); continue; }
    if (r) { ok(r.days.length === 4 && r.hearts.length === 2, "link rotto: forma sbagliata"); invariants(E, r, "rotto"); } else ok(true, "");
  }
}
console.log(`${checks} controlli, ${bad} difetti, ${Date.now() - t0} ms, giornata piu' piena ${fullest}, calcolo 4 giorni max ${slowDay} ms, riorganizzazione max ${slowest} ms`);
process.exit(bad ? 1 : 0);
