/* Il piano, chi decide cosa, la mappa. Le schermate "Noi due", "Prenota" e "Valigia" sono in pages.js. */
window.App = (() => {
  "use strict";
  const { $, h, ico, clone, still, wide, ios, S, save, L, dot, com, hm, dur, eur, toMin, clock, msOf, nowMs, live } = U, TRIP = window.TRIP, X = { pages: {} };
  let E, T, V, A, sync, role = "b", priv = null, openId = null, active = null, wx = null, look = null, hold = 0, deps = new Map(), news = [0, 0, 0, 0];
  const P = (id) => E.P[id], nm = (id) => P(id)["name_" + S.lang] || (S.lang === "zh" && P(id).name_en) || P(id).name, tx = (id) => P(id)[S.lang] || P(id).en || P(id).it || {}, xy = (id) => [P(id).lon, P(id).lat], xo = (id) => (P(id).out ? [P(id).out.lon, P(id).out.lat] : xy(id)), mi = () => (role === "a" ? 0 : 1);
  const other = () => { const w = sync && sync.who(sync.other()), mine = sync && sync.who(role); return (w && w.name) || (priv && priv.names && priv.names.b) || (mine && mine.you) || L().other; };
  const evt = (id, t) => t + (P(id).lead || 0), hid = (x) => !!x && !!x.sur && x.sur !== role, label = (x) => (hid(x) ? L().surprise : nm(x.id));

  /* --- parte riservata: cifrata nei dati, si apre solo con la chiave nel link personale --- */
  /* il programma è cifrato con il segreto della stanza: senza link personale non si legge */
  async function openTrip(room) {
    if (!TRIP.lock) return !!TRIP.places; if (!room) return false;
    try { const b = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), te = new TextEncoder(), raw = b(TRIP.lock), k = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode("trip-map"), info: te.encode("programma") }, await crypto.subtle.importKey("raw", b(room), "HKDF", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      const z = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, k, raw.slice(12))); Object.assign(TRIP, JSON.parse(await new Response(new Response(z).body.pipeThrough(new DecompressionStream("gzip"))).text())); U.DAYS.splice(0, 9, ...TRIP.days); return true; } catch (e) { return false; }
  }
  async function unlock(key) {
    try { const b = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), raw = b(TRIP.blob), k = await crypto.subtle.importKey("raw", b(key), "AES-GCM", false, ["decrypt"]); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, k, raw.slice(12)))); } catch (e) { return null; }
  }

  /* --- piano concordato (A) e piano che vedo io (V: concordato più le mie proposte, oppure la proposta che sto guardando) --- */
  const clean = (p) => { p.days = p.days.map((d) => d.filter((x) => P(x.id))); p.frames.forEach((f, i) => { if (!P(f.from)) f.from = TRIP.plan.frames[i].from; }); p.hearts = p.hearts.map((l) => l.filter((id) => P(id))); return p; };
  /* durante il viaggio quello che è alle spalle è fissato: ogni calcolo parte da adesso */
  const frozen = (p) => { const n = live(); return n ? E.frozen(p, n.day, n.t) : clone(p); };
  /* una proposta vista da adesso: che cosa cambia nel piano concordato, e come diventa */
  const opsOf = (p) => { const o = Sync.fit(p.ops, frozen(clean(sync.agreed()))); return Sync.empty(o) ? p.ops : o; }, shown = (id) => { const q = frozen(clean(sync.agreed())); return clean(Sync.apply(q, Sync.fit(sync.D.props[id].ops, q))); };
  /* news: tappe che questa versione dell'app non conosce. Non si mostrano e non si toccano */
  function pull() { if (look && !sync.props("open").some((p) => p.id === look)) look = null; const v = sync.view(); news = v.days.map((l) => l.filter((x) => !P(x.id)).length); A = clean(sync.agreed()); V = look ? shown(look) : clean(v); }
  const times = (plan) => { const o = {}; plan.days.forEach((_, d) => E.dayPlan(plan, d).stops.forEach((s) => { o[s.id] = { d, t: s.start, e: s.end }; })); return o; };
  /* ogni modifica passa di qui: vale subito (free), oppure diventa una proposta per l'altra persona. Prima si fissa quello che oggi è già successo.
     pre: altri fatti da fissare, come «andiamo via adesso»; true se non serve fissare niente. next.ask: anche l'inizio della giornata è una richiesta, non un fatto */
  function commit(fn, msg, focus, free, pre) {
    if (look) { look = null; pull(); } const n = live(), was = times(V), old = outs(V), ice = pre === true ? clone(V) : frozen(V), base = typeof pre === "function" ? pre(ice) : ice, next = clone(base); let from = base; fn(next); if (typeof msg === "function") msg = msg();
    if (n && pre !== true) { const sig = (p) => JSON.stringify([p.days[n.day], p.frames[n.day], p.prefs]); if (sig(next) !== sig(base)) sync.change(base, { free: true, now: true, was: V }); else { from = V; next.days[n.day] = V.days[n.day]; next.frames[n.day] = V.frames[n.day]; } }
    const res = sync.change(next, { free: !!free, now: !next.ask, was: from }); pull(); render(true); if (!res) { if (msg) toast(msg); return; }
    const now = times(V), out = outs(V).filter((id) => !old.includes(id)); if (msg == null && res.direct && !out.length) return; let big = null; for (const id in now) if (id !== focus && was[id] && was[id].d === now[id].d) { const g = Math.abs(now[id].t - was[id].t); if (g >= 20 && (!big || g > big.g)) big = { g, id }; }
    const m = (msg || L().saved) + (big && !hid(find(big.id)) ? dot() + L().shifted(nm(big.id), hm(now[big.id].t)) : "") + out.slice(0, 2).map((id) => dot() + sunk(find(id))).join("") + (out.length > 2 ? com() + L().op.more(out.length - 2) : "");
    /* Annulla vale solo per la modifica dell'avviso, anche se dopo ne sono arrivate altre */
    const back = [[Sync.diff(next, from), { free: !!(free || res.direct), now: !next.ask }]]; if (base !== ice) back.push([Sync.diff(base, ice), { free: true, now: true }]);
    toast(res.prop && !res.direct ? L().sentTo(m, other()) : m, L().undo, () => { look = null; back.forEach(([o, w]) => sync.change(Sync.apply(sync.view(), o), w)); pull(); render(true); });
  }
  /* prima di un sì che tocca la giornata di oggi si fissa quello che è alle spalle */
  function freeze(p) { const n = live(), o = p.ops, here = (id) => V.days[n.day].some((x) => x.id === id); if (!n || !(o.prefs || o.frames[n.day] || o.rm.some(here) || o.put.some((q) => q.d === n.day || here(q.x.id)))) return; sync.change(frozen(V), { free: true, now: true, was: V }); pull(); }
  const find = (id) => { for (const d of V.days) for (const x of d) if (x.id === id) return x; return null; };
  /* le tappe che non trovano posto nella loro giornata, e come si dice */
  const outs = (plan) => plan.days.flatMap((_, d) => E.dayPlan(plan, d).dropped), sunk = (x) => { const t = L().ef.drops(label(x)); return t[0].toUpperCase() + t.slice(1); };
  /* con un foglio aperto l'avviso sta dentro il foglio, che altrimenti lo copre e ne blocca il pulsante */
  const bar = $("#toast"), sheet = $("#sheet"), perch = () => { const to = sheet.open ? sheet : document.body; if (bar.parentNode !== to) to.append(bar); };
  let tt; function toast(msg, act, fn, ms) { perch(); bar.replaceChildren(h("span", {}, msg), act ? h("button", { type: "button", onclick: () => { bar.className = ""; if (sheet.open) sheet.close(); fn(); } }, act) : ""); bar.className = "on"; clearTimeout(tt); tt = setTimeout(() => { bar.className = ""; }, ms || (act ? 7000 : 3400)); }

  /* --- foglio dal basso --- */
  function openSheet(title, sub, ...body) { sheet.replaceChildren(h("div", { class: "in" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, title), sub ? h("p", { class: "sub" }, sub) : ""), h("button", { class: "round", type: "button", "aria-label": L().close, onclick: () => sheet.close() }, ico("x"))), body)); if (!sheet.open) sheet.showModal(); perch(); sheet.scrollTop = 0; }
  sheet.addEventListener("close", perch); sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  const opt = (a, b, fn, o) => h("button", { class: "opt", type: "button", disabled: o && o.off, onclick: fn }, h("b", {}, a), b ? h("small", {}, b) : "");
  const ext = (href, txt, cls, name) => h("a", { "aria-label": name, class: "btn sm " + (cls || ""), href, target: "_blank", rel: "noopener noreferrer" }, txt), btn = (t, fn, cls, o) => h("button", { class: "btn sm " + (cls || ""), type: "button", onclick: fn, ...(o || {}) }, t);

  /* --- aggiungere, togliere, spostare --- */
  /* mette una tappa al posto di un'altra: se quella era una sorpresa, lo resta */
  const trade = (d, x, it) => (p) => { Object.assign(p, E.put(p, d, x.sur ? { ...it, sur: x.sur } : it, x.id)); };
  /* il foglio per scegliere quando; qui si decide anche se è una sorpresa, prima che l'altra persona lo venga a sapere */
  function add(id, only) {
    const L0 = L(), x = find(id); if (hid(x)) return openSheet(nm(id), L0.noRoom); const q = E.without(frozen(V), id), days = [0, 1, 2, 3].filter((d) => d >= (q.today || 0) && (only == null || d === only)); let sur = x ? x.sur : null;
    const go = (d, it, t, out) => () => { sheet.close(); S.day = d; commit((p) => { Object.assign(p, E.put(p, d, sur ? { ...it, sur } : it, out)); }, L0.added(nm(id), L0.short[d], hm(t)), id); };
    const secret = x || P(id).cat === "noi" ? "" : h("label", { class: "check sw" }, h("input", { type: "checkbox", role: "switch", "data-f": "sur", onchange: (e) => { sur = e.target.checked ? role : null; } }), h("span", {}, h("b", {}, L0.makeSur), h("small", {}, L0.surOn(other()))));
    const fit = days.map((d) => E.placeBest(q, id, d)).filter((b) => b && b.ok && !b.clash).sort((a, b) => a.v - b.v);
    if (fit.length) return openSheet(nm(id), fit.length > 1 ? L0.whenQ : null, secret, h("div", { class: "list" }, fit.map((b) => opt(L0.when(L0.long[b.day], hm(evt(id, b.start))), [b.item.as ? L0.role[b.item.as] : "", sure(P(id), b.day) ? "" : L0.unsure].filter(Boolean).join(" · "), go(b.day, b.item, b.start)))));
    const opts = [];
    for (const d of days) {
      if (!E.openOn(id, d)) continue; const n0 = E.dayPlan(q, d).dropped.length;
      for (const y of q.days[d]) {
        if (y.booked || y.done || y.stay || y.t0 != null) continue; const rest = E.without(q, y.id), as = E.roleFor(rest, d, id), it = as ? { id, as } : { id };
        if (as && as !== "merenda" && rest.days[d].some((z) => z.as === as)) continue; const r = E.dayPlan(E.put(q, d, it, y.id), d), s = r.stops.find((z) => z.id === id); if (s && r.dropped.length <= n0) opts.push({ d, y, it, t: s.start, c: r.cost });
      }
    }
    opts.sort((a, b) => a.c - b.c); const b = E.placeBest(q, id, only), busy = b && b.clash && q.days[b.day].find((z) => z.as === b.item.as);
    openSheet(L0.needRoom(nm(id)), opts.length ? (busy ? L0.clash(L0.role[b.item.as].toLowerCase(), L0.short[b.day], label(busy)) + dot() : "") + L0.needRoomText : L0.noRoom, opts.length ? secret : "", h("div", { class: "list" }, opts.slice(0, 8).map((o) => opt(L0.instead(label(o.y)), L0.when(L0.short[o.d], hm(evt(id, o.t))), go(o.d, o.it, o.t, o.y.id)))));
  }
  const remove = (d, id) => { const t = L().removed(label(find(id) || { id })); commit((p) => { Object.assign(p, E.without(p, id)); }, t, id); };
  const patch = (d, id, o, msg, free) => commit((p) => { const x = p.days[d].find((q) => q.id === id); if (x) for (const k in o) if (o[k] == null) delete x[k]; else x[k] = o[k]; }, msg, id, free, "sur" in o || !!o.booked);
  function moveTo(d, id, e) {
    const x = find(id), r = x && !hid(x) && E.placeBest(E.without(frozen(V), id), id, e); if (!r || r.clash || !r.ok) return add(id, e);
    S.day = e; commit((p) => { Object.assign(p, E.put(p, e, x.sur ? { ...r.item, sur: x.sur } : r.item)); }, L().added(label(x), L().short[e], hm(r.start)), id);
  }
  function swapSheet(d, id, cheap) {
    const L0 = L(), q = frozen(V), x = find(id), l = d < (q.today || 0) ? [] : E.swaps(q, d, id, { cheap }); openSheet(L0.instead(label(x)), null, l.length ? h("div", { class: "list" }, l.map((s) => opt(nm(s.id), [hm(s.start), priceTxt(s.item), s.travel > 4 ? "+" + dur(s.travel) : "", tx(s.id).why].filter(Boolean).join(" · "), () => { sheet.close(); commit(trade(d, x, s.item), L0.added(nm(s.id), L0.short[d], hm(s.start)), s.id); }))) : h("p", {}, L0.noRoom));
  }
  const clockIn = (i) => { const t = toMin(i.value); return t == null ? null : t < 300 ? t + 1440 : t; };
  /* blocca l'ora: dove ci sono orari di partenza si sceglie tra quelli; se qualcosa non ci starebbe più lo dice prima */
  function lockSheet(d, s) {
    const L0 = L(), g = P(s.id).starts, i = g ? h("select", {}, (g[d] || []).map((m) => h("option", { value: m, selected: m === s.start }, hm(evt(s.id, m))))) : h("input", { type: "time", step: 300, value: hm(s.start) }), say = h("p", { class: "sub" }), q = frozen(V), n0 = new Set(E.dayPlan(q, d).dropped);
    const read = () => { const t = g ? (i.value ? +i.value : null) : clockIn(i); return t == null || g ? t : Math.round(t / 5) * 5; }, set = (p, t) => { const x = p.days[d].find((y) => y.id === s.id); if (x) { const { t0, ...y } = x; Object.assign(p, E.put(p, d, { ...y, pin: t })); } return p; };
    const lost = (t) => E.dayPlan(set(clone(q), t), d).dropped.filter((y) => !n0.has(y)).map((y) => sunk(find(y))).join(dot()); i.addEventListener("change", () => { const t = read(); say.textContent = t == null ? "" : lost(t); });
    openSheet(L0.lock, label(s.item), h("label", { class: "field" }, L0.hour, i), say, h("button", { class: "btn main", type: "button", onclick: () => { const t = read(); if (t == null) return; const z = lost(t); sheet.close(); commit((p) => { set(p, t); }, L0.added(label(s.item), L0.short[d], hm(t)), s.id, !z && Math.abs(t - s.start) <= 15); } }, L0.lock));
  }

  /* --- cambio di programma: durante il viaggio vale da oggi in avanti --- */
  function changeSheet() {
    const L0 = L(), c = L0.ch, n = live(), today = n ? n.day : S.day, d = Math.max(S.day, n ? n.day : 0), go = (k, fn) => opt(c[k][0], c[k][1], fn);
    openSheet(L0.chT, L0.chS, h("div", { class: "list" }, go("late", () => lateSheet(today)), go("rain", () => rainSheet(d)), go("stay", () => { const m = live(); sheet.close(); S.day = d; commit((p) => { Object.assign(p, E.stay(p, d, m && m.day === d ? m.t : undefined)); }, L0.stayed, null, true); }),
      go("food", () => foodSheet(today)), go("cheap", cheapSheet), go("best", () => { let r; sheet.close(); commit((p) => { r = E.optimize(p, 1500); p.days = r.plan.days; }, () => L0.movedMsg(r.moved)); }),
      go("reset", () => openSheet(c.reset[0], L0.resetQ, h("button", { class: "btn main", type: "button", onclick: () => { sheet.close(); commit(original, L0.saved); } }, L0.doReset)))));
  }
  /* torna al piano consigliato. Quello che è fatto, in corso, prenotato, segreto per me o di un giorno passato resta dov'è; le mie sorprese restano sorprese */
  function original(p) {
    const n = live(), d0 = n ? n.day : 0, k = clone(TRIP.plan), old = {}, gone = new Set(k.days.slice(0, d0).flat().map((x) => x.id)), days = p.days.map((l, d) => l.filter((x) => { old[x.id] = x; return d < d0 || x.done || x.t0 != null || x.booked || hid(x) || gone.has(x.id); })), kept = new Set(days.flat().map((x) => x.id));
    k.days.forEach((l, d) => l.forEach((x) => { if (d < d0 || kept.has(x.id) || (x.as && x.as !== "merenda" && days[d].some((y) => y.as === x.as))) return; const o = old[x.id]; days[d].push(o && o.sur ? { ...x, sur: o.sur } : x); }));
    p.days = days; p.ask = true; k.frames.forEach((g, d) => { const f = p.frames[d]; if (d < d0) return; f.end = g.end; if (!n || d > d0) { f.start = g.start; f.from = g.from; delete f.s0; } });
  }
  /* in ritardo: che ore sono e dove stanno andando. Quello che viene prima è fatto, quella tappa non si perde */
  function lateSheet(d) {
    const L0 = L(), n = live(), past = E.doneOf(V, d), all = past.map((x) => ({ item: x, start: x.t0 || 0, end: 0 })).concat(E.dayPlan(V, d).stops), i = h("input", { type: "time", step: 300, value: hm(n && n.day === d ? n.t : V.frames[d].start + 60) }), w = h("select", { style: "min-width:0;width:100%;max-width:100%" });
    const fill = () => { const t = clockIn(i), k = all.find((s) => s.end > t); w.replaceChildren(...all.map((s) => h("option", { value: s.item.id, selected: s === k }, L0.nextUp(label(s.item), hm(s.start)))), ...(k ? [] : [h("option", { value: "", selected: true }, L0.back)])); }; i.addEventListener("change", fill); fill();
    openSheet(L0.lateT, L0.lateS, h("label", { class: "field" }, L0.hour, i), all.length ? h("label", { class: "field", style: "overflow:hidden;padding:3px;margin:-3px" }, L0.nextQ, w) : "", h("div", { class: "row" }, h("button", { class: "btn main", type: "button", onclick: () => { const t = clockIn(i); if (t == null) return; sheet.close(); replan(d, t, w.value); } }, L0.recalc), past.length || V.frames[d].s0 != null ? h("button", { class: "btn", type: "button", onclick: () => { sheet.close(); restart(d); } }, L0.restart) : ""));
  }
  const replan = (d, t, next, eta) => { S.day = d; commit((p) => { Object.assign(p, E.replan(p, d, t, next, eta)); }, L().saved, null, true, true); };
  /* la giornata riparte dall'inizio che aveva; la fine che hanno scelto non si tocca */
  const restart = (d) => commit((p) => { const f = p.frames[d], g = TRIP.plan.frames[d]; f.start = f.s0 != null ? f.s0 : g.start; f.from = g.from; delete f.s0; p.days[d].forEach((x) => { delete x.done; delete x.t0; delete x.t1; }); }, L().saved, null, true, true);
  function rainSheet(d) {
    const L0 = L(), q = frozen(V), used = new Set(), l = [];
    for (const x of q.days[d].filter((y) => !y.done && !P(y.id).indoor && !y.booked && !hid(y))) { const s = E.suggest(E.without(q, x.id), d, { filter: (p) => p.indoor && !p.meal && !used.has(p.id), limit: 1 })[0]; if (s) { used.add(s.id); l.push({ x, s }); } }
    openSheet(L0.ch.rain[0], l.length ? null : L0.noRain, h("div", { class: "list" }, l.map(({ x, s }) => opt(nm(s.id), L0.rainFor(label(x)) + " · " + hm(s.start), () => { sheet.close(); S.day = d; commit(trade(d, x, s.item), L0.added(nm(s.id), L0.short[d], hm(s.start)), s.id); }))));
  }
  function foodSheet(d) {
    const L0 = L(), n = live(), on = n && n.day === d, i = h("input", { type: "time", step: 300, value: hm(on ? n.t : 780) }), box = h("div", { class: "list" });
    const fill = () => {
      let t = clockIn(i); if (t == null) return; if (on) t = Math.max(t, n.t);
      /* se vanno adesso, la tappa in corso finisce qui */
      const off = on && t <= n.t + 10 ? (p) => E.leave(p, d, n.t) : undefined, q = off ? off(frozen(V)) : frozen(V), b = E.dayPlan(q, d).stops.filter((s) => s.start <= t).pop(), from = b ? P(b.id).at || b.id : q.frames[d].from, inP = new Set(V.days.flat().map((x) => x.id));
      const l = TRIP.places.filter((p) => p.meal && !p.hidden && !inP.has(p.id) && (P(p.id).open || [])[d]).map((p) => ({ id: p.id, g: E.leg(from, p.id, d, t, null, V.prefs) })).filter((z) => P(z.id).open[d].some((w) => t + z.g.min >= w[0] && t + z.g.min + 40 <= w[1])).sort((a, c) => a.g.min - c.g.min).slice(0, 6);
      box.replaceChildren(...l.map((z) => { const at = Math.ceil((t + z.g.min) / 5) * 5, ro = E.roleAt(z.id, t); return opt(nm(z.id), [L0.near(dur(z.g.min)), priceTxt({ id: z.id, as: ro }), tx(z.id).why].filter(Boolean).join(" · "), () => { sheet.close(); S.day = d; commit((p) => { p.days[d] = p.days[d].filter((x) => x.as !== ro || x.done || x.booked || x.t0 != null); Object.assign(p, E.put(p, d, { id: z.id, as: ro, pin: at })); }, L0.added(nm(z.id), L0.short[d], hm(at)), z.id, false, off); }); })); if (!l.length) box.replaceChildren(h("p", {}, L0.noRoom));
    };
    i.addEventListener("change", fill); fill(); openSheet(L0.ch.food[0], null, h("label", { class: "field" }, L0.hour, i), box);
  }
  function cheapSheet() {
    const L0 = L(), q = frozen(V), l = []; q.days.forEach((day, d) => day.forEach((x) => { if (d < (q.today || 0) || x.booked || x.done || x.t0 != null || hid(x) || E.costOf(x).two < 10) return; const s = E.swaps(q, d, x.id, { cheap: true, limit: 12 }).filter((z) => z.euro <= -6 && P(z.id).romance >= 3).sort((a, b) => a.euro + a.travel * 0.4 - b.euro - b.travel * 0.4)[0]; if (s) l.push({ d, x, s }); })); l.sort((a, b) => a.s.euro - b.s.euro);
    openSheet(L0.ch.cheap[0], l.length ? null : L0.noCheap, h("div", { class: "list" }, l.slice(0, 6).map(({ d, x, s }) => opt(nm(s.id), [L0.instead(label(x)), L0.short[d], L0.save(eur(-s.euro))].join(" · "), () => { S.day = d; commit(trade(d, x, s.item), L0.added(nm(s.id), L0.short[d], hm(s.start)), s.id); cheapSheet(); }))));
  }
  function hoursSheet() {
    const L0 = L(), d = S.day, f = V.frames[d], pr = V.prefs, a = h("input", { type: "time", step: 300, value: hm(f.start) }), b = h("input", { type: "time", step: 300, value: hm(f.end) }), w = h("select", {}, [10, 15, 20, 30, 45].map((m) => h("option", { value: m, selected: m === (pr.maxWalk || 20) }, dur(m)))), t = h("select", {}, Object.entries(L0.taxiO).map(([k, v]) => h("option", { value: k, selected: k === (pr.taxi || "") }, v)));
    /* si scrive solo quello che è cambiato; un inizio dopo mezzanotte resta dopo mezzanotte */
    const set = () => {
      let x = toMin(a.value), y = toMin(b.value); if (x == null || y == null) return; if (x < 300 && f.start >= 1440) x += 1440; x = a.value === hm(f.start) ? f.start : Math.round(x / 5) * 5; y = Math.round(y / 5) * 5; while (y < 300 || y <= x) y += 1440; y = b.value === hm(f.end) && (f.end > x || x === f.start) ? f.end : Math.min(1800, y); sheet.close(); const n = live();
      /* oggi si può anticipare fino ad adesso, se non sono già in giro; a giornata cominciata da che ora si riparte è un fatto */
      commit((p) => { const g = p.frames[d], run = p.days[d].some((q) => q.t0 != null && !q.done); p.ask = g.s0 == null; if (x !== f.start) g.start = n && n.day === d ? Math.max(run ? g.start : Math.ceil(n.t / 5) * 5, x) : x; if (y !== f.end) g.end = y; if (+w.value !== (pr.maxWalk || 20)) p.prefs.maxWalk = +w.value; if (t.value !== (pr.taxi || "")) p.prefs.taxi = t.value; }, L0.saved, null, Math.abs(x - f.start) <= 30 && Math.abs(y - f.end) <= (f.hard ? 0 : 30));
    };
    openSheet(L0.settings, L0.long[d], h("div", { class: "row" }, h("label", { class: "field" }, L0.startAt, a), h("label", { class: "field" }, f.hard ? L0.mustLeave : L0.endAt, b)), h("div", { class: "row" }, h("label", { class: "field" }, L0.maxWalk, w), h("label", { class: "field" }, L0.taxiPref, t)), h("button", { class: "btn main", type: "button", onclick: set }, L0.saved));
  }

  /* --- pezzi comuni --- */
  function priceTxt(it) { const c = E.costOf(it); if (c.treat) return !priv ? L().treat : c.two ? eur(c.two) : ""; if (P(it.id).cat === "noi") return ""; return c.two ? L().each(eur(c.each)) : P(it.id).meal ? "" : L().free; }
  const sure = (p, d) => !p.sure || p.sure[d] !== false;
  function hoursTxt(p, d) { if (p.starts) return p.starts[d] && p.starts[d].length ? L().atTimes(p.starts[d].map((m) => hm(evt(p.id, m))).join(", ")) : L().closed; const o = p.open[d]; if (!o || !o.length) return L().closed; return o[0][0] === 0 && o[0][1] >= 1439 ? "" : L().open(o.map((w) => hm(w[0]) + "-" + hm(w[1])).join(", ")); }
  const gq = (id) => P(id).gq || P(id).name + ", Budapest", photos = (id) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(gq(id));
  const hearts = (id) => { const a = V.hearts[mi()].includes(id), b = V.hearts[1 - mi()].includes(id); return a && b ? L().likeBoth : b ? L().likeOther(other()) : ""; };
  const heartBtn = (id) => { const on = V.hearts[mi()].includes(id); return h("button", { class: "heart", type: "button", "aria-pressed": on, "aria-label": L().like + ": " + nm(id), "data-f": "h" + id, onclick: () => { sync.heart(id, !on); pull(); render(); } }, ico("heart")); };
  const local = (p) => (p.loc && p.loc !== nm(p.id) ? h("span", { class: "loc", lang: "hu" }, p.loc) : "");

  /* --- partenze vere per un tratto --- */
  function departures(a, b, ms, today) {
    const L0 = L(), box = h("div", { class: "deps" }), key = [a, b, Math.round(ms / 6e5), S.lang].join(), put = (r) => {
      const l = r.pt.slice(0, 3); box.replaceChildren(h("p", { class: "sub" }, today ? L0.liveNow : L0.livePlan(clock(ms))), ...(l.length ? l.map((t) => h("p", { class: "dep" }, h("b", {}, clock(t.dep) + " → " + clock(t.arr)), t.legs.filter((g) => g.m === "pt").map((g) => h("span", {}, h("i", { class: "lin" }, g.line), clock(g.dep), g.rt ? h("em", { class: g.late > 1 ? "bad" : "good" }, g.late ? L0.plus(g.late) : L0.onTime) : "")))) : [h("p", { class: "sub" }, L0.gone)]));
    };
    const c = deps.get(key); if (c && Date.now() - c.t < 45000) put(c.r); else { box.append(h("p", { class: "sub" }, L0.loading)); Live.plan(xo(a), xy(b), { time: ms }).then((r) => { deps.set(key, { t: Date.now(), r }); put(r); }).catch(() => box.replaceChildren(h("p", { class: "sub" }, L0.offline))); } return box;
  }
  /* da e verso una sorpresa non si dice niente che la faccia indovinare: né linee, né fermate, né nome */
  function guide(d, s, from, sim) {
    const id = s.id || s.to, at = P(id).at || id, n = live(), today = n && n.day === d, start = s.start != null ? s.start : 0, all = E.dayPlan(V, d).stops, k = s.id ? all.findIndex((q) => q.id === s.id) : all.length, dark = hid(s.item) || (k > 0 && hid(all[k - 1].item)), v = !dark && s.leg && s.leg.mode === "pt" ? lineOf(d, E.options(from, at, d, start), start - s.leg.min) : null;
    Guide.start({ id, plan: v ? L().planned([...new Set(v.map((x) => T.lines[x[0]][0]))].join(" + "), dur(s.leg.min)) : "", name: s.item ? label(s.item) : nm(id), c: xy(at), via: s.leg ? (s.leg.mode === "walk" ? "walk" : s.leg.mode === "taxi" ? "taxi" : "") : "", goal: s.item && (sim || today) ? msOf(d, start) : null, tip: s.item && !hid(s.item) ? tx(id).tip : "", gq: hid(s.item) ? null : P(at).gq, sim: sim ? { from: xo(from), t: msOf(d, Math.max(0, start - (s.leg ? s.leg.min : 0) - 3)) } : null, d, s, from });
  }

  /* --- vista: piano --- */
  const lineOf = (d, o, t) => { const r = T.route[d][E.slotOf(t)][o.i][o.j]; return T.routes[r] || T.routes[T.route[d][0][o.i][o.j]] || null; };
  function legRow(d, from, s, dark) {
    const L0 = L(), g = s.leg, to = s.id ? P(s.id).at || s.id : s.to, o = E.options(from, to, d, s.start); if (g.mode === "same" || g.min === 0) return "";
    if (dark || hid(s.item)) return h("li", { class: "leg m-" + g.mode }, h("div", { class: "txt" }, h("span", { class: "legbtn" }, ico(g.mode === "walk" ? "walk" : g.mode === "taxi" ? "taxi" : "tram"), dur(g.min))));
    const key = "l" + (s.id || "back"), on = openId === key, v = g.mode === "pt" ? lineOf(d, o, s.start - g.min) : null, n = live(), today = n && n.day === d, ms = Math.max(msOf(d, s.start - g.min), today ? nowMs() : 0);
    const txt = g.mode === "walk" ? L0.walk(dur(g.min)) : g.mode === "taxi" ? L0.taxi(dur(g.min), eur(g.huf / 366)) : [v ? h("span", { class: "lins" }, [...new Set(v.map((x) => T.lines[x[0]][0]))].map((x) => h("i", { class: "lin" }, x))) : "", dur(g.min)];
    return h("li", { class: "leg m-" + g.mode }, h("div", { class: "txt" }, h("button", { class: "legbtn", type: "button", "aria-expanded": on, "data-f": key, onclick: () => { openId = on ? null : key; render(); } }, ico(g.mode === "walk" ? "walk" : g.mode === "taxi" ? "taxi" : "tram"), txt),
      on ? h("div", { class: "more" }, v ? h("p", {}, v.map((x, k) => (k ? L0.then + " " : "") + L0.from(T.lines[x[0]][0], T.stops[x[1]], T.stops[x[2]])).join(", ")) : "", g.mode === "pt" ? departures(from, to, ms, today) : "",
        s.item && !look ? h("div", { class: "row" }, ["walk", "pt", "taxi"].filter((m) => m !== "pt" || o.pt != null).map((m) => btn(L0.opt[m] + " " + dur(m === "walk" ? o.walk : m === "pt" ? o.pt : o.taxi) + (m === "taxi" ? " · " + eur(o.huf / 366) : ""), () => patch(d, s.id, { via: m, vf: from }, null, true), "", { "aria-pressed": g.mode === m }))) : "",
        h("div", { class: "row" }, btn([ico("up"), L0.navigate], () => guide(d, s, from), "main"), btn([ico("play"), L0.preview], () => guide(d, s, from, true)))) : ""));
  }
  /* a una sorpresa si viene portati solo da un'ora prima di uscire */
  const soon = (d, s) => { const n = live(); return !!n && n.day === d && n.t >= s.start - (s.leg ? s.leg.min : 0) - 60; };
  let tweakId = null;
  function stopRow(d, s, from, cls, num, dark) {
    const L0 = L(), it = s.item, p = P(s.id), t = tx(s.id), on = openId === s.id, x = hid(it), was = A.days[d].find((q) => q.id === s.id), wait = !look && sync.needs() && (!was || JSON.stringify([was.pin, was.as]) !== JSON.stringify([it.pin, it.as])), n = live(), shut = !it.done && (p.starts ? !(p.starts[d] || []).includes(s.start) : !(p.open[d] || []).some((w) => s.start >= w[0] && s.start < w[1]));
    const meta = x ? [dur(s.end - s.start)] : [it.as ? L0.role[it.as] : L0.cat[p.cat], dur(s.end - s.start), priceTxt(it)].filter(Boolean), fl = (c, k) => h("span", { class: k || "" }, c);
    const flags = x ? "" : [p.lead ? fl(L0.leadAt(hm(s.start + p.lead)), "strong") : "", wait ? fl(L0.waitFor(other()), "wait") : "", it.sur ? fl(L0.surprise, "strong") : "", it.booked ? fl(L0.booked, "strong") : p.book && p.book.need ? fl(p.book.need > 1 ? L0.need : L0.nice, p.book.need > 1 ? "warn" : "") : "", it.pin != null && !it.booked ? fl(L0.locked, "strong") : "", !sure(p, d) ? fl(L0.unsure, "warn") : "", shut ? fl(L0.closedAt, "warn") : "", hearts(s.id) ? fl(hearts(s.id)) : ""];
    const more = () => x ? h("div", { class: "more" }, h("p", {}, L0.surpriseS), !it.done && soon(d, s) ? h("div", { class: "row" }, btn([ico("up"), L0.navigate], () => guide(d, s, from), "main")) : "") : h("div", { class: "more" }, local(p), h("p", {}, t.why), t.tip ? h("p", { class: "tip" }, t.tip) : "", h("p", { class: "sub" }, [hoursTxt(p, d), p.addr].filter(Boolean).join(" · ")),
      h("div", { class: "row" }, p.cat !== "noi" ? [btn([ico("up"), L0.navigate], () => guide(d, s, from), "main"), s.leg && s.leg.min && !dark ? btn([ico("play"), L0.preview], () => guide(d, s, from, true)) : ""] : "", p.book && p.book.url ? ext(U.linkDel(p.book.url, d), p.meal ? L0.bookIt : L0.ticket) : p.site ? ext(p.site, L0.site) : "", p.cat !== "noi" ? [eye(s.id, true, d, s.start), ext(photos(s.id), L0.photos)] : "", it.done || look ? "" : btn(L0.tweak, () => { tweakId = tweakId === s.id ? null : s.id; render(); }, "", { "aria-expanded": tweakId === s.id, "data-f": "t" + s.id })),
      it.done || look || tweakId !== s.id ? "" : h("div", { class: "row edit" }, btn(L0.swap, () => swapSheet(d, s.id)), it.pin != null ? btn(L0.unlock, () => patch(d, s.id, { pin: null, booked: null }, L0.saved, true)) : btn(L0.lock, () => lockSheet(d, s)),
        btn(L0.move, () => openSheet(L0.move, nm(s.id), h("div", { class: "list" }, [0, 1, 2, 3].filter((e) => e !== d && e >= (n ? n.day : 0)).map((e) => opt(L0.long[e], E.openOn(s.id, e) ? hoursTxt(p, e) : L0.closedDay, () => { sheet.close(); moveTo(d, s.id, e); }, { off: !E.openOn(s.id, e) }))))),
        p.starts ? "" : [btn("-15 min", () => patch(d, s.id, { dur: Math.max(15, s.end - s.start - 15) }, null, true), "", { "aria-label": L0.duration + " -15", "data-f": "m" + s.id }), btn("+15 min", () => patch(d, s.id, { dur: Math.min(480, s.end - s.start + 15) }, null, true), "", { "aria-label": L0.duration + " +15", "data-f": "p" + s.id })],
        p.cat !== "noi" ? btn([ico("gift"), it.sur ? L0.unSur : L0.makeSur], () => patch(d, s.id, { sur: it.sur ? null : role }, it.sur ? L0.saved : L0.surOn(other()), true)) : "", btn(L0.remove, () => remove(d, s.id))));
    return h("li", { class: "stop " + cls + (wait ? " wait" : "") + (x ? " secret" : ""), "data-id": s.id, "data-t": s.start }, h("div", { class: "time" }, hm(s.start), h("small", {}, hm(s.end))), h("span", { class: "dot", "aria-hidden": "true" }, x ? "?" : num || ""), h("div", { class: "body" }, h("button", { class: "plate sign", type: "button", "aria-expanded": on, "data-f": "s" + s.id, onclick: () => { openId = on ? null : s.id; active = on ? active : s.id; render(); if (!on) focusOn(s.id, s.start); } }, label(it)), h("p", { class: "meta" }, h("span", {}, meta.join(" · ")), flags), on ? more() : ""));
  }
  function gapRow(d, from, to) {
    const n = live(); if (n && d < n.day) return ""; if (n && d === n.day) from = Math.max(from, Math.ceil(n.t / 5) * 5);
    const m = to - from, L0 = L(), key = "g" + from, on = openId === key; if (m < 15) return ""; if (m < 40 || look) return h("li", { class: "gap" }, h("div", { class: "txt sub" }, (m < 40 ? L0.margin : L0.gap)(dur(m))));
    const l = on ? E.suggest(frozen(V), d, { limit: 40 }).filter((s) => s.start >= from - 5 && s.start < to).slice(0, 4) : [];
    return h("li", { class: "gap" }, h("div", { class: "txt" }, h("p", {}, L0.gap(dur(m))), btn(L0.fill, () => { openId = on ? null : key; render(); }, "", { "aria-expanded": on, "data-f": key }), on ? h("div", { class: "list", style: "margin-top:.6rem" }, l.length ? l.map((s) => opt(nm(s.id), [hm(s.start), priceTxt(s.item), tx(s.id).why].filter(Boolean).join(" · "), () => add(s.id, d))) : h("p", { class: "sub" }, L0.noTime)) : ""));
  }
  const lineTabs = () => h("div", { class: "line", role: "tablist" }, L().short.map((x, i) => h("button", { type: "button", role: "tab", "aria-selected": i === S.day, "data-f": "d" + i, onclick: () => { S.day = i; openId = null; active = null; save(); render(); $("#pbody").scrollTop = 0; } }, x)));
  /* che cosa fare adesso, durante il viaggio */
  function nowBar() {
    const n = live(); if (!n || S.view !== "piano") return ""; const L0 = L(), { cur, nx, to, from, out, last, back } = E.nowAt(V, n.day, n.t), go = out ? out.start - out.leg.min - n.t : null, next = nx ? L0.nextUp(label(nx.item), hm(nx.start)) : "";
    return h("div", { class: "nowbar" }, h("div", {}, h("b", {}, cur ? label(cur.item) : nx ? next : L0.endDay), h("span", {}, (cur ? [L0.hereUntil(hm(cur.end)), next] : out ? [out === nx ? "" : L0.nextUp(label(out.item), hm(out.start)), go > 0 ? L0.leaveIn(dur(go)) : L0.leaveNow] : []).filter(Boolean).join(" · "))),
      to ? (hid(to.item) && !soon(n.day, to) ? "" : btn([ico("up"), L0.navigate], () => guide(n.day, to, from), "main")) : back ? btn([ico("up"), V.frames[n.day].to === "hotel" ? L0.back : nm(V.frames[n.day].to)], () => guide(n.day, back, last), "main") : "");
  }
  /* --- versione nuova dell'app ---
     Il telefono la scarica da solo e la tiene pronta; si passa a quella nuova quando lo dice chi usa l'app, così niente cambia sotto le dita */
  const SW = navigator.serviceWorker, idle = () => !Guide.on && !sheet.open && !busyTyping() && !document.body.classList.contains("greeting"); let reg = null, stale = false, told0 = null, asked = 0, going = false;
  function offer() { const w = reg && reg.waiting; if ((!w && !stale) || !SW.controller || told0 === (w || 1) || !idle()) return; told0 = w || 1; toast(L().newVer, L().reload, renew, 20000); }
  function fresh() { if (reg && Date.now() - asked > 6e5) { asked = Date.now(); reg.update().catch(() => {}); } offer(); }
  async function sworn() {
    if (window.CHIAVI) return addEventListener("ingresso:nuova", () => { stale = true; offer(); }); /* le versioni nuove le scarica l'ingresso */
    if (!SW || !(location.protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) return; let had = !!SW.controller; asked = Date.now();
    /* un'altra finestra è già passata alla versione nuova: questa va riaperta */
    SW.addEventListener("controllerchange", () => { if (had && !going) { stale = true; offer(); } had = true; });
    try { reg = await SW.register("sw.js"); } catch (e) { /* si va avanti senza */ } if (!reg) return; if (had) reg.update().catch(() => {}); const eye = (w) => { if (w) w.addEventListener("statechange", () => { if (w.state === "installed") offer(); }); }; reg.addEventListener("updatefound", () => eye(reg.installing)); eye(reg.installing); offer();
  }
  /* prende la versione nuova dell'app e la riapre, una volta sola */
  async function renew() {
    if (going) return; going = true; const until = (t, k, f, ms) => new Promise((ok) => { t.addEventListener(k, () => { if (f()) ok(); }); setTimeout(ok, ms); });
    try { if (reg && !reg.waiting) await reg.update(); const n = reg && reg.installing; if (n) await until(n, "statechange", () => n.state !== "installing", 15000); const w = reg && reg.waiting; if (w) { const k = until(SW, "controllerchange", () => true, 8000); w.postMessage("vai"); await k; } } catch (e) { /* si riapre lo stesso */ } location.reload();
  }
  function viewPlan() {
    const L0 = L(), d = S.day, r = E.dayPlan(V, d), f = V.frames[d], n = live(), past = V.days[d].filter((x) => x.done).sort((a, b) => (a.t0 || 0) - (b.t0 || 0)), all = r.stops, w = wx && wx[d], rows = [], sum = E.costs(V).days[d], home = all.length || (past.length && r.back.min), today = n ? n.day : 0;
    const inc = sync.props("open").filter((p) => p.by !== role), mine = sync.props("open").filter((p) => p.by === role); let from = f.from, end = f.start;
    past.forEach((x, i) => rows.push(stopRow(d, { id: x.id, item: x, start: x.t0 || 0, end: x.t1 || 0 }, "hotel", "done" + (i ? "" : " first"))));
    if (all.length && !past.length && !(all[0].leg.mode === "same" && P(all[0].id).cat === "noi")) rows.push(h("li", { class: "edge first" }, h("div", { class: "time" }, hm(r.leave)), h("span", { class: "dot", "aria-hidden": "true" }), h("div", { class: "body" }, h("p", {}, f.from === "hotel" ? L0.goOut : nm(f.from)))));
    all.forEach((s, i) => { const isNow = n && n.day === d && n.t >= s.start - s.leg.min && n.t < s.end, dark = i > 0 && hid(all[i - 1].item), gap = i ? s.wait : past.length ? s.start - s.leg.min - end : 0; if (gap >= 15) rows.push(gapRow(d, end, end + gap)); if (!(i === 0 && from === "hotel" && s.leg.mode === "same")) rows.push(legRow(d, from, s, dark)); rows.push(stopRow(d, s, from, (rows.length ? "" : "first ") + (isNow ? "now" : "") + (active === s.id ? " act" : ""), i + 1, dark)); from = P(s.id).at || s.id; end = s.end; });
    if (home) rows.push(r.back.mode === "same" ? "" : legRow(d, from, { leg: r.back, start: end + r.back.min, to: f.to }, all.length > 0 && hid(all[all.length - 1].item)), h("li", { class: "edge last" }, h("div", { class: "time" }, hm(r.home)), h("span", { class: "dot", "aria-hidden": "true" }), h("div", { class: "body" }, h("p", {}, f.to === "hotel" ? L0.back : nm(f.to)))));
    const ll = (id) => P(id).lat + "," + P(id).lon;
    return [news[d] ? h("div", { class: "box note" }, h("p", {}, L0.newer(news[d])), btn(L0.update, renew, "main")) : "", look ? X.pages.lookBox(look) : inc.length ? h("div", { class: "box note" }, h("p", {}, h("b", {}, L0.theyProp(other(), inc.length))), btn(L0.see, () => go("noi"), "main")) : "", !look && mine.length ? h("button", { class: "waiting", type: "button", onclick: () => go("noi") }, L0.waitN(mine.length, other())) : "",
      h("div", { class: "dayhead" }, h("div", { class: "title" }, h("h2", {}, L0.long[d]), look ? "" : btn(L0.hoursBtn, hoursSheet, "quiet", { "data-f": "hrs" })), h("p", { class: "sub" }, all.length || past.length ? [all.length ? L0.stops(all.length) : L0.endDay, r.travel ? L0.road(dur(r.travel)) : "", r.free >= 40 ? L0.freeT(dur(r.free)) : "", priv ? L0.mineToday(eur(sum.host), eur(sum.guest), other()) : L0.eachToday(eur(sum.guest))].filter(Boolean).join(" · ") : L0.empty), w ? h("p", { class: "sub" }, [L0.weather(w.lo, w.hi), w.snow ? L0.snow : w.p >= 30 ? L0.rainP(w.p) : L0.dry, L0.sun(w.sun)].join(" · ")) : "",
        look ? "" : h("div", { class: "row" }, h("button", { class: "btn main", type: "button", "data-f": "chg", onclick: changeSheet }, L0.change), h("button", { class: "btn", type: "button", "data-f": "addh", onclick: () => go("esplora") }, L0.addHere))), r.tight ? h("p", { class: "box" }, L0.tight) : "",
      r.dropped.length ? h("section", { class: "box alert" }, h("h3", {}, L0.dropped), r.dropped.map((id) => { const x = find(id), sec = hid(x); return h("div", {}, h("p", {}, h("b", {}, label(x)), (x.pin != null ? " " + hm(x.pin) : "") + com() + (sec || E.openOn(id, d) ? L0.noTime : L0.closedDay)), sec || look ? "" : h("div", { class: "row", style: "margin-top:.4rem" }, x.pin != null ? btn(L0.unlock, () => patch(d, id, { pin: null, booked: null }, L0.saved, true)) : "", [0, 1, 2, 3].filter((e) => e !== d && e >= today && E.openOn(id, e)).map((e) => btn(L0.moveTo(L0.short[e]), () => moveTo(d, id, e))), btn(L0.remove, () => remove(d, id)))); })) : "",
      h("ol", { class: "stops" }, rows), all.length > 1 ? h("p", { class: "pad" }, h("a", { class: "btn", href: "https://www.google.com/maps/dir/?api=1&origin=" + ll(f.from) + "&destination=" + ll(f.to) + "&waypoints=" + all.filter((s) => !hid(s.item)).slice(0, 9).map((s) => ll(P(s.id).at || s.id)).join("%7C") + "&travelmode=walking", target: "_blank", rel: "noopener noreferrer" }, L0.whole)) : ""];
  }

  /* --- vista: esplora --- */
  const FILTERS = { tutto: () => true, match: (p) => V.hearts[0].includes(p.id) && V.hearts[1].includes(p.id), segreti: (p) => p.secret >= 4, terme: (p) => p.cat === "terme", mangiare: (p) => p.cat === "mangiare", bere: (p) => p.cat === "bere", vista: (p) => p.cat === "vista", esperienza: (p) => p.cat === "esperienza", cultura: (p) => p.cat === "cultura", gratis: (p) => !p.two && !p.meal, chiuso: (p) => p.indoor, giro: (p) => p.cat === "giro" };
  const where = (id) => { for (let d = 0; d < 4; d++) { const x = V.days[d].find((q) => q.id === id); if (x) { const s = E.dayPlan(V, d).stops.find((q) => q.id === id); return { d, x, t: s ? s.start : x.t0 != null ? x.t0 : null }; } } return null; };
  /* la vista dalla strada: all'ora della tappa, o a quella della mappa se il luogo non è nel piano */
  const street = (id, d, m) => { const w = where(id), q = Stage.cur(), in1 = w && w.t != null && !hid(w.x), c = xy(id); if (sheet.open) sheet.close(); Street.open({ id, name: nm(id), lon: c[0], lat: c[1], goal: c, day: d != null ? d : in1 ? w.d : S.day, min: m != null ? m : in1 ? w.t : q.min }); };
  const eye = (id, big, d, m) => { const p = P(id); if (p.far || p.at || !Street.can()) return ""; const n = Street.words().open; return btn(big ? [ico("passi"), n] : ico("passi"), () => street(id, d, m), big ? "" : "ic", big ? null : { "aria-label": n, title: n }); };
  function card(p) {
    const L0 = L(), w = where(p.id), t = tx(p.id), as = p.meal ? p.meal.find((m) => m !== "colazione") || p.meal[0] : null, seen = w && !hid(w.x);
    return h("li", { class: "card" + (active === p.id ? " act" : ""), "data-id": p.id }, h("header", {}, h("div", {}, h("h3", {}, nm(p.id)), local(p), h("p", { class: "sub" }, [L0.cat[p.cat], priceTxt(as ? { id: p.id, as } : { id: p.id }), dur((p.durs && p.durs[as]) || (as && E.ROLE[as].dur) || p.dur), p.indoor ? "" : L0.outdoor].filter(Boolean).join(" · "))), heartBtn(p.id)), h("p", {}, t.why), t.tip ? h("p", { class: "tip" }, t.tip) : "",
      h("div", { class: "row foot" }, h("span", { class: "days" }, [0, 1, 2, 3].map((d) => h("span", { class: E.openOn(p.id, d) ? (sure(p, d) ? "" : "maybe") : "no", title: L0.short[d] + ": " + (hoursTxt(p, d) || "24 h"), "aria-label": L0.short[d] + ": " + (E.openOn(p.id, d) ? hoursTxt(p, d) || "24 h" : L0.closed) }, L0.mini[d]))), eye(p.id), ext(photos(p.id), ico("photo"), "ic", L0.photos), seen ? btn(w.t != null ? L0.inPlan(L0.short[w.d], hm(w.t)) : L0.dropped, () => { sheet.close(); S.day = w.d; openId = active = p.id; go("piano"); toStop(p.id); }, "", { "aria-pressed": true, "data-f": "a" + p.id }) : btn(L0.add, () => add(p.id), "main", { "data-f": "a" + p.id })), hearts(p.id) ? h("p", { class: "sub" }, hearts(p.id)) : "");
  }
  const love = (p) => V.hearts.filter((x) => x.includes(p.id)).length, listed = () => TRIP.places.filter((p) => !p.hidden && p.cat !== "noi" && FILTERS[S.filter](p)).sort((a, b) => love(b) - love(a) || b.romance + b.secret - a.romance - a.secret);
  function viewExplore() { const L0 = L(), l = listed(); return [h("div", { class: "pad" }, h("h2", {}, L0.exploreT), h("p", { class: "sub" }, L0.exploreS), h("div", { class: "chips" }, Object.keys(FILTERS).filter((k) => k === "tutto" || k === "match" || TRIP.places.some((p) => !p.hidden && FILTERS[k](p))).map((k) => btn(L0.filters[k], () => { S.filter = k; active = null; render(); $("#pbody").scrollTop = 0; frameAll(); }, "", { "aria-pressed": S.filter === k, "data-f": "f" + k }))), h("ul", { class: "cards" }, l.length ? l.map(card) : h("li", { class: "card" }, L0.none)))]; }
  function peek(id) { active = id; openSheet(nm(id), null, h("ul", { class: "cards solo" }, card(P(id)))); stage(); Stage.go(xy(id)); }

  /* --- mappa: che cosa mostrare --- */
  const unpoly = (s) => Live.unpoly(s, 5), path = (i, j) => { if (T.paths && T.paths["o" + i + "_" + j]) return unpoly(T.paths["o" + i + "_" + j]); const p = T.paths && (T.paths[i + "_" + j] || T.paths[j + "_" + i]); if (!p) return null; const c = unpoly(p); return T.paths[i + "_" + j] ? c : c.reverse(); };
  const legCache = new Map();
  function legsOf(d, r) {
    const f = V.frames[d], k = d + f.from + r.stops.map((s) => s.id + s.leg.mode + E.slotOf(s.start)).join() + f.to, c = legCache.get(k); if (c) return c; const out = [];
    const line = (a, b, g, t) => {
      if (g.mode === "same" || a === b) return; const i = P(a).ix, j = P(b).ix, walk = (x, y, p) => { const q = p || [x, y]; if (q.length > 1) out.push({ m: "walk", c: q }); };
      if (g.mode === "walk") return walk(xo(a), xy(b), path(i, j)); if (g.mode === "taxi") return out.push({ m: "taxi", c: path(i, j) || [xo(a), xy(b)] }); const v = lineOf(d, E.options(a, b, d, t), t); if (!v) return out.push({ m: "pt", c: [xo(a), xy(b)] });
      let at = xo(a), pk = P(a).out ? "o" + i : i; v.forEach((x) => { const c2 = unpoly(T.geo[x[3]]), q = pk != null && T.acc && T.acc[pk + "_" + x[1]]; walk(at, c2[0], q ? unpoly(q) : null); out.push({ m: "pt", c: c2 }); at = c2[c2.length - 1]; pk = null; }); const z = v[v.length - 1], q = T.acc && T.acc[j + "_" + z[2]]; walk(at, xy(b), q ? unpoly(q).reverse() : null);
    };
    let from = f.from, end = f.start; r.stops.forEach((s) => { const at = P(s.id).at || s.id; line(from, at, s.leg, s.start - s.leg.min); if (P(at).ride) out.push({ m: "pt", c: unpoly(P(at).ride) }); from = at; end = s.end; }); if (r.stops.length) line(from, f.to, r.back, end); if (legCache.size > 60) legCache.clear(); legCache.set(k, out); return out;
  }
  const pinsOf = (d, r) => r.stops.map((s, i) => ({ id: s.id, c: xy(P(s.id).at || s.id), n: hid(s.item) ? "?" : i + 1, name: label(s.item), start: s.start, day: d, at: P(s.id).at, hid: hid(s.item) })).filter((s) => !s.at && !s.hid);
  const roads = (d, r) => (r.stops.some((s) => hid(s.item)) ? [] : legsOf(d, r));
  function stage(o) {
    if (!Stage.ready || Guide.on) return; const d = S.day, r = E.dayPlan(V, d), legs = roads(d, r), home = nm("hotel");
    if (S.view === "esplora") { const inP = new Set(V.days.flat().filter((x) => !hid(x)).map((x) => x.id)); Stage.show({ mode: "esplora", on: active, places: listed().filter((p) => !p.at).map((p, i) => ({ id: p.id, c: xy(p.id), cat: p.cat, name: nm(p.id), love: V.hearts.some((x) => x.includes(p.id)) || inP.has(p.id), rank: Math.max(0, 30 - i) })), legs: [], home }); }
    else { const p = pinsOf(d, r); Stage.show({ mode: "piano", day: d, on: active, stops: p, past: V.days[d].filter((x) => x.done && !P(x.id).at && !hid(x)).map((x) => ({ id: x.id, c: xy(x.id), name: nm(x.id) })), legs, home, at: active && P(active) && !P(active).at && !hid(find(active)) ? xy(active) : null }); if (o && o.fit) frameDay(p, r); }
  }
  function frameDay(p, r, same) { p = p || pinsOf(S.day, (r = E.dayPlan(V, S.day))); const near = p.filter((s) => !P(s.id).far), n = live(); Stage.frame([...near.map((s) => s.c), Stage.HOME]); if (!S.now && !same) Stage.light(S.day, n && n.day === S.day ? n.t : r.stops.length ? (r.stops.find((s) => s.start >= 780) || r.stops[0]).start : 720); }
  const frameAll = () => Stage.frame(listed().filter((p) => !p.at && !p.far).map((p) => xy(p.id)));
  function focusOn(id, t) { const x = find(id); if (hid(x)) return; Stage.go(xy(P(id).at || id)); if (t != null && !S.now) Stage.light(S.day, t); }
  function toStop(id) { const e = $(`[data-id="${id}"]`, $("#pbody")); if (e) { hold = Date.now() + 900; e.scrollIntoView({ block: wide.matches ? "center" : "start", behavior: still.matches ? "auto" : "smooth" }); } }
  /* scorrendo la giornata la città segue: tappa e luce di quell'ora */
  let st = 0; function onScroll() {
    clearTimeout(st); if (Date.now() < hold || Guide.on || still.matches || (S.view !== "piano" && S.view !== "esplora") || document.body.classList.contains("touring") || (!wide.matches && panel.s === "full")) return;
    st = setTimeout(() => { const b = $("#pbody"), top = b.getBoundingClientRect().top + Math.min(110, b.clientHeight * 0.3), sel = S.view === "piano" ? ".stop" : ".card[data-id]"; if (b.scrollTop < 30) { if (active && openId !== active) { active = null; mark(); if (S.view === "piano") stage({ fit: true }); else { stage(); frameAll(); } } return; } let best = null, m = 1e9; b.querySelectorAll(sel).forEach((e) => { const r = e.getBoundingClientRect(), g = Math.abs(r.top - top) - (r.top < top && r.bottom > top ? 200 : 0); if (g < m) { m = g; best = e; } }); if (!best || best.dataset.id === active) return; active = best.dataset.id; mark(); stage(); if (!P(active).at) focusOn(active, S.view === "piano" ? +best.dataset.t : null); }, 170);
  }
  const mark = () => $("#pbody").querySelectorAll(".stop,.card").forEach((e) => e.classList.toggle("act", e.dataset.id === active));

  /* --- pannello: tre altezze sul telefono, colonna su schermi larghi --- */
  /* la tastiera accorcia la parte visibile; la pagina ingrandita con due dita no: si contano le misure a grandezza naturale. --kb: quanto copre la tastiera */
  let kh = 0; const keyb = (on, k) => { document.body.classList.toggle("typing", on); if (k !== kh) { kh = k; document.documentElement.style.setProperty("--kb", k + "px"); } };
  const panel = { s: "half", y: 0, h: 0 }, EL = $("#panel"), geo = () => { const vv = window.visualViewport, z = vv && vv.scale > 1.02 ? vv.scale : 1, I = z > 1 ? document.documentElement.clientHeight : innerHeight, H = vv ? Math.min(I, Math.round(vv.height * z)) : I, kb = I - H > 120, tab = kb ? 0 : $("#tabs").offsetHeight, top = $("#safe").offsetHeight + 62; keyb(kb, kb ? I - H : 0); return { H, tab, full: top, half: Math.round(H * 0.46), peek: H - tab - $("#phead").offsetHeight }; };
  let pt = 0; function put(y, anim) { const g = geo(), nh = g.H - g.tab - y; clearTimeout(pt); EL.style.transition = anim && !still.matches ? "transform .34s cubic-bezier(.2,.8,.25,1)" : "none"; if (nh > panel.h || !anim) EL.style.height = nh + "px"; EL.style.transform = `translateY(${y}px)`; panel.y = y; if (anim) pt = setTimeout(() => { EL.style.height = nh + "px"; document.documentElement.style.setProperty("--py", g.H - y + "px"); Stage.sleep(panel.s === "full" && !Guide.on); Stage.tidy(); }, 360); panel.h = nh; }
  /* con lo schermo largo il pannello è una colonna intera: la tastiera la segue il browser */
  function dock(s, quiet) { if (s) { panel.s = s; X.pages.seen(); } document.body.classList.toggle("covered", panel.s === "full" && !wide.matches); if (wide.matches) { keyb(false, 0); EL.style.transform = EL.style.height = ""; document.documentElement.style.setProperty("--py", "0px"); Stage.sleep(false); return; } put(geo()[panel.s], !quiet); if (quiet) document.documentElement.style.setProperty("--py", geo().H - panel.y + "px"); }
  function drag() {
    let y0 = 0, p0 = 0, on = false, last = 0, v = 0, lt = 0; const hd = $("#phead");
    hd.addEventListener("pointerdown", (e) => { if (wide.matches) return; y0 = e.clientY; p0 = panel.y; on = false; last = y0; v = 0; lt = e.timeStamp; const mv = (q) => { if (!on && Math.abs(q.clientY - y0) < 7) return; if (!on) { on = true; hd.setPointerCapture(e.pointerId); } const g = geo(); v = (q.clientY - last) / Math.max(1, q.timeStamp - lt); last = q.clientY; lt = q.timeStamp; put(Math.max(g.full, Math.min(g.peek, p0 + q.clientY - y0)), false); }, up = () => { hd.removeEventListener("pointermove", mv); hd.removeEventListener("pointerup", up); hd.removeEventListener("pointercancel", up); if (!on) return; const g = geo(), y = panel.y + v * 190; dock(["full", "half", "peek"].sort((a, b) => Math.abs(g[a] - y) - Math.abs(g[b] - y))[0]); addEventListener("click", stopClick, { capture: true, once: true }); setTimeout(() => removeEventListener("click", stopClick, true), 60); }; hd.addEventListener("pointermove", mv); hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up); });
  }
  const stopClick = (e) => { e.stopPropagation(); e.preventDefault(); };

  /* --- disegno --- */
  let lastDay = -1, lastView = "", lastSig = "";
  function go(v) { const was = S.view; if (look && v !== "piano") { look = null; pull(); } S.view = v; if (v === "noi") bar.className = ""; if (v !== was) { openId = v === "piano" ? openId : null; if (v !== "piano") active = null; } save(); render(); if (v === "noi" && X.pages.tab === "chat") X.pages.end(); else $("#pbody").scrollTop = 0; if (!wide.matches) dock(v === "piano" || v === "esplora" ? "half" : "full"); }
  /* quante cose aspettano me: sulla scheda e sull'icona dell'app */
  const count = () => { const k = sync.props("open").filter((p) => p.by !== role).length + sync.unread(); try { if (navigator.setAppBadge) k ? navigator.setAppBadge(k) : navigator.clearAppBadge(); } catch (e) { /* non c'è */ } return k; };
  function render(moved) {
    if (tongue !== S.lang) { if (tongue) { sos.lang(S.lang); Street.lang(); } tongue = S.lang; } X.pages.mark(); const L0 = L(), pn = $("#pbody"), ae = document.activeElement, f = ae && ae.dataset ? ae.dataset.f : null, top = pn.scrollTop, was = {}, guest = !priv; if (moved && !still.matches) pn.querySelectorAll(".stop").forEach((e) => { was[e.dataset.id] = e.getBoundingClientRect().top; });
    document.documentElement.lang = LANGS[S.lang][1]; if (window.INGRESSO && INGRESSO.lingua) INGRESSO.lingua(S.lang); const todo = count();
    $("#tabs").replaceChildren(...Object.keys(L0.tabs).map((k) => h("button", { type: "button", "aria-current": S.view === k ? "page" : "false", "data-f": "t" + k, onclick: () => (S.view === k && !wide.matches ? dock(panel.s === "full" ? "half" : "full") : go(k)) }, h("span", { class: "ti" }, ico(k), k === "noi" && todo ? h("b", { class: "badge" }, String(todo)) : ""), k === "valigia" && guest ? L0.tabInfo : L0.tabs[k])));
    $("#phead").replaceChildren(h("button", { class: "grab", type: "button", "aria-label": L0.handle, onclick: () => dock(panel.s === "half" ? "full" : "half") }, h("i", {})), nowBar(), S.view === "piano" ? lineTabs() : ""); $("#phead").classList.toggle("bare", S.view !== "piano");
    const body = S.view === "piano" ? viewPlan() : S.view === "esplora" ? viewExplore() : X.pages[S.view](); pn.replaceChildren(...[body].flat(3).filter(Boolean)); pn.scrollTop = top; pn.classList.toggle("chatting", S.view === "noi" && X.pages.tab === "chat"); if (X.pages.after) X.pages.after(S.view);
    if (f) { const e = document.querySelector(`[data-f="${CSS.escape(f)}"]`); if (e) e.focus({ preventScroll: true }); }
    if (moved && !still.matches) pn.querySelectorAll(".stop").forEach((e) => { const o = was[e.dataset.id], n = e.getBoundingClientRect().top; if (o == null) e.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" }); else if (Math.abs(o - n) > 2) e.animate([{ transform: `translateY(${o - n}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.3,1)" }); });
    tools(); const sig = JSON.stringify(V.days[S.day].map((x) => x.id).sort()), fit = lastDay !== S.day || lastView !== S.view || (moved && sig !== lastSig); stage({ fit: fit && S.view === "piano" && !active }); if (fit && S.view === "esplora" && !active) frameAll(); lastDay = S.day; lastView = S.view; lastSig = sig;
  }
  /* --- servizi: bagni, contanti, farmacie, emergenza ---
     durante il viaggio valgono l'ora e la posizione vere; prima di partire, l'ora scelta sulla mappa e il centro della mappa */
  const strati = new WeakSet(), piano = () => { const m = Stage.ready && Stage.map(); if (!m) return null; const s = Servizi.layer(m); if (!strati.has(s)) { strati.add(s); s.on((p) => sos.pick(p)); } return s; };
  const sctx = { lang: S.lang, when: () => { const q = Stage.cur(); return new Date(live() ? U.nowMs() : U.msOf(q.day, q.min)); },
    where: async () => {
      const g = Guide.on && Guide.nav && !Guide.nav.sim && Guide.nav.pos; if (g) return { lon: g[0], lat: g[1], acc: Math.max(5, Guide.nav.acc || 0) };
      let ok = false; try { ok = (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch (e) { /* non si può sapere prima: lo chiede il foglio */ }
      if (ok) { const p = await new Promise((si) => navigator.geolocation.getCurrentPosition(si, () => si(null), { enableHighAccuracy: true, timeout: 9000, maximumAge: 15000 })); if (p) return { lon: p.coords.longitude, lat: p.coords.latitude, acc: p.coords.accuracy }; }
      const m = Stage.ready && Stage.map(), c = m && m.getCenter(); return c ? { lon: c.lng, lat: c.lat, acc: null } : null;
    },
    walk: async (a, l) => { const at = [a, ...l.slice(0, 90)].map((c) => c[0].toFixed(5) + "," + c[1].toFixed(5)).join(";"), j = await Live.get("https://routing.openstreetmap.de/routed-foot/table/v1/driving/" + at + "?sources=0&annotations=duration", 6e5); return l.map((_, i) => (j.durations && j.durations[0][i + 1] != null ? j.durations[0][i + 1] : null)); },
    show: (k, v) => { const s = piano(); if (s) s.show(k, sctx.when(), v); document.body.classList.toggle("servizi", !!k); },
    go: (p) => { Guide.start({ id: "", name: p.name, c: [p.lon, p.lat], via: "", goal: null, gq: p.lat + "," + p.lon }); }, close: () => { if (!Guide.on) stage(); } };
  let sos = null, sosB = null, tongue = ""; const sosBtn = () => Servizi.button(sctx);
  /* pulsanti sulla mappa e orologio della luce */
  function tools() {
    const L0 = L(), b = (k, i, t, fn, on) => h("button", { class: "round", type: "button", "aria-label": t, title: t, "aria-pressed": on == null ? null : on, "data-f": "k" + k, onclick: fn }, ico(i)), tour = document.body.classList.contains("touring");
    $("#tools").replaceChildren(sosB, b("set", "gear", L0.tools, () => X.pages.settings()), b("fly", tour ? "stop" : "fly", tour ? L0.stopFly : L0.fly, fly, tour), b("now", "live", L0.now, toggleNow, S.now), b("d3", "cube", S.flat ? L0.d3 : L0.d2, () => { Stage.flat(!S.flat); tools(); }, !S.flat), b("me", "me", L0.locate, locate)); clockFace();
  }
  function clockFace(c) { c = c || Stage.cur(); const L0 = L(), n = c.min < 452 || c.min >= 963; $("#clock").replaceChildren(ico(n ? "moon" : "sun"), h("b", {}, hm(c.min)), h("span", {}, L0.short[c.day] || "")); $("#hour").setAttribute("aria-label", L0.light); $("#clock").setAttribute("aria-label", L0.light + ": " + hm(c.min)); const r = $("#hour"); if (document.activeElement !== r) r.value = Math.max(360, c.min < 300 ? c.min + 1440 : c.min); }
  function fly() { if (document.body.classList.contains("touring")) return Stage.stopTour(); const r = E.dayPlan(V, S.day), p = pinsOf(S.day, r); if (!p.length || !Stage.ready) return; S.view = "piano"; openId = null; render(); if (!wide.matches) dock("peek"); const cap = $("#caption"); Stage.tour(p, (i) => { active = p[i].id; mark(); Stage.show({ mode: "piano", day: S.day, on: active, stops: p, legs: roads(S.day, r), home: nm("hotel"), at: p[i].c }); cap.replaceChildren(h("b", {}, hm(p[i].start)), h("span", { class: "plate" }, p[i].name), h("p", {}, tx(p[i].id).why || "")); cap.hidden = false; }); tools(); }
  function toggleNow() { S.now = !S.now; save(); Stage.live(S.now); tools(); if (!S.now) frameDay(); }
  let wid = null, wt = 0; function locate() { if (!navigator.geolocation) return toast(L().gps.gps); clearTimeout(wt); if (wid != null) navigator.geolocation.clearWatch(wid); let first = true; wid = navigator.geolocation.watchPosition((p) => { if (Guide.on) return; const c = [p.coords.longitude, p.coords.latitude]; Stage.mine(c, p.coords.heading); if (first) { first = false; Stage.go(c, { zoom: 16, bearing: 0 }); } }, (e) => toast(L().gps[e.code === 1 ? "permesso" : "gps"]), { enableHighAccuracy: true, timeout: 15000 }); wt = setTimeout(() => { if (wid != null) { navigator.geolocation.clearWatch(wid); wid = null; if (!Guide.on) Stage.mine(null); } }, 180000); }

  /* previsioni vere, quando c'è rete */
  const snowy = () => { if (wx && wx.some((x) => x.snow)) Stage.snow(0.55); };
  async function weather() {
    try { const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=47.4979&longitude=19.0402&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum,sunset&timezone=Europe%2FBudapest&start_date=${U.DAYS[0]}&end_date=${U.DAYS[U.DAYS.length - 1]}`); if (!r.ok) return; const q = (await r.json()).daily; wx = q.time.map((_, i) => ({ hi: Math.round(q.temperature_2m_max[i]), lo: Math.round(q.temperature_2m_min[i]), p: q.precipitation_probability_max[i] || 0, snow: q.snowfall_sum[i] > 0, sun: q.sunset[i].slice(11, 16) })); if (wx.some((x) => !isFinite(x.hi) || x.hi === null)) wx = null; snowy(); calm(); } catch (e) { /* senza rete si fa a meno */ }
  }

  /* --- notizie dall'altro telefono --- */
  let known = null, rt = 0; const keep = () => { known = { p: Object.fromEntries(sync.props().map((p) => [p.id, p])), paired: sync.paired(), A: clean(sync.agreed()), v: sync.D.pv }; };
  /* quello che l'altra persona ha cambiato senza chiedere, a parole: durate, mezzi, prenotazioni, ore della giornata, e la tappa che si sposta di più. I segni di servizio non si raccontano */
  function told(P0, P1) {
    const n = live(), o = Sync.diff(P0, P1), a = times(P0), b = times(P1), t = {}, l = []; o.put.forEach((p) => ["done", "t0", "t1", "vf", "sur"].forEach((k) => { delete p.x[k]; })); o.put = o.put.filter((p) => p.d != null || Object.keys(p.x).length > 1);
    for (const i in o.frames) { const f = o.frames[i]; if ("s0" in f || (n && +i <= n.day)) delete f.start; delete f.from; delete f.s0; if (!Object.keys(f).length) delete o.frames[i]; }
    /* una sorpresa resta tale anche nella notizia */ const at = (id) => P1.days.flat().find((x) => x.id === id); o.put.forEach((p) => { const x = at(p.x.id); if (x && x.sur) p.x.sur = x.sur; if (b[p.x.id]) t[p.x.id] = b[p.x.id].t; }); const own = new Set(o.rm.concat(o.put.map((p) => p.x.id))), g = (id) => Math.abs(a[id].t - b[id].t), far = Object.keys(b).filter((id) => a[id] && !own.has(id) && a[id].d === b[id].d && g(id) >= 20 && !hid(find(id)) && P(id).cat !== "noi").sort((x, y) => g(y) - g(x))[0];
    if (!Sync.empty(o)) l.push(X.pages.brief({ st: "", ops: o, was: Sync.snap(P0, o), t })); if (far) l.push(L().shifted(nm(far), hm(b[far].t))); const old = outs(P0); l.push(...outs(P1).filter((id) => !old.includes(id)).slice(0, 2).map((id) => sunk(at(id)))); const f = o.put[0] || {}, day = f.d != null ? f.d : f.x && b[f.x.id] ? b[f.x.id].d : far ? b[far].d : +Object.keys(o.frames)[0]; return { text: l.join(dot()), day: day >= 0 ? day : S.day };
  }
  function onSync(kind, x) {
    if (!V) return;
    if (kind === "piano") {
      const k = known; pull(); keep(); if (sync.D.keys.tt) Stage.key(sync.D.keys.tt);
      if (k) {
        let say = "", see = null, P0 = k.A; if (known.paired && !k.paired) say = L().tJoin(other());
        for (const id in known.p) {
          const a = k.p[id], b = known.p[id], shut = a && a.st === "open" && b.st !== "open"; if (shut && b.st === "ok") P0 = Sync.apply(P0, b.ops);
          if (b.by !== role && b.st === "open" && (!a || a.at !== b.at)) { say = L().tProp(other(), X.pages.brief(b)); see = () => go("noi"); } else if (b.by === role && shut && b.st !== "back" && b.who === sync.other()) { say = (b.st === "ok" ? L().tAcc : L().tRef)(other()) + ": " + X.pages.brief(b); see = null; }
        }
        if (!say && k.paired && x === sync.other() && k.v === known.v) { const t = told(P0, known.A); if (t.text) { say = L().tDid(other(), t.text); if (S.view !== "piano" || S.day !== t.day) see = () => { S.day = t.day; go("piano"); }; } }
        /* durante la navigazione «Vedi» aprirebbe una pagina coperta dalla guida: resta la notizia, e il numero sulla scheda aspetta */
        if (say) toast(say, see && !Guide.on && L().see, see, see && Guide.on ? 7000 : 0);
      }
    }
    else if (kind === "mio") { keep(); return; } else if (kind === "chat") { if (x && !(chatSeen() && X.pages.low())) toast(L().tMsg(other(), X.pages.said(x)), L().see, () => { if (Guide.on) return X.pages.letters(); X.pages.tab = "chat"; go("noi"); X.pages.end(); }); }
    else if (kind === "posizione") { theirs(); if (S.view !== "noi") return; }
    clearTimeout(rt); rt = setTimeout(() => { if (!busyTyping()) render(kind === "piano"); else X.pages.soft(); }, 120);
  }
  const busyTyping = () => { const a = document.activeElement; return a && a.dataset && a.dataset.keep === "1"; };
  /* mentre si scrive non si ridisegna niente: il campo perderebbe la parola cinese a metà e, su iPhone, la tastiera */
  const calm = () => (busyTyping() ? X.pages.soft() : render());
  /* la chat si vede davvero: non sotto la navigazione, non col pannello abbassato */
  const chatSeen = () => S.view === "noi" && X.pages.tab === "chat" && !document.hidden && !Guide.on && (wide.matches || panel.s !== "peek");
  /* dov'è l'altra persona. I telefoni smettono di mandarlo appena si spegne lo schermo: il segno dice da quanto, dopo 10 minuti sbiadisce e dopo 45 sparisce */
  const spot = () => { const q = sync.loc[sync.other()]; if (!q || !Array.isArray(q.x) || q.x.length !== 2 || !q.x.every(Number.isFinite) || Math.abs(q.x[0]) > 180 || Math.abs(q.x[1]) > 90) return null; const m = Math.max(0, Math.floor((Date.now() - q.t) / 6e4)); return m < 45 ? { x: q.x, t: q.t, m } : null; };
  let was0 = false; function theirs() {
    const q = spot(); if (was0 && !q && S.view === "noi") setTimeout(calm); was0 = !!q; if (!q) return Stage.theirs(null); Stage.theirs(q.x, [...other()][0].toUpperCase()); const e = $(".who.theirs"), t = q.m < 1 ? L().nowTag : L().ago(dur(q.m)); if (!e) return;
    e.classList.toggle("old", q.m >= 10); e.dataset.age = t; e.setAttribute("role", "img"); e.setAttribute("aria-label", other() + ", " + t);
  }

  async function start() {
    const C = window.CHIAVI, hash = new URLSearchParams(C ? "" : location.hash.slice(1)), k = C ? C.k : hash.get("k") || S.key, r = C ? C.r : hash.get("r") || S.room; if (!(await openTrip(r))) return X.pages.locked(); if (k && TRIP.blob) { priv = await unlock(k); if (priv) S.key = C ? null : k; } role = priv ? "a" : "b"; if (r && /^[\w-]{20,60}$/.test(r)) S.room = r; save();
    if (location.hash && !ios) history.replaceState(null, "", location.pathname + location.search); if (!ios && location.protocol !== "file:") document.head.append(h("link", { rel: "manifest", href: "manifest.webmanifest" }));
    E = Engine.create({ places: TRIP.places.map((p) => (priv && priv.two && priv.two[p.id] != null ? { ...p, two: priv.two[p.id] } : p)), travel: TRIP.travel }); T = TRIP.travel; if (!L().tabs[S.view]) S.view = "piano"; const n = live(); if (n) S.day = n.day; S.now = false;
    sync = Sync.make({ room: S.room, me: role, store: U.box("lanterna.sync"), on: onSync }); const seed = !S.room && hash.get("p") && E.decode(hash.get("p"), TRIP.plan); Object.assign(X, { E, T, sync, role, priv: () => priv, V: () => V, A: () => A, P, nm, tx, xy, other, hid, label, times, find, commit, toast, openSheet, sheet, opt, ext, btn, priceTxt, hoursTxt, add, go, render, pull, toStop, where, card, cheapSheet, patch, guide, photos, dock, panel, hearts, clean, ops: opsOf, shown, freeze, calm, count, chatSeen, spot, theirs, open: (id) => { openId = active = id; } }); Object.defineProperty(X, "look", { configurable: true, get: () => look, set: (v) => { look = v; pull(); } });
    await sync.start(seed || TRIP.plan); pull(); keep(); const hello = !S.hello; if (S.name || (priv && priv.names)) { const w = sync.who(role) || {}, nx = { name: S.name || w.name || "", ...(priv && priv.names ? { you: priv.names.b } : {}), lang: S.lang }; if (Object.keys(nx).some((q) => nx[q] !== w[q])) sync.profile(nx); }
    const beat = () => { const w = sync.who(role); if (!document.hidden && !hello && (!w || !w.on || Date.now() - w.on > 6e5)) sync.profile({ on: Date.now() }); }; setTimeout(beat, 4000); setInterval(beat, 6e5); addEventListener("online", () => { sync.wake(); calm(); }); addEventListener("offline", calm); /* al cambio di giorno il piano mostra quello nuovo */
    let ld = n ? n.day : -1; const roll = () => { const m = live(); if (!m || sheet.open || Guide.on || busyTyping()) return; const on = m.day !== ld; if (on) { ld = S.day = m.day; openId = active = null; save(); } if (on || S.view === "piano") render(); };
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { sync.wake(); beat(); roll(); theirs(); X.pages.seen(); fresh(); } });
    sos = Servizi.panel(document.body, sctx); sosB = sosBtn(); drag(); render(); dock(S.view === "piano" || S.view === "esplora" ? "half" : "full", true); $("#pbody").addEventListener("scroll", onScroll, { passive: true }); 
    /* tastiera, telefono girato, telefono aperto o chiuso: il pannello si rimisura e il campo in cui si scrive resta in vista (quello della chat è già in fondo). Se cambia la larghezza la mappa si inquadra di nuovo, a misure ferme */
    let iw = innerWidth, ft = 0; const refit = () => { if (Guide.on || document.body.matches(".greeting,.touring") || (!wide.matches && innerHeight < 420)) return; const x = active && P(active); x && !P(active).at && !hid(find(active)) ? Stage.go(xy(active)) : S.view === "esplora" ? frameAll() : frameDay(null, null, true); };
    const fitted = () => { dock(null, true); if (innerWidth !== iw && !(window.visualViewport && visualViewport.scale > 1.02)) { iw = innerWidth; clearTimeout(ft); ft = setTimeout(refit, 350); } if (!document.body.classList.contains("typing")) return; scrollTo(0, 0); const e = document.activeElement, box = e && e.dataset && e.dataset.f !== "say" && e.closest("#hello, dialog, #pbody"); if (box) box.scrollTop += e.getBoundingClientRect().top - box.getBoundingClientRect().top - 70; };
    addEventListener("resize", fitted); if (window.visualViewport) visualViewport.addEventListener("resize", fitted); wide.addEventListener("change", () => { dock(S.view === "piano" || S.view === "esplora" ? "half" : "full", true); render(); });
    const hour = $("#hour"); $("#clock").onclick = () => { const o = document.body.classList.toggle("lighting"); if (o) hour.focus({ preventScroll: true }); }; hour.oninput = () => { if (S.now) toggleNow(); const v = +hour.value; Stage.light(v >= 1440 ? Math.min(3, S.day) : S.day, v % 1440 || 0, true); };
    /* la mappa può arrivare tardi, con la rete lenta: tutto il resto non la aspetta */
    Object.assign(Stage.on, { ok: () => { $("#mapmsg").hidden = true; if (sync.D.keys.tt) Stage.key(sync.D.keys.tt); Stage.wake(20000); snowy(); theirs(); if (!hello || S.hello) { stage({ fit: true }); if (hello) Stage.dive().then(() => frameDay()); } }, light: clockFace, tour: () => { $("#caption").hidden = true; tools(); if (!wide.matches) dock("half"); }, fail: () => { const p = $("#mapmsg"); p.textContent = L().mapOff; p.hidden = false; }, live: (o) => { toast(o.ok ? L().liveOk(o) + (o.traffic || sync.D.keys.tt ? "" : " " + L().noTraffic) : L().liveBad); Stage.on.live = null; }, lost: () => {} });
    Street.init({ signs: () => TRIP.places.filter((p) => p.sign).map((p) => ({ id: p.id, n: p.sign[0], c: p.sign[1], lon: p.lon, lat: p.lat })), fleet: () => Stage.fleet(), stops: (d) => pinsOf(d, E.dayPlan(V, d)).map((p) => ({ c: p.c, n: p.name })), light: (d, m) => { if (!Guide.on) Stage.light(Math.min(3, d), m % 1440, true); }, sleep: (v) => Stage.sleep(v), closed: () => { if (Guide.on) Guide.unstreet(); else stage(); } });
    Guide.init({ extra: sosBtn, key: () => sync.D.keys.tt || "", maxWalk: () => V.prefs.maxWalk || 20, late: (eta, id) => { const m = live(), t = toMin(clock(eta)); Guide.stop(); if (m) replan(m.day, m.t, id, t < 300 ? t + 1440 : t); }, ended: () => { if (!wide.matches) dock("half"); stage(); frameDay(); X.pages.seen(); offer(); }, preview: (g) => guide(g.d, g.s, g.from, true) });
    const n0 = live(), first = E.dayPlan(V, S.day).stops[0]; if (hello) X.pages.hello(() => { S.hello = true; save(); render(); Stage.dive().then(() => frameDay()); beat(); });
    Stage.init({ day: S.day, min: n0 ? n0.t % 1440 : first ? 990 : 720, globe: hello && !still.matches, pick: (id) => { S.view = "piano"; openId = active = id; render(); if (!wide.matches && panel.s !== "half") dock("half"); const w = where(id); focusOn(id, w && w.t); toStop(id); }, peek, home: () => openSheet(nm("hotel"), P("hotel").addr, h("div", { class: "row" }, btn([ico("up"), L().navigate], () => { sheet.close(); Guide.start({ id: "hotel", name: nm("hotel"), c: xy("hotel"), via: "", goal: null, gq: P("hotel").gq }); }, "main"), eye("hotel", true), ext(photos("hotel"), L().photos))) });
    weather(); setInterval(() => { roll(); theirs(); offer(); }, 60000); sworn(); X.up = true; if (window.CHIAVI) Accesso.init({ sync, toast, other, lang: () => S.lang, busy: () => Guide.on, guestLang: () => (sync.who(sync.other()) || {}).lang });
  }
  X.start = start; return X;
})();
