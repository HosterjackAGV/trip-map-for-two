"""I loghi veri dei negozi di Budapest per le insegne della vista dalla strada.

Uso: python -I insegne.py            rifa' tutto; in rete chiede solo quello che manca in ../research/insegne/scaricati
     python -I insegne.py controlla  rilegge i file prodotti e li verifica, senza rete
Legge ../research/strade/Budapest.osm.pbf (negozi e servizi con brand:wikidata), ../content/places.json e ../research/insegne/scelte.txt,
la tabella delle scelte: per ogni marca il file di Commons, come si tratta l'immagine, i colori dell'insegna, il tipo, la forma.
Una marca che nella tabella non c'e' prende da sola il logo P154 di Wikidata.
Scrive ../app/insegne.webp, ../app/insegne.js, ../app/vendor/insegne.txt, ../research/insegne/foglio*.png e note.md.
Entrano solo file ospitati su Wikimedia Commons con licenza libera o di pubblico dominio, letta dall'API. Quello che arriva dalla rete e' solo dato.
"""
import collections, gzip, hashlib, io, json, math, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
sys.path.append(os.path.join(os.environ.get("APPDATA", ""), "Python", "Python%d%d" % sys.version_info[:2], "site-packages"))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
Image.MAX_IMAGE_PIXELS = 60_000_000
QUI = os.path.dirname(os.path.abspath(__file__)); RADICE = os.path.dirname(QUI)
LAV = os.path.join(RADICE, "research", "insegne"); GIU = os.path.join(LAV, "scaricati"); os.makedirs(GIU, exist_ok=True)
APP = os.path.join(RADICE, "app"); PBF = os.path.join(RADICE, "research", "strade", "Budapest.osm.pbf")
BB = (19.013, 47.468, 19.102, 47.532); VICINO = 400   # riquadro; metri da un luogo del viaggio per le marche con una sola insegna
LARGO, ARIA = 2048, 4                                  # larghezza dell'atlante, vuoto fra un logo e l'altro (serve alle miniature della scheda video)

# ---------------------------------------------------------------- rete, con memoria su disco
UA = "travel-planner-test/0.1 (non-commercial)"; WD = "https://www.wikidata.org/w/api.php"; CO = "https://commons.wikimedia.org/w/api.php"
PAUSA = {"api": 6.2, "file": 2.0}; ultima = [0.0]; richieste = [0]   # l'API ne accetta una decina al minuto
def prendi(url, tipo):
    for giro in range(7):
        time.sleep(max(0, ultima[0] + PAUSA[tipo] - time.time()))
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"}), timeout=90) as r:
                b = r.read(); ultima[0] = time.time(); richieste[0] += 1
                return gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b
        except urllib.error.HTTPError as e:
            ultima[0] = time.time()
            if e.code not in (429, 500, 502, 503, 504): raise
            time.sleep(min(120, int(e.headers.get("Retry-After") or 0) or 5 * 2 ** giro))
        except (urllib.error.URLError, TimeoutError, ConnectionError): ultima[0] = time.time(); time.sleep(5 * 2 ** giro)
    raise SystemExit("la rete non risponde: " + url[:160])
def api(base, nome, **q):
    s = urllib.parse.urlencode(sorted({**q, "format": "json", "formatversion": "2", "maxlag": "5"}.items()))
    f = os.path.join(GIU, "%s-%s.json.gz" % (nome, hashlib.sha1((base + s).encode()).hexdigest()[:12]))
    if os.path.exists(f): return json.loads(gzip.open(f, "rb").read())
    for giro in range(8):
        d = json.loads(prendi(base + "?" + s, "api")); e = d.get("error", {}).get("code")
        if e in ("maxlag", "ratelimited"): time.sleep(8 * 2 ** giro); continue
        if e: raise SystemExit("API %s: %s" % (nome, d["error"]))
        gzip.open(f, "wb").write(json.dumps(d, ensure_ascii=False).encode()); return d
    raise SystemExit("API occupata: " + nome)
def leggi(f, senno=None):
    f = os.path.join(LAV, f); return json.load(open(f, encoding="utf-8")) if os.path.exists(f) else senno
def scrivi(f, d): json.dump(d, open(os.path.join(LAV, f), "w", encoding="utf-8"), ensure_ascii=False)
pulisci = lambda s: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or "").replace("&amp;", "&").replace("&#039;", "'").replace("&quot;", '"').replace("&nbsp;", " ").replace("\u2014", "-").replace("\u2013", "-")).strip()
norma = lambda s: re.sub(r"\s+", " ", "".join(c for c in unicodedata.normalize("NFKD", (s or "").lower()) if not unicodedata.combining(c))).strip()

# ---------------------------------------------------------------- insegne vere, da OpenStreetMap
def insegne():
    """tutti i negozi e servizi del ritaglio con una marca o un nome: [chiave, valore, nome, marca, wikidata, lon, lat, gestore]"""
    f = "osm.json"; firma = [os.path.getsize(PBF), int(os.path.getmtime(PBF))]; d = leggi(f)
    if d and d["firma"] == firma: return d["p"]
    import osmium
    P = []
    class H(osmium.SimpleHandler):
        def fai(s, t, lon, lat):
            if not (BB[0] < lon < BB[2] and BB[1] < lat < BB[3]): return
            k = "shop" if "shop" in t else "amenity"
            P.append([k, t[k], t.get("name", ""), t.get("brand", ""), t.get("brand:wikidata", ""), round(lon, 6), round(lat, 6), t.get("operator", "")])
        def node(s, n):
            t = n.tags
            if ("shop" in t or "amenity" in t) and ("brand:wikidata" in t or "name" in t or "brand" in t): s.fai(t, n.location.lon, n.location.lat)
        def way(s, w):
            t = w.tags
            if ("shop" in t or "amenity" in t) and ("brand:wikidata" in t or "name" in t or "brand" in t):
                q = [(n.location.lon, n.location.lat) for n in w.nodes if n.location.valid()]
                if q: s.fai(t, sum(a for a, _ in q) / len(q), sum(b for _, b in q) / len(q))
    H().apply_file(PBF, locations=True, idx="flex_mem")
    scrivi(f, dict(firma=firma, p=P)); return P
def luoghi():
    L = json.load(open(os.path.join(RADICE, "content", "places.json"), encoding="utf-8")); o = []
    for x in L:
        c = x.get("c") or [x.get("lon"), x.get("lat")]
        if c[0] is not None: o.append(c)
    return o
metri = lambda a, b: math.hypot((a[0] - b[0]) * 75300, (a[1] - b[1]) * 111200)

# ---------------------------------------------------------------- la tabella delle scelte
def scelte():
    """righe: id | nome | file | trattamento | fondo | testo | tipo | forma | da dove viene il colore | filtro o nota
    id: Q123, oppure Q123,Q456 (doppioni della stessa marca), oppure Q123:altro (stesso numero ma insegna diversa, scelta dal filtro sul nome), oppure +nome (marca che in OSM non ha il numero, trovata dal filtro)"""
    R = []
    for n, r in enumerate(open(os.path.join(LAV, "scelte.txt"), encoding="utf-8"), 1):
        if not r.strip() or r.startswith("#"): continue
        v = [x.strip() for x in r.rstrip("\n").split("|")]
        if len(v) < 9: raise SystemExit("scelte.txt riga %d: %d campi" % (n, len(v)))
        v += [""] * (11 - len(v)); R.append(dict(zip(("id", "n", "file", "tratt", "sf", "tx", "t", "f", "fonte", "filtro", "nota"), v)))
    return R

# ---------------------------------------------------------------- Commons: licenza, autore, miniatura
LIBERA = re.compile(r"^(public domain|pd\b|pdm|cc0|cc[- ]by(-sa)?[- ]\d|cc by(-sa)?$|attribution$|copyrighted free use|fal$|gfdl|mit$|ogl|apache|no restrictions)", re.I)
CAMPI = "LicenseShortName|License|LicenseUrl|Artist|Credit|UsageTerms|Copyrighted|Restrictions|AttributionRequired|Attribution"
def dettagli(titoli):
    D = leggi("dettagli.json", {}); m = [t for t in dict.fromkeys(titoli) if t not in D]
    for i in range(0, len(m), 50):
        g = m[i:i + 50]; d = api(CO, "ii", action="query", titles="|".join("File:" + t for t in g), prop="imageinfo", iiprop="url|size|mime|extmetadata|user|timestamp", iiurlwidth="960", iiextmetadatafilter=CAMPI, redirects="1")["query"]
        nor = {x["from"]: x["to"] for x in d.get("normalized", [])}; red = {x["from"]: x["to"] for x in d.get("redirects", [])}; per = {p["title"]: p for p in d["pages"]}
        for t in g:
            k = "File:" + t; k = nor.get(k, k); k = red.get(k, k); p = per.get(k) or {}
            if not p.get("imageinfo"): D[t] = dict(manca=1); continue
            j = p["imageinfo"][0]; e = {a: pulisci(str(b.get("value"))) for a, b in j.get("extmetadata", {}).items()}
            D[t] = dict(t=k[5:], w=j["width"], h=j["height"], mime=j["mime"], url=j["url"], mini=j.get("thumburl"), pag=j["descriptionurl"], ut=j.get("user"), m=e)
        scrivi("dettagli.json", D)
    return D
def scarica(d):
    """l'immagine a larghezza standard (500 o 960); gli SVG arrivano gia' disegnati in PNG; un originale piu' piccolo si prende com'e'"""
    svg = "svg" in d["mime"]; url = d["mini"] if svg or d["w"] > 960 else d["url"]
    if not svg and d["w"] <= 960 and d["mime"] not in ("image/png", "image/jpeg", "image/gif", "image/webp"): url = d["mini"]
    est = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower()
    f = os.path.join(GIU, "img-%s%s" % (hashlib.sha1(url.encode()).hexdigest()[:14], est if est in (".png", ".jpg", ".jpeg", ".gif", ".webp") else ".bin"))
    if not os.path.exists(f):
        b = prendi(url, "file"); open(f + ".tmp", "wb").write(b); os.replace(f + ".tmp", f)
    return f

# ---------------------------------------------------------------- immagini
hx = lambda s: tuple(int(s.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)); xh = lambda c: "#%02x%02x%02x" % tuple(int(round(max(0, min(1, float(v))) * 255)) for v in c)
def apri(f):
    im = Image.open(f); im.seek(0) if getattr(im, "n_frames", 1) > 1 else None
    return np.asarray(im.convert("RGBA")).astype(np.float32) / 255
def rimappa(a, coppie, zona=0.05):
    """Ogni punto e' un colore della lista o una sfumatura fra due: si cambia lista tenendo la sfumatura. Destinazione '-' = trasparente. Toglie anche il rumore dei JPEG."""
    S = np.array([hx(s) for s, _ in coppie], np.float32); D = np.array([(0, 0, 0, 0) if d == "-" else (*hx(d), 1) for _, d in coppie], np.float32); D[:, :3] *= D[:, 3:]
    p = a[..., :3].reshape(-1, 3); meglio = np.full(len(p), 1e9, np.float32); o = np.zeros((len(p), 4), np.float32)
    for i in range(len(S)):
        for j in range(i + 1, len(S)):
            v = S[j] - S[i]; t = np.clip((p - S[i]) @ v / max(1e-9, float(v @ v)), 0, 1); d = ((p - S[i] - t[:, None] * v) ** 2).sum(1); k = d < meglio - 1e-7
            t = np.clip((t[k] - zona) / (1 - 2 * zona), 0, 1)[:, None]; meglio[k] = d[k]; o[k] = D[i] * (1 - t) + D[j] * t
    o *= a[..., 3].reshape(-1, 1); al = o[:, 3:]; o[:, :3] = np.where(al > 1e-4, o[:, :3] / np.maximum(al, 1e-4), 0); return o.reshape(a.shape)
def tinta(a, c, x0=0, y0=0, x1=1, y1=1):
    H, W = a.shape[:2]; o = a.copy(); o[round(y0 * H):round(y1 * H), round(x0 * W):round(x1 * W), :3] = hx(c); return o
def bordo(a, c="#ffffff", soglia=0.10):
    """toglie il fondo di colore c solo dove tocca il margine, e sfuma il contorno: il bianco dentro il logo resta"""
    from scipy import ndimage as nd
    c = np.array(hx(c), np.float32); d = np.sqrt(((a[..., :3] - c) ** 2).sum(2)); f = (d < soglia) | (a[..., 3] < 0.05); L, n = nd.label(f); b = set(np.unique(np.concatenate([L[0], L[-1], L[:, 0], L[:, -1]]))) - {0}
    via = np.isin(L, list(b)); dist, (iy, ix) = nd.distance_transform_edt(~nd.binary_dilation(via, iterations=3) == 0, return_indices=True); dentro = a[iy, ix, :3]
    vic = nd.binary_dilation(via, iterations=3) & ~via; v = dentro - c; t = np.clip(((a[..., :3] - c) * v).sum(2) / np.maximum(1e-4, (v * v).sum(2)), 0, 1); o = a.copy()
    o[..., 3] = np.where(via, 0, np.where(vic, a[..., 3] * t, a[..., 3])); o[vic, :3] = dentro[vic]; return o
def quadro(a, p, w, h):
    """raddrizza un cartello fotografato: quattro angoli in frazioni dell'immagine (alto sinistra, alto destra, basso destra, basso sinistra)"""
    import cv2
    H, W = a.shape[:2]; s = np.float32([(p[i] * W, p[i + 1] * H) for i in range(0, 8, 2)]); M = cv2.getPerspectiveTransform(s, np.float32([(0, 0), (w, 0), (w, h), (0, h)]))
    return np.clip(cv2.warpPerspective(a, M, (w, h), flags=cv2.INTER_AREA if np.linalg.norm(s[1] - s[0]) > w else cv2.INTER_CUBIC), 0, 1)
def rilievo(p):
    """quanto un punto e' piu' chiaro di quello che ha intorno: per le lettere su legno o vetro con riflessi"""
    from scipy import ndimage as nd
    l = p.min(2); return l - nd.gaussian_filter(l, p.shape[1] / 40)
CANALI = dict(rilievo=rilievo, luce=lambda p: p.min(2), chiaro=lambda p: p.max(2), buio=lambda p: 1 - p.max(2), giallo=lambda p: p[..., 0] - p[..., 2], verde=lambda p: p[..., 1] - np.maximum(p[..., 0], p[..., 2]), rosso=lambda p: p[..., 0] - np.maximum(p[..., 1], p[..., 2]))
def maschera(a, canali, lo, hi):
    """tiene di una foto solo quello che e' chiaro, scuro, giallo, verde o rosso ('giallo+buio' = l'uno o l'altro): sotto lo sparisce, sopra hi e' pieno"""
    o = a.copy(); o[..., 3] *= np.clip((np.max([CANALI[k](a[..., :3]) for k in canali.split("+")], 0) - lo) / (hi - lo), 0, 1); return o
def spazza(a, quanto=0.0006):
    """via i granelli: le macchie piu' piccole di quella parte dell'immagine"""
    from scipy import ndimage as nd
    L, n = nd.label(a[..., 3] > .25, np.ones((3, 3))); c = np.bincount(L.ravel(), minlength=n + 1); via = (c < quanto * L.size)[L] & (L > 0); o = a.copy(); o[..., 3][nd.binary_dilation(via, iterations=2) & (via | (L == 0))] = 0; return o
def liscia(a, s=2.0, k=3.0, m=0.5):
    """contorni puliti per i ritagli da foto: sfoca la trasparenza di s punti e poi la stringe intorno a m (piu' basso = tratti piu' grossi)"""
    from scipy import ndimage as nd
    o = a.copy(); o[..., 3] = np.clip((nd.gaussian_filter(o[..., 3], s) - m) * k + .5, 0, 1); return o
def tappa(a, m=0.5):
    """riempie col colore vicino i buchi che non arrivano al margine"""
    from scipy import ndimage as nd
    L, n = nd.label(a[..., 3] < m); fuori = set(np.unique(np.concatenate([L[0], L[-1], L[:, 0], L[:, -1]]))); buco = nd.binary_dilation((L > 0) & ~np.isin(L, list(fuori)), iterations=2) & ~np.isin(L, list(fuori - {0})); _, (iy, ix) = nd.distance_transform_edt(buco | (a[..., 3] < .95), return_indices=True)
    o = a.copy(); o[buco, :3] = a[iy, ix, :3][buco]; o[buco, 3] = 1; return o
def sfoca(a, s):
    from scipy import ndimage as nd
    return np.stack([nd.gaussian_filter(a[..., c], s) for c in range(4)], 2)
def uniforma(a, passo=61):
    """toglie luci e ombre da un muro chiaro fotografato: divide per il colore del muro li' intorno, che diventa bianco"""
    from scipy import ndimage as nd
    o = a.copy()
    for c in range(3): f = nd.gaussian_filter(nd.grey_closing(a[..., c], size=(passo, passo), mode="nearest"), passo / 3); o[..., c] = np.clip(a[..., c] / np.maximum(f, .05), 0, 1)
    return o
def tabaccaio(a, n=480):
    """Il disco dei Nemzeti Dohanybolt dalla foto di Kalvin ter: cerchi ridisegnati con le misure prese li', T e lettere prese dalla foto.
    Il disco grande e' coperto in alto a destra da quello sporgente: lo spicchio che manca viene da quest'ultimo."""
    H, W = a.shape[:2]; disco = lambda cx, cy, rx, ry: quadro(a, [(cx - rx) / W, (cy - ry) / H, (cx + rx) / W, (cy - ry) / H, (cx + rx) / W, (cy + ry) / H, (cx - rx) / W, (cy + ry) / H], n, n)[..., :3].min(2)
    g = np.clip((disco(248, 229, 107, 115.8) - .30) / .14, 0, 1); p = np.clip((disco(848, 183, 54.1, 60.7) - .66) / .16, 0, 1)
    y, x = np.mgrid[:n, :n]; r = np.hypot(x + .5 - n / 2, y + .5 - n / 2) / n; ang = np.degrees(np.arctan2(x - n / 2, n / 2 - y)); bianco = np.where((ang > 26) & (ang < 101) & (r > .3), p, g)
    k = lambda q: np.clip((q - r) * n + .5, 0, 1)[..., None]; o = np.ones((n, n, 4), np.float32); c = np.array(hx("#5a2e24")) * np.ones((n, n, 1))
    for q, col in ((.488, "#ffffff"), (.474, "#5a2e24"), (.291, "#c62b26"), (.233, "#ffffff"), (.157, "#12824c")): c = c * (1 - k(q)) + np.array(hx(col)) * k(q)
    m = (bianco * (((r > .305) & (r < .462) & ~((ang > 84) & (ang < 102)) & ~((r > .45) & (ang > 80) & (ang < 135))) | (r < .15)))[..., None]; o[..., :3] = c * (1 - m) + m; o[..., 3] = np.clip((.5 - r) * n + .5, 0, 1); return o
def bubi(a, L=568, H=324, m=12):
    """Il logo dei Bubi dalla foto della stazione: lo stesso adesivo visto tre volte (parafango davanti, parafango a sinistra, colonnina), raddrizzato sugli stessi quattro angoli,
    portato a verde, rosso e bianco e mediato. Tre viste da 70 punti insieme dicono piu' di una. Nel pannello il bianco sta solo nel tondo e nelle lettere."""
    import cv2; from scipy import ndimage as nd
    h, w = a.shape[:2]; S = T = 0; n = np.float32([(0, 0), (L, 0), (L, H), (0, H)]); mis = (L + 2 * m, H + 2 * m)
    for q, peso in ((".70014 .68409 .78856 .72670 .78867 .79034 .70272 .74330", 1), (".08745 .50169 .16017 .49172 .16586 .53887 .09523 .55129", 1), (".57346 .03501 .61353 .03821 .61308 .08077 .57475 .07893", .35)):
        v = [float(x) for x in q.split()]; M = cv2.getPerspectiveTransform(n, np.float32([(v[i] * w, v[i + 1] * h) for i in range(0, 8, 2)])); c = cv2.perspectiveTransform(np.float32([[(-m, -m), (L + m, -m), (L + m, H + m), (-m, H + m)]]), M)[0]
        p = quadro(a, [t for x, y in c for t in (x / w, y / h)], *mis); med = lambda x, y, r=6: np.median(p[y + m - r:y + m + r, x + m - r:x + m + r, :3].reshape(-1, 3), 0)
        o = rimappa(p, [(xh(med(40, 290)), "-"), (xh(med(150, 140)), "#000000"), (xh(np.median([med(425, 60), med(510, 70), med(420, 80), med(512, 80)], 0)), "#ffffff")]); S = S + peso * o[..., 0] * o[..., 3]; T = T + peso * o[..., 3]
    b = nd.gaussian_filter(S / np.maximum(T, 1e-3), 1.5); al = np.clip((nd.gaussian_filter(T / 2.35, 2.2) - .5) * 5 + .5, 0, 1); b = np.clip((b - .55) * 4 + .5, 0, 1); y, x = np.mgrid[:mis[1], :mis[0]]; pieno = (np.hypot(x - 478, y - 109) < 68) | ((x > 212) & (x < 540) & (y > 218) & (y < 300)); bianco = (np.hypot(x - 478, y - 109) < 78) | ((x > 196) & (x < 552) & (y > 206) & (y < 310))
    pannello = np.zeros(al.shape, np.uint8); cv2.fillPoly(pannello, [np.int32([(388, 0), (mis[0], 0), mis, (96, mis[1]), (96, 262), (236, 188), (330, 124), (376, 70)])], 1); b[(pannello > 0) & ~bianco] = 0; al[pieno] = 1
    o = np.zeros(al.shape + (4,), np.float32); o[..., :3] = np.array(hx("#e0262c")) * (1 - b[..., None]) + b[..., None]; o[..., 3] = al; return o
def tondo(a, r=0.5):
    H, W = a.shape[:2]; y, x = np.mgrid[:H, :W]; d = np.hypot((x + .5 - W / 2) / W, (y + .5 - H / 2) / H); o = a.copy(); o[..., 3] *= np.clip((r - d) * W + .5, 0, 1); return o
def stringi(a, soglia=0.06):
    m = a[..., 3] > soglia; y = np.where(m.any(1))[0]; x = np.where(m.any(0))[0]
    if not len(y): raise ValueError("immagine vuota")
    return a[y[0]:y[-1] + 1, x[0]:x[-1] + 1]
def scala(a, w, h):
    p = a.copy(); p[..., :3] *= p[..., 3:]; c = [np.asarray(Image.fromarray(p[..., k]).resize((w, h), Image.LANCZOS)) for k in range(4)]
    o = np.stack(c, 2); al = o[..., 3:]; o[..., :3] = np.where(al > 1e-3, o[..., :3] / np.maximum(al, 1e-3), 0); return np.clip(o, 0, 1)   # prima si divide, poi si taglia: al contrario i bordi escono piu' chiari
def nitido(a, k=2.2):
    """contorni netti per i loghi partiti piccoli: ingrandisce e poi stringe la sfumatura della trasparenza"""
    b = scala(a, a.shape[1] * 4, a.shape[0] * 4); b[..., 3] = np.clip((b[..., 3] - .5) * k + .5, 0, 1); return b
def tratta(a, t, altri):
    """trattamento: comandi separati da ';'  taglia x0 y0 x1 y1 | cambia [z=.3] [x=0:.5] #da>#a #da>- (z stringe le sfumature, x solo fra quelle colonne) | bordo [#c] [soglia] | tinta #c [x0 y0 x1 y1] | quadro x1 y1 .. x4 y4 L A | maschera luce|chiaro|buio|giallo|verde|rosso|rilievo lo hi | grande k | spazza [parte] | liscia [s] [k] [m] | sfoca s | tappa | lato n | uniforma [passo] | copri x0 y0 x1 y1 #c | sotto #c x0 y0 x1 y1 | poli #c x y x y .. | fughe|fili x0 y0 x1 y1 n [m] | togli x0 x1 | copia x0 x1 | tabaccaio | bubi | tondo [r] | nitido [k] | canc x0 y0 x1 y1 | accanto <file> [scarto] [altezza]"""
    for c in filter(None, (x.strip() for x in t.split(";"))):
        k, *v = c.split()
        if k == "-": continue
        if k in ("taglia", "canc"):
            H, W = a.shape[:2]; x0, y0, x1, y1 = (float(q) for q in v); s = np.s_[int(round(y0 * H)):int(round(y1 * H)), int(round(x0 * W)):int(round(x1 * W))]
            if k == "taglia": a = a[s].copy()
            else: a = a.copy(); a[s] = 0
        elif k == "cambia":
            z, p, q = .05, 0.0, 1.0
            while "=" in v[0]:
                if v[0][0] == "z": z = float(v[0][2:])
                else: p, q = map(float, v[0][2:].split(":"))
                v.pop(0)
            p, q = round(p * a.shape[1]), round(q * a.shape[1]); a = a.copy(); a[:, p:q] = rimappa(a[:, p:q], [tuple(c.split(">")) for c in v], z)
        elif k == "copri": H, W = a.shape[:2]; x0, y0, x1, y1 = (float(q) for q in v[:4]); a = a.copy(); a[round(y0 * H):round(y1 * H), round(x0 * W):round(x1 * W)] = (*hx(v[4]), 1)
        elif k == "sotto":   # rettangolo pieno dietro a quello che c'e' gia'
            H, W = a.shape[:2]; x0, y0, x1, y1 = (float(q) for q in v[1:5]); q = np.s_[round(y0 * H):round(y1 * H), round(x0 * W):round(x1 * W)]; a = a.copy(); z = a[q]; z[..., :3] = z[..., :3] * z[..., 3:] + np.array(hx(v[0]), np.float32) * (1 - z[..., 3:]); z[..., 3] = 1
        elif k == "poli":   # poligono pieno di un colore, o trasparente con '-'
            import cv2
            H, W = a.shape[:2]; m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.int32([(float(v[i]) * W, float(v[i + 1]) * H) for i in range(1, len(v) - 1, 2)])], 1); a = a.copy(); a[m > 0] = 0 if v[0] == "-" else (*hx(v[0]), 1)
        elif k in ("fughe", "fili"):   # toglie in un riquadro le righe sottili scure (fughe: giunti di una lamiera, sportelli) o chiare (fili): alte fino a n punti e, col secondo numero, larghe fino a m
            from scipy import ndimage as nd
            H, W = a.shape[:2]; x0, y0, x1, y1 = (float(q) for q in v[:4]); q = np.s_[round(y0 * H):round(y1 * H), round(x0 * W):round(x1 * W)]; a = a.copy(); z = a[q]; op = nd.grey_closing if k == "fughe" else nd.grey_opening
            for mis in ((int(v[4]), 1), (1, int(v[5]) if len(v) > 5 else 1)):
                if max(mis) > 1:
                    for c in range(3): z[..., c] = op(z[..., c], size=mis, mode="nearest")
        elif k == "togli": W = a.shape[1]; a = np.concatenate([a[:, :round(float(v[0]) * W)], a[:, round(float(v[1]) * W):]], 1)   # leva una striscia verticale e accosta le due parti (montante fra due sportelli)
        elif k == "copia": W = a.shape[1]; a = np.concatenate([a, a[:, round(float(v[0]) * W):round(float(v[1]) * W)]], 1)   # ripete in fondo una lettera gia' presente (la R finale che la foto taglia fuori)
        elif k == "liscia": a = liscia(a, *map(float, v))
        elif k == "sfoca": a = sfoca(a, float(v[0]))
        elif k == "tappa": a = tappa(a)
        elif k == "lato": pass   # misura nell'atlante: la legge principale()
        elif k == "uniforma": a = uniforma(a, *map(int, v))
        elif k == "maschera": a = maschera(a, v[0], float(v[1]), float(v[2]))
        elif k == "spazza": a = spazza(a, *map(float, v))
        elif k == "tabaccaio": a = tabaccaio(a)
        elif k == "bubi": a = bubi(a)
        elif k == "grande": a = scala(a, round(a.shape[1] * float(v[0])), round(a.shape[0] * float(v[0])))
        elif k == "bordo": a = bordo(a, v[0] if v else "#ffffff", float(v[1]) if len(v) > 1 else 0.10)
        elif k == "tinta": a = tinta(a, v[0], *map(float, v[1:]))
        elif k == "quadro": w, h = map(int, v[8:]); a = quadro(a, [float(q) for q in v[:8]], w, h)
        elif k == "tondo": a = tondo(a, float(v[0]) if v else 0.5)
        elif k == "nitido": a = nitido(a, float(v[0]) if v else 2.2)
        elif k == "stringi": a = stringi(a)
        elif k == "accanto":   # due pezzi in fila: il secondo e' un'altra scelta gia' trattata, nominata con @id
            b = altri(v[0]); a = stringi(a); gap = float(v[1]) if len(v) > 1 else .25; f = float(v[2]) if len(v) > 2 else 1; h = a.shape[0]; bw = max(1, round(b.shape[1] * h * f / b.shape[0])); b = scala(b, bw, max(1, round(h * f))); g = round(h * gap)
            o = np.zeros((max(h, b.shape[0]), a.shape[1] + g + bw, 4), np.float32); y = (o.shape[0] - h) // 2; o[y:y + h, :a.shape[1]] = a; y = (o.shape[0] - b.shape[0]) // 2; o[y:y + b.shape[0], a.shape[1] + g:] = b; a = o
        else: raise SystemExit("trattamento sconosciuto: " + c)
    return stringi(a, .3)
def misura(w, h, lato):
    """altezza fra 96 e 160 a superficie quasi costante: i tondi grandi, le scritte lunghe basse"""
    r = w / h; H = max(96, min(160, round(lato / math.sqrt(max(1, r))))); return max(1, round(H * r)), H
def riempi(a):
    """sotto le parti trasparenti mette il colore piu' vicino: niente aloni quando la scheda video sfuma, e il file pesa meno"""
    from scipy import ndimage as nd
    m = a[..., 3] > 0.5; m = m if m.any() else a[..., 3] > 0.05; _, (iy, ix) = nd.distance_transform_edt(~m, return_indices=True); o = a.copy(); k = ~m; o[k, :3] = a[iy, ix, :3][k]; return o
def piatto(a, bene=.010):
    """Colori del logo ridotti ai pochi che ha davvero (uno, se e' di una tinta sola): via il rumore, contorni fra i colori netti, file piu' leggero. Vale anche per i punti trasparenti."""
    v = a[..., 3] > 0; p = np.round(a[v][:, :3] * 255).astype(np.uint8); im = Image.fromarray(np.round(a[..., :3] * 255).astype(np.uint8)); o = a.copy()
    if p.std(0).max() < 5: o[..., :3] = np.median(p, 0) / 255; return o
    for k in (3, 4, 6, 8, 11, 15):
        q = Image.fromarray(p[None]).quantize(k, method=Image.Quantize.MEDIANCUT, kmeans=3); t = np.array(q.getpalette()[:k * 3], np.float32).reshape(-1, 3) / 255; o[..., :3] = t[np.minimum(np.asarray(im.quantize(palette=q, dither=Image.Dither.NONE)), len(t) - 1)]
        if np.abs(o[..., :3] - a[..., :3])[v].mean() < bene: break
    # i doppioni che nascono riducendo l'immagine (bordi un filo piu' chiari o piu' scuri) tornano al colore vero, il piu' diffuso dei due
    c, i, n = np.unique(np.round(o[..., :3] * 255).astype(int).reshape(-1, 3), axis=0, return_inverse=True, return_counts=True); n = np.bincount(i.reshape(-1), weights=v.reshape(-1), minlength=len(c)); c = c / 255; m = {}
    for k in np.argsort(-n): m[k] = next((j for j in m if m[j] == j and np.sqrt(((c[k] - c[j]) ** 2).sum()) < .1), k)
    c = np.array([c[m[k]] for k in range(len(c))], np.float32); c[c.min(1) > .975] = 1; o[..., :3] = c[i.reshape(-1)].reshape(o.shape[:2] + (3,)); return o
def gradini(a):
    """trasparenza a pochi gradini e con il bordo un filo piu' netto: nell'atlante e' lei che pesa"""
    o = a.copy(); o[..., 3] = np.round(np.clip((o[..., 3] - .5) * NETTO + .5, 0, 1) * (GRADINI - 1)) / (GRADINI - 1); return o
def lum(c): c = np.asarray(c, np.float64); c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); return c @ np.array([.2126, .7152, .0722])
def contrasto(a, b): a, b = np.maximum(lum(a), lum(b)), np.minimum(lum(a), lum(b)); return (a + .05) / (b + .05)
def leggibile(a, sf):
    """quanto il logo stacca dal fondo: (quanta parte del riquadro coprono i punti che staccano, quanti punti restano confusi, contrasto e distanza di colore a meta' classifica).
    Un pannello dello stesso colore dell'insegna sparisce nel fondo ed e' giusto cosi'; e' un difetto un pezzo di logo quasi dello stesso colore."""
    m = a[..., 3] > .6; f = np.array(hx(sf)); r = contrasto(a[..., :3], f); d = np.sqrt(((a[..., :3] - f) ** 2).sum(2)); s = m & ((r > 1.8) | (d > .38)); q = m & ~s & (d > .13)
    if not s.any(): return 0.0, 1.0, 1.0, 0.0
    y = np.where(s.any(1))[0]; x = np.where(s.any(0))[0]; return float(min((y[-1] - y[0] + 1) / a.shape[0], (x[-1] - x[0] + 1) / a.shape[1])), float(q.sum() / (s.sum() + q.sum())), float(np.median(r[s])), float(np.median(d[s]))
def impacca(R):
    """Ripiani larghi quanto l'atlante, riempiti fino in fondo (somma piu' vicina alla larghezza). I loghi dello stesso colore stanno insieme: fra l'uno e l'altro il fondo non cambia e il file pesa meno.
    R: [(chiave, w, h, colore)] -> {chiave: (x, y)}, altezza"""
    resta = sorted(R, key=lambda r: (-r[2], -r[1])); O = {}; y = 0
    while resta:
        primo = resta[0]; h = primo[2]; c = primo[3]; adatti = resta[1:]; adatti.sort(key=lambda r: (r[2] < h * .9, r[3] != c, -r[1])); spazio = LARGO - primo[1] - ARIA
        # zaino: per ogni larghezza raggiunta il primo modo trovato (prima i loghi alti uguali e dello stesso colore; i piu' bassi solo se quelli non bastano a riempire)
        via = {0: ()}
        for n, r in enumerate(adatti):
            if r[2] < h * .9 and max(via) > spazio * .97: break
            for a, v in list(via.items()):
                b = a + r[1] + ARIA
                if b <= spazio and b not in via: via[b] = v + (n,)
            if spazio in via: break
        riga = [primo] + [adatti[n] for n in via[max(via)]]; riga.sort(key=lambda r: (r[3] != c, r[3], -r[1])); x = 0
        for r in riga: O[r[0]] = (x + ARIA // 2, y + ARIA // 2); x += r[1] + ARIA
        prese = {r[0] for r in riga}; resta = [r for r in resta if r[0] not in prese]; y += h + ARIA
    return O, y

# ---------------------------------------------------------------- dai valori OpenStreetMap e dalle coppie class/subclass delle tessere al codice della vetrina
CODICI = "cafe restaurant bar fastfood bakery pastry grocery clothes shoes jewelry books pharmacy optician hairdresser bank atm tobacco flowers antiques art souvenir electronics phone furniture bicycle hotel office post drug toys music wine casino travel laundry repair empty other".split()
SHOP = {
 "cafe": "coffee tea", "bakery": "bakery", "pastry": "pastry confectionery chocolate ice_cream",
 "grocery": "convenience supermarket greengrocer general deli butcher health_food farm dairy cheese spices seafood grocery kiosk frozen_food food wholesale",
 "clothes": "clothes boutique sports fabric tailor outdoor second_hand charity scuba_diving water_sports sewing department_store fashion wool",
 "shoes": "shoes bag leather", "jewelry": "jewelry watches pawnbroker fashion_accessories accessories gold_buyer",
 "books": "books stationery newsagent", "pharmacy": "medical_supply", "optician": "optician hearing_aids",
 "hairdresser": "hairdresser beauty wigs", "tobacco": "tobacco e-cigarette", "flowers": "florist garden_centre agrarian",
 "antiques": "antiques collector", "art": "art frame craft pottery", "souvenir": "gift variety_store esoteric",
 "electronics": "electronics computer photo hifi camera video_games video appliance electrical telescopes", "phone": "mobile_phone telecommunication",
 "furniture": "furniture interior_decoration lighting houseware kitchen bed carpet bathroom_furnishing flooring curtain tiles window_blind fireplace doors",
 "bicycle": "bicycle", "office": "copyshop printing printer_ink storage_rental", "post": "outpost",
 "drug": "chemist cosmetics perfumery nutrition_supplements herbalist hairdresser_supply", "toys": "toys baby_goods model games party",
 "music": "musical_instrument music", "wine": "wine alcohol beverages", "casino": "lottery bookmaker", "travel": "travel_agency ticket",
 "laundry": "laundry dry_cleaning", "repair": "repair shoe_repair locksmith car_repair car_parts tyres hardware doityourself paint trade glaziery",
 "empty": "vacant", "other": "massage pet pet_grooming dog_grooming tattoo erotic funeral_directors car motorcycle weapons hunting fishing swimming_pool vending_machine mall rental yes",
}
AMENITY = {
 "cafe": "cafe", "restaurant": "restaurant", "bar": "bar pub biergarten nightclub stripclub", "fastfood": "fast_food food_court", "pastry": "ice_cream", "grocery": "marketplace",
 "pharmacy": "pharmacy", "bank": "bank bureau_de_change money_transfer", "atm": "atm payment_terminal", "post": "post_office post_box parcel_locker",
 "bicycle": "bicycle_rental bicycle_repair_station", "books": "library public_bookcase", "casino": "casino gambling", "travel": "car_rental ferry_terminal luggage_locker", "electronics": "internet_cafe",
 "office": "dentist doctors clinic hospital veterinary social_facility community_centre townhall courthouse police coworking_space language_school driving_school school kindergarten childcare university college music_school prep_school training dancing_school dojo studio",
 "hotel": "dormitory",
 "other": "theatre cinema arts_centre events_venue planetarium public_bath place_of_worship fuel charging_station car_wash taxi mobility_hub photo_booth vending_machine bicycle_parking kick-scooter_parking motorcycle_parking parking parking_space parking_entrance bench waste_basket waste_disposal recycling drinking_water fountain toilets shelter telephone clock grit_bin smoking_area shower table lounger piano binoculars mist_spraying_cooler dressing_room cloakroom reception_desk ticket_validator device_charging_station dog_toilet traffic_park compressed_air vacuum_cleaner fire_station bbq grave_yard",
}
TOURISM = {"hotel": "hotel hostel guest_house apartment motel chalet", "art": "artwork gallery museum", "travel": "information", "other": "attraction viewpoint picnic_site zoo aquarium theme_park"}
LEISURE = {"casino": "amusement_arcade adult_gaming_centre", "office": "hackerspace", "cafe": "outdoor_seating", "hairdresser": "tanning_salon",
 "other": "pitch park playground picnic_table garden fitness_centre swimming_pool sports_centre track dog_park fitness_station escape_game sauna dance sports_hall bleachers nature_reserve stadium firepit indoor_play ice_rink"}
giro = lambda d: {v: c for c, s in d.items() for v in s.split()}
OSM = {"shop": giro(SHOP), "amenity": giro(AMENITY), "tourism": giro(TOURISM), "leisure": giro(LEISURE)}
# classi delle tessere: dove cercare la sottoclasse, e che cosa vale per tutta la classe
CLASSE = {"office": "office", "town_hall": "office", "lodging": "hotel", "school": "office", "college": "office", "hospital": "office", "dentist": "office", "doctors": "office", "post": "post", "beer": "bar", "library": "books", "laundry": "laundry", "music": "music", "alcohol_shop": "wine"}
COPPIE = {("office", "travel_agent"): "travel", ("grocery", "department_store"): "clothes", ("art_gallery", "arts_centre"): "other", ("information", "office"): "travel", ("office", "financial"): "bank", ("office", "taxi"): "other"}
def coppia(c, s):
    if (c, s) in COPPIE: return COPPIE[c, s]
    if c in CLASSE: return CLASSE[c]
    for k in (("shop",) if c == "shop" else ("shop", "amenity", "tourism", "leisure") if c not in ("restaurant", "cafe", "bar", "fast_food", "bank", "atm", "ice_cream", "museum", "attraction", "library") else ("amenity", "tourism", "shop")):
        if s in OSM[k]: return OSM[k][s]
    return "other"
def tabella(valori, coppie, minimo=3):
    """valori: [[chiave, valore, quanti]], coppie: [[class, subclass, quanti]] -> (tipi, scoperti)"""
    T, no = {}, []
    for k, d in OSM.items():
        for v, c in d.items(): T[k + "=" + v] = c
    for k, v, n in valori:
        if k in OSM and n >= minimo and k + "=" + v not in T: no.append((k + "=" + v, n)); T[k + "=" + v] = "other"
    for c, s, n in coppie:
        if n >= minimo or coppia(c, s) != "other": T[c + "/" + s] = coppia(c, s)
    assert set(T.values()) <= set(CODICI), set(T.values()) - set(CODICI)
    return T, no

# ---------------------------------------------------------------- dai punti alle marche
def chiave(s):
    """come chiave() di app/vetrine.js"""
    return re.sub(r"[^a-z0-9]+", " ", re.sub("[\u0300-\u036f]", "", unicodedata.normalize("NFD", str(s or "").lower()))).strip()
def indice(M):
    """nome semplificato -> marca; M: [(nome, [altri nomi])] nell'ordine della tabella"""
    X = {}
    for n, a in M:
        for x in [n] + a: X.setdefault(chiave(x), n)
    X.pop("", None); return X
def marca(s, X):
    """come marca() di app/vetrine.js: vale l'inizio piu' lungo che sia il nome di una marca; un nome di una parola sola fino a tre lettere (GLS, OTP, One) vale solo da solo"""
    w = chiave(s).split(" ")
    for i in range(min(6, len(w)), 0, -1):
        k = " ".join(w[:i]); m = X.get(k)
        if m and (i > 1 or len(k) > 3 or len(w) == 1): return m
    return None
FAMIGLIE = {c: i for i, f in enumerate("cafe restaurant bar fastfood bakery pastry grocery wine|bank atm|clothes shoes jewelry|electronics phone|drug pharmacy hairdresser|books toys souvenir art".split("|")) for c in f.split()}
def nomi(M):
    """Tutti i nomi del ritaglio, da OSM e dalle tessere, passati dal confronto dell'app: (provati, giusti, persi, falsi).
    Falso: prende il logo di un'altra marca, o di una marca che fa tutt'altro mestiere. 'si=nome' nelle note della tabella dice che un nome segnalato va bene cosi'."""
    X = indice([(m["n"], m["a"]) for m in M]); t = {m["n"]: m["t"] for m in M}; per = collections.defaultdict(set); bene = set(); falsi = set(); giusti = 0; persi = collections.Counter()
    for r in scelte():
        for q in r["id"].split(":")[0].split(","): per[q].add(r["n"])
        bene |= {chiave(y) for x in r["nota"].split(";") if x.strip().startswith("si=") for y in x.strip()[3:].split(",")}
    V = [(p[2], OSM[p[0]].get(p[1], "other"), [q.strip() for q in p[4].split(";") if q.strip() in per]) for p in leggi("osm.json", {}).get("p", []) if p[2]] + [(x[0], coppia(x[1], x[2]), []) for x in leggi("nomi-tessere.json", [])]
    for s, c, Q in V:
        m = marca(s, X)
        if Q and m is None: persi[s] += 1
        elif Q and any(m in per[q] for q in Q): giusti += 1
        elif m and chiave(s) not in bene and (Q or (c not in ("other", "office", "empty") and FAMIGLIE.get(c, c) != FAMIGLIE.get(t[m], t[m]))): falsi.add("nome che prende la marca sbagliata: %s (%s) -> %s" % (s, c, m))
    return len(V), giusti, persi, sorted(falsi)
OMONIMO = "omonimo"   # righe che servono solo a tenere il logo di una marca lontano da un negozio che comincia con lo stesso nome (Müller Autó)
def assegna():
    """voci = righe della tabella (o marche prese da sole) con i loro punti vendita"""
    P = insegne(); L = luoghi(); R = scelte(); per = collections.defaultdict(list)
    for r in R:
        for q in r["id"].split(":")[0].split(","): per[q].append(r)
    for r in R: r["p"] = []; r["re"] = re.compile(r["filtro"], re.I) if r["filtro"] else None
    fuori, tot = [], 0; soli = collections.defaultdict(list)
    for p in P:
        if not p[4]: continue
        tot += 1; Q = [q.strip() for q in p[4].split(";")]; v = next((per[q] for q in Q if q in per), None)
        if v is None: soli[Q[0]].append(p); continue
        nome = norma(p[2] + " " + p[3]); r = next((r for r in v if r["re"] and r["re"].search(nome)), None) or next((r for r in v if not r["re"]), v[0]); r["p"].append(p)
    for r in R:   # marche senza numero in OSM, e punti vendita a cui il numero manca
        r["senza"] = [p for p in P if not p[4] and r["id"][0] == "+" and r["re"].search(norma(p[2] or p[3]))]
    unico = {}
    for r in R:   # stesso nome scritto in due righe (Prima col numero di CBA e Prima senza numero): una voce sola
        if r["n"] in unico: u = unico[r["n"]]; u["p"] += r["p"]; u["senza"] += r["senza"]; u["nota"] = "; ".join(filter(None, (u["nota"], r["nota"])))
        else: unico[r["n"]] = r
    R = list(unico.values())
    for q, v in soli.items():
        if len(v) >= 2 or min(metri(v[0][5:7], l) for l in L) < VICINO: R.append(dict(id=q, n=collections.Counter(p[3] or p[2] for p in v).most_common(1)[0][0], file="?", tratt="-", sf="", tx="", t="", f="", fonte="", filtro="", nota="", p=v, senza=[], re=None))
        else: fuori += v
    return P, R, fuori, tot
def soprannomi(P, R):
    """a: gli altri nomi con cui quelle insegne compaiono (OSM e tessere), se non servono anche a qualcun altro"""
    quanti = collections.Counter(norma(p[2]) for p in P if p[2]); T = leggi("nomi-tessere.json", []); G = collections.defaultdict(list)
    for t in T: G[round(t[3] * 2000), round(t[4] * 2000)].append(t)
    propri = {norma(r["n"]): r for r in R}; preso = {}
    for r in R:
        C = collections.Counter(); r["tess"] = []
        for p in r["p"] + r["senza"]:
            for x, k in ((p[2], 3), (p[3], 1)):
                if x and ";" not in x: C[x] += k
            c = (round(p[5] * 2000), round(p[6] * 2000)); v = [(metri(t[3:5], p[5:7]), t[0]) for i in (-1, 0, 1) for j in (-1, 0, 1) for t in G.get((c[0] + i, c[1] + j), []) if (p[1] in t[1:3] or t[2] == "books" == p[1] or not p[2] or norma(t[0]) == norma(p[2]))]
            v = [x for x in v if x[0] < 1.6]
            if v: x = min(v)[1]; r["tess"].append(x); C[x] += 2
        N = collections.defaultdict(collections.Counter)
        for x, k in C.items(): N[norma(x)][x] += k
        r["a"] = []; no = {norma(y) for x in r["nota"].split(";") if x.strip().startswith("no=") for y in x.strip()[3:].split(",")}; suoi = collections.Counter(norma(p[2]) for p in r["p"] + r["senza"] if p[2])
        for k, v in sorted(N.items(), key=lambda t: (-sum(t[1].values()), t[0])):
            if k == norma(r["n"]) or len(k) < 2 or k in no: continue
            if k in propri and propri[k] is not r: continue
            if quanti[k] and suoi[k] / quanti[k] < .6: continue        # nome generico: "Gyogyszertar" ce l'hanno in tanti
            if re.search(r"\b(hu)?\d{2,}$", k) and re.sub(r"\s*\b(hu)?\d{2,}$", "", k) in N: continue   # Foxpost HU53: basta l'inizio; GLS 0212 torna qui sotto
            r["a"].append((v.most_common(1)[0][0], sum(v.values())))
        for x in filter(None, (x.strip() for x in r["nota"].split(";") if x.strip().startswith("a="))): r["a"] += [(y.strip(), 0) for y in x[2:].split(",") if norma(y) not in {norma(z) for z, _ in r["a"]}]
        r["a"] = r["a"][:14]; c = chiave(r["n"])
        if len(c) < 4 and " " not in c:   # GLS 0212, MPL 131: con un nome cosi' corto l'app vuole quello intero, quindi si elencano tutti
            r["a"] += [(x, 0) for x in sorted({p[2] for p in P} | {t[0] for t in T}) if re.fullmatch(c + r" \d+", chiave(x))]
    for r in R:
        for x, k in r["a"]:
            y = preso.get(norma(x))
            if y is None or k > y[1]: preso[norma(x)] = (r, k)
    for r in R: r["a"] = [x for x, _ in r["a"] if preso[norma(x)][0] is r]

def principale():
    P, R, fuori, tot = assegna(); soprannomi(P, R)
    soli = [r for r in R if r["file"] == "?"]
    if soli:
        W = {}
        for i in range(0, len(soli), 50): W.update(api(WD, "logo", action="wbgetentities", ids="|".join(r["id"] for r in soli[i:i + 50]), props="claims")["entities"])
        for r in soli:
            c = [x for x in W.get(r["id"], {}).get("claims", {}).get("P154", []) + W.get(r["id"], {}).get("claims", {}).get("P8972", []) if x["rank"] != "deprecated" and x["mainsnak"].get("datavalue") and "P582" not in x.get("qualifiers", {})]
            c.sort(key=lambda x: x["rank"] != "preferred"); r["file"] = c[0]["mainsnak"]["datavalue"]["value"] if c else "-"
    D = dettagli([r["file"] for r in R if r["file"] not in ("-", "?") and r["file"][0] != "@"]); per = {q: r for r in reversed(R) for q in [r["id"]] + r["id"].split(":")[0].split(",")}; errori = []
    def pezzo(k):
        r = per[k.lstrip("@")]
        if "img" not in r: fai(r)
        return r["img"]
    def fai(r):
        if r["file"][0] == "@": o = per[r["file"][1:]]; fai(o) if "img" not in o else None; r["img"] = o["img"]; r["d"] = o.get("d"); r["orig"] = o.get("orig"); return
        d = D[r["file"]]
        if d.get("manca"): errori.append("manca su Commons: %s (%s)" % (r["file"], r["n"])); r["img"] = None; return
        if not LIBERA.search(d["m"].get("LicenseShortName", "")): errori.append("licenza non libera: %s (%s): %s" % (r["file"], r["n"], d["m"].get("LicenseShortName"))); r["img"] = None; return
        a = apri(scarica(d)); r["d"] = d; r["img"] = tratta(a, r["tratt"], pezzo); r["orig"] = r["img"].shape[0]
    for r in R:
        if r["file"] == "-": r["img"] = None
        elif "img" not in r: fai(r)
    for r in R:   # colori mancanti: dal logo stesso
        if not r["sf"]:
            p = r["img"][r["img"][..., 3] > .8][:, :3] if r["img"] is not None else None
            r["sf"] = "#ffffff" if p is None or float(np.median(contrasto(p, (1, 1, 1)))) > 2.2 else "#1c1c1e"; r["fonte"] = r["fonte"] or "automatico"
        if not r["tx"]: r["tx"] = "#ffffff" if contrasto((1, 1, 1), hx(r["sf"])) > contrasto((.09, .09, .1), hx(r["sf"])) else "#17181a"
        if not r["t"]: v = r["p"] + r["senza"]; r["t"] = collections.Counter(OSM[p[0]].get(p[1], "other") for p in v).most_common(1)[0][0] if v else "other"
        if not r["f"]: r["f"] = "fascia"
    # ---- atlante: chi usa la stessa immagine divide il riquadro
    pezzi = {}
    for r in R:
        if r["img"] is None: continue
        r["k"] = hashlib.sha1(r["img"].tobytes()).hexdigest()[:12]
        if r["k"] not in pezzi: w, h = misura(r["img"].shape[1], r["img"].shape[0], int((re.search(r"lato (\d+)", r["tratt"]) or [0, LATO])[1])); pezzi[r["k"]] = (piatto(riempi(gradini(scala(r["img"], w, h)))), w, h)
    def tono(a):   # nero, bianco o un colore: serve solo a mettere vicini i loghi simili
        p = np.median(a[a[..., 3] > .5][:, :3], 0); return "bianco" if p.min() > .85 else "nero" if p.max() < .2 else "#%x%x%x" % tuple(int(v * 3.99) for v in p)
    pos, alto = impacca([(k, w, h, tono(a)) for k, (a, w, h) in pezzi.items()]); alto = math.ceil(alto / 4) * 4
    A = np.zeros((alto, LARGO, 4), np.float32); from scipy import ndimage as nd
    for k, (a, w, h) in pezzi.items():
        x, y = pos[k]; A[y:y + h, x:x + w] = a
    m = np.zeros((alto, LARGO), bool)
    for k, (a, w, h) in pezzi.items(): x, y = pos[k]; m[y:y + h, x:x + w] = True
    _, (iy, ix) = nd.distance_transform_edt(~m, return_indices=True); k = ~m; A[k, :3] = A[iy, ix, :3][k]; A[k, 3] = 0
    im = Image.fromarray(np.round(A * 255).astype(np.uint8), "RGBA"); f = os.path.join(APP, "insegne.webp"); im.save(f, "WEBP", lossless=True, quality=100, method=6, exact=True)
    # ---- tabella per l'app
    R.sort(key=lambda r: (-len(r["p"]) - len(r["senza"]), norma(r["n"]))); J = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":")); righe = []
    for r in R:
        o = "{n:" + J(r["n"]) + ",a:" + J(r["a"])
        if r["img"] is not None: x, y = pos[r["k"]]; _, w, h = pezzi[r["k"]]; r["r"] = [x, y, w, h]; o += ",r:" + J(r["r"])
        righe.append(o + ',sf:"%s",tx:"%s",t:"%s",f:"%s"}' % (r["sf"], r["tx"], r["t"], r["f"]))
    T, scoperti = tabella(leggi("valori.json", []), leggi("coppie.json", []))
    testa = "/* Insegne vere di Budapest: loghi, colori e forma, fatte da tools/insegne.py. Fonti e licenze dei loghi in vendor/insegne.txt.\n   n nome, a altri nomi nella mappa (confronto senza maiuscole e accenti; vale l'inizio piu' lungo; i nomi di una parola fino a tre lettere valgono solo da soli, per questo GLS e MPL elencano i numeri degli armadietti),\n   r riquadro nell'atlante [x,y,w,h] (manca se non c'e' un logo libero: si scrive n), sf fondo dell'insegna, tx testo leggibile sopra,\n   t vetrina (codici di tipi), f forma: fascia, lettere (staccate, sf e' il colore dietro), tondo, cubo.\n   tipi: chiave=valore di OpenStreetMap, oppure class/subclass delle tessere, verso il codice della vetrina. Se una coppia manca vale other. */\n"
    js = testa + 'window.INSEGNE={atlas:"insegne.webp",w:%d,h:%d,marche:[\n%s\n],tipi:%s};\n' % (LARGO, alto, ",\n".join(righe), J(T))
    open(os.path.join(APP, "insegne.js"), "w", encoding="utf-8", newline="\n").write(js)
    crediti(R); foglio(R, pezzi); note(R, fuori, tot, scoperti)
    for e in errori: print("ERRORE", e)
    print("richieste in rete", richieste[0]); controlla(R, tot, fuori)

URLLIC = {"cc0": "https://creativecommons.org/publicdomain/zero/1.0/"}
def crediti(R):
    v = [r for r in R if r.get("r")]; o = ["Loghi delle insegne nella vista dalla strada (app/insegne.webp, app/insegne.js)", "",
        "I loghi sono marchi dei rispettivi proprietari. Servono solo a mostrare i negozi veri dove sono davvero; nessuna delle marche ha a che fare con questa app.",
        "Tutti i file vengono da Wikimedia Commons, con la licenza letta dalla sua API. Modifiche: ritagliati, ridotti, senza sfondo; dove e' scritto, ricolorati per stare sul fondo dell'insegna.",
        "I ritagli da foto con licenza CC BY-SA restano sotto la stessa licenza della foto da cui vengono.",
        "Colori e nomi delle insegne senza logo libero: solo testo scritto dall'app. Posizioni e nomi dei negozi: OpenStreetMap contributors, ODbL.", ""]
    for r in v:
        d = r["d"]; m = d["m"]; l = m.get("LicenseShortName", ""); u = m.get("LicenseUrl") or URLLIC.get(l.lower(), ""); u = "https:" + u if u.startswith("//") else u
        a = m.get("Attribution") or m.get("Artist") or d.get("ut") or "sconosciuto"
        o.append("%s | %s | %s | autore: %s | licenza: %s%s%s" % (r["n"], d["t"], d["pag"], a[:140], l, " " + u if u else "", (" | ritagliato e raddrizzato da una foto" if re.search(r"quadro|tabaccaio|bubi|maschera|fughe", r["tratt"]) else " | ritagliato da una foto" if d["mime"] == "image/jpeg" and "taglia" in r["tratt"] else "") + (" | ricolorato" if re.search(r"cambia|tinta|tabaccaio|bubi", r["tratt"]) else "") + (" | in parte ridisegnato" if re.search(r"poli|sotto|copia", r["tratt"]) else "")))
    open(os.path.join(APP, "vendor", "insegne.txt"), "w", encoding="utf-8", newline="\n").write("\n".join(o) + "\n")
def carattere(px, grasso=False):
    try: return ImageFont.truetype("C:/Windows/Fonts/" + ("arialbd.ttf" if grasso else "arial.ttf"), px)
    except OSError: return ImageFont.load_default()
def foglio(R, pezzi):
    """ogni logo sul suo fondo com'e' nell'atlante appena scritto, col nome sotto"""
    A = Image.open(os.path.join(APP, "insegne.webp")).convert("RGBA"); C, W, H = 6, 330, 214; n = len(R); S = Image.new("RGB", (C * W, math.ceil(n / C) * H), "#8b8f94"); g = ImageDraw.Draw(S); F, G, B = carattere(17), carattere(13), carattere(40, True)
    for i, r in enumerate(R):
        x, y = i % C * W, i // C * H; g.rectangle((x + 4, y + 4, x + W - 5, y + 171), fill=r["sf"])
        if r.get("r"):
            a, b, w, h = r["r"]; k = min(1, (W - 24) / w, 160 / h); q = A.crop((a, b, a + w, b + h)); q = q.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS) if k < 1 else q; S.paste(q, (x + (W - q.width) // 2, y + 88 - q.height // 2), q)
        else:
            f = B
            while g.textlength(r["n"], font=f) > W - 24 and f.size > 14: f = carattere(f.size - 2, True)
            g.text((x + W / 2, y + 88), r["n"], fill=r["tx"], font=f, anchor="mm")
        g.text((x + 6, y + 174), "%s  x%d" % (r["n"], len(r["p"]) + len(r["senza"])), fill="#000", font=F); g.rectangle((x + W - 26, y + 174, x + W - 8, y + 190), fill=r["tx"], outline="#000"); g.text((x + 6, y + 194), "%s %s %s %s" % (r["t"], r["f"], r["sf"], "foto" if r["fonte"].startswith("foto") else ""), fill="#222", font=G)
    S.save(os.path.join(LAV, "foglio.png"), optimize=True)
def note(R, fuori, tot, scoperti):
    omo = [r for r in R if r["fonte"] == OMONIMO]; R = [r for r in R if r["fonte"] != OMONIMO]; con = sum(len(r["p"]) for r in R if r.get("r")); solo = sum(len(r["p"]) for r in R if not r.get("r")); foto = [r for r in R if r["fonte"].startswith("foto")]
    o = ["# Insegne: note di lavoro", "", "Rifatto da `python -I tools/insegne.py`. Le scelte stanno in `scelte.txt`.", "",
        "- insegne con brand:wikidata nel ritaglio: %d; con logo %d, solo colori %d, niente %d (marche con una insegna sola lontana dai luoghi del viaggio)" % (tot, con, solo, len(fuori)),
        "- marche in tabella: %d, con logo %d; negozi aggiunti per nome, senza numero di marca in OSM: %d" % (len(R), sum(bool(r.get("r")) for r in R), sum(len(r["senza"]) for r in R)), "",
        "## Colore dell'insegna visto in foto su Commons (%d marche)" % len(foto), ""]
    o += ["- %s: fondo %s, da %s" % (r["n"], r["sf"], r["fonte"][5:].strip() or "foto") for r in foto]
    o += ["", "## Colore aziendale, preso dal logo su Commons: manca una foto adatta", "", ", ".join(r["n"] for r in R if not r["fonte"].startswith(("foto", "memoria")))]
    o += ["", "## Colore messo a memoria, da verificare: ne' foto ne' logo libero su Commons", "", ", ".join("%s %s" % (r["n"], r["sf"]) for r in R if r["fonte"].startswith("memoria")), "", "## Senza logo libero: solo colori e nome", "", ", ".join("%s (%d)" % (r["n"], len(r["p"]) + len(r["senza"])) for r in R if not r.get("r")), "", "## Omonimi: non sono marche, tengono il logo lontano da negozi che cominciano con lo stesso nome (colori neutri, non veri)", "", ", ".join(r["n"] for r in omo), "", "## Annotazioni", ""]
    o += ["- %s: %s" % (r["n"], re.sub(r"(^|;)\s*(a|no|si)=[^;]*", "", r["nota"]).strip("; ")) for r in R if re.sub(r"(^|;)\s*(a|no|si)=[^;]*", "", r["nota"]).strip("; ")]
    if scoperti: o += ["", "Valori OSM senza codice, messi in other: " + ", ".join("%s %d" % x for x in scoperti)]
    open(os.path.join(LAV, "note.md"), "w", encoding="utf-8", newline="\n").write("\n".join(o) + "\n")

# ---------------------------------------------------------------- controlli
def rileggi():
    s = open(os.path.join(APP, "insegne.js"), encoding="utf-8").read(); s = s[s.index("window.INSEGNE=") + 15:].rstrip().rstrip(";")
    s = re.sub(r'([{,])(atlas|w|h|marche|tipi|n|a|r|sf|tx|t|f):', r'\1"\2":', s); return json.loads(s)
def controlla(R=None, tot=None, fuori=None):
    I = rileggi(); f = os.path.join(APP, "insegne.webp"); A = np.asarray(Image.open(f).convert("RGBA")).astype(np.float32) / 255; M = I["marche"]; male = []; cr = open(os.path.join(APP, "vendor", "insegne.txt"), encoding="utf-8").read().split("\n")
    if (A.shape[1], A.shape[0]) != (I["w"], I["h"]): male.append("misure dell'atlante diverse: %s" % (A.shape,))
    Q = {tuple(m["r"]) for m in M if "r" in m}; occ = np.zeros(A.shape[:2], np.uint8)
    for x, y, w, h in Q:
        if x < 0 or y < 0 or x + w > I["w"] or y + h > I["h"]: male.append("riquadro fuori: %s" % ((x, y, w, h),)); continue
        if occ[y:y + h, x:x + w].any(): male.append("riquadri sovrapposti: %s" % ((x, y, w, h),))
        occ[y:y + h, x:x + w] = 1
        if not 96 <= h <= 160: male.append("altezza fuori misura: %s" % ((x, y, w, h),))
        a = A[y:y + h, x:x + w, 3] > .3
        if not (a[:3].any() and a[-3:].any() and a[:, :3].any() and a[:, -3:].any()): male.append("non ritagliato ai bordi: %s" % ((x, y, w, h),))
    if (A[..., 3][occ == 0] > .02).any(): male.append("qualcosa fuori dai riquadri")
    visti = {}
    for m in M:
        for k in [m["n"]] + m["a"]:
            if visti.setdefault(norma(k), m["n"]) != m["n"]: male.append("nome conteso: %s fra %s e %s" % (k, visti[norma(k)], m["n"]))
        c = float(contrasto(hx(m["sf"]), hx(m["tx"])))
        if c < 4: male.append("testo poco leggibile: %s %.1f" % (m["n"], c))
        if m["t"] not in CODICI or m["f"] not in ("fascia", "lettere", "tondo", "cubo"): male.append("codice sconosciuto: %s %s %s" % (m["n"], m["t"], m["f"]))
        if "r" in m:
            x, y, w, h = m["r"]; copre, confusi, c, dist = leggibile(A[y:y + h, x:x + w], m["sf"])
            if copre < .6 or confusi > .3 or (c < 2.2 and dist < .5): male.append("logo poco leggibile sul fondo: %s (copre %.0f%%, confusi %.0f%%, contrasto %.1f)" % (m["n"], copre * 100, confusi * 100, c))
            if not any(l.startswith(m["n"] + " | ") and "licenza: " in l and LIBERA.search(l.split("licenza: ")[1]) for l in cr): male.append("senza licenza registrata: " + m["n"])
    if set(I["tipi"].values()) - set(CODICI): male.append("tipi sconosciuti")
    for k, v, n in leggi("valori.json", []):
        if n >= 3 and k in OSM and k + "=" + v not in I["tipi"]: male.append("tipi non copre %s=%s" % (k, v))
    for c, s, n in leggi("coppie.json", []):
        if n >= 3 and c + "/" + s not in I["tipi"]: male.append("tipi non copre %s/%s" % (c, s))
    kb = os.path.getsize(f) / 1024
    if kb > 400: male.append("atlante oltre 400 KB: %.0f" % kb)
    if any("\u2014" in open(os.path.join(APP, q), encoding="utf-8").read() for q in ("insegne.js", "vendor/insegne.txt")): male.append("lineette lunghe nei testi")
    print("atlante %dx%d, %.0f KB, tabella %.0f KB, marche %d, con logo %d (%d immagini)" % (I["w"], I["h"], kb, os.path.getsize(os.path.join(APP, "insegne.js")) / 1024, len(M), sum("r" in m for m in M), len(Q)))
    if R:
        con = sum(len(r["p"]) for r in R if r.get("r")); solo = sum(len(r["p"]) for r in R if not r.get("r")); print("insegne %d: con logo %d, solo colori %d, niente %d; in piu' per nome %d (con logo %d)" % (tot, con, solo, len(fuori), sum(len(r["senza"]) for r in R), sum(len(r["senza"]) for r in R if r.get("r"))))
        for r in R:
            if r.get("r") and r["orig"] < r["r"][3] * .8: male.append("ingrandito, puo' essere sgranato: %s (%d px per %d)" % (r["n"], r["orig"], r["r"][3]))
    provati, giusti, persi, falsi = nomi(M); male += falsi
    print("nomi del ritaglio provati col confronto dell'app %d: insegne con il numero di marca riconosciute %d, non riconosciute %d (%s)" % (provati, giusti, sum(persi.values()), "; ".join(sorted(persi))[:300]))
    print("DIFETTI %d" % len(male)); [print(" -", x) for x in male]
    return male
LATO, GRADINI, NETTO = 116, 6, 1.2   # lato dei loghi quadrati, gradini della trasparenza, contrasto del bordo
if __name__ == "__main__": sys.exit(1 if controlla() else 0) if sys.argv[1:] == ["controlla"] else principale()
