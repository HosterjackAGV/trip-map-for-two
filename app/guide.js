/* Guida passo passo: segue il GPS sulla città in 3D, conta i minuti al prossimo mezzo con i ritardi veri, parla nella lingua di chi la usa. */
window.Guide = (() => {
  "use strict";
  const { $, h, ico, S, L, metres, clock, hm, still, ios } = U, me = { on: false }, G = () => L().g;
  let nav = null, dest = null, cfg = null, lock = null, said = {}, head = null, last = null, ui = null, shownIt = null, gone = 0, turned = 0, back = null, cw = null;

  /* la scelta è in live.js; qui si segna solo se il mezzo di prima è perso */
  const route = async (pos, to, t, why) => { const r = await Live.way({ pos, to, t, why, it: nav.it, i: nav.i, via: dest.via, sim: !!nav.sim, key: cfg.key(), maxWalk: cfg.maxWalk() }); if (r && r.lost) gone = Date.now(); return r; };

  /* la voce è registrata: si passano le chiavi delle frasi (voce.js), una volta sola per ogni cosa da dire */
  /* finché le registrazioni di questa lingua non ci sono, il tasto della voce non si vede */
  const conVoce = (x) => { x.hidden = true; Voce.pronta(S.lang).then((si) => { x.hidden = !si; }); return x; };
  /* se la frase non si è potuta sentire (persa) torna da dire */ const voice = (k, v, forte) => { if (!S.voice || said[k]) return; const d = said, w = me.vq; d[k] = 1; Voce.di(S.lang, v, forte, () => { if (nav && nav.sim) return; d[k] = 0; if (me.vq === w) { if (k[0] === "v") me.vd = ""; if (k[0] === "z") me.v2 = false; } }); }, mezzo = (l, m) => ["l." + l.line, { n: l.head, pre: "verso" }, "m." + Math.max(0, Math.min(31, m))];
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* non c'è */ } };
  const unlock = () => { if (lock) lock.release().catch(() => {}); lock = null; };
  async function awake() { try { const l = await navigator.wakeLock.request("screen"); unlock(); lock = l; if (!me.on || me.told) unlock(); } catch (e) { /* non c'è */ } }
  document.addEventListener("visibilitychange", () => { if (!me.on || document.hidden) return; if (!me.told) awake(); nav.wake(); });
  addEventListener("online", () => { if (me.on) nav.retry(); }); addEventListener("resize", () => { if (me.on) setTimeout(look, 300); });
  /* gradi dal nord del lato alto dello schermo, anche con il telefono girato; quattro volte al secondo bastano */
  const compass = (e) => { const a = e.webkitCompassHeading != null ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha : null, n = Date.now(); if (a == null || a < 0) return; head = (a + ((screen.orientation || {}).angle || 0)) % 360; if (n - turned > 250) { turned = n; look(); feed(); } };
  /* arrivati, o finita: niente più GPS, bussola, schermo acceso e animazioni */
  function rest() { if (nav) nav.stop(); removeEventListener("deviceorientation", compass); removeEventListener("deviceorientationabsolute", compass); unlock(); if (Stage.scene()) Stage.scene().play(false); }

  function shell() {
    const b = (k, i, t, fn) => h("button", { class: "round", type: "button", "aria-label": t, title: t, onclick: fn, "data-g": k }, ico(i));
    ui = { ic: h("span", { class: "g-ic" }), big: h("strong", {}), sub: h("span", {}), line: h("div", { class: "g-line", role: "status" }), eta: h("strong", {}), rest: h("span", {}), bar: h("div", { class: "g-bar" }), demo: h("span", { class: "chip" }), alert: h("p", { class: "g-alert", hidden: true }), act: h("div", { class: "row" }), side: h("div", { class: "g-side" }, cfg.extra ? cfg.extra() : "", b("c", "me", G().center, () => { me.seen = false; look(); mark(); }), conVoce(b("v", S.voice ? "say" : "mute", G().voice, () => { S.voice = !S.voice; U.save(); if (S.voice) { said.on = 0; voice("on", ["voce"], 1); } else Voce.zitta(); shellVoice(); })), Street.can() ? b("s", "passi", Street.words().open, street) : "") };
    $("#guide").replaceChildren(h("div", { class: "g-top" }, ui.ic, h("div", { class: "g-txt" }, ui.big, ui.sub)), ui.side, (ui.bot = h("div", { class: "g-bot" }, ui.alert, ui.line, ui.bar, h("div", { class: "g-foot" }, h("div", { class: "g-eta" }, ui.eta, ui.rest), ui.demo, h("button", { class: "btn main", type: "button", onclick: me.stop }, G().end)), ui.act))); shellVoice();
  }
  /* la strada in 3D al posto della mappa: le indicazioni restano sopra, la scena va dove va il GPS e guarda dove si va */
  const hour = () => { const v = ((nav.sim ? nav.sim.t : U.nowMs()) - U.msOf(0, 0)) / 6e4, d = Math.floor(v / 1440); return d >= 0 && d < 5 ? [Math.min(3, d), Math.round(v - Math.min(3, d) * 1440)] : [Stage.cur().day, Stage.cur().min]; };
  const feed = () => { if (!Street.on || !last) return; const l = last.leg, p = last.at || last.pos, [d, m] = hour(); Street.feed({ at: p, head: p ? dirNow() : null, route: l && l.c && l.c.length > 1 ? l.c : null, key: l ? last.i + "/" + l.dep + "/" + l.c.length : "", s: nav.s, day: d, min: m }); };
  function street() {
    if (Street.on) return Street.close(); const p = (last && (last.at || last.pos)) || dest.c, l = last && last.leg, [d, m] = hour();
    Street.open({ guide: true, live: true, name: dest.name, goal: dest.c, lon: p[0], lat: p[1], day: d, min: m, heading: (last && last.it && dirNow()) || undefined, face: !(last && last.it) }); D3 = Street.tools(); ui.side.append(...D3); me.streetMark(); feed();
  }
  let D3 = []; me.streetMark = () => { const b = ui && $('[data-g="s"]', ui.side); if (b) b.setAttribute("aria-pressed", String(!!Street.on)); };
  /* chiusa la strada: si torna alla mappa, che nel frattempo dormiva */
  me.unstreet = () => { D3.forEach((e) => e.remove()); D3 = []; me.streetMark(); if (me.on) { Stage.sleep(false); me.seen = false; look(); } };
  const shellVoice = () => { const v = $('[data-g="v"]', ui.side); if (v) { v.replaceChildren(ico(S.voice ? "say" : "mute")); v.setAttribute("aria-pressed", S.voice); } }, mark = () => { const c = $('[data-g="c"]', ui.side); if (c) c.classList.toggle("off", Stage.following()); };
  function arrow(d) { const M = { LEFT: ["turn", 0, 1], RIGHT: ["turn", 0], SLIGHTLY_LEFT: ["up", -38], SLIGHTLY_RIGHT: ["up", 38], HARD_LEFT: ["up", -130], HARD_RIGHT: ["up", 130], UTURN_LEFT: ["back", 0, 1], UTURN_RIGHT: ["back", 0], STAIRS: ["stairs", 0], ELEVATOR: ["stairs", 0], CIRCLE_CLOCKWISE: ["turn", 0, 1], CIRCLE_COUNTERCLOCKWISE: ["turn", 0], ARRIVE: ["flag", 0] }, a = M[d] || ["up", 0], s = ico(a[0]); s.style.transform = (a[2] ? "scaleX(-1) " : "") + `rotate(${a[1]}deg)`; return s; }
  /* in cammino la direzione del GPS, a bordo quella della linea, da fermi la bussola */
  const dirNow = () => { if (nav.sim || (nav.head != null && Date.now() - nav.headAt < 4000)) return nav.head; const l = nav.it && nav.it.legs[nav.i], r = l ? Live.at(l, (nav.s || 0) + 12).h : null; return l && (l.m === "taxi" || nav.aboard) ? r : head != null ? head : r != null ? r : nav.head; };
  /* la mappa si muove solo se è cambiato qualcosa: posizione, direzione o spazio libero */
  function look() {
    if (!me.on || Street.on || !Stage.ready || !last || !last.it || !(last.at || last.pos)) return; const p = last.at || last.pos, d = dirNow(), k = [innerWidth, innerHeight, Math.round(ui.bot.offsetHeight / 12)].join(); Stage.mine(p, d);
    if ((Stage.following() || !me.seen) && (last.sim || !me.seen || k !== me.fk || Live.dist(p, me.fp) > 4 || Math.abs(((((d || 0) - me.fd) % 360) + 540) % 360 - 180) > 8)) { me.seen = true; me.fp = p; me.fd = d || 0; me.fk = k; Stage.follow(p, d, !!last.sim); }
  }
  const tint = (l) => (l.m === "walk" ? "walk" : l.m === "taxi" ? "taxi" : "pt");

  function bar(s) { const t0 = s.it.legs[0].dep, all = Math.max(1, s.it.arr - t0); ui.bar.replaceChildren(...s.it.legs.map((l, i) => { const f = i < s.i ? 1 : i > s.i ? 0 : Math.min(1, (nav.s || 0) / l.L); return h("span", { class: tint(l) + (i === s.i ? " cur" : ""), style: `flex:${Math.max(0.09, (l.arr - l.dep) / all)} 1 0` }, h("i", { style: `width:${Math.round(f * 100)}%` }), l.m === "pt" ? h("b", {}, l.line) : ""); })); }
  const late = (l) => (l.rt ? (l.late ? L().plus(l.late) : L().onTime) : L().sched);
  /* una riga letta anche da VoiceOver e TalkBack: si riscrive solo se cambia il testo */
  const put = (...q) => { const w = h("div", {}, q), n = ui.line; if (w.textContent !== n.textContent || w.childNodes.length !== n.childNodes.length) n.replaceChildren(...w.childNodes); };
  /* l'avviso che conta di più, uno solo */
  const note = (s) => { const g = G(), u = L().gps, t = s.sim ? "" : s.err && s.err !== "gps" ? (s.err === "lontano" ? L().farAway : u[s.err] || "") : s.blind && s.leg && s.leg.m === "pt" ? g.blind(s.kind === "ride" ? s.prev : "") : s.acc ? (s.acc > 900 ? g.rough : g.vague)(metres(s.acc)) : s.blind || s.err ? u.gps : ""; return t ? h("em", {}, t) : ""; };

  function draw(s) {
    last = s; if (!me.on || !ui) return; const g = G(), t = nav.sim ? nav.sim.t : U.nowMs(); ui.demo.hidden = !s.sim; ui.demo.textContent = g.demo + " " + clock(t); mark();
    if (Math.abs(t - me.lit) > 3e5) { const v = (t - U.msOf(0, 0)) / 6e4, d = Math.floor(v / 1440); me.lit = t; if (d >= 0 && d < 5) Stage.light(d, v % 1440, true); }
    const say = (ic, a, b) => { ui.ic.replaceChildren(ic); ui.big.textContent = a; ui.big.className = a.length > (S.lang === "zh" ? 10 : 16) ? "long" : ""; ui.sub.textContent = b || ""; };
    if (s.err && !s.it) { ui.ic.replaceChildren(ico("me")); ui.big.textContent = ""; ui.sub.textContent = s.err === "lontano" ? L().farAway : L().gps[s.err] || L().gps.gps; put((s.err === "attesa" || s.err === "rete") && dest.plan ? dest.plan : ""); return ext(); }
    if (!s.it) { say(ico("me"), s.pos ? g.route : g.find); put(); return ext(); }
    if (Stage.ready && s.it !== shownIt) { shownIt = s.it; Stage.route(s.it.legs.map((l) => ({ m: tint(l), c: l.c }))); Stage.cut(dest.c); }
    look(); feed();
    if (s.done) { say(ico("flag"), g.here, dest.name); put(dest.tip || ""); ui.alert.hidden = true; ui.eta.textContent = clock(t); ui.rest.textContent = ""; ui.bar.replaceChildren(); voice("fine", ["qui", "p." + dest.id], 1); if (!me.told) { me.told = true; buzz([80, 60, 80]); /* ancora un minuto per trovare la porta, poi si spegne tutto */ const n = nav; setTimeout(() => { if (me.on && nav === n) rest(); }, 60000); if (cfg.arrived && !s.sim) cfg.arrived(dest, t); } return; }
    let line = "", al = [];
    if (s.kind === "walk") {
      const n = s.next, st = n.st && n.dir !== "ARRIVE" ? g.on(n.st, n.dir) : n.dir === "ARRIVE" ? (s.board ? g.stopAt(s.leg.b.n) : dest.name) : ""; say(arrow(n.dir), metres(n.d), [g.dir[n.dir] || g.dir.CONTINUE, st].filter(Boolean).join(" "));
      const dk = g.dir[n.dir] ? n.dir.replace(/^(UTURN|CIRCLE)_\w+/, "$1") : "CONTINUE", q = n.d < (dk === "UTURN" ? 20 : 45) && Live.at(s.leg, s.leg.L - s.left + n.d).x, due = !/^(ARRIVE|CONTINUE|DEPART|UTURN)$/.test(dk);
      /* da lontano «tra poco girate», arrivati lì «girate». La stessa svolta non si ripete dopo un ricalcolo */
      const gia = q && me.vd === n.dir && Live.dist(me.vq, q) < (me.vi === s.it ? 5 : 25); if (gia && me.vi !== s.it) { me.vi = s.it; me.vq = q; }
      if (q && !gia) { me.vd = n.dir; me.vq = q; me.vi = s.it; me.v2 = !due || n.d < 20; voice("v" + n.dir + q, n.dir !== "ARRIVE" ? [(me.v2 ? "d." : "t.") + dk, n.st && { n: n.st }] : s.board ? ["fermata", { n: s.leg.b.n }] : ["quasi", "p." + dest.id], 1); }
      else if (q && n.d < 18 && !me.v2 && !s.sim) { me.v2 = true; voice("z" + n.dir + q, ["d." + dk], 1); }
      if (s.off && !s.sim) { const o = Date.now(); me.o1 = me.o1 || o; if (o - me.o1 > 6000 && o - (me.o2 || 0) > 9e4) { me.o2 = o; voice("off" + o, ["fuori"], 1); } } else me.o1 = 0;
      if (s.board) { const b = s.board; al = b.alerts; line = [h("b", { class: "lin" }, b.line), h("span", {}, clock(b.dep) + " · " + g.inMin(Math.round((b.dep - t) / 60000)) + " · " + late(b)), s.blind ? "" : h("em", {}, g.spare(s.spare))]; voice("b" + b.trip, mezzo(b, Math.round((b.dep - t) / 60000))); }
      else line = s.now ? [h("span", {}, s.now)] : "";
    } else if (s.leg.m === "taxi") { const m = Math.max(1, Math.round((s.eta - t) / 60000)); say(ico("taxi"), m + " min", g.taxi); line = s.leg.rt ? [h("span", {}, g.traffic(s.leg.late))] : ""; }
    else if (s.kind === "wait") { const l = s.leg; al = l.alerts; say(ico("tram"), l.line + " · " + g.inMin(s.min), l.head); line = [h("span", {}, clock(l.dep) + " · " + late(l)), h("em", {}, g.stopAt(l.a.n))]; voice("w" + l.trip, mezzo(l, s.min)); }
    else { const l = s.leg; al = l.alerts; say(ico(s.soon ? "flag" : "tram"), s.soon ? g.soon(l.b.n) : g.ride(s.stops, l.b.n), l.line + " · " + l.head); line = [h("span", {}, clock(s.at2) + " · " + late({ rt: s.live, late: s.by }))]; if (s.soon) { if (!said["vib" + l.trip]) { said["vib" + l.trip] = 1; buzz([120, 80, 120]); } voice("s" + l.trip, ["scendi", { n: l.b.n }], 1); } }
    if (s.off) line = h("em", {}, g.off); else if (Date.now() - gone < 8000 && !s.sim && (s.kind === "walk" || s.kind === "wait")) line = [line, h("em", {}, g.missed)]; put(line, note(s));
    ui.alert.hidden = !al.length; if (al.length) ui.alert.textContent = g.detour + ": " + (al[0].d || al[0].t); const eta = s.eta, lt = dest.goal ? Math.round((eta - dest.goal) / 60000) : null; ui.eta.textContent = g.arr(clock(eta)); ui.rest.textContent = lt == null ? "" : lt > 2 ? g.lateB(lt) : lt < -2 ? g.early(-lt) : g.fine; ui.rest.className = lt > 2 ? "bad" : ""; bar(s); ext(lt, eta);
  }
  let extKey = ""; function ext(lt, eta) {
    const no = nav.err === "permesso", k = [S.lang, lt > 7, dest.via, nav.err && !nav.it, no].join(); if (k === extKey) return; extKey = k; const g = G(), ll = dest.c[1] + "," + dest.c[0], m = dest.via === "walk" ? ["walking", "w"] : dest.via === "taxi" ? ["driving", "d"] : ["transit", "r"], a = (u, t) => h("a", { class: "btn sm", href: u, target: "_blank", rel: "noopener noreferrer" }, t);
    ui.act.replaceChildren(...[no ? h("button", { class: "btn sm main", type: "button", onclick: () => nav.listen() }, g.again) : null, nav.err && !nav.it && dest.from && cfg.preview ? h("button", { class: "btn sm main", type: "button", onclick: () => { const d = dest; me.stop(); cfg.preview(d); } }, L().preview) : null, lt > 7 && !nav.sim ? h("button", { class: "btn sm", type: "button", onclick: () => cfg.late(eta, dest.id) }, g.fix) : null, a("https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(dest.gq || ll) + "&travelmode=" + m[0], g.ext), ios ? a("https://maps.apple.com/?daddr=" + ll + "&dirflg=" + m[1], g.apple) : null].filter(Boolean));
  }

  me.init = (c) => { cfg = c; /* le frasi in memoria prima che servano */ setTimeout(() => { if (S.voice) Voce.scalda(S.lang); }, 7000); };
  me.start = (d) => {
    if (me.on) me.stop(); back = document.activeElement; dest = d; said = {}; head = last = shownIt = null; gone = 0; extKey = me.vd = ""; me.on = true; me.seen = false; me.told = false; me.lit = 0; document.body.classList.add("guiding"); $("#guide").hidden = false; shell(); $(".g-foot .btn", ui.bot).focus({ preventScroll: true }); Stage.stopTour(); Stage.sleep(false);
    /* il suono parte solo se è stato acceso dentro un tocco: questo è il tocco */
    voice("via", ["p." + d.id, "calcolo"]);
    /* il gesto indietro di Android chiude la guida, non l'app */
    if (window.CloseWatcher) try { cw = new CloseWatcher(); cw.onclose = () => { cw = null; me.stop(); }; } catch (e) { cw = null; }
    if (ios && window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission().then((r) => { if (r === "granted" && me.on) addEventListener("deviceorientation", compass); }).catch(() => {}); else addEventListener("deviceorientationabsolute", compass);
    me.was = S.now; if (!d.sim && !S.now) { S.now = true; Stage.on.live = null; Stage.live(true); }
    awake(); nav = Nav({ on: draw, route, now: U.nowMs }); me.nav = nav; nav.start(d.c, d.goal, d.sim ? { from: d.sim.from, t: d.sim.t, speed: d.sim.speed || 9 } : null); draw(nav.state());
  };
  me.stop = () => {
    if (!me.on) return; me.on = false; if (Street.on) Street.close(); if (!me.was && S.now) { S.now = false; Stage.live(false); } rest(); if (cw) { const c = cw; cw = null; c.destroy(); } Voce.zitta(true); document.body.classList.remove("guiding"); $("#guide").hidden = true; Stage.mine(null); Stage.free(); Stage.cut(null); cfg.ended(dest);
    const b = back && back !== document.body && back.isConnected && back.getClientRects().length ? back : $("#pbody"); if (b) b.focus({ preventScroll: true });
  };
  return me;
})();
