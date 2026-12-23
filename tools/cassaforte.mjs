/* Mette l'app sotto chiave: in uscita ci sono il guscio pubblico (ingresso/) e tutto il resto cifrato in x/.
   Uso: node tools/cassaforte.mjs CARTELLA_APP CARTELLA_USCITA [--nuova-chiave] [--segreti CARTELLA]
   CARTELLA_APP: app/ dopo tools/build.mjs, oppure quello che esce da build.mjs --pubblica. I segreti stanno in private/ e non si scrivono mai a schermo.
   Il nome di ogni file nasce dal contenuto: se non cambia il contenuto non cambia il file, e i telefoni riscaricano solo le novità.
   --nuova-chiave serve a togliere un telefono: cambia la chiave del sito e il segreto della stanza (vedi in fondo che cosa comporta). I segreti nuovi si scrivono solo dopo i controlli.
   L'app deve avere gli agganci all'ingresso (accesso.js e window.CHIAVI): li mette research/integra/p5_ingresso.mjs.
   Prima di scrivere e dopo aver scritto si ricontrolla tutto: niente testo leggibile, niente segreti, niente nomi nel guscio, ogni file si riapre. Se qualcosa non torna non si pubblica. */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), ARG = process.argv.slice(2), opz = (k) => { const i = ARG.indexOf(k); return i < 0 ? null : ARG[i + 1] || ""; };
const [app, usc] = ARG.filter((a, i) => !a.startsWith("--") && ARG[i - 1] !== "--segreti"), PRIV = path.resolve(opz("--segreti") || path.join(ROOT, "private")), NUOVA = ARG.includes("--nuova-chiave");
const basta = (...m) => { for (const x of m) console.error("ERRORE " + x); console.error("Non ho pubblicato niente."); process.exit(1); };
if (!app || !usc) basta("uso: node tools/cassaforte.mjs CARTELLA_APP CARTELLA_USCITA [--nuova-chiave]");

/* --- segreti --- */
const b64u = (b) => Buffer.from(b).toString("base64url"), sf = (f) => path.join(PRIV, f), leggi = (f) => (fs.existsSync(sf(f)) ? Buffer.from(fs.readFileSync(sf(f), "utf8").trim(), "base64url") : null), scrivi = (f, b) => { fs.mkdirSync(PRIV, { recursive: true }); fs.writeFileSync(sf(f), b64u(b)); };
let K = leggi("sito.txt"), R = leggi("stanza.txt"); const HOST = leggi("chiave.txt"), daScrivere = [], prima = fs.existsSync(sf("prima.json")) ? JSON.parse(fs.readFileSync(sf("prima.json"), "utf8")) : [];
if (!R || !HOST) basta("in private/ mancano stanza.txt o chiave.txt: li crea tools/build.mjs"); if (K && K.length !== 32) basta("private/sito.txt non contiene una chiave di 32 byte");
if (NUOVA && K) { prima.unshift({ sito: b64u(K), stanza: b64u(R), fino: new Date().toISOString() }); K = null; R = randomBytes(24); daScrivere.push(() => fs.writeFileSync(sf("prima.json"), JSON.stringify(prima.slice(0, 5), null, 1)), () => scrivi("stanza.txt", R)); }
/* senza sito.txt non si sa con che chiave è chiuso il sito già pubblicato: una nuova chiuderebbe fuori i telefoni registrati, e va deciso */
else if (!K && fs.existsSync(path.join(path.resolve(usc), "x/indice.bin")) && !NUOVA) basta("manca private/sito.txt, ma in uscita c'è già un sito chiuso con quella chiave: rimetti il file, oppure usa --nuova-chiave (vi registrate di nuovo tutti e due)");
if (!K) { K = randomBytes(32); daScrivere.push(() => scrivi("sito.txt", K)); }
const SPIEGA = ["Chiave nuova. Che cosa cambia:", "- con la chiave di prima non si apre più quello che pubblichi da qui in avanti, e non si leggono più piano e messaggi nuovi: è cambiato anche il segreto della stanza;", "- quello che un telefono aveva già scaricato può essere ancora lì dentro;",
  "- vi registrate di nuovo tutti e due: prima il tuo telefono (node tools/telefono.mjs INDIRIZZO_DEL_SITO), poi dall'app inviti l'altra persona;", "- piano, messaggi e spunte restano nei telefoni e tornano dopo la registrazione, anche se la chiave è cambiata;", "- nella scelta della passkey può comparire anche quella vecchia: si riconosce dalla data e si può cancellare dalle password del telefono."].join("\n");

/* --- cifratura: le stesse formule stanno in ingresso/sw.js e ingresso/ingresso.js --- */
const deriva = (k, info, n) => Buffer.from(hkdfSync("sha256", k, "ingresso/1", info, n || 32)), firma = (k, ...x) => { const m = createHmac("sha256", k); for (const y of x) m.update(y); return m.digest(); }, sha = (b) => createHash("sha256").update(b).digest("hex");
const chiudi = (k, iv, chi, b) => { const c = createCipheriv(`aes-${k.length * 8}-gcm`, k, iv); c.setAAD(Buffer.from(chi)); return Buffer.concat([c.update(b), c.final(), c.getAuthTag()]); };
const apri = (k, iv, chi, b) => { const c = createDecipheriv(`aes-${k.length * 8}-gcm`, k, iv); c.setAAD(Buffer.from(chi)); c.setAuthTag(b.subarray(-16)); return Buffer.concat([c.update(b.subarray(0, -16)), c.final()]); };
const NOMI = deriva(K, "nomi"), MAGIA = Buffer.from([0x89, 0x49, 0x4e, 0x31]);
/* il nome dipende da tutto quello che viene cifrato, e da lui nascono chiave e IV: la stessa coppia non tocca mai due contenuti diversi */
const nomeDi = (f, gz, b) => firma(NOMI, f, gz ? "\0z\0" : "\0-\0", b).toString("hex").slice(0, 32), chiaveDi = (x) => { const u = deriva(K, "file " + x, 44); return [u.subarray(0, 32), u.subarray(32)]; };
const indiceChiuso = (o) => { const z = gzipSync(JSON.stringify(o), { level: 9 }), iv = firma(deriva(K, "indice-iv"), z).subarray(0, 12); return Buffer.concat([MAGIA, iv, chiudi(deriva(K, "indice"), iv, "indice", z)]); };
const indiceAperto = (b, k) => { try { return b.subarray(0, 4).equals(MAGIA) ? JSON.parse(gunzipSync(apri(deriva(k || K, "indice"), b.subarray(4, 16), "indice", b.subarray(16)))) : null; } catch (e) { return null; } };

/* --- file dell'app: gli stessi che build.mjs --pubblica metterebbe in rete, tranne il vecchio sw.js --- */
const APP = path.resolve(app), OUT = path.resolve(usc); if (!fs.existsSync(path.join(APP, "index.html"))) basta(`in ${APP} non c'è index.html`);
if ([ROOT, APP, path.join(ROOT, "ingresso"), PRIV].includes(OUT) || APP.startsWith(OUT + path.sep) || OUT.startsWith(APP + path.sep)) basta("la cartella di uscita deve essere a parte");
const gira = (d) => fs.readdirSync(path.join(APP, d), { withFileTypes: true }).flatMap((f) => (f.name.startsWith(".") || ["test", "__pycache__", "node_modules"].includes(f.name) ? [] : f.isDirectory() ? gira(d + f.name + "/") : [d + f.name]));
const dentro = new Map(gira("").filter((f) => f !== "sw.js").sort().map((f) => [f, fs.readFileSync(path.join(APP, f))])), html = dentro.get("index.html").toString("utf8"), vicino = (s) => !/^([a-z]+:|\/\/|#)/i.test(s);
if (!dentro.has("data.js")) basta("manca data.js: prima va lanciato tools/build.mjs");
/* senza gli agganci il viso aprirebbe un'app che non trova le sue chiavi */
if (!/<script\b[^>]*\ssrc="accesso\.js"/.test(html) || !dentro.has("accesso.js") || !(dentro.get("app.js") || "").includes("window.CHIAVI")) basta("a questa app mancano gli agganci all'ingresso (accesso.js in index.html, window.CHIAVI in app.js): prima node research/integra/p5_ingresso.mjs CARTELLA_APP");
/* data.js è chiuso con il segreto della stanza. Dopo --nuova-chiave quello in cartella ha ancora il segreto di prima: qui si richiude con quello nuovo, senza toccare la cartella dell'app */
{ const m = /^window\.TRIP=(\{.*\});\s*$/s.exec(dentro.get("data.js").toString("utf8")), o = m && JSON.parse(m[1]), stanza = (r) => Buffer.from(hkdfSync("sha256", r, "trip-map", "programma", 32)), prova = (k, s) => { try { const b = Buffer.from(s, "base64url"); return apri(k, b.subarray(0, 12), "", b.subarray(12)); } catch (e) { return null; } };
  if (o && o.lock && !prova(stanza(R), o.lock)) { let z = null; for (const p of prima) z = z || prova(stanza(Buffer.from(p.stanza, "base64url")), o.lock); if (!z) basta("data.js è chiuso con un altro segreto della stanza: rilancia tools/build.mjs"); const iv = firma(deriva(K, "stanza-iv"), z).subarray(0, 12); o.lock = b64u(Buffer.concat([iv, chiudi(stanza(R), iv, "", z)])); dentro.set("data.js", Buffer.from("window.TRIP=" + JSON.stringify(o) + ";\n")); }
  if (o && o.blob && !prova(HOST, o.blob)) basta("la parte riservata di data.js non si apre con private/chiave.txt: rilancia tools/build.mjs"); }
const subito = new Set(["index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png"].filter((f) => dentro.has(f))); for (const m of html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) if (vicino(m[1])) subito.add(m[1]);
for (const f of [...subito].filter((x) => x.endsWith(".css") && dentro.has(x))) for (const m of dentro.get(f).toString("utf8").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (vicino(m[1])) subito.add(path.posix.join(path.posix.dirname(f), m[1]));
{ const no = [...subito].filter((f) => !dentro.has(f)); if (no.length) basta(...no.map((f) => `index.html chiede ${f}, che non c'è`)); }
const TIPI = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", webmanifest: "application/manifest+json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", woff2: "font/woff2", txt: "text/plain; charset=utf-8", mp3: "audio/mpeg", m4a: "audio/mp4", wasm: "application/wasm" };

/* --- si chiude tutto --- */
const uscita = new Map(), file = {};
for (const [f, b] of dentro) {
  const z = gzipSync(b, { level: 9 }), gz = z.length < b.length * 0.97, p = gz ? z : b, x = nomeDi(f, gz, p), [k, iv] = chiaveDi(x), c = chiudi(k, iv, x, p); uscita.set(`x/${x}.bin`, c);
  file[f] = { x, tipo: TIPI[f.split(".").pop().toLowerCase()] || "application/octet-stream", gz, byte: b.length, peso: c.length, subito: subito.has(f), lingua: (/^voci\/(?:hu-)?(it|en|zh)[-.]/.exec(f) || [])[1] };
}
/* stanza: segreto della stanza condivisa. mappa: siti di cui si conservano i pezzi già visti. pulisci: quello che l'app lasciava in chiaro prima di avere un ingresso. prima: per rileggere la memoria del telefono dopo un cambio di chiave */
const corpo = { file, stanza: b64u(R), mappa: ["tiles.openfreemap.org"], pulisci: { memoria: ["lanterna", "svq"], cache: ["bp-"] }, prima: prima.map((p) => b64u(deriva(Buffer.from(p.sito, "base64url"), "memoria"))) };
const indice = { versione: firma(deriva(K, "versione"), JSON.stringify(corpo)).toString("hex").slice(0, 10), ...corpo }; uscita.set("x/indice.bin", indiceChiuso(indice));

/* --- guscio: i file di ingresso/ più quelli neutri che prende dall'app --- */
const guscio = new Map(["index.html", "ingresso.js", "ingresso.css"].map((f) => [f, fs.readFileSync(path.join(ROOT, "ingresso", f))]));
for (const f of ["icon.svg", "icon-180.png", "icon-192.png", "icon-512.png", "fonts/archivo-latin.woff2", "vendor/firma.js"]) { if (!dentro.has(f)) basta(`al guscio serve ${f}, che nell'app non c'è`); guscio.set(f, dentro.get(f)); }
/* l'app gira nello stesso documento, quindi il guscio deve permettere quello che permette lei. La regola esatta entra in vigore allo sblocco, con la pagina vera; in quella pubblica i siti chiamati non si elencano, perché da soli direbbero dove si va */
{ const CSP = /(http-equiv="Content-Security-Policy" content=")([^"]+)"/, m = CSP.exec(html); if (!m) basta("index.html dell'app: manca la Content-Security-Policy");
  const larga = m[2].split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const [n, ...v] = d.split(/\s+/); return [n, ...new Set(v.map((x) => (/^https:\/\//.test(x) ? "https:" : /^wss:\/\//.test(x) ? "wss:" : x)))].join(" "); }).join("; ");
  if (/script-src[^;]*(https:|unsafe)/.test(larga)) basta("la Content-Security-Policy dell'app lascia entrare script di altri siti"); guscio.set("index.html", Buffer.from(guscio.get("index.html").toString("utf8").replace(CSP, (_, a) => a + larga + '"'))); }
{ const impronte = Object.fromEntries([...guscio].filter(([f]) => !/icon-(192|512)/.test(f)).map(([f, b]) => [f, sha(b).slice(0, 16)])), src = fs.readFileSync(path.join(ROOT, "ingresso", "sw.js"), "utf8"), v = sha(src + JSON.stringify(impronte)).slice(0, 10), a = /^const V = .*$/m, b = /^const GUSCIO = .*$/m; if (!a.test(src) || !b.test(src)) basta("ingresso/sw.js: non trovo le righe da riscrivere");
  guscio.set("sw.js", Buffer.from(src.replace(a, `const V = "${v}";`).replace(b, `const GUSCIO = ${JSON.stringify(impronte)};`))); }
for (const [f, b] of guscio) uscita.set(f, b); uscita.set(".nojekyll", Buffer.alloc(0));

/* --- controlli --- */
const piano = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), CONT = path.join(ROOT, "content"), cont = (f) => { try { return JSON.parse(fs.readFileSync(path.join(CONT, f), "utf8")); } catch (e) { return null; } };
const parole = new Set(["hotel", "albergo", "budapest", "ungheria", "ungherese", "hungary", "hungarian", "magyar", "danubio", "danube", "duna", "bkk", "bkkinfo", "2030", "giugno", "june", "布達佩斯", "匈牙利", "飯店"]);
{ const generiche = new Set("hotel hotels boutique residence apartman apartment apartments rooms room suites suite hostel guesthouse house the city center centre central downtown and".split(" ")), alb = (cont("places.json") || []).find((p) => p.id === "hotel") || {}, nomi = (cont("private.json") || {}).names || {};
  for (const n of [...Object.entries(alb).filter(([k]) => /^(name|addr)/.test(k)).map(([, v]) => v), ...Object.values(nomi)]) for (const w of piano(String(n || "")).split(/[^\p{L}\p{N}]+/u)) if ((w.length > 3 || (/[\u3400-\u9fff]/.test(w) && w.length > 1) || Object.values(nomi).some((x) => piano(String(x)) === w)) && !generiche.has(w) && !/^\d+$/.test(w)) parole.add(w); }
const forme = [K, R, HOST, ...prima.flatMap((p) => [p.sito, p.stanza].map((s) => Buffer.from(s, "base64url")))].flatMap((k) => [k, ...[b64u(k), k.toString("base64").replace(/=+$/, ""), k.toString("hex"), k.toString("hex").toUpperCase()].map((s) => Buffer.from(s))]);
const cifrato = /^x\/(indice|[0-9a-f]{32})\.bin$/;
/* dentro un file cifrato le lettere capitano a caso: 28 di fila leggibili non succede, e nessun byte può comparire molto più degli altri */
const leggibile = (b) => { let n = 0; for (const x of b) { n = x > 31 && x < 127 ? n + 1 : 0; if (n >= 28) return true; } if (b.length < 4096) return false; const c = new Uint32Array(256); for (const x of b) c[x]++; const m = b.length / 256, s = 7 * Math.sqrt(m) + 6; return c.some((x) => Math.abs(x - m) > s); };
function controlla(elenco, prendi, vecchi) {
  const no = []; for (const f of elenco) {
    const b = prendi(f); if (forme.some((s) => b.includes(s))) no.push(`${f}: contiene un segreto`);
    if (cifrato.test(f)) { if (leggibile(b)) no.push(`${f}: si legge qualcosa`); if (f === "x/indice.bin") { if (!indiceAperto(b)) no.push("x/indice.bin: non si riapre"); continue; } const x = f.slice(2, 34), [k, iv] = chiaveDi(x); try { apri(k, iv, x, b); } catch (e) { no.push(`${f}: non si riapre con la chiave`); } }
    else if (guscio.has(f)) { const bin = /\.(png|woff2)$/.test(f), t = " " + piano(b.toString(bin ? "latin1" : "utf8")).replace(/[^\p{L}\p{N}]+/gu, " ") + " "; for (const w of parole) if (/[\u3400-\u9fff]/.test(w) ? !bin && t.includes(w) : (!bin || w.length > 5) && t.includes(bin ? w : ` ${w} `)) no.push(`${f}: nel guscio c'è una parola che dice troppo (${w.length} lettere)`); }
    else if (f !== ".nojekyll") no.push(`${f}: non dovrebbe esserci`);
  }
  const ix = indiceAperto(prendi("x/indice.bin")); if (ix) for (const [f, b] of dentro) { const v = ix.file[f], [k, iv] = chiaveDi(v.x); let p; try { p = apri(k, iv, v.x, prendi(`x/${v.x}.bin`)); if (v.gz) p = gunzipSync(p); } catch (e) { no.push(`${f}: non si riapre`); continue; } if (!p.equals(b) || p.length !== v.byte) no.push(`${f}: riaperto non è uguale all'originale`); }
  const testo = ["index.html", "ingresso.css", "ingresso.js"].map((f) => prendi(f).toString("utf8")).join("\n"); for (const m of testo.matchAll(/(?:src|href)(?:="|: ")([\w./-]+\.\w+)"|url\(([\w./-]+)\)/g)) { const f = m[1] || m[2]; if (!guscio.has(f)) no.push(`il guscio chiede ${f}, che non c'è`); }
  if (vecchi) for (const f of elenco) if (!uscita.has(f) && !vecchi.has(f)) no.push(`${f}: avanzo di una pubblicazione precedente`); return no;
}
{ const no = controlla([...uscita.keys()], (f) => uscita.get(f)); if (no.length) basta(...no.slice(0, 20)); }

/* --- scrittura. I file della versione appena superata restano un giro: chi ha l'app aperta in questo momento finisce di scaricarli --- */
const gira2 = (d) => (fs.existsSync(path.join(OUT, d)) ? fs.readdirSync(path.join(OUT, d), { withFileTypes: true }).flatMap((f) => (f.name.startsWith(".") && f.name !== ".nojekyll" ? [] : f.isDirectory() ? gira2(d + f.name + "/") : [d + f.name])) : []).filter((f) => f !== "CNAME");
const era = gira2(""), strani = era.filter((f) => !uscita.has(f) && !cifrato.test(f)); if (strani.length) basta(`in ${OUT} ci sono file che non c'entrano, toglili o scegli una cartella vuota: ${strani.slice(0, 5).join(", ")}`);
const primo = era.includes("x/indice.bin") ? indiceAperto(fs.readFileSync(path.join(OUT, "x/indice.bin"))) : null, superati = new Set(primo && primo.versione !== indice.versione ? Object.values(primo.file).map((v) => `x/${v.x}.bin`) : era.includes("x/indice.bin") && primo ? era.filter((f) => cifrato.test(f)) : []);
for (const f of daScrivere) f();
let nuovi = 0, tolti = 0; for (const [f, b] of uscita) { const p = path.join(OUT, f); if (fs.existsSync(p) && fs.readFileSync(p).equals(b)) continue; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); nuovi++; } for (const f of era) if (!uscita.has(f) && !superati.has(f)) { fs.rmSync(path.join(OUT, f)); tolti++; }
{ const no = controlla(gira2(""), (f) => fs.readFileSync(path.join(OUT, f)), superati); if (no.length) basta(...no.slice(0, 20)); }
const mb = (l) => (l.reduce((n, v) => n + v.peso, 0) / 1048576).toFixed(1).replace(".", ",") + " MB", tutti = Object.values(file); if (NUOVA) console.log(SPIEGA + "\n");
console.log(`Pronto da pubblicare: ${OUT}\n${tutti.length} file dell'app sotto chiave (${mb(tutti)}, ${mb(tutti.filter((v) => v.subito))} per partire), versione ${indice.versione}. Scritti ${nuovi}, tolti ${tolti}. Controlli passati.`);
