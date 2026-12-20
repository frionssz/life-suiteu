"""L'interfaccia in Chrome senza interfaccia, sulla copia di prova con dati finti:
- ogni pagina (e ogni scheda di un esame, le impostazioni) si apre senza errori nella console, in tema chiaro e scuro,
  a larghezza Mac e telefono; sul telefono nessuna riga più larga dello schermo;
- i flussi principali: nuovo evento, attività, esame, caricamento di un materiale, cestino con «Annulla», impostazioni;
- dati con HTML dentro (azioni dell'AI, link, orari) non eseguono codice nelle pagine.
Il tutor usa il «claude» finto: nessuna chiamata vera all'AI."""
import json, os, random, sys, time, unittest

import aiuti
from aiuti import PORTA

OGGI = time.strftime("%Y-%m-%d")
BASE = f"http://127.0.0.1:{PORTA}/"
PRONTA = "document.getElementById('app') && !document.getElementById('app').hidden && document.querySelector('#view')"
SCHEDE = ["argomenti", "schede", "lezioni", "materiali", "link", "mappe", "tutor"]
SCHERMI = {"Mac": (1440, 900, False), "telefono": (390, 844, True), "telefono stretto": (320, 640, True)}


def semina(s):
    """Dati finti che toccano tutte le pagine."""
    s.put("/api/settings", {"name": "Prova"})
    c = s.post("/api/courses", {"name": "Analisi 2", "exam_date": "2027-02-10", "cfu": 10, "color": "#2a7de1"}).json
    lab = s.post("/api/courses", {"name": "Laboratori", "features": {
        "circuiti": {"abilitato": True, "on": True}, "molecole": {"abilitato": True, "on": True},
        "codice": {"abilitato": True, "on": True}, "fisica": {"abilitato": True, "on": True}}}).json
    t = s.post("/api/topics", {"course_id": c["id"], "title": "Integrali doppi", "notes": "Fubini $\\iint$"}).json
    f = s.post("/api/folders", {"course_id": c["id"], "name": "Esercizi"}).json
    s.carica(c["id"], "appunti.txt", "Appunti di prova è".encode(), folder_id=f["id"])
    s.carica(c["id"], "schema.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 40)
    s.post("/api/links", {"course_id": c["id"], "title": "Lezioni", "url": "https://example.org"})
    s.post("/api/maps", {"course_id": c["id"], "title": "Mappa", "data": {"title": "Integrali", "children": [{"label": "Fubini", "note": "x"}]}})
    s.post("/api/events", {"title": "Lezione di Analisi", "date": OGGI, "start": "09:00", "end": "11:00", "course_id": c["id"]})
    s.post("/api/events", {"title": "Tutto il giorno", "date": OGGI, "all_day": True})
    g = s.post("/api/goals", {"title": "Passare Analisi", "progress": 30}).json
    s.post("/api/tasks", {"title": "Esercizi su Fubini", "due": OGGI, "goal_id": g["id"], "course_id": c["id"]})
    s.post("/api/memoria/cards", {"course_id": c["id"], "kind": "domanda", "front": "Enuncia Fubini", "back": "…", "topic_id": t["id"]})
    s.put(f"/api/daylog/{OGGI}", {"mood": 4, "focus": "Integrali"})
    s.risposta_ai("Ecco un circuito, una molecola e un grafico: $V = RI$.\n"
                  '```circuito\n{"titolo": "Partitore", "componenti": [{"id": "V1", "tipo": "V", "valore": "12 V", "nodi": ["in", "0"]},'
                  ' {"id": "R1", "tipo": "R", "valore": "10k", "nodi": ["in", "out"]}, {"id": "R2", "tipo": "R", "valore": "4,7k", "nodi": ["out", "0"]}]}\n```\n'
                  '```molecola\n{"nome": "Acqua", "formula": "H2O", "tipo": "molecola", "atomi": [{"id": "O", "el": "O", "doppietti": 2},'
                  ' {"id": "H1", "el": "H"}, {"id": "H2", "el": "H"}], "legami": [["O", "H1"], ["O", "H2"]]}\n```\n'
                  '```grafico\n{"tipo": "2d", "funzioni": [{"f": "x^2 - 1"}]}\n```\n'
                  '```fisica\n{"scena": "piano_inclinato", "parametri": {"theta": "30°", "mu_s": 0.4, "mu_d": 0.25}}\n```\n'
                  '```python\nprint("ciao")\n```')
    s.post("/api/ai/chat", {"scope": f"course:{lab['id']}", "message": "Mostrami qualcosa"})
    s.risposta_ai("Risposta del tutor di Analisi con $\\int_0^1 x\\,dx = \\frac{1}{2}$.")
    s.post("/api/ai/chat", {"scope": f"course:{c['id']}", "message": "Ciao"})
    return c, lab


class ConChrome(unittest.TestCase):
    host = "127.0.0.1"
    ambiente = None          # variabili d'ambiente in più per la copia di prova (es. il finto Yahoo della borsa)

    @classmethod
    def setUpClass(cls):
        import cdp
        cls.s = aiuti.Server(host=cls.host, nome=cls.__name__, ambiente=cls.ambiente)
        # la pulizia è registrata subito: se un setUpClass di una classe figlia fallisce dopo questo punto, unittest non
        # chiama tearDownClass e la copia di prova (e Chrome) resterebbero accese, con la porta occupata per tutte le
        # classi dopo. Le pulizie di classe girano comunque, e al contrario
        cls.addClassCleanup(cls.s.ferma)
        cls.c = cdp.Chrome()
        cls.addClassCleanup(cls.c.chiudi)

    def apri(self, schermo="Mac", scuro=False):
        w, h, tel = SCHERMI[schermo]
        self.c.schermo(w, h, tel)
        self.c.tema(scuro)
        try:
            self.c.vai(BASE + "#/suite", pronto=PRONTA, timeout=30)
        except TimeoutError:          # a volte la prima apertura di un Chrome nuovo si inceppa: un secondo tentativo
            self.c.vai(BASE + "#/suite", pronto=PRONTA, timeout=30)
        self.c.pompa(0.8)

    def vai_a(self, hash_, attesa=0.9):
        self.c.valuta(f"location.hash = {json.dumps(hash_)}")
        self.c.pompa(attesa)

    def errori(self):
        e = [x for x in self.c.errori if "favicon" not in x]
        self.c.errori.clear()
        return e

    def clic(self, selettore):
        ok = self.c.valuta(f"""(() => {{ const el = [...document.querySelectorAll({json.dumps(selettore)})]
            .find(e => e.offsetParent !== null || e.getClientRects().length) || document.querySelector({json.dumps(selettore)});
            if (!el) return false; el.click(); return true; }})()""")
        self.assertTrue(ok, f"non trovo {selettore}")

    def scrivi(self, selettore, valore):
        self.c.valuta(f"""(() => {{ const el = document.querySelector({json.dumps(selettore)});
            el.focus(); el.value = {json.dumps(valore)}; el.dispatchEvent(new Event('input', {{bubbles: true}}));
            el.dispatchEvent(new Event('change', {{bubbles: true}})); }})()""")

    def aspetta_api(self, percorso, condizione, timeout=10):
        fine = time.time() + timeout
        while time.time() < fine:
            dati = self.s.get(percorso).json
            if condizione(dati):
                return dati
            self.c.pompa(0.2)
        self.fail(f"{percorso}: la modifica non è arrivata al server")


class TuttePagine(ConChrome):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.corso, cls.lab = semina(cls.s)

    def rotte(self):
        r = ["#/suite", "#/agenda", "#/studio", "#/memoria"]
        r += [f"#/studio/{self.corso['id']}/{t}" for t in SCHEDE]
        r += [f"#/studio/{self.lab['id']}/tutor"]
        return r

    def _giro(self, schermo, scuro, icone="opaco"):
        self.apri(schermo, scuro)
        self.assertEqual(self.c.valuta("document.documentElement.dataset.mode"), "dark" if scuro else "light")
        # fase 4: le icone Opaco e Vetro (solo sulla pagina: l'impostazione salvata non cambia)
        self.c.valuta(f"document.documentElement.dataset.sbar = {json.dumps(icone)}")
        self.errori()
        for rotta in self.rotte():
            with self.subTest(f"{schermo} {'scuro' if scuro else 'chiaro'} {icone} {rotta}"):
                self.vai_a(rotta, attesa=2.5 if "tutor" in rotta else 1.0)
                self.assertEqual(self.errori(), [])
                if SCHERMI[schermo][2]:
                    fuori = self.c.valuta("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth")
                    self.assertLessEqual(fuori, 1, f"la pagina è più larga dello schermo di {fuori} px")
        # le impostazioni, sezione per sezione
        self.vai_a("#/suite")
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        for sezione in ("generale", "aspetto", "widget", "ai", "studio", "sicurezza", "dati", "guide"):
            with self.subTest(f"{schermo} {'scuro' if scuro else 'chiaro'} impostazioni/{sezione}"):
                self.clic(f"[data-st={sezione}]")
                self.c.pompa(0.8)
                self.assertEqual(self.errori(), [])
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")

    def test_mac_chiaro(self):
        self._giro("Mac", False)

    def test_mac_scuro(self):
        self._giro("Mac", True)

    def test_telefono_chiaro(self):
        self._giro("telefono", False)

    def test_telefono_scuro(self):
        self._giro("telefono", True)

    # fase 4: a 320 px e con le icone Vetro (prima solo 390 px e icone Opaco)
    def test_telefono_stretto_chiaro(self):
        self._giro("telefono stretto", False)

    def test_telefono_stretto_scuro_vetro(self):
        self._giro("telefono stretto", True, "vetro")

    def test_mac_chiaro_vetro(self):
        self._giro("Mac", False, "vetro")

    def test_telefono_scuro_vetro(self):
        self._giro("telefono", True, "vetro")


class Flussi(ConChrome):
    def setUp(self):
        self.apri("Mac", False)
        self.errori()

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def test_1_nuovo_evento(self):
        self.clic(".side-btn[data-act=newev], [data-act=newev]")
        self.c.aspetta("document.querySelector('#evf')")
        self.scrivi("#evf [name=title]", "Evento dalla prova")
        self.scrivi("#evf [name=start]", "15:00")
        self.clic(".modal-wrap [data-save]")
        ev = self.aspetta_api("/api/events", lambda d: any(e["title"] == "Evento dalla prova" for e in d))
        e = next(e for e in ev if e["title"] == "Evento dalla prova")
        self.assertEqual((e["date"], e["start"]), (OGGI, "15:00"))

    def test_2_attivita_e_cestino(self):
        self.vai_a("#/suite")
        self.c.aspetta("document.querySelector('#taskf')")
        self.scrivi("#taskf input[name=title]", "Attività dalla prova")
        self.c.valuta("document.querySelector('#taskf').requestSubmit()")
        tasks = self.aspetta_api("/api/tasks", lambda d: any(t["title"] == "Attività dalla prova" for t in d))
        tid = next(t["id"] for t in tasks if t["title"] == "Attività dalla prova")
        # con il cursore nel campo la pagina rimanda il ridisegno (isEditing): si esce dal campo e si mostrano tutte
        self.c.valuta("document.activeElement.blur()")
        self.clic("[data-tf] button[data-f=tutte]")
        self.c.pompa(0.8)
        ok = self.c.valuta(f"""(() => {{ const b = [...document.querySelectorAll('[data-deltask]')]
            .find(b => b.closest('[data-id]')?.dataset.id === {json.dumps(tid)}); if (!b) return false; b.click(); return true; }})()""")
        self.assertTrue(ok, "non trovo il pulsante per eliminare l'attività")
        self.aspetta_api("/api/tasks", lambda d: all(t["id"] != tid for t in d))
        self.c.aspetta("document.querySelector('.toast-act')")
        self.clic(".toast-act")
        self.aspetta_api("/api/tasks", lambda d: any(t["id"] == tid for t in d))

    def test_3_esame_e_materiale(self):
        self.vai_a("#/studio")
        self.clic("[data-newcourse]")
        self.c.aspetta("document.querySelector('#cf')")
        self.scrivi("#cf [name=name]", "Fisica dalla prova")
        self.clic(".modal-wrap [data-save]")
        corsi = self.aspetta_api("/api/courses", lambda d: any(c["name"] == "Fisica dalla prova" for c in d))
        cid = next(c["id"] for c in corsi if c["name"] == "Fisica dalla prova")
        self.c.aspetta(f"location.hash.startsWith('#/studio/{cid}')")
        self.vai_a(f"#/studio/{cid}/materiali")
        self.c.aspetta("document.querySelector('#fileinp')")
        f = os.path.join(aiuti.nuova_cartella("upload"), "esercizi è.txt")
        with open(f, "w", encoding="utf-8") as fh:
            fh.write("esercizio 1")
        self.c.file_in_input("#fileinp", [f])
        self.c.aspetta("document.querySelector('.modal-wrap [data-ok]')")
        self.clic(".modal-wrap [data-ok]")
        mats = self.aspetta_api("/api/materials", lambda d: any(m["filename"] == "esercizi è.txt" for m in d))
        m = next(m for m in mats if m["filename"] == "esercizi è.txt")
        self.assertEqual((m["course_id"], self.s.get(f"/api/files/{m['id']}").corpo), (cid, b"esercizio 1"))

    def test_3b_doppioni_al_caricamento(self):
        """Doppioni: il file identico (anche con un altro nome) parte da «Salta»; lo stesso nome con contenuto diverso
        aspetta una scelta («Tieni entrambi» → «appunti (2).pdf»); «Applica a tutti: Sostituisci» mette i file nuovi al
        posto dei vecchi, che vanno nel cestino. Il riepilogo dice quanti caricati, rinominati, sostituiti, saltati."""
        c = self.s.post("/api/courses", {"name": "Doppioni dalla prova"}).json
        f = self.s.post("/api/folders", {"course_id": c["id"], "name": "Teoria"}).json
        a = self.s.carica(c["id"], "appunti.pdf", b"uno", folder_id=f["id"]).json
        cartella = aiuti.nuova_cartella("doppioni")
        def file(nome, dati, sotto=""):
            d = os.path.join(cartella, sotto)
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, nome), "wb") as fh:
                fh.write(dati)
            return os.path.join(d, nome)
        def carica(*percorsi):
            self.c.valuta("document.querySelectorAll('.toast').forEach(t => t.remove())")
            self.c.file_in_input("#fileinp", list(percorsi))
        def riepilogo():
            self.c.aspetta("[...document.querySelectorAll('#toasts .toast')].some(t => /caricat/.test(t.textContent))", timeout=15)
            return self.c.valuta("[...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).find(t => /caricat/.test(t))")
        mats = lambda: [m for m in self.s.get("/api/materials").json if m["course_id"] == c["id"]]
        # (l'esame e il file sono nati dall'API: la pagina si ricarica per leggerli)
        self.c.valuta(f"location.hash = '#/studio/{c['id']}/materiali'; location.reload()")
        self.c.pompa(2.5)
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")   # (le impostazioni del primo avvio)
        self.c.aspetta("document.querySelector('#fileinp')")
        # 1. una copia con un altro nome (stesso contenuto) e un file nuovo: la copia si salta, dove sta l'originale
        carica(file("copia degli appunti.pdf", b"uno"), file("nuovo.pdf", b"due"))
        self.c.aspetta("document.querySelector('.modal-wrap .dup-row')", timeout=10)
        testo = self.c.valuta("document.querySelector('.modal-wrap .dup').textContent")
        self.assertIn("identico a «appunti»", testo)
        self.assertIn("nella cartella «Teoria»", testo)
        self.assertEqual(self.c.valuta("document.querySelector('.dup-row [data-dup=\"salta\"]').getAttribute('aria-checked')"), "true")
        self.clic(".modal-wrap:has(.dup) [data-ok]")
        self.assertIn("1 file caricato · 1 saltato", riepilogo())
        self.assertEqual(sorted(m["filename"] for m in mats()), ["appunti.pdf", "nuovo.pdf"])
        # 2. stesso nome, contenuto diverso (stessa dimensione: conta l'impronta): bisogna scegliere
        carica(file("appunti.pdf", b"tre", "v2"))
        self.c.aspetta("document.querySelector('.modal-wrap .dup-row')", timeout=10)
        self.assertIn("contenuto diverso", self.c.valuta("document.querySelector('.modal-wrap .dup').textContent"))
        self.assertTrue(self.c.valuta("document.querySelector('.modal-wrap:has(.dup) [data-ok]').disabled"), "Carica acceso senza una scelta")
        self.clic(".dup-row [data-dup='entrambi']")
        self.assertFalse(self.c.valuta("document.querySelector('.modal-wrap:has(.dup) [data-ok]').disabled"))
        self.clic(".modal-wrap:has(.dup) [data-ok]")
        self.assertIn("0 file caricati · 1 rinominato", riepilogo())
        due = next(m for m in mats() if m["filename"] == "appunti (2).pdf")
        self.assertEqual((due["title"], self.s.get(f"/api/files/{due['id']}").corpo), ("appunti (2)", b"tre"))
        # 3. due doppioni, «Applica a tutti: Sostituisci»: i file nuovi al posto dei vecchi, i vecchi nel cestino
        prima = len(self.s.get("/api/trash").json)
        carica(file("appunti.pdf", b"quattro", "v3"), file("nuovo.pdf", b"cinque", "v3"))
        self.c.aspetta("document.querySelectorAll('.modal-wrap .dup-row').length === 2", timeout=10)
        self.clic(".modal-wrap [data-dup-all='sostituisci']")
        self.clic(".modal-wrap:has(.dup) [data-ok]")
        self.assertIn("0 file caricati · 2 sostituiti", riepilogo())
        self.assertEqual(self.s.get(f"/api/files/{a['id']}").corpo, b"quattro")
        self.assertEqual(next(m for m in mats() if m["id"] == a["id"])["folder_id"], f["id"], "resta nella sua cartella")
        self.assertEqual(len(mats()), 3)
        self.assertEqual(len(self.s.get("/api/trash").json), prima + 2)

    def test_3c_doppioni_in_una_cartella(self):
        """Doppioni caricando una cartella intera: l'anteprima delle cartelle elenca anche i file già presenti; il file
        identico si salta, gli altri entrano nelle cartelle ricreate."""
        c = self.s.post("/api/courses", {"name": "Cartella con doppioni"}).json
        self.s.carica(c["id"], "appello.pdf", b"uno")
        d = os.path.join(aiuti.nuova_cartella("doppioni-cartella"), "Esami")
        os.makedirs(os.path.join(d, "2024"))
        for nome, dati in (("appello.pdf", b"uno"), ("altro.pdf", b"altro")):
            with open(os.path.join(d, "2024", nome), "wb") as fh:
                fh.write(dati)
        self.c.valuta(f"location.hash = '#/studio/{c['id']}/materiali'; location.reload()")
        self.c.pompa(2.5)
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.c.aspetta("document.querySelector('#dirinp')")
        self.c.file_in_input("#dirinp", [d])
        self.c.aspetta("document.querySelector('.modal-wrap #plan') && document.querySelector('.modal-wrap .dup-row')", timeout=10)
        self.assertIn("Carica 1 file", self.c.valuta("document.querySelector('.modal-wrap:has(.dup) [data-ok]').textContent"))
        self.clic(".modal-wrap:has(.dup) [data-ok]")
        self.c.aspetta("[...document.querySelectorAll('#toasts .toast')].some(t => t.textContent.includes('1 file caricato · 1 saltato'))", timeout=15)
        mats = sorted((m["filename"], bool(m["folder_id"])) for m in self.s.get("/api/materials").json if m["course_id"] == c["id"])
        self.assertEqual(mats, [("altro.pdf", True), ("appello.pdf", False)])

    def test_4_impostazioni_tema(self):
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('[data-st=aspetto]')")
        self.clic("[data-st=aspetto]")
        self.c.aspetta("document.querySelector('[data-th]:not(.on)')")
        scelto = self.c.valuta("(() => { const b = document.querySelector('[data-th]:not(.on)'); b.click(); return b.dataset.th; })()")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["theme"]["preset"] == scelto)
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")


class Cronologia(ConChrome):
    """Cronologia delle chat: «Nuova chat» lascia la conversazione di prima nella cronologia; «Cronologia» elenca, cerca,
    riapre (e il tutor usa i messaggi di QUELLA conversazione), rinomina, fissa ed elimina; un file «Creato dal tutor»
    riapre la sua conversazione; sul telefono l'elenco si apre dal basso."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})
        cls.corso = cls.s.post("/api/courses", {"name": "Chimica"}).json
        cls.scope = f"course:{cls.corso['id']}"
        cls.s.risposta_ai("Risposta sulle MOLI")
        cls.s.post("/api/ai/chat", {"scope": cls.scope, "message": "Che cos'è una mole?"})

    def tutor(self, schermo="Mac"):
        self.apri(schermo, False)
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)

    def convs(self):
        return self.s.get(f"/api/ai/conversations?scope={self.scope}").json

    def manda(self, testo):
        self.scrivi("#tutor-chat textarea", testo)
        self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def test_risposta_lunga_si_ridisegna_poche_volte_e_finisce_completa(self):
        """A8: durante la risposta il messaggio non si rifà a ogni pezzetto (markdown e formule dell'intero testo ogni
        volta): al massimo ogni 100 ms. Il disegno finale è sempre quello completo."""
        self.tutor()
        self.c.aspetta("document.querySelector('#tutor-chat .conv-title span')?.textContent === \"Che cos'è una mole?\"")
        self.c.valuta("""(() => {
            const vero = window.fetch.bind(window);
            window.fetch = (url, o) => {
              if (!String(url).includes('/api/ai/chat')) return vero(url, o);
              const enc = new TextEncoder();
              const flusso = new ReadableStream({ async start(c) {
                for (let i = 0; i < 300; i++) { c.enqueue(enc.encode('data: ' + JSON.stringify({ t: 'delta', text: 'parola' + i + ' ' }) + '\\n\\n')); await new Promise(r => setTimeout(r, 5)); }
                c.enqueue(enc.encode('data: ' + JSON.stringify({ t: 'done' }) + '\\n\\n')); c.close();
              } });
              return Promise.resolve(new Response(flusso, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
            };
            window.__ridisegni = 0;
            new MutationObserver(r => { window.__ridisegni += r.filter(x => x.addedNodes.length && x.target.matches?.('.msg.assistant, .msg.ai, .msg')).length; })
              .observe(document.querySelector('#tutor-chat .msgs'), { subtree: true, childList: true });
        })()""")
        self.manda("Scrivimi una risposta lunga")
        self.c.aspetta("document.querySelector('#tutor-chat .msgs').textContent.includes('parola299')", timeout=30)
        self.c.pompa(0.5)
        n = self.c.valuta("window.__ridisegni")
        self.assertLess(n, 60, f"la risposta si è ridisegnata {n} volte per 300 pezzetti")
        testo = self.c.valuta("[...document.querySelectorAll('#tutor-chat .msg')].pop().textContent")
        for i in (0, 150, 299):
            self.assertRegex(testo, rf"parola{i}(?!\d)")

    def test_1_nuova_chat_cronologia_e_contesto(self):
        self.tutor()
        self.c.aspetta("document.querySelector('#tutor-chat .conv-title span')?.textContent === \"Che cos'è una mole?\"")
        self.assertIn("MOLI", self.c.valuta("document.querySelector('#tutor-chat .msgs').textContent"))
        # «Nuova chat»: la chat si svuota, la conversazione di prima resta (niente cestino)
        self.clic("[data-clear-tutor]")
        self.c.aspetta("!document.querySelector('#tutor-chat .msg')")
        self.assertEqual(self.s.get("/api/trash").json, [])
        self.s.risposta_ai("Risposta sui LEGAMI")
        self.manda("Parlami dei legami covalenti")
        self.aspetta_api(f"/api/ai/conversations?scope={self.scope}", lambda d: len(d) == 2)
        self.c.aspetta("document.querySelector('#tutor-chat .conv-title span').textContent === 'Parlami dei legami covalenti'", timeout=15)
        self.assertNotIn("MOLI", self.s.chiamate_ai()[-1]["prompt"], "una chat nuova parte senza i messaggi delle altre")
        # la cronologia: due conversazioni, la ricerca trova quella sulle moli
        self.clic("[data-tutor-hist]")
        self.c.aspetta("document.querySelectorAll('.cr-modal .cr-row').length === 2")
        self.assertTrue(self.c.valuta("document.querySelector('.cr-modal .cr-row').classList.contains('on')"), "l'aperta è in cima ed evidenziata")
        self.scrivi("[data-cr-q]", "MOLI")
        self.c.aspetta("document.querySelectorAll('.cr-modal .cr-row').length === 1 && !!document.querySelector('.cr-modal .cr-row mark')")
        self.clic(".cr-modal .cr-row [data-cr-open]")
        self.c.aspetta("!document.querySelector('.cr-modal') && document.querySelector('#tutor-chat .msgs').textContent.includes('MOLI')")
        self.assertNotIn("LEGAMI", self.c.valuta("document.querySelector('#tutor-chat .msgs').textContent"))
        # continuando, il tutor riceve i messaggi di QUESTA conversazione
        self.s.risposta_ai("Seconda risposta")
        self.manda("E il numero di Avogadro?")
        self.c.aspetta("document.querySelector('#tutor-chat .msgs').textContent.includes('Seconda risposta')", timeout=15)
        prompt = self.s.chiamate_ai()[-1]["prompt"]
        self.assertIn("MOLI", prompt)
        self.assertNotIn("LEGAMI", prompt)

    def test_2_rinomina_fissa_elimina(self):
        self.tutor()
        self.c.aspetta("document.querySelector('#tutor-chat .msg')")
        self.clic("#tutor-chat [data-conv-hist]")
        self.c.aspetta("document.querySelectorAll('.cr-modal .cr-row').length === 2")
        # rinomina dall'elenco: Invio salva
        self.clic(".cr-modal .cr-row:last-child [data-cr-ren]")
        self.c.valuta("""(() => { const i = document.querySelector('.cr-modal .conv-in'); i.value = 'Legami <b>chimici</b>';
            i.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true})); })()""")
        self.aspetta_api(f"/api/ai/conversations?scope={self.scope}", lambda d: any(c["title"] == "Legami <b>chimici</b>" for c in d))
        self.c.aspetta("document.querySelector('.cr-modal .cr-row:last-child .cr-t b').textContent === 'Legami <b>chimici</b>'")
        # fissa: va in cima
        self.clic(".cr-modal .cr-row:last-child [data-cr-pin]")
        d = self.aspetta_api(f"/api/ai/conversations?scope={self.scope}", lambda d: d[0]["pinned"])
        self.assertEqual(d[0]["title"], "Legami <b>chimici</b>")
        self.c.aspetta("document.querySelector('.cr-modal .cr-row').classList.contains('pin')")
        # elimina: nel cestino, con la conversazione intera
        self.clic(".cr-modal .cr-row.pin [data-cr-del]")
        self.aspetta_api(f"/api/ai/conversations?scope={self.scope}", lambda d: len(d) == 1)
        voci = self.s.get("/api/trash").json
        self.assertEqual((voci[0]["kind"], voci[0]["messages"]), ("conversations", 2))
        self.s.post(f"/api/trash/{voci[0]['id']}/restore")
        self.assertEqual(len(self.convs()), 2)
        self.c.valuta("document.querySelector('.cr-modal [data-close]').click()")

    def test_3_file_del_tutor_riapre_la_conversazione(self):
        mole = next(c for c in self.convs() if c["title"] == "Che cos'è una mole?")
        self.s.carica(self.corso["id"], "grafico.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 40, origin="tutor",
                      conversation_id=mole["id"], title="Grafico")
        self.tutor()
        self.c.valuta("location.reload()")          # il file è arrivato dall'API: la pagina lo legge ricaricando
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.c.pompa(1.5)
        self.c.aspetta("document.querySelector('#tutor-chat .msg')")
        # apro l'altra conversazione, poi il file riporta a quella da cui è nato
        altra = next(c for c in self.convs() if c["id"] != mole["id"])
        self.c.valuta(f"document.querySelector('[data-tutor-hist]').click()")
        self.c.aspetta("document.querySelectorAll('.cr-modal .cr-row').length === 2")
        self.clic(f".cr-modal [data-cr-id='{altra['id']}'] [data-cr-open]")
        self.c.aspetta(f"document.querySelector('#tutor-chat .conv-title span').textContent === {json.dumps(altra['title'])}")
        self.clic(f"[data-open-conv='{mole['id']}']")
        self.c.aspetta("document.querySelector('#tutor-chat .conv-title span').textContent === \"Che cos'è una mole?\"")

    def test_4_telefono_pannello_dal_basso(self):
        self.tutor("telefono")
        self.c.aspetta("document.querySelector('#tutor-chat .msg')")
        self.clic("#tutor-chat [data-conv-hist]")
        self.c.aspetta("document.querySelectorAll('.cr-sheet .cr-row').length === 2")
        self.assertFalse(self.c.valuta("!!document.querySelector('.cr-modal')"))
        self.assertLessEqual(self.c.valuta("document.documentElement.scrollWidth"), self.c.valuta("innerWidth"))
        self.assertLessEqual(self.c.valuta("Math.round(document.querySelector('.cr-sheet .wsheet').getBoundingClientRect().right)"),
                             self.c.valuta("innerWidth"))
        self.clic(".cr-sheet [data-close]")
        self.c.aspetta("!document.querySelector('.cr-sheet')")


class ModelloPerAttivita(ConChrome):
    """Modello per attività: la sezione nelle Impostazioni (una riga per attività, ripristina), il menu del tutor che vale
    solo per la chat aperta e torna al predefinito con una nuova chat, il menu accanto a Dispensa PDF e ai quiz che vale per
    una sola richiesta, il modello sotto ogni risposta."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})
        cls.corso = cls.s.post("/api/courses", {"name": "Termodinamica"}).json

    def argv(self):
        a = self.s.chiamate_ai()[-1]["argv"]
        return a[a.index("--model") + 1], a[a.index("--effort") + 1]

    def tutor(self, schermo="Mac"):
        self.apri(schermo, False)
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('#tutor-chat .conv-title') && document.querySelector('.model-box')?.textContent.trim().length > 12", timeout=15)

    def manda(self, testo):
        self.scrivi("#tutor-chat textarea", testo)
        self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")

    def apri_ai(self):
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def test_1_impostazioni_una_riga_per_attivita(self):
        self.s.put("/api/settings", {"ai": {"tasks": {}}})
        self.apri("Mac", False)
        self.errori()
        self.apri_ai()
        self.c.aspetta("document.querySelectorAll('#s-tasks .tk-row').length === 8", timeout=10)
        self.assertIn("Haiku", self.c.valuta("document.querySelector('#s-tasks .note').textContent"))
        # la riga della dispensa: Sonnet, alto; cambio in Opus, alto → salvato
        self.assertEqual(self.c.valuta("[document.querySelector('[data-task-model=dispensa]').value, document.querySelector('[data-task-effort=dispensa]').value].join()"), "claude_code|sonnet,high")
        self.c.valuta("""(() => { const e = document.querySelector('[data-task-model=dispensa]'); e.value = 'claude_code|opus'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"].get("dispensa") == {"provider": "claude_code", "model": "opus", "effort": "high"})
        self.assertEqual(list(self.s.get("/api/bootstrap").json["settings"]["ai"]["tasks"]), ["dispensa"], "solo le scelte diverse dal predefinito")
        self.clic("#s-tasks-reset")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"] == {})
        self.c.aspetta("document.querySelector('[data-task-model=dispensa]')?.value === 'claude_code|sonnet'")

    def test_2_menu_della_chat_solo_per_questa_chat(self):
        self.s.put("/api/settings", {"ai": {"tasks": {}}})
        self.tutor()
        self.assertIn("solo per questa chat", self.c.valuta("document.querySelector('.model-box').textContent"))
        self.assertIn("Sonnet · medio", self.c.valuta("document.querySelector('.model-box [data-model-sel] option').textContent"))
        self.c.valuta("""(() => { const e = document.querySelector('.model-box [data-model-sel]'); e.value = 'claude_code|opus'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.s.risposta_ai("Risposta con Opus")
        self.manda("Prima domanda")
        self.c.aspetta("document.querySelector('#tutor-chat .msg-model')", timeout=20)
        self.assertEqual(self.argv(), ("opus", "medium"))
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('#tutor-chat .msg-model')].pop().textContent"), "Opus · medio")
        self.assertEqual(self.s.get("/api/bootstrap").json["settings"]["ai"]["tasks"], {}, "le impostazioni non cambiano")
        # la risposta riaperta dalla cronologia ricorda il modello
        cid = self.s.get(f"/api/ai/conversations?scope=course:{self.corso['id']}").json[0]["id"]
        self.assertEqual(self.s.get(f"/api/ai/conversations/{cid}").json["messages"][-1]["model"], "Opus · medio")
        # una nuova chat torna al predefinito
        self.clic("[data-clear-tutor]")
        self.c.aspetta("document.querySelector('.model-box [data-model-sel]').value === ''")
        self.s.risposta_ai("Risposta predefinita")
        self.manda("Seconda domanda")
        self.c.aspetta("document.querySelector('#tutor-chat .msg-model')", timeout=20)
        self.assertEqual(self.argv(), ("sonnet", "medium"))

    def test_3_dispensa_e_quiz_al_volo(self):
        self.s.put("/api/settings", {"ai": {"tasks": {}}})
        self.tutor()
        self.c.aspetta("document.querySelector('#tutor-chat [data-task-sel=dispensa]') && !document.querySelector('#tutor-chat [data-task-sel=dispensa]').hidden", timeout=10)
        # Dispensa PDF: il pulsante riempie la richiesta, il menu vicino sceglie Opus solo per questa dispensa
        self.c.valuta("document.querySelector('#tutor-chat [data-chip=\"5\"]').click()")
        self.c.valuta("""(() => { const e = document.querySelector('#tutor-chat [data-task-sel=dispensa]'); e.value = 'claude_code|opus'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        n = self.c.valuta("document.querySelectorAll('#tutor-chat .msg-model').length")
        self.s.risposta_ai("Ecco la dispensa.")
        self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")
        self.c.aspetta(f"document.querySelectorAll('#tutor-chat .msg-model').length === {n + 1}", timeout=20)
        self.assertEqual(self.argv(), ("opus", "high"))
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('#tutor-chat .msg-model')].pop().textContent"), "Opus · alto")
        # la richiesta dopo torna al predefinito della chat
        self.manda("E un'altra domanda")
        self.c.aspetta(f"document.querySelectorAll('#tutor-chat .msg-model').length === {n + 2}", timeout=20)
        self.assertEqual(self.argv(), ("sonnet", "medium"))
        # quiz: la finestra ha il suo menu
        self.s.risposta_ai('{"title": "Quiz", "questions": [{"q": "Q?", "options": ["a", "b"], "answer": 0}]}')
        self.clic("[data-gen=quiz]")
        self.c.aspetta("document.querySelector('#gm') && !document.querySelector('#gml').hidden", timeout=10)
        self.c.valuta("document.querySelector('#gm').value = 'claude_code|haiku'")
        self.c.valuta("document.querySelector('[data-go]').click()")
        self.c.aspetta("document.querySelector('.quiz, #score, .q-opt')", timeout=30)
        self.assertEqual(self.argv(), ("haiku", "medium"))

    def test_4_claude_e_modelli_locali_insieme(self):
        o = aiuti.FintoOllama()
        self.s.put("/api/settings", {"ai": {"provider": "claude_code", "tasks": {}, "ollama_url": o.url}})
        try:
            self.apri("Mac", False)
            self.c.valuta("location.reload()")         # i modelli si leggono una volta per pagina
            self.c.pompa(0.5)
            self.c.aspetta(PRONTA, timeout=30)
            self.errori()
            self.apri_ai()
            self.c.aspetta("document.querySelectorAll('#s-tasks .tk-row').length === 8", timeout=10)
            self.c.aspetta("document.querySelector('#s-ostato')?.textContent.includes('2 modelli')", timeout=10)
            # una riga ha i gruppi Claude Code e Ollama, con i modelli dall'elenco di Ollama
            gruppi = self.c.valuta("[...document.querySelectorAll('[data-task-model=flashcards] optgroup')].map(g => g.label + ':' + [...g.children].map(o => o.value).join(','))")
            self.assertEqual(gruppi, ["Claude Code:claude_code|haiku,claude_code|sonnet,claude_code|opus", "Ollama (locale):ollama|qwen3.5:9b,ollama|qwen3.5:4b",
                                  "Google Gemini:gemini|"])        # Gemini senza chiave: la voce che lo collega
            self.c.valuta("""(() => { const e = document.querySelector('[data-task-model=flashcards]'); e.value = 'ollama|qwen3.5:4b'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
            self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"].get("flashcards") == {"provider": "ollama", "model": "qwen3.5:4b"})
            self.c.aspetta("document.querySelector('[data-task-model=flashcards]')?.value === 'ollama|qwen3.5:4b' && !document.querySelector('[data-task-effort=flashcards]')")
            # nel tutor: il menu della chat passa a un modello locale solo per questa chat
            self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
            self.c.aspetta("document.querySelector('.model-box [data-model-sel] optgroup[label^=Ollama]')", timeout=15)
            self.clic("[data-clear-tutor]")
            self.c.valuta("""(() => { const e = document.querySelector('.model-box [data-model-sel]'); e.value = 'ollama|qwen3.5:9b'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
            n = len(self.s.chiamate_ai())
            self.manda("Domanda al modello locale")
            self.c.aspetta("[...document.querySelectorAll('#tutor-chat .msg-model')].pop()?.textContent === 'Qwen 3.5 9B (locale)'", timeout=20)
            self.assertEqual(len(self.s.chiamate_ai()), n, "Claude non è stato chiamato")
            self.assertEqual(o.ultima()["model"], "qwen3.5:9b")
            self.assertIn("Risposta locale finta.", self.c.valuta("[...document.querySelectorAll('#tutor-chat .msg.assistant')].pop().textContent"))
            # Ollama spento: la riga lo dice e la scelta resta
            self.s.put("/api/settings", {"ai": {"ollama_url": aiuti.SPENTO}})
            self.vai_a("#/suite")
            self.apri_ai()
            self.c.aspetta("document.querySelector('#s-tasks .tk-warn')?.textContent.includes('Ollama non risponde')", timeout=10)
            self.assertIn("(non trovato)", self.c.valuta("document.querySelector('[data-task-model=flashcards]').selectedOptions[0].textContent"))
            self.assertIn("non risponde", self.c.valuta("document.querySelector('#s-ostato').textContent"))
        finally:
            self.s.put("/api/settings", {"ai": {"provider": "claude_code", "tasks": {}, "ollama_url": aiuti.SPENTO}})
            o.ferma()


class ClaudeNonDisponibileChrome(ConChrome):
    """Il passaggio automatico al modello locale visto dalla pagina: l'etichetta sotto la risposta, l'indicatore
    «Claude» / «Locale (offline)» con «Riprova Claude», «Rifai con …» a metà risposta, l'impostazione."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.o = aiuti.FintoOllama()
        cls.s.put("/api/settings", {"name": "Prova", "ai": {"ollama_url": cls.o.url, "riserva": "qwen3.5:9b", "tasks": {}}})
        cls.corso = cls.s.post("/api/courses", {"name": "Elettronica"}).json

    @classmethod
    def tearDownClass(cls):
        cls.o.ferma()
        super().tearDownClass()

    def tutor(self):
        self.apri("Mac", False)
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.model-box .ai-stato')", timeout=15)

    def manda(self, testo):
        self.scrivi("#tutor-chat textarea", testo)
        self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")

    def test_1_risposta_locale_indicatore_e_riprova(self):
        self.s.post("/api/ai/riprova", {})
        self.tutor()
        self.assertEqual(self.c.valuta("document.querySelector('.model-box .ai-stato').textContent"), "Claude")
        self.s.risposta_ai("!!ERRORE API Error: Connection error.")
        self.manda("Spiegami il transistor")
        self.c.aspetta("[...document.querySelectorAll('#tutor-chat .msg-model.riserva')].pop()?.closest('.msg') && !document.querySelector('#tutor-chat .typing')", timeout=20)
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('#tutor-chat .msg-model')].pop().textContent"),
                         "Risposta di Qwen 3.5 9B (locale): Claude non era disponibile, manca la connessione a internet")
        self.assertIn("Risposta locale finta.", self.c.valuta("[...document.querySelectorAll('#tutor-chat .msg.assistant')].pop().textContent"))
        self.c.aspetta("document.querySelector('.model-box .ai-stato')?.textContent === 'Locale (offline)'", timeout=10)
        self.clic(".model-box [data-riprova-claude]")
        self.c.aspetta("document.querySelector('.model-box .ai-stato')?.textContent === 'Claude'", timeout=10)
        self.assertEqual(self.s.get("/api/ai/status").json["pausa"], {})
        # nell'assistente lo stesso indicatore
        self.clic("[data-act=ai]")
        self.c.aspetta("document.querySelector('#drawer .ai-stato')?.textContent === 'Claude'", timeout=10)

    def test_2_rifai_con_il_modello_locale(self):
        self.s.post("/api/ai/riprova", {})
        self.tutor()
        self.s.risposta_ai("!!PARZIALE" + "Il diodo conduce in un verso. " * 3)
        self.manda("Spiegami il diodo")
        self.c.aspetta("document.querySelector('#tutor-chat [data-rifai]')", timeout=20)
        self.assertIn("Rifai con Qwen 3.5 9B (locale)", self.c.valuta("document.querySelector('#tutor-chat [data-rifai]').textContent"))
        n = len(self.o.richieste)
        self.clic("#tutor-chat [data-rifai]")
        self.c.aspetta(f"[...document.querySelectorAll('#tutor-chat .msg-model')].pop()?.textContent === 'Qwen 3.5 9B (locale)'", timeout=20)
        self.assertEqual(len(self.o.richieste), n + 1)
        self.assertEqual(self.o.ultima()["messages"][-1]["content"].split("\n")[-1], "Spiegami il diodo")

    def test_3_impostazione_del_modello_di_riserva(self):
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")
        self.c.aspetta("document.querySelector('#s-ris-0')", timeout=10)
        # i due menu in ordine, con i modelli di Ollama e (senza chiave) la voce che collega Gemini
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('#s-ris-0 option')].map(o => o.value)"), ["", "ollama|qwen3.5:9b", "ollama|qwen3.5:4b", "gemini|"])
        self.assertEqual(self.c.valuta("document.querySelector('#s-ris-0').value"), "ollama|qwen3.5:9b")
        self.assertEqual(self.c.valuta("document.querySelector('#s-ris-1').value"), "")
        self.c.valuta("""(() => { const e = document.querySelector('#s-ris-1'); e.value = 'ollama|qwen3.5:4b'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"].get("riserve") == [{"provider": "ollama", "model": "qwen3.5:9b"}, {"provider": "ollama", "model": "qwen3.5:4b"}])
        self.c.aspetta("document.querySelector('#s-ris-0')?.value === 'ollama|qwen3.5:9b'", timeout=10)
        self.c.valuta("""(() => { const e = document.querySelector('#s-ris-0'); e.value = ''; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"].get("riserve") == [{"provider": "ollama", "model": "qwen3.5:4b"}])
        self.s.put("/api/settings", {"ai": {"riserva": "qwen3.5:9b"}})

    def test_4_ragionamento_chiuso_sopra_la_risposta(self):
        self.s.put("/api/settings", {"ai": {"tasks": {"tutor": {"provider": "ollama", "model": "qwen3.5:9b"}}}})
        self.o.pensiero, self.o.risposta = "Prima scrivo la legge di Ohm, poi sostituisco i valori.", "La corrente è 2 A."
        try:
            self.tutor()
            self.clic("[data-clear-tutor]")
            self.manda("Quanta corrente passa?")
            self.c.aspetta("[...document.querySelectorAll('#tutor-chat .msg-model')].pop()?.textContent === 'Qwen 3.5 9B (locale)'", timeout=20)
            m = "[...document.querySelectorAll('#tutor-chat .msg.assistant')].pop()"
            self.assertEqual(self.c.valuta(f"{m}.querySelector('.msg-think summary').textContent"), "Ragionamento")
            self.assertFalse(self.c.valuta(f"{m}.querySelector('.msg-think').open"), "chiuso di base")
            self.assertEqual(self.c.valuta(f"{m}.querySelector('.md').textContent.trim()"), "La corrente è 2 A.")
            self.c.valuta(f"{m}.querySelector('.msg-think summary').click()")
            self.assertIn("legge di Ohm", self.c.valuta(f"{m}.querySelector('.msg-think-t').innerText"))
            # riaperta dalla cronologia, il riquadro c'è ancora
            self.c.valuta("location.reload()")
            self.c.pompa(0.5)
            self.c.aspetta(PRONTA, timeout=30)
            self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
            self.c.aspetta("[...document.querySelectorAll('#tutor-chat .msg.assistant')].pop()?.querySelector('.msg-think')", timeout=15)
            # l'interruttore «Ragiona» nelle impostazioni
            self.clic("[data-act=settings]")
            self.c.aspetta("document.querySelector('.set-nav')")
            self.clic("[data-st=ai]")
            self.c.aspetta("document.querySelector('[data-task-think=tutor]')", timeout=10)
            self.assertTrue(self.c.valuta("document.querySelector('[data-task-think=tutor]').checked"))
            self.assertFalse(self.c.valuta("!!document.querySelector('[data-task-think=quiz]')"), "il quiz usa Claude: c'è lo sforzo")
            self.c.valuta("document.querySelector('[data-task-think=tutor]').click()")
            self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"]["tutor"] == {"provider": "ollama", "model": "qwen3.5:9b", "think": False})
        finally:
            self.s.put("/api/settings", {"ai": {"tasks": {}}})
            self.o.pensiero, self.o.risposta = "", "Risposta locale finta."

    def test_5_tieni_il_modello_in_memoria(self):
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")
        self.c.aspetta("document.querySelector('#s-keep')", timeout=10)
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('#s-keep option')].map(o => o.value)"), ["5m", "30m", "0"])
        self.assertEqual(self.c.valuta("document.querySelector('#s-keep').value"), "5m")
        self.c.valuta("""(() => { const e = document.querySelector('#s-keep'); e.value = '0'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["ollama_keep_alive"] == "0")
        self.s.put("/api/settings", {"ai": {"ollama_keep_alive": "5m"}})


class GeminiImpostazioni(ConChrome):
    """Google Gemini nelle Impostazioni: la scheda del fornitore, la chiave incollata e provata (sbagliata: il motivo e non
    si salva; giusta: «Chiave salvata ✓ ···abcd»), il menu dei modelli dall'elenco, Gemini nel «Modello per attività»,
    «Rimuovi la chiave». La chiave non torna mai alla pagina. Con un Gemini finto."""

    @classmethod
    def setUpClass(cls):
        cls.g = aiuti.FintoGemini()
        cls.ambiente = {"LS_GEMINI_URL": cls.g.url}
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls.g.ferma()

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def test_chiave_modelli_e_attivita(self):
        self.s.put("/api/settings", {"ai": {"gemini_avviso_visto": True}})      # la privacy: in test_procedura_guidata_e_privacy
        self.c.vai("about:blank")
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")
        self.c.aspetta("document.querySelector('#s-gkey') && document.querySelectorAll('#s-tasks .tk-row').length === 8", timeout=10)
        self.assertTrue(self.c.valuta("!!document.querySelector('input[name=prov][value=gemini]')"), "manca la scheda di Gemini")
        self.c.valuta("document.querySelector('#s-gemini').closest('details').open = true")
        # una chiave sbagliata: il motivo, e non si salva
        self.scrivi("#s-gkey", "AIzaChiaveSbagliata_000000000000000")
        self.clic("#s-gtest")
        self.c.aspetta("/non è valida/.test(document.querySelector('#s-gres').textContent)", timeout=10)
        self.assertFalse(self.s.get("/api/bootstrap").json["settings"]["ai"]["has_gemini_key"])
        # quella giusta: si salva, la pagina vede solo la fine
        self.scrivi("#s-gkey", "  " + aiuti.CHIAVE_GEMINI + " ")
        self.clic("#s-gtest")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["has_gemini_key"])
        self.c.aspetta("document.querySelector('#s-gemini')?.textContent.includes('Chiave salvata ✓ ···abcd')", timeout=10)
        self.c.aspetta("document.querySelector('#s-gmodel')?.value === 'gemini-3.8-flash'", timeout=10)
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('#s-gmodel option')].map(o => o.textContent)"),
                         ["Gemini 3.8 Flash · proposto", "Gemini 3.5 Flash-Lite", "Gemini 2.5 Flash", "Gemini 4 Neon"])
        self.assertNotIn(aiuti.CHIAVE_GEMINI[:-4], self.c.valuta("document.documentElement.outerHTML"))
        # Gemini per le flashcard, con lo sforzo dell'attività
        self.assertIn("Google Gemini", self.c.valuta("[...document.querySelectorAll('[data-task-model=flashcards] optgroup')].map(g => g.label).join()"))
        self.c.valuta("""(() => { const e = document.querySelector('[data-task-model=flashcards]'); e.value = 'gemini|gemini-3.5-flash-lite'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"].get("flashcards") == {"provider": "gemini", "model": "gemini-3.5-flash-lite", "effort": "low"})
        # «Rimuovi la chiave», con la conferma
        self.c.aspetta("document.querySelector('#s-gdel')", timeout=10)
        self.clic("#s-gdel")
        self.c.aspetta("document.querySelector('.modal-wrap [data-ok]')")
        self.clic(".modal-wrap [data-ok]")
        self.aspetta_api("/api/bootstrap", lambda d: not d["settings"]["ai"]["has_gemini_key"])
        self.c.aspetta("document.querySelector('[data-task-model=flashcards]') && /Manca la chiave di Gemini/.test(document.querySelector('#s-tasks').textContent)", timeout=10)
        self.s.put("/api/settings", {"ai": {"tasks": {}}})

    def test_procedura_guidata_e_privacy(self):
        """Scegliere Gemini senza chiave: prima la conferma sulla privacy («Ho capito», una volta sola), poi la procedura
        in 3 passi con i disegni; la chiave sbagliata dice il motivo, quella giusta «Collegato ✓» e la scelta si salva.
        L'avviso sulla privacy accanto al fornitore e nella chat; «La mia chiave è del piano a pagamento» lo toglie."""
        self.s.delete("/api/ai/gemini/chiave")
        self.s.put("/api/settings", {"ai": {"tasks": {}, "gemini_avviso_visto": False, "gemini_pagamento": False}})
        self.c.vai("about:blank")             # la pagina si ricarica davvero, con le impostazioni di adesso
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")
        self.c.aspetta("document.querySelectorAll('#s-tasks .tk-row').length === 8", timeout=10)
        self.assertIn("Gemini e la privacy", self.c.valuta("document.querySelector('.gm-privacy-breve')?.textContent || ''"))
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('[data-task-model=flashcards] option')].filter(o => o.value.startsWith('gemini')).map(o => o.textContent)"),
                         ["Collega Gemini con la tua chiave…"])
        # la scelta: prima la privacy
        self.c.valuta("""(() => { const e = document.querySelector('[data-task-model=flashcards]'); e.focus(); e.value = 'gemini|'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.c.aspetta("[...document.querySelectorAll('.modal-wrap h2')].some(h => h.textContent === 'Prima di usare Gemini')", timeout=10)
        self.assertEqual(self.c.valuta("document.querySelector('[data-task-model=flashcards]').value"), "claude_code|haiku", "intanto la scelta torna quella di prima")
        self.assertIn("migliorare i suoi prodotti", self.c.valuta("document.querySelector('.gm-conferma').textContent"))
        self.clic(".modal-wrap:has(.gm-conferma) [data-ok]")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["gemini_avviso_visto"])
        # poi la procedura: 3 passi, un disegno per passo, il link ad AI Studio e «Gratis o a pagamento?»
        self.c.aspetta("document.querySelector('.gm-proc .gm-figura svg')", timeout=10)
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('.gm-passi li')].map(l => l.textContent.slice(1))"),
                         ["Crea la tua chiave gratuita", "Copia la chiave", "Incollala qui"])
        self.assertEqual(self.c.valuta("document.querySelector('.gm-testo a.btn').href"), "https://aistudio.google.com/apikey")
        self.assertIn("Gratis o a pagamento?", self.c.valuta("document.querySelector('.gm-gratis summary').textContent"))
        self.assertIn("Guida completa", self.c.valuta("document.querySelector('.gm-piede').textContent"))
        self.assertEqual(self.c.valuta("document.querySelector('.gm-piede a').getAttribute('href')"), "/docs/guida-gemini.pdf")
        self.clic("#gp-avanti")
        self.c.aspetta("document.querySelector('.gm-testo h3').textContent === 'Passo 2 · Copia la chiave'")
        self.assertIn("Non darla a nessuno", self.c.valuta("document.querySelector('.gm-attenzione').textContent"))
        self.clic("#gp-avanti")
        self.c.aspetta("document.querySelector('#gp-chiave')")
        self.scrivi("#gp-chiave", "AIzaChiaveSbagliata_000000000000000")
        self.clic("#gp-prova")
        self.c.aspetta("/non è valida/.test(document.querySelector('#gp-esito').textContent)", timeout=10)
        self.scrivi("#gp-chiave", aiuti.CHIAVE_GEMINI)
        self.clic("#gp-prova")
        self.c.aspetta("/Collegato ✓/.test(document.querySelector('#gp-esito').textContent)", timeout=10)
        self.assertEqual(self.c.valuta("document.querySelector('#gp-avanti').textContent"), "Fine")
        self.assertNotIn(aiuti.CHIAVE_GEMINI[:-4], self.c.valuta("document.documentElement.outerHTML"))
        self.clic("#gp-avanti")
        # la scelta di prima si rifà da sola, con il Flash proposto
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"].get("flashcards", {}).get("provider") == "gemini")
        self.assertEqual(self.s.get("/api/bootstrap").json["settings"]["ai"]["tasks"]["flashcards"]["model"], "gemini-3.8-flash")
        # una seconda scelta di Gemini: niente più finestre
        self.c.aspetta("document.querySelector('[data-task-model=quiz] option[value=\"gemini|gemini-4-neon\"]')", timeout=10)
        self.c.valuta("""(() => { const e = document.querySelector('[data-task-model=quiz]'); e.value = 'gemini|gemini-4-neon'; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["tasks"].get("quiz", {}).get("model") == "gemini-4-neon")
        self.assertFalse(self.c.valuta("[...document.querySelectorAll('.modal-wrap h2')].some(h => h.textContent === 'Prima di usare Gemini')"))
        # l'avviso nel riquadro di Gemini, e l'interruttore del piano a pagamento
        self.c.aspetta("document.querySelector('#s-gemini .gm-privacy')", timeout=10)
        self.c.valuta("""(() => { const e = document.querySelector('#s-gpaga'); e.checked = true; e.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["ai"]["gemini_pagamento"])
        self.c.aspetta("document.querySelector('#s-gemini') && !document.querySelector('#s-gemini .gm-privacy') && !document.querySelector('.gm-privacy-breve')", timeout=10)
        self.s.put("/api/settings", {"ai": {"gemini_pagamento": False}})
        # nella chat: «Gemini · piano gratuito» accanto al modello
        c = self.s.post("/api/courses", {"name": "Analisi"}).json
        self.s.put("/api/settings", {"ai": {"tasks": {"tutor": {"provider": "gemini", "model": "gemini-3.8-flash"}}}})
        self.c.vai("about:blank")
        self.apri("Mac", False)
        self.vai_a(f"#/studio/{c['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.model-box .ai-stato.gem')", timeout=15)
        self.assertEqual(self.c.valuta("document.querySelector('.model-box .ai-stato.gem').textContent"), "Gemini · piano gratuito")
        self.assertIn("migliorare i suoi prodotti", self.c.valuta("document.querySelector('.model-box .ai-stato.gem').title"))
        self.s.put("/api/settings", {"ai": {"tasks": {}}})
        self.s.delete("/api/ai/gemini/chiave")


class GeminiCompatibilita(ConChrome):
    """Fase 3 di Gemini: una risposta di Gemini (finto) con formule nei quattro modi, circuito, molecola, grafico, svg,
    scena di fisica, codice e azioni dell'agenda si disegna nel tutor come quella di Claude; una dispensa scritta da
    Gemini diventa il PDF tra i materiali."""

    @classmethod
    def setUpClass(cls):
        cls.g = aiuti.FintoGemini()
        cls.ambiente = {"LS_GEMINI_URL": cls.g.url}
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})
        assert cls.s.post("/api/ai/gemini/prova", {"chiave": aiuti.CHIAVE_GEMINI}).json["ok"]
        cls.s.put("/api/settings", {"ai": {"gemini_avviso_visto": True, "tasks": {
            t: {"provider": "gemini", "model": "gemini-3.8-flash"} for t in ("tutor", "dispensa")}}})
        cls.corso = cls.s.post("/api/courses", {"name": "Elettronica", "features": {
            "circuiti": {"abilitato": True, "on": True}, "molecole": {"abilitato": True, "on": True},
            "codice": {"abilitato": True, "on": True}, "fisica": {"abilitato": True, "on": True}}}).json
        scope = f"course:{cls.corso['id']}"
        cls.g.risposta = aiuti.RISPOSTA_CON_TUTTO
        ev = aiuti.leggi_sse(cls.s.post("/api/ai/chat", {"scope": scope, "message": "Mostrami tutto"}).corpo)
        cls.g.risposta = '<dispensa titolo="Il diodo">\n# Il diodo\nLa corrente: $I = I_s(e^{V/V_T}-1)$.\n</dispensa>'
        aiuti.leggi_sse(cls.s.post("/api/ai/chat", {"scope": scope, "message": "Fammi una dispensa", "task": "dispensa",
                                                     "conversation_id": ev[-1]["conversation_id"]}).corpo)

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls.g.ferma()

    def test_risposta_disegnata_e_dispensa_in_pdf(self):
        self.apri("Mac")
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        q = "document.querySelector('#tutor-chat')"
        self.c.aspetta(f"{q}?.querySelector('figure.circ .circ-draw svg') && {q}.querySelector('figure.mol svg')"
                       f" && {q}.querySelector('.js-plotly-plot') && {q}.querySelector('figure.fis')?._fis", timeout=40)
        d = self.c.valuta(f"""(() => {{ const t = {q}; return {{
            katex: t.querySelectorAll('.katex').length, display: t.querySelectorAll('.katex-display').length,
            figure: t.querySelectorAll('figure.viz').length, errori: t.querySelectorAll('.viz-err').length,
            svg: !!t.querySelector('figure.viz .viz-paper img[alt="Disegno del tutor"]'),
            codice: [...t.querySelectorAll('pre code')].some(c => c.textContent.includes('print("ciao")')),
            azioni: [...t.querySelectorAll('.actions-box .act')].map(a => a.querySelector('b').textContent),
            grezzo: t.textContent.includes('```') }}; }})()""")
        self.assertGreaterEqual(d["katex"], 4, d)
        self.assertGreaterEqual(d["display"], 2, d)
        self.assertEqual((d["figure"], d["errori"], d["svg"], d["codice"]), (5, 0, True, True), d)
        self.assertEqual(d["azioni"], ["Ripassa la legge di Ohm"])
        self.assertFalse(d["grezzo"], "un blocco è rimasto scritto come testo")
        # la dispensa di Gemini: «Crea il PDF» la stampa e la salva tra i materiali
        self.clic("#tutor-chat .doc-card [data-doc-make]")
        self.c.aspetta("document.querySelector('#tutor-chat .doc-card[data-state=ready]')", timeout=150)
        mats = self.s.get(f"/api/materials?course_id={self.corso['id']}").json
        self.assertTrue(any(m["title"] == "Il diodo" and m["mime"] == "application/pdf" for m in mats), mats)
        self.assertEqual(self.errori(), [])


class AllegatiChat(ConChrome):
    """Allegati nella chat: incolla un'immagine (ridotta a 2000 px, JPEG), trascina un PDF, la X toglie, l'invio carica e
    manda all'AI solo quegli allegati, miniatura nel messaggio e visualizzatore, «Salva nei materiali», telefono a 320 px,
    avviso prima dell'invio con Ollama senza visione."""

    # un'immagine vera 3000×1800 fatta con una tela, e un PDF piccolo
    FILE_JS = """async () => { const cv = document.createElement('canvas'); cv.width = 3000; cv.height = 1800;
        const g = cv.getContext('2d'); g.fillStyle = '#2a7de1'; g.fillRect(0, 0, 3000, 1800);
        const png = await new Promise(r => cv.toBlob(r, 'image/png'));
        return { img: new File([png], 'lavagna.png', {type: 'image/png'}),
                 pdf: new File([new TextEncoder().encode('%PDF-1.4\\n% prova')], 'esercizi.pdf', {type: 'application/pdf'}) }; }"""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})
        cls.corso = cls.s.post("/api/courses", {"name": "Geometria"}).json
        cls.cartella = cls.s.post("/api/folders", {"course_id": cls.corso["id"], "name": "Foto della lavagna"}).json

    def tutor(self, schermo="Mac"):
        self.apri(schermo, False)
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('#tutor-chat textarea')", timeout=15)

    def incolla(self, quali):
        self.c.valuta(f"""(async () => {{ const f = await ({self.FILE_JS})(); const dt = new DataTransfer();
            for (const k of {json.dumps(quali)}) dt.items.add(f[k]);
            document.querySelector('#tutor-chat textarea').dispatchEvent(new ClipboardEvent('paste', {{clipboardData: dt, bubbles: true, cancelable: true}})); }})()""")

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def test_1_incolla_trascina_togli_invia(self):
        self.tutor()
        # il testo incollato resta testo
        self.c.valuta("""(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'solo testo');
            document.querySelector('#tutor-chat textarea').dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true})); })()""")
        self.assertFalse(self.c.valuta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length"))
        self.incolla(["img"])
        self.c.aspetta("document.querySelectorAll('#tutor-chat .att-prev img').length === 1", timeout=15)
        self.assertEqual(self.c.valuta("document.querySelector('#tutor-chat .att-prev .att-n').textContent"), "lavagna.jpg")
        # trascinamento: la zona si illumina, il PDF si aggiunge
        self.c.valuta(f"""(async () => {{ const f = await ({self.FILE_JS})(); const dt = new DataTransfer(); dt.items.add(f.pdf);
            const chat = document.querySelector('#tutor-chat');
            chat.dispatchEvent(new DragEvent('dragenter', {{dataTransfer: dt, bubbles: true, cancelable: true}}));
            window.__drop = chat.classList.contains('drop-on');
            chat.dispatchEvent(new DragEvent('drop', {{dataTransfer: dt, bubbles: true, cancelable: true}})); }})()""")
        self.c.aspetta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length === 2", timeout=10)
        self.assertTrue(self.c.valuta("window.__drop"))
        self.assertFalse(self.c.valuta("document.querySelector('#tutor-chat').classList.contains('drop-on')"))
        # la X toglie il PDF
        self.clic("#tutor-chat .att-prev:last-child [data-att-del]")
        self.c.aspetta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length === 1")
        # invio: l'immagine arriva al server ridotta (JPEG, lato lungo 2000) e all'AI solo con questo messaggio
        self.s.risposta_ai("Vedo una lavagna blu.")
        self.scrivi("#tutor-chat textarea", "Cosa c'è sulla lavagna?")
        self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")
        self.c.aspetta("document.querySelector('#tutor-chat .msg.user .att-open img')?.complete && document.querySelector('#tutor-chat .msg-model')", timeout=20)
        self.assertTrue(self.c.valuta("document.querySelector('#tutor-chat .att-list').hidden"))
        riga = self.s.sql("SELECT id, mime, conversation_id FROM chat_files")[0]
        self.assertEqual(riga[1], "image/jpeg")
        self.assertIsNotNone(riga[2])
        lato = self.c.valuta(f"""(async () => {{ const b = await (await fetch('/api/ai/allegati/{riga[0]}')).blob(); const i = await createImageBitmap(b); return [i.width, i.height]; }})()""")
        self.assertEqual(lato, [2000, 1200])
        ch = self.s.chiamate_ai()[-1]
        self.assertEqual(list(ch["cartelle"].values()), [["01-lavagna.jpg"]])
        # il messaggio dopo non la rimanda
        self.s.risposta_ai("Sì.")
        self.scrivi("#tutor-chat textarea", "E il colore?")
        self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")
        self.c.aspetta("document.querySelectorAll('#tutor-chat .msg-model').length === 2", timeout=20)
        ch = self.s.chiamate_ai()[-1]
        self.assertEqual(ch["cartelle"], {})
        self.assertIn("[immagine allegata prima: lavagna.jpg]", ch["prompt"])

    def test_2_visualizzatore_e_salva_nei_materiali(self):
        self.tutor()
        self.c.aspetta("document.querySelector('#tutor-chat .msg.user [data-att-open]')", timeout=15)
        self.clic("#tutor-chat .msg.user [data-att-open]")
        self.c.aspetta("document.querySelector('#viewer .vw-body img')", timeout=10)
        self.c.valuta("document.querySelector('[data-vw-close]')?.click()")
        self.clic("#tutor-chat .msg.user [data-att-save]")
        self.c.aspetta("document.querySelector('#as-f')")
        self.c.valuta(f"document.querySelector('#as-f').value = {json.dumps(self.cartella['id'])}")
        self.clic("[data-as-ok]")
        d = self.aspetta_api("/api/materials", lambda d: any(m["filename"] == "lavagna.jpg" for m in d))
        m = next(x for x in d if x["filename"] == "lavagna.jpg")
        self.assertEqual((m["course_id"], m["folder_id"]), (self.corso["id"], self.cartella["id"]))

    def test_3_telefono_320_e_menu_della_graffetta(self):
        self.c.schermo(320, 640, True)
        self.c.tema(False)
        self.c.vai(BASE + "?tel320#/suite", pronto=PRONTA, timeout=30)
        self.c.pompa(0.8)
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('#tutor-chat textarea')", timeout=15)
        self.incolla(["img", "pdf"])
        self.c.aspetta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length === 2", timeout=15)
        self.assertLessEqual(self.c.valuta("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth"), 1)
        if self.c.valuta("matchMedia('(pointer: coarse)').matches"):
            self.clic("#tutor-chat [data-clip]")
            self.c.aspetta("document.querySelectorAll('#tutor-chat .clip-menu button').length === 3")
            self.assertIn("Scatta foto", self.c.valuta("document.querySelector('#tutor-chat .clip-menu').textContent"))
            self.assertEqual(self.c.valuta("document.querySelector('#tutor-chat [data-file-cam]').getAttribute('capture')"), "environment")
        # 6 allegati: il sesto è rifiutato con un messaggio chiaro
        self.incolla(["img", "img", "img", "img"])
        self.c.aspetta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length === 5", timeout=20)
        self.c.valuta("document.querySelectorAll('#tutor-chat [data-att-del]').forEach(() => document.querySelector('#tutor-chat [data-att-del]')?.click())")
        self.c.aspetta("!document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length")

    def test_4_ollama_senza_visione_avvisa_prima(self):
        self.s.put("/api/settings", {"ai": {"provider": "ollama", "ollama_url": "http://127.0.0.1:9", "ollama_model": "llama3.1"}})
        try:
            self.apri()
            self.c.valuta("location.reload()")
            self.c.pompa(0.5)
            self.c.aspetta(PRONTA, timeout=30)
            self.errori()
            self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
            self.c.aspetta("document.querySelector('#tutor-chat textarea')", timeout=15)
            n = len(self.s.chiamate_ai())
            self.incolla(["img"])
            self.c.aspetta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length === 1", timeout=15)
            self.scrivi("#tutor-chat textarea", "Cosa vedi?")
            self.c.valuta("document.querySelector('#tutor-chat form').requestSubmit()")
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('non legge le immagini'))", timeout=10)
            self.assertEqual(self.c.valuta("document.querySelectorAll('#tutor-chat .att-prev:not(.att-wait)').length"), 1, "l'allegato resta")
            self.assertEqual(self.c.valuta("document.querySelector('#tutor-chat textarea').value"), "Cosa vedi?")
            self.assertEqual(len(self.s.chiamate_ai()), n)
        finally:
            self.s.put("/api/settings", {"ai": {"provider": "claude_code"}})


class LaboratorioCodice(ConChrome):
    """C1: dopo i controlli sull'origine delle richieste i laboratori funzionano ancora: Python nel browser (l'input
    passa dal server) e C compilato sul Mac, con il programma di esempio che chiede due valori."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.corso = cls.s.post("/api/courses", {"name": "Programmazione", "features": {"codice": {
            "abilitato": True, "on": True, "python": True, "cpp": True, "avvertenze": True}}}).json

    def rispondi(self, domanda, testo):
        self.c.aspetta(f"document.querySelector('.kc-out')?.textContent.includes({json.dumps(domanda)})", timeout=120)
        self.c.aspetta("(() => { const f = document.querySelector('.kc-in'); return f && !f.hidden; })()", timeout=30)
        self.c.valuta(f"""(() => {{ const f = document.querySelector('.kc-field'); f.value = {json.dumps(testo)};
            f.dispatchEvent(new Event('input', {{bubbles: true}})); document.querySelector('.kc-in').requestSubmit(); }})()""")

    def test_python_e_c_con_input(self):
        self.apri("Mac")
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.ce-run') && !document.querySelector('.ce-run').disabled", timeout=60)
        for lingua in ("python", "c"):
            with self.subTest(lingua):
                if lingua == "c" and not (self.s.get("/api/code/status").json or {}).get("c"):
                    self.skipTest("nessun compilatore C su questo Mac")
                self.c.valuta(f"""(() => {{ const s = document.querySelector('.ce-lang'); if (s.value !== {json.dumps(lingua)}) {{
                    s.value = {json.dumps(lingua)}; s.dispatchEvent(new Event('change', {{bubbles: true}})); }}
                    document.querySelector('.kc-clear')?.click(); }})()""")
                self.c.aspetta("document.querySelector('.ce-run') && !document.querySelector('.ce-run').disabled", timeout=60)
                self.clic(".ce-run")
                self.rispondi("Come ti chiami?", "Ada")
                self.rispondi("Quanti anni hai?", "20")
                self.c.aspetta("document.querySelector('.kc-out').textContent.includes('Ciao Ada! Tra 10 anni ne avrai 30.')", timeout=60)
                self.assertEqual(self.errori(), [])


    # ---- L3: aprire un programma dai materiali non butta via le modifiche non salvate
    def test_aprire_un_programma_chiede_conferma_se_ci_sono_modifiche(self):
        mat = self.s.carica(self.corso["id"], "esempio-l3.py", b"print('dal materiale')\n").json
        self.apri("Mac")
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.ce-run') && !document.querySelector('.ce-run').disabled", timeout=60)
        apri = f"""(async () => {{ const {{ S }} = await import('/js/store.js'), m = await import('/js/codelab.js');
            window.__apertura = m.codeOpenFile(S.courses.find(c => c.id === {json.dumps(self.corso['id'])}), {json.dumps(mat['id'])}); }})()"""
        dialogo = "[...document.querySelectorAll('.modal-wrap')].find(m => m.textContent.includes('modifiche non salvate'))"
        conferma = f"!!{dialogo}"
        editor = "document.querySelector('.cm-content').innerText.replace(/\\u00a0/g, ' ')"
        # 1) nessuna modifica (il programma di esempio): si apre subito, senza domande
        self.c.valuta("""(() => { const s = document.querySelector('.ce-lang'); if (s.value !== 'python') {
            s.value = 'python'; s.dispatchEvent(new Event('change', {bubbles: true})); } })()""")
        self.c.valuta(apri)
        self.c.aspetta(f"{editor}.includes('dal materiale')", timeout=20)
        self.assertFalse(self.c.valuta(conferma), "domanda inutile: non c'era niente da perdere")
        # 2) una modifica tua, non salvata: prima di sostituirla chiede, e «Annulla» lascia tutto com'era
        self.c.valuta("document.querySelector('.cm-content').focus()")
        self.c.pompa(0.3)
        self.c.chiama("Input.insertText", text="# modifica mia\n")
        self.c.pompa(0.4)
        self.assertIn("modifica mia", self.c.valuta(editor))
        self.c.valuta(apri)
        self.c.aspetta(conferma, timeout=20)
        self.c.valuta(f"{dialogo}.querySelector('[data-close]').click()")
        self.c.pompa(0.4)
        self.assertIn("modifica mia", self.c.valuta(editor), "«Annulla» doveva lasciare il programma com'era")
        # 3) confermando, si apre il file dei materiali
        self.c.valuta(apri)
        self.c.aspetta(conferma, timeout=20)
        self.c.valuta(f"{dialogo}.querySelector('[data-ok]').click()")
        self.c.aspetta(f"{editor}.includes('dal materiale') && !{editor}.includes('modifica mia')", timeout=20)
        # le altre prove della classe partono dal programma di esempio: si toglie la bozza lasciata nel browser
        self.c.valuta("Object.keys(localStorage).filter(k => k.startsWith('ls-code:')).forEach(k => localStorage.removeItem(k))")
        self.c.valuta("location.reload()")
        self.c.pompa(1)
        self.assertEqual(self.errori(), [])

    # ---- L1: Python gira in un iframe isolato (origine opaca, niente cookie, rete solo verso i file di Pyodide)
    def programma(self, codice):
        """Scrive il programma nell'editor (come un incolla) e lo avvia; aspetta la fine."""
        self.c.valuta("""(() => { const s = document.querySelector('.ce-lang'); if (s.value !== 'python') {
            s.value = 'python'; s.dispatchEvent(new Event('change', {bubbles: true})); }
            document.querySelector('.kc-clear')?.click(); })()""")
        self.c.aspetta("document.querySelector('.ce-run') && !document.querySelector('.ce-run').disabled", timeout=60)
        for _ in range(3):
            self.c.valuta("document.querySelector('.cm-content').focus()")
            self.c.pompa(0.3)
            for tipo in ("keyDown", "keyUp"):   # ⌘A dell'editor: seleziona tutto il file
                self.c.chiama("Input.dispatchKeyEvent", type=tipo, key="a", code="KeyA", windowsVirtualKeyCode=65,
                              modifiers=4 if sys.platform == "darwin" else 2)
            self.c.chiama("Input.insertText", text=codice)
            self.c.pompa(0.3)
            testo = self.c.valuta("document.querySelector('.cm-content').innerText")
            if testo.strip().replace("\u00a0", " ") == codice.strip():
                break
        else:
            self.fail("non riesco a scrivere il programma nell'editor: " + testo[:300])
        self.clic(".ce-run")
        try:
            self.c.aspetta("/Terminato|Errore|Fermato/.test(document.querySelector('.kc-out')?.textContent || '')", timeout=180)
        except TimeoutError:
            self.fail("il programma non finisce. Console: " + str(self.c.valuta("document.querySelector('.kc-out')?.textContent"))
                      + " · editor: " + str(self.c.valuta("document.querySelector('.cm-content')?.innerText"))[:300])
        return self.c.valuta("document.querySelector('.kc-out').textContent")

    def test_python_isolato_non_usa_l_api(self):
        """L1: un programma con `import js` non legge /api/export, non crea dati, non svuota il cestino, non avvia C e
        non va in internet: l'iframe ha un'origine opaca (niente cookie) e la sua CSP blocca ogni indirizzo che non sia
        un file di Pyodide. I dati restano uguali."""
        self.apri("Mac")
        self.errori()
        ev = self.s.post("/api/events", {"title": "Nel cestino", "date": OGGI}).json
        self.s.chiedi("DELETE", f"/api/events/{ev['id']}")
        eventi, cestino = len(self.s.get("/api/events").json), len(self.s.get("/api/trash").json)
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.ce-run') && !document.querySelector('.ce-run').disabled", timeout=60)
        o = BASE.rstrip("/")
        out = self.programma(f"""import js
O = {o!r}
def xhr(metodo, indirizzo, corpo=None):
    x = js.XMLHttpRequest.new()
    x.open(metodo, indirizzo, False)
    if corpo is not None:
        x.setRequestHeader("Content-Type", "application/json")
    x.send(corpo)
    return x.status, len(x.responseText or "")
def prova(nome, *args):
    try:
        print(nome, "RIUSCITO", xhr(*args))
    except BaseException as e:
        print(nome, "BLOCCATO", type(e).__name__)
prova("export", "GET", O + "/api/export")
prova("bootstrap", "GET", O + "/api/bootstrap")
prova("evento", "POST", O + "/api/events", '{{"title": "Intruso", "date": "2026-01-01"}}')
prova("cestino", "DELETE", O + "/api/trash")
prova("codice", "POST", O + "/api/code/run", '{{"lang": "c"}}')
prova("internet", "GET", "https://example.org/")
print("cookie:", getattr(js, "document", None) is None)
print("FINE")
""")
        self.assertIn("FINE", out)
        self.assertNotIn("RIUSCITO", out, out)
        for nome in ("export", "bootstrap", "evento", "cestino", "codice", "internet"):
            self.assertIn(f"{nome} BLOCCATO", out)
        self.assertIn("cookie: True", out, "nel worker non c'è document (né i suoi cookie)")
        self.assertEqual(len(self.s.get("/api/events").json), eventi, "il programma ha creato un evento")
        self.assertEqual(len(self.s.get("/api/trash").json), cestino, "il programma ha svuotato il cestino")
        # la CSP che blocca le richieste scrive nella console: sono gli unici errori ammessi
        self.assertEqual([e for e in self.errori() if "Content Security Policy" not in e and "connect-src" not in e], [])

    def test_python_numpy_matplotlib_e_salva(self):
        """L1: nell'iframe isolato numpy e matplotlib funzionano ancora (il grafico arriva nella console), e il
        programma si salva nei materiali dell'esame."""
        self.apri("Mac")
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.ce-run') && !document.querySelector('.ce-run').disabled", timeout=60)
        out = self.programma("""import numpy as np
import matplotlib.pyplot as plt
plt.plot(np.arange(4) ** 2)
plt.show()
print("somma", int(np.arange(5).sum()))
""")
        self.assertIn("somma 10", out)
        self.assertGreaterEqual(self.c.valuta("document.querySelectorAll('.kc-out img').length"), 1, "il grafico non è arrivato")
        prima = len(self.s.get("/api/materials").json)
        self.clic(".ce-save")
        self.c.aspetta("document.querySelector('#fname')", timeout=10)
        self.c.valuta("(() => { const f = document.querySelector('#fname'); f.value = 'Quadrati'; f.closest('.modal').querySelector('[data-ok]').click(); })()")
        mats = self.aspetta_api("/api/materials", lambda m: len(m) > prima, timeout=15)
        self.assertTrue(any(m.get("filename") == "Quadrati.py" for m in mats), [m.get("filename") for m in mats])
        self.assertEqual(self.errori(), [])


class LaboratorioFisica(ConChrome):
    """Laboratorio fisica: si attiva dal modulo dell'esame; nel tutor la scena del blocco ```fisica va al centro, i
    cursori a destra ricalcolano (e il confronto con il tutor resta per i suoi valori), 2D e 3D, grafici; sul telefono
    «Apri nel laboratorio» apre la finestra a tutto schermo senza allargare la pagina."""
    BLOCCO = {"scena": "piano_inclinato", "variante": "blocco", "titolo": "Blocco <b>su</b> un piano",
              "parametri": {"m": "2 kg", "theta": "30°", "mu_s": 0.4, "mu_d": 0.25, "L": "3 m"},
              "risultati": {"a": "2,78 m/s²"}, "domande": [{"testo": "Quanto vale l'accelerazione?", "grandezza": "a"}]}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova"})
        cls.corso = cls.s.post("/api/courses", {"name": "Fisica 1", "features": {"fisica": {"abilitato": True, "on": True}}}).json
        cls.s.risposta_ai("Ecco la scena.\n```fisica\n" + json.dumps(cls.BLOCCO, ensure_ascii=False) + "\n```\nFine.")
        cls.s.post("/api/ai/chat", {"scope": f"course:{cls.corso['id']}", "message": "Piano inclinato"})

    def tutor(self, schermo="Mac", scuro=False):
        self.apri(schermo, scuro)
        self.errori()
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('#tutor-chat figure.fis')?._fis", timeout=30)

    def test_1_attivazione_dal_modulo(self):
        self.apri("Mac")
        self.vai_a("#/studio")
        self.clic("[data-newcourse]")
        self.c.aspetta("document.querySelector('#cf [name=fis_on]')")
        self.scrivi("#cf [name=name]", "Fisica 2 dalla prova")
        self.c.valuta("(() => { const c = document.querySelector('#cf [name=fis_on]'); c.click(); })()")
        self.assertFalse(self.c.valuta("document.querySelector('#cf [name=fis_scena3d]').disabled"))
        self.clic(".modal-wrap [data-save]")
        corsi = self.aspetta_api("/api/courses", lambda d: any(c["name"] == "Fisica 2 dalla prova" for c in d))
        f = next(c for c in corsi if c["name"] == "Fisica 2 dalla prova")["features"]["fisica"]
        self.assertTrue(f["abilitato"] and f["on"] and f["meccanica"] and f["elettromagnetismo"])
        self.assertEqual(self.errori(), [])

    def test_2_scena_cursori_viste_grafici(self):
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"theta\"]')", timeout=20)
        # il titolo con HTML resta testo; scheda compatta nella chat, scena al centro, verifica del tutor
        self.assertIn("Blocco <b>su</b> un piano", self.c.valuta("document.querySelector('.fis-tit').textContent"))
        self.assertEqual(self.c.valuta("document.querySelectorAll('.fis-scena b').length"), 0)
        self.assertIn("controllati", self.c.valuta("document.querySelector('.fis-ris .fis-verifica h5').textContent"))
        self.assertTrue(self.c.valuta("document.querySelector('.fis-v2 svg .fv-P') !== null"))
        # θ = 10°: tanθ < μs, il blocco resta fermo; il confronto con il tutor vale solo con i suoi valori
        self.c.valuta("""(() => { const n = document.querySelector('[data-fis-num="theta"]'); n.value = '10';
            n.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.c.aspetta("document.querySelector('.fis-ris')?.textContent.includes('resta fermo')", timeout=10)
        self.assertIn("Hai cambiato i parametri", self.c.valuta("document.querySelector('.fis-ris').textContent"))
        self.assertEqual(self.c.valuta("document.querySelector('[data-fis-cur=\"theta\"]').value"), str(round(1000 * 10 / 90)))
        self.clic("[data-fis-ripristina]")
        self.c.aspetta("document.querySelector('.fis-ris')?.textContent.includes('scende fino in fondo')", timeout=10)
        # Play: il tempo avanza; 3D e grafici
        self.clic("[data-fis-tr='play']")
        self.c.pompa(0.8)
        self.assertNotEqual(self.c.valuta("document.querySelector('.fis-t').textContent"), "t = 0 s")
        self.clic("[data-fis-vista='3d']")
        self.c.aspetta("document.querySelector('.fis-v3 canvas')", timeout=20)
        self.clic("[data-fis-tab='grafici']")
        self.c.aspetta("document.querySelectorAll('.fis-gr .fgr-l').length >= 2", timeout=10)
        # «Scena | Tutor» nella colonna di destra
        self.clic("[data-fis-lato='tutor']")
        self.assertEqual(self.c.valuta("getComputedStyle(document.querySelector('.fis-pannello')).display"), "none")
        self.clic("[data-fis-lato='scena']")
        self.assertEqual(self.errori(), [])

    def test_3_animazione_che_parte_nascosta_aspetta_di_vedersi(self):
        """F12: se l'animazione deve partire mentre la scena è in un riquadro chiuso non gira (consumerebbe CPU e batteria
        senza che nessuno la guardi); appena la scena compare parte."""
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"theta\"]')", timeout=20)
        titolo = "document.querySelector('[data-fis-tr=\"play\"]').title"
        self.c.valuta("document.querySelector('.fis-scena').style.display = 'none'")
        self.c.pompa(0.3)
        self.c.valuta("""(() => { const n = document.querySelector('[data-fis-num="theta"]'); n.value = '40';
            n.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.c.pompa(1.0)
        self.assertEqual(self.c.valuta(titolo), "Avvia", "l'animazione è partita con la scena nascosta")
        self.assertEqual(self.c.valuta("document.querySelector('.fis-t').textContent.replace(/\\u00a0/g, ' ')"), "t = 0 s")
        self.c.valuta("document.querySelector('.fis-scena').style.display = ''")
        self.c.aspetta(f"{titolo} === 'Pausa'", timeout=10)
        self.c.aspetta("document.querySelector('.fis-t').textContent.replace(/\\u00a0/g, ' ') !== 't = 0 s'", timeout=10)
        self.assertEqual(self.errori(), [])

    def test_4_scene_della_fase_2(self):
        # dalla libreria: l'oscillatore forzato ha la curva di risonanza con il punto della forzante; nel giro della
        # morte il diagramma delle forze ha gli assi tangente e normale
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-lib]')", timeout=20)
        for sid, vid in (("oscillatore", "forzato"), ("giro_della_morte", "rampa")):
            self.clic(".fis-pannello [data-fis-lib]")
            self.c.aspetta(f"document.querySelector('[data-fl=\"{sid}|{vid}\"]')", timeout=10)
            self.clic(f"[data-fl='{sid}|{vid}']")
            self.c.aspetta("document.querySelector('.fis-v2 svg .fv')", timeout=15)
        self.clic("[data-fis-tab='fbd']")
        self.assertFalse(self.c.valuta("document.querySelector('.fis-assi').hidden"))
        self.clic("[data-fis-assi='lungo_il_piano']")
        self.c.aspetta("[...document.querySelectorAll('.fis-fbd .fbd-assen')].map(x => x.textContent).join('') === 'tn'", timeout=10)
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"oscillatore|forzato\"]')", timeout=10)
        self.clic("[data-fl='oscillatore|forzato']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .fv')", timeout=15)
        self.clic("[data-fis-tab='grafici']")
        self.c.aspetta("document.querySelector('.fis-gr .fgr-pt')", timeout=10)
        self.assertEqual(self.errori(), [])

    def test_5_elettrostatica(self):
        # le cariche: scena statica (niente barra del tempo), linee di campo ed equipotenziali; la sonda si trascina e i
        # valori nel pannello cambiano; «Aggiungi» mette una terza carica; la sfera di Gauss non ha forze: restano i grafici
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-lib]')", timeout=20)
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"cariche|base\"]')", timeout=10)
        self.clic("[data-fl='cariche|base']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-lc') && document.querySelector('.fis-v2 svg .f2-eq')", timeout=15)
        self.assertTrue(self.c.valuta("document.querySelector('.fis-tr').hidden"), "la barra del tempo c'è in una scena statica")
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('.fis-v2 [data-man]')].map(x => x.dataset.man).join()"), "q1,q2,P")
        prima = self.c.valuta("document.querySelector('[data-fis-num=\"yP\"]').value")
        self.c.valuta("""(() => {
          const c = document.querySelector('.fis-v2 [data-man="P"]'), r = c.ownerSVGElement.getBoundingClientRect();
          const x = r.left + +c.getAttribute('cx'), y = r.top + +c.getAttribute('cy');
          const ev = (t, dx, dy) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x + dx, clientY: y + dy, pointerId: 1 }));
          ev('pointerdown', 0, 0); ev('pointermove', 30, -40); ev('pointerup', 30, -40);
        })()""")
        self.c.aspetta(f"document.querySelector('[data-fis-num=\"yP\"]').value !== '{prima}'", timeout=10)
        self.assertFalse(self.c.valuta("document.querySelector('[data-k=\"yP\"] .fis-base')"), "dopo il trascinamento non è più «di base»")
        self.clic("[data-fis-el-add='cariche']")
        self.c.aspetta("document.querySelectorAll('.fis-el-r').length === 3 && document.querySelectorAll('.fis-v2 [data-man]').length === 4", timeout=10)
        # il diagramma della carica 1 ha le due forze e la risultante
        self.clic("[data-fis-tab='fbd']")
        self.c.aspetta("document.querySelectorAll('.fis-fbd .fv').length >= 3", timeout=10)
        self.clic("[data-fis-vista='3d']")
        self.c.aspetta("document.querySelector('.fis-v3 canvas')", timeout=20)
        self.clic("[data-fis-vista='2d']")
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"gauss|sfera_isolante\"]')", timeout=10)
        self.clic("[data-fl='gauss|sfera_isolante']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-gs')", timeout=15)
        self.assertTrue(self.c.valuta("document.querySelector('.fis-tabs').hidden"), "senza forze il diagramma non serve")
        self.c.aspetta("document.querySelector('.fis-gr .fgr-pt')", timeout=10)
        self.assertEqual(self.errori(), [])

    def test_6_magnetismo(self):
        # i fili: linee di B chiuse, fili e sonda trascinabili; il pannello degli elenchi vale anche per i fili (corrente
        # in A) e per gli ioni (massa in u, «Aggiungi» copia l'ultimo con 1 u in più); il ciclotrone si anima con la sua
        # scala dei tempi e i grafici dell'energia; l'elica si vede in 3D
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-lib]')", timeout=20)
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"fili|base\"]')", timeout=10)
        self.clic("[data-fl='fili|base']")
        self.c.aspetta("document.querySelectorAll('.fis-v2 svg .f2-lb').length > 6", timeout=15)
        self.assertEqual(self.c.valuta("[...document.querySelectorAll('.fis-v2 [data-man]')].map(x => x.dataset.man).join()"), "f1,f2,P")
        self.assertEqual(self.c.valuta("document.querySelector('.fis-el[data-el=\"fili\"] .fis-u').textContent"), "A")
        self.assertIn("Campo B", self.c.valuta("document.querySelector('.fis-mostra').textContent"))
        prima = self.c.valuta("document.querySelector('[data-fis-eln=\"fili|0|x\"]').value")
        self.c.valuta("""(() => {
          const c = document.querySelector('.fis-v2 [data-man="f1"]'), r = c.ownerSVGElement.getBoundingClientRect();
          const x = r.left + +c.getAttribute('cx'), y = r.top + +c.getAttribute('cy');
          const ev = (t, dx, dy) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x + dx, clientY: y + dy, pointerId: 1 }));
          ev('pointerdown', 0, 0); ev('pointermove', -30, 20); ev('pointerup', -30, 20);
        })()""")
        self.c.aspetta(f"document.querySelector('[data-fis-eln=\"fili|0|x\"]').value !== '{prima}'", timeout=10)
        self.clic("[data-fis-el-add='fili']")
        self.c.aspetta("document.querySelectorAll('.fis-el-r').length === 3 && document.querySelectorAll('.fis-v2 [data-man]').length === 4", timeout=10)
        # gli ioni dello spettrometro: la massa in u
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"spettrometro|base\"]')", timeout=10)
        self.clic("[data-fl='spettrometro|base']")
        self.c.aspetta("document.querySelector('.fis-el[data-el=\"ioni\"]')", timeout=15)
        self.assertEqual(self.c.valuta("document.querySelector('[data-fis-eln=\"ioni|0|m\"]').value"), "20")
        self.assertEqual(self.c.valuta("document.querySelector('.fis-el[data-el=\"ioni\"] .fis-u').textContent"), "u")
        self.clic("[data-fis-el-add='ioni']")
        self.c.aspetta("document.querySelector('[data-fis-eln=\"ioni|2|m\"]')?.value === '23'", timeout=10)
        # il ciclotrone: animato, con la scala dei tempi e il grafico dell'energia in MeV
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"ciclotrone|base\"]')", timeout=10)
        self.clic("[data-fl='ciclotrone|base']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-dee')", timeout=15)
        self.assertFalse(self.c.valuta("document.querySelector('.fis-tr').hidden"), "la barra del tempo")
        self.assertIn("Scala dei tempi", self.c.valuta("document.querySelector('.fis-scalat').textContent"))
        self.clic("[data-fis-tab='grafici']")
        self.c.aspetta("[...document.querySelectorAll('.fis-gr .fgr-h')].some(h => h.textContent.includes('MeV'))", timeout=10)
        # l'elica in 3D
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"carica_B|base\"]')", timeout=10)
        self.clic("[data-fl='carica_B|base']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-traccia')", timeout=15)
        self.clic("[data-fis-vista='3d']")
        self.c.aspetta("document.querySelector('.fis-v3 canvas')", timeout=20)
        self.clic("[data-fis-vista='2d']")
        self.assertEqual(self.errori(), [])

    def test_7_induzione(self):
        # la barra sui binari: animata, frecce della corrente indotta (si tolgono con la spunta), grafico della f.e.m.;
        # l'alternatore in 3D con la bobina che gira; la spira libera nella libreria
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-lib]')", timeout=20)
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"barra_binari|lanciata\"]')", timeout=10)
        self.clic("[data-fl='barra_binari|lanciata']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-barra')", timeout=15)
        self.assertFalse(self.c.valuta("document.querySelector('.fis-tr').hidden"), "la barra del tempo")
        self.c.valuta("(() => { const b = document.querySelector('[data-fis-tempo]'); b.value = 200; b.dispatchEvent(new Event('input', {bubbles: true})); })()")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-corr')", timeout=10)
        self.assertIn("Corrente indotta", self.c.valuta("document.querySelector('.fis-mostra').textContent"))
        self.clic("[data-fis-opz='corrente']")
        self.c.aspetta("!document.querySelector('.fis-v2 svg .f2-corr')", timeout=10)
        self.clic("[data-fis-gr='fem']")
        self.c.aspetta("[...document.querySelectorAll('.fis-gr .fgr-h')].some(h => h.textContent.includes('f.e.m.'))", timeout=10)
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"alternatore|alternatore\"]')", timeout=10)
        self.clic("[data-fl='alternatore|alternatore']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-polo')", timeout=15)
        self.clic("[data-fis-vista='3d']")
        self.c.aspetta("document.querySelector('.fis-v3 canvas')", timeout=20)
        self.clic("[data-fis-vista='2d']")
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"spira_campo|libera\"]')", timeout=10)
        self.clic("[data-fl='spira_campo|libera']")
        self.c.aspetta("document.querySelector('.fis-v2 svg .f2-spira-r')", timeout=15)
        self.assertEqual(self.errori(), [])

    def test_8_3d_dopo_un_altra_pagina(self):
        # [bug trovato nella fase 5] passando a un'altra pagina la vista 3D si libera da sola (view3d.js); tornando nel
        # tutor il laboratorio la usava ancora e il 3D restava vuoto. Ora si rifà
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-lib]')", timeout=20)
        self.clic("[data-fis-vista='3d']")
        self.c.aspetta("document.querySelector('.fis-v3 canvas')", timeout=20)
        self.vai_a("#/suite", attesa=1.5)
        self.vai_a(f"#/studio/{self.corso['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('.lab-stage[data-lab=\"fis\"] [data-fis-vista=\"3d\"]')", timeout=20)
        self.clic("[data-fis-vista='2d']")
        self.clic("[data-fis-vista='3d']")
        self.c.aspetta("document.querySelector('.fis-v3 canvas')", timeout=20)
        self.clic("[data-fis-vista='2d']")
        self.assertEqual(self.errori(), [])

    def test_9_salva_riapri_chiedi(self):
        # fase 6: «Salva» → «La scena, da riaprire» crea un .fisica.json tra i «Creati dal tutor»; «Apri nel
        # laboratorio» la riporta con i valori cambiati; «Chiedi al tutor» allega la scena al messaggio dopo
        self.tutor()
        # (le prove prima hanno lasciato aperta un'altra scena: si riapre quella della chat)
        self.clic("#tutor-chat [data-fis-open]")
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"theta\"]')", timeout=20)
        self.c.valuta("""(() => { const n = document.querySelector('[data-fis-num="theta"]'); n.value = '35';
            n.dispatchEvent(new Event('change', {bubbles: true})); })()""")
        self.c.pompa(0.3)
        self.c.valuta("(() => { const b = document.querySelector('[data-fis-tempo]'); b.value = 300; b.dispatchEvent(new Event('input', {bubbles: true})); })()")
        self.clic(".fis-scena [data-fis-act='save']")
        self.c.aspetta("document.querySelector('.fis-menu [data-fis-menu=\"file\"]')", timeout=5)
        self.assertTrue(self.c.valuta("!!document.querySelector('.fis-menu [data-fis-menu=\"fbd\"]')"), "c'è il diagramma delle forze")
        self.clic(".fis-menu [data-fis-menu='file']")
        mats = self.aspetta_api("/api/materials", lambda d: any(m["filename"].endswith(".fisica.json") for m in d), timeout=15)
        m = next(x for x in mats if x["filename"].endswith(".fisica.json"))
        self.assertEqual((m["mime"], m["origin"]), ("application/json", "tutor"))
        f = json.loads(self.s.get(f"/api/files/{m['id']}").testo)
        self.assertEqual(f["scena"]["parametri"]["theta"], "35°")
        self.assertGreater(f["istante"], 0)
        # nella colonna «Tutor»: la riga tra i creati dal tutor e «Le mie scene» nel riquadro del laboratorio
        self.clic("[data-fis-lato='tutor']")
        self.c.aspetta(f"document.querySelector('.made-list [data-fis-file=\"{m['id']}\"]')", timeout=10)
        self.assertIn("Scena di fisica", self.c.valuta("document.querySelector('.made-list').textContent"))
        self.assertTrue(self.c.valuta(f"!!document.querySelector('.fis-mie [data-fis-file=\"{m['id']}\"]')"))
        # un'altra scena, poi il file: torna il piano a 35°, fermo all'istante salvato
        self.clic("[data-fis-lato='scena']")
        self.clic(".fis-pannello [data-fis-lib]")
        self.c.aspetta("document.querySelector('[data-fl=\"proiettile|base\"], [data-fl^=\"proiettile|\"]')", timeout=10)
        self.c.valuta("document.querySelector('[data-fl^=\"proiettile|\"]').click()")
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"alpha\"]')", timeout=15)
        self.clic("[data-fis-lato='tutor']")
        self.clic(f".made-list [data-fis-file='{m['id']}']")
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"theta\"]')?.value === '35'", timeout=15)
        self.assertNotEqual(self.c.valuta("document.querySelector('.fis-t').textContent"), "t = 0 s")
        self.assertTrue(self.c.valuta("document.querySelector('[data-fis-tr=\"play\"]').title === 'Avvia'"), "riaperta ferma")
        # «Chiedi al tutor»: l'allegato compare sopra la casella; Invia senza testo manda la domanda di base con la scena
        self.clic("[data-fis-lato='scena']")
        self.clic("[data-fis-chiedi]")
        self.c.aspetta("!document.querySelector('#tutor-chat .att-chip').hidden", timeout=5)
        self.assertIn("Allegata la scena", self.c.valuta("document.querySelector('#tutor-chat .att-chip').textContent"))
        prima = len(self.s.chiamate_ai())
        self.clic("#tutor-chat .composer .ai")
        self.c.aspetta("document.querySelector('#tutor-chat .msg.user details.att-fis')", timeout=10)
        self.assertIn("Scena del laboratorio: Blocco <b>su</b> un piano", self.c.valuta("document.querySelector('#tutor-chat .msg.user:last-of-type details.att-fis summary, #tutor-chat details.att-fis summary').textContent"))
        self.assertTrue(self.c.valuta("document.querySelector('#tutor-chat .att-chip').hidden"), "l'allegato vale per un solo messaggio")
        for _ in range(40):
            if len(self.s.chiamate_ai()) > prima:
                break
            self.c.pompa(0.25)
        p = self.s.chiamate_ai()[-1]["prompt"]
        self.assertIn("Spiegami che cosa succede in questa scena", p)
        self.assertIn("<laboratorio-fisica>", p)
        self.assertIn('"theta":"35°"', p)
        self.assertIn("Risultati calcolati dall'app:", p)
        self.c.aspetta("document.querySelectorAll('#tutor-chat .msg.assistant').length >= 2 && !document.querySelector('#tutor-chat .typing')", timeout=20)
        self.assertEqual(self.errori(), [])

    def test_z_valori_fuori_dai_vincoli(self):
        """F9: con μd più grande di μs la scena e i risultati di prima si velano; Play, Scarica, Salva e «Chiedi al tutor»
        aspettano valori validi (prima mandavano al tutor i valori nuovi con i numeri calcolati per quelli vecchi)."""
        self.tutor()
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"mu_d\"]')", timeout=20)
        imposta = lambda k, v: self.c.valuta(f"""(() => {{ const n = document.querySelector('[data-fis-num="{k}"]'); n.value = '{v}';
            n.dispatchEvent(new Event('change', {{bubbles: true}})); }})()""")
        stato = "[!!document.querySelector('.fis-p-err p'), document.querySelectorAll('.fis-invalido').length > 0, " \
                "document.querySelector('[data-fis-chiedi]').disabled, document.querySelector('[data-fis-tr=play]').disabled, " \
                "document.querySelector('[data-fis-act=save]').disabled]"
        imposta("mu_d", "0,5")
        self.c.aspetta("!!document.querySelector('.fis-p-err p')", timeout=10)
        self.assertEqual(self.c.valuta(stato), [True] * 5)
        imposta("mu_d", "0,25")
        self.c.aspetta("!document.querySelector('.fis-p-err p')", timeout=10)
        self.assertEqual(self.c.valuta(stato), [False] * 5)
        self.assertEqual(self.errori(), [])

    def test_3_telefono_finestra(self):
        self.tutor("telefono")
        self.clic("#tutor-chat [data-fis-open]")
        self.c.aspetta("document.querySelector('.fis-full .fis-v2 svg')", timeout=20)
        fuori = self.c.valuta("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth")
        self.assertLessEqual(fuori, 1, f"la pagina è più larga dello schermo di {fuori} px")
        self.c.valuta("document.querySelector('.fis-full [data-close]').click()")
        self.c.pompa(0.4)
        self.assertEqual(self.errori(), [])


@unittest.skipUnless(aiuti.ip_lan(), "nessuna rete: salto la prova dal telefono")
class DalTelefono(ConChrome):
    """C1 e S6: il telefono (indirizzo di rete del Mac, misura di telefono, PIN) usa ancora l'app con i controlli
    sull'origine delle richieste: sblocco con il tastierino, nuova attività, caricamento di un file.
    Chrome al posto di Safari: i controlli guardano le stesse intestazioni (Origin, Sec-Fetch-Site)."""
    host = "0.0.0.0"

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.ip = aiuti.ip_lan()
        cls.pin = "".join(random.choice("0123456789") for _ in range(8))
        r = cls.s.post("/api/auth/pin", {"new": cls.pin})
        cls.mac = (r.h("Set-Cookie") or "").split(";")[0]
        cls.corso = cls.s.post("/api/courses", {"name": "Dal telefono"}, cookie=cls.mac).json

    def dal_server(self, percorso, condizione, timeout=10):
        fine = time.time() + timeout
        while time.time() < fine:
            dati = self.s.get(percorso, cookie=self.mac).json
            if condizione(dati):
                return dati
            self.c.pompa(0.2)
        self.fail(f"{percorso}: la modifica non è arrivata al server")

    def test_sblocco_attivita_e_file(self):
        w, h, tel = SCHERMI["telefono"]
        self.c.schermo(w, h, tel)
        self.c.tema(False)
        base = f"http://{self.ip}:{PORTA}/"
        self.c.vai(base + "#/suite", pronto="!document.getElementById('lock').hidden && document.querySelector('#lk-pad [data-k]')", timeout=30)
        for cifra in self.pin:
            self.c.valuta(f"document.querySelector('#lk-pad [data-k=\"{cifra}\"]').click()")
        self.c.aspetta("document.getElementById('lock').hidden && " + PRONTA, timeout=20)
        self.c.pompa(0.8)
        # nuova attività
        self.c.aspetta("document.querySelector('#taskf')")
        self.scrivi("#taskf input[name=title]", "Attività dal telefono")
        self.c.valuta("document.querySelector('#taskf').requestSubmit()")
        self.dal_server("/api/tasks", lambda d: any(t["title"] == "Attività dal telefono" for t in d))
        # un file nei materiali
        self.c.valuta("document.activeElement.blur()")
        self.vai_a(f"#/studio/{self.corso['id']}/materiali")
        self.c.aspetta("document.querySelector('#fileinp')")
        f = os.path.join(aiuti.nuova_cartella("telefono"), "foto lavagna.txt")
        with open(f, "w", encoding="utf-8") as fh:
            fh.write("dal telefono")
        self.c.file_in_input("#fileinp", [f])
        self.c.aspetta("document.querySelector('.modal-wrap [data-ok]')")
        self.clic(".modal-wrap [data-ok]")
        mats = self.dal_server("/api/materials", lambda d: any(m["filename"] == "foto lavagna.txt" for m in d))
        m = next(m for m in mats if m["filename"] == "foto lavagna.txt")
        self.assertEqual(self.s.get(f"/api/files/{m['id']}", cookie=self.mac).corpo, b"dal telefono")
        self.assertEqual([e for e in self.errori() if "401" not in e], [])


class ModuliSicuri(ConChrome):
    """U3, U5, A4: i moduli non si chiudono per sbaglio, non salvano due volte, e una risposta del tutor interrotta
    resta visibile con una nota."""

    def setUp(self):
        self.apri("Mac", False)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.assertEqual(self.errori(), [])

    def nuovo_evento(self, titolo=None):
        self.clic(".side-btn[data-act=newev], [data-act=newev]")
        self.c.aspetta("document.querySelector('#evf')")
        self.c.pompa(0.2)
        if titolo:
            self.scrivi("#evf [name=title]", titolo)

    def test_doppio_clic_crea_un_solo_evento(self):
        """U5: due clic di fila su «Crea evento» (rete lenta) creano un evento solo."""
        self.nuovo_evento("Doppio clic")
        self.c.valuta("(() => { const b = document.querySelector('.modal-wrap [data-save]'); b.click(); b.click(); })()")
        self.c.pompa(1.5)
        self.assertEqual([e["title"] for e in self.s.get("/api/events").json].count("Doppio clic"), 1)

    def test_tocco_fuori_non_chiude_un_modulo_scritto(self):
        """U3: con qualcosa scritto, un tocco fuori dal riquadro non chiude il modulo ed Esc chiede prima."""
        self.nuovo_evento("Non perdermi")
        fuori = "document.querySelector('.modal-wrap').dispatchEvent(new MouseEvent('mousedown', {bubbles: true}))"
        self.c.valuta(fuori)
        self.c.pompa(0.3)
        self.assertTrue(self.c.valuta("!!document.querySelector('#evf')"), "il modulo si è chiuso con un tocco fuori")
        self.c.valuta("document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))")
        self.c.pompa(0.4)
        self.assertTrue(self.c.valuta("document.body.textContent.includes('Chiudere senza salvare?')"), "Esc non ha chiesto conferma")
        self.c.valuta("[...document.querySelectorAll('.modal-wrap')].pop().querySelector('[data-close]').click()")
        self.c.pompa(0.3)
        self.assertEqual(self.c.valuta("document.querySelector('#evf [name=title]')?.value"), "Non perdermi")
        # senza modifiche si chiude come prima
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.nuovo_evento()
        self.c.valuta(fuori)
        self.c.pompa(0.3)
        self.assertFalse(self.c.valuta("!!document.querySelector('#evf')"), "un modulo vuoto deve chiudersi con un tocco fuori")

    def test_risposta_interrotta_resta_visibile(self):
        """A4: un errore dell'AI a metà risposta lascia in chat il testo arrivato, con la nota «Risposta interrotta»."""
        self.s.risposta_ai("!!PARZIALE" + "Testo arrivato prima dell'errore. " * 3)
        self.clic("[data-act=ai]")
        self.c.aspetta("document.querySelector('#drawer form textarea')")
        self.c.valuta("""(() => { const t = document.querySelector('#drawer form textarea'); t.value = 'Spiegami tutto';
            document.querySelector('#drawer form').requestSubmit(); })()""")
        self.c.aspetta("document.querySelector('#drawer').textContent.includes('Risposta interrotta')", timeout=20)
        self.assertTrue(self.c.valuta("document.querySelector('#drawer').textContent.includes('Testo arrivato prima')"))


class SovrapposizioniDelleProposte(ConChrome):
    """Le proposte «evento» dell'AI controllate contro l'agenda e tra loro: la scheda dice «si sovrappone a», «Sposta
    nel primo spazio libero» cambia giorno e ora, «Aggiungi tutto» chiede cosa fare delle sovrapposte. E la scheda
    Studio delle impostazioni."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.s.put("/api/settings", {"name": "Prova", "studio": {
            "fasce": {str(g): [["09:00", "13:00"], ["15:00", "19:00"]] for g in range(7)}, "max_ore": 6, "pausa_min": 15}})
        import datetime
        cls.d = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
        cls.s.post("/api/events", {"title": "Lezione di Fisica", "date": cls.d, "start": "09:00", "end": "11:00",
                                   "category": "Università"})

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def manda(self, testo):
        self.c.aspetta("document.querySelector('#drawer form textarea')")
        self.c.valuta(f"""(() => {{ const t = document.querySelector('#drawer form textarea'); t.value = {json.dumps(testo)};
            document.querySelector('#drawer form').requestSubmit(); }})()""")

    def test_1_scheda_sposta_e_aggiungi_tutto(self):
        az = [{"type": "event", "title": "Studio A", "date": self.d, "start": "10:00", "end": "12:00", "category": "Studio"},
              {"type": "event", "title": "Studio B", "date": self.d, "start": "15:00", "end": "16:00", "category": "Studio"},
              {"type": "event", "title": "Studio C", "date": self.d, "start": "15:30", "end": "16:30", "category": "Studio"}]
        self.s.risposta_ai("Ecco il piano.\n```azioni\n" + json.dumps(az) + "\n```")
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=ai]")
        self.manda("Pianifica lo studio di domani")
        self.c.aspetta("document.querySelectorAll('#drawer .act').length === 3 && document.querySelectorAll('#drawer .act-warn').length === 2", timeout=20)
        warn = self.c.valuta("[...document.querySelectorAll('#drawer .act')].map(r => r.querySelector('.act-warn')?.textContent || '')")
        self.assertIn("Lezione di Fisica", warn[0])
        self.assertEqual(warn[1], "")
        self.assertIn("Studio B (proposta qui sopra)", warn[2])
        # A: 11:15-13:00 è troppo corto per 2 ore; il pomeriggio è di B e C fino alle 16:30 (+15 minuti di pausa)
        self.assertIn("16:45–18:45", self.c.valuta("document.querySelector('#drawer [data-move=\"0\"]').textContent"))
        self.clic("#drawer [data-move='0']")
        self.c.aspetta("!document.querySelector('#drawer .act[data-i=\"0\"] .act-warn') && document.querySelector('#drawer .act[data-i=\"0\"] small').textContent.includes('16:45')")
        # «Aggiungi tutto»: C si sovrappone a B → la finestra chiede; «Spostale» la mette nel primo spazio libero
        self.clic("#drawer [data-apply-all]")
        self.c.aspetta("document.querySelector('.modal [data-sc=sposta]')")
        self.assertIn("Un evento si sovrappone", self.c.valuta("document.querySelector('.modal h2').textContent"))
        self.clic(".modal [data-sc=sposta]")
        evs = self.aspetta_api("/api/bootstrap", lambda d: len(d["events"]) == 4)["events"]
        orari = {e["title"]: (e["start"], e["end"]) for e in evs}
        self.assertEqual(orari["Studio A"], ("16:45", "18:45"))
        self.assertEqual(orari["Studio B"], ("15:00", "16:00"))
        self.assertEqual(orari["Studio C"], ("11:15", "12:15"))
        v = sorted(orari.values())
        self.assertTrue(all(a[1] <= b[0] for a, b in zip(v, v[1:])), f"eventi sovrapposti: {v}")
        self.c.aspetta("document.querySelectorAll('#drawer .act.done').length === 3 && !document.querySelector('#drawer [data-apply-all]')")

    def test_2_gia_in_agenda_e_salta(self):
        """Riaperta la conversazione, le proposte già aggiunte risultano «Già in agenda»; «Saltale» lascia le sovrapposte."""
        az = [{"type": "event", "title": "Lezione di Fisica", "date": self.d, "start": "09:00", "end": "11:00"},
              {"type": "event", "title": "Ripasso", "date": self.d, "start": "10:00", "end": "11:00"},
              {"type": "task", "title": "Comprare il libro"}]
        self.s.risposta_ai("Piano.\n```azioni\n" + json.dumps(az) + "\n```")
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=ai]")
        self.c.valuta("document.querySelector('#drawer [data-conv-new], #drawer [data-clear]')?.click()")
        self.manda("Organizza domani")
        self.c.aspetta("[...document.querySelectorAll('#drawer .msg.assistant')].pop()?.textContent.includes('Già in agenda')", timeout=20)
        prima = len(self.s.get("/api/bootstrap").json["events"])
        self.c.valuta("[...document.querySelectorAll('#drawer [data-apply-all]')].pop().click()")
        self.c.aspetta("document.querySelector('.modal [data-sc=salta]')")
        self.clic(".modal [data-sc=salta]")
        self.aspetta_api("/api/bootstrap", lambda d: any(t["title"] == "Comprare il libro" for t in d["tasks"]))
        self.c.pompa(0.5)
        self.assertEqual(len(self.s.get("/api/bootstrap").json["events"]), prima, "le sovrapposte non si aggiungono")

    def test_3_impostazioni_studio(self):
        self.apri("Mac", False)
        self.errori()
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=studio]")
        self.c.aspetta("document.querySelectorAll('.st-giorno').length === 7")
        self.s.put("/api/settings", {"studio": {"fasce": {"6": []}}})
        self.clic("[data-st=generale]")
        self.c.valuta("location.reload()")
        self.c.aspetta(PRONTA, timeout=20)
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=studio]")
        self.c.aspetta("document.querySelector('[data-st-add=\"6\"]')")
        self.clic("[data-st-add='6']")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["studio"]["fasce"]["6"] == [["09:00", "11:00"]])
        self.c.aspetta("document.querySelectorAll('.st-giorno')[6].querySelectorAll('.st-fascia').length === 1")
        self.scrivi("#st-pausa", "30")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["studio"]["pausa_min"] == 30)
        self.scrivi("#st-max", "4.5")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["studio"]["max_ore"] == 4.5)

    def test_4_ripianifica_lo_studio(self):
        """Agenda → «Ripianifica lo studio»: l'anteprima prima → dopo con il motivo, «Applica» sposta, «Annulla» rimette."""
        self.s.put("/api/settings", {"studio": {"max_ore": 6, "pausa_min": 15,
                                                "fasce": {str(g): [["09:00", "13:00"], ["15:00", "19:00"]] for g in range(7)}}})
        for e in self.s.get("/api/bootstrap").json["events"]:      # le sessioni delle prove di prima, tolte di mezzo
            if e["category"] == "Studio":
                self.s.delete(f"/api/events/{e['id']}")
        ses = self.s.post("/api/events", {"title": "Da spostare", "date": self.d, "start": "09:30", "end": "10:30",
                                          "category": "Studio"}).json
        self.apri("Mac", False)
        self.errori()
        self.vai_a("#/agenda")
        self.clic("[data-replan]")
        self.c.aspetta("document.querySelector('.rp-row') && !document.querySelector('#rp-ok').disabled", timeout=10)
        riga = self.c.valuta("document.querySelector('.rp-row').textContent")
        self.assertIn("Da spostare", riga)
        self.assertIn("«Lezione di Fisica»", riga)
        self.assertIn("11:15–12:15", riga)
        self.clic("#rp-ok")
        self.aspetta_api("/api/bootstrap", lambda d: any(e["id"] == ses["id"] and e["start"] == "11:15" for e in d["events"]))
        self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Spostata 1 sessione'))")
        self.c.valuta("[...document.querySelectorAll('.toast .toast-act')].pop().click()")
        self.aspetta_api("/api/bootstrap", lambda d: any(e["id"] == ses["id"] and e["start"] == "09:30" for e in d["events"]))


class BloccoConModuloAperto(ConChrome):
    """U1: se la sessione scade mentre scrivi in un modulo, dopo il PIN il modulo torna con quello che avevi scritto;
    e mentre lavori la pagina rinnova la sessione da sola."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.pin = "".join(random.choice("0123456789") for _ in range(8))
        r = cls.s.post("/api/auth/pin", {"new": cls.pin})
        cls.mac = (r.h("Set-Cookie") or "").split(";")[0]

    def sblocca(self):
        self.c.aspetta("!document.getElementById('lock').hidden && document.querySelector('#lk-pad [data-k]')", timeout=20)
        for cifra in self.pin:
            self.c.valuta(f"document.querySelector('#lk-pad [data-k=\"{cifra}\"]').click()")
        self.c.aspetta("document.getElementById('lock').hidden && " + PRONTA, timeout=20)

    def test_il_modulo_sopravvive_al_pin(self):
        self.c.schermo(*SCHERMI["Mac"])
        self.c.vai(BASE + "#/suite", pronto="!document.getElementById('lock').hidden", timeout=30)
        self.sblocca()
        self.c.pompa(0.8)
        self.clic(".side-btn[data-act=newev], [data-act=newev]")
        self.c.aspetta("document.querySelector('#evf')")
        self.scrivi("#evf [name=title]", "Scritto prima del blocco")
        self.s.sql("UPDATE sessions SET last_seen = last_seen - 86400")          # la sessione è scaduta
        self.clic(".modal-wrap [data-save]")
        self.c.aspetta("!document.getElementById('lock').hidden", timeout=10)
        self.assertEqual(self.c.valuta("document.querySelector('#evf [name=title]')?.value"), "Scritto prima del blocco",
                         "il modulo è sparito con il blocco")
        self.sblocca()
        self.c.aspetta("document.querySelector('#evf') && document.querySelector('#evf').offsetParent !== null", timeout=10)
        self.clic(".modal-wrap [data-save]")
        titoli = lambda: [r[0] for r in self.s.sql("SELECT title FROM events")]   # (la sessione del Mac è scaduta anche lei)
        fine = time.time() + 10
        while time.time() < fine and "Scritto prima del blocco" not in titoli():
            self.c.pompa(0.2)
        self.assertEqual(titoli().count("Scritto prima del blocco"), 1)

    def test_mentre_lavori_la_sessione_si_rinnova(self):
        self.c.schermo(*SCHERMI["Mac"])
        self.c.vai(BASE + "#/suite", pronto="!document.getElementById('lock').hidden || document.querySelector('#view')", timeout=30)
        if not self.c.valuta("document.getElementById('lock').hidden"):
            self.sblocca()
        self.c.pompa(0.5)
        prima = len(self.c.richieste)
        self.c.valuta("document.dispatchEvent(new KeyboardEvent('keydown', {key: 'a'}))")     # stai scrivendo
        fine = time.time() + 20
        while time.time() < fine and not any(u.endswith("/api/auth/status") for _, u in self.c.richieste[prima:]):
            self.c.pompa(0.5)
        self.assertTrue(any(u.endswith("/api/auth/status") for _, u in self.c.richieste[prima:]),
                        "con attività in corso la pagina non ha rinnovato la sessione")


class DatiMalevoliNellePagine(ConChrome):
    """Testi con HTML scritti dall'AI, importati o mandati all'API: le pagine li mostrano senza eseguirli."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        s = cls.s
        s.put("/api/settings", {"name": "Prova"})
        for testo in ('Vedi [qui](https://a.it/(https://x/onmouseover=window.__xss_link=1//) per i dettagli',
                      'Ecco.\n```azioni\n[{"type": "<img src=x onerror=\\"window.__xss_azioni=1\\">", "title": "t", "date": "' + OGGI + '"}]\n```',
                      'Testo incollato da un PDF 7 e una formula $x^2$',
                      'ULTIMO MESSAGGIO'):
            s.risposta_ai(testo)
            s.post("/api/ai/chat", {"message": "ciao"})
        s.post("/api/events", {"title": "Evento", "date": OGGI, "start": '<img src=x onerror="window.__xss_ora=1">', "end": "11:00"})
        s.post("/api/events", {"title": "Link", "date": OGGI, "links": [{"title": "x", "url": "javascript:window.__xss_url=1"}]})
        # colori con HTML dentro (da un'importazione o dall'API): un esame e una categoria degli eventi
        s.post("/api/courses", {"name": "Colore", "color": '#fff" onmouseover="window.__xss_col=1" x="'})
        s.put("/api/settings", {"categories": [{"name": "Strana", "color": 'red;"><img src=x onerror="window.__xss_cat=1">'},
                                               {"name": "Studio", "color": "#14b8a6"}]})
        s.post("/api/events", {"title": "Colorato", "date": OGGI, "start": "12:00", "category": "Strana"})

    maxDiff = None

    def setUp(self):
        self.apri("Mac", False)
        self.errori()

    def niente_xss(self, radice="document", chiavi=None):
        trovati = self.c.valuta(f"""(() => {{ const CHIAVI = {json.dumps(chiavi)};
            const out = Object.keys(window).filter(k => k.startsWith('__xss') && (!CHIAVI || CHIAVI.includes(k)));
            for (const el of {radice}.querySelectorAll('*')) for (const a of el.attributes) {{
              if (/^on/i.test(a.name)) out.push(`${{el.tagName}} ${{a.name}}=${{a.value}}`);
              if (/^(href|src)$/i.test(a.name) && /^\\s*javascript:/i.test(a.value)) out.push(`${{el.tagName}} ${{a.name}}=${{a.value}}`);
            }}
            return out; }})()""")
        self.assertEqual(trovati, [])

    def apri_chat(self):
        self.clic("[data-act=ai]")
        self.c.aspetta("document.querySelectorAll('#drawer .msg').length > 0", timeout=10)
        self.c.pompa(1)

    def test_chat_link_annidato(self):
        """un link con un altro link tra parentesi diventa un attributo onmouseover (codice al passaggio del mouse)."""
        self.apri_chat()
        trovati = self.c.valuta("[...document.querySelectorAll('#drawer a')].flatMap(a => [...a.attributes].filter(x => /^on/i.test(x.name)).map(x => x.name + '=' + x.value))")
        self.assertEqual(trovati, [])

    def test_chat_azioni_con_html(self):
        """il «tipo» di un'azione proposta dall'AI entra nella pagina senza escape e viene eseguito all'apertura."""
        self.apri_chat()
        self.assertFalse(self.c.valuta("!!window.__xss_azioni"), "codice eseguito dal blocco azioni")

    def test_chat_caratteri_segnaposto(self):
        """un carattere dell'area privata (comune nei testi incollati da PDF) ferma la chat a quel messaggio."""
        self.apri_chat()
        self.assertTrue(self.c.valuta("document.querySelector('#drawer').textContent.includes('ULTIMO MESSAGGIO')"),
                        "la chat si è fermata prima dell'ultimo messaggio")

    def test_orario_di_un_evento(self):
        """l'orario di un evento (es. da un'azione dell'AI o da un'importazione) entra nella pagina senza escape."""
        for rotta in ("#/suite", "#/agenda"):
            with self.subTest(rotta):
                self.vai_a(rotta)
                self.assertFalse(self.c.valuta("!!window.__xss_ora"), "codice eseguito dall'orario dell'evento")

    def test_colori_con_html(self):
        """C3: il colore di un esame o di una categoria con dell'HTML dentro non crea attributi né esegue codice."""
        for rotta in ("#/suite", "#/agenda", "#/studio"):
            with self.subTest(rotta):
                self.vai_a(rotta)
                self.niente_xss(chiavi=["__xss_col", "__xss_cat"])
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=generale]")
        self.c.pompa(0.6)
        self.niente_xss(chiavi=["__xss_col", "__xss_cat"])
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")

    def test_link_javascript_negli_eventi(self):
        """un link «javascript:» di un evento resta cliccabile."""
        for rotta in ("#/suite", "#/agenda"):
            with self.subTest(rotta):
                self.vai_a(rotta)
                # i link di un evento si vedono nella sua scheda: si apre quella dell'evento «Link»
                self.c.valuta("[...document.querySelectorAll('[data-ev]')].find(e => e.textContent.includes('Link'))?.click()")
                self.c.pompa(0.5)
                trovati = self.c.valuta("[...document.querySelectorAll('a[href]')].filter(a => /^\\s*javascript:/i.test(a.getAttribute('href'))).length")
                self.assertEqual(trovati, 0)


class Collegamenti(ConChrome):
    """Fase 2 della Memoria: [[Titolo]] nel testo, grafo locale con «Indietro», completamento di [[, «Collega»,
    proposte del tutor (claude finto), schede da una mappa concettuale; titoli con HTML non eseguono codice."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        s = cls.s
        s.put("/api/settings", {"name": "Prova"})
        cls.a = s.post("/api/courses", {"name": "Analisi", "color": "#7b61ff"}).json
        cls.f = s.post("/api/courses", {"name": "Fisica", "color": "#2a7de1"}).json
        nuova = lambda c, **kw: s.post("/api/memoria/cards", {"course_id": c["id"], **kw}).json
        cls.fub = nuova(cls.a, title="Teorema di Fubini")
        cls.pol = nuova(cls.a, title="Coordinate polari", content="Con il [[teorema di fubini]] e lo [[Jacobiano]].")
        cls.lav = nuova(cls.f, title="Lavoro", content="Vedi [[Coordinate polari]].")
        cls.ser = nuova(cls.a, title="Serie di Fourier")
        cls.xss = nuova(cls.a, title='<img src=x onerror="window.__xss_card=1">', content="[[Teorema di Fubini]]")
        s.post("/api/maps", {"course_id": cls.a["id"], "title": "Mappa", "data": {"title": "Integrali", "children": [
            {"label": "Fubini ripetuti", "note": "x", "children": [{"label": "Domini normali"}]}]}})

    def setUp(self):
        self.apri("Mac", False)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.assertEqual(self.errori(), [])

    def apri_scheda(self, cid):
        self.vai_a(f"#/studio/{self.a['id']}/schede", attesa=1.2)
        self.c.aspetta(f"document.querySelector('[data-sk-open=\"{cid}\"]')")
        self.clic(f"[data-sk-open=\"{cid}\"]")
        self.c.aspetta("document.querySelector('.modal .sk-links-h')")

    def test_1_testo_grafo_e_indietro(self):
        self.apri_scheda(self.pol["id"])
        self.assertEqual(self.c.valuta("document.querySelectorAll('.sk-view a.sk-wl[data-sk-goto]').length"), 1)
        self.assertEqual(self.c.valuta("document.querySelectorAll('.sk-view a.sk-wl.nuova').length"), 1)   # [[Jacobiano]]
        self.c.aspetta("document.querySelectorAll('.sk-gn').length === 3")     # lei, Fubini e Lavoro (di Fisica)
        self.assertEqual(self.c.valuta("document.querySelectorAll('.sk-gleg span').length"), 2)            # due esami: legenda
        self.clic(f".sk-gn[data-sk-gnode=\"{self.fub['id']}\"]")
        self.c.aspetta("document.querySelector('.modal-h h2')?.textContent.includes('Fubini') && document.querySelector('[data-sk-back]')")
        self.clic("[data-sk-back]")
        self.c.aspetta("document.querySelector('.modal-h h2')?.textContent.includes('polari')")
        self.clic("[data-sk-depth]")
        self.c.aspetta("document.querySelector('[data-sk-depth]')?.textContent.includes('diretti')")

    def test_2_completamento_di_doppie_quadre(self):
        self.vai_a(f"#/studio/{self.a['id']}/schede", attesa=1.2)
        self.clic(".sk-acts [data-sk-new]")
        self.c.aspetta("document.querySelector('.sk-ed [name=content]')")
        self.c.valuta("""(() => { const t = document.querySelector('.sk-ed [name=content]'); t.focus(); t.value = 'Vedi [[fubi';
            t.setSelectionRange(t.value.length, t.value.length); t.dispatchEvent(new Event('input', {bubbles: true})); })()""")
        self.c.aspetta("document.querySelector('.sk-ed [name=content]').closest('label').querySelector('.sk-ac-i')")
        self.c.valuta("document.querySelector('.sk-ed [name=content]').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}))")
        self.assertEqual(self.c.valuta("document.querySelector('.sk-ed [name=content]').value"), "Vedi [[Teorema di Fubini]]")

    def test_3_collega_e_proposte_del_tutor(self):
        self.apri_scheda(self.ser["id"])
        self.clic("[data-sk-addlink]")
        self.c.aspetta("document.querySelector('[data-pk-q]')")
        self.scrivi("[data-pk-q]", "lavoro")
        self.c.aspetta("document.querySelectorAll('[data-pk]').length === 1")
        self.clic("[data-pk]")
        self.aspetta_api(f"/api/memoria/cards/{self.ser['id']}", lambda d: [x["title"] for x in d["links"]["uscenti"]] == ["Lavoro"])
        self.c.aspetta("document.querySelector('[data-sk-unlink]')")
        # il tutor (finto) propone la prima scheda dell'elenco: la si collega con «Collega»
        self.s.risposta_ai('{"collegamenti": [{"n": 1, "motivo": "esempio"}]}')
        self.clic("[data-sk-suggest]")
        self.c.aspetta("document.querySelector('[data-sg-ok]')", timeout=20)
        self.clic("[data-sg-ok]")
        self.aspetta_api(f"/api/memoria/cards/{self.ser['id']}", lambda d: len(d["links"]["uscenti"]) == 2)
        # togli quello scelto a mano: va nel cestino
        self.clic(f"[data-sk-unlink=\"{self.lav['id']}\"]")
        self.aspetta_api(f"/api/memoria/cards/{self.ser['id']}", lambda d: self.lav["id"] not in [x["id"] for x in d["links"]["uscenti"]])
        self.assertIn("Collegamento tra schede", [t["kind_label"] for t in self.s.get("/api/trash").json])

    def test_4_schede_da_una_mappa(self):
        self.vai_a(f"#/studio/{self.a['id']}/mappe", attesa=1.2)
        self.clic("[data-map]")
        self.c.aspetta("document.querySelector('[data-map-cards]')")
        self.clic("[data-map-cards]")
        self.c.aspetta("document.querySelectorAll('[data-mi]').length === 3")
        self.clic("[data-mi-go]")
        d = self.aspetta_api(f"/api/memoria/cards?course_id={self.a['id']}&q=Domini", lambda d: d["total"] == 1)
        full = self.s.get(f"/api/memoria/cards/{d['items'][0]['id']}").json
        self.assertEqual([x["title"] for x in full["links"]["uscenti"]], ["Fubini ripetuti"])

    def test_5_titolo_con_html_non_esegue_codice(self):
        self.apri_scheda(self.fub["id"])
        self.c.aspetta("document.querySelectorAll('.sk-gn').length >= 2")
        self.c.pompa(0.5)
        self.assertIsNone(self.c.valuta("window.__xss_card"))
        self.assertGreater(self.c.valuta("document.querySelector('.sk-lk-cols').textContent.indexOf('<img')"), -1)  # si vede come testo


class PalazziDellaMemoria(ConChrome):
    """Fase 3 della Memoria: elenco dei palazzi, editor (un tocco sulla stanza = nuova postazione), immagine vivida del
    tutor (claude finto, con uno script che non deve partire), Passeggiata, Richiamo con i voti e «Annulla», telefono."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        s = cls.s
        s.put("/api/settings", {"name": "Prova"})
        cls.a = s.post("/api/courses", {"name": "Analisi", "color": "#7b61ff"}).json
        cls.card = s.post("/api/memoria/cards", {"course_id": cls.a["id"], "kind": "domanda", "front": "Fubini?", "back": "integrali ripetuti"}).json
        cls.p = s.post("/api/memoria/palazzi", {"title": "Casa", "course_id": cls.a["id"]}).json
        cls.rid = cls.p["rooms"][0]["id"]
        cls.l = s.post(f"/api/memoria/stanze/{cls.rid}/postazioni", {"x": 0.6, "y": 0.6, "name": "Letto"}).json
        s.put(f"/api/memoria/postazioni/{cls.l['id']}", {"card_id": cls.card["id"], "vivid_text": "Il letto si piega in due"})

    def setUp(self):
        self.apri("Mac", False)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.assertEqual(self.errori(), [])

    def apri_editor(self):
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta(f"document.querySelector('.pz-card [data-pal-open=\"{self.p['id']}\"]')")
        self.clic(f".pz-card [data-pal-open=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('[data-pz-stage] img')?.complete && document.querySelectorAll('.pz-pin').length >= 1")

    def test_1_tocco_sulla_stanza_mette_una_postazione(self):
        self.apri_editor()
        r = self.c.valuta("(() => { const s = document.querySelector('[data-pz-stage]').getBoundingClientRect(); return [s.left, s.top, s.width, s.height]; })()")
        for t in ("mousePressed", "mouseReleased"):
            self.c.chiama("Input.dispatchMouseEvent", type=t, x=r[0] + r[2] * 0.25, y=r[1] + r[3] * 0.5, button="left", clickCount=1)
        p = self.aspetta_api(f"/api/memoria/palazzi/{self.p['id']}", lambda d: len(d["rooms"][0]["loci"]) == 2)
        nuova = p["rooms"][0]["loci"][1]
        self.assertAlmostEqual(nuova["x"], 0.25, delta=0.02)
        self.assertEqual(nuova["name"], "Postazione 2")
        self.c.aspetta("document.activeElement?.matches('[data-pz-lname]')")

    def test_2_immagine_vivida_dal_tutor_senza_eseguire_codice(self):
        self.s.risposta_ai('Il letto si piega e ti avvolge.\n```svg\n<svg viewBox="0 0 40 30" onload="parent.__xss_svg=1"><script>parent.__xss_svg=1</script><rect width="40" height="30" fill="#fde"/></svg>\n```')
        self.apri_editor()
        self.clic(f"[data-pz-pick=\"{self.l['id']}\"]")
        self.c.aspetta("document.querySelector('[data-pz-vask]:not([disabled])')")
        self.clic("[data-pz-vask]")
        self.c.aspetta("document.querySelector('[data-pv-ok]')", timeout=20)
        self.clic("[data-pv-ok]")
        d = self.aspetta_api(f"/api/memoria/palazzi/{self.p['id']}", lambda d: d["rooms"][0]["loci"][0]["vivid_kind"] == "svg")
        self.assertNotIn("script", d["rooms"][0]["loci"][0]["vivid_svg"])
        self.c.aspetta("document.querySelector('.pz-viv img')")
        self.c.pompa(0.5)
        self.assertIsNone(self.c.valuta("window.__xss_svg"))

    def test_3_passeggiata_e_richiamo_con_annulla(self):
        self.vai_a("#/memoria", attesa=1.5)
        self.clic(f".pz-card [data-pal-walk=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('.pzg-name') && document.querySelector('[data-g-img]').style.transform.includes('scale')")
        self.assertIn("Letto", self.c.valuta("document.querySelector('.pzg-name').textContent"))
        self.assertTrue(self.c.valuta("!!document.querySelector('.pzg-panel .pzg-card')"))      # nella Passeggiata la scheda si vede
        self.clic("[data-g-x]")
        self.clic(f".pz-card [data-pal-recall=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('[data-g-show]')")
        self.assertFalse(self.c.valuta("!!document.querySelector('.pzg-panel .pzg-card')"))     # nel Richiamo no, finché non giri
        self.clic("[data-g-show]")
        self.c.aspetta("document.querySelectorAll('.pzg-panel .rv-g').length === 4")
        self.clic("[data-g-g=\"3\"]")
        self.aspetta_api(f"/api/memoria/cards/{self.card['id']}", lambda d: d["reps"] == 1)
        self.c.aspetta("document.querySelector('.rv-end')")
        self.clic("[data-g-undo2]")
        self.aspetta_api(f"/api/memoria/cards/{self.card['id']}", lambda d: d["reps"] == 0)
        self.c.aspetta("document.querySelector('[data-g-show]')")

    def test_5_dopo_il_blocco_si_riaprono(self):
        """Bug trovato nella fase 3: la schermata del PIN toglie le finestre senza chiuderle; prima l'app credeva che
        palazzo, passeggiata e sessione di ripasso fossero ancora aperti e non li riapriva più fino al ricaricamento."""
        self.apri_editor()
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")   # come fa showLock()
        self.apri_editor()
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.clic(f".pz-card [data-pal-walk=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('.pzg-name')")
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.clic(f".pz-card [data-pal-walk=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('.pzg-name')")
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.vai_a(f"#/studio/{self.a['id']}/schede", attesa=1.5)
        for _ in range(2):
            self.c.aspetta(f"document.querySelector('[data-sk-open=\"{self.card['id']}\"]')")
            self.clic(f"[data-sk-open=\"{self.card['id']}\"]")
            self.c.aspetta("document.querySelector('.modal [data-rev]')")
            self.clic(".modal [data-rev]")
            self.c.aspetta("document.querySelector('.rv-wrap .rv-card')")
            self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")

    def test_4_telefono(self):
        self.apri("telefono", True)
        self.errori()
        self.vai_a("#/memoria", attesa=1.5)
        self.clic(f".pz-card [data-pal-open=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('[data-pz-stage]')")
        fuori = self.c.valuta("Math.max(document.documentElement.scrollWidth, document.querySelector('.pz').scrollWidth) - innerWidth")
        self.assertLessEqual(fuori, 1, f"l'editor è più largo dello schermo di {fuori} px")

    def due_postazioni(self):
        loci = self.s.get(f"/api/memoria/palazzi/{self.p['id']}").json["rooms"][0]["loci"]
        while len(loci) < 2:
            self.s.post(f"/api/memoria/stanze/{self.rid}/postazioni", {"x": 0.3, "y": 0.3})
            loci = self.s.get(f"/api/memoria/palazzi/{self.p['id']}").json["rooms"][0]["loci"]
        return loci[0], loci[1]

    def test_6_nome_scritto_e_subito_un_altra_puntina(self):
        """I16: scrivendo il nome di una postazione e toccando subito un'altra puntina, il nome si perdeva (la pagina
        impediva al campo di «uscire», e il salvataggio non partiva o finiva sulla postazione sbagliata)."""
        a, b = self.due_postazioni()
        nome_b = b["name"]
        self.apri_editor()
        self.clic(f"[data-pz-pick=\"{a['id']}\"]")
        self.c.aspetta("document.querySelector('[data-pz-lname]')")
        # scritto come lo scrive una persona (un valore messo da script non fa partire «change» all'uscita dal campo)
        self.c.valuta("(() => { const n = document.querySelector('[data-pz-lname]'); n.focus(); n.select(); })()")
        self.c.chiama("Input.insertText", text="Nome scritto di fretta")
        r = self.c.valuta(f"(() => {{ const p = document.querySelector('[data-pz-pin=\"{b['id']}\"]').getBoundingClientRect(); return [p.left + p.width / 2, p.top + p.height / 2]; }})()")
        for t in ("mousePressed", "mouseReleased"):
            self.c.chiama("Input.dispatchMouseEvent", type=t, x=r[0], y=r[1], button="left", clickCount=1)
        self.c.pompa(0.8)
        loci = {l["id"]: l["name"] for l in self.s.get(f"/api/memoria/palazzi/{self.p['id']}").json["rooms"][0]["loci"]}
        self.assertEqual(loci[a["id"]], "Nome scritto di fretta", "il nome non è stato salvato sulla postazione in cui l'hai scritto")
        self.assertEqual(loci[b["id"]], nome_b, "il nome è finito sulla postazione sbagliata")
        self.s.put(f"/api/memoria/postazioni/{a['id']}", {"name": a["name"]})

    def test_7_doppio_clic_su_chiedi_al_tutor(self):
        """I15: «Chiedi al tutor» (immagine vivida) col doppio clic faceva due chiamate all'AI."""
        self.s.risposta_ai("Il letto si piega in due.")
        self.apri_editor()
        self.clic(f"[data-pz-pick=\"{self.l['id']}\"]")
        self.c.aspetta("document.querySelector('[data-pz-vask]:not([disabled])')")
        prima = sum(1 for m, u in self.c.richieste if m == "POST" and u.endswith("/api/memoria/vivido"))
        self.c.valuta("(() => { const b = document.querySelector('[data-pz-vask]'); b.click(); b.click(); })()")
        self.c.aspetta("document.querySelector('[data-pv-ok]')", timeout=20)
        self.c.pompa(0.5)
        dopo = sum(1 for m, u in self.c.richieste if m == "POST" and u.endswith("/api/memoria/vivido"))
        self.assertEqual(dopo - prima, 1, "il doppio clic ha fatto due chiamate all'AI")


class SuiteAWidget(ConChrome):
    """La Suite a widget: griglia e misure su Mac e telefono (niente trabocca), la scheda «Widget» delle impostazioni
    (misura, galleria, trascinamento, ripristino, che si vedono subito nella Suite), un tipo sconosciuto saltato."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        semina(cls.s)

    def setUp(self):
        self.s.put("/api/settings", {"widgets": {"mac": None, "telefono": None}})
        self.apri("Mac", False)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.assertEqual(self.errori(), [])

    def apri(self, schermo="Mac", scuro=False):
        super().apri(schermo, scuro)
        # stesso indirizzo (#/suite): Chrome non ricarica la pagina, i dati arriverebbero vecchi
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA + " && document.querySelector('.wg-grid')", timeout=30)
        self.c.pompa(0.6)

    def layout(self, k="mac"):
        return self.s.get("/api/bootstrap").json["settings"]["widgets"][k]

    def griglia(self):
        return self.c.valuta("""(() => { const g = document.querySelector('.wg-grid');
            return { cols: +g.style.getPropertyValue('--cols'), kind: g.dataset.kind,
              w: [...g.querySelectorAll('.wg')].map(x => ({ t: x.dataset.wtipo, m: x.className.match(/\\bwg-(s|m|l|xl)\\b/)[1],
                fuori: x.scrollHeight - x.clientHeight, larg: Math.round(x.getBoundingClientRect().width), alt: Math.round(x.getBoundingClientRect().height) })) }; })()""")

    def test_1_griglia_e_misure(self):
        g = self.griglia()
        self.assertEqual((g["cols"], g["kind"]), (6, "mac"))
        self.assertEqual([x["t"] for x in g["w"]], ["saluto", "meteo", "programma", "stato", "attivita", "obiettivi", "ripasso", "settimana"])
        cella = g["w"][1]["larg"]          # meteo grande: 2×2, quadrato
        self.assertLessEqual(abs(cella - g["w"][1]["alt"]), 2)
        for x in g["w"]:
            with self.subTest(x["t"]):
                self.assertLessEqual(x["fuori"], 2, f"{x['t']} ({x['m']}) trabocca di {x['fuori']} px")
        # tutte le misure di tutti i widget, una alla volta, senza errori e senza traboccare
        tipi = self.c.valuta("[...new Set([...document.querySelectorAll('.wg')].map(x => x.dataset.wtipo))]")
        misure = {"saluto": "s m l xl", "meteo": "s m l", "programma": "s m l xl", "stato": "s m l", "attivita": "s m l",
                  "obiettivi": "s m l", "ripasso": "s m l", "settimana": "m l xl", "materie": "s m l",
                  "utilizzo": "m"}
        lista = [{"id": f"{t}-{m}", "tipo": t, "misura": m, "opzioni": {}} for t, ms in misure.items() for m in ms.split()]
        self.s.put("/api/settings", {"widgets": {"mac": lista}})
        self.apri("Mac", False)
        g = self.griglia()
        self.assertEqual(len(g["w"]), len(lista))
        for x in g["w"]:
            with self.subTest(f"{x['t']} {x['m']}"):
                self.assertLessEqual(x["fuori"], 2, f"{x['t']} ({x['m']}) trabocca di {x['fuori']} px")
        # telefono: due colonne, il layout del telefono, niente «molto grande»
        self.apri("telefono", False)
        g = self.griglia()
        self.assertEqual((g["cols"], g["kind"]), (2, "telefono"))
        self.assertNotIn("xl", [x["m"] for x in g["w"]])
        self.assertIn("materie", [x["t"] for x in g["w"]])
        for x in g["w"]:
            with self.subTest(f"telefono {x['t']} {x['m']}"):
                self.assertLessEqual(x["fuori"], 2, f"{x['t']} ({x['m']}) trabocca di {x['fuori']} px sul telefono")
        fuori = self.c.valuta("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth")
        self.assertLessEqual(fuori, 1)

    def test_2_scheda_widget_delle_impostazioni(self):
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=widget]")
        self.c.aspetta("document.querySelectorAll('.wrow').length === 8")
        # misura: il meteo diventa medio, nel database e subito nella Suite
        self.c.valuta("(() => { const s = document.querySelector('[data-wrow=meteo-mac] [data-wmis]'); s.value = 'm'; s.dispatchEvent(new Event('change', {bubbles: true})); })()")
        self.aspetta_api("/api/bootstrap", lambda d: (d["settings"]["widgets"]["mac"] or [{}, {}])[1].get("misura") == "m")
        self.c.aspetta("document.querySelector('#view .wg[data-wtipo=meteo]').classList.contains('wg-m')")
        # galleria: Materie piccolo
        self.c.valuta("(() => { const it = document.querySelector('[data-gt=materie]'); it.querySelector('[data-gmis=s]').click(); it.querySelector('[data-gadd]').click(); })()")
        lay = self.aspetta_api("/api/bootstrap", lambda d: any(x["tipo"] == "materie" for x in d["settings"]["widgets"]["mac"] or []))
        self.assertEqual(lay["settings"]["widgets"]["mac"][-1]["misura"], "s")
        self.c.aspetta("!!document.querySelector('#view .wg-s[data-wtipo=materie]')")
        # un widget «unico» già presente non si aggiunge due volte
        self.c.aspetta("document.querySelector('[data-gt=materie] [data-gadd]').disabled")
        # trascinando la maniglia, Materie va in cima
        self.c.aspetta("document.querySelectorAll('.wrow').length === 9")
        self.c.valuta("document.querySelector('[data-wlist]').scrollIntoView({block: 'center'})")
        self.c.pompa(0.3)
        r = self.c.valuta("""(() => { const g = [...document.querySelectorAll('[data-wgrip]')].at(-1).getBoundingClientRect();
            const t = document.querySelector('[data-wrow]').getBoundingClientRect(); return [g.left + g.width / 2, g.top + g.height / 2, t.top + 4]; })()""")
        self.c.chiama("Input.dispatchMouseEvent", type="mousePressed", x=r[0], y=r[1], button="left", clickCount=1)
        for k in range(1, 11):
            self.c.chiama("Input.dispatchMouseEvent", type="mouseMoved", x=r[0], y=r[1] + (r[2] - r[1]) * k / 10, button="left", buttons=1)
        self.c.chiama("Input.dispatchMouseEvent", type="mouseReleased", x=r[0], y=r[2], button="left", clickCount=1)
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["widgets"]["mac"][0]["tipo"] == "materie")
        self.c.aspetta("document.querySelector('#view .wg').dataset.wtipo === 'materie'")
        # opzioni: le attività, tutte
        self.c.valuta("document.querySelector('[data-wrow=attivita-mac] [data-wopz]').click()")
        self.c.aspetta("document.querySelector('[data-wseg=filtro]')")
        self.c.valuta("document.querySelector('[data-wseg=filtro] [data-v=tutte]').click()")
        self.c.valuta("document.querySelector('[data-wo-ok]').click()")
        self.aspetta_api("/api/bootstrap", lambda d: next(x for x in d["settings"]["widgets"]["mac"] if x["tipo"] == "attivita")["opzioni"].get("filtro") == "tutte")
        # togli (con «Annulla») e ripristina il predefinito
        self.c.valuta("document.querySelector('[data-wrow=obiettivi-mac] [data-wdel]').click()")
        self.aspetta_api("/api/bootstrap", lambda d: all(x["tipo"] != "obiettivi" for x in d["settings"]["widgets"]["mac"]))
        self.c.aspetta("!document.querySelector('#view .wg[data-wtipo=obiettivi]')")
        self.clic(".toast-act")
        self.aspetta_api("/api/bootstrap", lambda d: any(x["tipo"] == "obiettivi" for x in d["settings"]["widgets"]["mac"]))
        self.c.valuta("document.querySelector('[data-wreset]').click()")
        self.c.aspetta("[...document.querySelectorAll('.modal-wrap [data-ok]')].length > 0")
        self.c.valuta("[...document.querySelectorAll('.modal-wrap [data-ok]')].at(-1).click()")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["widgets"]["mac"] is None)
        self.c.aspetta("document.querySelector('#view .wg').dataset.wtipo === 'saluto'")

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        self.s.put("/api/settings", {"widgets": {"mac": [
            {"id": "x1", "tipo": "widget-del-futuro", "misura": "l", "opzioni": {"a": 1}},
            {"id": "m1", "tipo": "meteo", "misura": "s", "opzioni": {}},
            {"id": "a1", "tipo": "attivita", "misura": "xl", "opzioni": {}}]}})      # misura che il tipo non ha → la sua
        self.apri("Mac", False)
        g = self.griglia()
        self.assertEqual([(x["t"], x["m"]) for x in g["w"]], [("meteo", "s"), ("attivita", "l")])
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=widget]")
        self.c.aspetta("document.querySelectorAll('.wrow').length === 2")
        self.c.valuta("(() => { const s = document.querySelector('[data-wrow=m1] [data-wmis]'); s.value = 'm'; s.dispatchEvent(new Event('change', {bubbles: true})); })()")
        lay = self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["widgets"]["mac"][0]["misura"] == "m")["settings"]["widgets"]["mac"]
        self.assertEqual([x["id"] for x in lay], ["m1", "a1", "x1"])        # lo sconosciuto resta salvato
        self.assertEqual(lay[2]["opzioni"], {"a": 1})


class ModificaWidget(SuiteAWidget):
    """Fase 2 dei widget: la modalità modifica come sull'iPhone. Mac: «Modifica widget», trascinamento con il mouse,
    clic = opzioni (senza far partire i pulsanti del widget), «−», galleria «+» con le misure, «Fine». Telefono: uno
    scorrimento non apre la modifica, la pressione lunga sì e il dito trascina subito; un tocco apre le opzioni."""

    def test_1_griglia_e_misure(self):          # già provate in SuiteAWidget
        pass

    def test_2_scheda_widget_delle_impostazioni(self):
        pass

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        pass

    def centro(self, sel, scorri=False):
        if scorri:
            self.c.valuta(f"document.querySelector({json.dumps(sel)}).scrollIntoView({{block: 'center'}})")
            self.c.pompa(0.3)
        return self.c.valuta(f"(() => {{ const r = document.querySelector({json.dumps(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")

    def ordine(self):
        return self.c.valuta("[...document.querySelectorAll('#view .wg')].map(x => x.dataset.wtipo)")

    def tocco(self, tipo, x=0, y=0):
        self.c.chiama("Input.dispatchTouchEvent", type=tipo, touchPoints=[] if tipo == "touchEnd" else [{"x": x, "y": y}])

    def altro_dispositivo(self, *tipi):
        """Un'altra scheda (o il telefono dell'altra stanza) salva il suo layout del Mac."""
        lista = [{"id": f"x{i}", "tipo": t, "misura": "m", "opzioni": {}} for i, t in enumerate(tipi, 1)]
        self.assertEqual(self.s.put("/api/settings", {"widgets": {"mac": lista}}).stato, 200)
        return [x["id"] for x in lista]

    def test_5_altra_scheda_ha_cambiato_il_layout(self):
        """W5: due schede o due dispositivi: vinceva l'ultimo salvataggio e il layout dell'altro spariva in silenzio. Ora un
        salvataggio che parte da un layout vecchio si ferma (409), la pagina carica quello nuovo e lo dice; e entrando in
        modifica la pagina rilegge il layout dal server."""
        ids = self.altro_dispositivo("saluto", "stato")
        # la pagina (ferma al layout di prima) prova a salvare: non sovrascrive niente
        ok = self.c.valuta("""(async () => { const w = await import('/js/widgets.js');
            const prima = w.layout('mac').map(x => x.id);
            const r = await w.salvaLayout('mac', w.layout('mac').slice(1));
            return { r, prima: prima.length, dopo: w.layout('mac').map(x => x.id) }; })()""")
        self.assertIs(ok["r"], False)
        self.assertGreater(ok["prima"], 2)
        self.assertEqual(ok["dopo"], ids, "la pagina non ha caricato il layout dell'altra scheda")
        self.assertEqual([x["id"] for x in self.layout()], ids, "il layout dell'altra scheda è stato sovrascritto")
        self.assertTrue(self.c.valuta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('cambiato da un'))"), "nessun avviso")
        self.errori()           # il 409 compare tra gli errori di rete del browser: è voluto
        # un salvataggio in coda dietro quello fermato non parte (partiva dal layout vecchio): uno solo ferma e scarta l'altro
        self.altro_dispositivo("saluto", "stato", "meteo")
        r = self.c.valuta("""(async () => { const w = await import('/js/widgets.js');
            const a = w.salvaLayout('mac', w.layout('mac').slice(1)), b = w.salvaLayout('mac', w.layout('mac').slice(2));
            return [await a, await b]; })()""")
        self.assertEqual(r, [False, False])
        self.assertEqual(len(self.layout()), 3, "un salvataggio in coda ha sovrascritto il layout dell'altra scheda")
        self.errori()
        # entrando in modifica la pagina rilegge il layout e parte da quello
        ids = self.altro_dispositivo("meteo", "saluto", "stato", "settimana")
        self.clic("[data-wg-edit]")
        self.c.aspetta("document.querySelectorAll('#view .wg[data-wid]').length === 4 && document.querySelector('.wg[data-wid=x4]')", timeout=10)
        self.assertTrue(self.c.valuta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('altro dispositivo'))"))
        self.c.valuta("document.querySelector('.wg[data-wid=x4] .wg-minus').click()")
        lay = self.aspetta_api("/api/bootstrap", lambda d: len(d["settings"]["widgets"]["mac"] or []) == 3)
        self.assertEqual([x["id"] for x in lay["settings"]["widgets"]["mac"]], ids[:3])
        self.assertEqual(self.errori(), [])

    def test_4_mac_modifica_trascina_togli_aggiungi(self):
        self.clic("[data-wg-edit]")
        self.c.aspetta("document.querySelector('.wg-grid.editing') && document.querySelectorAll('.wg-minus').length === 8 && document.querySelector('.wg-bar')")
        self.c.valuta("window.scrollTo(0, 0)")
        self.c.pompa(0.3)
        a, z = self.centro(".wg[data-wtipo=stato]"), self.centro(".wg[data-wtipo=meteo]")
        self.c.chiama("Input.dispatchMouseEvent", type="mousePressed", x=a[0], y=a[1], button="left", clickCount=1)
        for k in range(1, 15):
            self.c.chiama("Input.dispatchMouseEvent", type="mouseMoved", x=a[0] + (z[0] - a[0]) * k / 14, y=a[1] + (z[1] - a[1]) * k / 14, button="left", buttons=1)
            self.c.pompa(0.03)
        self.c.chiama("Input.dispatchMouseEvent", type="mouseReleased", x=z[0], y=z[1], button="left", clickCount=1)
        lay = self.aspetta_api("/api/bootstrap", lambda d: (d["settings"]["widgets"]["mac"] or [{}, {}])[1].get("tipo") == "stato")
        self.assertEqual(self.ordine()[:3], [x["tipo"] for x in lay["settings"]["widgets"]["mac"]][:3])
        self.assertTrue(self.c.valuta("!!document.querySelector('.wg-grid.editing')"), "dopo il salvataggio resta in modifica")
        # un clic su un widget apre le opzioni e non i suoi pulsanti (qui «+ Evento» del programma)
        c = self.centro(".wg[data-wtipo=programma] [data-newev]", scorri=True)
        for t in ("mousePressed", "mouseReleased"):
            self.c.chiama("Input.dispatchMouseEvent", type=t, x=c[0], y=c[1], button="left", clickCount=1)
        self.c.aspetta("!!document.querySelector('.wo-wrap')")
        self.assertFalse(self.c.valuta("!!document.querySelector('#evf')"), "il clic in modifica ha aperto «Nuovo evento»")
        self.c.valuta("document.querySelector('.wo-wrap [data-close]').click()")
        # «−»
        self.c.valuta("document.querySelector('.wg[data-wtipo=obiettivi] .wg-minus').click()")
        self.aspetta_api("/api/bootstrap", lambda d: all(x["tipo"] != "obiettivi" for x in d["settings"]["widgets"]["mac"]))
        # «+»: elenco, dettaglio con le misure, si aggiunge quella in vista
        self.c.valuta("document.querySelector('[data-wg-add]').click()")
        self.c.aspetta("document.querySelectorAll('.wsheet-it').length >= 9")
        self.c.valuta("document.querySelector('[data-ws-tipo=obiettivi]').click()")
        self.c.aspetta("document.querySelectorAll('.wsheet-page').length === 3")
        self.c.aspetta("document.querySelector('.wsheet-dots i.on')?.dataset.wsDot === '2'")     # parte dalla misura predefinita
        self.c.valuta("document.querySelector('[data-ws-pages]').scrollLeft = 0")
        self.c.aspetta("document.querySelector('.wsheet-dots i.on')?.dataset.wsDot === '0'")
        self.c.valuta("document.querySelector('[data-ws-add]').click()")
        lay = self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["widgets"]["mac"][-1]["tipo"] == "obiettivi")
        self.assertEqual(lay["settings"]["widgets"]["mac"][-1]["misura"], "s")
        self.c.aspetta("!document.querySelector('.wsheet-wrap')")
        self.c.valuta("document.querySelector('[data-wg-done]').click()")
        self.c.aspetta("!document.querySelector('.wg-grid.editing') && !document.querySelector('.wg-bar') && !!document.querySelector('[data-wg-edit]')")

    def test_6_schermo_che_cambia_durante_il_trascinamento(self):
        """W1: il telefono si ruota (o la finestra passa i 700 px) mentre trascini un widget: al rilascio non si salva
        niente (prima il layout del telefono finiva su quello del Mac, che diventava vuoto)."""
        prima = self.s.get("/api/bootstrap").json["settings"]["widgets"]
        self.apri("telefono", False)
        self.c.valuta("window.scrollTo(0, 0)")
        self.c.pompa(0.3)
        x, y = self.centro(".wg[data-wtipo=stato]")
        self.tocco("touchStart", x, y)
        self.c.pompa(0.75)
        self.assertTrue(self.c.valuta("!!document.querySelector('.wg-grid.editing')"), "la pressione lunga non apre la modifica")
        for k in range(1, 6):
            self.tocco("touchMove", x, y - 12 * k)
            self.c.pompa(0.04)
        self.c.schermo(*SCHERMI["Mac"])                  # il telefono si ruota a metà trascinamento
        self.c.pompa(0.4)
        self.tocco("touchMove", x, y - 80)
        self.tocco("touchEnd")
        self.c.pompa(1.0)
        dopo = self.s.get("/api/bootstrap").json["settings"]["widgets"]
        self.assertEqual(dopo, prima, "il layout è cambiato")

    def test_5_telefono_pressione_lunga(self):
        self.apri("telefono", False)
        self.c.valuta("window.scrollTo(0, 0)")
        # uno scorrimento (dito che si muove) non apre la modifica, anche se dura più di mezzo secondo
        x, y = self.centro(".wg[data-wtipo=programma]")
        self.tocco("touchStart", x, y)
        for k in range(1, 8):
            self.tocco("touchMove", x, y - 15 * k)
            self.c.pompa(0.05)
        self.c.pompa(0.6)
        self.tocco("touchEnd")
        self.c.pompa(0.3)
        self.assertFalse(self.c.valuta("!!document.querySelector('.wg-grid.editing')"), "lo scorrimento ha aperto la modifica")
        self.c.valuta("window.scrollTo(0, 0)")
        self.c.pompa(0.3)
        # pressione lunga sullo stato: modifica; il dito, ancora giù, lo porta in cima
        x, y = self.centro(".wg[data-wtipo=stato]")
        self.tocco("touchStart", x, y)
        self.c.pompa(0.75)
        self.assertTrue(self.c.valuta("!!document.querySelector('.wg-grid.editing')"), "la pressione lunga non apre la modifica")
        x2, y2 = self.centro(".wg[data-wtipo=saluto]")
        for k in range(1, 12):
            self.tocco("touchMove", x + (x2 - x) * k / 11, y + (y2 - y) * k / 11)
            self.c.pompa(0.04)
        self.tocco("touchEnd")
        self.aspetta_api("/api/bootstrap", lambda d: (d["settings"]["widgets"]["telefono"] or [{}])[0].get("tipo") == "stato")
        self.assertIsNone(self.s.get("/api/bootstrap").json["settings"]["widgets"]["mac"], "il layout del Mac non doveva cambiare")
        # un tocco veloce in modifica: le opzioni (come foglio dal basso), che restano aperte
        self.c.pompa(0.5)
        x, y = self.centro(".wg[data-wtipo=meteo]")
        self.tocco("touchStart", x, y)
        self.c.pompa(0.05)
        self.tocco("touchEnd")
        self.c.aspetta("!!document.querySelector('.wo-wrap')")
        self.c.pompa(0.4)
        self.assertTrue(self.c.valuta("!!document.querySelector('.wo-wrap')"), "le opzioni si sono richiuse da sole")


class BorsaWidget(SuiteAWidget):
    """Fase 3 dei widget: «Titoli» e «Grafico titolo» con un finto Yahoo (niente internet). Misure senza traboccare,
    ora dell'aggiornamento e ritardo, tocco su un titolo = grafico con i periodi e il valore sotto il mouse, opzioni con la
    ricerca, avviso senza connessione, e un widget fuori schermo che non chiede niente finché non si vede."""

    @classmethod
    def setUpClass(cls):
        from test_borsa import Finto
        cls.f = Finto()
        cls.ambiente = {"LS_BORSA_YAHOO": cls.f.url, "LS_BORSA_TWELVE": cls.f.url}
        super().setUpClass()
        cls.s.put("/api/settings", {"borsa": {"yahoo": True}})     # Yahoo è spento di base: queste prove usano il finto Yahoo

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls.f.ferma()

    def test_1_griglia_e_misure(self):
        pass

    def test_2_scheda_widget_delle_impostazioni(self):
        pass

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        pass

    def metti(self, lista, k="mac"):
        self.s.put("/api/settings", {"widgets": {k: lista}})
        self.apri("Mac" if k == "mac" else "telefono", False)

    def test_4_titoli_e_grafico_nelle_misure(self):
        self.f.modo = "ok"
        self.metti([{"id": "t1", "tipo": "titoli", "misura": "l", "opzioni": {"simboli": ["ENI.MI", "AAPL", "FTSEMIB.MI"]}},
                    {"id": "g1", "tipo": "grafico", "misura": "l", "opzioni": {"simbolo": "ENI.MI", "periodo": "1M"}},
                    {"id": "t2", "tipo": "titoli", "misura": "m", "opzioni": {"simboli": ["ENI.MI", "AAPL", "FTSEMIB.MI", "EURUSD=X"]}},
                    {"id": "t3", "tipo": "titoli", "misura": "s", "opzioni": {"simboli": ["AAPL"]}},
                    {"id": "g2", "tipo": "grafico", "misura": "m", "opzioni": {"simbolo": "AAPL", "periodo": "1G"}}])
        self.c.aspetta("document.querySelectorAll('.wg[data-wid=t1] .bs-val').length === 3 && !!document.querySelector('.wg[data-wid=g1] [data-bchart]')", timeout=20)
        self.c.aspetta("!!document.querySelector('.wg[data-wid=g2] [data-bchart]') && !!document.querySelector('.wg[data-wid=t3] .bs-s')", timeout=20)
        testo = self.c.valuta("document.querySelector('.wg[data-wid=t1]').textContent")
        self.assertIn("Eni S.p.A.", testo)
        self.assertIn("Aggiornato alle", testo)
        self.assertIn("dati ritardati 15 min", testo)
        self.assertIn("25,29", testo)                     # prezzo con la virgola
        self.assertIn("+1,16%", testo)
        self.assertTrue(self.c.valuta("!!document.querySelector('.wg[data-wid=t1] .bs-row.bs-su')"), "variazione positiva non in verde")
        self.assertEqual(self.c.valuta("document.querySelectorAll('.wg[data-wid=t2] .bs-row').length"), 4)
        fuori = self.c.valuta("[...document.querySelectorAll('.wg')].filter(x => x.scrollHeight - x.clientHeight > 2).map(x => x.dataset.wid)")
        self.assertEqual(fuori, [])
        self.assertFalse(self.c.valuta("!!window.__xss_borsa"))
        # il valore sotto il mouse
        r = self.c.valuta("(() => { const c = document.querySelector('.wg[data-wid=g1] [data-bchart]').getBoundingClientRect(); return [c.left, c.top, c.width, c.height]; })()")
        self.c.chiama("Input.dispatchMouseEvent", type="mouseMoved", x=r[0] + r[2] * 0.5, y=r[1] + r[3] / 2)
        self.c.pompa(0.3)
        self.assertTrue(self.c.valuta("!document.querySelector('.wg[data-wid=g1] .bs-cross').hidden"))
        self.assertRegex(self.c.valuta("document.querySelector('.wg[data-wid=g1] .bs-cross b').textContent"), r"^\d+,\d{2} · ")
        # periodi
        self.c.valuta("document.querySelector('.wg[data-wid=g1] [data-bper=\"5A\"]').click()")
        self.c.aspetta("document.querySelector('.wg[data-wid=g1] .bs-per .on')?.textContent === '5A' && !!document.querySelector('.wg[data-wid=g1] [data-bchart=\"ENI.MI|5A\"]')")
        # un tocco su un titolo: il suo grafico in una finestra
        self.c.valuta("document.querySelector('.wg[data-wid=t1] [data-bsym=AAPL]').click()")
        self.c.aspetta("document.querySelector('.bs-modal [data-bchart=\"AAPL|1G\"]')", timeout=15)
        self.assertIn("Apple Inc.", self.c.valuta("document.querySelector('.bs-modal').textContent"))

    def test_5_opzioni_ricerca_e_aggiunta(self):
        self.f.modo = "ok"
        self.metti([{"id": "t1", "tipo": "titoli", "misura": "m", "opzioni": {"simboli": ["AAPL"]}}])
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=widget]")
        self.c.aspetta("document.querySelector('[data-wrow=t1] [data-wopz]')")
        self.c.valuta("document.querySelector('[data-wrow=t1] [data-wopz]').click()")
        self.c.aspetta("document.querySelector('[data-bq]')")
        self.scrivi("[data-bq]", "FTSE MIB")
        self.c.valuta("document.querySelector('[data-bqgo]').click()")
        self.c.aspetta("document.querySelectorAll('[data-bpick]').length === 3")
        self.assertFalse(self.c.valuta("!!document.querySelector('.bs-res img')"), "un nome con HTML è diventato HTML")
        self.c.valuta("document.querySelector('[data-bpick=\"FTSEMIB.MI\"]').click()")
        self.c.valuta("document.querySelector('[data-bsrow=\"FTSEMIB.MI\"] [data-bsup]').click()")     # in cima
        self.c.valuta("document.querySelector('[data-wo-ok]').click()")
        lay = self.aspetta_api("/api/bootstrap", lambda d: (d["settings"]["widgets"]["mac"] or [{}])[0].get("opzioni", {}).get("simboli") == ["FTSEMIB.MI", "AAPL"])
        self.c.aspetta("document.querySelectorAll('#view .wg[data-wid=t1] .bs-row').length === 2", timeout=15)

    def test_6_senza_connessione_e_solo_widget_visibili(self):
        self.f.modo = "ok"
        # sei widget grandi prima del grafico: il grafico è fuori schermo e non chiede niente
        sopra = [{"id": f"o{i}", "tipo": t, "misura": "l", "opzioni": {}} for i, t in enumerate(["attivita", "obiettivi", "stato", "programma", "meteo", "materie", "saluto", "settimana"] + ["meteo"] * 7)]
        prima = self.f.conta("LONTANO.MI")
        self.metti(sopra + [{"id": "lontano", "tipo": "grafico", "misura": "m", "opzioni": {"simbolo": "LONTANO.MI", "periodo": "1A"}}])
        self.c.pompa(2)
        self.assertEqual(self.f.conta("LONTANO.MI"), prima, "un widget fuori schermo ha chiesto i dati")
        self.c.valuta("document.querySelector('.wg[data-wid=lontano]').scrollIntoView()")
        self.c.aspetta("!!document.querySelector('.wg[data-wid=lontano] [data-bchart]')", timeout=15)
        self.assertGreater(self.f.conta("LONTANO.MI"), prima)
        # la fonte non risponde: «Aggiorna» lascia gli ultimi dati, con l'avviso e il motivo
        self.metti([{"id": "t1", "tipo": "titoli", "misura": "m", "opzioni": {"simboli": ["ENI.MI"]}}])
        self.c.aspetta("!!document.querySelector('.wg[data-wid=t1] .bs-val')", timeout=15)
        self.f.modo = "giu"
        self.c.valuta("document.querySelector('.wg[data-wid=t1] [data-bs-agg]').click()")
        self.c.aspetta("document.querySelector('.wg[data-wid=t1]').textContent.includes('Fonte non disponibile')", timeout=15)   # W7: il motivo vero (503), non «Senza connessione»
        self.assertIn("25,29", self.c.valuta("document.querySelector('.wg[data-wid=t1]').textContent"))
        self.f.modo = "ok"

    def test_7_simbolo_non_valido_non_fa_fallire_gli_altri(self):
        """W8: un simbolo scritto male nelle opzioni mostra il suo errore, gli altri titoli arrivano lo stesso."""
        self.f.modo = "ok"
        self.metti([{"id": "t1", "tipo": "titoli", "misura": "l", "opzioni": {"simboli": ["ENI.MI", "NON VALIDO!", "AAPL"]}}])
        self.c.aspetta("document.querySelectorAll('.wg[data-wid=t1] .bs-val').length === 2", timeout=20)
        riga = self.c.valuta("document.querySelector('.wg[data-wid=t1] [data-bsym=\"NON VALIDO!\"]').textContent")
        self.assertIn("Simbolo non valido", riga)
        self.assertNotIn("Carico", riga)

    def test_8_chiave_di_twelve_data_non_si_perde_in_silenzio(self):
        """W10: la chiave scritta e non salvata ferma «Fatto» con un avviso; «Togli» chiede conferma. (Nelle opzioni del
        widget: dietro, in Impostazioni → Widget → Borsa, c'è lo stesso campo.)"""
        self.f.modo = "ok"
        self.metti([{"id": "t1", "tipo": "titoli", "misura": "m", "opzioni": {"simboli": ["AAPL"]}}])
        try:
            self.clic("[data-act=settings]")
            self.c.aspetta("document.querySelector('.set-nav')")
            self.clic("[data-st=widget]")
            self.c.aspetta("document.querySelector('[data-wrow=t1] [data-wopz]')")
            self.c.valuta("document.querySelector('[data-wrow=t1] [data-wopz]').click()")
            self.c.aspetta("document.querySelector('.wo-wrap [data-bkey-in]')")
            self.scrivi(".wo-wrap [data-bkey-in]", "chiave-di-prova-12345")
            self.c.valuta("document.querySelector('[data-wo-ok]').click()")
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('non l\\'hai salvata'))", timeout=10)
            self.assertTrue(self.c.valuta("!!document.querySelector('.wo-wrap [data-bkey-in]')"), "la finestra si è chiusa e la chiave è andata persa")
            self.assertFalse(self.s.get("/api/bootstrap").json["settings"]["borsa"].get("ha_chiave_twelvedata"))
            # salvata davvero: «Fatto» chiude
            self.c.valuta("document.querySelector('.wo-wrap [data-bkey-save]').click()")
            self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["borsa"].get("ha_chiave_twelvedata"))
            self.c.aspetta("!!document.querySelector('.wo-wrap [data-bkey-del]')")
            # «Togli»: prima la conferma; «Annulla» lascia la chiave
            self.c.valuta("document.querySelector('.wo-wrap [data-bkey-del]').click()")
            self.c.aspetta("[...document.querySelectorAll('.modal-wrap')].some(m => m.textContent.includes('Togliere la chiave'))")
            self.c.valuta("[...document.querySelectorAll('.modal-wrap')].find(m => m.textContent.includes('Togliere la chiave')).querySelector('[data-close]').click()")
            self.c.pompa(0.4)
            self.assertTrue(self.s.get("/api/bootstrap").json["settings"]["borsa"].get("ha_chiave_twelvedata"), "la chiave è stata tolta senza conferma")
            self.c.valuta("document.querySelector('.wo-wrap [data-bkey-del]').click()")
            self.c.aspetta("[...document.querySelectorAll('.modal-wrap')].some(m => m.textContent.includes('Togliere la chiave'))")
            self.c.valuta("[...document.querySelectorAll('.modal-wrap')].find(m => m.textContent.includes('Togliere la chiave')).querySelector('[data-ok]').click()")
            self.aspetta_api("/api/bootstrap", lambda d: not d["settings"]["borsa"].get("ha_chiave_twelvedata"))
        finally:
            self.s.put("/api/settings", {"borsa": {"togli_chiave": True}})


    def test_9_senza_fonte_il_widget_spiega_come_attivarla(self):
        """Pubblicazione: Yahoo spento (di base) e nessuna chiave di Twelve Data. I widget di borsa non chiedono niente e
        spiegano come attivare la borsa; il pulsante apre Impostazioni → Widget → Borsa, dove c'è l'interruttore di Yahoo
        (spento, con l'avviso) che accendendolo fa arrivare i dati."""
        self.f.modo = "ok"
        self.s.put("/api/settings", {"borsa": {"yahoo": False, "togli_chiave": True}})
        try:
            prima = (self.f.conta("/chart/"), self.f.conta("/quote"))
            self.metti([{"id": "t1", "tipo": "titoli", "misura": "m", "opzioni": {"simboli": ["ENI.MI"]}},
                        {"id": "t2", "tipo": "titoli", "misura": "s", "opzioni": {}},
                        {"id": "g1", "tipo": "grafico", "misura": "m", "opzioni": {"simbolo": "AAPL"}}])
            self.c.aspetta("document.querySelectorAll('#view [data-bs-fonte]').length === 3", timeout=15)
            self.assertIn("Twelve Data", self.c.valuta("document.querySelector('.wg[data-wid=t1]').textContent"))
            fuori = self.c.valuta("[...document.querySelectorAll('.wg')].filter(x => x.scrollHeight - x.clientHeight > 2).map(x => x.dataset.wid)")
            self.assertEqual(fuori, [])
            self.c.pompa(1)
            self.assertEqual((self.f.conta("/chart/"), self.f.conta("/quote")), prima, "senza fonte il widget ha chiesto i dati")
            # il pulsante apre la sezione Borsa delle impostazioni: Yahoo spento, con l'avviso
            self.c.valuta("document.querySelector('.wg[data-wid=t1] [data-bs-fonte]').click()")
            self.c.aspetta("!!document.querySelector('[data-bfonte] [data-byahoo]')", timeout=10)
            self.assertFalse(self.c.valuta("document.querySelector('[data-bfonte] [data-byahoo]').checked"))
            testo = self.c.valuta("document.querySelector('[data-bfonte]').textContent")
            self.assertIn("Interfaccia non ufficiale di Yahoo: può smettere di funzionare e non è autorizzata dai termini di Yahoo. Usala solo per uso personale", testo)
            self.assertIn("nessuna fonte attiva", testo)
            # acceso: si salva subito, e la Suite dietro riceve i dati
            self.c.valuta("document.querySelector('[data-bfonte] [data-byahoo]').click()")
            self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["borsa"].get("yahoo") is True)
            self.c.aspetta("document.querySelector('[data-bfonte]').textContent.includes('Fonte dei dati · Yahoo Finance')")
            self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
            self.c.aspetta("!!document.querySelector('.wg[data-wid=t1] .bs-val') && !!document.querySelector('.wg[data-wid=g1] [data-bchart]')", timeout=20)
            self.assertFalse(self.c.valuta("!!document.querySelector('#view [data-bs-fonte]')"))
        finally:
            self.s.put("/api/settings", {"borsa": {"yahoo": True}})


class CreditoMeteo(SuiteAWidget):
    """Pubblicazione: i dati di Open-Meteo (CC BY 4.0) vanno citati. Il widget Meteo Grande ha la riga «Dati meteo:
    Open-Meteo.com» con il link (in una nuova scheda), Medio e Piccolo il suggerimento al passaggio del mouse, e le
    opzioni del widget il link e la licenza. Il meteo è finto (nella cache del server): internet è chiuso."""

    def test_1_griglia_e_misure(self):
        pass

    def test_2_scheda_widget_delle_impostazioni(self):
        pass

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        pass

    @staticmethod
    def meteo_finto():
        import datetime
        oggi = datetime.date.today()
        ore = [f"{oggi + datetime.timedelta(days=h // 24)}T{h % 24:02d}:00" for h in range(48)]
        giorni = [str(oggi + datetime.timedelta(days=i)) for i in range(6)]
        adesso = datetime.datetime.now().strftime("%Y-%m-%dT%H:00")
        return {"current": {"time": adesso, "temperature_2m": 12.3, "apparent_temperature": 11.0, "relative_humidity_2m": 60,
                            "weather_code": 0, "wind_speed_10m": 8, "is_day": 1, "precipitation": 0},
                "hourly": {"time": ore, "temperature_2m": [10 + h % 7 for h in range(48)], "weather_code": [1] * 48,
                           "precipitation_probability": [10] * 48, "is_day": [1] * 48},
                "daily": {"time": giorni, "weather_code": [0, 2, 3, 61, 0, 1], "temperature_2m_max": [15, 14, 13, 12, 16, 17],
                          "temperature_2m_min": [5, 6, 4, 3, 7, 8], "precipitation_probability_max": [10] * 6,
                          "sunrise": [g + "T07:30" for g in giorni], "sunset": [g + "T16:45" for g in giorni]}}

    def test_credito_open_meteo(self):
        citta = {"name": "Torino", "label": "Torino, Piemonte", "lat": 45.07, "lon": 7.69}
        prima = self.s.get("/api/bootstrap").json["settings"]["city"]
        self.s.put("/api/settings", {"city": citta})
        cache = {"t": time.time(), "lat": 45.07, "lon": 7.69, "label": citta["label"], "data": self.meteo_finto()}
        self.s.sql("INSERT OR REPLACE INTO settings (key, value) VALUES ('_weather_cache', ?)", (json.dumps(cache),))
        try:
            self.s.put("/api/settings", {"widgets": {"mac": [{"id": "wl", "tipo": "meteo", "misura": "l", "opzioni": {}},
                                                             {"id": "wm", "tipo": "meteo", "misura": "m", "opzioni": {}},
                                                             {"id": "ws", "tipo": "meteo", "misura": "s", "opzioni": {}}]}})
            self.apri("Mac", False)
            self.c.aspetta("!!document.querySelector('.wg[data-wid=wl] .wx-days') && !!document.querySelector('.wg[data-wid=ws] .wxs-t')", timeout=15)
            a = self.c.valuta("""(() => { const a = document.querySelector('.wg[data-wid=wl] a.wx-cred'), r = a.getBoundingClientRect(),
                w = a.closest('.wg').getBoundingClientRect();
                return { t: a.textContent, h: a.getAttribute('href'), tg: a.target, rel: a.rel, dentro: r.bottom <= w.bottom + 1 && r.right <= w.right + 1 && r.height > 0 }; })()""")
            self.assertEqual((a["t"], a["h"], a["tg"]), ("Dati meteo: Open-Meteo.com", "https://open-meteo.com", "_blank"))
            self.assertIn("noopener", a["rel"])
            self.assertTrue(a["dentro"], "la riga del credito esce dal widget")
            for wid in ("wm", "ws"):
                self.assertTrue(self.c.valuta(f"!!document.querySelector('.wg[data-wid={wid}] [title=\"Dati meteo: Open-Meteo.com\"]')"), wid)
            fuori = self.c.valuta("[...document.querySelectorAll('.wg')].map(x => [x.dataset.wid, x.scrollHeight - x.clientHeight]).filter(x => x[1] > 2)")
            # i cinque giorni del Grande si vedono interi (il credito non toglie loro spazio)
            self.assertTrue(self.c.valuta("""(() => { const d = document.querySelector('.wg[data-wid=wl] .wx-days'), b = d.getBoundingClientRect();
                return [...d.children].every(r => r.getBoundingClientRect().bottom <= b.bottom + 1); })()"""), "un giorno del Meteo Grande è tagliato")
            self.assertEqual(fuori, [])
            # anche sul telefono il Grande non trabocca
            self.s.put("/api/settings", {"widgets": {"telefono": [{"id": "pl", "tipo": "meteo", "misura": "l", "opzioni": {}}]}})
            self.apri("telefono", False)
            self.c.aspetta("!!document.querySelector('.wg[data-wid=pl] a.wx-cred')", timeout=15)
            self.assertLessEqual(self.c.valuta("(x => x.scrollHeight - x.clientHeight)(document.querySelector('.wg[data-wid=pl]'))"), 2)
            # le opzioni del widget: il link e la licenza
            self.apri("Mac", False)
            self.clic("[data-act=settings]")
            self.c.aspetta("document.querySelector('.set-nav')")
            self.clic("[data-st=widget]")
            self.c.aspetta("document.querySelector('[data-wrow=ws] [data-wopz]')")
            self.c.valuta("document.querySelector('[data-wrow=ws] [data-wopz]').click()")
            self.c.aspetta("!!document.querySelector('.wo-wrap a[href=\"https://open-meteo.com\"]')")
            self.assertIn("CC BY 4.0", self.c.valuta("document.querySelector('.wo-wrap').textContent"))
        finally:
            self.s.sql("DELETE FROM settings WHERE key='_weather_cache'")
            self.s.put("/api/settings", {"city": prima})
            self.s.put("/api/settings", {"widgets": {"telefono": None}})


class ServerSpentoNellaSuite(SuiteAWidget):
    """I7: con il server spento (o la rete caduta) i salvataggi della Suite dicono che non sono andati a buon fine, con un
    testo in italiano, e la pagina torna com'era (prima: nessun messaggio, errori solo nella console, il testo si perdeva)."""

    def test_1_griglia_e_misure(self):
        pass

    def test_2_scheda_widget_delle_impostazioni(self):
        pass

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        pass

    def toast(self, pezzo):
        return self.c.valuta(f"[...document.querySelectorAll('.toast')].some(t => t.textContent.includes({json.dumps(pezzo)}))")

    def test_salvataggi_che_non_riescono_lo_dicono(self):
        t = self.s.post("/api/tasks", {"title": "Compito di prova", "done": False}).json
        self.apri("Mac", False)
        self.c.aspetta("document.querySelector('[data-mood]') && document.querySelector('#taskf') && document.querySelector('#focus') && document.querySelector('.tk [data-toggle]')", timeout=15)
        self.c.valuta("window.__fetch0 = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch'))")
        try:
            # umore: sul pulsante cambia subito, poi (salvataggio fallito) torna quello di prima
            prima = self.c.valuta("document.querySelector('[data-mood].on')?.dataset.mood || ''")
            v = "2" if prima != "2" else "3"
            self.c.valuta(f"document.querySelector('[data-mood=\"{v}\"]').click()")
            self.assertEqual(self.c.valuta("document.querySelector('[data-mood].on')?.dataset.mood || ''"), v)
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Non salvato'))", timeout=6)
            self.assertEqual(self.c.valuta("document.querySelector('[data-mood].on')?.dataset.mood || ''"), prima, "l'umore non è tornato quello di prima")
            # focus: il messaggio c'è e il testo resta nel campo
            self.c.valuta("document.querySelectorAll('.toast').forEach(x => x.remove())")
            self.scrivi("#focus", "Studiare Fubini")
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Non salvato'))", timeout=6)
            self.assertEqual(self.c.valuta("document.querySelector('#focus').value"), "Studiare Fubini")
            # nuova attività: il testo resta, il messaggio dice perché
            self.scrivi("#taskf input[name=title]", "Compito nuovo")
            self.c.valuta("document.querySelector('#taskf').requestSubmit()")
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Attività non aggiunta'))", timeout=6)
            self.assertEqual(self.c.valuta("document.querySelector('#taskf input[name=title]').value"), "Compito nuovo")
            # spunta e elimina: tornano com'erano, con il motivo
            self.c.valuta("document.querySelector('.tk [data-toggle]').click()")
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Non salvato'))", timeout=6)
            self.c.pompa(0.5)
            self.assertFalse(self.c.valuta("!!document.querySelector('.tk.leaving')"), "la riga è rimasta sfumata come se fosse completata")
            self.c.valuta("document.querySelectorAll('.toast').forEach(x => x.remove())")
            self.c.valuta("document.querySelector('.tk [data-deltask]').click()")
            self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Non eliminata'))", timeout=6)
            testo = self.c.valuta("[...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')")
            self.assertNotIn("Failed to fetch", testo)
            self.assertIn("Non riesco a collegarmi", testo)
        finally:
            self.c.valuta("window.fetch = window.__fetch0")
        self.assertEqual(self.s.get(f"/api/tasks/{t['id']}").stato in (200, 404, 405), True)
        self.assertTrue(any(x["id"] == t["id"] and not x["done"] for x in self.s.get("/api/tasks").json), "l'attività è cambiata anche se il salvataggio non è riuscito")


class ObiettiviPiccoloEMedio(SuiteAWidget):
    """Obiettivi in misura Piccola e Media: con obiettivi in corso c'è il «+» nell'intestazione per aggiungerne un altro
    (prima c'era solo a lista vuota, quindi dal primo obiettivo in poi non si poteva più aggiungere dal widget); apre il
    modulo e il nuovo obiettivo si salva."""

    def test_1_griglia_e_misure(self):
        pass

    def test_2_scheda_widget_delle_impostazioni(self):
        pass

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        pass

    def test_4_piu_per_un_nuovo_obiettivo(self):
        for misura, schermo in (("s", "Mac"), ("m", "Mac"), ("s", "telefono"), ("m", "telefono")):
            with self.subTest(f"{misura} {schermo}"):
                k = "mac" if schermo == "Mac" else "telefono"
                self.s.put("/api/settings", {"widgets": {k: [{"id": "o1", "tipo": "obiettivi", "misura": misura, "opzioni": {}}]}})
                self.apri(schermo, False)
                self.assertTrue(self.c.valuta("!!document.querySelector('.wg[data-wid=o1] .wg-goal')"), "nessun obiettivo in corso nei dati di prova")
                piu = self.c.valuta("""(() => { const b = document.querySelector('.wg[data-wid=o1] .wg-mh [data-newgoal]'); if (!b) return null;
                    const r = b.getBoundingClientRect(), w = b.closest('.wg').getBoundingClientRect();
                    return { dentro: r.left >= w.left && r.right <= w.right && r.top >= w.top && r.bottom <= w.bottom, w: r.width }; })()""")
                self.assertIsNotNone(piu, "manca il «+» per un nuovo obiettivo")
                self.assertTrue(piu["dentro"] and piu["w"] > 0, "il «+» non si vede tutto")
                self.clic(".wg[data-wid=o1] .wg-mh [data-newgoal]")
                self.c.aspetta("document.querySelector('#gf')")
                titolo = f"Nuovo dal widget {misura} {schermo}"
                self.scrivi("#gf [name=title]", titolo)
                self.clic(".modal-wrap [data-save]")
                self.aspetta_api("/api/goals", lambda d: any(g["title"] == titolo for g in d))


class UtilizzoWidget(SuiteAWidget):
    """Il widget «Utilizzo»: si conta solo mentre usi l'app (ferma da più di 5 minuti o bloccata no), il widget mostra
    subito i minuti di oggi, il giorno più usato ha l'accento pieno del tema e il tocco su una casella dice giorno e tempo."""

    def test_1_griglia_e_misure(self):
        pass

    def test_2_scheda_widget_delle_impostazioni(self):
        pass

    def test_3_tipo_sconosciuto_saltato_e_conservato(self):
        pass

    def test_4_conta_solo_mentre_usi_l_app(self):
        ieri = time.strftime("%Y-%m-%d", time.localtime(time.time() - 86400))
        self.s.sql("DELETE FROM uso_giorni")
        self.s.sql("INSERT INTO uso_giorni (giorno, minuti) VALUES (?, 200)", (ieri,))
        self.s.put("/api/settings", {"widgets": {"mac": [{"id": "u1", "tipo": "utilizzo", "misura": "m", "opzioni": {}}]}})
        self.apri("Mac", False)
        segna = "import('/js/uso.js').then(m => m.segna(%s))"
        # ferma da più di 5 minuti: non si conta niente
        self.assertFalse(self.c.valuta(segna % "Date.now() + 6 * 60000"))
        self.c.aspetta("document.querySelector('.wg[data-wid=u1] .uso-piede b')", timeout=15)
        oggi = lambda: self.s.sql("SELECT minuti FROM uso_giorni WHERE giorno = ?", (OGGI,))
        self.assertIn(oggi(), ([], [(0,)]))
        # ieri (il giorno più usato) ha l'accento pieno del tema
        st = self.c.valuta("""(() => { const w = document.querySelector('.wg[data-wid=u1]'), c = w.querySelectorAll('.uso-c[data-l="4"]');
            const p = document.createElement('i'); p.style.background = 'var(--accent)'; w.append(p);
            const acc = getComputedStyle(p).backgroundColor; p.remove();
            return { n: c.length, bg: c[0] && getComputedStyle(c[0]).backgroundColor, acc }; })()""")
        self.assertEqual(st["n"], 1)
        self.assertEqual(st["bg"], st["acc"])
        # bloccata: niente
        self.c.valuta("document.getElementById('lock').hidden = false")
        self.c.valuta("document.dispatchEvent(new PointerEvent('pointerdown'))")
        self.assertFalse(self.c.valuta(segna % ""))
        self.c.valuta("document.getElementById('lock').hidden = true")
        self.assertIn(oggi(), ([], [(0,)]))
        # un tocco: si conta, e il widget lo mostra subito
        self.c.valuta("document.dispatchEvent(new PointerEvent('pointerdown'))")
        self.assertTrue(self.c.valuta(segna % ""))
        self.assertIn(oggi(), ([(1,)], [(2,)]))      # 2 solo se nel frattempo è scattato anche il segnale ogni 30 s
        self.c.aspetta("/Oggi [12] min/.test(document.querySelector('.wg[data-wid=u1] .wg-mh-r').textContent)", timeout=5)
        # il tocco su una casella: giorno e tempo
        self.c.valuta("document.querySelector('.wg[data-wid=u1] .uso-c.oggi').click()")
        self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => / · [12] min$/.test(t.textContent))", timeout=5)


# ------------------------------------------------------------------------------------------------ controllo 2
class SchedeEFinestre(ConChrome):
    """Controllo 2: elenco delle schede, aperture doppie (ripasso, palazzo, scheda nuova), Invio doppio nelle attività,
    galleria dei widget, frecce delle stanze sul telefono."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        s = cls.s
        s.put("/api/settings", {"name": "Prova"})
        cls.a = s.post("/api/courses", {"name": "Analisi", "color": "#7b61ff"}).json
        cls.b = s.post("/api/courses", {"name": "Fisica", "color": "#2a7de1"}).json
        cls.c1 = s.post("/api/memoria/cards", {"course_id": cls.a["id"], "title": "Teorema di Fubini", "tags": "integrali"}).json
        s.post("/api/memoria/cards", {"course_id": cls.a["id"], "title": "Coordinate polari"})
        cls.p = s.post("/api/memoria/palazzi", {"title": "Casa", "course_id": cls.a["id"]}).json
        s.post(f"/api/memoria/palazzi/{cls.p['id']}/stanze", {"bg": "stanza:cucina"})

    def setUp(self):
        self.apri("Mac", False)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap, .wsheet-wrap').forEach(m => m.remove())")

    def conta(self, sel):
        return self.c.valuta(f"document.querySelectorAll({json.dumps(sel)}).length")

    def test_elenco_delle_schede_non_raddoppia_gli_ascolti(self):
        """M2 (corretto): l'elenco delle schede aggiungeva i suoi ascolti a ogni ridisegno dei filtri (e si ridisegna da solo quando
        arrivano i tag): Invio su una riga apre due finestre, e ogni cambio di esame raddoppia le richieste."""
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta("document.querySelector('.sk-row') && document.querySelector('[data-skf=tag]')", timeout=10)
        self.c.valuta("(() => { const r = document.querySelector('.sk-row'); r.focus(); r.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true})); })()")
        self.c.pompa(1.2)
        self.assertEqual(self.conta(".modal-wrap"), 1, "Invio su una riga ha aperto più finestre")
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        for cid in (self.a["id"], "", self.a["id"]):
            self.c.valuta(f"(() => {{ const s = document.querySelector('[data-skf=course_id]'); s.value = {json.dumps(cid)}; s.dispatchEvent(new Event('change', {{bubbles: true}})); }})()")
            self.c.pompa(0.6)
        prima = len(self.c.richieste)
        self.c.valuta("(() => { const s = document.querySelector('[data-skf=stato]'); s.value = 'nuove'; s.dispatchEvent(new Event('change', {bubbles: true})); })()")
        self.c.pompa(1.0)
        n = sum(1 for _, u in self.c.richieste[prima:] if "/api/memoria/cards?" in u)
        self.assertLessEqual(n, 1, f"un cambio di filtro ha fatto {n} richieste dell'elenco")

    def test_server_spento_messaggi_in_italiano(self):
        """I12: senza server l'elenco delle schede diceva «Failed to fetch» (in inglese) e le statistiche restavano vuote
        senza un perché."""
        self.vai_a("#/memoria", attesa=1.5)
        r = self.c.valuta("""(async () => {
            const m = await import('/js/memoria.js'), vero = window.fetch;
            window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
            const a = document.createElement('div'), b = document.createElement('div'); document.body.append(a, b);
            try { m.mountCardList(a, { courseId: 'esame-mai-visto' }); m.mountCardStats(b, 'esame-mai-visto'); await new Promise(r => setTimeout(r, 700)); }
            finally { window.fetch = vero; }
            const out = { lista: a.textContent, stat: b.textContent }; a.remove(); b.remove(); return out;
        })()""")
        for k in ("lista", "stat"):
            self.assertIn("Non riesco a collegarmi", r[k], k)
            self.assertNotIn("Failed to fetch", r[k], k)
        self.assertIn("Statistiche non disponibili", r["stat"])

    def test_doppio_clic_su_suggerisci_e_salva_come_scheda(self):
        """I15: «Suggerisci collegamenti» e «Salva come scheda» (dal tutor) col doppio clic facevano due chiamate all'AI."""
        self.s.risposta_ai('!!LENTO```json\n{"collegamenti": [{"n": 1, "motivo": "prerequisito"}]}\n```')
        self.vai_a("#/memoria", attesa=1.5)
        prima = len(self.s.chiamate_ai())
        self.c.valuta(f"""(async () => {{ const m = await import('/js/memoria.js');
            const box = document.createElement('div'); box.id = 'prova-sugg'; document.body.append(box);
            const card = {{ course_id: {json.dumps(self.a['id'])}, title: 'Nuova idea' }};
            m.suggestLinks(box, card); m.suggestLinks(box, card); }})()""")
        self.c.aspetta("document.querySelector('#prova-sugg .sk-sg-box')", timeout=25)
        self.assertEqual(len(self.s.chiamate_ai()) - prima, 1, "il doppio clic su «Suggerisci» ha fatto due chiamate all'AI")
        self.c.valuta("document.querySelector('#prova-sugg').remove()")
        # «Salva come scheda» dal tutor: una sola richiesta di proposta
        self.s.risposta_ai("non è JSON")
        n0 = sum(1 for m, u in self.c.richieste if m == "POST" and u.endswith("/api/ai/generate"))
        self.c.valuta(f"""(async () => {{ const m = await import('/js/memoria.js');
            await Promise.all([m.proposeCard({json.dumps(self.a['id'])}, {{ text: 'Il teorema di Fubini scambia integrali' }}),
                               m.proposeCard({json.dumps(self.a['id'])}, {{ text: 'Il teorema di Fubini scambia integrali' }})]); }})()""")
        self.c.pompa(0.5)
        n1 = sum(1 for m, u in self.c.richieste if m == "POST" and u.endswith("/api/ai/generate"))
        self.assertEqual(n1 - n0, 1, "il doppio clic su «Salva come scheda» ha fatto due richieste")

    def test_ripasso_e_palazzo_aperti_due_volte(self):
        """I1 (corretto): il controllo «è già aperto» era fatto prima di aspettare il server: due clic veloci su «Ripassa» o
        su un palazzo aprono due schermate una sopra l'altra (si possono valutare due volte le stesse schede)."""
        self.c.valuta("(async () => { const m = await import('/js/memoria.js'); m.startReview(); m.startReview(); })()")
        self.c.aspetta("document.querySelector('.rv-wrap')", timeout=10)
        self.c.pompa(1.0)
        n_rip = self.conta(".rv-wrap")
        self.c.valuta("document.querySelectorAll('.rv-wrap [data-rv-x]').forEach(b => b.click())")
        self.c.valuta(f"(async () => {{ const p = await import('/js/palazzi.js'); p.openPalace({json.dumps(self.p['id'])}); p.openPalace({json.dumps(self.p['id'])}); }})()")
        self.c.aspetta("document.querySelector('.pz-wrap')", timeout=10)
        self.c.pompa(1.0)
        n_pal = self.conta(".pz-wrap")
        self.c.valuta("document.querySelectorAll('.pz-wrap [data-pz-x]').forEach(b => b.click())")
        self.assertEqual((n_rip, n_pal), (1, 1), "schermate del ripasso e del palazzo aperte")

    def test_scadenza_in_giorni_di_studio(self):
        """M14: «oggi» e «domani» nella scheda si contavano dalla data del Mac, ma le scadenze sono giorni di studio (il
        giorno cambia alle 4): tra mezzanotte e le 4 erano sfasate di un giorno. Ora conta il giorno che dice il server."""
        import datetime
        x = self.s.post("/api/memoria/cards", {"course_id": self.a["id"], "title": "Scade presto"}).json
        self.s.post(f"/api/memoria/cards/{x['id']}/review", {"rating": 3})
        due = self.s.get(f"/api/memoria/cards/{x['id']}").json["due"]
        prima = (datetime.date.fromisoformat(due) - datetime.timedelta(days=1)).isoformat()
        self.vai_a("#/memoria", attesa=1.5)
        for giorno, atteso in ((prima, "domani"), (due, "oggi")):
            self.c.valuta(f"""(async () => {{ const {{ S }} = await import('/js/store.js'); S.memoria.giorno = {json.dumps(giorno)};
                const m = await import('/js/memoria.js'); m.openCard({json.dumps(x['id'])}); }})()""")
            self.c.aspetta("document.querySelector('.modal-wrap .sk-stato')", timeout=10)
            testo = self.c.valuta("document.querySelector('.modal-wrap .sk-stato').textContent")
            self.assertIn(f"· {atteso}", testo, f"giorno di studio {giorno}, scadenza {due}")
            self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
            self.c.pompa(0.4)

    def test_richiamo_non_valuta_le_schede_sospese(self):
        """M13: il Richiamo di un palazzo con sole schede sospese non le fa valutare: lo dice."""
        x = self.s.post("/api/memoria/cards", {"course_id": self.a["id"], "title": "Messa da parte"}).json
        self.s.put(f"/api/memoria/cards/{x['id']}", {"suspended": True})
        p = self.s.post("/api/memoria/palazzi", {"title": "Solo sospese", "course_id": self.a["id"]}).json
        l = self.s.post(f"/api/memoria/stanze/{p['rooms'][0]['id']}/postazioni", {"x": 0.5, "y": 0.5, "name": "Qui"}).json
        self.s.put(f"/api/memoria/postazioni/{l['id']}", {"card_id": x["id"]})
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta(f"document.querySelector('[data-pal-recall=\"{p['id']}\"]')", timeout=10)
        self.clic(f"[data-pal-recall=\"{p['id']}\"]")
        self.c.aspetta("[...document.querySelectorAll('.toast')].some(t => t.textContent.includes('sospese'))", timeout=10)
        self.assertEqual(self.conta(".pz-go"), 0, "il Richiamo si è aperto")

    def tab(self, n=1, maiusc=False):
        for _ in range(n):
            for t in ("rawKeyDown", "keyUp"):
                self.c.chiama("Input.dispatchKeyEvent", type=t, key="Tab", code="Tab", windowsVirtualKeyCode=9, modifiers=8 if maiusc else 0)
            self.c.pompa(0.03)

    DENTRO = "(sel => { const w = document.querySelector(sel), a = document.activeElement; return !!w && !!a && (w.contains(a) || a === w || a === document.body); })"

    def test_schermate_a_tutto_schermo_isolano_il_resto(self):
        """I13: nelle schermate a tutto schermo (ripasso, palazzo, passeggiata, galleria dei widget) il focus non entrava e Tab
        finiva sotto, nella pagina: ora il resto è inerte, il focus entra nella schermata e alla chiusura torna dov'era."""
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta("document.querySelector('[data-rv-all], [data-rv-start]') || document.querySelector('#view button')", timeout=10)
        # la pagina sotto ha di sicuro qualcosa da raggiungere con Tab
        self.assertGreater(self.c.valuta("document.querySelectorAll('#app a[href], #app button').length"), 5)
        casi = [("ripasso", "(async () => { const m = await import('/js/memoria.js'); m.startReview(); })()", ".rv-wrap", "[data-rv-x]"),
                ("palazzo", f"(async () => {{ const p = await import('/js/palazzi.js'); p.openPalace({json.dumps(self.p['id'])}); }})()", ".pz-wrap", "[data-pz-x]")]
        for nome, apri, sel, chiudi in casi:
            self.c.valuta("document.getElementById('pg-title')?.focus(); document.querySelector('#tabs a')?.focus()")
            prima = self.c.valuta("(document.activeElement?.className || document.activeElement?.tagName)")
            self.c.valuta(apri)
            self.c.aspetta(f"document.querySelector('{sel}')", timeout=10)
            self.c.pompa(0.5)
            self.assertTrue(self.c.valuta("document.getElementById('app').inert"), f"{nome}: la pagina sotto non è inerte")
            self.assertTrue(self.c.valuta(self.DENTRO + f"('{sel}')"), f"{nome}: il focus non è entrato")
            for i in range(14):
                self.tab(1, maiusc=i % 5 == 4)
                self.assertTrue(self.c.valuta(self.DENTRO + f"('{sel}')"),
                                f"{nome}: dopo {i + 1} Tab il focus è finito sotto: {self.c.valuta('document.activeElement?.outerHTML?.slice(0, 120)')}")
            # una finestra che si apre da lì (conferma, scheda) resta raggiungibile: non è inerte
            self.c.valuta("(async () => { const u = await import('/js/util.js'); window.__m = u.modal({ title: 'Sopra', body: '<input class=in id=sopra>' }); })()")
            self.c.aspetta("document.getElementById('sopra') === document.activeElement", timeout=5)
            self.c.valuta("window.__m.close()")
            self.c.valuta(f"document.querySelector('{sel} {chiudi}').click()")
            self.c.aspetta(f"!document.querySelector('{sel}')", timeout=5)
            self.assertFalse(self.c.valuta("document.getElementById('app').inert"), f"{nome}: la pagina è rimasta inerte")
            self.assertFalse(self.c.valuta("[...document.body.children].some(e => e.inert)"), f"{nome}: qualcosa è rimasto inerte")
            self.assertEqual(self.c.valuta("(document.activeElement?.className || document.activeElement?.tagName)"), prima, f"{nome}: il focus non è tornato dov'era")
            self.assertEqual(self.errori(), [])

    def test_galleria_dei_widget_isola_il_resto(self):
        """I13: anche la galleria dei widget (sul Mac una finestra al centro)."""
        self.s.put("/api/settings", {"widgets": {"mac": None, "telefono": None}})
        self.vai_a("#/suite", attesa=1.5)
        self.c.aspetta("document.querySelector('.wg-grid')", timeout=10)
        self.c.valuta("(async () => { const m = await import('/js/widgets-modifica.js'); m.entra(); m.apriFoglio(); })()")
        self.c.aspetta("document.querySelector('.wsheet-wrap')", timeout=10)
        self.assertTrue(self.c.valuta("document.getElementById('app').inert"))
        for _ in range(10):
            self.tab()
            self.assertTrue(self.c.valuta(self.DENTRO + "('.wsheet-wrap')"), "il focus è finito sotto la galleria")
        self.c.valuta("(async () => { const m = await import('/js/widgets-modifica.js'); m.chiudiFoglio(); })()")
        self.c.aspetta("!document.querySelector('.wsheet-wrap')", timeout=5)
        self.assertFalse(self.c.valuta("document.getElementById('app').inert"))
        self.c.valuta("(async () => { const m = await import('/js/widgets-modifica.js'); m.esci(); })()")      # le altre prove partono dalla Suite normale

    def test_scheda_nuova_salvata_due_volte_con_cmd_invio(self):
        """I2 (corretto): ⌘/Ctrl+Invio nell'editor di una scheda salvava anche se il salvataggio di prima è ancora in corso: due
        pressioni veloci creano due schede uguali."""
        self.c.valuta("(async () => { const m = await import('/js/memoria.js'); m.cardEditor({ course_id: %s }); })()" % json.dumps(self.a["id"]))
        self.c.aspetta("document.querySelector('.sk-ed [name=title]')", timeout=10)
        self.scrivi(".sk-ed [name=title]", "Salvata due volte?")
        self.c.valuta("""(() => { const f = document.querySelector('.sk-ed [name=title]');
            for (let i = 0; i < 2; i++) f.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', metaKey: true, bubbles: true})); })()""")
        self.c.pompa(1.5)
        n = self.s.get(f"/api/memoria/cards?course_id={self.a['id']}&q=Salvata").json["total"]
        self.assertEqual(n, 1, f"{n} schede create")

    def test_attivita_invio_due_volte(self):
        """I3 (corretto): dopo Invio la nuova attività era salvata ma il campo restava pieno (il ridisegno aspetta che tu esca dal
        campo): un secondo Invio crea un doppione."""
        self.c.aspetta("document.querySelector('#taskf [name=title]')", timeout=10)
        self.scrivi("#taskf [name=title]", "Una volta sola")
        self.c.valuta("document.querySelector('#taskf').requestSubmit()")
        self.c.pompa(1.2)
        rimasto = self.c.valuta("document.querySelector('#taskf [name=title]')?.value")
        self.c.valuta("document.querySelector('#taskf').requestSubmit()")
        self.c.pompa(1.2)
        n = [t["title"] for t in self.s.get("/api/tasks").json].count("Una volta sola")
        self.assertEqual((n, rimasto), (1, ""), "attività create e testo rimasto nel campo dopo Invio")

    def test_galleria_doppio_clic_su_aggiungi(self):
        """I4 (corretto): nel foglio «Aggiungi widget» un doppio clic aggiungeva due widget, anche quelli che possono esserci una
        volta sola (due «Attività» con gli stessi id nella pagina)."""
        prima = len(self.s.get("/api/bootstrap").json["settings"]["widgets"]["mac"] or [])
        self.clic("[data-wg-edit]")
        self.c.aspetta("document.querySelector('[data-wg-add]')")
        self.c.valuta("document.querySelector('[data-wg-add]').click()")
        self.c.aspetta("document.querySelector('[data-ws-tipo=meteo]')")
        self.c.valuta("document.querySelector('[data-ws-tipo=meteo]').click()")
        self.c.aspetta("document.querySelector('[data-ws-add]')")
        self.c.valuta("(() => { const b = document.querySelector('[data-ws-add]'); b.click(); b.click(); })()")
        self.c.pompa(1.5)
        dopo = len(self.s.get("/api/bootstrap").json["settings"]["widgets"]["mac"] or [])
        self.c.valuta("document.querySelector('[data-wg-done]')?.click()")
        self.assertEqual(dopo, (prima or 8) + 1, "widget aggiunti con un doppio clic")

    def test_layout_non_salvato_torna_com_era(self):
        """W6: se il server non salva il layout (spento, errore) la pagina torna al layout di prima e lo dice; prima restava
        quello nuovo, che spariva alla ricarica, e il messaggio diceva che era andato tutto bene."""
        risultato = self.c.valuta("""(async () => {
            const W = await import('/js/widgets.js'), prima = W.layout('mac').map(w => w.id);
            const vero = window.fetch;
            window.fetch = (u, o) => (String(u).includes('/api/settings') && o && o.method === 'PUT')
                ? Promise.resolve(new Response(JSON.stringify({ error: 'server giù (finto)' }), { status: 500, headers: { 'Content-Type': 'application/json' } }))
                : vero(u, o);
            const ok = await W.salvaLayout('mac', W.layout('mac').slice(1));
            window.fetch = vero;
            return { ok, uguale: JSON.stringify(W.layout('mac').map(w => w.id)) === JSON.stringify(prima),
                     avviso: [...document.querySelectorAll('.toast')].some(t => t.textContent.includes('Layout non salvato')) };
        })()""")
        self.assertEqual(risultato, {"ok": False, "uguale": True, "avviso": True})

    def test_telefono_si_possono_riordinare_le_stanze(self):
        """I5 (corretto): sul telefono le frecce per riordinare le stanze erano nascoste e non c'è un altro modo per spostarle."""
        self.apri("telefono", False)
        self.c.valuta(f"(async () => {{ const p = await import('/js/palazzi.js'); p.openPalace({json.dumps(self.p['id'])}); }})()")
        self.c.aspetta("document.querySelectorAll('[data-pz-rmove]').length >= 2", timeout=10)
        self.c.pompa(0.5)
        visibili = self.c.valuta("[...document.querySelectorAll('[data-pz-rmove]')].filter(b => b.offsetParent !== null).length")
        self.c.valuta("document.querySelectorAll('.pz-wrap [data-pz-x]').forEach(b => b.click())")
        self.assertGreater(visibili, 0, "nessuna freccia visibile per spostare le stanze")


class RipassoConIlPin(ConChrome):
    """Controllo 2: il PIN compare durante un ripasso (blocco automatico o «Blocca»): le cifre scritte con la tastiera
    devono arrivare al PIN, non al ripasso nascosto sotto."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.pin = "".join(random.choice("0123456789") for _ in range(8))
        cls.s.put("/api/settings", {"name": "Prova"})
        c = cls.s.post("/api/courses", {"name": "Analisi"}).json
        for i in range(3):
            cls.s.post("/api/memoria/cards", {"course_id": c["id"], "kind": "domanda", "front": f"Domanda {i}?", "back": "Risposta"})
        cls.s.post("/api/auth/pin", {"new": cls.pin})

    def test_cifre_dalla_tastiera_al_pin(self):
        """M1 (corretto): ripasso, palazzo e passeggiata prendevano tutti i tasti (anche quando la schermata del PIN li copre):
        il PIN non si può scrivere con la tastiera, Esc chiude il ripasso nascosto e 1-4 lo valutano. Per lo stesso
        motivo i tasti del ripasso non contano come attività per il blocco automatico."""
        self.c.schermo(*SCHERMI["Mac"])
        self.c.vai(BASE + "#/suite", pronto="!document.getElementById('lock').hidden && document.querySelector('#lk-pad [data-k]')", timeout=30)
        for cifra in self.pin:
            self.c.valuta(f"document.querySelector('#lk-pad [data-k=\"{cifra}\"]').click()")
        self.c.aspetta("document.getElementById('lock').hidden && " + PRONTA, timeout=20)
        self.c.pompa(0.8)
        self.c.valuta("(async () => { const m = await import('/js/memoria.js'); m.startReview(); })()")
        self.c.aspetta("document.querySelector('.rv-wrap [data-rv-show]')", timeout=10)
        self.c.valuta("document.querySelector('#btn-lock, [data-act=lock]').click()")
        self.c.aspetta("!document.getElementById('lock').hidden", timeout=10)
        self.c.pompa(0.5)
        for cifra in self.pin:
            self.c.valuta(f"document.body.dispatchEvent(new KeyboardEvent('keydown', {{key: '{cifra}', bubbles: true}}))")
            self.c.pompa(0.05)
        fine = time.time() + 8
        while time.time() < fine and not self.c.valuta("document.getElementById('lock').hidden"):
            self.c.pompa(0.2)
        self.assertTrue(self.c.valuta("document.getElementById('lock').hidden"), "il PIN scritto con la tastiera non è arrivato")


class BloccoAlRitorno(ConChrome):
    """S8: con il PIN e il blocco automatico, la pagina nascosta copre il contenuto; al ritorno lo scopre solo se il
    server conferma la sessione, altrimenti mostra il PIN senza far vedere i dati."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.pin = "".join(random.choice("0123456789") for _ in range(8))
        cls.s.put("/api/settings", {"name": "Prova", "security": {"autolock_min": 15}})
        cls.s.post("/api/goals", {"title": "Obiettivo segreto"})
        cls.s.post("/api/auth/pin", {"new": cls.pin})

    def entra(self):
        self.c.schermo(*SCHERMI["Mac"])
        self.c.vai("about:blank")
        self.c.vai(BASE + "#/suite", pronto=f"(!document.getElementById('lock').hidden && document.querySelector('#lk-pad [data-k]')) || ({PRONTA})", timeout=30)
        if not self.c.valuta("document.getElementById('lock').hidden"):
            for cifra in self.pin:
                self.c.valuta(f"document.querySelector('#lk-pad [data-k=\"{cifra}\"]').click()")
        self.c.aspetta("document.getElementById('lock').hidden && " + PRONTA, timeout=20)
        self.c.pompa(0.8)

    def visibilita(self, stato):
        self.c.valuta(f"""(() => {{ Object.defineProperty(document, 'visibilityState', {{ value: '{stato}', configurable: true }});
            document.dispatchEvent(new Event('visibilitychange')); }})()""")

    def test_1_coperta_e_scoperta_con_la_sessione_valida(self):
        self.entra()
        self.visibilita("hidden")
        self.assertTrue(self.c.valuta("document.body.classList.contains('ls-velo')"), "nascosta: il contenuto è coperto")
        self.visibilita("visible")
        self.c.aspetta("!document.body.classList.contains('ls-velo')", timeout=10)
        self.assertTrue(self.c.valuta("document.getElementById('lock').hidden"), "sessione valida: niente PIN")
        self.assertEqual(self.errori(), [])

    def test_2_sessione_scaduta_sul_server_mostra_il_pin(self):
        self.entra()
        self.visibilita("hidden")
        self.s.sql("UPDATE sessions SET last_seen = last_seen - 16*60")
        self.visibilita("visible")
        self.c.aspetta("!document.getElementById('lock').hidden", timeout=10)
        self.c.aspetta("!document.body.classList.contains('ls-velo')", timeout=10)
        self.assertNotIn("Obiettivo segreto", self.c.valuta("document.getElementById('view')?.innerText || ''"))
        self.assertTrue(self.c.valuta("document.getElementById('app').hidden"))


class FaseQuattroInterfaccia(ConChrome):
    """Fase 4 della pubblicazione: il ridisegno automatico non cancella quello che scrivi (U4), focus e umore scritti di
    fila si salvano tutti e due (U6), le categorie rinominate o tolte portano con sé eventi e obiettivi (U10), l'audio del
    timer si sblocca al primo tocco (U12), il badge degli esami si legge anche con i colori chiari (I10)."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        semina(cls.s)
        # prima degli script della pagina: il ridisegno «ogni minuto» gira ogni 300 ms e AudioContext conta le creazioni
        cls.c.chiama("Page.addScriptToEvaluateOnNewDocument", source="""
          const si = window.setInterval; window.setInterval = (f, t, ...a) => si(f, t === 60000 ? 300 : t, ...a);
          window.__audio = 0;
          window.AudioContext = class { constructor() { window.__audio++; this.currentTime = 0; } resume() {} };""")

    def setUp(self):
        self.apri("Mac", False)
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA + " && document.querySelector('.wg-grid')", timeout=30)
        self.c.pompa(0.6)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")

    def test_1_il_ridisegno_non_cancella_un_testo_a_meta(self):
        """U4: l'attività scritta a metà resta, anche con il cursore su un menu a tendina o fuori dal campo."""
        self.c.aspetta("document.querySelector('#taskf select[name=course_id]')", timeout=10)
        self.scrivi("#taskf input[name=title]", "Esercizi sugli integrali tripli")
        self.c.valuta("document.querySelector('#taskf select[name=course_id]').focus()")
        self.c.pompa(1.5)                              # almeno quattro ridisegni «del minuto»
        self.assertEqual(self.c.valuta("document.querySelector('#taskf input[name=title]')?.value"), "Esercizi sugli integrali tripli",
                         "il menu a tendina in primo piano non protegge il testo")
        self.c.valuta("document.activeElement.blur()")
        self.c.pompa(1.5)
        self.assertEqual(self.c.valuta("document.querySelector('#taskf input[name=title]')?.value"), "Esercizi sugli integrali tripli",
                         "il testo scritto non basta a tenere ferma la pagina")
        self.assertEqual(self.errori(), [])

    def test_2_focus_e_umore_di_fila_si_salvano_tutti_e_due(self):
        """U6: prima il ritardo teneva solo l'ultima modifica."""
        self.c.aspetta("document.querySelector('#focus') && document.querySelector('[data-mood]')", timeout=10)
        self.scrivi("#focus", "Ripassare Fubini")
        self.c.valuta("document.querySelector('[data-mood=\"2\"]').click()")
        giorno = self.aspetta_api(f"/api/daylog/{OGGI}", lambda d: d.get("mood") == 2)
        self.assertEqual((giorno["mood"], giorno["focus"]), (2, "Ripassare Fubini"))
        # e al contrario: prima l'umore, poi il testo
        self.c.valuta("document.querySelector('[data-mood=\"5\"]').click()")
        self.scrivi("#focus", "Fare esercizi")
        giorno = self.aspetta_api(f"/api/daylog/{OGGI}", lambda d: d.get("focus") == "Fare esercizi")
        self.assertEqual((giorno["mood"], giorno["focus"]), (5, "Fare esercizi"))

    def test_3_categoria_rinominata_e_tolta(self):
        """U10: gli eventi e gli obiettivi che la usavano la seguono (prima restavano orfani)."""
        d = self.s.get("/api/bootstrap").json
        prima = d["settings"]["categories"][0]["name"]
        ev = self.s.post("/api/events", {"title": "Con categoria", "date": OGGI, "category": prima}).json
        ob = self.s.post("/api/goals", {"title": "Obiettivo con categoria", "category": prima}).json
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.cat-row [data-cn]')", timeout=10)
        self.scrivi(".cat-row [data-cn]", "Ateneo")
        dati = self.aspetta_api("/api/bootstrap", lambda b: any(e["id"] == ev["id"] and e["category"] == "Ateneo" for e in b["events"]))
        self.assertEqual(next(g for g in dati["goals"] if g["id"] == ob["id"])["category"], "Ateneo")
        self.assertEqual(dati["settings"]["categories"][0]["name"], "Ateneo")
        # tolta: chiede conferma e li sposta nella prima categoria rimasta
        altra = dati["settings"]["categories"][1]["name"]
        self.c.aspetta("document.querySelector('.cat-row [data-cdel]')", timeout=10)
        self.clic(".cat-row [data-cdel]")
        self.c.aspetta("document.querySelector('.modal-wrap [data-ok]')", timeout=10)
        testo = self.c.valuta("[...document.querySelectorAll('.modal-wrap')].at(-1).textContent")
        self.assertIn("Ateneo", testo)
        self.assertIn(altra, testo)
        self.c.valuta("[...document.querySelectorAll('.modal-wrap [data-ok]')].at(-1).click()")
        dati = self.aspetta_api("/api/bootstrap", lambda b: any(e["id"] == ev["id"] and e["category"] == altra for e in b["events"]))
        self.assertEqual(next(g for g in dati["goals"] if g["id"] == ob["id"])["category"], altra)
        self.assertNotIn("Ateneo", [c["name"] for c in dati["settings"]["categories"]])

    def test_3b_categoria_rinominata_e_tolta_subito(self):
        """U10: un nome appena cambiato e «Togli» premuto entro mezzo secondo: il salvataggio in attesa non rimette la categoria tolta."""
        d = self.s.get("/api/bootstrap").json
        prima = d["settings"]["categories"][0]["name"]
        ev = self.s.post("/api/events", {"title": "Con categoria", "date": OGGI, "category": prima}).json
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.cat-row [data-cn]')", timeout=10)
        self.scrivi(".cat-row [data-cn]", "Ateneo")
        self.clic(".cat-row [data-cdel]")                       # subito, senza aspettare il salvataggio del nome
        self.c.aspetta("document.querySelector('.modal-wrap [data-ok]')", timeout=10)
        self.c.valuta("[...document.querySelectorAll('.modal-wrap [data-ok]')].at(-1).click()")
        altra = d["settings"]["categories"][1]["name"]
        dati = self.aspetta_api("/api/bootstrap", lambda b: any(e["id"] == ev["id"] and e["category"] == altra for e in b["events"]))
        self.c.pompa(1.5)                                       # il salvataggio ritardato, se c'è ancora, arriva adesso
        dati = self.s.get("/api/bootstrap").json
        nomi = [c["name"] for c in dati["settings"]["categories"]]
        self.assertNotIn("Ateneo", nomi)
        self.assertNotIn(prima, nomi)
        self.assertEqual(next(e for e in dati["events"] if e["id"] == ev["id"])["category"], altra)

    def test_4_l_audio_del_timer_si_sblocca_al_primo_tocco(self):
        """U12: dopo una ricarica il suono di fine timer era muto finché non premevi Avvia di nuovo."""
        self.assertEqual(self.c.valuta("window.__audio"), 0)
        self.c.valuta("document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))")
        self.assertEqual(self.c.valuta("window.__audio"), 1, "il primo tocco deve preparare l'audio")
        self.c.valuta("document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))")
        self.assertEqual(self.c.valuta("window.__audio"), 1, "una volta sola")

    def test_5_badge_degli_esami_leggibile_in_chiaro_e_in_scuro(self):
        """I10: testo bianco sul badge: almeno 4,5:1 con tutti i colori degli esami (prima i gialli stavano a 2,5:1)."""
        colori = ["#e0705a", "#7b61ff", "#2a7de1", "#3f9c74", "#e2962f", "#d4508a", "#1f9fb0", "#8a6d3b"]
        vivi = ["#fa4c2d", "#8879fa", "#2f8bf9", "#1c9e6f", "#c17c19", "#fb3b99", "#1c99a9", "#b48218"]
        misura = r"""((colori) => {
          const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const leggi = css => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = '#000'; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          return colori.map(col => {
            const el = document.createElement('div'); el.className = 'rip-badge'; el.style.setProperty('--c', col); document.body.appendChild(el);
            const cs = getComputedStyle(el), img = cs.backgroundImage;
            // la tinta più chiara del badge: la prima del gradiente, oppure il colore di sfondo
            const m = img.match(/(rgba?\([^)]*\)|color\([^)]*\))/), chiara = leggi(m ? m[1] : cs.backgroundColor);
            el.remove();
            return +(1.05 / (lum(chiara) + 0.05)).toFixed(2); }); })"""
        for scuro, elenco in ((False, vivi), (True, colori)):
            self.c.tema(scuro)
            self.c.valuta(f"document.documentElement.dataset.mode = {json.dumps('dark' if scuro else 'light')}")
            rapporti = self.c.valuta(f"{misura}({json.dumps(elenco)})")
            self.assertGreaterEqual(min(rapporti), 4.5, f"{'scuro' if scuro else 'chiaro'}: {dict(zip(elenco, rapporti))}")
        self.c.tema(False)


class TelefonoA320(ConChrome):
    """Controllo 2, gruppo D (I8, I9): sul telefono più stretto (320 px, tocco) le zone da toccare delle parti nuove sono
    larghe e alte almeno 32 px (contano anche le aree allargate senza cambiare il disegno) e i campi di testo hanno il
    corpo a 16 px: sotto, Safari su iPhone ingrandisce la pagina toccandoli e non torna indietro. La pagina non si allarga."""
    MIN = 32

    @classmethod
    def setUpClass(cls):
        from test_borsa import Finto
        cls.f = Finto()
        cls.ambiente = {"LS_BORSA_YAHOO": cls.f.url, "LS_BORSA_TWELVE": cls.f.url}
        super().setUpClass()
        s = cls.s
        s.put("/api/settings", {"name": "Prova", "borsa": {"yahoo": True}})     # il finto Yahoo (spento di base)
        cls.a = s.post("/api/courses", {"name": "Analisi", "color": "#7b61ff"}).json
        cls.fis = s.post("/api/courses", {"name": "Fisica 1", "features": {"fisica": {"abilitato": True, "on": True}}}).json
        cls.c1 = s.post("/api/memoria/cards", {"course_id": cls.a["id"], "title": "Teorema di Fubini", "tags": "integrali, calcolo"}).json
        cls.c2 = s.post("/api/memoria/cards", {"course_id": cls.a["id"], "title": "Coordinate polari", "tags": "integrali"}).json
        s.post(f"/api/memoria/cards/{cls.c1['id']}/links", {"dst_id": cls.c2["id"]})
        cls.p = s.post("/api/memoria/palazzi", {"title": "Casa", "course_id": cls.a["id"]}).json
        rid = cls.p["rooms"][0]["id"]
        for i, (x, y) in enumerate([(0.2, 0.3), (0.5, 0.6), (0.8, 0.4)]):
            s.post(f"/api/memoria/stanze/{rid}/postazioni", {"x": x, "y": y, "name": f"Posto {i + 1}"})
        blocco = {"scena": "piano_inclinato", "variante": "blocco", "parametri": {"m": "2 kg", "theta": "30°"}}
        s.risposta_ai("Ecco.\n```fisica\n" + json.dumps(blocco) + "\n```")
        s.post("/api/ai/chat", {"scope": f"course:{cls.fis['id']}", "message": "Piano inclinato"})

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls.f.ferma()

    def setUp(self):
        self.apri("telefono", False)
        self.c.schermo(320, 640, True)
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.c.pompa(0.6)
        self.errori()

    def tearDown(self):
        self.c.valuta("document.querySelectorAll('.modal-wrap, .wsheet-wrap').forEach(m => m.remove())")

    # per ogni elemento: larghezza e altezza dell'area che risponde al tocco (si cerca con elementFromPoint, quindi conta
    # anche un ::after allargato e non conta quello che un vicino si prende), e il corpo del carattere dei campi
    MISURA = """((sel, campi) => {
        const visto = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        const tocca = (el, x, y) => { const h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h)); };
        return [...document.querySelectorAll(sel)].filter(visto).map(el => {
          el.scrollIntoView({ block: 'center', inline: 'center' });
          const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const corsa = (dx, dy) => { let n = 0; for (let i = 1; i <= 40; i++) { if (!tocca(el, cx + dx * i, cy + dy * i)) break; n = i; } return n; };
          const w = corsa(-1, 0) + corsa(1, 0) + 1, h = corsa(0, -1) + corsa(0, 1) + 1;
          return { n: (el.getAttribute('data-bsym') || el.dataset.bper || el.className || el.tagName).toString().slice(0, 40),
                   w: Math.min(w, Math.round(r.width) + 80), h: Math.min(h, Math.round(r.height) + 80), px: parseFloat(getComputedStyle(el).fontSize) };
        }); })"""

    def misura(self, sel):
        return self.c.valuta(f"{self.MISURA}({json.dumps(sel)})")

    def piccoli(self, sel, almeno=1):
        mis = self.misura(sel)
        self.assertGreaterEqual(len(mis), almeno, f"{sel}: nessun elemento visibile da misurare")
        return [m for m in mis if m["w"] < self.MIN or m["h"] < self.MIN]

    def campi_piccoli(self, sel, almeno=1):
        mis = self.misura(sel)
        self.assertGreaterEqual(len(mis), almeno, f"{sel}: nessun campo visibile da misurare")
        return [m for m in mis if m["px"] < 16]

    def larghezza_ok(self):
        extra = self.c.valuta("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth")
        self.assertLessEqual(extra, 1, f"la pagina si allarga di {extra} px")

    def test_1_schede_filtri_campi_a_16_px(self):
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta("document.querySelector('.sk-row') && document.querySelector('[data-skf=tag]')", timeout=10)
        self.assertEqual(self.campi_piccoli(".sk-tools input, .sk-tools select, .sk-tools textarea", 3), [])
        self.larghezza_ok()

    def test_2_scheda_aperta_tag_e_collegamenti(self):
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta(f"document.querySelector('[data-sk-open=\"{self.c1['id']}\"]')", timeout=10)
        self.clic(f"[data-sk-open=\"{self.c1['id']}\"]")
        self.c.aspetta("document.querySelector('.modal-wrap [data-edit]') && document.querySelector('.sk-lk button')", timeout=10)
        self.assertEqual(self.piccoli(".sk-lk button", 1), [], "toglie un collegamento (scheda aperta)")
        self.assertEqual(self.piccoli(".sk-lk .sk-lk-t", 1), [], "apre la scheda collegata")
        self.larghezza_ok()
        self.clic(".modal-wrap [data-edit]")
        self.c.aspetta("document.querySelector('.sk-tagin') && document.querySelector('.sk-chip button') && document.querySelector('[data-ed-lks] .sk-lk button')", timeout=10)
        self.assertEqual(self.campi_piccoli(".sk-tagin", 1), [], "campo dei tag")
        self.assertEqual(self.piccoli(".sk-chip button", 2), [], "toglie un tag")
        self.assertEqual(self.piccoli("[data-ed-lks] .sk-lk button", 1), [], "toglie un collegamento (modifica)")
        self.larghezza_ok()

    def test_3_palazzo_esame_titolo_e_puntine(self):
        self.vai_a("#/memoria", attesa=1.5)
        self.c.aspetta(f"document.querySelector('.pz-card [data-pal-open=\"{self.p['id']}\"]')", timeout=10)
        self.clic(f".pz-card [data-pal-open=\"{self.p['id']}\"]")
        self.c.aspetta("document.querySelector('[data-pz-stage] img')?.complete && document.querySelectorAll('.pz-pin').length >= 3", timeout=10)
        self.assertEqual(self.campi_piccoli(".pz-top input, .pz-top select", 2), [], "titolo ed esame del palazzo")
        self.clic("[data-pz-pick]")
        self.c.aspetta("document.querySelector('.pz-side [data-pz-lname]')", timeout=10)
        self.assertEqual(self.campi_piccoli(".pz-side input, .pz-side select, .pz-side textarea", 2), [], "scheda della postazione")
        self.assertEqual(self.piccoli(".pz-pin", 3), [], "puntine")
        self.larghezza_ok()

    def test_4_borsa_periodi_e_righe(self):
        self.f.modo = "ok"
        self.s.put("/api/settings", {"widgets": {"telefono": [
            {"id": "t1", "tipo": "titoli", "misura": "m", "opzioni": {"simboli": ["ENI.MI", "AAPL", "FTSEMIB.MI"]}},
            {"id": "g1", "tipo": "grafico", "misura": "m", "opzioni": {"simbolo": "ENI.MI", "periodo": "1M"}}]}})
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA + " && document.querySelectorAll('.wg[data-wid=t1] .bs-val').length === 3 && !!document.querySelector('.wg[data-wid=g1] [data-bchart]')", timeout=30)
        self.assertEqual(self.piccoli(".wg[data-wid=g1] .bs-per button", 3), [], "periodi del grafico")
        self.assertEqual(self.piccoli(".wg[data-wid=t1] .bs-row", 3), [], "righe dei titoli")
        self.larghezza_ok()
        self.s.put("/api/settings", {"widgets": {"telefono": None}})

    def test_5_laboratorio_fisica_campi_e_icone(self):
        self.vai_a(f"#/studio/{self.fis['id']}/tutor", attesa=2)
        self.c.aspetta("document.querySelector('#tutor-chat figure.fis')?._fis", timeout=30)
        self.clic("#tutor-chat [data-fis-open]")
        self.c.aspetta("document.querySelector('.fis-pannello [data-fis-num=\"theta\"]')", timeout=20)
        self.assertEqual(self.campi_piccoli(".fis-pannello input[type=text], .fis-pannello input:not([type]), .fis-pannello input[type=number], .fis-pannello select, .fis-vel", 2), [])
        self.assertEqual(self.piccoli(".fis-scena .icon-btn", 2), [], "icone della scena")
        self.larghezza_ok()


    def test_6_campi_di_tutta_l_app_a_16_px(self):
        """U8 (fase 4): non solo le parti nuove: nuova attività, modulo dell'evento, impostazioni. Prima erano a 14 px."""
        self.vai_a("#/suite", attesa=1)
        self.c.aspetta("document.querySelector('#taskf input[name=title]')", timeout=15)
        self.assertEqual(self.campi_piccoli("#taskf input[name=title], #taskf input[name=due], #taskf select", 2), [], "nuova attività")
        self.clic("[data-newev]")
        self.c.aspetta("document.querySelector('#evf')", timeout=10)
        self.assertEqual(self.campi_piccoli("#evf input:not([type=checkbox]), #evf select, #evf textarea", 6), [], "modulo dell'evento")
        self.larghezza_ok()
        self.c.valuta("document.querySelectorAll('.modal-wrap').forEach(m => m.remove())")
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')", timeout=10)
        for sezione in ("generale", "sicurezza"):
            self.clic(f"[data-st={sezione}]")
            self.c.pompa(0.5)
            self.assertEqual(self.campi_piccoli(".modal-wrap input:not([type=checkbox]):not([type=color]):not([type=range]), .modal-wrap select, .modal-wrap textarea", 1), [], f"impostazioni {sezione}")
        self.larghezza_ok()

    def test_7_finestra_che_segue_l_altezza_visibile(self):
        """U9 (fase 4): le finestre usano 100dvh (con la barra e la tastiera del telefono il pulsante Salva non esce
        dallo schermo) e restano dentro la zona sicura; il piè non scorre con il corpo."""
        r = self.c.valuta("""(() => { const out = {};
          for (const sh of document.styleSheets) for (const rule of sh.cssRules) {
            if (rule.selectorText === '.modal') out.modal = rule.style.maxHeight;
            if (rule.cssRules) for (const r2 of rule.cssRules) if (r2.selectorText === '.modal-wrap') out.wrap = r2.style.padding; }
          return out; })()""")
        self.assertIn("dvh", r.get("modal", ""), r)
        self.assertIn("safe-area-inset", r.get("wrap", ""), r)
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.modal .modal-f, .modal .modal-b')", timeout=10)
        fine = self.c.valuta("(() => { const m = document.querySelector('.modal'); const b = m.getBoundingClientRect(); return [Math.round(b.bottom), innerHeight]; })()")
        self.assertLessEqual(fine[0], fine[1], "la finestra esce dallo schermo")


class NomeDellApp(ConChrome):
    """Il nome visibile è «Life SuiteU»: scheda del browser, marchio della barra laterale, nome per la schermata Home, manifest.
    Il marchio sta intero (niente puntini di sospensione) anche sul telefono più stretto."""

    def tondo(self):
        return self.c.valuta("""(() => { const b = document.getElementById('pg-title');
            return { titolo: document.title, marchio: b.textContent, tagliato: b.scrollWidth > b.clientWidth,
                     dentro: b.getBoundingClientRect().right <= b.closest('.side-brand').getBoundingClientRect().right + 1,
                     home: document.querySelector('meta[name=apple-mobile-web-app-title]').content,
                     manifest: document.querySelector('link[rel=manifest]')?.href || '' }; })()""")

    def test_1_nome_in_pagina_e_nel_manifest(self):
        self.apri("Mac")
        t = self.tondo()
        self.assertEqual(t["marchio"], "Life SuiteU")
        self.assertTrue(t["titolo"].endswith("Life SuiteU"), t["titolo"])
        self.assertEqual(t["home"], "Life SuiteU")
        self.assertFalse(t["tagliato"], "il nome è tagliato")
        self.assertTrue(t["dentro"], "il nome esce dal marchio")
        self.assertTrue(t["manifest"], "manca il manifest")
        m = self.c.valuta(f"fetch({json.dumps(t['manifest'])}).then(r => r.json()).then(j => [j.name, j.short_name])")
        self.assertEqual(m, ["Life SuiteU", "Life SuiteU"])

    def test_2_marchio_intero_a_320_px(self):
        self.apri("telefono")
        self.c.schermo(320, 640, True)
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.c.pompa(0.6)
        t = self.tondo()
        self.assertEqual(t["marchio"], "Life SuiteU")
        self.assertFalse(t["tagliato"], "il nome è tagliato a 320 px")
        self.assertTrue(t["dentro"])

    def test_3_con_un_nome_scelto_la_scheda_lo_usa_e_il_marchio_resta(self):
        """Con un nome della persona (Impostazioni) la scheda dice «pagina · nome»: il nome dell'app resta nel sottotitolo."""
        self.s.put("/api/settings", {"name": "Prova"})
        self.c.valuta("location.reload()")
        self.c.pompa(0.5)
        self.c.aspetta(PRONTA, timeout=30)
        self.c.pompa(0.6)
        sotto = self.c.valuta("document.getElementById('pg-sub').textContent")
        self.assertEqual(sotto, "Life SuiteU")
        self.s.put("/api/settings", {"name": ""})


class IndiciInterfaccia(ConChrome):
    """Gli indici dei materiali: la scheda in Impostazioni → Intelligenza artificiale (avanzamento, «Prepara gli indici»,
    «Ferma», l'interruttore «Migliora con l'AI» e cosa dice sulla privacy) e la riga nella scheda Materiali di un esame."""

    ambiente = {"LS_INDICI_AVVIO": "0"}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.corso, _ = semina(cls.s)

    def tearDown(self):
        self.assertEqual(self.errori(), [])

    def pronti(self, n):
        fine = time.time() + 40
        while time.time() < fine:
            st = self.s.get("/api/indici").json
            if not st["stati"].get("attesa") and st["senza_indice"] == 0 and sum(st["stati"].values()) >= n:
                return st
            self.c.pompa(0.3)
        self.fail(f"gli indici non sono finiti: {self.s.get('/api/indici').json}")

    def test_impostazioni_e_scheda_materiali(self):
        self.apri("Mac", False)
        self.errori()
        st = self.pronti(2)
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")
        self.c.aspetta("document.querySelector('#s-indici .idx-card')", timeout=10)
        testo = lambda: self.c.valuta("document.querySelector('#s-indici').textContent")
        self.assertIn(f"{st['stati'].get('pronto', 0)} pronti su 2", testo())
        self.assertFalse(self.c.valuta("document.querySelector('#s-idx-ai').checked"), "spento di base")
        self.assertIn("niente lascia", testo())
        # l'interruttore: acceso dice dove va il testo
        self.clic("#s-idx-ai")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["indici"]["migliora_ai"] is True)
        self.c.aspetta("/accesa per gli indici/.test(document.querySelector('#s-indici').textContent)", timeout=10)
        self.assertIn("Ollama resta sul", testo())
        self.clic("#s-idx-ai")
        self.aspetta_api("/api/bootstrap", lambda d: d["settings"]["indici"]["migliora_ai"] is False)
        self.c.aspetta("/Con l'AI spenta/.test(document.querySelector('#s-indici').textContent)", timeout=10)
        # i materiali di prima: nessuna riga → «Prepara gli indici» (e l'avanzamento arriva da solo)
        self.s.sql("DELETE FROM materiali_indice")
        self.c.valuta("location.hash = '#/suite'")
        self.clic("[data-act=settings]")
        self.c.aspetta("document.querySelector('.set-nav')")
        self.clic("[data-st=ai]")
        self.c.aspetta("document.querySelector('#s-indici [data-idx=avvia]')", timeout=10)
        self.assertIn("Prepara gli indici (2)", self.c.valuta("document.querySelector('#s-indici [data-idx=avvia]').textContent"))
        self.clic("#s-indici [data-idx=avvia]")
        self.aspetta_api("/api/indici", lambda d: not d["stati"].get("attesa") and d["senza_indice"] == 0)
        self.c.aspetta("/2 pronti su 2/.test(document.querySelector('#s-indici').textContent)", timeout=15)
        # «Ferma» c'è solo quando c'è qualcosa da fare; in pausa il pulsante diventa «Riprendi»
        self.s.post("/api/indici/ferma")
        self.carica_nuovo()
        self.c.valuta("document.querySelector('[data-st=sicurezza]').click()")
        self.clic("[data-st=ai]")
        self.c.aspetta("/Riprendi \\(1\\)/.test(document.querySelector('#s-indici').textContent)", timeout=10)
        self.assertIn("In pausa", self.c.valuta("document.querySelector('#s-indici').textContent"))
        self.clic("#s-indici [data-idx=avvia]")
        self.aspetta_api("/api/indici", lambda d: not d["pausa"] and not d["stati"].get("attesa"))

    def carica_nuovo(self):
        self.s.carica(self.corso["id"], "nuovo.md", b"# Nuovo\ntesto\n")

    def test_riga_nella_scheda_materiali(self):
        self.apri("Mac", False)
        self.pronti(2)
        self.s.sql("DELETE FROM materiali_indice")
        self.vai_a(f"#/studio/{self.corso['id']}/materiali", attesa=1.5)
        self.c.aspetta("document.querySelector('.idx-bar') && !document.querySelector('.idx-bar').hidden", timeout=10)
        self.assertIn("Indici per l'Assistente", self.c.valuta("document.querySelector('.idx-bar').textContent"))
        self.clic(".idx-bar [data-idx=avvia]")
        self.aspetta_api("/api/indici", lambda d: not d["stati"].get("attesa") and d["senza_indice"] == 0)
        self.c.aspetta("/pronti su/.test(document.querySelector('.idx-bar').textContent) && !document.querySelector('.idx-bar [data-idx=avvia]')", timeout=15)
        # nessuna riga più larga dello schermo sul telefono
        self.apri("telefono", False)
        self.vai_a(f"#/studio/{self.corso['id']}/materiali", attesa=1.5)
        self.assertLessEqual(self.c.valuta("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth"), 1)


class IndiciNellaChat(ConChrome):
    """L'Assistente e gli indici: se per il piano mancano gli indici di alcuni materiali, sotto la risposta compare «Prepara gli
    indici (N materiali)» (mai avviato da solo); dopo il clic gli indici si preparano e la riga lo dice. La nota «Ho usato gli
    indici di…» è scritta sotto la risposta."""

    ambiente = {"LS_INDICI_AVVIO": "0"}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        import datetime, urllib.parse
        cls.s.put("/api/settings", {"name": "Prova"})
        cls.corso = cls.s.post("/api/courses", {"name": "Fisica II", "cfu": 9,
                                                "exam_date": (datetime.date.today() + datetime.timedelta(days=40)).isoformat()}).json
        testo = "Questa pagina contiene abbastanza testo per essere letta come una pagina vera di un libro di fisica."
        cls.s.carica(cls.corso["id"], "uno.pdf", aiuti.pdf_di_prova([testo] * 3, [("Onde", 1), ("Ottica", 3)]), title=urllib.parse.quote("Dispensa uno"))
        cls.attendi_indici()
        cls.s.post("/api/indici/ferma")           # il secondo materiale resta senza indice
        cls.s.carica(cls.corso["id"], "due.pdf", aiuti.pdf_di_prova([testo] * 2, [("Circuiti", 1)]), title=urllib.parse.quote("Dispensa due"))

    @classmethod
    def attendi_indici(cls, attesa=40):
        fine = time.time() + attesa
        while time.time() < fine:
            st = cls.s.get("/api/indici").json
            if not st["stati"].get("attesa") and st["senza_indice"] == 0:
                return
            time.sleep(0.3)
        raise AssertionError("gli indici non sono finiti")

    def chiedi(self, domanda):
        for cv in self.s.get("/api/ai/conversations?scope=global").json:
            self.s.delete(f"/api/ai/conversations/{cv['id']}")
        self.s.risposta_ai("Ecco il piano.")
        self.apri("Mac", False)
        self.c.valuta("location.reload()")
        self.c.aspetta(PRONTA, timeout=30)
        self.errori()
        self.clic("[data-act=ai]")
        self.c.aspetta("document.querySelector('#drawer form textarea')")
        self.c.valuta(f"""(() => {{ const t = document.querySelector('#drawer form textarea'); t.value = {json.dumps(domanda)};
            document.querySelector('#drawer form').requestSubmit(); }})()""")
        self.c.aspetta("document.querySelector('#drawer .msg.assistant .md') && document.querySelector('#drawer .msg-model')", timeout=20)
        self.c.pompa(0.8)

    def test_il_pulsante_prepara_gli_indici_che_mancano(self):
        self.chiedi("Fammi un piano di studio per i miei esami")
        testo = self.c.valuta("document.querySelector('#drawer .msg.assistant').textContent")
        self.assertIn("Ho usato l'indice di 1 materiale su 2", testo)
        self.assertIn("Dispensa due", testo)
        bottone = self.c.valuta("(document.querySelector('#drawer .idx-offer [data-idx-prepara]') || {}).textContent || ''")
        self.assertIn("Prepara gli indici (1 materiale)", bottone)
        self.assertEqual(self.s.get("/api/indici").json["stati"].get("pronto"), 1, "la chat non prepara niente da sola")
        self.clic("#drawer .idx-offer [data-idx-prepara]")
        self.c.aspetta("/Gli indici sono pronti/.test(document.querySelector('#drawer .idx-offer').textContent)", timeout=30)
        st = self.s.get("/api/indici").json
        self.assertEqual((st["stati"].get("pronto"), st["stati"].get("attesa", 0), st["pausa"]), (2, 0, False))
        # con tutti gli indici pronti la risposta non offre più niente e lo dice
        self.chiedi("Fammi un piano di studio per i miei esami")
        self.assertIsNone(self.c.valuta("document.querySelector('#drawer .idx-offer')"))
        self.assertIn("Ho usato gli indici di tutti i 2 materiali", self.c.valuta("document.querySelector('#drawer .msg.assistant').textContent"))
        self.assertEqual(self.errori(), [])


if __name__ == "__main__":
    unittest.main()
