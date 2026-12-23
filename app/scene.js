/* La scena 3D: terreno, città, Danubio, luce del sole all'ora scelta, percorso e tram. Sta sopra MapLibre come un livello suo. */
(function () {
  "use strict";
  const RAD = Math.PI / 180, LON0 = 19.05, LAT0 = 47.4975, S = 1 / (2 * Math.PI * 6371008.8 * Math.cos(LAT0 * RAD)), RIVER = 97.6, EX = 1;
  const mx = (lon) => (lon + 180) / 360, my = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / Math.PI) / 2, MX0 = mx(LON0), MY0 = my(LAT0);
  const loc = (lon, lat) => [(mx(lon) - MX0) / S, (MY0 - my(lat)) / S];
  const geo = (x, y) => [(MX0 + x * S) * 360 - 180, (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * (MY0 - y * S)))) - Math.PI / 2) / RAD];
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* --- quote del suolo --- */
  const DEM = (() => {
    const d = window.DEM; if (!d) return null;
    const s = atob(d.b), n = d.w * d.h, a = new Float32Array(n); let i = 0, v = 0;
    for (let k = 0; k < n; k++) { let c = s.charCodeAt(i++); if (c === 128) { c = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8) | (s.charCodeAt(i + 2) << 16); if (c & 0x800000) c -= 0x1000000; i += 3; } else if (c > 127) c -= 256; v += c; const h = v / 4 + 90; a[k] = RIVER + (h - RIVER) * EX; }
    return { w: d.w, h: d.h, x: d.x, y: d.y, step: d.step, a };
  })();
  function elev(x, y) {
    if (!DEM) return 0;
    const i = clamp((x - DEM.x) / DEM.step, 0, DEM.w - 1.001), j = clamp((DEM.y - y) / DEM.step, 0, DEM.h - 1.001), a = i | 0, b = j | 0, u = i - a, v = j - b, k = b * DEM.w + a, d = DEM.a;
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + DEM.w] * (1 - u) + d[k + DEM.w + 1] * u) * v;
  }
  /* tessere di quota per il terreno di MapLibre, disegnate sul telefono: PNG senza compressione */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function png(w, h, rgb) {
    const row = w * 3 + 1, raw = new Uint8Array(row * h); for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * row + 1);
    const nb = Math.ceil(raw.length / 65535), z = new Uint8Array(2 + nb * 5 + raw.length + 4); z[0] = 0x78; z[1] = 1; let p = 2, a = 1, b = 0;
    for (let i = 0; i < nb; i++) { const s = raw.subarray(i * 65535, (i + 1) * 65535), n = s.length; z[p] = i === nb - 1 ? 1 : 0; z[p + 1] = n & 255; z[p + 2] = n >> 8; z[p + 3] = ~n & 255; z[p + 4] = (~n >> 8) & 255; z.set(s, p + 5); p += 5 + n; }
    for (let i = 0; i < raw.length;) { const e = Math.min(raw.length, i + 3800); for (; i < e; i++) { a += raw[i]; b += a; } a %= 65521; b %= 65521; }
    z[p] = b >> 8; z[p + 1] = b & 255; z[p + 2] = a >> 8; z[p + 3] = a & 255;
    const out = new Uint8Array(8 + 25 + 12 + z.length + 12), dv = new DataView(out.buffer); out.set([137, 80, 78, 71, 13, 10, 26, 10]); let o = 8;
    const chunk = (t, d) => { dv.setUint32(o, d.length); for (let i = 0; i < 4; i++) out[o + 4 + i] = t.charCodeAt(i); out.set(d, o + 8); let c = 0xffffffff; for (let i = o + 4; i < o + 8 + d.length; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8); dv.setUint32(o + 8 + d.length, (c ^ 0xffffffff) >>> 0); o += 12 + d.length; };
    const hd = new Uint8Array(13), hv = new DataView(hd.buffer); hv.setUint32(0, w); hv.setUint32(4, h); hd[8] = 8; hd[9] = 2; chunk("IHDR", hd); chunk("IDAT", z); chunk("IEND", new Uint8Array(0));
    return out.buffer;
  }
  function demTile(z, x, y) {
    const n = 2 ** z, c = new Uint8Array(256 * 256 * 3);
    for (let j = 0, k = 0; j < 256; j++) { const ly = (MY0 - (y + (j + 0.5) / 256) / n) / S; for (let i = 0; i < 256; i++, k += 3) { const h = elev(((x + (i + 0.5) / 256) / n - MX0) / S, ly) + 32768; c[k] = h >> 8; c[k + 1] = h & 255; c[k + 2] = (h - Math.floor(h)) * 256; } }
    return png(256, 256, c);
  }

  /* --- sole --- */
  function sun(ms) {
    const d = ms / 864e5 - 0.5 + 2440588 - 2451545, M = RAD * (357.5291 + 0.98560028 * d), L = M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M)) + RAD * 102.9372 + Math.PI, e = RAD * 23.4397;
    const dec = Math.asin(Math.sin(L) * Math.sin(e)), ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L)), H = RAD * (280.16 + 360.9856235 * d) + LON0 * RAD - ra, f = LAT0 * RAD;
    const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)), az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(f) - Math.tan(dec) * Math.cos(f)) + Math.PI;
    return { alt: alt / RAD, az: ((az / RAD) % 360 + 360) % 360 };
  }
  /* --- tavolozze per altezza del sole: giorno, sole basso, tramonto, ora blu, notte --- */
  const PAL = [
    [13, { land: "#e6e6dc", park: "#c6d6b8", wood: "#b2c7a5", water: "#7fb0bd", road: "#fdfcf8", main: "#ffffff", edge: "#d3d3c7", rail: "#aeb1a6", text: "#33423c", halo: "#f6f7f1", sky: "#6fa8d6", hor: "#dce9ee", haze: "#d9e3e4", sunc: [1.02, 0.94, 0.8], amb: [0.5, 0.55, 0.62], glow: 0, lit: 0.05, sh: 0.36 }],
    [5, { land: "#e3d5bf", park: "#c3c198", wood: "#adae84", water: "#a9a5a4", road: "#fff6e6", main: "#fffaf0", edge: "#cfbfa6", rail: "#a99c88", text: "#43392f", halo: "#fbf0dd", sky: "#86a6cc", hor: "#ffd9a6", haze: "#f0d3ad", sunc: [1.2, 0.82, 0.48], amb: [0.45, 0.45, 0.53], glow: 0.12, lit: 0.16, sh: 0.34 }],
    [-1, { land: "#a08c8b", park: "#7f7a70", wood: "#6c6a64", water: "#86708a", road: "#c9b2a6", main: "#dcc0ac", edge: "#83706f", rail: "#7b6a6a", text: "#2a2024", halo: "#e8cfc0", sky: "#5a6aa0", hor: "#ff9d68", haze: "#d79a83", sunc: [0.7, 0.36, 0.22], amb: [0.42, 0.38, 0.48], glow: 0.55, lit: 0.42, sh: 0.1 }],
    [-6, { land: "#2c3650", park: "#26344a", wood: "#212e43", water: "#20406a", road: "#46506a", main: "#6a6470", edge: "#222b42", rail: "#3a4462", text: "#dfe4f2", halo: "#1c2540", sky: "#182a58", hor: "#8a6f96", haze: "#48507c", sunc: [0.1, 0.12, 0.26], amb: [0.3, 0.33, 0.5], glow: 0.95, lit: 0.55, sh: 0 }],
    [-12, { land: "#0d141b", park: "#0d1a1b", wood: "#0b1618", water: "#071c30", road: "#262f3a", main: "#3d3a38", edge: "#0a1016", rail: "#252d38", text: "#d8dcdc", halo: "#0b1118", sky: "#040a1a", hor: "#1b2a48", haze: "#111b2e", sunc: [0.09, 0.12, 0.2], amb: [0.15, 0.18, 0.27], glow: 1, lit: 0.38, sh: 0 }],
  ];
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255), css = (c) => "#" + c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, "0")).join("");
  function palette(alt) {
    let i = 0; while (i < PAL.length - 2 && alt < PAL[i + 1][0]) i++;
    const [a, A] = PAL[i], [b, B] = PAL[i + 1], t = clamp((a - alt) / (a - b), 0, 1), o = {};
    for (const k in A) o[k] = typeof A[k] === "string" ? css(hex(A[k]).map((v, j) => lerp(v, hex(B[k])[j], t))) : Array.isArray(A[k]) ? A[k].map((v, j) => lerp(v, B[k][j], t)) : lerp(A[k], B[k], t);
    return o;
  }

  /* --- mappa di base --- */
  const z = (...s) => ["interpolate", ["exponential", 1.5], ["zoom"], ...s], cls = (...c) => ["match", ["get", "class"], c, true, false], and = (...f) => ["all", ...f];
  const surface = ["!=", ["get", "brunnel"], "tunnel"], dry = ["match", ["get", "brunnel"], ["tunnel", "bridge"], false, true], NAME = ["coalesce", ["get", "name"], ["get", "name:latin"]];
  function baseLayers(K) {
    const line = (id, f, c, w, o) => ({ id, type: "line", source: "omt", "source-layer": "transportation", filter: f, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c, "line-width": w }, ...o });
    const label = (id, layer, f, size, font, o) => ({ id, type: "symbol", source: "omt", "source-layer": layer, filter: f, layout: { "text-field": NAME, "text-font": [font], "text-size": size, "text-max-width": 8, ...(o && o.l) }, paint: { "text-color": K.text, "text-halo-color": K.halo, "text-halo-width": 1.3, ...(o && o.p) }, ...(o && o.x) });
    return [
      { id: "land", type: "background", paint: { "background-color": K.land } },
      { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", filter: cls("wood"), paint: { "fill-color": K.wood, "fill-antialias": false } },
      { id: "grass", type: "fill", source: "omt", "source-layer": "landcover", filter: cls("grass"), paint: { "fill-color": K.park, "fill-antialias": false } },
      { id: "park", type: "fill", source: "omt", "source-layer": "landuse", filter: cls("cemetery", "pitch", "playground", "zoo"), paint: { "fill-color": K.park, "fill-antialias": false } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", filter: surface, paint: { "fill-color": K.water } },
      line("rail", and(cls("rail", "transit"), dry), K.rail, z(12, 0.6, 16, 2.4), { minzoom: 12 }),
      line("path", and(cls("path", "track"), dry, ["==", ["geometry-type"], "LineString"]), K.road, z(14, 0.4, 17, 2.6), { minzoom: 14.5 }),
      line("edge", and(cls("motorway", "trunk", "primary", "secondary", "tertiary", "minor"), dry), K.edge, z(12, 1, 14, 3.6, 17, 17), { minzoom: 12 }),
      line("minor", and(cls("minor", "service", "tertiary"), dry), K.road, z(12.5, 0.4, 14, 2, 17, 13), { minzoom: 12.5 }),
      line("glow", and(cls("motorway", "trunk", "primary", "secondary", "tertiary", "minor"), dry), "#ff9a3c", z(11, 2, 14, 10, 17, 44), { paint: { "line-color": "#ff9a3c", "line-width": z(11, 2, 14, 10, 17, 44), "line-blur": z(11, 2, 14, 9, 17, 36), "line-opacity": K.glow * 0.3 } }),
      line("bridge", and(cls("motorway", "trunk", "primary", "secondary", "tertiary"), ["==", ["get", "brunnel"], "bridge"]), K.main, z(8, 0.6, 13.4, 3), { maxzoom: 13.4 }),
      line("main", and(cls("motorway", "trunk", "primary", "secondary"), dry), K.main, z(8, 0.6, 12, 1.8, 14, 4.6, 17, 20)),
      { id: "roadworks", type: "line", source: "works", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["match", ["get", "k"], "lezaras", "#d43d2a", "#f08a24"], "line-width": z(12, 2, 16, 8), "line-opacity": 0.9 } },
      label("l-street2", "transportation_name", cls("minor", "service", "path"), z(15, 9.5, 18, 13), "Noto Sans Regular", { l: { "symbol-placement": "line" }, x: { minzoom: 17 } }),
      label("l-street", "transportation_name", cls("primary", "secondary", "tertiary", "trunk"), z(13, 9.5, 17, 13.5), "Noto Sans Regular", { l: { "symbol-placement": "line", "symbol-spacing": 420 }, x: { minzoom: 14 } }),
      label("l-water", "water_name", ["has", "name"], z(11, 12, 16, 17), "Noto Sans Italic", { l: { "symbol-placement": "line", "text-letter-spacing": 0.12 } }),
      label("l-area", "place", cls("suburb", "quarter", "neighbourhood"), z(12, 10, 15, 13), "Noto Sans Regular", { l: { "text-transform": "uppercase", "text-letter-spacing": 0.08 }, p: { "text-opacity": 0.75 }, x: { minzoom: 12, maxzoom: 15.2 } }),
      label("l-city", "place", cls("city", "town"), z(4, 11, 10, 17), "Noto Sans Bold", { x: { maxzoom: 12 } }),
    ];
  }
  /* colori che seguono la luce */
  const TINT = { land: ["background-color", "land"], wood: ["fill-color", "wood"], grass: ["fill-color", "park"], park: ["fill-color", "park"], water: ["fill-color", "water"], rail: ["line-color", "rail"], path: ["line-color", "road"], edge: ["line-color", "edge"], minor: ["line-color", "road"], main: ["line-color", "main"], bridge: ["line-color", "main"] };

  /* --- ponti: estremi reali, sagome semplificate --- */
  const BR = [["catene", -675, 107, -269, 224, 202, "#d6cbb4", 14.8, 11.5, 2.5, 0, 11.25, 10.4], ["liberta", 234, -1410, 503, -1207, 175, "#4a7a63", 20, 11, 2, 0, 11.4, 10.9], ["elisabetta", -231.3, -820.4, 103.7, -649.4, 290, "#eef0ec", 27, 12, 3, 0, 12, 11.6], ["archi", -752, 1910.5, -481, 1912.5, 0, "#d9c37a", 25, 12, 1.2, 3, 11.75, 11.75], ["archi", -482.8, 1910.4, -259.8, 1800.4, 0, "#d9c37a", 25, 12, 1.2, 3, 11.75, 11.75], ["archi", 817.3, -2216.7, 1180.3, -1945.7, 0, "#8fa39a", 26, 12, 1.5, 3, 11.75, 11.75], ["archi", 1058, -3183, 1551, -3199, 0, "#b8bdbb", 30, 12, 1, 4], ["archi", -257.5, 4637.6, 643.5, 4330.6, 0, "#b9b6ac", 35, 12, 1, 11]]
    .map(([t, a, b, c, d, span, col, w, deck, rise, arches, d0, d1]) => ({ d0: d0 || deck, d1: d1 || deck, t, x: (a + c) / 2, y: (b + d) / 2, len: Math.hypot(c - a, d - b), ang: Math.atan2(d - b, c - a), span, c: col, w, deck, rise, arches }));
  /* quota di strada: sui ponti si passa in alto, non sull'acqua */
  function road(x, y) {
    const g = elev(x, y);
    for (const b of BR) {
      const dx = x - b.x, dy = y - b.y, c = Math.cos(b.ang), s = Math.sin(b.ang), us = dx * c + dy * s, u = Math.abs(us), v = Math.abs(-dx * s + dy * c), h = b.len / 2;
      if (v > b.w / 2 + 9 || u > h + 90) continue;
      const deck = RIVER + lerp(b.d0, b.d1, Math.min(1, Math.max(0, us / b.len + 0.5))) + b.rise * (1 - Math.pow(Math.min(1, u / h), 2));
      return u <= h ? deck : lerp(deck, g, (u - h) / 90);
    }
    return g;
  }

  /* --- programmi grafici --- */
  const HEAD = "#version 300 es\nprecision highp float;precision highp int;\n";
  const COMMON = `uniform vec3 uSun,uSunC,uAmb,uHaze,uSky;uniform float uNight,uGlow,uLit,uSnow,uHz;
  float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  vec3 haze(vec3 c,float d){return mix(c,uHaze,1.-exp(-pow(max(d-1.15,0.)*uHz,1.5)));}`;
  const CITY_V = HEAD + `uniform mat4 M;uniform vec3 T,uCut;uniform float uGrow,uW;layout(location=0)in vec4 a;layout(location=1)in vec4 n;layout(location=2)in vec4 c;layout(location=3)in vec2 h;
  out vec3 vN,vC;out vec4 vP;out float vD;flat out float vK;
  void main(){vec3 p=a.xyz*.1;float hb=h.x*.1;float g=uGrow;vec2 w=T.xy+p.xy;if(uCut.z>0.)g*=mix(1.,smoothstep(.0,1.,(distance(w,uCut.xy)-22.)/95.)*.86+.14,step(n.w*127.,1.5));p.z-=max(hb,0.)*(1.-g);
  vN=n.xyz;vC=c.rgb;vK=n.w*127.;vP=vec4(a.w*.1,hb,h.y*.1,c.a*255.);gl_Position=M*vec4(p,1.);vD=gl_Position.w*uW;}`;
  const CITY_F = HEAD + COMMON + `in vec3 vN,vC;in vec4 vP;in float vD;flat in float vK;out vec4 o;
  void main(){vec3 N=normalize(vN);bool lm=vK>1.5&&vK<4.5;bool wall=vK<.5||(vK>1.5&&vK<2.5);vec3 c=vC,e=vec3(0.);float hb=vP.y,seed=floor(vP.w+.5);
  if(wall){float g0=lm?5.4:4.5,fh=lm?5.2:3.65,bw=lm?3.4:2.9;bool gf=hb<g0;vec2 q=gf?vec2(vP.x/(bw*1.45),hb/g0):vec2(vP.x/bw,(hb-g0)/fh);vec2 w=fwidth(q)+1e-4,f=fract(q),id=floor(q);
    float far=smoothstep(.4,1.1,max(w.x,w.y));vec2 lo=gf?vec2(.16,.05):vec2(.3,.2),hi=gf?vec2(.84,.72):vec2(.7,.8);vec2 s=smoothstep(lo-w,lo+w,f)*(1.-smoothstep(hi-w,hi+w,f));
    float mean=(hi.x-lo.x)*(hi.y-lo.y),on=step(hb,vP.z-1.1)*step(.2,hb),win=mix(s.x*s.y,mean,far)*on;
    float sill=(gf?smoothstep(.86,.9,f.y):smoothstep(.0,.05,f.y)*(1.-smoothstep(.07,.13,f.y)))*(1.-far)*on;
    float r=h2(id+vec2(seed*7.3,seed*3.1)),pl=gf?.62:(lm?uLit*.5:uLit),lit=mix(step(r,pl),pl,far);
    c*=1.+sill*.12;c=mix(c,mix(c*.34,uSky*.62,.38),win*.82);
    vec3 lamp=mix(vec3(1.,.68,.32),vec3(1.,.88,.66),h2(id.yx+seed));e+=lamp*win*lit*uNight*(gf?1.15:.98);
    c*=mix(.7,1.,smoothstep(-2.,13.,hb));e+=vC*vec3(1.,.6,.26)*exp(-max(hb,0.)/6.5)*uGlow*(lm?.2:.5);}
  else c=mix(c,vec3(.93,.95,.98),uSnow*.86*smoothstep(.25,.8,N.z));
  float d=max(dot(N,uSun),0.);vec3 L=c*(uAmb*(.82+.18*N.z)+uSunC*d);
  if(lm){float f=wall?.2+.62*exp(-max(hb,0.)/19.):.1+.3*exp(-max(hb-14.,0.)/34.);f*=.74+.26*max(dot(N,normalize(vec3(.55,-.6,.3))),0.)*2.;e+=c*vec3(1.12,.76,.36)*uGlow*f;}
  if(vK>4.5)e+=vec3(1.,.66,.3)*uGlow*.16;
  o=vec4(haze(L+e,vD),1.);}`;
  const SH_V = HEAD + `uniform mat4 M;uniform vec2 uS;uniform float uGrow,uW;layout(location=0)in vec4 a;layout(location=3)in vec2 h;out float vD;
  void main(){vec3 p=a.xyz*.1;float hb=max(h.x*.1,0.)*uGrow;p.z+=-h.x*.1+.35;p.xy+=uS*hb;gl_Position=M*vec4(p,1.);gl_Position.z-=.00002*gl_Position.w;vD=gl_Position.w*uW;}`;
  const SH_F = HEAD + `uniform vec4 uC;uniform float uHz;in float vD;out vec4 o;void main(){o=vec4(uC.rgb,uC.a*exp(-pow(max(vD-1.15,0.)*uHz,1.5)));}`;
  const WA_V = HEAD + `uniform mat4 M;uniform vec3 T;uniform float uW;layout(location=0)in vec4 a;out vec3 vW;out float vD;void main(){vec3 p=a.xyz*.1;vW=T+p;gl_Position=M*vec4(p,1.);vD=gl_Position.w*uW;}`;
  const WA_F = HEAD + COMMON + `uniform vec3 uCam,uWater,uHor;uniform float uT;in vec3 vW;in float vD;out vec4 o;
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
  float wv(vec2 p){return vn(p*.045+vec2(uT*.05,uT*.11))*1.5+vn(p*.13+vec2(-uT*.09,uT*.16))*.6+vn(p*.41+vec2(uT*.2,uT*.26))*.24;}
  void main(){vec2 p=vW.xy;float k=.9/(1.+vD*vD*.7),e=.7,h=wv(p);vec3 N=normalize(vec3(-(wv(p+vec2(e,0))-h)*k,-(wv(p+vec2(0,e))-h)*k,1.)),V=normalize(uCam-vW),R=reflect(-V,N);
  float fr=.05+.9*pow(1.-max(dot(N,V),0.),3.2);vec3 c=mix(uWater*(.8+.25*h/2.3),mix(uHor,uSky,clamp(R.z*1.7,0.,1.)),fr);
  c+=uSunC*pow(max(dot(R,uSun),0.),90.)*1.5*(1.-uNight);
  vec2 q=normalize(V.xy+1e-4);float st=vn(vec2(dot(p,vec2(-q.y,q.x))*.11,dot(p,q)*.012))*.6+vn(vec2(dot(p,vec2(-q.y,q.x))*.35,dot(p,q)*.05-uT*.35))*.4;
  c+=vec3(1.,.62,.27)*uGlow*exp(-max(R.z,0.)*5.5)*mix(smoothstep(.42,.9,st),.16,smoothstep(1.1,2.6,vD))*.8;o=vec4(haze(c,vD),1.);}`;
  const RB_V = HEAD + `uniform mat4 M;uniform float uWid,uW;layout(location=0)in vec3 a;layout(location=1)in vec3 s;layout(location=2)in vec2 d;out float vS,vL,vD;flat out float vM;
  void main(){vec3 p=a+vec3(s.xy*s.z*uWid,0.);vS=s.z;vL=d.x;vM=d.y;gl_Position=M*vec4(p,1.);gl_Position.z-=.00006*gl_Position.w;vD=gl_Position.w*uW;}`;
  const RB_F = HEAD + `uniform float uT,uWid,uA,uNight;in float vS,vL,vD;flat in float vM;out vec4 o;
  void main(){float e=fwidth(vS)*1.2,a=1.-smoothstep(1.-e,1.,abs(vS));vec3 y=vec3(1.,.82,.12),ink=mix(vec3(.08,.14,.12),vec3(1.),uNight);vec3 c;float w=uWid;
  if(vM<.5){float p=w*2.7,x=(fract(vL/p)-.5)*p/w;float r=length(vec2(x,vS));a=1.-smoothstep(.72,.72+max(e,.04),r);float q=fract((vL-uT*w*5.)/(w*46.));c=mix(ink,y,smoothstep(.82,1.,q));if(uNight>.5&&a>.0)c=mix(c,vec3(1.),.1);}
  else{float k=smoothstep(.62-e,.62,abs(vS));c=mix(y,vec3(.07,.12,.11),k);if(vM>1.5){float p=w*3.4;a*=smoothstep(.0,.08,fract(vL/p)-.0)*(1.-smoothstep(.62,.7,fract(vL/p)));}float q=fract((vL-uT*w*9.)/(w*60.));c+=vec3(1.,.95,.7)*smoothstep(.86,1.,q)*(1.-k)*.55;}
  o=vec4(c,a*uA*(1.-smoothstep(3.5,7.,vD)));}`;
  const IN_V = HEAD + `uniform mat4 M;uniform float uW;layout(location=0)in vec3 a;layout(location=1)in vec3 n;layout(location=2)in vec4 p;layout(location=3)in vec4 q;layout(location=4)in vec4 k;out vec3 vN,vL;out vec4 vK;out float vD;
  void main(){vec3 s=vec3(q.x,q.y,q.z);vec3 l=a*s;float c=cos(p.w),z=sin(p.w);vec3 w=vec3(l.x*c-l.y*z,l.x*z+l.y*c,l.z)+p.xyz;vN=vec3(n.x*c-n.y*z,n.x*z+n.y*c,n.z);vL=a;vK=k;gl_Position=M*vec4(w,1.);vD=gl_Position.w*uW;}`;
  const IN_F = HEAD + COMMON + `uniform float uT;in vec3 vN,vL;in vec4 vK;in float vD;out vec4 o;
  void main(){vec3 N=normalize(vN),c=vK.rgb,e=vec3(0.);float side=1.-step(.5,abs(N.z));float win=side*step(.46,vL.z)*step(vL.z,.82);float pil=step(.12,fract((vL.x+.5)*3.));if(abs(vL.x)>.499)pil=1.;
  c=mix(c,vec3(.07,.1,.11),win*pil*.9);e+=vec3(1.,.84,.55)*win*pil*uNight;if(side<.5)c=mix(vec3(.86,.87,.84),c,.25);float fl=vK.a>4.?vK.a-8.:vK.a;if(fl>.5&&vL.x>.499&&vL.z<.4)e+=vec3(1.,.95,.8)*(.3+uNight);if(fl<-.5&&vL.x<-.499&&vL.z<.4)e+=vec3(.9,.08,.05)*(.2+uNight*.8);
  if(vK.a>4.){vec2 g=vec2(vL.x*26.,vL.z*9.),i=floor(g);vec2 q=fract(g)-.5;float tw=.55+.45*sin(uT*2.4+h2(i)*40.);float b=smoothstep(.42,.1,length(q))*tw;vec3 hue=mix(vec3(1.,.74,.32),h2(i.yx)>.5?vec3(.5,.8,1.):vec3(1.,.42,.5),step(.62,h2(i+3.)));e+=hue*b*(.35+uNight*1.5);}
  vec3 L=c*(uAmb*1.1+uSunC*max(dot(N,uSun),0.)+.14+uGlow*.25);o=vec4(haze(L+e,vD),1.);}`;
  const LP_V = HEAD + `uniform mat4 M;uniform float uW,uPx;layout(location=0)in vec3 a;out float vF;void main(){gl_Position=M*vec4(a,1.);float d=gl_Position.w*uW;gl_PointSize=clamp(uPx/d,1.5,46.);vF=1.-smoothstep(1.6,4.2,d);}`;
  const LP_F = HEAD + `uniform float uGlow;in float vF;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(1.-r,0.),2.6)*.75+smoothstep(.3,.0,r)*.7;o=vec4(vec3(1.,.72,.36)*a*uGlow*vF,0.);}`;
  const SN_V = HEAD + `uniform float uT,uAsp,uPx;layout(location=0)in vec3 a;out float vA;void main(){float d=.35+a.z*.65;vec2 p=vec2(fract(a.x+sin(uT*.35+a.z*40.)*.018+uT*.012*d),fract(a.y-uT*.085*d));gl_Position=vec4(p*2.-1.,0.,1.);gl_PointSize=uPx*(1.2+3.6*a.z*a.z);vA=.35+.6*a.z;}`;
  const SN_F = HEAD + `in float vA;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.25,r)*vA;o=vec4(vec3(a),a);}`;

  const mul = (a, b) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const tr = (m, x, y) => { const o = new Float32Array(m); for (let r = 0; r < 4; r++) o[12 + r] = m[r] * x + m[4 + r] * y + m[12 + r]; return o; };

  /* --- scena --- */
  function Scene(el, opts) {
    const me = { ready: false, dead: false, on: { move: [], tap: [] } }, still = matchMedia("(prefers-reduced-motion: reduce)");
    const st = { K: null, sun: null, snow: 0, cut: null, route: [], fleet: null, busy: 0, flat: false, night: 0, last: 0, play: false, tiles: new Map(), wait: new Map(), queue: [], marks: [], gen: 0, seq: 0, t0: performance.now(), hold: 0 };
    let map, gl, prog = {}, worker, url, rib = null, lamps = null, lampN = 0, snowBuf = null, box = null, inst = null;

    const hourMs = (day, min) => Date.UTC(2030, 5, 1 + day, 0, min - 60);
    function light(ms) {
      const s = sun(ms), K = palette(s.alt), a = Math.max(s.alt, 2.5) * RAD, A = s.az * RAD;
      st.sunv = s.alt > -3 ? [Math.sin(A) * Math.cos(a), Math.cos(A) * Math.cos(a), Math.sin(a)] : [0.36, -0.48, 0.8];
      st.K = K; st.sun = s; st.night = smooth(1, -7, s.alt); st.ms = ms;
      if (me.ready) tint();
      return s;
    }
    function tint() {
      const K = st.K; for (const id in TINT) map.setPaintProperty(id, TINT[id][0], K[TINT[id][1]]);
      map.setPaintProperty("glow", "line-opacity", K.glow * 0.3);
      for (const id of ["l-street", "l-street2", "l-water", "l-area", "l-city"]) { map.setPaintProperty(id, "text-color", K.text); map.setPaintProperty(id, "text-halo-color", K.halo); }
      map.setSky(sky(K)); map.triggerRepaint();
      /* con il rilievo acceso MapLibre tiene le tessere già disegnate: a luce ferma si ridisegnano tutte, altrimenti restano pezzi con la luce di prima */
      clearTimeout(tint.t); tint.t = setTimeout(() => { if (map.terrain) { map.terrain.tileManager.freeRtt(); map.triggerRepaint(); } }, 160);
    }
    const sky = (K) => ({ "sky-color": K.sky, "horizon-color": K.hor, "fog-color": K.haze, "sky-horizon-blend": 0.75, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.55, "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 3, 1, 8, 0] });

    /* --- maglie --- */
    function program(v, f) {
      const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("programma: " + gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u };
    }
    function upload(m) {
      if (!m || !m.n) return null; const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 8); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 12); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.SHORT, false, 20, 16);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); return { vao, vb, ib, n: m.n };
    }
    const drop = (m) => { if (m) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); } };
    function ask(msg) { return new Promise((ok, no) => { const id = ++st.seq; st.wait.set(id, { ok, no }); worker.postMessage({ id, ...msg }); }); }
    function startWorker() {
      const src = window.EARCUT_SRC + ";(" + window.CITYWORKER + ")();";
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      worker.onmessage = (e) => { const w = st.wait.get(e.data.id); if (!w) return; st.wait.delete(e.data.id); if (e.data.err) w.no(new Error(e.data.err)); else w.ok(e.data.r); };
      const lm = window.LANDMARKS || [], hide = lm.flatMap((l) => l.hide || []);
      worker.postMessage({ cfg: { url, mx0: MX0, my0: MY0, s: S, river: RIVER, hide }, dem: DEM });
      loadMarks();
    }
    /* monumenti e ponti; "gen" cambia se la scheda grafica molla la mappa, e le risposte di prima non valgono più */
    function loadMarks() {
      const gen = st.gen, put = (id) => (r) => { if (gen === st.gen) mark(r, id); };
      for (const l of window.LANDMARKS || []) { const [x, y] = l.x != null ? [l.x, l.y] : loc(l.lon, l.lat); ask({ lm: { ...l, x, y } }).then(put(l.id), warn); }
      for (const b of BR) ask({ br: b.t === "elisabetta" ? { ...b, rw: 23, rampa: [[102, -650.2, 109.5], [139, -634.5, 107.9], [163.6, -624, 107.1], [190.9, -611, 106], [216, -598, 105.3]] } : b }).then(put(b.t), warn);
    }
    const warn = (e) => { (me.errors = me.errors || []).push(String(e && e.message)); };
    const mark = (r, id) => { st.marks.push({ id, x: r.x, y: r.y, m: upload(r.m), t: performance.now() }); me.wake(1500); };

    /* quali tessere servono: le più vicine a dove si guarda */
    function need() {
      if (!me.ready || !worker) return; const zoom = map.getZoom(); if (zoom < 12.9) return;
      const c = map.getCenter(), p = loc(c.lng, c.lat), b = map.getBearing() * RAD, R = clamp(850 + 520 * 2 ** (16.4 - zoom), 1100, 3400), f = (map.getPitch() / 60) * R * 0.42, q = [p[0] + Math.sin(b) * f, p[1] + Math.cos(b) * f], n = 16384, k = 1 / (n * S), want = [];
      const tx = (MX0 + q[0] * S) * n, ty = (MY0 - q[1] * S) * n, r = R / k;
      for (let x = Math.floor(tx - r); x <= Math.floor(tx + r); x++) for (let y = Math.floor(ty - r); y <= Math.floor(ty + r); y++) { const d = Math.hypot(Math.max(x - tx, 0, tx - x - 1), Math.max(y - ty, 0, ty - y - 1)) * k; if (d < R) want.push({ x, y, d, id: x + "/" + y }); }
      want.sort((a, b2) => a.d - b2.d); want.length = Math.min(want.length, 20); const now = performance.now();
      want.forEach((t) => { const h = st.tiles.get(t.id); if (h) h.seen = now; }); st.queue = want.filter((t) => !st.tiles.has(t.id));
      pump();
      if (st.tiles.size > 34) [...st.tiles.entries()].filter(([, t]) => t.seen !== now && !t.wait).sort((a, b2) => a[1].seen - b2[1].seen).slice(0, st.tiles.size - 28).forEach(([id, t]) => { drop(t.m); drop(t.w); st.tiles.delete(id); });
    }
    function pump() {
      while (st.busy < 3 && st.queue.length) {
        const t = st.queue.shift(); if (st.tiles.has(t.id)) continue; const h = { wait: true, seen: performance.now() }; st.tiles.set(t.id, h); st.busy++;
        ask({ x: t.x, y: t.y }).then((r) => { h.m = upload(r.m); h.w = upload(r.w); h.x = r.x; h.y = r.y; h.t = performance.now(); h.wait = false; me.wake(1500); }, (e) => { warn(e); st.tiles.delete(t.id); }).finally(() => { st.busy--; pump(); });
      }
    }

    /* --- percorso --- */
    function ribbon(legs) {
      const v = [], ix = []; let L = 0;
      for (const g of legs) {
        const pts = []; for (const c of g.c) { const p = loc(c[0], c[1]), q = pts[pts.length - 1]; if (q) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 0.6) continue; const n = Math.min(400, Math.ceil(d / 22)); for (let i = 1; i < n; i++) pts.push([lerp(q[0], p[0], i / n), lerp(q[1], p[1], i / n)]); } pts.push(p); }
        if (pts.length < 2) continue; const mode = g.m === "walk" ? 0 : g.m === "taxi" ? 2 : 1, base = v.length / 8;
        pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; if (i) L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); const h = road(p[0], p[1]) + 2.4; for (const s of [-1, 1]) v.push(p[0], p[1], h, -dy, dx, s, L, mode); if (i) { const k = base + i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
      }
      if (rib) { gl.deleteVertexArray(rib.vao); gl.deleteBuffer(rib.vb); gl.deleteBuffer(rib.ib); rib = null; } if (!ix.length) return;
      const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null); rib = { vao, vb, ib, n: ix.length };
    }
    function makeBox() {
      const v = [], F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]]; for (const n of F) { const a = n[0] ? [0, 1, 0] : [1, 0, 0], b = n[2] ? [0, 1, 0] : [0, 0, 1], q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; for (const [s, t] of q) { const p = [0, 1, 2].map((i) => (n[i] + a[i] * s + b[i] * t) * 0.5); v.push(p[0], p[1], p[2] + 0.5, ...n); } }
      const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, ib); [[2, 0], [3, 16], [4, 32]].forEach(([i, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, o); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null); box = { vao, ib, n: v.length / 6 }; inst = new Float32Array(12 * 900);
    }
    function setLamps(list) { const v = new Float32Array(list.length * 3); list.forEach((p, i) => v.set(p, i * 3)); if (!lamps) { lamps = { vao: gl.createVertexArray(), vb: gl.createBuffer() }; } gl.bindVertexArray(lamps.vao); gl.bindBuffer(gl.ARRAY_BUFFER, lamps.vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); lampN = list.length; }
    function defaultLamps() {
      const o = []; for (const b of BR) { const c = Math.cos(b.ang), s = Math.sin(b.ang), n = Math.floor(b.len / 24); for (let i = 0; i <= n; i++) for (const v of [-b.w / 2, b.w / 2]) { const u = -b.len / 2 + (b.len * i) / n, z0 = RIVER + b.d0 + (b.d1 - b.d0) * (i / n) + b.rise * (1 - Math.pow((2 * u) / b.len, 2)); o.push([b.x + u * c - v * s, b.y + u * s + v * c, z0 + 5]); } }
      for (const l of (window.TRAMS && window.TRAMS.quay) || []) { let left = 0; for (let i = 1; i < l.length; i++) { const p = loc(...l[i - 1]), q = loc(...l[i]), d = Math.hypot(q[0] - p[0], q[1] - p[1]); while (left < d) { const t = left / d, x = lerp(p[0], q[0], t) - ((q[1] - p[1]) / d) * 7, y = lerp(p[1], q[1], t) + ((q[0] - p[0]) / d) * 7; o.push([x, y, road(x, y) + 5]); left += 34; } left -= d; } }
      setLamps(o);
    }

    /* --- disegno --- */
    const layer = {
      id: "city", type: "custom", renderingMode: "3d",
      onAdd(m, g) {
        gl = g; if (!(g instanceof WebGL2RenderingContext)) throw new Error("serve WebGL2");
        prog = { city: program(CITY_V, CITY_F), sh: program(SH_V, SH_F), wa: program(WA_V, WA_F), rb: program(RB_V, RB_F), in: program(IN_V, IN_F), lp: program(LP_V, LP_F), sn: program(SN_V, SN_F) };
        makeBox(); defaultLamps(); const s = new Float32Array(2100); for (let i = 0; i < s.length; i++) s[i] = Math.random(); snowBuf = { vao: gl.createVertexArray(), vb: gl.createBuffer() }; gl.bindVertexArray(snowBuf.vao); gl.bindBuffer(gl.ARRAY_BUFFER, snowBuf.vb); gl.bufferData(gl.ARRAY_BUFFER, s, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
        if (st.route.length) ribbon(st.route);
      },
      render(g, args) {
        const zoom = map.getZoom(); if (zoom < 11.6) return; const P0 = args.defaultProjectionData; if (P0.projectionTransition > 0) return;
        const L = mul(P0.mainMatrix, [S, 0, 0, 0, 0, -S, 0, 0, 0, 0, S, 0, MX0, MY0, 0, 1]), K = st.K, now = performance.now(), T = (now - st.t0) / 1000, c = map.getCenter(), cp = loc(c.lng, c.lat), ch = elev(cp[0], cp[1]), cw = L[3] * cp[0] + L[7] * cp[1] + L[11] * ch + L[15], W = 1 / cw, t = map.transform, ca = t.getCameraLngLat ? t.getCameraLngLat() : c, cam = [...loc(ca.lng, ca.lat), t.getCameraAltitude ? t.getCameraAltitude() : 900];
        const scale = smooth(12.9, 13.9, zoom), hz = lerp(0.32, 0.2, smooth(14, 17, zoom)), col = { sky: hex(K.sky), haze: hex(K.haze), hor: hex(K.hor), water: hex(K.water) };
        const common = (p) => { gl.useProgram(p.p); const u = p.u; u.uSun && gl.uniform3fv(u.uSun, st.sunv); u.uSunC && gl.uniform3fv(u.uSunC, K.sunc); u.uAmb && gl.uniform3fv(u.uAmb, K.amb); u.uHaze && gl.uniform3fv(u.uHaze, col.haze); u.uSky && gl.uniform3fv(u.uSky, col.sky); u.uNight && gl.uniform1f(u.uNight, st.night); u.uGlow && gl.uniform1f(u.uGlow, K.glow); u.uLit && gl.uniform1f(u.uLit, K.lit); u.uSnow && gl.uniform1f(u.uSnow, st.snow); u.uHz && gl.uniform1f(u.uHz, hz); u.uW && gl.uniform1f(u.uW, W); u.uT && gl.uniform1f(u.uT, T); return u; };
        const grow = (t0) => { const q = clamp((now - t0) / 1100, 0, 1), e = 1 - Math.pow(1 - q, 3); return (still.matches ? 1 : e) * scale; };
        gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        const list = []; if (scale > 0.01) for (const h of st.tiles.values()) if (!h.wait) list.push(h);
        /* città e monumenti */
        gl.disable(gl.BLEND); let u = common(prog.city); gl.uniform3f(u.uCut, st.cut ? st.cut[0] : 0, st.cut ? st.cut[1] : 0, st.cut ? 1 : 0);
        const solid = (h, m, t0) => { if (!m) return; gl.uniformMatrix4fv(u.M, false, tr(L, h.x, h.y)); gl.uniform3f(u.T, h.x, h.y, 0); gl.uniform1f(u.uGrow, grow(t0)); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
        if (scale > 0.01) { for (const h of list) solid(h, h.m, h.t); for (const h of st.marks) solid(h, h.m, h.t); }
        /* acqua */
        if (scale > 0.4) { u = common(prog.wa); gl.uniform3fv(u.uCam, cam); gl.uniform3fv(u.uWater, col.water); gl.uniform3fv(u.uHor, col.hor); for (const h of list) if (h.w) { gl.uniformMatrix4fv(u.M, false, tr(L, h.x, h.y)); gl.uniform3f(u.T, h.x, h.y, 0); gl.bindVertexArray(h.w.vao); gl.drawElements(gl.TRIANGLES, h.w.n, gl.UNSIGNED_INT, 0); } }
        /* mezzi */
        const nv = st.fleet && zoom > 12.6 ? st.fleet(inst, { mpp: (Math.cos(LAT0 * RAD) * 40075016.7) / (512 * 2 ** zoom), at: cp, R: clamp(700 * 2 ** (16.6 - zoom), 700, 5200), road, loc }) : 0;
        if (nv) { u = common(prog.in); gl.uniformMatrix4fv(u.M, false, new Float32Array(L)); gl.bindVertexArray(box.vao); gl.bindBuffer(gl.ARRAY_BUFFER, box.ib); gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, nv * 12), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, box.n, nv); }
        /* ombre: un solo strato, grazie allo stencil */
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        if (K.sh > 0.02 && scale > 0.5 && zoom > 13.4) {
          gl.enable(gl.STENCIL_TEST); gl.stencilMask(255); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
          u = common(prog.sh); const v = st.sunv, k = Math.min(1 / Math.max(v[2], 0.09), 9), n = Math.hypot(v[0], v[1]) || 1, q = Math.hypot(v[0], v[1]) * k; gl.uniform2f(u.uS, (-v[0] / n) * q, (-v[1] / n) * q); gl.uniform4f(u.uC, 0.12, 0.14, 0.24, K.sh * smooth(1, 6, st.sun.alt));
          for (const h of [...list, ...st.marks]) if (h.m) { gl.uniformMatrix4fv(u.M, false, tr(L, h.x, h.y)); gl.uniform1f(u.uGrow, grow(h.t)); gl.bindVertexArray(h.m.vao); gl.drawElements(gl.TRIANGLES, h.m.n, gl.UNSIGNED_INT, 0); }
          gl.clear(gl.STENCIL_BUFFER_BIT); gl.disable(gl.STENCIL_TEST);
        }
        /* percorso: tenue attraverso i palazzi, pieno dove si vede */
        if (rib) { u = common(prog.rb); const mpp = (Math.cos(LAT0 * RAD) * 40075016.7) / (512 * 2 ** zoom); gl.uniform1f(u.uWid, Math.max(2.1, mpp * 3.4)); gl.uniformMatrix4fv(u.M, false, new Float32Array(L)); gl.bindVertexArray(rib.vao); gl.disable(gl.DEPTH_TEST); gl.uniform1f(u.uA, 0.42); gl.drawElements(gl.TRIANGLES, rib.n, gl.UNSIGNED_INT, 0); gl.enable(gl.DEPTH_TEST); gl.uniform1f(u.uA, 1); gl.drawElements(gl.TRIANGLES, rib.n, gl.UNSIGNED_INT, 0); }
        /* lampioni */
        if (K.glow > 0.05 && lampN && zoom > 13) { gl.blendFunc(gl.ONE, gl.ONE); u = common(prog.lp); gl.uniform1f(u.uPx, 5.5 * (window.devicePixelRatio || 1) * 2 ** (zoom - 15.5) * 1.6 + 5); gl.uniformMatrix4fv(u.M, false, new Float32Array(L)); gl.bindVertexArray(lamps.vao); gl.drawArrays(gl.POINTS, 0, lampN); }
        if (st.snow > 0.02) { gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); u = common(prog.sn); gl.uniform1f(u.uPx, window.devicePixelRatio || 1); gl.bindVertexArray(snowBuf.vao); gl.drawArrays(gl.POINTS, 0, Math.round(700 * st.snow)); }
        gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); st.frames = (st.frames || 0) + 1;
      },
    };

    /* --- ciclo: si anima solo quando serve, per non scaldare il telefono --- */
    let raf = 0, awake = 0;
    me.wake = (ms) => { awake = Math.max(awake, performance.now() + (ms || 12000)); if (!raf) raf = requestAnimationFrame(tick); };
    function tick(now) { raf = 0; if (me.dead || document.hidden || st.asleep) return; if (now - st.last > 30) { st.last = now; map && map.triggerRepaint(); } if (now < awake || st.play) raf = requestAnimationFrame(tick); }
    document.addEventListener("visibilitychange", () => { if (!document.hidden) me.wake(4000); });

    me.start = async (o) => {
      light(o.ms); const K = st.K;
      if (DEM) maplibregl.addProtocol("quota", async (p) => { const m = p.url.match(/(\d+)\/(\d+)\/(\d+)/); return { data: demTile(+m[1], +m[2], +m[3]) }; });
      const style = {
        version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", transition: { duration: 0, delay: 0 }, projection: { type: o.globe ? "globe" : "mercator" },
        sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" }, works: { type: "geojson", data: { type: "FeatureCollection", features: [] } }, ...(DEM ? { dem: { type: "raster-dem", tiles: ["quota://{z}/{x}/{y}"], tileSize: 256, encoding: "terrarium", minzoom: 8, maxzoom: 13 } } : {}) },
        layers: baseLayers(K), sky: sky(K),
      };
      map = me.map = new maplibregl.Map({ container: el, style, center: o.center || [LON0, LAT0], zoom: o.zoom || 13, pitch: o.pitch || 0, bearing: o.bearing || 0, minZoom: 1.5, maxZoom: 19, maxPitch: 78, attributionControl: false, fadeDuration: 150, pixelRatio: Math.min(window.devicePixelRatio || 1, 2), canvasContextAttributes: { antialias: true, powerPreference: "high-performance" } });
      map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Copernicus DEM" }), "bottom-left");
      let nt = 0; map.on("move", () => { const n = performance.now(); if (n - nt > 220) { nt = n; need(); } me.wake(6000); me.on.move.forEach((f) => f()); }); map.on("moveend", need);
      map.on("click", (e) => me.on.tap.forEach((f) => f(e)));
      await new Promise((ok, no) => { map.once("load", ok); setTimeout(() => no(new Error("mappa")), o.timeout || 15000); });
      const src = map.getSource("omt"); url = src.tiles && src.tiles[0];
      if (DEM && !st.flat) map.setTerrain({ source: "dem", exaggeration: 1 });
      try { map.addLayer(layer, "l-water"); startWorker(); } catch (e) { warn(e); map.addLayer({ id: "city-simple", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 13, filter: ["!=", ["get", "hide_3d"], true], paint: { "fill-extrusion-color": "#e3d9c4", "fill-extrusion-height": ["coalesce", ["get", "render_height"], 5], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.9 } }, "l-street2"); }
      me.ready = true; need(); me.wake(8000);
      /* telefoni che chiudono la grafica in secondo piano: MapLibre rifà la sua parte, qui si rifà la città */
      map.on("webglcontextlost", () => { me.ready = false; st.gen++; st.queue = []; st.tiles.clear(); st.marks.length = 0; lamps = rib = box = snowBuf = null; });
      map.on("webglcontextrestored", () => { let k = 0; const back = () => { if (me.dead) return; if (!(map.style && map.style._loaded && map.getLayer("l-water"))) { if (k++ < 150) setTimeout(back, 100); return; } me.ready = true; if (worker && !map.getLayer("city")) { try { map.addLayer(layer, "l-water"); loadMarks(); } catch (e) { warn(e); } } tint(); need(); me.wake(6000); }; back(); });
      setTimeout(() => { const a = el.querySelector(".maplibregl-ctrl-attrib"); if (a) { a.classList.remove("maplibregl-compact-show"); a.removeAttribute("open"); } }, 5000);
      return me;
    };
    me.light = light; me.hourMs = hourMs; me.sun = sun; me.elev = elev; me.road = road; me.loc = loc; me.geo = geo; me.state = st;
    me.snow = (v) => { st.snow = v; me.wake(4000); };
    me.route = (legs) => { st.route = legs; if (gl) ribbon(legs); me.wake(3000); };
    me.fleet = (fn) => { st.fleet = fn; me.wake(4000); };
    me.cut = (lon, lat) => { st.cut = lon == null ? null : loc(lon, lat); me.wake(1500); };
    me.play = (v) => { st.play = v; me.wake(1000); };
    me.sleep = (v) => { st.asleep = v; if (!v) me.wake(3000); };
    me.works = (fc) => { const s = map && map.getSource("works"); if (s) s.setData(fc); };
    me.flat = (v) => { st.flat = v; if (map) { map.setTerrain(v || !DEM ? null : { source: "dem", exaggeration: 1 }); map.easeTo({ pitch: v ? 0 : 58, duration: 700 }); } };
    me.lamps = () => gl && defaultLamps();
    return me;
  }
  window.Scene = { make: Scene, sun, palette, elev, road, loc, geo, RIVER, BR, DEM, MX0, MY0, S };
})();
