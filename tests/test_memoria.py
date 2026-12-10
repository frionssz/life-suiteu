"""memoria.py: schede, ripasso FSRS, annulla, giorno di studio."""
import datetime, os, unittest

import aiuti
import db
import memoria

CFG = {"nuove_al_giorno": 20, "ritenzione": 0.9, "max_intervallo": 365}


class Fsrs(unittest.TestCase):
    def test_scheda_nuova(self):
        p = memoria.preview({"id": "a", "srs_state": "nuova"}, "2026-12-01", CFG)
        self.assertEqual(p["1"], 0)                          # «Di nuovo»: ancora oggi
        self.assertTrue(0 < p["2"] <= p["3"] < p["4"], p)    # Difficile ≤ Bene < Facile

    def test_intervalli_crescono_con_bene(self):
        c, day = {"id": "b", "srs_state": "nuova"}, datetime.date(2026, 1, 1)
        ivl = []
        for _ in range(6):
            new = memoria.schedule(c, 3, day.isoformat(), CFG)
            c.update(new)
            ivl.append(new["ivl"])
            day = datetime.date.fromisoformat(new["due"])
        self.assertEqual(ivl, sorted(ivl))
        self.assertGreater(ivl[-1], 30)
        self.assertEqual(c["reps"], 6)

    def test_dimenticata_torna_oggi_e_conta_un_errore(self):
        c = {"id": "c", "srs_state": "ripasso", "stability": 20, "difficulty": 5, "ivl": 20, "reps": 4, "lapses": 0,
             "last_review": "2026-11-10"}
        new = memoria.schedule(c, 1, "2026-11-30", CFG)
        self.assertEqual((new["ivl"], new["srs_state"], new["lapses"], new["due"]), (0, "reimparo", 1, "2026-11-30"))
        self.assertLess(new["stability"], 20)

    def test_tetto_massimo(self):
        c = {"id": "d", "srs_state": "ripasso", "stability": 5000, "difficulty": 1, "ivl": 300, "reps": 10,
             "last_review": "2026-01-01"}
        p = memoria.preview(c, "2026-12-01", {**CFG, "max_intervallo": 100})
        self.assertTrue(all(v <= 100 for v in p.values()), p)

    def test_giorno_di_studio_alle_4(self):
        self.assertEqual(memoria.study_day(datetime.datetime(2026, 12, 2, 3, 59)), "2026-12-01")
        self.assertEqual(memoria.study_day(datetime.datetime(2026, 12, 2, 4, 0)), "2026-12-02")

    def test_impostazioni_ripulite(self):
        self.assertEqual(memoria.clean_settings({"nuove_al_giorno": 9999, "ritenzione": 2, "max_intervallo": "x"}),
                         {"nuove_al_giorno": 500, "ritenzione": 0.97, "max_intervallo": 365})
        self.assertEqual(memoria.clean_settings(None), memoria.DEFAULTS)

    def test_testo_semplice_tiene_le_formule(self):
        self.assertEqual(memoria._plain("**Somma** $\\sum_n a_n$ e _b_"), "Somma $\\sum_n a_n$ e b")


class Schede(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("memoria")
        self.c = db.insert("courses", {"name": "Fisica"})

    def test_crea_valuta_annulla(self):
        s = memoria.create_card({"course_id": self.c["id"], "kind": "domanda", "front": "Che cos'è la forza?", "back": "F=ma",
                                 "tags": "dinamica, #newton, Dinamica"})
        self.assertEqual(s["title"], "Che cos'è la forza?")
        self.assertEqual(s["tags"], ["dinamica", "newton"])
        self.assertEqual(s["status"], "nuova")
        r = memoria.review(s["id"], 3)
        self.assertEqual(r["card"]["srs_state"], "ripasso")
        self.assertEqual(memoria.summary()["fatti_oggi"], 1)
        back = memoria.undo(r["review_id"])
        self.assertEqual((back["srs_state"], back["reps"], back["due"]), ("nuova", 0, None))
        with self.assertRaises(KeyError):
            memoria.undo(r["review_id"])

    def test_si_annulla_solo_l_ultimo_voto(self):
        s = memoria.create_card({"course_id": self.c["id"], "title": "Energia"})
        r1 = memoria.review(s["id"], 1)
        memoria.review(s["id"], 3)
        with self.assertRaises(ValueError):
            memoria.undo(r1["review_id"])

    def test_errori_chiari(self):
        with self.assertRaises(ValueError):
            memoria.create_card({"course_id": "inesistente", "title": "x"})
        with self.assertRaises(ValueError):
            memoria.create_card({"course_id": self.c["id"], "title": "  "})
        s = memoria.create_card({"course_id": self.c["id"], "title": "ok"})
        for voto in (0, 5, "x", None):
            with self.assertRaises(ValueError):
                memoria.review(s["id"], voto)

    def test_molte_insieme_senza_doppioni(self):
        made, skipped = memoria.create_batch(self.c["id"], [
            {"front": "Che cos'è un vettore?", "back": "…"}, {"front": "che cos'è un  VETTORE?", "back": "doppione"},
            {"title": "Momento"}, "non un oggetto", {"title": ""}])
        self.assertEqual((len(made), skipped), (2, 2))   # gli elementi che non sono schede si ignorano

    def test_scheda_spostata_porta_le_sue_valutazioni(self):
        """M14: spostando una scheda in un altro esame le sue valutazioni restavano sul vecchio (il limite delle nuove di
        oggi, le statistiche e la serie di ogni esame sbagliati)."""
        altro = db.insert("courses", {"name": "Chimica"})
        x = memoria.create_card({"course_id": self.c["id"], "title": "Da spostare"})
        memoria.review(x["id"], 3)
        day = memoria.study_day()
        self.assertEqual(memoria._introduced_today(day), {self.c["id"]: 1})
        memoria.update_card(x["id"], {"course_id": altro["id"]})
        self.assertEqual(memoria._introduced_today(day), {altro["id"]: 1})
        self.assertEqual(memoria.stats(self.c["id"])["serie"]["giorni"], 0)
        self.assertEqual(memoria.stats(altro["id"])["serie"]["giorni"], 1)
        # senza cambiare esame le valutazioni restano dove sono
        memoria.update_card(x["id"], {"title": "Spostata"})
        self.assertEqual(memoria._introduced_today(day), {altro["id"]: 1})

    def test_scheda_sospesa_non_si_valuta(self):
        """M13: una scheda sospesa si valutava lo stesso (dal Richiamo di un palazzo)."""
        x = memoria.create_card({"course_id": self.c["id"], "title": "Sospesa"})
        memoria.update_card(x["id"], {"suspended": True})
        with self.assertRaises(ValueError):
            memoria.review(x["id"], 3)
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM card_reviews").fetchone()[0], 0)
        memoria.update_card(x["id"], {"suspended": False})
        memoria.review(x["id"], 3)

    def test_sessione_e_limite_delle_nuove(self):
        db.set_setting("memoria", {"nuove_al_giorno": 3})
        for i in range(5):
            memoria.create_card({"course_id": self.c["id"], "title": f"Scheda {i}"})
        self.assertEqual(len(memoria.session()["cards"]), 3)
        self.assertEqual(memoria.summary()["esami"][self.c["id"]]["nuove_oggi"], 3)

    def test_ricerca_con_caratteri_speciali(self):
        memoria.create_card({"course_id": self.c["id"], "title": "100% di_resa"})
        memoria.create_card({"course_id": self.c["id"], "title": "altro"})
        self.assertEqual(memoria.list_cards({"q": "100%"})["total"], 1)
        self.assertEqual(memoria.list_cards({"q": "_"})["total"], 1)
        self.assertEqual(memoria.list_cards({"limit": "x"})["limit"], 100)


class Collegamenti(unittest.TestCase):
    """Fase 2: [[Titolo]] nel testo, «Collega» a mano, «Collegata da», grafo locale, cestino e rinomina."""
    def setUp(self):
        aiuti.db_nuovo("collegamenti")
        self.a = db.insert("courses", {"name": "Analisi"})
        self.f = db.insert("courses", {"name": "Fisica"})

    def nuova(self, titolo, corso=None, **kw):
        return memoria.create_card({"course_id": (corso or self.a)["id"], "title": titolo, **kw})

    def uscenti(self, cid):
        return sorted((x["title"], tuple(sorted(x["how"]))) for x in memoria.links_of(cid)["uscenti"])

    def test_titolo_nel_testo_e_collegata_da(self):
        fub = self.nuova("Teorema di Fubini")
        pol = self.nuova("Coordinate polari", content="Si usa con [[teorema di  fubini]] e con [[Jacobiano]].")
        self.assertEqual(self.uscenti(pol["id"]), [("Teorema di Fubini", ("testo",))])   # maiuscole e spazi non contano
        L = memoria.links_of(pol["id"])
        self.assertEqual(L["wiki"], {"teorema di fubini": fub["id"], "Jacobiano": None})  # Jacobiano: ancora da creare
        self.assertEqual([x["title"] for x in memoria.links_of(fub["id"])["entranti"]], ["Coordinate polari"])

    def test_la_scheda_nuova_chiude_i_collegamenti_in_attesa(self):
        pol = self.nuova("Coordinate polari", essence="Serve lo [[Jacobiano]]")
        self.assertEqual(self.uscenti(pol["id"]), [])
        jac = self.nuova("Jacobiano")
        self.assertEqual(self.uscenti(pol["id"]), [("Jacobiano", ("testo",))])
        self.assertEqual(memoria.links_of(pol["id"])["wiki"], {"Jacobiano": jac["id"]})

    def test_prima_lo_stesso_esame_poi_gli_altri(self):
        fis = self.nuova("Lavoro", corso=self.f)
        ana = self.nuova("Lavoro")
        x = self.nuova("Integrale di linea", content="[[Lavoro]]")
        self.assertEqual(memoria.links_of(x["id"])["wiki"]["Lavoro"], ana["id"])
        y = self.nuova("Forza conservativa", corso=self.f, content="[[Lavoro]]")
        self.assertEqual(memoria.links_of(y["id"])["wiki"]["Lavoro"], fis["id"])
        z = self.nuova("Energia", corso=self.f, content="[[Integrale di linea]]")    # anche tra esami diversi
        self.assertEqual(self.uscenti(z["id"]), [("Integrale di linea", ("testo",))])

    def test_rinominare_aggiorna_chi_la_cita(self):
        fub = self.nuova("Fubini")
        pol = self.nuova("Polari", content="Vedi [[fubini]] e ancora [[Fubini]].")
        memoria.update_card(fub["id"], {"title": "Teorema di Fubini"})
        self.assertEqual(db.get_row("cards", pol["id"])["content"], "Vedi [[Teorema di Fubini]] e ancora [[Teorema di Fubini]].")
        self.assertEqual(self.uscenti(pol["id"]), [("Teorema di Fubini", ("testo",))])

    def test_togliere_il_titolo_dal_testo_toglie_il_collegamento(self):
        self.nuova("Fubini")
        pol = self.nuova("Polari", content="[[Fubini]]")
        memoria.update_card(pol["id"], {"content": "niente"})
        self.assertEqual(self.uscenti(pol["id"]), [])

    def test_collega_a_mano_e_togli_dal_cestino(self):
        a, b = self.nuova("A"), self.nuova("B", corso=self.f)
        memoria.add_link(a["id"], b["id"])
        memoria.add_link(a["id"], b["id"])                      # due volte: uno solo
        self.assertEqual(self.uscenti(a["id"]), [("B", ("manuale",))])
        with self.assertRaises(ValueError):
            memoria.add_link(a["id"], a["id"])
        with self.assertRaises(KeyError):
            memoria.add_link(a["id"], "nonesiste")
        tid = memoria.remove_link(a["id"], b["id"])
        self.assertEqual(self.uscenti(a["id"]), [])
        self.assertIn("«A» → «B»", [t["label"] for t in db.list_trash()])
        db.restore_trash(tid)
        self.assertEqual(self.uscenti(a["id"]), [("B", ("manuale",))])
        with self.assertRaises(KeyError):                      # quelli scritti nel testo si tolgono dal testo
            memoria.remove_link(self.nuova("C", content="[[A]]")["id"], a["id"])

    def test_scheda_nel_cestino_con_i_suoi_collegamenti(self):
        a = self.nuova("A")
        b = self.nuova("B", content="[[A]]")
        memoria.add_link(a["id"], b["id"])
        tid = db.soft_delete("cards", a["id"])
        self.assertEqual(memoria.links_of(b["id"])["uscenti"], [])
        self.assertEqual(memoria.links_of(b["id"])["wiki"], {"A": None})
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM card_links").fetchone()[0], 0)
        db.restore_trash(tid)
        self.assertEqual(self.uscenti(b["id"]), [("A", ("testo",))])
        self.assertEqual(self.uscenti(a["id"]), [("B", ("manuale",))])

    def test_ripristino_con_un_collegamento_verso_una_scheda_che_non_c_e_piu(self):
        a, b = self.nuova("A"), self.nuova("B")
        memoria.add_link(a["id"], b["id"])
        t1 = db.soft_delete("cards", a["id"])
        db.soft_delete("cards", b["id"])
        db.restore_trash(t1)                                   # B è ancora nel cestino: il collegamento non torna
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM card_links").fetchone()[0], 0)

    def test_esame_nel_cestino_porta_via_i_collegamenti_con_gli_altri_esami(self):
        a = self.nuova("Lavoro")
        x = self.nuova("Energia", corso=self.f, content="[[Lavoro]]")
        tid = db.soft_delete("courses", self.a["id"])
        self.assertEqual(memoria.links_of(x["id"])["uscenti"], [])
        db.restore_trash(tid)
        self.assertEqual([y["id"] for y in memoria.links_of(x["id"])["uscenti"]], [a["id"]])

    def test_grafo_locale_uno_e_due_livelli(self):
        c = self.nuova("Centro")
        v = [self.nuova(f"Vicina {i}", content="[[Centro]]") for i in range(3)]
        lontana = self.nuova("Lontana", content="[[Vicina 0]]")
        g1 = memoria.graph(c["id"], 1)
        self.assertEqual(sorted((n["title"], n["lvl"]) for n in g1["nodes"]),
                         [("Centro", 0), ("Vicina 0", 1), ("Vicina 1", 1), ("Vicina 2", 1)])
        self.assertEqual(len(g1["edges"]), 3)
        g2 = memoria.graph(c["id"], 2)
        n = {x["title"]: x for x in g2["nodes"]}
        self.assertEqual((n["Lontana"]["lvl"], n["Lontana"]["parent"]), (2, v[0]["id"]))
        self.assertEqual(len(g2["edges"]), 4)
        self.assertFalse(g2["more"])
        piccolo = memoria.graph(c["id"], 2, limit=3)
        self.assertEqual((len(piccolo["nodes"]), piccolo["more"]), (3, True))
        self.assertIn(lontana["id"], [x["id"] for x in g2["nodes"]])

    def test_elenco_conta_i_collegamenti(self):
        a = self.nuova("A")
        self.nuova("B", content="[[A]]")
        items = {x["title"]: x["n_links"] for x in memoria.list_cards({})["items"]}
        self.assertEqual(items, {"A": 1, "B": 1})

    def test_titoli_e_candidati(self):
        self.nuova("Serie di Fourier")
        self.nuova("Fourier, trasformata", corso=self.f)
        self.nuova("100% resa")
        t = memoria.titles(self.f["id"], "fourier")
        self.assertEqual([x["title"] for x in t], ["Fourier, trasformata", "Serie di Fourier"])  # prima l'esame dato
        self.assertEqual(len(memoria.titles(None, "%")), 1)
        self.assertEqual(len(memoria.titles(None, "", limit="x")), 3)
        cand = memoria.link_candidates(self.a["id"], [memoria.titles(None, "100")[0]["id"]])
        self.assertEqual([x["title"] for x in cand], ["Serie di Fourier"])

    def test_titolo_senza_doppie_parentesi(self):
        self.assertEqual(self.nuova("Insieme [[a,b]]")["title"], "Insieme ((a,b))")      # M11: «[» e «]» diventano parentesi tonde

    def test_mappa_salvata_come_schede_si_collega(self):
        made, _ = memoria.create_batch(self.a["id"], [{"title": "Integrali"}, {"title": "Fubini", "content": "Fa parte di [[Integrali]]."}])
        self.assertEqual(self.uscenti(made[1]["id"]), [("Integrali", ("testo",))])

    def test_esportazione_e_importazione(self):
        a = self.nuova("A")
        self.nuova("B", content="[[A]]")
        ex = db.export_all()
        self.assertEqual(len(ex["card_links"]), 1)
        aiuti.db_nuovo("collegamenti-import")
        db.import_all(ex, "merge")
        self.assertEqual([x["title"] for x in memoria.links_of(a["id"])["entranti"]], ["B"])


# ------------------------------------------------------------------------------------------------ controllo 2
class ConteggiEDate(unittest.TestCase):
    """Controllo 2: conteggi coerenti tra statistiche, riassunto e sessione; serie di giorni; il cambio dell'ora."""

    def setUp(self):
        aiuti.db_nuovo("conteggi")
        self.c = db.insert("courses", {"name": "Fisica"})
        self.oggi = memoria.study_day()

    def scheda(self, titolo, **stato):
        s = memoria.create_card({"course_id": self.c["id"], "title": titolo})
        if stato:
            db.update("cards", s["id"], stato)
        return s

    def test_statistiche_riassunto_e_sessione_coerenti(self):
        dopo = memoria._add(self.oggi, 10)
        self.scheda("Nuova")
        self.scheda("Da ripassare", srs_state="ripasso", due=self.oggi, ivl=3, stability=3, difficulty=5)
        self.scheda("In corso", srs_state="ripasso", due=dopo, ivl=5, stability=5, difficulty=5)
        self.scheda("Padroneggiata", srs_state="ripasso", due=dopo, ivl=40, stability=40, difficulty=5)
        self.scheda("Sospesa", srs_state="ripasso", due=self.oggi, ivl=2, suspended=1)
        via = self.scheda("Nel cestino", srs_state="ripasso", due=self.oggi, ivl=2, stability=2, difficulty=5)
        db.soft_delete("cards", via["id"])
        st = memoria.stats(self.c["id"])
        self.assertEqual({k: st[k] for k in ("totale", "sospese", "nuove", "da_ripassare", "in_corso", "padroneggiate")},
                         {"totale": 5, "sospese": 1, "nuove": 1, "da_ripassare": 1, "in_corso": 1, "padroneggiate": 1})
        es = memoria.summary()["esami"][self.c["id"]]
        self.assertEqual((es["dovute"], es["nuove"], es["nuove_oggi"]), (1, 1, 1))
        self.assertEqual(sorted(x["title"] for x in memoria.session(self.c["id"])["cards"]), ["Da ripassare", "Nuova"])
        self.assertEqual(memoria.summary()["da_fare"], 2)

    def test_serie_di_giorni(self):
        s = self.scheda("Serie")
        for d in (0, 1, 2, 4):
            db.insert("card_reviews", {"card_id": s["id"], "course_id": self.c["id"], "rated_at": "x", "day": memoria._add(self.oggi, -d),
                                       "rating": 3, "mode": "schede", "is_new": 0, "ivl": 1, "prev": {}})
        self.assertEqual(memoria.streak(), {"giorni": 3, "oggi": True})
        db.conn().execute("DELETE FROM card_reviews WHERE day=?", (self.oggi,))
        self.assertEqual(memoria.streak(), {"giorni": 2, "oggi": False})      # oggi non ancora: vale la serie di ieri
        self.assertEqual(memoria.stats()["serie"]["giorni"], 2)

    def test_annulla_nella_notte_del_cambio_d_ora(self):
        """il 25 ottobre l'ora 2-3 si ripete: un voto delle 2:10 (dopo il cambio) sembra più vecchio di quello delle
        2:50 (prima) e «Annulla» rifiuta l'ultimo voto vero (o ne annulla uno più vecchio, rovinando la scheda)."""
        from unittest import mock
        s = self.scheda("Ora legale")
        ora = ["2026-10-25T02:50:00"]
        with mock.patch("db.now_iso", lambda: ora[0]):
            r1 = memoria.review(s["id"], 3)
            dopo_il_primo = {k: db.get_row("cards", s["id"])[k] for k in memoria.SRS_FIELDS}
            ora[0] = "2026-10-25T02:10:00"                 # 80 minuti dopo, ma l'orologio è tornato indietro di un'ora
            r2 = memoria.review(s["id"], 4)
        with self.assertRaises(ValueError, msg="il voto più vecchio non si deve poter annullare"):
            memoria.undo(r1["review_id"])
        back = memoria.undo(r2["review_id"])
        self.assertEqual({k: back[k] for k in memoria.SRS_FIELDS}, dopo_il_primo)


class CestinoDelleSchede(unittest.TestCase):
    """Controllo 2: valutazioni, immagini e collegamenti delle schede che passano dal cestino."""

    def setUp(self):
        aiuti.db_nuovo("cestino-schede")
        self.a = db.insert("courses", {"name": "Analisi"})
        self.f = db.insert("courses", {"name": "Fisica"})

    def nuova(self, titolo, corso=None, **kw):
        return memoria.create_card({"course_id": (corso or self.a)["id"], "title": titolo, **kw})

    def test_il_registro_dei_ripassi_resta(self):
        """M8 (scelta di Francesco, 3 dicembre 2026): lo studio fatto su schede poi eliminate conta ancora. Il registro dei
        ripassi resta anche se la scheda va nel cestino o viene eliminata per sempre: serie, «fatte oggi» ed esportazione."""
        x = self.nuova("Da eliminare")
        memoria.review(x["id"], 3)
        tid = db.soft_delete("cards", x["id"])
        db.restore_trash(tid)                                          # ripristinata: la sua storia c'è ancora
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM card_reviews WHERE card_id=?", (x["id"],)).fetchone()[0], 1)
        db.purge_trash(db.soft_delete("cards", x["id"]))
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM card_reviews WHERE card_id=?", (x["id"],)).fetchone()[0], 1)
        self.assertEqual(memoria.streak()["giorni"], 1)
        self.assertEqual(memoria.summary()["fatti_oggi"], 1)
        self.assertEqual(len(db.export_all()["card_reviews"]), 1)

    def test_immagine_sostituita_torna_dal_cestino(self):
        """M5: cambiando l'immagine di una scheda la vecchia va nel cestino; ripristinandola torna sulla scheda e quella
        nuova va nel cestino al suo posto (prima restava la nuova e la vecchia diventava un file che nessuno usa)."""
        x = self.nuova("Con immagine")
        PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
        a = memoria.set_image(x["id"], PNG, ("png", "image/png"))[0]["image"]
        _, tid = memoria.set_image(x["id"], PNG + b"b", ("png", "image/png"))
        b = db.get_row("cards", x["id"])["image"]
        db.restore_trash(tid)
        self.assertEqual(db.get_row("cards", x["id"])["image"], a, "l'immagine ripristinata non è tornata sulla scheda")
        voce = [t for t in db.list_trash() if t["kind"] == "memimg"]
        self.assertEqual(len(voce), 1)
        self.assertTrue(os.path.isfile(db.mem_path(b, trash=True)) and not os.path.exists(db.mem_path(b)))
        db.restore_trash(voce[0]["id"])                                # e si può tornare alla nuova
        self.assertEqual(db.get_row("cards", x["id"])["image"], b)
        # scheda nel cestino: la sua immagine sostituita non torna da sola (resta nel cestino, con il motivo)
        _, t2 = memoria.set_image(x["id"], PNG + b"c", ("png", "image/png"))
        db.soft_delete("cards", x["id"])
        with self.assertRaises(ValueError) as e:
            db.restore_trash(t2)
        self.assertIn("Ripristina prima la scheda «Con immagine»", str(e.exception))
        self.assertTrue(any(t["id"] == t2 for t in db.list_trash()))

    def test_collegamento_a_mano_dopo_due_ripristini(self):
        """M7: A collegata a mano a B; elimini A e poi B, ripristini A e poi B: il collegamento resta nel cestino «in
        attesa» e torna con B (prima era perso per sempre)."""
        A, B = self.nuova("A"), self.nuova("B")
        memoria.add_link(A["id"], B["id"])
        ta, tb = db.soft_delete("cards", A["id"]), db.soft_delete("cards", B["id"])
        db.restore_trash(ta)
        self.assertIn("«A» → «B» (torna con l'altra scheda)", [t["label"] for t in db.list_trash()])
        db.restore_trash(tb)
        self.assertEqual([x["title"] for x in memoria.links_of(A["id"])["uscenti"]], ["B"])
        self.assertEqual(db.list_trash(), [])

    def test_titolo_doppio_dopo_l_eliminazione(self):
        """due schede «Foo» (Analisi e Fisica) e Z con [[Foo]]: eliminata quella di Analisi, Z non si collega
        all'altra finché non la risalvi (collegate da e grafo di quella di Fisica restano senza Z)."""
        A, B = self.nuova("Foo"), self.nuova("Foo", corso=self.f)
        Z = self.nuova("Z", content="vedi [[Foo]]")
        self.assertEqual([x["id"] for x in memoria.links_of(Z["id"])["uscenti"]], [A["id"]])
        db.soft_delete("cards", A["id"])
        self.assertEqual([x["id"] for x in memoria.links_of(Z["id"])["uscenti"]], [B["id"]])

    def test_titolo_doppio_eliminando_un_esame_intero(self):
        """M9 con tanti titoli (un esame con più di 20 schede): chi citava [[Foo]] si ricollega all'altra «Foo»."""
        g = db.insert("courses", {"name": "Chimica"})
        A = self.nuova("Foo")
        for i in range(25):
            self.nuova(f"Altra {i}")
        B = self.nuova("Foo", corso=g)
        Z = self.nuova("Z", corso=self.f, content="vedi [[Foo]]")
        db.conn().execute("UPDATE cards SET created_at='2020-01-01T00:00:00' WHERE id=?", (A["id"],))   # A è la prima, senza dubbi
        memoria.sync_links(Z["id"])
        self.assertEqual([x["id"] for x in memoria.links_of(Z["id"])["uscenti"]], [A["id"]])
        db.soft_delete("courses", self.a["id"])
        self.assertEqual([x["id"] for x in memoria.links_of(Z["id"])["uscenti"]], [B["id"]])

    def test_immagine_importata_propria_o_non_valida(self):
        """X4: la scheda che torna con la sua immagine (re-importazione) la tiene; un percorso fuori da data/memoria no."""
        x = self.nuova("Mia")
        PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
        rel = memoria.set_image(x["id"], PNG, ("png", "image/png"))[0]["image"]
        db.import_all({"app": "life-suite", "cards": [{"id": x["id"], "course_id": self.a["id"], "title": "Mia", "image": rel},
                                                     {"id": "cattiva1", "course_id": self.a["id"], "title": "Cattiva", "image": "../../x.png"}]})
        self.assertEqual(db.get_row("cards", x["id"])["image"], rel)
        self.assertEqual(db.get_row("cards", "cattiva1")["image"], "")
        db.soft_delete("cards", "cattiva1")
        self.assertTrue(os.path.isfile(db.mem_path(rel)))

    def test_immagine_importata_che_punta_a_un_altra_scheda(self):
        """una scheda importata («Unisci») può indicare il file dell'immagine di un'altra scheda: eliminandola, il
        file dell'altra va nel cestino e l'altra resta senza immagine."""
        x = self.nuova("Mia")
        PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
        rel = memoria.set_image(x["id"], PNG, ("png", "image/png"))[0]["image"]
        db.import_all({"app": "life-suite", "cards": [{"id": "importata1", "course_id": self.a["id"], "title": "Importata", "image": rel}]})
        db.soft_delete("cards", "importata1")
        self.assertTrue(os.path.isfile(db.mem_path(rel)), "il file dell'immagine dell'altra scheda è finito nel cestino")


class MolteSchede(unittest.TestCase):
    """Controllo 2: con 5.000 schede (e una con 300 collegamenti) elenco, ricerca, ripasso e grafo restano veloci."""

    @classmethod
    def setUpClass(cls):
        aiuti.db_nuovo("molte-schede")
        cls.c = db.insert("courses", {"name": "Grande"})
        oggi = memoria.study_day()
        with db.tx():
            for i in range(5000):
                stato = {} if i % 3 else {"srs_state": "ripasso", "due": memoria._add(oggi, (i % 20) - 5), "ivl": 1 + i % 50,
                                          "stability": 1 + i % 50, "difficulty": 5}
                db.insert("cards", {"course_id": cls.c["id"], "title": f"Scheda {i}", "kind": "concetto",
                                    "essence": f"essenza $x^{i % 7}$", "tags": ["grande", f"t{i % 10}"], **stato}, rid=f"s{i:05d}")
            for i in range(1, 301):
                db.conn().execute("INSERT INTO card_links (id, src_id, dst_id, how, created_at, updated_at) VALUES (?,?,?,'manuale','x','x')",
                                  (f"l{i}", "s00000", f"s{i:05d}"))

    def tempo(self, nome, fn, tetto=1.0):
        import time
        t0 = time.perf_counter()
        r = fn()
        dt = time.perf_counter() - t0
        self.assertLess(dt, tetto, f"{nome}: {dt:.2f} s")
        return r

    def test_elenco_ricerca_ripasso_grafo(self):
        cid = self.c["id"]
        self.assertEqual(self.tempo("elenco", lambda: memoria.list_cards({}))["total"], 5000)
        self.tempo("ricerca", lambda: memoria.list_cards({"q": "Scheda 49"}))
        self.tempo("filtro per tag e stato", lambda: memoria.list_cards({"tag": "t3", "stato": "da_ripassare", "course_id": cid}))
        self.tempo("titoli per [[", lambda: memoria.titles(cid, "Sche", 8))
        self.tempo("sessione", lambda: memoria.session())
        self.tempo("riassunto", lambda: memoria.summary())
        self.tempo("statistiche", lambda: memoria.stats(cid))
        g = self.tempo("grafo a due livelli", lambda: memoria.graph("s00000", 2))
        self.assertTrue(g["more"])
        self.tempo("collegamenti", lambda: memoria.links_of("s00000"))
        self.tempo("nuova scheda (cerca chi la cita)", lambda: memoria.create_card({"course_id": cid, "title": "Nuova tra tante"}), 0.5)
        self.tempo("rinomina", lambda: memoria.update_card("s00001", {"title": "Rinominata"}), 0.5)



class TitoliEMaiuscole(unittest.TestCase):
    """M11 (fase 4): i [[collegamenti]] trovano i titoli con maiuscole accentate e spazi doppi (SQLite confronta solo le
    maiuscole ASCII); i titoli nuovi non hanno «[» «]» (non chiuderebbero il collegamento) e i vecchi non si riscrivono."""

    def setUp(self):
        aiuti.db_nuovo("titoli-m11")
        self.a = db.insert("courses", {"name": "Analisi"})

    def nuova(self, titolo, **kw):
        return memoria.create_card({"course_id": self.a["id"], "title": titolo, **kw})

    def test_maiuscola_accentata_e_spazi_doppi(self):
        k = self.nuova("Energia")
        db.update("cards", k["id"], {"title": "È la  legge di Ohm"})           # un titolo di prima: spazi doppi e «È»
        cit = self.nuova("Circuiti", content="Vedi [[è la legge di ohm]].")
        self.assertEqual([x["title"] for x in memoria.links_of(cit["id"])["uscenti"]], ["È la  legge di Ohm"])
        self.assertEqual(memoria.links_of(cit["id"])["wiki"], {"è la legge di ohm": k["id"]})

    def test_la_scheda_nuova_chiude_il_collegamento_con_la_maiuscola_accentata(self):
        cit = self.nuova("Citante", content="Vedi [[Èlettrico]] e [[Legge   di Gauss]].")
        self.assertEqual(memoria.links_of(cit["id"])["uscenti"], [])
        self.nuova("èlettrico")
        self.nuova("Legge di Gauss")
        self.assertEqual(sorted(x["title"] for x in memoria.links_of(cit["id"])["uscenti"]), ["Legge di Gauss", "èlettrico"])

    def test_titoli_nuovi_senza_parentesi_quadre_e_spazi_singoli(self):
        k = self.nuova("Vettori [R3]   e [[basi]]")
        self.assertEqual(k["title"], "Vettori (R3) e ((basi))")
        cit = self.nuova("Cita", content="[[Vettori (R3) e ((basi))]]")
        self.assertEqual([x["title"] for x in memoria.links_of(cit["id"])["uscenti"]], ["Vettori (R3) e ((basi))"])

    def test_un_titolo_che_esiste_gia_non_si_riscrive(self):
        k = self.nuova("Provvisorio")
        db.update("cards", k["id"], {"title": "Vecchio [x]  titolo"})
        memoria.update_card(k["id"], {"essence": "una frase"})                  # il titolo non cambia
        self.assertEqual(db.get_row("cards", k["id"])["title"], "Vecchio [x]  titolo")
        memoria.update_card(k["id"], {"title": "Nuovo [y]"})                    # cambiato a mano: pulito
        self.assertEqual(db.get_row("cards", k["id"])["title"], "Nuovo (y)")


if __name__ == "__main__":
    unittest.main()
