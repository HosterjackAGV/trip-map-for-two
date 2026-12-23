/* I tram nella scena: seguono l'orario ufficiale all'ora mostrata; quando siete lì, i dati in tempo reale prendono il posto dell'orario. */
window.Fleet = function (scene) {
  "use strict";
  const T = window.TRAMS || { p: [], days: [[], [], [], []] }, CAR = 8.6, { loc, road, RIVER } = window.Scene;
  const unpoly = (s) => { const o = []; let i = 0, a = 0, b = 0; while (i < s.length) for (const k of [0, 1]) { let r = 0, h = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 31) << h; h += 5; } while (c >= 32); const v = r & 1 ? ~(r >> 1) : r >> 1; if (k) { b += v; o.push([b / 1e5, a / 1e5]); } else a += v; } return o; };
  function path(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { p: pts, c, L: c[c.length - 1], z: null }; }
  function heights(q) { const n = Math.ceil(q.L / 18) + 1; q.z = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { const a = at(q, Math.min(q.L, i * 18)); q.z[i] = q.water ? RIVER : road(a[0], a[1]); } }
  function at(q, s) { const c = q.c; s = s < 0 ? 0 : s > q.L ? q.L : s; let a = 0, b = c.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (c[m] <= s) a = m; else b = m; } const t = (s - c[a]) / (c[b] - c[a] || 1), p = q.p[a], r = q.p[b]; return [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]; }
  const P = T.p.map((p) => { const d = []; p.d.reduce((a, v) => { d.push(a + v); return a + v; }, 0); return { r: p.r, n: p.n, d, g: p.g, f: p.f, q: null, F: [], fest: p.r.includes("\u2746") }; });
  const line = (p) => p.q || (p.q = path(unpoly(p.g).map((c) => loc(c[0], c[1]))));
  const prof = (p, i) => p.F[i] || (p.F[i] = [0, ...p.f[i].split(",").map(Number)]);
  const D = T.days.map((d) => d.map((x) => { const s = []; x.slice(2).reduce((a, v) => { s.push(a + v); return a + v; }, 0); return { p: P[x[0]], f: x[1], s }; }));
  /* il battello delle luci: tre giri al giorno, in due dei quattro giorni, dal molo di Kossuth tér */
  const boat = { q: path([[-428, 900], [-438, 165], [-30, -720], [396, -1290], [880, -1920], [960, -2010], [900, -2050], [820, -1985], [330, -1330], [-95, -765], [-505, 160], [-520, 900], [-470, 1560], [-420, 1600], [-385, 1540], [-428, 900]]), at: [855, 915, 975] }; boat.q.water = true;
  let day = 0, base = 0, t0 = performance.now(), act = [], picked = -1, live = null;
  const now = () => base + (performance.now() - t0) / 1000;
  /* posizione lungo la linea: parte e frena dolcemente, sosta di qualche secondo alle fermate */
  const ease = (t) => t * t * (3 - 2 * t);
  function where(p, f, s0, sec) { const o = prof(p, f), m = (sec - s0 * 60) / 60; if (m < 0 || m > o[o.length - 1]) return -1; let i = 0; while (i < o.length - 2 && o[i + 1] <= m) i++; const len = Math.max(0.35, o[i + 1] - o[i]), t = Math.min(1, ((m - o[i]) / len) * (1 + 0.3 / len)); return p.d[i] + (p.d[i + 1] - p.d[i]) * ease(t); }
  function pick(sec) { act = []; const m = sec / 60; for (const g of D[day] || []) { const o = prof(g.p, g.f), L = o[o.length - 1]; let a = 0, b = g.s.length; while (a < b) { const c = (a + b) >> 1; if (g.s[c] < m - L) a = c + 1; else b = c; } for (; a < g.s.length && g.s[a] <= m + 0.5; a++) act.push([g.p, g.f, g.s[a]]); } picked = sec; }
  function setLive(l) {
    if (!l) { live = null; return 0; }
    live = [];
    for (const s of l) for (const p of P) { if (p.r !== s.r) continue; if (!p.sx) { const q = line(p); p.sx = p.d.map((d) => at(q, d)); } const a = loc(s.a[0], s.a[1]), b = loc(s.b[0], s.b[1]); let hit = -1; for (let i = 0; i + 1 < p.sx.length; i++) if (Math.hypot(p.sx[i][0] - a[0], p.sx[i][1] - a[1]) < 70 && Math.hypot(p.sx[i + 1][0] - b[0], p.sx[i + 1][1] - b[1]) < 70) { hit = i; break; } if (hit >= 0) { live.push({ p, i: hit, t0: s.t0, t1: s.t1, late: s.late, id: s.id }); break; } }
    return live.length;
  }
  function put(I, n, x, y, z, h, sx, sy, sz, c, k) { const o = n * 12; I[o] = x; I[o + 1] = y; I[o + 2] = z; I[o + 3] = h; I[o + 4] = sx; I[o + 5] = sy; I[o + 6] = sz; I[o + 7] = 0; I[o + 8] = c[0]; I[o + 9] = c[1]; I[o + 10] = c[2]; I[o + 11] = k; }
  const YEL = [1, 0.79, 0.08], RED = [0.93, 0.95, 1], me = { shown: 0 };
  function draw(I, v) {
    const sec = now(), k = Math.min(7, Math.max(1, v.mpp * 2.1)); if (!live && Math.abs(sec - picked) > 4) pick(sec);
    let n = 0; const max = I.length / 12 - 8, Rx = v.at[0], Ry = v.at[1];
    const train = (p, s) => {
      const q = line(p); if (!q.z) heights(q); const c = at(q, s); if (Math.abs(c[0] - Rx) > v.R || Math.abs(c[1] - Ry) > v.R) return; const L = CAR * k * 0.94;
      for (let i = 0; i < p.n && n < max; i++) { const h = s - i * CAR * k, a = at(q, h), b = at(q, h - L); if (h - L < 0 && i) break; const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, zi = Math.max(0, h - L / 2) / 18, j = Math.min(q.z.length - 2, zi | 0), z = q.z[j] + (q.z[j + 1] - q.z[j]) * (zi - j); put(I, n++, x, y, z + 0.4, Math.atan2(a[1] - b[1], a[0] - b[0]), L, 2.5 * k, 3.5 * k, p.fest ? RED : YEL, (i === 0 ? 1 : i === p.n - 1 ? -1 : 0) + (p.fest ? 8 : 0)); }
    };
    if (live) { const t = Date.now(); for (const l of live) { if (t < l.t0 - 25e3 || t > l.t1 + 25e3) continue; const f = Math.min(1, Math.max(0, (t - l.t0) / Math.max(1, l.t1 - l.t0))); train(l.p, l.p.d[l.i] + (l.p.d[l.i + 1] - l.p.d[l.i]) * ease(f)); } }
    else for (const [p, f, s] of act) { const d = where(p, f, s, sec); if (d >= 0) train(p, d); }
    if (day === 1 || day === 2) for (const m of boat.at) { const f = (sec / 60 - m) / 58; if (f < 0 || f > 1 || n >= max) continue; const q = boat.q, d = f * q.L, a = at(q, d + 12), b = at(q, d - 12), s = Math.min(k, 4), h = Math.atan2(a[1] - b[1], a[0] - b[0]); put(I, n++, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, RIVER, h, 36 * s, 7 * s, 2.2 * s, [0.95, 0.95, 0.93], 0); put(I, n++, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, RIVER + 2.2 * s, h, 26 * s, 5.6 * s, 2.8 * s, [0.98, 0.96, 0.9], 8); }
    me.shown = n; return n;
  }
  /* gli stessi tram a grandezza vera, per la vista dalla strada: [x, y, z, angolo, testa 1 o coda -1, natalizio, caso, linea] */
  me.list = (c, R) => {
    const sec = now(), o = []; if (!live && Math.abs(sec - picked) > 4) pick(sec);
    const train = (p, s, v) => { const q = line(p), m = at(q, s); if (Math.abs(m[0] - c[0]) > R + 40 || Math.abs(m[1] - c[1]) > R + 40) return; for (let i = 0; i < p.n; i++) { const h = s - i * CAR; if (h - CAR < 0 && i) break; const a = at(q, h), b = at(q, h - CAR * 0.94); o.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0, Math.atan2(a[1] - b[1], a[0] - b[0]), i === 0 ? 1 : i === p.n - 1 ? -1 : 0, p.fest, (i * 0.37 + q.L * 0.013) % 1, p.r.replace(/[^0-9A-Z]/g, ""), v || 0]); } };
    if (live) { const t = Date.now(); for (const l of live) if (t > l.t0 - 25e3 && t < l.t1 + 25e3) { const f = Math.min(1, Math.max(0, (t - l.t0) / Math.max(1, l.t1 - l.t0))); const L = l.p.d[l.i + 1] - l.p.d[l.i]; train(l.p, l.p.d[l.i] + L * ease(f), (L * 6 * f * (1 - f) * 1000) / Math.max(1, l.t1 - l.t0)); } }
    else for (const [p, f, s] of act) { const d = where(p, f, s, sec); if (d >= 0) train(p, d, Math.max(0, where(p, f, s, sec + 0.5) - d) * 2); }
    return o;
  };
  me.boats = () => { const o = [], sec = now(); if (day === 1 || day === 2) for (const m of boat.at) { const f = (sec / 60 - m) / 58; if (f < 0 || f > 1) continue; const q = boat.q, d = f * q.L, a = at(q, d + 12), b = at(q, d - 12); o.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], a[0] - b[0]), 1.2, 0.5]); } return o; };
  me.draw = draw; me.setLive = setLive; me.set = (d, s) => { day = d; base = s; t0 = performance.now(); picked = -1; }; me.time = () => [day, now()]; me.isLive = () => !!live;
  me.near = (route, dir) => P.filter((p) => p.r === route);
  scene.fleet(draw); return me;
};
