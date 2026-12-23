/* Attrezzi comuni: elementi, icone, formati, ora di Budapest, memoria del telefono. */
window.U = (() => {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s), clone = (x) => JSON.parse(JSON.stringify(x)), DAYS = [], KEY = "lanterna.v2";
  const still = matchMedia("(prefers-reduced-motion: reduce)"), wide = matchMedia("(min-width: 700px)");
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k]; if (v == null) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k.startsWith("aria-")) e.setAttribute(k, String(v)); else if (v === false) continue;
      else if (k === "class") e.className = v; else if (k === "value" || k === "checked" || k === "disabled") e[k] = v; else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false && c !== "") e.append(c);
    return e;
  }
  const ICO = {
    piano: "M5 5v14M5 7h9l2.5 2.5L14 12H5M5 14h7", esplora: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15.5 8.5l-2 5-5 2 2-5z", prenota: "M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3zM14 7v10",
    noi: "M8.6 15.8S3 12.4 3 8.6A3.2 3.2 0 0 1 8.6 6.6 3.2 3.2 0 0 1 14.2 8.6c0 .9-.3 1.8-.8 2.6M15.6 20s-4.8-2.9-4.8-6.2a2.7 2.7 0 0 1 4.8-1.7 2.7 2.7 0 0 1 4.8 1.7c0 3.3-4.8 6.2-4.8 6.2z",
    valigia: "M4 8h16v11H4zM9 8V5h6v3M9 8v11M15 8v11", heart: "M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z", x: "M6 6l12 12M18 6 6 18",
    fly: "M3 12.5 21 4l-5.5 16-4-6.5zM11.5 13.5 21 4", cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5", live: "M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0M12 12v7M12 11.9v.2", me: "M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5", moon: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z", gear: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4",
    up: "M12 20V5M6 11l6-6 6 6", turn: "M7 20v-8a4 4 0 0 1 4-4h8M14.5 3.5 19 8l-4.5 4.5", back: "M8 20V9a4 4 0 0 1 8 0v5M12.5 11 16 14.5 19.5 11", stairs: "M4 19h4v-4h4v-4h4V7h4", flag: "M6 21V4h11l-2.5 4L17 12H6", walk: "M13 4.2a1.3 1.3 0 1 0 0 .1M12.5 8l-2.5 5 3.5 2.5L15 21M10 13l-1 4-3 3.5M12.5 8 16 11.5l2.5.5M12.5 8 9 9l-1.5 3",
    tram: "M7 5h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM5 11h14M12 5V2.5M9 2.5h6M8.5 17 7 20.5M15.5 17l1.5 3.5M8.5 14h.1M15.5 14h.1", taxi: "M5 16v-3.5L7 7.5h10l2 5V16zM5 12.5h14M9.5 7.5v-2h5v2M7.5 16v2M16.5 16v2", say: "M4 10v4h3.5L12 18V6L7.5 10zM15 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10", mute: "M4 10v4h3.5L12 18V6L7.5 10zM15.5 9.5l5 5M20.5 9.5l-5 5",
    send: "M4 12 20 4.5 15.5 20l-4-6zM11.5 14 20 4.5", check: "M4.5 12.5 9.5 17.5 19.5 6.5", gift: "M4 10h16v10H4zM4 10V7h16v3M12 7v13M12 7S9 7 8.2 5.2 9.8 2.6 12 7c2.2-4.4 4.6-3.6 3.8-1.8S12 7 12 7", pin: "M12 21s6.5-6.2 6.5-11a6.5 6.5 0 0 0-13 0c0 4.8 6.5 11 6.5 11zM12 7.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6", photo: "M4 7.5h4L9.5 5h5L16 7.5h4V19H4zM12 9.8a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6", play: "M8 5v14l11-7z", stop: "M7 7h10v10H7z", lang: "M4 6h9M8.5 4v2M11.5 6c-1 4-3.8 7-7 8.5M6 9c1.2 2.6 3.5 4.6 6 5.5M12.5 20l4-10 4 10M14 16.8h5",
    terme: "M7 4c-1.5 2 1.5 3 0 5.5M12 4c-1.5 2 1.5 3 0 5.5M17 4c-1.5 2 1.5 3 0 5.5M3.5 13h17c0 4-3 7-8.5 7s-8.5-3-8.5-7z", segreti: "M8 11a4 4 0 1 1 3.8 4H11l-2 2H7v2H4v-3l4.3-4.3M13.5 9.5h.1", mangiare: "M7 3.5v17M4.5 3.5V8a2.5 2.5 0 0 0 5 0V3.5M17 20.5v-7M17 13.5c-2 0-3-2-3-5s1.300-5 3-5z", bere: "M6 4h12l-1 6a5 5 0 0 1-10 0zM12 15v5M8.5 20h7", vista: "M3 18.5 9 8l4 6.500 2.500-3.500L21 18.500z", esperienza: "M12 3.500l2.500 5.700 6 .6-4.600 4 1.400 6L12 16.700 6.700 19.800l1.400-6-4.600-4 6-.6z", cultura: "M4 9.500 12 4.500l8 5zM6 9.500V17M10 9.500V17M14 9.500V17M18 9.500V17M4 19.500h16", giro: "M5 19c6 0 2-7 7-7s1-7 7-7M5 16.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5", base: "M4 20V9l8-5 8 5v11M9.500 20v-6h5v6",
  };
  function ico(n, cls) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico" + (cls ? " " + cls : "")); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICO[n] || ICO.pin); s.append(p); return s;
  }

  /* --- quello che ricorda questo telefono --- */
  const guess = () => { for (const l of navigator.languages || [navigator.language || "it"]) { if (/^zh/i.test(l)) return "zh"; if (/^it/i.test(l)) return "it"; if (/^en/i.test(l)) return "en"; } return "en"; };
  const S = { lang: guess(), day: 0, view: "piano", packed: {}, key: null, room: null, cap: null, filter: "tutto", name: "", now: false, flat: false, voice: true, hello: false };
  /* con l'ingresso la memoria è la CASSA, che è cifrata; senza (prove in locale) resta localStorage */
  const M = window.CASSA || { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
  const save = () => { try { M.set(KEY, JSON.stringify(S)); } catch (e) { /* navigazione privata: si continua senza salvare */ } };
  try { Object.assign(S, JSON.parse(M.get(KEY)) || {}); } catch (e) { /* memoria illeggibile: si riparte */ }
  const box = (k) => ({ get: () => { try { return JSON.parse(M.get(k)); } catch (e) { return null; } }, set: (v) => { try { M.set(k, JSON.stringify(v)); } catch (e) { /* pieno o vietato */ } } });
  const L = () => window.STR[S.lang];

  /* --- formati --- */
  const hm = (t) => { const d = ((Math.round(t) % 1440) + 1440) % 1440; return String(Math.floor(d / 60)).padStart(2, "0") + ":" + String(d % 60).padStart(2, "0"); };
  /* fra due frasi e fra due voci: il cinese ha i suoi segni */
  const dot = () => (S.lang === "zh" ? "。" : ". "), com = () => (S.lang === "zh" ? "，" : ", ");
  const dur = (m) => { m = Math.max(0, Math.round(m)); const a = Math.floor(m / 60), b = m % 60; if (S.lang === "zh") return a ? a + " 小時" + (b ? " " + b + " 分" : "") : b + " 分鐘"; return a ? a + " h" + (b ? " " + String(b).padStart(2, "0") : "") : b + " min"; };
  const eur = (x) => (S.lang === "it" ? Math.round(x) + " €" : "€" + Math.round(x)), eur2 = (x) => { const s = (Math.round(x * 100) / 100).toFixed(2).replace(/\.00$/, ""); return S.lang === "it" ? s.replace(".", ",") + " €" : "€" + s; };
  const metres = (d) => (d < 950 ? (d < 30 ? Math.max(5, Math.round(d / 5) * 5) : Math.round(d / 10) * 10) + " m" : (d / 1000).toFixed(1).replace(".", S.lang === "it" ? "," : ".") + " km");
  const toMin = (s) => { const m = /^(\d\d):(\d\d)$/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };
  const inBuda = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest", dateStyle: "short", timeStyle: "short" }).format(new Date(ms)), clock = (ms) => inBuda(ms).slice(11, 16);
  const msOf = (day, min) => Date.parse(DAYS[0] + "T00:00:00+01:00") + day * 864e5 + min * 6e4;

  /* ora di Budapest durante il viaggio; ?t=AAAA-MM-GGTHH:MM la simula. I giorni arrivano con i dati cifrati: prima DAYS è vuoto */
  const fake = (() => { const q = new URLSearchParams(location.search).get("t"); return q && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(q) ? { ms: Date.parse(q + ":00+01:00"), at: Date.now() } : null; })();
  const nowMs = () => (fake ? fake.ms + (Date.now() - fake.at) : Date.now());
  function live() { if (!DAYS.length) return null; const f = inBuda(nowMs()), z = DAYS.length - 1, end = new Date(Date.parse(DAYS[z]) + 864e5).toISOString().slice(0, 10); let i = DAYS.indexOf(f.slice(0, 10)), m = toMin(f.slice(11, 16)); if (m < 300) { i = i < 0 && f.slice(0, 10) === end ? z : i - 1; m += 1440; } return i >= 0 ? { day: i, t: m } : null; }

  /* un link di prenotazione che porta una data del viaggio si apre sul giorno in cui la tappa è nel piano */
  const linkDel = (u, d) => u && DAYS[d] ? u.replace(/\d{4}-\d\d-\d\d/, (g) => DAYS.includes(g) ? DAYS[d] : g) : u;
  return { $, h, ico, ICO, clone, DAYS, linkDel, still, wide, ios, S, save, box, L, dot, com, hm, dur, eur, eur2, metres, toMin, clock, msOf, nowMs, live, fake };
})();
