/* I sensi del telefono per la vista dalla strada: orientamento, bussola, passi, posizione, fotocamera, schermo acceso.
   Ogni permesso si chiede solo dopo un tocco. Niente esce dal telefono. */
(function () {
  "use strict";
  const RAD = Math.PI / 180, DECL = 5.9; /* a Budapest il nord magnetico sta circa 6 gradi a est di quello vero */
  const S = { on: {}, has: {}, state: { moto: "no", bussola: "no", gps: "no", camera: "no" } }, turn = (a) => ((a % 360) + 360) % 360, near = (a) => ((a + 540) % 360) - 180, say = (k, v) => { S.state[k] = v; if (S.on.state) S.on.state(k, v); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let R = null, raw = null, off = null, offAbs = null, man = 0, calm = 0, last = 0, abs = false, smooth = null;

  /* dalla posa del telefono (alfa, beta, gamma) alla camera: destra, alto, avanti in est-nord-alto */
  function pose(a, b, g) {
    const ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), cb = Math.cos(b * RAD), sb = Math.sin(b * RAD), cg = Math.cos(g * RAD), sg = Math.sin(g * RAD);
    const X = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], Y = [-sa * cb, ca * cb, sb], Z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
    const t = (screen.orientation && screen.orientation.angle != null ? screen.orientation.angle : window.orientation || 0) * RAD, c = Math.cos(t), s = Math.sin(t);
    return [X.map((v, i) => v * c + Y[i] * s), Y.map((v, i) => v * c - X[i] * s), Z.map((v) => -v), Y];
  }
  const spin = (v, d) => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c, v[2]]; };   /* d gradi in senso orario visto dall'alto */
  const head = (v) => turn(Math.atan2(v[0], v[1]) / RAD);
  function feel(e) {
    if (e.beta == null || e.alpha == null) return; const now = performance.now(), P = pose(e.alpha, e.beta, e.gamma); let north = null;
    if (e.webkitCompassHeading != null && e.webkitCompassAccuracy >= 0) { /* iPhone: la bussola dà la direzione del lato alto, o del retro quando è in piedi */ const flat = Math.abs(P[3][2]) < 0.72, v = flat ? P[3] : P[2]; if (Math.hypot(v[0], v[1]) > 0.35) { north = near(e.webkitCompassHeading + DECL - head(v)); S.acc = e.webkitCompassAccuracy; } }
    else if (e.absolute || abs) north = DECL;
    if (north != null) { if (S.state.bussola !== "si") say("bussola", "si"); if (off == null) off = north; else { const d = near(north - off), k = Math.abs(d) > 35 ? 0.2 : 0.02; off = near(off + d * k); } }
    raw = P; const k = Math.min(1, (now - (last || now - 16)) / 16) * 0.42; last = now; const w = P.slice(0, 3).map((v) => spin(v, (off || 0) + man)); smooth = smooth ? smooth.map((v, i) => v.map((x, j) => x + (w[i][j] - x) * k)) : w;
    /* si raddrizza la terna dopo la media */
    const f = smooth[2], n = Math.hypot(...f) || 1, F = f.map((x) => x / n); let r = cross(F, smooth[1]); const m = Math.hypot(...r) || 1; r = r.map((x) => x / m); R = [r, cross(r, F), F]; S.heading = head(Math.abs(F[2]) > 0.8 ? R[1] : F); if (S.state.moto !== "si") say("moto", "si"); if (S.on.look) S.on.look(R, S.heading);
  }
  /* passi: picchi dell'accelerazione, uno ogni 0,3-1,1 secondi */
  let g0 = 9.81, peak = 0, t0 = 0, up = false, seen = 0;
  function shake(e) { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const m = Math.hypot(a.x, a.y, a.z), now = performance.now(); g0 += (m - g0) * 0.03; const d = m - g0; if (d > 1.15) { up = true; peak = Math.max(peak, d); } else if (up && d < 0.2) { up = false; const q = now - t0; t0 = now; if (q > 300 && q < 1200 && peak < 14) { if (++seen > 2) { S.steps = (S.steps || 0) + 1; if (S.on.step) S.on.step(Math.min(0.86, 0.58 + peak * 0.035)); } } else if (q > 1600) seen = 0; peak = 0; } }

  /* va chiamata dentro un tocco: iPhone e iPad mostrano la richiesta solo così */
  S.motion = async () => {
    try { const D = window.DeviceOrientationEvent, M = window.DeviceMotionEvent; if (!D) { say("moto", "manca"); return false; } const ask = []; if (D.requestPermission) ask.push(D.requestPermission()); if (M && M.requestPermission) ask.push(M.requestPermission()); const r = await Promise.all(ask); if (r.some((x) => x !== "granted")) { say("moto", "negato"); return false; } }
    catch (e) { say("moto", "negato"); return false; }
    stopMotion(); if ("ondeviceorientationabsolute" in window && !(window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission)) { abs = true; addEventListener("deviceorientationabsolute", feel); } else { abs = false; addEventListener("deviceorientation", feel); } addEventListener("devicemotion", shake);
    const ok = await new Promise((r) => { const t = performance.now(), i = setInterval(() => { if (raw) { clearInterval(i); r(true); } else if (performance.now() - t > 1600) { clearInterval(i); r(false); } }, 60); }); if (!ok) { if (abs) { removeEventListener("deviceorientationabsolute", feel); abs = false; addEventListener("deviceorientation", feel); const ok2 = await new Promise((r) => setTimeout(() => r(!!raw), 900)); if (ok2) return true; } say("moto", "manca"); } return ok;
  };
  const stopMotion = () => { removeEventListener("deviceorientationabsolute", feel); removeEventListener("deviceorientation", feel); removeEventListener("devicemotion", shake); raw = R = smooth = null; off = null; };
  S.still = () => { stopMotion(); say("moto", "no"); say("bussola", "no"); };
  S.basis = () => R; S.nudge = (d) => { man = near(man + d); }; S.set = (h) => { if (S.heading != null) man = near(man + near(h - S.heading)); };
  /* la direzione di marcia del GPS corregge piano la bussola, disturbata da tram e ferro */
  S.course = (c, v) => { if (S.heading == null || v < 0.9 || !R || Math.abs(R[2][2]) > 0.6) return; const d = near(c - S.heading); if (Math.abs(d) < 40) man = near(man + d * 0.04); };

  /* posizione: media pesata sull'incertezza, con i passi tra una lettura e l'altra */
  let wid = null, fix = null;
  S.position = (cb) => { if (!navigator.geolocation) { say("gps", "manca"); return; } if (wid != null) navigator.geolocation.clearWatch(wid); wid = navigator.geolocation.watchPosition((p) => {
    const c = p.coords, a = Math.max(4, c.accuracy || 30), t = p.timestamp || Date.now(); say("gps", "si"); if (!fix || t - fix.t > 20e3 || a < fix.a * 0.5) fix = { lon: c.longitude, lat: c.latitude, a, t }; else { const age = Math.min(8, (t - fix.t) / 1000), va = (fix.a + age * 1.6) ** 2, k = va / (va + a * a); fix = { lon: fix.lon + (c.longitude - fix.lon) * k, lat: fix.lat + (c.latitude - fix.lat) * k, a: Math.sqrt((1 - k) * va), t }; } if (c.heading != null && !isNaN(c.heading)) S.course(c.heading, c.speed || 0); fix.v = c.speed; cb(fix, p); }, (e) => { say("gps", e.code === 1 ? "negato" : "debole"); if (S.on.gps) S.on.gps(e.code); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); };
  S.advance = (m) => { if (!fix || S.heading == null) return null; const k = 111320; fix = { ...fix, lon: fix.lon + (Math.sin(S.heading * RAD) * m) / (k * Math.cos(fix.lat * RAD)), lat: fix.lat + (Math.cos(S.heading * RAD) * m) / k, a: fix.a + 0.25 }; return fix; };
  S.away = () => { if (wid != null) navigator.geolocation.clearWatch(wid); wid = null; fix = null; say("gps", "no"); };

  /* fotocamera posteriore dietro la scena, senza microfono e senza registrare niente */
  let stream = null; S.camera = async (video) => { try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); video.srcObject = stream; video.muted = true; video.setAttribute("playsinline", ""); await video.play(); say("camera", "si"); return true; } catch (e) { say("camera", e && e.name === "NotAllowedError" ? "negato" : "manca"); return false; } };
  S.dark = (video) => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; if (video) video.srcObject = null; say("camera", "no"); };
  /* schermo sempre acceso mentre si cammina */
  let lock = null; const keep = async () => { try { if (navigator.wakeLock && !lock && !document.hidden) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } } catch (e) { lock = null; } }; let want = false; document.addEventListener("visibilitychange", () => { if (want) keep(); });
  S.awake = (v) => { want = v; if (v) keep(); else if (lock) { lock.release(); lock = null; } }; S.buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* iPhone non vibra dal browser */ } };
  S.secure = window.isSecureContext; S._pose = pose; S._feel = feel; S._shake = shake; window.Sensi = S;
})();
