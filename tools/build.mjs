/* Costruisce i dati dell'app.  Uso: node build.mjs [cartella contenuti] [cartella app] [--show] [--prova] [--pubblica CARTELLA]
   Legge places.json, travel.json, plan.json, pack.json, private.json; scrive data.js, manifest, sw.js.
   La parte riservata viene cifrata (AES-GCM); la chiave e il segreto della stanza restano in private/, mai dentro l'app.
   Con un errore non scrive niente e finisce con codice 1; con --prova gli errori nei contenuti si segnalano ma si scrive lo stesso.
   --pubblica copia in CARTELLA solo i file da mettere in rete: in rete non va mai la cartella del progetto. */
import { createRequire } from "node:module";
import { webcrypto as wc, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ARG = process.argv.slice(2), PROVA = ARG.includes("--prova"), PUB = ARG.includes("--pubblica") ? ARG[ARG.indexOf("--pubblica") + 1] || "" : null, DIR = ARG.filter((a, i) => !a.startsWith("--") && ARG[i - 1] !== "--pubblica");
const SRC = path.resolve(DIR[0] || path.join(ROOT, "content"));
const APP = path.resolve(DIR[1] || path.join(ROOT, "app"));
const read = (f, d) => (fs.existsSync(path.join(SRC, f)) ? JSON.parse(fs.readFileSync(path.join(SRC, f), "utf8")) : d);
const { create } = createRequire(import.meta.url)(path.join(ROOT, "app", "engine.js"));
const die = (m) => { console.error("ERRORE " + m); process.exitCode = 1; };

const places = read("places.json"), travel = read("travel.json"), plan = read("plan.json"), pack = read("pack.json", { it: [], en: [], zh: [] }), priv = read("private.json", null);
const CATS = ["terme", "segreti", "mangiare", "bere", "vista", "esperienza", "cultura", "noi", "giro", "base"], ROLES = ["colazione", "pranzo", "merenda", "cena", "dopocena"];

/* l'ospite non deve leggere quanto costano i pasti: niente importi nei testi dei posti dove si mangia o si beve, in nessuna lingua. «Contanti in fiorini» va bene, «8.450 Ft», «dieci euro» e «每人 25 歐» no */
const NUM = "(?:\\d+(?:[.,'’\\s]\\d{3})*(?:[.,]\\d{1,2})?(?:\\s?(?:k|mila))?|[一二三四五六七八九十百千萬兩幾]+|\\b(?:un|una?o|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|dodici|quindici|venti|trenta|quaranta|cinquanta|sessanta|cento|mille|\\w+mila|poch[ie]|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty|(?:a )?hundred|(?:a )?thousand|few|couple of))\\s*";
const PRICE = [new RegExp(NUM + "(?:€|(?:eur|euros?|huf|fiorin[oi]|forints?)\\b|歐元|歐|福林|元|塊錢)", "i"), /\d\s*Ft\b|\bFt\s*\d/, /(?:€|\b(?:eur|euro|huf))\s*\d/i, /\d\s*(?:a testa|a persona|each\b|per person|per head|每人|一個人)/i, /每人\s*(?:約|大約|大概)?\s*\d+(?!\s*[份杯個道種盤碗張])/, /(?:\bcost[aio](?:no)?\b|\bprezz[oi]\b|\bprices?\b|\bcosts?\b|價格|價位|花費)[^\d.;。]{0,14}\d/i], priced = (s) => PRICE.some((r) => r.test(s));
const FOOD = ["mangiare", "bere", "noi"];

/* --- controlli sui contenuti --- */
const ids = new Set(), ns = new Set();
for (const p of places) {
  const w = "luogo " + p.id;
  if (ids.has(p.id)) die(w + ": id doppio"); ids.add(p.id);
  if (!(p.n >= 0 && p.n < 1296) || ns.has(p.n)) die(w + ": numero mancante o doppio"); ns.add(p.n);
  if (!CATS.includes(p.cat)) die(w + ": categoria " + p.cat);
  if (!p.hidden && !p.far && (p.lat < 47.35 || p.lat > 47.7 || p.lon < 18.85 || p.lon > 19.3)) die(w + ": coordinate fuori Budapest");
  if (p.starts ? p.starts.length !== 4 : !Array.isArray(p.open) || p.open.length !== 4) die(w + ": servono quattro giorni di orari");
  for (const o of p.open || []) for (const x of o || []) if (!(x[0] >= 0 && x[1] > x[0] && x[1] <= 1800)) die(w + ": orario impossibile " + JSON.stringify(x));
  for (const r of p.meal || []) if (!ROLES.includes(r)) die(w + ": pasto " + r);
  if (!(p.dur >= 10)) die(w + ": durata");
  if (!p.hidden) for (const l of PROVA ? ["it", "en"] : ["it", "en", "zh"]) { if (!p[l] || !p[l].why) die(w + ": manca il testo " + l); if (/[—–]/.test(JSON.stringify(p[l]))) die(w + ": lineetta lunga nel testo " + l); }
  for (const u of [p.site, p.book && p.book.url]) if (u && !/^https:\/\//.test(u)) die(w + ": link non sicuro " + u);
  const eats = p.meal || FOOD.includes(p.cat); if (eats && p.two != null) die(w + ": il prezzo dei pasti va in private.json");
  if (eats) for (const [k, v] of Object.entries({ ...p, ...p.book })) if ((/^(name|loc$|it$|en$|zh$)/.test(k)) && v && priced(JSON.stringify(v))) die(w + ": nel testo " + k + " c'è il prezzo di un pasto, e lo legge anche l'ospite");
}
if (JSON.stringify(travel.ids) !== JSON.stringify(places.map((p) => p.id))) die("travel.json non corrisponde ai luoghi: rilancia travel_matrix.py");

/* --- il piano consigliato deve stare in piedi --- */
const full = places.map((p) => ({ ...p, two: priv && priv.two[p.id] != null ? priv.two[p.id] : p.two }));
const E = create({ places: full, travel });
const hm = (t) => String(Math.floor((t % 1440) / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
plan.days.forEach((d, i) => {
  for (const x of d) if (!ids.has(x.id)) die(`piano, giorno ${i}: ${x.id} non esiste`);
  const r = E.dayPlan(plan, i);
  if (r.dropped.length) die(`piano, giorno ${i}: non ci stanno ${r.dropped.join(", ")}`);
  if (ARG.includes("--show")) {
    console.log(`\nGIORNO ${i + 1}  strada ${r.travel} min, libero ${r.free || 0} min, rientro ${hm(r.home)}${r.tight ? " (accorciato)" : ""}`);
    for (const s of r.stops) console.log(`  ${hm(s.start)}-${hm(s.end)}  ${s.leg.mode} ${s.leg.min}'${s.wait > 0 ? " attesa " + s.wait : ""}  ${E.P[s.id].name}${s.item.as ? " [" + s.item.as + "]" : ""}`);
  }
});
if (priv) for (const k of [...Object.keys(priv.two), ...Object.keys(priv.pay || {})]) if (!ids.has(k)) die("private.json: " + k + " non esiste");
const c = E.costs(plan);

/* --- uscita --- */
/* come paga chi invita: parole sue, chiuse con i prezzi. Negli altri file non devono comparire */
if (priv) priv.say = { it: { scala: "Con Paylater", direct: "Diretto", inst: "tre rate da {}" }, en: { scala: "With Paylater", direct: "Direct", inst: "three payments of {}" }, zh: { scala: "用 Paylater", direct: "直接購買", inst: "分三期，每期 {}" } };
fs.mkdirSync(path.join(ROOT, "private"), { recursive: true }); { const rf = path.join(ROOT, "private", "stanza.txt"); if (!fs.existsSync(rf)) fs.writeFileSync(rf, randomBytes(24).toString("base64url")); }
let blob = null;
if (priv) {
  const dir = path.join(ROOT, "private"), kf = path.join(dir, "chiave.txt");
  fs.mkdirSync(dir, { recursive: true });
  const b64 = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (!fs.existsSync(kf)) fs.writeFileSync(kf, b64(randomBytes(16)));
  const key = Buffer.from(fs.readFileSync(kf, "utf8").trim(), "base64url"), iv = randomBytes(12);
  const k = await wc.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  blob = b64(Buffer.concat([iv, Buffer.from(await wc.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(priv))))]));
}
/* anche il resto si apre solo con il link personale: chi trova la pagina per caso non deve leggere date, albergo e programma */
const b64u = (b) => Buffer.from(b).toString("base64url"), room = fs.readFileSync(path.join(ROOT, "private", "stanza.txt"), "utf8").trim(), te = new TextEncoder(), iv2 = randomBytes(12);
const k2 = await wc.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: te.encode("trip-map"), info: te.encode("programma") }, await wc.subtle.importKey("raw", Buffer.from(room, "base64url"), "HKDF", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
plan.v = Math.floor(Date.now() / 1000); /* versione del piano consigliato: i telefoni seguono la più recente, tranne che per quello che hanno cambiato loro */
/* questi file dicono dove dormite: il loro testo viaggia dentro i dati cifrati e in rete il file non c'è */
const CHIUSI = ["vendor/foto-facciate.txt"], cred = CHIUSI.filter((f) => fs.existsSync(path.join(APP, f))).map((f) => fs.readFileSync(path.join(APP, f), "utf8").trim()).join("\n\n") || undefined;
const plain = gzipSync(JSON.stringify({ places, travel, plan, pack, cred, days: ["2030-06-01", "2030-06-02", "2030-06-03", "2030-06-04"] }), { level: 9 }), lock = b64u(Buffer.concat([iv2, Buffer.from(await wc.subtle.encrypt({ name: "AES-GCM", iv: iv2 }, k2, plain))]));
const out = "window.TRIP=" + JSON.stringify({ lock, blob }) + ";\n";
const made = { "data.js": out, "manifest.webmanifest": JSON.stringify({ name: "Budapest", short_name: "Budapest", start_url: "./", scope: "./", display: "standalone", background_color: "#f3f5f1", theme_color: "#f3f5f1", icons: [{ src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] }) };

/* --- file dell'app ---
   In rete va tutto quello che c'è in app/, tranne le prove. Un file nuovo entra da solo: SUBITO se lo apre index.html (o un suo foglio di stile), DOPO in tutti gli altri casi */
const walk = (d) => fs.readdirSync(path.join(APP, d), { withFileTypes: true }).flatMap((f) => (f.name.startsWith(".") || ["test", "__pycache__", "node_modules"].includes(f.name) ? [] : f.isDirectory() ? walk(d + f.name + "/") : CHIUSI.includes(d + f.name) ? [] : [d + f.name]));
const files = [...new Set([...walk(""), ...Object.keys(made)])].filter((f) => f !== "sw.js").sort(), bytes = (f) => (made[f] != null ? Buffer.from(made[f]) : fs.readFileSync(path.join(APP, f))), text = (f) => bytes(f).toString("utf8"), html = text("index.html"), near = (s) => !/^([a-z]+:|\/\/|#)/i.test(s);
const now = new Set(["index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png"]); for (const m of html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) if (near(m[1])) now.add(m[1]);
for (const f of [...now].filter((x) => x.endsWith(".css") && files.includes(x))) for (const m of text(f).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (near(m[1])) now.add(path.posix.join(path.posix.dirname(f), m[1]));
for (const f of now) if (!files.includes(f)) die("index.html chiede " + f + ", che non c'è: l'app non potrebbe partire senza rete");

/* gli indirizzi che l'app chiama devono essere permessi dalla Content-Security-Policy di index.html, altrimenti il servizio si ferma senza dire niente. LINK: quelli che si aprono soltanto */
const LINK = ["github.com", "polyhaven.com", "www.google.com", "maps.apple.com", "translate.google.com", "wa.me", "bkk.hu", "transitous.org", "openfreemap.org", "open-meteo.com", "www.openstreetmap.org", "dataspace.copernicus.eu", "developer.tomtom.com", "www.w3.org", "huggingface.co"], csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
if (!csp) die("index.html: manca la Content-Security-Policy"); else for (const f of files.filter((x) => /^[^/]+\.js$/.test(x) && x !== "data.js")) for (const m of new Set([...text(f).matchAll(/\b(?:https|wss):\/\/[a-z0-9.-]+\w/gi)].map((x) => x[0].toLowerCase()))) if (!LINK.includes(m.replace(/^\w+:\/\//, "")) && !csp.split(/[\s;]+/).includes(m)) die(`${f}: ${m} non è nella Content-Security-Policy di index.html, la chiamata verrebbe bloccata (se è solo un collegamento va in LINK, in build.mjs)`);
if (/<script(?![^>]*\ssrc=)|\son\w+\s*=/i.test(html)) die("index.html: codice scritto dentro la pagina, la Content-Security-Policy lo blocca");

/* --- niente di riservato fuori dalla parte cifrata: le due chiavi, il nome dell'albergo, i prezzi dei pasti. Qui non si scrive mai che cosa si è trovato, solo dove --- */
const plainOf = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), GEN = new Set("hotel hotels budapest boutique residence residences apartman apartmanok apartment apartments rooms room suites suite hostel panzio szalloda guesthouse house haz inn the city center centre central downtown by and in".split(" "));
const keysIn = [...(priv ? [fs.readFileSync(path.join(ROOT, "private", "chiave.txt"), "utf8").trim()] : []), room].flatMap((k) => { const b = Buffer.from(k, "base64url"); return [k, b.toString("base64").replace(/=+$/, ""), b.toString("hex"), b.toString("hex").toUpperCase()]; });
const hotel = places.find((p) => p.id === "hotel") || {}, names = Object.entries(hotel).filter(([k, v]) => /^name/.test(k) && v).flatMap(([, v]) => { const s = plainOf(v).replace(/飯店|酒店|旅館|旅店|布達佩斯/g, " ").trim(), own = s.split(/\s+/).filter((w) => w && !GEN.has(w)).join(" "), cjk = /[\u3400-\u9fff]/.test(own); return own.length >= (cjk ? 2 : 4) ? [own] : []; }).concat(String(hotel.addr || "").split(",").map(plainOf).filter((s) => s.length >= 8 && /\d/.test(s) && /\p{L}{3}/u.test(s)));
const meals = priv ? Object.entries(priv.two).flatMap(([id, v]) => [].concat(typeof v === "object" ? Object.values(v) : v).map((n) => new RegExp("[\"'`]?\\b" + id + "\\b[\"'`]?\\s*[:,=]\\s*(?:\\{[^{}]*?\\b)?" + n + "\\b"))) : [], bills = priv ? Object.values(priv.pay || {}).flat().map((x) => x.url).filter(Boolean) : [], spots = priv ? places.filter((p) => priv.two[p.id] != null).flatMap((p) => [p.name, p.name_en, p.name_zh]).filter((n) => n && n.length > 3) : [];
const leaks = []; for (const f of files) {
  const b = bytes(f), say = (m) => leaks.push(`${f}: ${m}`); if (keysIn.some((k) => b.includes(k))) say("c'è una delle due chiavi"); const t = b.toString("utf8"), bin = /\.(bin|png|jpg|webp|woff2)$/.test(f), s = " " + (bin ? t.toLowerCase() : plainOf(t)) + " ";
  if (names.some((n) => (/[\u3400-\u9fff]/.test(n) ? s.includes(n) : s.includes(" " + n + " ")))) /^voci\//.test(f) ? console.warn("AVVISO " + f + ": nomina l'albergo, va in rete solo cifrato") : say("c'è il nome o l'indirizzo dell'albergo"); if (bin) continue; if (/Paylater/i.test(t)) say("c'è il modo in cui paga chi invita");
  if (meals.some((r) => r.test(t)) || bills.some((u) => t.includes(u)) || spots.some((n) => { for (let i = t.indexOf(n); i >= 0; i = t.indexOf(n, i + 1)) if (priced(t.slice(Math.max(0, i - 60), i + n.length + 60))) return true; return false; })) say("c'è il prezzo di un pasto");
}
/* le coordinate dell'albergo dicono dov'è quanto il nome: per ora si avvisa soltanto */
if (hotel.lon) { const [x, y] = [hotel.lon, hotel.lat].map((v) => v.toFixed(5).slice(0, 6).replace(".", "\\.") + "\\d*"), at = new RegExp(`${x}\\s*,\\s*${y}|${y}\\s*,\\s*${x}`); for (const f of files) if (/\.(js|css|html|svg)$/.test(f) && at.test(text(f))) console.warn("AVVISO " + f + ": ci sono le coordinate dell'albergo"); }
if (leaks.length) { for (const m of leaks) console.error("ERRORE " + m); console.error("Non ho scritto niente: " + (leaks.length === 1 ? "questo file finirebbe" : "questi file finirebbero") + " in rete, leggibile da chiunque."); process.exit(1); }
if (process.exitCode && !PROVA) { console.error("Non ho scritto niente: prima vanno corretti gli errori."); process.exit(1); }

/* --- senza rete e versioni nuove ---
   sw.js tiene l'elenco dei file con la loro impronta: una versione nuova si scarica tutta, si controlla, e solo quando è completa aspetta che chi usa l'app dica di ricaricare */
const mark = (l) => JSON.stringify(Object.fromEntries(l.map((f) => [f, createHash("sha256").update(bytes(f)).digest("hex").slice(0, 16)])));
const body = `MAP = "bp-map";
/* SUBITO: si scarica all'installazione. DOPO: file grandi o che servono di rado, si tengono dal primo uso */
const SUBITO = ${mark([...now].filter((f) => files.includes(f)))};
const DOPO = ${mark(files.filter((f) => !now.has(f) && !f.endsWith(".txt")))};
const ALL = new Map(Object.entries({ ...SUBITO, ...DOPO })), abs = (f) => new URL(f, self.registration.scope).href;
/* una copia vale solo con l'impronta giusta: dopo una pubblicazione la rete può dare ancora per un po' i file vecchi, e due versioni insieme non funzionano */
const seal = async (r, h) => { const b = await r.arrayBuffer(), d = new Uint8Array(await crypto.subtle.digest("SHA-256", b)); return Array.from(d.slice(0, 8), (x) => x.toString(16).padStart(2, "0")).join("") === h ? new Response(b, { headers: { "content-type": r.headers.get("content-type") || "application/octet-stream", "x-impronta": h } }) : null; };
const get = async (f, h) => { for (const [q, cache] of [["", "default"], ["", "reload"], ["?v=" + h, "reload"]]) { const r = await fetch(abs(f) + q, { cache }), s = r.ok && (await seal(r, h)); if (s) return s; } throw new Error("di un'altra versione: " + f); };
const old = async (f, h) => { for (const k of await caches.keys()) if (k.startsWith("bp-") && k !== V && k !== MAP) { const r = await (await caches.open(k)).match(abs(f)); if (r && r.headers.get("x-impronta") === h) return r; } return null; };
self.addEventListener("install", (e) => e.waitUntil((async () => {
  const c = await caches.open(V);
  try { await Promise.all(Object.entries(SUBITO).map(async ([f, h]) => c.put(abs(f), (await old(f, h)) || (await get(f, h))))); for (const f in DOPO) { const r = await old(f, DOPO[f]); if (r) await c.put(abs(f), r); } } catch (x) { await caches.delete(V); throw x; }
  if (!self.registration.active) await self.skipWaiting();
})()));
self.addEventListener("message", (e) => { if (e.data === "vai") self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("bp-") && x !== V && x !== MAP).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return; const u = new URL(e.request.url), base = new URL(self.registration.scope).pathname;
  if (u.origin === location.origin) {
    const f = u.pathname.startsWith(base) ? u.pathname.slice(base.length) || "index.html" : "", h = ALL.get(f); if (!h) return;
    e.respondWith(caches.open(V).then(async (c) => { const hit = await c.match(abs(f)); if (hit) return hit; const r = await fetch(e.request).catch(() => Response.error()); if (r.status === 200) { const k = r.clone(); e.waitUntil(seal(k, h).then((s) => s && c.put(abs(f), s)).catch(() => {})); } return r; })); return;
  }
  if (u.hostname === "tiles.openfreemap.org") e.respondWith(caches.open(MAP).then(async (c) => {
    const hit = await c.match(e.request); if (hit) return hit;
    const r = await fetch(e.request).catch(() => Response.error()); if (r.ok) { c.put(e.request, r.clone()); const k = await c.keys(); if (k.length > 900) for (const x of k.slice(0, 150)) c.delete(x); }
    return r;
  }));
});
`, ver = createHash("sha256").update(body).digest("hex").slice(0, 10);
made["sw.js"] = `/* L'app parte anche senza rete; le parti di mappa già viste restano disponibili. Questo file lo scrive tools/build.mjs. */\nconst V = "bp-${ver}", ${body}`;
for (const f in made) fs.writeFileSync(path.join(APP, f), made[f]);

/* --- pubblicazione: una cartella con i soli file dell'app --- */
if (PUB != null) {
  const dst = path.resolve(PUB || "."), all = [...files, "sw.js"], has = PUB && fs.existsSync(dst) ? fs.readdirSync(dst, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(dst, path.join(f.parentPath || f.path, f.name)).replace(/\\/g, "/")).filter((f) => !f.startsWith(".") && f !== "CNAME") : [], odd = has.filter((f) => !all.includes(f));
  if (!PUB) die("--pubblica vuole il nome di una cartella"); else if (PROVA) die("--pubblica non va insieme a --prova"); else if (dst === ROOT || APP === dst || APP.startsWith(dst + path.sep)) die("--pubblica vuole una cartella a parte"); else if (odd.length) die(`in ${dst} ci sono file che non fanno parte dell'app, toglili o scegli una cartella vuota: ${odd.slice(0, 5).join(", ")}`);
  else { for (const f of all) { fs.mkdirSync(path.dirname(path.join(dst, f)), { recursive: true }); fs.copyFileSync(path.join(APP, f), path.join(dst, f)); } console.log(`${all.length} file pronti da pubblicare in ${dst}`); }
}
console.log(`\n${places.filter((p) => !p.hidden).length} luoghi, data.js ${Math.round(out.length / 1024)} KB, versione ${ver}`);
console.log(`costi del piano: chi invita ${Math.round(c.host)} EUR (pasti ${Math.round(c.treat)}), ospite ${Math.round(c.guest)} EUR`);
