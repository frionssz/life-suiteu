"""borsa.py e le rotte /api/borsa (widget «Titoli» e «Grafico titolo»), senza internet: un finto Yahoo e un finto
Twelve Data su 127.0.0.1. Prezzi, storico, ricerca, cache (niente richieste ripetute), dati vecchi senza connessione
con l'avviso, riserva Twelve Data con la chiave (mai mandata alla pagina), Yahoo come scelta spenta di base (accesa per
chi la usava già), e sicurezza: solo simboli e periodi validi,
niente passacarte verso altri indirizzi, risposta troppo grande rifiutata, limite di richieste, altri siti fuori."""
import json, threading, time, unittest, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import aiuti
import borsa
import db

CHIAVE = "chiave-segreta-12345"


class Finto:
    """Il finto Yahoo + Twelve Data: risponde come loro (nella forma che usa borsa.py) e conta le richieste."""

    def __init__(self):
        self.modo, self.richieste, self.lock = "ok", [], threading.Lock()
        finto = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                with finto.lock:
                    finto.richieste.append(self.path)
                codice, corpo = finto.rispondi(self.path)
                dati = corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode()
                self.send_response(codice)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(dati)))
                self.end_headers()
                self.wfile.write(dati)

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def conta(self, pezzo):
        with self.lock:
            return sum(pezzo in r for r in self.richieste)

    def rispondi(self, path):
        u = urllib.parse.urlparse(path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        if u.path.startswith(("/quote", "/time_series", "/symbol_search")):
            return self.twelve(u.path, q)
        if self.modo == "giu":
            return 503, {"error": "giù"}
        if self.modo == "429":
            return 429, {"error": "troppe"}
        if self.modo == "grande":
            return 200, b'{"x": "' + b"a" * 2_100_000 + b'"}'
        if u.path.startswith("/v8/finance/chart/"):
            sym = urllib.parse.unquote(u.path.rsplit("/", 1)[1])
            if sym == "NOPE":
                return 404, {"chart": {"result": None, "error": {"code": "Not Found", "description": "No data found"}}}
            ora = int(time.time())
            aperto = sym == "ENI.MI"
            n = 30 if q.get("range") == "1d" else 60
            ts = [ora - (n - i) * 300 for i in range(n)]
            prezzi = [25 + i * 0.01 for i in range(n)]
            meta = {"symbol": sym, "longName": {"ENI.MI": "Eni S.p.A.", "AAPL": "Apple Inc."}.get(sym, sym), "currency": "EUR" if sym.endswith(".MI") else "USD",
                    "exchangeName": "MIL" if sym.endswith(".MI") else "NMS", "fullExchangeName": "Milan" if sym.endswith(".MI") else "NasdaqGS",
                    "instrumentType": "EQUITY", "regularMarketPrice": prezzi[-1], "chartPreviousClose": 25.0, "regularMarketTime": ts[-1],
                    "exchangeTimezoneName": "Europe/Rome",
                    "currentTradingPeriod": {"regular": {"start": ora - 3600, "end": ora + 3600} if aperto else {"start": ora - 86400, "end": ora - 50000}}}
            return 200, {"chart": {"result": [{"meta": meta, "timestamp": ts, "indicators": {"quote": [{"close": prezzi}]}}], "error": None}}
        if u.path == "/v1/finance/search":
            return 200, {"quotes": [
                {"symbol": "FTSEMIB.MI", "shortname": "FTSE MIB Index", "quoteType": "INDEX", "exchDisp": "Milan"},
                {"symbol": "CSMIB.MI", "longname": "iShares FTSE MIB", "quoteType": "ETF", "exchDisp": "Milan"},
                {"symbol": "../../etc", "shortname": "malevolo", "quoteType": "EQUITY"},              # simbolo non valido: scartato
                {"symbol": "XYZ", "shortname": "Opzione", "quoteType": "OPTION"},                    # tipo non ammesso: scartato
                {"symbol": "EVIL", "shortname": "<img src=x onerror=alert(1)>", "quoteType": "EQUITY"}]}
        return 404, {}

    def twelve(self, path, q):
        if q.get("apikey") != CHIAVE:
            return 200, {"status": "error", "code": 401, "message": f"apikey {q.get('apikey')} non valida"}
        if path == "/quote":
            return 200, {"symbol": q["symbol"], "name": "Apple Inc. (TD)", "currency": "USD", "exchange": "NASDAQ", "close": "200.5",
                         "previous_close": "200", "is_market_open": False, "timestamp": int(time.time())}
        if path == "/time_series" and q.get("interval") == "5min":
            # orari nel fuso della borsa (New York), dal più recente: 10:10, 10:05, 10:00 di giovedì 3 dicembre 2026
            return 200, {"meta": {"currency": "USD", "exchange_timezone": "America/New_York"},
                         "values": [{"datetime": f"2026-12-03 10:{m:02d}:00", "close": str(200 + m / 100)} for m in (10, 5, 0)]}
        if path == "/time_series":
            return 200, {"meta": {"currency": "USD"}, "values": [{"datetime": f"2026-11-{d:02d}", "close": str(190 + d)} for d in range(30, 0, -1)]}
        return 200, {"data": []}

    def ferma(self):
        self.srv.shutdown()


class Simboli(unittest.TestCase):
    def test_simboli_validi_e_no(self):
        for s in ("ENI.MI", "AAPL", "^GSPC", "EURUSD=X", "BTC-EUR", "GC=F", "BRK-B", "ftsemib.mi"):
            self.assertTrue(borsa.simbolo(s))
        for s in ("../ETC", "A..B", ".A", "A/B", "A B", "", "X" * 25, "A.", "=X", "^", "http://evil", "A%2F", "A?b=1", "A#x"):
            with self.subTest(s), self.assertRaises(ValueError):
                borsa.simbolo(s)
        with self.assertRaises(ValueError):
            borsa.simboli(",".join(f"S{i}" for i in range(9)))       # più di 8
        self.assertEqual(borsa.simboli("eni.mi, AAPL,ENI.MI"), ["ENI.MI", "AAPL"])
        for p in ("1G", "5g", "5A"):
            self.assertTrue(borsa.periodo(p))
        with self.assertRaises(ValueError):
            borsa.periodo("10A")

    def test_twelve_data_formati(self):
        self.assertEqual((borsa._td_simbolo("EURUSD=X"), borsa._td_simbolo("BTC-EUR"), borsa._td_simbolo("AAPL"), borsa._td_simbolo("ENI.MI")),
                         ("EUR/USD", "BTC/EUR", "AAPL", None))


class OrariTwelveData(unittest.TestCase):
    def test_ts_con_il_fuso_della_borsa(self):
        """W9: l'orario scritto da Twelve Data vale nel fuso della borsa, qualunque sia quello del Mac."""
        import calendar
        self.assertEqual(borsa._ts("2026-12-03 10:00:00", "America/New_York"), calendar.timegm((2026, 12, 3, 15, 0, 0)))
        self.assertEqual(borsa._ts("2026-07-03 10:00:00", "America/New_York"), calendar.timegm((2026, 7, 3, 14, 0, 0)))   # ora legale
        self.assertEqual(borsa._ts("2026-12-03 10:00:00", "Asia/Tokyo"), calendar.timegm((2026, 12, 3, 1, 0, 0)))
        self.assertEqual(borsa._ts("2026-12-03", "Europe/Rome"), calendar.timegm((2026, 12, 2, 23, 0, 0)))
        # senza fuso, o con un nome che non esiste: quello del Mac, come prima; un testo che non è un orario resta None
        locale = int(time.mktime((2026, 12, 3, 10, 0, 0, 0, 0, -1)))
        self.assertEqual(borsa._ts("2026-12-03 10:00:00"), locale)
        self.assertEqual(borsa._ts("2026-12-03 10:00:00", "Marte/Olimpo"), locale)
        self.assertEqual(borsa._ts("2026-12-03 10:00:00", "../../etc"), locale)
        self.assertIsNone(borsa._ts("ieri", "America/New_York"))
        self.assertIsNone(borsa._ts(None, "America/New_York"))

    def test_ts_senza_database_dei_fusi(self):
        """Windows senza il pacchetto tzdata non conosce nessun fuso: un messaggio chiaro, non orari spostati di ore.
        Un nome sbagliato, con il database presente, resta il caso di prima (fuso del computer)."""
        from unittest import mock
        def senza(nome, *a, **kw):
            raise borsa.zoneinfo.ZoneInfoNotFoundError(nome)
        with mock.patch.object(borsa.zoneinfo, "ZoneInfo", senza):
            with self.assertRaises(borsa.Errore) as c:
                borsa._ts("2026-12-03 10:00:00", "America/New_York")
            self.assertIn("tzdata", str(c.exception))
            self.assertIsNotNone(borsa._ts("2026-12-03 10:00:00"), "senza fuso non serve il database")
        self.assertIsNotNone(borsa._ts("2026-12-03 10:00:00", "Marte/Olimpo"))


class Rotte(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.f = Finto()
        cls.s = aiuti.Server(nome="borsa", ambiente={"LS_BORSA_YAHOO": cls.f.url, "LS_BORSA_TWELVE": cls.f.url})
        cls.s.put("/api/settings", {"borsa": {"yahoo": True}})       # Yahoo è spento di base: queste prove lo usano

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()
        cls.f.ferma()

    def setUp(self):
        self.f.modo = "ok"

    def test_1_prezzi_e_cache(self):
        r = self.s.get("/api/borsa/prezzi?s=ENI.MI,AAPL")
        self.assertEqual(r.stato, 200, r.testo)
        eni, aapl = r.json["titoli"]
        self.assertEqual((eni["nome"], eni["valuta"], eni["borsa"], eni["ritardo"], eni["aperto"], eni["fonte"]), ("Eni S.p.A.", "EUR", "Milan", 15, True, "yahoo"))
        self.assertAlmostEqual(eni["variazione"], 0.29, places=4)
        self.assertAlmostEqual(eni["variazione_pct"], 1.16, places=2)
        self.assertEqual((aapl["aperto"], aapl["ritardo"]), (False, 0))
        self.assertTrue(2 <= len(eni["linea"]) <= 60)
        self.assertFalse(eni["vecchio"])
        prima = self.f.conta("/chart/")
        r = self.s.get("/api/borsa/prezzi?s=ENI.MI,AAPL")                          # dalla cache: nessuna richiesta
        self.assertEqual(self.f.conta("/chart/"), prima)
        self.s.get("/api/borsa/prezzi?s=ENI.MI&aggiorna=1")                         # «Aggiorna»: una richiesta
        self.assertEqual(self.f.conta("/chart/"), prima + 1)
        # un titolo che non esiste: errore solo per lui
        r = self.s.get("/api/borsa/prezzi?s=NOPE,ENI.MI")
        self.assertEqual(r.json["titoli"][0], {"simbolo": "NOPE", "errore": "Titolo non trovato"})
        self.assertIn("prezzo", r.json["titoli"][1])

    def test_2_storico_e_periodi(self):
        for p in ("1G", "5G", "1M", "6M", "1A", "5A"):
            with self.subTest(p):
                r = self.s.get(f"/api/borsa/storico?s=ENI.MI&periodo={p}")
                self.assertEqual(r.stato, 200, r.testo)
                self.assertEqual(r.json["periodo"], p)
                self.assertGreater(len(r.json["punti"]), 10)
        self.assertEqual(self.s.get("/api/borsa/storico?s=ENI.MI&periodo=1G").json["chiusura_prec"], 25.0)
        self.assertEqual(self.s.get("/api/borsa/storico?s=ENI.MI&periodo=99").stato, 400)
        self.assertEqual(self.s.get("/api/borsa/storico?s=NOPE&periodo=1M").stato, 502)

    def test_3_ricerca_filtrata(self):
        r = self.s.get("/api/borsa/cerca?q=" + urllib.parse.quote("FTSE MIB"))
        self.assertEqual(r.stato, 200)
        self.assertEqual([x["simbolo"] for x in r.json], ["FTSEMIB.MI", "CSMIB.MI", "EVIL"])
        self.assertEqual(r.json[0]["tipo"], "Indice")
        prima = self.f.conta("/search")
        self.s.get("/api/borsa/cerca?q=" + urllib.parse.quote("ftse mib"))           # stessa ricerca: dalla cache
        self.assertEqual(self.f.conta("/search"), prima)
        for q in ("x" * 41, "<script>", "a;b", "a|b"):
            with self.subTest(q):
                self.assertEqual(self.s.get("/api/borsa/cerca?q=" + urllib.parse.quote(q)).stato, 400)
        self.assertEqual(self.s.get("/api/borsa/cerca?q=").json, [])

    def test_4_senza_connessione_dati_salvati_con_avviso(self):
        self.s.get("/api/borsa/prezzi?s=ENI.MI&aggiorna=1")
        self.f.modo = "giu"
        r = self.s.get("/api/borsa/prezzi?s=ENI.MI&aggiorna=1").json["titoli"][0]
        self.assertTrue(r["vecchio"])
        self.assertEqual(r["nome"], "Eni S.p.A.")
        self.assertIn("non risponde", r["avviso"])
        # un titolo mai scaricato, con la fonte giù: errore solo per lui
        r = self.s.get("/api/borsa/prezzi?s=MAI.VISTO").json["titoli"][0]
        self.assertEqual(r["simbolo"], "MAI.VISTO")
        self.assertIn("errore", r)
        self.f.modo = "429"
        r = self.s.get("/api/borsa/storico?s=AAPL&periodo=1A")
        self.assertEqual(r.stato, 502)
        self.assertIn("troppe richieste", r.json["error"])

    def test_5_riserva_twelve_data_e_chiave_mai_alla_pagina(self):
        self.assertEqual(self.s.put("/api/settings", {"borsa": {"twelvedata_key": "x y"}}).stato, 400)
        r = self.s.put("/api/settings", {"borsa": {"twelvedata_key": CHIAVE}})
        self.assertEqual(r.json["borsa"], {"ha_chiave_twelvedata": True, "yahoo": True})
        self.f.modo = "429"                                       # Yahoo non risponde: i titoli USA da Twelve Data
        r = self.s.get("/api/borsa/prezzi?s=AAPL&aggiorna=1").json["titoli"][0]
        self.assertEqual((r["fonte"], r["prezzo"], r["variazione"]), ("twelvedata", 200.5, 0.5))
        r = self.s.get("/api/borsa/storico?s=AAPL&periodo=1M&aggiorna=1").json
        self.assertEqual(r["fonte"], "twelvedata")
        self.assertEqual(r["punti"][0][1], 191.0)
        # Borsa Italiana non c'è su Twelve Data gratis: resta l'errore (o i dati salvati)
        r = self.s.get("/api/borsa/prezzi?s=MAI.VISTO&aggiorna=1").json["titoli"][0]
        self.assertIn("errore", r)
        # la chiave non arriva mai alla pagina né nell'esportazione né nel registro
        for p in ("/api/bootstrap", "/api/export", "/api/borsa/prezzi?s=AAPL"):
            self.assertNotIn(CHIAVE, self.s.get(p).testo, p)
        self.assertNotIn(CHIAVE, self.s.registro())
        self.s.put("/api/settings", {"borsa": {"togli_chiave": True}})
        self.assertEqual(self.s.get("/api/bootstrap").json["settings"]["borsa"], {"ha_chiave_twelvedata": False, "yahoo": True})

    def test_5b_orari_di_twelve_data_nel_fuso_della_borsa(self):
        """W9: gli orari di Twelve Data sono nel fuso della borsa (New York), ma si leggevano con quello del Mac: tutti i
        punti della giornata e l'ora dell'ultimo prezzo erano sfasati di ore."""
        import calendar
        self.s.put("/api/settings", {"borsa": {"twelvedata_key": CHIAVE}})
        try:
            self.f.modo = "429"                                       # Yahoo non risponde: i titoli USA da Twelve Data
            r = self.s.get("/api/borsa/prezzi?s=AAPL&aggiorna=1").json["titoli"][0]
            self.assertEqual(r["fonte"], "twelvedata")
            # 10:00 a New York (UTC−5 a dicembre) = 15:00 UTC
            self.assertEqual(r["linea"][0][0], calendar.timegm((2026, 12, 3, 15, 0, 0)))
            self.assertEqual(r["linea"][-1][0], calendar.timegm((2026, 12, 3, 15, 10, 0)))
        finally:
            self.f.modo = "ok"
            self.s.put("/api/settings", {"borsa": {"togli_chiave": True}})

    def test_5c_yahoo_spento_solo_twelve_data_o_nessuna_fonte(self):
        """Pubblicazione: Yahoo Finance è un'interfaccia non ufficiale, quindi una scelta (spenta di base). Spento, il server
        non lo chiama mai: con la chiave tutto da Twelve Data, senza chiave un errore che spiega come attivare la borsa."""
        try:
            self.assertEqual(self.s.put("/api/settings", {"borsa": {"yahoo": "sì"}}).stato, 400)
            r = self.s.put("/api/settings", {"borsa": {"yahoo": False}})
            self.assertEqual(r.json["borsa"], {"ha_chiave_twelvedata": False, "yahoo": False})
            self.s.get("/api/borsa/prezzi?s=ENI.MI")                  # (dati di Yahoo già salvati, se ci sono)
            prima = (self.f.conta("/chart/"), self.f.conta("/search"), self.f.conta("/quote"))
            # senza nessuna fonte: nessuna richiesta, il motivo con la strada per attivarla
            x = self.s.get("/api/borsa/prezzi?s=ENI.MI,AAPL&aggiorna=1").json["titoli"]
            self.assertTrue(all("Twelve Data" in t.get("errore", "") and "Impostazioni" in t["errore"] for t in x), x)
            self.assertEqual(self.s.get("/api/borsa/storico?s=AAPL&periodo=1M").stato, 502)
            self.assertIn("Twelve Data", self.s.get("/api/borsa/cerca?q=apple").json["error"])
            # con la chiave: solo Twelve Data (Borsa Italiana non coperta, e i dati salvati da Yahoo non si mostrano più)
            self.s.put("/api/settings", {"borsa": {"twelvedata_key": CHIAVE}})
            r = self.s.get("/api/borsa/prezzi?s=AAPL,ENI.MI&aggiorna=1").json["titoli"]
            self.assertEqual((r[0]["fonte"], r[0]["prezzo"]), ("twelvedata", 200.5))
            self.assertIn("non coperto", r[1].get("errore", ""), r[1])
            self.assertEqual(self.s.get("/api/borsa/storico?s=AAPL&periodo=1M&aggiorna=1").json["fonte"], "twelvedata")
            self.assertEqual((self.f.conta("/chart/"), self.f.conta("/search")), prima[:2], "con Yahoo spento è stato chiamato Yahoo")
            self.assertGreater(self.f.conta("/quote"), prima[2])
        finally:
            self.s.put("/api/settings", {"borsa": {"togli_chiave": True, "yahoo": True}})

    def test_6_sicurezza_niente_passacarte(self):
        prima = len(self.f.richieste)
        for s in ("../ETC", "http%3A%2F%2Fevil.example", "A%2FB", "A%20B", "%2E%2E", "X" * 25, "", "a,b,c,d,e,f,g,h,i"):
            with self.subTest(s):
                self.assertEqual(self.s.get("/api/borsa/prezzi?s=" + s).stato, 400)
                self.assertEqual(self.s.get(f"/api/borsa/storico?s={s}&periodo=1G").stato, 400)
        self.assertEqual(len(self.f.richieste), prima, "un simbolo rifiutato ha comunque fatto una richiesta")
        # solo lettura: niente POST, niente altre rotte
        self.assertIn(self.s.post("/api/borsa/prezzi?s=AAPL", {}).stato, (404, 405))
        self.assertEqual(self.s.get("/api/borsa/altro?s=AAPL").stato, 404)
        # risposta enorme della fonte: rifiutata
        self.f.modo = "grande"
        r = self.s.get("/api/borsa/storico?s=GRANDE&periodo=1G")
        self.assertEqual((r.stato, r.json["error"]), (502, "Risposta troppo grande"))
        # da un altro sito non si legge
        r = self.s.get("/api/borsa/prezzi?s=AAPL", intestazioni={"Origin": "https://sito-cattivo.example", "Sec-Fetch-Site": "cross-site"})
        self.assertIn(r.stato, (401, 403))

    def test_7_titolo_che_non_risponde_non_si_richiede_di_continuo(self):
        """W8: dopo un errore la fonte (e Twelve Data, con la chiave) non si richiede per un po': prima ogni giro del widget
        (ogni minuto) rifaceva la richiesta e consumava la quota. «Aggiorna adesso» riprova subito."""
        self.s.put("/api/settings", {"borsa": {"twelvedata_key": CHIAVE}})
        self.f.modo = "giu"
        url = "/api/borsa/prezzi?s=MUTO.MI"
        self.assertIn("errore", self.s.get(url).json["titoli"][0])
        yahoo, twelve = self.f.conta("/chart/"), self.f.conta("/quote")
        self.assertGreaterEqual(yahoo, 1)
        for _ in range(3):
            self.assertIn("errore", self.s.get(url).json["titoli"][0])
        self.assertEqual((self.f.conta("/chart/"), self.f.conta("/quote")), (yahoo, twelve), "richiesto di nuovo subito")
        self.s.get(url + "&aggiorna=1")
        self.assertGreater(self.f.conta("/chart/"), yahoo, "«Aggiorna adesso» deve riprovare")
        # la fonte torna: dopo «Aggiorna» il titolo arriva e l'errore si dimentica
        self.f.modo = "ok"
        r = self.s.get("/api/borsa/prezzi?s=ENI.MI&aggiorna=1").json["titoli"][0]
        self.assertIn("prezzo", r)

    def test_z_limite_delle_richieste(self):          # per ultima: usa tutto il limite del minuto
        stati = [self.s.get("/api/borsa/cerca?q=ENI").stato for _ in range(125)]
        self.assertIn(429, stati)
        self.assertEqual(stati[0], 200)


class FonteLentaORotta(unittest.TestCase):
    """Controllo 2, dentro il processo delle prove (borsa.py chiamato direttamente, con un tempo massimo corto): una
    fonte che non risponde, una risposta interrotta a metà, un rinvio verso un altro indirizzo."""

    @classmethod
    def setUpClass(cls):
        import socketserver
        cls.ricevute, cls.modo = [], "muto"

        class Grezzo(socketserver.BaseRequestHandler):
            def handle(self):
                dati = self.request.recv(65536)
                prima = dati.split(b"\r\n", 1)[0].decode("latin-1")
                FonteLentaORotta.ricevute.append(prima)
                if "/rubato" in prima:
                    self.request.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}")
                elif FonteLentaORotta.modo == "muto":
                    time.sleep(3)
                elif FonteLentaORotta.modo == "tronca":
                    # a blocchi (come risponde Yahoo), e la connessione cade a metà del primo blocco
                    self.request.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n"
                                         b"1388\r\n{\"chart\": {\"res")
                elif FonteLentaORotta.modo == "rinvio":
                    q = prima.split(" ")[1].split("?", 1)[-1]
                    self.request.sendall(f"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:{FonteLentaORotta.porta}/rubato?{q}\r\n"
                                         "Content-Length: 0\r\n\r\n".encode())

        socketserver.ThreadingTCPServer.daemon_threads = True
        cls.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Grezzo)
        cls.porta = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.vecchi = (borsa.YAHOO, borsa.TWELVE, borsa.TIMEOUT)

    @classmethod
    def tearDownClass(cls):
        borsa.YAHOO, borsa.TWELVE, borsa.TIMEOUT = cls.vecchi
        cls.srv.shutdown()

    def setUp(self):
        aiuti.db_nuovo("borsa-lenta")
        db.set_setting("borsa", {"twelvedata_key": "", "yahoo": True})
        borsa.svuota_memoria()
        borsa.LIM_YAHOO, borsa.LIM_TWELVE = borsa.Limite(30, 60), borsa.Limite(8, 60)
        borsa.YAHOO = borsa.TWELVE = f"http://127.0.0.1:{self.porta}"
        FonteLentaORotta.ricevute.clear()

    def test_fonte_muta_non_tiene_fermo_il_widget_per_minuti(self):
        """W2 (corretto): con la fonte che non risponde i titoli si chiedevano uno dopo l'altro, ognuno con il suo tempo massimo: con
        8 titoli il widget resta su «Carico…» 8 × 8 = 64 s (128 s con Twelve Data)."""
        FonteLentaORotta.modo = "muto"
        borsa.TIMEOUT = 0.4
        t0 = time.time()
        r = borsa.prezzi(["AAPL", "MSFT", "ENI.MI", "ISP.MI", "UCG.MI", "^GSPC", "EURUSD=X", "BTC-EUR"])
        dt = time.time() - t0
        self.assertTrue(all("errore" in x for x in r))
        self.assertLess(dt, 4 * borsa.TIMEOUT, f"{dt:.1f} s con un tempo massimo di {borsa.TIMEOUT} s per richiesta")

    def test_risposta_interrotta_a_meta(self):
        """W3 (corretto): una risposta che si interrompe a metà (la rete cade) non è un errore previsto: la richiesta di tutti i
        titoli fallisce (500) invece di dire «nessuna connessione» o mostrare i dati salvati."""
        FonteLentaORotta.modo = "tronca"
        borsa.TIMEOUT = 2
        try:
            r = borsa.prezzi(["AAPL", "ENI.MI"])
        except Exception as e:                       # oggi: http.client.IncompleteRead esce da borsa.prezzi
            self.fail(f"{type(e).__name__} non gestito: tutta la richiesta finisce in un errore 500")
        self.assertTrue(all("errore" in x for x in r))

    def test_rinvii_della_fonte_non_seguiti(self):
        """W4 (corretto): urllib seguiva i rinvii (302) della fonte verso qualsiasi indirizzo, anche in http e con la chiave di
        Twelve Data nell'indirizzo: basta una fonte compromessa (o un indirizzo cambiato) per mandarla altrove."""
        FonteLentaORotta.modo = "rinvio"
        borsa.TIMEOUT = 2
        borsa.YAHOO = "http://127.0.0.1:9"                  # Yahoo non risponde: si passa a Twelve Data, con la chiave
        db.set_setting("borsa", {"twelvedata_key": CHIAVE, "yahoo": True})
        borsa.prezzi(["AAPL"])
        rubate = [r for r in FonteLentaORotta.ricevute if "/rubato" in r]
        self.assertEqual(rubate, [], "la richiesta è stata rinviata altrove, con la chiave")



class YahooComeScelta(unittest.TestCase):
    """Pubblicazione: Yahoo Finance spento di base, ma chi lo usava già (widget di borsa nella Suite, o dati di borsa già
    scaricati) lo trova acceso dopo l'aggiornamento, e i suoi widget continuano a funzionare. Una volta sola."""

    def test_installazione_nuova_spento(self):
        aiuti.db_nuovo("yahoo-nuova")
        self.assertIs(db.get_settings()["borsa"]["yahoo"], False)
        self.assertIs(db.get_raw("borsa")["yahoo"], False)

    def _prima_della_scelta(self, nome):
        """Un database come quelli di prima: la voce «borsa» senza «yahoo» (solo la chiave, o niente)."""
        aiuti.db_nuovo(nome)
        with db.tx():
            db.conn().execute("DELETE FROM settings WHERE key='borsa'")

    def test_chi_aveva_un_widget_di_borsa_lo_tiene_acceso(self):
        self._prima_della_scelta("yahoo-widget")
        db.set_setting("borsa", {"twelvedata_key": CHIAVE})
        db.set_setting("widgets", {"mac": None, "telefono": [{"id": "g", "tipo": "grafico", "misura": "m", "opzioni": {}}]})
        db.init()                                           # l'avvio dopo l'aggiornamento
        self.assertEqual(db.get_raw("borsa"), {"twelvedata_key": CHIAVE, "yahoo": True}, "la chiave deve restare")

    def test_chi_aveva_dati_di_borsa_lo_tiene_acceso(self):
        self._prima_della_scelta("yahoo-cache")
        borsa._cache_scrivi("p:ENI.MI", {"simbolo": "ENI.MI", "fonte": "yahoo"})
        db.init()
        self.assertIs(db.get_settings()["borsa"]["yahoo"], True)

    def test_senza_borsa_resta_spento_e_la_scelta_non_si_ripete(self):
        self._prima_della_scelta("yahoo-niente")
        db.set_setting("widgets", {"mac": [{"id": "m", "tipo": "meteo", "misura": "l", "opzioni": {}}], "telefono": None})
        db.init()
        self.assertIs(db.get_settings()["borsa"]["yahoo"], False)
        # una volta scelto (qui: spento) resta così anche se dopo arriva un widget di borsa
        db.set_setting("widgets", {"mac": [{"id": "t", "tipo": "titoli", "misura": "m", "opzioni": {}}], "telefono": None})
        db.init()
        self.assertIs(db.get_settings()["borsa"]["yahoo"], False)

    def test_la_chiave_non_spegne_yahoo(self):
        st = borsa.pulisci_impostazioni({"twelvedata_key": CHIAVE}, {"twelvedata_key": "", "yahoo": True})
        self.assertEqual(st, {"twelvedata_key": CHIAVE, "yahoo": True})
        self.assertEqual(borsa.pulisci_impostazioni({"togli_chiave": True}, st), {"twelvedata_key": "", "yahoo": True})
        self.assertEqual(borsa.pubblico(st), {"ha_chiave_twelvedata": True, "yahoo": True})


class CacheLimitata(unittest.TestCase):
    """X8 (fase 4): la cache della borsa tiene le ultime 500 voci, in memoria e nella tabella (prima ogni ricerca diversa
    restava per sempre)."""

    def test_le_ultime_cinquecento(self):
        aiuti.db_nuovo("cache-x8")
        borsa.svuota_memoria()
        for i in range(640):
            borsa._cache_scrivi(f"prova|{i}", {"i": i})
        borsa.pota_cache()
        n_tab = db.conn().execute("SELECT COUNT(*) FROM borsa_cache").fetchone()[0]
        self.assertEqual(n_tab, borsa.CACHE_MAX)
        self.assertLessEqual(len(borsa._mem), borsa.CACHE_MAX)
        self.assertIsNotNone(borsa._cache_leggi("prova|639"), "l'ultima voce deve esserci")
        self.assertIsNone(db.conn().execute("SELECT 1 FROM borsa_cache WHERE chiave='prova|0'").fetchone(), "la più vecchia va via")

    def test_si_pota_da_sola_durante_il_lavoro(self):
        aiuti.db_nuovo("cache-x8-auto")
        borsa.svuota_memoria()
        for i in range(900):
            borsa._cache_scrivi(f"auto|{i}", {"i": i})
        n_tab = db.conn().execute("SELECT COUNT(*) FROM borsa_cache").fetchone()[0]
        self.assertLess(n_tab, borsa.CACHE_MAX + 30, "senza pulizia resterebbero tutte e 900")


if __name__ == "__main__":
    unittest.main()
