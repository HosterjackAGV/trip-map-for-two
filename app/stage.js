/* La città in 3D dietro all'app: percorso del giorno, segnaposto, luce dell'ora, volo sulla giornata, posizione. */
window.Stage = (() => {
  "use strict";
  const { $, h, ico, S, L, still, wide, hm } = U, me = { ready: false, fail: false, on: {} }, RIVER = [19.0455, 47.4975];
  /* senza link si vede solo il Danubio: dove si dorme lo dicono i dati cifrati, dopo l'apertura */
  let HOME = RIVER, sc = null, fleet = null, map = null, pins = new Map(), shown = "", cur = { day: 0, min: 720 }, lt = 0, tourId = 0, cfg = null, follow = false, mine = null, theirs = null, liveT = 0, flowKey = "";

  /* spazio libero attorno alla mappa: il pannello copre il fondo sul telefono, il lato su schermi larghi */
  function pad(extra) {
    const p = $("#panel").getBoundingClientRect(), H = innerHeight, x = extra || 0, t = 64 + x; const a = document.body.classList.contains("guiding") && $(".g-top"), z = a && $(".g-bot").getBoundingClientRect(); if (a) return wide.matches || H < 421 ? { top: Math.min(150, H * 0.3), bottom: 30, left: z.right + 10, right: 70 } : { top: a.getBoundingClientRect().bottom + 10, bottom: H - z.top + 10, left: 20, right: 20 };
    if (wide.matches) return { top: t, right: 70 + x, bottom: 40 + x, left: p.right + 20 + x };
    const b = Math.min(H * 0.62, Math.max(60, H - p.top)); return { top: t, right: 62 + x, bottom: b + 8 + x, left: 20 + x };
  }
  const look = (c) => { const dx = (RIVER[0] - c[0]) * 0.676, dy = RIVER[1] - c[1]; return Math.hypot(dx, dy) < 0.0025 ? 335 : (Math.atan2(dx, dy) * 180) / Math.PI; };
  const ms = (t) => (still.matches ? 0 : t), pitch = (p) => (S.flat ? 0 : p);
  me.pad = pad; me.scene = () => sc; me.map = () => map; me.cur = () => cur;

  me.init = async (o) => {
    const q = ((window.TRIP || {}).places || []).find((p) => p.id === "hotel"); if (q) HOME = [q.lon, q.lat]; cfg = o; sc = Scene.make($("#map")); cur = { day: o.day, min: o.min };
    /* rete lenta: dopo 25 secondi si avvisa e l'app va avanti, ma la mappa si aspetta ancora; quando arriva si toglie l'avviso */
    let slow = 0; const off = () => { me.fail = true; if (me.on.fail) me.on.fail(); return false; }, late = new Promise((r) => { slow = setTimeout(() => r(off()), 25000); });
    return Promise.race([late, setup(o).then(() => { const again = me.fail; clearTimeout(slow); if (again) { me.fail = false; $("#mapmsg").hidden = true; } if (me.on.ok) me.on.ok(); else if (again) App.render(); return true; }, () => { clearTimeout(slow); return off(); })]);
  };
  async function setup(o) {
    await sc.start({ ms: U.msOf(o.day, o.min), center: o.globe ? [14, 40] : HOME, zoom: o.globe ? 2.1 : 14.6, pitch: o.globe || S.flat ? 0 : 58, bearing: o.globe ? 0 : -52, globe: o.globe, timeout: 2e9 });
    map = sc.map; me.ready = true; fleet = Fleet(sc); fleet.set(cur.day, cur.min * 60); if (cur.day !== o.day || cur.min !== o.min) sc.light(U.msOf(cur.day, cur.min)); sc.lamps(); if (S.flat) sc.flat(true);
    let nt = 0; sc.on.move.push(() => { const n = performance.now(); if (n - nt > 90) { nt = n; tidy(); } }); map.on("moveend", tidy);
    /* chi tocca la mappa la vuole ferma dov'è: vale anche per lo zoom e la rotazione con due dita */
    const loose = () => { if (follow) { follow = false; if (me.on.lost) me.on.lost(); } }; map.on("dragstart", () => { me.stopTour(); loose(); }); map.on("wheel", loose); for (const k of ["zoomstart", "rotatestart", "pitchstart"]) map.on(k, (e) => { if (e.originalEvent) loose(); });
    addEventListener("resize", () => { map.resize(); setTimeout(tidy, 200); }); sc.play(true); setTimeout(() => sc.play(false), 9000);
  }

  /* --- luce: scivola fino all'ora chiesta, passando per tramonto e ora blu --- */
  me.light = (day, min, quick) => {
    if (!me.ready) { cur = { day, min }; return; } clearInterval(lt); const a = cur.day * 1440 + cur.min, b = day * 1440 + min; if (Math.abs(a - b) < 2) return; fleet.set(day, min * 60);
    if (quick || still.matches || Math.abs(a - b) > 1000) { cur = { day, min }; sc.light(U.msOf(day, min)); return tell(); }
    let k = 0; const N = 9; lt = setInterval(() => { k++; const t = k / N, e = t * t * (3 - 2 * t), v = a + (b - a) * e; cur = { day: Math.floor(v / 1440), min: v % 1440 }; if (k === N) { cur = { day, min }; clearInterval(lt); } sc.light(U.msOf(cur.day, cur.min)); tell(); }, 95);
  };
  const tell = () => { if (me.on.light) me.on.light(cur); };

  /* --- segnaposto --- */
  function pin(id, c, el, z) {
    let q = pins.get(id); if (q && q.k === el.k) { q.keep = true; return q; } if (q) q.m.remove();
    const m = new maplibregl.Marker({ element: el.e, anchor: "bottom", opacityWhenCovered: "0.75" }).setLngLat(c).addTo(map); q = { m, el: el.e, c, k: el.k, z, keep: true, tag: $(".tag", el.e) }; pins.set(id, q); if (z != null) el.e.style.zIndex = z; return q;
  }
  function build(cls, icon, name, fn, label) { return h("button", { class: "pin " + cls, type: "button", "aria-label": label || name, onclick: (e) => { e.stopPropagation(); fn(); } }, h("span", { class: "tag" }, name), h("span", { class: "head" }, icon), h("i", { "aria-hidden": "true" })); }
  /* i nomi non si coprono mai: chi conta di più resta, gli altri mostrano solo il numero */
  function tidy() {
    if (!map || map.getZoom() < 9) return; const L0 = [], hit = (a) => L0.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]), z = map.getZoom();
    const l = [...pins.values()].map((q) => ({ q, p: map.project(q.c), w: q.tag ? q.tag.offsetWidth || q.w || 90 : 0 })).sort((a, b) => (b.q.z || 0) - (a.q.z || 0)); for (const x of l) { x.q.w = x.w; L0.push([x.p.x - 15, x.p.y - 44, x.p.x + 15, x.p.y - 14]); }
    for (const x of l) { if (!x.q.tag) continue; const b = [x.p.x - x.w / 2 - 3, x.p.y - 76, x.p.x + x.w / 2 + 3, x.p.y - 47], on = x.q.z >= 90 || (z > (x.q.dim ? 14.7 : 12.4) && !hit(b)); x.q.el.classList.toggle("bare", !on); if (on) L0.push(b); }
  }

  /* --- quello che si vede: il giorno del piano, oppure i luoghi da scegliere --- */
  me.show = (v) => {
    if (!me.ready) return; const key = JSON.stringify([v.mode, v.day, v.stops && v.stops.map((s) => [s.id, s.start, s.n, s.name]), v.places && v.places.map((p) => p.id), v.on, S.lang, v.past]); if (key === shown) return; shown = key; pins.forEach((q) => { q.keep = q.fix || false; });
    if (v.mode === "piano") {
      for (const s of v.past || []) { const on = s.id === v.on; pin("p:" + s.id, s.c, { k: "p" + on + S.lang, e: build("past" + (on ? " on" : ""), ico("check"), s.name, () => cfg.pick(s.id)) }, on ? 90 : 10); }
      for (const s of v.stops) { const on = s.id === v.on; pin("s:" + s.id, s.c, { k: [s.n, on, S.lang, s.name, s.wait].join(), e: build((on ? "on " : "") + (s.wait ? "wait" : ""), String(s.n), s.name, () => cfg.pick(s.id), s.n + ". " + s.name + ", " + hm(s.start)) }, on ? 95 : 60 - s.n); }
      sc.route(v.legs);
    } else { for (const p of v.places || []) { const on = p.id === v.on; pin("e:" + p.id, p.c, { k: p.cat + on + S.lang + p.love, e: build("mini c-" + p.cat + (on ? " on" : "") + (p.love ? " love" : ""), ico(p.cat), p.name, () => cfg.peek(p.id)) }, on ? 95 : 20 + p.rank).dim = !on; } sc.route(v.legs || []); }
    pin("hotel", HOME, { k: "h" + S.lang, e: build("home", ico("base"), v.home, () => cfg.home()) }, 30).keep = true;
    for (const [k, q] of pins) if (!q.keep) { q.m.remove(); pins.delete(k); } tidy(); sc.cut(...(v.at || [null]));
  };
  /* inquadratura inclinata: cerca centro e zoom con cui tutti i punti cadono nello spazio libero dal pannello */
  function fit(pts, bear, tilt, x) {
    const W = innerWidth, H = innerHeight, p0 = pad(x), p = { ...p0, top: p0.top + 58, bottom: p0.bottom - 14 }, D = 1.5 * H, r = (bear * Math.PI) / 180, t = (tilt * Math.PI) / 180, sb = Math.sin(r), cb = Math.cos(r), st = Math.sin(t), ct = Math.cos(t), K = Math.cos((47.5 * Math.PI) / 180), Q = pts.map((c) => { const X = ((c[0] - HOME[0]) / 360) * 512, Y = ((c[1] - HOME[1]) / 360 / K) * 512; return [X * cb - Y * sb, X * sb + Y * cb]; }), box = [p.left - W / 2, W / 2 - p.right, H / 2 - p.top, p.bottom - H / 2]; let best = null, lo = 9.5, hi = 16.2;
    for (let k = 0; k < 13; k++) { const z = (lo + hi) / 2, S2 = 2 ** z; let u = 0, v = 0, a; for (let n = 0; n < 14; n++) { a = [1e9, -1e9, -1e9, 1e9]; for (const q of Q) { const f = (q[1] - v) * S2, w = D + f * st, sx = w > 40 ? (D * (q[0] - u) * S2) / w : 1e6, sy = w > 40 ? (D * f * ct) / w : -1e6; a[0] = Math.min(a[0], sx); a[1] = Math.max(a[1], sx); a[2] = Math.max(a[2], sy); a[3] = Math.min(a[3], sy); } u += ((a[0] + a[1]) / 2 - (box[0] + box[1]) / 2) / S2 * 0.8; v += ((a[2] + a[3]) / 2 - (box[2] + box[3]) / 2) / S2 / ct * 0.8; } const ok = a[1] - a[0] <= box[1] - box[0] && a[2] - a[3] <= box[2] - box[3]; if (ok) { best = { z, u, v }; lo = z; } else hi = z; if (!best && k === 12) best = { z, u, v }; }
    const X = best.u * cb + best.v * sb, Y = -best.u * sb + best.v * cb; return { zoom: best.z, center: [HOME[0] + (X / 512) * 360, HOME[1] + (Y / 512) * 360 * K] };
  }
  /* la giornata intera, ma mai così da lontano da perdere la città: le tappe lontane restano fuori quadro */
  me.frame = (pts, o) => {
    if (!me.ready || !pts.length || follow) return; const bear = S.flat ? 0 : (o && o.bearing) ?? -42, tilt = S.flat ? 0 : 60, far = (c) => Math.hypot((c[0] - HOME[0]) * 75, (c[1] - HOME[1]) * 111); let l = [...pts].sort((a, b) => far(a) - far(b)), c = fit(l, bear, tilt, 26); const low = S.flat ? 11.5 : 13.75; while (c.zoom < low && l.length > 2) { l = l.slice(0, -1); c = fit(l, bear, tilt, 26); }
    const none = c.zoom < low; if (none) c = { center: HOME, zoom: 14.3 }; move("easeTo", c.center, { zoom: Math.min(15.7, c.zoom), bearing: bear, pitch: tilt, padding: none ? pad() : { top: 0, bottom: 0, left: 0, right: 0 }, duration: ms(1300) });
  };
  /* la libreria conserva la quota del primo volo: prima di ogni movimento le si dà quella del punto di arrivo */
  function move(kind, c, o) { map.stop(); if (map.terrain && map._prepareElevation) { map._prepareElevation(new maplibregl.LngLat(c[0], c[1])); map.once("moveend", () => { map._elevationFreeze = false; map._elevationStart = map._elevationCenter = undefined; map.triggerRepaint(); for (const t of [40, 300, 900, 2200]) setTimeout(settle, t); }); } map[kind]({ ...o, center: c }); }
  /* i segnaposto seguono la quota del terreno anche quando arriva dopo la fine del movimento */
  const settle = () => { if (map.isMoving()) return; pins.forEach((q) => q.m.setLngLat(q.c)); if (mine) mine.setLngLat(mine.getLngLat()); if (theirs) theirs.setLngLat(theirs.getLngLat()); tidy(); };
  me.go = (c, o) => { if (!me.ready || follow) return; o = o || {}; const p = pad(); move("flyTo", c, { zoom: o.zoom || 15.85, pitch: pitch(o.pitch || 62), bearing: S.flat ? 0 : o.bearing ?? look(c), padding: p, duration: ms(o.ms || 1700), curve: 1.25, essential: false }); };

  /* --- volo sulla giornata: tappa per tappa, con la luce che cambia --- */
  me.tour = async (stops, step) => {
    const id = ++tourId, wait = (t) => new Promise((r) => setTimeout(r, t)), sail = (c, o) => new Promise((r) => { map.stop(); map.once("moveend", r); move("flyTo", c, o); }); document.body.classList.add("touring"); sc.play(true); let b = map.getBearing();
    for (let i = 0; i < stops.length && id === tourId; i++) { const s = stops[i], p = i && stops[i - 1].c, far = p ? Math.hypot((s.c[0] - p[0]) * 75, (s.c[1] - p[1]) * 111) : 1, to = look(s.c) + (i % 2 ? 24 : -24); step(i); me.light(s.day, s.start); await sail(s.c, { zoom: 16.2, pitch: pitch(66), bearing: S.flat ? 0 : to, padding: { top: 60, bottom: 190, left: 0, right: 0 }, duration: Math.min(5200, 2300 + far * 480), curve: 1.35, essential: true }); if (id !== tourId) break; b = to; map.easeTo({ bearing: S.flat ? 0 : b + 26, duration: 2900, easing: (t) => t * (2 - t), essential: true }); await wait(2900); }
    if (id === tourId) me.stopTour();
  };
  me.stopTour = () => { if (!document.body.classList.contains("touring")) return; tourId++; document.body.classList.remove("touring"); map.stop(); sc.play(false); if (me.on.tour) me.on.tour(); };
  me.dive = () => new Promise((r) => { if (!me.ready) return r(); map.stop(); map.once("moveend", r); move("flyTo", HOME, { zoom: 14.7, pitch: pitch(60), bearing: S.flat ? 0 : -52, padding: pad(), duration: ms(5200), curve: 1.5, essential: true }); });

  /* --- io e l'altra persona sulla mappa --- */
  const dot = (cls, t) => h("div", { class: "who " + cls }, h("i", {}), h("b", {}, t || ""));
  me.mine = (c, head) => { if (!me.ready) return; if (!c) { if (mine) mine.remove(); mine = null; return; } if (!mine) mine = new maplibregl.Marker({ element: dot("mine"), rotationAlignment: "map", pitchAlignment: "map", opacityWhenCovered: "0.8" }).setLngLat(c).addTo(map); mine.setLngLat(c); const no = head == null || isNaN(head); mine.getElement().classList.toggle("nohead", no); if (!no) mine.setRotation(head); };
  me.theirs = (c, t) => { if (!me.ready) return; if (!c) { if (theirs) theirs.remove(); theirs = null; return; } if (!theirs) theirs = new maplibregl.Marker({ element: dot("theirs", t), opacityWhenCovered: "0.8" }).setLngLat(c).addTo(map); theirs.setLngLat(c); $("b", theirs.getElement()).textContent = t || ""; };
  me.follow = (c, head, quick) => { if (!me.ready) return; if (!follow) { follow = true; me.stopTour(); } const o = { center: c, zoom: S.flat ? 16.6 : 17.5, pitch: pitch(64), padding: pad(), ...(head != null && !S.flat ? { bearing: turn(map.getBearing(), head, quick ? 0.07 : 1) } : {}) }; if (quick) { map.jumpTo({ ...o, zoom: map.getZoom() + (o.zoom - map.getZoom()) * 0.06, pitch: map.getPitch() + (o.pitch - map.getPitch()) * 0.06 }); } else move("easeTo", c, { ...o, duration: ms(950), easing: (t) => t }); };
  const turn = (a, b, k) => a + ((((b - a) % 360) + 540) % 360 - 180) * k;
  me.free = () => { follow = false; if (map) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); }; me.following = () => follow; me.route = (l) => { if (me.ready) { shown = ""; sc.route(l); } }; me.cut = (c) => { if (me.ready) sc.cut(...(c || [null])); };

  /* --- adesso: tram veri con i ritardi, strade chiuse, traffico --- */
  async function pull() {
    if (!me.ready || !S.now || document.hidden) return; const c = map.getCenter(), d = 0.036, out = { trams: 0, late: 0, works: 0, traffic: !!flowKey };
    const [v, w] = await Promise.allSettled([Live.vehicles([c.lng - d * 1.4, c.lat - d, c.lng + d * 1.4, c.lat + d]), Live.works()]); if (!S.now) return;
    if (v.status === "fulfilled") { fleet.setLive(v.value); out.trams = v.value.length; out.late = v.value.filter((q) => q.late > 0).length; } if (w.status === "fulfilled") { sc.works(w.value); out.works = w.value.features.length; } out.ok = v.status === "fulfilled" || w.status === "fulfilled"; sc.wake(60000); if (me.on.live) me.on.live(out);
  }
  me.live = (on) => { clearInterval(liveT); if (!me.ready) return; if (on) { const n = U.live() || { day: cur.day, t: U.toMin(U.clock(U.nowMs())) }; me.light(n.day, n.t); pull(); liveT = setInterval(pull, 60000); } else { fleet.setLive(null); fleet.set(cur.day, cur.min * 60); sc.works({ type: "FeatureCollection", features: [] }); } traffic(); };
  me.key = (k) => { flowKey = k || ""; traffic(); };
  function traffic() {
    if (!me.ready) return; const want = S.now && flowKey, has = map.getSource("flow"); if (has && (!want || has.k !== flowKey)) { map.removeLayer("flow"); map.removeSource("flow"); } if (!want || map.getSource("flow")) return;
    try { map.addSource("flow", { type: "vector", tiles: [Live.flow(flowKey)], minzoom: 6, maxzoom: 22 }); map.getSource("flow").k = flowKey; map.addLayer({ id: "flow", type: "line", source: "flow", "source-layer": "Traffic flow", minzoom: 11, layout: { "line-cap": "round" }, paint: { "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 16, 5], "line-opacity": 0.85, "line-color": ["case", ["==", ["get", "road_closure"], true], "#7a1420", ["interpolate", ["linear"], ["coalesce", ["get", "traffic_level"], 1], 0.15, "#b3202c", 0.45, "#e8702a", 0.75, "#f2c230", 1, "#3aa66b"]] } }, map.getLayer("city") ? "city" : undefined); } catch (e) { /* senza traffico si continua */ }
  }
  me.flat = (v) => { S.flat = v; U.save(); if (me.ready) { sc.flat(v); if (v) map.easeTo({ bearing: 0, pitch: 0, duration: ms(700) }); } };
  me.snow = (v) => { if (me.ready) sc.snow(v); }; me.sleep = (v) => { if (me.ready) sc.sleep(v); }; me.wake = (t) => { if (me.ready) sc.wake(t); }; me.fleet = () => fleet; me.look = look; me.tidy = tidy; Object.defineProperty(me, "HOME", { get: () => HOME });
  return me;
})();
