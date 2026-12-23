/* Chi entra e da quale telefono. Sta dentro l'app: chi invita crea l'invito, confronta il numero e decide; tutti e due possono bloccare subito.
   La parte che approva (Approva) la usa anche tools/telefono.mjs, dal computer. Il resto del protocollo sta in ingresso/ingresso.js.
   Accesso.init(ctx), panel(elemento), pending(fn), invite(), lock(), devices() */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.Accesso = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  /* <canale> questo pezzo è uguale in ingresso/ingresso.js e in app/accesso.js: messaggi cifrati su ripetitori pubblici, con chiavi che nascono dall'invito */
  const SU = crypto.subtle, te = new TextEncoder(), td = new TextDecoder(), caso = (n) => crypto.getRandomValues(new Uint8Array(n)), EC = { name: "ECDH", namedCurve: "P-256" };
  const RIPETITORI = ["wss://relay.primal.net", "wss://nos.lol", "wss://nostr.mom", "wss://relay.damus.io", "wss://offchain.pub"];
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""), b64 = (u) => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const un64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), sha = async (u) => new Uint8Array(await SU.digest("SHA-256", u));
  const unisci = (...l) => { const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };
  const nasce = async (seme, sale, info, bit) => new Uint8Array(await SU.deriveBits({ name: "HKDF", hash: "SHA-256", salt: typeof sale === "string" ? te.encode(sale) : sale, info: te.encode(info) }, await SU.importKey("raw", seme, "HKDF", false, ["deriveBits"]), bit));
  const aes = (k) => SU.importKey("raw", k, "AES-GCM", false, ["encrypt", "decrypt"]);
  const sigilla = async (k, dati, chi) => { const iv = caso(12); return unisci(iv, new Uint8Array(await SU.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(chi) }, k, dati))); };
  const dissigilla = async (k, u, chi) => new Uint8Array(await SU.decrypt({ name: "AES-GCM", iv: u.slice(0, 12), additionalData: te.encode(chi) }, k, u.slice(12)));
  /* dallo scambio nascono il numero da confrontare e due chiavi, una per direzione. d, nd: telefono nuovo; a, na: chi approva */
  async function patto(priv, loro, t, d, nd, a, na) {
    const z = new Uint8Array(await SU.deriveBits({ name: "ECDH", public: await SU.importKey("raw", loro, EC, false, []) }, priv, 256)), s = await sha(unisci(te.encode("ingresso/1"), t, d, nd, a, na)), v = new DataView((await sha(unisci(te.encode("numero"), s))).buffer);
    return { numero: String(v.getBigUint64(0) % 1000000n).padStart(6, "0"), consegna: await aes(await nasce(z, s, "consegna", 256)), conferma: await aes(await nasce(z, s, "conferma", 256)) };
  }
  /* o: scade, rete(n), ripetitori, WebSocket, passo. su(m): messaggio arrivato, già decifrato */
  async function Canale(t, o, su) {
    const s = "ingresso/1 invito", busta = await aes(await nasce(t, s, "busta", 256)), sk = await nasce(t, s, "firma", 256), tag = await nasce(t, s, "indirizzo", 128), firma = (typeof self !== "undefined" ? self : globalThis).Schnorr, pk = hex(firma.pub(sk));
    const WS = o.WebSocket || WebSocket, me = { vivi: 0 }, fuori = new Map(), visti = new Set(), socks = (o.ripetitori || RIPETITORI).map((u) => ({ u, n: 0 })), ok1 = (w) => w && w.readyState === 1, chiede = (w) => w.send(JSON.stringify(["REQ", "i", { authors: [pk], kinds: [30078], limit: 100 }])); let stop = false, ora = 0, sveglie = [];
    const conta = () => { const n = socks.filter((x) => ok1(x.ws)).length; if (n !== me.vivi) { me.vivi = n; if (o.rete && !stop) o.rete(n); } };
    async function leggi(e) { if (!e || e.pubkey !== pk || typeof e.content !== "string" || e.content.length > 8000 || visti.has(e.content)) return; visti.add(e.content); let m; try { m = JSON.parse(td.decode(await dissigilla(busta, un64(e.content), "busta"))); } catch (x) { return; } if (!stop && m && typeof m === "object") su(m); }
    const arrivato = () => { if ([...fuori.values()].every((f) => f.ok)) { sveglie.forEach((f) => f(true)); sveglie = []; } };
    /* ogni passo ha il suo indirizzo: il ripetitore lo conserva, così le due persone non devono essere collegate nello stesso momento. La chiusura (passo 0) dura due giorni anche se l'invito è già scaduto */
    me.manda = async (q, p, x) => {
      const d = hex(await sha(unisci(tag, te.encode(q + "." + p)))).slice(0, 32); ora = Math.max(Math.floor(Date.now() / 1000), ora + 1);
      const e = { pubkey: pk, created_at: ora, kind: 30078, tags: [["d", d], ["expiration", String(Math.floor((p ? o.scade : Math.max(o.scade, Date.now() + 1728e5)) / 1000) + 3600)]], content: b64(await sigilla(busta, te.encode(JSON.stringify({ q, p, ...x })), "busta")) }, id = await sha(te.encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])));
      e.id = hex(id); e.sig = hex(await firma.sign(id, sk)); if (stop) return; fuori.set(d, { e, ok: 0, no: new Set() }); socks.forEach((w) => { if (ok1(w.ws)) w.ws.send(JSON.stringify(["EVENT", e])); });
    };
    /* tutti quelli collegati hanno detto di no: succede quando data e ora del telefono sono sbagliate */
    me.respinto = () => me.vivi > 0 && [...fuori.values()].some((f) => !f.ok && f.no.size >= me.vivi);
    /* vero quando almeno un ripetitore ha preso tutto, falso se passa il tempo */
    me.arrivato = (ms) => new Promise((si) => { sveglie.push(si); setTimeout(() => si(false), ms); arrivato(); });
    function apri(w) {
      if (stop || (w.ws && w.ws.readyState < 2)) return; let ws; try { ws = w.ws = new WS(w.u); } catch (e) { return dopo(w); }
      ws.onopen = () => { w.n = 0; chiede(ws); for (const f of fuori.values()) ws.send(JSON.stringify(["EVENT", f.e])); conta(); };
      ws.onmessage = (m) => { if (typeof m.data !== "string" || m.data.length > 20000) return; let d; try { d = JSON.parse(m.data); } catch (e) { return; } if (d[0] === "EVENT") leggi(d[2]); else if (d[0] === "OK") { for (const f of fuori.values()) if (f.e.id === d[1]) { if (d[2]) f.ok++; else f.no.add(w.u); } if (d[2]) arrivato(); else if (o.rete && !stop) o.rete(me.vivi); } };
      ws.onclose = () => { conta(); dopo(w); }; ws.onerror = () => { try { ws.close(); } catch (e) { /* già chiuso */ } };
    }
    const dopo = (w) => { if (stop) return; clearTimeout(w.t); w.n = Math.min(w.n + 1, 5); w.t = setTimeout(() => apri(w), Math.min(30000, 1500 * 2 ** (w.n - 1)) * (o.passo || 1)); };
    /* si richiede tutto da capo ogni tanto: qualche ripetitore lascia cadere gli ascolti senza dirlo */
    const giro = setInterval(() => socks.forEach((w) => { if (ok1(w.ws)) chiede(w.ws); }), 20000 * (o.passo || 1)); if (giro.unref) giro.unref();
    me.sveglia = () => socks.forEach((w) => { if (!w.ws || w.ws.readyState > 1) { clearTimeout(w.t); w.n = 0; apri(w); } });
    me.fine = () => { stop = true; clearInterval(giro); sveglie.forEach((f) => f(false)); sveglie = []; socks.forEach((w) => { clearTimeout(w.t); try { w.ws.close(); } catch (e) { /* mai aperto */ } }); };
    socks.forEach(apri); return me;
  }
  /* </canale> */

  /* --- chi approva ---
     fasi di un invito: aperto (nessuno ancora), visto (un telefono ha chiesto), numero (da confrontare), approvato (la chiave è partita), usato, chiuso (perche: no, due, scaduto, annullato, lasciato, strano).
     o: memoria {get, set}, su(invito), entrato(telefono: alla consegna della chiave con come vuoto, poi di nuovo alla conferma), consegna(chiave, chi, ruolo), e quello che serve al canale */
  const GIORNI2 = 1728e5, VIVE = ["aperto", "visto", "numero", "approvato"];
  function Approva(o) {
    const me = { inv: o.memoria.get() || null }; let c = null, oc = null, P = null, tempo = 0, avuti = {}, coda = Promise.resolve(), ridico = false;
    /* un passo alla volta: messaggi, tocchi e scadenze non si accavallano */
    const scheda = (come) => { const v = me.inv; if (o.entrato) o.entrato({ id: v.q, nome: v.nome, ruolo: v.ruolo, data: Date.now(), come }); }, fila = (f) => { const p = coda.then(f); coda = p.catch(() => {}); return p; }, salva = () => o.memoria.set(me.inv), dillo = () => { if (o.su) o.su(me.inv); };
    const accordo = async (v) => patto(await SU.importKey("jwk", v.jwk, EC, false, ["deriveBits"]), un64(v.d), un64(v.t), un64(v.d), un64(v.nd), un64(v.a), un64(v.na)), netto = (s) => String(s || "").replace(/[^\p{L}\p{N} ().,'_-]/gu, "").trim().slice(0, 40) || "?";
    me.vivo = () => !!me.inv && VIVE.includes(me.inv.fase);
    /* dopo il sì l'invito non scade più a metà: resta tutto il tempo che serve all'altro per attivare il viso */
    const fino = (v) => (v.fase === "approvato" && v.fino) || v.scade, scadenza = (v) => { clearTimeout(tempo); tempo = setTimeout(() => fila(() => (me.inv === v && me.vivo() ? chiudi("scaduto") : null)), Math.max(0, fino(v) - Date.now())); if (tempo.unref) tempo.unref(); };
    /* approvare senza rete si può, ma la chiave parte quando la rete torna: finché nessun ripetitore l'ha presa lo si dice */
    const partita = (k, v) => k.arrivato(60000 * (o.passo || 1)).then((si) => { if (k !== c || me.inv !== v || v.fase !== "approvato" || v.partita) return; if (!si) return partita(k, v); v.partita = true; salva(); dillo(); });
    /* una chiusura decisa senza rete si ripete finché qualcuno non l'ha presa: chi ha il link in mano deve saperlo */
    const saputo = (r) => { if (me.inv && me.inv.resti) { me.inv.resti = me.inv.resti.filter((x) => x.t !== r.t); salva(); } };
    async function rimanda() {
      if (ridico || !me.inv || !(me.inv.resti || []).length) return; ridico = true;
      try { for (const r of [...me.inv.resti]) { if (Date.now() > r.scade + GIORNI2) { saputo(r); continue; } const k = await Canale(un64(r.t), { ...o, rete: null, scade: r.scade }, () => {}); await k.manda("", 0, r.x); if (await k.arrivato(15000 * (o.passo || 1))) saputo(r); k.fine(); } } finally { ridico = false; }
    }
    async function ascolta() {
      const v = me.inv; avuti = {}; P = null; oc = { ...o, scade: fino(v) }; c = await Canale(un64(v.t), oc, (m) => { fila(() => (me.inv === v ? arriva(m) : null)).catch(() => { /* messaggio fatto male */ }); });
      scadenza(v);
    }
    /* un invito chiuso lo dice anche ai ripetitori, così chi apre il link dopo sa subito che non vale più */
    async function chiudi(perche, tranne) {
      const v = me.inv, k = c, x = { perche, ...(tranne ? { tranne } : {}) }, r = { t: v.t, scade: v.scade, x }; c = null; clearTimeout(tempo); v.fase = perche === "usato" ? "usato" : "chiuso"; v.perche = perche; delete v.jwk; delete v.c; if (k) v.resti = (v.resti || []).concat([r]).slice(-6); salva();
      if (k) { await k.manda("", 0, x); k.arrivato(10000 * (o.passo || 1)).then((si) => { if (si) saputo(r); setTimeout(k.fine, 300); }); } dillo();
    }
    async function arriva(m) {
      const v = me.inv; if (!me.vivo() || ![1, 3, 5, 6].includes(m.p) || !/^[0-9a-f]{16}$/.test(m.q) || (!avuti[m.q] && Object.keys(avuti).length > 8)) return;
      if (m.p === 1 && hex(un64(m.h).slice(0, 8)) !== m.q) return; (avuti[m.q] = avuti[m.q] || {})[m.p] = m; const chi = Object.keys(avuti).filter((q) => avuti[q][1]);
      if (chi.some((q) => q !== (v.q || chi[0]))) {
        if (v.fase !== "approvato") return chiudi("due"); /* due telefoni con lo stesso invito: non si può sapere quale è quello giusto */
        if (!v.altri) { v.altri = true; salva(); await c.manda("", 0, { perche: "usato", tranne: v.q }); dillo(); }
      }
      if (v.fase === "aperto" && chi.length) { const x = avuti[chi[0]][1]; v.q = chi[0]; v.h = x.h; v.nome = netto(x.nome); v.fase = "visto"; salva(); await c.manda(v.q, 2, { a: v.a, n: v.na }); dillo(); }
      const x = avuti[v.q] || {}; if (x[6] && v.fase !== "approvato") return chiudi("lasciato"); /* ci ha ripensato lui */
      if (v.fase === "visto" && x[3]) {
        const d = un64(x[3].d), n = un64(x[3].n); if (d.length !== 65 || n.length !== 32 || b64(await sha(unisci(d, n))) !== v.h) return chiudi("strano"); /* non sono le chiavi per cui si era impegnato */
        v.d = b64(d); v.nd = b64(n); P = await accordo(v); v.numero = P.numero; v.fase = "numero"; salva(); dillo();
      }
      if (v.fase === "approvato" && x[5]) {
        let u; try { u = JSON.parse(td.decode(await dissigilla((P || (P = await accordo(v))).conferma, un64(x[5].c), v.q))); } catch (e) { return; }
        /* la chiave cifrata non serve più: al suo posto resta un messaggio vuoto */
        await c.manda(v.q, 4, {}); scheda(u.come === "codice" ? "codice" : "passkey"); await chiudi("usato", v.q);
      }
    }
    /* un invito nuovo spegne quello di prima. x: ruolo di chi entra, lingua, durata in ms */
    me.crea = (x) => fila(async () => {
      const p = me.inv; if (me.vivo()) { if (p.fase === "approvato" && o.segui) { clearTimeout(tempo); if (c) c.fine(); c = null; o.segui({ ...p, resti: [] }); } else await chiudi("annullato"); } const k = await SU.generateKey(EC, true, ["deriveBits"]), t = caso(16);
      me.inv = { t: b64(t), ruolo: x.ruolo, lingua: x.lingua, scade: Date.now() + (x.durata || GIORNI2), fase: "aperto", jwk: await SU.exportKey("jwk", k.privateKey), a: b64(new Uint8Array(await SU.exportKey("raw", k.publicKey))), na: b64(caso(32)), resti: (p && p.resti) || [] }; salva(); await ascolta(); dillo(); return me.inv;
    });
    /* l'app è stata riaperta con un invito in corso */
    me.riprendi = () => fila(async () => { const v = me.inv; rimanda().catch(() => {}); if (!me.vivo()) return; await ascolta(); if (Date.now() >= fino(v)) return chiudi("scaduto"); if (v.q) await c.manda(v.q, 2, { a: v.a, n: v.na }); if (v.c) { await c.manda(v.q, 4, { c: v.c }); if (!v.partita) partita(c, v); } dillo(); });
    me.approva = () => fila(async () => { const v = me.inv; if (!v || v.fase !== "numero") return false; P = P || (await accordo(v)); v.c = b64(await o.consegna(P.consegna, v.q, v.ruolo)); v.fase = "approvato"; v.fino = Date.now() + GIORNI2; oc.scade = v.fino; scadenza(v); salva(); scheda(""); await c.manda(v.q, 4, { c: v.c }); partita(c, v); dillo(); return true; });
    me.rifiuta = () => fila(() => (me.vivo() ? chiudi("no") : null)); me.annulla = () => fila(() => (me.vivo() ? chiudi("annullato") : null));
    /* LINE apre nel browser vero i link con questo parametro; agli altri non dà fastidio */
    me.link = (sito) => `${sito}?openExternalBrowser=1#i=${me.inv.t}&l=${me.inv.lingua}`;
    me.vivi = () => (c ? c.vivi : 0); me.respinto = () => !!c && c.respinto(); me.sveglia = () => { if (c) c.sveglia(); rimanda().catch(() => {}); if (me.vivo() && Date.now() >= fino(me.inv)) fila(() => (me.vivo() ? chiudi("scaduto") : null)); }; me.pronta = () => coda; me.fine = () => { clearTimeout(tempo); if (c) c.fine(); };
    return me;
  }

  /* --- testi --- */
  const LINGUE = { it: "it", en: "en-GB", zh: "zh-Hant-TW" }, TESTI = {
    it: {
      titolo: "Accesso", tel: "Telefoni registrati", questo: "questo telefono", dal: (d) => "dal " + d, codice: "con il codice", manca: "approvato, manca la conferma", solo: "Per ora c'è solo questo telefono.", conto: "Con lo stesso account Apple o Google si entra anche dagli altri dispositivi della stessa persona, che qui non compaiono.", scT: "Senza rete", sc0: "Su questo telefono c'è tutto: l'app si apre anche senza rete.", sc: (n) => `Su questo telefono mancano ancora ${n} MB: senza rete qualcosa non si aprirebbe.`, scB: "Scarica adesso", male: "Non è andata. Riprova.", ora: "I messaggi non partono: guarda che data e ora del telefono siano giuste.", qr: "Codice QR dell'invito", ospite: (d) => (d ? `Questo telefono è registrato dal ${d}.` : "Questo telefono è registrato."),
      invT: (n) => `Fai entrare ${n}`, invS: "L'invito vale per un telefono solo e dura 48 ore. Da solo non apre niente: decidi tu chi entra.", aperto: (q) => `Invito aperto fino a ${q}.`, mostra: "Mostra l'invito", annulla: "Annulla l'invito", vedi: "Vedi",
      fT: (n) => `Invito per ${n}`, fS: "Mandalo, oppure fallo inquadrare. Quando lo apre, qui compare un numero da confrontare.", invia: "Invia", copia: "Copia il link", copiato: "Link copiato", rete: "Senza rete la richiesta non può arrivare.",
      rT: "Un telefono vuole entrare", rA: "Arriva il numero…", rS: (nome, n) => `Chi chiede ha un ${nome}. Sullo schermo di ${n} deve esserci questo numero.`, si: "È lo stesso numero", no: "È diverso", conf: "Confermo che sei tu…", nonConf: "Non ho avuto la conferma. Riprova.",
      oT: "Approvato", oS: (n) => `Adesso ${n} attiva il viso o l'impronta sul suo telefono. Puoi chiudere.`, oA: "Mando la conferma. Senza rete parte appena torna: lascia aperta l'app.", uT: "Fatto", uS: (nome) => `Il telefono è registrato: ${nome}.`, altri: "Un altro telefono ha provato a usare lo stesso invito. Non è entrato.",
      chT: "L'invito non vale più", ch: { no: "Hai detto che il numero era diverso, quindi non è entrato nessuno. Per riprovare crea un altro invito.", due: "Lo hanno aperto due telefoni, o due browser, e non si può sapere quale sia quello giusto. Creane un altro.", scaduto: "Sono passate 48 ore. Creane un altro.", annullato: "Lo hai annullato.", lasciato: "L'altro telefono ha annullato la richiesta. Creane un altro.", strano: "I dati ricevuti non tornano: qualcuno potrebbe essersi messo in mezzo. Creane un altro." },
      ogni: "Quando richiedere il viso o l'impronta", ore: [[0, "Ogni volta"], [15, "Dopo 15 min"], [60, "Dopo 1 ora"]], blocca: "Blocca adesso", togli: "Per togliere un telefono si cambia la chiave dal computer, poi vi registrate di nuovo tutti e due.", chiudi: "Chiudi", nuovo: "Crea un altro invito",
      testo: "Questa è la nostra app, solo per noi due. Apri il link dal telefono e poi dimmi il numero che vedi:",
    },
    en: {
      titolo: "Access", tel: "Registered phones", questo: "this phone", dal: (d) => "since " + d, codice: "with the code", manca: "approved, not confirmed yet", solo: "Only this phone so far.", conto: "With the same Apple or Google account, that person's other devices can get in too. They aren't listed here.", scT: "Without a connection", sc0: "Everything is on this phone: the app opens without a connection too.", sc: (n) => `${n} MB are still missing on this phone: without a connection some things wouldn't open.`, scB: "Download now", male: "That didn't work. Try again.", ora: "Messages aren't going out: check that the phone's date and time are right.", qr: "QR code of the invitation", ospite: (d) => (d ? `This phone has been registered since ${d}.` : "This phone is registered."),
      invT: (n) => `Let ${n} in`, invS: "The invitation works for one phone and lasts 48 hours. It opens nothing by itself: you decide who gets in.", aperto: (q) => `Invitation open until ${q}.`, mostra: "Show the invitation", annulla: "Cancel the invitation", vedi: "See",
      fT: (n) => `Invitation for ${n}`, fS: "Send it, or let them scan it. When it's opened, a number to compare appears here.", invia: "Send", copia: "Copy the link", copiato: "Link copied", rete: "Without a connection the request can't arrive.",
      rT: "A phone wants to come in", rA: "The number is on its way…", rS: (nome, n) => `The phone asking is: ${nome}. ${n[0].toUpperCase() + n.slice(1)} should see this number on screen.`, si: "It's the same number", no: "It's different", conf: "Checking it's you…", nonConf: "I didn't get the confirmation. Try again.",
      oT: "Approved", oS: (n) => `Now ${n} turns on face or fingerprint on that phone. You can close this.`, oA: "Sending the confirmation. Without a connection it goes out as soon as it's back: keep the app open.", uT: "Done", uS: (nome) => `The phone is registered: ${nome}.`, altri: "Another phone tried to use the same invitation. It didn't get in.",
      chT: "The invitation no longer works", ch: { no: "You said the number was different, so nobody got in. To try again, create another invitation.", due: "Two phones or two browsers opened it, and there's no way to tell which one is right. Create another one.", scaduto: "48 hours have passed. Create another one.", annullato: "You cancelled it.", lasciato: "The other phone cancelled the request. Create another one.", strano: "What arrived doesn't add up: someone may be in the middle. Create another one." },
      ogni: "When to ask for face or fingerprint", ore: [[0, "Every time"], [15, "After 15 min"], [60, "After 1 hour"]], blocca: "Lock now", togli: "To remove a phone, change the key from the computer. Then you both register again.", chiudi: "Close", nuovo: "Create another invitation",
      testo: "This is our app, just for the two of us. Open the link on your phone, then tell me the number you see:",
    },
    zh: {
      titolo: "登入管理", tel: "已登記的手機", questo: "這支手機", dal: (d) => d + " 登記", codice: "使用密碼", manca: "已同意，還沒有收到完成通知", solo: "目前只有這支手機。", conto: "使用同一個 Apple 或 Google 帳號的其他裝置也能打開，但不會列在這裡。", scT: "沒有網路時", sc0: "所有內容都在這支手機上，沒有網路也能打開。", sc: (n) => `這支手機還缺 ${n} MB，沒有網路時有些內容會打不開。`, scB: "現在下載", male: "沒有成功，請再試一次。", ora: "訊息送不出去，請檢查手機的日期和時間是否正確。", qr: "邀請的 QR Code", ospite: (d) => (d ? `這支手機已在 ${d} 登記。` : "這支手機已登記。"),
      invT: (n) => `讓 ${n} 加入`, invS: "邀請只能給一支手機用，48 小時內有效。光有連結打不開任何東西，由你決定讓誰進來。", aperto: (q) => `邀請有效到 ${q}。`, mostra: "顯示邀請", annulla: "取消邀請", vedi: "查看",
      fT: (n) => `給 ${n} 的邀請`, fS: "傳給對方，或讓對方掃描。對方打開之後，這裡會出現要核對的數字。", invia: "傳送", copia: "複製連結", copiato: "已複製連結", rete: "沒有網路就收不到對方的要求。",
      rT: "有一支手機想加入", rA: "數字馬上就來…", rS: (nome, n) => `對方的手機是 ${nome}。請確認 ${n} 的螢幕上也是這組數字。`, si: "數字一樣", no: "數字不一樣", conf: "正在確認是你本人…", nonConf: "沒有收到確認，請再試一次。",
      oT: "已同意", oS: (n) => `接下來 ${n} 會在手機上啟用臉部或指紋。你可以關閉這裡了。`, oA: "正在送出確認。如果沒有網路，恢復連線後就會送出，請先不要關閉 App。", uT: "完成", uS: (nome) => `手機已登記：${nome}。`, altri: "另一支手機也想用同一個邀請，沒有讓它進來。",
      chT: "這個邀請已經失效", ch: { no: "你說數字不一樣，所以沒有人進來。要再試的話，請建立新的邀請。", due: "有兩支手機或兩個瀏覽器打開了這個邀請，無法分辨哪一個才對。請建立新的邀請。", scaduto: "已經超過 48 小時，請建立新的邀請。", annullato: "你已經取消了。", lasciato: "對方取消了登記，請建立新的邀請。", strano: "收到的資料對不起來，可能有人從中攔截。請建立新的邀請。" },
      ogni: "什麼時候要再用臉部或指紋", ore: [[0, "每次"], [15, "15 分鐘後"], [60, "1 小時後"]], blocca: "立即鎖定", togli: "要移除手機，請在電腦上更換鑰匙，之後兩個人都要重新登記。", chiudi: "關閉", nuovo: "建立新的邀請",
      testo: "這是只給我們兩個人用的 App。請用手機打開連結，再告訴我你看到的數字：",
    },
  };

  /* --- dentro l'app --- */
  let ctx = {}, E = null, D = null, pieno = "", fermata = "", esito = ""; const pannelli = new Map(), ascolti = new Set(), I = () => window.INGRESSO, ospite = () => !window.CHIAVI || window.CHIAVI.ruolo !== "a";
  const lingua = () => { const l = ctx.lang && ctx.lang(); return TESTI[l] ? l : "en"; }, T = () => TESTI[lingua()], altra = () => (ctx.other && ctx.other()) || { it: "l'altra persona", en: "the other person", zh: "對方" }[lingua()], breve = (t, o) => new Date(t).toLocaleString(LINGUE[lingua()], o || { day: "numeric", month: "short", year: "numeric" });
  const h = (tag, a, ...figli) => { const e = document.createElement(tag); for (const k in a || {}) { const v = a[k]; if (v == null || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); } e.append(...figli.flat(5).filter((x) => x != null && x !== false && x !== "")); return e; };
  const btn = (t, f, cls) => h("button", { type: "button", class: "btn " + (cls || ""), onclick: f }, t), avvisa = (m, f) => { if (ctx.toast) ctx.toast(m, f && T().vedi, f, f ? 20000 : 0); };

  /* i telefoni registrati stanno in questa memoria e nel piano condiviso: se il telefono la perde, l'elenco torna da lì */
  const letti = (s) => { try { const l = typeof s === "string" ? JSON.parse(s) : s; return Array.isArray(l) ? l.filter((x) => x && typeof x.id === "string" && Number.isFinite(x.data)) : []; } catch (e) { return []; } };
  /* dopo un cambio di chiave i telefoni di prima non entrano più, quindi non si mostrano */
  const chiaveOra = () => (I() && I().impronta ? I().impronta() : undefined);
  const devices = () => { const m = new Map(), w = ctx.sync && ctx.sync.who && ctx.sync.who("a"); for (const x of [...letti(w && w.tel), ...letti(window.CASSA && window.CASSA.get("accesso.telefoni"))]) if (x.k === chiaveOra()) m.set(x.id, x); const io = I() && I().telefono(); return [...m.values()].sort((a, b) => a.data - b.data).map((x) => ({ ...x, questo: !!io && io.id === x.id })); };
  function segna(t) { const l = devices().filter((x) => x.id !== t.id).concat([{ ...t, k: chiaveOra() }]).map(({ questo, ...x }) => x); window.CASSA.set("accesso.telefoni", JSON.stringify(l)); if (ctx.sync && ctx.sync.profile) ctx.sync.profile({ tel: l }); }

  function init(x) {
    if (!window.CHIAVI || !I() || E) return false; ctx = x || {}; if (!document.querySelector('link[href="accesso.css"]')) document.head.append(h("link", { rel: "stylesheet", href: "accesso.css" })); if (ospite()) return true;
    const M = window.CASSA, legge = (k) => { try { return JSON.parse(M.get(k)); } catch (e) { return null; } }, base = { ...(ctx.canale || {}), entrato: segna, consegna: (chiave, chi) => I().consegna(chiave, chi) };
    /* un invito già approvato aspetta solo la conferma. Se intanto ne nasce un altro, un gemello continua ad ascoltare per quello di prima */
    const tieni = () => M.set("accesso.attese", JSON.stringify([...gemelli].map((g) => g.inv)));
    const segui = (v) => { const g = Approva({ ...base, memoria: { get: () => v, set: tieni }, su: () => { if (!g.vivo()) { gemelli.delete(g); tieni(); if (g.inv.fase === "usato") avvisa(T().uS(g.inv.nome)); } ridisegna(); } }); gemelli.add(g); tieni(); g.riprendi(); };
    for (const v of (Array.isArray(legge("accesso.attese")) && legge("accesso.attese")) || []) if (v && v.fase === "approvato") segui(v);
    E = Approva({ ...base, segui, memoria: { get: () => legge("accesso.invito"), set: (v) => M.set("accesso.invito", JSON.stringify(v)) }, su: cambiato, rete: () => ridisegna() });
    const mio = I().telefono(); if (mio && !devices().some((d) => d.id === mio.id)) segna({ ...mio, ruolo: 0 });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) sveglia(); }); addEventListener("online", sveglia); E.riprendi(); return true;
  }
  const gemelli = new Set(), sveglia = () => { for (const g of [E, ...gemelli]) if (g) g.sveglia(); };
  /* durante la guida il foglio non si apre da solo: l'avviso torna finché qualcuno non risponde */
  let ripeti = 0; const chiama = (piano) => { clearTimeout(ripeti); if (!richiesta() || (D && D.open)) return; if (!piano && !(ctx.busy && ctx.busy())) return foglio(); avvisa(T().rT, foglio); ripeti = setTimeout(chiama, 45000, piano); };
  /* la richiesta si vede dovunque ci si trovi nell'app. Chi si registra con pending può mostrarla a modo suo: se risponde true il foglio non si apre da solo */
  const richiesta = () => (E && E.inv && E.inv.fase === "numero" ? { numero: E.inv.numero, nome: E.inv.nome, apri: foglio, approva, rifiuta: () => E.rifiuta() } : null);
  function pending(f) { ascolti.add(f); const r = richiesta(); if (r) f(r); return () => ascolti.delete(f); }
  let detta = ""; function cambiato(v) {
    const T0 = T(), chi = v.t + v.fase + (v.altri ? 1 : 0); esito = ""; ridisegna(); if (detta === chi) return; detta = chi; const r = richiesta(), preso = [...ascolti].map((f) => f(r)).some((x) => x === true), su = D && D.open;
    if (r && !su && !preso) chiama(); else if (!su && v.fase === "usato") avvisa(T0.uS(v.nome)); else if (!su && v.fase === "chiuso" && v.perche !== "annullato" && v.perche !== "no") avvisa(T0.chT, foglio); if (v.altri && v.fase === "approvato") avvisa(T0.altri);
  }
  async function approva() {
    const T0 = T(); esito = T0.conf; disegna(); const si = await I().conferma(); if (!si) { esito = T().nonConf; disegna(); return false; }
    const ok = await E.approva().catch(() => false); esito = ok ? "" : T().nonConf; disegna(); return ok;
  }

  /* --- foglio: invito, richiesta, esito --- */
  function foglio() { if (!E || !E.inv) return; if (!D) { D = h("dialog", { id: "accesso" }); D.addEventListener("click", (e) => { if (e.target === D && !richiesta()) D.close(); /* mentre c'è un numero da confrontare un tocco fuori non lo fa sparire */ }); D.addEventListener("close", () => chiama(true)); document.body.append(D); } disegna(); if (!D.open) D.showModal(); }
  const intanto = (p) => Promise.resolve(p).catch(() => avvisa(T().male));
  const invite = () => intanto((async () => { if (!E) return; if (!E.vivo()) await crea(); foglio(); })());
  const crea = () => E.crea({ ruolo: 1, lingua: TESTI[ctx.guestLang && ctx.guestLang()] ? ctx.guestLang() : "zh" });
  const sito = () => location.origin + location.pathname.replace(/[^/]*$/, "");
  /* appena nasce un invito i ripetitori stanno ancora rispondendo: un guaio si dice solo se dura */
  let guaio = "", daQuando = 0; const problema = () => { const g = !E.vivi() ? "rete" : E.respinto() ? "ora" : ""; if (g !== guaio) { guaio = g; daQuando = Date.now(); if (g) setTimeout(ridisegna, 4100); } return g && (Date.now() - daQuando > 4000 || (g === "rete" && navigator.onLine === false)) ? g : ""; };
  function corpo() {
    const v = E.inv, T0 = T(), n = altra(), f = v.fase, chiudi = () => D.close(), rifai = () => intanto(crea().then(foglio)), linea = () => ({ rete: T0.rete, ora: T0.ora })[problema()] || "";
    if (f === "aperto") {
      const url = E.link(sito()), q = window.qrcode(0, "M"); q.addData(url); q.make(); const pic = h("div", { class: "qr", role: "img", "aria-label": T0.qr }); pic.innerHTML = q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); const testo = [v.lingua, v.lingua === "zh" ? "en" : ""].filter(Boolean).map((l) => TESTI[l].testo).join("\n") + "\n" + url;
      const copia = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(url); b.textContent = T0.copiato; } catch (x) { const i = h("input", { readonly: true, class: "wide", "aria-label": T0.copia }); i.value = url; b.replaceWith(i); i.select(); } }, invia = async () => { try { await navigator.share({ text: testo }); } catch (e) { /* ha cambiato idea */ } };
      return [T0.fT(n), T0.fS, pic, h("p", { class: "sub" }, T0.aperto(breve(v.scade, { weekday: "short", hour: "2-digit", minute: "2-digit" })) + (linea() ? " " + linea() : "")), h("div", { class: "row" }, navigator.share ? btn(T0.invia, invia, "main") : "", btn(T0.copia, copia, navigator.share ? "" : "main"), btn(T0.annulla, () => { intanto(E.annulla()); chiudi(); }, "quiet"))];
    }
    if (f === "visto") return [T0.rT, T0.rA, h("p", { class: "sub" }, v.nome), h("div", { class: "row" }, btn(T0.annulla, () => intanto(E.annulla()), "quiet"))];
    if (f === "numero") return [T0.rT, T0.rS(v.nome, n), h("p", { class: "acc-numero", role: "img", "aria-label": [...v.numero].join(" ") }, h("span", { "aria-hidden": "true" }, v.numero.slice(0, 3)), h("span", { "aria-hidden": "true" }, v.numero.slice(3))), h("p", { class: "sub", role: "status" }, esito), h("div", { class: "acc-due" }, btn(T0.si, approva, "main big"), btn(T0.no, () => intanto(E.rifiuta()), "big"))];
    if (f === "approvato") return [T0.oT, v.partita ? T0.oS(n) : T0.oA, v.altri ? h("p", { class: "box alert" }, T0.altri) : "", h("div", { class: "row" }, btn(T0.chiudi, chiudi, "main"), btn(T0.nuovo, rifai, "quiet"))];
    if (f === "usato") return [T0.uT, T0.uS(v.nome), h("div", { class: "row" }, btn(T0.chiudi, chiudi, "main"))];
    return [T0.chT, T0.ch[v.perche], h("div", { class: "row" }, btn(T0.nuovo, rifai, "main"), btn(T0.chiudi, chiudi))];
  }
  function disegna() {
    if (!D || !E || !E.inv) return; const [t, s, ...resto] = corpo(), passo = E.inv.t + E.inv.fase, chiave = passo + esito + lingua() + problema() + !!E.inv.altri + !!E.inv.partita; if (chiave === pieno && D.firstChild) return; const cambio = passo !== fermata, dentro = D.contains(document.activeElement); pieno = chiave; fermata = passo;
    D.setAttribute("aria-label", t); D.replaceChildren(h("div", { class: "in" }, h("div", { class: "head" }, h("div", {}, h("h2", { tabindex: -1 }, t), h("p", { class: "sub" }, s)), h("button", { type: "button", class: "round", "aria-label": T().chiudi, onclick: () => D.close() }, "×")), resto));
    /* a ogni passo nuovo il fuoco va sul titolo: chi usa un lettore di schermo sente che cosa è cambiato */ if (D.open && (cambio || dentro)) D.querySelector("h2").focus({ preventScroll: true });
  }

  /* --- pannello nelle impostazioni --- */
  function ridisegna() { disegna(); for (const [el, visto] of pannelli) if (el.isConnected) { pannelli.set(el, true); riempi(el); } else if (visto) pannelli.delete(el); }
  function panel(el) { if (!el || !window.CHIAVI || !I()) return; pannelli.set(el, el.isConnected); riempi(el); }
  /* quanto manca per usare l'app senza rete: si conta ogni volta, perché il resto si scarica con calma dopo l'apertura */
  function scorta(T0) {
    if (!I().scorta) return []; const p = h("p", { class: "sub", role: "status" }), riga = h("div", { class: "row acc-sc", hidden: true }), b = btn(T0.scB, () => { b.disabled = true; intanto(I().prendi()).then(conta).finally(() => { b.disabled = false; }); });
    const conta = () => I().scorta().then((n) => { p.textContent = n ? T0.sc((Math.max(n, 52429) / 1048576).toLocaleString(LINGUE[lingua()], { minimumFractionDigits: 1, maximumFractionDigits: 1 })) : T0.sc0; riga.hidden = !n; }, () => {}); riga.append(b); conta(); return [h("p", { class: "acc-t" }, T0.scT), p, riga];
  }
  function riempi(el) {
    const T0 = T(), blocco = btn(T0.blocca, () => lock(), ""), io = I().telefono(); el.classList.add("acc");
    if (ospite()) return el.replaceChildren(h("h3", {}, T0.titolo), h("p", { class: "sub" }, T0.ospite(io && breve(io.data))), ...scorta(T0), h("div", { class: "row" }, blocco));
    const v = E && E.inv, l = devices(), vivo = E && E.vivo(), min = I().minuti(), uguale = (x) => l.some((y) => y.id !== x.id && y.nome === x.nome), quando = (x) => breve(x.data, uguale(x) ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : null);
    el.replaceChildren(...[h("h3", {}, T0.titolo),
      vivo ? h("div", { class: "box note" }, h("p", {}, v.fase === "aperto" ? T0.aperto(breve(v.scade, { weekday: "short", hour: "2-digit", minute: "2-digit" })) : v.fase === "approvato" ? (v.partita ? T0.oS(altra()) : T0.oA) : T0.rT), h("div", { class: "row" }, btn(v.fase === "aperto" ? T0.mostra : T0.vedi, foglio, "main"), v.fase === "approvato" ? btn(T0.nuovo, () => intanto(crea().then(foglio)), "quiet") : btn(T0.annulla, () => intanto(E.annulla()), "quiet"))) : [h("p", { class: "sub" }, T0.invS), h("div", { class: "row" }, btn(T0.invT(altra()), invite, l.some((x) => x.ruolo === 1) ? "" : "main"))],
      h("p", { class: "acc-t" }, T0.tel), l.length ? h("ul", { class: "acc-tel" }, l.map((x) => h("li", {}, h("b", {}, x.nome), h("small", {}, [T0.dal(quando(x)), x.questo ? T0.questo : "", x.come === "codice" ? T0.codice : x.come ? "" : T0.manca].filter(Boolean).join(" · "))))) : h("p", { class: "sub" }, T0.solo), h("p", { class: "sub" }, T0.conto), ...scorta(T0),
      h("p", { class: "acc-t" }, T0.ogni), h("div", { class: "seg", role: "group", "aria-label": T0.ogni }, T0.ore.map(([n, t]) => h("button", { type: "button", "aria-pressed": String(n === min), onclick: () => intanto(I().cambia(n).then(() => { ridisegna(); riempi(el); })) }, t))), h("div", { class: "row" }, blocco), h("p", { class: "sub" }, T0.togli)].flat());
  }
  const lock = () => { if (I()) I().blocca(); };

  return { init, panel, pending, invite, lock, devices, Approva, Canale, patto };
});
