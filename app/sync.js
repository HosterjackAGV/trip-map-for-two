/* Due telefoni, un piano solo.
   Lo stato è una raccolta di voci con data: unendo due copie in qualsiasi ordine si ottiene sempre lo stesso risultato.
   Viaggia cifrato (AES-GCM) su relay pubblici Nostr, che vedono solo testo illeggibile. La chiave sta nel link che vi scambiate. */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.Sync = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const RELAYS = ["wss://relay.primal.net", "wss://nos.lol", "wss://nostr.mom", "wss://relay.damus.io", "wss://offchain.pub"];
  const END = Math.floor(Date.UTC(2030, 6, 15) / 1000);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const FIELDS = ["as", "pin", "dur", "via", "vf", "booked", "stay", "done", "t0", "t1", "sur"], HOURS = ["start", "end", "from", "s0"], PREFS = ["maxWalk", "taxi"], MEALS = ["colazione", "pranzo", "cena"];
  /* non chiedono mai il permesso: mezzo, prenotata, fatta, sorpresa */
  const LIGHT = ["via", "vf", "booked", "done", "t0", "t1", "sur"];
  const val = (v) => (v == null || v === false || v === "" ? null : v), pick = (x) => { const o = {}; for (const k of FIELDS) if (val(x[k]) != null) o[k] = x[k]; return o; };
  const byId = (P) => { const o = {}; P.days.forEach((l, d) => l.forEach((x) => { o[x.id] = { d, x }; })); return o; };

  /* --- stato condiviso ---
     Ogni voce ha la sua data (at) e, per i campi cambiati dopo, la data del campo (f): due modifiche su campi diversi della stessa tappa restano tutte e due, sullo stesso campo vale l'ultima.
     Il piano consigliato porta la data in cui è stato pubblicato, in secondi; le modifiche sono in millesimi, quindi sempre più recenti. */
  const newer = (a, b) => !b || a.at > b.at || (a.at === b.at && JSON.stringify(a) > JSON.stringify(b));
  const when = (x, k) => Math.max(x.at, (x.f && x.f[k]) || 0), own = (x) => x.at > 1e11 || !!x.f;
  function base(plan) {
    const at = plan.v || 1, D = { v: 1, pv: at, items: {}, frames: {}, prefs: { at, maxWalk: plan.prefs.maxWalk, taxi: plan.prefs.taxi || "" }, hearts: { a: {}, b: {} }, props: {}, rules: { at: 1, approve: true }, who: {}, keys: { at: 1 } };
    plan.days.forEach((l, d) => l.forEach((x) => { D.items[x.id] = { at, d, ...pick(x) }; }));
    plan.frames.forEach((f, i) => { D.frames[i] = { at, start: f.start, end: f.end, from: f.from }; });
    return D;
  }
  /* unisce due versioni della stessa voce, campo per campo */
  function blend(a, b) {
    const r = { at: Math.max(a.at, b.at) }, f = {}, K = new Set([a, b, a.f || {}, b.f || {}].flatMap(Object.keys)); K.delete("at"); K.delete("f");
    for (const k of [...K].sort()) { const p = when(a, k), q = when(b, k), u = val(a[k]), v = val(b[k]), w = p > q || (p === q && JSON.stringify(u) >= JSON.stringify(v)) ? u : v; if (w != null) r[k] = w; if (Math.max(p, q) > r.at) f[k] = Math.max(p, q); }
    if (Object.keys(f).length) r.f = f; return r;
  }
  /* una tappa toccata da loro resta com'è anche se il piano consigliato cambia; le altre lo seguono */
  const stop = (a, b) => (own(a) === own(b) ? blend(a, b) : own(a) ? a : b);
  /* una proposta accettata ha già cambiato il piano: vince su ogni altra risposta, qualunque sia la data */
  const settled = (a, b) => (b && a.st !== b.st && (a.st === "ok" || b.st === "ok") ? a.st === "ok" : newer(a, b));
  /* unisce due copie; dice se la mia è cambiata e se ho qualcosa che l'altra non ha */
  function merge(A, B) {
    let got = false, has = false; const v = A.pv || 1, w = B.pv || 1, sig = (x) => JSON.stringify(blend(x, x)); if (w > v) { A.pv = w; got = true; } else if (v > w) has = true;
    const map = (a, b, win) => { for (const k in b) if (win(b[k], a[k])) { a[k] = b[k]; got = true; } else if (win(a[k], b[k])) has = true; for (const k in a) if (!(k in b)) has = true; };
    const one = (k) => { if (B[k] && newer(B[k], A[k])) { A[k] = B[k]; got = true; } else if (A[k] && newer(A[k], B[k])) has = true; };
    const fuse = (a, b, how) => { for (const k in b) if (!a[k]) { a[k] = b[k]; got = true; } else { const r = how(a[k], b[k]), z = sig(r); if (z !== sig(a[k])) { a[k] = r; got = true; } if (z !== sig(b[k])) has = true; } for (const k in a) if (!(k in b)) has = true; };
    /* di un piano consigliato superato non resta niente, salvo quello che hanno toccato */
    const live = (l) => Object.fromEntries(Object.entries(l || {}).filter(([, x]) => own(x) || x.at >= (A.pv || 1))), n = Object.keys(A.items).length; A.items = live(A.items); if (Object.keys(A.items).length < n) got = true;
    fuse(A.items, live(B.items), stop); fuse(A.frames, B.frames || {}, blend); if (B.prefs) { const p = { x: A.prefs }; fuse(p, { x: B.prefs }, blend); A.prefs = p.x; }
    map(A.props, B.props || {}, settled); map(A.who, B.who || {}, newer); for (const p of ["a", "b"]) map(A.hearts[p], (B.hearts || {})[p] || {}, newer);
    one("rules"); one("keys"); return { got, has };
  }
  function planOf(D, tpl) {
    const days = [[], [], [], []], mine = (x) => own(D.items[x.id]); for (const id of Object.keys(D.items).sort()) { const x = D.items[id]; if (x.d >= 0 && x.d < 4) days[x.d].push({ id, ...pick(x) }); }
    /* se il piano corretto porta un pasto dove ne avevano già scelto uno loro, resta il loro */
    return { days: days.map((l) => l.filter((x) => mine(x) || !MEALS.includes(x.as) || !l.some((y) => y.as === x.as && mine(y)))),
      frames: tpl.frames.map((f, i) => { const g = D.frames[i] || {}, o = { ...f, from0: f.from }; for (const k of HOURS) if (val(g[k]) != null) o[k] = g[k]; return o; }), prefs: { maxWalk: D.prefs.maxWalk, taxi: D.prefs.taxi || "" }, hearts: ["a", "b"].map((p) => Object.keys(D.hearts[p]).filter((id) => D.hearts[p][id].on)) };
  }

  /* --- modifiche: solo i campi che cambiano, null per quelli tolti; d c'è solo se cambia il giorno o se la tappa è nuova --- */
  const none = () => ({ rm: [], put: [], frames: {}, prefs: null }), empty = (o) => !o.rm.length && !o.put.length && !Object.keys(o.frames).length && !o.prefs, full = (o) => (o && Object.keys(o).length ? o : null);
  const delta = (a, b, K) => { const o = {}; for (const k of K) if (val(a[k]) !== val(b[k])) o[k] = val(b[k]); return full(o); };
  /* differenza tra due piani: cosa si toglie, cosa si mette, quali orari cambiano */
  function diff(P, Q) {
    const a = byId(P), b = byId(Q), o = none(); for (const id in a) if (!b[id]) o.rm.push(id);
    for (const id in b) { const p = a[id], q = b[id], x = p ? delta(p.x, q.x, FIELDS) : pick(q.x); if (!p || p.d !== q.d) o.put.push({ d: q.d, x: { id, ...x } }); else if (x) o.put.push({ x: { id, ...x } }); }
    Q.frames.forEach((f, i) => { const x = delta(P.frames[i], f, HOURS); if (x) o.frames[i] = x; }); o.prefs = delta(P.prefs, Q.prefs, PREFS); return o;
  }
  /* due modifiche in fila diventano una sola; una tappa tolta e rimessa torna pulita */
  function join(a, b) {
    const put = {}, rm = new Set(a.rm), frames = { ...a.frames }, bare = Object.fromEntries(FIELDS.map((k) => [k, null])); a.put.forEach((p) => { put[p.x.id] = p; }); b.rm.forEach((id) => { delete put[id]; rm.add(id); });
    b.put.forEach((p) => { const id = p.x.id, q = put[id]; put[id] = q ? { ...q, ...p, x: { ...q.x, ...p.x } } : rm.has(id) ? { ...p, x: { ...bare, ...p.x } } : p; rm.delete(id); });
    for (const i in b.frames) frames[i] = { ...frames[i], ...b.frames[i] }; return { rm: [...rm], put: Object.values(put), frames, prefs: full({ ...a.prefs, ...b.prefs }) };
  }
  /* toglie da una proposta ciò che nel piano concordato è già così, o che non si può più fare (tappa già fatta o tolta) */
  function trim(o, P) {
    const a = byId(P), r = none(), left = (x, y) => { const z = {}; for (const k in x) if (val(x[k]) !== val(y[k])) z[k] = val(x[k]); return full(z); }; r.rm = o.rm.filter((id) => a[id] && !a[id].x.done);
    o.put.forEach((p) => { const { id, ...x } = p.x, q = a[id]; if (!q) { if (p.d != null) r.put.push({ d: p.d, x: { id, ...pick(x) } }); return; } if (q.x.done && !("done" in x)) return; const y = left(x, q.x); if (p.d != null && p.d !== q.d) r.put.push({ d: p.d, x: { id, ...y } }); else if (y) r.put.push({ x: { id, ...y } }); });
    /* a giornata cominciata (s0) l'inizio non torna indietro */
    for (const i in o.frames) { const g = P.frames[i], x = g && left(o.frames[i], g); if (x && val(g.s0) != null && x.start < g.start) delete x.start; if (full(x)) r.frames[i] = x; } r.prefs = o.prefs && left(o.prefs, P.prefs); return r;
  }
  /* quello che una proposta farebbe adesso: un pranzo o una cena prende il posto di quello arrivato nel frattempo nello stesso giorno */
  function fit(o, P) {
    const r = trim(o, P), a = byId(P), put = new Set(r.put.map((p) => p.x.id));
    r.put.forEach((p) => { const as = p.x.as || (a[p.x.id] || { x: {} }).x.as; if (p.d != null && MEALS.indexOf(as) > 0) P.days[p.d].forEach((y) => { if (y.as === as && !y.done && !y.booked && !put.has(y.id) && !r.rm.includes(y.id)) r.rm.push(y.id); }); }); return r;
  }
  /* toglie da una proposta i campi che nel frattempo valgono già da subito */
  function minus(o, w) {
    const g = byId({ days: [w.put.map((p) => p.x)] }), cut = (x, y) => { const z = {}; for (const k in x) if (!y || !(k in y)) z[k] = x[k]; return full(z); }, frames = {}; for (const i in o.frames) { const x = cut(o.frames[i], w.frames[i]); if (x) frames[i] = x; }
    return { rm: o.rm, put: o.put.filter((p) => !w.rm.includes(p.x.id)).map((p) => (g[p.x.id] ? { ...p, x: { id: p.x.id, ...cut(p.x, g[p.x.id].x) } } : p)).filter((p) => p.d != null || Object.keys(p.x).length > 1), frames, prefs: o.prefs && cut(o.prefs, w.prefs) };
  }
  /* com'erano, prima, le cose che una modifica cambia: serve a raccontarla anche dopo */
  function snap(P, o) { const a = byId(P), s = {}, f = {}; o.rm.concat(o.put.map((p) => p.x.id)).forEach((id) => { if (a[id]) s[id] = a[id]; }); for (const i in o.frames) if (P.frames[i]) f[i] = { start: P.frames[i].start, end: P.frames[i].end }; return { s, f }; }
  const lay = (y, x) => { for (const k in x) if (val(x[k]) == null) delete y[k]; else y[k] = x[k]; return y; };
  function apply(P, o) {
    const q = clone(P), gone = new Set(o.rm); q.days = q.days.map((l) => l.filter((x) => !gone.has(x.id)));
    o.put.forEach((p) => { const { id, ...x } = p.x, d = q.days.findIndex((l) => l.some((y) => y.id === id)), y = d < 0 ? { id } : q.days[d].find((z) => z.id === id), e = p.d == null ? d : p.d; if (!q.days[e]) return; if (e !== d) { if (d >= 0) q.days[d] = q.days[d].filter((z) => z !== y); q.days[e].push(y); } lay(y, x); });
    for (const i in o.frames) if (q.frames[i]) lay(q.frames[i], o.frames[i]); if (o.prefs) { lay(q.prefs, o.prefs); q.prefs.taxi = q.prefs.taxi || ""; } return q;
  }
  function write(D, o, at) {
    const set = (x, y) => { const r = lay({ ...x, f: { ...x.f } }, y); for (const k in y) r.f[k] = at; return r; };
    o.rm.forEach((id) => { D.items[id] = set(D.items[id] || { at }, { d: -1 }); });
    o.put.forEach((p) => { const { id, ...x } = p.x, y = D.items[id]; if (y && y.d >= 0) D.items[id] = set(y, p.d == null ? x : { ...x, d: p.d }); else if (p.d != null) D.items[id] = { at, d: p.d, ...pick(x) }; });
    for (const i in o.frames) D.frames[i] = set(D.frames[i] || { at: 1 }, o.frames[i]); if (o.prefs) D.prefs = set(D.prefs, o.prefs);
  }

  /* --- quello che arriva da fuori ---
     Chi ha il link, o una versione diversa dell'app, può mandare una voce fatta male: una sola basta a fermare il disegno di ogni schermata, anche dopo il riavvio.
     Si tiene solo ciò che ha la forma giusta; al posto di una voce sbagliata resta la mia, così i due telefoni non se la rimandano all'infinito */
  const fin = Number.isFinite, isO = (x) => !!x && typeof x === "object" && !Array.isArray(x), str = (x, n) => typeof x === "string" && x.length <= n, key = (k) => /^[\w-]{1,80}$/.test(k) && k !== "__proto__", day = (d) => d === 0 || d === 1 || d === 2 || d === 3, oneOf = (...l) => (v) => l.includes(v), hour = (v) => fin(v) && v >= 0 && v <= 3000, yes = (v) => v === true, all = (o, f) => isO(o) && Object.entries(o).every(([k, v]) => key(k) && f(v, k));
  const TYPE = { as: oneOf("colazione", "pranzo", "merenda", "cena", "dopocena"), pin: hour, dur: (v) => fin(v) && v >= 1 && v <= 1440, via: oneOf("walk", "pt", "taxi"), vf: (v) => str(v, 80), booked: (v) => v === true || str(v, 200), stay: yes, done: yes, t0: hour, t1: hour, sur: oneOf("a", "b"), start: hour, end: hour, s0: hour, from: (v) => str(v, 80), maxWalk: (v) => fin(v) && v > 0 && v <= 300, taxi: oneOf("notte", "sempre") };
  const right = (x, K) => isO(x) && K.every((k) => val(x[k]) == null || TYPE[k](x[k])), dated = (x) => isO(x) && fin(x.at) && (x.f == null || (isO(x.f) && Object.values(x.f).every(fin)));
  const sane = (o) => isO(o) && Array.isArray(o.rm) && o.rm.every((i) => str(i, 80)) && Array.isArray(o.put) && o.put.every((q) => isO(q) && right(q.x, FIELDS) && key(q.x.id) && (q.d == null || day(q.d))) && all(o.frames, (f, i) => day(+i) && right(f, HOURS)) && (o.prefs == null || right(o.prefs, PREFS));
  const past = (w) => isO(w) && all(w.s, (z) => isO(z) && day(z.d) && right(z.x, FIELDS)) && all(w.f, (f, i) => day(+i) && right(f, HOURS));
  const WELL = {
    items: (x) => dated(x) && (x.d === -1 || day(x.d)) && right(x, FIELDS), frames: (f, i) => day(+i) && dated(f) && right(f, HOURS), hearts: (x) => dated(x),
    who: (w, k) => (k === "a" || k === "b") && dated(w) && ["name", "you"].every((n) => w[n] == null || str(w[n], 80)) && ["on", "seen"].every((n) => w[n] == null || fin(w[n])) && (w.lang == null || ["it", "en", "zh"].includes(w.lang)),
    props: (p) => { if (!dated(p) || !["a", "b"].includes(p.by) || !fin(p.made) || !["open", "ok", "no", "back"].includes(p.st) || !sane(p.ops)) return false; if (p.was != null && !past(p.was)) delete p.was; if (p.t != null && !all(p.t, fin)) delete p.t; return true; },
  };
  function sift(D, A) {
    const map = (o, mine, ok) => { const r = isO(o) ? o : {}; for (const k of Object.keys(r)) if (!key(k) || !ok(r[k], k)) { if (key(k) && mine && mine[k]) r[k] = mine[k]; else delete r[k]; } return r; }, one = (k, ok) => { if (!dated(D[k]) || !ok(D[k])) D[k] = A[k]; };
    for (const k of ["items", "frames", "props", "who"]) D[k] = map(D[k], A[k], WELL[k]); D.hearts = isO(D.hearts) ? D.hearts : {}; for (const p of ["a", "b"]) D.hearts[p] = map(D.hearts[p], A.hearts[p], WELL.hearts);
    one("prefs", (x) => right(x, PREFS)); one("rules", () => true); one("keys", (x) => x.tt == null || str(x.tt, 200)); if (D.pv != null && !fin(D.pv)) D.pv = A.pv; return D;
  }
  const letter = (m) => isO(m) && key(m.id) && fin(m.at) && Math.abs(m.at) < 8e15 && (m.text == null || str(m.text, 5000)) && ["q", "pl"].every((k) => m[k] == null || str(m[k], 80));

  /* --- cifratura --- */
  const te = new TextEncoder(), td = new TextDecoder(), hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  const b64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }, un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  async function keys(room) {
    const k = await crypto.subtle.importKey("raw", un64(room), "HKDF", false, ["deriveKey", "deriveBits"]), h = (i) => ({ name: "HKDF", hash: "SHA-256", salt: te.encode("trip-map"), info: te.encode(i) });
    const aes = await crypto.subtle.deriveKey(h("cifra"), k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]), sk = new Uint8Array(await crypto.subtle.deriveBits(h("firma"), k, 256)), tag = hex(new Uint8Array(await crypto.subtle.deriveBits(h("etichetta"), k, 128)));
    return { aes, sk, tag, pk: hex(root().pub(sk)) };
  }
  const root = () => (typeof self !== "undefined" ? self : globalThis).Schnorr;

  /* --- collegamento --- */
  function Sync(o) {
    const me = { D: null, msgs: [], loc: {}, status: "spento", peers: 0 }, store = o.store, relays = o.relays || RELAYS, WS = o.WebSocket || (typeof WebSocket !== "undefined" ? WebSocket : null), wait = o.wait || 1;
    let K = null, socks = [], out = [], seen = new Set(), clock = 0, timer = 0, stop = false, stamp = 0, kept = false;
    const tick = () => (clock = Math.max(Date.now(), clock + 1)), tell = (k, x) => o.on && o.on(k, x);
    const persist = () => stop || store.set({ D: me.D, msgs: me.msgs.slice(-400), out: out.slice(-40), clock, stamp });
    const status = () => { const n = socks.filter((s) => s.ws && s.ws.readyState === 1).length; me.peers = n; const s = !WS || !o.room ? "spento" : n ? "collegato" : "in attesa"; if (s !== me.status) { me.status = s; tell("stato"); } };

    /* il documento cresce con le modifiche e i relay rifiutano i messaggi troppo grandi: si comprime prima di cifrarlo */
    /* senza Blob: su iPhone costa trenta volte tanto e la lettura può fallire se l'app viene sospesa a metà */
    const zip = async (b, S) => { const s = new S("gzip"), w = s.writable.getWriter(), r = s.readable.getReader(), no = () => {}, l = []; w.write(b).catch(no); w.close().catch(no); for (let x; !(x = await r.read()).done; ) l.push(x.value); const u = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of l) { u.set(x, k); k += x.length; } return u; };
    async function pack(t, x, d, kind) {
      /* i relay datano al secondo e a parità di data ne tengono uno a caso: la data deve crescere sempre, nell'ordine in cui i messaggi sono scritti */
      /* un orologio andato avanti per un momento non deve lasciare il telefono muto: i relay rifiutano le date oltre un quarto d'ora nel futuro */
      const n = Math.floor(Date.now() / 1000); if (!kind) stamp = Math.max(n, Math.min(stamp + 1, n + 870)); const at = kind ? n : stamp;
      let b = te.encode(JSON.stringify({ t, f: o.me, ...x })); if (t === "doc" && typeof CompressionStream === "function") try { b = await zip(b, CompressionStream); } catch (e) { /* si manda com'è */ }
      const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, K.aes, b)), u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12);
      const e = { pubkey: K.pk, created_at: at, kind: kind || 30078, tags: kind ? [["t", K.tag]] : [["d", K.tag + d], ["expiration", String(END)]], content: b64(u) };
      const id = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])))); e.id = hex(id); e.sig = hex(await root().sign(id, K.sk)); return e;
    }
    async function send(t, x, d, kind) {
      if (!K) return; const e = await pack(t, x, d, kind); if (stop) return; seen.add(await print(e.content)); if (stop) return;
      if (!kind) { if (t === "doc") out = out.filter((q) => q.t !== "doc"); out.push({ t, e, ok: [], mid: t === "msg" ? x.m.id : "" }); persist(); }
      socks.forEach((s) => { if (s.ws && s.ws.readyState === 1) s.ws.send(JSON.stringify(["EVENT", e])); });
    }
    /* il documento parte poco dopo l'ultima modifica, una volta sola */
    function publish(ms) { clearTimeout(timer); timer = 0; if (!stop) timer = setTimeout(() => { timer = 0; send("doc", { D: me.D }, o.me); }, (ms == null ? 350 : ms) * wait); }
    /* un messaggio si riconosce dal contenuto: il numero lo scrive il relay, che può mettere quello giusto su un contenuto rotto */
    const print = async (s) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(s)))), late = {};

    async function read(e) {
      if (e.pubkey !== K.pk || typeof e.content !== "string") return; const id = await print(e.content); if (stop || seen.has(id)) return; seen.add(id); let x;
      try { const u = un64(e.content); let b = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, K.aes, u.slice(12))); if (b[0] === 31) b = await zip(b, DecompressionStream); x = JSON.parse(td.decode(b)); } catch (q) { return; } if (stop || !isO(x)) return;
      if (x.t === "doc" && isO(x.D) && isO(x.D.items)) {
        sift(x.D, me.D); const max = maxAt(x.D); if (max > Date.now() + 864e5) return; clock = Math.max(clock, max); const P0 = me.agreed(), l = mine(), r = merge(me.D, x.D); if (r.got && mend(l, P0)) r.has = true;
        if (r.got) { persist(); tell("piano", x.f); } /* un invio già pronto non si rimanda: chi ripete vecchie copie non deve bloccare le modifiche */ if (r.has && !timer) publish(700 + Math.random() * 900);
      } else if (x.t === "msg" && letter(x.m) && !me.msgs.some((m) => m.id === x.m.id)) { /* scritto senza rete e arrivato dopo messaggi più recenti già letti: è comunque da leggere */ me.msgs.push({ ...x.m, f: x.f, ...(kept && x.f !== o.me && x.m.at <= last() && (me.msgs.length < 400 || x.m.at > me.msgs[0].at) ? { n: 1 } : {}) }); me.msgs.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)); persist(); tell("chat", x.f !== o.me ? x.m : null); }
      /* una posizione più vecchia dell'ultima non conta, nemmeno dopo la fine; un orologio avanti di colpo non blocca quelle dopo */
      else if (x.t === "loc" && x.f !== o.me && isO(x.p) && !(x.p.t <= late[x.f] && late[x.f] < Date.now() + 6e5)) { late[x.f] = x.p.t; me.loc[x.f] = { ...x.p, t: Math.min(x.p.t, Date.now()) }; tell("posizione"); }
    }
    const maxAt = (D) => { let m = 0; const f = (x) => { if (x) m = Math.max(m, x.at || 0, ...Object.values(x.f || {})); }; for (const k of ["items", "frames", "props", "who"]) Object.values(D[k] || {}).forEach(f); for (const p of ["a", "b"]) Object.values((D.hearts || {})[p] || {}).forEach(f); f(D.prefs); f(D.rules); f(D.keys); return m; };

    function open(s) {
      if (stop || (s.ws && s.ws.readyState < 2)) return; let ws; try { ws = s.ws = new WS(s.u); } catch (e) { return later(s); }
      ws.onopen = () => { s.n = 0; ws.send(JSON.stringify(["REQ", "p", { authors: [K.pk], kinds: [30078], limit: 500 }, { authors: [K.pk], kinds: [20078], since: Math.floor(Date.now() / 1000) - 300 }])); out.filter((q) => !q.ok.includes(s.u)).forEach((q) => ws.send(JSON.stringify(["EVENT", q.e]))); status(); };
      ws.onmessage = (m) => { if (m.data.length > 5e5) return; let d; try { d = JSON.parse(m.data); } catch (e) { return; } if (d[0] === "EVENT" && d[2]) read(d[2]); else if (d[0] === "OK" && d[2]) { const q = out.find((v) => v.e.id === d[1]); if (q && !q.ok.includes(s.u)) { q.ok.push(s.u); if (q.mid) { const m = me.msgs.find((v) => v.id === q.mid); if (m && !m.ok) { m.ok = 1; tell("chat", null); } } if (q.ok.length >= 3) out = out.filter((v) => v !== q); persist(); tell("inviato", d[1]); } } };
      ws.onclose = () => { status(); later(s); }; ws.onerror = () => { try { ws.close(); } catch (e) { /* già chiuso */ } };
    }
    const later = (s) => { if (stop) return; clearTimeout(s.t); s.n = Math.min((s.n || 0) + 1, 5); s.t = setTimeout(() => open(s), Math.min(30000, 1500 * 2 ** (s.n - 1)) * wait); };

    me.start = async (plan) => {
      const old = store.get(); me.tpl = plan; me.D = old && isO(old.D) && isO(old.D.items) ? sift(old.D, base(plan)) : base(plan); me.msgs = ((old && old.msgs) || []).filter(letter); kept = me.msgs.length > 0; out = (old && old.out) || []; clock = (old && old.clock) || 0; stamp = (old && old.stamp) || 0;
      /* piano ripubblicato: quello che non hanno toccato segue la versione nuova */
      if ((plan.v || 1) > (me.D.pv || 1)) { const P0 = me.agreed(); merge(me.D, base(plan)); settle(P0, o.me); }
      if (!o.room || !WS || !root()) { status(); return me; } K = await keys(o.room); me.pub = K.pk; socks = relays.map((u) => ({ u })); socks.forEach(open); publish(1200); status();
      /* messaggi scritti e mai arrivati a un relay (app chiusa sul più bello): si rimandano */
      me.msgs.filter((m) => m.f === o.me && !m.ok && !out.some((q) => q.mid === m.id)).forEach(post); return me;
    };
    me.wake = () => socks.forEach((s) => { if (!s.ws || s.ws.readyState > 1) { s.n = 0; open(s); } }); me.end = () => { stop = true; clearTimeout(timer); socks.forEach((s) => { clearTimeout(s.t); try { s.ws.close(); } catch (e) { /* già chiuso */ } }); };

    /* --- piano concordato, proposte, approvazioni --- */
    const other = () => (o.me === "a" ? "b" : "a");
    me.agreed = () => planOf(me.D, me.tpl); me.paired = () => !!me.D.who[other()]; me.needs = () => me.paired() && me.D.rules.approve !== false;
    me.props = (st) => Object.entries(me.D.props).map(([id, p]) => ({ id, ...p })).filter((p) => !st || p.st === st).sort((a, b) => a.made - b.made);
    /* quello che vedo io: piano concordato più le mie proposte ancora aperte */
    const mine = () => me.props("open").filter((p) => p.by === o.me); me.view = () => mine().reduce((P, p) => apply(P, fit(p.ops, P)), me.agreed()); me.ops = (p) => fit(p.ops, me.agreed());
    const done = () => { persist(); publish(); tell("mio"); };
    /* chiude una proposta; si tiene com'erano le cose, così si può raccontare anche dopo (t: gli orari che si leggevano al momento della risposta) */
    const shut = (id, st, w) => { const p = me.D.props[id], P = w.P || me.agreed(), e = fit(p.ops, P), ops = empty(e) ? p.ops : e; me.D.props[id] = { ...p, ops, was: snap(P, ops), at: tick(), st, how: w.how || "", ...(w.who ? { who: w.who } : {}), ...(w.t ? { t: w.t } : {}), ...(w.in ? { in: w.in } : {}) }; };
    /* proposte aperte che non cambiano più niente: il piano è già così, oppure la tappa non c'è più */
    const settle = (P0, by) => { let k = false; const P = me.agreed(), a = byId(P); me.props("open").forEach((p) => { if ((by && p.by !== by) || !empty(fit(p.ops, P))) return; const lost = p.ops.rm.some((id) => a[id]) || p.ops.put.some((q) => !a[q.x.id] || a[q.x.id].x.done); shut(p.id, lost ? "back" : "ok", { who: p.by === "a" ? "b" : "a", P: P0 }); k = true; }); return k; };
    /* se l'altra persona accettava mentre ritoccavo la proposta, il ritocco resta una proposta nuova */
    const mend = (l, P0) => { let k = false; const P = me.agreed(); l.forEach((p) => { const q = me.D.props[p.id]; if (!q || q.st !== "ok" || !((p.n || 0) > (q.n || 0))) return; const ops = trim(p.ops, P), at = tick(); if (empty(ops)) return; me.D.props["p" + at.toString(36) + o.me] = { at, by: o.me, made: at, ops, st: "open", note: p.note || "" }; k = true; }); return settle(P0, o.me) || k; };
    /* was: il piano da cui parte la modifica. free: modifiche leggere, valgono subito anche con l'approvazione attiva. now: fatti di adesso (dove siamo, che ora è), passano anche sopra a una mia proposta sulle ore */
    me.change = (next, info) => {
      info = info || {}; const d = diff(info.was || me.view(), next); if (empty(d)) return null; const P0 = me.agreed(), l = mine();
      /* senza approvazione quello che vedo diventa il piano, comprese le mie proposte rimaste aperte */
      if (!me.needs()) { l.forEach((p) => { const P = me.agreed(); write(me.D, fit(p.ops, P), tick()); shut(p.id, "ok", { who: o.me, how: "insieme", P }); }); write(me.D, d, tick()); settle(P0); done(); return { direct: true }; }
      if (info.free) {
        /* ogni campo va dove si vede: nella mia proposta che già lo cambia, altrimenti subito nel piano */
        const a = byId(P0), dir = none(), part = new Map(), of = (p) => { if (!p) return dir; if (!part.has(p)) part.set(p, none()); return part.get(p); }, last = (f) => l.filter(f).pop(), on = (p, id) => p.ops.put.find((q) => q.x.id === id);
        d.rm.forEach((id) => of(a[id] ? null : last((p) => on(p, id))).rm.push(id));
        d.put.forEach((p) => {
          const { id, ...x } = p.x, g = new Map(), to = (m) => { if (!g.has(m)) { const q = { x: { id } }; g.set(m, q); of(m).put.push(q); } return g.get(m); }; if (!a[id]) return of(last((m) => on(m, id))).put.push(p);
          for (const k in x) to(LIGHT.includes(k) || (k === "pin" && x.booked) ? undefined : last((m) => on(m, id) && k in on(m, id).x)).x[k] = x[k]; if (p.d != null) to(last((m) => on(m, id) && on(m, id).d != null)).d = p.d;
        });
        for (const i in d.frames) for (const k in d.frames[i]) { const w = of(info.now && k !== "end" ? null : last((m) => m.ops.frames[i] && k in m.ops.frames[i])).frames; w[i] = { ...w[i], [k]: d.frames[i][k] }; }
        for (const k in d.prefs) { const w = of(last((m) => m.ops.prefs && k in m.ops.prefs)); w.prefs = { ...w.prefs, [k]: d.prefs[k] }; }
        if (!empty(dir)) write(me.D, dir, tick()); const P = me.agreed(), res = { direct: !empty(dir), prop: null };
        l.forEach((m) => { const c = minus(m.ops, dir), q = part.get(m); if (!q && JSON.stringify(c) === JSON.stringify(m.ops)) return; const ops = trim(q ? join(c, q) : c, P); if (empty(ops)) { shut(m.id, "back", { P: P0 }); res.withdrawn = true; } else { me.D.props[m.id] = { ...me.D.props[m.id], at: tick(), n: (m.n || 0) + 1, ops }; if (q) res.prop = m.id; } });
        settle(P0); done(); return res;
      }
      /* da dove e da che ora si riparte sono fatti: valgono subito anche se il resto va approvato */
      if (info.now) { const w = info.was || me.view(), f = none(); for (const i in d.frames) { const { end, ...x } = d.frames[i]; if (full(x)) f.frames[i] = x; } if (!empty(f)) { const m = apply(w, f); me.change(m, { free: true, now: true, was: w }); return me.change(next, { ...info, now: false, was: m }) || { direct: true }; } }
      /* se tocca più proposte mie diventano una sola: così un cambio non resta mai a metà */
      const ids = new Set(d.rm.concat(d.put.map((p) => p.x.id))), hit = l.filter((m) => m.ops.rm.some((id) => ids.has(id)) || m.ops.put.some((q) => ids.has(q.x.id)) || Object.keys(d.frames).some((i) => m.ops.frames[i]) || (d.prefs && m.ops.prefs));
      const h = hit[0] || {}, at = tick(), id = h.id || "p" + at.toString(36) + o.me, ops = trim(hit.map((m) => m.ops).concat([d]).reduce(join), P0); hit.slice(1).forEach((m) => shut(m.id, "back", { in: id }));
      if (empty(ops)) { if (h.id) shut(id, "back", {}); done(); return { withdrawn: true }; }
      me.D.props[id] = { at, by: o.me, made: h.made || at, n: h.id ? (h.n || 0) + 1 : 0, ops, st: "open", note: info.note || h.note || "" }; tidy(); done(); return { prop: id };
    };
    me.answer = (id, ok, how, t) => { const p = me.D.props[id]; if (!p || p.st !== "open") return false; if (p.by === o.me && !(how === "insieme" && ok)) return false; const P0 = me.agreed(); if (ok) write(me.D, fit(p.ops, P0), tick()); shut(id, ok ? "ok" : "no", { who: o.me, how, P: P0, t }); if (ok) settle(P0); done(); return true; };
    me.withdraw = (id) => { const p = me.D.props[id]; if (p && p.by === o.me && p.st === "open") { shut(id, "back", {}); done(); } };
    const tidy = () => { const l = me.props().filter((p) => p.st !== "open"); l.slice(0, Math.max(0, l.length - 25)).forEach((p) => { delete me.D.props[p.id]; }); };
    me.preview = (id) => { const P = me.agreed(); return apply(P, fit(me.D.props[id].ops, P)); };
    me.heart = (id, on) => { me.D.hearts[o.me][id] = { at: tick(), on: on ? 1 : 0 }; done(); };
    me.profile = (x) => { me.D.who[o.me] = { ...(me.D.who[o.me] || {}), ...x, at: tick() }; done(); }; me.who = (p) => me.D.who[p] || null; me.rule = (v) => { me.D.rules = { at: tick(), approve: v }; done(); }; me.key = (k, v) => { me.D.keys = { ...me.D.keys, [k]: v, at: tick() }; done(); };
    me.say = (x) => { const m = { id: "m" + tick().toString(36) + o.me, at: clock, ...x }; me.msgs.push({ ...m, f: o.me }); persist(); post(m); tell("chat", null); return m; };
    const post = (m) => { const { f, ok, ...x } = m; return send("msg", { m: x }, m.id); };
    const last = () => (me.D.who[o.me] && me.D.who[o.me].seen) || 0; me.fresh = () => me.msgs.filter((m) => m.f !== o.me && (m.n || m.at > last())); me.unread = () => me.fresh().length;
    me.read = () => { if (!me.unread()) return; kept = true; me.msgs.forEach((m) => { delete m.n; }); me.profile({ seen: me.msgs[me.msgs.length - 1].at }); };
    me.pending = (mid) => { const m = me.msgs.find((v) => v.id === mid); return !!m && m.f === o.me && !m.ok; };
    /* le ore delle posizioni crescono sempre, anche se l'orologio torna indietro: così «ho smesso» arriva dopo l'ultima posizione */
    let gone = 0; me.here = (p) => { gone = Math.max(p.t, gone + 1); me.loc[o.me] = p; send("loc", { p: { ...p, t: gone } }, "", 20078); };
    me.waiting = () => out.length; me.other = other; me.save = persist;
    return me;
  }
  return { make: Sync, base, merge, planOf, diff, join, trim, fit, snap, apply, write, empty, keys, RELAYS };
});
