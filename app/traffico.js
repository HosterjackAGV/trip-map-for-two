/* Le strade vere: corsie, sensi unici, divieti di svolta, precedenze, stop, semafori, strisce, marciapiedi (OpenStreetMap, vedi tools/strade.py).
   Auto e pedoni si muovono qui secondo quelle regole; il disegno sta in strada.js. Nessun riferimento alla pagina: gira anche in node per le prove. */
(function (root) {
  "use strict";
  const PI = Math.PI, TAU = 2 * PI, CELL = 100;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, dist = (a, b, c, d) => Math.hypot(a - c, b - d), wrap = (a) => { a = (a + PI) % TAU; return (a < 0 ? a + TAU : a) - PI; };
  const hash = (n) => { const s = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return s - Math.floor(s); };
  const pick = (L, w) => { let s = 0, o = null; for (const x of L) { const k = w(x); if (k <= 0) continue; s += k; if (Math.random() * s < k) o = x; } return o; };

  function Traffico(D, opt) {
    opt = opt || {}; const me = { cars: [], net: null }, OX = D.o[0], OY = D.o[1], B = D.b, J = [], E = [], grid = new Map();
    const abs = (d) => { const o = new Float32Array(d.length); let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; o[i] = OX + x / 10; o[i + 1] = OY + y / 10; } return o; };
    const cellsOf = (x0, y0, x1, y1, fn) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) fn(i * 4096 + j); };
    const put = (G, o, x0, y0, x1, y1) => cellsOf(x0, y0, x1, y1, (k) => { const l = G.get(k); if (l) l.push(o); else G.set(k, [o]); });
    { const p = abs(D.J); for (let i = 0; i < p.length; i += 2) J.push({ x: p[i], y: p[i + 1], l: [], k: i / 2 }); }

    /* ============ tratti ============ */
    const shape = (o) => { const p = o.p, n = p.length / 2, c = (o.c = new Float32Array(n)), m = (o.m = new Float32Array(n * 2)); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ux = 1, uy = 0; for (let i = 0; i < n; i++) { const x = p[i * 2], y = p[i * 2 + 1]; if (i) c[i] = c[i - 1] + dist(x, y, p[i * 2 - 2], p[i * 2 - 1]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      for (let i = 0; i < n; i++) { let ax = 0, ay = 0, bx = 0, by = 0; if (i) { const l = c[i] - c[i - 1]; if (l > 0.01) { ax = (p[i * 2] - p[i * 2 - 2]) / l; ay = (p[i * 2 + 1] - p[i * 2 - 1]) / l; } } if (i < n - 1) { const l = c[i + 1] - c[i]; if (l > 0.01) { bx = (p[i * 2 + 2] - p[i * 2]) / l; by = (p[i * 2 + 3] - p[i * 2 + 1]) / l; } } let tx = ax + bx, ty = ay + by; const l = Math.hypot(tx, ty); if (l > 0.05) { ux = tx / l; uy = ty / l; } const k = 1 / Math.max(0.6, i && i < n - 1 ? ux * bx + uy * by : 1); m[i * 2] = -uy * k; m[i * 2 + 1] = ux * k; }
      o.L = c[n - 1]; o.x0 = x0; o.y0 = y0; o.x1 = x1; o.y1 = y1; return o; };
    D.E.forEach((r, k) => {
      const fl = r[3], e = shape({ k, a: r[0], b: r[1], lv: r[2], fl, one: !!(fl & 1), br: !!(fl & 2), cob: !!(fl & 4), psv: !!(fl & 8), shut: !!(fl & 16), rnd: !!(fl & 32), wR: !!(fl & 64), wL: !!(fl & 128), nF: r[4], nB: r[5], v: r[6] / 3.6, n: r[7], lw: r[8] / 10, pR: r[9] / 10, pL: r[10] / 10, r: r[11], tF: r[12], tB: r[13], p: abs(r[14]) });
      e.hw = ((e.nF + e.nB) * e.lw + e.pR + e.pL) / 2; e.x0 -= e.hw; e.y0 -= e.hw; e.x1 += e.hw; e.y1 += e.hw; E.push(e); J[e.a].l.push({ e, d: 1 }); J[e.b].l.push({ e, d: -1 }); put(grid, e, e.x0 - 4, e.y0 - 4, e.x1 + 4, e.y1 + 4);
    });
    const bans = new Map(); for (const [a, j, b, k] of D.R) { const key = a + "/" + j; (bans.get(key) || bans.set(key, []).get(key)).push([b, k]); }
    /* punto a s metri dall'inizio, v metri a sinistra della mezzeria; o = x, y, direzione */
    const pos = (e, s, v, o) => { const c = e.c, p = e.p, m = e.m; s = clamp(s, 0, e.L); let a = 0, b = c.length - 1; while (b - a > 1) { const k = (a + b) >> 1; if (c[k] <= s) a = k; else b = k; } const l = c[a + 1] - c[a] || 1, t = (s - c[a]) / l, i = a * 2, x0 = p[i] + m[i] * v, y0 = p[i + 1] + m[i + 1] * v, x1 = p[i + 2] + m[i + 2] * v, y1 = p[i + 3] + m[i + 3] * v; o[0] = x0 + (x1 - x0) * t; o[1] = y0 + (y1 - y0) * t; o[2] = (p[i + 2] - p[i]) / l; o[3] = (p[i + 3] - p[i + 1]) / l; return o; };
    /* punto della linea più vicino: [distanza, s, v] */
    const proj = (o, x, y) => { const p = o.p, c = o.c; let bd = 1e9, bs = 0, bv = 0; for (let i = 1; i < c.length; i++) { const l = c[i] - c[i - 1]; if (l < 0.01) continue; const k = i * 2, dx = (p[k] - p[k - 2]) / l, dy = (p[k + 1] - p[k - 1]) / l, u = clamp((x - p[k - 2]) * dx + (y - p[k - 1]) * dy, 0, l), d = dist(x, y, p[k - 2] + dx * u, p[k - 1] + dy * u); if (d < bd) { bd = d; bs = c[i - 1] + u; bv = (y - p[k - 1]) * dx - (x - p[k - 2]) * dy; } } return [bd, bs, bv]; };
    const near = (x, y, R, G) => { const o = new Set(); cellsOf(x - R, y - R, x + R, y + R, (k) => { const l = (G || grid).get(k); if (l) for (const e of l) if (Math.hypot(Math.max(e.x0 - x, 0, x - e.x1), Math.max(e.y0 - y, 0, y - e.y1)) < R) o.add(e); }); return [...o]; };
    me.inside = (x, y, m) => x > B[0] + (m || 0) && x < B[2] - (m || 0) && y > B[1] + (m || 0) && y < B[3] - (m || 0);

    /* ============ incroci ============ */
    const Q4 = [0, 0, 0, 0], out = (e, d) => { const k = d > 0 ? "oA" : "oB"; if (!e[k]) { const j = J[d > 0 ? e.a : e.b], s = Math.min(9, e.L * 0.6); pos(e, d > 0 ? s : e.L - s, 0, Q4); const l = dist(Q4[0], Q4[1], j.x, j.y) || 1; e[k] = { x: (Q4[0] - j.x) / l, y: (Q4[1] - j.y) / l, a: Math.atan2(Q4[1] - j.y, Q4[0] - j.x) }; } return e[k]; };
    /* quanto prima dell'incrocio finisce la carreggiata libera */
    const cut = (e, d) => { const k = d > 0 ? "cA" : "cB"; if (e[k] != null) return e[k]; const j = J[d > 0 ? e.a : e.b], u = out(e, d); let c = 0; for (const q of j.l) { if ((q.e === e && q.d === d) || (q.e.lv === 1 && e.lv > 1)) continue; const w = out(q.e, q.d), co = u.x * w.x + u.y * w.y, si = Math.abs(u.x * w.y - u.y * w.x); if (co < -0.95) { const g = Math.abs(q.e.hw - e.hw); if (g > 0.5) c = Math.max(c, Math.min(8, 2.5 + g * 1.6)); continue; } if (j.l.length === 2) c = Math.max(c, 11 * Math.tan((PI - Math.acos(clamp(co, -1, 1))) / 2)); c = Math.max(c, co > 0 ? Math.min(30, (q.e.hw + e.hw * co) / Math.max(si, 0.12)) : si < 0.3 ? 5 : (q.e.hw + e.hw * co) / si); } return (e[k] = clamp(c, 0, Math.min(30, e.L * 0.42))); };
    const cap = (e, d) => { const k = d > 0 ? "wA" : "wB"; if (e[k] != null) return e[k]; let w = 0; for (const q of J[d > 0 ? e.a : e.b].l) if (!(q.e === e && q.d === d)) w = Math.max(w, q.e.hw); return (e[k] = w ? Math.min(e.hw, Math.max(w, e.hw * 0.35)) : e.hw); };
    /* strisce e righe d'arresto, rimesse in ordine: prima la riga, poi le strisce, poi l'incrocio */
    const ctl = (e) => {
      if (e.q) return e.q; const a = cut(e, 1), b = e.L - cut(e, -1), X = [], S = []; e.q = { X, S };
      for (const [s, t, , g, ax] of e.r) if (t > 3) { let z = s / 10; z = b - a > 7 ? clamp(z, a + (a > 1 ? 2.7 : 0), b - (e.L - b > 1 ? 2.7 : 0)) : e.L / 2; const o = X.find((q) => Math.abs(q.s - z) < 4.6); if (o) { if (t === 5 && o.t !== 5) { o.t = 5; o.g = g; o.ax = ax; } continue; } X.push({ e, s: z, t, g, ax, on: [], id: e.k * 8 + X.length }); }
      for (const [s, t, way, g, ax] of e.r) if (t < 4) for (const d of way ? [way] : e.one ? [1] : [1, -1]) { let u = d > 0 ? s / 10 : e.L - s / 10; u = Math.min(u, e.L - cut(e, -d) - 0.3); for (const x of X) { const xs = d > 0 ? x.s : e.L - x.s; if (xs > u - 5 && xs < u + 9) u = Math.min(u, xs - 3.5); } u = Math.max(u, 0.3); const o = S.find((q) => q.d === d && Math.abs(q.u - u) < 14); if (o) { if (t === 3 && o.t !== 3) { o.t = 3; o.g = g; o.ax = ax; } o.u = Math.min(o.u, u); continue; } S.push({ u, t, d, g, ax }); }
      return e.q;
    };
    me.ctl = ctl;
    /* uscite permesse per chi arriva in fondo a (tratto, verso): sensi unici, corsie riservate, divieti e obblighi di svolta */
    const exits = (e, d) => {
      const k = d > 0 ? "xA" : "xB"; if (e[k]) return e[k]; const j = J[d > 0 ? e.b : e.a], i = out(e, -d), ai = Math.atan2(-i.y, -i.x), r = bans.get(e.k + "/" + j.k) || [], only = r.filter((q) => q[1]), L = [];
      for (const q of j.l) { if (q.e === e || (q.d < 0 && q.e.one) || q.e.psv || q.e.shut) continue; if (only.length ? !only.some((o) => o[0] === q.e.k) : r.some((o) => o[0] === q.e.k)) continue; const t = wrap(out(q.e, q.d).a - ai); if (Math.abs(t) > 2.55) continue; L.push({ e: q.e, d: q.d, t, c: Math.abs(t) < 0.62 ? 2 : t > 0 ? 1 : 4 }); }
      if (L.length === 1 && j.l.length === 2) L[0].c = 2; if (L.length > 1 && !L.some((q) => q.c === 2)) { const s = L.reduce((a, q) => (Math.abs(q.t) < Math.abs(a.t) ? q : a)); if (Math.abs(s.t) < 0.95) s.c = 2; } return (e[k] = L);
    };
    /* chi finisce in un vicolo cieco non è una scelta: si toglie a ritroso */
    const edgeOut = (j) => !me.inside(J[j].x, J[j].y, 5); { const dead = new Set(), back = new Map(), id = (e, d) => e.k * 2 + (d > 0 ? 0 : 1), todo = []; let n = null; me.alive = (e, d) => { if (!n) prune(); return !dead.has(id(e, d)); };
      function prune() { n = new Map(); const all = []; for (const e of E) if (!e.psv && !e.shut) for (const d of e.one ? [1] : [1, -1]) all.push([e, d]); for (const [e, d] of all) { const l = exits(e, d), i = id(e, d); n.set(i, edgeOut(d > 0 ? e.b : e.a) ? 1e9 : l.length); for (const q of l) { const t = id(q.e, q.d); (back.get(t) || back.set(t, []).get(t)).push(i); } } for (const [i, c] of n) if (!c) todo.push(i); while (todo.length) { const i = todo.pop(); if (dead.has(i)) continue; dead.add(i); for (const p of back.get(i) || []) { const c = n.get(p) - 1; n.set(p, c); if (c === 0) todo.push(p); } } back.clear(); } }

    /* ============ semafori ============ */
    /* i secondi veri di ogni impianto non sono pubblici: il ciclo è realistico, uguale per tutti e due i telefoni perché dipende solo dall'ora */
    const G = D.G.map(([x, y, a, n0, n1], k) => { const solo = !n1, C = solo ? 70 : n0 + n1 > 7 ? 100 : 90; return { x: OX + x / 10, y: OY + y / 10, a: (a * PI) / 180, solo, C, off: Math.round(hash(k * 3.7 + 1) * C), g0: solo ? 44 : Math.round((C - 10) * clamp(0.36 + 0.24 * (n0 / Math.max(1, n0 + n1)), 0.42, 0.62)), k }; });
    me.night = (T) => { const h = ((T / 3600 + 1) % 24 + 24) % 24; return h < 5; };
    const light = (g, ax, T) => { const q = G[g]; if (!q) return 2; const C = q.C, t = (((T + q.off) % C) + C) % C, a = q.g0; if (!ax) return t < a ? 2 : t < a + 3 ? 3 : t > C - 2 ? 1 : 0; return t < a + 3 ? 0 : t < a + 5 ? 1 : t < C - 5 ? 2 : t < C - 2 ? 3 : 0; };
    /* pedoni che attraversano una strada dell'asse ax: verde quando passa l'altro asse; negli ultimi secondi lampeggia */
    const walkLight = (g, ax, T) => { const q = G[g]; if (!q) return 2; const C = q.C, t = (((T + q.off) % C) + C) % C, a = q.g0, s = ax ? 1 : a + 6, f = ax ? a - 4 : C - 9; return t < s || t >= f ? 0 : t > f - 5 ? 3 : 2; };
    const walkLeft = (g, ax, T) => { const q = G[g], C = q.C, t = (((T + q.off) % C) + C) % C, f = ax ? q.g0 - 4 : C - 9; return f - t; };
    me.light = light; me.walkLight = walkLight; me.G = G;

    /* ============ corsie ============ */
    const lanes = (e, d) => (d > 0 ? e.nF : e.nB), side = (e, d, i) => (d > 0 ? -e.hw + e.pR + (i + 0.5) * e.lw : e.hw - e.pL - (i + 0.5) * e.lw);
    const lanesFor = (e, d, c) => { const n = lanes(e, d), a = d > 0 ? e.tF : e.tB; if (n < 2) return [0]; if (a && a.length === n) { const o = []; for (let i = 0; i < n; i++) if (a[n - 1 - i] & c) o.push(i); if (o.length) return o; } return c === 4 ? [0] : c === 1 ? [n - 1] : [...Array(n).keys()]; };
    const lanesOf = (e, d, q) => { const b = lanesFor(e, d, q.c); if (b.length < 2) return b; const r = exits(e, d).filter((o) => o.c === q.c); if (r.length < 2) return b; r.sort((a, o) => a.t - o.t); const i = r.indexOf(q), n = r.length, a = Math.floor((i * b.length) / n); return b.slice(a, Math.max(a + 1, Math.floor(((i + 1) * b.length) / n))); };
    me.nk = 0; const curves = new Map(), A4 = [0, 0, 0, 0], B4 = [0, 0, 0, 0];
    const curve = (e, d, i, q) => {
      const key = (e.k * 2 + (d > 0)) + ":" + i + ":" + (q.e.k * 2 + (q.d > 0)) + ":" + q.i; let K = curves.get(key); if (K) return K; if (curves.size > 4000) curves.clear();
      const c0 = cut(e, -d), c1 = cut(q.e, q.d); pos(e, d > 0 ? e.L - c0 : c0, side(e, d, i), A4); pos(q.e, q.d > 0 ? c1 : q.e.L - c1, side(q.e, q.d, q.i), B4); const l = dist(A4[0], A4[1], B4[0], B4[1]), t = Math.abs(q.t || 0), n = 10, p = new Float32Array(n * 2 + 2), c = new Float32Array(n + 1);
      /* se la curva taglia il marciapiede si allarga finché resta sull'asfalto */
      let bo = 1e9, bh = 0; const draw = (h) => { const x1 = A4[0] + A4[2] * d * h, y1 = A4[1] + A4[3] * d * h, x2 = B4[0] - B4[2] * q.d * h, y2 = B4[1] - B4[3] * q.d * h; for (let k = 0; k <= n; k++) { const u = k / n, w = 1 - u, a = w * w * w, b = 3 * w * w * u, g = 3 * w * u * u, f = u * u * u; p[k * 2] = a * A4[0] + b * x1 + g * x2 + f * B4[0]; p[k * 2 + 1] = a * A4[1] + b * y1 + g * y2 + f * B4[1]; if (k) c[k] = c[k - 1] + dist(p[k * 2], p[k * 2 + 1], p[k * 2 - 2], p[k * 2 - 1]); } }, off = () => { let o = 0; const N = near(p[n], p[n + 1], l * 0.6 + 4).filter((r) => r.lv >= 1); for (let k = 1; k < n; k++) { let m = 9; for (const r of N) m = Math.min(m, proj(r, p[k * 2], p[k * 2 + 1])[0] - r.hw); o = Math.max(o, m + 0.95); } return o; };
      const h0 = l * lerp(0.34, 0.56, clamp(t / 1.6, 0, 1)); for (const m of t > 0.35 && l < 40 ? [1, 1.3, 1.65, 0.75, 2.05] : [1]) { draw(h0 * m); const o = m === 1 && !(t > 0.35 && l < 40) ? 0 : off(); if (o < bo - 0.04) { bo = o; bh = h0 * m; } if (o < 0.05) break; } draw(bh);
      K = { p, c, L: Math.max(0.05, c[n]), key, id: ++me.nk, v: t < 0.3 ? 99 : Math.sqrt(2.3 * Math.max(3.4, l / (2 * Math.sin(Math.max(0.15, t / 2))))) }; curves.set(key, K); return K;
    };
    const onCurve = (K, u, o) => { const c = K.c, p = K.p; u = clamp(u, 0, K.L); let i = 1; while (i < c.length - 1 && c[i] < u) i++; const l = c[i] - c[i - 1] || 1, t = (u - c[i - 1]) / l, k = i * 2; o[0] = lerp(p[k - 2], p[k], t); o[1] = lerp(p[k - 1], p[k + 1], t); o[2] = (p[k] - p[k - 2]) / l; o[3] = (p[k + 1] - p[k - 1]) / l; return o; };
    const clash = new Map(), conflict = (a, b) => { if (a === b) return true; const key = a.key < b.key ? a.key + "|" + b.key : b.key + "|" + a.key; let r = clash.get(key); if (r != null) return r; if (clash.size > 6000) clash.clear(); r = false; for (let i = 0; i < a.p.length && !r; i += 2) for (let j = 0; j < b.p.length; j += 2) if (dist(a.p[i], a.p[i + 1], b.p[j], b.p[j + 1]) < 2.1) { r = true; break; } clash.set(key, r); return r; };

    /* due svolte affiancate che si stringono: chi è dietro aspetta che l'altro sia avanti */
    const slim = new Map(), tight = (a, b) => { const key = a.id < b.id ? a.id * 1048576 + b.id : b.id * 1048576 + a.id; let r = slim.get(key); if (r != null) return r; if (slim.size > 6000) slim.clear(); r = false; for (let i = 0; i < a.p.length && !r; i += 2) for (let j = 0; j < b.p.length; j += 2) if (dist(a.p[i], a.p[i + 1], b.p[j], b.p[j + 1]) < 2.05) { r = true; break; } slim.set(key, r); return r; };

    /* ============ auto ============ */
    const FLOW = [0, 0.25, 1.3, 5, 9.5, 14, 17], WE = [0, 0.03, 0.4, 1.1, 1.7, 2.3, 2.6], cars = me.cars, uEnd = (e, d) => e.L - cut(e, -d), jOf = (e, d) => (d > 0 ? e.b : e.a);
    /* il percorso è deciso almeno cento metri prima: così ognuno vede semafori, strisce e code oltre il primo incrocio */
    const extend = (c) => {
      let last = c.q[c.q.length - 1] || null, L = c.on ? c.K.L - c.u : uEnd(c.e, c.d) - c.u; for (const m of c.q) L += m.e.L;
      while (L < 125 && c.q.length < 8 && !c.fin) {
        const e = last ? last.e : c.e, d = last ? last.d : c.d, i = last ? last.i : c.i, len = uEnd(e, d) - (last ? cut(e, d) : c.u); let X = exits(e, d).filter((q) => me.alive(q.e, q.d)); if (len < 16 && lanes(e, d) > 1) { const y = X.filter((q) => lanesOf(e, d, q).includes(i)); if (y.length) X = y; }
        const q = pick(X, (q) => WE[q.e.lv] * (q.c === 2 ? 2.4 : 1) * (q.e.n >= 0 && q.e.n === e.n ? 1.7 : 1) * (q.e.lv < e.lv - 1 ? 0.45 : 1)); if (!q) { c.fin = true; break; }
        const n = lanes(e, d), m = lanes(q.e, q.d), w = len < 16 ? i : lanesOf(e, d, q).reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a)), t = q.c === 4 ? Math.min(w, m - 1) : q.c === 1 ? Math.max(0, m - 1 - (n - 1 - w)) : Math.min(w, m - 1);
        if (last) last.w = w; else c.w = w; last = { e: q.e, d: q.d, c: q.c, t: q.t, i: t, w: t }; c.q.push(last); L += q.e.L;
      }
    };
    /* pezzi di strada davanti all'auto, con la distanza dal suo centro */
    const route = (c) => {
      const P = (c.P = []); let s = 0; if (c.on) { P.push({ K: c.K, a: c.u, b: c.K.L, s: 0, f: c, to: c.q[0], j: jOf(c.e, c.d), in: true }); s = c.K.L - c.u; } else { const b = uEnd(c.e, c.d); P.push({ e: c.e, d: c.d, v: c.lat, a: c.u, b, s: 0 }); s = b - c.u; if (c.q[0]) { const K = curve(c.e, c.d, c.w, c.q[0]); P.push({ K, a: 0, b: K.L, s, f: c, to: c.q[0], j: jOf(c.e, c.d) }); s += K.L; } }
      for (let k = 0; k < c.q.length && s < 130; k++) { const m = c.q[k], a = cut(m.e, m.d), b = uEnd(m.e, m.d), n = c.q[k + 1]; P.push({ e: m.e, d: m.d, v: side(m.e, m.d, m.i), a, b, s }); s += b - a; if (!n) break; const K = curve(m.e, m.d, m.w, n); P.push({ K, a: 0, b: K.L, s, f: m, to: n, j: jOf(m.e, m.d) }); s += K.L; }
    };
    const lanePos = (e, d, u, v, o) => { pos(e, d > 0 ? u : e.L - u, v, o); o[2] *= d; o[3] *= d; const r = u > e.L ? u - e.L : u < 0 ? u : 0; o[0] += o[2] * r; o[1] += o[3] * r; return o; };
    /* punto del percorso a du metri dal centro dell'auto */
    const ahead = (c, du, o) => { const P = c.P; let k = 0; while (k < P.length - 1 && du > P[k + 1].s) k++; const p = P[k], u = p.a + du - p.s; return p.K ? onCurve(p.K, u, o) : lanePos(p.e, p.d, u, p.v, o); };
    let seq = 0;
    me.make = (e, d, i, u, f) => { const c = { id: ++seq, e, d, i, w: i, u, lat: side(e, d, i), v: e.v * 0.75, len: 4.4, on: false, K: null, q: [], br: 0, wait: 0, mood: 0.88 + Math.random() * 0.2, bl: 0, halt: 1e9, ...f }; extend(c); route(c); lanePos(e, d, u - c.len * 0.3, c.lat, A4); c.rx = A4[0]; c.ry = A4[1]; seat(c, 0); return c; };
    const seat = (c, du) => { const wb = c.len * 0.6; ahead(c, wb / 2 + du, A4); let dx = A4[0] - c.rx, dy = A4[1] - c.ry; const l = Math.hypot(dx, dy); if (l > wb + 9 || l < 0.05) { dx = A4[2] * wb; dy = A4[3] * wb; } else { dx *= wb / l; dy *= wb / l; } c.rx = A4[0] - dx; c.ry = A4[1] - dy; c.x = A4[0] - dx / 2; c.y = A4[1] - dy / 2; c.a = Math.atan2(dy, dx); };
    /* quante auto ci starebbero qui intorno a quest'ora: densità per tipo di strada, corretta dal traffico in tempo reale quando c'è */
    me.load = (x, y, R, hour) => { let n = 0; for (const e of near(x, y, R)) if (!e.psv && !e.shut) n += (Math.min(e.L, 220) / 1000) * (e.nF + e.nB) * FLOW[e.lv] * hour * (e.jam ? clamp(2.2 - e.jam * 1.3, 0.8, 2.2) : 1); return n; };
    me.spawn = (x, y, r0, r1, sees, f) => {
      const L = near(x, y, r1); for (let t = 0; t < 6; t++) { const e = pick(L, (e) => (e.psv || e.shut || e.L < 9 ? 0 : Math.min(e.L, 220) * FLOW[e.lv] * (e.nF + e.nB))); if (!e) return null; const d = e.one || Math.random() < e.nF / (e.nF + e.nB) ? 1 : -1; if (!me.alive(e, d)) continue; const a = cut(e, d) + 3, b = uEnd(e, d) - 3; if (b <= a) continue; const u = a + Math.random() * (b - a), i = Math.floor(Math.random() * lanes(e, d)); lanePos(e, d, u, side(e, d, i), B4); const q = dist(B4[0], B4[1], x, y); if (q < r0 || q > r1 || (sees && sees(B4[0], B4[1], q))) continue; if (ctl(e).X.some((X) => Math.abs((d > 0 ? X.s : e.L - X.s) - u) < 6.5) || ctl(e).S.some((s) => s.d === d && s.t === 3 && s.u > u - 1 && s.u < u + 26)) continue; if (cars.some((c) => dist(c.x, c.y, B4[0], B4[1]) < 11)) continue; const c = me.make(e, d, i, u, f && f()); if (!c.q.length && me.inside(J[jOf(e, d)].x, J[jOf(e, d)].y, 5)) continue; cars.push(c); return c; } return null;
    };
    const laneAt = (e, d, v) => { let w = 0, b = 99; for (let i = 0; i < lanes(e, d); i++) { const q = Math.abs(side(e, d, i) - v); if (q < b) { b = q; w = i; } } return w; };
    const sign = (e, d) => { let r = 0; for (const s of ctl(e).S) if (s.d === d && e.L - s.u < 26) r = s.t === 3 || r === 3 ? 3 : Math.max(s.t, r); return r; };
    const lineOf = (e, d) => { let u = uEnd(e, d); for (const s of ctl(e).S) if (s.d === d && e.L - s.u < 26) u = Math.min(u, s.u); return u; };
    /* chi passa prima tra due che si incrociano: segnali, strada più importante, svolta a sinistra, destra.  o, c = manovre {f, to} */
    const prior = (o, c) => { const so = sign(o.f.e, o.f.d), sc = sign(c.f.e, c.f.d), L = so === 3 || sc === 3; if (!L && (so || sc) && so !== sc) return so < sc; if (!L && !so && !sc && o.f.e.lv !== c.f.e.lv) return o.f.e.lv > c.f.e.lv; const i = out(o.f.e, -o.f.d), k = out(c.f.e, -c.f.d), a = wrap(Math.atan2(-i.y, -i.x) - Math.atan2(-k.y, -k.x)); if (Math.abs(a) > 2.3) return c.to.c === 1 && o.to.c !== 1; return Math.abs(a) < 0.02 ? o.f.e.k < c.f.e.k : a > 0; };

    const box2 = (x, y, a, l) => { const c = Math.cos(a), q = Math.sin(a), h = l / 2 + 0.12, w = 0.98; return [[x + c * h - q * w, y + q * h + c * w], [x + c * h + q * w, y + q * h - c * w], [x - c * h + q * w, y - q * h - c * w], [x - c * h - q * w, y - q * h + c * w]]; };
    const crash = (A, B) => { for (const [p, q] of [[A, B], [B, A]]) for (let i = 0; i < 2; i++) { const nx = -(p[i + 1][1] - p[i][1]), ny = p[i + 1][0] - p[i][0]; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const v of p) { const k = v[0] * nx + v[1] * ny; if (k < a0) a0 = k; if (k > a1) a1 = k; } for (const v of q) { const k = v[0] * nx + v[1] * ny; if (k < b0) b0 = k; if (k > b1) b1 = k; } if (a1 < b0 || b1 < a0) return false; } return true; };
    const C4 = [0, 0, 0, 0], then = (c, t) => { ahead(c, c.v * t, C4); return box2(C4[0], C4[1], c.v * t > 0.2 ? Math.atan2(C4[3], C4[2]) : c.a, c.len); };

    me.step = (dt, env) => {
      const T = env.T, big = env.big || [], grip = env.grip || 1, byNode = new Map();
      for (const c of cars) { extend(c); route(c); for (const p of c.P) if (p.K && p.s < 75) { const r = { o: c, p, s: p.s }, l = byNode.get(p.j); if (l) l.push(r); else byNode.set(p.j, [r]); } }
      for (const c of cars) {
        const e = c.e, V = c.v, hl = c.len / 2, P = c.P, brake = (V * V) / 5.2, look = 15 + V * 3.4; let lim = (c.on ? c.q[0].e.v : e.v) * c.mood * grip * (e.jam || 1), z = -1, why = "", halt = 1e9, by = 0;
        const block = (g, v, w, o) => { const s = (1.6 + Math.max(0, V * 1.15 + (V * (V - v)) / 3.9)) / Math.max(0.35, g); if (s > z) { z = s; why = w; by = o || 0; } };
        /* curve e limiti più avanti: si arriva già alla velocità giusta */
        for (const p of P) { if (p.s > look + 10) break; const v = p.K ? (p.K.v < 50 ? p.K.v * Math.sqrt(grip) : 0) : p.e.v * c.mood * grip * (p.e.jam || 1); if (v) lim = Math.min(lim, Math.sqrt(v * v + 2 * 1.7 * Math.max(0, p.s - (p.K ? hl : 0)))); }
        /* fila: chi è davanti sulla stessa corsia, anche oltre l'incrocio */
        for (const o of cars) {
          if (o === c) continue; const dx = o.x - c.x, dy = o.y - c.y, D2 = Math.hypot(dx, dy); if (D2 > look + 14) continue; let g = 1e9;
          for (const p of P) { if (p.s > look + 8) break; if (p.K) { if (o.on && (o.K === p.K || (o.e === p.f.e && o.d === p.f.d && tight(o.K, p.K))) && (!p.in || o.u > c.u || (o.u === c.u && o.id < c.id))) g = p.s + o.u - p.a; } else if (o.e === p.e && o.d === p.d && Math.abs(o.lat - p.v) < 1.9) { if (o.on) { if (o.u < 10) g = p.s + p.b - p.a + o.u; } else if (p !== P[0] || c.on ? o.u > p.a - 3 : o.u > c.u || (o.u === c.u && o.id < c.id)) g = p.s + o.u - p.a; } if (g < 1e8) break; }
          if (g > 1e8 && (c.on || P.length > 1)) { const m = P[c.on ? 1 : 2]; if (m && !m.K && m.s < 34) for (const p of o.P) { if (p.K || (p === o.P[0] && !o.on) || p.e !== m.e || p.d !== m.d || Math.abs(p.v - m.v) > 1.8) continue; if ((o.e === e && o.d === c.d) || (o.on && c.on)) { const q = m.s - p.s; if (q > 0.05 || (Math.abs(q) <= 0.05 && o.id < c.id)) block(Math.max(0.6, q - hl - o.len / 2 + 1.5), o.v, "imbuto", o.id); } break; } }
          if (g < look + 12) { block(g - hl - o.len / 2, o.v, "fila", o.id); continue; }
          /* chi è quasi fermo col muso nella mia traiettoria: ci si ferma prima, seguendo la curva e non la linea dritta */
          if (o.v < 1.4 && c.wait < 14 && D2 < Math.min(look, 26) + 4 && !!o.e.br === !!e.br && !(o.by === c.id && o.v < 0.3 && c.id < o.id)) { const oc = Math.cos(o.a), os = Math.sin(o.a); for (let s = hl + 0.2; s < Math.min(look, 26); s += 1.3) { ahead(c, s, B4); const ex = B4[0] - o.x, ey = B4[1] - o.y; if (Math.abs(ex * oc + ey * os) < o.len / 2 + 0.75 && Math.abs(ey * oc - ex * os) < 1.8) { block(Math.max(0.3, s - hl - 0.5), 0, "corpo", o.id); break; } } }
          /* sicurezza: mai addosso a nessuno, da qualunque parte venga */
          if (D2 < 9 + V) { const co = Math.cos(c.a), si = Math.sin(c.a), f = dx * co + dy * si, s = Math.abs(-dx * si + dy * co), dh = Math.cos(o.a - c.a), ha = Math.sqrt(Math.max(0, 1 - dh * dh)), half = 1.85 + ha * (o.len / 2 - 0.9) * 0.85, w = hl + (ha > 0.6 ? 1 : o.len / 2); if (dh > -0.75 && s < half) { if (f > 0.5 && !(o.by === c.id && o.v < 0.3 && c.id < o.id)) block(f - w, Math.max(0, o.v * dh), "corpo", o.id); else if (Math.abs(f) <= 0.5 && c.id > o.id) lim = Math.min(lim, o.v * 0.6); } }
        }
        /* tram e autobus, chi guarda, persone sulla carreggiata */
        for (const b of big) { const bc = Math.cos(b.a), bs = Math.sin(b.a); for (const t of [0, 1.1, 2.2, 3.4]) { const bx = b.x + bc * (b.v || 0) * t, by2 = b.y + bs * (b.v || 0) * t; if (Math.hypot(bx - c.x, by2 - c.y) > 42) break; let hit = 0; for (let s = hl + 0.5; s < Math.min(look, 24); s += 2.2) { ahead(c, s, B4); const ex = B4[0] - bx, ey = B4[1] - by2; if (Math.abs(ex * bc + ey * bs) < (b.len || 8) / 2 + 1 && Math.abs(-ex * bs + ey * bc) < 2.35) { hit = s; break; } } if (hit) { block(hit - hl - 1, Math.max(0, (b.v || 0) * Math.cos(b.a - c.a)), "tram"); break; } } }
        for (const b of env.soft || []) { if (Math.hypot(b.x - c.x, b.y - c.y) > 30) continue; for (let s = hl; s < Math.min(look, 24); s += 1.4) { ahead(c, s, B4); if (dist(B4[0], B4[1], b.x, b.y) < (b.r || 0.4) + 1.15) { block(s - hl - 0.7, 0, "pedone"); break; } } }
        /* chi è sulle strisce passa per primo, anche quando le strisce stanno dentro la curva */
        const giveWay = (x, g, lat) => { if (g < -3.4 || g > look + 6) return; let hit = false; const tc = (g + 2.5) / Math.max(V, 1.6); for (const w of x.on) { if (w.wait) { if (x.t === 4) hit = true; continue; } const gone = (w.v - lat) * w.d; if (gone > 1.7) continue; if (x.t === 4 || (tc > (-gone - 1.8) / 1.35 - 1.6 && tc < (-gone + 1.9) / 1.35 + 1)) { hit = true; break; } } if (hit && g > brake * 0.5 - 1.2) { block(Math.max(0.3, g + 1), 0, "strisce"); halt = Math.min(halt, g + hl + 1); } };
        for (let k = 0; k < P.length; k++) {
          const p = P[k]; if (p.s > look + 22) break;
          if (!p.K) {
            const q = ctl(p.e);
            for (const s of q.S) { if (s.d !== p.d || s.t !== 3) continue; const g = p.s + s.u - p.a - hl; if (g < -1.2 || g > look + 20) continue; const l = light(s.g, s.ax, T); if (l === 2 || (l === 3 && g < brake * 0.95)) continue; block(g + 1.1, 0, "rosso"); halt = Math.min(halt, g + hl); }
            for (const x of p.e.X2 ? q.X.concat(p.e.X2) : q.X) { if (!x.on.length) continue; const xs = p.d > 0 ? x.s : p.e.L - x.s; if (xs >= p.a - (k ? 9 : 1.5)) giveWay(x, p.s + xs - p.a - hl - 3, p.v); }
            continue;
          }
          /* incrocio: si entra solo se tocca a noi e se dall'altra parte c'è posto */
          { const f = p.f, X = ctl(f.e).X, uE = uEnd(f.e, f.d); for (const x of f.e.X2 ? X.concat(f.e.X2) : X) { if (!x.on.length) continue; const ex = (f.d > 0 ? x.s : f.e.L - x.s) - uE; if (ex > -0.5 && ex < 9 && ex < p.K.L + 2) { onCurve(p.K, ex, C4); pos(f.e, x.s, 0, B4); giveWay(x, p.s + ex - p.a - hl - 2, (C4[1] - B4[1]) * B4[2] - (C4[0] - B4[0]) * B4[3]); } } }
          if (p.in || J[p.j].l.length < 3) continue; let k1 = k - 1; while (k1 >= 2 && P[k1].b - P[k1].a < c.len + 1.6) k1 -= 2; const E1 = P[k1], g = E1.s + lineOf(E1.e, E1.d) - E1.a - hl; if (g < -2.6 || g > brake + 10 || halt < g + hl + 0.5) continue;
          const sg = sign(E1.e, E1.d); let no = ""; const mine = Math.max(0, p.s - hl) / Math.max(2.6, V) + (p.K.L + 5) / 6;
          if (sg === 2 && c.ok !== p.j) { if (V < 0.35 && g < 1.9) c.ok = p.j; else no = "stop"; }
          if (!no) for (const r of byNode.get(p.j) || []) { const o = r.o, q = r.p; if (o === c || q.K === p.K || (q.f.e === p.f.e && q.f.d === p.f.d) || !conflict(p.K, q.K)) continue; if (q.in) { if (o.v > 0.3 || c.wait < 7) { no = "dentro"; break; } continue; } if (o.halt < r.s + 0.5) continue; const te = (r.s - o.len / 2) / Math.max(o.v, 1.7); if (te > mine + 1.6 || (o.v < 0.3 && o.by === c.id)) continue; if (prior(q, p) && !(c.wait > 9 && o.v < 0.4)) { no = "precedenza"; break; } }
          if (!no) { const m = p.to, v = side(m.e, m.d, m.i); if (cars.some((o) => o !== c && !o.on && o.e === m.e && o.d === m.d && Math.abs(o.lat - v) < 1.5 && o.v < 1 && o.u - o.len / 2 - cut(m.e, m.d) < c.len + 0.8) && c.wait < 25) no = "pieno"; }
          if (no) block(Math.max(0.3, g + 0.9), 0, no);
        }
        /* tra mezzo secondo ci si toccherebbe: frena chi ha l'altro davanti, a parità chi è arrivato dopo */
        if (V > 0.3) for (const o of cars) { if (o === c || Math.hypot(o.x - c.x, o.y - c.y) > 8.5 || !!o.e.br !== !!e.br) continue; const f = (o.x - c.x) * Math.cos(c.a) + (o.y - c.y) * Math.sin(c.a), h = (c.x - o.x) * Math.cos(o.a) + (c.y - o.y) * Math.sin(o.a); if (f < 0.2 && h > f) continue; if (h > 0.2 && Math.abs(h - f) < 1.2 && c.id < o.id && o.v > 0.3) continue; for (const t of [0.15, 0.4, 0.7]) if (crash(then(c, t), then(o, t))) { if (!crash(then(c, 0), then(o, 0)) || f > 0.8) block(0.35, 0, "tocco", o.id); break; } }
        const a = clamp(1.7 * grip * (1 - Math.pow(V / Math.max(0.5, lim), 4) - (z > 0 ? z * z : 0)), -7.5 * grip, 1.9); c.why = z > 0.45 ? why : ""; c.by = z > 0.45 ? by : 0; c.halt = halt; c.v1 = Math.max(0, V + a * dt); if (c.v1 < 0.06 && a < 0) c.v1 = 0; c.br = a < -0.55 || c.v1 < 0.25 ? 1 : 0;
      }
      for (const c of cars) {
        c.v = c.v1; c.wait = c.v < 0.3 ? c.wait + dt : 0; const du = c.v * dt, e = c.e, d = c.d; c.u += du;
        /* cambio di corsia prima dell'incrocio; frecce */
        if (!c.on) { const uE = uEnd(e, d), vL = side(e, d, c.w), df = vL - c.lat; if (Math.abs(df) > 0.02) { const o = cars.find((o) => o !== c && o.e === e && o.d === d && !o.on && Math.abs(o.lat - vL) < 1.9 && Math.abs(o.u - c.u) < (o.len + c.len) / 2 + 3); if (!o || Math.abs(df) < 0.5) c.lat += Math.sign(df) * Math.min(Math.abs(df), Math.min(1.25, c.v * 0.22) * dt); else if (uE - c.u < 45 && o.u > c.u - 1) c.v = Math.max(0, c.v - 2.2 * dt); if (Math.abs(df) > 0.6 && uE - c.u < c.len / 2 + 4 + c.v * 0.7) { c.i = c.w = laneAt(e, d, c.lat); c.q.length = 0; c.fin = false; } } else c.i = c.w; const n = c.q[0]; c.bl = n && n.c !== 2 && uE - c.u < 45 && J[jOf(e, d)].l.length > 2 ? (n.c === 1 ? 1 : -1) : Math.abs(df) > 0.3 ? Math.sign(df * d) : 0;
          if (c.u >= uE) { if (!c.q[0]) { extend(c); if (!c.q[0]) { c.gone = true; continue; } } const w = (c.w = laneAt(e, d, c.lat)); c.u -= uE; c.K = curve(e, d, w, c.q[0]); c.on = true; c.lat = side(e, d, w); } }
        if (c.on && c.u >= c.K.L) { const r = c.u - c.K.L, m = c.q.shift(); c.e = m.e; c.d = m.d; c.i = m.i; c.w = m.w; c.u = cut(m.e, m.d) + r; c.lat = side(m.e, m.d, m.i); c.on = false; c.K = null; c.ok = -1; }
        seat(c, du);
      }
      for (let i = cars.length - 1; i >= 0; i--) if (cars[i].gone) cars.splice(i, 1);
    };
    /* distanza di un'auto da un attraversamento lungo il suo percorso */
    const toCross = (c, x) => { if (c.P) for (const p of c.P) if (p.e === x.e) { const g = p.s + (p.d > 0 ? x.s : x.e.L - x.s) - p.a; if (g > -c.len / 2 - 2) return g; } return null; };

    /* ============ rete dei pedoni ============ */
    /* marciapiedi ai due lati, angoli, strisce, vie pedonali: si costruisce intorno a chi guarda */
    const F = D.F.map((r, k) => shape({ k, c: r[0], w: r[1] / 10, fl: r[2], n: r[3], p: abs(r[4]) })), fgrid = new Map(); for (const f of F) put(fgrid, f, f.x0 - 2, f.y0 - 2, f.x1 + 2, f.y1 + 2);
    me.paths = (x, y, R) => near(x, y, R, fgrid); me.roads = (x, y, R) => near(x, y, R);
    const street = (e) => e.lv >= 2 && e.L > 0.5;
    const extra = (e, s) => { const l = e.X2 || (e.X2 = []); let x = l.find((x) => Math.abs(x.s - s) < 3); if (!x) l.push((x = { e, s, t: 6, on: [], id: e.k * 8 + 6 + l.length })); return x; };
    const over = (x, y, m) => { let b = null, bd = -m; for (const e of near(x, y, 1)) { if (!street(e)) continue; const d = proj(e, x, y)[0] - e.hw; if (d < bd) { bd = d; b = e; } } return b; };
    const median = (e) => { if (e.md != null) return e.md; e.md = false; if (!e.one || e.lv < 2) return false; let hit = 0, tot = 0; for (const t of [0.25, 0.5, 0.75]) { pos(e, e.L * t, 0, Q4); const [x, y, dx, dy] = Q4; tot++; for (let s = e.hw + 1.5; s < 34; s += 2) { const px = x - dy * s, py = y + dx * s; if (opt.solid && opt.solid(px, py)) break; const f = near(px, py, 1).find((f) => f !== e && f.lv >= 2 && f.one && (() => { const [d, u] = proj(f, px, py); if (d > f.hw) return false; pos(f, u, 0, A4); return Math.abs(A4[2] * dx + A4[3] * dy) > 0.86; })()); if (f) { hit++; break; } } } return (e.md = hit * 2 > tot); };
    /* larghezza libera del marciapiede tra carreggiata e muro */
    const room = (e, s) => { const k = s > 0 ? "fL" : "fR"; if (e[k] != null) return e[k]; if (!opt.solid) return (e[k] = 3.2); const o = []; for (const t of [0.2, 0.4, 0.6, 0.8]) { pos(e, e.L * t, 0, Q4); let d = 0; const nx = -Q4[3] * s, ny = Q4[2] * s; while (d < 7 && !opt.solid(Q4[0] + nx * (e.hw + d), Q4[1] + ny * (e.hw + d))) d += 0.4; o.push(d); } o.sort((a, b) => a - b); return (e[k] = clamp(o[1], 0.7, 7)); };
    const kerb = (e, s) => e.hw + clamp(room(e, s) * 0.5, 0.55, 1.7), spread = (e, s) => clamp(room(e, s) * 0.5 - 0.45, 0.08, 1.5);

    me.build = (cx, cy, R) => {
      const L = near(cx, cy, R).filter(street), inL = new Set(L), N = [], S = [], P4 = [0, 0, 0, 0], node = (x, y) => N.push({ x, y, l: [] }) - 1, str = (j) => J[j].l.filter((o) => street(o.e));
      const raw = (a, b, p, o) => { if (a === b) return null; const s = shape({ a, b, p: Float32Array.from(p), i: S.length, ...o }); if (s.L < 0.05) return null; S.push(s); N[a].l.push(s); N[b].l.push(s); return s; };
      /* un tratto a piedi: se per un pezzo finisce su una carreggiata, lì diventa un attraversamento con le sue regole */
      const link = (a, b, p, o) => {
        if (a === b) return; const f = shape({ p: Float32Array.from(p) }); if (f.L < 0.05) return; const n = Math.max(1, Math.ceil(f.L / 0.7)), hit = []; let cur = null; for (let i = 0; i <= n; i++) { const u = (f.L * i) / n; pos(f, u, 0, Q4); const e = over(Q4[0], Q4[1], 0.3); if (e && cur && cur.e === e) cur.b = u; else if (e) { cur = { e, a: u, b: u }; hit.push(cur); } else cur = null; }
        const bad = hit.filter((h) => h.b - h.a > 0.9); if (!bad.length) return raw(a, b, p, o); const cutTo = (u0, u1, na, nb) => { const q = [N[na].x, N[na].y]; for (let i = 0; i < f.c.length; i++) if (f.c[i] > u0 + 0.3 && f.c[i] < u1 - 0.3) q.push(f.p[i * 2], f.p[i * 2 + 1]); q.push(N[nb].x, N[nb].y); raw(na, nb, q, o); };
        let na = a, u0 = 0; for (const h of bad) { const ua = Math.max(0, h.a - 0.9), ub = Math.min(f.L, h.b + 0.9); let n1 = na; if (ua > u0 + 0.4) { pos(f, ua, 0, Q4); n1 = node(Q4[0], Q4[1]); cutTo(u0, ua, na, n1); } let n2 = b; if (ub < f.L - 0.4) { pos(f, ub, 0, Q4); n2 = node(Q4[0], Q4[1]); } if (h.b - h.a < 16 && h.e.lv <= 4) { pos(f, (h.a + h.b) / 2, 0, Q4); const [, s] = proj(h.e, Q4[0], Q4[1]), X = ctl(h.e).X.find((x) => Math.abs(x.s - s) < 7), x = X || extra(h.e, s); cross.push({ x, e: h.e, ready: raw(n1, n2, [N[n1].x, N[n1].y, N[n2].x, N[n2].y], { ty: 1, w: 0.3, x, e: h.e }) }); } na = n2; u0 = ub; }
        if (na !== b) cutTo(u0, f.L, na, b);
      };
      const mids = [], cross = [];
      /* catene: la stessa strada attraverso i nodi dove si innestano solo passi carrai */
      const of = new Map(), chains = []; for (const e of L) {
        if (of.has(e)) continue; const q = [{ e, r: 1 }]; of.set(e, 1); const grow = (fwd) => { for (;;) { const m = fwd ? q[q.length - 1] : q[0], j = (m.r > 0) === fwd ? m.e.b : m.e.a, l = str(j); if (l.length !== 2) return; const o = l.find((o) => o.e !== m.e); if (!o || of.has(o.e) || !inL.has(o.e)) return; of.set(o.e, 1); if (fwd) q.push({ e: o.e, r: o.d }); else q.unshift({ e: o.e, r: -o.d }); } }; grow(true); grow(false);
        const c = { q, L: 0, sides: [] }; for (const m of q) { m.s0 = c.L; m.c = c; c.L += m.e.L; of.set(m.e, m); } for (const s of [1, -1]) { const o = { c, s, cut: [null, null], brk: [], m: q.map((m) => { const es = s * m.r, has = (es > 0 ? m.e.wL : m.e.wR) && !(es > 0 && median(m.e)); return { has, o: has ? kerb(m.e, es) : m.e.hw + 0.9, es, w: has ? spread(m.e, es) : 0.1 }; }) }; c.sides[s > 0 ? 0 : 1] = o; } chains.push(c);
      }
      const at = (o, S0) => { const q = o.c.q; let i = 0; while (i < q.length - 1 && S0 > q[i].s0 + q[i].e.L) i++; const m = q[i], u = clamp(S0 - m.s0, 0, m.e.L); pos(m.e, m.r > 0 ? u : m.e.L - u, o.m[i].es * o.m[i].o, P4); return i; };
      const sideOf = (e, es) => { const m = of.get(e); return { o: m.c.sides[es * m.r > 0 ? 0 : 1], S: (s) => m.s0 + (m.r > 0 ? s : e.L - s), i: m.c.q.indexOf(m) }; };
      /* angoli: dove si incontrano i marciapiedi di due strade vicine */
      const J2 = new Set(); for (const e of L) { J2.add(e.a); J2.add(e.b); }
      for (const j of J2) {
        const q = str(j).filter((o) => inL.has(o.e)).map((o) => ({ ...o, u: out(o.e, o.d) })).sort((a, b) => a.u.a - b.u.a), m = q.length; if (!m || (str(j).length === 2 && m === 2)) continue; if (m < str(j).length) continue;
        const end = (o, left) => { const k = of.get(o.e), start = o.d === k.r, sd = k.c.sides[start === left ? 0 : 1], i = start ? 0 : k.c.q.length - 1; return { sd, z: start ? 0 : 1, has: sd.m[i].has, o: sd.m[i].o, L: k.c.L }; };
        for (let i = 0; i < m; i++) {
          const A = q[i], C = q[(i + 1) % m], a = end(A, true), c = end(C, false); if (m === 1) { const p = J[j], w = 1.4, na = node(p.x - A.u.y * a.o - A.u.x * w, p.y + A.u.x * a.o - A.u.y * w), nb = node(p.x + A.u.y * c.o - A.u.x * w, p.y - A.u.x * c.o - A.u.y * w); a.sd.cut[a.z] = { t: 0, n: na }; c.sd.cut[c.z] = { t: 0, n: nb }; if (a.has && c.has) link(na, nb, [N[na].x, N[na].y, N[nb].x, N[nb].y], { ty: 0, w: 0.3 }); continue; }
          let f = wrap(C.u.a - A.u.a); if (f <= 0) f += TAU; const sn = Math.sin(f), co = Math.cos(f); let ta = 0, tc = 0; if (Math.abs(sn) > 0.17) { ta = clamp((c.o + a.o * co) / sn, -16, Math.min(28, a.L * 0.48)); tc = clamp((a.o + c.o * co) / sn, -16, Math.min(28, c.L * 0.48)); }
          const pt = (o, h, t, s) => { if (t <= 0) return [J[j].x + o.u.x * t - s * o.u.y * h.o, J[j].y + o.u.y * t + s * o.u.x * h.o]; at(h.sd, h.z ? h.L - t : t); return [P4[0], P4[1]]; }, pa = pt(A, a, ta, 1), pc = pt(C, c, tc, -1);
          if (dist(...pa, ...pc) < 1.5) { const n = node((pa[0] + pc[0]) / 2, (pa[1] + pc[1]) / 2); a.sd.cut[a.z] = { t: ta, n }; c.sd.cut[c.z] = { t: tc, n }; } else { const n1 = node(...pa), n2 = node(...pc); a.sd.cut[a.z] = { t: ta, n: n1 }; c.sd.cut[c.z] = { t: tc, n: n2 }; if (a.has && c.has && dist(...pa, ...pc) < 18) link(n1, n2, [...pa, ...pc], { ty: 0, w: 0.3 }); }
        }
      }
      /* strisce: collegano i due marciapiedi; tra due carreggiate si passa sullo spartitraffico */
      const hang = (e, es, s) => { const k = sideOf(e, es), S0 = k.S(s), i = at(k.o, S0), n = node(P4[0], P4[1]); if (k.o.m[i].has) k.o.brk.push({ S: S0, n }); else mids.push({ n, e, x: P4[0], y: P4[1], dx: P4[2], dy: P4[3], side: es }); return n; };
      for (const e of L) {
        const l = sideOf(e, 1), r = sideOf(e, -1), hl = l.o.m[l.i].has, hr = r.o.m[r.i].has, X = ctl(e).X; for (const x of X) if (hl || hr || median(e)) cross.push({ x, e, a: hang(e, -1, x.s), b: hang(e, 1, x.s) });
        /* senza strisce vicine, nelle strade minori si attraversa all'angolo */
        if (e.lv <= 3 && !e.rnd && hl && hr) for (const z of [0, 1]) { const j = z ? e.b : e.a; if (str(j).length < 3) continue; const ends = [l, r].map((k) => { const c = k.o.cut[(z === 0) === (k.S(0) < k.S(e.L)) ? 0 : 1]; return c ? c.t : 0; }), t = Math.max(cut(e, z ? -1 : 1) + 2.2, ...ends), s = z ? e.L - t : t; if (s < 1 || s > e.L - 1 || X.some((x) => Math.abs(x.s - s) < 24)) continue; if (e.lv > 2 && J[j].l.some((o) => o.e.lv >= 4 && ctl(o.e).S.some((q) => q.t === 3))) continue; const x = extra(e, s); cross.push({ x, e, a: hang(e, -1, s), b: hang(e, 1, s) }); }
      }
      /* vie pedonali e vialetti: fuori dalle carreggiate; dove toccano una strada si agganciano al marciapiede */
      const FL = near(cx, cy, R, fgrid), key = (x, y) => Math.round(x * 5) + "," + Math.round(y * 5), cnt = new Map(), fn = new Map(); for (const f of FL) for (let i = 0; i < f.p.length; i += 2) { const k = key(f.p[i], f.p[i + 1]), e = i === 0 || i === f.p.length - 2 ? 2 : 1; cnt.set(k, (cnt.get(k) || 0) + e); }
      const onRoad = (x, y) => { let b = null, bd = 0.25; for (const e of near(x, y, 1)) { if (!inL.has(e)) continue; const [d, s, v] = proj(e, x, y); if (d < e.hw + 0.2 && d - e.hw < bd) { bd = d - e.hw; b = { e, s, v }; } } return b; }, nodeF = (x, y) => { const k = key(x, y); if (!fn.has(k)) fn.set(k, node(x, y)); return fn.get(k); };
      const cap2 = (f, x, y, dx, dy) => { const w = f.w / 2; if (!opt.solid) return clamp(w - 0.5, 0.1, 3); const g = (s) => { let d = 0; while (d < 6 && !opt.solid(x - dy * d * s, y + dx * d * s)) d += 0.5; return d; }; return clamp(Math.min(g(1), g(-1), f.c === 0 ? 6 : w) - 0.7, 0.1, f.c === 0 ? 4 : 1); };
      for (const f of FL) {
        if (f.c === 3) continue; let run = [], last = null; const flush = (h) => { if (run.length >= 4) { const n = run.length, a = last != null ? last : nodeF(run[0], run[1]), b = h != null ? h : nodeF(run[n - 2], run[n - 1]), m = (n >> 2) * 2, dx = run[n - 2] - run[0], dy = run[n - 1] - run[1], l = Math.hypot(dx, dy) || 1; link(a, b, run, { ty: f.c === 0 ? 3 : f.c === 2 ? 5 : 4, w: cap2(f, run[Math.min(m, n - 2)], run[Math.min(m + 1, n - 1)], dx / l, dy / l) }); } run = []; last = null; };
        const hook = (r) => { const k = sideOf(r.e, r.v > 0 ? 1 : -1); if (!k.o.m[k.i].has) return null; const S0 = k.S(clamp(r.s, 1, r.e.L - 1)); at(k.o, S0); const n = node(P4[0], P4[1]); k.o.brk.push({ S: S0, n }); return n; };
        let was = null; for (let i = 0; i < f.c.length; i++) { const x1 = f.p[i * 2], y1 = f.p[i * 2 + 1]; if (i) { const x0 = f.p[i * 2 - 2], y0 = f.p[i * 2 - 1], n = Math.max(1, Math.ceil((f.c[i] - f.c[i - 1]) / 2)); for (let k = 1; k <= n; k++) { const x = lerp(x0, x1, k / n), y = lerp(y0, y1, k / n), r = onRoad(x, y); if (r && !was) { const h = hook(r); if (h != null) run.push(N[h].x, N[h].y); flush(h); } else if (!r && was) { run = []; const h = hook(was); if (h != null) { run.push(N[h].x, N[h].y); last = h; } run.push(x, y); } else if (!r && k === n) { run.push(x1, y1); if (cnt.get(key(x1, y1)) > 2 && i < f.c.length - 1) { flush(null); run = [x1, y1]; } } was = r; } } else { was = onRoad(x1, y1); if (!was) run = [x1, y1]; } } if (!was) flush(null);
      }
      /* ora i marciapiedi, spezzati dove si attaccano strisce e vie pedonali */
      for (const c of chains) for (const o of c.sides) {
        let i = 0; const q = c.q; while (i < q.length) { if (!o.m[i].has) { i++; continue; } let k = i; while (k < q.length - 1 && o.m[k + 1].has) k++; let s0 = q[i].s0, s1 = q[k].s0 + q[k].e.L, n0 = null, n1 = null; if (i === 0 && o.cut[0]) { s0 = o.cut[0].t; n0 = o.cut[0].n; } if (k === q.length - 1 && o.cut[1]) { s1 = c.L - o.cut[1].t; n1 = o.cut[1].n; } const mk = (S0) => { at(o, S0); return node(P4[0], P4[1]); }; if (n0 == null) n0 = mk(s0); if (n1 == null) n1 = mk(s1);
          if (s1 - s0 < 0.6) link(n0, n1, [N[n0].x, N[n0].y, N[n1].x, N[n1].y], { ty: 0, w: 0.2 }); const T = [{ S: s0, n: n0 }, ...o.brk.filter((b) => b.S >= q[i].s0 - 0.01 && b.S <= q[k].s0 + q[k].e.L + 0.01).map((b) => ({ S: clamp(b.S, Math.min(s0, s1), Math.max(s0, s1)), n: b.n })).sort((a, b) => a.S - b.S), { S: s1, n: n1 }];
          if (s1 - s0 >= 0.6 || T.length > 2) for (let t = 1; t < T.length; t++) { const a = T[t - 1], b = T[t], p = [N[a.n].x, N[a.n].y]; let w = 9, em = q[i].e, es = o.m[i].es; for (let z = i; z <= k; z++) { const m = q[z], e = m.e; if (m.s0 + e.L < a.S || m.s0 > b.S) continue; w = Math.min(w, o.m[z].w); if (m.s0 <= (a.S + b.S) / 2) { em = e; es = o.m[z].es; } const cs = m.r > 0 ? [...e.c] : [...e.c].map((v) => e.L - v).reverse(); for (const u of cs) { const S0 = m.s0 + u; if (S0 > a.S + 0.5 && S0 < b.S - 0.5) { pos(e, m.r > 0 ? u : e.L - u, o.m[z].es * o.m[z].o, P4); p.push(P4[0], P4[1]); } } } p.push(N[b.n].x, N[b.n].y); link(a.n, b.n, p, { ty: 0, w: w > 8 ? 0.3 : w, e: em, s: es }); }
          i = k + 1; }
      }
      const isMid = new Map(mids.map((m) => [m.n, m])), mate = new Map(); for (const m of mids) { let b = null, bd = 26; for (const q of mids) { if (q.e === m.e || q === m) continue; const dx = q.x - m.x, dy = q.y - m.y, d = Math.hypot(dx, dy), f = Math.abs(dx * m.dx + dy * m.dy); if (d < bd && (dx * -m.dy + dy * m.dx) * m.side > -0.5 && f < 6 + d * 0.5) { bd = d; b = q; } } if (b) mate.set(m.n, b.n); }
      for (const c of cross) { if (c.ready !== undefined || (isMid.has(c.a) && !mate.has(c.a)) || (isMid.has(c.b) && !mate.has(c.b))) continue; const A = N[c.a], C = N[c.b]; raw(c.a, c.b, [A.x, A.y, C.x, C.y], { ty: 1, w: c.x.t === 6 ? 0.3 : 1.3, x: c.x, e: c.e }); }
      for (const [a, b] of mate) if (!N[a].l.some((s) => s.ty === 2 && (s.a === b || s.b === b))) raw(a, b, [N[a].x, N[a].y, N[b].x, N[b].y], { ty: 2, w: 0.5 });
      const off = (s) => { s.no = 1; for (const n of [s.a, s.b]) { const l = N[n].l, i = l.indexOf(s); if (i >= 0) l.splice(i, 1); } };
      for (let again = true; again; ) { again = false; for (const s of S) if (!s.no && (s.ty === 1 || s.ty === 2) && (N[s.a].l.length < 2 || N[s.b].l.length < 2)) { off(s); again = true; } }
      const S2 = S.filter((s) => !s.no), used = new Set(S2.filter((s) => s.x).map((s) => s.x)); return (me.net = { N, S: S2, x: cx, y: cy, R, id: (me.net ? me.net.id : 0) + 1, cross: [...used].map((x) => ({ x, e: x.e })) });
    };
    const WS = [1, 0, 0, 2.6, 0.4, 0.3];
    me.walkSpawn = (x, y, r0, r1, sees) => { const n = me.net; if (!n) return null; for (let t = 0; t < 5; t++) { const s = pick(n.S, (s) => (WS[s.ty] && s.L > 2 && Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.y0 - y, 0, y - s.y1)) < r1 ? s.L * WS[s.ty] * (s.e ? [0, 0.3, 0.8, 1.2, 1.6, 1.8, 1.8][s.e.lv] : 1) : 0)); if (!s) return null; const u = Math.random() * s.L, d = Math.random() < 0.5 ? 1 : -1, w = tidy(s, (Math.random() * 2 - 1) * s.w) * d; pos(s, u, w * d, Q4); const q = dist(Q4[0], Q4[1], x, y); if (q < r0 || q > r1 || (sees && sees(Q4[0], Q4[1], q))) continue; if (opt.solid && opt.solid(Q4[0], Q4[1])) continue; return { net: n.id, sg: s, dr: d, s: u, u: w, x: Q4[0], y: Q4[1], a: Math.atan2(Q4[3] * d, Q4[2] * d), hold: 0 }; } return null; };
    /* dopo un cambio di rete chi cammina si riaggancia dov'è */
    me.rehook = (p) => { const n = me.net; let b = null, bd = 6; for (const s of n.S) { if (p.x < s.x0 - 6 || p.x > s.x1 + 6 || p.y < s.y0 - 6 || p.y > s.y1 + 6) continue; const [d, u, v] = proj(s, p.x, p.y); if (d < bd) { bd = d; b = [s, u, v]; } } if (!b) return false; const s = b[0]; pos(s, b[1], 0, Q4); p.net = n.id; p.sg = s; p.s = b[1]; p.dr = Math.cos(p.a) * Q4[2] + Math.sin(p.a) * Q4[3] >= 0 ? 1 : -1; p.u = clamp(b[2] * p.dr, -s.w - 0.3, s.w + 0.3); p.nx = null; p.hold = 0; return true; };
    const nextSeg = (p) => { const n = p.dr > 0 ? p.sg.b : p.sg.a, N = me.net.N[n]; pos(p.sg, p.dr > 0 ? p.sg.L : 0, 0, Q4); const hx = Q4[2] * p.dr, hy = Q4[3] * p.dr, L = N.l.filter((s) => s !== p.sg); if (!L.length) return null; const s = pick(L, (s) => { const d = s.a === n ? 1 : -1; pos(s, d > 0 ? Math.min(2, s.L) : Math.max(0, s.L - 2), 0, Q4); const co = (Q4[0] - N.x) * hx + (Q4[1] - N.y) * hy, l = dist(Q4[0], Q4[1], N.x, N.y) || 1, k = co / l; if (p.sg.ty === 1 && s.ty === 1 && s.e === p.sg.e) return 0; const end = d > 0 ? s.b : s.a, blind = me.net.N[end].l.length < 2 && s.L < 30 ? 0.05 : 1; return Math.pow(1.12 + k, 2) * (s.ty === 1 ? (p.sg.ty === 2 ? 6 : 0.75) : s.ty === 2 ? (p.sg.ty === 1 ? 9 : 0) : s.ty === 3 ? 1.5 : s.ty === 4 ? 0.4 : 1) * blind + 0.002; }); return s ? { s, d: s.a === n ? 1 : -1 } : null; };
    /* via libera sulle strisce: verde per i pedoni; senza semaforo si guarda chi arriva */
    const mayCross = (x, need, T, big) => {
      if (x.t === 5) { if (walkLight(x.g, x.ax, T) !== 2 || walkLeft(x.g, x.ax, T) < Math.min(need, 9) * 0.55) return false; }
      for (const c of cars) { const g = toCross(c, x); if (g == null) continue; const f = g - c.len / 2 - 2; if (f < 0.2) { if (f > -c.len - 3.2 && (c.v > 0.3 || f > -3)) return false; continue; } if (c.v < 0.5) { if (x.t === 6 && f < 6) return false; continue; } if (x.t === 6 ? f / c.v < need + 1.6 : f < (c.v * c.v) / 5 + 1.8 && c.v > 1.2) return false; }
      for (const b of big || []) { const dx = x.px - b.x, dy = x.py - b.y, f = dx * Math.cos(b.a) + dy * Math.sin(b.a), s = Math.abs(-dx * Math.sin(b.a) + dy * Math.cos(b.a)); if (s < 9 && f > -(b.len || 8) / 2 - 1 && f < (b.len || 8) / 2 + (b.v || 0) * 5 + 3 && (b.v || 0) > 0.3) return false; }
      return true;
    };
    me.crossClear = () => { const n = me.net; if (n) for (const c of n.cross) { c.x.on.length = 0; if (c.x.px == null) { pos(c.e, c.x.s, 0, Q4); c.x.px = Q4[0]; c.x.py = Q4[1]; } } };
    /* un passo di una persona: resta sul marciapiede, aspetta al bordo, attraversa dritta */
    me.walk = (p, dt, env) => {
      if (p.net !== me.net.id && !me.rehook(p)) return false; const T = env.T; let s = p.sg, sp = p.v * (p.pace || 1);
      if (p.hold) { const x = p.nx.s.x; p.hold += dt; p.g += (0 - p.g) * Math.min(1, dt * 5); const need = p.nx.s.L / p.v; if (x.t === 4) x.on.push({ wait: 1, v: 0, d: 0 }); if ((p.dl = (p.dl || 0) - dt) < 0) { p.dl = 0.25 + Math.random() * 0.3; if (mayCross(x, need, T, env.big)) { p.hold = 0; take(p); } else if (p.hold > 100) { p.hold = 0; p.nx = null; p.dr = -p.dr; } } const n = me.net.N[p.nx && p.nx.d > 0 ? p.nx.s.b : p.nx ? p.nx.s.a : 0]; if (n && p.nx) p.a += wrap(Math.atan2(n.y - p.y, n.x - p.x) - p.a) * Math.min(1, dt * 2.6); return true; }
      if (s.ty === 1) { sp *= s.x.t === 5 && walkLight(s.x.g, s.x.ax, T) !== 2 ? 1.45 : 1.12; pos(s.e, s.x.s, 0, Q4); const v = (p.y - Q4[1]) * Q4[2] - (p.x - Q4[0]) * Q4[3]; s.x.on.push({ v, d: p.dr > 0 ? 1 : -1, p }); }
      let rest = p.dr > 0 ? s.L - p.s : p.s; if (!p.nx && rest < 2.4) { p.nx = nextSeg(p); if (!p.nx) { p.dr = -p.dr; p.u = -p.u; rest = p.dr > 0 ? s.L - p.s : p.s; } }
      if (rest < 0.12 && p.nx) { if (p.nx.s.ty === 1 && s.ty !== 1 && !mayCross(p.nx.s.x, p.nx.s.L / p.v, T, env.big)) { p.hold = 0.01; return true; } take(p); s = p.sg; rest = s.L; }
      /* bersaglio poco più avanti, sul bordo scelto; ai passaggi stretti ci si stringe */
      const L1 = 0.85, w = clamp(p.u, -s.w - 0.02, s.w + 0.02); let u = p.s + p.dr * Math.min(L1, rest); pos(s, u, (w + (p.off || 0)) * p.dr, Q4); let tx = Q4[0], ty = Q4[1]; if (rest < L1 && p.nx && p.nx.s.ty !== 1) { const q = p.nx, w2 = clamp(p.u, -q.s.w, q.s.w); pos(q.s, q.d > 0 ? L1 - rest : q.s.L - (L1 - rest), (w2 + (p.off || 0)) * q.d, Q4); tx = lerp(tx, Q4[0], 0.6); ty = lerp(ty, Q4[1], 0.6); }
      const av = env.avoid; if (av) { const cx = tx - av.x, cy = ty - av.y, cd = Math.hypot(cx, cy); if (cd < 1.25) { tx += (cx / (cd || 1)) * (1.25 - cd); ty += (cy / (cd || 1)) * (1.25 - cd); } }
      if (env.folk) for (const o of env.folk) { if (o === p || o.mate === p) continue; const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy); if (d > 2.4 || d < 0.01) continue; const c = Math.cos(p.a), n = Math.sin(p.a), f = dx * c + dy * n, l = -dx * n + dy * c; if (f > 0 && Math.abs(l) < 0.62) { const facing = Math.cos(o.a - p.a) < 0; const push = (0.62 - Math.abs(l)) * (facing || l >= 0 ? -1 : 1) * (1 - f / 2.6); p.u = clamp(p.u + push * dt * 2.2, -s.w, s.w); if (!facing && f < 1.1 && o.g > 0.2) sp = Math.min(sp, o.v * 0.92); } }
      let dx = tx - p.x, dy = ty - p.y; const l = Math.hypot(dx, dy) || 1; sp = Math.min(sp, l * 2.4); p.x += (dx / l) * sp * dt; p.y += (dy / l) * sp * dt; const fwd = sp * Math.max(0.2, (dx / l) * Math.cos(p.a) + (dy / l) * Math.sin(p.a)); p.s += p.dr * Math.min(p.v * (p.pace || 1) * 1.45, fwd) * dt * (l > 1.6 ? 0.4 : 1); p.g += (clamp(sp / p.v, 0, 1.4) - p.g) * Math.min(1, dt * 4); p.a += wrap(Math.atan2(dy, dx) - p.a) * Math.min(1, dt * 4.2); p.sp = sp;
      return true;
    };
    const take = (p) => { const q = p.nx; p.sg = q.s; p.dr = q.d; p.s = q.d > 0 ? 0 : q.s.L; p.u = clamp(p.u, -q.s.w, q.s.w); p.nx = null; if (q.s.ty !== 1 && q.s.ty !== 2) p.u = tidy(q.s, p.u * q.d) * q.d; };
    /* il bordo scelto non deve finire sulla carreggiata di una strada vicina */
    const tidy = (s, u) => { const n = clamp(Math.ceil(s.L / 2.2), 3, 14), bad = (v) => { for (let i = 0; i <= n; i++) { pos(s, s.L * (0.02 + (0.96 * i) / n), v, Q4); if (over(Q4[0], Q4[1], 0.05) || (opt.solid && opt.solid(Q4[0], Q4[1]))) return true; } return false; }; for (const k of [1, -1, 0.55, -0.55, 0.25, -0.25]) if (!bad(u * k)) return u * k; return 0; };

    /* ============ disegno del suolo: carreggiate, corsie, righe, strisce ============ */
    /* ogni pezzo: x0 y0 x1 y1, mezza larghezza, scorrimento, classe, corsie (vedi SEG_F e GRO_F) */
    const u4 = (m) => Math.round(m / 0.4), code = (e, solid) => e.nF + e.nB * 8 + (solid ? 64 : 0) + 256 * (u4(e.pR) + 16 * u4(e.pL));
    const wide = (e, s) => { const a = cap(e, 1), b = cap(e, -1), k = Math.min(18, e.L * 0.45) || 1, sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }; return Math.min(lerp(a, e.hw, sm(s / k)), lerp(b, e.hw, sm((e.L - s) / k))); }; me.wide = wide;
    /* dieci numeri per pezzo: gli ultimi due sono le mezze larghezze ai due capi; dentro gli incroci niente corsie */
    const legs = (j) => J[j].l.filter((o) => street(o.e)).length;
    /* una strada che finisce contro un'altra non deve sporgere dal cordolo opposto */
    const trim = (e, d) => { const u = out(e, d); let lim = 0, opp = false; for (const q of J[d > 0 ? e.a : e.b].l) { if (q.e === e && q.d === d) continue; const w = out(q.e, q.d), co = u.x * w.x + u.y * w.y, si = Math.abs(u.x * w.y - u.y * w.x); if (co < -0.72) opp = true; if (si > 0.35) lim = Math.max(lim, cap(q.e, q.d) / si); } return opp || !lim ? 0 : clamp(wide(e, d > 0 ? 0 : e.L) - lim, 0, e.L * 0.3); };
    me.ground = (L, o) => {
      for (const e of L) {
        const c = e.lv + (e.cob && e.one ? 0.75 : e.one ? 0.5 : e.cob ? 0.25 : 0), S = ctl(e).S.filter((s) => s.t === 3), hard = (s) => S.some((q) => { const u = q.d > 0 ? s : e.L - s; return u > q.u - 24 && u < q.u + 1; }), a = legs(e.a) > 2 ? cut(e, 1) : 0, b = e.L - (legs(e.b) > 2 ? cut(e, -1) : 0), fine = S.length || cap(e, 1) < e.hw - 0.2 || cap(e, -1) < e.hw - 0.2;
        const t0 = trim(e, 1), t1 = e.L - trim(e, -1), B = [t0, t1]; for (const u of e.c) if (u > t0 && u < t1) B.push(u); if (a > 0.3) B.push(a); if (b < e.L - 0.3) B.push(b); for (const q of S) { const u = q.d > 0 ? q.u : e.L - q.u, w = q.d > 0 ? q.u - 24 : e.L - q.u + 24; if (u > 0.3 && u < e.L - 0.3) B.push(u); if (w > 0.3 && w < e.L - 0.3) B.push(w); } B.sort((x, y) => x - y);
        for (let i = 1; i < B.length; i++) { const s0 = B[i - 1], l = B[i] - s0; if (l < 0.05) continue; const n = fine ? Math.max(1, Math.ceil(l / 5)) : 1; for (let k = 0; k < n; k++) { const u = s0 + (l * k) / n, w = s0 + (l * (k + 1)) / n, m = (u + w) / 2; pos(e, u, 0, Q4); const x0 = Q4[0], y0 = Q4[1]; pos(e, w, 0, Q4); o.push(x0, y0, Q4[0], Q4[1], e.hw, u % 8.4, c, m < a || m > b ? 0 : code(e, S.length && hard(m)), wide(e, u), wide(e, w)); } }
      }
      return corners(L, o);
    };
    /* angoli smussati: il cordolo gira con un raggio vero, non a spigolo */
    const corners = (L, o) => {
      const done = new Set(); for (const e of L) for (const j of [e.a, e.b]) {
        if (done.has(j)) continue; done.add(j); const q = J[j].l.filter((k) => k.e.lv >= 1).map((k) => ({ ...k, u: out(k.e, k.d) })).sort((x, y) => x.u.a - y.u.a), m = q.length; if (m < 2) continue;
        for (let i = 0; i < m; i++) { const A = q[i], C = q[(i + 1) % m]; let f = wrap(C.u.a - A.u.a); if (f <= 0) f += TAU; if (f < 0.45 || f > 2.7) continue; const wd = (o, t) => wide(o.e, o.d > 0 ? clamp(t, 0, o.e.L) : o.e.L - clamp(t, 0, o.e.L)), sn = Math.sin(f), co = Math.cos(f), h2 = Math.sin(f / 2), tn = Math.tan(f / 2), top = Math.max(A.e.lv, C.e.lv); let ha = wd(A, 0), hc = wd(C, 0), ta = 0, tc = 0; for (let z = 0; z < 3; z++) { ta = (hc + ha * co) / sn; tc = (ha + hc * co) / sn; ha = wd(A, ta); hc = wd(C, tc); } let r = Math.min(top < 2 ? 1.6 : top > 3 ? 5 : 3.4, (A.e.L * 0.45 - Math.max(0, ta)) * tn, (C.e.L * 0.45 - Math.max(0, tc)) * tn); while (r > 0.5 && (Math.abs(wd(A, ta + r / tn) - ha) > 0.3 || Math.abs(wd(C, tc + r / tn) - hc) > 0.3)) r *= 0.75; if (r < 0.5 || ta < -20 || ta > 34 || tc < -20 || tc > 34) continue;
          const kx = J[j].x + A.u.x * ta - A.u.y * ha, ky = J[j].y + A.u.y * ta + A.u.x * ha, bi = A.u.a + f / 2, R = r / h2, cx = kx + Math.cos(bi) * R, cy = ky + Math.sin(bi) * R, h = (R - r) / 2 + 0.06, a0 = A.u.a - PI / 2, sw = f - PI, n = 5, c = Math.min(A.e.lv, C.e.lv) + (A.e.cob && C.e.cob ? 0.25 : 0); let px = 0, py = 0; for (let k = 0; k <= n; k++) { const g = a0 + (sw * k) / n, x = cx + Math.cos(g) * (r + h), y = cy + Math.sin(g) * (r + h); if (k) o.push(px, py, x, y, h, k, Math.max(1, c), 0, h, h); px = x; py = y; } } }
      return o;
    };
    /* strisce (20), riga d'arresto (21), denti della precedenza (22), frecce (23 + tipo) */
    me.marks = (L, o) => {
      const bar = (e, s, v, hw, half, c, w, d) => { pos(e, s, v, Q4); const k = d || 1; o.push(Q4[0] - Q4[2] * half * k, Q4[1] - Q4[3] * half * k, Q4[0] + Q4[2] * half * k, Q4[1] + Q4[3] * half * k, hw, 0, c + (e.cob ? 0.25 : 0), w || 0, hw, hw); };
      for (const e of L) { const q = ctl(e); for (const x of q.X) if (x.t !== 6) bar(e, x.s, 0, e.hw, 1.9, 20);
        for (const s of q.S) { const n = lanes(e, s.d), a = side(e, s.d, 0), b = side(e, s.d, n - 1), z = s.d > 0 ? s.u : e.L - s.u; bar(e, z, (a + b) / 2, (Math.abs(b - a) + e.lw) / 2 - 0.12, s.t === 1 ? 0.35 : 0.25, s.t === 1 ? 22 : 21, 0, s.d);
          const T = s.d > 0 ? e.tF : e.tB; if (T.length === n && e.lw > 2.6) for (const back of [7.5, 24]) { const u = s.u - back; if (u < cut(e, s.d) + 5) continue; for (let i = 0; i < n; i++) { const m = T[n - 1 - i]; if (m) bar(e, s.d > 0 ? u : e.L - u, side(e, s.d, i), 0.9, 2.4, 23, m, s.d); } } } }
      return o;
    };

    /* ============ pali e cartelli ============ */
    me.posts = (x, y, R) => {
      const P = [], add = (k, e, s, v, face, o) => { pos(e, s, v, Q4); if (dist(Q4[0], Q4[1], x, y) > R || (opt.solid && opt.solid(Q4[0], Q4[1]))) return; const a = Math.atan2(Q4[3], Q4[2]) + face; P.push({ k, x: Q4[0], y: Q4[1], a, e, ...o }); };
      for (const e of near(x, y, R)) {
        const q = ctl(e), kr = e.hw + 0.45, kl = e.hw + 0.45;
        for (const s of q.S) { const z = s.d > 0 ? s.u : e.L - s.u, v = s.d > 0 ? -kr : kl, n = lanes(e, s.d), f = s.d > 0 ? PI : 0; if (s.t === 3) { add("sem", e, z + 0.5 * s.d, v, f, { g: s.g, ax: s.ax, arm: n >= 3 ? n * e.lw - 1.2 : 0 }); if (n >= 2 && e.one) add("sem", e, z + 0.5 * s.d, -v, f, { g: s.g, ax: s.ax, arm: 0 }); } else add(s.t === 2 ? "stop" : "dare", e, z, v, f); }
        for (const p of q.X) { if (p.t === 5) for (const s of [1, -1]) add("ped", e, p.s + 1.9 * s, s * (e.hw + 0.55), s > 0 ? -PI / 2 : PI / 2, { g: p.g, ax: p.ax }); else if (p.t === 4 && e.lv >= 3) { add("zebra", e, p.s - 2.3, -kr, PI); if (!e.one) add("zebra", e, p.s + 2.3, kl, 0); } }
        if (e.one && e.lv >= 2 && e.lv <= 3 && e.L > 26) { const A = J[e.a].l, C = J[e.b].l; if (A.filter((o) => street(o.e)).length > 2) add("senso", e, cut(e, 1) + 2.2, -kr, PI); if (C.filter((o) => street(o.e)).length > 2) { add("divieto", e, e.L - cut(e, -1) - 1.2, -kr, 0); if (e.hw > 3) add("divieto", e, e.L - cut(e, -1) - 1.2, kl, 0); } }
        if (e.v < 8.6 && e.v > 7.5 && e.lv >= 2 && e.L > 30) for (const d of e.one ? [1] : [1, -1]) { const j = J[d > 0 ? e.a : e.b]; if (j.l.some((o) => o.e.lv > e.lv && o.e.v > 10)) add("zona30", e, d > 0 ? cut(e, 1) + 4 : e.L - cut(e, -1) - 4, d > 0 ? -kr : kl, d > 0 ? PI : 0); }
      }
      return P;
    };

    /* ============ auto in sosta, solo dove la sosta esiste davvero ============ */
    me.parked = (L) => {
      const o = []; for (const e of L) { if (e.lv < 2) continue; const q = ctl(e); for (const s of [1, -1]) { const w = s > 0 ? e.pL : e.pR; if (w < 1) continue; const par = w < 3, step = par ? 5.7 : 2.62, a = cut(e, 1) + 6, b = e.L - cut(e, -1) - 6; for (let u = a, i = 0; u < b; u += step, i++) { const h = hash(e.k * 7.13 + i * 3.7 + s), t = u + step / 2; if (h < (par ? 0.13 : 0.18) || q.X.some((x) => Math.abs(x.s - t) < 6.5)) continue; if (gates(e, t)) continue; pos(e, t, s * (e.hw - w / 2 + (par ? 0.05 : 0.1)), Q4); const d = e.one || s < 0 ? 1 : -1, r = Math.atan2(Q4[3], Q4[2]) + (d < 0 ? PI : 0); o.push(Q4[0], Q4[1], par ? r : w < 4.6 ? r - (d > 0 ? s : -s) * -0.82 + (h > 0.6 ? 0 : PI) : r + PI / 2 * (h > 0.55 ? 1 : -1), hash(h * 991)); } } } return o;
    };
    const gates = (e, s) => { if (!e.gt) { e.gt = []; for (const j of [e.a, e.b]) for (const q of J[j].l) if (q.e.lv === 1) e.gt.push(j === e.a ? 0 : e.L); } return e.gt.some((g) => Math.abs(g - s) < 5); };

    /* ============ cose ferme: lampioni, alberi, arredo ============ */
    const cloud = (r) => { const n = r[0].length, xs = new Float32Array(n), ys = new Float32Array(n), G2 = new Map(); let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[0][i]; y += r[1][i]; xs[i] = OX + x / 10; ys[i] = OY + y / 10; const k = Math.floor(xs[i] / CELL) * 4096 + Math.floor(ys[i] / CELL); (G2.get(k) || G2.set(k, []).get(k)).push(i); } return (x0, y0, x1, y1, fn) => cellsOf(x0, y0, x1, y1, (k) => { for (const i of G2.get(k) || []) if (xs[i] >= x0 && xs[i] < x1 && ys[i] >= y0 && ys[i] < y1) fn(xs[i], ys[i], r[2][i], r[3] ? r[3][i] : 0, r[4] ? r[4][i] : -1); }); };
    me.lamps = cloud(D.L); me.trees = cloud(D.A); me.things = cloud(D.O); me.names = D.n; me.rails = D.T.map(abs);
    me.where = (x, y) => { let b = null, bd = 40; for (const e of near(x, y, 40)) { if (e.lv < 2) continue; const [d, s, v] = proj(e, x, y); if (d - e.hw < bd) { bd = d - e.hw; b = { e, s, v, d, off: d - e.hw }; } } return b; };

    /* percorso a piedi lungo le strade: dalla mezzeria al marciapiede, sempre dallo stesso lato finché si può */
    me.pave = (R) => {
      if (!R || R.length < 2) return R; const o = []; let sideNow = 0, last = null; const put2 = (x, y) => { const n = o.length; if (!n || dist(o[n - 1][0], o[n - 1][1], x, y) > 0.6) o.push([x, y]); };
      const pts = []; for (let i = 1; i < R.length; i++) { const l = dist(R[i][0], R[i][1], R[i - 1][0], R[i - 1][1]), n = Math.max(1, Math.ceil(l / 4)); for (let k = i > 1 ? 1 : 0; k <= n; k++) pts.push([lerp(R[i - 1][0], R[i][0], k / n), lerp(R[i - 1][1], R[i][1], k / n)]); }
      for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; let w = null, wd = 1e9; for (const e of near(x, y, 14)) { if (e.lv < 2) continue; const [d, s, v] = proj(e, x, y); if (d < e.hw + 0.4 && d < wd) { pos(e, s, 0, Q4); if (Math.abs((Q4[2] * dx + Q4[3] * dy) / l) > 0.8) { wd = d; w = { e, s, v, k: Math.sign(Q4[2] * dx + Q4[3] * dy) }; } } } if (!w) { put2(x, y); if (!near(x, y, 2).some((e) => e.lv > 1 && proj(e, x, y)[0] < e.hw)) { last = null; } continue; } const can = (s) => (s > 0 ? w.e.wL && !median(w.e) : w.e.wR); if (!last || last !== w.e) { const pr = o[o.length - 1]; let s = sideNow * w.k; if (!s) s = pr ? Math.sign(proj(w.e, pr[0], pr[1])[2]) || -1 : -w.k; if (!can(s)) s = -s; sideNow = s * w.k; last = w.e; } const s = sideNow * w.k; pos(w.e, clamp(w.s, 1, w.e.L - 1), s * kerb(w.e, s), Q4); put2(Q4[0], Q4[1]); }
      return o.length > 1 ? o : R;
    };
    me.fit = (k, hw) => { const e = E[k]; if (!e || hw >= e.hw - 0.05) return; const f = clamp(hw / e.hw, 0.5, 1); e.lw *= f; e.pR *= f; e.pL *= f; e.hw *= f; for (const q of ["cA", "cB", "q", "fL", "fR", "wA", "wB"]) e[q] = null; for (const j of [e.a, e.b]) for (const o of J[j].l) { o.e.cA = o.e.cB = o.e.wA = o.e.wB = null; o.e.q = null; } curves.clear(); clash.clear(); };
    /* quando arrivano le case intorno, le larghezze libere si misurano di nuovo */
    me.fresh = (L) => { for (const e of L) e.fL = e.fR = e.md = null; }; me.over = over; me.legs = legs; me.lanes = lanes;
    me.box = [B[0], B[1], B[2], B[3]]; me.E = E; me.J = J; me.pos = pos; me.proj = proj; me.cut = cut; me.near = near; me.side = side; me.exits = exits; me.uEnd = uEnd; me.kerb = kerb; me.median = median; me.dims = () => [E.length, J.length, F.length];
    return me;
  }
  /* il file è compresso: lo apre il browser stesso */
  Traffico.load = async (url, opt) => { const r = await fetch(url); if (!r.ok) throw new Error("strade " + r.status); let s; if (typeof DecompressionStream === "undefined") throw new Error("strade: browser senza decompressione"); s = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json(); return Traffico(s, opt); };
  root.Traffico = Traffico;
})(typeof window !== "undefined" ? window : globalThis);
