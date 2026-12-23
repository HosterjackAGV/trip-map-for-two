/* Il cielo vero di quella notte sopra Budapest: Sole, Luna, pianeti (metodo di Schlyter), 922 stelle e costellazioni. */
(function () {
  "use strict";
  const R = Math.PI / 180, LON = 19.05, LAT = 47.4975, D = window.CIELO_DATI, s = (a) => Math.sin(a * R), c = (a) => Math.cos(a * R), rev = (a) => ((a % 360) + 360) % 360;
  const EL = {
    mercury: [48.3313, 3.24587e-5, 7.0047, 5e-8, 29.1241, 1.01444e-5, 0.387098, 0.205635, 5.59e-10, 168.6562, 4.0923344368],
    venus: [76.6799, 2.4659e-5, 3.3946, 2.75e-8, 54.891, 1.38374e-5, 0.72333, 0.006773, -1.302e-9, 48.0052, 1.6021302244],
    mars: [49.5574, 2.11081e-5, 1.8497, -1.78e-8, 286.5016, 2.92961e-5, 1.523688, 0.093405, 2.516e-9, 18.6021, 0.5240207766],
    jupiter: [100.4542, 2.76854e-5, 1.303, -1.557e-7, 273.8777, 1.64505e-5, 5.20256, 0.048498, 4.469e-9, 19.895, 0.0830853001],
    saturn: [113.6634, 2.3898e-5, 2.4886, -1.081e-7, 339.3939, 2.97661e-5, 9.55475, 0.055546, -9.499e-9, 316.967, 0.0334442282],
  };
  const PN = { mercury: [["Mercurio", "Mercury", "水星"], [0.9, 0.85, 0.8]], venus: [["Venere", "Venus", "金星"], [1, 0.98, 0.9]], mars: [["Marte", "Mars", "火星"], [1, 0.55, 0.32]], jupiter: [["Giove", "Jupiter", "木星"], [1, 0.93, 0.8]], saturn: [["Saturno", "Saturn", "土星"], [1, 0.9, 0.68]] };
  function kepler(M, e) { let E = M + (e / R) * s(M) * (1 + e * c(M)); for (let i = 0; i < 6; i++) E -= (E - (e / R) * s(E) - M) / (1 - e * c(E)); return E; }
  function orbit(N, i, w, a, e, M) { const E = kepler(rev(M), e), x = a * (c(E) - e), y = a * Math.sqrt(1 - e * e) * s(E), v = Math.atan2(y, x) / R, r = Math.hypot(x, y), u = v + w; return { r, v, lon: 0, x: r * (c(N) * c(u) - s(N) * s(u) * c(i)), y: r * (s(N) * c(u) + c(N) * s(u) * c(i)), z: r * s(u) * s(i) }; }
  /* tutto ciò che serve per un istante */
  function at(ms) {
    const d = ms / 864e5 + 2440587.5 - 2451543.5, ob = 23.4393 - 3.563e-7 * d, ws = 282.9404 + 4.70935e-5 * d, es = 0.016709 - 1.151e-9 * d, Ms = rev(356.047 + 0.9856002585 * d), Ls = rev(Ms + ws);
    const so = orbit(0, 0, ws, 1, es, Ms), ut = (((d - Math.floor(d)) * 24) % 24 + 24) % 24, lst = rev(Ls + 180 + ut * 15 + LON);
    /* equatoriali -> orizzonte: est, nord, alto */
    const cl = c(LAT), sl = s(LAT), ct = c(lst), st = s(lst), Q = [-st, ct, 0, -sl * ct, -sl * st, cl, cl * ct, cl * st, sl];
    const enu = (v) => [Q[0] * v[0] + Q[1] * v[1] + Q[2] * v[2], Q[3] * v[0] + Q[4] * v[1] + Q[5] * v[2], Q[6] * v[0] + Q[7] * v[1] + Q[8] * v[2]];
    const eq = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, (y * c(ob) - z * s(ob)) / l, (y * s(ob) + z * c(ob)) / l]; };
    const hor = (v, par) => { let h = Math.asin(Math.max(-1, Math.min(1, v[2]))) / R, a = rev(Math.atan2(v[0], v[1]) / R); if (par) h -= par * c(h); if (h > -1.5) h += 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * R) / 60; return { alt: h, az: a, dir: [s(a) * c(h), c(a) * c(h), s(h)] }; };
    const sun = hor(enu(eq(so.x, so.y, 0)));
    /* Luna, con le perturbazioni principali e la parallasse */
    const Nm = 125.1228 - 0.0529538083 * d, wm = 318.0634 + 0.1643573223 * d, Mm = rev(115.3654 + 13.0649929509 * d), mo = orbit(Nm, 5.1454, wm, 60.2666, 0.0549, Mm), Lm = Mm + wm + Nm, De = Lm - Ls, F = Lm - Nm;
    let ln = Math.atan2(mo.y, mo.x) / R, lt = Math.atan2(mo.z, Math.hypot(mo.x, mo.y)) / R;
    ln += -1.274 * s(Mm - 2 * De) + 0.658 * s(2 * De) - 0.186 * s(Ms) - 0.059 * s(2 * Mm - 2 * De) - 0.057 * s(Mm - 2 * De + Ms) + 0.053 * s(Mm + 2 * De) + 0.046 * s(2 * De - Ms) + 0.041 * s(Mm - Ms) - 0.035 * s(De) - 0.031 * s(Mm + Ms) - 0.015 * s(2 * F - 2 * De) + 0.011 * s(Mm - 4 * De);
    lt += -0.173 * s(F - 2 * De) - 0.055 * s(Mm - F - 2 * De) - 0.046 * s(Mm + F - 2 * De) + 0.033 * s(F + 2 * De) + 0.017 * s(2 * Mm + F);
    const rm = mo.r - 0.58 * c(Mm - 2 * De) - 0.46 * c(2 * De), moon = hor(enu(eq(c(ln) * c(lt), s(ln) * c(lt), s(lt))), Math.asin(1 / rm) / R), el = Math.acos(Math.max(-1, Math.min(1, c(Ls - ln) * c(lt)))) / R;
    moon.illum = (1 - c(el)) / 2; moon.grow = rev(ln - Ls) < 180; moon.r = rm;
    const Mj = EL.jupiter[9] + EL.jupiter[10] * d, Mt = EL.saturn[9] + EL.saturn[10] * d, planets = [];
    for (const k in EL) {
      const e = EL[k], p = orbit(e[0] + e[1] * d, e[2] + e[3] * d, e[4] + e[5] * d, e[6], e[7] + e[8] * d, e[9] + e[10] * d); let l = Math.atan2(p.y, p.x) / R, b = Math.atan2(p.z, Math.hypot(p.x, p.y)) / R;
      if (k === "jupiter") l += -0.332 * s(2 * Mj - 5 * Mt - 67.6) - 0.056 * s(2 * Mj - 2 * Mt + 21) + 0.042 * s(3 * Mj - 5 * Mt + 21) - 0.036 * s(Mj - 2 * Mt); if (k === "saturn") l += 0.812 * s(2 * Mj - 5 * Mt - 67.6) - 0.229 * c(2 * Mj - 4 * Mt - 2) + 0.119 * s(Mj - 2 * Mt - 3);
      const x = p.r * c(l) * c(b) + so.x, y = p.r * s(l) * c(b) + so.y, z = p.r * s(b), g = Math.hypot(x, y, z), f = Math.acos(Math.max(-1, Math.min(1, (p.r * p.r + g * g - so.r * so.r) / (2 * p.r * g)))) / R, q = 5 * Math.log10(p.r * g);
      const mag = k === "mercury" ? -0.36 + q + 0.027 * f : k === "venus" ? -4.34 + q + 0.013 * f + 4.2e-7 * f ** 3 : k === "mars" ? -1.51 + q + 0.016 * f : k === "jupiter" ? -9.25 + q + 0.014 * f : -8.6 + q + 0.044 * f;
      planets.push({ id: k, n: PN[k][0], c: PN[k][1], mag, ...hor(enu(eq(x, y, z))) });
    }
    return { sun, moon, planets, Q, enu };
  }
  const vec = (ra, de) => [c(de) * c(ra), c(de) * s(ra), s(de)];
  /* colore della stella dall'indice B-V */
  const tint = (b) => { const t = Math.max(-0.3, Math.min(1.7, b)); return t < 0.3 ? [0.72 + t * 0.6, 0.82 + t * 0.4, 1] : t < 0.8 ? [0.95 + (t - 0.3) * 0.1, 0.95, 1 - (t - 0.3) * 0.36] : [1, 0.92 - (t - 0.8) * 0.36, 0.8 - (t - 0.8) * 0.5]; };
  const raw = D ? atob(D.b) : "", n = raw.length / 6, stars = new Float32Array(n * 8), lines = [], named = [];
  for (let i = 0; i < n; i++) { const o = i * 6, u = (k) => raw.charCodeAt(o + k), ra = ((u(0) | (u(1) << 8)) / 65535) * 360, dd = u(2) | (u(3) << 8), de = ((dd > 32767 ? dd - 65536 : dd) / 32767) * 90; stars.set([...vec(ra, de), u(4) / 32 - 2, ...tint(u(5) / 90 - 0.5), (i * 0.618034) % 1], i * 8); }
  if (D) { for (const [nm, ls] of D.c) { const o = [], m = [0, 0, 0]; for (const l of ls) for (let i = 2; i < l.length; i += 2) { const a = vec(l[i - 2], l[i - 1]), b = vec(l[i], l[i + 1]), k = Math.max(1, Math.ceil(Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / 0.06)); let p = a; for (let t = 1; t <= k; t++) { const q = [0, 1, 2].map((j) => a[j] + ((b[j] - a[j]) * t) / k), r = Math.hypot(...q), g = q.map((v) => v / r); o.push(...p, ...g); p = g; } for (let j = 0; j < 3; j++) m[j] += a[j] + b[j]; } const r = Math.hypot(...m) || 1; lines.push({ n: nm, v: o, at: m.map((v) => v / r) }); } for (const [nm, a, b] of D.s) named.push({ n: nm, v: vec(a, b) }); }
  window.Cielo = { at, stars, lines, named };
})();
