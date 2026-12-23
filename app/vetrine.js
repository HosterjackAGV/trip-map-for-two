/* Vetrine vere della vista dalla strada: per ogni negozio della mappa decide che tipo di bottega è, com'è fatta la facciata, se a quest'ora è aperta,
   e disegna l'insegna. Nome, posizione e tipo sono quelli di OpenStreetMap; logo e colori del marchio vengono da insegne.js; il resto dell'aspetto è verosimile. */
(function () {
  "use strict";
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const chiave = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const seme = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 99991) / 99991; };

  /* --- marchi: vince il nome più lungo che sta all'inizio del nome del negozio --- */
  let idx = null;
  function marca(n) {
    const I = window.INSEGNE; if (!I) return null;
    if (!idx) { idx = new Map(); for (const m of I.marche) for (const a of [m.n, ...(m.a || [])]) { const k = chiave(a); if (k && !idx.has(k)) idx.set(k, m); } }
    const w = chiave(n).split(" "); for (let i = Math.min(6, w.length); i > 0; i--) { const k = w.slice(0, i).join(" "), m = idx.get(k); if (m && (i > 1 || k.length > 3 || w.length === 1 || (w.length === 2 && /^\d+$/.test(w[1])))) return m; } return null;
  }
  /* --- tipo di negozio dalla classe delle tessere --- */
  function tipo(c, m) {
    if (c[0] === "=") return c.slice(1); /* i locali del piano dicono già che cosa sono */
    const T = (window.INSEGNE && window.INSEGNE.tipi) || {}, [a, b] = c.split("/"); if (a === "atm") return "atm"; if (b === "parcel_locker") return "locker"; if (m && m.t && m.t !== "other") return m.t === "atm" ? "bank" : m.t; if (T[c]) return T[c];
    return { cafe: "cafe", restaurant: "restaurant", bar: "bar", beer: "bar", fast_food: "fastfood", bakery: "bakery", ice_cream: "pastry", grocery: "grocery", clothing_store: "clothes", pharmacy: "pharmacy", bank: "bank", hairdresser: "hairdresser", jewelry: "jewelry", laundry: "laundry", music: "music", art_gallery: "art", alcohol_shop: "wine", lodging: "hotel", post: "post", bicycle: "bicycle" }[a] || "other";
  }

  /* --- orari tipici: feriale, sabato, domenica, festa (nei festivi, 25 e 26 dicembre: i negozi in Ungheria chiudono) --- */
  const O = {
    cafe: [8, 20, 8, 20, 9, 20, 9, 20], restaurant: [12, 23, 12, 23, 12, 22.5, 12, 22.5], bar: [16, 26, 16, 27, 16, 24, 17, 25], fastfood: [10, 23, 10, 24, 10, 22, 11, 21], bakery: [6.5, 19, 7, 15, 7.5, 13, 0, 0], pastry: [9, 19.5, 9, 19.5, 10, 19, 10, 18],
    grocery: [7, 21.5, 7, 21, 8, 20, 0, 0], clothes: [10, 20, 10, 20, 11, 18, 0, 0], shoes: [10, 20, 10, 19, 11, 18, 0, 0], jewelry: [10, 18.5, 10, 15, 0, 0, 0, 0], books: [10, 19, 10, 18, 11, 17, 0, 0], pharmacy: [8, 20, 8, 14, 0, 0, 0, 0], optician: [10, 18.5, 10, 14, 0, 0, 0, 0],
    hairdresser: [9, 19, 9, 15, 0, 0, 0, 0], bank: [8, 17, 0, 0, 0, 0, 0, 0], tobacco: [7, 22, 8, 22, 9, 20, 10, 18], flowers: [8, 19, 8, 18, 9, 14, 0, 0], antiques: [10, 18, 10, 14, 0, 0, 0, 0], art: [11, 18, 11, 16, 0, 0, 0, 0], souvenir: [9.5, 20, 9.5, 20, 10, 19, 10, 18],
    electronics: [10, 19, 10, 16, 0, 0, 0, 0], phone: [9, 19, 10, 15, 0, 0, 0, 0], furniture: [10, 18, 10, 14, 0, 0, 0, 0], bicycle: [10, 18, 10, 14, 0, 0, 0, 0], office: [9, 17, 0, 0, 0, 0, 0, 0], post: [8, 18, 8, 12, 0, 0, 0, 0], drug: [8, 20, 8, 19, 10, 18, 0, 0], toys: [10, 19, 10, 18, 0, 0, 0, 0],
    music: [10, 18, 10, 14, 0, 0, 0, 0], wine: [11, 21, 11, 22, 12, 20, 0, 0], travel: [9, 18, 9, 14, 0, 0, 0, 0], laundry: [8, 19, 8, 14, 0, 0, 0, 0], repair: [9, 17, 9, 13, 0, 0, 0, 0], other: [10, 18, 10, 14, 0, 0, 0, 0], empty: [0, 0, 0, 0, 0, 0, 0, 0],
  }, SEMPRE = /^(atm|locker|hotel|casino)$/;
  const ultimaDom = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0)); return d.getUTCDate() - d.getUTCDay(); };
  function ora(ms) { const u = new Date(ms), y = u.getUTCFullYear(), a = Date.UTC(y, 2, ultimaDom(y, 2), 1), b = Date.UTC(y, 9, ultimaDom(y, 9), 1), L = new Date(ms + (ms >= a && ms < b ? 72e5 : 36e5)), g = L.getUTCMonth() * 100 + L.getUTCDate(); return { h: L.getUTCHours() + L.getUTCMinutes() / 60, k: g === 1 || g === 1125 || g === 1126 ? 3 : L.getUTCDay() === 0 ? 2 : L.getUTCDay() === 6 ? 1 : 0 }; }
  function aperto(t, ms) { if (SEMPRE.test(t)) return true; const r = O[t] || O.other, { h, k } = ora(ms), a = r[k * 2], b = r[k * 2 + 1]; return (h >= a && h < b) || (h < 6 && h + 24 < b); }

  /* --- aspetto --- */
  const LEGNO = ["#1d3327", "#3a1519", "#17191c", "#18253d", "#3d2417", "#3f4a40", "#d8d0bd", "#5a3820", "#24393c"], PIETRA = ["#222224", "#6b352c", "#c6baa4", "#96928a", "#7d6b56", "#34302d"], METALLO = ["#202225", "#2e3134", "#b4b7ba", "#e3e2dd", "#3b302a", "#1b2a33"];
  const ORO = "#e2c27c", CREMA = "#f3ead6", SCURO = "#1c1916";
  const LIB = { cafe: 0.62, restaurant: 0.6, bar: 0.66, fastfood: 0.12, bakery: 0.55, pastry: 0.7, grocery: 0.1, clothes: 0.2, shoes: 0.2, jewelry: 0.5, books: 0.74, pharmacy: 0.45, optician: 0.25, hairdresser: 0.2, bank: 0.04, tobacco: 0.1, flowers: 0.6, antiques: 0.85, art: 0.4, souvenir: 0.35, wine: 0.72, hotel: 0.35 };
  const TINTA = { jewelry: 1, books: 1, clothes: 1, shoes: 1, grocery: 2, drug: 2, pharmacy: 2, optician: 2, electronics: 2, phone: 2, bank: 2, office: 2, post: 2, laundry: 2, hairdresser: 1, repair: 2, travel: 1, bicycle: 1, other: 1, tobacco: 1 };
  const num = (h) => parseInt(h.slice(1), 16), lum = (h) => { const n = num(h); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; };
  const memo = new Map();
  /* quello che non cambia con l'ora: si calcola una volta per negozio */
  function base(s) {
    const cl = s.c || s.s || "", id = s.t + "|" + cl + "|" + Math.round(s.x) + "|" + Math.round(s.y); let b = memo.get(id); if (b) return b; if (memo.size > 1500) memo.clear();
    const m = marca(s.t), t = tipo(cl, m), r = seme(id), r2 = hash(r * 91.7), r3 = hash(r * 37.3), nuovo = s.alto > 3.2 && s.alto < 3.6, lib = (LIB[t] != null ? LIB[t] : 0.25) * (nuovo ? 0.3 : 1) * (m && m.r ? 0.45 : 1);
    let st = r < lib ? 0 : r < lib + (1 - lib) * (nuovo ? 0.2 : 0.42) ? 1 : 2, P = [LEGNO, PIETRA, METALLO][st], cp = P[Math.floor(r2 * P.length)], cs = cp, fg = ORO, gl = 0, font = 0;
    const serie = { cafe: [1, 0, 3], restaurant: [1, 0, 2], bar: [3, 4, 1, 5], pastry: [0, 3, 1], bakery: [1, 3, 5], books: [1, 0, 2], antiques: [2, 1], jewelry: [0, 2], clothes: [4, 5, 0], shoes: [4, 0, 5], art: [4, 0], flowers: [3, 0, 1], wine: [1, 2, 0], hotel: [2, 0], pharmacy: [5, 1], hairdresser: [4, 0, 3], souvenir: [5, 1, 3] }[t] || [5, 4, 6]; font = serie[Math.floor(r3 * serie.length)];
    if (m) { cs = m.sf || cs; fg = m.tx || CREMA; gl = m.f === "lettere" ? 2 : 1; if (m.f === "lettere" && Math.abs(lum(cs) - lum(cp)) < 0.3) cs = cp; if (st === 0 && m.r && r3 < 0.6) st = 2, cp = METALLO[Math.floor(r2 * METALLO.length)]; if (lum(cp) > 0.7 && lum(cs) > 0.7) cp = METALLO[0]; }
    else { const k = hash(r * 53.1); if (k < 0.5) { fg = lum(cp) > 0.45 ? (k < 0.2 ? "#5b1f1c" : SCURO) : k < 0.32 ? ORO : CREMA; gl = k < 0.12 ? 2 : 0; } else { const Q = [["#1d3a2c", ORO], ["#3b1118", "#ecd29a"], ["#121417", "#e8c98a"], ["#152544", "#f1ead6"], ["#efe6d2", "#2a2320"], ["#f4efe2", "#7a1f1c"], ["#7a1c1a", "#fff3e0"], ["#26211c", "#f0e7d6"], ["#dcd3bf", "#1f3d33"], ["#2b2a2e", "#ffffff"]][Math.floor(hash(r * 17.9) * 10)]; cs = Q[0]; fg = Q[1]; gl = st === 2 && k > 0.8 ? 1 : 0; } }
    if (t === "tobacco" && m && /dohany/.test(chiave(m.n))) { st = 5; cp = "#3a2620"; }
    if (t === "atm") st = 3; if (t === "locker") st = 4;
    const I = window.INTERNI, L = I && I.tipi && (I.tipi[t] || I.tipi[{ drug: "pharmacy", optician: "pharmacy", art: "antiques", toys: "souvenir", phone: "electronics", bank: "office", travel: "office", post: "office", other: "office", repair: "electronics", laundry: "office", music: "books", wine: "grocery", casino: "bar", tobacco: "grocery", bicycle: "electronics", empty: "office" }[t]]);
    const tile = L && L.length ? L[/^(wine|tobacco)$/.test(t) && !I.tipi[t] ? L.length - 1 : Math.floor(r2 * L.length * 0.999)] : 63, door = s.w < 1.7 ? (r3 < 0.5 ? 0 : 2) : r3 < 0.55 ? 1 : r3 < 0.78 ? 0 : 2;
    b = { m, t, r, st, cp: num(cp), cs: num(cs), bg: cs, fg, gl, font, tile, door, tin: t === "atm" || t === "locker" ? 2 : TINTA[t] || 0, up: r2 < 0.42, key: "v" + s.t + "|" + cs + fg + font + (m ? "m" : "") }; memo.set(id, b); return b;
  }
  /* luce: 1 aperto, 0,3 vetrina accesa dopo la chiusura, 0,03 buio; +2 se l'insegna è accesa */
  function look(s, ms) {
    const b = base(s), a = aperto(b.t, ms), { h } = ora(ms), sera = h < 8 || h > 15.5, k = hash(b.r * 71.3); let lit = a ? 0.85 + 0.3 * k : sera && h > 6 && h < 23 && k < 0.5 ? 0.3 : 0.03; const ins = SEMPRE.test(b.t) || a || (sera && h > 5.5 && h < 23.5 && (b.gl > 0 ? k < 0.75 : k < 0.35));
    return { ...b, open: a, meta: b.st + 8 * b.tile + 512 * b.tin + 2048 * b.door + 8192 * b.gl + 32768 * (a ? 0 : 1), lit: lit + (ins ? 2 : 0) };
  }

  /* --- insegna --- */
  const FONT = [`600 #px Didot,"Bodoni 72","Bodoni MT","Playfair Display",Georgia,"Noto Serif",serif`, `700 #px "Hoefler Text",Baskerville,"Baskerville Old Face",Georgia,"Noto Serif",serif`, `600 #px Copperplate,"Copperplate Gothic Bold","Carrois Gothic SC",Georgia,"Noto Serif",serif`, `600 #px "Snell Roundhand","Dancing Script","Segoe Script","Brush Script MT",cursive`, `600 #px Futura,"Century Gothic","Avenir Next",Archivo,Roboto,sans-serif`, `750 #px Archivo,"Helvetica Neue",Roboto,Arial,sans-serif`, `700 #px "Avenir Next Condensed","Arial Narrow","Roboto Condensed",Archivo,Arial,sans-serif`];
  function paint(x, w, h, s, L, img) {
    const m = L.m; x.fillStyle = L.bg; x.fillRect(0, 0, w, h); x.textAlign = "center"; x.textBaseline = "middle";
    if (m && m.r && img) { const [a, b, c, d] = m.r, k = Math.min((h * (m.f === "tondo" ? 0.94 : 0.74)) / d, (w * 0.84) / c); x.imageSmoothingQuality = "high"; if (m.f === "tondo" && /dohany/.test(chiave(m.n))) { testo(x, w, h, "Nemzeti Dohánybolt", L); return; } x.drawImage(img, a, b, c, d, (w - c * k) / 2, (h - d * k) / 2, c * k, d * k); return; }
    testo(x, w, h, m && m.n.length <= s.length ? m.n : s, L);
  }
  function testo(x, w, h, s, L) {
    const up = L.up && L.font !== 3 && s.length < 22 ? s.toUpperCase() : s, f = FONT[L.font]; let px = h * (L.font === 3 ? 0.78 : 0.64); const sp = up !== s && L.font !== 6 ? 0.06 : 0.01; do { x.font = f.replace("#", px); if ("letterSpacing" in x) x.letterSpacing = (px * sp).toFixed(1) + "px"; px -= 1.5; } while (x.measureText(up).width > w * 0.9 && px > 11);
    const y = h * (L.font === 3 ? 0.53 : 0.52); if (!L.gl) { x.fillStyle = "rgba(0,0,0,.42)"; x.fillText(up, w / 2 + h * 0.016, y + h * 0.026); } x.fillStyle = L.fg; x.fillText(up, w / 2, y); if ("letterSpacing" in x) x.letterSpacing = "0px";
  }
  /* insegna a bandiera, 128 x 128: croce verde delle farmacie, tondo dei tabacchi, logo in scatola luminosa */
  function badge(x, k, img) {
    const N = 128; if (k === "croce") { x.fillStyle = "#0c1512"; x.beginPath(); for (const [a, b, c, d] of [[44, 6, 40, 116], [6, 44, 116, 40]]) x.rect(a, b, c, d); x.fill(); x.strokeStyle = "#1cff8e"; x.lineWidth = 7; x.lineJoin = "round"; const P = (r, q) => { x.beginPath(); [[-q, -r], [q, -r], [q, -q], [r, -q], [r, q], [q, q], [q, r], [-q, r], [-q, q], [-r, q], [-r, -q], [-q, -q]].forEach(([a, b], i) => (i ? x.lineTo(64 + a, 64 + b) : x.moveTo(64 + a, 64 + b))); x.closePath(); x.stroke(); }; P(52, 15); x.lineWidth = 4; P(38, 5); return; }
    const m = window.INSEGNE.marche[+k.slice(1)]; if (!m) return; const tondo = m.f === "tondo"; x.fillStyle = m.sf || "#222"; x.beginPath(); if (tondo) x.arc(64, 64, 62, 0, 7); else x.roundRect ? x.roundRect(2, 2, 124, 124, 10) : x.rect(2, 2, 124, 124); x.fill();
    if (m.r && img) { const [a, b, c, d] = m.r, t = tondo && Math.abs(c / d - 1) < 0.15 ? 122 : 100, q = Math.min(t / c, t / d); x.imageSmoothingQuality = "high"; x.drawImage(img, a, b, c, d, (N - c * q) / 2, (N - d * q) / 2, c * q, d * q); }
  }
  const quale = (m) => (m && m.r && window.INSEGNE ? "M" + window.INSEGNE.marche.indexOf(m) : null);
  window.Vetrine = { look, paint, badge, marca, tipo, aperto, ora, quale, atlas: () => (window.INSEGNE && window.INSEGNE.atlas) || null };
})();
