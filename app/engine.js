/* Motore del piano: orari, spostamenti, costi. Nessuna dipendenza, gira nel browser e in Node (test).
   Tutti gli orari sono minuti dalla mezzanotte del giorno; dopo mezzanotte si continua (25:00 = 1500). */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ROLE = {
    colazione: { best: [540, 690], dur: 50 },
    pranzo: { best: [735, 870], dur: 70 },
    merenda: { best: [870, 1080], dur: 45 },
    cena: { best: [1140, 1260], dur: 100 },
    dopocena: { best: [1290, 1440], dur: 75 },
  };
  /* a un'ora qualsiasi, il pasto a cui assomiglia di più */
  const NEAR = { colazione: ["colazione", "merenda", "pranzo"], pranzo: ["pranzo", "cena", "merenda"], merenda: ["merenda", "cena", "pranzo", "dopocena"], cena: ["cena", "dopocena", "merenda"], dopocena: ["dopocena", "cena", "merenda"] };
  const DROP = { booked: 9000, pinned: 6000, normal: 1500 };
  const STEP = 5;
  const up = (t) => Math.ceil(t / STEP) * STEP;
  const slotOf = (t) => (t < 1140 ? 0 : t < 1350 ? 1 : t < 1450 ? 2 : 3);

  function create(data) {
    const P = {};
    data.places.forEach((p, i) => { P[p.id] = Object.assign({ ix: i }, p); });
    const T = data.travel, at = (id) => P[id].at || id, clone = (x) => JSON.parse(JSON.stringify(x));
    /* il mezzo scelto vale per il tratto su cui è stato scelto (vf: da dove), non se poi si arriva da un'altra parte */
    const viaOf = (it, from) => (it.via && (!it.vf || it.vf === from) ? it.via : null);
    /* ora fissa: quella vera se ci sono già o ci stanno andando (t0), altrimenti quella bloccata */
    const fixed = (it) => (it.t0 != null ? it.t0 : it.pin != null ? it.pin : null);

    /* --- spostamenti --- */
    function options(a, b, day, t) {
      const i = P[a].ix, j = P[b].ix;
      if (i === j) return { same: true, i, j };
      const s = slotOf(t);
      let pt = T.transit[day][s][i][j];
      if (pt == null) pt = T.transit[day][0][i][j];
      return { i, j, walk: T.walk[i][j], pt, taxi: T.taxi[i][j], huf: T.taxi_huf[i][j] };
    }
    function leg(a, b, day, t, via, prefs) {
      const o = options(a, b, day, t);
      if (o.same) return { min: 0, mode: "same" };
      const cap = prefs.maxWalk || 18;
      if (via === "walk") return { min: o.walk, mode: "walk" };
      if (via === "taxi") return { min: o.taxi, mode: "taxi", huf: o.huf };
      if (via === "pt" && o.pt != null) return { min: o.pt, mode: "pt" };
      if (prefs.taxi === "sempre" && o.walk > cap) return { min: o.taxi, mode: "taxi", huf: o.huf };
      if (o.walk <= cap || o.pt == null || o.walk <= o.pt + 3) {
        if (o.walk > 45 && o.pt == null) return { min: o.taxi, mode: "taxi", huf: o.huf };
        return { min: o.walk, mode: "walk" };
      }
      if (prefs.taxi === "notte" && t >= 1380) return { min: o.taxi, mode: "taxi", huf: o.huf };
      return { min: o.pt, mode: "pt" };
    }

    /* --- regole di un'attivita' --- */
    const durOf = (it, tight) => {
      const p = P[it.id];
      if (it.dur) return it.dur;
      const d = it.as && p.durs && p.durs[it.as] ? p.durs[it.as] : it.as && p.meal ? ROLE[it.as].dur : p.dur;
      return !tight ? d : tight === true ? Math.min(d, p.min || d) : tight.get(it.id) || d;
    };
    const bestOf = (it) => {
      const p = P[it.id];
      if (it.as && ROLE[it.as]) return ROLE[it.as].best;
      return p.best || null;
    };
    const openOn = (id, day) => {
      const p = P[id];
      return !!(p.starts ? p.starts[day] && p.starts[day].length : p.open[day] && p.open[day].length);
    };
    /* possibili inizi, dal primo utile; piu' di uno quando conviene aspettare il momento migliore */
    function starts(it, day, arrive, tight) {
      const p = P[it.id], d = durOf(it, tight), out = [];
      if (it.t0 != null) return [it.t0];
      if (it.pin != null) return arrive <= it.pin + 2 ? [it.pin] : [];
      if (p.starts) {
        const s = (p.starts[day] || []).filter((x) => x >= arrive);
        return s.slice(0, 3);
      }
      const best = bestOf(it);
      for (const w of p.open[day] || []) {
        const lastStart = Math.min(w[1] - Math.min(d, p.min || d), p.last ? w[1] - p.last : 1e9);
        const s = up(Math.max(arrive, w[0]));
        if (s > lastStart) continue;
        out.push(s);
        if (best && best[0] > s && best[0] <= lastStart) out.push(up(best[0]));
      }
      return out.slice(0, 4);
    }
    /* quando l'orario di chiusura arriva prima, la visita si accorcia (mai sotto il minimo) */
    function endOf(it, day, start, tight) {
      const p = P[it.id], d = durOf(it, tight);
      if (p.starts || it.pin != null) return start + d;
      for (const w of p.open[day] || []) if (start >= w[0] && start < w[1]) return Math.min(start + d, w[1]);
      return start + d;
    }
    function timePenalty(it, start) {
      const b = bestOf(it);
      if (!b || fixed(it) != null) return 0;
      const off = start < b[0] ? b[0] - start : start > b[1] ? start - b[1] : 0;
      return Math.min(off * (it.as ? 1.1 : 0.55), it.as ? 400 : 110);
    }

    /* --- una giornata: ordine e orari migliori ---
       Programmazione dinamica su (attivita' gia' fatte, ultima): prova tutti gli ordini possibili. */
    function scheduleDay(day, items, frame, prefs, tight) {
      /* la mattina si aspetta in hotel e non costa niente; se la giornata riparte da un altro posto si aspetterebbe fuori */
      const n = items.length, hotel = at(frame.from) === frame.to, now = items.findIndex((x) => x.t0 != null);
      const base = { day, stops: [], dropped: [], cost: 0, travel: 0, start: frame.start, frame };
      if (!n) return finish(base, frame, prefs);
      if (n > 13) return { ...base, dropped: items.map((x) => x.id), cost: 1e6, full: true };
      const full = 1 << n, K = 3;
      const lab = new Array(full * n);
      const push = (mask, last, l) => {
        const k = mask * n + last, arr = lab[k] || (lab[k] = []);
        for (const x of arr) if (x.t <= l.t && x.c <= l.c) return;
        for (let i = arr.length - 1; i >= 0; i--) if (l.t <= arr[i].t && l.c <= arr[i].c) arr.splice(i, 1);
        arr.push(l);
        if (arr.length > K) { arr.sort((a, b) => a.c - b.c); arr.length = K; }
      };
      const go = (from, prev, mask, last) => {
        for (let j = 0; j < n; j++) {
          if (mask & (1 << j) || (now >= 0 && last < 0 && j !== now)) continue;
          const it = items[j];
          const g = leg(from, at(it.id), day, prev.t, viaOf(it, from), prefs);
          const arrive = prev.t + g.min;
          for (const s of starts(it, day, arrive, tight)) {
            const e = endOf(it, day, s, tight);
            if (frame.hard && e > frame.end && j !== now) continue;
            const wait = Math.max(0, s - arrive);
            const c = prev.c + g.min * (g.mode === "walk" ? 0.8 : 1) + (g.mode === "taxi" ? (g.huf / 366) * 1.5 : 0) +
              (last < 0 && hotel ? Math.min(wait, 240) * 0.02 : wait * 0.22 + (wait > 45 ? (wait - 45) * 0.25 : 0)) + timePenalty(it, s);
            push(mask | (1 << j), j, { t: e, c, s, g, j, prev });
          }
        }
      };
      go(frame.from, { t: frame.start, c: 0 }, 0, -1);
      for (let m = 1; m < full; m++)
        for (let l = 0; l < n; l++) {
          const arr = lab[m * n + l];
          if (arr) for (const x of arr) go(at(items[l].id), x, m, l);
        }
      let best = null;
      for (let m = 0; m < full; m++) {
        let miss = 0;
        for (let j = 0; j < n; j++) if (!(m & (1 << j))) miss += items[j].booked ? DROP.booked : items[j].pin != null ? DROP.pinned : DROP.normal;
        if (m === 0) { if (!best || miss < best.v) best = { v: miss, x: null, m }; continue; }
        for (let l = 0; l < n; l++) {
          const arr = lab[m * n + l];
          if (!arr) continue;
          for (const x of arr) {
            const g = leg(at(items[l].id), frame.to, day, x.t, null, prefs);
            const home = x.t + g.min;
            if (frame.hard && home > frame.end && !(l === now && m === 1 << l)) continue;
            const late = frame.hard ? 0 : Math.max(0, home - frame.end) * 0.8;
            const v = x.c + g.min + late + miss;
            if (!best || v < best.v) best = { v, x, m };
          }
        }
      }
      const seq = [];
      for (let x = best.x; x && x.j != null; x = x.prev) seq.unshift(x);
      let prevEnd = frame.start;
      base.stops = seq.map((x) => {
        const it = items[x.j];
        const s = { id: it.id, item: it, start: x.s, end: x.t, leg: x.g, wait: x.s - prevEnd - x.g.min };
        prevEnd = x.t;
        return s;
      });
      base.dropped = items.filter((_, j) => !(best.m & (1 << j))).map((x) => x.id);
      base.cost = best.v;
      if (base.dropped.length && !tight) {
        const t2 = scheduleDay(day, items, frame, prefs, true);
        if (t2.dropped.length < base.dropped.length) return { ...t2, tight: true };
      }
      return finish(base, frame, prefs);
    }

    /* mattina: invece di aspettare fuori si esce piu' tardi; poi il rientro e i totali */
    function finish(r, frame, prefs) {
      const S = r.stops;
      if (S.length) {
        let k = S.findIndex((s, i) => i > 0 && s.wait > 0);
        if (k < 0) k = S.length;
        let shift = k < S.length && at(frame.from) === frame.to ? S[k].wait : 0;
        for (let i = 0; i < k && shift > 0; i++) shift = Math.min(shift, slack(S[i], r.day));
        shift = Math.floor(Math.max(0, shift) / STEP) * STEP;
        if (shift > 0) {
          for (let i = 0; i < k; i++) { S[i].start += shift; S[i].end += shift; }
          S[k].wait -= shift;
        }
        S[0].wait = 0;
        /* le pause in hotel assorbono il tempo libero che hanno intorno, fino a 4 ore */
        for (let i = 0; i < S.length; i++) {
          const s = S[i], p = P[s.id];
          if (p.cat !== "noi" || s.item.pin != null) continue;
          const cap = 240;
          const five = (x) => Math.floor(Math.max(0, x) / STEP) * STEP;
          if (i > 0 && s.wait > 0) { const g = five(Math.min(s.wait, cap - (s.end - s.start))); s.start -= g; s.wait -= g; }
          const nx = S[i + 1];
          if (nx && nx.wait > 0) { const g = five(Math.min(nx.wait, cap - (s.end - s.start))); s.end += g; nx.wait -= g; }
        }
        r.leave = S[0].start - S[0].leg.min;
        const l = S[S.length - 1];
        r.back = leg(at(l.id), frame.to, r.day, l.end, null, prefs);
        r.home = l.end + r.back.min;
        r.travel = S.reduce((a, s) => a + s.leg.min, 0) + r.back.min;
        r.free = S.reduce((a, s) => a + Math.max(0, s.wait), 0);
      } else {
        /* niente più da fare: resta la strada per tornare */
        r.back = leg(frame.from, frame.to, r.day, frame.start, null, prefs);
        r.leave = frame.start; r.home = frame.start + r.back.min; r.travel = r.back.min; r.free = 0;
      }
      return r;
    }
    function slack(s, day) {
      const it = s.item, p = P[it.id];
      if (fixed(it) != null || p.starts) return 0;
      const b = bestOf(it);
      let m = 0;
      for (const w of p.open[day] || []) if (s.start >= w[0] && s.start < w[1]) m = w[1] - s.end;
      if (p.last) for (const w of p.open[day] || []) if (s.start >= w[0] && s.start < w[1]) m = Math.min(m, w[1] - p.last - s.start);
      if (b) m = Math.min(m, Math.max(0, b[1] - s.start));
      return Math.max(0, m);
    }

    /* --- piano intero --- */
    const cache = new Map();
    const keyOf = (day, items, frame, prefs) => day + "|" + frame.from + frame.start + "-" + frame.to + frame.end + (frame.hard ? "!" : "") + "|" +
      (prefs.maxWalk || 18) + (prefs.taxi || "") + "|" +
      items.map((x) => [x.id, x.pin, x.dur, x.as, x.via, x.vf, x.t0, x.booked ? 1 : 0].join(",")).sort().join(";");
    function dayRaw(plan, day, items) {
      const its = (items || plan.days[day]).filter((x) => !x.done);
      const k = keyOf(day, its, plan.frames[day], plan.prefs);
      let r = cache.get(k);
      if (!r) {
        r = scheduleDay(day, its, plan.frames[day], plan.prefs);
        if (cache.size > 4000) cache.clear();
        cache.set(k, r);
      }
      return r;
    }
    /* la tabella di prima ricorda gli orari, non le etichette: a chi guarda la giornata si ridanno le tappe di adesso (sorpresa, prenotata...) */
    function dayPlan(plan, day, items) {
      const raw = dayRaw(plan, day, items), r = raw.tight ? eased(plan, day, raw) : raw, now = new Map((items || plan.days[day]).map((x) => [x.id, x]));
      return { ...r, stops: r.stops.map((s) => ({ ...s, item: now.get(s.id) || s.item })) };
    }
    /* giornata troppo piena: scheduleDay accorcia tutto insieme; qui si ridà il tempo a una tappa per volta, prima alle pause e a quelle più romantiche, finché ci sta */
    const easy = new Map();
    function eased(plan, day, r) {
      const its = r.stops.map((s) => s.item), f = plan.frames[day], k = r.dropped.join() + "|" + keyOf(day, its, f, plan.prefs); let o = easy.get(k); if (o) return o;
      const len = new Map(its.map((x) => [x.id, [durOf(x, true), durOf(x)]]).filter(([, q]) => q[0] < q[1])), now = new Map([...len].map(([id, q]) => [id, q[0]])), rank = (id) => (P[id].cat === "noi" ? 99 : 0) + P[id].romance * 2 + P[id].secret; let best = null, left = 16; /* un numero fisso di tentativi, non un tempo: i due telefoni devono arrivare agli stessi orari */
      const attempt = (id, d) => { if (left-- < 1) return false; const m = new Map(now); if (d >= len.get(id)[1]) m.delete(id); else m.set(id, d); const q = scheduleDay(day, its, f, plan.prefs, m); if (q.dropped.length) return false; best = q; if (m.has(id)) now.set(id, d); else now.delete(id); return true; };
      for (const id of [...len.keys()].sort((a, b) => rank(b) - rank(a))) { let [a, b] = len.get(id); if (attempt(id, b)) continue; while (b - a > 10) { const m = Math.round((a + b) / 2 / STEP) * STEP; if (m <= a || m >= b) break; if (attempt(id, m)) a = m; else b = m; } }
      o = best ? { ...best, dropped: r.dropped, tight: now.size > 0 } : r; if (easy.size > 400) easy.clear(); easy.set(k, o); return o;
    }
    /* le pause sono quattro uguali e le mattine tre: se ne propone una sola alla volta */
    const first = (p, inPlan) => !p.twin || !data.places.some((q) => q.twin === p.twin && !inPlan.has(q.id) && q.id < p.id);
    const total = (plan) => plan.days.reduce((a, _, d) => a + dayRaw(plan, d).cost, 0);

    /* ruolo di un pasto libero in quella giornata */
    function roleFor(plan, day, id) {
      const m = P[id].meal;
      if (!m) return undefined;
      const used = plan.days[day].map((x) => x.as), l = m.filter((r) => !gone(plan, day, r));
      return l.find((r) => !used.includes(r) && fits(id, day, r)) || l.find((r) => fits(id, day, r)) || l[0] || m[m.length - 1];
    }
    /* durante il viaggio (plan.today e plan.now): il momento di quel pasto è già passato */
    const gone = (plan, day, role) => plan.today === day && ROLE[role].best[1] + 45 < plan.now;
    function roleAt(id, t) {
      const m = P[id].meal, r = t < 690 ? "colazione" : t < 930 ? "pranzo" : t < 1080 ? "merenda" : t < 1290 ? "cena" : "dopocena";
      return NEAR[r].find((x) => m.includes(x)) || m[0];
    }
    function fits(id, day, role) {
      const p = P[id], b = ROLE[role].best;
      if (p.starts) return openOn(id, day);
      return (p.open[day] || []).some((w) => Math.min(w[1], b[1] + 45) - Math.max(w[0], b[0] - 15) >= 40);
    }
    const mk = (plan, day, id) => { const as = roleFor(plan, day, id); return as ? { id, as } : { id }; };

    /* dove conviene inserire un'attivita': confronta i giorni in cui e' aperta */
    function placeBest(plan, id, only) {
      let best = null;
      for (let d = plan.today || 0; d < 4; d++) {
        if (only != null && d !== only) continue;
        if (!openOn(id, d)) continue;
        const it = mk(plan, d, id);
        const clash = it.as && it.as !== "merenda" && plan.days[d].some((x) => x.as === it.as);
        const before = dayRaw(plan, d), after = dayRaw(plan, d, plan.days[d].concat([it]));
        const s = after.stops.find((x) => x.id === id);
        const ok = !!s && after.dropped.length <= before.dropped.length;
        const v = after.cost - before.cost + (clash ? 500 : 0) + plan.days[d].length * 6;
        if (!best || (ok && !best.ok) || (ok === best.ok && v < best.v)) best = { day: d, item: it, ok, clash, v, start: s && s.start, extra: after.travel - before.travel };
      }
      return best;
    }
    function suggest(plan, day, o) {
      o = o || {};
      const inPlan = new Set(plan.days.flat().map((x) => x.id));
      const out = [];
      for (const p of data.places) {
        if (p.hidden || inPlan.has(p.id) || !first(p, inPlan) || !openOn(p.id, day) || (o.filter && !o.filter(p))) continue;
        const b = placeBest(plan, p.id, day);
        if (!b || !b.ok || (b.clash && !o.clash)) continue;
        const love = (plan.hearts || []).filter((h) => h.includes(p.id)).length;
        const v = love * 45 + p.romance * 8 + p.secret * 6 - b.v * 0.5 - (costOf({ id: p.id, as: b.item.as }).two || 0) * 0.25;
        out.push({ id: p.id, start: b.start, extra: b.extra, item: b.item, v });
      }
      return out.sort((a, b) => b.v - a.v).slice(0, o.limit || 6);
    }
    /* alternative allo stesso posto nella giornata, con la differenza di prezzo e di strada */
    function swaps(plan, day, id, o) {
      o = o || {};
      const cur = plan.days[day].find((x) => x.id === id), p0 = P[id], left = without(plan, id), rest = left.days[day];
      const inPlan = new Set(plan.days.flat().map((x) => x.id));
      const now = dayRaw(plan, day), out = [];
      for (const p of data.places) {
        if (p.hidden || inPlan.has(p.id) || (p.twin && p.twin === p0.twin) || !first(p, inPlan) || !openOn(p.id, day)) continue;
        if (cur.as ? !(p.meal && p.meal.includes(cur.as) && fits(p.id, day, cur.as)) : p.meal || p.cat !== p0.cat) continue;
        const it = cur.as ? { id: p.id, as: cur.as } : { id: p.id };
        const r = dayRaw(left, day, rest.concat([it]));
        const s = r.stops.find((x) => x.id === p.id);
        if (!s || r.dropped.length > now.dropped.length) continue;
        out.push({ id: p.id, item: it, start: s.start, euro: (costOf(it).two || 0) - (costOf(cur).two || 0), travel: r.travel - now.travel, v: r.cost });
      }
      return out.sort((a, b) => (o.cheap ? a.euro - b.euro : a.v - b.v)).slice(0, o.limit || 8);
    }
    /* riorganizza tutto: sposta le attivita' libere tra i giorni finche' migliora */
    function optimize(plan, budgetMs) {
      const t0 = Date.now(), lim = budgetMs || 1500;
      const pl = { ...plan, days: plan.days.map((d) => d.slice()) };
      const free = (x) => fixed(x) == null && !x.booked && !x.done && !x.stay, d0 = plan.today || 0, suits = (id, d, r) => fits(id, d, r) && !gone(plan, d, r);
      let moved = 0, better = true;
      const val = (d) => dayRaw(pl, d).cost + dayRaw(pl, d).stops.length ** 2 * 1.2;
      while (better && Date.now() - t0 < lim) {
        better = false;
        for (let a = d0; a < 4; a++)
          for (const it of pl.days[a].filter(free)) {
            let best = null;
            for (let b = d0; b < 4; b++) {
              if (b === a || !openOn(it.id, b) || (it.as && (pl.days[b].some((x) => x.as === it.as) || !suits(it.id, b, it.as)))) continue;
              const old = val(a) + val(b);
              const da = pl.days[a], db = pl.days[b];
              pl.days[a] = da.filter((x) => x !== it);
              pl.days[b] = db.concat([it]);
              const gain = old - val(a) - val(b);
              pl.days[a] = da; pl.days[b] = db;
              if (gain > 4 && (!best || gain > best.gain)) best = { b, gain };
            }
            /* scambio tra pasti dello stesso tipo */
            if (it.as) for (let b = d0; b < 4; b++) {
              if (b === a) continue;
              const ot = pl.days[b].find((x) => x.as === it.as && free(x));
              if (!ot || !openOn(it.id, b) || !openOn(ot.id, a) || !suits(it.id, b, it.as) || !suits(ot.id, a, it.as)) continue;
              const old = val(a) + val(b), da = pl.days[a], db = pl.days[b];
              pl.days[a] = da.map((x) => (x === it ? ot : x)); pl.days[b] = db.map((x) => (x === ot ? it : x));
              const gain = old - val(a) - val(b);
              pl.days[a] = da; pl.days[b] = db;
              if (gain > 4 && (!best || gain > best.gain)) best = { b, gain, ot };
            }
            if (best) {
              if (best.ot) {
                pl.days[a] = pl.days[a].map((x) => (x === it ? best.ot : x));
                pl.days[best.b] = pl.days[best.b].map((x) => (x === best.ot ? it : x));
              } else {
                pl.days[a] = pl.days[a].filter((x) => x !== it);
                pl.days[best.b] = pl.days[best.b].concat([it]);
              }
              moved++; better = true;
              break;
            }
            if (Date.now() - t0 > lim) break;
          }
      }
      return { plan: pl, moved };
    }

    /* --- spostare le tappe: ognuna sta in un giorno solo --- */
    /* toglie una tappa; se era quella in corso il resto riparte da adesso, e da lì se c'erano già arrivati */
    function without(plan, id) {
      const d = plan.days.findIndex((l) => l.some((q) => q.id === id)); if (d < 0) return plan;
      const x = plan.days[d].find((q) => q.id === id), f = plan.frames[d], p = { ...plan, days: plan.days.map((l) => l.filter((q) => q !== x)) };
      if (x.t0 != null && !x.done && plan.today === d) p.frames = plan.frames.map((q) => (q === f ? { ...f, start: Math.max(f.start, up(plan.now)), from: plan.now >= x.t0 ? at(id) : f.from } : q));
      return p;
    }
    /* mette una tappa in un giorno: esce da dov'era, e prende il posto di un'altra se serve */
    function put(plan, day, it, out) {
      let p = without(plan, it.id); if (out) p = without(p, out);
      return { ...p, days: p.days.map((l, i) => (i === day ? l.concat([it]) : l)) };
    }

    /* --- durante il viaggio: si programma solo da adesso in poi --- */
    const doneOf = (plan, day) => plan.days[day].filter((x) => x.done).sort((a, b) => (a.t0 || 0) - (b.t0 || 0));
    /* fissa ciò che è alle spalle: le tappe finite restano fatte alle loro ore, quella in corso (o verso cui stanno andando) tiene la sua, il resto parte da adesso */
    function frozen(plan, day, now) {
      const p = { ...clone(plan), today: day, now }, f = p.frames[day]; let from = f.from, start = Math.max(f.start, up(now));
      for (const s of dayPlan(p, day).stops) {
        const x = p.days[day].find((q) => q.id === s.id);
        if (s.end <= now) { x.done = true; x.t0 = s.start; x.t1 = s.end; from = at(s.id); continue; }
        if (s.start - s.leg.min <= now) { x.t0 = s.start; start = s.start - s.leg.min; }
        break;
      }
      if (start !== f.start && f.s0 == null) f.s0 = f.start;
      f.start = start; f.from = from; return p;
    }
    /* «siamo in ritardo». next: la tappa verso cui vanno, di base la prima che il piano non dà per finita; eta: l'arrivo vero, se si sa.
       È fatto solo quello che viene prima; la prossima non si perde e prende l'ora in cui ci arrivano */
    function replan(plan, day, now, next, eta) {
      const p = clone(plan), f = p.frames[day], S = doneOf(plan, day).map((x) => ({ id: x.id, start: x.t0 || 0, end: x.t1 || 0, old: true })).concat(dayPlan(plan, day).stops), it = (id) => p.days[day].find((q) => q.id === id);
      let i = next ? S.findIndex((s) => s.id === next) : -1, from = null, last = null, back = false; if (i < 0) i = S.findIndex((s) => !s.old && s.end > now); if (i < 0) i = S.length;
      S.forEach((s, k) => {
        const x = it(s.id);
        if (k < i && (s.old || s.end <= now)) { last = at(s.id); if (!s.old) { x.done = true; x.t0 = s.start; x.t1 = Math.min(s.end, now); from = last; } }
        else { if (s.old) back = true; delete x.done; delete x.t0; delete x.t1; }
      });
      if (f.s0 == null) f.s0 = f.start;
      f.start = up(now); f.from = from || (back ? last || f.from0 || f.to : f.from);
      const s = S[i], y = s && it(s.id);
      if (y && !P[y.id].starts) {
        const a = up(eta != null ? Math.max(now, eta) : now + leg(f.from, at(y.id), day, now, viaOf(y, f.from), p.prefs).min);
        /* vale anche prima dell'ora prevista, se per andarci saltano una tappa; un orario bloccato non si anticipa */
        if (y.pin != null ? a > y.pin : (s.old || a > s.start || S.some((q, k) => k < i && !q.old && q.end > now)) && starts(y, day, a)[0] === a) y.t0 = a;
      }
      return p;
    }
    /* un'ora in più in hotel: si allunga la pausa in corso; se sono in hotel senza pausa si esce un'ora dopo; now manca quando si guarda un altro giorno */
    function stay(plan, day, now) {
      const p = clone(plan), f = p.frames[day], S = dayPlan(p, day).stops, live = now != null, noi = (s) => P[s.id].cat === "noi", it = (s) => p.days[day].find((q) => q.id === s.id), run = live && S[0] && it(S[0]).t0 != null ? S[0] : null;
      const s = run && noi(run) ? run : live && !run && at(f.from) === f.to ? null : S.find(noi);
      if (s) it(s).dur = Math.min(480, s.end - s.start + 60);
      else if (!live) f.start = Math.max(f.start, Math.min(f.end - 60, f.start + 60));
      else { if (run) delete it(run).t0; if (f.s0 == null) f.s0 = f.start; f.start = Math.min(Math.max(run ? 0 : f.start, up(now)) + 60, Math.max(f.end, up(now))); f.from = f.to; }
      return p;
    }
    /* si va via adesso dalla tappa in corso: se ne è passata almeno metà è fatta, altrimenti si riprova più tardi */
    function leave(plan, day, now) {
      const p = clone(plan), f = p.frames[day], s = dayPlan(p, day).stops[0], x = s && p.days[day].find((q) => q.id === s.id); if (!x || x.t0 == null || s.end <= now) return p;
      if (x.t0 <= now) f.from = at(x.id); if (now - x.t0 >= (s.end - x.t0) / 2) { x.done = true; x.t1 = now; } else delete x.t0;
      f.start = up(now); return p;
    }
    /* che cosa dire adesso: tappa in corso, prossima, dove porta il bottone (finché possono essere ancora per strada, alla tappa del titolo) e da dove */
    function nowAt(plan, day, t) {
      const r = dayPlan(plan, day), S = r.stops, f = plan.frames[day], cur = S.find((s) => t >= s.start && t < s.end) || null, nx = S.find((s) => s.start > t) || null, from = (s) => { const k = S.indexOf(s); return k > 0 ? at(S[k - 1].id) : f.from; };
      const to = cur && cur.leg.min && t < cur.start + 20 ? cur : nx && nx.leg.min ? nx : null, last = S.length ? at(S[S.length - 1].id) : f.from;
      return { cur, nx, to, from: to ? from(to) : null, out: nx && !nx.leg.min ? S.find((s) => s.start > t && s.leg.min) || null : nx, last,
        back: !nx && (S.length || plan.days[day].some((x) => x.done)) && !(cur && at(cur.id) === f.to) && r.back && r.back.min ? { leg: r.back, start: r.home, to: f.to } : null };
    }

    /* --- soldi: quello che si mangia e si beve lo offre chi invita, esperienze e taxi a metà --- */
    function costOf(it) {
      const p = P[it.id];
      let two = p.two;
      if (two && typeof two === "object") two = it.as && two[it.as] != null ? two[it.as] : Object.values(two)[0];
      two = two || 0;
      return { two, treat: !!p.meal || p.cat === "mangiare" || p.cat === "bere", each: two / 2 };
    }
    function costs(plan) {
      const c = { treat: 0, shared: 0, taxi: 0 }, share = (q) => { q.guest = (q.shared + q.taxi) / 2; q.host = q.treat + q.guest; return q; };
      c.days = plan.days.map((_, d) => {
        const r = dayPlan(plan, d), q = { treat: 0, shared: 0, taxi: 0 }, pay = (it, g) => { if (it) { const x = costOf(it); q[x.treat ? "treat" : "shared"] += x.two; } if (g && g.huf) q.taxi += g.huf / 366; };
        /* quello che è già stato fatto è già speso */
        let from = plan.frames[d].from0 || plan.frames[d].to;
        for (const x of doneOf(plan, d)) { pay(x, leg(from, at(x.id), d, x.t0 || 0, viaOf(x, from), plan.prefs)); from = at(x.id); }
        r.stops.forEach((s) => pay(s.item, s.leg)); pay(null, r.back);
        for (const k in q) c[k] += q[k];
        return share(q);
      });
      return share(c);
    }

    /* --- piano in un link: solo lettere, numeri e trattini, così nessuna chat lo spezza --- */
    const R = { colazione: "c", pranzo: "p", merenda: "m", cena: "s", dopocena: "n" };
    const RI = Object.fromEntries(Object.entries(R).map(([a, b]) => [b, a]));
    const byN = Object.fromEntries(data.places.map((p) => [p.n, p.id]));
    const c2 = (v) => Math.max(0, Math.min(1295, Math.round(v))).toString(36).padStart(2, "0"), t2 = (v) => c2(v / 5), n2 = (id) => c2(P[id].n), un = (c) => parseInt(c, 36);
    const VIA = { walk: "W", pt: "M", taxi: "T" }, TAXI = { "": "o", notte: "n", sempre: "s" }, flip = (o, v) => Object.keys(o).find((k) => o[k] === v);
    function encode(plan) {
      const it = (x) => n2(x.id) + (x.as ? R[x.as] : "") + (x.pin != null ? "P" + t2(x.pin) : "") + (x.dur ? "D" + t2(x.dur) : "") + (x.via ? VIA[x.via] : "") + (x.booked ? "B" : "") + (x.done ? "X" + t2(x.t0 || 0) + t2(x.t1 || 0) : "") + (x.stay ? "F" : "");
      const pr = plan.prefs || {};
      return ["2", plan.days.map((d) => d.map(it).join("-")).join("Y"), plan.frames.map((f) => n2(f.from) + t2(f.start) + t2(f.end)).join("") + Math.round((pr.maxWalk || 20) / 5).toString(36) + (TAXI[pr.taxi || ""] || "o"),
        (plan.hearts || [[], []]).map((l) => l.filter((id) => P[id]).map(n2).join("")).join("Y")].join("Z");
    }
    function decode(str, base) {
      const [v, days, frames, hearts] = String(str).split("Z");
      if (v !== "2" || !days) return null;
      const out = JSON.parse(JSON.stringify(base)), seen = new Set();
      out.days = days.split("Y").slice(0, 4).map((d) => d.split("-").filter(Boolean).map((s) => {
        const m = /^([0-9a-z]{2})([cpmsn]?)(?:P([0-9a-z]{2}))?(?:D([0-9a-z]{2}))?([WMT]?)(B?)(?:X([0-9a-z]{2})([0-9a-z]{2}))?(F?)$/.exec(s), id = m && byN[un(m[1])];
        if (!id || seen.has(id)) return null;
        seen.add(id);
        const x = { id };
        if (m[2]) x.as = RI[m[2]];
        if (m[3]) x.pin = un(m[3]) * 5;
        if (m[4]) x.dur = un(m[4]) * 5;
        if (m[5]) x.via = flip(VIA, m[5]);
        if (m[6]) x.booked = true;
        if (m[7]) { x.done = true; x.t0 = un(m[7]) * 5; x.t1 = un(m[8]) * 5; }
        if (m[9]) x.stay = true;
        return x;
      }).filter(Boolean));
      while (out.days.length < 4) out.days.push([]);
      (String(frames || "").slice(0, 24).match(/[0-9a-z]{6}/g) || []).forEach((q, i) => {
        const from = byN[un(q.slice(0, 2))], a = un(q.slice(2, 4)) * 5, b = un(q.slice(4)) * 5;
        if (out.frames[i] && a >= 0 && b > a && b <= 1800) { out.frames[i].start = a; out.frames[i].end = b; if (from) out.frames[i].from = from; }
      });
      const pr = /^([1-9a-z])([ons])$/.exec(String(frames || "").slice(24));
      if (pr) out.prefs = { ...out.prefs, maxWalk: un(pr[1]) * 5, taxi: flip(TAXI, pr[2]) };
      out.hearts = (hearts || "Y").split("Y").slice(0, 2).map((l) => (l.match(/[0-9a-z]{2}/g) || []).map((c) => byN[un(c)]).filter(Boolean));
      while (out.hearts.length < 2) out.hearts.push([]);
      return out;
    }

    return { P, ROLE, leg, options, scheduleDay, dayPlan, total, placeBest, suggest, swaps, optimize, without, put, frozen, replan, stay, leave, nowAt, doneOf, costOf, costs, encode, decode, openOn, roleFor, roleAt, fits, slotOf };
  }
  return { create, ROLE };
});
