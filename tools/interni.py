# Interni dei negozi, da fotografie con licenza libera: quello che si vede dietro le vetrine nella vista dalla strada.
# Uso: python -I tools/interni.py [peso massimo in KB]  -> app/interni.webp (24 riquadri 384 x 256), app/interni.js (indici per tipo), app/vendor/foto-interni.txt (autori e licenze), foglio di controllo research/foto/interni.png (nome, media / contrasto / bianchi bruciati; in rosso se fuori misura)
# Le scelte stanno in research/foto/interni.json, un riquadro per voce: "nome", "foto" (file in research/foto/interni/foto/, con accanto il .json di autore e licenza), "t" [x, y, larghezza] ritaglio 3:2 in frazioni della foto,
# e se servono: "giro" gradi per l'orizzonte (positivo = la foto gira in senso orario), "chiave" quanto allargare il lato alto (negativo = basso), "lato" lo stesso per il lato destro, "caldo" -1..1, "colore" saturazione, "locale" 0..1 quanto livellare le macchie di luce, "bilancia" 0..1 quanto togliere la tinta delle lampade, "luce" media voluta, "sfoca" [[x, y, w, h, raggio]] in frazioni del riquadro per volti e marchi, "nitidezza" 0..60, "specchio" true.
import sys, os, io, json, re
sys.stdout.reconfigure(encoding="utf-8"); sys.path.append(os.path.join(os.environ["APPDATA"], "Python", "Python313", "site-packages"))
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); S = os.path.join(R, "research", "foto", "interni", "foto"); W, H, COL, RIGHE = 384, 256, 4, 6; K = np.array([.2126, .7152, .0722], np.float32)
lin = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype(np.float32); cod = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-6) ** (1 / 2.4) - .055).astype(np.float32)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def sfuma(a, s):  # media locale larga, con il bordo che continua
    n = int(s * 3) + 1; p = np.pad(a, n, mode="edge"); k = np.exp(-.5 * (np.arange(-n, n + 1) / s) ** 2).astype(np.float32); k /= k.sum()
    p = np.apply_along_axis(lambda r: np.convolve(r, k, "same"), 0, p); return np.apply_along_axis(lambda r: np.convolve(r, k, "same"), 1, p)[n:-n, n:-n].astype(np.float32)
def ritaglia(im, c):  # ritaglio, orizzonte e linee cadenti in un colpo solo
    x, y, w = c.get("t", [0, 0, 1]); w *= im.width; h = w * H / W; x = x * im.width; y = y * im.height; cx, cy = x + w / 2, y + h / 2; g = np.radians(c.get("giro", 0)); kv, kl = c.get("chiave", 0), c.get("lato", 0)
    P = [(-1 - max(kv, 0), -1 - max(-kl, 0)), (1 + max(kv, 0), -1 - max(kl, 0)), (1 + max(-kv, 0), 1 + max(kl, 0)), (-1 - max(-kv, 0), 1 + max(-kl, 0))]
    q = [(cx + (px * w / 2) * np.cos(g) + (py * h / 2) * np.sin(g), cy - (px * w / 2) * np.sin(g) + (py * h / 2) * np.cos(g)) for px, py in P]
    fuori = max(max(-a, a - im.width, -b, b - im.height) for a, b in q)
    if fuori > 1.5: print("  ATTENZIONE", c["nome"], f"il ritaglio esce dalla foto di {fuori:.0f} px")
    f = min(1, 3 * W / w); im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.LANCZOS) if f < 1 else im; q = [(a * f, b * f) for a, b in q]; n = 3; D = [(0, 0), (W * n, 0), (W * n, H * n), (0, H * n)]
    A = []; B = []
    for (u, v), (a, b) in zip(D, q): A += [[u, v, 1, 0, 0, 0, -a * u, -a * v], [0, 0, 0, u, v, 1, -b * u, -b * v]]; B += [a, b]
    im = im.transform((W * n, H * n), Image.PERSPECTIVE, np.linalg.solve(np.array(A, float), np.array(B, float)).tolist(), Image.BICUBIC).resize((W, H), Image.LANCZOS); return ImageOps.mirror(im) if c.get("specchio") else im
def lavora(c):
    im = ImageOps.exif_transpose(Image.open(os.path.join(S, c["foto"] + ".jpg"))).convert("RGB"); im = ritaglia(im, c)
    for x, y, w, h, r in c.get("sfoca", []):
        m = Image.new("L", (W, H), 0); ImageDraw.Draw(m).ellipse((x * W, y * H, (x + w) * W, (y + h) * H), fill=255); im = Image.composite(im.filter(ImageFilter.GaussianBlur(r)), im, m.filter(ImageFilter.GaussianBlur(max(1, r * .6))))
    a = lin(np.asarray(im, np.float32) / 255); L = a @ K + 1e-4
    # tinta della luce: si corregge a meta' verso un bianco caldo da lampadina, per non avere riquadri verdi o arancioni
    me = (a * np.clip(1 - np.abs(cod(L) - .5) * 1.6, .05, 1)[..., None]).reshape(-1, 3).sum(0); me /= me @ K; t = np.array([1.09, .985, .80], np.float32) * np.array([1 + .16 * c.get("caldo", 0), 1, 1 - .3 * c.get("caldo", 0)], np.float32); t /= t @ K; a = a * (t / me) ** c.get("bilancia", .4); a = np.maximum(a, 0)
    # macchie di luce larghe livellate in parte, poi esposizione e curva cercate finche' la media e il contrasto sono quelli voluti
    L = a @ K + 1e-4; g = np.log(L); b = sfuma(g, 34); a *= np.exp(-(b - b.mean()) * c.get("locale", .3))[..., None]; L = a @ K + 1e-4; u = (np.arange(W) + .5) / W; bordo = (1 - .42 * (1 - sm(0, .13, np.minimum(u, 1 - u))))[None]; luce = c.get("luce", .42)
    def curva(e, k): y = (L / np.exp(np.log(L).mean())) ** k * e; w = max(np.percentile(y, 99.6), 1.2); return y * (1 + y / (w * w)) / (1 + y) * .86 * bordo
    k = 1.
    for _ in range(7):
        lo, hi = .02, 6.
        for _ in range(22):
            e = (lo * hi) ** .5
            if cod(curva(e, k)).mean() < luce: lo = e
            else: hi = e
        s = cod(curva(e, k)).std(); k = float(np.clip(k * np.clip(c.get("contrasto", .2) / s, .85, 1.18), .72, 1.5))
    y = curva(e, k); o = a * (y / L)[..., None]; gr = y[..., None]; o = gr + (o - gr) * c.get("colore", 1.); mx = o.max(-1, keepdims=True); o = np.where(mx > .9, gr + (o - gr) * np.clip((.9 - gr) / np.maximum(mx - gr, 1e-4), 0, 1), o); o = np.clip(cod(np.clip(o, 0, 1)), 0, 1)
    v = np.asarray(Image.fromarray((o * 255 + .5).astype(np.uint8)).filter(ImageFilter.UnsharpMask(.8, c.get("nitidezza", 12), 2)), np.float32) / 255; v = np.where(v > .88, .88 + .09 * np.tanh((v - .88) / .09), v)  # nitidezza, poi un tetto morbido ai bianchi
    im = Image.fromarray((v * 255 + .5).astype(np.uint8)); v = np.asarray(im, np.float32) / 255; return im, (float((v @ K).mean()), float((v @ K).std()), float((v.min(-1) > .955).mean()) * 100)
def licenza(x):  # nome e indirizzo della licenza, da Openverse («by 2.0») o da Commons («CC BY-SA 4.0»)
    n = x["lic"]; l = n.lower(); n = "CC0 1.0" if l.startswith("cc0") else "Public Domain Mark 1.0" if l.startswith("pdm") else "CC " + n.upper() if l.startswith("by") else n; return (n + " " + x.get("ulic", "").split("?")[0]).strip()
def autore(x): a = " ".join(x["a"].split()); m = re.match(r"No machine-readable author provided\. (.+?) assumed", a); return m.group(1) if m else a or "non indicato"
C = json.load(open(os.path.join(R, "research", "foto", "interni.json"), encoding="utf-8")); L = C["riquadri"]; nomi = [c["nome"] for c in L]; assert len(L) == COL * RIGHE and len(set(nomi)) == len(L), "servono 24 riquadri con nomi diversi"
A = Image.new("RGB", (COL * W, RIGHE * H)); B = 24; F = Image.new("RGB", (COL * W, RIGHE * (H + B)), (18, 18, 18)); d = ImageDraw.Draw(F); f = ImageFont.truetype("arialbd.ttf", 15); T = {t: [nomi.index(n) for n in v] for t, v in C["tipi"].items()}; cr = []; usi = {n: [t for t, v in C["tipi"].items() if n in v] for n in nomi}
for i, c in enumerate(L):
    im, (m, s, z) = lavora(c); X, Y = i % COL * W, i // COL * H; A.paste(im, (X, Y)); F.paste(im, (X, i // COL * (H + B) + B)); d.text((X + 5, i // COL * (H + B) + 3), f"{i} {c['nome']}  {m:.2f} / {s:.2f} / {z:.1f}%", fill=(255, 225, 0) if abs(m - .42) < .03 and z < 1 else (255, 90, 70), font=f)
    if abs(m - c.get("luce", .42)) > .03 or z > 1: print("  da rivedere", i, c["nome"], f"media {m:.3f} bruciati {z:.1f}%")
    if not usi[c["nome"]]: print("  riquadro senza tipo:", c["nome"])
    x = json.load(open(os.path.join(S, c["foto"] + ".json"), encoding="utf-8")); fatto = ["ritagliata", "ridotta", "luce e colori corretti"] + (["raddrizzata"] if any(c.get(k) for k in ("giro", "chiave", "lato")) else []) + (["volti o scritte sfocati"] if c.get("sfoca") else []) + (["specchiata"] if c.get("specchio") else [])
    cr.append(f"{i} {c['nome']} | {' '.join(x['t'].split()).removeprefix('File:')} | {x['pag']} | autore: {autore(x)} | licenza: {licenza(x)} | {', '.join(fatto)}")
F.save(os.path.join(R, "research", "foto", "interni.png")); out = os.path.join(R, "app", "interni.webp"); lim = int(sys.argv[1]) * 1000 if len(sys.argv) > 1 else 325000
lo, hi, q = 20, 92, None  # la qualita' piu' alta che sta nel peso
while lo <= hi:
    k = (lo + hi) // 2; b = io.BytesIO(); A.save(b, "WEBP", quality=k, method=6)
    if b.tell() <= lim: q = k; open(out, "wb").write(b.getvalue()); lo = k + 1
    else: hi = k - 1
if q is None: raise SystemExit("anche alla qualita' minima il file supera il limite")
open(os.path.join(R, "app", "interni.js"), "w", encoding="utf-8", newline="\n").write("/* Interni dei negozi, da fotografie con licenza libera (autori e licenze in vendor/foto-interni.txt): scritto da tools/interni.py. Riquadri da 384 x 256 contati da sinistra a destra e dall'alto in basso; per ogni tipo, gli indici fra cui scegliere. */\nwindow.INTERNI = " + json.dumps({"file": "interni.webp", "col": COL, "righe": RIGHE, "tipi": T}, ensure_ascii=False, separators=(",", ":")) + ";\n")
open(os.path.join(R, "app", "vendor", "foto-interni.txt"), "w", encoding="utf-8", newline="\n").write("Fotografie degli interni dei negozi nella vista dalla strada (app/interni.webp, app/interni.js)\n\nSono esempi del tipo di negozio: non mostrano l'interno vero del locale davanti a cui ci si trova.\nTutte le foto hanno una licenza libera, letta dalla pagina di origine. Ogni riquadro resta sotto la licenza della sua foto; per le foto CC BY-SA vale la stessa licenza anche per il riquadro modificato.\nModifiche fatte su ogni foto: scritte in fondo alla riga.\n\n" + "\n".join(cr) + "\n")
print(A.size, os.path.getsize(out) / 1000, "KB, qualita'", q, "|", len(T), "tipi")
