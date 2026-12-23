# Superfici fotografate (Poly Haven, CC0) in un solo file leggero per la vista dalla strada.
# Uso: python -I tools/materiali.py  -> app/materiali.webp (colori 512 e rilievi 256), app/materiali.js (tabella), foglio di controllo in research/foto/
# Ogni colore e' diviso per la sua media: nell'app moltiplica il colore vero della casa o della strada, senza cambiarlo.
import sys, os, json
sys.stdout.reconfigure(encoding="utf-8"); sys.path.append(os.path.join(os.environ["APPDATA"], "Python", "Python313", "site-packages"))
import numpy as np
from PIL import Image, ImageFilter
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); S = os.path.join(R, "research", "foto", "materiali"); N = 512; H = 256
# nome nell'app, materiale, metri coperti, quanto colore proprio resta (0 solo chiaroscuro, 1 tinta piena), contrasto, altezza del rilievo in metri
L = [("asfalto", "asphalt_02", 3.0, .6, 1.0, .006), ("marciapiede", "asphalt_04", 4.04, .5, 1.25, .004), ("porfido", "patterned_cobblestone", 2.5, .6, 1.0, .02), ("cubetti", "cobblestone_floor_07", 2.0, .6, 1.0, .03), ("lastre", "granite_tile_04", 2.0, .6, 1.05, .008), ("intonaco", "white_plaster_02", 2.0, .7, 1.1, .006), ("graniglia", "beige_wall_002", 3.0, .5, 1.3, .006),
     ("conci", "stone_block_wall", 2.1, .6, 1.0, .02), ("mattoni", "red_brick", 1.4, 1., 1.0, .012), ("tegole", "clay_roof_tiles_03", 2.6, 1., 1.0, .03), ("prato", "leafy_grass", 2.0, .8, 1.0, .03), ("ghiaia", "gravel_floor_03", 2.5, .6, 1.0, .015), ("roccia", "rock_face_03", 2.7, .7, 1.0, .12), ("corteccia", "bark_platanus", 1.5, .7, 1.0, .02), ("neve", "snow_02", 2.0, .3, 1.2, .03)]
C = 4; rows = (len(L) + C - 1) // C; hc = C * 2; hr = (len(L) + hc - 1) // hc; A = np.zeros((rows * N + hr * H, C * N, 3), np.uint8); T = []
def cerca(d, k):
    for e in (".jpg", ".png"):
        p = os.path.join(S, d, k + e)
        if os.path.exists(p): return p
for i, (n, d, m, q, c, hh) in enumerate(L):
    a = np.asarray(Image.open(cerca(d, "diffuse")).convert("RGB").resize((N, N), Image.LANCZOS), np.float32) / 255; a = a ** 2.2; ao = np.asarray(Image.open(cerca(d, "ao")).convert("L").resize((N, N), Image.LANCZOS), np.float32) / 255
    a = a * (.45 + .55 * ao[..., None]); me = a.reshape(-1, 3).mean(0); g = a @ np.array([.3, .59, .11], np.float32); gm = g.mean()
    # via le macchie larghe che si ripeterebbero a vista: si divide per la media locale (con bordo che continua)
    def larga(z, s): f = np.fft.fft2(z); y = np.fft.fftfreq(N)[:, None]; x = np.fft.fftfreq(N)[None]; return np.real(np.fft.ifft2(f * np.exp(-2 * (np.pi * s) ** 2 * (x * x + y * y))))
    lo = larga(g, 60 if n not in ("roccia",) else 110); k = .75; a = a / (lo[..., None] / gm) ** k; g = a @ np.array([.3, .59, .11], np.float32); gm = g.mean(); me = a.reshape(-1, 3).mean(0)
    t = (g / gm)[..., None] * (1 - q) + (a / me) * q; t = np.clip(t, 0, 4) ** c; t /= t.reshape(-1, 3).mean(0); v = np.clip(np.sqrt(t / 4), 0, 1)  # codifica: 0.5 = media, radice per tenere i chiari
    y, x = i // C * N, i % C * N; A[y:y + N, x:x + N] = (v * 255 + .5).astype(np.uint8)
    z = np.asarray(Image.open(cerca(d, "displacement")).convert("I" if Image.open(cerca(d, "displacement")).mode.startswith("I") else "L"), np.float32); z = np.asarray(Image.fromarray(z).resize((H, H), Image.LANCZOS)); lo2, hi2 = np.percentile(z, 1), np.percentile(z, 99); z = np.clip((z - lo2) / max(1e-6, hi2 - lo2), 0, 1); y, x = rows * N + i // hc * H, i % hc * H; A[y:y + H, x:x + H] = (z[..., None] * 255).astype(np.uint8)
    T.append({"n": n, "m": m, "h": hh, "c": [round(float(u) ** (1 / 2.2), 3) for u in me]})
im = Image.fromarray(A); out = os.path.join(R, "app", "materiali.webp"); q = int(sys.argv[1]) if len(sys.argv) > 1 else 52; im.save(out, "WEBP", quality=q, method=6); im.save(os.path.join(S, "..", "atlante.png"))
open(os.path.join(R, "app", "materiali.js"), "w", encoding="utf-8", newline="\n").write("/* Superfici fotografate, da Poly Haven (CC0): scritto da tools/materiali.py. m = metri coperti, h = rilievo in metri, c = colore medio. */\nwindow.MATERIALI = " + json.dumps({"file": "materiali.webp", "n": N, "h": H, "col": C, "righe": rows, "colh": hc, "l": T}, ensure_ascii=False, separators=(",", ":")) + ";\n")
print(im.size, os.path.getsize(out) // 1024, "KB", [t["n"] for t in T])
