"""agenda_ai.py: l'agenda che vedono il tutor e l'Assistente (orizzonte, formato compatto, esami nominati, tetto di
lunghezza, data fino a cui l'AI vede), il riconoscimento dei nomi abbreviati e il contesto del tutor con gli altri esami."""
import datetime, unittest

import aiuti
import agenda_ai as A
import ai
import db

OGGI = datetime.date(2026, 12, 7)
CORSI = [{"id": "f1", "name": "Fisica I"}, {"id": "f2", "name": "Fisica II", "code": "01ABC"},
         {"id": "el", "name": "Elettronica applicata"}, {"id": "an", "name": "Analisi matematica II"},
         {"id": "fi", "name": "Fondamenti di informatica"}]
CATEGORIE = ["Università", "Studio", "Salute", "Personale", "Altro"]


def ev(giorni, titolo, start="09:00", end="11:00", **kw):
    """Un evento a «giorni» da OGGI."""
    return {"id": titolo, "title": titolo, "date": (OGGI + datetime.timedelta(days=giorni)).isoformat(),
            "start": start, "end": end, "all_day": 0 if start else 1, "category": kw.pop("category", "Università"),
            "priority": "media", "notes": kw.pop("notes", ""), **kw}


class Riconoscimento(unittest.TestCase):
    def ids(self, testo):
        return A.riconosci(testo, CORSI, CATEGORIE)[0]

    def test_nomi_abbreviati(self):
        """«fisica 2», «Fisica2», «elettronica», «elettr», «analisi 2» trovano l'esame giusto."""
        self.assertEqual(self.ids("fammi un piano per fisica 2"), {"f2"})
        self.assertEqual(self.ids("le lezioni di Fisica II?"), {"f2"})
        self.assertEqual(self.ids("Fisica2 quando?"), {"f2"})
        self.assertEqual(self.ids("e per elettronica?"), {"el"})
        self.assertEqual(self.ids("elettr"), {"el"})
        self.assertEqual(self.ids("analisi 2"), {"an"})
        self.assertEqual(self.ids("analisi matematica 2"), {"an"})
        self.assertEqual(self.ids("ripasso di informatica"), {"fi"})

    def test_numero_sbagliato_e_ambiguita(self):
        self.assertEqual(self.ids("analisi 1"), set())                 # c'è solo Analisi II
        self.assertEqual(self.ids("fisica"), {"f1", "f2"})              # senza numero: tutte e due
        self.assertEqual(self.ids("fisica 1"), {"f1"})

    def test_codice_e_parole_generiche(self):
        self.assertEqual(self.ids("01abc"), {"f2"})
        self.assertEqual(self.ids("fondamenti"), set())                 # da sola non basta
        self.assertEqual(self.ids("come va la giornata?"), set())

    def test_categorie(self):
        self.assertEqual(A.riconosci("visite per la salute", CORSI, CATEGORIE)[1], {"Salute"})
        self.assertEqual(A.riconosci("e altro?", CORSI, CATEGORIE)[1], set())   # «Altro» è troppo comune


class Agenda(unittest.TestCase):
    def test_orizzonte_completo_e_compatto(self):
        """Vicino a oggi: righe complete con categoria e priorità; oltre i 14 giorni, una riga compatta senza note."""
        testo, visto = A.agenda_testo([ev(3, "Lezione vicina", location="Aula 1", notes="NOTA-VICINA"),
                                       ev(40, "Lezione lontana", course_id="f2", notes="NOTA-LONTANA"),
                                       ev(120, "Oltre l'orizzonte")], CORSI, OGGI, giorni=90)
        self.assertIn("Lezione vicina [Università, priorità media] @ Aula 1", testo)
        self.assertIn("- sab 16/01/2027 09:00-11:00: Lezione lontana (Fisica II)", testo)
        self.assertNotIn("NOTA-LONTANA", testo)
        self.assertNotIn("Oltre l'orizzonte", testo)
        self.assertEqual(visto, "2027-03-07")

    def test_esame_nominato_oltre_l_orizzonte(self):
        """Gli eventi dell'esame nominato arrivano a qualsiasi data (anche oltre l'orizzonte e nel passato)."""
        evs = [ev(200, "Appello di settembre", course_id="f2"), ev(-30, "Prima lezione", course_id="f2"),
               ev(200, "Altro esame lontano", course_id="el"), ev(150, "Lezione Fisica II recupero")]
        testo, _ = A.agenda_testo(evs, CORSI, OGGI, giorni=90, nominati={"f2"})
        self.assertIn("Appello di settembre", testo)
        self.assertIn("Prima lezione", testo)
        self.assertIn("Lezione Fisica II recupero", testo)             # non collegato, ma col nome nel titolo
        self.assertNotIn("Altro esame lontano", testo)
        self.assertIn("solo gli eventi di: Fisica II", testo)

    def test_l_ai_sa_fino_a_dove_vede(self):
        testo, visto = A.agenda_testo([], CORSI, OGGI, giorni=30)
        self.assertEqual(visto, "2027-01-06")
        self.assertIn("COSA VEDI DELL'AGENDA", testo)
        self.assertIn("al mer 06/01/2027", testo)
        self.assertIn("NON è vuota", testo)

    def test_tetto_con_riassunto_per_giorno(self):
        """Un'agenda enorme: i giorni lontani diventano «occupato 9-13, 15-17», gli eventi nominati restano interi."""
        evs = []
        for g in range(15, 90):
            evs += [ev(g, f"Turno mattina {g} " + "x" * 60, "09:00", "11:00"), ev(g, f"Turno {g}b", "11:00", "13:00"),
                    ev(g, f"Pomeriggio {g}", "15:00", "17:00")]
        evs.append(ev(60, "Esercitazione Elettronica", "18:00", "19:30", course_id="el"))
        testo, visto = A.agenda_testo(evs, CORSI, OGGI, giorni=90, nominati={"el"}, tetto=6000)
        self.assertLessEqual(len(testo), 6000)
        self.assertIn("occupato 9-13, 15-17 (3 eventi)", testo)
        self.assertIn("Esercitazione Elettronica", testo)
        self.assertEqual(visto, "2027-03-07")                          # basta riassumere: l'orizzonte resta

    def test_tetto_accorcia_l_orizzonte(self):
        evs = [ev(g, f"Evento {g}") for g in range(15, 90)]
        testo, visto = A.agenda_testo(evs, CORSI, OGGI, giorni=90, tetto=2500)
        self.assertLessEqual(len(testo), 2500)
        self.assertLess(visto, "2027-03-07")
        self.assertIn(f"al {A.giorno(visto)}", testo)

    def test_eventi_di_tutto_il_giorno_e_a_cavallo(self):
        r = A.riassunto_giorno("2027-01-12", [ev(0, "Gita", None, None), ev(0, "Notte", "22:00", "02:00")])
        self.assertIn("evento di tutto il giorno", r)
        self.assertIn("22-24", r)

    def test_orizzonte_dalle_impostazioni(self):
        self.assertEqual(A.orizzonte({}), 90)
        self.assertEqual(A.orizzonte({"agenda_giorni": 5}), 14)
        self.assertEqual(A.orizzonte({"agenda_giorni": 9999}), 365)
        self.assertEqual(A.orizzonte({"agenda_giorni": "abc"}), 90)


class ContestoDelTutor(unittest.TestCase):
    """Il prompt vero di ai.py, su un database di prova."""
    def setUp(self):
        aiuti.db_nuovo("agenda-tutor")
        oggi = datetime.date.today()
        d = lambda n: (oggi + datetime.timedelta(days=n)).isoformat()
        self.f2 = db.insert("courses", {"name": "Fisica II", "exam_date": d(60)})
        self.el = db.insert("courses", {"name": "Elettronica", "exam_date": d(70)})
        db.insert("events", {"title": "Studio Fisica 2 (cap. 3)", "date": d(5), "start": "09:00", "end": "12:00",
                             "category": "Studio", "course_id": self.f2["id"]})
        db.insert("events", {"title": "Dentista", "date": d(6), "start": "15:00", "end": "16:00", "category": "Salute"})
        db.insert("events", {"title": "Lezione lontana di Fisica", "date": d(45), "start": "10:00", "end": "12:00",
                             "course_id": self.f2["id"]})
        db.insert("events", {"title": "Appello Fisica II", "date": d(200), "course_id": self.f2["id"], "all_day": 1})

    def test_il_tutor_vede_gli_altri_esami_e_gli_impegni_personali(self):
        system, _ = ai.course_context(self.el["id"], message="fammi un piano di studio")
        self.assertIn("Studio Fisica 2 (cap. 3)", system)
        self.assertIn("esame: Fisica II", system)
        self.assertIn("Dentista", system)
        self.assertIn("COSA VEDI DELL'AGENDA", system)

    def test_quiz_e_mappe_senza_agenda(self):
        system, _ = ai.course_context(self.el["id"], tools=False)
        self.assertNotIn("Dentista", system)

    def test_assistente_oltre_i_14_giorni_e_esame_nominato(self):
        s = ai.global_context("quando ho le lezioni?")
        self.assertIn("Lezione lontana di Fisica", s)                  # 45 giorni: dentro l'orizzonte di 90
        self.assertNotIn("Appello Fisica II", s)                       # 200 giorni: fuori
        self.assertIn("Appello Fisica II", ai.global_context("e le lezioni di fisica 2?"))

    def test_piano_con_spazi_liberi_e_carico(self):
        system, _ = ai.course_context(self.el["id"], message="fammi un piano di studio")
        self.assertIn("Spazi liberi per studiare", system)
        self.assertIn("Fisica II: esame", system)                       # il carico degli altri esami
        self.assertIn("1 sessione di studio in agenda (3h)", system)
        self.assertNotIn("Spazi liberi per studiare", ai.course_context(self.el["id"], message="cos'è un diodo?")[0])

    def test_orizzonte_impostato(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "agenda_giorni": 30})
        self.assertNotIn("Lezione lontana di Fisica", ai.global_context("ciao"))


def _st(**kw):
    """Impostazioni Studio di prova: ogni giorno 9-13 e 15-19, pausa 15 minuti, massimo 6 ore."""
    v = {"fasce": {str(g): [["09:00", "13:00"], ["15:00", "19:00"]] for g in range(7)}, "liberi": [], "max_ore": 6,
         "pausa_min": 15}
    v.update(kw)
    return v


def g1(evs, studio=None, giorno_=OGGI, **kw):
    """Gli spazi liberi di un solo giorno, come testo «09:00-13:00»."""
    r = A.spazi_liberi(evs, studio or _st(), giorno_, giorno_, **kw)[0]
    return [f"{A._hhmm(a)}-{A._hhmm(b)}" for a, b in r["spazi"]], r


class SpaziLiberi(unittest.TestCase):
    def test_fasce_meno_eventi_e_pause(self):
        """Una lezione 10-11 con 15 minuti di pausa toglie 9:45-11:15 (e il pezzo 9:00-9:45 resta: è di 45 minuti)."""
        spazi, r = g1([ev(0, "Lezione", "10:00", "11:00")])
        self.assertEqual(spazi, ["09:00-09:45", "11:15-13:00", "15:00-19:00"])
        self.assertEqual(r["residuo"], 360)

    def test_pezzi_troppo_corti_spariscono(self):
        spazi, _ = g1([ev(0, "A", "09:20", "11:00")])                 # 9:00-9:05: troppo corto
        self.assertEqual(spazi[0], "11:15-13:00")

    def test_giorni_e_periodi_liberi(self):
        st = _st(liberi=[{"da": "2026-12-24", "a": "2026-12-26"}])
        st["fasce"]["6"] = []
        g = A.spazi_liberi([], st, datetime.date(2026, 12, 24), datetime.date(2026, 12, 27))
        self.assertEqual([x["motivo"] for x in g], ["giorno libero"] * 3 + ["nessuna fascia di studio"])

    def test_evento_a_cavallo_della_mezzanotte(self):
        """Una festa 22:00-10:00 del giorno prima occupa la mattina dopo fino alle 10 (+ pausa)."""
        spazi, _ = g1([ev(-1, "Festa", "22:00", "10:00")])
        self.assertEqual(spazi, ["10:15-13:00", "15:00-19:00"])

    def test_eventi_di_tutto_il_giorno(self):
        """Un evento di tutto il giorno occupa la giornata, tranne Personale e Svago (promemoria)."""
        self.assertEqual(g1([ev(0, "Gita", None, None)])[1]["motivo"], "occupato tutto il giorno")
        self.assertEqual(len(g1([ev(0, "Compleanno", None, None, category="Personale")])[0]), 2)

    def test_massimo_di_ore_con_lo_studio_gia_in_agenda(self):
        _, r = g1([ev(0, "Studio", "09:00", "13:00", category="Studio")], _st(max_ore=5))
        self.assertEqual(r["residuo"], 60)
        _, r = g1([ev(0, "Studio", "09:00", "13:00", category="Studio"), ev(0, "Studio 2", "15:00", "17:00", category="Studio")])
        self.assertEqual(r["motivo"], "raggiunto il massimo di ore di studio")

    def test_oggi_parte_da_adesso(self):
        spazi, _ = g1([], adesso=datetime.datetime(2026, 12, 7, 16, 5))
        self.assertEqual(spazi, ["16:15-19:00"])

    def test_cambio_dell_ora_legale(self):
        """Il 28/03/2027 e il 31/10/2027 (cambio d'ora) le fasce restano 9-13 e 15-19, come gli altri giorni."""
        for d in (datetime.date(2027, 3, 28), datetime.date(2027, 10, 31)):
            spazi, r = g1([], giorno_=d)
            self.assertEqual(spazi, ["09:00-13:00", "15:00-19:00"], d)
            self.assertEqual(r["residuo"], 360)

    def test_esame_e_vigilia(self):
        corsi = [{"id": "f2", "name": "Fisica II", "exam_date": "2026-12-09"}]
        g = A.spazi_liberi([], _st(), datetime.date(2026, 12, 8), datetime.date(2026, 12, 9), corsi)
        self.assertEqual(g[0]["vigilia"], ["Fisica II"])
        self.assertEqual(g[1]["motivo"], "esame di Fisica II")
        self.assertIn("VIGILIA dell'esame di Fisica II", A.spazi_testo(g)[0])

    def test_impostazioni_pulite(self):
        p = A.pulisci_studio({"fasce": {"0": [["13:00", "09:00"], ["09:00", "11:00"], ["10:30", "12:00"], ["x", "y"]]},
                              "liberi": [{"da": "2026-13-40"}, {"da": "2027-01-10", "a": "2027-01-05"}],
                              "max_ore": 99, "pausa_min": -5})
        self.assertEqual(p["fasce"]["0"], [["09:00", "12:00"]])
        self.assertEqual(p["fasce"]["6"], [])
        self.assertEqual(p["liberi"], [{"da": "2027-01-05", "a": "2027-01-10"}])
        self.assertEqual((p["max_ore"], p["pausa_min"]), (16, 0))
        self.assertEqual(A.pulisci_studio(A.STUDIO_PREDEFINITO), A.STUDIO_PREDEFINITO)

    def test_domande_di_pianificazione(self):
        for t in ("Fammi un piano di studio per Elettronica", "pianifica le prossime settimane", "organizza il ripasso",
                  "quando posso studiare fisica?", "distribuisci le sessioni"):
            self.assertTrue(A.chiede_pianificazione(t), t)
        for t in ("spiegami il piano inclinato", "cos'è un diodo?", "scrivi un programma in C"):
            self.assertFalse(A.chiede_pianificazione(t), t)

    def test_fino_alla_data_dell_esame(self):
        corsi = [{"id": "el", "name": "Elettronica", "exam_date": "2027-02-01"},
                 {"id": "f2", "name": "Fisica II", "exam_date": "2027-01-15"}]
        self.assertEqual(A.fine_pianificazione(corsi, OGGI, corso_tutor="f2"), datetime.date(2027, 1, 15))
        self.assertEqual(A.fine_pianificazione(corsi, OGGI, nominati={"el"}), datetime.date(2027, 2, 1))
        self.assertEqual(A.fine_pianificazione(corsi, OGGI), datetime.date(2027, 2, 1))
        self.assertEqual(A.fine_pianificazione([], OGGI), OGGI + datetime.timedelta(days=28))

    def test_carico_tra_piu_esami(self):
        corsi = [{"id": "f2", "name": "Fisica II", "exam_date": "2027-01-15"}, {"id": "el", "name": "Elettronica"}]
        evs = [ev(2, "S1", "09:00", "11:00", category="Studio", course_id="f2"),
               ev(3, "S2", "09:00", "12:30", category="Studio", course_id="f2"),
               ev(-3, "Vecchia", category="Studio", course_id="f2")]
        r = A.carico_esami(evs, corsi, OGGI)
        self.assertEqual(r, ["- Fisica II: esame ven 15/01/2027 (tra 39 giorni); 2 sessioni di studio in agenda (5h30), "
                             "dal mer 09/12/2026 al gio 10/12/2026"])


class Sovrapposizioni(unittest.TestCase):
    def prop(self, giorni, start, end, titolo="Studio Elettronica", **kw):
        return {"type": "event", "title": titolo, "date": (OGGI + datetime.timedelta(days=giorni)).isoformat(),
                "start": start, "end": end, "category": "Studio", "course": "Elettronica", **kw}

    def controlla(self, azioni, evs, **kw):
        return A.controlla(azioni, evs, _st(), [], adesso=datetime.datetime(2026, 12, 7, 8, 0), **kw)

    def test_con_l_agenda(self):
        r = self.controlla([self.prop(1, "10:00", "12:00"), self.prop(1, "15:00", "16:00")],
                           [ev(1, "Sessione Fisica 2", "09:00", "11:00")])
        self.assertEqual([c["title"] for c in r[0]["sovrapposizioni"]], ["Sessione Fisica 2"])
        self.assertEqual(r[1]["sovrapposizioni"], [])
        self.assertIsNone(r[1]["spazio"])

    def test_tra_proposte_dello_stesso_messaggio(self):
        r = self.controlla([self.prop(1, "15:00", "17:00", "A"), self.prop(1, "16:00", "18:00", "B")], [])
        self.assertEqual(r[0]["sovrapposizioni"], [])
        self.assertEqual(r[1]["sovrapposizioni"][0]["title"], "A")
        self.assertTrue(r[1]["sovrapposizioni"][0]["proposta"])

    def test_tutto_il_giorno_e_mezzanotte(self):
        self.assertTrue(self.controlla([self.prop(1, "10:00", "11:00")], [ev(1, "Gita", None, None)])[0]["sovrapposizioni"])
        self.assertFalse(self.controlla([self.prop(1, "10:00", "11:00")],
                                        [ev(1, "Compleanno", None, None, category="Personale")])[0]["sovrapposizioni"])
        self.assertTrue(self.controlla([self.prop(1, "08:00", "09:00")], [ev(0, "Notte", "23:00", "08:30")])[0]["sovrapposizioni"])
        self.assertTrue(self.controlla([self.prop(1, "23:00", "01:00")], [ev(2, "Presto", "00:30", "02:00")])[0]["sovrapposizioni"])
        self.assertFalse(self.controlla([self.prop(1, "11:00", "12:00")], [ev(1, "Prima", "10:00", "11:00")])[0]["sovrapposizioni"])

    def test_gia_in_agenda(self):
        p = self.prop(1, "10:00", "12:00")
        r = self.controlla([p], [{**ev(1, p["title"], "10:00", "12:00")}])
        self.assertTrue(r[0]["gia_presente"])
        self.assertEqual(r[0]["sovrapposizioni"], [])

    def test_sposta_nel_primo_spazio_libero(self):
        """Lo spazio proposto ha la stessa durata, rispetta pause, agenda e le altre proposte del messaggio."""
        evs = [ev(1, "Lezione", "09:00", "11:00")]
        r = self.controlla([self.prop(1, "15:00", "17:00", "A"), self.prop(1, "10:00", "12:00", "B")], evs)
        # 11:15-13:00 è troppo corto per 2 ore; 15-17 è della proposta A (+ pausa): resta 17:15-19:00 (1h45) → giorno dopo
        self.assertEqual(r[1]["spazio"], {"date": "2026-12-09", "start": "09:00", "end": "11:00"})
        evs.append(ev(2, "Tutto pieno", "08:00", "20:00"))
        r = self.controlla([self.prop(1, "10:00", "11:30", "C")], evs)
        self.assertEqual(r[0]["spazio"], {"date": "2026-12-08", "start": "11:15", "end": "12:45"})

    def test_spazio_rispetta_massimo_e_vigilia(self):
        corsi = [{"id": "f2", "name": "Fisica II", "exam_date": "2026-12-09"}]
        p = self.prop(1, "09:00", "12:00")       # 3 ore di Elettronica la vigilia di Fisica II → non lì
        r = A.controlla([p], [ev(1, "Occupato", "08:00", "10:00")], _st(), corsi, adesso=datetime.datetime(2026, 12, 7, 8))
        self.assertEqual(r[0]["spazio"]["date"], "2026-12-10")   # il 9 c'è l'esame
        st = _st(max_ore=2)
        r = A.controlla([p], [ev(1, "Occupato", "08:00", "10:00")], st, [], adesso=datetime.datetime(2026, 12, 7, 8))
        self.assertIsNone(r[0]["spazio"])                        # 3 ore non stanno mai sotto un massimo di 2


class Ripianifica(unittest.TestCase):
    """«Ripianifica lo studio»: cambia il meno possibile, sposta solo le sessioni fuori posto."""
    ADESSO = datetime.datetime(2026, 12, 7, 8, 0)

    def sess(self, giorni, start, end, titolo, corso=None, **kw):
        return ev(giorni, titolo, start, end, category="Studio", course_id=corso, **kw)

    def rp(self, evs, corsi=(), studio=None, **kw):
        r = A.ripianifica(evs, studio or _st(), corsi, adesso=self.ADESSO, **kw)
        return r, {x["title"]: x for x in r["spostamenti"]}

    def test_resta_se_va_bene_e_si_sposta_se_si_sovrappone(self):
        evs = [self.sess(1, "09:00", "11:00", "Va bene"), self.sess(1, "15:00", "17:00", "Sopra la lezione"),
               ev(1, "Lezione", "16:00", "18:00")]
        r, sp = self.rp(evs)
        self.assertEqual(r["restano"], 1)
        self.assertEqual(list(sp), ["Sopra la lezione"])
        self.assertIn("«Lezione»", sp["Sopra la lezione"]["motivo"])
        # 11:15-13:00 è corto per 2 ore; il pomeriggio è della lezione fino alle 18 (+15 min): resta 18:15-19:00 → giorno dopo
        self.assertEqual(sp["Sopra la lezione"]["dopo"], {"date": "2026-12-09", "start": "09:00", "end": "11:00"})
        self.assertEqual(sp["Sopra la lezione"]["prima"], {"date": "2026-12-08", "start": "15:00", "end": "17:00"})

    def test_la_pausa_conta(self):
        r, sp = self.rp([self.sess(1, "11:05", "12:00", "Troppo vicina"), ev(1, "Lezione", "09:00", "11:00")])
        self.assertIn("Troppo vicina", sp)
        self.assertEqual(sp["Troppo vicina"]["dopo"]["start"], "11:15")

    def test_fatte_e_altri_eventi_non_si_toccano(self):
        evs = [self.sess(1, "10:00", "11:00", "Fatta", done=1), ev(1, "Lezione", "10:00", "11:00")]
        r, sp = self.rp(evs)
        self.assertEqual((sp, r["restano"], r["senza_posto"]), ({}, 0, []))

    def test_passate_solo_se_richiesto(self):
        evs = [self.sess(-3, "09:00", "11:00", "Saltata"), self.sess(-20, "09:00", "11:00", "Troppo vecchia")]
        self.assertEqual(self.rp(evs)[1], {})
        r, sp = self.rp(evs, includi_passate=True)
        self.assertEqual(list(sp), ["Saltata"])
        self.assertEqual(sp["Saltata"]["dopo"], {"date": "2026-12-07", "start": "09:00", "end": "11:00"})
        self.assertIn("passato", sp["Saltata"]["motivo"])

    def test_prima_dell_esame_o_senza_posto(self):
        corsi = [{"id": "f2", "name": "Fisica II", "exam_date": "2026-12-10"}]
        r, sp = self.rp([self.sess(5, "09:00", "11:00", "Dopo l'esame", "f2")], corsi)
        # l'ultimo spazio prima dell'esame (il più vicino al giorno di prima): il 9 pomeriggio, non oggi
        self.assertEqual(sp["Dopo l'esame"]["dopo"], {"date": "2026-12-09", "start": "15:00", "end": "17:00"})
        pieno = [ev(g, f"Pieno {g}", "08:00", "20:00") for g in range(0, 3)]   # dal 7 al 9: niente posto prima dell'esame
        r, sp = self.rp([self.sess(5, "09:00", "11:00", "Dopo l'esame", "f2")] + pieno, corsi)
        self.assertEqual(sp, {})
        self.assertIn("prima dell'esame", r["senza_posto"][0]["motivo"])

    def test_massimo_di_ore(self):
        r, sp = self.rp([self.sess(1, "09:00", "13:00", "Mattina"), self.sess(1, "15:00", "19:00", "Pomeriggio")],
                        studio=_st(max_ore=6))
        self.assertEqual(list(sp), ["Pomeriggio"])
        self.assertIn("massimo di 6 ore", sp["Pomeriggio"]["motivo"])
        self.assertEqual(sp["Pomeriggio"]["dopo"]["date"], "2026-12-09")

    def test_vigilia_di_un_altro_esame(self):
        corsi = [{"id": "f2", "name": "Fisica II", "exam_date": "2026-12-10"},
                 {"id": "el", "name": "Elettronica", "exam_date": "2027-01-20"}]
        evs = [self.sess(2, "09:00", "12:00", "Elettronica lunga", "el"), self.sess(2, "15:00", "18:00", "Fisica lunga", "f2")]
        r, sp = self.rp(evs, corsi)
        self.assertEqual(list(sp), ["Elettronica lunga"])
        self.assertIn("vigilia dell'esame di Fisica II", sp["Elettronica lunga"]["motivo"])
        self.assertNotEqual(sp["Elettronica lunga"]["dopo"]["date"], "2026-12-09")

    def test_le_spostate_non_si_sovrappongono_tra_loro(self):
        evs = [self.sess(1, "10:00", "12:00", f"S{i}") for i in range(4)]
        r, sp = self.rp(evs)
        posti = [(x["dopo"]["date"], x["dopo"]["start"], x["dopo"]["end"]) for x in sp.values()] + [("2026-12-08", "10:00", "12:00")]
        self.assertEqual(r["restano"], 1)
        per_giorno = {}
        for d, a, b in posti:
            per_giorno.setdefault(d, []).append((a, b))
        for d, iv in per_giorno.items():
            iv.sort()
            self.assertTrue(all(x[1] <= y[0] for x, y in zip(iv, iv[1:])), f"{d}: {iv}")

    def test_la_spostata_non_finisce_sopra_una_che_resta_dopo(self):
        """S1 (9:30, sopra la lezione) si sposta; S2 (11:15-12:15) resta: S1 non deve andare alle 11:15."""
        r, sp = self.rp([self.sess(1, "09:30", "10:30", "S1"), self.sess(1, "11:15", "12:15", "S2"),
                         ev(1, "Lezione", "09:00", "11:00")])
        self.assertEqual(list(sp), ["S1"])
        self.assertEqual(sp["S1"]["dopo"], {"date": "2026-12-08", "start": "15:00", "end": "16:00"})

    def test_l_esame_piu_vicino_ha_la_precedenza(self):
        """Due sessioni sovrapposte: resta quella dell'esame più vicino."""
        corsi = [{"id": "f2", "name": "Fisica II", "exam_date": "2026-12-20"},
                 {"id": "el", "name": "Elettronica", "exam_date": "2027-01-20"}]
        r, sp = self.rp([self.sess(1, "09:00", "11:00", "Elettronica", "el"), self.sess(1, "09:00", "11:00", "Fisica", "f2")], corsi)
        self.assertEqual(list(sp), ["Elettronica"])


class ImpostazioneOrizzonte(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="agenda-orizzonte")

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def test_si_salva_entro_i_limiti(self):
        self.assertEqual(self.s.chiedi("PUT", "/api/settings", {}).json["ai"]["agenda_giorni"], 90)
        self.assertEqual(self.s.chiedi("PUT", "/api/settings", {"ai": {"agenda_giorni": 1000}}).json["ai"]["agenda_giorni"], 365)
        self.assertEqual(self.s.chiedi("PUT", "/api/settings", {"ai": {"agenda_giorni": 3}}).json["ai"]["agenda_giorni"], 14)

    def test_il_prompt_del_tutor_ha_gli_eventi_degli_altri_esami(self):
        """Il caso di partenza: il piano di Elettronica deve vedere le sessioni di Fisica 2 già in agenda."""
        f2 = self.s.post("/api/courses", {"name": "Fisica II"}).json
        el = self.s.post("/api/courses", {"name": "Elettronica"}).json
        domani = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
        self.s.post("/api/events", {"title": "Sessione Fisica 2", "date": domani, "start": "09:00", "end": "12:00",
                                    "course_id": f2["id"]})
        self.s.risposta_ai("ok")
        aiuti.leggi_sse(self.s.post("/api/ai/chat", {"scope": f"course:{el['id']}", "message": "piano di studio"}).corpo)
        argv = self.s.chiamate_ai()[-1]["argv"]
        system = argv[argv.index("--system-prompt") + 1]
        self.assertIn("Sessione Fisica 2", system)
        self.assertIn("09:00-12:00", system)
        self.assertIn("Spazi liberi per studiare", system)           # «piano di studio»: arrivano gli spazi liberi
        self.assertIn("SOLO dentro gli «Spazi liberi per studiare»", system)

    def test_impostazioni_studio(self):
        r = self.s.chiedi("PUT", "/api/settings", {"studio": {"max_ore": 4, "fasce": {"6": [["10:00", "12:00"]]}}}).json
        self.assertEqual(r["studio"]["max_ore"], 4)
        self.assertEqual(r["studio"]["fasce"]["6"], [["10:00", "12:00"]])
        self.assertEqual(r["studio"]["pausa_min"], 15)                     # le altre voci restano
        r = self.s.chiedi("PUT", "/api/settings", {"studio": {"max_ore": 4}}).json
        self.assertEqual(r["studio"]["fasce"]["6"], [["10:00", "12:00"]])

    def test_rotta_controlla(self):
        dopodomani = (datetime.date.today() + datetime.timedelta(days=2)).isoformat()
        self.s.post("/api/events", {"title": "Laboratorio", "date": dopodomani, "start": "10:00", "end": "12:00"})
        r = self.s.post("/api/agenda/controlla", {"azioni": [
            {"type": "event", "title": "Studio", "date": dopodomani, "start": "11:00", "end": "12:00", "i": 3},
            {"type": "task", "title": "x"}, "rotto"]})
        self.assertEqual(r.stato, 200, r)
        x = r.json["risultati"]
        self.assertEqual(len(x), 1)
        self.assertEqual(x[0]["i"], 3)
        self.assertEqual(x[0]["sovrapposizioni"][0]["title"], "Laboratorio")
        self.assertIsNotNone(x[0]["spazio"])
        self.assertEqual(self.s.post("/api/agenda/controlla", {"azioni": "no"}).stato, 400)

    def test_ripianifica_anteprima_applica_annulla(self):
        giorno_ = (datetime.date.today() + datetime.timedelta(days=3)).isoformat()
        lez = self.s.post("/api/events", {"title": "Lezione R", "date": giorno_, "start": "15:00", "end": "17:00"}).json
        ses = self.s.post("/api/events", {"title": "Studio R", "date": giorno_, "start": "16:00", "end": "17:00",
                                          "category": "Studio"}).json
        r = self.s.post("/api/agenda/ripianifica", {}).json
        sp = [x for x in r["spostamenti"] if x["id"] == ses["id"]]
        self.assertEqual(len(sp), 1, r)
        corpo = {"spostamenti": [{"id": x["id"], "prima": x["prima"], "dopo": x["dopo"]} for x in sp]}
        a = self.s.post("/api/agenda/ripianifica/applica", corpo).json
        self.assertEqual([e["id"] for e in a["events"]], [ses["id"]])
        dopo = {e["id"]: e for e in self.s.get("/api/bootstrap").json["events"]}[ses["id"]]
        self.assertEqual({k: dopo[k] for k in ("date", "start", "end")}, sp[0]["dopo"])
        # applicato due volte: l'orario «prima» non corrisponde più → saltato, niente cambia
        self.assertEqual(self.s.post("/api/agenda/ripianifica/applica", corpo).json["saltati"], [ses["id"]])
        # «Annulla»: prima e dopo scambiati
        u = self.s.post("/api/agenda/ripianifica/applica", {"spostamenti": [{"id": ses["id"], "prima": sp[0]["dopo"], "dopo": sp[0]["prima"]}]})
        self.assertEqual(u.json["events"][0]["start"], "16:00")
        self.assertEqual(self.s.post("/api/agenda/ripianifica/applica", {"spostamenti": []}).stato, 400)
        # un orario rovinato annulla tutta la richiesta (anche lo spostamento valido prima)
        rotto = {"spostamenti": [{"id": ses["id"], "prima": sp[0]["prima"], "dopo": sp[0]["dopo"]},
                                 {"id": lez["id"], "prima": {"date": giorno_, "start": "15:00", "end": "17:00"},
                                  "dopo": {"date": giorno_, "start": "25:00", "end": "26:00"}}]}
        self.assertEqual(self.s.post("/api/agenda/ripianifica/applica", rotto).stato, 400)
        self.assertEqual({e["id"]: e for e in self.s.get("/api/bootstrap").json["events"]}[ses["id"]]["start"], "16:00")


if __name__ == "__main__":
    unittest.main()
