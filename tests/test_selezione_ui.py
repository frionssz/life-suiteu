"""Eliminare più eventi insieme (fase 2: l'Agenda in Chrome): modalità «Seleziona» in mese, settimana, giorno, pannello
del giorno e ricerca; «Seleziona tutti quelli visibili»; conferma con l'elenco; cestino e «Annulla»; gruppi dalla scheda
dell'evento; sul telefono la barra sta sopra la barra nera in basso. Dati finti, nessuna AI."""
import datetime, json, unittest

import aiuti
from test_interfaccia import ConChrome, PRONTA

OGGI = datetime.date.today()
G = lambda n: (OGGI + datetime.timedelta(days=n)).isoformat()


class SelezioneAgenda(ConChrome):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})        # senza un nome si apre la finestra «Iniziamo»

    def setUp(self):
        # niente eventi di prima (vanno nel cestino), poi cinque eventi: tre dello stesso gruppo
        vecchi = [e["id"] for e in self.s.get("/api/events").json]
        if vecchi:
            self.s.post("/api/agenda/eventi/elimina", {"ids": vecchi})
        mk = lambda t, d, **kw: self.s.post("/api/events", {"title": t, "date": G(d), "start": kw.pop("start", "09:00"), "end": kw.pop("end", "10:00"),
                                                            "category": kw.pop("category", "Studio"), **kw}).json
        self.g = [mk("Studio uno", 0, group_id="gprova0001"), mk("Studio due", 1, group_id="gprova0001"), mk("Studio tre", 2, group_id="gprova0001")]
        self.altri = [mk("Dentista", 0, start="15:00", end="16:00", category="Salute"), mk("Cena", 1, start="", end="", all_day=True, category="Personale")]
        self.tutti = [e["id"] for e in self.g + self.altri]

    def agenda(self, schermo="Mac", modo="Mese"):
        self.apri(schermo, False)
        self.c.valuta("location.hash = '#/agenda'")
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA + " && document.querySelector('.cal-wrap') && document.querySelector('.mcell')", timeout=30)
        self.c.pompa(0.5)
        if modo != "Mese":
            self.c.valuta(f"[...document.querySelectorAll('[data-viewmode] button')].find(b => b.textContent.trim() === {json.dumps(modo)}).click()")
            self.c.pompa(0.4)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.assertEqual(self.errori(), [])

    def agenda_ids(self):
        return {e["id"] for e in self.s.get("/api/events").json}

    def barra(self):
        return self.c.valuta("""(() => { const b = document.querySelector('.pick-bar'); return b ? { testo: b.querySelector('.pk-n').textContent,
          elimina: document.querySelector('[data-pick-del]').textContent.trim(), disabilitato: document.querySelector('[data-pick-del]').disabled } : null; })()""")

    def spuntati(self):
        return self.c.valuta("[...new Set([...document.querySelectorAll('.picked[data-ev]')].map(e => e.dataset.ev))]")

    def test_1_mese_spunta_e_seleziona_tutti(self):
        """Nel mese i clic spuntano senza aprire la scheda; «Seleziona tutti quelli visibili» li spunta tutti; Esc esce."""
        self.agenda()
        self.assertIsNone(self.barra())
        self.clic("[data-pick-toggle]")
        self.c.aspetta("document.querySelector('.cal-wrap.pick .pick-bar')")
        self.assertEqual(self.barra()["testo"][:12], "Nessun event")
        self.assertTrue(self.barra()["disabilitato"])
        # un clic su un evento nel mese lo spunta e NON apre la scheda
        self.c.valuta(f"document.querySelector('.mcell .ev-chip[data-ev=\"{self.altri[0]['id']}\"]').click()")
        self.c.pompa(0.3)
        self.assertEqual(self.spuntati(), [self.altri[0]["id"]])
        self.assertFalse(self.c.valuta("!!document.querySelector('.modal-wrap')"), "il clic ha aperto la scheda")
        self.assertTrue(self.barra()["testo"].startswith("1 selezionato"))
        self.assertEqual(self.barra()["elimina"].replace("\n", " ").strip()[-3:], "(1)")
        # un secondo clic lo toglie
        self.c.valuta(f"document.querySelector('.mcell .ev-chip[data-ev=\"{self.altri[0]['id']}\"]').click()")
        self.assertEqual(self.spuntati(), [])
        # tutti quelli visibili
        self.clic("[data-pick-all]")
        self.c.pompa(0.3)
        self.assertEqual(set(self.spuntati()), set(self.tutti))
        self.assertTrue(self.barra()["testo"].startswith("5 selezionati"))
        self.assertIn("5 visibili", self.barra()["testo"])
        self.clic("[data-pick-all]")             # di nuovo: li toglie
        self.assertEqual(self.spuntati(), [])
        self.c.valuta("document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))")
        self.c.pompa(0.3)
        self.assertFalse(self.c.valuta("!!document.querySelector('.cal-wrap.pick')"), "Esc non ha chiuso la selezione")
        self.assertEqual(self.agenda_ids() & set(self.tutti), set(self.tutti), "non doveva eliminare niente")

    def test_2_elimina_con_conferma_e_annulla(self):
        """La conferma elenca gli eventi; dopo «Elimina» vanno nel cestino; «Annulla» li rimette tutti."""
        self.agenda()
        self.clic("[data-pick-toggle]")
        self.clic("[data-pick-all]")
        self.clic("[data-pick-del]")
        self.c.aspetta("document.querySelector('.modal-wrap .sel-list')")
        titoli = self.c.valuta("[...document.querySelectorAll('.modal-wrap .sel-list li b')].map(b => b.textContent)")
        self.assertEqual(sorted(titoli), sorted(["Studio uno", "Studio due", "Studio tre", "Dentista", "Cena"]))
        self.assertIn("5 eventi", self.c.valuta("document.querySelector('.modal-wrap [data-ok]').textContent"))
        self.assertEqual(self.agenda_ids() & set(self.tutti), set(self.tutti), "prima del clic non si elimina niente")
        # «Annulla» nella conferma: niente cambia
        self.c.valuta("document.querySelector('.modal-wrap [data-close]').click()")
        self.c.pompa(0.4)
        self.assertEqual(self.agenda_ids() & set(self.tutti), set(self.tutti))
        self.assertTrue(self.c.valuta("!!document.querySelector('.cal-wrap.pick')"), "la selezione doveva restare")
        # ora sì
        self.clic("[data-pick-del]")
        self.c.aspetta("document.querySelector('.modal-wrap [data-ok]')")
        self.c.valuta("document.querySelector('.modal-wrap [data-ok]').click()")
        self.c.aspetta("document.querySelector('.toast.has-action')")
        self.assertFalse(self.agenda_ids() & set(self.tutti))
        cestino = {v["label"] for v in self.s.get("/api/trash").json}
        self.assertTrue({"Studio uno", "Dentista"} <= {l.split(" · ")[-1] if " · " in l else l for l in cestino} or len(cestino) >= 5, cestino)
        self.assertFalse(self.c.valuta("!!document.querySelector('.cal-wrap.pick')"), "dopo l'eliminazione la selezione si chiude")
        self.assertEqual(self.c.valuta("document.querySelectorAll('.mcell .ev-chip').length"), 0)
        self.assertIn("5 eventi eliminati", self.c.valuta("document.querySelector('.toast.has-action').textContent"))
        self.c.valuta("document.querySelector('.toast-act').click()")
        self.c.aspetta("!document.querySelector('.toast.has-action') && document.querySelectorAll('.mcell .ev-chip').length >= 5")
        self.assertEqual(self.agenda_ids() & set(self.tutti), set(self.tutti))
        riavuto = self.s.get(f"/api/events/{self.g[0]['id']}").json
        self.assertEqual((riavuto["title"], riavuto["group_id"]), ("Studio uno", "gprova0001"))

    def test_3_settimana_giorno_e_pannello(self):
        """In settimana e giorno si spuntano i blocchi; «tutti quelli visibili» vale per il periodo mostrato; nel pannello
        del giorno si spunta una scheda e «Seleziona il giorno» le spunta tutte."""
        self.agenda(modo="Settimana")
        self.clic("[data-pick-toggle]")
        self.clic("[data-pick-all]")
        visibili = {e["id"] for e in self.s.get("/api/events").json
                    if datetime.date.fromisoformat(e["date"]).isocalendar()[:2] == OGGI.isocalendar()[:2]}
        self.assertEqual(set(self.spuntati()), visibili)
        self.assertTrue(visibili <= set(self.tutti))
        self.assertTrue(self.c.valuta("!!document.querySelector('.blk.picked, .allday .ev-chip.picked')"))
        self.clic("[data-pick-all]")
        # giorno: solo quelli di oggi
        self.c.valuta("[...document.querySelectorAll('[data-viewmode] button')].find(b => b.textContent.trim() === 'Giorno').click()")
        self.c.pompa(0.4)
        self.assertTrue(self.c.valuta("document.querySelector('.cal-wrap').classList.contains('pick')"), "il cambio di vista non deve spegnere la selezione")
        self.clic("[data-pick-all]")
        self.assertEqual(set(self.spuntati()), {self.g[0]["id"], self.altri[0]["id"]})
        self.assertIn("2 visibili", self.barra()["testo"])
        self.clic("[data-pick-all]")
        # pannello del giorno: la scheda si spunta cliccandola (non si apre) e c'è «Seleziona il giorno»
        self.c.valuta(f"document.querySelector('#daypanel .evc[data-ev=\"{self.g[0]['id']}\"] .evc-title').click()")
        self.c.pompa(0.3)
        self.assertEqual(self.spuntati(), [self.g[0]["id"]])
        self.assertFalse(self.c.valuta("!!document.querySelector('.modal-wrap')"))
        self.assertTrue(self.c.valuta("document.querySelector('#daypanel .evc.picked .pk.on') !== null"))
        self.clic("[data-pick-day]")
        self.assertEqual(set(self.spuntati()), {self.g[0]["id"], self.altri[0]["id"]})
        self.clic("[data-pick-day]")
        self.assertEqual(self.spuntati(), [])

    def test_4_ricerca_e_categorie_nascoste(self):
        """Con una ricerca «visibili» sono i risultati; con una categoria nascosta non si spuntano i suoi eventi."""
        self.agenda()
        self.clic("[data-pick-toggle]")
        self.scrivi("#agq", "studio")
        self.c.pompa(0.4)
        self.assertEqual(self.c.valuta("document.querySelectorAll('#daypanel .res-item[data-ev]').length"), 3)
        self.clic("[data-pick-all]")
        self.assertEqual(set(self.spuntati()), {e["id"] for e in self.g})
        self.assertIn("3 visibili", self.barra()["testo"])
        self.scrivi("#agq", "")
        self.c.pompa(0.3)
        self.clic("[data-pick-all]")             # tutti quelli del mese: i tre di prima restano, gli altri si aggiungono
        self.assertEqual(set(self.spuntati()), set(self.tutti))
        self.clic("[data-pick-all]")
        self.c.valuta("[...document.querySelectorAll('.cat-filter button')].find(b => b.textContent.trim() === 'Salute').click()")
        self.c.pompa(0.3)
        self.clic("[data-pick-all]")
        self.assertEqual(set(self.spuntati()), set(self.tutti) - {self.altri[0]["id"]})
        self.c.valuta("[...document.querySelectorAll('.cat-filter button')].find(b => b.textContent.trim() === 'Salute').click()")

    def test_5_gruppo_dalla_scheda_dell_evento(self):
        """La scheda di un evento di un gruppo ha «Elimina tutto il gruppo (3 eventi)»: stessa conferma con l'elenco, cestino, Annulla.
        Un evento senza gruppo non ha il pulsante."""
        self.agenda()
        self.c.valuta(f"document.querySelector('.mcell .ev-chip[data-ev=\"{self.altri[0]['id']}\"]').click()")
        self.c.aspetta("document.querySelector('.modal-wrap .ev-view')")
        self.assertFalse(self.c.valuta("!!document.querySelector('[data-del-group]')"))
        self.c.valuta("document.querySelector('.modal-wrap [data-close]').click()")
        self.c.pompa(0.3)
        self.c.valuta(f"document.querySelector('.mcell .ev-chip[data-ev=\"{self.g[1]['id']}\"]').click()")
        self.c.aspetta("document.querySelector('[data-del-group]')")
        self.assertIn("Elimina tutto il gruppo (3 eventi)", self.c.valuta("document.querySelector('[data-del-group]').textContent"))
        self.clic("[data-del-group]")
        self.c.aspetta("document.querySelector('.sel-list')")
        self.assertEqual(self.c.valuta("document.querySelectorAll('.sel-list li').length"), 3)
        self.assertIn("gruppo", self.c.valuta("document.querySelectorAll('.modal-wrap h2')[document.querySelectorAll('.modal-wrap h2').length - 1].textContent"))
        self.assertTrue(set(e["id"] for e in self.g) <= self.agenda_ids())
        self.c.valuta("document.querySelector('.modal-wrap [data-ok]').click()")
        self.c.aspetta("document.querySelector('.toast.has-action')")
        self.assertFalse(self.agenda_ids() & {e["id"] for e in self.g})
        self.assertTrue({e["id"] for e in self.altri} <= self.agenda_ids(), "gli altri eventi dovevano restare")
        self.assertFalse(self.c.valuta("!!document.querySelector('.ev-view')"), "la scheda doveva chiudersi")
        self.c.valuta("document.querySelector('.toast-act').click()")
        self.c.aspetta("document.querySelectorAll('.mcell .ev-chip').length >= 5")
        self.assertTrue({e["id"] for e in self.g} <= self.agenda_ids())

    def test_6_telefono(self):
        """Sul telefono la barra della selezione sta nello schermo e sopra la barra nera in basso; si spunta con un tocco."""
        self.agenda("telefono")
        self.clic("[data-pick-toggle]")
        self.c.aspetta("document.querySelector('.pick-bar')")
        self.clic("[data-pick-all]")
        self.c.pompa(0.3)
        r = self.c.valuta("""(() => { const b = document.querySelector('.pick-bar').getBoundingClientRect(), m = document.querySelector('.mtabs').getBoundingClientRect();
            return { bTop: b.top, bBottom: b.bottom, bL: b.left, bR: b.right, mTop: m.top, w: innerWidth, h: innerHeight }; })()""")
        self.assertGreaterEqual(r["bL"], 0)
        self.assertLessEqual(r["bR"], r["w"])
        self.assertLessEqual(r["bBottom"], r["mTop"] + 1, f"la barra copre la barra nera: {r}")
        self.assertLessEqual(r["bBottom"], r["h"])
        self.assertEqual(len(self.spuntati()), 5)
        self.clic("[data-pick-del]")
        self.c.aspetta("document.querySelector('.modal-wrap .sel-list')")
        fuori = self.c.valuta("(() => { const m = document.querySelector('.modal-wrap .modal').getBoundingClientRect(); return m.right > innerWidth + 1 || m.left < -1; })()")
        self.assertFalse(fuori, "la conferma esce dallo schermo")
        self.c.valuta("document.querySelector('.modal-wrap [data-close]').click()")
        self.assertEqual(self.agenda_ids() & set(self.tutti), set(self.tutti))

    def test_7_non_si_crea_un_evento_mentre_si_seleziona(self):
        """Con la selezione accesa un clic sulla griglia vuota o un doppio clic sul giorno non apre «Nuovo evento»."""
        self.agenda(modo="Settimana")
        self.clic("[data-pick-toggle]")
        self.c.valuta("document.querySelector('.daycol[data-slot]').click()")
        self.c.pompa(0.3)
        self.assertFalse(self.c.valuta("!!document.querySelector('.modal-wrap')"))
        self.c.valuta("[...document.querySelectorAll('[data-viewmode] button')].find(b => b.textContent.trim() === 'Mese').click()")
        self.c.pompa(0.3)
        self.c.valuta("document.querySelector('.mcell').dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))")
        self.c.pompa(0.3)
        self.assertFalse(self.c.valuta("!!document.querySelector('.modal-wrap')"))


if __name__ == "__main__":
    unittest.main()
