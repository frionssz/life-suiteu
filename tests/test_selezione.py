"""Eliminare più eventi insieme (fase 1: server): eliminazione multipla nel cestino e «Annulla», gruppi di eventi creati
insieme (anche con un'importazione), ricerca per criteri della proposta dell'AI (che non elimina mai) e tetto di 100."""
import datetime, unittest

import aiuti
import agenda_ai as A
import db


def ev(titolo, data="2026-12-20", **kw):
    return {"title": titolo, "date": data, "start": kw.pop("start", "09:00"), "end": kw.pop("end", "10:00"),
            "category": kw.pop("category", "Studio"), **kw}


class Eliminazione(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome=cls.__name__)

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def nuovo(self, titolo="Evento", **kw):
        r = self.s.post("/api/events", ev(titolo, **kw))
        self.assertEqual(r.stato, 201, r)
        return r.json

    def ids_agenda(self):
        return {e["id"] for e in self.s.get("/api/events").json}

    def test_1_elimina_piu_eventi_e_vanno_nel_cestino(self):
        """Gli eventi scelti spariscono dall'agenda e restano nel cestino, uno per uno, con il loro id per «Annulla»."""
        a, b, c = (self.nuovo(f"Da togliere {i}") for i in "abc")
        r = self.s.post("/api/agenda/eventi/elimina", {"ids": [a["id"], b["id"], "non-esiste"]})
        self.assertEqual(r.stato, 200, r)
        self.assertEqual({x["id"] for x in r.json["eliminati"]}, {a["id"], b["id"]})
        self.assertEqual(r.json["mancanti"], ["non-esiste"])
        self.assertTrue(all(isinstance(x["trash_id"], int) for x in r.json["eliminati"]))
        self.assertEqual(self.ids_agenda() & {a["id"], b["id"], c["id"]}, {c["id"]})
        cestino = {v["id"] for v in self.s.get("/api/trash").json}
        self.assertLessEqual({x["trash_id"] for x in r.json["eliminati"]}, cestino)

    def test_2_annulla_rimette_tutto_com_era(self):
        """«Annulla»: tutti gli eventi tornano, con gli stessi dati e lo stesso gruppo."""
        a = self.nuovo("Con gruppo", group_id="gprova12345", notes="appunti", location="Aula 5")
        b = self.nuovo("Senza gruppo")
        r = self.s.post("/api/agenda/eventi/elimina", {"ids": [a["id"], b["id"]]}).json
        t = [x["trash_id"] for x in r["eliminati"]]
        rip = self.s.post("/api/agenda/eventi/ripristina", {"trash_ids": t})
        self.assertEqual((rip.stato, rip.json["ripristinati"], rip.json["errori"]), (200, 2, []))
        tornato = self.s.get(f"/api/events/{a['id']}").json
        self.assertEqual((tornato["title"], tornato["notes"], tornato["location"], tornato["group_id"]),
                         ("Con gruppo", "appunti", "Aula 5", "gprova12345"))
        self.assertIn(b["id"], self.ids_agenda())
        # un secondo «Annulla» (già rimessi) non rompe: segnala l'errore e non cambia niente
        again = self.s.post("/api/agenda/eventi/ripristina", {"trash_ids": t})
        self.assertEqual((again.stato, again.json["ripristinati"], len(again.json["errori"])), (200, 0, 2))

    def test_3_richieste_sbagliate(self):
        """Elenchi vuoti, tipi sbagliati, doppioni e più di 500 eventi: errore chiaro, e non si elimina niente."""
        x = self.nuovo("Resta")
        for corpo in ({}, {"ids": []}, {"ids": "abc"}, {"ids": [1, 2]}, {"ids": [None]}, {"ids": [x["id"], 5]}):
            with self.subTest(corpo=corpo):
                self.assertEqual(self.s.post("/api/agenda/eventi/elimina", corpo).stato, 400)
        self.assertIn(x["id"], self.ids_agenda())
        troppi = self.s.post("/api/agenda/eventi/elimina", {"ids": [f"id{i}" for i in range(501)]})
        self.assertEqual(troppi.stato, 400)
        self.assertIn("500", troppi.json["error"])
        # lo stesso id due volte conta una volta sola
        d = self.nuovo("Doppio")
        r = self.s.post("/api/agenda/eventi/elimina", {"ids": [d["id"], d["id"]]}).json
        self.assertEqual(len(r["eliminati"]), 1)
        for corpo in ({}, {"trash_ids": []}, {"trash_ids": ["1"]}, {"trash_ids": [True]}, {"trash_ids": list(range(501))}):
            with self.subTest(corpo=corpo):
                self.assertEqual(self.s.post("/api/agenda/eventi/ripristina", corpo).stato, 400)

    def test_4_cinquecento_eventi_in_una_volta(self):
        """Il tetto della selezione manuale è 500: tanti eventi insieme vanno nel cestino e tornano con «Annulla»."""
        dati = {"app": "life-suite", "events": [{"id": f"mass{i:04d}", **ev(f"Massa {i}", f"2027-01-{1 + i % 28:02d}")} for i in range(500)]}
        self.assertEqual(self.s.post("/api/import", {"data": dati, "mode": "merge"}).stato, 200)
        ids = [f"mass{i:04d}" for i in range(500)]
        r = self.s.post("/api/agenda/eventi/elimina", {"ids": ids})
        self.assertEqual((r.stato, len(r.json["eliminati"])), (200, 500))
        self.assertFalse(self.ids_agenda() & set(ids))
        rip = self.s.post("/api/agenda/eventi/ripristina", {"trash_ids": [x["trash_id"] for x in r.json["eliminati"]]})
        self.assertEqual(rip.json["ripristinati"], 500)
        self.assertTrue(set(ids) <= self.ids_agenda())

    def test_5_un_evento_di_un_esame_torna_collegato(self):
        """Un evento legato a un esame, eliminato e rimesso, resta legato; se l'esame nel frattempo è nel cestino non torna a metà."""
        c = self.s.post("/api/courses", {"name": "Fisica prova"}).json
        e = self.nuovo("Lezione", course_id=c["id"])
        t = self.s.post("/api/agenda/eventi/elimina", {"ids": [e["id"]]}).json["eliminati"][0]["trash_id"]
        self.assertEqual(self.s.post("/api/agenda/eventi/ripristina", {"trash_ids": [t]}).json["ripristinati"], 1)
        self.assertEqual(self.s.get(f"/api/events/{e['id']}").json["course_id"], c["id"])


class Gruppi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome=cls.__name__)

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def test_1_il_gruppo_si_salva_e_si_elenca(self):
        """Gli eventi con lo stesso group_id si ritrovano insieme, in ordine di data; un id strano non entra."""
        for i, g in enumerate(["gaaa111", "gaaa111", "gbbb222"]):
            self.s.post("/api/events", ev(f"E{i}", f"2026-12-{20 - i:02d}", group_id=g))
        r = self.s.get("/api/agenda/gruppo/gaaa111").json
        self.assertEqual((r["totale"], [e["title"] for e in r["eventi"]]), (2, ["E1", "E0"]))
        self.assertEqual(self.s.get("/api/agenda/gruppo/nessuno").json["totale"], 0)
        self.assertEqual(self.s.get("/api/agenda/gruppo/..%2Fx").json["totale"], 0)
        for cattivo in ("a b", "x" * 41, "<script>", "g/1", ""):
            e = self.s.post("/api/events", ev("Strano", group_id=cattivo)).json
            self.assertIsNone(e["group_id"], cattivo)

    def test_2_la_modifica_di_un_evento_non_toglie_il_gruppo(self):
        e = self.s.post("/api/events", ev("Da modificare", group_id="gmod123")).json
        r = self.s.put(f"/api/events/{e['id']}", {"title": "Nuovo titolo"}).json
        self.assertEqual((r["title"], r["group_id"]), ("Nuovo titolo", "gmod123"))

    def test_3_l_importazione_forma_un_gruppo(self):
        """«Unisci»: gli eventi nuovi senza gruppo ricevono lo stesso gruppo; quelli che il file già raggruppa lo tengono;
        un evento solo non fa un gruppo; un evento già presente non cambia gruppo."""
        gia = self.s.post("/api/events", ev("Già qui", group_id="gvecchio1")).json
        dati = {"app": "life-suite", "events": [
            {"id": "imp0000001", **ev("Uno")}, {"id": "imp0000002", **ev("Due")},
            {"id": "imp0000003", **ev("Tre", group_id="gdelfile1")}, {"id": "imp0000004", **ev("Quattro", group_id="gdelfile1")}]}
        self.assertEqual(self.s.post("/api/import", {"data": dati, "mode": "merge"}).stato, 200)
        g = lambda i: self.s.get(f"/api/events/{i}").json["group_id"]
        self.assertTrue(g("imp0000001") and g("imp0000001") == g("imp0000002"))
        self.assertEqual((g("imp0000003"), g("imp0000004")), ("gdelfile1", "gdelfile1"))
        self.assertEqual(g(gia["id"]), "gvecchio1")
        self.assertEqual(self.s.get(f"/api/agenda/gruppo/{g('imp0000001')}").json["totale"], 2)
        # un solo evento nuovo: niente gruppo
        self.s.post("/api/import", {"data": {"app": "life-suite", "events": [{"id": "imp0000009", **ev("Solo")}]}, "mode": "merge"})
        self.assertIsNone(g("imp0000009"))

    def test_4_un_file_vecchio_non_toglie_il_gruppo_a_un_evento_aggiornato(self):
        """Un evento già qui, aggiornato da un file senza gruppo, tiene il gruppo che aveva."""
        e = self.s.post("/api/events", ev("Aggiornabile", group_id="gtieni1")).json
        nuovo = {**e, "title": "Aggiornato", "updated_at": "2099-01-01T00:00:00"}
        nuovo.pop("group_id")
        self.s.post("/api/import", {"data": {"app": "life-suite", "events": [nuovo]}, "mode": "merge"})
        r = self.s.get(f"/api/events/{e['id']}").json
        self.assertEqual((r["title"], r["group_id"]), ("Aggiornato", "gtieni1"))


CORSI = [{"id": "f1", "name": "Fisica I"}, {"id": "f2", "name": "Fisica II"}, {"id": "an", "name": "Analisi matematica II"}]


def e(i, titolo, data, cat="Studio", corso=None, start="09:00"):
    return {"id": i, "title": titolo, "date": data, "start": start, "end": "10:00", "all_day": 0, "category": cat,
            "course_id": corso, "group_id": None}


EVENTI = [e("1", "Studio Fisica II: cinematica", "2026-12-20", corso="f2"), e("2", "Studio Fisica II: dinamica", "2026-12-22", corso="f2"),
          e("3", "Studio Analisi: integrali", "2026-12-21", corso="an"), e("4", "Dentista", "2026-12-21", cat="Salute"),
          e("5", "Lezione Fisica I", "2027-01-10", cat="Università", corso="f1")]


class Criteri(unittest.TestCase):
    """cerca_eventi: l'AI dà solo criteri; l'app trova gli eventi (non elimina niente)."""

    def cerca(self, criteri, **kw):
        return A.cerca_eventi(criteri, EVENTI, CORSI, **kw)

    def ids(self, criteri, **kw):
        return [x["id"] for x in self.cerca(criteri, **kw)["eventi"]]

    def test_criteri_singoli_e_insieme(self):
        self.assertEqual(self.ids({"esame": "Fisica II"}), ["1", "2"])
        self.assertEqual(self.ids({"esame": "fisica 2"}), ["1", "2"])
        self.assertEqual(self.ids({"titolo": "studio"}), ["1", "3", "2"])           # in ordine di data
        self.assertEqual(self.ids({"titolo": "Fisica studio"}), ["1", "2"])         # tutte le parole
        self.assertEqual(self.ids({"categoria": "salute"}), ["4"])
        self.assertEqual(self.ids({"dal": "2026-12-21", "al": "2026-12-22"}), ["3", "4", "2"])
        self.assertEqual(self.ids({"esame": "Fisica II", "dal": "2026-12-21"}), ["2"])
        self.assertEqual(self.ids({"giorno": "2026-12-21"}), ["3", "4"])
        self.assertEqual(self.ids({"dal": "2026-12-22", "al": "2026-12-20"}), ["1", "3", "4", "2"])   # estremi scambiati

    def test_alias_dei_modelli_piccoli(self):
        self.assertEqual(self.ids({"corso": "Analisi 2", "da": "2026-12-01", "a": "2026-12-31"}), ["3"])
        self.assertEqual(self.ids({"title": "dentista"}), ["4"])

    def test_non_trova_niente(self):
        """Criteri che non trovano niente: elenco vuoto, totale 0 (e un esame inesistente lo dice)."""
        r = self.cerca({"titolo": "zzz"})
        self.assertEqual((r["eventi"], r["totale"]), ([], 0))
        r = self.cerca({"esame": "Chimica organica"})
        self.assertEqual((r["eventi"], r["totale"]), ([], 0))
        self.assertIn("Chimica organica", r["nota"])
        self.assertEqual(self.ids({"dal": "2030-01-01"}), [])

    def test_senza_criteri_non_si_cerca(self):
        """Niente criteri (o solo «ambito: tutto») = errore: l'AI non può proporre «tutta l'agenda»."""
        for c in ({}, {"ambito": "tutto"}, {"titolo": ""}, {"esame": "  "}, {"foo": "bar"}, [], "tutti", None):
            with self.subTest(c=c):
                with self.assertRaises(ValueError):
                    self.cerca(c)

    def test_date_sbagliate(self):
        for c in ({"dal": "domani"}, {"dal": "2026-13-45"}, {"al": "2026-02-30"}, {"dal": "20/12/2026"}):
            with self.subTest(c=c):
                with self.assertRaises(ValueError):
                    self.cerca(c)

    def test_il_tutor_cerca_solo_nel_suo_esame(self):
        """Dal tutor di Fisica II: di base solo i suoi eventi; se l'AI nomina un altro esame o dice ambito «tutto», no."""
        self.assertEqual(self.ids({"titolo": "studio"}, corso_ambito="f2"), ["1", "2"])
        self.assertIn("questo esame", self.cerca({"titolo": "studio"}, corso_ambito="f2")["nota"])
        self.assertEqual(self.ids({"titolo": "studio", "ambito": "tutto"}, corso_ambito="f2"), ["1", "3", "2"])
        self.assertEqual(self.ids({"esame": "Analisi 2"}, corso_ambito="f2"), ["3"])
        self.assertEqual(self.ids({"titolo": "studio"}), ["1", "3", "2"])            # l'Assistente cerca ovunque

    def test_tetto_di_100(self):
        """Più di 100 eventi trovati: se ne mostrano 100 (i più vicini nel tempo) e il totale dice quanti sono davvero."""
        molti = [e(str(i), f"Ripasso {i}", (datetime.date(2027, 1, 1) + datetime.timedelta(days=i)).isoformat()) for i in range(250)]
        r = A.cerca_eventi({"titolo": "ripasso"}, molti, CORSI)
        self.assertEqual((len(r["eventi"]), r["totale"]), (100, 250))
        self.assertEqual(r["eventi"][0]["id"], "0")
        self.assertEqual(len(A.cerca_eventi({"titolo": "ripasso"}, molti[:100], CORSI)["eventi"]), 100)
        self.assertEqual(A.cerca_eventi({"titolo": "ripasso"}, molti[:101], CORSI)["totale"], 101)


class CercaDalServer(unittest.TestCase):
    """POST /api/agenda/eventi/cerca: trova, ma non cambia niente."""

    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome=cls.__name__)

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def test_cerca_non_elimina(self):
        c = self.s.post("/api/courses", {"name": "Analisi prova"}).json
        for i in range(3):
            self.s.post("/api/events", ev(f"Ripasso {i}", course_id=c["id"]))
        self.s.post("/api/events", ev("Altro"))
        prima = len(self.s.get("/api/events").json)
        r = self.s.post("/api/agenda/eventi/cerca", {"criteri": {"titolo": "ripasso"}})
        self.assertEqual((r.stato, r.json["totale"], len(r.json["eventi"])), (200, 3, 3))
        self.assertEqual(r.json["eventi"][0]["course"], "Analisi prova")
        self.assertEqual(len(self.s.get("/api/events").json), prima)
        self.assertEqual(len(self.s.get("/api/trash").json), 0)
        # dal tutor di un esame (corso_id): solo i suoi eventi; un corso_id inventato si ignora
        self.assertEqual(self.s.post("/api/agenda/eventi/cerca", {"criteri": {"titolo": "o"}, "corso_id": c["id"]}).json["totale"], 3)
        self.assertEqual(self.s.post("/api/agenda/eventi/cerca", {"criteri": {"titolo": "altro"}, "corso_id": c["id"]}).json["totale"], 0)
        self.assertEqual(self.s.post("/api/agenda/eventi/cerca", {"criteri": {"titolo": "altro"}, "corso_id": "inventato"}).json["totale"], 1)

    def test_criteri_sbagliati_sono_un_errore_chiaro(self):
        for corpo in ({}, {"criteri": {}}, {"criteri": "tutto"}, {"criteri": {"dal": "ieri"}}, {"criteri": {"ambito": "tutto"}}):
            with self.subTest(corpo=corpo):
                r = self.s.post("/api/agenda/eventi/cerca", corpo)
                self.assertEqual(r.stato, 400, r)


class Documenti(unittest.TestCase):
    """La regola «l'AI non elimina mai, anche se l'ordine viene da un PDF» sta scritta in SECURITY.md (e nel LEGGIMI)."""

    def test_security_md(self):
        import os
        radice = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        sec = " ".join(open(os.path.join(radice, "SECURITY.md"), encoding="utf-8").read().split())     # senza gli a capo
        self.assertIn("L'AI non elimina mai niente da sola", sec)
        for parola in ("PDF", "100 eventi", "stessa scheda", "cestino"):
            self.assertIn(parola, sec)
        self.assertIn("non elimina mai niente da sola", open(os.path.join(radice, "LEGGIMI.md"), encoding="utf-8").read())


if __name__ == "__main__":
    unittest.main()
