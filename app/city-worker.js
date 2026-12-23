/* Costruisce la città: legge le tessere vettoriali (edifici, acqua) e ne fa maglie 3D. Gira in un worker.
   È una funzione sola perché viene passata al worker come testo, così l'app funziona anche aperta da file. */
window.CITYWORKER = function () {
  "use strict";
  let C, DEM;
  const T14 = 16384, EXT = 4096;

  /* quota del suolo, in metri, nel sistema locale (x est, y nord) */
  function elev(x, y) {
    if (!DEM) return 0; const F = DEM.f; if (F) { const i = (x - F.x) / F.step, j = (F.y - y) / F.step; if (i >= 0 && j >= 0 && i < F.w - 1 && j < F.h - 1) { const c = i | 0, e = j | 0, u = i - c, v = j - e, k = e * F.w + c, d = F.a; return 90 + ((d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + F.w] * (1 - u) + d[k + F.w + 1] * u) * v) / 50; } }
    let i = (x - DEM.x) / DEM.step, j = (DEM.y - y) / DEM.step;
    i = i < 0 ? 0 : i > DEM.w - 1.001 ? DEM.w - 1.001 : i; j = j < 0 ? 0 : j > DEM.h - 1.001 ? DEM.h - 1.001 : j;
    const a = i | 0, b = j | 0, u = i - a, v = j - b, k = b * DEM.w + a, d = DEM.a;
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + DEM.w] * (1 - u) + d[k + DEM.w + 1] * u) * v;
  }
  /* pelo dell'acqua di uno specchio: il fiume ha una quota sola, laghetti e vasche stanno poco sopra il loro punto più basso */
  function pelo(r, X0, Y0) { let z = 1e9, f = false; const m = DEM && DEM.m; for (let j = 0; j < r.length; j += 2) { const x = X0 + r[j], y = Y0 + r[j + 1]; z = Math.min(z, elev(x, y)); if (m && !f) { const i = Math.round((x - DEM.x) / DEM.step), k = Math.round((DEM.y - y) / DEM.step); if (i >= 0 && k >= 0 && i < DEM.w && k < DEM.h && m[k * DEM.w + i] > 0.3) f = true; } } return m ? (f ? C.river : z + 0.6) : z < C.river + 3 ? C.river : z + 0.6; }

  /* --- lettura delle tessere (protobuf) --- */
  function P(b, p, e) { this.b = b; this.p = p || 0; this.e = e || b.length; }
  P.prototype.v = function () { let r = 0, m = 1, c; do { c = this.b[this.p++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  P.prototype.skip = function (w) { if (w === 0) this.v(); else if (w === 2) { const n = this.v(); this.p += n; } else this.p += w === 1 ? 8 : 4; };
  const td = new TextDecoder();
  function layer(b, p0, e0) {
    const p = new P(b, p0, e0), o = { name: "", keys: [], vals: [], feats: [], ext: 4096 };
    while (p.p < p.e) {
      const t = p.v(), f = t >> 3;
      if (f === 1 || f === 3) { const n = p.v(), s = td.decode(b.subarray(p.p, p.p + n)); p.p += n; if (f === 1) o.name = s; else o.keys.push(s); }
      else if (f === 2) { const n = p.v(); o.feats.push([p.p, p.p + n]); p.p += n; }
      else if (f === 4) {
        const n = p.v(), end = p.p + n; let val = null;
        while (p.p < end) { const q = p.v(), g = q >> 3; if (g === 1) { const m = p.v(); val = td.decode(b.subarray(p.p, p.p + m)); p.p += m; } else if (g === 2) { val = new DataView(b.buffer, b.byteOffset + p.p, 4).getFloat32(0, true); p.p += 4; } else if (g === 3) { val = new DataView(b.buffer, b.byteOffset + p.p, 8).getFloat64(0, true); p.p += 8; } else { const x = p.v(); val = g === 6 ? (x % 2 ? -(x + 1) / 2 : x / 2) : g === 7 ? !!x : x; } }
        o.vals.push(val);
      } else if (f === 5) o.ext = p.v(); else p.skip(t & 7);
    }
    return o;
  }
  function feature(b, L, s) {
    const p = new P(b, s[0], s[1]), o = { id: 0, t: {}, type: 0, rings: [] };
    while (p.p < p.e) {
      const t = p.v(), f = t >> 3;
      if (f === 1) o.id = p.v();
      else if (f === 2) { const n = p.v(), e = p.p + n; while (p.p < e) { const k = p.v(), v = p.v(); o.t[L.keys[k]] = L.vals[v]; } }
      else if (f === 3) o.type = p.v();
      else if (f === 4) {
        const n = p.v(), e = p.p + n; let x = 0, y = 0, r = null;
        while (p.p < e) {
          const c = p.v(), id = c & 7; let m = c >> 3;
          if (id === 7) continue;
          while (m--) { const a = p.v(), d = p.v(); x += a % 2 ? -(a + 1) / 2 : a / 2; y += d % 2 ? -(d + 1) / 2 : d / 2; if (id === 1) { r = []; o.rings.push(r); } r.push(x, y); }
        }
      } else p.skip(t & 7);
    }
    return o;
  }
  const area = (r) => { let a = 0; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a / 2; };
  /* taglio sul bordo della tessera: gli edifici a cavallo restano una metà per parte */
  function clip(r, E) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
    if (x1 <= 0 || y1 <= 0 || x0 >= E || y0 >= E) return null;
    if (x0 >= 0 && y0 >= 0 && x1 <= E && y1 <= E) return r;
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, lim = s < 2 ? 0 : E, sg = s < 2 ? 1 : -1, o = [];
      for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
        const da = (r[j + ax] - lim) * sg, db = (r[i + ax] - lim) * sg;
        if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); o.push(r[j] + (r[i] - r[j]) * t, r[j + 1] + (r[i + 1] - r[j + 1]) * t); }
        if (db >= 0) o.push(r[i], r[i + 1]);
      }
      r = o; if (r.length < 6) return null;
    }
    return r;
  }

  /* --- maglia: 20 byte a vertice --- */
  function Mesh(q) { this.q = q || 10; this.n = 0; this.cap = 4096; this.i16 = new Int16Array(this.cap * 10); this.u8 = new Uint8Array(this.i16.buffer); this.i8 = new Int8Array(this.i16.buffer); this.ix = []; }
  Mesh.prototype.vert = function (x, y, z, u, nx, ny, nz, kind, c, seed, hb, H) {
    if (this.n === this.cap) { this.cap *= 2; const a = new Int16Array(this.cap * 10); a.set(this.i16); this.i16 = a; this.u8 = new Uint8Array(a.buffer); this.i8 = new Int8Array(a.buffer); }
    const k = this.n * 10, b = k * 2, Q = this.q;
    this.i16[k] = x * Q; this.i16[k + 1] = y * Q; this.i16[k + 2] = z * Q; this.i16[k + 3] = u * Q;
    this.i8[b + 8] = nx * 127; this.i8[b + 9] = ny * 127; this.i8[b + 10] = nz * 127; this.u8[b + 11] = kind;
    this.u8[b + 12] = c[0]; this.u8[b + 13] = c[1]; this.u8[b + 14] = c[2]; this.u8[b + 15] = seed;
    this.i16[k + 8] = hb * Q; this.i16[k + 9] = H * Q;
    return this.n++;
  };
  Mesh.prototype.quad = function (a, b, c, d) { this.ix.push(a, b, c, a, c, d); };
  Mesh.prototype.out = function () { return { v: this.i16.slice(0, this.n * 10), i: new Uint32Array(this.ix), n: this.ix.length }; };
  /* triangolo o quadrilatero piatto, con la normale calcolata dai punti */
  Mesh.prototype.face = function (pts, kind, c, seed, g, H, up) {
    const [a, b, d] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    if (up !== false && nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const id = pts.map((p) => this.vert(p[0], p[1], p[2], 0, nx / l, ny / l, nz / l, kind, c, seed, p[2] - g, H));
    this.ix.push(id[0], id[1], id[2]); if (id.length > 3) this.ix.push(id[0], id[2], id[3]);
  };

  const hash = (n) => { const s = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return s - Math.floor(s); };
  const NAMED = { beige: "#e8dcc0", white: "#efece4", yellow: "#ead08a", brown: "#8a6a52", red: "#a8503c", grey: "#b4b2ac", gray: "#b4b2ac", lightgrey: "#d0cec8", lightgray: "#d0cec8", green: "#7f9a80", orange: "#d79a5c", pink: "#e2bfb0", black: "#3a3a3a", blue: "#8aa3b8", tan: "#d2b48c", cream: "#efe3c6", ivory: "#f0ead8", silver: "#c0c4c6", darkgrey: "#8a8a88", darkgray: "#8a8a88" };
  function rgb(s, d) {
    if (!s) return d; s = String(s).trim().toLowerCase(); s = NAMED[s] || s;
    let m = /^#?([0-9a-f]{6})$/.exec(s); if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4), 16)];
    m = /^#?([0-9a-f]{3})$/.exec(s); return m ? [...m[1]].map((c) => parseInt(c + c, 16)) : d;
  }
  const WALL = ["#eadfc8", "#e4cb9b", "#efe2ba", "#d9d4c8", "#e6cfc0", "#d3d6c8", "#ede9de", "#dcc4a4", "#e9d8b0", "#cfc8ba"].map((x) => rgb(x));
  const NUOVO = ["#e6e4de", "#d6d3cb", "#ccc7bc", "#dcd1bd", "#b7b3aa", "#e2d9c4"].map((x) => rgb(x)), PIETRA = ["#e6dcc6", "#ddd2bb", "#e9e2d2", "#d8cdb8", "#e3d3ae"].map((x) => rgb(x));
  /* tabella delle case vere: altezza della facciata, tetto, stile (tools/case.py) */
  const CASE = { n: 0, g: new Map() }; let pronto = null;
  async function leggiCase(b) { try { const d = await new Response(new Response(b).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(), n = new Uint32Array(d, 0, 1)[0]; CASE.x = new Int16Array(d, 4, n); CASE.y = new Int16Array(d, 4 + n * 2, n); [CASE.a, CASE.h, CASE.r, CASE.s] = [0, 1, 2, 3].map((k) => new Uint8Array(d, 4 + n * (4 + k), n)); for (let i = 0; i < n; i++) { const k = (CASE.x[i] >> 7) * 4096 + (CASE.y[i] >> 7), l = CASE.g.get(k); if (l) l.push(i); else CASE.g.set(k, [i]); } CASE.n = n; } catch (e) { /* senza tabella valgono le altezze della mappa */ } }
  const dentro = (r, x, y) => { let c = false; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  /* edifici della mappa che lasciano il posto a un modello fatto a mano */
  const tolta = (V, r, x, y) => { if (!V || !V.length) return false; let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) { a += r[i]; b += r[i + 1]; } a = x + (a * 2) / r.length; b = y + (b * 2) / r.length; return V.some((v) => dentro(v, a, b)); };
  /* la casa che corrisponde a questo contorno: quella col punto dentro, e fra più d'una quella d'area più vicina */
  function casa(po, X0, Y0) {
    if (!CASE.n) return null; const r = po[0]; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
    let best = -1, bd = 14; const A = 8 * Math.log2(Math.max(1, Math.abs(area(r)) - po.slice(1).reduce((s, h) => s + Math.abs(area(h)), 0)));
    for (let i = Math.floor((X0 + x0) * 4) >> 7; i <= Math.floor((X0 + x1) * 4) >> 7; i++) for (let j = Math.floor((Y0 + y0) * 4) >> 7; j <= Math.floor((Y0 + y1) * 4) >> 7; j++) for (const k of CASE.g.get(i * 4096 + j) || []) { const x = CASE.x[k] / 4 - X0, y = CASE.y[k] / 4 - Y0, d = Math.abs(CASE.a[k] - A); if (d < bd && dentro(r, x, y) && !po.slice(1).some((h) => dentro(h, x, y))) { bd = d; best = k; } }
    return best < 0 ? null : [CASE.h[best] / 4, CASE.r[best] / 4, CASE.s[best]];
  }
  const ROOF = ["#a8705a", "#96604e", "#8b6a5c", "#8a8078", "#a5796a", "#94897f", "#b07d66", "#858a8b", "#9c6a58"].map((x) => rgb(x));

  /* pareti lungo un anello: la normale sta a sinistra del verso di marcia */
  function walls(M, r, z0, z1, g, kind, col, seed, H, border) {
    let u = 0;
    for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
      const ax = r[j], ay = r[j + 1], bx = r[i], by = r[i + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
      if (l < 0.15) continue;
      if (border && border(ax, ay, bx, by)) { u += l; continue; }
      const nx = -dy / l, ny = dx / l, w = Math.max(1, Math.round(l / 2.9)) * 2.9, a = M.vert(ax, ay, z0, u, nx, ny, 0, kind, col, seed, z0 - g, H), b = M.vert(bx, by, z0, u + w, nx, ny, 0, kind, col, seed, z0 - g, H);
      M.quad(a, b, M.vert(bx, by, z1, u + w, nx, ny, 0, kind, col, seed, z1 - g, H), M.vert(ax, ay, z1, u, nx, ny, 0, kind, col, seed, z1 - g, H));
      u = (u + w) % 2900;
    }
  }
  /* anello rientrato di d metri verso l'interno del pieno */
  function inset(r, d) {
    const n = r.length / 2, o = [];
    for (let i = 0; i < n; i++) {
      const p = ((i + n - 1) % n) * 2, q = i * 2, s = ((i + 1) % n) * 2;
      let ax = r[q] - r[p], ay = r[q + 1] - r[p + 1], bx = r[s] - r[q], by = r[s + 1] - r[q + 1]; const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
      ax /= la; ay /= la; bx /= lb; by /= lb;
      let mx = ay + by, my = -(ax + bx); const k = 1 + ax * bx + ay * by, f = d / Math.max(k, 0.35);
      mx *= f; my *= f; const m = Math.hypot(mx, my), lim = Math.min(d * 2.2, Math.min(la, lb) * 0.9 + d * 0.4); if (m > lim) { mx *= lim / m; my *= lim / m; }
      o.push(r[q] + mx, r[q + 1] + my);
    }
    return o;
  }
  function cap(M, rings, z, g, kind, col, seed, H) {
    const flat = [], holes = []; rings.forEach((r, k) => { if (k) holes.push(flat.length / 2); for (const v of r) flat.push(v); });
    const t = earcut(flat, holes), base = M.n;
    for (let i = 0; i < flat.length; i += 2) M.vert(flat[i], flat[i + 1], z, 0, 0, 0, 1, kind, col, seed, z - g, H);
    for (const i of t) M.ix.push(base + i);
  }
  function slope(M, a, b, z0, z1, g, kind, col, seed, H) {
    for (let i = 0, n = a.length, j = n - 2; i < n; j = i, i += 2) {
      if (Math.hypot(a[i] - a[j], a[i + 1] - a[j + 1]) < 0.15) continue;
      M.face([[a[j], a[j + 1], z0], [a[i], a[i + 1], z0], [b[i], b[i + 1], z1], [b[j], b[j + 1], z1]], kind, col, seed, g, H);
    }
  }

  /* i piloni dei ponti e i barconi sono segnati come edifici in mezzo al fiume: non vanno disegnati come case */
  function afloat(b, lay) {
    const R = []; if (lay) for (const s of lay.feats) { const f = feature(b, lay, s); if (f.type === 3 && f.t.brunnel !== "tunnel") for (const r of f.rings) R.push(r); } const e = lay ? lay.ext : 1;
    return (ring, E) => { let x = 0, y = 0, n = 0, c = false; for (let i = 0; i < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; n++; } x = (x / n / E) * e; y = (y / n / E) * e; for (const r of R) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) if (r[i + 1] > y !== r[k + 1] > y && x < ((r[k] - r[i]) * (y - r[i + 1])) / (r[k + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  }
  async function tile(q) {
    const r = await fetch(C.url.replace("{z}", 14).replace("{x}", q.x).replace("{y}", q.y)); if (!r.ok) throw new Error("tessera " + r.status);
    const b = new Uint8Array(await r.arrayBuffer()), p = new P(b), L = {};
    while (p.p < p.e) { const t = p.v(); if (t === 26) { const n = p.v(), l = layer(b, p.p, p.p + n); if (l.name === "building" || l.name === "water") L[l.name] = l; p.p += n; } else p.skip(t & 7); }
    const X0 = (q.x / T14 - C.mx0) / C.s, Y0 = (C.my0 - q.y / T14) / C.s, M = new Mesh(), W = new Mesh();
    const hide = new Set(C.hide);
    if (L.building) {
      const k = 1 / (T14 * L.building.ext * C.s), E = L.building.ext, lim = E * k;
      const onEdge = (ax, ay, bx, by) => (ax < 0.02 && bx < 0.02) || (ax > lim - 0.02 && bx > lim - 0.02) || (ay > -0.02 && by > -0.02) || (ay < -lim + 0.02 && by < -lim + 0.02);
      const boat = afloat(b, L.water); for (const s of L.building.feats) {
        const f = feature(b, L.building, s); if (f.type !== 3 || f.t.hide_3d || (!CASE.n && hide.has(Math.floor(f.id / 10))) || boat(f.rings[0], E)) continue;
        const m = f.t.render_min_height || 0; let h = Math.max(2.5, f.t.render_height || 5); if (h <= m) continue; const vague = h === 5 && !m;
        const polys = []; for (const ring of f.rings) { const a = area(ring); if (Math.abs(a) < 6) continue; if (a > 0) polys.push([ring]); else if (polys.length) polys[polys.length - 1].push(ring); }
        for (const poly of polys) {
          const rs = []; let ok = true;
          poly.forEach((ring, i) => { const c = clip(ring, E); if (!c) { if (!i) ok = false; return; } const o = []; for (let j = 0; j < c.length; j += 2) { const x = c[j] * k, y = -c[j + 1] * k; if (j && Math.hypot(x - o[o.length - 2], y - o[o.length - 1]) < 0.12) continue; o.push(x, y); } if (o.length >= 6) rs.push(o); else if (!i) ok = false; });
          if (!ok || !rs.length || tolta(q.via, rs[0], X0, Y0)) continue;
          let lo = 1e9, sum = 0, cnt = 0; for (let j = 0; j < rs[0].length; j += Math.max(2, (rs[0].length >> 4) * 2)) { const e = elev(X0 + rs[0][j], Y0 + rs[0][j + 1]); lo = Math.min(lo, e); sum += e; cnt++; }
          const g = sum / cnt, key = Math.floor(f.id / 10) % 99991 + rs[0].length, seed = Math.floor(hash(key) * 255), A = Math.abs(area(rs[0]));
          /* 5 metri vuol dire "altezza non nota": a Pest gli isolati hanno 4-6 piani, sulle colline ci sono ville */
          const c0 = casa(rs, X0, Y0); if (c0 && c0[2] === 7) continue; const cs = m < 2.5 ? c0 : null; if (cs) h = cs[0] + (A > 70 && A < 9000 ? cs[1] : 0); else if (vague) { const px = X0 + rs[0][0], py = Y0 + rs[0][1], city = px > -950 && Math.hypot(px - 500, py) < 4300; h = A < 45 ? 3.4 : city ? (A < 130 ? 9 + hash(key + 5) * 5 : 16.5 + hash(key + 5) * 6) : A < 420 ? 6.5 + hash(key + 5) * 3 : 10 + hash(key + 5) * 4; }
          const v = 0.94 + hash(key + 3) * 0.1, col = rgb(f.t.colour, WALL[Math.floor(hash(key + 1) * WALL.length)]).map((c) => Math.min(255, c * v)), roof = ROOF[Math.floor(hash(key + 2) * ROOF.length)];
          const pitched = h - m > 8 && A > 70 && A < 9000, rh = cs ? h - cs[0] : pitched ? Math.min(3.4, (h - m) * 0.16) : 0, top = g + h, z1 = top - rh;
          for (const o of rs) walls(M, o, m > 1 ? g + m : lo - 2.5, z1, g, 0, col, seed, h - rh, onEdge);
          if (rh) {
            const d = Math.min(3.6, Math.sqrt(A) * 0.16), ins = rs.map((o) => inset(o, d));
            if (Math.abs(area(ins[0])) > A * 0.3 && area(ins[0]) * area(rs[0]) > 0) { rs.forEach((o, i) => slope(M, o, ins[i], z1, top, g, 1, roof, seed, h)); cap(M, ins, top, g, 1, roof.map((c) => c * 0.93), seed, h); }
            else cap(M, rs, z1, g, 1, roof, seed, h);
          } else cap(M, rs, top, g, 1, h < 9 ? [150, 146, 138] : roof, seed, h);
        }
      }
    }
    if (L.water) {
      const k = 1 / (T14 * L.water.ext * C.s);
      for (const s of L.water.feats) {
        const f = feature(b, L.water, s); if (f.type !== 3 || f.t.brunnel === "tunnel") continue;
        const polys = []; for (const ring of f.rings) { const a = area(ring); if (Math.abs(a) < 30) continue; if (a > 0) polys.push([ring]); else if (polys.length) polys[polys.length - 1].push(ring); }
        for (const poly of polys) {
          const rs = []; poly.forEach((ring) => { const c = clip(ring, L.water.ext); if (c) { const o = []; for (let j = 0; j < c.length; j += 2) o.push(c[j] * k, -c[j + 1] * k); rs.push(o); } });
          if (!rs.length) continue;
          cap(W, rs, pelo(rs[0], X0, Y0), 0, 0, [0, 0, 0], 0, 0);
        }
      }
    }
    return { m: M.out(), w: W.out(), x: X0, y: Y0 };
  }

  /* --- monumenti: parti con tetti veri --- */
  function centroid(r) { let x = 0, y = 0, a = 0; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) { const c = r[j] * r[i + 1] - r[i] * r[j + 1]; a += c; x += (r[j] + r[i]) * c; y += (r[j + 1] + r[i + 1]) * c; } return Math.abs(a) < 1e-6 ? [r[0], r[1]] : [x / (3 * a), y / (3 * a)]; }
  function obb(r) {
    let best = null;
    for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
      const l = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]); if (l < 0.5) continue; const c = (r[i] - r[j]) / l, s = (r[i + 1] - r[j + 1]) / l;
      let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (let k = 0; k < n; k += 2) { const u = r[k] * c + r[k + 1] * s, v = -r[k] * s + r[k + 1] * c; a = Math.min(a, u); b = Math.max(b, u); d = Math.min(d, v); e = Math.max(e, v); }
      const A = (b - a) * (e - d); if (!best || A < best.A) best = { A, c, s, u0: a, u1: b, v0: d, v1: e };
    }
    if (best.u1 - best.u0 < best.v1 - best.v0) { const { c, s, u0, u1, v0, v1 } = best; best = { A: best.A, c: -s, s: c, u0: v0, u1: v1, v0: -u1, v1: -u0 }; }
    const { c, s } = best; best.p = (u, v) => [u * c - v * s, u * s + v * c]; return best;
  }
  function part(M, q, g, base) {
    let r = q.r.map((v) => v / 10); if (area(r) > 0) { const o = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); r = o; }
    const h = q.h, m = q.m || 0, rh = q.rs && q.rs !== "flat" ? Math.min(q.rh || Math.max(2, (h - m) * 0.3), h - m) : 0, zt = g + h - rh, top = g + h, w = rgb(q.c, [226, 216, 194]), rc = rgb(q.rc, [122, 92, 78]), sd = q.s || 7, K = q.k == null ? 2 : q.k, R = q.k == null ? 3 : q.k;
    const holes = (q.i || []).map((x) => { let y = x.map((v) => v / 10); if (area(y) < 0) { const o = []; for (let i = y.length - 2; i >= 0; i -= 2) o.push(y[i], y[i + 1]); y = o; } return y; });
    if (zt > g + m + 0.05) for (const o of [r, ...holes]) walls(M, o, m > 0.5 ? g + m : base, zt, g, K, w, sd, h - rh);
    if (m > 3) cap(M, [r], g + m, g, K, w.map((x) => x * 0.7), sd, h);
    const [cx, cy] = centroid(r), ring = (f, z) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([cx + (r[i] - cx) * f, cy + (r[i + 1] - cy) * f, z]); return o; };
    const lathe = (pf) => { let a = ring(1, zt); for (const [f, z] of pf) { const b = ring(f, zt + rh * z), n = a.length; for (let i = 0, j = n - 1; i < n; j = i++) { if (f < 0.02) M.face([a[j], a[i], b[i]], R, rc, sd, g, h); else M.face([a[j], a[i], b[i], b[j]], R, rc, sd, g, h, z > 0.3 ? true : undefined); } a = b; } };
    const S = q.rs;
    if (!rh) return cap(M, [r, ...holes], top, g, R, rc, sd, h);
    if (S === "pyramidal" || S === "cone") return lathe([[0, 1]]);
    if (S === "dome") return lathe([1, 2, 3, 4, 5, 6].map((k) => [Math.cos(k * 15 * Math.PI / 180), Math.sin(k * 15 * Math.PI / 180)]));
    if (S === "onion") return lathe([[1.16, 0.12], [1.18, 0.26], [0.98, 0.42], [0.6, 0.57], [0.28, 0.7], [0.12, 0.84], [0, 1]]);
    const B = obb(r), L = B.u1 - B.u0, W = B.v1 - B.v0, vm = (B.v0 + B.v1) / 2, um = (B.u0 + B.u1) / 2, at = (u, v, z) => { const p = B.p(u, v); return [p[0], p[1], z]; }, boxy = Math.abs(area(r)) / B.A > 0.8 && !holes.length;
    if (boxy && (S === "gabled" || S === "hipped" || S === "half-hipped" || S === "round" || S === "gambrel")) {
      if (S === "round") { const n = 8; for (let k = 0; k < n; k++) { const a0 = Math.PI * k / n, a1 = Math.PI * (k + 1) / n, v0 = vm - Math.cos(a0) * W / 2, v1 = vm - Math.cos(a1) * W / 2, z0 = zt + Math.sin(a0) * rh, z1 = zt + Math.sin(a1) * rh; M.face([at(B.u0, v0, z0), at(B.u1, v0, z0), at(B.u1, v1, z1), at(B.u0, v1, z1)], R, rc, sd, g, h); for (const u of [B.u0, B.u1]) M.face([at(u, vm, zt), at(u, v0, z0), at(u, v1, z1)], K, w, sd, g, h, false); } return; }
      const e = S === "gabled" ? 0 : Math.min(W / 2, L / 2 - 0.1) * (S === "half-hipped" ? 0.5 : 1), a = at(B.u0 + e, vm, top), b = at(B.u1 - e, vm, top), p = at(B.u0, B.v0, zt), q1 = at(B.u1, B.v0, zt), q2 = at(B.u1, B.v1, zt), q3 = at(B.u0, B.v1, zt);
      M.face([p, q1, b, a], R, rc, sd, g, h); M.face([q2, q3, a, b], R, rc, sd, g, h); M.face([q1, q2, b], e ? R : K, e ? rc : w, sd, g, h, e ? true : false); M.face([q3, p, a], e ? R : K, e ? rc : w, sd, g, h, e ? true : false); return;
    }
    if (S === "skillion" && boxy) { M.face([at(B.u0, B.v0, zt), at(B.u1, B.v0, zt), at(B.u1, B.v1, top), at(B.u0, B.v1, top)], R, rc, sd, g, h); return; }
    const d = Math.min(W * (S === "mansard" ? 0.2 : 0.36), rh * 1.4), a = inset(r, d); slope(M, r, a, zt, top, g, R, rc, sd, h);
    if (holes.length) { const ih = holes.map((x) => inset(x, d)); holes.forEach((x, i) => slope(M, x, ih[i], zt, top, g, R, rc, sd, h)); cap(M, [a, ...ih], top, g, R, rc.map((x) => x * 0.92), sd, h); } else cap(M, [a], top, g, R, rc.map((x) => x * 0.92), sd, h);
  }
  /* --- particolari da vicino: colonne, frontoni, scalinate, statue. Materiali: 10 pietra liscia, 11 bronzo, 12 fusto scanalato, 14 bugnato --- */
  const PIE = [226, 216, 194];
  function dettagli(D, L, g) {
    const H = 30, sd = 7;
    /* solido di rotazione: normali morbide attorno, spigoli vivi in verticale */
    const tornio = (x, y, z, P, n, k, c) => { for (let i = 1; i < P.length; i++) { const [r0, z0] = P[i - 1], [r1, z1] = P[i], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z1 - z0) / l, nz = (r0 - r1) / l, id = []; for (let j = 0; j <= n; j++) { const a = (j / n) * 2 * Math.PI, c0 = Math.cos(a), s0 = Math.sin(a); id.push([D.vert(x + c0 * r0, y + s0 * r0, z + z0, j / n, c0 * nr, s0 * nr, nz, k, c, sd, z + z0 - g, H), D.vert(x + c0 * r1, y + s0 * r1, z + z1, j / n, c0 * nr, s0 * nr, nz, k, c, sd, z + z1 - g, H)]); } for (let j = 0; j < n; j++) D.quad(id[j][0], id[j + 1][0], id[j + 1][1], id[j][1]); } };
    const assi = (q) => { const a = (q.a * Math.PI) / 180, t = [Math.cos(a), Math.sin(a)], n = [t[1], -t[0]]; return { t, n, at: (u, v) => [q.c[0] + t[0] * u + n[0] * v, q.c[1] + t[1] * u + n[1] * v] }; };
    const cassa = (A, u0, u1, v0, v1, z0, z1, k, c) => { const P = [A.at(u0, v0), A.at(u1, v0), A.at(u1, v1), A.at(u0, v1)], N = [[-A.n[0], -A.n[1]], A.t, A.n, [-A.t[0], -A.t[1]]]; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], w = Math.hypot(b[0] - a[0], b[1] - a[1]), n = N[i], v = (p, z, u) => D.vert(p[0], p[1], g + z, u, n[0], n[1], 0, k, c, sd, z, H); D.quad(v(a, z0, 0), v(b, z0, w), v(b, z1, w), v(a, z1, 0)); } const t = P.map((p) => D.vert(p[0], p[1], g + z1, 0, 0, 0, 1, 10, c, sd, z1, H)); D.quad(t[0], t[1], t[2], t[3]); if (z0 > 1) { const b = P.map((p) => D.vert(p[0], p[1], g + z0, 0, 0, 0, -1, 10, c.map((x) => x * 0.8), sd, z0, H)); D.quad(b[0], b[1], b[2], b[3]); } };
    const colonna = (x, y, z0, z1, r, a, c) => {
      const h = z1 - z0, A = assi({ c: [x, y], a }), cap = r * 2.1; cassa(A, -r * 1.42, r * 1.42, -r * 1.42, r * 1.42, z0, z0 + r * 0.42, 10, c);
      tornio(x, y, g + z0, [[r * 1.36, r * 0.42], [r * 1.42, r * 0.56], [r * 1.36, r * 0.7], [r * 1.12, r * 0.76], [r * 1.1, r * 0.86], [r * 1.22, r * 0.94], [r * 1.2, r * 1.06], [r * 1.02, r * 1.12]], 16, 10, c);
      const s = [], b = r * 1.12, e = h - cap - r * 0.3; for (let i = 0; i <= 5; i++) { const t = i / 5; s.push([r * (1.02 - 0.17 * Math.pow(t, 1.7)), b + (e - b) * t]); } tornio(x, y, g + z0, s, 20, 12, c);
      /* capitello corinzio: collarino, due corone di foglie, volute, abaco */
      const k = r * 0.86, w = g + z0 + e; tornio(x, y, w, [[k, 0], [k * 1.14, 0.03], [k * 1.14, 0.09], [k, 0.12], [k * 1.02, cap * 0.1], [k * 1.3, cap * 0.36], [k * 1.06, cap * 0.38], [k * 1.12, cap * 0.44], [k * 1.42, cap * 0.68], [k * 1.14, cap * 0.7], [k * 1.24, cap * 0.8], [k * 1.62, cap * 0.93]], 16, 13, c);
      cassa(A, -r * 1.36, r * 1.36, -r * 1.36, r * 1.36, z0 + e + cap * 0.93, z1, 10, c);
    };
    /* figura panneggiata, in piedi o seduta */
    const figura = (x, y, z, s, k, c, a, seduto, tende) => {
      const e = [Math.cos(a), Math.sin(a)], w = (f, l, u) => [x + (e[0] * f - e[1] * l) * s, y + (e[1] * f + e[0] * l) * s, z + u * s];
      const palla = (p, r, h) => tornio(p[0], p[1], p[2], [0, 1, 2, 3, 4, 5, 6].map((i) => [Math.max(0.004, Math.sin((i / 6) * Math.PI)) * r * s, -Math.cos((i / 6) * Math.PI) * h * s]), 9, k, c);
      if (seduto) { cassa(assi({ c: w(-0.12, 0), a: (a * 180) / Math.PI }), -0.34 * s, 0.34 * s, -0.36 * s, 0.36 * s, z - g, z - g + 0.5 * s, k, c); tornio(...w(-0.08, 0, 0.46), [[0.3, 0], [0.31, 0.2], [0.24, 0.42], [0.27, 0.6], [0.2, 0.72], [0.08, 0.78]].map((q) => [q[0] * s, q[1] * s]), 10, k, c); for (const l of [-0.14, 0.14]) { palla(w(0.2, l, 0.5), 0.13, 0.12); palla(w(0.05, l, 0.52), 0.15, 0.13); tornio(...w(0.36, l, 0), [[0.11, 0], [0.09, 0.2], [0.11, 0.46], [0.02, 0.56]].map((q) => [q[0] * s, q[1] * s]), 8, k, c); } palla(w(-0.05, 0, 1.34), 0.105, 0.14); for (const l of [-0.29, 0.29]) palla(w(0.02, l, 0.92), 0.08, 0.26); }
      else { tornio(x, y, z, [[0.3, 0], [0.31, 0.06], [0.25, 0.5], [0.22, 0.86], [0.19, 1.04], [0.24, 1.28], [0.22, 1.42], [0.09, 1.5], [0.07, 1.56]].map((q) => [q[0] * s, q[1] * s]), 10, k, c); palla(w(tende ? 0.08 : 0.01, 0, 1.68), 0.1, 0.13); if (tende) for (const l of [-0.2, 0.2]) for (let i = 0; i <= 9; i += 0.45) palla(w(0.04 + i * 0.072, l * (1 - i * 0.075), 1.36 + 0.02 * i - 0.0028 * i * i), 0.066 - i * 0.0034, 0.066 - i * 0.0034); else for (const l of [-0.25, 0.25]) palla(w(0.05, l, 1.14), 0.07, 0.3); }
    };
    for (const q of L) {
      const A = assi(q), c = q.col ? rgb(q.col, PIE) : PIE;
      if (q.p === "tornio") { tornio(q.c[0], q.c[1], g + q.z0, q.r, q.n || 24, q.k || 10, c); continue; }
      if (q.p === "corona") { for (let i = 0; i < q.n; i++) { const a = (q.a || 0) + (i / q.n) * 360, b = (a * Math.PI) / 180; colonna(q.c[0] + Math.cos(b) * q.R, q.c[1] + Math.sin(b) * q.R, q.z0, q.z1, q.r, a, c); } continue; }
      if (q.p === "costole") { for (let i = 0; i < q.n; i++) { const b = (((q.a || 0) + (i / q.n) * 360) * Math.PI) / 180, e = [Math.cos(b), Math.sin(b)], V = (r, s, z) => [q.c[0] + e[0] * r - e[1] * s, q.c[1] + e[1] * r + e[0] * s, g + q.z0 + z]; for (let k = 1; k < q.r.length; k++) { const [r0, z0] = q.r[k - 1], [r1, z1] = q.r[k], h = q.h, w0 = q.w * Math.min(1, 0.35 + r0 / q.r[0][0]), w1 = q.w * Math.min(1, 0.35 + r1 / q.r[0][0]); D.face([V(r0 + h, -w0, z0 + h * 0.5), V(r0 + h, w0, z0 + h * 0.5), V(r1 + h, w1, z1 + h * 0.5), V(r1 + h, -w1, z1 + h * 0.5)], q.k || 10, c, sd, g, H); for (const s of [-1, 1]) D.face([V(r0 - 0.1, s * w0, z0), V(r0 + h, s * w0, z0 + h * 0.5), V(r1 + h, s * w1, z1 + h * 0.5), V(r1 - 0.1, s * w1, z1)], q.k || 10, c, sd, g, H, false); } } continue; }
      if (q.p === "croce") { cassa(A, -0.09, 0.09, -0.09, 0.09, q.z0, q.z0 + q.h, 11, [150, 120, 50]); cassa(A, -q.h * 0.26, q.h * 0.26, -0.08, 0.08, q.z0 + q.h * 0.62, q.z0 + q.h * 0.7, 11, [150, 120, 50]); continue; }
      if (q.p === "apertura" || q.p === "orologio") { /* arco cieco scuro con la sua cornice, o quadrante, sulla faccia a distanza v dal centro */
        const P = (u, z, o) => { const p = A.at(u, q.v + (o || 0)); return [p[0], p[1], g + z]; }, fan = (Q, o, k, col) => { const id = Q.map(([u, z]) => { const p = P(u, z, o); return D.vert(p[0], p[1], p[2], u, A.n[0], A.n[1], 0, k, col, sd, 5, H); }); for (let i = 2; i < id.length; i++) D.ix.push(id[0], id[i - 1], id[i]); }, w = q.w, giro = (r, z, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.cos(a) * r, z + Math.sin(a) * r]; });
        if (q.p === "orologio") { fan(giro(w * 1.16, q.z, 0, 6.2832, 20), 0.1, 10, c); fan(giro(w, q.z, 0, 6.2832, 20), 0.14, 10, [240, 236, 222]); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, e = [Math.cos(a), Math.sin(a)], r0 = w * 0.78, r1 = w * 0.93, s = 0.05 * w; fan([[e[0] * r0 - e[1] * s, q.z + e[1] * r0 + e[0] * s], [e[0] * r1 - e[1] * s, q.z + e[1] * r1 + e[0] * s], [e[0] * r1 + e[1] * s, q.z + e[1] * r1 - e[0] * s], [e[0] * r0 + e[1] * s, q.z + e[1] * r0 - e[0] * s]], 0.17, 10, [30, 28, 26]); } fan([[-0.05 * w, q.z], [0.05 * w, q.z], [0.42 * w, q.z + 0.36 * w], [0.36 * w, q.z + 0.42 * w]], 0.18, 10, [30, 28, 26]); fan([[0, q.z - 0.05 * w], [0, q.z + 0.05 * w], [-0.7 * w, q.z + 0.1 * w], [-0.7 * w, q.z + 0.04 * w]], 0.18, 10, [30, 28, 26]); continue; }
        const zs = q.z1 - w, ar = giro(w, zs, 0, Math.PI, 14); fan([[w, q.z0], ...ar, [-w, q.z0]], 0.05, 10, q.buio || [46, 44, 42]); const e = q.e || w * 0.22, o = q.o || 0.22, B = giro(w + e, zs, 0, Math.PI, 14), I = [[w, q.z0], ...ar, [-w, q.z0]], O = [[w + e, q.z0], ...B, [-w - e, q.z0]];
        for (let i = 1; i < I.length; i++) { fan([I[i - 1], O[i - 1], O[i], I[i]], o, 10, c); for (const S of [I, O]) { const a = P(...S[i - 1], 0), b = P(...S[i], 0), d = P(...S[i], o), f = P(...S[i - 1], o); D.face([a, b, d, f], 10, c, sd, g, H, false); } }
if (q.porta) { const zt = q.z0 + w * 1.7, m = w * 0.97, lun = giro(m, zs, 0, Math.PI, 14), so = c.map((x) => x * 0.8); fan([[m, q.z0], [m, zs], [-m, zs], [-m, q.z0]], 0.07, 10, so); fan([[m, zs], ...lun.slice(1, -1), [-m, zs]], 0.07, 10, [156, 142, 112]); fan(giro(m * 0.62, zs + 0.2, 0, Math.PI, 12), 0.1, 10, [128, 112, 92]); fan([[m, zs - 0.35], [m, zs + 0.15], [-m, zs + 0.15], [-m, zs - 0.35]], 0.3, 10, c); fan([[w * 0.5, q.z0], [w * 0.5, zt], [-w * 0.5, zt], [-w * 0.5, q.z0]], 0.12, 11, [70, 58, 40]); fan([[w * 0.62, zt], [w * 0.62, zt + 0.5], [-w * 0.62, zt + 0.5], [-w * 0.62, zt]], 0.3, 10, c); for (const s of [-1, 1]) fan([[s * w * 0.62, q.z0], [s * w * 0.62, zt], [s * w * 0.5, zt], [s * w * 0.5, q.z0]], 0.26, 10, c); fan([[w * 0.42, zt + 1.6], [w * 0.42, zs - 1.2], [-w * 0.42, zs - 1.2], [-w * 0.42, zt + 1.6]], 0.12, 10, [54, 53, 52]); }
        continue; }
      if (q.p === "cassa") cassa(A, -q.w, q.w, -q.d, q.d, q.z0, q.z1, q.bugne ? 14 : 10, c);
      else if (q.p === "fila") for (let i = 0; i < q.n; i++) { const u = q.n > 1 ? -q.w / 2 + (q.w * i) / (q.n - 1) : 0, [x, y] = A.at(u, 0); colonna(x, y, q.z0, q.z1, q.r, q.a, c); }
      else if (q.p === "scala") { const n = q.n, dz = q.z1 / n, dv = q.l / n; for (let i = 0; i < n; i++) cassa(A, -q.w, q.w, i ? dv * i - 0.02 : -0.4, dv * (i + 1), -1.5, q.z1 - dz * (i + 0.0), 10, c.map((x) => x * (0.86 + 0.05 * (i & 1)))); }
      else if (q.p === "frontone") {
        const { w, d, z0, h } = q, V = (u, v, z) => [...A.at(u, v), g + z], tri = (v, dw, dh, z, k, col) => D.face([V(-w + dw, v, z), V(w - dw, v, z), V(0, v, z + h - dh)], k, col, sd, g, H, false);
        for (const s of [-1, 1]) { const o = 0.55, l = Math.hypot(w, h), nx = h / l, nz = w / l, e = (u, v, k) => { const p = A.at(s * u, v); return [p[0], p[1], g + k]; };
          /* falde e cornice inclinata */
          D.face([e(w + o, d + 0.5, z0 - 0.05), e(w + o, -d, z0 - 0.05), e(0, -d, z0 + h + 0.25), e(0, d + 0.5, z0 + h + 0.25)], 10, [120, 128, 122], sd, g, H);
          D.face([e(w + o, d + 0.5, z0 - 0.05), e(0, d + 0.5, z0 + h + 0.25), e(0, d + 0.5, z0 + h - 0.45), e(w + o - 1.9, d + 0.5, z0 - 0.05)], 10, c, sd, g, H, false);
          D.face([e(w + o - 1.9, d + 0.5, z0 - 0.05), e(0, d + 0.5, z0 + h - 0.45), e(0, d - 0.7, z0 + h - 0.45), e(w + o - 1.9, d - 0.7, z0 - 0.05)], 10, c.map((x) => x * 0.8), sd, g, H); }
        tri(d - 0.7, 0.8, 0.5, z0, 10, c.map((x) => x * 0.9)); tri(-d, 0, 0, z0, 10, c);
        const n = q.figure || 0; for (let i = 0; i < n; i++) { const u = (-1 + (2 * (i + 0.5)) / n) * w * 0.86, hh = (1 - Math.abs(u) / w) * h * 0.86, [x, y] = A.at(u, d - 0.3); if (hh > 0.8) figura(x, y, g + z0, Math.min(hh / 1.85, 2.3), 10, c, Math.atan2(A.n[1], A.n[0]) + (hash(i) - 0.5), Math.abs(u) > w * 0.3 && i % 2 === 0); }
      } else if (q.p === "innamorati") { /* due piccoli bronzi si tendono le braccia sopra un taglio nella pietra, che è il Danubio; attorno, le case delle due città in miniatura */
        const br = [70, 84, 70], pt = [172, 164, 146], a = Math.atan2(A.t[1], A.t[0]); cassa(A, -1.75, 1.75, -0.95, 0.95, -1, 0.12, 14, pt); cassa(A, -1.55, -0.2, -0.75, 0.75, 0.12, 0.5, 10, pt); cassa(A, 0.2, 1.55, -0.75, 0.75, 0.12, 0.4, 10, pt); cassa(A, -1.5, -0.95, -0.7, 0.1, 0.5, 0.68, 10, pt); cassa(A, -1.45, -1.1, -0.65, -0.15, 0.68, 0.8, 10, pt);
        for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, u = s * (0.72 + hash(i * 3 + 1) * 0.72), v = -0.62 + hash(i * 5 + 2) * 1.24, w = 0.045 + hash(i * 7) * 0.05, h = 0.07 + hash(i * 11) * 0.1, z = s > 0 ? 0.4 : u < -0.95 && v < 0.1 ? 0.68 : 0.5; if (Math.abs(u) < 0.8 && Math.abs(v) < 0.25) continue; cassa(A, u - w, u + w, v - w * 1.3, v + w * 1.3, z, z + h, 10, pt.map((x) => x * (0.86 + hash(i) * 0.12))); }
        figura(...A.at(-0.6, 0), g + 0.5, 0.56, 11, br, a, 0, 1); figura(...A.at(0.6, 0), g + 0.4, 0.55, 11, br, a + Math.PI, 0, 1);
      } else if (q.p === "serra") {
        const CR = [222, 206, 172], CO = [236, 222, 190], FE = [92, 112, 120], V = (u, v, z) => { const p = A.at(u, v); return [p[0], p[1], g + z]; };
        /* lastra piana con le sue misure addosso: a, b base; c, d cima */
        const lastra = (a, b, c1, d, k, col) => { const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h0 = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l); const o = (p, u, v) => D.vert(p[0], p[1], p[2], u, n[0], n[1], n[2], k, col, sd, v, H), cu = ((c1[0] - a[0]) * e[0] + (c1[1] - a[1]) * e[1] + (c1[2] - a[2]) * e[2]) / (w || 1), du = ((d[0] - a[0]) * e[0] + (d[1] - a[1]) * e[1] + (d[2] - a[2]) * e[2]) / (w || 1); D.quad(o(a, 0, 0), o(b, w, 0), o(c1, cu, h0), o(d, du, h0)); };
        /* parete di vetro ad arcate ribassate tra pilastri: P0, P1 in pianta, n campate, z di davanzale, imposta e fascia */
        const arcate = (P0, P1, n, zs, zi, zt) => {
          const w = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), t = [(P1[0] - P0[0]) / w, (P1[1] - P0[1]) / w], m = [t[1], -t[0]], B = assi({ c: P0, a: (Math.atan2(t[1], t[0]) * 180) / Math.PI }), pa = w / n, S = (u, o, z) => [P0[0] + t[0] * u + m[0] * o, P0[1] + t[1] * u + m[1] * o, g + z], pil = 0.34;
          cassa(B, 0, w, -0.3, 0.05, -1.2, zs, 10, CR); lastra(S(0, -0.12, zs), S(w, -0.12, zs), S(w, -0.12, zi + 0.7), S(0, -0.12, zi + 0.7), 17, FE); cassa(B, -0.02, w + 0.02, -0.3, 0.06, zi + 0.62, zt, 10, CR); cassa(B, -0.12, w + 0.12, -0.3, 0.2, zi + 1.02, zi + 1.16, 10, CO); cassa(B, -0.25, w + 0.25, -0.3, 0.42, zt - 0.34, zt, 10, CO);
          for (let i = 0; i <= n; i++) { const u = i * pa, r = i && i < n ? pil * 0.5 : pil; if (i === 0 || i === n || i % 3 === 0) cassa(B, Math.max(0, u - r), Math.min(w, u + r), -0.3, 0.1, zs, zi + 0.7, 10, CR); else { const [x, y] = [P0[0] + t[0] * u, P0[1] + t[1] * u]; tornio(x, y, g + zs, [[0.13, 0], [0.13, 0.12], [0.085, 0.2], [0.075, zi - zs - 0.5], [0.1, zi - zs - 0.42], [0.17, zi - zs - 0.12], [0.2, zi - zs]], 10, 10, FE.map((x2) => x2 * 0.55)); }
            if (i < n) { /* l'arco: sei conci sotto la fascia */ const c0 = u + pa / 2, hw = pa / 2; for (let k = 0; k < 6; k++) { const x0 = -1 + k / 3, x1 = -1 + (k + 1) / 3, a0 = zi + 0.62 * Math.sqrt(Math.max(0, 1 - x0 * x0)), a1 = zi + 0.62 * Math.sqrt(Math.max(0, 1 - x1 * x1)); lastra(S(c0 + x0 * hw, 0.04, a0), S(c0 + x1 * hw, 0.04, a1), S(c0 + x1 * hw, 0.04, zi + 0.7), S(c0 + x0 * hw, 0.04, zi + 0.7), 10, CR); } } }
        };
        /* ali: pareti ad arcate, tetto di vetro a due falde */
        for (const [u0, u1, v0, v1] of q.ali) {
          arcate(A.at(u0, v1), A.at(u1, v1), Math.max(3, Math.round((u1 - u0) / 2.3)), 0.9, 3.7, 5.6); arcate(A.at(u1, v0), A.at(u0, v0), Math.max(3, Math.round((u1 - u0) / 2.3)), 0.9, 3.7, 5.6); const te = Math.abs(u0) > Math.abs(u1) ? [A.at(u0, v0), A.at(u0, v1), u0] : [A.at(u1, v1), A.at(u1, v0), u1]; arcate(te[0], te[1], 3, 0.9, 3.7, 5.6);
          const vm = (v0 + v1) / 2, zc = 8.3; lastra(V(u0, v1 + 0.35, 5.6), V(u1, v1 + 0.35, 5.6), V(u1, vm, zc), V(u0, vm, zc), 17, FE); lastra(V(u1, v0 - 0.35, 5.6), V(u0, v0 - 0.35, 5.6), V(u0, vm, zc), V(u1, vm, zc), 17, FE); D.face([V(te[2], v0 - 0.35, 5.6), V(te[2], v1 + 0.35, 5.6), V(te[2], vm, zc)], 10, CR, sd, g, H, false); cassa(A, u0, u1, vm - 0.14, vm + 0.14, zc - 0.08, zc + 0.12, 10, FE);
        }
        /* ottagono: arcate sotto, muro con gli oculi sopra, tetto a otto spicchi di vetro con la punta */
        const R = q.R, O = Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * 2 * Math.PI; return A.at(Math.cos(a) * R, Math.sin(a) * R); }), giro = (P, i) => [P[i], P[(i + 1) % 8]];
        const dir = (O[1][0] - O[0][0]) * (O[2][1] - O[1][1]) - (O[1][1] - O[0][1]) * (O[2][0] - O[1][0]) > 0 ? O : O.slice().reverse();
        for (let i = 0; i < 8; i++) { const [a, b] = giro(dir, i), w = Math.hypot(b[0] - a[0], b[1] - a[1]); arcate(a, b, 3, 0.9, 4.1, 6.4); const B = assi({ c: a, a: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }); cassa(B, 0, w, -0.3, 0, 6.4, 9.9, 10, CR); cassa(B, -0.06, 0.42, -0.3, 0.12, 6.4, 9.9, 10, CO); cassa(B, w - 0.42, w + 0.06, -0.3, 0.12, 6.4, 9.9, 10, CO); cassa(B, -0.3, w + 0.3, -0.3, 0.55, 9.5, 9.95, 10, CO);
          const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, n = [(b[1] - a[1]) / w, -(b[0] - a[0]) / w], tt = [(b[0] - a[0]) / w, (b[1] - a[1]) / w], disco = (r, o, k, col) => { const id = Array.from({ length: 20 }, (_, j) => { const e = (j / 20) * 2 * Math.PI; return D.vert(cx + tt[0] * Math.cos(e) * r + n[0] * o, cy + tt[1] * Math.cos(e) * r + n[1] * o, g + 8 + Math.sin(e) * r, Math.cos(e) * r, n[0], n[1], 0, k, col, sd, 8, H); }); for (let j = 2; j < 20; j++) D.ix.push(id[0], id[j - 1], id[j]); }; disco(0.78, 0.05, 10, CO); disco(0.56, 0.08, 17, FE);
          const cen = [q.c[0], q.c[1]], su = (p, f, z) => [cen[0] + (p[0] - cen[0]) * f, cen[1] + (p[1] - cen[1]) * f, g + z]; lastra(su(a, 1.05, 9.95), su(b, 1.05, 9.95), su(b, 0.1, 17.4), su(a, 0.1, 17.4), 17, FE); }
        tornio(q.c[0], q.c[1], g + 17.3, [[1.15, 0], [1.2, 0.25], [0.9, 0.5], [0.25, 1.1], [0.1, 1.5], [0.09, 2.5], [0.16, 2.65], [0.02, 2.9]], 12, 10, FE);
      } else if (q.p === "monumento") {
        const k = q.pietra ? 10 : 11, b = q.pietra ? c : [70, 92, 80], a = Math.atan2(A.n[1], A.n[0]); cassa(A, -2.6, 2.6, -2.6, 2.6, -1, 0.35, 10, c); cassa(A, -1.9, 1.9, -1.9, 1.9, 0.35, 0.8, 10, c); cassa(A, -1.15, 1.15, -1.15, 1.15, 0.8, q.h - 0.35, 10, c); cassa(A, -1.4, 1.4, -1.4, 1.4, q.h - 0.35, q.h, 10, c); figura(q.c[0], q.c[1], g + q.h, q.s, k, b, a, q.seduto);
        if (q.lati) for (const s of [-1, 1]) { const [x, y] = A.at(s * 2.1, 1.2); cassa(assi({ c: [x, y], a: q.a }), -0.6, 0.6, -0.6, 0.6, 0.35, 1.3, 10, c); figura(x, y, g + 1.3, q.s * 0.92, k, b, a - s * 0.3, s > 0); }
      }
    }
  }
  /* cavalcavia, passerelle e rampe dei ponti: soletta, parapetti, pile fino a terra */
  function viadotti(v) {
    const D = new Mesh(50), CEM = [168, 164, 156], sd = 11, vicini = v.L.concat(v.B || []).map((o) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of o.P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return { o, h: o.w / 2, x0: x0 - o.w, y0: y0 - o.w, x1: x1 + o.w, y1: y1 + o.w }; });
    /* il punto sta sopra un'altra soletta alla stessa quota: lì non c'è nessun bordo da proteggere */
    const coperto = (x, y, z, me) => { for (const q of vicini) { if (q.o === me || x < q.x0 || x > q.x1 || y < q.y0 || y > q.y1) continue; const P = q.o.P; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; if (l2 < 1e-4) continue; const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)); if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < q.h && Math.abs(a[2] + (b[2] - a[2]) * t - z) < 1) return true; } } return false; };
    for (const o of v.L) {
      const P = o.P.map((p) => [p[0] - v.x, p[1] - v.y, p[2]]), n = P.length, h = o.w / 2, piedi = o.k >= 10 && o.k <= 15, tram = o.k >= 16, sp = piedi ? 0.45 : 1.05, N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; }); let s = 0;
      for (let i = 0; i + 1 < n; i++) {
        const a = P[i], b = P[i + 1], na = N[i], nb = N[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = (p, m, k, z) => [p[0] + m[0] * k, p[1] + m[1] * k, p[2] + z]; if (l < 0.05) continue; const f = s % 540;
        const top = (p, k, t) => D.vert(p[0], p[1], p[2], k, 0, 0, 1, tram ? 10 : 15, tram ? [96, 95, 92] : CEM, sd, t, o.w); D.quad(top(q(a, na, -h, 0), -h, f), top(q(b, nb, -h, 0), -h, f + l), top(q(b, nb, h, 0), h, f + l), top(q(a, na, h, 0), h, f));
        const alt = piedi ? 1.1 : 0.95, pc = piedi ? [58, 74, 68] : CEM, rg = piedi ? 0.06 : 0.22, tratti = (m) => { const R = [], k2 = Math.max(1, Math.ceil(l / 1.5)), k = m * (h + 0.45); let t0 = 0, st = null; for (let j = 0; j < k2; j++) { const t = (j + 0.5) / k2, c = coperto(a[0] + (b[0] - a[0]) * t + (na[0] + (nb[0] - na[0]) * t) * k + v.x, a[1] + (b[1] - a[1]) * t + (na[1] + (nb[1] - na[1]) * t) * k + v.y, a[2] + (b[2] - a[2]) * t, o); if (st === null) st = c; else if (c !== st) { R.push([t0, j / k2, st]); t0 = j / k2; st = c; } } R.push([t0, 1, st]); return R; }, mix = (p, r, t) => p.map((z, i) => z + (r[i] - z) * t);
        const sponda = (a, b, na, nb, f, l, m, cop) => {
        const muro = (k, z0, z1, g, c, mt) => { const m = Math.sign(g), A = q(a, na, k, z0), B = q(b, nb, k, z0), C = q(b, nb, k, z1), E = q(a, na, k, z1), w = (p, u, z) => D.vert(p[0], p[1], p[2], u, na[0] * m, na[1] * m, 0, mt || 10, c, sd, 2 + z, 9), r = [w(A, f, z0), w(B, f + l, z0), w(C, f + l, z1), w(E, f, z1)]; if (m < 0) D.quad(r[0], r[1], r[2], r[3]); else D.quad(r[1], r[0], r[3], r[2]); };
        muro(m * h, -sp, cop ? 0 : piedi ? 0.06 : alt, m, CEM); if (cop) return; if (piedi) { muro(m * h, 0.06, alt, m, pc, 16); muro(m * h, 0.06, alt, -m, pc, 16); } else muro(m * (h - rg), 0, alt, -m, pc); const t0 = q(a, na, m * h, alt), t1 = q(b, nb, m * h, alt), t2 = q(b, nb, m * (h - rg), alt), t3 = q(a, na, m * (h - rg), alt), w = (p) => D.vert(p[0], p[1], p[2], 0, 0, 0, 1, 10, pc, sd, 3, 9), r = [w(t0), w(t1), w(t2), w(t3)]; if (m > 0) D.quad(r[3], r[2], r[1], r[0]); else D.quad(r[0], r[1], r[2], r[3]); };
        for (const m of [-1, 1]) for (const [ta, tb, cop] of tratti(m)) sponda(mix(a, b, ta), mix(a, b, tb), mix(na, nb, ta), mix(na, nb, tb), f + l * ta, l * (tb - ta), m, cop);
        const giu = (p) => D.vert(p[0], p[1], p[2], 0, 0, 0, -1, 10, CEM.map((x) => x * 0.8), sd, 1, 9); D.quad(giu(q(a, na, h, -sp)), giu(q(b, nb, h, -sp)), giu(q(b, nb, -h, -sp)), giu(q(a, na, -h, -sp)));
        for (let t = Math.ceil(s / 22) * 22; t < s + l; t += 22) { const u = (t - s) / l, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u - sp, g = elev(x + v.x, y + v.y); if (z - g < 2.2 || t < 4) continue; const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], r1 = piedi ? 0.22 : 0.5, r2 = piedi ? 0.22 : h * 0.55, C = [[-r1, -r2], [r1, -r2], [r1, r2], [-r1, r2]].map(([e, k]) => [x + d[0] * e - d[1] * k, y + d[1] * e + d[0] * k]), nn = [[d[1], -d[0]], d, [-d[1], d[0]], [-d[0], -d[1]]]; for (let j = 0; j < 4; j++) { const A = C[j], B = C[(j + 1) % 4], m = nn[j], w = Math.hypot(B[0] - A[0], B[1] - A[1]), e = (p, zz, k) => D.vert(p[0], p[1], zz, k, m[0], m[1], 0, 10, CEM, sd, zz - g, 9); D.quad(e(A, g - 0.6, 0), e(B, g - 0.6, w), e(B, z + 0.05, w), e(A, z + 0.05, 0)); } }
        s += l;
      }
    }
    return { m: D.out(), x: v.x, y: v.y };
  }
  /* muraglioni e sponde: ogni punto porta la quota a sinistra e a destra; si vede la faccia dalla parte bassa */
  function muraglioni(v) {
    const D = new Mesh(50), PIE = [176, 168, 150], COP = [188, 182, 168], LAS = [92, 91, 88], sd = 7;
    for (const o of v.L) {
      const P = o.P.map((p) => [p[0] - v.x, p[1] - v.y, p[2], p[3], p[4], p[5]]), n = P.length, N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; }); let s = 0;
      for (let i = 0; i + 1 < n; i++) {
        const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), da = a[3] - a[2], db = b[3] - b[2]; if (l < 0.02) continue; if (Math.abs(da + db) < 0.5) { s += l; continue; }
        const m = da + db > 0 ? 1 : -1, na = N[i], nb = N[i + 1], az = m > 0 ? [a[2], a[3], a[4], a[5]] : [a[3], a[2], a[5], a[4]], bz = m > 0 ? [b[2], b[3], b[4], b[5]] : [b[3], b[2], b[5], b[4]], f = s % 540, giu = o.r ? 0.3 : 2.4, cp = o.r ? 0.05 : 0.14;
        /* k: metri verso il lato basso */
        const at = (p, q, k) => [p[0] + q[0] * m * k, p[1] + q[1] * m * k], w = (p, z, u, nx, ny, nz, mt, c, hb, H) => D.vert(p[0], p[1], z, u, nx, ny, nz, mt, c, sd, hb, H);
        const faccia = (k, z0a, z0b, z1a, z1b, g, mt, c, h0) => { const A = at(a, na, k), B = at(b, nb, k), x = na[0] * m * g, y = na[1] * m * g, r = [w(A, z0a, f, x, y, 0, mt, c, h0, 40), w(B, z0b, f + l, x, y, 0, mt, c, h0, 40), w(B, z1b, f + l, x, y, 0, mt, c, h0 + z1b - z0b, 40), w(A, z1a, f, x, y, 0, mt, c, h0 + z1a - z0a, 40)]; if (m * g < 0) D.quad(r[0], r[1], r[2], r[3]); else D.quad(r[1], r[0], r[3], r[2]); };
        const piano = (k0, k1, za, zb, mt, c, ya, yb) => { if (ya == null) { ya = za; yb = zb; } const A0 = at(a, na, k0), B0 = at(b, nb, k0), A1 = at(a, na, k1), B1 = at(b, nb, k1), r = [w(A0, za, k0, 0, 0, 1, mt, c, 3, 40), w(B0, zb, k0, 0, 0, 1, mt, c, 3, 40), w(B1, yb, k1, 0, 0, 1, mt, c, 3, 40), w(A1, ya, k1, 0, 0, 1, mt, c, 3, 40)]; if (m > 0 === k1 > k0) D.quad(r[0], r[1], r[2], r[3]); else D.quad(r[3], r[2], r[1], r[0]); };
        faccia(0, az[0] - giu, bz[0] - giu, az[1], bz[1], 1, 14, PIE, 1); faccia(0.07, az[1] - 0.02, bz[1] - 0.02, az[1] + cp, bz[1] + cp, 1, 10, COP, 3); piano(0.07, -0.5, az[1] + cp, bz[1] + cp, 10, COP); faccia(-0.5, az[1] - 0.1, bz[1] - 0.1, az[1] + cp, bz[1] + cp, -1, 10, COP, 3);
        piano(-0.48, -2.8, az[1] - 0.05, bz[1] - 0.05, 10, LAS, az[3] - 0.05, bz[3] - 0.05); if (!o.r) piano(2.8, 0, az[2] - 0.05, bz[2] - 0.05, 10, LAS, az[0] - 0.05, bz[0] - 0.05);
        if (!o.r && Math.min(Math.abs(da), Math.abs(db)) > 1.1) for (const g of [1, -1]) faccia(-0.22, az[1] + cp, bz[1] + cp, az[1] + cp + 0.98, bz[1] + cp + 0.98, g, 16, [58, 74, 68], 0.1);
        s += l;
      }
    }
    return { m: D.out(), x: v.x, y: v.y };
  }
  function landmark(l) {
    const M = new Mesh(); let lo = 1e9, s = 0, n = 0;
    for (const p of l.parts) for (let i = 0; i < p.r.length; i += 8) { const e = elev(l.x + p.r[i] / 10, l.y + p.r[i + 1] / 10); lo = Math.min(lo, e); s += e; n++; }
    /* complessi estesi (il Castello): ogni edificio poggia sul proprio terreno; gli altri condividono la stessa quota */
    let ext = 0; for (const p of l.parts) for (let i = 0; i < p.r.length; i++) ext = Math.max(ext, Math.abs(p.r[i]) / 10);
    const own = (p) => { let t = 0, k = 0, m = 1e9; for (let i = 0; i < p.r.length; i += 2) { const e = elev(l.x + p.r[i] / 10, l.y + p.r[i + 1] / 10); t += e; k++; m = Math.min(m, e); } return [t / k, m]; };
    const g = n ? s / n : elev(l.x, l.y); for (const p of l.parts) { const [a, b] = ext > 170 ? own(p) : [g, Math.min(lo, g)]; part(M, p, a, b - 3); }
    let D = null; if (l.pezzi) { D = new Mesh(50); dettagli(D, l.pezzi.filter((p) => !p.da), g); const far = l.pezzi.filter((p) => p.da); if (far.length) dettagli(M, far, g); }
    return { m: M.out(), d: D ? D.out() : null, x: l.x, y: l.y };
  }

  /* --- ponti: quattro sagome riconoscibili, disegnate a mano --- */
  function bridge(b, fine) {
    const M = new Mesh(fine ? 50 : 10), D = fine ? new Mesh(50) : null, luci = [], clamp = (x, p, q) => Math.min(q, Math.max(p, x)), L = b.len, a = b.ang, c = Math.cos(a), s = Math.sin(a), s2 = s, dz = C.river + b.deck, at = (u, v, z) => [u * c - v * s, u * s + v * c, z], K = 2, sd = 9;
    const box = (u0, u1, v0, v1, z0, z1, col, k) => { const kk = k == null ? K : k, P8 = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; for (let i = 0; i < 4; i++) { const p = P8[i], q = P8[(i + 1) % 4]; M.face([at(p[0], p[1], z0), at(q[0], q[1], z0), at(q[0], q[1], z1), at(p[0], p[1], z1)], kk, col, sd, dz, 40, false); } M.face(P8.map((p) => at(p[0], p[1], z1)), kk, col, sd, dz, 40); };
    const bar = (u0, z0, u1, z1, v, t, col, k) => { const kk = k == null ? K : k, l = Math.hypot(u1 - u0, z1 - z0) || 1, ex = -(z1 - z0) / l * t, ez = (u1 - u0) / l * t; for (const w of [v - t, v + t]) M.face([at(u0 - ex, w, z0 - ez), at(u1 - ex, w, z1 - ez), at(u1 + ex, w, z1 + ez), at(u0 + ex, w, z0 + ez)], kk, col, sd, dz, 40, false); M.face([at(u0 + ex, v - t, z0 + ez), at(u1 + ex, v - t, z1 + ez), at(u1 + ex, v + t, z1 + ez), at(u0 + ex, v + t, z0 + ez)], kk, col, sd, dz, 40); };
    const w = b.w / 2, stone = [214, 203, 180], main = b.t === "catene" ? [112, 118, 108] : rgb(b.c, stone), h = b.span / 2;
    /* pezzi comuni: faccia qualunque, scatola chiusa anche sotto, ringhiera, ellissoide */
    const q4 = (X, a, b, c, d, col, k) => X.face([at(...a), at(...b), at(...c), at(...d)], k == null ? K : k, col || stone, sd, dz, 40, false);
    const bx = (X, u0, u1, v0, v1, z0, z1, col, k) => { const P = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4]; q4(X, [...p, z0], [...q, z0], [...q, z1], [...p, z1], col, k); } q4(X, ...P.map((p) => [...p, z1]), col, k); q4(X, ...P.map((p) => [...p, z0]), col, k); };
    const rail = (X, u0, v0, z0, u1, v1, z1, s, col) => { const l = Math.hypot(u1 - u0, v1 - v0) || 1, nu = (v1 - v0) / l, nv = -(u1 - u0) / l, N = [nu * c - nv * s2, nu * s2 + nv * c], g = (u, v, z, f, y) => { const p = at(u, v, z + y); return X.vert(p[0], p[1], p[2], f, N[0], N[1], 0, 16, col || [70, 78, 72], sd, 2 + y, 9); }; X.quad(g(u0, v0, z0, s, 0), g(u1, v1, z1, s + l, 0), g(u1, v1, z1, s + l, 1.1), g(u0, v0, z0, s, 1.1)); };
    const ball = (X, u, v, z, a, e, r, n, col) => { const m = Math.max(4, n >> 1), I = []; for (let j = 0; j <= m; j++) { const t = (j / m) * Math.PI, st = Math.sin(t), ct = Math.cos(t), R = []; for (let i = 0; i <= n; i++) { const f = (i / n) * 2 * Math.PI, x = st * Math.cos(f), y = st * Math.sin(f), nx = x / a, ny = y / e, nz = ct / r, l = Math.hypot(nx, ny, nz) || 1, p = at(u + x * a, v + y * e, z + ct * r); R.push(X.vert(p[0], p[1], p[2], 0, (nx * c - ny * s2) / l, (nx * s2 + ny * c) / l, nz / l, 10, col || stone, sd, 3, 9)); } I.push(R); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) X.quad(I[j][i], I[j][i + 1], I[j + 1][i + 1], I[j + 1][i]); };
    /* impalcato con una leggera schiena */
    const arch = (u) => dz + (b.d0 == null ? 0 : b.d0 + (b.d1 - b.d0) * (u / L + 0.5) - b.deck) + b.rise * (1 - Math.pow((2 * u) / L, 2)); const n = 24;
    for (let i = 0; i < n; i++) { const u0 = -L / 2 + (L * i) / n, u1 = u0 + L / n, z0 = arch(u0), z1 = arch(u1); M.face([at(u0, -w, z0), at(u1, -w, z1), at(u1, w, z1), at(u0, w, z0)], 5, [92, 94, 92], sd, dz, 40); for (const v of [-w, w]) M.face([at(u0, v, z0 - 1.8), at(u1, v, z1 - 1.8), at(u1, v, z1 + (fine ? 0.08 : 0.9)), at(u0, v, z0 + (fine ? 0.08 : 0.9))], K, main, sd, dz, 40, false); }
    if (fine) { /* parapetti a ringhiera e travi trasversali sotto la strada */
      const buchi = b.t === "catene" ? [-105.9, 96.2] : [], N = Math.ceil(L / 7), T = Math.round(L / 3.6); for (let i = 0; i < N; i++) { const u0 = -L / 2 + (L * i) / N, u1 = u0 + L / N; if (buchi.some((U) => u1 > U - 5.5 && u0 < U + 5.5)) continue; for (const m of [-1, 1]) rail(M, u0, m * (w - 0.05), arch(u0), u1, m * (w - 0.05), arch(u1), (L * i) / N % 540); }
      for (const U of buchi) for (const m of [-1, 1]) for (const g of [-1, 1]) { let u = U + g * 5.5; const e = -L / 2 + (g < 0 ? Math.floor((u + L / 2) / (L / N)) : Math.ceil((u + L / 2) / (L / N))) * (L / N); rail(M, u, m * (w - 0.05), arch(u), e, m * (w - 0.05), arch(e), 0); }
      if (L < 600) for (let i = 1; i < T; i++) { const u = -L / 2 + (L * i) / T, z = arch(u); q4(D, [u - 0.14, -w, z - 1.7], [u - 0.14, w, z - 1.7], [u - 0.14, w, z - 0.1], [u - 0.14, -w, z - 0.1], main); q4(D, [u + 0.14, -w, z - 1.7], [u + 0.14, w, z - 1.7], [u + 0.14, w, z - 0.1], [u + 0.14, -w, z - 0.1], main); q4(D, [u - 0.14, -w, z - 1.7], [u + 0.14, -w, z - 1.7], [u + 0.14, w, z - 1.7], [u - 0.14, w, z - 1.7], main); } }
    /* rampa d'accesso: dal capo del ponte fino a dove la strada torna a terra */
    if (b.rampa) { const P = b.rampa.map((p) => [p[0] - b.x, p[1] - b.y, p[2]]), h = b.rw / 2, N = P.map((_, i) => { const p = P[Math.max(0, i - 1)], q = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(p[1] - q[1]) / l, (q[0] - p[0]) / l]; }), k = (i, v, z) => [P[i][0] + N[i][0] * v, P[i][1] + N[i][1] * v, P[i][2] + z];
      for (let i = 0; i + 1 < P.length; i++) { M.face([k(i, -h, 0), k(i + 1, -h, 0), k(i + 1, h, 0), k(i, h, 0)], 5, [92, 94, 92], sd, dz, 40); for (const v of [-h, h]) M.face([k(i, v, -1.8), k(i + 1, v, -1.8), k(i + 1, v, 0.9), k(i, v, 0.9)], K, stone, sd, dz, 40, false); } }
    const pier = (u, z, e, f) => box(u - e, u + e, -w - f, w + f, C.river - 6, z, stone);
    if (b.t === "catene") {
      /* pianta della mappa: piloni a 202 m fra loro, marciapiede che gira all'esterno dei piloni, leoni alle testate in linea con le catene */
      const UP = [-105.9, 96.2], LE = [-193.4, 183.7], cu = (UP[0] + UP[1]) / 2, hs = (UP[1] - UP[0]) / 2, vc = 4.4, top = dz + 22, fe = [118, 124, 114], T = 3.3, R = 3.4, W = 9.9, zs = dz + 8.6, zt = dz + 23.4, X = D || M, n = fine ? 18 : 8;
      const y = (u) => { if (u > UP[0] && u < UP[1]) return arch(cu) + 1.9 + (top - arch(cu) - 1.9) * Math.pow((u - cu) / hs, 2); const k = u < 0 ? 0 : 1, t = clamp((u - UP[k]) / (LE[k] - UP[k]), 0, 1), z1 = arch(LE[k]) + 3.1; return top + (z1 - top) * t - 9 * t * (1 - t); };
      for (const U of UP) {
        const dk = arch(U), zb = dk - 0.8, P6 = [[-5.6, -11.4], [0, -15.8], [5.6, -11.4], [5.6, 12.6], [0, 16.4], [-5.6, 12.6]], pris = (z0, z1, g) => { const Q = P6.map(([u, v]) => [U + u * g, v * (1 + (g - 1) * 0.5)]); for (let i = 0; i < 6; i++) q4(M, [...Q[i], z0], [...Q[(i + 1) % 6], z0], [...Q[(i + 1) % 6], z1], [...Q[i], z1]); q4(M, [...Q[0], z1], [...Q[1], z1], [...Q[2], z1], [...Q[3], z1]); q4(M, [...Q[3], z1], [...Q[4], z1], [...Q[5], z1], [...Q[0], z1]); };
        pris(C.river - 6, dz - 2.6, 1); pris(dz - 2.6, dz - 1.7, 1.08);
        /* gambe, arco e sottarco */
        for (const m of [-1, 1]) { for (const e of [-T, T]) { q4(M, [U + e, m * R, zb], [U + e, m * W, zb], [U + e, m * W, zs], [U + e, m * R, zs]); q4(M, [U + e, m * R, zs], [U + e, m * W, zs], [U + e, m * W, zt], [U + e, m * R, zt]); } q4(M, [U - T, m * W, zb], [U + T, m * W, zb], [U + T, m * W, zt], [U - T, m * W, zt]); q4(M, [U - T, m * R, zb], [U + T, m * R, zb], [U + T, m * R, zs], [U - T, m * R, zs]); }
        for (let i = 0; i < n; i++) { const p = (k) => [R * Math.cos((k / n) * Math.PI), zs + R * Math.sin((k / n) * Math.PI)], [v0, z0] = p(i), [v1, z1] = p(i + 1); for (const e of [-T, T]) q4(M, [U + e, v0, z0], [U + e, v1, z1], [U + e, v1, zt], [U + e, v0, zt]); q4(M, [U - T, v0, z0], [U + T, v0, z0], [U + T, v1, z1], [U - T, v1, z1]); }
        /* cornicione, attico e copertina */
        bx(M, U - T - 0.35, U + T + 0.35, -W - 0.35, W + 0.35, dz + 22.7, dz + 23.3); bx(M, U - T - 1.25, U + T + 1.25, -W - 1.25, W + 1.25, dz + 24.3, dz + 25.1); bx(M, U - T - 1.55, U + T + 1.55, -W - 1.55, W + 1.55, dz + 25.1, dz + 25.7); bx(M, U - T + 0.3, U + T - 0.3, -W + 0.4, W - 0.4, dz + 23.3, dz + 27.9); bx(M, U - T, U + T, -W + 0.1, W - 0.1, dz + 27.9, dz + 28.5);
        /* il marciapiede gira all'esterno su una mensola */
        for (const m of [-1, 1]) { const a0 = Math.min(m * W, m * 13.2), a1 = Math.max(m * W, m * 13.2); bx(M, U - 5.5, U + 5.5, m > 0 ? w - 0.4 : a0, m > 0 ? a1 : -w + 0.4, dk - 0.7, dk + 0.02); if (!fine) continue;
          rail(M, U - 5.45, m * 13.1, dk, U + 5.45, m * 13.1, dk, 0); for (const g of [-1, 1]) rail(M, U + g * 5.45, m * (w - 0.05), dk, U + g * 5.45, m * 13.1, dk, 0); for (let k = -2; k <= 2; k++) bx(D, U + k * 2.4 - 0.25, U + k * 2.4 + 0.25, m > 0 ? W : -12.6, m > 0 ? 12.6 : -W, dk - 1.7, dk - 0.7); }
        if (!fine) continue;
        /* bugnato a fasce: lascia liberi l'arco e il campo dello stemma */
        for (let z = dk + 1.7; z < dz + 22.4; z += 1.35) { const r = z - dz, v0 = z < zs - 1.3 ? R + 0.02 : z < zs + R + 1.5 ? R + 1.75 : r > 14.4 && r < 21.6 ? 3.3 : 0; if (r > 6.9 && r < 8.5) continue; for (const m of v0 ? [-1, 1] : [0]) bx(D, U - T - 0.13, U + T + 0.13, m ? Math.min(m * v0, m * (W + 0.13)) : -W - 0.13, m ? Math.max(m * v0, m * (W + 0.13)) : W + 0.13, z, z + 1.17); }
        for (const m of [-1, 1]) { bx(D, U - T - 0.3, U + T + 0.3, m > 0 ? R - 0.12 : -W - 0.3, m > 0 ? W + 0.3 : -R + 0.12, zs - 0.62, zs - 0.05); bx(D, U - T - 0.35, U + T + 0.35, m > 0 ? R + 0.02 : -W - 0.35, m > 0 ? W + 0.35 : -R - 0.02, dk - 0.1, dk + 1.6); }
        /* conci dell'arco, chiave a testa di leone, stemma con corona, imbocchi delle catene, mensole del cornicione */
        for (const e of [-1, 1]) { const f0 = U + e * T, f1 = U + e * (T + 0.24); for (let i = 0; i < 15; i++) { const r1 = R + (i % 2 ? 1.25 : 1.6), p = (k, r) => [r * Math.cos((k / 15) * Math.PI), zs + r * Math.sin((k / 15) * Math.PI)], A0 = p(i + 0.03, R), A1 = p(i + 0.97, R), B0 = p(i + 0.03, r1), B1 = p(i + 0.97, r1); q4(D, [f1, ...A0], [f1, ...A1], [f1, ...B1], [f1, ...B0]); q4(D, [f0, ...B0], [f1, ...B0], [f1, ...B1], [f0, ...B1]); q4(D, [f0, ...A0], [f1, ...A0], [f1, ...B0], [f0, ...B0]); q4(D, [f0, ...A1], [f1, ...A1], [f1, ...B1], [f0, ...B1]); q4(D, [f0, ...A0], [f1, ...A0], [f1, ...A1], [f0, ...A1]); }
          const g = (o, v, z, a, r, q, k) => ball(D, U + e * (T + o), v, dz + z, a, r, q, k || 12); g(0.4, 0, 12.9, 0.5, 0.85, 0.95); g(0.85, 0, 12.75, 0.42, 0.45, 0.5); g(1.2, 0, 12.55, 0.25, 0.24, 0.2, 8);
          g(0.02, 0, 17.6, 0.42, 1.4, 1.85, 16); g(0.05, 0, 19.75, 0.4, 0.85, 0.55); g(0.05, 0, 20.5, 0.3, 0.3, 0.45, 8); for (const m of [-1, 1]) { g(0.02, m * 1.75, 17.1, 0.26, 0.42, 1.6); g(0.02, m * 1.1, 15.6, 0.24, 0.9, 0.35); }
          for (const m of [-1, 1]) { q4(D, [U + e * (T + 0.15), m * vc - 0.6, top - 1.5], [U + e * (T + 0.15), m * vc + 0.6, top - 1.5], [U + e * (T + 0.15), m * vc + 0.6, top + 0.5], [U + e * (T + 0.15), m * vc - 0.6, top + 0.5], [44, 41, 36]); bx(D, f0, U + e * (T + 0.4), m * vc - 0.95, m * vc + 0.95, top + 0.5, top + 0.75); }
          for (let v = -W; v < W + 0.1; v += 1.1) bx(D, Math.min(f0, U + e * (T + 1)), Math.max(f0, U + e * (T + 1)), v - 0.22, v + 0.22, dz + 23.3, dz + 24.3); for (let u = -T + 0.5; u < T; u += 1.15) bx(D, U + u - 0.22, U + u + 0.22, e > 0 ? W : -W - 1, e > 0 ? W + 1 : -W, dz + 23.3, dz + 24.3); }
      }
      /* catene: due per lato, una sull'altra, a maglie di 3,6 m con i perni; tiranti alternati ogni 1,8 m */
      const N = fine ? Math.round((LE[1] - LE[0]) / 3.6) : 56, asta = (u0, z0, u1, z1, v, tv, tl) => { const l = Math.hypot(u1 - u0, z1 - z0) || 1, ex = (-(z1 - z0) / l) * tv, ez = ((u1 - u0) / l) * tv; for (const m of [-tl, tl]) q4(M, [u0 - ex, v + m, z0 - ez], [u1 - ex, v + m, z1 - ez], [u1 + ex, v + m, z1 + ez], [u0 + ex, v + m, z0 + ez], fe); for (const m of [-1, 1]) q4(M, [u0 + m * ex, v - tl, z0 + m * ez], [u1 + m * ex, v - tl, z1 + m * ez], [u1 + m * ex, v + tl, z1 + m * ez], [u0 + m * ex, v + tl, z0 + m * ez], fe); };
      for (const m of [-1, 1]) for (let i = 0; i < N; i++) { const v = m * vc, u0 = LE[0] + ((LE[1] - LE[0]) * i) / N, u1 = LE[0] + ((LE[1] - LE[0]) * (i + 1)) / N, um = (u0 + u1) / 2, z0 = y(u0), z1 = y(u1);
        if (!fine) { asta(u0, z0 - 0.4, u1, z1 - 0.4, v, 0.7, 0.3); if (i % 2 === 0) bar(u0, arch(u0), u0 + 0.01, z0, v, 0.16, fe); continue; }
        for (const g of [0, 1]) { asta(u0, z0 - g * 0.85, u1, z1 - g * 0.85, v, 0.23, 0.2); for (const e of [-0.31, 0.31]) q4(D, [u0 - 0.33, v + e, z0 - g * 0.85 - 0.33], [u0 + 0.33, v + e, z0 - g * 0.85 - 0.33], [u0 + 0.33, v + e, z0 - g * 0.85 + 0.33], [u0 - 0.33, v + e, z0 - g * 0.85 + 0.33], fe); }
        for (const [u, z] of [[u0, z0], [um, y(um) - 0.85]]) { const g = arch(u); if (z - g < 0.6 || UP.some((U) => Math.abs(u - U) < T)) continue; q4(D, [u - 0.05, v, g], [u + 0.05, v, g], [u + 0.05, v, z], [u - 0.05, v, z], fe); q4(D, [u, v - 0.05, g], [u, v + 0.05, g], [u, v + 0.05, z], [u, v - 0.05, z], fe); }
        if (!UP.some((U) => Math.abs(um - U) < T + 1)) { rail(M, u0, v, arch(u0), u1, v, arch(u1), i * 3.6 % 540, [96, 102, 94]); }
        if (!UP.some((U) => Math.abs(u0 - U) < T)) luci.push([...at(u0, v + m * 0.25, z0 + 0.35)].map((q, k) => q + [b.x, b.y, 0][k])); }
      /* piedistalli e leoni accucciati, col muso verso chi arriva */
      LE.forEach((U, k) => { const dir = k ? 1 : -1, z = arch(U); for (const m of [-1, 1]) { const V = m * 4.75; bx(M, U - 3.3, U + 3.3, V - 1.05, V + 1.05, z - 1.5, z + 2.75); bx(X, U - 3.5, U + 3.5, V - 1.2, V + 1.2, z - 0.1, z + 0.5); bx(X, U - 3.55, U + 3.55, V - 1.25, V + 1.25, z + 2.75, z + 3.1);
        const o = (f, v, h, a, e, r, q) => ball(X, U + dir * f, V + v, z + 3.1 + h, a, e, r, fine ? q || 12 : 6); if (!fine) { o(-0.4, 0, 1, 1.9, 0.7, 0.9); o(1.5, 0, 1.9, 0.85, 0.75, 0.95); continue; }
        o(-0.45, 0, 1, 1.85, 0.64, 0.74, 14); o(0.95, 0, 1.2, 0.85, 0.68, 0.95); o(1.35, 0, 1.95, 0.72, 0.78, 0.92, 14); o(1.15, 0, 1.55, 0.8, 0.82, 0.85, 14); o(1.8, 0, 2.15, 0.52, 0.44, 0.5); o(2.24, 0, 1.96, 0.34, 0.27, 0.25, 10); o(2.05, 0, 1.78, 0.3, 0.22, 0.14, 8); o(-2.25, m * 0.45, 0.2, 0.75, 0.09, 0.1, 8); o(-2.85, m * 0.3, 0.22, 0.24, 0.17, 0.17, 8);
        for (const g of [-1, 1]) { o(-1.4, g * 0.5, 0.78, 0.82, 0.33, 0.74); o(-0.75, g * 0.74, 0.2, 0.62, 0.2, 0.2, 8); o(1.75, g * 0.44, 0.26, 1.05, 0.22, 0.25, 10); o(2.7, g * 0.44, 0.2, 0.3, 0.25, 0.2, 8); o(1.6, g * 0.42, 2.62, 0.13, 0.13, 0.16, 8); } } });
    } else if (b.t === "liberta") {
      const y = (u) => { const q = Math.abs(u); return q <= h ? dz + 5 + 18 * Math.pow(q / h, 2.3) : dz + 23 - 19 * Math.pow((q - h) / (L / 2 - h), 0.8); };
      for (const u of [-h, h]) { pier(u, dz - 1, 4.6, 2.5); for (const v of [-w + 0.5, w - 0.5]) { box(u - 1.3, u + 1.3, v - 1.1, v + 1.1, dz, dz + 25, main); box(u - 0.35, u + 0.35, v - 0.35, v + 0.35, dz + 25, dz + 29, [205, 170, 90]); } box(u - 1.2, u + 1.2, -w, w, dz + 15, dz + 21, main); }
      const N = 38; for (const v of [-w + 0.5, w - 0.5]) for (let i = 0; i < N; i++) { const u0 = -L / 2 + (L * i) / N, u1 = u0 + L / N; bar(u0, y(u0), u1, y(u1), v, 0.5, main); bar(u0, arch(u0) + 0.5, u0 + 0.01, y(u0), v, 0.24, main); bar(u0, i % 2 ? y(u0) : arch(u0) + 0.5, u1, i % 2 ? arch(u1) + 0.5 : y(u1), v, 0.24, main); }
    } else if (b.t === "elisabetta") {
      for (const u of [-h, h]) { pier(u, dz - 2, 4.4, 3); for (const v of [-w - 0.6, w + 0.6]) box(u - 1.9, u + 1.9, v - 1.4, v + 1.4, dz - 2, dz + 38, main); box(u - 1.5, u + 1.5, -w, w, dz + 33, dz + 37, main); }
      const y = (u) => { const q = Math.abs(u); return q <= h ? dz + b.rise + 3 + 34 * Math.pow(q / h, 2) : dz + 37.5 - 36 * ((q - h) / (L / 2 + 26 - h)); };
      for (const v of [-w - 0.4, w + 0.4]) for (let i = 0; i < 48; i++) { const T = L / 2 + 26, u0 = -T + (2 * T * i) / 48, u1 = u0 + (2 * T) / 48; bar(u0, y(u0), u1, y(u1), v, 0.5, main); if (Math.abs(u0) < h) bar(u0, arch(u0), u0 + 0.01, y(u0), v, 0.12, main); }
    } else {
      const N = b.arches || 3, sp = L / N; for (let k = 0; k <= N; k++) { const u = -L / 2 + sp * k; if (k && k < N) { pier(u, dz - 2.5, 3.4, 2.5); } if (k < N) for (let i = 0; i < 12; i++) { const t0 = i / 12, t1 = (i + 1) / 12, f = (t) => dz - 2 - 7.5 * Math.pow(2 * t - 1, 2); for (const v of [-w + 0.4, w - 0.4]) M.face([at(u + sp * t0, v, f(t0)), at(u + sp * t1, v, f(t1)), at(u + sp * t1, v, arch(u + sp * t1)), at(u + sp * t0, v, arch(u + sp * t0))], K, main, sd, dz, 40, false); } }
    }
    return { m: M.out(), d: D ? D.out() : null, l: luci, x: b.x, y: b.y };
  }


  /* =====================================================================================
     LA CITTÀ VISTA DALLA STRADA
     Da una tessera ricava, divise in 8x8 celle, facciate con cornicioni, balconi e camini,
     e poi carreggiate, binari, lampioni, alberi, auto in sosta, luminarie, insegne e targhe vere.
     ===================================================================================== */
  function Fine(x, y, z) { this.x = x; this.y = y; this.z = z; this.n = 0; this.cap = 2048; this.i16 = new Int16Array(this.cap * 12); this.u8 = new Uint8Array(this.i16.buffer); this.i8 = new Int8Array(this.i16.buffer); this.ix = []; this.ir = []; }
  Fine.prototype.vert = function (x, y, z, u, nx, ny, nz, kind, c, seed, hb, H, L, w) {
    if (this.n === this.cap) { this.cap *= 2; const a = new Int16Array(this.cap * 12); a.set(this.i16); this.i16 = a; this.u8 = new Uint8Array(a.buffer); this.i8 = new Int8Array(a.buffer); }
    const k = this.n * 12, b = k * 2, a = this.i16;
    a[k] = Math.round((x - this.x) * 100); a[k + 1] = Math.round((y - this.y) * 100); a[k + 2] = Math.round((z - this.z) * 100); a[k + 3] = Math.round(u * 100);
    this.i8[b + 8] = nx * 127; this.i8[b + 9] = ny * 127; this.i8[b + 10] = nz * 127; this.u8[b + 11] = kind;
    this.u8[b + 12] = c[0]; this.u8[b + 13] = c[1]; this.u8[b + 14] = c[2]; this.u8[b + 15] = seed;
    a[k + 8] = Math.round(hb * 100); a[k + 9] = Math.round(H * 100); a[k + 10] = Math.round((L || 0) * 100); a[k + 11] = w || 0;
    return this.n++;
  };
  Fine.prototype.quad = Mesh.prototype.quad;
  Fine.prototype.out = function () { return { v: this.i16.slice(0, this.n * 12), i: this.n < 65536 ? new Uint16Array(this.ix.concat(this.ir)) : new Uint32Array(this.ix.concat(this.ir)), n: this.ix.length, r: this.ir.length, x: this.x, y: this.y, z: this.z }; };
  Fine.prototype.poly = function (pts, kind, c, seed, g, H, flip) {
    const [a, b, d] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1, f = flip ? -1 : 1;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx - ux * ((vx * ux + vy * uy + vz * uz) / (w * w || 1)), vy - uy * ((vx * ux + vy * uy + vz * uz) / (w * w || 1)), vz - uz * ((vx * ux + vy * uy + vz * uz) / (w * w || 1)));
    const uv = [[0, 0], [w, 0], [w, h], [0, h]], id = pts.map((p, i) => this.vert(p[0], p[1], p[2], uv[i][0], (nx / l) * f, (ny / l) * f, (nz / l) * f, kind, c, seed, p[2] - g, H, w, Math.round(uv[i][1] * 100)));
    const ix = kind === 7 ? this.ir : this.ix; ix.push(id[0], id[1], id[2]); if (id.length > 3) ix.push(id[0], id[2], id[3]);
  };
  /* scatola orientata: centro, direzione, mezze misure */
  Fine.prototype.box = function (x, y, z0, z1, dx, dy, a, b, kind, c, seed, g, H, noBottom) {
    const P = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [x + dx * u - dy * v, y + dy * u + dx * v]);
    for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4]; this.poly([[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]], kind, c, seed, g, H); }
    this.poly(P.map((p) => [p[0], p[1], z1]), kind, c, seed, g, H); if (!noBottom) this.poly([...P].reverse().map((p) => [p[0], p[1], z0]), kind, c, seed, g, H);
  };

  const WID = { motorway: 13, trunk: 12, primary: 11.5, secondary: 10, tertiary: 8, minor: 6.2, busway: 6.5, service: 3.4 };
  const LEV = { motorway: 6, trunk: 6, primary: 5, secondary: 4, tertiary: 3, minor: 2, busway: 3, service: 1 };
  /* toglie i vertici che stanno già sulla linea: le facciate restano intere e le finestre in fila */
  function slim(r, tol, fermi) {
    let o = r.slice(), n = o.length / 2, go = true; const tieni = (x, y) => { for (const f of fermi) if ((Math.abs(x - f[5]) < 0.7 && Math.abs(y - f[6]) < 0.7) || (Math.abs(x - f[7]) < 0.7 && Math.abs(y - f[8]) < 0.7)) return true; return false; };
    while (go && n > 4) { go = false; for (let i = 0; i < n && n > 4; i++) { const a = ((i + n - 1) % n) * 2, b = i * 2, c = ((i + 1) % n) * 2, dx = o[c] - o[a], dy = o[c + 1] - o[a + 1], l = Math.hypot(dx, dy); if ((l < 0.3 || Math.abs((o[b] - o[a]) * dy - (o[b + 1] - o[a + 1]) * dx) / l < tol) && !(fermi && fermi.length && tieni(o[b], o[b + 1]))) { o.splice(b, 2); n--; go = true; i--; } } }
    return o;
  }

  const STREETS = new Map();
  async function street(q) {
    const res = await fetch(C.url.replace("{z}", 14).replace("{x}", q.x).replace("{y}", q.y)); if (!res.ok) throw new Error("tessera " + res.status);
    const b = new Uint8Array(await res.arrayBuffer()), p = new P(b), L = {};
    while (p.p < p.e) { const t = p.v(); if (t === 26) { const n = p.v(), l = layer(b, p.p, p.p + n); L[l.name] = l; p.p += n; } else p.skip(t & 7); }
    const X0 = (q.x / T14 - C.mx0) / C.s, Y0 = (C.my0 - q.y / T14) / C.s, SZ = 1 / (T14 * C.s), NC = 14, CS = SZ / NC, hide = new Set(C.hide), plan = new Map();
    const feats = (name, f) => { const l = L[name]; if (l) for (const s of l.feats) { const o = feature(b, l, s); f(o, 1 / (T14 * l.ext * C.s), l.ext); } };
    const G = Math.ceil(SZ) + 2, occ = new Uint8Array(G * G);                 /* 1 = dentro un edificio, 2 = acqua, 4 = verde */
    const at = (x, y) => { const i = Math.floor(x), j = Math.floor(-y); return i < 0 || j < 0 || i >= G || j >= G ? 0 : occ[j * G + i]; };
    function fill(rings, bit) {
      let y0 = 1e9, y1 = -1e9; for (const r of rings) for (let i = 1; i < r.length; i += 2) { y0 = Math.min(y0, -r[i]); y1 = Math.max(y1, -r[i]); }
      for (let j = Math.max(0, Math.floor(y0)); j <= Math.min(G - 1, Math.ceil(y1)); j++) { const yy = -(j + 0.5), xs = []; for (const r of rings) for (let i = 0, n = r.length, k = n - 2; i < n; k = i, i += 2) { const a = r[k + 1], c = r[i + 1]; if (a > yy !== c > yy) xs.push(r[k] + ((yy - a) / (c - a)) * (r[i] - r[k])); } xs.sort((a, c) => a - c); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.round(xs[i])); x < Math.min(G, Math.round(xs[i + 1])); x++) occ[j * G + x] |= bit; }
    }
    /* poligoni in metri, relativi all'angolo della tessera (x a est, y a nord: quindi y <= 0) */
    const polys = (f, k, E, min) => { const out = []; for (const ring of f.rings) { const a = area(ring); if (Math.abs(a) * k * k < min) continue; if (a > 0) out.push([ring]); else if (out.length) out[out.length - 1].push(ring); } return out.map((po) => po.map((r) => clip(r, E)).filter(Boolean).map((r) => { const o = []; for (let j = 0; j < r.length; j += 2) o.push(r[j] * k, -r[j + 1] * k); return o; })).filter((po) => po.length); };

    /* --- edifici: prima l'ingombro, poi le facciate --- */
    const B = [], boat = afloat(b, L.water);
    feats("building", (f, k, E) => {
      if (f.type !== 3 || f.t.hide_3d || (!CASE.n && hide.has(Math.floor(f.id / 10))) || boat(f.rings[0], E)) return; const m = f.t.render_min_height || 0; let h = Math.max(2.5, f.t.render_height || 5); if (h <= m) return; const vague = h === 5 && !m;
      for (const po of polys(f, k, E, 1.2)) { const cs = casa(po, X0, Y0); if ((cs && cs[2] === 7) || tolta(q.via, po[0], X0, Y0)) continue; if (m < 2.5) fill(po, 1); B.push({ po, m, h, vague, f, cs: m < 2.5 ? cs : null }); }
    });
    for (const r of q.lm || []) { const o = []; for (let i = 0; i < r.length; i += 2) o.push(r[i] - X0, r[i + 1] - Y0); fill([o], 1); }
    const water = [], gelo = [], green = [], plaza = []; /* gelo: laghetti che d'inverno si svuotano o gelano */
    feats("water", (f, k, E) => { if (f.type === 3 && f.t.brunnel !== "tunnel") for (const po of polys(f, k, E, 20)) { fill(po, 2); (f.t.intermittent ? gelo : water).push(po); } });
    const soft = (f, k, E) => { for (const po of polys(f, k, E, 30)) { fill(po, 4); green.push(po); } };
    feats("landcover", (f, k, E) => { if (f.type === 3 && (f.t.class === "grass" || f.t.class === "wood")) soft(f, k, E); });
    feats("landuse", (f, k, E) => { if (f.type === 3 && /cemetery|pitch|playground|zoo/.test(f.t.class)) soft(f, k, E); });

    /* --- strade --- */
    const inside = (x, y) => x >= 0 && x < SZ && y <= 0 && y > -SZ;
    const roads = [], rails = [], names = [], net = q.net || null, NB = net && net.box, inNet = (x, y) => X0 + x > NB[0] && X0 + x < NB[2] && Y0 + y > NB[1] && Y0 + y < NB[3];
    /* con le strade vere, dalla mappa servono solo i pezzi fuori dal riquadro coperto */
    const outer = (o, fn) => { if (!net) return fn(o); let r = []; for (let i = 0; i < o.length; i += 2) { const a = inNet(o[i], o[i + 1]), b = i + 2 < o.length ? inNet(o[i + 2], o[i + 3]) : a; if (!a || !b) { if (!r.length) r.push(o[i], o[i + 1]); if (i + 2 < o.length) r.push(o[i + 2], o[i + 3]); } else { if (r.length >= 4) fn(r); r = []; } } if (r.length >= 4) fn(r); };
    const lines = (f, k, E, fn) => { for (const r of f.rings) { const o = []; for (let j = 0; j < r.length; j += 2) { const x = r[j] * k, y = -r[j + 1] * k; if (j && Math.hypot(x - o[o.length - 2], y - o[o.length - 1]) < 0.4) continue; o.push(x, y); } if (o.length >= 4) fn(o); } };
    const free = (x, y, nx, ny, max) => { let d = 0; while (d < max && !(at(x + nx * d, y + ny * d) & 1)) d += 0.5; return d; };
    feats("transportation", (f, k, E) => {
      const t = f.t, c = t.class, sub = t.subclass; if (t.brunnel === "tunnel" || t.indoor || (t.layer || 0) < 0) return;
      if (f.type === 3) { if (sub === "pedestrian" || c === "path") for (const po of polys(f, k, E, 20)) plaza.push(po); return; }
      if (f.type !== 2) return; if (c === "transit" || c === "rail") { if (sub === "tram" || sub === "narrow_gauge" || sub === "funicular" || sub === "light_rail") lines(f, k, E, (o) => (sub === "tram" ? outer(o, (r) => rails.push(r)) : rails.push(o))); return; }
      const ped = c === "path" && sub === "pedestrian", foot = c === "path" && !ped; let w = ped ? 6.5 : foot ? (sub === "steps" ? 2.6 : 1.9) : WID[c]; if (!w) return; if (t.oneway === 1 && w > 8) w *= 0.68;
      lines(f, k, E, (o0) => outer(o0, (o) => roads.push({ p: o, hw: w / 2, lv: ped ? 0 : foot ? -1 : LEV[c], one: t.oneway === 1, br: t.brunnel === "bridge", st: sub === "steps", cob: 0, L: 0, l: 9, r: 9 })));
    });
    if (net) { const rel = (p) => { const o = new Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = p[i] - X0; o[i + 1] = p[i + 1] - Y0; } return o; }; for (const r of net.roads) roads.push({ ...r, p: rel(r.p), L: 0, l: 9, r: 9 }); for (const r of net.rails) rails.push(rel(r)); }
    feats("transportation_name", (f, k, E) => { const n = f.t.name; if (n && f.type === 2 && f.t.class !== "transit" && f.t.class !== "rail" && !f.t.indoor) lines(f, k, E, (o) => names.push({ n, p: o })); });
    for (const r of roads) {
      if (r.k != null) { /* larghezza vera, stretta solo se le case sono più vicine */
        const A = [], D = []; let L0 = 0; for (let i = 2; i < r.p.length; i += 2) { const dx = r.p[i] - r.p[i - 2], dy = r.p[i + 1] - r.p[i - 1], l = Math.hypot(dx, dy); L0 += l; if (l < 0.5) continue; const n = Math.max(1, Math.round(l / 5)); for (let j = 0; j < n; j++) { const x = r.p[i - 2] + (dx * (j + 0.5)) / n, y = r.p[i - 1] + (dy * (j + 0.5)) / n; if (!inside(x, y)) continue; A.push(free(x, y, -dy / l, dx / l, 24)); D.push(free(x, y, dy / l, -dx / l, 24)); } }
        r.L = L0; if (!A.length) continue; const q15 = (v) => v.sort((x, y) => x - y)[Math.floor(v.length * 0.2)]; r.l = q15(A); r.r = q15(D); const room = Math.min(r.l, r.r); if (room > 1.2 && r.hw > room - 1.1) r.hw = Math.max(1.5, room - 1.1); continue; }
      let L0 = 0, a = 99, c = 99, k = 0; for (let i = 2; i < r.p.length; i += 2) { const dx = r.p[i] - r.p[i - 2], dy = r.p[i + 1] - r.p[i - 1], l = Math.hypot(dx, dy); L0 += l; if (l > 3) { const x = r.p[i - 2] + dx / 2, y = r.p[i - 1] + dy / 2; a = Math.min(a, free(x, y, -dy / l, dx / l, 24)); c = Math.min(c, free(x, y, dy / l, -dx / l, 24)); k++; } }
      r.L = L0; if (!k) continue; r.l = a; r.r = c; const room = Math.min(a, c); if (r.lv >= 1 && room > 1.5 && r.hw > room - 1.3) r.hw = Math.max(1.6, room - 1.3); if (r.lv === 0) r.hw = Math.max(2, Math.min(9, room + 0.5));
      r.cob = r.lv === 2 && hash(Math.round(r.p[0]) * 3 + Math.round(r.p[1])) < 0.42 ? 1 : 0;
    }
    /* incroci: dove finiscono almeno tre strade; servono per strisce pedonali e per non mettere auto in curva */
    const node = new Map(), key = (x, y) => Math.round(x) + "," + Math.round(y); roads.forEach((r) => { if (r.lv < 1) return; for (const e of [0, r.p.length - 2]) { const k = key(r.p[e], r.p[e + 1]); node.set(k, (node.get(k) || 0) + 1); } });
    const zebra = []; for (const r of roads) if (r.k == null && r.lv >= 3 && r.L > 26) for (const e of [0, 1]) { const n = r.p.length, i = e ? n - 2 : 0, j = e ? n - 4 : 2; if ((node.get(key(r.p[i], r.p[i + 1])) || 0) < 3) continue; const dx = r.p[j] - r.p[i], dy = r.p[j + 1] - r.p[i + 1], l = Math.hypot(dx, dy); if (l < 12) continue; zebra.push(r.p[i] + (dx / l) * 9, r.p[i + 1] + (dy / l) * 9, dx / l, dy / l, r.hw); }

    const front = [], edge = [];                                                                      /* facciate su strada, bordi degli edifici */
    const TRIM = [[238, 230, 212], [226, 218, 200], [244, 238, 224], [212, 204, 188]];
    function facade(M, ax, ay, bx, by, z0, z1, g, H, col, seed, wn, big, street_, open, sty, neg, fo) {
      const nuovo = sty === 1 || sty === 6, pal = sty === 3, bw = pal ? 3.4 : nuovo ? 3.2 : 2.9, g0 = pal ? 5.4 : nuovo ? 3.6 : 4.6, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, n = Math.max(1, Math.round(l / bw)), w = n * bw, X = X0, Y = Y0, fl = (street_ ? 1 : 0) | (open ? 2 : 0) | (big ? 4 : 0) | (neg ? 8 : 0), id = (sty << 12) | ((wn & 255) << 4) | fl;
      const v = (x, y, z, u) => M.vert(X + x, Y + y, z, u, nx, ny, 0, 0, col, seed, z - g, H, w, id); M.quad(v(ax, ay, z0, 0), v(bx, by, z0, w), v(bx, by, z1, w), v(ax, ay, z1, 0));
      if (!open || l < 2.2 || H < (sty === 2 ? 4.5 : 8.5)) return; const tx = dx / l, ty = dy / l, tr = TRIM[seed & 3];
      /* cornicione e marcapiano: un profilo che scorre lungo la facciata */
      const sweep = (z, prof, over) => { for (let i = 1; i < prof.length; i++) { const [o0, h0] = prof[i - 1], [o1, h1] = prof[i], e0 = over ? o0 : 0, e1 = over ? o1 : 0; M.poly([[X + ax - tx * e0 + nx * o0, Y + ay - ty * e0 + ny * o0, z + h0], [X + bx + tx * e0 + nx * o0, Y + by + ty * e0 + ny * o0, z + h0], [X + bx + tx * e1 + nx * o1, Y + by + ty * e1 + ny * o1, z + h1], [X + ax - tx * e1 + nx * o1, Y + ay - ty * e1 + ny * o1, z + h1]], 6, tr, seed, g, H); } };
      if (nuovo) { sweep(z1, [[0.02, -0.16], [0.12, -0.14], [0.14, 0.06], [0, 0.1]], true); if (!street_ || n < 3 || sty === 6 || hash(seed * 2.3) < 0.45) return; }
      else if (pal) { sweep(z1, [[0.02, -1.2], [0.2, -1.05], [0.2, -0.8], [0.5, -0.62], [0.56, -0.34], [0.95, -0.16], [1, 0.05], [0.3, 0.2], [0.3, 1.02], [0.38, 1.06], [0.38, 1.2], [0, 1.22]], true); if (!fo) sweep(g + 5.4, [[0.02, -0.3], [0.24, -0.16], [0.3, 0.14], [0, 0.3]], false); }
      else if (big) { sweep(z1, [[0.02, -0.95], [0.14, -0.86], [0.14, -0.62], [0.36, -0.5], [0.4, -0.28], [0.66, -0.16], [0.7, 0.02], [0, 0.16]], true); if (street_ && !fo && (seed & 7) < 6) sweep(g + 4.6, [[0.02, -0.16], [0.16, -0.08], [0.18, 0.12], [0, 0.26]], false); }
      else sweep(z1, [[0.02, -0.4], [0.2, -0.3], [0.32, -0.06], [0.34, 0.04], [0, 0.1]], true);
      if (!street_ || !big || n < 3 || fo) return;
      /* balconi, uno per piano al centro; in qualche casa un bovindo chiuso */
      const nf = Math.max(1, Math.floor(pal ? (H - 6.3) / 4.9 + 0.3 : nuovo ? (H - 4.3) / 3.05 + 0.5 : (H - 5.5) / 4.05 + 0.5)), fh = (H - g0 - (nuovo ? 0.7 : 0.9)) / nf, pick = hash(seed * 1.7 + wn * 3.1), mid = Math.floor(n / 2);
      const spot = (i) => { const t = ((i + 0.5) * bw) / w; return [ax + dx * t, ay + dy * t]; };
      const balcony = (i, k, half) => { const [cx, cy] = spot(i), z = g + g0 + fh * k + 0.12, d = 1.05, bxx = X + cx + nx * (d / 2), byy = Y + cy + ny * (d / 2); M.box(bxx, byy, z - 0.2, z, tx, ty, half, d / 2, 6, tr, seed, g, H); for (const s of [-1, 1]) M.box(X + cx + tx * s * (half - 0.3) + nx * 0.35, Y + cy + ty * s * (half - 0.3) + ny * 0.35, z - 0.62, z - 0.2, tx, ty, 0.1, 0.33, 6, tr, seed, g, H, true);
        const r = [[-half, 0], [-half, d - 0.05], [half, d - 0.05], [half, 0]]; for (let e = 0; e < 3; e++) { const a = r[e], c = r[e + 1], A = [X + cx + tx * a[0] + nx * a[1], Y + cy + ty * a[0] + ny * a[1]], D = [X + cx + tx * c[0] + nx * c[1], Y + cy + ty * c[0] + ny * c[1]]; M.poly([[...A, z], [...D, z], [...D, z + 1.02], [...A, z + 1.02]], 7, [30, 32, 33], seed, g, H); } };
      if (nuovo) { for (let i = 1; i < n - 1; i += 2) for (let k = 0; k < nf; k++) balcony(i, k, 1.4); return; }
      if (pick < 0.16 && nf >= 3 && !pal) { const [cx, cy] = spot(mid), d = 1.15, hw = 1.45, zA = g + 4.6 + 0.1, zB = g + 4.6 + fh * (nf - 1), P4 = [[-hw, 0], [-hw, d], [hw, d], [hw, 0]].map(([u, v2]) => [cx + tx * u + nx * v2, cy + ty * u + ny * v2]); for (let e = 0; e < 3; e++) { const a = P4[e + 1], c = P4[e], ex = c[0] - a[0], ey = c[1] - a[1], el = Math.hypot(ex, ey), mx = -ey / el, my = ex / el, ww = e === 1 ? 2.9 : 0.8, q4 = (x, y, z, u) => M.vert(X + x, Y + y, z, u, mx, my, 0, 0, tr, seed, z - g, H, ww, ((wn + e + 9) & 255) << 4 | 2); M.quad(q4(a[0], a[1], zA, 0), q4(c[0], c[1], zA, ww), q4(c[0], c[1], zB, ww), q4(a[0], a[1], zB, 0)); } M.poly(P4.map((o) => [X + o[0], Y + o[1], zB]), 6, tr, seed, g, H); M.poly([...P4].reverse().map((o) => [X + o[0], Y + o[1], zA]), 6, tr, seed, g, H); }
      else if (pick < 0.62) { for (let k = 0; k < Math.min(nf, pick < 0.36 ? 3 : 1); k++) balcony(mid, k, n % 2 && n >= 7 && !k ? 3.9 : 1.3); if (n >= 9 && pick < 0.42) { balcony(1, 1, 1.3); balcony(n - 2, 1, 1.3); } }
      else if (pick > 0.86) for (let i = 1; i < n - 1; i += 2) for (let k = 0; k < nf - 1; k++) balcony(i, k, 1.25);
    }
    /* pareti che hanno la fotografia vera: la casa ne prende la tinta, e niente balconi inventati davanti */
    const FAC = (C.fac || []).filter((f) => f[0] > X0 - 2 && f[0] < X0 + SZ + 2 && f[1] < Y0 + 2 && f[1] > Y0 - SZ - 2).map((f) => [f[0] - X0, f[1] - Y0, f[2], f[3], f[4], f[5] - X0, f[6] - Y0, f[7] - X0, f[8] - Y0]);
    const vera = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 2) return null; for (const f of FAC) { const u = ((f[0] - ax) * dx + (f[1] - ay) * dy) / l, v = Math.abs((f[1] - ay) * dx - (f[0] - ax) * dy) / l; if (v < 0.8 && u > 0 && u < l) return f; } return null; };
    /* primo giro: di ogni casa si decide tutto, ma le facciate si costruiscono solo quando ci passate vicino */
    for (const { po, m, vague, f, h: h0, cs } of B) {
      const rs = po.map((r) => slim(r, 0.32, FAC)).filter((r) => r.length >= 6); if (!rs.length) continue; let h = h0, lo = 1e9, sum = 0, cnt = 0; const r0 = rs[0]; for (let j = 0; j < r0.length; j += Math.max(2, (r0.length >> 4) * 2)) { const e = elev(X0 + r0[j], Y0 + r0[j + 1]); lo = Math.min(lo, e); sum += e; cnt++; }
      const orig = po[0], g = sum / cnt, kk = Math.floor(f.id / 10) % 99991 + orig.length, seed = Math.floor(hash(kk) * 255), A = Math.abs(area(r0));
      let sty = cs ? cs[2] : A < 45 ? 5 : 0; if (cs) h = cs[0] + (A > 70 && A < 9000 ? cs[1] : 0); else if (vague) { const px = X0 + r0[0], py = Y0 + r0[1], city = px > -950 && Math.hypot(px - 500, py) < 4300; h = A < 45 ? 3.4 : city ? (A < 130 ? 9 + hash(kk + 5) * 5 : 16.5 + hash(kk + 5) * 6) : A < 420 ? 6.5 + hash(kk + 5) * 3 : 10 + hash(kk + 5) * 4; }
      const v = 0.94 + hash(kk + 3) * 0.1, PAL = sty === 1 ? NUOVO : sty === 3 ? PIETRA : WALL, col = rgb(f.t.colour, PAL[Math.floor(hash(kk + 1) * PAL.length)]).map((c) => Math.min(255, c * v)), roof = ROOF[Math.floor(hash(kk + 2) * ROOF.length)]; let tinta = null;
      const pitched = h - m > 8 && A > 70 && A < 9000, rh = cs ? h - cs[0] : pitched ? Math.min(3.4, (h - m) * 0.16) : 0, H = h - rh, W = []; let wn = 0; if (!cs && A >= 45 && H < 8.5) sty = 2;
      for (const o of rs) for (let i = 0, n = o.length, j = n - 2; i < n; j = i, i += 2) {
        const ax = o[j], ay = o[j + 1], bx = o[i], by = o[i + 1], l = Math.hypot(bx - ax, by - ay); if (l < 0.25) continue; if ((ax < 0.05 && bx < 0.05) || (ax > SZ - 0.05 && bx > SZ - 0.05) || (ay > -0.05 && by > -0.05) || (ay < -SZ + 0.05 && by < -SZ + 0.05)) continue;
        const nx = -(by - ay) / l, ny = (bx - ax) / l, mx = (ax + bx) / 2, my = (ay + by) / 2, open = m > 2.5 || !(at(mx + nx * 1.6, my + ny * 1.6) & 1); let st = false;
        if (open && m < 2.5) { edge.push(ax, ay, bx, by); st = free(mx + nx * 1.6, my + ny * 1.6, nx, ny, 40) > 5.5; if (st) front.push({ ax, ay, bx, by, nx, ny, l, g, H, sty, A, W, n: W.length }); }
        const fo = FAC.length && open ? vera(ax, ay, bx, by) : null; if (fo) tinta = fo; W.push([ax, ay, bx, by, wn++, st, open, fo ? 1 : 0, 0, !!fo]);
      }
      if (tinta) col.splice(0, 3, tinta[2], tinta[3], tinta[4]);
      const ci = Math.max(0, Math.min(NC - 1, Math.floor(r0[0] / CS))), cj = Math.max(0, Math.min(NC - 1, Math.floor(-r0[1] / CS))), k = cj * NC + ci; (plan.get(k) || plan.set(k, []).get(k)).push({ rs, m, h, g, lo, seed, A, col, roof, rh, H, kk, W, sty });
    }
    /* due edifici disegnati uno sull'altro (casa e sua parte, contorni doppi): la parete del più basso arretra di quattro centimetri, così non sfarfallano */
    const twin = { n: 0 }; {
      const L = [], cell = new Map(); for (const a of plan.values()) for (const b of a) for (const w of b.W) { const dx = w[2] - w[0], dy = w[3] - w[1], l = Math.hypot(dx, dy); L.push({ w, b, l, ux: dx / l, uy: dy / l, top: b.g + b.h, k: 0 }); } L.sort((a, b) => b.top - a.top || a.b.kk - b.b.kk || a.b.A - b.b.A);
      for (const a of L) {
        const near = new Set(); for (let t = 0; ; t += 5) { const u = Math.min(t, a.l), x = a.w[0] + a.ux * u, y = a.w[1] + a.uy * u; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = cell.get((Math.floor(x / 8) + i) * 4096 + Math.floor(y / 8) + j); if (c) for (const o of c) near.add(o); } if (u >= a.l) break; }
        for (const o of near) { if (o.b === a.b || o.ux * a.ux + o.uy * a.uy < 0.9994) continue; const p = (x, y) => (x - o.w[0]) * -o.uy + (y - o.w[1]) * o.ux, q = (x, y) => (x - o.w[0]) * o.ux + (y - o.w[1]) * o.uy; if (Math.abs(p((a.w[0] + a.w[2]) / 2, (a.w[1] + a.w[3]) / 2)) > 0.06) continue; const s0 = q(a.w[0], a.w[1]), s1 = q(a.w[2], a.w[3]); if (Math.min(s1, o.l) - Math.max(s0, 0) > 0.25) a.k = Math.max(a.k, o.k + 1); }
        if (a.k) twin.n++; for (let t = 0; ; t += 5) { const u = Math.min(t, a.l), c = Math.floor((a.w[0] + a.ux * u) / 8) * 4096 + Math.floor((a.w[1] + a.uy * u) / 8), v = cell.get(c); if (v) { if (v[v.length - 1] !== a) v.push(a); } else cell.set(c, [a]); if (u >= a.l) break; }
      }
      for (const a of L) if (a.k) { const d = 0.045 * Math.min(4, a.k); a.w[0] += a.uy * d; a.w[2] += a.uy * d; a.w[1] -= a.ux * d; a.w[3] -= a.ux * d; }
    }
    function build(k) {
      const cx = X0 + ((k % NC) + 0.5) * CS, cy = Y0 - (Math.floor(k / NC) + 0.5) * CS, M = new Fine(cx, cy, elev(cx, cy)), smoke = [];
      for (const { rs, m, h, g, lo, seed, A, col, roof, rh, H, kk, W, sty } of plan.get(k) || []) {
        const top = g + h, z1 = top - rh, big = H > (sty === 0 ? 9.2 : sty === 1 || sty === 6 ? 6.5 : 11.5), r0 = rs[0];
        for (const [ax, ay, bx, by, wn, st, open, neg, nog, fo] of W) facade(M, ax, ay, bx, by, m > 1 ? g + m : lo - 2.5, z1, g, H, col, seed, wn, big, st && A > 24, open && A > 24 && !nog, sty, neg, fo);
        const flat = (rings, z, kind, c) => { const fl = [], ho = []; rings.forEach((r, i) => { if (i) ho.push(fl.length / 2); for (const x of r) fl.push(x); }); const t = earcut(fl, ho), base = M.n; for (let i = 0; i < fl.length; i += 2) M.vert(X0 + fl[i], Y0 + fl[i + 1], z, 0, 0, 0, 1, kind, c, seed, z - g, h, 0, 0); for (const i of t) M.ix.push(base + i); };
        if (!rh) { flat(rs, top, 1, h < 9 ? [150, 146, 138] : roof); continue; }
        const d = Math.min(3.6, Math.sqrt(A) * 0.16), ins = rs.map((o) => inset(o, d));
        if (!(Math.abs(area(ins[0])) > A * 0.3 && area(ins[0]) * area(r0) > 0)) { flat(rs, z1, 1, roof); continue; }
        rs.forEach((o, i) => { const s = ins[i]; for (let a = 0, n = o.length, c = n - 2; a < n; c = a, a += 2) { if (Math.hypot(o[a] - o[c], o[a + 1] - o[c + 1]) < 0.2) continue; M.poly([[X0 + o[c], Y0 + o[c + 1], z1], [X0 + o[a], Y0 + o[a + 1], z1], [X0 + s[a], Y0 + s[a + 1], top], [X0 + s[c], Y0 + s[c + 1], top]], 1, roof, seed, g, h); } }); flat(ins, top, 1, roof.map((c) => c * 0.93));
        if (A > 110) { const s = ins[0], n = Math.min(6, 2 + Math.floor(A / 220)); for (let e = 0; e < n; e++) { const i = Math.floor(hash(kk + e * 7.7) * (s.length / 2)) * 2, j = (i + 2) % s.length, t = hash(kk + e * 3.3), x = s[i] + (s[j] - s[i]) * t, y = s[i + 1] + (s[j + 1] - s[i + 1]) * t, hh = 1.1 + hash(kk + e) * 1.1; M.box(X0 + x, Y0 + y, top - 0.4, top + hh, 1, 0, 0.32, 0.55, 8, [150, 96, 78], seed, g, h, true); if (e < 2 && hash(kk + e * 1.9) < 0.3) smoke.push(X0 + x, Y0 + y, top + hh); } }
      }
      return { ...M.out(), smoke };
    }
    STREETS.set(q.x + "/" + q.y, build); while (STREETS.size > 6) STREETS.delete(STREETS.keys().next().value);

    /* --- cose lungo le strade --- */
    const lamps = [], trees = [], parked = [], strings = [], signs = [];
    const walk = (r, step, off, fn) => { let left = off; for (let i = 2, s = 0; i < r.p.length; i += 2) { const dx = r.p[i] - r.p[i - 2], dy = r.p[i + 1] - r.p[i - 1], l = Math.hypot(dx, dy); if (l < 0.2) continue; while (left <= l) { fn(r.p[i - 2] + (dx * left) / l, r.p[i - 1] + (dy * left) / l, dx / l, dy / l, s + left); left += step; } left -= l; s += l; } };
    for (const r of roads) {
      if (r.lv < 0) { if (r.L > 24) walk(r, 30, 10, (x, y, dx, dy) => { if (inside(x, y) && !(at(x - dy * 2, y + dx * 2) & 3)) lamps.push(X0 + x - dy * 1.9, Y0 + y + dx * 1.9, 3.6, 0, dx, dy, 0, 0); }); continue; }
      let k = 0; const wide = r.l > r.hw + 3.4 && r.r > r.hw + 3.4;
      walk(r, r.lv >= 4 ? 27 : r.lv ? 25 : 17, 8, (x, y, dx, dy, s) => {
        if (!inside(x, y)) return; const L1 = free(x, y, -dy, dx, 30), R1 = free(x, y, dy, -dx, 30); if (at(x, y) & 1) return; k++;
        /* in centro molte strade hanno la lampada appesa a un cavo tra le due case */
        if (r.lv >= 1 && r.lv <= 3 && L1 < 13 && R1 < 13 && L1 > 2 && R1 > 2 && !r.br) lamps.push(X0 + x, Y0 + y, 6.6, 2, -dy * L1, dx * L1, dy * R1, -dx * R1);
        else { const s1 = k % 2 ? 1 : -1, d = Math.min(r.hw + 0.55, (s1 > 0 ? L1 : R1) - 0.6), px = x - dy * d * s1, py = y + dx * d * s1; if (d > 1 && !(at(px, py) & 1)) lamps.push(X0 + px, Y0 + py, r.lv >= 3 ? 7.4 : 4.1, r.lv >= 3 ? 1 : 0, dy * s1, -dx * s1, 0, 0); }
        /* luminarie natalizie tra le facciate, nelle strade strette e pedonali */
        if ((r.lv === 0 || (r.lv <= 2 && hash(Math.round(r.p[0] + r.p[1])) < 0.3)) && L1 < 11 && R1 < 11 && L1 > 2.2 && R1 > 2.2 && k % (r.lv ? 2 : 1) === 0) strings.push(X0 + x - dy * L1, Y0 + y + dx * L1, X0 + x + dy * R1, Y0 + y - dx * R1, 6.9 + hash(x) * 0.9, hash(Math.round(r.p[0])));
        if (r.k == null && wide && r.lv >= 3 && !r.br && k % 2 === 0) for (const s1 of [-1, 1]) { const d = r.hw + 1.5, t = 9, px = x - dy * d * s1 + dx * t, py = y + dx * d * s1 + dy * t; if (!(at(px, py) & 3) && free(px, py, -dy * s1, dx * s1, 5) > 2.6) trees.push(X0 + px, Y0 + py, hash(px * 3 + py)); }
      });
      if (r.k == null && r.lv === 2 && r.L > 34 && r.hw > 2.4 && !r.br) for (const s1 of [-1, 1]) walk(r, 5.9, 11 + (s1 > 0 ? 2 : 0), (x, y, dx, dy, s) => { if (s > r.L - 11 || hash(x * 1.3 + y * 2.1) > 0.72 || (r.one && s1 < 0)) return; const d = r.hw - 0.95, px = x - dy * d * s1, py = y + dx * d * s1; if (inside(px, py) && !(at(px, py) & 1)) parked.push(X0 + px, Y0 + py, Math.atan2(-dy * s1, -dx * s1), hash(px * 7.1 + py)); });
    }
    /* alberi nei parchi */
    for (const po of green) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const r = po[0]; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); } for (let x = x0; x < x1; x += 8.5) for (let y = y0; y < y1; y += 8.5) { const px = x + hash(x * 1.1 + y) * 7, py = y + hash(x + y * 1.7) * 7, o = at(px, py); if ((o & 4) && !(o & 3) && hash(px + py * 3) < 0.62) trees.push(X0 + px, Y0 + py, hash(px * 3 + py)); } }

    /* insegne, numeri civici e nomi delle vie: ognuno sulla facciata più vicina */
    const grid = new Map(), gk = (x, y) => Math.floor(x / 25) + "," + Math.floor(y / 25); front.forEach((w) => { const seen = new Set(); for (let t = 0; t <= 1.001; t += Math.min(1, 12 / w.l)) { const k = gk(w.ax + (w.bx - w.ax) * t, w.ay + (w.by - w.ay) * t); if (!seen.has(k)) { seen.add(k); (grid.get(k) || grid.set(k, []).get(k)).push(w); } } });
    const wallNear = (x, y, max, face) => { let best = null, bd = max; const i = Math.floor(x / 25), j = Math.floor(y / 25); for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (const w of grid.get(i + a + "," + (j + c)) || []) { const dx = w.bx - w.ax, dy = w.by - w.ay, t = Math.max(0, Math.min(1, ((x - w.ax) * dx + (y - w.ay) * dy) / (w.l * w.l))), d = Math.hypot(w.ax + dx * t - x, w.ay + dy * t - y); if (d < bd && (!face || (x - w.ax) * w.nx + (y - w.ay) * w.ny > 0)) { bd = d; best = { w, t, d }; } } return best; };
    const put = (h, text, kind, z, half, sub) => { const w = h.w, m = Math.min(half, w.l / 2 - 0.15), t = Math.max(m + 0.1, Math.min(w.l - m - 0.1, h.t * w.l)) / w.l, x = w.ax + (w.bx - w.ax) * t, y = w.ay + (w.by - w.ay) * t; if (w.l < 1.2 || !inside(x, y)) return; signs.push({ t: text, k: kind, x: X0 + x, y: Y0 + y, z: w.g + z, nx: w.nx, ny: w.ny, w: m, s: sub || "" }); };
    /* negozi, bancomat e armadietti dei pacchi: ogni parete si divide fra quelli che ci stanno davvero, lasciando libero il portone */
    const shop = /shop|store|clothing|grocery|bakery|cafe|restaurant|bar|beer|fast_food|ice_cream|pharmacy|bank|hairdresser|jewelry|laundry|music|art_gallery|theatre|cinema|museum|library|lodging|alcohol|florist|books|post_office|bicycle|optician|travel_agent|casino|car_repair|dentist/, SOLO = /^(museum|theatre|cinema|lodging|library|town_hall|school|college|hospital|place_of_worship|attraction)$/, LARGO = /grocery|supermarket|clothing|bank|furniture|restaurant|department|chemist|fast_food|casino|beer|bar/, took = new Map();
    const bays = (w) => { const nuovo = w.sty === 1 || w.sty === 6, pal = w.sty === 3, bw = pal ? 3.4 : nuovo ? 3.2 : 2.9, n = Math.max(1, Math.round(w.l / bw)), mb = Math.floor(n * 0.5 + 0.02), gate = w.A > 24 && n * bw > 5; return { gate, c: ((mb + 0.5) * w.l) / n, h: (pal ? 1.5 : nuovo ? 1.58 : 1.24) * (w.l / (n * bw)), top: pal ? 5.15 : nuovo ? 3.45 : w.H > 9.2 ? 4.36 : w.H > 6 ? 3.35 : Math.max(2.3, w.H - 0.35), alto: pal ? 4.7 : nuovo ? 3.32 : w.H > 9.2 ? 4.14 : 3.1 }; };
    for (const w of front) {
      const P = (t) => [w.ax + (w.bx - w.ax) * t, w.ay + (w.by - w.ay) * t], q = (t) => { const [x, y] = P(t); return elev(X0 + x + w.nx * 1.3, Y0 + y + w.ny * 1.3) - w.g; }; if (![0.04, 0.27, 0.5, 0.73, 0.96].some((t) => Math.abs(q(t)) > 0.6)) continue; w.W[w.n][7] = 1;
      const b = bays(w); if (!b.gate || w.H < 4) continue; const t = b.c / w.l; if (Math.abs(q(t)) < 0.4) continue; w.W[w.n][8] = 1; const [x, y] = P(t); if (inside(x, y)) signs.push({ t: "", k: "vet", c: "", q: 4, x: X0 + x, y: Y0 + y, z: w.g, nx: w.nx, ny: w.ny, w: 1.28, top: 9, alto: 3.55 });
    }
    feats("poi", (f, k) => {
      const c = f.t.class || "", s = f.t.subclass || "", atm = c === "atm", box = s === "parcel_locker", n = f.t.name || f.t["name:latin"] || ""; if (f.type !== 1 || f.t.indoor || s === "artwork" || n.length > 40 || (!n && !atm && !box) || !(atm || box || shop.test(c + " " + s))) return;
      bottega(f.rings[0][0] * k, -f.rings[0][1] * k, n, c, s, atm, box);
    });
    function bottega(x, y, n, c, s, atm, box, mio) {
      const h = wallNear(x, y, mio ? 30 : atm || box ? 8 : 16); if (!h || h.w.l < 1.4 || h.w.H < 2.6) return; const solo = SOLO.test(c) && !/^books/.test(s), a = took.get(h.w) || []; if (!a.length) took.set(h.w, a);
      if (mio) { const o = a.find((o) => o.n === n && Math.abs(o.u - h.t * h.w.l) < 12); if (o) { Object.assign(o, { d: -1, q: 0, mn: 2.6, mx: 5.6, c }); return; } }
      if (a.some((o) => o.n === n && Math.abs(o.u - h.t * h.w.l) < (atm ? 1.2 : 6))) return; a.push({ u: h.t * h.w.l, d: h.d, n, c: c + "/" + s, q: solo ? 3 : atm ? 1 : box ? 2 : 0, mn: atm ? 1.05 : box ? 1.7 : 2.1, mx: atm ? 1.05 : box ? 3.2 : LARGO.test(c + s) ? 6.4 : 4.5 }); if (mio) { const o = a[a.length - 1]; o.d = -1; o.q = 0; o.mn = 2.6; o.mx = 5.6; o.c = c; }
    }
    for (const m of C.mie || []) if (m.x >= X0 && m.x < X0 + SZ && m.y <= Y0 && m.y > Y0 - SZ) bottega(m.x - X0, m.y - Y0, m.n, m.c, "", false, false, true);
    for (const [w, L] of took) {
      const b = bays(w), N = L.filter((o) => o.q < 3).sort((a, c) => a.d - c.d), mar = Math.min(0.14, w.l * 0.04); let I = b.gate ? [[mar, b.c - b.h], [b.c + b.h, w.l - mar]].filter((v) => v[1] - v[0] > 2.05) : [[mar, w.l - mar]]; if (!I.length) I = [[mar, w.l - mar]];
      const R = I.map(() => []), used = I.map(() => 0); for (const o of N) { let e = -1, ed = 1e9; I.forEach((v, i) => { const d = Math.max(0, v[0] - o.u, o.u - v[1]); if (d < ed && used[i] + o.mn <= v[1] - v[0]) { ed = d; e = i; } }); if (e < 0 || ed > 9) continue; R[e].push(o); used[e] += o.mn; }
      let any = false; I.forEach((v, i) => {
        const r = R[i].sort((a, c) => a.u - c.u), m = r.length; if (!m) return; const B = [v[0]]; for (let j = 1; j < m; j++) B.push(Math.max((r[j - 1].u + r[j].u) / 2, B[j - 1] + r[j - 1].mn)); B.push(v[1]); for (let j = m - 1; j > 0; j--) B[j] = Math.min(B[j], B[j + 1] - r[j].mn);
        r.forEach((o, j) => { const W2 = Math.min(o.mx, B[j + 1] - B[j] - 0.06), t = Math.max(B[j] + 0.03 + W2 / 2, Math.min(B[j + 1] - 0.03 - W2 / 2, o.u)) / w.l, x = w.ax + (w.bx - w.ax) * t, y = w.ay + (w.by - w.ay) * t; any = true; if (inside(x, y)) signs.push({ t: o.n, k: "vet", c: o.c, q: o.q, x: X0 + x, y: Y0 + y, z: w.g, nx: w.nx, ny: w.ny, w: W2 / 2, top: b.top, alto: b.alto }); });
      });
      if (any) { w.neg = true; w.W[w.n][7] = 1; }
      let last = -99; for (const o of L.filter((o) => o.q === 3).sort((a, c) => a.u - c.u)) { if (o.u - last < 3.6) continue; last = o.u; put({ w, t: o.u / w.l }, o.n, "shop", any ? b.top + (w.sty === 3 ? 0.95 : w.H > 9.2 && w.sty !== 1 && w.sty !== 6 ? 0.84 : 0.42) : w.H > 8 ? 3.72 : 2.75, Math.min(2.5, 0.35 + o.n.length * 0.105), o.c); }
    }
    /* il numero civico sta accanto al portone, se la parete ne ha uno */
    const civ = new Set(); feats("housenumber", (f, k) => { const n = String(f.t.housenumber || ""); if (!n || f.type !== 1 || n.length > 7) return; const h = wallNear(f.rings[0][0] * k, -f.rings[0][1] * k, 20); if (!h) return; const b = bays(h.w); if (b.gate && !civ.has(h.w)) { civ.add(h.w); put({ w: h.w, t: (b.c + b.h - 0.06) / h.w.l }, n, "num", 2.35, 0.2); } else if (!h.w.neg) put(h, n, "num", 2.5, 0.2); });
    const seen = new Map(); for (const s of names) { const r = { p: s.p }; let L1 = 0; for (let i = 2; i < s.p.length; i += 2) L1 += Math.hypot(s.p[i] - s.p[i - 2], s.p[i + 1] - s.p[i - 1]); walk(r, 62, Math.min(10, L1 / 2), (x, y, dx, dy) => { for (const s1 of [-1, 1]) { const h = wallNear(x - dy * 4 * s1, y + dx * 4 * s1, 13, true); if (!h || Math.abs(h.w.nx * dx + h.w.ny * dy) > 0.5) continue; const a = seen.get(s.n) || []; if (a.some((o) => Math.hypot(o[0] - x, o[1] - y) < 34 && o[2] === s1)) continue; a.push([x, y, s1]); seen.set(s.n, a); put(h, s.n, "via", h.w.neg ? bays(h.w).top + 0.02 : 3.15, 0.52); } }); }

    /* triangoli dei prati, delle piazze e dell'acqua per la mappa del suolo */
    const tri = (list, z) => { const o = []; for (const po of list) { const fl = [], ho = []; po.forEach((r, k) => { if (k) ho.push(fl.length / 2); for (const v of r) fl.push(v); }); let h = 0; if (z) h = pelo(po[0], X0, Y0); for (const i of earcut(fl, ho)) { o.push(X0 + fl[i * 2], Y0 + fl[i * 2 + 1]); if (z) o.push(h); } } return new Float32Array(o); };
    const ring = (list) => { const o = []; for (const po of list) for (const r of po) for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) o.push(X0 + r[j], Y0 + r[j + 1], X0 + r[i], Y0 + r[i + 1]); return new Float32Array(o); };
    /* muri di sponda: pietra a vista dal pelo dell'acqua al marciapiede */
    const Q = new Mesh(), QX = X0 + SZ / 2, QY = Y0 - SZ / 2;
    for (const po of [...water, ...gelo]) {
      const h = pelo(po[0], X0, Y0);
      for (const r of po) for (let i = 0, n = r.length, j = n - 2, u = 0; i < n; j = i, i += 2) {
        const ax = r[j], ay = r[j + 1], bx = r[i], by = r[i + 1], l = Math.hypot(bx - ax, by - ay); if (l < 0.3) continue; if ((ax < 0.05 && bx < 0.05) || (ax > SZ - 0.05 && bx > SZ - 0.05) || (ay > -0.05 && by > -0.05) || (ay < -SZ + 0.05 && by < -SZ + 0.05)) continue;
        let nx = -(by - ay) / l, ny = (bx - ax) / l; const mx = (ax + bx) / 2, my = (ay + by) / 2, A = at(mx + nx * 1.6, my + ny * 1.6) & 2, B = at(mx - nx * 1.6, my - ny * 1.6) & 2; if (A === B) { u += l; continue; } if (!A) { nx = -nx; ny = -ny; }
        const k = Math.ceil(l / 9), P = []; for (let t = 0; t <= k; t++) { const x = ax + ((bx - ax) * t) / k, y = ay + ((by - ay) * t) / k; P.push([x, y, Math.max(h + 0.4, elev(X0 + x - nx * 0.6, Y0 + y - ny * 0.6) + 0.05), u + (l * t) / k]); }
        for (let t = 1; t <= k; t++) { const [p, q2] = [P[t - 1], P[t]], v = (o, z) => Q.vert(X0 + o[0] - QX, Y0 + o[1] - QY, z, o[3] % 3000, nx, ny, 0, 9, [196, 186, 166], 3, z - h, o[2] - h); Q.quad(v(p, h - 1.2), v(q2, h - 1.2), v(q2, q2[2]), v(p, p[2])); }
        u += l;
      }
    }
    const abs = (a) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 2) { o[i] = X0 + a[i]; o[i + 1] = Y0 + a[i + 1]; } return o; };
    return { x: X0, y: Y0, size: SZ, G, occ, twins: twin.n, cells: [...plan.keys()].map((k) => [k, X0 + ((k % NC) + 0.5) * CS, Y0 - (Math.floor(k / NC) + 0.5) * CS]), cs: CS, roads: roads.map((r) => ({ p: abs(r.p), hw: r.hw, lv: r.lv, one: r.one, br: r.br, st: r.st, cob: r.cob, L: r.L, k: r.k, l: r.l, r: r.r })), rails: rails.map(abs), names: names.map((n) => ({ n: n.n, p: abs(n.p) })),
      zebra: new Float32Array(zebra.map((v, i) => (i % 5 === 0 ? v + X0 : i % 5 === 1 ? v + Y0 : v))), edge: abs(edge), green: tri(green), greenE: ring(green), plaza: tri(plaza), plazaE: ring(plaza), water: tri(water, true), gelo: tri(gelo, true), fronts: new Float32Array(front.flatMap((w) => [X0 + w.ax, Y0 + w.ay, X0 + w.bx, Y0 + w.by, w.g, w.H])), lamps, trees, parked, strings, signs, quay: Q.n ? { ...Q.out(), x: QX, y: QY } : null };
  }

  onmessage = async (e) => {
    const q = e.data;
    if (q.cfg) { C = q.cfg; DEM = q.dem; if (q.case) pronto = leggiCase(q.case); return; }
    try {
      if (pronto) await pronto;
      if (q.st) { const r = await street(q.st); postMessage({ id: q.id, r }, [r.occ.buffer, r.edge.buffer, r.zebra.buffer]); return; }
      if (q.sc) { const f = STREETS.get(q.sc.t); if (!f) throw new Error("strada persa"); const r = f(q.sc.k); postMessage({ id: q.id, r }, [r.v.buffer, r.i.buffer]); return; }
      const r = q.mu ? muraglioni(q.mu) : q.vi ? viadotti(q.vi) : q.lm ? landmark(q.lm) : q.br ? bridge(q.br, q.fine) : await tile(q), t = [r.m.v.buffer, r.m.i.buffer]; if (r.w) t.push(r.w.v.buffer, r.w.i.buffer); postMessage({ id: q.id, r }, t); } catch (x) { postMessage({ id: q.id, err: String((x && x.message) || x) }); }
  };
};
