/* Quello che si muove nelle gite: la seggiovia di Zugliget, il trenino illuminato di Széchenyi-hegy, gli igloo sul lungofiume davanti al Parlamento.
   Tracciati di OpenStreetMap; piloni, seggiole, carrozze e igloo sono ricostruiti. Orari in minuti dalla mezzanotte, un elenco per giorno. */
window.Gite = function (K) {
  "use strict";
  const { Many, road, loc, kit, hash } = K, me = {}, lerp = (a, b, t) => a + (b - a) * t, dist = (a, b, c, d) => Math.hypot(a - c, b - d);
  const O = {}; for (const n of ["seg", "pil", "sta", "car", "loco", "igl"]) O[n] = new Many(kit[n], 12);

  /* ---------- seggiovia: due funi parallele, piloni ogni sessanta metri, una seggiola ogni quindici ---------- */
  const S = { a: [18.974445, 47.516621], b: [18.960776, 47.515838], v: 1.45, passo: 15, m: 2.2, ore: [[600, 930], [600, 930], [600, 930], [600, 930]] };
  { const [ax, ay] = loc(...S.a), [bx, by] = loc(...S.b); S.L = dist(ax, ay, bx, by); S.o = [ax, ay]; S.t = [(bx - ax) / S.L, (by - ay) / S.L]; S.n = [S.t[1], -S.t[0]]; S.h = Math.atan2(S.t[1], S.t[0]); }
  const suLinea = (s, l) => [S.o[0] + S.t[0] * s + S.n[0] * l, S.o[1] + S.t[1] * s + S.n[1] * l];
  function linea() {                                            /* quote delle funi: si alzano dove il bosco sale */
    if (S.P) return true; const g = (s) => road(...suLinea(s, 0)); if (g(0) < -900 || g(S.L) < -900) return false;
    const P = [[0, 2.86], [9, 4.4], [34, 7.6]]; const n = Math.round((S.L - 90) / 58); for (let i = 1; i <= n; i++) P.push([34 + ((S.L - 68) * i) / (n + 1), 8.4]); P.push([S.L - 34, 7.6], [S.L - 9, 4.4], [S.L, 2.86]);
    S.P = P.map(([s, h]) => ({ s, h, z: g(s) + h }));
    for (let k = 0; k < 3; k++) for (let i = 2; i < S.P.length - 3; i++) { const a = S.P[i], b = S.P[i + 1]; let d = 9; for (let u = 0.1; u < 0.95; u += 0.1) d = Math.min(d, fune(lerp(a.s, b.s, u)) - g(lerp(a.s, b.s, u))); if (d < 6) for (const q of [a, b]) { q.h += (6 - d) * 0.7; q.z += (6 - d) * 0.7; } }
    return true;
  }
  const freccia = (l) => l * 0.013;
  function fune(s) { const P = S.P; let i = 0; while (i < P.length - 2 && P[i + 1].s < s) i++; const a = P[i], b = P[i + 1], u = (s - a.s) / (b.s - a.s); return lerp(a.z, b.z, u) - freccia(b.s - a.s) * 4 * u * (1 - u); }
  const vicino = (x, y, r) => { const u = Math.max(0, Math.min(S.L, (x - S.o[0]) * S.t[0] + (y - S.o[1]) * S.t[1])); return dist(...suLinea(u, 0), x, y) < r; };
  /* sotto le funi il bosco è tagliato; niente alberi nemmeno sui binari e dentro gli igloo */
  me.sgombra = (x, y) => vicino(x, y, 6.2) || me.dentro(x, y, 3) || T.L.some((q, i) => i && lato(x, y, T.L[i - 1], q) < 3.4);
  const lato = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(a[0] + dx * u, a[1] + dy * u, x, y); };

  /* ---------- trenino: sta in stazione prima di partire, poi si avvia ---------- */
  const T = { o: [18.97815, 47.49435], P: [[-59.5, -83.2], [-73.3, -68.3], [-92.2, -51.3], [-103.1, -39.2], [-132.6, 0.3], [-137, 8], [-156, 50], [-177.8, 92.7], [-207.2, 134.7], [-320.2, 285.6]], ore: [[650, 768, 905, 1015], [650, 768, 905, 1015], [650, 768, 905, 1015], []], fermo: 119, passi: [0, -11.6, -23.7, -35.8] };
  { const [x, y] = loc(...T.o); T.L = T.P.map((p) => [x + p[0], y + p[1]]); T.c = [0]; for (let i = 1; i < T.L.length; i++) T.c.push(T.c[i - 1] + dist(...T.L[i - 1], ...T.L[i])); T.fine = T.c[T.c.length - 1]; }
  const sulBinario = (s) => { let i = 0; while (i < T.c.length - 2 && T.c[i + 1] < s) i++; const a = T.L[i], b = T.L[i + 1], u = (s - T.c[i]) / (T.c[i + 1] - T.c[i]); return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]; };
  const testa = (giorno, m) => { for (const p of T.ore[Math.max(0, Math.min(3, giorno))]) { if (m >= p - 22 && m < p) return T.fermo; if (m >= p && m < p + 3) { const t = (m - p) * 60, s = T.fermo + (t < 22 ? 0.125 * t * t : 60.5 + 5.5 * (t - 22)); return s < T.fine - 2 ? s : null; } } return null; };

  /* ---------- igloo: in fila sul marciapiede del lungofiume ---------- */
  const G = { q: [[19.03955, 47.50585], [19.03948, 47.505889], [19.03962, 47.505811], [19.03969, 47.505772]].map((c) => { const [x, y] = loc(...c); return [x + 0.91, y + 0.26, ((90 - 74) * Math.PI) / 180, 0]; }), r: 1.85, /* chi guarda sta un metro dietro il centro, vicino all'ingresso */ ore: [[660, 1380], [660, 1380], [660, 1320], [660, 1320]] };
  { const [x, y] = loc(19.0616, 47.50355), a = ((90 - 241) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); for (const v of [0, -4.6, 4.6]) G.q.push([x + c * 0.95 - s * v, y + s * 0.95 + c * v, a, 31]); } /* quelli sulla terrazza del 360 */
  me.vista = (x, y) => G.q.some((q) => { if (q[3]) return false; const c = Math.cos(q[2]), s = Math.sin(q[2]), u = (x - q[0]) * c + (y - q[1]) * s, v = -(x - q[0]) * s + (y - q[1]) * c; return u > -3 && u < 14 && Math.abs(v) < 6; }); /* davanti agli igloo non si parcheggia: si guarda il Parlamento */
  me.dentro = (x, y, r) => G.q.some((c) => !c[3] && dist(c[0], c[1], x, y) < (r || G.r));

  /* piloni e funi non cambiano: si rifanno con l'arredo */
  const LA = loc(19.03878, 47.48983); /* il lampione accanto alla statua degli innamorati */
  me.dress = (x, y, put) => {
    if (dist(LA[0], LA[1], x, y) < 200) put.lamp(LA[0] + 2.2, LA[1] + 2.4);
    if (vicino(x, y, 900) && linea()) { const P = S.P; for (let i = 0; i < P.length; i++) { const p = P[i], [a, b] = suLinea(p.s, 0); if (i && i < P.length - 1 && dist(a, b, x, y) < 520) { put.pole(a, b, road(a, b) - 0.4, p.z + 0.55, p.h > 6 ? 4.6 : 3.4); } if (i) for (const l of [-S.m, S.m]) { const [c, d] = suLinea(P[i - 1].s, l), [e, f] = suLinea(p.s, l), n = p.s - P[i - 1].s; put.wire(c, d, P[i - 1].z, e, f, p.z, freccia(n), Math.max(4, Math.round(n / 5))); } } }
  };

  const chi = new Map(), gente = (k, f) => { let q = chi.get(k); if (!q) { if (chi.size > 60) chi.clear(); chi.set(k, (q = { ...K.vesti(f), sfasa: hash(k.length * 7.3 + k.charCodeAt(1)) * 40, hat: hash(k.charCodeAt(2) || 3) < 0.6 })); } return q; };
  let sedute = [];
  /* ogni fotogramma: dove stanno seggiole, treno e luci */
  me.frame = (p, vede, g, giorno, m, t, q, notte) => {
    for (const n in O) O[n].clear(); sedute = []; const R = [130, 190, 270, 360][q];
    if (vicino(p[0], p[1], R) && linea()) {
      const o = S.ore[Math.max(0, Math.min(3, giorno))], gira = o && m >= o[0] && m < o[1], fase = gira ? t * S.v : 0, N = Math.floor((2 * S.L) / S.passo);
      for (const s of [0, S.L]) { const [x, y] = suLinea(s, 0); if (dist(x, y, p[0], p[1]) < R && vede(x, y, S.P[0].z, 7)) O.sta.push(x, y, (s ? S.P[S.P.length - 1].z : S.P[0].z) - 2.86, S.h + (s ? Math.PI : 0), 1, 1, 1, 0, gira ? t * S.v / 2.2 : 0, 0, 0, 0); }
      for (let i = 1; i < S.P.length - 1; i++) { const [x, y] = suLinea(S.P[i].s, 0), z = S.P[i].z; if (dist(x, y, p[0], p[1]) < R && vede(x, y, z, 3)) O.pil.push(x, y, z, S.h, 1, 1, 1, 0, 0, 0, 0, 0); }
      for (let i = 0; i < N; i++) {
        const c = (((i * S.passo + fase) % (2 * S.L)) + 2 * S.L) % (2 * S.L), su = c < S.L, s = su ? c : 2 * S.L - c, l = su ? S.m : -S.m, [x, y] = suLinea(s, l), d = dist(x, y, p[0], p[1]); if (d > R) continue; const z = fune(s); if (!vede(x, y, z - 1.5, 2.2)) continue; const a = S.h + (su ? 0 : Math.PI); O.seg.push(x, y, z, a, 1, 1, 1, 0, 0, 0, 0, 0);
        const h = hash(i * 3.7 + 1.1); if (!gira || d > 62 || s < 6 || s > S.L - 6 || h > (su ? 0.62 : 0.3)) continue; for (const k of h < 0.12 ? [0] : [-0.26, 0.26]) sedute.push([d, gente("s" + i + (k > 0 ? "b" : "a"), k <= 0 ? hash(i) < 0.6 : hash(i + 9) < 0.4), x - Math.cos(a) * 0.2 - Math.sin(a) * k, y - Math.sin(a) * 0.2 + Math.cos(a) * k, z - 2.79, a, 0]);
      }
    }
    const s0 = dist(T.L[3][0], T.L[3][1], p[0], p[1]) < 420 ? testa(giorno, m) : null;
    if (s0 != null) T.passi.forEach((o, i) => {
      const s = s0 + o - 5, a = sulBinario(s + 3.4), b = sulBinario(s - 3.4), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = road(x, y) + 0.12, h = Math.atan2(a[1] - b[1], a[0] - b[0]), d = dist(x, y, p[0], p[1]); if (d > R + 60 || !vede(x, y, z + 1.6, 7)) return; const ca = Math.cos(h), sa = Math.sin(h), sl = 200 + Math.max(-0.08, Math.min(0.08, (road(...a) - road(...b)) / 6.8));
      O[i ? "car" : "loco"].push(x, y, z, h, 1, 1, sl, hash(i + 3), 0, 0, 0, 1); if (notte < 0.03) return; const lu = (u, v, w, r, e, c, k) => g.push(x + ca * u - sa * v, y + sa * u + ca * v, z + w + u * (sl - 200), r, c[0] * e, c[1] * e, c[2] * e, k), L = i ? 5.72 : 4.9, W = i ? 1.13 : 1.16, H = i ? 2.62 : 2.98, B = [2.2, 1.35, 0.6], CO = [[2.3, 0.25, 0.12], [0.3, 1.9, 0.35], [0.35, 0.6, 2.6], [2.2, 1.5, 0.25], [1.9, 0.35, 1.7]], n = Math.round(((d < 45 ? 34 : 17) * L) / 5.7), e = 0.9 * notte, r = d < 45 ? 0.075 : 0.13;
      for (let j = 0; j <= n; j++) { const u = lerp(-L, L, j / n); for (const f of [-1, 1]) { lu(u, f * W, H, r, e, B, hash(j * 3 + i) * 0.6); lu(u, f * W, 0.8, r, e, B, hash(j * 5 + i) * 0.6); lu(u, f * W, 1.62 + 0.09 * Math.sin(j * 1.9), r * 1.1, e, CO[(j + i) % 5], hash(j * 7 + i) * 0.6); } }
      for (const u of [-L, L]) for (const f of [-1, 1]) for (let j = 1; j < 7; j++) lu(u, f * W * 0.98, lerp(0.8, H, j / 7), r, e, B, hash(j + u) * 0.6);
      if (!i) for (const f of [-1, 1]) lu(5.02, f * 0.72, 1.28, 0.4, 1 * notte, [2.2, 2, 1.6], -1);
    });
    if (G.q.some((c) => dist(c[0], c[1], p[0], p[1]) < 130)) G.q.forEach((c, i) => {
      const a = c[2], z = road(c[0], c[1]) + c[3]; if (!vede(c[0], c[1], z + 1, 2.4)) return; const d = dist(c[0], c[1], p[0], p[1]), o = G.ore[Math.max(0, Math.min(3, giorno))], ap = m >= o[0] && m < o[1]; O.igl.push(c[0], c[1], z, a, 1, 1, 1, i, 0, 0, 0, 0); if (!ap) return; const ca = Math.cos(a), sa = Math.sin(a), e = 0.25 + 0.75 * notte;
      for (let j = 0; j < kit.igl.luci.length; j++) { const q = kit.igl.luci[j]; if (d > 30 && j % 2) continue; g.push(c[0] + ca * q[0] - sa * q[1], c[1] + sa * q[0] + ca * q[1], z + q[2], d > 30 ? 0.09 : d > 6 ? 0.045 : 0.02, 2.1 * e, 1.25 * e, 0.5 * e, hash(j + i * 9) * 0.6); }
      g.push(c[0] + ca * 0.92, c[1] + sa * 0.92, z + 0.93, 0.06, 1.5 * e, 0.8 * e, 0.25 * e, 0.3); if (d > 1.5 && d < 40) for (const k of [-1, 1]) sedute.push([d, gente("i" + i + (k > 0 ? "b" : "a"), k < 0), c[0] + ca * 0.92 - sa * k * 0.72, c[1] + sa * 0.92 + ca * k * 0.72, z + 0.03, a - (k * Math.PI) / 2, 1]);
    });
  };
  /* chi è seduto su seggiole e tavolini, i più vicini per primi */
  me.siedi = (n, metti) => { sedute.sort((a, b) => a[0] - b[0]); for (const q of sedute.slice(0, n)) metti(q[1], q[2], q[3], q[4], q[5], q[6]); };
  me.draw = (mir) => { for (const n in O) if (!mir || n === "car" || n === "loco") O[n].draw(); };
  me.vetri = (dis) => { if (dis) O.igl.draw(); return O.igl.c > 0; };
  me.S = S; me.fune = (s) => (linea() ? fune(s) : null); me.suLinea = suLinea; me.T = T; me.sulBinario = sulBinario; me.G = G;
  return me;
};
