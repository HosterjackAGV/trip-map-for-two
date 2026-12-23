/* Servizi: bagni, contanti, farmacie, pronto soccorso e altre dodici categorie. Dove andare adesso, con l'orario di Budapest, e un pulsante per partire.
   I dati arrivano da servizi-dati.js (li scrive tools/servizi.py). Nessuna richiesta di rete: i minuti veri li da' ctx.walk, se l'app la passa.
   Per collegarla: ctx.where() torna acc = null quando le coordinate sono il centro della mappa; ctx.show = (k, vista) => livello.show(k, ctx.when(), vista)
   accende il filtro e inquadra i posti piu' vicini sopra il foglio; livello.on((p) => foglio.pick(p)) porta in cima all'elenco il punto toccato;
   nel suo click sulla mappa l'app si ferma se livello.at(e.point) dice che sotto il dito c'e' uno spillo.
   layer(map) torna sempre lo stesso strato per la stessa mappa, finche' non lo si toglie con remove(). ctx.walk(da, [a, ...]) promette i secondi a piedi, null dove non si sa:
   chi e' gia' stato chiesto non si richiede finche' non ci si sposta di 25 metri. ctx.lang accetta anche «zh-TW» e simili. */
window.Servizi = (() => {
  "use strict";
  const tri = (s) => { const [it, en, zh] = s.split("|"); return { it, en, zh }; };
  let lingua = "it"; const dir = (x) => (x ? x[lingua] || x.en : ""), quale = (l) => (/^zh/i.test(l) ? "zh" : /^it/i.test(l) ? "it" : "en"); // anche «zh-TW» e «it-IT»; una lingua che non c'e' diventa inglese
  const num = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && isFinite(v), data = (w) => { const d = w == null ? new Date() : new Date(w); return isNaN(d) ? new Date() : d; };

  /* ---------------------------------------------------------------- categorie */
  // icon: tracciato 24 x 24, tratto 1.9 come le icone dell'app; pieno: si riempie. ink: colore del disegno sopra il colore della categoria
  const KINDS = [
    { id: "wc", color: "#1c5fae", pieno: true, icon: "M7.4 2.8a2 2 0 1 0 0 4 2 2 0 0 0 0-4M4.6 8.6h5.6v6.2H9v6.4H5.8v-6.4H4.6zM16.6 2.8a2 2 0 1 0 0 4 2 2 0 0 0 0-4M15.2 8.6H18l2.2 7.2h-1.9v5.4h-3.4v-5.4H13z",
      name: tri("Bagni|Toilets|洗手間"), need: tri("Mi serve un bagno|I need a toilet|我要找洗手間"), one: tri("Bagno pubblico|Public toilet|公共廁所"), hu: "vécé",
      tip: tri("Quasi tutti costano 250 HUF o 1 EUR: tieni pronte le monete.|Most cost 250 HUF or 1 EUR. Keep coins ready.|多數收費 250 福林或 1 歐元，請先備好零錢。") },
    { id: "cash", color: "#7d5a00", icon: "M4 11H2.8V4.5h18.4V11H20M6 8h12M7 8v11.5h10V8M12 11.6a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4",
      name: tri("Contanti|Cash|提款機"), need: tri("Mi servono contanti|I need cash|我要提款"), one: tri("Bancomat|Cash machine|提款機"), hu: "bankautomata",
      tip: tri("Se lo sportello propone il cambio, rifiuta: scegli sempre HUF.|If the machine offers a conversion, decline it. Always choose HUF.|機器若問要不要換算成歐元，請拒絕，一律選 HUF（福林）。"), forte: true },
    { id: "pharmacy", color: "#0b7443", icon: "M9 3.2h6V9h5.8v6H15v5.8H9V15H3.2V9H9z",
      name: tri("Farmacia|Pharmacy|藥局"), need: tri("Mi serve una farmacia|I need a pharmacy|我要找藥局"), one: tri("Farmacia|Pharmacy|藥局"), hu: "gyógyszertár",
      tip: tri("Di notte suona il campanello. Il supplemento è al massimo 300 HUF più IVA.|At night ring the bell. The surcharge is at most 300 HUF plus VAT.|夜間請按門鈴，加收最多 300 福林（另加稅）。") },
    { id: "medical", color: "#b4231a", pieno: true, icon: "M9.6 3h4.8v6.6H21v4.8h-6.6V21H9.6v-6.6H3V9.6h6.6z",
      name: tri("Medico|Doctor|醫療"), need: tri("Mi serve un medico|I need a doctor|我要看醫生"), one: tri("Medico|Doctor|診所"), hu: "sürgősségi",
      tip: tri("Se è grave chiama il 112.|If it is serious call 112.|情況嚴重請打 112。"), forte: true },
    { id: "warm", color: "#a3422a", icon: "M4.5 10h11.5v6a4 4 0 0 1-4 4H8.500a4 4 0 0 1-4-4zM16 11.5h1.600a2.500 2.500 0 0 1 0 5H16M8 7c-1.100-1.300 1.100-2 0-3.500M12.500 7c-1.100-1.300 1.100-2 0-3.500",
      name: tri("Al caldo|Warm up|取暖"), need: tri("Voglio scaldarmi|I need to warm up|我想取暖"), one: tri("Caffè|Café|咖啡館"), hu: "kávézó",
      tip: tri("Caffè e pasticcerie con orario noto.|Cafés and pastry shops with known hours.|有公布營業時間的咖啡館和甜點店。") },
    { id: "shop", color: "#a84a08", icon: "M3.500 10h17l-1.800 10H5.300zM7.500 10l3.200-6M16.500 10l-3.200-6M9.500 13.500v3.200M14.500 13.500v3.200",
      name: tri("Alimentari|Groceries|超市"), need: tri("Devo fare la spesa|I need groceries|我要找超市"), one: tri("Alimentari|Grocery shop|雜貨店"), hu: "élelmiszerbolt" },
    { id: "tickets", color: "#6b3a96", icon: "M3.500 7h17v3.400a1.600 1.600 0 0 0 0 3.200V17h-17v-3.400a1.600 1.600 0 0 0 0-3.200zM14.500 7v1.500M14.500 11.200v1.600M14.500 15.500V17",
      name: tri("Biglietti|Tickets|車票"), need: tri("Mi serve un biglietto|I need a ticket|我要買車票"), one: tri("Macchinetta BKK|BKK ticket machine|BKK 售票機"), hu: "BKK-jegyautomata",
      tip: tri("Un viaggio 500 HUF, 700 a bordo. Senza biglietto la multa parte da 15.000 HUF.|One ride 500 HUF, 700 on board. The fine without a ticket starts at 15,000 HUF.|單程票 500 福林，上車買 700。沒買票罰款 15,000 福林起。") },
    { id: "taxi", color: "#ffd21f", ink: "#15231f", icon: "M4.500 16.500v-4l2.200-5h10.600l2.200 5v4zM4.500 12.500h15M9.500 7.500V5h5v2.500M7 16.500v2.300M17 16.500v2.300",
      name: tri("Taxi|Taxi|計程車"), need: tri("Mi serve un taxi|I need a taxi|我要搭計程車"), one: tri("Posteggio taxi|Taxi rank|計程車招呼站"), hu: "taxiállomás",
      tip: tri("Solo auto gialle con targa gialla. Tariffa unica: 1300 HUF più 520 al km. Da e per l'aeroporto la base è 2100.|Only yellow cars with yellow plates. Fixed fare: 1300 HUF plus 520 per km. To and from the airport the base is 2100.|只搭黃色車身、黃色車牌的計程車。統一費率：起跳 1300 福林，每公里 520。往返機場起跳 2100。") },
    { id: "water", color: "#0a7190", icon: "M12 3.200s6.600 6.700 6.600 11.200a6.600 6.600 0 0 1-13.200 0C5.400 9.900 12 3.200 12 3.200zM9 14.500a3 3 0 0 0 3 3",
      name: tri("Acqua|Water|飲水"), need: tri("Mi serve acqua|I need water|我要喝水"), one: tri("Fontanella|Drinking fountain|飲水處"), hu: "ivókút",
      tip: tri("D'inverno molte fontanelle sono chiuse. L'acqua del rubinetto è potabile.|Many fountains are off in winter. Tap water is safe to drink.|冬天許多飲水處會關閉。自來水可以直接喝。") },
    { id: "drug", color: "#9c2f77", icon: "M8 10h8.500v10.500H8zM12.200 10V6.500M8.500 6.500h7.300M8.500 6.500v2.200M10.500 14h3.500",
      name: tri("Igiene|Toiletries|藥妝店"), need: tri("Mi servono articoli per l'igiene|I need toiletries|我要找藥妝店"), one: tri("Drogheria|Drugstore|藥妝店"), hu: "drogéria",
      tip: tri("Assorbenti, preservativi, liquido per lenti.|Pads, condoms, contact lens solution.|衛生棉、保險套、隱形眼鏡藥水。") },
    { id: "luggage", color: "#46586a", icon: "M4 8.500h16V19H4zM9 8.500v-3h6v3M8.500 8.500V19M15.500 8.500V19",
      name: tri("Bagagli|Luggage|寄物櫃"), need: tri("Devo lasciare i bagagli|I need to leave my bags|我要寄放行李"), one: tri("Deposito bagagli|Luggage storage|行李寄放處"), hu: "csomagmegőrző",
      tip: tri("Guarda l'orario di chiusura prima di lasciare le valigie.|Check the closing time before you leave your bags.|寄放前請先確認關門時間。") },
    { id: "exchange", color: "#5a6310", icon: "M3.500 8.500h15M14.500 4.500l4 4-4 4M20.500 15.500h-15M9.500 11.500l-4 4 4 4",
      name: tri("Cambio|Exchange|換匯"), need: tri("Devo cambiare soldi|I need to change money|我要換錢"), one: tri("Ufficio cambi|Exchange office|換匯所"), hu: "pénzváltó",
      tip: tri("Prima di dare i soldi chiedi quanti fiorini ricevi in tutto.|Before you hand over money, ask how many forints you get in total.|交錢之前，先問清楚總共能換到多少福林。") },
    { id: "tobacco", color: "#5e4a3d", icon: "M3 15.500h13.500V19H3zM19 15.500V19M12.500 15.500V19M16 12.500c0-2.300-3-2.200-3-4.700M19.500 12.500c0-4-3.300-3.800-3.300-7.300",
      name: tri("Tabacchi|Tobacco|菸草店"), need: tri("Mi serve un tabaccaio|I need a tobacconist|我要找菸草店"), one: tri("Nemzeti Dohánybolt|Nemzeti Dohánybolt|Nemzeti Dohánybolt"), hu: "dohánybolt",
      tip: tri("Le sigarette si vendono solo qui, mai ai minorenni.|Cigarettes are sold only here, never to under-18s.|香菸只在這裡賣，未滿 18 歲不賣。") },
    { id: "police", color: "#27407f", icon: "M12 2.800l7.800 2.700V11c0 5.200-3.300 8.500-7.800 10.300C7.500 19.500 4.200 16.200 4.200 11V5.500zM12 7.800l1.200 2.600 2.800.3-2.100 1.900.6 2.800-2.500-1.400-2.500 1.400.6-2.800L8 10.700l2.800-.3z",
      name: tri("Polizia|Police|警察局"), need: tri("Mi serve la polizia|I need the police|我要找警察"), one: tri("Polizia|Police station|警察局"), hu: "rendőrség",
      tip: tri("Per un'urgenza chiama il 112 o il 107.|In an emergency call 112 or 107.|緊急情況請打 112 或 107。"), forte: true },
    { id: "info", color: "#1d4a3d", icon: "M9.300 11H12.300v7M9 18h6.600M12 5.900v.3",
      name: tri("Informazioni|Tourist info|旅客服務中心"), need: tri("Mi servono informazioni|I need information|我要找旅客服務中心"), one: tri("Ufficio turistico|Tourist office|旅客服務中心"), hu: "turisztikai információs iroda" },
    { id: "aed", color: "#b3134f", icon: "M12 20.800S3.200 15.600 3.200 9.300A4.800 4.800 0 0 1 12 6.400a4.800 4.800 0 0 1 8.800 2.900c0 6.300-8.800 11.500-8.800 11.500zM13.200 8.300l-3.200 4.200h4l-3.200 4.200",
      name: tri("Defibrillatore|Defibrillator|AED"), need: tri("Serve un defibrillatore|I need a defibrillator|我要找 AED"), one: tri("Defibrillatore|Defibrillator|AED"), hu: "defibrillátor",
      tip: tri("Prima chiama il 112, poi manda qualcuno a prenderlo.|Call 112 first, then send someone to fetch it.|先打 112，再請人去拿。"), forte: true },
  ];
  const PER = Object.fromEntries(KINDS.map((k) => [k.id, k]));
  const SOTTO = { // le tre voci dentro «Medico», con l'icona sulla mappa
    er: { s: [0], icon: PER.medical.icon, pieno: true, name: tri("Pronto soccorso|Emergency|急診"), one: tri("Pronto soccorso|Emergency room|急診"), need: tri("Mi serve il pronto soccorso|I need an emergency room|我要去急診"), hu: "sürgősségi osztály" },
    doc: { s: [2], icon: "M5.500 3.200v5.300a4.300 4.300 0 0 0 8.600 0V3.200M9.800 12.800V15a5 5 0 0 0 10 0v-1.500M19.800 13.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4", name: tri("Medici|Doctors|診所"), one: tri("Medico|Doctor|診所"), need: tri("Mi serve un medico|I need a doctor|我要看醫生"), hu: "orvosi rendelő" },
    den: { s: [3], icon: "M8 3.300c-2.700 0-4.300 1.900-4.300 4.400 0 3.100 1.500 4.300 2 7.400.4 2.700.7 5.600 2 5.600 1.700 0 1.400-5.700 4.300-5.700s2.600 5.700 4.300 5.700c1.300 0 1.600-2.900 2-5.600.5-3.100 2-4.300 2-7.400 0-2.500-1.600-4.400-4.300-4.400-1.700 0-2.600.9-4 .9s-2.300-.9-4-.9z", name: tri("Dentisti|Dentists|牙醫"), one: tri("Dentista|Dentist|牙醫"), need: tri("Mi serve un dentista|I need a dentist|我要看牙醫"), hu: "fogászat" },
  };
  const DI = ["er", "er", "doc", "den"];

  /* ---------------------------------------------------------------- numeri e indirizzi verificati (research/servizi/verifiche.md, 22 dicembre 2026) */
  const CONTACTS = {
    emergency: [
      { id: "112", tel: "112", name: tri("Emergenza|Emergency|緊急求助"), note: tri("Ambulanza, polizia, pompieri. Gratis.|Ambulance, police, fire. Free.|救護車、警察、消防，免費。") },
      { id: "104", tel: "104", name: tri("Ambulanza|Ambulance|救護車") },
      { id: "105", tel: "105", name: tri("Vigili del fuoco|Fire brigade|消防隊") },
      { id: "107", tel: "107", name: tri("Polizia|Police|警察") },
      { id: "1830", tel: "1830", name: tri("Medico di guardia|Doctor on call|值班醫師"), note: tri("Se non è grave. Sabato, domenica e festivi 24 ore, gli altri giorni 16-8.|If it is not serious. Weekends and holidays 24 hours, other days 16:00-8:00.|情況不嚴重時撥打。週末與假日 24 小時，平日 16:00 到隔天 8:00。") },
      { id: "tourist-police", tel: "+3614388080", show: "+36 1 438 8080", name: tri("Polizia per turisti|Tourist police|觀光警察"), note: tri("Orario di risposta non confermato: per un'urgenza chiama il 112.|Answering hours not confirmed. In an emergency call 112.|接聽時間未確認，緊急時請打 112。") },
    ],
    consular: [] /* i consolati di chi viaggia: name, addr, lon, lat, tel, hours, urgent */,
    phrases: [
      { id: "doctor", name: tri("Medico|Doctor|醫生"), hu: "Kérem, segítsen. Orvosra van szükségem. Kérem, hívja a 112-t.", tr: tri("Per favore, mi aiuti. Ho bisogno di un medico. Per favore, chiami il 112.|Please help me. I need a doctor. Please call 112.|請幫幫我。我需要醫生。請打 112。") },
      { id: "police", name: tri("Polizia|Police|警察"), hu: "Kérem, segítsen. Hívja a rendőrséget a 112-es számon.", tr: tri("Per favore, mi aiuti. Chiami la polizia al 112.|Please help me. Call the police on 112.|請幫幫我。請打 112 報警。") },
    ],
  };

  /* ---------------------------------------------------------------- testi */
  const T = {
    title: tri("Di cosa hai bisogno?|What do you need?|你需要什麼？"), sos: tri("Emergenza|Emergency|緊急求助"), call: tri("Chiama|Call|撥打"), all: tri("Altri numeri|More numbers|其他電話"), close: tri("Chiudi|Close|關閉"), back: tri("Indietro|Back|返回"),
    fold: tri("Mostra la mappa|Show the map|顯示地圖"), unfold: tri("Mostra l'elenco|Show the list|顯示清單"), open: tri("Servizi ed emergenze|Services and emergencies|服務與緊急求助"),
    look: tri("Cerco la tua posizione|Finding your position|正在定位"), ask: tri("Attiva la posizione: le distanze partono da te.|Turn on location to measure from where you are.|開啟定位，就能從你的位置計算距離。"), use: tri("Usa la mia posizione|Use my location|使用我的位置"),
    denied: tri("La posizione è bloccata. Attivala nelle impostazioni del browser per questa pagina.|Location is blocked. Allow it for this page in the browser settings.|定位被封鎖，請在瀏覽器設定中允許此頁使用定位。"), mute: tri("Il telefono non trova la posizione. Riprova all'aperto o vicino a una finestra.|The phone cannot find your position. Try again outdoors or near a window.|手機找不到你的位置，請到戶外或窗邊再試一次。"), retry: tri("Riprova|Try again|再試一次"),
    away: tri("Sei lontano da Budapest: le distanze partono da Deák Ferenc tér.|You are far from Budapest. Distances start from Deák Ferenc tér.|你不在布達佩斯附近，距離從 Deák Ferenc tér 算起。"), rough: tri("Posizione approssimativa: può sbagliare di {d}. Se non migliora, attiva la posizione esatta nelle impostazioni.|Approximate position: it may be off by {d}. If it does not improve, turn on precise location in the settings.|定位不準，誤差可達 {d}。若一直沒改善，請在設定中開啟「精確位置」。"),
    roughSos: tri("Posizione approssimativa, può sbagliare di {d}. Di' anche la via o cosa vedi intorno.|Approximate position, it may be off by {d}. Also say the street or what you see around you.|定位不準，誤差可達 {d}。請同時說出街名或附近看得到的建築。"), wait: tri("Un attimo...|One moment...|請稍候…"),
    fromMap: tri("Distanze dal centro della mappa|Distances from the centre of the map|距離從地圖中心算起"), fromCity: tri("Distanze da Deák Ferenc tér|Distances from Deák Ferenc tér|距離從 Deák Ferenc tér 算起"),
    nearest: tri("Portami al più vicino|Take me to the nearest|帶我去最近的"), go: tri("Portami|Take me there|帶我去"), goClosed: tri("Portami lo stesso|Take me anyway|還是帶我去"), noneOpen: tri("Adesso qui vicino è tutto chiuso.|Everything nearby is closed now.|附近現在都沒開。"), far: tri("Lontano a piedi: conviene un mezzo o un taxi.|Far on foot: take public transport or a taxi.|走路很遠，建議搭車或計程車。"),
    h24: tri("Aperto 24 ore|Open 24 hours|24 小時開放"), until: tri("Aperto fino alle {t}|Open until {t}|開到 {t}"), soon: tri("Chiude alle {t}|Closes at {t}|{t} 關門"), early: tri("Chiude alle {t}, prima che arrivi|Closes at {t}, before you get there|{t} 關門，走到時已關"),
    closed: tri("Chiuso|Closed|已關門"), opens: tri("Chiuso, apre alle {t}|Closed, opens at {t}|已關門，{t} 開門"), tomorrow: tri("Chiuso, apre domani alle {t}|Closed, opens tomorrow at {t}|已關門，明天 {t} 開門"), opensDay: tri("Chiuso, apre {g} alle {t}|Closed, opens {g} at {t}|已關門，{g} {t} 開門"),
    unknown: tri("Orario non noto|Hours unknown|營業時間不明"), holiday: tri("Oggi è festa: orario da verificare|Public holiday: check the hours|今天是假日，營業時間待確認"),
    tH24: tri("aperto 24\u00a0h|open 24\u00a0h|24 小時"), tUntil: tri("fino alle {t}|until {t}|開到 {t}"), tSoon: tri("chiude alle {t}|closes {t}|{t} 關門"), tOpens: tri("apre alle {t}|opens {t}|{t} 開門"), tClosed: tri("chiuso|closed|已關門"), tUnknown: tri("da verificare|check hours|時間待確認"), out: tri("Qui i dati non arrivano: coprono Budapest, l'aeroporto e Gödöllő.|No data here: it covers Budapest, the airport and Gödöllő.|這裡沒有資料：範圍只有布達佩斯、機場和 Gödöllő。"), ride: tri("lontano|far|較遠"), tEr: tri("pronto soccorso|ER, open 24\u00a0h|急診 24 小時"), tRank: tri("posteggio|taxi rank|招呼站"), tFirst: tri("prima chiama il 112|call 112 first|先打 112"),
    free: tri("gratis|free|免費"), paid: tri("a pagamento|paid|收費"), cust: tri("per clienti|customers only|限顧客"), wheel: tri("accessibile|step-free|無障礙"), show: tri("Da mostrare a qualcuno|Show this to someone|給當地人看"), where: tri("Dove sei|Where you are|你的位置"), read: tri("Leggi questi numeri a chi risponde.|Read these numbers to the operator.|把這組數字唸給接線員聽。"),
    er: tri("Pronto soccorso più vicino|Nearest emergency room|最近的急診"), more: tri("Altri ospedali|Other hospitals|其他急診"), consular: tri("Contatti consolari|Consular contacts|領事聯絡"), urgent: tri("Urgenze|Emergencies|急難"), big: tri("Ingrandisci|Enlarge|放大"), credit: tri("Dati © OpenStreetMap e fonti ufficiali, 22 dicembre 2026.|Data © OpenStreetMap and official sources, 22 December 2026.|資料來源：© OpenStreetMap 與官方網站，2026 年 12 月 22 日。"),
    best: tri("I più comodi adesso|Best options now|目前最方便的"), shopPH: tri("Nei giorni festivi i supermercati sono chiusi. Prova i negozi aperti 24 ore e i benzinai.|On public holidays supermarkets are closed. Try 24-hour shops and petrol stations.|國定假日超市休息，可以找 24 小時商店和加油站。"), offline: tri("Dati dei servizi non trovati.|Service data not found.|找不到服務資料。"),
    ask1: tri("Elnézést, hol van a legközelebbi {x}?|Elnézést, hol van a legközelebbi {x}?|Elnézést, hol van a legközelebbi {x}?"), ask2: tri("Scusi, dov'è il più vicino? ({x})|Excuse me, where is the nearest one? ({x})|不好意思，請問最近的{x}在哪裡？"),
    airDoc: tri("In aeroporto c'è un medico di guardia: chiedi al personale del terminal.|The airport has a doctor on duty: ask the terminal staff.|機場有值班醫師，請洽航廈工作人員。"),
    legend: tri("Sulla mappa: pieno se aperto, solo bordo se da verificare, grigio se chiuso.|On the map: solid when open, outlined when to be checked, grey when closed.|地圖圖示：實心為營業中，空心為待確認，灰色為已關門。"),
    picked: tri("Scelto sulla mappa|Picked on the map|地圖上選的"), rank: tri("Taxi vicini|Nearby taxis|附近計程車"), farEr: tri("Lontano a piedi: prendi un taxi o chiama il 112.|Far on foot: take a taxi or call 112.|走路很遠：請搭計程車或打 112。"),
  };
  const PUNTI = { it: ["nord", "nord-est", "est", "sud-est", "sud", "sud-ovest", "ovest", "nord-ovest"], en: ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"], zh: ["北方", "東北方", "東方", "東南方", "南方", "西南方", "西方", "西北方"] };
  const GIORNI = { it: ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"], en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], zh: ["週一", "週二", "週三", "週四", "週五", "週六", "週日"] };
  const AVVISI = { // le lettere della colonna v, categoria per categoria
    wc: { U: tri("Nel sottopasso|In the underpass|在地下道"), S: tri("Al piano di sopra del mercato|Upstairs in the market|在市場樓上") },
    cash: { E: tri("Euronet: commissioni alte. Rifiuta il cambio proposto.|Euronet: high fees. Decline the conversion offered.|Euronet 手續費高，請拒絕機器提出的換算。") },
    pharmacy: { N: tri("Di turno: suona il campanello|On duty: ring the bell|值班藥局：請按門鈴") },
    medical: {
      P: tri("Curano chiunque. Senza tessera ungherese si paga, solo con carta.|They treat anyone. Without a Hungarian card you pay, by card only.|任何人都收。沒有匈牙利健保卡須付費，只能刷卡。"), T: tri("Solo ferite e fratture, al piano -1|Injuries and fractures only, on level -1|只處理外傷與骨折，在地下一樓"),
      E: tri("Parlano inglese. Su appuntamento: chiama prima.|English spoken. By appointment: call first.|會說英語。採預約制，請先打電話。"), F: tri("Urgenze non gravi, dai 16 anni. Visita 37.000 HUF. Aperto anche nei festivi.|Minor emergencies, from age 16. Visit 37,000 HUF. Open on holidays too.|輕微急症，16 歲以上。診察費 37,000 福林。假日也開。"),
      D: tri("Urgenze dentali: di giorno Szentkirályi utca 47, di notte e nel fine settimana Mária utca 52|Dental emergencies: by day Szentkirályi utca 47, nights and weekends Mária utca 52|牙科急診：平日白天在 Szentkirályi utca 47，夜間與週末在 Mária utca 52"), C: tri("Chiama prima di andare|Call before you go|請先打電話") },
    aed: { I: tri("Dentro l'edificio|Inside the building|在建築物內") },
    luggage: {
      A: tri("2750 HUF fino a 4 ore, 5500 fino a 24. Fuori orario: banco che avvolge le valigie, partenze 2B.|2750 HUF up to 4 hours, 5500 up to 24. After hours: bag wrapping desk, departures 2B.|4 小時內 2750 福林，24 小時內 5500。非營業時間請到 2B 出境的行李包膜櫃台。"), M: tri("Armadietti nel sottopasso, davanti all'Utascentrum|Lockers in the underpass, by the Utascentrum|寄物櫃在地下道，Utascentrum 對面"),
      B: tri("Fuori orario: al banco che avvolge le valigie, piano partenze|After hours: at the bag wrapping desk, departures level|非營業時間：在出境樓層的行李包膜櫃台"), K: tri("Armadietti in fondo al binario 6|Lockers at the end of platform 6|寄物櫃在第 6 月台盡頭"), L: tri("Armadietti nell'atrio|Lockers in the main hall|寄物櫃在大廳") },
  };
  const DI_SOTTO = { // avvisi che dipendono dal tipo
    cash: { 1: tri("Non è di una banca: guarda la commissione|Not a bank machine: check the fee|非銀行機器：請留意手續費"), 3: tri("Gestore non noto: guarda la commissione|Operator unknown: check the fee|業者不明：請留意手續費") },
    tickets: { 2: tri("Biglietti dei treni|Train tickets|火車票") }, shop: { 2: tri("Negozio del benzinaio|Petrol station shop|加油站商店"), 3: tri("Distributore automatico|Vending machine|自動販賣機") },
  };
  const NOMI = { wc: { 2: null, 3: null }, tickets: { 1: tri("Sportello BKK|BKK counter|BKK 櫃台"), 2: tri("Biglietti dei treni|Train tickets|火車票") }, shop: { 2: tri("Benzinaio|Petrol station|加油站"), 3: tri("Distributore automatico|Vending machine|自動販賣機") } };

  /* ---------------------------------------------------------------- dati */
  const val = (s, i) => { const v = s.charCodeAt(i) - 35; return v > 57 ? v - 1 : v; };
  const indici = (s) => { const o = []; for (let i = 0; i < s.length; i++) { const v = val(s, i); o.push(v < 70 ? v : 70 + (v - 70) * 91 + val(s, ++i)); } return o; };
  const pari = (v) => { let r = 0; for (let i = 0; i < 14; i++) r |= ((v >> (2 * i)) & 1) << i; return r; };
  const LISTE = {}; let tavole = null;
  const fasceDi = new Map(), fasce = (s) => { // "8-20,13-1730" in minuti; null non noto, [] chiuso
    let f = fasceDi.get(s); if (f !== undefined) return f; const m = (x) => (x.length > 2 ? +x.slice(0, -2) * 60 + +x.slice(-2) : +x * 60);
    f = s === "?" ? null : s === "-" ? [] : s.split(",").map((q) => q.split("-").map(m)); fasceDi.set(s, f); return f;
  };
  function apri() {
    const D = window.SERVIZI_DATI; if (tavole || !D) return tavole; const G = D.g.split("|"), Q = D.w.map(indici), W = Q[0].map((v, i) => [v, v, v, v, v, Q[1][i], Q[2][i], Q[3][i]]);
    if (D.m) for (const r of D.m.split("|")) { const [i, ...x] = r.split(",").map(Number); W[i].splice(0, 4, ...x); }
    return (tavole = { D, N: D.n.split("|"), W: W.map((w) => w.map((i) => fasce(G[i]))) });
  }
  function leggi(kind) {
    if (LISTE[kind]) return LISTE[kind]; const t = apri(); if (!t || !t.D.k[kind]) return []; const { D, N, W } = t, c = D.k[kind], P = []; let m = 0, i = 0;
    while (i < c.p.length) { let v = 0, s = 0, d; do { d = val(c.p, i++); v += (d & 31) * 2 ** s; s += 5; } while (d > 31); m += v; P.push([D.x + (pari(m) + 0.5) / D.z, D.y + (pari(m >> 1) + 0.5) / D.z]); }
    const soli = (c.u || "").split("|"); let q = 0; const nomi = (s) => (s ? indici(s).map((v) => (v === 0 ? "" : v === 1 ? soli[q++] : N[v - 2])) : []), n = nomi(c.n), d = nomi(c.d), h = indici(c.h), tel = (c.t || "").split("|");
    return (LISTE[kind] = P.map(([lon, lat], j) => ({ id: kind + j, kind, lon: Math.round(lon * 1e5) / 1e5, lat: Math.round(lat * 1e5) / 1e5, n: n[j] || "", d: d[j] || "", h: h[j] ? W[h[j] - 1] : null, s: c.s ? +c.s[j] : 0, f: c.f ? D.f[val(c.f, j)] : "?", a: c.a ? +c.a[j] : 0,
      w: c.w ? +c.w[j] : 0, v: c.v && c.v[j] !== "." ? c.v[j] : "", t: tel[j] || "", turni: kind === "pharmacy" && D.turni[j] ? D.turni[j].split("|").map(fasce) : null })));
  }

  /* ---------------------------------------------------------------- orari, sempre a Budapest */
  const FMT = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Budapest", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const FESTE = new Set(["0101", "0315", "0501", "0820", "1023", "1101", "1224", "1225", "1226"]);
  function adesso(when) {
    const p = {}; for (const x of FMT.formatToParts(data(when))) p[x.type] = x.value; const g0 = Date.UTC(+p.year, p.month - 1, +p.day), G = {};
    const giorno = (n) => G[n] || (G[n] = (() => { const d = new Date(g0 + n * 864e5), k = String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0"); return { w: (d.getUTCDay() + 6) % 7, k, y: d.getUTCFullYear(), festa: FESTE.has(k) }; })());
    const m = +p.hour * 60 + +p.minute; return { m, giorno, festa: giorno(0).festa, notte: m < 420 || m >= 1320, sera: m >= 1080 };
  }
  function fasceDel(p, g) { // le fasce di quel giorno, con i turni delle farmacie nei giorni del viaggio
    if (p.turni && g.y === 2030 && g.k >= "0601" && g.k <= "0604") return p.turni[+g.k - 601]; return p.h ? p.h[g.festa ? 7 : g.w] : null;
  }
  function stato(p, t) {
    const oggi = fasceDel(p, t.giorno(0)), ieri = fasceDel(p, t.giorno(-1)); let fine = -1;
    for (const [, z] of ieri || []) if (z - 1440 > t.m) fine = Math.max(fine, z - 1440);
    for (const [a, z] of oggi || []) if (a <= t.m && t.m < z) fine = Math.max(fine, z);
    if (fine >= 0 && !(t.festa && !oggi)) { // la notte di una festa l'orario del giorno prima non basta a dire «aperto»
      for (let n = 0; n < 8 && fine >= 1440 * n; n++) { const prima = fine; for (const [a, z] of (n ? fasceDel(p, t.giorno(n)) : oggi) || []) if (a + 1440 * n <= fine && z + 1440 * n > fine) fine = z + 1440 * n; if (n && prima === fine) break; } // da oggi: la coda della notte puo' toccare l'apertura del mattino
      if (fine >= 1440 * 7) return { s: "open", tra: null, sempre: true }; const tra = fine - t.m; return { s: tra <= 30 ? "soon" : "open", tra };
    }
    const spill = !ieri && p.h && (p.h[t.giorno(-1).w] || []).some(([, z]) => z - 1440 > t.m); // ieri era festa: chi di solito chiude dopo mezzanotte resta incerto
    if (!oggi || spill) return { s: "unknown", tra: null, festa: t.festa && !!p.h };
    for (let n = 0; n < 8; n++) { const f = fasceDel(p, t.giorno(n)); if (!f) break; let a0 = Infinity; for (const [a] of f) if ((n || a > t.m) && a < a0) a0 = a; if (a0 < Infinity) return { s: "closed", tra: a0 + 1440 * n - t.m, giorni: n }; }
    return { s: "closed", tra: null };
  }

  /* ---------------------------------------------------------------- strada a piedi, tenendo conto del Danubio */
  // latitudine, longitudine del fiume a ovest e a est dell'isola Margherita (fuori dall'isola le due sono uguali)
  const FIUME = [[47.6131, 19.0993, 19.0993], [47.6045, 19.0885, 19.0885], [47.5868, 19.0722, 19.0722], [47.582, 19.0705, 19.0705], [47.574, 19.0688, 19.0688], [47.5631, 19.0672, 19.0672], [47.5575, 19.0649, 19.0649], [47.5514, 19.062, 19.062], [47.5417, 19.0564, 19.0564], [47.5395, 19.0538, 19.0562], [47.535, 19.0489, 19.0559], [47.5268, 19.0424, 19.053], [47.522, 19.0406, 19.0502], [47.5171, 19.0416, 19.0472], [47.5141, 19.0422, 19.0453], [47.5116, 19.0427, 19.0427],
    [47.5056, 19.0422, 19.0422], [47.5012, 19.0428, 19.0428], [47.499, 19.0437, 19.0437], [47.4944, 19.0464, 19.0464], [47.4909, 19.049, 19.049], [47.4889, 19.0514, 19.0514], [47.4858, 19.055, 19.055], [47.4788, 19.0636, 19.0636], [47.4749, 19.0664, 19.0664], [47.4688, 19.0674, 19.0674], [47.4619, 19.0639, 19.0639], [47.4574, 19.0599, 19.0599], [47.4492, 19.0537, 19.0537], [47.442, 19.0517, 19.0517], [47.4298, 19.0478, 19.0478], [47.4179, 19.0452, 19.0452], [47.4023, 19.0382, 19.0382], [47.3929, 19.028, 19.028], [47.387, 18.9947, 18.9947]];
  const PONTI = [[19.0631, 47.5643, 19.0778, 47.5602], [19.0465, 47.5392, 19.0586, 47.5365, 19.053, 47.5378], [19.0385, 47.5148, 19.048, 47.5134, 19.0445, 47.5145], [19.0408, 47.4985, 19.0466, 47.4995], [19.0469, 47.4901, 19.0529, 47.4921], [19.0531, 47.4849, 19.0567, 47.4866], [19.0608, 47.4776, 19.0669, 47.4807], [19.0641, 47.4688, 19.0707, 47.4688]];
  const metri = (ax, ay, bx, by) => Math.hypot((ax - bx) * 75350, (ay - by) * 111190);
  function sponda(x, y) { // 0 Buda, 1 isola, 2 Pest
    let i = 1; while (i < FIUME.length - 1 && FIUME[i][0] > y) i++; const [a, b] = [FIUME[i - 1], FIUME[i]], q = Math.min(1, Math.max(0, (a[0] - y) / (a[0] - b[0]))), o = a[1] + (b[1] - a[1]) * q, e = a[2] + (b[2] - a[2]) * q; return x < o ? 0 : x > e ? 2 : 1;
  }
  function strada(a, b, sa) {
    const sb = sponda(b.lon, b.lat), dritto = metri(a.lon, a.lat, b.lon, b.lat); if (sa === sb) return dritto * 1.28; let m = Infinity; const lato = (p, s) => (s === 0 ? [p[0], p[1]] : s === 2 ? [p[2], p[3]] : [p[4], p[5]]);
    for (const p of PONTI) { if ((sa === 1 || sb === 1) && p.length < 6) continue; const u = lato(p, sa), v = lato(p, sb); m = Math.min(m, metri(a.lon, a.lat, u[0], u[1]) * 1.22 + metri(u[0], u[1], v[0], v[1]) + metri(v[0], v[1], b.lon, b.lat) * 1.22); } return Math.max(m, dritto * 1.1);
  }
  const PASSO = 76; // metri al minuto, d'inverno e con i semafori

  /* ---------------------------------------------------------------- classifica */
  // minuti di penalita' per chi non ha un orario noto: di giorno, di notte, nei festivi. Dopo le 18 la via di mezzo tra i primi due
  const IGNOTO = { wc: [6, 14, 8], cash: [1, 3, 2], exchange: [9, 45, 40], pharmacy: [12, 60, 45], drug: [9, 60, 45], medical: [9, 45, 40], tickets: [5, 9, 9], shop: [9, 40, 30], tobacco: [9, 40, 30], luggage: [8, 25, 15], aed: [1, 6, 6], info: [9, 45, 40], warm: [9, 40, 25] };
  function pena(p, t) {
    if (p.kind === "wc") return (p.a ? 2.5 : 0) + (p.s > 1 ? 1 : 0) + (p.f !== "0" && p.f !== "?" ? 0.5 : 0); if (p.kind === "cash") return p.s === 2 ? 10 : p.s === 1 ? 5 : p.s === 3 ? 3 : 0;
    if (p.kind === "medical") return p.s === 0 ? (p.v === "T" ? 30 : 0) : 1000 + 400 * (p.s - 2) + (p.v === "C" ? 5 : 0); if (p.kind === "tickets") return p.s === 2 ? 9 : p.s === 1 ? 1 : 0; if (p.kind === "shop") return p.s === 3 ? 6 : p.s === 2 ? 2 : 0;
    if (p.kind === "aed") return p.v === "I" && t.notte ? 6 : 0; if (p.kind === "police") return p.t ? 0 : 2; return 0;
  }
  // Fascia 0: ci arrivi e lo trovi aperto, o non si sa. 1: chiude prima che arrivi. 2: chiuso; e, oltre un'ora a piedi, chi ha un orario ignoto o chiude comunque prima:
  // in capo alla citta' non e' un'alternativa a chi apre domattina qui accanto. Il pronto soccorso resta primo a qualsiasi distanza
  function pesa(x, t) {
    const c = x.st, i = IGNOTO[x.p.kind], ignoto = c.s === "unknown", chiuso = c.s === "closed"; x.lungi = x.min > 60 && !(x.p.kind === "medical" && x.p.s === 0); x.via = x.lungi ? 60 + (x.min - 60) / 5 : x.min; // con un mezzo, oltre l'ora si va cinque volte piu' svelti
    x.presto = !chiuso && !ignoto && c.tra != null && c.tra < x.min + 2; const perso = x.lungi && (ignoto || (x.presto && c.tra < x.via + 2)); x.fascia = chiuso || perso ? 2 : x.presto ? 1 : 0;
    x.costo = (perso ? x.via + (ignoto ? 240 + 3 * (x.min - 60) : 1440) : x.min) + x.pena + (chiuso ? Math.min(c.tra == null ? 2880 : c.tra, 2880) : 0) + (ignoto && i ? (t.festa ? i[2] : t.notte ? i[1] : t.sera ? (i[0] + i[1]) / 2 : i[0]) : 0); return x;
  }
  const ordina = (L) => { // se entro un'ora a piedi non c'e' niente di aperto o di incerto, chi e' aperto lontano si confronta con chi apre fra poco qui accanto: vince chi serve prima
    const solo = !L.some((x) => x.fascia < 2 && !x.lungi), f = (x) => (solo ? 2 : x.fascia), c = (x) => (solo && x.fascia < 2 ? x.via + x.pena : x.costo); L.sort((a, b) => f(a) - f(b) || c(a) - c(b)); const R = []; for (const x of L) { if (!R.some((y) => x.p.n === y.p.n && x.p.s === y.p.s && metri(x.p.lon, x.p.lat, y.p.lon, y.p.lat) < (x.p.d && x.p.d === y.p.d && x.st.s === y.st.s && x.st.tra === y.st.tra ? 75 : 22))) R.push(x); if (R.length > 24) break; } return R; };
  function candidati(kind, o) {
    const t = adesso(o.when), qui = { lon: +o.lon, lat: +o.lat }, sa = sponda(qui.lon, qui.lat), so = o.sub && SOTTO[o.sub]; let L = leggi(kind); if (kind === "medical" && so) L = L.filter((p) => so.s.includes(p.s));
    return ordina(L.map((p) => misura(p, qui, sa, t, so)));
  }
  function misura(p, qui, sa, t, so) { const m = strada(qui, p, sa), pe = pena(p, t); return pesa({ p, m, min: m / PASSO, st: stato(p, t), pena: so && pe >= 1000 ? pe % 200 : pe }, t); }
  const unita = (k, p) => (k === "medical" ? SOTTO[DI[p.s]].one : NOMI[k] && NOMI[k][p.s] ? NOMI[k][p.s] : PER[k].one);
  const fiorini = (f) => { const [h, e] = f.split("/"); return h + " HUF" + (e ? " / " + e + " EUR" : ""); };
  function fuori(x, when, lang) {
    const p = x.p, c = x.st, L = (o) => (o ? o[lang] || o.en : null), no = []; const v = p.v && AVVISI[p.kind] && AVVISI[p.kind][p.v];
    if (v && !(p.v === "N" && !(c.s === "open" || c.s === "soon") ) && !(p.v === "N" && !diTurno(p, when))) no.push(L(v)); const s = DI_SOTTO[p.kind] && DI_SOTTO[p.kind][p.s]; if (s) no.push(L(s));
    return { id: p.id, kind: p.kind, sub: p.kind === "medical" ? DI[p.s] : null, name: p.n || p.d || L(unita(p.kind, p)), where: p.n ? p.d : "", what: L(unita(p.kind, p)), lon: p.lon, lat: p.lat, dist: Math.round(x.m), min: Math.max(1, Math.round(x.min)), state: c.s, until: c.tra == null ? null : new Date(Math.floor(+when / 6e4) * 6e4 + c.tra * 6e4),
      always: !!c.sempre, holiday: !!c.festa, early: !!x.presto, fee: p.f === "?" ? null : p.f === "0" ? "free" : p.f === "1" ? "paid" : fiorini(p.f), access: p.a ? "customers" : p.kind === "wc" || p.kind === "aed" ? "public" : null, wheelchair: [null, "yes", "limited", "no"][p.w], note: no.join(". ") || null, tel: p.t ? "+36" + p.t : null };
  }
  function diTurno(p, when) { const t = adesso(when), g = t.giorno(0); if (!p.turni || !(g.y === 2030 && g.k >= "0601" && g.k <= "0604")) return false; const n = p.h ? p.h[g.festa ? 7 : g.w] : null; return !n || !n.some(([a, z]) => a <= t.m && t.m < z); }
  /** I posti migliori per chi ha fretta. o: { lon, lat, when: Date, n, sub: "er"|"doc"|"den", lang } */
  function find(kind, o) { if (!PER[kind] || !o || !num(o.lon) || !num(o.lat)) return []; const w = data(o.when); return candidati(kind, { ...o, when: w }).slice(0, o.n || 5).map((x) => fuori(x, w, o.lang ? quale(o.lang) : lingua)); }
  /** Tutti i punti di una categoria per la mappa, con lo stato a quell'ora. I posteggi dei taxi non hanno orario: spillo sempre pieno. */
  function geo(kind, when) {
    const t = adesso(when); return { type: "FeatureCollection", features: leggi(kind).map((p) => { const c = stato(p, t), s = kind === "medical" ? DI[p.s] : kind; return { type: "Feature", id: +p.id.slice(kind.length), geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { id: p.id, kind, state: c.s, icon: "sz-" + s + "-" + (kind === "taxi" ? "open" : c.s), su: kind === "taxi" || c.s === "open" || c.s === "soon" ? 1 : 0, ig: kind !== "taxi" && c.s === "unknown" ? 1 : 0, rank: (s === "er" ? 100 : 0) + (c.s === "open" ? 30 : c.s === "soon" ? 25 : c.s === "unknown" ? 15 : 0) - Math.round(pena(p, t) % 200), name: p.n || p.d || dir(unita(kind, p)) } }; }) };
  }

  /* ---------------------------------------------------------------- mappa: spilli e gruppi disegnati qui, senza caratteri scaricati */
  const STRATI = new WeakMap(); // un solo strato per mappa: due insieme si riaccenderebbero a vicenda i filtri
  function layer(map) {
    if (STRATI.has(map)) return STRATI.get(map); const SRC = "servizi", GR = "servizi-gruppi", PU = "servizi-punti", R = 3, ascolta = new Set(); let ora = null, quando = null, giu = null, via = false;
    const tela = (w, h) => { const c = document.createElement("canvas"); c.width = w * R; c.height = h * R; const g = c.getContext("2d", { willReadFrequently: true }); g.scale(R, R); return g; };
    const metti = (id, g) => { if (!map.hasImage(id)) map.addImage(id, g.getImageData(0, 0, g.canvas.width, g.canvas.height), { pixelRatio: R }); };
    function spillo(id) { // sz-<categoria o sotto-tipo>-<stato>
      const [, k, st] = id.split("-"), K = PER[k] || PER.medical, I = SOTTO[k] || K; if (!K) return; const grande = k === "er", l = st === "closed" ? 24 : grande ? 36 : 31, m = 4, g = tela(l + 2 * m, l + 2 * m), chiaro = st === "unknown", grigio = st === "closed", col = grigio ? "#7b8783" : K.color, ink = K.ink || "#fff";
      g.save(); g.shadowColor = "rgb(8 16 14 / .45)"; g.shadowBlur = 3 * R; g.shadowOffsetY = 1.2 * R; g.beginPath(); g.roundRect(m, m, l, l, l * 0.3); g.fillStyle = "#fff"; g.fill(); g.restore();
      g.beginPath(); g.roundRect(m + 2, m + 2, l - 4, l - 4, l * 0.24); g.fillStyle = chiaro ? "#fff" : col; g.fill(); if (chiaro) { g.lineWidth = 2; g.strokeStyle = K.ink || col; g.beginPath(); g.roundRect(m + 3, m + 3, l - 6, l - 6, l * 0.2); g.stroke(); }
      const s = (l - 11) / 24; g.save(); g.translate(m + 5.5, m + 5.5); g.scale(s, s); const p = new Path2D(I.icon); g.strokeStyle = g.fillStyle = chiaro ? K.ink || col : ink; g.lineWidth = I.pieno ? 0.6 : 2.4; g.lineCap = g.lineJoin = "round"; if (I.pieno) g.fill(p); g.stroke(p); g.restore();
      if (st === "soon") { g.beginPath(); g.arc(m + l - 3, m + 3, 5, 0, 7); g.fillStyle = "#fff"; g.fill(); g.beginPath(); g.arc(m + l - 3, m + 3, 3.6, 0, 7); g.fillStyle = "#e08a00"; g.fill(); } metti(id, g);
    }
    function gruppo(id) { // szg-<categoria>-<quanti aperti>-<quanti da verificare>: pieno se qualcuno e' aperto, solo bordo se non si sa, grigio se e' tutto chiuso
      const [, k, su, ig] = id.split("-"), K = PER[k], vuoto = +su === 0 && +ig > 0, n = vuoto ? ig : su, l = +n > 99 ? 46 : +n > 9 ? 40 : 34, m = 4, g = tela(l + 2 * m, l + 2 * m), c = m + l / 2, spento = +n === 0; g.save(); g.shadowColor = "rgb(8 16 14 / .45)"; g.shadowBlur = 3 * R; g.shadowOffsetY = 1.2 * R; g.beginPath(); g.arc(c, c, l / 2, 0, 7); g.fillStyle = "#fff"; g.fill(); g.restore();
      g.beginPath(); g.arc(c, c, l / 2 - 2, 0, 7); g.fillStyle = spento ? "#7b8783" : vuoto ? "#fff" : K.color; g.fill(); if (vuoto) { g.lineWidth = 2; g.strokeStyle = K.ink || K.color; g.beginPath(); g.arc(c, c, l / 2 - 3, 0, 7); g.stroke(); } g.fillStyle = spento ? "#fff" : vuoto ? K.ink || K.color : K.ink || "#fff"; g.font = "700 " + (+n > 99 ? 15 : 15.5) + "px Archivo, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic"; const q = g.measureText(n); g.fillText(spento ? "\u2013" : n, c, c + (q.actualBoundingBoxAscent - q.actualBoundingBoxDescent) / 2); metti(id, g);
    }
    const manca = (e) => { try { if (/^sz-/.test(e.id)) spillo(e.id); else if (/^szg-/.test(e.id)) gruppo(e.id); } catch (x) { /* senza tela l'icona resta vuota */ } };
    function monta() {
      if (via || !ora || map.getSource(SRC)) return;
      map.addSource(SRC, { type: "geojson", data: geo(ora, quando), cluster: true, clusterRadius: 40, clusterMaxZoom: 14, clusterProperties: { su: ["+", ["get", "su"]], ig: ["+", ["get", "ig"]] } });
      map.addLayer({ id: GR, type: "symbol", source: SRC, filter: ["has", "point_count"], layout: { "icon-image": ["case", [">", ["get", "su"], 0], ["concat", "szg-" + ora + "-", ["to-string", ["get", "su"]], "-0"], ["concat", "szg-" + ora + "-0-", ["to-string", ["get", "ig"]]]], "icon-allow-overlap": true, "icon-ignore-placement": true } });
      map.addLayer({ id: PU, type: "symbol", source: SRC, filter: ["!", ["has", "point_count"]], layout: { "icon-image": ["get", "icon"], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "rank"], "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.82, 15, 1, 18, 1.15] }, paint: { "icon-opacity": ["case", ["==", ["get", "state"], "closed"], 0.8, 1] } });
    }
    const smonta = () => { try { for (const l of [PU, GR]) if (map.getLayer(l)) map.removeLayer(l); if (map.getSource(SRC)) map.removeSource(SRC); } catch (e) { /* lo stile e' gia' cambiato */ } };
    const pronto = () => { try { if (ora && !map.getSource(SRC)) monta(); } catch (e) { map.once("idle", pronto); } }; // dopo un cambio di stile i livelli vanno rimessi
    function sotto(q) { // il dito copre 26 px: si prende il punto piu' vicino, non solo quello esatto
      if (!ora || !map.getLayer(PU)) return null; const r = 26, L = map.queryRenderedFeatures([[q.x - r, q.y - r], [q.x + r, q.y + r]], { layers: [PU, GR] }); let v = null, m = Infinity;
      for (const f of L) { const p = map.project(f.geometry.coordinates), d = Math.hypot(p.x - q.x, p.y - q.y); if (d < m) { m = d; v = f; } } return v;
    }
    const tocco = (e) => {
      const f = sotto(e.point); if (!f) return; if (e.preventDefault) e.preventDefault();
      if (f.properties.cluster) { const c = f.geometry.coordinates.slice(); Promise.resolve(map.getSource(SRC).getClusterExpansionZoom(f.properties.cluster_id)).then((z) => map.easeTo({ center: c, zoom: Math.min(z + 0.3, 17.5), duration: 350 })).catch(() => 0); return; }
      const p = leggi(ora).find((q) => q.id === f.properties.id); if (!p) return; const w = quando || new Date(), x = { p, m: 0, min: 0, st: stato(p, adesso(w)), fascia: 0 }, o = fuori(x, w, lingua); o.dist = o.min = null; for (const fn of ascolta) fn(o);
    };
    function inquadra({ from, places, pad }) { // sempre il primo, gli altri solo se non allontanano troppo
      const P = [from, places[0], ...places.slice(1, 4).filter((p) => p.dist <= Math.max(400, places[0].dist * 1.6))].filter(Boolean), X = P.map((p) => p.lon), Y = P.map((p) => p.lat), c = map.getContainer(), q = { top: 40, right: 40, bottom: 40, left: 40, ...pad }; if (q.left + q.right > c.clientWidth - 60 || q.top + q.bottom > c.clientHeight - 60) return;
      try { map.fitBounds([[Math.min(...X), Math.min(...Y)], [Math.max(...X), Math.max(...Y)]], { padding: q, maxZoom: 16.6, linear: true, bearing: map.getBearing(), pitch: Math.min(map.getPitch(), 40), duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450 }); } catch (e) { /* mappa troppo piccola: resta com'e' */ }
    }
    map.on("styleimagemissing", manca); map.on("styledata", pronto); map.on("click", tocco);
    const strato = {
      /** Accende una categoria, o la spegne con null. vista: { from, places, pad } come la da' il foglio, per inquadrare chi legge e i posti piu' vicini. */
      show(kind, when, vista) { const k = kind && PER[kind] ? kind : null; quando = when || new Date(); if (k === ora && k && map.getSource(SRC)) map.getSource(SRC).setData(geo(k, quando)); else { smonta(); ora = k; if (k) pronto(); } if (k && vista && vista.places && vista.places.length) inquadra(vista); },
      at(q) { return !!sotto(q); },
      on(fn) { ascolta.add(fn); return () => ascolta.delete(fn); },
      remove() { via = true; STRATI.delete(map); smonta(); ora = null; ascolta.clear(); map.off("styleimagemissing", manca); map.off("styledata", pronto); map.off("click", tocco); },
    };
    STRATI.set(map, strato); return strato;
  }

  /* ---------------------------------------------------------------- foglio */
  const FERRI = { ring: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M5.700 5.700l3.800 3.800M14.500 14.500l3.800 3.800M18.300 5.700l-3.800 3.800M9.500 14.500l-3.800 3.800", phone: "M6 3.800h3.200l1.500 4.700-2.300 1.600a11.500 11.500 0 0 0 5.500 5.500l1.600-2.300 4.700 1.500V18a2.200 2.200 0 0 1-2.200 2.200C10.600 20.200 3.800 13.400 3.800 6A2.200 2.200 0 0 1 6 3.800z", x: "M6 6l12 12M18 6 6 18", back: "M14.500 5 7.500 12l7 7",
    go: "M5 12h13.500M12.500 5.500 19 12l-6.500 6.500", me: "M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3", chair: "M9.500 4a1.500 1.500 0 1 0 0 .1M9.500 7.500V14h6l2.500 5.500M9.500 10.500h5M7.500 11.500a5 5 0 1 0 6.500 6.500", grow: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" };
  function h(tag, props, ...kids) {
    const e = document.createElement(tag); for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "class") e.className = v; else if (k === "color") e.style.setProperty("--c", v); else if (k === "ink") e.style.setProperty("--i", v); else e.setAttribute(k, v === true ? "" : v); }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false && c !== "") e.append(c); return e;
  }
  function segno(d, pieno, cls) { const n = "http://www.w3.org/2000/svg", s = document.createElementNS(n, "svg"), p = document.createElementNS(n, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "sz-i" + (pieno ? " full" : "") + (cls ? " " + cls : "")); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s; }
  const conT = (o, x) => { const s = dir(o).replace(/\{(\w)\}/g, (_, k) => x[k]); return lingua === "it" ? s.replace(/alle (?=1:)/, "all'") : s; };
  const ORE = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), hhmm = (d) => ORE.format(d).replace(/^0(\d:)/, "$1"), alle = (p) => { const t = hhmm(p.until); return t === "0:00" && p.state !== "closed" ? "24:00" : t; }; // chi chiude a mezzanotte chiude alle 24
  const quanto = (p, stretto) => { const zh = lingua === "zh"; if (p.min < 60) return [String(p.min), zh ? (stretto ? "分" : "分鐘") : "min"]; const k = p.dist / 1000; return [(k < 9.95 ? k.toFixed(1).replace(".", lingua === "it" ? "," : ".") : String(Math.round(k))), zh && !stretto ? "公里" : "km"]; }; // oltre un'ora a piedi conta la distanza
  const lontano = (d) => (d < 950 ? Math.max(10, Math.round(d / 10) * 10) + (lingua === "zh" ? " 公尺" : " m") : (d / 1000).toFixed(1).replace(".", lingua === "it" ? "," : ".") + (lingua === "zh" ? " 公里" : " km"));
  const unito = (s) => s.replace(" ", "\u00a0"); // dentro una frase il numero e la sua unita' restano sulla stessa riga
  const verso = (a, b) => PUNTI[lingua][Math.round((Math.atan2((b.lon - a.lon) * 0.6757, b.lat - a.lat) * 4) / Math.PI + 8) % 8];
  function dice(p, when) { // la riga dello stato: testo e colore
    const t = p.until && alle(p); if (p.state === "unknown") return [dir(p.holiday ? T.holiday : T.unknown), "u"]; if (p.always || p.until - when >= 864e5 && p.state === "open") return [dir(T.h24), "o"]; if (p.early) return [conT(T.early, { t }), "s"]; if (p.state === "soon") return [conT(T.soon, { t }), "s"]; if (p.state === "open") return [conT(T.until, { t }), "o"];
    if (!t) return [dir(T.closed), "c"]; const a = adesso(when).giorno(0).w, b = adesso(p.until).giorno(0).w, n = Math.round((p.until - when) / 864e5); return [n < 1 && a === b ? conT(T.opens, { t }) : (a + 1) % 7 === b && n < 2 ? conT(T.tomorrow, { t }) : conT(T.opensDay, { t, g: GIORNI[lingua][b] }), "c"];
  }
  function breve(p, when) { // l'ultima riga di una casella
    const t = p.until && alle(p); if (p.kind === "taxi") return [dir(T.tRank), "n"]; if (p.kind === "aed") return [dir(T.tFirst), "n"]; if (p.sub === "er" && p.always) return [dir(T.tEr), "o"]; if (p.state === "unknown") return p.kind === "cash" && p.name.length < 15 ? [p.name, "n"] : [dir(T.tUnknown), "u"];
    if (p.always || p.until - when >= 864e5 && p.state === "open") return [dir(T.tH24), "o"]; if (p.state === "soon" || p.early) return [conT(T.tSoon, { t }), "s"]; if (p.state === "open") return [conT(T.tUntil, { t }), "o"]; return [t && p.until - when < 864e5 ? conT(T.tOpens, { t }) : dir(T.tClosed), "c"];
  }
  const corto = (p) => { if (p.name.length < 35) return p.name; const n = p.name.split(/[,(]/)[0].trim(); return n.length < 35 ? n : p.what; };

  const DEAK = { lon: 19.05455, lat: 47.49755 };
  function panel(host, ctx) {
    if (ctx.lang) lingua = quale(ctx.lang); let disegnato = 0, vista = null, cat = null, sub = "er", giro = 0, mano = 0, basso = false, frase = 0, orologio = 0, scelto = null, visto = "", chiuso = true;
    // pos: da dove si misura (lontano da Budapest e' Deák Ferenc tér). posto: le coordinate vere del telefono. da: look, late, gps, away, map, city. primo: l'ultima risposta al pulsante. guasto: perche' non c'e' («no» rifiutata, «muto» non trovata)
    let pos = null, posto = null, da = "", datato = 0, primo = null, guasto = "", cerco = 0;
    const quando = () => data(ctx.when ? ctx.when() : null), testa = h("header", { class: "sz-head" }), corpo = h("div", { class: "sz-body", tabindex: "-1" }), piede = h("footer", { class: "sz-foot" }), presa = h("button", { class: "sz-grab", type: "button", onclick: () => piega(!basso) }, h("i"));
    const foglio = h("section", { class: "sz", role: "dialog", "aria-modal": "false", hidden: true }, presa, testa, corpo, piede); (host || document.body).append(foglio);

    /* tirare il foglio con il dito: giu' si abbassa, ancora giu' si chiude, su si riapre. Un tocco sulla testata fa lo stesso della maniglia */
    let y0 = null; const su = (e) => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; foglio.style.transform = ""; foglio.classList.remove("pull"); if (Math.abs(d) < 34) { if (e.currentTarget === testa && Math.abs(d) < 8 && vista === "kind") piega(!basso); return; } presa.dataset.tratto = "1"; if (d > 0) { if (vista === "home" || basso) api.close(); else piega(true); } else piega(false); };
    for (const z of [presa, testa]) { z.addEventListener("pointerdown", (e) => { if (e.button || (z === testa && e.target.closest("button, a"))) return; y0 = e.clientY; delete presa.dataset.tratto; try { z.setPointerCapture(e.pointerId); } catch (x) { /* dito gia' alzato */ } }); z.addEventListener("pointermove", (e) => { if (y0 == null) return; const d = e.clientY - y0; foglio.classList.add("pull"); foglio.style.transform = d > 0 ? "translateY(" + d + "px)" : ""; }); z.addEventListener("pointerup", su); z.addEventListener("pointercancel", su); }
    presa.addEventListener("click", (e) => { if (presa.dataset.tratto) { delete presa.dataset.tratto; e.stopImmediatePropagation(); } }, true);
    const esc = (e) => { if (e.key !== "Escape" || chiuso) return; e.stopPropagation(); const c = foglio.querySelector(".sz-big"); if (c) c.remove(); else if (vista === "home") api.close(); else mostra("home"); };
    function piega(si) { if (vista !== "kind") si = false; basso = si; foglio.classList.toggle("low", si); presa.setAttribute("aria-label", dir(si ? T.unfold : T.fold)); presa.setAttribute("aria-expanded", String(!si)); corpo.inert = si; }

    /* posizione */
    const gps = () => new Promise((ok) => { const no = (c) => { guasto = c === 1 ? "no" : "muto"; ok(null); }; try { navigator.geolocation.getCurrentPosition((p) => { guasto = ""; ok({ lon: p.coords.longitude, lat: p.coords.latitude, acc: p.coords.accuracy, t: Date.now() }); }, (e) => no(e.code), { enableHighAccuracy: true, timeout: 9000, maximumAge: 15000 }); } catch (e) { no(0); } });
    const entro = (p, ms, v) => Promise.race([p, new Promise((ok) => setTimeout(ok, ms, v))]);
    let dito = 0; foglio.addEventListener("pointerdown", () => { dito = Date.now(); }, true); for (const x of ["pointerup", "pointercancel"]) foglio.addEventListener(x, () => setTimeout(() => { dito = 0; }, 80), true);
    const fisso = (fn) => { const y = corpo.scrollTop; fn(); if (corpo.scrollTop !== y) corpo.scrollTop = y; }; // su iPhone, quando il contenuto cambia, l'elenco tornerebbe in cima
    const fermo = async () => { while (dito && Date.now() - dito < 3000) await new Promise((ok) => setTimeout(ok, 90)); }; // mai ridisegnare sotto il dito
    const rozza = () => (da === "gps" && pos.acc > 500 ? "~" : ""), vera = (w) => !!w && num(w.lon) && num(w.lat) && num(w.acc) && +w.acc >= 0, stantia = () => Date.now() - datato > 12e4;
    async function dove(forza) {
      if (cerco && !forza) return; const g = ++giro, vecchio = () => g !== giro || chiuso; if (forza) { guasto = ""; cerco = g; disegna(); } // mentre cerca restano i numeri di prima
      if (forza || (primo && Date.now() - primo.t > 15000)) { // il telefono puo' non rispondere mai, o farlo tardi perche' la domanda sul permesso era ancora aperta
        let tardi = false; const p = await entro(gps().then((q) => { if (q) primo = q; if (tardi && !chiuso) { if (q) dove(false); else fermo().then(disegna); } return q; }), 11000, null);
        tardi = true; if (!p && !guasto) guasto = "muto"; if (!p && primo && Date.now() - primo.t > 6e5) primo = null;
      }
      if (cerco === g) cerco = 0; if (vecchio()) return;
      const chiesto = Promise.resolve().then(() => (ctx.where ? ctx.where() : null)).catch(() => null); let w = await entro(chiesto, 1500, "tardi");
      if (w === "tardi") { if (vecchio()) return; if (primo) w = null; else { if (!pos) { pos = { ...DEAK, acc: null }; da = "late"; datato = Date.now(); disegna(); } w = await entro(chiesto, 12000, null); } }
      await fermo(); if (vecchio()) return; if (primo && !vera(w)) w = primo; const vero = vera(w), buono = vero || (!!w && num(w.lon) && num(w.lat));
      const n = buono ? { lon: +w.lon, lat: +w.lat, acc: vero ? +w.acc : null } : null, lungi = buono && metri(n.lon, n.lat, DEAK.lon, DEAK.lat) > 35000, qui = buono && !lungi ? n : { ...DEAK, acc: null }, prima = da + (pos ? rozza() : ""); // da Tokyo o da Roma i minuti a piedi non dicono niente
      const mosso = !pos || metri(pos.lon, pos.lat, qui.lon, qui.lat) > 25; posto = vero ? n : null; pos = qui; datato = Date.now(); da = lungi ? (vero ? "away" : "city") : vero ? "gps" : buono ? "map" : "city"; if (forza || prima !== da + rozza() || (mosso && vista !== "home")) disegna(); else if (mosso) numeri(); else ripassa();
    }
    const aeroporto = () => !!pos && metri(pos.lon, pos.lat, 19.2614, 47.4337) < 1500;
    const fuoriZona = () => !!apri() && ["shop", "cash", "tobacco"].every((k) => leggi(k).every((p) => metri(pos.lon, pos.lat, p.lon, p.lat) > 2500)); // in citta' uno di questi sta sempre entro due chilometri e mezzo
    /* i minuti veri, se l'app sa calcolarli: quelli gia' chiesti da questo punto si tengono, e finche' si sta fermi non si richiedono */
    let passi = null; const tappa = () => (passi && metri(passi.lon, passi.lat, pos.lon, pos.lat) <= 25 ? passi : (passi = { lon: pos.lon, lat: pos.lat, s: new Map() }));
    function applica(L, w) { if (!ctx.walk || !L.length || !pos) return false; const q = tappa(), t = adesso(w); let k = 0; for (const x of L) { const s = q.s.get(x.p.id); if (s == null) continue; x.min = s / 60; x.m = Math.max(metri(q.lon, q.lat, x.p.lon, x.p.lat), x.min * PASSO); pesa(x, t); k++; } return k > 0; }
    const presi = (kind, w, n, s) => { const L = candidati(kind, { lon: pos.lon, lat: pos.lat, when: w, sub: s }).slice(0, n); return applica(L, w) ? ordina(L) : L; };
    async function aPiedi(L, w) { // vero se sono arrivati minuti nuovi
      if (!ctx.walk || !L.length || !pos) return false; const q = tappa(), manca = L.filter((x) => !q.s.has(x.p.id)), p = (x) => Object.assign([x.lon, x.lat], { lon: x.lon, lat: x.lat }), va = (v) => num(v) && v >= 0 && v < 36000; if (!manca.length) return false; let s; try { s = await ctx.walk(p(q), manca.map((x) => p(x.p))); } catch (e) { return false; }
      if (!Array.isArray(s) || !s.some(va)) return false; manca.forEach((x, i) => q.s.set(x.p.id, va(s[i]) ? +s[i] : null)); return q === passi && applica(L, w);
    }

    /* pezzi */
    const tondo = (d, t, fn) => h("button", { class: "round sz-round", type: "button", "aria-label": t, onclick: fn }, segno(d)), casella = (k, pieno) => h("span", { class: "sz-ic", color: k.color, ink: k.ink || "#fff" }, segno(pieno ? pieno.icon : k.icon, (pieno || k).pieno));
    const chiama = (tel, cls, ...x) => h("a", { class: cls, href: "tel:" + tel }, ...x);
    function avvisoPosto() {
      const base = pos ? h("small", {}, dir(da === "map" ? T.fromMap : T.fromCity)) : null;
      if (cerco || da === "look" || da === "late" || !pos) return h("p", { class: "sz-pos" }, h("i", { class: "sz-spin" }), h("span", {}, dir(T.look), base)); if (da === "away") return h("p", { class: "sz-pos" }, segno(FERRI.me), h("span", {}, dir(T.away))); if (da === "gps") return rozza() ? h("div", { class: "sz-pos ask" }, h("p", {}, conT(T.rough, { d: unito(lontano(pos.acc)) }))) : null;
      return h("div", { class: "sz-pos ask" }, h("p", {}, dir(guasto === "no" ? T.denied : guasto ? T.mute : T.ask), base), h("button", { class: "btn sm", type: "button", onclick: () => dove(true) }, segno(FERRI.me), dir(guasto ? T.retry : T.use)));
    }
    /* --- prima vista: le sedici caselle --- */
    let caselle = {};
    function casa() {
      testa.replaceChildren(h("h2", { class: "sz-t" }, dir(T.title)), tondo(FERRI.x, dir(T.close), () => api.close()));
      const scatola = (x) => h("div", { class: "sz-box" }, x), banda = h("div", { class: "sz-112" }, chiama("112", "sz-call", segno(FERRI.phone), h("b", {}, "112"), h("span", {}, h("strong", {}, dir(T.sos)), h("small", {}, dir(T.call)))), h("button", { class: "sz-num", type: "button", onclick: () => mostra("sos") }, dir(T.all), segno(FERRI.go)));
      caselle = {}; const lontani = !apri() ? h("p", { class: "sz-none" }, dir(T.offline)) : pos && fuoriZona() ? h("p", { class: "sz-none" }, dir(T.out)) : null, griglia = h("div", { class: "sz-grid" }, KINDS.map((k) => { const a = h("b"), u = h("small"), d = h("span", { class: "sz-d" }), s = h("span", { class: "sz-s" }), n = dir(k.name), q = k.id === "wc" || k.id === "aed" ? h("span", { class: "sz-p" }) : null, b = h("button", { class: "sz-tile" + (q ? " wide" : ""), type: "button", "data-k": k.id, onclick: () => mostra("kind", k.id) }, casella(k), q, h("span", { class: "sz-m" }, a, u), d, h("span", { class: "sz-n" + (lingua !== "zh" && n.length > 12 && !q ? " long" : "") }, n), s); caselle[k.id] = { a, u, d, s, b, k, q }; return b; }));
      corpo.replaceChildren(...[scatola(banda), avvisoPosto(), lontani, scatola(griglia), h("p", { class: "sz-cr" }, dir(T.credit))].filter(Boolean)); piede.replaceChildren(); piede.hidden = true; numeri();
    }
    async function numeri() {
      if (!pos) { for (const c of Object.values(caselle)) c.b.classList.add("wait"); return; } const w = quando(), tutti = {}, g = ++mano, scrivi = () => { for (const k of KINDS) { const c = caselle[k.id], x = tutti[k.id][0]; if (!c) continue; if (!x) { c.b.classList.remove("wait"); continue; } const p = fuori(x, w, lingua), [n, u] = quanto(p, true), [t, st] = breve(p, w), l = p.min < 60 ? lontano(p.dist) : dir(T.ride); c.b.classList.remove("wait"); c.a.textContent = n; c.u.textContent = u; c.d.textContent = l; c.s.textContent = t; c.s.dataset.s = st; c.s.classList.toggle("long", t.length > (/\d/.test(t) ? 15 : 14) && !c.q); if (c.q) c.q.textContent = corto(p); c.b.setAttribute("aria-label", [dir(k.name), n + " " + u, l, c.q ? p.name : "", k.id === "taxi" ? "" : dice(p, w)[0]].filter(Boolean).join(", ")); } };
      for (const k of KINDS) tutti[k.id] = presi(k.id, w, 3, k.id === "medical" ? "er" : null); scrivi();
      if (ctx.walk) { const L = KINDS.flatMap((k) => tutti[k.id]); if (await aPiedi(L, w) && g === mano && !chiuso) { for (const k of KINDS) tutti[k.id] = ordina(tutti[k.id]); scrivi(); } }
    }
    /* --- una categoria: cinque posti e il pulsante --- */
    function riga(p, i, w) {
      const [n, u] = quanto(p), [st, c] = dice(p, w), prezzo = p.fee === "free" ? dir(T.free) : p.fee === "paid" ? dir(T.paid) : p.fee, taxi = p.kind === "taxi", b = [p.where, pos ? lontano(p.dist) + (lingua === "zh" ? "，" : " ") + (lingua === "it" ? "a " : "") + verso(pos, p) : null].filter(Boolean).join(", "), pezzi = [prezzo, p.access === "customers" ? dir(T.cust) : null].filter(Boolean);
      return h("li", { class: "sz-row" + (i ? "" : " first") + (p.state === "closed" ? " shut" : "") }, h("button", { class: "sz-pick", type: "button", "aria-label": [p.name, n + " " + u, taxi ? "" : st, dir(T.go)].filter(Boolean).join(", "), onclick: () => parti(p) }, h("span", { class: "sz-min" }, h("b", {}, n), h("small", {}, u)), h("span", { class: "sz-tx" }, h("strong", {}, p.name), h("span", { class: "sz-w" }, b), h("span", { class: "sz-x" }, taxi || p.kind === "water" && p.state === "unknown" ? null : h("span", { class: "sz-st", "data-s": c }, st), pezzi.map((x) => h("em", {}, x)), p.wheelchair === "yes" ? h("em", {}, segno(FERRI.chair), dir(T.wheel)) : null), p.note ? h("span", { class: "sz-note" }, p.note) : null)), p.tel ? h("a", { class: "round sz-round sz-tel", href: "tel:" + p.tel, "aria-label": [dir(T.call), p.name].join(", ") }, segno(FERRI.phone)) : h("span", { class: "sz-arr", "aria-hidden": "true" }, segno(FERRI.go)));
    }
    async function categoria() { // S: la voce scelta dentro «Medico»
      const k = PER[cat], med = cat === "medical", S = med ? SOTTO[sub] : null, w0 = quando(), g = ++mano, chiave = cat + sub; testa.replaceChildren(tondo(FERRI.back, dir(T.back), () => mostra("home")), casella(k, S), h("h2", { class: "sz-t" }, dir(k.name)), tondo(FERRI.x, dir(T.close), () => api.close()));
      const t0 = adesso(w0), tip = cat === "shop" ? (t0.festa ? T.shopPH : null) : cat === "pharmacy" && !t0.notte ? null : k.tip, sega = med ? h("div", { class: "seg sz-seg", role: "tablist" }, Object.keys(SOTTO).map((s) => h("button", { type: "button", role: "tab", "aria-selected": String(s === sub), onclick: () => { sub = s; categoria(); corpo.scrollTop = 0; fuoco(); } }, dir(SOTTO[s].name)))) : null;
      const lista = h("ul", { class: "sz-list" }), voce = conT(T.ask1, { x: (S || k).hu }), chiedi = h("div", { class: "sz-ask" }, h("small", {}, dir(T.show)), h("p", { lang: "hu" }, voce), h("small", {}, conT(T.ask2, { x: dir((S || k).one) })));
      corpo.replaceChildren(...[tip && dir(tip) ? h("p", { class: "sz-tip" + (k.forte || cat === "shop" ? " strong" : "") }, dir(tip), med && aeroporto() ? " " + dir(T.airDoc) : "") : null, sega, avvisoPosto(), lista, chiedi, h("p", { class: "sz-cr" }, cat === "taxi" ? "" : dir(T.legend) + " ", dir(T.credit))].filter(Boolean)); piede.hidden = false;
      const scrivi = (L, w, scelta) => { const P = L.slice(0, 5).map((x) => fuori(x, w, lingua)), p = P[0], z = scelta ? fuori(scelta, w, lingua) : null;
        lista.replaceChildren(...(z ? [h("li", { class: "sz-none" }, dir(T.picked)), riga(z, 1, w), h("li", { class: "sz-none" }, dir(T.best))] : []), ...(p && p.state === "closed" ? [h("li", { class: "sz-none" }, dir(T.noneOpen))] : []), /* un chiuso in testa: niente di meglio entro un'ora a piedi */ ...P.map((q, i) => riga(q, i, w))); if (p && p.min > 35) lista[fuoriZona() ? "prepend" : "append"](h("li", { class: "sz-none far" }, dir(fuoriZona() ? T.out : T.far)));
        if (p && ctx.show && visto !== chiave + da) { visto = chiave + da; const R = foglio.getBoundingClientRect(), W = innerWidth, largo = R.width < W - 40; ctx.show(cat, { from: { lon: pos.lon, lat: pos.lat }, places: P, pad: { top: 70, right: 76, bottom: largo ? 50 : Math.round(innerHeight - R.top) + 34, left: largo ? Math.round(R.right) + 50 : 40 } }); }
        const [n, u] = p ? quanto(p) : ["", ""]; piede.replaceChildren(h("button", { class: "sz-go", type: "button", color: k.color, ink: k.ink || "#fff", disabled: !p, onclick: () => p && parti(p) }, segno((S || k).icon, (S || k).pieno), h("span", {}, h("b", {}, dir((S || k).need)), h("small", {}, !p ? dir(T.offline) : da !== "gps" ? p.name : dir(p.state === "closed" ? T.goClosed : T.nearest) + (lingua === "zh" ? "，" : ", ") + n + " " + u)), segno(FERRI.go))); };
      if (!pos) { lista.replaceChildren(...[0, 1, 2].map(() => h("li", { class: "sz-row ghost" }, h("span", { class: "sz-min" }), h("span", { class: "sz-tx" }, h("i"), h("i"))))); piede.replaceChildren(h("button", { class: "sz-go", type: "button", color: k.color, ink: k.ink || "#fff", disabled: true }, segno((S || k).icon, (S || k).pieno), h("span", {}, h("b", {}, dir((S || k).need)), h("small", {}, dir(T.wait))))); return; }
      const w = quando(), L = presi(cat, w, 10, med ? sub : null), Z = scelto && leggi(cat).find((q) => q.id === scelto), z = Z ? misura(Z, pos, sponda(pos.lon, pos.lat), adesso(w), S) : null; if (z) applica([z], w); scrivi(L, w, z);
      if (await aPiedi(z ? [z, ...L] : L, w)) { await fermo(); if (g === mano && !chiuso) fisso(() => scrivi(ordina(L), w, z)); }
    }
    /* --- emergenza --- */
    function emergenza() {
      const g = ++mano; testa.replaceChildren(tondo(FERRI.back, dir(T.back), () => mostra("home")), h("h2", { class: "sz-t" }, dir(T.sos)), tondo(FERRI.x, dir(T.close), () => api.close())); const E = CONTACTS.emergency, w = quando(), corto = E.slice(1, 4), lungo = E.slice(4);
      const vicini = pos ? presi("medical", w, 3, "er") : [], er = vicini.slice(0, 1).map((x) => fuori(x, w, lingua)), errore = posto && lontano(posto.acc), F = CONTACTS.phrases[frase], C = CONTACTS.consular.slice().sort((a, b) => (b.for === lingua) - (a.for === lingua));
      const numero = (e, t) => h("div", { class: "sz-c" }, h("div", {}, h("b", {}, dir(e.name)), e.addr ? h("span", {}, e.addr) : null, e.hours || e.note ? h("span", {}, dir(e.hours || e.note)) : null), t.map((x) => chiama(x.tel, "btn sz-b", segno(FERRI.phone), h("span", {}, x.show || x.tel, x.note ? h("small", {}, dir(x.note)) : null))));
      corpo.replaceChildren(...[h("div", { class: "sz-three" }, corto.map((e) => chiama(e.tel, "sz-q", h("b", {}, e.tel), h("span", {}, dir(e.name))))),
        pos && posto ? h("div", { class: "sz-card here" }, h("h3", {}, dir(T.where)), h("p", { class: "sz-xy" }, posto.lat.toFixed(5) + ", " + posto.lon.toFixed(5), h("small", {}, "± " + errore)), posto.acc > 500 ? h("p", { class: "sz-note" }, conT(T.roughSos, { d: unito(errore) })) : h("small", {}, dir(T.read))) : null, pos && posto && da !== "away" ? null : avvisoPosto(),
        er[0] ? h("div", { class: "sz-card" }, h("h3", {}, dir(T.er)), er.map((p) => { const [n, u] = quanto(p); return h("div", { class: "sz-er" }, h("span", { class: "sz-min" }, h("b", {}, n), h("small", {}, u)), h("span", { class: "sz-tx" }, h("strong", {}, p.name), h("span", { class: "sz-w" }, [p.where, lontano(p.dist)].filter(Boolean).join(", ")), h("span", { class: "sz-st", "data-s": dice(p, w)[1] }, dice(p, w)[0]), p.note ? h("span", { class: "sz-note" }, p.note) : null), h("span", { class: "sz-two" }, h("button", { class: "btn main", type: "button", onclick: () => parti(p) }, segno(FERRI.go), dir(T.go)), chiama(p.tel, "btn", segno(FERRI.phone), dir(T.call)))); }), er[0].min > 20 ? h("p", { class: "sz-far" }, dir(aeroporto() ? T.airDoc : T.farEr)) : null, h("span", { class: "sz-two" }, h("button", { class: "btn sm", type: "button", onclick: () => mostra("kind", "taxi") }, dir(T.rank)), h("button", { class: "btn sm", type: "button", onclick: () => mostra("kind", "medical") }, dir(T.more)))) : null,
        h("div", { class: "sz-card say" }, h("h3", {}, dir(T.show)), h("div", { class: "seg sz-seg", role: "tablist" }, CONTACTS.phrases.map((f, i) => h("button", { type: "button", role: "tab", "aria-selected": String(i === frase), onclick: () => { frase = i; fisso(emergenza); fuoco(); } }, dir(f.name)))), h("p", { class: "sz-hu", lang: "hu" }, F.hu), h("p", { class: "sz-tr" }, dir(F.tr)), h("button", { class: "btn sm", type: "button", onclick: () => cartello(F) }, segno(FERRI.grow), dir(T.big))),
        h("div", { class: "sz-card" }, lungo.map((e) => numero(e, [{ tel: e.tel, show: e.show }]))), h("div", { class: "sz-card" }, h("h3", {}, dir(T.consular)), C.map((c) => numero(c, [{ tel: c.tel, show: c.show }, c.urgent].filter(Boolean)))), h("p", { class: "sz-cr" }, dir(T.credit))].filter(Boolean));
      piede.hidden = false; piede.replaceChildren(chiama("112", "sz-go sos", segno(FERRI.phone), h("span", {}, h("b", {}, dir(T.call) + " 112"), h("small", {}, dir(E[0].note)))));
      aPiedi(vicini, w).then(async (si) => { if (!si) return; await fermo(); if (g === mano && !chiuso) fisso(emergenza); });
    }
    function cartello(F) { const c = h("button", { class: "sz-big", type: "button", lang: "hu", "aria-label": F.hu + " " + dir(T.close), onclick: () => c.remove() }, h("span", {}, F.hu), h("small", { lang: lingua }, dir(F.tr))); foglio.append(c); c.focus(); }

    /* giri */
    const fuoco = () => { const b = corpo.querySelector('.sz-seg [aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); };
    const disegna = () => { if (chiuso) return; disegnato = Date.now(); const a = document.activeElement, dentro = a !== corpo && corpo.contains(a); fisso(vista === "kind" ? categoria : vista === "sos" ? emergenza : casa); if (dentro && !a.isConnected) corpo.focus({ preventScroll: true }); }, ripassa = () => { if (chiuso) return; if (vista === "home") numeri(); else if (Date.now() - disegnato > 6e4) disegna(); };
    const nomina = () => foglio.setAttribute("aria-label", dir(vista === "kind" ? PER[cat].name : vista === "sos" ? T.sos : T.title));
    function mostra(v, k) {
      const era = vista, eraCat = cat; scelto = null; visto = ""; vista = v; cat = v === "kind" ? k : null; if (cat !== eraCat) sub = "er"; /* «Medico» parte sempre dal pronto soccorso */ foglio.dataset.view = v; nomina(); piega(false); disegna(); corpo.scrollTop = 0; if (ctx.show && cat !== eraCat && !(cat && visto)) ctx.show(cat);
      if (era && era !== v) { foglio.classList.remove("turn"); void foglio.offsetWidth; foglio.classList.add("turn"); const f = v === "home" ? eraCat && caselle[eraCat] && caselle[eraCat].b : null; (f || corpo).focus({ preventScroll: true }); if (f) f.scrollIntoView({ block: "nearest" }); }
    }
    function parti(p) { api.close(); if (ctx.go) ctx.go(p); }
    const sveglia = () => { if (chiuso || document.hidden) return; if (pos && stantia()) { pos = null; da = "look"; disegna(); } dove(false); }; // il telefono e' rimasto in tasca: la posizione di prima non vale piu'
    const api = {
      open(kind) { const v = kind === "sos" ? "sos" : PER[kind] ? "kind" : "home"; if (chiuso) { chiuso = false; foglio.hidden = false; clearInterval(orologio); orologio = setInterval(sveglia, 20000); document.addEventListener("visibilitychange", sveglia); document.addEventListener("keydown", esc, true); if (!pos || stantia()) { pos = null; da = "look"; } } mostra(v, v === "kind" ? kind : null); corpo.focus({ preventScroll: true }); dove(false); return api; },
      /** Il posto toccato sulla mappa (quello che da' layer.on): si apre la sua categoria con lui in cima. */
      pick(p) { if (!p || !PER[p.kind]) return api; if (chiuso || cat !== p.kind) api.open(p.kind); if (p.sub) sub = p.sub; scelto = p.id; piega(false); if (pos) categoria(); corpo.scrollTop = 0; return api; },
      lang(l) { if (!l) return api; lingua = quale(l); for (const b of PULSANTI) battezza(b); if (!chiuso) nomina(); disegna(); piega(basso); return api; },
      close() { if (chiuso) return; chiuso = true; giro++; mano++; cerco = 0; clearInterval(orologio); document.removeEventListener("visibilitychange", sveglia); document.removeEventListener("keydown", esc, true); foglio.hidden = true; for (const c of foglio.querySelectorAll(".sz-big")) c.remove(); if (cat && ctx.show) ctx.show(null); vista = cat = null; if (ctx.close) ctx.close(); },
      get opened() { return !chiuso; }, el: foglio,
    };
    try { Object.defineProperty(ctx, "servizi", { value: api, configurable: true, enumerable: false }); } catch (e) { /* ctx congelato: il pulsante si crea il suo foglio e tiene quello */ }
    return api;
  }

  /* il pulsante sempre in vista */
  const PULSANTI = new Set(), battezza = (b) => { b.setAttribute("aria-label", dir(T.open)); b.title = dir(T.open); };
  function button(ctx) { if (ctx.lang && !ctx.servizi) lingua = quale(ctx.lang); let mio = null; const b = h("button", { class: "round sz-open", type: "button", onclick: () => { battezza(b); (ctx.servizi || mio || (mio = panel(document.body, ctx))).open(); } }, segno(FERRI.ring)); PULSANTI.add(b); battezza(b); return b; }

  return { KINDS, find, geo, layer, panel, button, CONTACTS };
})();
