/* Le altre schermate: Noi due (proposte e chat), Prenota, Valigia, impostazioni, benvenuto. */
(() => {
  "use strict";
  const { $, h, ico, S, save, L, com, hm, dur, eur, eur2, clock, ios } = U, X = window.App, Pg = X.pages, btn = (...a) => X.btn(...a), ext = (...a) => X.ext(...a); Pg.tab = "prop";
  const swc = (on, t, s, fn, f) => h("label", { class: "check sw" }, h("input", { type: "checkbox", role: "switch", checked: !!on, "data-f": f, onchange: (e) => fn(e.target.checked) }), h("span", {}, h("b", {}, t), s ? h("small", {}, s) : ""));
  const share = () => location.origin + location.pathname + "#r=" + S.room, localOnly = () => location.protocol === "file:" || /^(localhost|127\.)/.test(location.hostname), wa = (t) => "https://wa.me/?text=" + encodeURIComponent(t);

  /* --- che cosa cambia una proposta, detto a parole --- */
  /* aperta: si confronta con il piano concordato di adesso. Già decisa: con com'erano le cose quel giorno (was) e gli orari letti allora (t) */
  function lines(p) {
    const { A, E, nm, times } = X, L0 = L(), open = p.st === "open", o = open ? X.ops(p) : p.ops, out = [], at = open ? {} : (p.was && p.was.s) || {}, fr = open ? A().frames : (p.was && p.was.f) || {}, t = { ...p.t }; if (open) { A().days.forEach((l, d) => l.forEach((x) => { at[x.id] = { d, x }; })); const Q = times(X.shown(p.id)); for (const id in Q) t[id] = Q[id].t; }
    const known = (id) => E.P[id], put = o.put.filter((q) => known(q.x.id)).map((q) => { const a = at[q.x.id]; return { id: q.x.id, a, g: q.x, d: q.d != null ? q.d : a && a.d, to: q.d != null && !(a && a.d === q.d), x: { ...(a ? a.x : {}), ...q.x } }; }), rm = o.rm.filter(known), w = (q) => { const m = t[q.id] != null ? t[q.id] : q.x.pin, d = L0.short[q.d] || ""; return m != null ? L0.when(d, hm(m)) : d; }, gone = (id) => X.label({ ...(at[id] ? at[id].x : {}), id });
    const one = put[0]; if (rm.length === 1 && put.length === 1 && one.to && !one.a && at[rm[0]] && at[rm[0]].d === one.d && !X.hid(one.x)) return [L0.op.swap(gone(rm[0]), nm(one.id), w(one))];
    for (const q of put) {
      const n = nm(q.id), g = q.g, len = (x) => out.push(L0.op.len(n, x)), k = out.length; if (X.hid(q.x)) { out.push(L0.op.surprise(w(q))); continue; } if (q.to) { out.push(q.a ? L0.op.move(n, w(q)) : L0.op.add(n, w(q))); continue; }
      if ("booked" in g) len(g.booked ? L0.booked : L0.unbooked); else if ("pin" in g) g.pin != null ? out.push(L0.op.time(n, hm(g.pin))) : len(L0.loose);
      if (g.dur) len(dur(g.dur)); if (g.as) len(L0.role[g.as]); if (g.via) len(L0.opt[g.via]); if (out.length === k) len(w(q));
    }
    rm.forEach((id) => out.push(L0.op.rm(gone(id)))); for (const i in o.frames) { const f = { ...fr[i], ...o.frames[i] }; if (("start" in o.frames[i] || "end" in o.frames[i]) && f.start != null && f.end != null) out.push(L0.op.hours(L0.short[i], hm(f.start), hm(f.end))); }
    if (o.prefs && o.prefs.maxWalk) out.push(L0.op.len(L0.maxWalk, dur(o.prefs.maxWalk))); if (o.prefs && "taxi" in o.prefs) out.push(L0.op.len(L0.taxiPref, L0.taxiO[o.prefs.taxi || ""]));
    const news = o.put.length - put.length + o.rm.length - rm.length; if (news) out.push(L0.newer(news)); return out.length ? out : [L0.saved];
  }
  Pg.brief = (p) => { const l = lines(p); return l[0] + (l.length > 1 ? com() + L().op.more(l.length - 1) : ""); };
  function effects(p) {
    const { E, A, priv, nm, times } = X, L0 = L(), P0 = A(), Q = X.shown(p.id), o = X.ops(p), a = E.costs(P0), b = E.costs(Q), ta = times(P0), tb = times(Q), mine = new Set([...o.rm, ...o.put.map((q) => q.x.id)]), out = [], sum = (V, k) => V.days.reduce((s, _, d) => s + (E.dayPlan(V, d)[k] || 0), 0), road = sum(Q, "travel") - sum(P0, "travel"), each = b.guest - a.guest, treat = b.treat - a.treat;
    if (Math.abs(road) >= 8) out.push(L0.ef.road(dur(Math.abs(road)), road > 0)); if (Math.abs(each) >= 1) out.push(L0.ef.money(eur(Math.abs(each)), each > 0)); if (priv() && Math.abs(treat) >= 2) out.push(L0.food + ": " + (treat > 0 ? "+" : "-") + eur(Math.abs(treat)));
    const hidden = (id) => { for (const d of Q.days) for (const x of d) if (x.id === id) return X.hid(x); return false; }; Object.keys(tb).filter((id) => ta[id] && !mine.has(id) && ta[id].d === tb[id].d && Math.abs(ta[id].t - tb[id].t) >= 20 && !hidden(id) && E.P[id].cat !== "noi").sort((x, y) => Math.abs(tb[y].t - ta[y].t) - Math.abs(tb[x].t - ta[x].t)).slice(0, 2).forEach((id) => out.push(L0.ef.moved(nm(id), hm(ta[id].t), hm(tb[id].t))));
    Q.days.forEach((_, d) => { const old = new Set(E.dayPlan(P0, d).dropped); E.dayPlan(Q, d).dropped.filter((id) => !old.has(id)).forEach((id) => out.push(L0.ef.drops(hidden(id) ? L0.surprise : nm(id)))); }); return out.length ? out : [L0.ef.none];
  }
  /* insieme alla risposta si salvano gli orari che si leggono adesso, per raccontarla anche dopo */
  const decide = (id, ok, how) => {
    const p = X.sync.props("open").find((q) => q.id === id), t = {}; X.look = null; if (!p) return X.render(true); if (ok) X.freeze(p); const tb = X.times(X.shown(id)); X.ops(p).put.forEach((q) => { const z = tb[q.x.id]; if (z) t[q.x.id] = z.t; });
    X.sync.answer(id, ok, how, t); X.pull(); X.render(true); X.toast(ok ? L().saved : L().st.no(L().you));
  };
  function propCard(p) {
    const { sync, role, other } = X, L0 = L(), mine = p.by === role, l = lines(p), see = btn(L0.seeMap, () => { const o = X.ops(p), q = o.put[0], id = q ? q.x.id : o.rm[0], d = q && q.d != null ? q.d : id ? X.A().days.findIndex((l) => l.some((x) => x.id === id)) : +Object.keys(o.frames)[0]; X.look = p.id; if (d >= 0) S.day = d; X.go("piano"); });
    return h("li", { class: "prop" + (mine ? " mine" : "") }, h("ul", { class: "ops" }, l.slice(0, 5).map((x) => h("li", {}, x)), l.length > 5 ? h("li", {}, L0.op.more(l.length - 5)) : ""), h("p", { class: "sub" }, effects(p).join(" · ")), h("div", { class: "row" }, mine ? [see, btn(L0.withdraw, () => { sync.withdraw(p.id); X.pull(); X.render(true); }), btn(L0.together, () => decide(p.id, true, "insieme"))] : [btn([ico("check"), L0.accept], () => decide(p.id, true), "main"), btn(L0.refuse, () => decide(p.id, false)), see]));
  }
  Pg.lookBox = (id) => { const p = X.sync.props().find((q) => q.id === id), L0 = L(), mine = p.by === X.role; return h("section", { class: "box note" }, h("p", {}, h("b", {}, L0.previewing)), h("p", {}, Pg.brief(p)), h("div", { class: "row" }, mine ? "" : [btn([ico("check"), L0.accept], () => decide(id, true), "main"), btn(L0.refuse, () => decide(id, false))], btn(L0.undoPrev, () => { X.look = null; X.render(true); }))); };

  /* --- chat --- */
  const inp = h("input", { type: "text", class: "say", "data-f": "say", "data-keep": "1", autocomplete: "off", enterkeyhint: "send", maxlength: 600 }); 
  /* gap: quanto manca al fondo. Chi rilegge i messaggi vecchi resta dov'è; chi è in fondo ci resta, anche quando si apre la tastiera o il pannello cambia altezza. base: da dove parte l'elenco; pos: lo scorrimento che conosciamo, se è diverso l'hanno mosso le dita */
  const box = $("#pbody"), talking = () => S.view === "noi" && Pg.tab === "chat", say = (x) => { gap = 0; X.sync.say(x); }; let gap = 0, base = 0, tall = 0, pos = 0, inChat = false; const put = (y) => { tall = box.clientHeight; box.scrollTop = y; pos = box.scrollTop; }, left = () => { gap = box.scrollHeight - pos - tall; };
  const hold = () => { if (inChat && talking()) put(box.scrollHeight - box.clientHeight - gap); }, bottom = () => { gap = 0; if (talking()) put(box.scrollHeight); }, stay = (y) => { put(y); left(); };
  /* se è cambiata l'altezza lo scorrimento l'ha fatto il browser, non le dita: si torna dov'eravamo */
  Pg.mark = () => { if (!inChat || !talking()) return; if (box.clientHeight !== tall) return hold(); if (box.scrollTop !== pos) { pos = box.scrollTop; left(); } };
  Pg.low = () => gap < 80; Pg.end = bottom; Pg.seen = () => { if (!X.chatSeen() || !Pg.low() || !X.sync.unread()) return; X.sync.read(); const k = X.count(), b = $("#tabs .badge"), c = $('[data-f="gchat"] .badge'); if (b) k ? (b.textContent = k) : b.remove(); if (c) c.remove(); };
  box.addEventListener("scroll", () => { Pg.mark(); Pg.seen(); }, { passive: true }); new ResizeObserver(hold).observe(box);
  const send = () => { const t = inp.value.trim(); if (!t) return; inp.value = ""; say({ text: t }); }; inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } });
  Pg.said = (m) => (m.q ? L().q[m.q] || "" : m.pl ? (X.E.P[m.pl] ? X.nm(m.pl) : "") : m.text || "");
  /* il traduttore del telefono, se c'è; altrimenti il sito di Google, che legge il messaggio: la prima volta lo si dice */
  async function translate(m, el) {
    const from = (X.sync.who(X.sync.other()) || {}).lang || "en", bcp = { it: "it", en: "en", zh: "zh-Hant" }; try { if (window.Translator) { const o = { sourceLanguage: bcp[from], targetLanguage: bcp[S.lang] }; if ((await Translator.availability(o)) !== "unavailable") { const t = await Translator.create(o); el.replaceChildren(await t.translate(m.text)); if (Pg.low()) bottom(); return; } } } catch (e) { /* si passa al sito */ }
    const L0 = L(), url = "https://translate.google.com/?sl=auto&tl=" + { it: "it", en: "en", zh: "zh-TW" }[S.lang] + "&op=translate&text=" + encodeURIComponent(m.text); if (S.gt) return void open(url, "_blank", "noopener");
    X.openSheet(L0.trans, null, h("p", {}, L0.transS), h("div", { class: "row" }, h("a", { class: "btn main", href: url, target: "_blank", rel: "noopener noreferrer", onclick: () => { S.gt = true; save(); X.sheet.close(); } }, L0.transG)));
  }
  function bubbles() {
    const { sync, role } = X, L0 = L(), all = sync.msgs.map((m) => ({ at: m.at, m })).concat(sync.props().filter((p) => p.st === "ok" || p.st === "no").map((p) => ({ at: p.at, p }))).sort((a, b) => a.at - b.at); let day = ""; if (Pg.low()) base = Math.max(0, all.length - 120);
    return all.slice(base).map(({ at, m, p }) => {
      const d = new Date(at).toLocaleDateString(LANGS[S.lang][1], { day: "numeric", month: "long" }), sep = d !== day ? h("li", { class: "sys" }, d) : ""; day = d; if (p) return [sep, h("li", { class: "sys" }, (p.how === "insieme" ? L0.st.both : L0.st[p.st](p.who === role ? L0.you : X.other())) + ": " + Pg.brief(p))];
      const mine = m.f === role, body = h("p", {}, Pg.said(m)); return [sep, h("li", { class: "msg" + (mine ? " mine" : "") }, m.pl && X.E.P[m.pl] ? h("button", { class: "opt", type: "button", onclick: () => X.openSheet(X.nm(m.pl), null, h("ul", { class: "cards solo" }, X.card(X.P(m.pl)))) }, h("b", {}, X.nm(m.pl)), h("small", {}, X.tx(m.pl).why || "")) : body, h("small", {}, clock(at), sync.pending(m.id) ? " · " + L0.waiting : "", !mine && m.text ? h("button", { type: "button", onclick: () => translate(m, body) }, L0.trans) : ""))];
    });
  }
  function chat() {
    const L0 = L(), list = h("ul", { class: "msgs", "aria-live": "polite" }, bubbles()); inp.placeholder = L0.write; inp.setAttribute("aria-label", L0.write);
    const pick = () => { const ids = [...new Set([...X.V().days.flat().filter((x) => !X.hid(x)).map((x) => x.id), ...X.V().hearts.flat()])].filter((id) => X.P(id).cat !== "noi"); X.openSheet(L0.place, null, h("div", { class: "list" }, ids.map((id) => X.opt(X.nm(id), X.tx(id).why, () => { X.sheet.close(); say({ pl: id }); })))); };
    return [list, h("div", { class: "write" }, h("div", { class: "chips" }, btn([ico("pin"), L0.place], pick), Object.keys(L0.q).map((k) => btn(L0.q[k], () => say({ q: k })))), h("div", { class: "in" }, inp, h("button", { class: "round go", type: "button", "aria-label": L0.send, onclick: send }, ico("send"))))];
  }
  Pg.soft = () => { Pg.mark(); const s = $(".status"), l = $(".msgs"), top = box.scrollTop, k = Pg.low(); if (s) s.replaceWith(state()); if (!l || !talking()) return; l.replaceChildren(...bubbles().flat().filter(Boolean)); if (k) bottom(); else stay(top); Pg.seen(); };
  Pg.after = (v) => { const k = v === "noi" && Pg.tab === "chat"; if (k && (!inChat || Pg.low())) bottom(); else if (k) stay(box.scrollTop); inChat = k; Pg.seen(); };
  /* durante la navigazione i messaggi nuovi si leggono in un foglio e la guida resta accesa */
  Pg.letters = () => { const { sync, role } = X, q = sync.fresh(), l = q.length ? q : sync.msgs.filter((m) => m.f !== role).slice(-1); X.openSheet(X.other(), null, l.map((m) => h("p", {}, Pg.said(m), " ", h("small", { class: "sub" }, clock(m.at))))); sync.read(); };

  /* --- mostrare dove sono, solo se lo chiedo e per un'ora --- */
  let gps = null, until = 0, et = 0; const sharing = () => gps != null && Date.now() < until;
  function shareLoc(on) {
    const off = () => { clearTimeout(et); if (gps != null) navigator.geolocation.clearWatch(gps); gps = null; }; off(); if (!on) { X.sync.here({ end: 1, t: Date.now() }); return X.calm(); } if (!navigator.geolocation) { X.toast(L().gps.gps); return X.render(); } until = Date.now() + 36e5; et = setTimeout(() => shareLoc(false), 36e5); let last = 0;
    gps = navigator.geolocation.watchPosition((p) => { if (!sharing()) return shareLoc(false); if (Date.now() - last < 12000) return; last = Date.now(); X.sync.here({ x: [+p.coords.longitude.toFixed(5), +p.coords.latitude.toFixed(5)], t: last }); }, (e) => { if (last && e.code !== 1) return; off(); X.toast(L().gps[e.code === 1 ? "permesso" : "gps"]); X.calm(); }, { enableHighAccuracy: true, maximumAge: 10000 }); X.render();
  }

  /* --- vista: noi due --- */
  /* il link apre tutto, piano e messaggi: si manda con il foglio di condivisione del telefono e non passa mai dentro l'indirizzo di un altro sito */
  function invite() {
    if (window.CHIAVI) return Accesso.invite();
    const L0 = L(), url = share(), n = X.other(), text = "I made something for our days in Budapest: a plan with a live map, and you can change anything you like. It's just for the two of us, open it on your phone:\n\n我做了一個我們布達佩斯行程的 App，地圖和時間都可以隨你改。只給我們兩個人用，用手機打開就好：\n\n" + url; const q = qrcode(0, "M"); q.addData(url); q.make(); const pic = h("div", { class: "qr" }); pic.innerHTML = q.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
    const copy = async () => { try { await navigator.clipboard.writeText(url); X.toast(L0.copied); } catch (e) { if ($(".in > input", X.sheet)) return; const i = h("input", { value: url, readonly: true, "aria-label": L0.copy, style: "width:100%" }); $(".in", X.sheet).append(i); i.select(); } }, hand = async () => { try { await navigator.share({ text }); } catch (e) { if (e.name !== "AbortError") copy(); } };
    X.openSheet(L0.sendLink(n), localOnly() ? L0.localS : L0.meetS, pic, h("div", { class: "row" }, navigator.share ? h("button", { class: "btn main", type: "button", onclick: hand }, ico("send"), L0.send) : "", h("button", { class: "btn" + (navigator.share ? "" : " main"), type: "button", onclick: copy }, L0.copy)));
  }
  function nudge() { const host = X.role === "a", k = X.sync.props("open").filter((p) => p.by === X.role).length; return wa(host ? (k ? "I suggested a change to our Budapest plan, have a look when you can" : "I wrote you in our Budapest app") + "\n" + (k ? "我對我們的布達佩斯行程提了一個變更，有空看一下" : "我在我們的布達佩斯 App 留了訊息") : k ? "Ho proposto una modifica al piano di Budapest, dai un'occhiata nell'app / I suggested a change to our Budapest plan" : "Ti ho scritto nell'app di Budapest / I wrote you in our Budapest app"); }
  const state = () => {
    const { sync } = X, L0 = L(), n = X.other(), w = sync.who(sync.other()), old = w && w.on && Date.now() - w.on > 9e5;
    const t = !S.room ? L0.noRoom2 : sync.status !== "collegato" && navigator.onLine === false ? L0.noNet : !sync.paired() ? L0.alone(n) : old ? L0.seenAt(n, new Date(w.on).toLocaleString(LANGS[S.lang][1], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })) : L0.linked(n);
    return h("p", { class: "status " + (sync.paired() && sync.status === "collegato" ? "ok" : "") }, h("i", {}), t);
  };
  Pg.noi = () => {
    const { sync, role, other } = X, L0 = L(), n = other(), open = sync.props("open"), inc = open.filter((p) => p.by !== role), mine = open.filter((p) => p.by === role), past = sync.props().filter((p) => p.st !== "open" && !p.in).slice(-6).reverse(), un = sync.unread(), at = X.spot();
    const seg = h("div", { class: "seg", role: "tablist" }, [["prop", L0.usProp, inc.length], ["chat", L0.usChat, un]].map(([k, t, c]) => h("button", { type: "button", role: "tab", "aria-selected": Pg.tab === k, "data-f": "g" + k, onclick: () => { Pg.tab = k; X.render(); if (k === "prop") $("#pbody").scrollTop = 0; } }, t, c ? h("b", { class: "badge" }, String(c)) : "")));
    const head = h("div", { class: "ushead" }, state(), seg); if (Pg.tab === "chat") return [head, chat()];
    const both = X.V().hearts[0].filter((id) => X.V().hearts[1].includes(id) && !X.where(id));
    return [head, h("div", { class: "pad" }, !sync.paired() && S.room ? h("div", { class: "box", style: "margin:0" }, h("p", {}, L0.aloneS), role === "a" ? btn(L0.sendLink(n), invite, "main") : "") : "",
      inc.length ? h("section", {}, h("h2", {}, L0.fromO(n)), h("ul", { class: "props" }, inc.map(propCard))) : "", mine.length ? h("section", {}, h("h2", {}, L0.yours), h("ul", { class: "props" }, mine.map(propCard)), h("p", { style: "margin-top:.7rem" }, ext(nudge(), L0.nudge))) : "", !open.length ? h("p", { class: "sub" }, L0.noProp) : "",
      both.length ? h("section", {}, h("h2", {}, L0.matchT), h("div", { class: "list" }, both.slice(0, 8).map((id) => X.opt(X.nm(id), X.tx(id).why, () => X.add(id))))) : "",
      h("section", {}, sharing() ? h("div", { class: "row" }, h("p", {}, L0.locTo(n, clock(until))), btn(L0.locOff, () => shareLoc(false), "", { "data-f": "loc" })) : swc(false, L0.locOn, L0.locS, shareLoc, "loc"), at ? h("p", { class: "sub" }, L0.locOf(n, clock(at.t)), " ", btn(L0.see, () => { S.view = "piano"; X.render(); X.dock("half"); X.theirs(); Stage.go(at.x); })) : "", swc(sync.D.rules.approve !== false, L0.approvalT, L0.approvalS, (v) => { sync.rule(v); X.render(); }, "rule"), sync.paired() && role === "a" ? h("p", { class: "row" }, btn(L0.sendLink(n), invite)) : ""),
      past.length ? h("section", {}, h("h2", {}, L0.past), h("ul", { class: "past" }, past.map((p) => h("li", {}, h("b", {}, Pg.brief(p)), h("small", {}, p.st === "back" ? L0.st.back : p.how === "insieme" ? L0.st.both : L0.st[p.st](p.who === role ? L0.you : n)))))) : "")];
  };

  /* --- vista: da prenotare e costi --- */
  Pg.prenota = () => {
    const L0 = L(), { E, V, P, nm } = X, priv = X.priv(), v = V(), l = [], c = E.costs(v), day = (x) => x.s.item;
    v.days.forEach((_, d) => E.dayPlan(v, d).stops.forEach((s) => { const p = P(s.id); if (!X.hid(s.item) && ((p.book && p.book.need) || (priv && priv.pay && priv.pay[s.id]))) l.push({ d, s, p }); })); l.sort((a, b) => (day(a).booked ? 1 : 0) - (day(b).booked ? 1 : 0) || ((b.p.book || {}).need || 0) - ((a.p.book || {}).need || 0) || a.d - b.d || a.s.start - b.s.start);
    const cap = h("input", { type: "number", min: 0, step: 10, inputmode: "numeric", value: S.cap || "", "data-f": "cap", onchange: (e) => { S.cap = +e.target.value || null; save(); X.render(); } });
    return h("div", { class: "pad" }, h("h2", {}, L0.costT), priv ? h("div", { class: "box", style: "margin:0" }, h("dl", { class: "sum" }, h("dt", { class: "big" }, L0.you), h("dd", { class: "big" }, eur(c.host)), h("dt", {}, L0.food), h("dd", {}, eur(c.treat)), h("dt", {}, L0.exp), h("dd", {}, eur(c.shared / 2)), c.taxi ? [h("dt", {}, L0.taxiC), h("dd", {}, eur(c.taxi / 2))] : "", h("dt", { class: "big" }, X.other()), h("dd", { class: "big" }, eur(c.guest))), h("label", { class: "field" }, L0.cap, cap), S.cap ? [h("div", { class: "bar" + (c.host > S.cap ? " over" : "") }, h("i", { style: `width:${Math.min(100, (c.host / S.cap) * 100)}%` })), h("p", {}, c.host > S.cap ? L0.over(eur(c.host - S.cap)) : L0.left(eur(S.cap - c.host)))] : "", btn(L0.ch.cheap[0], X.cheapSheet), h("p", { class: "sub" }, L0.transit))
      : h("div", { class: "box", style: "margin:0" }, h("dl", { class: "sum" }, h("dt", { class: "big" }, L0.expEach), h("dd", { class: "big" }, L0.each(eur(c.guest)))), h("p", { class: "sub" }, L0.transitG)),
    h("h2", { style: "margin-top:.8rem" }, L0.bookT), h("p", { class: "sub" }, l.length ? L0.bookS : L0.nobook), h("ul", { class: "cards" }, l.map(({ d, s, p }) => {
      const pay = priv && priv.pay && priv.pay[s.id], w = priv && priv.say && (priv.say[S.lang] || priv.say.it), b = p.book || {}, note = b[S.lang] || b.en || b.it, q = E.costOf(s.item);
      return h("li", { class: "card" }, h("header", {}, h("div", {}, h("h3", {}, nm(s.id)), h("p", { class: "sub" }, L0.when(L0.long[d], hm(s.start)) + (s.item.booked ? "" : " · " + (b.need > 1 ? L0.need : L0.nice))))), note ? h("p", {}, note) : "", pay ? h("div", { class: "list" }, pay.map((x) => h("a", { class: "opt", href: U.linkDel(x.url, d), target: "_blank", rel: "noopener noreferrer" }, h("b", {}, (x.scala ? w.scala : w.direct) + ": " + x.ch), h("small", {}, L0.total2(eur2(x.two)) + (x.scala ? " · " + w.inst.replace("{}", eur2(x.two / 3)) : "") + (x[S.lang] || x.it ? " · " + (x[S.lang] || x.it) : ""))))) : h("div", { class: "row" }, b.url ? ext(U.linkDel(b.url, d), p.meal ? L0.bookIt : L0.ticket, "main") : "", q.two && !q.treat ? h("span", { class: "sub", style: "align-self:center" }, L0.each(eur(q.each))) : ""),
        h("label", { class: "check", style: "border:0;padding:.3rem 0" }, h("input", { type: "checkbox", checked: !!s.item.booked, "data-f": "b" + s.id, onchange: (e) => X.patch(d, s.id, e.target.checked ? { booked: true, pin: s.start } : { booked: null, pin: null }, e.target.checked ? L0.booked : L0.saved, true) }), h("span", {}, L0.markBooked)));
    })));
  };

  /* --- vista: valigia o informazioni --- */
  Pg.valigia = () => {
    const pr = X.priv(), pk = X.TRIP || window.TRIP, secs = (pr && pr.pack ? pr.pack[S.lang] || pr.pack.it : []).concat(pk.pack[S.lang] || pk.pack.en || []);
    return h("div", { class: "pad info" }, secs.map((s) => h("section", {}, h("h2", {}, s.t), (s.p || []).map((x) => h("p", {}, x)), (s.items || []).map((x) => { const k = s.k + ":" + (x.k || x.t || x); return h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!S.packed[k], "data-f": k, onchange: (e) => { S.packed[k] = e.target.checked; save(); } }), h("span", {}, x.t || x)); }), s.say ? h("dl", { class: "words" }, s.say.map((x) => [h("dt", { lang: x[3] || "hu" }, x[0]), h("dd", {}, x[1] + (x[2] ? " · " + x[2] : ""))])) : "", s.links || s.act ? h("div", { class: "row" }, s.act === "airport" ? btn([ico("up"), L().navigate], () => Guide.start({ id: "hotel", name: X.nm("hotel"), c: X.xy("hotel"), via: "", goal: null, gq: X.P("hotel").gq }), "main") : "", (s.links || []).map((x) => ext(x.u, x.t))) : "")), credits());
  };
  const credits = () => h("section", {}, h("h2", {}, L().credT), h("p", { class: "sub" }, L().credS), h("div", { class: "row" }, [["OpenStreetMap", "https://www.openstreetmap.org/copyright"], ["OpenFreeMap", "https://openfreemap.org"], ["Transitous", "https://transitous.org/sources/"], ["BKK", "https://bkk.hu"], ["BKK Közút", "https://kozut.bkkinfo.hu"], ["Copernicus DEM", "https://dataspace.copernicus.eu"], ["Open-Meteo", "https://open-meteo.com"], ["FOSSGIS OSRM", "https://routing.openstreetmap.de/about.html"], ["GEDTM30", "https://github.com/openlandmap/GEDTM30"], ["Poly Haven", "https://polyhaven.com/license"], ["OmniVoice", "https://huggingface.co/k2-fsa/OmniVoice"], [L().credSrc, "https://github.com/HosterjackAGV/trip-map-for-two"]].map(([t, u]) => ext(u, t))), h("h3", {}, L().credF), h("p", { class: "sub" }, L().credFS), h("div", { class: "row" }, ["facciate", "vendor/foto-interni.txt", "vendor/insegne.txt", "vendor/auto.txt", "vendor/rocketbox.txt", "vendor/d3-celestial.txt", "vendor/maplibre-LICENSE.txt"].map((f, i) => (i || (X.TRIP || window.TRIP).cred ? btn(L().credL[i], () => licence(L().credL[i], f)) : ""))));
  /* il testo si legge qui dentro: autori, licenze e modifiche, come chiedono le licenze delle foto */
  const licence = async (t, f) => { const p = h("div", { class: "cred", lang: "it" }, "…"); X.openSheet(t, null, p); try { const r = f === "facciate" ? (X.TRIP || window.TRIP).cred : await fetch(f).then((r) => (r.ok ? r.text() : Promise.reject(r.status))); p.textContent = r; } catch (e) { p.textContent = L().credNo; } };

  /* --- impostazioni --- */
  const langs = (fn) => h("div", { class: "seg" }, Object.entries(LANGS).map(([k, v]) => h("button", { type: "button", "aria-selected": S.lang === k, lang: v[1], onclick: () => { S.lang = k; save(); fn(k); } }, v[0])));
  Pg.settings = () => {
    const acc = window.CHIAVI ? h("section", {}) : ""; if (acc) Accesso.panel(acc);
    const L0 = L(), { sync } = X, name = h("input", { type: "text", value: S.name || (sync.who(X.role) || {}).name || "", maxlength: 30, autocomplete: "given-name", onchange: (e) => { S.name = e.target.value.trim(); save(); sync.profile({ name: S.name }); } }), k = h("input", { type: "text", value: sync.D.keys.tt || "", autocomplete: "off", spellcheck: "false" }), msg = h("p", { class: "sub" }, sync.D.keys.tt ? L0.keyOk : "");
    const sente = btn(L0.voiceB, () => Voce.di(S.lang, ["l.47❆", { n: "Kálvin tér", pre: "verso" }, "m.6"], 1), "sm");
    /* compare quando ci sono le registrazioni della lingua scelta */ const parla = h("div", { class: "row" }, swc(S.voice, L0.voiceL, "", (v) => { S.voice = v; save(); if (v) Voce.di(S.lang, ["voce"], 1); else Voce.zitta(true); }), sente); parla.hidden = true; Voce.pronta(S.lang).then((si) => { parla.hidden = !si; });
    X.openSheet(L0.tools, null, h("label", { class: "field" }, L0.nameL, name), h("div", { class: "field" }, L0.langL, langs((l) => { sync.profile({ lang: l }); X.render(); Pg.settings(); })), parla, swc(S.flat, L0.flatL, "", (v) => { Stage.flat(v); X.render(); }),
      h("section", {}, h("h3", {}, L0.trafT), h("p", { class: "sub" }, L0.trafS), h("label", { class: "field" }, L0.keyL, k), h("div", { class: "row" }, ext("https://developer.tomtom.com/user/register", L0.keyGet), btn(L0.keySave, async () => { const v = k.value.trim(); if (!v) { sync.key("tt", ""); Stage.key(""); msg.textContent = ""; return; } try { const r = await Live.taxi(X.xy("hotel"), [19.0348, 47.5022], v); if (!r.live) throw 0; sync.key("tt", v); Stage.key(v); msg.textContent = L0.keyOk; } catch (e) { msg.textContent = L0.keyBad; } }, "main")), msg), h("section", {}, h("h3", {}, L0.homeT), h("p", { class: "sub" }, L0.homeS)), acc);
  };

  /* --- benvenuto: la Terra gira, si sceglie la lingua e si scende su Budapest --- */
  /* senza link personale: solo questo riquadro, nessun dato */
  Pg.locked = () => {
    const box = $("#hello"), L0 = L(), i = h("input", { type: "text", class: "wide", "aria-label": L0.lockI, placeholder: L0.lockI, autocomplete: "off", spellcheck: "false" }), er = h("p", { class: "sub", role: "status" }), go = (e) => { if (e) e.preventDefault(); const m = i.value.match(/#(.*[rk]=[\w-]{16,}.*)$/); if (!m) { er.textContent = L0.lockE; return; } location.hash = m[1]; location.reload(); };
    document.body.classList.add("greeting", "locked"); box.hidden = false; box.replaceChildren(h("form", { class: "card0", onsubmit: go }, h("span", { class: "plate" }, "Budapest"), h("h1", {}, L0.lockT), h("p", {}, L0.lockS), i, er, h("button", { class: "btn main", type: "submit" }, L0.lockB))); if (/[rk]=/.test(location.hash) || S.room) er.textContent = L0.lockE;
  };
  Pg.hello = (done) => {
    const box = $("#hello"), draw = () => {
      const L0 = L(), { sync, role } = X, host = sync.who("a"), me = sync.who(role) || {}, inviter = role === "b" && host && host.name, n = h("input", { type: "text", value: S.name || me.name || (role === "b" && host && host.you) || "", maxlength: 30, autocomplete: "given-name", "aria-label": L0.nameQ, placeholder: L0.nameQ, "data-keep": "1" });
      box.replaceChildren(h("div", { class: "card0" }, h("span", { class: "plate" }, "Budapest"), h("p", { class: "dates" }, L0.dates + " 2030"), h("h1", {}, L0.hiT), h("p", {}, role === "a" ? L0.hiH : inviter ? L0.hiG(inviter) : L0.hiG0), langs(() => { const v = n.value; draw(); const i = $("input", box); if (v) i.value = v; X.render(); }), n, h("button", { class: "btn main big", type: "button", onclick: () => { S.name = n.value.trim(); save(); const pr = X.priv(); sync.profile({ name: S.name, lang: S.lang, on: Date.now(), ...(pr && pr.names ? { you: pr.names.b } : {}) }); box.classList.add("out"); document.body.classList.remove("greeting"); setTimeout(() => { box.hidden = true; }, 700); done(); } }, L0.enter)));
    };
    box.hidden = false; document.body.classList.add("greeting"); draw(); let k = 0; const t = setInterval(() => { if (box.classList.contains("out") || ++k > 20) return clearInterval(t); const w = X.sync.who("a"); if (X.role === "b" && w && w.name && document.activeElement.tagName !== "INPUT") { draw(); clearInterval(t); } }, 700);
  };
  X.start();
})();
