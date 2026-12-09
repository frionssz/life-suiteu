"""La Suite a widget: il layout salvato nelle impostazioni (db.clean_widgets e PUT /api/settings), un dispositivo alla
volta, i tipi sconosciuti conservati, le misure ammesse, l'esportazione e l'importazione, il meteo di un'altra città
(solo coordinate valide: il server non diventa un passacarte)."""
import json, time, unittest

import aiuti
import db


def w(id_, tipo="meteo", misura="m", **opz):
    return {"id": id_, "tipo": tipo, "misura": misura, "opzioni": opz}


class Layout(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("widget")

    def test_predefinito_e_un_dispositivo_alla_volta(self):
        self.assertEqual(db.get_settings()["widgets"], {"mac": None, "telefono": None})
        v = db.clean_widgets({"mac": [w("a"), w("b", "attivita", "l", filtro="tutte")]})
        db.set_setting("widgets", v)
        v = db.clean_widgets({"telefono": [w("c", "saluto", "s")]}, db.get_settings()["widgets"])
        db.set_setting("widgets", v)
        s = db.get_settings()["widgets"]
        self.assertEqual([x["id"] for x in s["mac"]], ["a", "b"])          # il Mac non è cambiato
        self.assertEqual(s["mac"][1]["opzioni"], {"filtro": "tutte"})
        self.assertEqual(s["telefono"][0]["misura"], "s")
        db.set_setting("widgets", db.clean_widgets({"mac": None}, s))       # «Ripristina predefinito»
        self.assertIsNone(db.get_settings()["widgets"]["mac"])
        self.assertEqual(len(db.get_settings()["widgets"]["telefono"]), 1)

    def test_forma_controllata(self):
        v = db.clean_widgets({"mac": [
            w("ok1"),
            w("ok2", "un-tipo-di-domani", "xl"),            # tipo sconosciuto: resta salvato (la pagina lo salta)
            w("ok1", "saluto"),                              # id doppio
            w("../x"),                                       # id non valido
            w("z1", "Meteo"),                                # tipo con maiuscole
            w("z2", misura="enorme"),                        # misura che non esiste
            {"id": "z3", "tipo": "meteo", "misura": "m", "opzioni": {"x": "y" * 5000}},   # opzioni troppo grandi
            "non un widget", 7, None,
        ]})
        self.assertEqual([(x["id"], x["tipo"], x["opzioni"]) for x in v["mac"]],
                         [("ok1", "meteo", {}), ("ok2", "un-tipo-di-domani", {}), ("z3", "meteo", {})])
        many = db.clean_widgets({"mac": [w(f"w{i}") for i in range(100)]})["mac"]
        self.assertEqual(len(many), db.WIDGET_MAX)
        for male in ("x", [1], 3):
            with self.assertRaises(ValueError):
                db.clean_widgets(male)
        with self.assertRaises(ValueError):
            db.clean_widgets({"mac": "tutto"})

    def test_esportazione_e_importazione(self):
        db.set_setting("widgets", db.clean_widgets({"mac": [w("a", "titoli", "l", simboli=["ENI.MI"])]}))
        data = db.export_all()
        self.assertEqual(data["settings"]["widgets"]["mac"][0]["opzioni"]["simboli"], ["ENI.MI"])
        aiuti.db_nuovo("widget-import")
        data["settings"]["widgets"]["telefono"] = [w("t", misura="gigante"), w("t2")]
        db.import_all(data, mode="replace")
        s = db.get_settings()["widgets"]
        self.assertEqual(s["mac"][0]["tipo"], "titoli")
        self.assertEqual([x["id"] for x in s["telefono"]], ["t2"])
        aiuti.db_nuovo("widget-import-rotto")
        data["settings"]["widgets"] = {"mac": "rotto"}
        db.import_all(data, mode="replace")                 # un layout rotto nel file non ferma l'importazione
        self.assertEqual(db.get_settings()["widgets"], {"mac": None, "telefono": None})


class Utilizzo(unittest.TestCase):
    """Il widget «Utilizzo»: ogni minuto dell'orologio si conta una volta sola (più schede o dispositivi insieme non
    contano il doppio), i giorni sono quelli del server, l'esportazione lo porta con sé e l'importazione non lo rovina."""

    def setUp(self):
        aiuti.db_nuovo("uso")

    def test_un_minuto_alla_volta(self):
        import time
        t = time.mktime((2026, 12, 2, 10, 0, 5, 0, 0, -1))
        self.assertEqual(db.uso_segna(t), {"giorno": "2026-12-02", "minuti": 1})
        self.assertEqual(db.uso_segna(t + 20)["minuti"], 1)          # stesso minuto (un'altra scheda): non conta
        self.assertEqual(db.uso_segna(t + 60)["minuti"], 2)
        self.assertEqual(db.uso_segna(t + 30)["minuti"], 2)          # un minuto già passato non torna a contare
        self.assertEqual(db.uso_segna(t + 86400)["giorno"], "2026-12-03")
        d = db.uso_giorni(7, oggi="2026-12-03")
        self.assertEqual(d, {"oggi": "2026-12-03", "giorni": {"2026-12-02": 2, "2026-12-03": 1}})
        self.assertEqual(db.uso_giorni(1, oggi="2026-12-03")["giorni"], {"2026-12-03": 1})   # solo il periodo chiesto
        self.assertEqual(db.uso_giorni(-5, oggi="2026-12-03")["giorni"], {"2026-12-03": 1})  # almeno oggi
        self.assertEqual(db.uso_giorni(10 ** 6, oggi="2026-12-03")["giorni"], {"2026-12-02": 2, "2026-12-03": 1})

    def test_esportazione_e_importazione(self):
        import time
        t = time.mktime((2026, 12, 2, 10, 0, 5, 0, 0, -1))
        for i in range(3):
            db.uso_segna(t + 60 * i)
        data = db.export_all()
        self.assertEqual(data["uso"], [{"giorno": "2026-12-02", "minuti": 3}])
        # unisci: un giorno già presente tiene il valore più alto; righe rotte ignorate
        data["uso"] += [{"giorno": "2026-11-30", "minuti": 50}, {"giorno": "../x", "minuti": 5}, {"giorno": "2026-11-29", "minuti": 99999},
                        {"giorno": "2026-11-28", "minuti": True}, {"giorno": "2026-11-27", "minuti": "7"}, "rotta", None]
        data["uso"][0]["minuti"] = 1
        db.import_all(data, mode="merge")
        self.assertEqual(db.uso_giorni(30, oggi="2026-12-02")["giorni"], {"2026-11-30": 50, "2026-12-02": 3})
        # sostituisci con un file che ha l'utilizzo: si sostituisce
        db.import_all({**data, "uso": [{"giorno": "2026-12-01", "minuti": 4}]}, mode="replace")
        self.assertEqual(db.uso_giorni(30, oggi="2026-12-02")["giorni"], {"2026-12-01": 4})
        # sostituisci con un'esportazione di prima (senza utilizzo): resta quello che c'era
        vecchio = {k: v for k, v in data.items() if k != "uso"}
        db.import_all(vecchio, mode="replace")
        self.assertEqual(db.uso_giorni(30, oggi="2026-12-02")["giorni"], {"2026-12-01": 4})
        # dopo un'importazione il conteggio continua (la riga importata non ha «ultimo»)
        self.assertEqual(db.uso_segna(time.mktime((2026, 12, 1, 9, 0, 0, 0, 0, -1)))["minuti"], 5)


class Rotte(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="widget")

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def test_salva_e_rilegge_dal_bootstrap(self):
        r = self.s.put("/api/settings", {"widgets": {"mac": [w("a", "programma", "xl"), w("b", "meteo", "s")]}})
        self.assertEqual(r.stato, 200)
        self.assertEqual([x["id"] for x in r.json["widgets"]["mac"]], ["a", "b"])
        self.s.put("/api/settings", {"widgets": {"telefono": [w("c", "stato", "s")]}})
        st = self.s.get("/api/bootstrap").json["settings"]["widgets"]
        self.assertEqual(([x["id"] for x in st["mac"]], [x["id"] for x in st["telefono"]]), (["a", "b"], ["c"]))
        self.assertEqual(self.s.put("/api/settings", {"widgets": "x"}).stato, 400)
        self.assertEqual(self.s.put("/api/settings", {"widgets": {"mac": {"a": 1}}}).stato, 400)
        self.s.put("/api/settings", {"widgets": {"mac": None}})
        self.assertIsNone(self.s.get("/api/bootstrap").json["settings"]["widgets"]["mac"])

    def rev(self):
        return self.s.get("/api/bootstrap").json["settings"]["widgets_rev"]

    def test_due_schede_non_si_sovrascrivono(self):
        """W5: due schede (o due dispositivi) salvavano ognuna il proprio elenco intero: vinceva l'ultimo e il layout
        dell'altra scheda spariva in silenzio. Ora il salvataggio porta la revisione da cui parte e, se è cambiata, il
        server risponde 409 senza toccare niente."""
        self.s.put("/api/settings", {"widgets": {"mac": [w("a"), w("b")], "telefono": [w("t", "stato", "s")]}})
        r0 = self.rev()
        self.assertEqual(set(r0), {"mac", "telefono"})
        # la scheda 1 salva partendo da r0: va bene, e cambia solo la revisione del Mac
        r = self.s.put("/api/settings", {"widgets": {"mac": [w("a")]}, "widgets_base": {"mac": r0["mac"]}})
        self.assertEqual(r.stato, 200)
        r1 = r.json["widgets_rev"]
        self.assertEqual((r1["mac"] != r0["mac"], r1["telefono"] == r0["telefono"]), (True, True))
        self.assertEqual(self.rev(), r1)
        # la scheda 2 (ferma a r0) salva un'altra cosa: 409, e il layout della scheda 1 resta
        r = self.s.put("/api/settings", {"widgets": {"mac": [w("x"), w("y"), w("z")]}, "widgets_base": {"mac": r0["mac"]}})
        self.assertEqual(r.stato, 409)
        self.assertIn("cambiato", r.json["error"])
        self.assertEqual([x["id"] for x in self.s.get("/api/bootstrap").json["settings"]["widgets"]["mac"]], ["a"])
        # l'altro dispositivo non c'entra: il telefono parte ancora da r0
        r = self.s.put("/api/settings", {"widgets": {"telefono": [w("t", "stato", "m")]}, "widgets_base": {"telefono": r0["telefono"]}})
        self.assertEqual(r.stato, 200)
        # la pagina che si ricarica (GET /api/widgets) riparte dalla revisione giusta e può salvare
        g = self.s.get("/api/widgets").json
        self.assertEqual(g["widgets_rev"], self.rev())
        self.assertEqual([x["id"] for x in g["widgets"]["mac"]], ["a"])
        r = self.s.put("/api/settings", {"widgets": {"mac": [w("a"), w("n")]}, "widgets_base": {"mac": g["widgets_rev"]["mac"]}})
        self.assertEqual(r.stato, 200)
        # senza revisione (una pagina vecchia) il salvataggio funziona come prima
        self.assertEqual(self.s.put("/api/settings", {"widgets": {"mac": [w("k")]}}).stato, 200)
        # «Ripristina predefinito» (null) conta come ogni altro salvataggio
        base = self.rev()["mac"]
        self.assertEqual(self.s.put("/api/settings", {"widgets": {"mac": None}, "widgets_base": {"mac": "vecchia"}}).stato, 409)
        self.assertEqual(self.s.put("/api/settings", {"widgets": {"mac": None}, "widgets_base": {"mac": base}}).stato, 200)

    def test_salvataggi_insieme_ne_passa_uno_solo(self):
        """W5: lettura e scrittura delle impostazioni sono un'unica transazione: otto salvataggi che partono dalla stessa
        revisione, nello stesso momento, ne lasciano passare uno solo."""
        import threading
        self.s.put("/api/settings", {"widgets": {"mac": [w("a")]}})
        base = self.rev()["mac"]
        esiti, via = [], threading.Barrier(6)

        def salva(i):
            via.wait()
            for _ in range(5):          # il server ascolta con una coda corta: una connessione rifiutata si riprova
                try:
                    esiti.append(self.s.put("/api/settings", {"widgets": {"mac": [w(f"p{i}")]}, "widgets_base": {"mac": base}}).stato)
                    return
                except OSError:
                    time.sleep(0.05)
            esiti.append("errore")
        ts = [threading.Thread(target=salva, args=(i,)) for i in range(6)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(sorted(map(str, esiti)), ["200"] + ["409"] * 5)

    def test_da_un_altro_sito_non_si_cambia(self):
        r = self.s.put("/api/settings", {"widgets": {"mac": []}}, intestazioni={"Origin": "https://sito-cattivo.example", "Sec-Fetch-Site": "cross-site"})
        self.assertIn(r.stato, (401, 403))
        self.assertNotEqual(self.s.get("/api/bootstrap").json["settings"]["widgets"]["mac"], [])

    def test_utilizzo_segna_e_legge(self):
        r = self.s.post("/api/uso", None)
        self.assertEqual(r.stato, 200, r.testo)
        self.assertIn(r.json["minuti"], (1, 2))
        r2 = self.s.post("/api/uso", None)                      # subito dopo: stesso minuto (o al massimo il seguente)
        self.assertLessEqual(r2.json["minuti"], 2)
        d = self.s.get("/api/uso?giorni=7").json
        self.assertEqual(d["giorni"].get(r2.json["giorno"]), r2.json["minuti"])
        self.assertEqual(self.s.get("/api/uso?giorni=abc").stato, 400)
        self.assertEqual(self.s.get("/api/uso/altro").stato, 404)
        # da un altro sito non si segna niente
        r = self.s.post("/api/uso", None, intestazioni={"Origin": "https://sito-cattivo.example", "Sec-Fetch-Site": "cross-site"})
        self.assertIn(r.stato, (401, 403))
        self.assertEqual(self.s.get("/api/uso?giorni=7").json, d)

    def test_meteo_di_un_altra_citta_solo_coordinate_valide(self):
        for q in ("lat=abc&lon=7", "lat=45&lon=", "lat=95&lon=7", "lat=45&lon=181", "lat=nan&lon=7", "lat=inf&lon=7",
                  "lat=45&lon=7%26host%3Devil.example"):
            with self.subTest(q):
                r = self.s.get("/api/weather?" + q)
                self.assertEqual(r.stato, 400, r.testo)
                self.assertEqual(r.json["error"], "Coordinate non valide")


if __name__ == "__main__":
    unittest.main()
