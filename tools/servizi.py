"""I servizi di Budapest per il foglio «Mi serve»: bagni, contanti, farmacie, pronto soccorso e altre dodici categorie. Scrive app/servizi-dati.js, che funziona senza rete.

Uso: python -I servizi.py [Budapest.osm.pbf] [app/servizi-dati.js]
La lettura dell'estratto (mezzo minuto) resta in research/servizi/scaricati/lettura.json e si rifa' solo se l'estratto cambia.

Da dove vengono i dati: OpenStreetMap per i punti e gli orari; le tabelle qui sotto (bagni comunali, farmacie di turno, pronto soccorso, polizia, sportelli BKK, bagagli) da fonti ufficiali, elencate con la data in research/servizi/verifiche.md.
Orari: ogni stringa OSM si calcola sui giorni veri della settimana del viaggio, sette giorni piu' il festivo (nei festivi). Quello che non si legge resta «non noto»; il festivo senza una regola sua resta «da verificare», tranne chi e' aperto 24 ore su 24.
Forma del file: punti in ordine Morton come differenze, orari e nomi in tabelle comuni, una lettera per ogni attributo. Il lettore e' in app/servizi.js.
"""
import collections, gzip, json, math, os, re, sys, time, unicodedata
from datetime import date
sys.path.append(os.path.join(os.environ.get("APPDATA", ""), "Python", "Python%d%d" % sys.version_info[:2], "site-packages"))
from shapely import wkb
from shapely.geometry import LineString, Point, box, mapping, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree
sys.stdout.reconfigure(encoding="utf-8")
QUI = os.path.dirname(os.path.abspath(__file__)); RAD = os.path.dirname(QUI)
PBF = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAD, "research/strade/Budapest.osm.pbf")
ESCE = sys.argv[2] if len(sys.argv) > 2 else os.path.join(RAD, "app/servizi-dati.js")
CACHE = os.path.join(RAD, "research/servizi/scaricati/lettura.json")
MX, MY = 75350.0, 111190.0                                # metri per grado a questa latitudine
GODOLLO = (19.325, 47.572, 19.405, 47.628)

# ------------------------------------------------------------------ tabelle verificate a mano
# Bagni comunali, dalla mappa ufficiale toilet.budapest.hu: lat, lon, dove, orario, prezzo (HUF/EUR, 0 = gratis, ? = non scritto), sedia a rotelle, avviso (U sottopasso, S al piano di sopra)
# Tre hanno due schede nello stesso punto: di giorno il personale, dalle 18 alle 6 l'automatico. Insieme non chiudono mai: la prima riga vale per i giorni normali (scritta cosi' nei festivi resta da verificare), la seconda dice le ore automatiche, che valgono anche nei festivi
SEMPRE = "Mo-Fr 00:00-24:00; Sa,Su 00:00-24:00"
BAGNI = [
    (47.50071, 19.02499, "Déli pályaudvar", SEMPRE, "250/1", 1, "U"),
    (47.50071, 19.02499, "Déli pályaudvar", "Mo-Su,PH 18:00-06:00", "250/1", 1, "U"),
    (47.50156, 19.0351, "Halászbástya, Tárnok utca 15", "Mo-Su 08:00-22:00", "250/1", 1, ""),
    (47.50665, 19.03902, "Batthyány tér", "Mo-Su 06:00-22:00", "250/1", 0, "U"),
    (47.49778, 19.03963, "Clark Ádám tér, Sikló", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.50288, 19.03523, "Hunyadi János út", "24/7", "250/1", 0, ""),
    (47.50545, 19.02834, "Lovas út 38", "24/7", "250/1", 0, ""),
    (47.49107, 19.03833, "Tabán, Kereszt köz", "24/7", "250/1", 1, ""),
    (47.49189, 19.04184, "Tabán, Krisztina körút", "24/7", "250/1", 1, ""),
    (47.50629, 19.03769, "Batthyány téri Vásárcsarnok", "Mo-Fr 08:00-20:00; Sa 08:00-15:00; PH off", "200", 1, "S"),
    (47.49943, 19.02971, "Vérmező, Attila út 91", "Mo-Su 10:00-16:00", "0", 1, ""),
    (47.51476, 19.03938, "Margit híd, budai hídfő", "Mo-Su 06:00-18:00", "250/1", 1, "U"),
    (47.51164, 19.03131, "Mechwart tér", "24/7", "250/1", 1, ""),
    (47.54477, 18.96383, "Hűvösvölgy, Rezeda utca 2", "24/7", "250/1", 1, ""),
    (47.5217, 19.02554, "Vérhalom tér", "24/7", "250/1", 1, ""),
    (47.5473, 18.93961, "Adyliget", "24/7", "250/1", 1, ""),
    (47.50713, 19.02393, "Széll Kálmán tér", "Mo-Su 06:00-18:00", "250", 1, ""),
    (47.52032, 18.99964, "Nagy Lajos tér 1", "24/7", "250/1", 1, ""),
    (47.52328, 19.03706, "Zsigmond tér 1", "24/7", "250/1", 1, ""),
    (47.54859, 19.05467, "Hajógyári-sziget", "24/7", "250/1", 1, ""),
    (47.60399, 19.07217, "Pünkösdfürdő park", "24/7", "250/1", 1, ""),
    (47.5582, 19.04221, "Pethe Ferenc tér", "24/7", "250/1", 1, ""),
    (47.54224, 19.041, "Flórián téri Üzletközpont", "Mo-Fr 07:00-19:00; Sa 07:00-14:00", "250", 1, ""),
    (47.54361, 19.038, "Kórház utcai Vásárcsarnok", "Mo 07:00-16:00; Tu-Fr 06:00-18:00; Sa 06:00-14:00; PH off", "250", 1, ""),
    (47.55886, 19.07982, "Újpest-Városkapu", SEMPRE, "250/1", 1, ""),
    (47.55886, 19.07982, "Újpest-Városkapu", "Mo-Su,PH 18:00-06:00", "250/1", 1, ""),
    (47.56142, 19.08928, "Újpest, Szent István tér", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.56067, 19.09014, "Újpest-központ", "Mo-Su 07:00-21:00", "?", 0, "U"),
    (47.49707, 19.05544, "Deák Ferenc tér, Károly körút", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.49459, 19.0596, "Astoria, Károly körút 4", "24/7", "250/1", 0, ""),
    (47.49362, 19.0504, "Petőfi tér 3", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.50943, 19.05099, "Honvéd tér", "24/7", "250/1", 1, ""),
    (47.5003, 19.05442, "Szent István tér, Bazilika", "24/7", "250/1", 1, ""),
    (47.50721, 19.07203, "Lövölde tér", "24/7", "?", 0, ""),
    (47.49916, 19.06252, "Dob utca 37", "24/7", "250/1", 1, ""),
    (47.50374, 19.07885, "Bethlen Gábor tér", "24/7", "250/1", 1, ""),
    (47.49533, 19.07776, "II. János Pál pápa tér", "24/7", "10", 1, ""),
    (47.49678, 19.07882, "II. János Pál pápa tér, csőszház", "Mo-Su 06:00-21:00", "0", 1, ""),
    (47.47939, 19.08943, "Nagyvárad tér", "Mo-Su 07:00-19:00", "250/1", 0, "U"),
    (47.49586, 19.06641, "Rákóczi út 29", "24/7", "250/1", 1, ""),
    (47.49635, 19.06851, "Blaha Lujza tér 1", "24/7", "250/1", 1, ""),
    (47.48591, 19.07029, "Corvin-negyed", "Mo-Su 06:00-18:00", "250/1", 0, "U"),
    (47.49284, 19.07342, "Rákóczi téri Vásárcsarnok", "Mo 06:00-16:00; Tu-Fr 06:00-18:00; Sa 06:00-13:00; PH off", "300", 1, ""),
    (47.48643, 19.06561, "Markusovszky park", "24/7", "250/1", 1, ""),
    (47.47957, 19.06673, "Boráros tér", "Mo-Su 06:00-18:00", "250/1", 0, "U"),
    (47.47576, 19.09916, "Népliget", "Mo-Su 06:00-18:00", "250/1", 0, "U"),
    (47.48732, 19.05849, "Nagy Vásárcsarnok, Vámház körút", "Mo-Fr 06:00-18:00; Sa 06:00-15:00; Su 10:00-16:00; PH off", "300/1", 1, ""),
    (47.47676, 19.0332, "Függetlenségi park", "24/7", "250/1", 1, ""),
    (47.47822, 19.04035, "Feneketlen-tó, Villányi út 16", "24/7", "250/1", 1, ""),
    (47.47616, 19.06019, "Egyetemisták parkja", "24/7", "250/1", 1, ""),
    (47.46718, 19.00285, "Kaptató sétány 1", "24/7", "250/1", 1, ""),
    (47.47773, 19.04666, "Móricz Zsigmond körtér", "Mo-Su 07:00-19:00", "250/1", 0, "U"),
    (47.48693, 19.04277, "Gellért-hegy, Szirtes út 36", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.47447, 19.04754, "Fehérvári úti Vásárcsarnok", "Mo 06:30-17:00; Tu-Fr 06:30-18:00; Sa 06:30-15:00; PH off", "200/1", 1, ""),
    (47.46394, 19.03337, "Tétényi úti Üzletközpont", "Mo 07:00-17:00; Tu-Fr 07:00-18:00; Sa 07:00-13:00", "250", 0, ""),
    (47.50917, 19.00922, "Városmajor utca 75", "", "?", 0, ""),
    (47.50693, 19.01863, "Csaba utca 5", "Mo-Su 08:00-20:00", "?", 1, ""),
    (47.53322, 19.0665, "Göncz Árpád városközpont", "Mo-Su 06:00-18:00", "250/1", 0, "U"),
    (47.5172, 19.0604, "Lehel tér", SEMPRE, "250/1", 1, "U"),
    (47.5172, 19.0604, "Lehel tér", "Mo-Su,PH 18:00-06:00", "250/1", 1, "U"),
    (47.52189, 19.04555, "Margitsziget, sétány", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.53012, 19.05083, "Margitsziget, Víztorony", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.52425, 19.06344, "Dózsa György út", "24/7", "250/1", 0, "U"),
    (47.51838, 19.0437, "Margitsziget, szökőkút", "24/7", "250/1", 1, ""),
    (47.51951, 19.04614, "Margitsziget, Casino", "24/7", "250/1", 1, ""),
    (47.53566, 19.05318, "Margitsziget, északi parkoló", "24/7", "250/1", 1, ""),
    (47.51073, 19.05563, "Nyugati tér", "Mo-Su 06:00-22:00", "?", 0, "U"),
    (47.51851, 19.0514, "Szent István park", "Mo-Su 10:00-16:00", "0", 0, ""),
    (47.51369, 19.08015, "Műcsarnok, Olof Palme sétány", "Mo-Su 06:00-18:00", "250/1", 1, ""),
    (47.50384, 19.13703, "Örs vezér tere, Sugár", "Mo-Su 06:00-18:00", "250/1", 0, ""),
    (47.51856, 19.08067, "Széchenyi fürdő", "Mo-Su 07:00-19:00", "250/1", 0, ""),
    (47.51194, 19.09971, "Zugló vasútállomás", "24/7", "250/1", 1, ""),
    (47.51996, 19.11334, "Bosnyák téri Vásárcsarnok", "Mo 06:00-17:00; Tu-Fr 06:00-18:00; Sa 06:00-14:00; PH off", "230", 0, ""),
    (47.46537, 19.12715, "Határ út", "Mo-Su 07:00-19:00", "250/1", 1, "U"),
    (47.43292, 19.15009, "Fővárosi Autópiac", "Mo-Fr 08:00-17:00; Sa-Su 08:00-14:00", "0", 1, ""),
    (47.43559, 19.14546, "Nagykőrösi úti piac", "Mo-Fr 08:00-16:00; Sa 05:00-15:00; Su 08:00-13:00", "220", 1, ""),
    (47.40958, 19.05659, "Tejút utca", "24/7", "250/1", 1, ""),
    (47.51497, 19.00372, "Torockó tér 1", "24/7", "250/1", 1, ""),
    (47.56103, 18.96003, "Községház utca 31", "24/7", "250/1", 1, ""),
]
# Farmacie di turno nei giorni del viaggio (istituto farmaceutico, elenco del 22 dicembre 2026): numero OSM, nome, telefono, ore di turno giorno per giorno. Dal 2 al 4 si sommano all'orario normale; il 1° valgono da sole
TURNI = [
    ("n8830197232", "BENU Aranyfű", "2830820", "0-24", "0-8,13-24", "0-24", "0-8,20-24"),
    ("n868544489", "BENU Örs vezér tere", "2213861", "0-24", "0-8,14-24", "0-24", "0-8,20-24"),
    ("n12536244285", "BENU Thököly", "2796888", "0-7", "", "0-7,21-24", "0-7"),
    ("n3198822761", "Center Patika", "7885414", "0-8,20-24", "0-8,20-24", "0-8,20-24", "0-8,20-24"),
    ("n3184366261", "Csillaghegy", "3888068", "7-21", "7-8,12-21", "7-21", "7-8,19-21"),
    ("n871145455", "Déli Gyógyszertár", "3554691", "0-24", "0-8,14-24", "0-24", "0-7,20-24"),
    ("n6347682952", "Elefánt Patika", "4319940", "8-20", "13-20", "8-20", ""),
    ("n1084263760", "Európa", "2631356", "0-8", "", "", ""),
    ("n702901953", "Harmat Patika", "2610316", "20-24", "0-8", "", ""),
    ("n911617785", "Három Sas", "3131827", "0-24", "0-9,12:45-24", "0-24", "0-7:45,19-24"),
    ("n3038589634", "Hétkorona", "2828744", "0-24", "0-24", "0-24", "0-8,20-24"),
    ("n6341966543", "Nagyicce Patika", "4010078", "0-24", "0-8,20-24", "0-24", "0-8,20-24"),
    ("w348703326", "Sarkcsillag", "6031975", "0-9,16-24", "0-8,20-24", "0-9,16-24", "0-8,20-24"),
    ("w548693219", "Szarvas Gyógyszertár", "2901272", "7-24", "0-7,21-24", "", ""),
    ("n1985549521", "Teréz Patika", "3114439", "0-24", "0-8,14-24", "0-24", "0-8,20-24"),
    ("n2121450416", "Tilia Patika", "2780608", "0-24", "0-8,14-24", "0-24", "0-7:30,20-24"),
    ("w26014202", "Gazdagréti Patika", "2463364", "", "14-18", "8-18", ""),
    ("w591866460", "Karina Gyógyszertár", "2629830", "", "20-24", "0-8", ""),
    ("n2297211679", "Bethesda Gyógyszertár", "4222782", "", "12-22", "", "18-22"),
    ("n3864923590", "Liget Gyógyszertár", "2606334", "", "", "20-24", "0-8"),
    ("n1875776050", "a T&E patikád", "7836468", "", "", "", "13-14"),
    ("n3019903577", "BENU Szent Anna", "2908631", "", "", "", "21-24"),
    ("n678832683", "Óhegyi Gyógyszertár", "2620956", "", "", "", "20-24"),
]
# Pronto soccorso per adulti: lat, lon, nome, via, telefono, orario, avviso (P si paga con la carta, T solo ferite e fratture, con l'ingresso al piano -1)
PRONTO = [
    (47.48271, 19.08179, "Semmelweis Egyetem", "Üllői út 78/A", "14591500", "24/7", "P"),
    (47.51109, 19.00442, "Szent János Kórház", "Kútvölgyi út 4", "13251474", "24/7", ""),
    (47.46901, 19.03476, "Szent Imre Kórház", "Tétényi út 12-16", "14648666", "24/7", ""),
    (47.53130, 19.07100, "Honvédkórház", "Róbert Károly körút 44", "14651800", "24/7", ""),
    (47.42464, 19.13134, "Jahn Ferenc Kórház", "Köves út 1", "12896200", "24/7", ""),
    (47.49680, 19.08130, "Manninger Jenő Baleseti Központ", "Gázláng utca 5", "12997700", "24/7", "T"),   # si entra girato l'angolo: Fiumei út 17 e' l'ingresso dell'ospedale
]
# Medici e dentisti scelti a mano: lat, lon, nome, via, telefono, orario, sotto (2 medico, 3 dentista), avviso (E parlano inglese e danno appuntamenti, F urgenze leggere anche nei festivi, D urgenze dentali, C chiamare prima)
MEDICI = [
    (47.50756, 19.02879, "FirstMed", "Hattyú utca 14", "12249090", "Mo-Fr 08:00-20:00; Sa,Su 09:00-15:00", 2, "E"),
    (47.52410, 19.06472, "Medicare Sürgősségi Centrum", "Váci út 29-31, 2. emelet", "14653112", "Mo-Sa 08:00-20:00; Su,PH 10:00-18:00", 2, "F"),
    (47.49372, 19.05441, "J+J Dent", "Haris köz 5", "204772124", "", 3, "C"),
    (47.48854, 19.06632, "Semmelweis FOK", "Szentkirályi utca 47", "", "Mo-Fr 07:30-19:30", 3, "D"),
    (47.48751, 19.06860, "Semmelweis FOK", "Mária utca 52", "", "Mo-Fr 19:30-07:30; Sa 00:00-24:00; Su 00:00-31:30", 3, "D"),   # la notte tra domenica e lunedi' finisce alle 7:30
]
POLIZIA = [
    (47.49810, 19.03150, "I. kerület", "Pauler utca 13", "14575600"), (47.51412, 19.03278, "II. kerület", "Rómer Flóris utca 10", "13461800"),
    (47.53489, 19.04136, "III. kerület", "Tímár utca 9/a", "14304700"), (47.55984, 19.09287, "IV. kerület", "Árpád út 87", "12313400"),
    (47.50812, 19.05150, "V. kerület", "Szalay utca 11-13", "13731000"), (47.51043, 19.06888, "VI. kerület", "Szinyei Merse utca 4", "14618141"),
    (47.50328, 19.08941, "VII. kerület", "Dózsa György út 18-24", "14618100"), (47.49199, 19.07446, "VIII. kerület", "Víg utca 36", "14773700"),
    (47.47552, 19.07446, "IX. kerület", "Haller utca 7-9", "14554800"), (47.49057, 19.13581, "X. kerület", "Harmat utca 6-8", "12637200"),
    (47.47777, 19.02916, "XI. kerület", "Bocskai út 90", "13814300"), (47.50326, 19.02330, "XII. kerület", "Maros utca 3-5", "14575650"),
    (47.52079, 19.07312, "XIII. kerület", "Szabolcs utca 36", "12362800"), (47.50789, 19.09614, "XIV. kerület", "Stefánia út 83-85", "14618150"),
    (47.56269, 19.11847, "XV. kerület", "Széchenyi tér 5", "12313450"), (47.51031, 19.18981, "XVI. kerület", "Veres Péter út 101", "14918400"),
    (47.48156, 19.25702, "XVII. kerület", "Ferihegyi út 79", "14435000"), (47.44104, 19.18532, "XVIII. kerület", "Üllői út 438", "12929200"),
    (47.45638, 19.13705, "XIX. kerület", "Ady Endre út 29", "12929250"), (47.43838, 19.10631, "XX. kerület", "Török Flóris utca 78-82", "14211800"),
    (47.43246, 19.06816, "XXI. kerület", "Szent Imre tér 23", "14274600"), (47.42717, 19.04062, "XXII. kerület", "Városház tér 7", "14918300"),
    (47.60004, 19.35087, "Gödöllő", "Petőfi Sándor út 6-10", "28524600"),
    (47.51061, 19.05669, "Nyugati pályaudvar", "Teréz körút 55", ""), (47.50019, 19.08425, "Keleti pályaudvar", "", ""),
]
# Sportelli BKK: orario normale dalla pagina ufficiale; il festivo non e' pubblicato
SPORTELLI = [
    (47.49767, 19.05493, "BKK, Deák Ferenc tér", "Mo-Su 07:00-19:00"), (47.50052, 19.08260, "BKK, Keleti pályaudvar", "Mo-Su 07:00-19:00"),
    (47.50015, 19.02475, "BKK, Déli pályaudvar", "Mo-Su 07:00-19:00"), (47.50729, 19.02379, "BKK, Széll Kálmán tér", "Mo-Su 07:00-19:00"),
    (47.46338, 19.14928, "BKK, Kőbánya-Kispest", "Mo-Su 07:00-19:00"), (47.53977, 19.04698, "BKK, Szentlélek tér", "Mo-Su 07:00-19:00"),
    (47.46449, 19.01787, "BKK, Kelenföld", "Mo-Su 07:00-19:00"), (47.43186, 19.26065, "BKK, Terminal 2A", "Mo-Su 08:00-22:00"), (47.43326, 19.26240, "BKK, Terminal 2B", "Mo-Su 09:00-21:00"),
    (47.47624, 19.09916, "BKK, Népliget", "Mo-Su 07:00-19:00"), (47.43083, 19.06794, "BKK, Csepel", "Mo-Su 07:00-19:00"),
]   # quello di Városháza park vende solo la Budapest Card e il biglietto dell'aeroporto: resta tra gli uffici turistici
# Bagagli: lat, lon, nome, orario, avviso (A prezzi dell'aeroporto, B banco che avvolge le valigie, K binario 6, L atrio, M sottopasso)
BAGAGLI = [
    (47.43320, 19.26250, "Budapest Airport, Terminal 2", "Mo-Su 06:00-22:00", "A"), (47.43326, 19.26240, "Budapest Airport, Terminal 2B", "Mo-Su 22:00-06:00", "B"),
    (47.50022, 19.08292, "Keleti pályaudvar", "Mo-Fr 03:45-01:00; Sa,Su 03:45-02:00", "M"),
    (47.51074, 19.05807, "Nyugati pályaudvar", "Mo-Su 02:30-00:50", "K"),
    (47.50010, 19.02460, "Déli pályaudvar", "Mo-Su 03:00-00:30", "L"),
]
INFO = [
    (47.49684, 19.05553, "Budapestinfo, Városháza park", "Mo-Su 09:00-19:00", ""),
    (47.43319, 19.26245, "Budapest Airport, Terminal 2B", "", ""),   # il banco informazioni dell'aeroporto; l'ufficio turistico non ne ha uno suo
    (47.49594, 19.04207, "Várkert Bazár", "Mo-Su 09:00-17:00", ""),   # da OpenStreetMap, n13147816794
]
CATENE_CHIUSE = re.compile(r"^(aldi|auchan|cba|lidl|penny|pr[ií]ma|(de|inter|city )?spar|tesco)\b", re.I)   # chiuse nei festivi (verifiche.md)

# ------------------------------------------------------------------ orari
GG = "Mo Tu We Th Fr Sa Su".split(); MESI = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
DATE = [date(2030, 6, 4), date(2030, 6, 5), date(2030, 6, 6), date(2030, 6, 7), date(2030, 6, 8), date(2030, 6, 2), date(2030, 6, 3), date(2030, 6, 1)]
SOLE = {"sunrise": 452, "dawn": 420, "sunset": 962, "dusk": 994}
_ora = r"(?:\d{1,2}(?:[:.]\d{2})?|\(?(?:sunrise|sunset|dawn|dusk)(?:[+-]\d\d:\d\d\))?)"
FASCIA = re.compile(r"\s*(%s)\s*(?:-\s*(%s)\s*(\+)?|(\+))\s*" % (_ora, _ora)); GIORNO = r"(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)"
MESE = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)"
SEL_D = re.compile(r"(%s)(?:\s*-\s*(%s))?(\[[-\d,\s]+\])?" % (GIORNO, GIORNO))
SEL_M = re.compile(r"(?:(\d{4})\s+)?(%s)(?:\s+(\d{1,2})(?!\s*:))?(?:\s*-\s*(?:(\d{4})\s+)?(?:(%s)(?:\s+(\d{1,2})(?!\s*:))?|(\d{1,2})(?![:\d])))?" % (MESE, MESE))
def minuti(s):
    s = s.strip("()"); m = re.match(r"(sunrise|sunset|dawn|dusk)(?:([+-])(\d\d):(\d\d))?$", s)
    if m: return SOLE[m[1]] + (int(m[3]) * 60 + int(m[4])) * (-1 if m[2] == "-" else 1) if m[2] else SOLE[m[1]]
    a = re.split("[:.]", s); return int(a[0]) * 60 + (int(a[1]) if len(a) > 1 else 0)
def unisci(b):
    r = []
    for a, z in sorted(b):
        if r and a <= r[-1][1]: r[-1][1] = max(r[-1][1], z)
        else: r.append([a, z])
    return r
IGNOTE = [[-1, -1]]                                        # segnaposto per i giorni scritti male
def orari(s):
    """Torna otto caselle (lunedi'..domenica, festivo): None non noto, [] chiuso, [[da, a], ...] in minuti. Torna None se la stringa non si legge."""
    s = re.sub(r"[‐-―]", "-", (s or "").split("||")[0]).strip().rstrip(";,. ")
    if not s: return None
    s = re.sub(r'"[^"]*"', "", s).strip() if not re.fullmatch(r'\s*"[^"]*"\s*', s) else ""
    if not s: return None
    R = []                                                 # (aggiunge?, testo)
    for reg in s.split(";"):
        reg = reg.strip()
        if not reg: continue
        p = re.split(r"(?<=[\d+f])\s*,\s*(?=(?:%s|%s|\d{4} %s)\b)" % (GIORNO, MESE, MESE), reg); k = [p[0]]
        for q in p[1:]:
            if re.search(r"(\d{1,2}[:.]\d\d\+?|24/7|off|\d{1,2}-\d{1,2})$", k[-1]) and not re.search(MESE + r"\s+\d{1,2}(-\d{1,2})?$", k[-1]): k.append(q)
            else: k[-1] += "," + q
        R += [(j > 0, x.strip()) for j, x in enumerate(k)]
    S, visto = [None] * 8, [False] * 8
    for agg, r in R:
        if re.match(r"(easter|week|SH\b)", r):
            if r.startswith("easter"): continue
            return None
        mesi, giorni, tutto = [], [], False; r = re.sub(r"^\d{4}(-\d{4})?\+?\s*(?=:|$)", "", r)
        while True:
            m = SEL_M.match(r)
            if not m: break
            mesi.append(m.groups()); r = r[m.end():].lstrip()
            if r.startswith(","): r = r[1:].lstrip(); continue
            break
        r = r.lstrip(": ")
        while True:
            m = SEL_D.match(r)
            if not m: break
            giorni.append(m.groups()); r = r[m.end():].lstrip()
            if r.startswith(","): r = r[1:].lstrip(); continue
            break
        r = r.lstrip(": ").strip()
        if any("SH" in (g[0], g[1]) for g in giorni):
            giorni = [g for g in giorni if g[0] != "SH"]
            if not giorni: return None
        if r in ("off", "closed"): fasce = []
        elif r in ("24/7", "open"): fasce, tutto = [[0, 1440]], r == "24/7"
        elif r == "":
            if not (mesi or giorni): return None
            fasce = [[0, 1440]]
        else:
            fasce, i, rotta = [], 0, False
            while i < len(r):
                m = FASCIA.match(r, i)
                if not m or m[4]: return None              # «dalle 20 in poi» senza una fine: non noto
                a, z = minuti(m[1]), minuti(m[2])
                rotta |= a == z and a % 1440 != 0          # «19:00-19:00» e' un errore di chi ha scritto, non un giorno intero: quei giorni non si sanno, gli altri si'
                z += 1440 if z <= a else 0
                if a > 1440 or z > 2880: return None
                fasce.append([a, z]); i = m.end()
                if i < len(r):
                    if r[i] != ",": return None
                    i += 1
            fasce = IGNOTE if rotta else unisci(fasce)
        sempre = fasce == [[0, 1440]] and not mesi and (not giorni or [g[:2] for g in giorni] == [("Mo", "Su")]) or tutto
        for k, d in enumerate(DATE):
            festa = k == 7
            if mesi:
                ok = False
                for y1, m1, g1, y2, m2, g2, gg in mesi:
                    a = (MESI.index(m1) + 1, int(g1 or 1)); z = (MESI.index(m2) + 1, int(g2 or 31)) if m2 else (a[0], int(gg)) if gg else (a[0], int(g1)) if g1 else (a[0], 31); x = (d.month, d.day)
                    if y1 and not (int(y1) <= d.year <= int(y2 or (int(y1) + (z < a) if m2 or gg else y1))): continue
                    if a <= x <= z if a <= z else (x >= a or x <= z): ok = True
                if not ok: continue
            espl = False                                   # il festivo vuole una regola sua
            if giorni:
                ok = False
                for g1, g2, nth in giorni:
                    if g1 == "PH":
                        if festa: ok = espl = True
                        continue
                    if festa: continue
                    i, j, w = GG.index(g1), GG.index(g2) if g2 and g2 in GG else GG.index(g1), d.weekday()
                    if (i <= w <= j if i <= j else (w >= i or w <= j)) and (not nth or (d.day - 1) // 7 + 1 in [int(v) for v in re.findall(r"\d+", nth)] and "-" not in nth): ok = True
                if not ok and not (festa and sempre): continue
            if festa and not (espl or sempre or (mesi and any(m[2] and m[1] in ("Jan", "Dec") and not m[4] for m in mesi) and not giorni)): continue
            # «Mo-Sa 07:30-18:00, Sa 07:30-13:00»: la virgola aggiunge, ma se le fasce si accavallano vale quella piu' precisa
            S[k] = IGNOTE if fasce is IGNOTE else unisci((S[k] or []) + fasce) if agg and visto[k] and not any(a < f[1] and f[0] < z for a, z in S[k] for f in fasce) else [f[:] for f in fasce]; visto[k] = True
    S = [None if q is IGNOTE else [] if q is None and k < 7 else q for k, q in enumerate(S)]
    if not any(S[:7]) and not S[7]: return S if any(visto) else None
    return S
def prova_orari():
    P = {"24/7": ([[0, 1440]], [[0, 1440]], [[0, 1440]]), "Mo-Fr 08:00-18:00; Sa 09:00-13:00": ([[480, 1080]], [[540, 780]], None), "Mo-Su 10:00-02:00; PH off": ([[600, 1560]], [[600, 1560]], []),
         "Mo-Fr 08:00-12:00,13:00-17:00, Sa 09:00-12:00; PH 10:00-14:00": ([[480, 720], [780, 1020]], [[540, 720]], [[600, 840]]), "Mo-Su,PH 09:00-19:00": ([[540, 1140]],) * 3, "09:00-19:00": ([[540, 1140]], [[540, 1140]], None),
         "Apr-Oct 08:00-18:00; Nov-Mar 08:00-16:00": ([[480, 960]], [[480, 960]], None), "Mo-Su 00:00-24:00": ([[0, 1440]],) * 3, "Mo,We,Fr 07:30-19:00; Tu,Th 08:00-19:00": ([[450, 1140]], [], None),
         "Jan 01-05,Feb 01-05 07:00-08:00": ([[420, 480]], [[420, 480]], [[420, 480]]), "Mo-Su 06:00-22:00; Jan 01 off": ([[360, 1320]], [[360, 1320]], []), "Mo-Sa 07:30-18:00, Sa 07:30-13:00": ([[450, 1080]], [[450, 780]], None), "Mo-Fr 08:00-12:00, Mo-Fr 13:00-17:00": ([[480, 720], [780, 1020]], [], None), "Mo-Fr 8-18": ([[480, 1080]], [], None), "24/7; PH off": ([[0, 1440]], [[0, 1440]], [])}
    for s, (lu, sa, fe) in P.items():
        o = orari(s)
        if not o or (o[0], o[5], o[7]) != (lu, sa, fe): print("orari", s, o)
    for s in ("Mo-Su 19:00-19:00", "Mo-Fr 18:00+", "a richiesta"):
        if orari(s) and any(orari(s)): print("orari", s, "doveva restare non noto")
    if orari("Mo-Sa 12:00-12:00") != [None] * 6 + [[], None] or orari("Mo-Fr 19:00-19:00; Sa 08:00-12:00") != [None] * 5 + [[[480, 720]], [], None]: print("orari: giorni scritti male")
    if orari(MEDICI[4][5])[6] != [[0, 1890]] or orari(SEMPRE)[:5] + [orari(SEMPRE)[7]] != [[[0, 1440]]] * 5 + [None]: print("orari: tabelle")
prova_orari()

# ------------------------------------------------------------------ lettura dell'estratto
CARIBU = "McDonald's|Burger King|KFC|Starbucks|Costa Coffee"
AMM = {"toilets", "atm", "bank", "bureau_de_change", "pharmacy", "clinic", "doctors", "dentist", "drinking_water", "vending_machine", "taxi", "cafe", "fast_food", "restaurant", "pub", "bar", "fuel", "luggage_locker", "left_luggage", "locker", "library", "bus_station", "cinema", "community_centre", "arts_centre"}
NEG = {"chemist", "convenience", "supermarket", "tobacco", "mall", "department_store", "ticket", "storage_rental", "confectionery", "pastry"}
def leggi():
    import osmium
    st = os.stat(PBF); chiave = [st.st_size, int(st.st_mtime), 4]
    try:
        d = json.load(open(CACHE, encoding="utf-8"))
        if d["chiave"] == chiave: return d
    except Exception: pass
    fab, P, G, V = osmium.geom.WKBFactory(), [], [], []
    def vuole(t):
        a = t.get("amenity")
        if a in AMM and (a not in ("restaurant", "pub", "bar", "library", "bus_station", "cinema", "community_centre", "arts_centre") or t.get("toilets") in ("yes", "customers") or re.match(CARIBU, t.get("brand") or t.get("name") or "")): return True
        return t.get("shop") in NEG or t.get("emergency") == "defibrillator" or a == "bank" or t.get("toilets") in ("yes", "customers")
    def poli(t):
        if t.get("boundary") == "administrative" and t.get("admin_level") == "9": return "C"
        if t.get("shop") in ("mall", "department_store"): return "M"
        if t.get("aeroway") == "terminal": return "T"
        if t.get("building") == "train_station" or t.get("amenity") == "marketplace": return "S"
        if t.get("leisure") in ("park", "nature_reserve") or t.get("landuse") in ("cemetery", "forest") or t.get("place") in ("square", "island") or t.get("tourism") in ("zoo", "museum", "theme_park") or t.get("amenity") in ("university", "hospital"): return "P" if t.get("name") else None
    class H(osmium.SimpleHandler):
        def node(s, n):
            if len(n.tags) and vuole(n.tags): P.append(["n%d" % n.id, n.location.lon, n.location.lat, {k.k: k.v for k in n.tags}])
        def way(s, w):
            if w.tags.get("highway") and w.tags.get("name") and w.tags.get("highway") not in ("motorway", "trunk", "proposed", "construction"):
                try: V.append([w.tags["name"], [[round(p.lon, 5), round(p.lat, 5)] for p in w.nodes]])
                except Exception: pass
        def area(s, a):
            v, q = vuole(a.tags), poli(a.tags)
            if not v and not q: return
            try: g = wkb.loads(fab.create_multipolygon(a), hex=True)
            except Exception: return
            i = ("w" if a.from_way() else "r") + str(a.orig_id()); t = {k.k: k.v for k in a.tags}
            if v: c = g.representative_point(); P.append([i, c.x, c.y, t])
            if q: G.append([q, i, {k: t[k] for k in ("name", "opening_hours", "shop", "toilets") if k in t}, mapping(g.simplify(2e-5))])
    H().apply_file(PBF, locations=True, idx="flex_mem"); d = dict(chiave=chiave, P=P, G=G, V=V)
    os.makedirs(os.path.dirname(CACHE), exist_ok=True); json.dump(d, open(CACHE, "w", encoding="utf-8"), ensure_ascii=False); return json.loads(json.dumps(d))
T0 = time.time(); D = leggi()
CITTA = unary_union([shape(g) for q, i, t, g in D["G"] if q == "C"]).buffer(0.0004); from shapely.prepared import prep; CP = prep(CITTA)
dentro = lambda x, y: GODOLLO[0] < x < GODOLLO[2] and GODOLLO[1] < y < GODOLLO[3] or CP.contains(Point(x, y))
POL = [(q, i, t, shape(g)) for q, i, t, g in D["G"] if q != "C"]; PT = STRtree([p[3] for p in POL])
def in_poli(x, y, tipi): return sorted((POL[j] for j in PT.query(Point(x, y), predicate="intersects") if POL[j][0] in tipi), key=lambda p: p[3].area)
STR = [(n, LineString(c)) for n, c in D["V"] if len(c) > 1]; ST = STRtree([s[1] for s in STR])
CARTELLI = {"Budapest Liszt Ferenc Nemzetközi Repülőtér (BUD) 2A Terminal": "Terminal 2A", "2B Terminal": "Terminal 2B", "2-es terminál érkezés": "Terminal 2, Arrivals", "2-es terminál indulás": "Terminal 2, Departures"}   # come sui cartelli dell'aeroporto
def dove(x, y): n = nome_posto(x, y); return CARTELLI.get(n, n)
def nome_posto(x, y):
    """Il nome del posto per chi non ne ha uno: centro commerciale, stazione, piazza o parco, altrimenti la via piu' vicina."""
    for p in in_poli(x, y, "MTSP"):
        if p[2].get("name") and p[3].area * MX * MY < 9e5: return p[2]["name"]
    c = [(STR[j][1].distance(Point(x, y)), STR[j][0]) for j in ST.query(Point(x, y).buffer(0.0018))]
    return min(c)[1] if c else ""

def in_centro(x, y): return dove(x, y) if math.hypot((x - 19.056) * MX, (y - 47.500) * MY) < 2400 else ""   # il nome della via solo dove serve a orientarsi

# ------------------------------------------------------------------ scelta dei punti
# un punto: k categoria, x, y, n nome, o caselle dell'orario, s sotto-tipo, f prezzo, a solo clienti, w sedia a rotelle (1 si', 2 in parte, 3 no), v avviso, t telefono, d dove
R = collections.defaultdict(list); BRUTTI = collections.Counter()
def metti(k, x, y, n="", o=None, s=0, f="?", a=0, w=0, v="", t="", d="", oid=""): R[k].append(dict(k=k, x=x, y=y, n=n, o=o, s=s, f=f, a=a, w=w, v=v, t=t, d=d, id=oid))
def del_centro(mm):
    """L'orario del centro commerciale, per chi ci sta dentro e non ne ha uno suo. Un «24/7» del centro non dice niente dei negozi."""
    o = orari(mm[0][2].get("opening_hours")); return None if o and o[0] == ALLDAY[0] else o
def leggi_orario(t, chiave="opening_hours"):
    s = t.get(chiave); o = orari(s)
    if s and o is None: BRUTTI[s] += 1
    return o
def tel(t):
    n = re.sub(r"[^\d+]", "", re.split(r"[;,/]", t.get("phone") or t.get("contact:phone") or t.get("contact:mobile") or "")[0])
    m = re.match(r"(?:\+?36|06)(\d{8,9})$", n); return m[1] if m else ""
ROTELLE = {"yes": 1, "designated": 1, "limited": 2, "no": 3}
pulito = lambda s: re.sub(r"\s+", " ", re.sub(r"\s*[|;\"\\<>].*$", "", s or "")).strip(" -,.")
def corto(s, m=30):
    s = pulito(s)
    if len(s) <= m: return s
    c = s[:m + 1]; c = c[:c.rfind(" ")] if " " in c[12:] else s[:m]
    if c.count("(") > c.count(")"): c = c[:c.rfind("(")]    # mai una parentesi rimasta aperta
    return re.sub(r"[\s,]+(és|and|&|a|az)$", "", c.rstrip(" -,.&"))
ALLDAY = [[[0, 1440]] for _ in range(8)]
BANCHE = [("otp", "OTP"), ("erste", "Erste"), ("mbh|budapest bank|mkb|takar", "MBH"), ("k&h|^kh$|k & h", "K&H"), ("cib", "CIB"), ("unicredit", "UniCredit"), ("raiffeisen", "Raiffeisen"), ("magnet", "MagNet"), ("gr[áa]nit|fhb", "Gránit"), ("polg[áa]ri", "Polgári Bank"), ("euronet", "Euronet"), ("cashere", "Cashere"), ("atm point", "ATM Point"), ("eurhuf", "EURHUF"), ("kdb", "KDB"), ("citi", "Citi"), ("bank of china|中国银行", "Bank of China"), ("western union", "Western Union")]
NON_BANCHE = {"Cashere", "ATM Point", "EURHUF", "Western Union"}
def banca(t):
    for c in ("operator", "brand", "name", "network"):
        for rx, n in BANCHE:
            if re.search(rx, t.get(c) or "", re.I): return n
    return ""
for la, lo, n, o, f, w, v in BAGNI: metti("wc", lo, la, n, orari(o), 0, f, 0, 1 if w else 3, v)
for la, lo, n, via, t, o, v in PRONTO: metti("medical", lo, la, n, orari(o), 0, v=v, t=t, d=via)
for la, lo, n, via, t, o, s, v in MEDICI: metti("medical", lo, la, n, orari(o), s, v=v, t=t, d=via)
for la, lo, n, via, t in POLIZIA: metti("police", lo, la, n, None, 0, t=t, d=via)
for la, lo, n, o in SPORTELLI: metti("tickets", lo, la, n, orari(o), 1)
for la, lo, n, o, v in BAGAGLI: metti("luggage", lo, la, n, orari(o), 0, v=v)
for la, lo, n, o, t in INFO: metti("info", lo, la, n, orari(o), 0, t=t)
UFF = [(b[1], b[0]) for b in BAGNI]; m2 = lambda ax, ay, bx, by: math.hypot((ax - bx) * MX, (ay - by) * MY)
TUR = {t[0]: t for t in TURNI}; BENZINA = [(p[1], p[2]) for p in D["P"] if p[3].get("amenity") == "fuel"]
CURA = re.compile(r"egészségközpont|medical cent|medicare|medicover|orvosi centrum|haller medical|swiss|firstmed", re.I)   # poliambulatori privati generici: niente medici di base (servono i loro iscritti), specialisti o laboratori
# dove si puo' entrare, prendere qualcosa e chiedere il bagno: niente studi medici, parrucchieri, palestre, autonoleggi, campeggi, attrazioni con il biglietto, ne' posti chiusi per sempre (OSM li segna disused:amenity)
OSPITALI = {"amenity": {"restaurant", "fast_food", "cafe", "pub", "bar", "biergarten", "food_court", "ice_cream", "fuel", "community_centre", "library", "bus_station", "cinema", "theatre", "arts_centre", "marketplace"}, "shop": {"bakery", "confectionery", "pastry", "coffee", "supermarket"}, "leisure": {"playground"}, "railway": {"station"}}
for oid, x, y, t in D["P"]:
    if not dentro(x, y): continue
    a, sh, nome = t.get("amenity"), t.get("shop"), pulito(t.get("name")); acc = t.get("access", ""); w = ROTELLE.get(t.get("wheelchair"), 0); marca = t.get("brand") or nome
    if any(t.get(k) for k in ("disused", "abandoned", "construction")) or t.get("opening_hours") in ("closed", "off"): continue
    if a == "toilets" and acc not in ("private", "no", "permit", "delivery"):
        cl = acc == "customers" or bool(re.search("látogatók|utasai", (t.get("description") or "") + (t.get("note") or ""))); s, o = 1, leggi_orario(t); mm = in_poli(x, y, "M"); tt = in_poli(x, y, "TS")
        if not cl and not mm and any(m2(x, y, *u) < 70 for u in UFF): continue
        if (t.get("seasonal") or "").startswith(("yes", "summer", "spring")) or "téli időszakban zárva" in (t.get("description") or ""): continue
        if in_poli(x, y, "T"): o = ALLDAY
        elif o is None and mm: o = del_centro(mm)
        if "Növénykert" in dove(x, y): continue
        ft = t.get("fee", ""); c = re.search(r"(\d+)\s*(huf|ft|forint)", ((t.get("charge") or "") + " " + ft).lower()); f = "0" if ft == "no" else c[1] if c else "1" if ft == "yes" else "?"
        metti("wc", x, y, "", o, s, f, int(cl), w or ROTELLE.get(t.get("toilets:wheelchair"), 0), "", d=dove(x, y), oid=oid); continue
    if t.get("toilets") == "no": rip = False
    else: rip = t.get("toilets") in ("yes", "customers") or bool(re.match(CARIBU, marca or "")) and a in ("fast_food", "cafe", "restaurant") and t.get("drive_through") != "only"
    if rip and any(t.get(c) in v for c, v in OSPITALI.items()) and t.get("toilets:access") not in ("private", "no") and (nome or marca):
        o = leggi_orario(t); metti("wc", x, y, corto(marca if re.match(CARIBU, marca or "") else nome), o, 2, "?", 1, ROTELLE.get(t.get("toilets:wheelchair"), 0), "", oid=oid)
    if a == "atm" and acc not in ("private", "no") and not re.search("bitcoin|icoin|crypto|exclusive", (t.get("operator") or "") + nome, re.I) and t.get("cash_out") != "no" and t.get("currency:XBT") != "yes":
        b = banca(t); o = leggi_orario(t); mm = in_poli(x, y, "M")
        if in_poli(x, y, "T"): o = ALLDAY
        elif o is None and mm: o = del_centro(mm)
        metti("cash", x, y, b, o, 2 if b == "Euronet" else 1 if b in NON_BANCHE else 0 if b else 3, w=w, v="E" if b == "Euronet" else "", d=dove(x, y), oid=oid)
    elif a == "bank" and t.get("atm") == "yes" and banca(t) not in ("Euronet", "Western Union"):
        o = leggi_orario(t, "opening_hours:atm"); metti("cash", x, y, banca(t) or corto(nome), o, 0, w=w, v="", d=dove(x, y), oid=oid)
    elif a == "bureau_de_change" and banca(t) != "Euronet":
        n = re.sub(r"\s*\(.*|,.*", "", nome); n = "" if re.fullmatch(r"(currency exchange|money ?change|change|p[ée]nzv[áa]lt[óo]|exchange)", n, re.I) else n.replace("change", "Change").replace("ExChange", "Exchange") if " " in n else n
        o = leggi_orario(t); metti("exchange", x, y, corto(n), o, 0, w=w, d=dove(x, y), oid=oid)
    elif a == "pharmacy":
        n, o, te = "" if re.fullmatch("(gyógyszertár|patika|pharmacy)", nome, re.I) else corto(nome), leggi_orario(t), ""
        if oid in TUR: n, te = TUR[oid][1], "1" + TUR[oid][2]
        metti("pharmacy", x, y, n, o, 0, w=w, v="N" if oid in TUR else "", t=te, d="" if n else dove(x, y), oid=oid)
    elif sh == "chemist" and re.search(r"^(dm|rossmann|m[üu]ller)\b", marca or "", re.I):
        o = leggi_orario(t); metti("drug", x, y, re.match(r"dm|rossmann|m[üu]ller", marca, re.I)[0].replace("DM", "dm").replace("Dm", "dm"), o, 0, w=w, d=dove(x, y), oid=oid)
    elif a in ("clinic", "doctors", "dentist") or a is None and t.get("healthcare") in ("clinic", "doctor", "dentist"):
        den = a == "dentist" or t.get("healthcare") == "dentist"; o = leggi_orario(t); sp = t.get("healthcare:speciality", "")
        if not nome or o is None or any(m2(x, y, q[1], q[0]) < (60 if not den else 8) for q in MEDICI) or t.get("healthcare") in ("laboratory", "physiotherapist", "psychotherapist", "alternative"): continue
        if den and (re.search("gyer(m|ek)|technik|labor|röntgen", nome, re.I) or o[0] == ALLDAY[0] or sum(sum(z - a for a, z in q or []) >= 240 for q in o[:5]) < 4): continue
        if not den and (not CURA.search(nome) or re.search("podolog|szülész|nőgyógy|szem", nome, re.I)): continue
        metti("medical", x, y, corto(nome), o, 3 if den else 2, w=w, t=tel(t), oid=oid)
    elif a == "drinking_water" and acc not in ("private", "no", "customers") and t.get("drinking_water") != "no" and not re.match("yes|summer|spring", t.get("seasonal") or "") and t.get("fee") != "yes":
        metti("water", x, y, "", ALLDAY if t.get("opening_hours") == "24/7" and t.get("indoor") == "yes" else None, 0, w=w, d=in_centro(x, y), oid=oid)
    elif a == "vending_machine" and "public_transport_tickets" in (t.get("vending") or "") and acc not in ("private", "no"):
        tr = bool(re.search("m[áa]v", t.get("operator") or "", re.I)); o = leggi_orario(t) if t.get("opening_hours") else None; metti("tickets", x, y, "MÁV" if tr else "", o, 2 if tr else 0, w=w, d=dove(x, y), oid=oid)
    elif sh == "ticket" and re.search(r"m[áa]v|volán|vasúti jegy", nome + (t.get("operator") or ""), re.I) and t.get("opening_hours") and not re.search("nosztalgia|gyermekvas", nome + (t.get("operator") or ""), re.I):
        metti("tickets", x, y, "Volánbusz" if re.search("volán", nome, re.I) else "MÁV", leggi_orario(t), 2, w=w, d=dove(x, y), oid=oid)
    elif a == "vending_machine" and re.search("food|snack|sweets|drinks|pizza|sandwich", t.get("vending") or "") and acc not in ("private", "no", "permit", "customers") and t.get("indoor") != "yes" and in_poli(x, y, "MTSP") == []:
        metti("shop", x, y, "", leggi_orario(t) or None, 3, d=dove(x, y), oid=oid)
    elif sh in ("convenience", "supermarket") and acc not in ("private", "no") and dove(x, y) != "SkyCourt" and not re.search("illatszer|italdisz|szociális|savany|horgász|állat", nome, re.I):
        o = leggi_orario(t); n = corto(re.sub(r"(?i)^spar$", "Spar", nome) or marca, 24); mm = in_poli(x, y, "M")
        n = re.sub(r"(?i)coop\b", "Coop", re.sub(r"(?i)^(élelmiszer(bolt)?|élelmiszer bolt|vegyes ?bolt|vegyes ?kereskedés|kisbolt|abc|bolt|market|supermarket|mini ?market|convenience store|shop)$", "", n))
        if CATENE_CHIUSE.match(marca or n or "") and not in_poli(x, y, "T"):
            if o and o != ALLDAY: o = o[:7] + [None if o[7] or "spar" in n.lower() and any(m2(x, y, *b) < 70 for b in BENZINA) else []]   # da verificare i piccoli Spar dei distributori e chi dichiara un orario festivo contro la legge
        metti("shop", x, y, n, o, 0 if sh == "supermarket" else 1, w=w, d=dove(x, y) if not n else "", oid=oid)
    elif a == "fuel" and t.get("opening_hours") == "24/7" and re.search("mol|omv|shell|orlen|avia", (marca or "") + (t.get("operator") or ""), re.I) and t.get("shop") != "no":
        metti("shop", x, y, re.sub(r"(?i)^(mol|omv|shell|orlen|avia).*", lambda m: m[1], marca or t.get("operator")), ALLDAY, 2, w=w, d=dove(x, y), oid=oid)
    elif sh == "tobacco": metti("tobacco", x, y, "", leggi_orario(t), 0, w=w, d=in_centro(x, y), oid=oid)
    elif a in ("luggage_locker", "left_luggage") or a == "locker" and t.get("locker") == "luggage" or re.search("lockers budapest|luggage storage", nome, re.I):
        if m2(x, y, 19.08292, 47.50022) < 40 or m2(x, y, 19.05807, 47.51074) < 25 or "utasszállítási" in (t.get("description") or ""): continue
        n = "Nyugati pályaudvar" if m2(x, y, 19.0576, 47.5113) < 45 else corto(re.sub(r"(?i)\s*poggyászmegőrző|^(left luggage|luggage storage|csomagmegőrző)$", "", nome)); metti("luggage", x, y, n, leggi_orario(t), 1, "1" if t.get("fee") == "yes" else "?", w=w, t=tel(t), d="" if n and n != "Lockers Budapest" else dove(x, y), oid=oid)
    elif a == "taxi" and acc not in ("private", "no"): metti("taxi", x, y, "", None, 0, d=dove(x, y), oid=oid)
    elif t.get("emergency") == "defibrillator" and acc not in ("private", "no"):
        n = corto(re.sub(r"(?i)\s*(defibrill\w*|aed)\s*", " ", nome).strip() or t.get("operator") or "", 30); n = "" if re.search("hotel|hostel|szálló|apartman|defibrill|^plusz$", n, re.I) else n; metti("aed", x, y, n, leggi_orario(t), 0, v="I" if t.get("indoor") == "yes" else "", d=dove(x, y), oid=oid)
    if a == "cafe" and not re.search("internet|játsz|macsk", nome, re.I) or sh in ("pastry", "confectionery") and re.search("cukr|café|cafe|kávé|pastry|patiss", nome, re.I):
        o = leggi_orario(t)
        if o and nome and acc not in ("private", "no", "members") and t.get("indoor_seating") != "no" and t.get("takeaway") != "only" and any(o[:7]): metti("warm", x, y, corto(marca if re.match(CARIBU, marca or "") else nome, 26), o, 0 if a == "cafe" else 1, w=w, oid=oid)
# centri commerciali: un bagno solo se dentro non ce n'e' gia' uno segnato
for q, i, t, g in POL:
    if q != "M" or t.get("toilets") == "no" or not t.get("name") or g.area * MX * MY < 3500: continue
    c = g.representative_point()
    if dentro(c.x, c.y) and not any(p["s"] == 1 and g.contains(Point(p["x"], p["y"])) for p in R["wc"]): metti("wc", c.x, c.y, corto(re.sub(r"(?i)\s*(bevásárlóközpont|üzletközpont|üzletház)$", "", t["name"])), orari(t.get("opening_hours")), 3, "?", 1)
INSEGNE = re.compile("spar|tesco|cba|lidl|aldi|penny|coop|reál|príma|auchan|mol|omv|shell|orlen|avia|interspar|despar", re.I)
conta = collections.Counter(p["n"] for p in R["shop"])
for p in R["shop"]:
    if p["n"] and conta[p["n"]] < 4 and not INSEGNE.match(p["n"]): p["n"], p["d"] = "", p["d"] or dove(p["x"], p["y"])
PRIMA = {k: len(v) for k, v in R.items()}

# ------------------------------------------------------------------ doppioni e punti inutili
def copre(b, a, toll=0):
    """L'orario b contiene l'orario a, con una tolleranza in minuti? Chi non ha orario e' coperto da chiunque."""
    if a is None: return True
    if b is None: return False
    for p, q in zip(a, b):
        if p is None or p == []: continue
        if q is None or not all(any(u[0] <= f[0] + toll and u[1] >= f[1] - toll for u in q) for f in p): return False
    return True
VIVI = [(19.055, 47.499, 3.6), (19.080, 47.515, 1.8), (19.045, 47.540, 1.6), (19.2615, 47.4333, 1.5), (19.350, 47.598, 1.2), (18.964, 47.502, 1.4), (18.960, 47.542, 0.8), (19.0835, 47.500, 1.2)]   # centro, Liget, Obuda, aeroporto, Godollo, Normafa, Huvosvolgy, Keleti
def lontano(p):
    """0 nelle zone dove si va a piedi, 1 dove la citta' e' solo residenziale: li' bastano meno punti e niente nomi."""
    return min(1.0, max(0.0, min((m2(p["x"], p["y"], x, y) / 1000 - r) / 1.2 for x, y, r in VIVI)))
RAGGIO = {                                                 # metri, dove si cammina e lontano: sotto questa distanza un punto sparisce se un altro uguale o migliore lo copre
    "wc": (20, 160), "cash": (32, 320), "exchange": (25, 60), "pharmacy": (15, 420), "drug": (15, 60), "medical": (15, 900), "water": (150, 700), "tickets": (45, 90), "shop": (105, 600), "tobacco": (105, 560), "taxi": (45, 60), "aed": (15, 15), "warm": (135, 850), "luggage": (12, 12), "police": (10, 10), "info": (10, 10)}
def meglio(b, a, k):
    """b puo' prendere il posto di a?"""
    if k == "wc": return (b["a"] <= a["a"]) and (b["s"] == a["s"] or b["s"] < 2) and not (b["f"] not in ("0", "?") and a["f"] == "0")
    if k == "cash": return b["n"] == a["n"] or b["s"] == 0 and a["s"] in (2, 3)
    if k in ("tickets", "medical"): return b["s"] == a["s"] and (k == "tickets" or b["n"] == a["n"] or a["z"] > 0.5)
    if k == "shop": return b["s"] <= a["s"] or b["s"] == 2 and a["s"] == 3
    if k == "warm": return not (a["n"] in ("Starbucks", "Costa Coffee"))
    if k in ("exchange", "aed", "luggage", "police", "info", "pharmacy", "drug"): return b["n"] == a["n"] or not a["n"]
    return True
FUORI = {}
for k, L in R.items():
    r0, r1 = RAGGIO[k]; g = collections.defaultdict(list); L.sort(key=lambda p: (p["s"], p["o"] is None, -sum(z - a for q in (p["o"] or []) if q for a, z in q), not p["n"], p["x"]))
    tenuti = []
    for p in L:
        z = p["z"] = lontano(p); r = r0 + (r1 - r0) * z; r = max(r, 90) if k == "cash" and p["s"] == 2 else max(r, 120) if k == "wc" and p["s"] == 2 else r
        if z > 0.5:                                        # fuori dalle zone a piedi restano le insegne note, i telefoni e gli orari
            if k == "wc" and p["s"] == 2 and not re.match(CARIBU + "|MOL|OMV|Shell|Orlen|Avia", p["n"]): continue
            if k == "wc" and p["s"] == 1 and p["a"] and p["o"] is None: continue
            if k != "aed" and p["id"]: p["d"] = ""                # gli indirizzi delle tabelle verificate restano sempre
            if k in ("warm", "exchange") or k == "pharmacy" and p["v"] != "N" : p["n"] = ""
            if k == "shop" and not INSEGNE.match(p["n"]): p["n"] = ""
        cx, cy = int(p["x"] * MX / 900), int(p["y"] * MY / 900); toll = z * {"warm": 180, "shop": 150, "tobacco": 150, "medical": 120}.get(k, 90)
        if p["id"] and any(m2(p["x"], p["y"], b["x"], b["y"]) < r and copre(b["o"], p["o"], toll) and meglio(b, p, k) for i in (-1, 0, 1) for j in (-1, 0, 1) for b in g[cx + i, cy + j]): continue
        g[cx, cy].append(p); tenuti.append(p)
    FUORI[k] = tenuti

# ------------------------------------------------------------------ scrittura
X0, Y0 = 18.92, 47.34; PASSO = 1 / 16384                    # una casella: 4,6 m per 6,8 m, quindi un errore di 2-3 m
def morton(x, y):
    r = 0
    for i in range(14): r |= (x >> i & 1) << (2 * i) | (y >> i & 1) << (2 * i + 1)
    return r
ALF = "".join(chr(c) for c in range(35, 127) if c != 92)    # 91 segni senza virgolette ne' barra rovesciata
def num5(v):
    s = ""
    while v > 31: s += ALF[32 + (v & 31)]; v >>= 5
    return s + ALF[v]
def idx(v): return ALF[v] if v < 70 else ALF[70 + (v - 70) // 91] + ALF[(v - 70) % 91]
def testo_ora(m): return "%d" % (m // 60) if m % 60 == 0 else "%d%02d" % (m // 60, m % 60)
def casella(q): return "?" if q is None else "-" if q == [] else ",".join(testo_ora(a) + "-" + testo_ora(z) for a, z in q)
gior, sett, nomi = collections.Counter(), collections.Counter(), collections.Counter()
def settimana(o): return None if o is None else tuple(casella(q) for q in o)
for k, L in FUORI.items():
    for p in L:
        p["h"] = settimana(p["o"]); sett[p["h"]] += p["h"] is not None
        for c in (p["n"], p["d"]): nomi[c] += bool(c)
for h in sett: gior.update(h or ())
gior = [g for g, _ in gior.most_common()]; gi = {g: i for i, g in enumerate(gior)}
usate = [h for h, _ in sett.most_common() if h]; ugu = lambda h: len(set(h[:5])) > 1; ordine = lambda h: (ugu(h), [gi[c] for c in h])
sett = usate[:69] + sorted(usate[69:], key=ordine); si = {h: i + 1 for i, h in enumerate(sett)}
COL = ["".join(idx(gi[h[j]]) for h in sett) for j in (4, 5, 6, 7)]; VARI = "|".join("%d" % i + "".join("," + str(gi[c]) for c in h[:4]) for i, h in enumerate(sett) if ugu(h))   # venerdi', sabato, domenica, festivo; a parte chi cambia da lunedi' a giovedi'
comuni = [n for n, c in nomi.most_common() if c > 1 and n]; ni = {n: i + 2 for i, n in enumerate(comuni)}   # 0 niente, 1 il prossimo della lista, poi i ripetuti
prezzi = ["?", "0", "1"] + sorted({p["f"] for p in FUORI["wc"]} - {"?", "0", "1"}); telefoni = []
KIND = "wc cash exchange pharmacy drug medical police water tickets shop tobacco luggage taxi aed info warm".split(); K = {}
for k in KIND:
    L = FUORI[k]
    for p in L:
        p["m"] = morton(int((p["x"] - X0) / PASSO), int((p["y"] - Y0) / PASSO))
        if k not in ("wc", "medical", "pharmacy"): p["w"] = 0
    L.sort(key=lambda p: (p["m"], p["s"])); ult = 0; P = ""; soli = []
    for p in L: P += num5(p["m"] - ult); ult = p["m"]
    def nome(c):
        if not c: return ALF[0]
        if c in ni: return idx(ni[c])
        soli.append(c); return ALF[1]
    q = {"p": P, "h": "".join(idx(si[p["h"]] if p["h"] else 0) for p in L)}
    if any(p["n"] for p in L): q["n"] = "".join(nome(p["n"]) for p in L)
    if any(p["d"] for p in L): q["d"] = "".join(nome(p["d"]) for p in L)
    if soli: q["u"] = "|".join(soli)
    for c, f in (("s", lambda p: str(p["s"])), ("f", lambda p: ALF[prezzi.index(p["f"])]), ("a", lambda p: str(p["a"])), ("w", lambda p: str(p["w"])), ("v", lambda p: p["v"] or ".")):
        z = "".join(map(f, L))
        if len(set(z)) > 1 or z[:1] not in ("0", ".", ALF[0], ""): q[c] = z
    if any(p["t"] for p in L): q["t"] = "|".join(p["t"] for p in L)
    K[k] = q
def ore(s): return [[int(float(a.replace(":45", ".75").replace(":30", ".5")) * 60) for a in f.split("-")] for f in s.split(",")] if s else []
turni = {}
for i, p in enumerate(FUORI["pharmacy"]):
    if p["id"] in TUR:
        t = TUR[p["id"]]; b = p["o"] or [None] * 8; q = []
        for g, slot in ((3, 7), (4, 5), (5, 6), (6, 0)): q.append(casella(unisci(ore(t[g]) + (b[slot] or [] if slot != 7 else []))) if t[g] or slot != 7 and b[slot] is not None else "?")
        turni[i] = "|".join(q)
OUT = {"v": 1, "data": "2030-05-22", "x": X0, "y": Y0, "z": 16384, "g": "|".join(gior), "w": COL, "m": VARI, "n": "|".join(comuni), "f": prezzi, "turni": turni, "k": K}
js = "/* Generato da tools/servizi.py: non modificare a mano. Dati: OpenStreetMap (ODbL) e fonti ufficiali, vedi research/servizi/verifiche.md */\nwindow.SERVIZI_DATI = " + json.dumps(OUT, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(ESCE, "w", encoding="utf-8", newline="\n").write(js); gz = lambda s: len(gzip.compress(s.encode("utf-8"), 9))
print("%.1f KB, %.1f KB gzip, %d punti, %.0f s" % (len(js.encode()) / 1024, gz(js) / 1024, sum(map(len, FUORI.values())), time.time() - T0))
if "-v" in sys.argv:
    print("tabelle: giorni", len(gior), gz(OUT["g"]), "settimane", len(sett), gz("".join(COL) + VARI), "nomi comuni", len(comuni), gz(OUT["n"]))
    for k in KIND: print("%-9s %5d -> %5d  orario noto %3d%%  %5.1f KB gz (posti %.1f)" % (k, PRIMA.get(k, 0), len(FUORI[k]), 100 * sum(p["o"] is not None for p in FUORI[k]) / max(1, len(FUORI[k])), gz(json.dumps(K[k], ensure_ascii=False)) / 1024, gz(K[k]["p"]) / 1024))
    print("orari non letti:", sum(BRUTTI.values()), BRUTTI.most_common(25))
