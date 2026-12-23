/* Il suolo della vista dalla strada. Le quote vengono da quote.bin (tools/quote.py): terreno senza edifici, strade con le pendenze che le
   strade possono avere e in piano da un marciapiede all'altro. Due mappe: grande a passo 20 m, fine a 5 m attorno alle strade del centro.
   Le rive del Danubio sono quelle vere (fiume.js). Nella mappa: a = quota, m = quanta acqua c'è nel punto da 0 a 1, f = mappa fine. */
window.Suolo = (function () {
  "use strict"; let out = null, dati = null;
  function leggi(buf) {
    const h = new Int32Array(buf, 0, 16); if (h[0] !== 0x51554f54) throw new Error("quote.bin"); const [, w, H, st, x, y, q1, n1, fw, fh, fst, fx, fy, q2, n2, nv] = h; let p = 64;
    const e1 = new Int32Array(buf, p, n1); p += n1 * 4; const e2 = new Int32Array(buf, p, n2); p += n2 * 4; const js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, p, nv)) || "[]"), muri = (js.m || []).map((d) => { const P = []; let a = 0, b = 0; for (let i = 0; i < d.length; i += 2) { a += d[i]; b += d[i + 1]; P.push([a / 10, b / 10]); } return P; }), via = (js.v || js).map((d) => { const P = []; let a = 0, b = 0, c = 0; for (let i = 2; i < d.length; i += 3) { a += d[i]; b += d[i + 1]; c += d[i + 2]; P.push([a / 10, b / 10, 90 + c / 20]); } return { k: d[0], w: d[1] / 10, P }; }); p += nv;
    const piano = (w, h, e) => { const d = new Int8Array(buf, p, w * h), a = new Int32Array(w * h); p += w * h; let k = 0, i = 0; for (let j = 0; j < h; j++) for (let c = 0; c < w; c++, i++) { const v = d[i] === -128 ? e[k++] : d[i]; a[i] = v + (c ? a[i - 1] : 0) + (j ? a[i - w] - (c ? a[i - w - 1] : 0) : 0); } return a; };
    const A = piano(w, H, e1), B = piano(fw, fh, e2), step = st / 100, fs = fst / 100, a = new Float32Array(w * H); for (let i = 0; i < a.length; i++) a[i] = 90 + A[i] * q1 / 1000;
    /* fine = grande interpolata + correzione, in cinquantesimi di metro sopra quota 90 */
    const r = step / fs, ox = (fx - x) / fs, oy = (y - fy) / fs, f = new Uint16Array(fw * fh); for (let j = 0, k = 0; j < fh; j++) { const v = (j + oy) / r, b = Math.min(H - 2, v | 0), g = v - b, o = b * w; for (let i = 0; i < fw; i++, k++) { const u = (i + ox) / r, c = Math.min(w - 2, u | 0), t = u - c, m = o + c; f[k] = Math.max(0, Math.round((((a[m] * (1 - t) + a[m + 1] * t) * (1 - g) + (a[m + w] * (1 - t) + a[m + w + 1] * t) * g) - 90 + B[k] * q2 / 1000) * 50)); } }
    return { w, h: H, x, y, step, a, via, muri, f: { w: fw, h: fh, x: fx, y: fy, step: fs, a: f } };
  }
  function calcola() {
    const SC = window.Scene, D = SC.DEM, { RIVER, BR } = SC; if (!D && !dati) return { DEM: null, road: SC.road, elev: SC.elev };
    const K = dati ? 1 : 2, w = dati ? dati.w : (D.w - 1) * K + 1, h = dati ? dati.h : (D.h - 1) * K + 1, X = dati ? dati.x : D.x, Y = dati ? dati.y : D.y, step = dati ? dati.step : D.step / K, n = w * h, a = dati ? dati.a : new Float32Array(n), m = new Float32Array(n), acc = new Float32Array(n + w + 2), RIVA = RIVER + 2.2;
    /* acqua: area esatta di ogni quadretto coperta dal poligono */
    const lato = (x0, y0, x1, y1) => {
      if (y0 === y1) return; let v = 1; if (y0 > y1) { v = -1; [x0, y0, x1, y1] = [x1, y1, x0, y0]; } const k = (x1 - x0) / (y1 - y0); let x = x0;
      for (let y = Math.floor(y0); y < Math.min(h, Math.ceil(y1)); y++) {
        const dy = Math.min(y + 1, y1) - Math.max(y, y0), xn = x + k * dy, d = dy * v, L = y * w, p = Math.min(x, xn), q = Math.max(x, xn), i = Math.floor(p), e = Math.ceil(q);
        if (e <= i + 1) { const c = 0.5 * (x + xn) - i; acc[L + i] += d - d * c; acc[L + i + 1] += d * c; }
        else { const s = 1 / (q - p), f = p - i, a0 = 0.5 * s * (1 - f) * (1 - f), g = q - e + 1, am = 0.5 * s * g * g; acc[L + i] += d * a0; if (e === i + 2) acc[L + i + 1] += d * (1 - a0 - am); else { const a1 = s * (1.5 - f); acc[L + i + 1] += d * (a1 - a0); for (let j = i + 2; j < e - 1; j++) acc[L + j] += d * s; acc[L + e - 1] += d * (1 - (a1 + (e - i - 3) * s) - am); } acc[L + e] += d * am; }
        x = xn;
      }
    };
    for (const r of window.FIUME || []) { const P = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; P.push([(x / 10 - X) / step + 0.5, (Y - y / 10) / step + 0.5]); } P.forEach((q, i) => { const o = P[(i + 1) % P.length]; lato(q[0], q[1], o[0], o[1]); }); }
    for (let j = 0; j < h; j++) { let s = 0; for (let i = 0; i < w; i++) { s += acc[j * w + i]; m[j * w + i] = Math.min(1, Math.abs(s)); } }
    if (!dati) {
      for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { const u = i / K, v = j / K, c = Math.min(D.w - 2, u | 0), b = Math.min(D.h - 2, v | 0), f = u - c, g = v - b, o = b * D.w + c, z = (D.a[o] * (1 - f) + D.a[o + 1] * f) * (1 - g) + (D.a[o + D.w] * (1 - f) + D.a[o + D.w + 1] * f) * g; a[k] = m[k] < 0.5 ? Math.max(z, RIVA) : -1; }
      /* sotto l'acqua vicino a riva il suolo prosegue alla quota della riva, così il bordo non scende */
      const b = new Float32Array(a); for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { if (b[k] >= 0) continue; let s = 0, t = 0; for (let y = Math.max(0, j - 2); y <= Math.min(h - 1, j + 2); y++) for (let x = Math.max(0, i - 2); x <= Math.min(w - 1, i + 2); x++) { const z = b[y * w + x]; if (z >= 0) { const q = 1 / ((x - i) * (x - i) + (y - j) * (y - j)); s += z * q; t += q; } } a[k] = t ? s / t : RIVER - 3; }
    }
    const G = { w, h, x: X, y: Y, step, a, m, f: dati ? dati.f : null }, F = G.f;
    const da = (d, x, y) => { let i = (x - X) / step, j = (Y - y) / step; i = i < 0 ? 0 : i > w - 1.001 ? w - 1.001 : i; j = j < 0 ? 0 : j > h - 1.001 ? h - 1.001 : j; const c = i | 0, e = j | 0, u = i - c, v = j - e, k = e * w + c; return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + w] * (1 - u) + d[k + w + 1] * u) * v; };
    /* muraglioni e sponde: ogni lato resta al suo livello fino al muro, il salto e' tutto nel muro. Indice a caselle di 16 m */
    const muri = [], cm = new Map(), kc = (i, j) => (i + 2048) * 4096 + j + 2048;
    if (F) {
      for (const P of dati.muri || []) muri.push({ P, r: false });
      const x1 = F.x + F.w * F.step, y1 = F.y - F.h * F.step, in_ = (p) => p[0] > F.x + 10 && p[0] < x1 - 10 && p[1] < F.y - 10 && p[1] > y1 + 10;
      for (const r of window.FIUME || []) { const Q = []; let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) { a += r[i]; b += r[i + 1]; Q.push([a / 10, b / 10]); } Q.push(Q[0]); let c = []; for (const p of Q) { if (in_(p)) c.push(p); else { if (c.length > 1) muri.push({ P: c, r: true }); c = []; } } if (c.length > 1) muri.push({ P: c, r: true }); }
      for (const o of muri) for (let i = 1; i < o.P.length; i++) { const [a, b] = o.P[i - 1], [c, d] = o.P[i], X0 = Math.min(a, c) - 8, X1 = Math.max(a, c) + 8, Y0 = Math.min(b, d) - 8, Y1 = Math.max(b, d) + 8; for (let u = Math.floor(X0 / 16); u <= Math.floor(X1 / 16); u++) for (let v = Math.floor(Y0 / 16); v <= Math.floor(Y1 / 16); v++) { const k = kc(u, v); if (!cm.has(k)) cm.set(k, []); cm.get(k).push(a, b, c, d); } }
    }
    /* un muro fra il punto e il nodo della griglia? */
    const taglia = (L, px, py, qx, qy) => { const dx = qx - px, dy = qy - py; for (let i = 0; i < L.length; i += 4) { const ax = L[i] - px, ay = L[i + 1] - py, bx = L[i + 2] - px, by = L[i + 3] - py, s = dx * ay - dy * ax, t = dx * by - dy * bx; if (s > 0 === t > 0) continue; const ex = bx - ax, ey = by - ay, m = ex * -ay + ey * ax, n = ex * (dy - ay) - ey * (dx - ax); if (m > 0 !== n > 0) return true; } return false; };
    const fine = (x, y) => {
      const i = (x - F.x) / F.step, j = (F.y - y) / F.step; if (!(i >= 1 && j >= 1 && i < F.w - 2 && j < F.h - 2)) return null; const c = i | 0, e = j | 0, u = i - c, v = j - e, k = e * F.w + c, d = F.a, L = cm.get(kc(Math.floor(x / 16), Math.floor(y / 16)));
      const piano = (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + F.w] * (1 - u) + d[k + F.w + 1] * u) * v; if (!L) return piano; const X0 = F.x + c * F.step, Y0 = F.y - e * F.step; let sw = 0, sh = 0;
      for (let n = 0; n < 4; n++) { const a = n & 1, b = n >> 1, w = (a ? u : 1 - u) * (b ? v : 1 - v) + 1e-3; if (!taglia(L, x, y, X0 + a * F.step, Y0 - b * F.step)) { sw += w; sh += w * d[k + a + b * F.w]; } } if (sw > 0) return sh / sw;
      let best = 1e9, h = piano; for (let b = -1; b < 3; b++) for (let a = -1; a < 3; a++) { if ((a === 0 || a === 1) && (b === 0 || b === 1)) continue; const q = Math.hypot(a - u, b - v); if (q < best && !taglia(L, x, y, X0 + a * F.step, Y0 - b * F.step)) { best = q; h = d[k + a + b * F.w]; } } return h;
    };
    const elev = (x, y) => { if (F) { const z = fine(x, y); if (z != null) return 90 + z * 0.02; } return da(a, x, y); };
    /* cavalcavia, passerelle e rampe dei ponti: caselle di 32 m per trovarli subito */
    const via = dati ? dati.via : [], caselle = new Map(), kk = (i, j) => i * 4096 + j; via.forEach((o) => { for (let i = 0; i + 1 < o.P.length; i++) { const a = o.P[i], b = o.P[i + 1], q = { o, a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6 }, m = o.w / 2 + 1; for (let u = Math.floor((Math.min(a[0], b[0]) - m) / 32); u <= Math.floor((Math.max(a[0], b[0]) + m) / 32); u++) for (let v = Math.floor((Math.min(a[1], b[1]) - m) / 32); v <= Math.floor((Math.max(a[1], b[1]) + m) / 32); v++) { const c = kk(u + 2048, v + 2048); (caselle.get(c) || caselle.set(c, []).get(c)).push(q); } } });
    const sopra = (x, y, bin) => { const L = caselle.get(kk(Math.floor(x / 32) + 2048, Math.floor(y / 32) + 2048)); if (!L) return null; let r = null; for (const q of L) { if (bin && q.o.k !== 16 && q.o.k !== 17) continue; const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1], u = ((x - q.a[0]) * dx + (y - q.a[1]) * dy) / q.l, v = Math.abs((x - q.a[0]) * dy - (y - q.a[1]) * dx) / q.l; if (u < -0.4 || u > q.l + 0.4 || v > q.o.w / 2 + 0.4) continue; const z = q.a[2] + ((q.b[2] - q.a[2]) * Math.min(1, Math.max(0, u / q.l))); if (!r) r = [z]; else if (!r.some((o) => Math.abs(o - z) < 0.4)) r.push(z); } return r; };
    const P = BR.map((o) => ({ x: o.x, y: o.y, c: Math.cos(o.ang), s: Math.sin(o.ang), e: o.len / 2, w: o.t === "catene" ? 13.4 : o.w / 2 + 3.5, z: RIVER + (o.d0 + o.d1) / 2, k: (o.d1 - o.d0) / o.len, r: o.rise }));
    /* quota dove si cammina o si guida. Senza z: i ponti sul Danubio in alto, il resto al suolo. Con z (la quota di prima, o un numero grande per chi
       sta su un cavalcavia) si resta al proprio livello: chi passa sotto un ponte continua sotto. */
    const road = (x, y, z) => {
      const g = elev(x, y); let t = g, D = null; if (z !== undefined && via.length && (D = sopra(x, y))) for (const d of D) if (Math.abs(z - d) <= Math.abs(z - t) + (d - g < 0.7 ? 0.7 : 0)) t = d;
      for (const o of P) { const dx = x - o.x, dy = y - o.y, us = dx * o.c + dy * o.s, u = Math.abs(us), v = Math.abs(-dx * o.s + dy * o.c); if (v > o.w || u > o.e + 12) continue; const d = o.z + o.k * Math.max(-o.e, Math.min(o.e, us)) + o.r * (1 - Math.pow(Math.min(1, u / o.e), 2)); if (u <= o.e) { if (z === undefined || Math.abs(z - d) <= Math.abs(z - t) + (d - g < 0.7 ? 0.7 : 0)) t = d; } else { let b = t; if (z === undefined && (D = sopra(x, y))) for (const q of D) if (Math.abs(q - d) < Math.abs(b - d)) b = q; if (Math.abs(b - d) < 1.6) t = d + ((b - d) * (u - o.e)) / 12; } }
      return t;
    };
    /* i tram: in alto solo quelli che corrono lungo il ponte o su un viadotto loro; gli altri ci passano sotto */
    const tram = (x, y, a) => { for (const o of P) { const dx = x - o.x, dy = y - o.y; if (Math.abs(dx * o.c + dy * o.s) < o.e + 12 && Math.abs(-dx * o.s + dy * o.c) < o.w && Math.abs(Math.cos(a) * o.c + Math.sin(a) * o.s) > 0.8) return road(x, y, 1e3); } const L = sopra(x, y, true); return L ? Math.max(...L) : elev(x, y); };
    return { DEM: G, elev, road, tram, via, muri, acqua: (x, y) => da(m, x, y) };
  }
  const S = () => out || (out = calcola());
  /* quote.bin già scompattato (ArrayBuffer): va dato prima del primo uso */
  S.set = (buf) => { if (!out && buf) try { dati = leggi(buf); } catch (e) { dati = null; } return !!dati; };
  /* scarica e scompatta le quote; senza, si usa il terreno della mappa dall'alto */
  S.load = async (url) => { if (dati || out) return !!dati; try { const r = await fetch(url); if (!r.ok) throw new Error("quote " + r.status); return S.set(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); } catch (e) { return false; } };
  return S;
})();
