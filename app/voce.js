/* La voce della guida: frasi registrate intere, più i nomi di strade e fermate detti in ungherese.
   In voci/ ci sono LINGUA.json (dove comincia ogni clip) e i suoi pezzi LINGUA-0.bin, LINGUA-1.bin…; hu-LINGUA.json fa lo stesso per i nomi, detti in ungherese dalla stessa voce, e sa anche come arrivano scritti dal percorso.
   Una clip che manca si salta e basta: lo stesso testo è sullo schermo. La voce del telefono non si usa mai. */
(() => {
  "use strict";
  const me = (window.Voce = { detto: [] }), D = "voci/", MAX = 60; let ac = null, giro = 0, fine = 0, suona = [], fila = Promise.resolve();
  const indici = new Map(), pezzi = new Map(), pronte = new Map();
  const ultimi = (m, k, v, n) => { m.delete(k); m.set(k, v); while (m.size > n) m.delete(m.keys().next().value); return v; };
  const indice = (l) => { let p = indici.get(l); if (!p) { p = fetch(D + l + ".json", { signal: AbortSignal.timeout(30000) }).then((r) => { if (!r.ok) throw new Error(l); return r.json(); }); indici.set(l, p); p.catch(() => indici.delete(l)); } return p.catch(() => null); };
  const pezzo = (f) => { let p = pezzi.get(f); if (!p) { p = fetch(D + f, { signal: AbortSignal.timeout(120000) }).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); }); p.catch(() => pezzi.delete(f)); } return ultimi(pezzi, f, p, 4); };
  /* uguale a norma() di research/voci/pacchi.py: i nomi arrivano con sigle, parentesi e maiuscole diverse a seconda della fonte */
  me.norma = (s) => String(s || "").toLowerCase().replace(/[([][^)\]]*[)\]]/g, " ").replace(/[^0-9a-záéíóöőúüű]+/g, " ").trim().split(" ").filter((t) => t !== "m" && t !== "h").join(" ");
  async function clip(l, k) {
    const id = l + "/" + k, gia = pronte.get(id); if (gia) return ultimi(pronte, id, gia, MAX); const ix = await indice(l), c = ix && ix.clip[k]; if (!c) return null;
    const b = await pezzo(l + "-" + c[0] + ".bin"), a = await new Promise((si, no) => { const p = ac.decodeAudioData(b.slice(c[1], c[1] + c[2]), si, no); if (p && p.catch) p.catch(no); }); return ultimi(pronte, id, a, MAX);
  }
  /* i capolinea a volte sono due ("Deák Ferenc tér M ► Zugló vasútállomás"): si dice l'ultimo che si sa. I pullman mettono "Budapest, " davanti */
  const trova = (m, n) => { for (const x of [n, ...String(n).split("►").reverse()]) { const q = m[me.norma(x)] || m[me.norma(x).replace(/^budapest /, "")]; if (q) return q; } return null; };
  /* ogni voce della lista è la chiave di una frase, oppure { n: nome, pre: frase da dire solo se il nome si sa pronunciare } */
  async function chiavi(l, lista) {
    const o = [], fr = await indice(l), nm = lista.some((x) => x && x.n) ? await indice("hu-" + l) : null;
    for (const x of lista) { if (!x) continue; if (typeof x === "string") { /* senza «tra poco girate» si dice «girate»; una linea nuova, mai registrata, si legge sullo schermo */ const y = fr && !fr.clip[x] ? x.replace(/^t\./, "d.").replace(/^l\..*/, "mezzo") : x, c = fr && fr.clip[y]; /* i posti con il solo nome ungherese rimandano alla clip del nome */ if (c) o.push(typeof c === "string" ? ["hu-" + l, c] : [l, y]); continue; } const q = nm && trova(nm.mappa, x.n); if (!q) continue; if (x.pre && fr && fr.clip[x.pre]) o.push([l, x.pre]); for (const k of [].concat(q)) o.push(["hu-" + l, k]); }
    return o;
  }
  me.chiavi = chiavi;
  /* sui telefoni l'audio si può fermare senza dirlo (telefonata, schermo bloccato, cuffie staccate): conta l'orologio che va avanti, non lo stato. Quello che era in coda si toglie e chi l'ha chiesto lo sa (persa), così lo ridice aggiornato */
  const attesa = (ms) => new Promise((k) => setTimeout(k, ms, null)), entro = (p, ms) => Promise.race([p, attesa(ms)]);
  const svuota = () => { const via = suona; suona = []; fine = 0; via.forEach((q) => { q.s.onended = null; q.v.disconnect(); if (q.persa) q.persa(); }); };
  const vivo = async (g) => { for (let i = 0; i < 6 && g === giro; i++) { const c = ac.currentTime; await attesa(150 + 350 * i); if (ac.state === "running" && ac.currentTime > c) return true; svuota(); if (ac.state === "running") await entro(ac.suspend().catch(() => {}), 300); ac.resume().catch(() => {}); } return false; };
  /* da chiamare dentro un tocco: iPhone e Android fanno partire il suono solo da lì */
  me.sblocca = () => {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return false; try { if (!ac || ac.state === "closed") { ac = new A(); ac.onstatechange = () => { if (ac.state !== "running") svuota(); }; } /* con "playback" la levetta del silenzioso di iPhone non zittisce le indicazioni */ if (navigator.audioSession) navigator.audioSession.type = "playback"; if (ac.state !== "running") ac.resume().catch(() => {}); return true; } catch (e) { return false; }
  };
  /* dopo quattro secondi di silenzio si lascia l'audio alla musica e si risparmia batteria */
  let sonno = 0; const riposo = () => { clearTimeout(sonno); sonno = setTimeout(() => { if (ac && !suona.length && ac.state === "running") ac.suspend().catch(() => {}); }, 4000); };
  /* forte = conta più di quello che si sta dicendo: svolte, scendere, arrivo */
  me.di = (l, lista, forte, persa) => {
    if (!me.sblocca()) return; clearTimeout(sonno); if (forte) passo(); const g = giro, nato = Date.now(); me.detto.push(lista); if (me.detto.length > 40) me.detto.shift();
    fila = fila.then(async () => {
      if (g !== giro) return persa && persa(); const b = []; for (const [q, k] of (await entro(chiavi(l, lista), 4000)) || []) { const a = await entro(clip(q, k).catch(() => null), 4000); if (a) b.push([a, q !== l]); }
      /* un'indicazione vecchia di dieci secondi non serve più */ if (!b.length) return; if (!(await vivo(g)) || g !== giro || Date.now() - nato > 10000) return persa && persa();
      let t = Math.max(ac.currentTime + 0.03, fine); /* un attimo di suono quasi muto sveglia le cuffie senza fili, che altrimenti mangiano la prima sillaba */ if (!suona.length) { const o = ac.createOscillator(), z = ac.createGain(); o.frequency.value = 30; z.gain.value = 0.002; o.connect(z); z.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.5); t += 0.4; } for (const [a, nome] of b) { if (nome) t -= 0.04; const s = ac.createBufferSource(), v = ac.createGain(), q = { s, v, persa, forte, da: Math.max(ac.currentTime, t), a: Math.max(ac.currentTime, t) + a.duration }; s.buffer = a; s.connect(v); v.connect(ac.destination); s.start(q.da); s.onended = () => { suona = suona.filter((x) => x !== q); riposo(); }; suona.push(q); t = q.a + 0.13; } fine = t + 0.25;
    }).catch(() => {}).then(riposo);
  };
  /* si toglie quello che è in fila e si lascia finire la parola in corso se manca poco; altrimenti sfuma, senza tagli secchi */
  const via = (q) => { try { q.s.onended = null; q.v.gain.setTargetAtTime(0, ac.currentTime, 0.03); q.s.stop(ac.currentTime + 0.16); } catch (e) { /* già finita */ } };
  function passo() { giro++; fine = 0; const ora = ac.currentTime; suona = suona.filter((q) => { if (q.da <= ora && q.a - ora < 1.3) { fine = q.a + 0.12; return true; } via(q); /* tolta da una svolta: tram e minuti si ridicono dopo */ if (q.persa && !q.forte) q.persa(); return false; }); }
  me.zitta = (basta) => { giro++; fine = 0; suona.forEach(via); suona = []; riposo(); if (basta && navigator.audioSession) try { navigator.audioSession.type = "auto"; } catch (e) { /* non c'è */ } };
  /* scalda le frasi di una lingua, così la prima parte subito */
  me.scalda = (l) => { indice("hu-" + l); indice(l).then((ix) => { if (ix) pezzo(l + "-0.bin").catch(() => {}); }); };
  me.pronta = (l) => indice(l).then((x) => !!x);
})();
