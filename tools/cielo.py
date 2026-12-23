"""Stelle vere (Yale Bright Star Catalogue, pubblico dominio) e linee delle costellazioni (d3-celestial, licenza BSD) -> app/cielo-dati.js
   Coordinate portate dal 2000 a oggi con la precessione. Uso: python -I tools/cielo.py bsc5.dat.gz lines.json app/cielo-dati.js"""
import base64, gzip, json, math, struct, sys
src, lin, out = sys.argv[1:4]
R = math.pi / 180; T = 27.0 / 100
za, zz, th = [(a * T + b * T * T) / 3600 * R for a, b in ((2306.2181, .30188), (2306.2181, 1.09468), (2004.3109, -.42665))]
def prec(ra, de):
    a, d = ra * R, de * R
    A = math.cos(d) * math.sin(a + za); B = math.cos(th) * math.cos(d) * math.cos(a + za) - math.sin(th) * math.sin(d); C = math.sin(th) * math.cos(d) * math.cos(a + za) + math.cos(th) * math.sin(d)
    return (math.atan2(A, B) + zz) / R % 360, math.asin(max(-1, min(1, C))) / R
stars = []
for l in gzip.open(src, "rt", encoding="latin-1"):
    try: ra = (int(l[75:77]) + int(l[77:79]) / 60 + float(l[79:83]) / 3600) * 15; de = (int(l[84:86]) + int(l[86:88]) / 60 + int(l[88:90]) / 3600) * (-1 if l[83] == "-" else 1); m = float(l[102:107])
    except ValueError: continue
    try: bv = float(l[109:114])
    except ValueError: bv = .3
    if m <= 4.75 and de > -41: stars.append((m, bv) + prec(ra, de))
stars.sort(); b = b"".join(struct.pack("<HhBB", round(ra / 360 * 65535) % 65536, round(de / 90 * 32767), max(0, min(255, round((m + 2) * 32))), max(0, min(255, round((bv + .5) * 90)))) for m, bv, ra, de in stars)
N = {"Ori": ("Orione", "Orion", "獵戶座"), "Cas": ("Cassiopea", "Cassiopeia", "仙后座"), "Tau": ("Toro", "Taurus", "金牛座"), "Gem": ("Gemelli", "Gemini", "雙子座"), "Aur": ("Auriga", "Auriga", "御夫座"), "Per": ("Perseo", "Perseus", "英仙座"), "And": ("Andromeda", "Andromeda", "仙女座"), "Peg": ("Pegaso", "Pegasus", "飛馬座"), "UMa": ("Orsa Maggiore", "Great Bear", "大熊座"), "UMi": ("Orsa Minore", "Little Bear", "小熊座"), "Leo": ("Leone", "Leo", "獅子座"), "CMa": ("Cane Maggiore", "Great Dog", "大犬座"), "CMi": ("Cane Minore", "Little Dog", "小犬座"), "Cyg": ("Cigno", "Swan", "天鵝座"), "Lyr": ("Lira", "Lyra", "天琴座"), "Aql": ("Aquila", "Eagle", "天鷹座"), "Ari": ("Ariete", "Aries", "牡羊座"), "Psc": ("Pesci", "Pisces", "雙魚座"), "Dra": ("Drago", "Dragon", "天龍座"), "Boo": ("Boote", "Boötes", "牧夫座"), "Vir": ("Vergine", "Virgo", "室女座"), "Lib": ("Bilancia", "Libra", "天秤座"), "Crv": ("Corvo", "Crow", "烏鴉座"), "Cnc": ("Cancro", "Cancer", "巨蟹座"), "Lep": ("Lepre", "Hare", "天兔座"), "Cet": ("Balena", "Whale", "鯨魚座"), "Aqr": ("Acquario", "Aquarius", "寶瓶座"), "Cap": ("Capricorno", "Capricorn", "摩羯座"), "Del": ("Delfino", "Dolphin", "海豚座"), "Cep": ("Cefeo", "Cepheus", "仙王座"), "Tri": ("Triangolo", "Triangle", "三角座"), "CrB": ("Corona Boreale", "Northern Crown", "北冕座"), "Her": ("Ercole", "Hercules", "武仙座"), "Sco": ("Scorpione", "Scorpius", "天蠍座"), "Oph": ("Ofiuco", "Ophiuchus", "蛇夫座"), "Eri": ("Eridano", "Eridanus", "波江座")}
C = []
for f in json.load(open(lin, encoding="utf-8"))["features"]:
    k = f["id"]
    if k not in N: continue
    ls = []
    for s in f["geometry"]["coordinates"]:
        o = []
        for ra, de in s: a, d = prec(ra % 360, de); o += [round(a, 1), round(d, 1)]
        ls.append(o)
    C.append([N[k], ls])
S = [[("Sirio", "Sirius", "天狼星"), 101.287, -16.716], [("Vega", "Vega", "織女星"), 279.235, 38.784], [("Altair", "Altair", "牛郎星"), 297.696, 8.868], [("Deneb", "Deneb", "天津四"), 310.358, 45.280], [("Betelgeuse", "Betelgeuse", "參宿四"), 88.793, 7.407], [("Rigel", "Rigel", "參宿七"), 78.634, -8.202], [("Aldebaran", "Aldebaran", "畢宿五"), 68.980, 16.509], [("Capella", "Capella", "五車二"), 79.172, 45.998], [("Castore", "Castor", "北河二"), 113.650, 31.888], [("Polluce", "Pollux", "北河三"), 116.329, 28.026], [("Procione", "Procyon", "南河三"), 114.825, 5.225], [("Regolo", "Regulus", "軒轅十四"), 152.093, 11.967], [("Arturo", "Arcturus", "大角星"), 213.915, 19.182], [("Spica", "Spica", "角宿一"), 201.298, -11.161], [("Antares", "Antares", "心宿二"), 247.352, -26.432], [("Stella Polare", "North Star", "北極星"), 37.955, 89.264], [("Pleiadi", "Pleiades", "昴宿星團"), 56.85, 24.117], [("Fomalhaut", "Fomalhaut", "北落師門"), 344.413, -29.622]]
S = [[n, *[round(v, 2) for v in prec(a, d)]] for n, a, d in S]
# controllo: ogni stella con nome deve stare su una stella del catalogo
for n, a, d in S:
    if n[1] == "Pleiades": continue
    best = min(math.hypot(((a - s[2] + 180) % 360 - 180) * math.cos(d * R), d - s[3]) for s in stars)
    if best > .06: print("fuori posto:", n, round(best, 3))
js = "/* Stelle: Yale Bright Star Catalogue, 5a ed. (pubblico dominio). Linee delle costellazioni: d3-celestial, Copyright (c) 2015, Olaf Frohn, licenza BSD a tre clausole. */\nwindow.CIELO_DATI=" + json.dumps({"b": base64.b64encode(b).decode(), "c": C, "s": S}, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(out, "w", encoding="utf-8", newline="\n").write(js); print(len(stars), "stelle,", len(C), "costellazioni,", len(js), "caratteri")
