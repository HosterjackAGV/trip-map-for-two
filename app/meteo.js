/* Il tempo vero di Budapest: misurato adesso, previsto per le ore dopo, e quanto è piovuto prima,
   così le strade nella scena sono bagnate o asciutte come fuori dalla porta. Dati: Open-Meteo (CC BY 4.0). */
(function (root) {
  "use strict";
  const Q = "https://api.open-meteo.com/v1/forecast?latitude=47.4925&longitude=19.0535&timezone=GMT&timeformat=unixtime&wind_speed_unit=ms&past_days=2&forecast_days=16&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,snowfall,snow_depth,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,direct_radiation&minutely_15=precipitation,snowfall,weather_code";
  const KEY = "lanterna-meteo", OLD = 15 * 6e4, RAD = Math.PI / 180, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, soft = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let D = null, got = 0, wait = null, W = [], P = [], S = [];
  /* altezza del sole sopra Budapest, basta il mezzo grado */
  const sunAlt = (t) => { const d = t / 86400 - 10957.5, g = (357.528 + 0.9856003 * d) * RAD, l = (280.46 + 0.9856474 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD, de = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), h = (18.697374558 + 24.06570982441908 * d) * 15 * RAD + 19.0535 * RAD - ra; return Math.asin(Math.sin(47.4925 * RAD) * Math.sin(de) + Math.cos(47.4925 * RAD) * Math.cos(de) * Math.cos(h)) / RAD; };
  /* acqua sull'asfalto e nelle pozze, neve a terra: un bilancio ora per ora da due giorni prima */
  function budget() {
    const h = D.hourly, n = h.time.length; W = new Float32Array(n + 1); P = new Float32Array(n + 1); S = new Float32Array(n + 1); let w = 0.05, p = 0.2, s = h.snow_depth[0] || 0;
    for (let i = 0; i < n; i++) {
      const T = h.temperature_2m[i], rh = h.relative_humidity_2m[i] / 100, v = h.wind_speed_10m[i], sf = h.snowfall[i] || 0, rain = Math.max(0, h.precipitation[i] - sf / 0.7), melt = T > 0 ? Math.min(s, (0.0004 * T + (rain > 0 ? 0.0012 : 0)) * 1.2) : 0, es = 6.11 * Math.exp((17.27 * T) / (T + 237.3)), ev = T < -1 ? 0.004 : 0.03 * (1 + 0.5 * v) * es * (1 - rh) + (h.direct_radiation[i] || 0) * 0.0011;
      s = Math.max(h.snow_depth[i] || 0, s + (sf * (T < 1 ? 1 : 0.35)) / 100 - melt); if ((h.snow_depth[i] || 0) < 0.002 && T > 3) s = Math.min(s, 0.004); w = clamp(w + rain + melt * 90 - ev, 0, 0.7); p = clamp(p + (rain + melt * 90) * 0.7 - ev * 0.55, 0, 3); W[i + 1] = w; P[i + 1] = p; S[i + 1] = s;
    }
  }
  const use = (d, when) => { if (!d || !d.hourly || !d.hourly.time) throw new Error("meteo vuoto"); D = d; got = when || Date.now(); budget(); return me; };
  /* un quarto d'ora di memoria: niente richieste inutili, e senza rete resta l'ultima lettura */
  function load(force) {
    if (!D) { try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && c.d) use(c.d, c.t); } catch (e) {} } if (D && !force && Date.now() - got < OLD) return Promise.resolve(me); if (wait) return wait;
    return (wait = fetch(Q, { referrerPolicy: "no-referrer" }).then((r) => { if (!r.ok) throw new Error("meteo " + r.status); return r.json(); }).then((d) => { use(d); try { localStorage.setItem(KEY, JSON.stringify({ t: got, d })); } catch (e) {} return me; }).catch((e) => { me.err = e.message; if (D) return me; throw e; }).finally(() => { wait = null; }));
  }
  const wind = (v, d) => { const a = d * RAD; return [-Math.sin(a) * v, -Math.cos(a) * v]; };
  /* senza dati (date lontane, niente rete): il tempo tipico della stagione di Budapest */
  const usual = (ms) => { const h = ((ms / 36e5 + 1) % 24 + 24) % 24; return fill({ src: "typical", at: 0, temp: 1.5 + 2 * Math.cos(((h - 14) / 12) * Math.PI), feels: -1, hum: 82, low: 0.45, mid: 0.2, high: 0.3, code: 2, vis: 16000, rain: 0, flakes: 0, chance: 30, wind: wind(2.4, 300), speed: 2.4, gust: 5, film: 0.08, pool: 0.5, depth: 0, sun: 0.45 }); };
  function fill(o) {
    o.cloud = 1 - (1 - o.low) * (1 - 0.8 * o.mid) * (1 - 0.35 * o.high); o.wet = soft(0.02, 0.4, o.film); o.puddle = soft(0.15, 1.6, o.pool); o.snow = soft(0, 0.05, o.depth); if (o.flakes > 0.05 && o.temp < 1.5) o.snow = Math.max(o.snow, 0.12); o.fog = o.vis < 1500 ? 1 - o.vis / 1500 : 0; o.storm = o.code >= 95; o.ice = o.temp < 0 && o.film > 0.05; o.fall = clamp(o.rain / 6 + o.flakes / 2, 0, 1); o.drizzle = o.rain > 0 && (o.code >= 51 && o.code <= 57);
    o.grip = o.ice ? 0.45 : o.snow > 0.3 ? 0.5 : 1 - 0.25 * o.wet; return o;
  }
  function at(ms) {
    if (!D) return usual(ms); const h = D.hourly, t = ms / 1000, T0 = h.time[0], x = (t - T0) / 3600, n = h.time.length; if (x < 0 || x > n - 1.001) return usual(ms); const i = Math.floor(x), f = x - i, V = (k) => lerp(h[k][i] || 0, h[k][i + 1] || 0, f);
    const a = wind(h.wind_speed_10m[i], h.wind_direction_10m[i]), b = wind(h.wind_speed_10m[i + 1], h.wind_direction_10m[i + 1]), o = { src: "forecast", at: got, temp: V("temperature_2m"), hum: V("relative_humidity_2m"), low: V("cloud_cover_low") / 100, mid: V("cloud_cover_mid") / 100, high: V("cloud_cover_high") / 100, code: h.weather_code[f < 0.5 ? i : i + 1], vis: V("visibility") || 20000, chance: V("precipitation_probability"), wind: [lerp(a[0], b[0], f), lerp(a[1], b[1], f)], gust: V("wind_gusts_10m"), film: lerp(W[i], W[i + 1], f), pool: lerp(P[i], P[i + 1], f), depth: lerp(S[i], S[i + 1], f) };
    /* i valori delle ore sono somme dell'ora prima: la pioggia di adesso si legge dai quarti d'ora */
    const q = D.minutely_15; let pr = h.precipitation[i + 1] || 0, sf = h.snowfall[i + 1] || 0; if (q && q.time) { const y = (t - q.time[0]) / 900, j = Math.floor(y) + 1; if (y >= 0 && j < q.time.length) { pr = (q.precipitation[j] || 0) * 4; sf = (q.snowfall[j] || 0) * 4; if (q.weather_code && q.weather_code[j] != null) o.code = q.weather_code[j]; } }
    const c = D.current; o.feels = o.temp - Math.max(0, Math.hypot(...o.wind) - 1.3) * 0.7;
    if (c && Math.abs(t - c.time) < 2700) { const k = 1 - Math.abs(t - c.time) / 2700, m = Math.min(1, k * 1.6), w = wind(c.wind_speed_10m, c.wind_direction_10m), tot = c.cloud_cover / 100, now = 1 - (1 - o.low) * (1 - o.mid) * (1 - o.high); o.src = "live"; o.at = c.time * 1000; o.temp = lerp(o.temp, c.temperature_2m, m); o.feels = lerp(o.feels, c.apparent_temperature, m); o.hum = lerp(o.hum, c.relative_humidity_2m, m); o.wind = [lerp(o.wind[0], w[0], m), lerp(o.wind[1], w[1], m)]; o.gust = lerp(o.gust, c.wind_gusts_10m, m); if (Math.abs(tot - now) > 0.12) o.low = clamp(lerp(o.low, tot > now ? 1 - (1 - tot) / Math.max(0.02, (1 - o.mid) * (1 - o.high)) : o.low * tot / Math.max(0.05, now), m), 0, 1); if (m > 0.5) { o.code = c.weather_code; pr = (c.precipitation || 0) * 4; sf = (c.snowfall || 0) * 4; } }
    /* il codice dice che cade qualcosa ma la somma è zero: pioviggine o nevischio appena visibili */
    if (o.code >= 51 && !pr && o.chance > 30) pr = 0.15; o.flakes = sf; o.rain = Math.max(0, pr - sf / 0.7); if (o.flakes > 0 && o.temp > 2.5) { o.rain = pr; o.flakes = 0; } if (o.rain > 0.05) o.film = Math.max(o.film, Math.min(0.5, 0.12 + o.rain * 0.4)); o.speed = Math.hypot(o.wind[0], o.wind[1]);
    /* quanto sole passa: radiazione diretta prevista contro quella di un cielo pulito */
    { const j = Math.min(n - 1, i + 1), al = sunAlt(h.time[j] - 1800), s = Math.sin(Math.max(0, al) * RAD), clear = s > 0.03 ? 950 * Math.pow(0.7, Math.pow(1 / (s + 0.05), 0.68)) * s : 0; o.sun = clear > 8 ? clamp((h.direct_radiation[j] || 0) / clear, 0, 1) : clamp(1 - o.low * 0.95 - o.mid * 0.6 - o.high * 0.2, 0, 1); }
    return fill(o);
  }
  const WORDS = {
    it: { 0: "Sereno", 1: "Quasi sereno", 2: "Poco nuvoloso", 3: "Coperto", 45: "Nebbia", 48: "Nebbia gelata", 51: "Pioviggine", 53: "Pioviggine", 55: "Pioviggine fitta", 56: "Pioviggine gelata", 57: "Pioviggine gelata", 61: "Pioggia leggera", 63: "Pioggia", 65: "Pioggia forte", 66: "Pioggia gelata", 67: "Pioggia gelata", 71: "Neve leggera", 73: "Neve", 75: "Neve fitta", 77: "Nevischio", 80: "Rovesci leggeri", 81: "Rovesci", 82: "Rovesci forti", 85: "Rovesci di neve", 86: "Rovesci di neve forti", 95: "Temporale", 96: "Temporale con grandine", 99: "Temporale con grandine" },
    en: { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog", 51: "Drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Light showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail" },
    zh: { 0: "晴朗", 1: "大致晴朗", 2: "局部多雲", 3: "陰天", 45: "有霧", 48: "凍霧", 51: "毛毛雨", 53: "毛毛雨", 55: "較密的毛毛雨", 56: "凍毛毛雨", 57: "凍毛毛雨", 61: "小雨", 63: "下雨", 65: "大雨", 66: "凍雨", 67: "凍雨", 71: "小雪", 73: "下雪", 75: "大雪", 77: "霰", 80: "小陣雨", 81: "陣雨", 82: "強陣雨", 85: "陣雪", 86: "強陣雪", 95: "雷雨", 96: "雷雨夾冰雹", 99: "雷雨夾冰雹" },
  };
  const icon = (o, night) => (o.code >= 95 ? "fulmine" : o.flakes > 0 || (o.code >= 71 && o.code <= 77) || o.code === 85 || o.code === 86 ? "neve" : o.rain > 0.05 ? "pioggia" : o.code === 45 || o.code === 48 ? "nebbia" : o.cloud > 0.72 ? "nuvola" : o.cloud > 0.3 ? (night ? "luna-nubi" : "sole-nubi") : night ? "luna" : "sole");
  const me = (root.Meteo = { load, at, use, usual, text: (o, l) => (WORDS[l] || WORDS.en)[o.code] || "", icon, fresh: () => !!D && Date.now() - got < 9e5, has: () => !!D, when: () => got, span: () => (D ? [D.hourly.time[0] * 1000, D.hourly.time[D.hourly.time.length - 1] * 1000] : null) });
})(typeof window !== "undefined" ? window : globalThis);
