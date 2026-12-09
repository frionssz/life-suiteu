"""Google Gemini con la chiave API dell'utente (gemini.py, ai.stream_gemini): elenco dei modelli, prova della chiave,
risposte a pezzi con il ragionamento a parte, livello di ragionamento per modello, contesto, errori in italiano, «Ferma»,
e la chiave che non esce mai (pagina, esportazione, backup scaricato, registro, messaggi d'errore).
Con un Gemini finto (aiuti.FintoGemini): nessuna chiamata vera a Google."""
import base64, http.client, io, json, os, time, unittest, zipfile
from unittest import mock

import aiuti
from aiuti import CHIAVE_GEMINI, errore_gemini, leggi_sse
import ai
import db
import gemini

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 60
GIF = b"GIF89a" + b"\x00" * 60


class ConFinto(unittest.TestCase):
    """Le prove dentro il processo: ai.stream e gemini.py contro il Gemini finto."""

    @classmethod
    def setUpClass(cls):
        cls.g = aiuti.FintoGemini()

    @classmethod
    def tearDownClass(cls):
        cls.g.ferma()

    def setUp(self):
        aiuti.db_nuovo("gemini")
        os.environ["LS_GEMINI_URL"] = self.g.url
        gemini.dimentica()
        self.g.ripristina()
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "claude_code", "gemini_key": CHIAVE_GEMINI,
                              "tasks": {t: {"provider": "gemini", "model": "gemini-3.8-flash"} for t in db.AI_ATTIVITA}})

    def tearDown(self):
        os.environ["LS_GEMINI_URL"] = aiuti.SPENTO
        gemini.dimentica()
        ai.riprova_claude()

    def chiedi(self, task="tutor", storia=(), **kw):
        pensato = []
        testo = "".join(ai.stream("Sei un tutor.", list(storia), "Spiegami il diodo", task=task, pensiero=pensato.append, **kw))
        return testo, "".join(pensato)


class ElencoEChiave(ConFinto):
    def test_elenco_dei_modelli_dall_api(self):
        """I modelli vengono dall'API, a pagine; solo quelli per la chat di testo (niente TTS, embedding, Gemma)."""
        el = gemini.elenco(CHIAVE_GEMINI)
        self.assertEqual([m["id"] for m in el], ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-4-neon"])
        self.assertEqual(el[0], {"id": "gemini-3.8-flash", "label": "Gemini 3.8 Flash", "input": 1048576, "output": 65536, "thinking": True})
        self.assertGreaterEqual(self.g.elenchi, 2, "l'elenco si legge a pagine")
        gemini.elenco(CHIAVE_GEMINI)
        self.assertEqual(self.g.elenchi, 2, "l'elenco si ricorda per qualche minuto")
        for r in self.g.richieste:
            self.assertEqual(r["intestazioni"].get("x-goog-api-key") or r["intestazioni"].get("X-Goog-Api-Key"), CHIAVE_GEMINI)
            self.assertNotIn(CHIAVE_GEMINI, r["percorso"], "la chiave non va mai nell'indirizzo")
            self.assertNotIn("key=", r["percorso"])

    def test_flash_proposto(self):
        el = gemini.elenco(CHIAVE_GEMINI)
        self.assertEqual(gemini.flash_predefinito(el), "gemini-3.8-flash")
        self.assertEqual(gemini.flash_predefinito(el + [{"id": "gemini-flash-latest"}]), "gemini-flash-latest")
        self.assertEqual(gemini.flash_predefinito([{"id": "gemini-4-neon"}, {"id": "gemini-3.5-flash-lite"}]), "gemini-3.5-flash-lite")
        self.assertEqual(gemini.flash_predefinito([{"id": "gemini-3-flash-preview"}, {"id": "gemini-3.6-flash"}]), "gemini-3.6-flash")
        self.assertEqual(gemini.flash_predefinito([]), "")

    def test_prova_la_chiave(self):
        """«Prova la chiave» con la chiave giusta, con una sbagliata e senza internet."""
        r = gemini.prova(CHIAVE_GEMINI)
        self.assertEqual((r["ok"], r["modelli"], r["predefinito"]), (True, 4, "gemini-3.8-flash"))
        r = gemini.prova("AIzaChiaveSbagliata_000000000000000")
        self.assertFalse(r["ok"])
        self.assertIn("La chiave di Gemini non è valida", r["motivo"])
        self.assertEqual(r["tipo"], "chiave")
        os.environ["LS_GEMINI_URL"] = aiuti.SPENTO
        r = gemini.prova(CHIAVE_GEMINI)
        self.assertFalse(r["ok"])
        self.assertEqual((r["motivo"], r["tipo"]), ("Gemini non è raggiungibile: controlla la connessione a internet.", "rete"))

    def test_chiave_controllata_e_mai_nei_messaggi(self):
        self.assertEqual(gemini.pulisci_chiave("  " + CHIAVE_GEMINI + "\n"), CHIAVE_GEMINI)
        for k in ("", "corta", "con uno spazio dentro la chiave di prova", "x" * 300):
            with self.assertRaises(ValueError):
                gemini.pulisci_chiave(k)
        self.assertEqual(gemini.senza_chiave(f"errore con {CHIAVE_GEMINI} e ?key=abc&x=1", CHIAVE_GEMINI),
                         "errore con [chiave] e ?key=[chiave]&x=1")
        self.assertEqual(gemini.senza_chiave("AIzaSyA1234567890abcdefghijklmnop"), "[chiave]")
        self.assertEqual(gemini.fine_chiave(CHIAVE_GEMINI), "abcd")

    def test_nomi_e_scelte(self):
        self.assertEqual(gemini.nome_bello("gemini-3.8-flash"), "Gemini 3.8 Flash")
        self.assertEqual(gemini.nome_bello("gemini-flash-lite-latest"), "Gemini Flash-Lite Latest")
        self.assertEqual(gemini.nome_bello("gemini-3.5-flash-lite"), "Gemini 3.5 Flash-Lite")
        self.assertEqual(gemini.nome_bello("gemini-3-flash-preview"), "Gemini 3 Flash Preview")
        v = db.clean_ai_tasks({"quiz": {"provider": "gemini", "model": "gemini-3.8-flash", "effort": "high"},
                               "mappe": {"provider": "gemini", "model": "models/../x"},
                               "flashcards": {"provider": "gemini", "model": "gemini-3.5-flash-lite", "effort": "enorme"}})
        self.assertEqual(v, {"quiz": {"provider": "gemini", "model": "gemini-3.8-flash", "effort": "high"},
                             "flashcards": {"provider": "gemini", "model": "gemini-3.5-flash-lite"}})
        cfg = {"provider": "claude_code", "tasks": v}
        r = ai.resolve("quiz", None, cfg)
        self.assertEqual((r["provider"], r["model"], r["effort"], r["label"]), ("gemini", "gemini-3.8-flash", "high", "Gemini 3.8 Flash · alto"))
        self.assertEqual(ai.resolve("flashcards", None, cfg)["effort"], "low")          # lo sforzo dell'attività
        # al volo dalla chat: Gemini su un'attività di Claude, e di nuovo Claude
        r = ai.resolve("tutor", {"provider": "gemini", "model": "gemini-4-neon"}, cfg)
        self.assertEqual((r["provider"], r["effort"]), ("gemini", "medium"))
        self.assertEqual(ai.resolve("quiz", {"provider": "claude_code", "model": "opus"}, cfg)["effort"], "medium")
        # Gemini fornitore predefinito: tutte le attività sul suo modello, le scelte vecchie di Claude non contano
        cfg = {"provider": "gemini", "gemini_model": "gemini-3.5-flash-lite", "tasks": {"quiz": {"model": "opus", "effort": "high"}}}
        for t in db.AI_ATTIVITA:
            r = ai.resolve(t, None, cfg)
            self.assertEqual((r["provider"], r["model"]), ("gemini", "gemini-3.5-flash-lite"), t)
        self.assertEqual(ai.resolve("tutor", None, {"provider": "gemini"})["label"], "Gemini Flash · medio")


class Risposte(ConFinto):
    def test_risposta_e_ragionamento(self):
        self.g.pensiero = "Il diodo conduce in un verso solo, ragiono sulla giunzione."
        testo, pensato = self.chiedi(storia=[{"role": "user", "content": "Ciao"}, {"role": "assistant", "content": "Ciao!"}])
        self.assertEqual(testo, "Risposta di Gemini finta.")
        self.assertEqual(pensato, self.g.pensiero, "il ragionamento va nel riquadro, non nella risposta")
        u = self.g.ultima()
        self.assertTrue(u["percorso"].startswith("/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"))
        self.assertNotIn(CHIAVE_GEMINI, u["percorso"])
        c = u["corpo"]
        self.assertEqual(c["systemInstruction"], {"parts": [{"text": "Sei un tutor."}]})
        self.assertEqual([x["role"] for x in c["contents"]], ["user", "model", "user"])
        self.assertIn("Spiegami il diodo", c["contents"][-1]["parts"][0]["text"])
        self.assertEqual(c["generationConfig"]["thinkingConfig"], {"thinkingLevel": "medium", "includeThoughts": True})
        self.assertEqual(c["generationConfig"]["maxOutputTokens"], 32768)
        self.assertNotIn("temperature", c["generationConfig"])

    def test_livello_di_ragionamento_per_modello(self):
        """Lo sforzo della Life SuiteU diventa thinkingLevel (Gemini 3 e dopo) o thinkingBudget (Gemini 2.x)."""
        db.set_setting("ai", {**db.get_settings()["ai"], "tasks": {
            "quiz": {"provider": "gemini", "model": "gemini-2.5-flash", "effort": "high"},
            "flashcards": {"provider": "gemini", "model": "gemini-3.8-flash", "effort": "low"}}})
        self.chiedi("quiz")
        self.assertEqual(self.g.ultima()["corpo"]["generationConfig"]["thinkingConfig"], {"thinkingBudget": 24576, "includeThoughts": True})
        self.assertEqual(self.g.ultima()["corpo"]["generationConfig"]["maxOutputTokens"], 8192, "il massimo del modello")
        self.chiedi("flashcards")
        self.assertEqual(self.g.ultima()["corpo"]["generationConfig"]["thinkingConfig"]["thinkingLevel"], "low")
        # un modello che rifiuta il livello: si riprova da soli, senza
        self.g.rifiuta_pensiero = True
        testo, _ = self.chiedi("flashcards")
        self.assertEqual(testo, "Risposta di Gemini finta.")
        g = self.g.generazioni()
        self.assertIn("thinkingConfig", g[-2]["corpo"]["generationConfig"])
        self.assertNotIn("thinkingConfig", g[-1]["corpo"]["generationConfig"])
        self.assertIsNone(gemini.config_pensiero("gemini-x", "medium", {"thinking": False}))

    def test_modello_proposto_se_non_scelto(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "gemini", "gemini_model": "", "tasks": {}})
        self.chiedi()
        self.assertIn("/gemini-3.8-flash:", self.g.ultima()["percorso"])

    def test_contesto_del_modello(self):
        """Oltre il contesto del modello si tolgono i materiali meno recenti e la risposta lo dice."""
        db.set_setting("ai", {**db.get_settings()["ai"], "tasks": {"tutor": {"provider": "gemini", "model": "gemini-2.5-flash"}}})
        mats = []
        for i, nome in enumerate(("vecchio", "nuovo")):
            p = os.path.join(db.UPLOADS, f"{nome}.md")
            os.makedirs(db.UPLOADS, exist_ok=True)
            with open(p, "w") as f:
                f.write((nome + " ") * 4000)               # ~30.000 caratteri ciascuno: insieme non stanno in 20.000 token
            mats.append({"title": nome, "filename": f"{nome}.md", "stored": f"{nome}.md", "mime": "text/markdown",
                         "created_at": f"2026-0{i + 1}-01T10:00:00"})
        testo = "".join(ai.stream("S", [], "domanda", mats, task="tutor"))
        self.assertIn("Per stare nel contesto di Gemini (20.000 token) ho tolto «vecchio».", testo)
        inviato = self.g.ultima()["corpo"]["contents"][-1]["parts"][0]["text"]
        self.assertIn("nuovo nuovo", inviato)
        self.assertNotIn("vecchio vecchio", inviato)

    def test_risposta_troncata(self):
        self.g.fine = "MAX_TOKENS"
        self.assertIn("_(Risposta troncata per lunghezza.)_", self.chiedi()[0])

    def test_chiave_mancante(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "gemini_key": ""})
        with self.assertRaises(ai.NonDisponibile) as e:
            self.chiedi()
        self.assertEqual(e.exception.tipo, "chiave")
        self.assertIn("Manca la chiave di Gemini", str(e.exception))
        self.assertEqual(self.g.generazioni(), [])



class FileInteri(ConFinto):
    """Fase 3: PDF e immagini arrivano a Gemini interi (inlineData), figure e scansioni comprese; i limiti di Google
    (GIF, PDF protetti o oltre le 1000 pagine, richiesta oltre 20 MB) detti prima dell'invio; i materiali che non ci
    stanno vanno come testo estratto, con un avviso; il peso dei file nel conto del contesto."""

    def file(self, nome, dati, mime, quando="2026-01-01T10:00:00"):
        os.makedirs(db.UPLOADS, exist_ok=True)
        with open(os.path.join(db.UPLOADS, nome), "wb") as f:
            f.write(dati)
        return {"title": nome.rsplit(".", 1)[0], "filename": nome, "stored": nome, "mime": mime, "size": len(dati),
                "created_at": quando}

    def allegato(self, nome, dati, mime):
        stored = "2026-12/" + nome.replace(".", "_") + "." + nome.rsplit(".", 1)[1]
        p = db.allegato_path(stored)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(dati)
        return {"stored": stored, "filename": nome, "mime": mime, "size": len(dati)}

    def parti(self):
        return self.g.ultima()["corpo"]["contents"][-1]["parts"]

    def test_pdf_scansioni_immagini_e_testo(self):
        pdf = aiuti.pdf_di_prova(["Legge di Ohm."])
        mats = [self.file("ohm.pdf", pdf, "application/pdf"), self.file("scan.pdf", aiuti.pdf_di_prova([None, None]), "application/pdf"),
                self.file("schema.png", PNG, "image/png"), self.file("note.md", "Appunti sul diodo".encode(), "text/markdown"),
                self.file("anim.gif", GIF, "image/gif")]
        testo = "".join(ai.stream("S", [], "Riassumi", mats, task="tutor"))
        parti = self.parti()
        dentro = [p["inlineData"] for p in parti if "inlineData" in p]
        self.assertEqual([d["mimeType"] for d in dentro], ["application/pdf", "application/pdf", "image/png"])
        self.assertEqual(base64.b64decode(dentro[0]["data"]), pdf)
        self.assertEqual(base64.b64decode(dentro[2]["data"]), PNG)
        testi = [p["text"] for p in parti if "text" in p]
        self.assertIn('<materiale titolo="ohm" tipo="PDF">', testi)
        self.assertIn('<materiale titolo="schema" tipo="immagine">', testi)
        self.assertTrue(any("Appunti sul diodo" in t for t in testi))
        self.assertTrue(testi[-1].startswith("Riassumi\n\n(Note sui materiali: «anim»: è una GIF, che Gemini non legge)"))
        self.assertNotIn("scansione", json.dumps(parti, ensure_ascii=False))     # Gemini legge la scansione da sé
        self.assertTrue(testo.endswith("_(Non ho potuto leggere «anim»: è una GIF, che Gemini non legge.)_"), testo)

    def test_allegati_controllati_prima(self):
        png, pdf = self.allegato("foto.png", PNG, "image/png"), self.allegato("es.pdf", aiuti.pdf_di_prova(["a", "b"]), "application/pdf")
        gif = self.allegato("anim.gif", GIF, "image/gif")
        self.assertIsNone(ai.problema_allegati("gemini", [png, pdf], {}))
        self.assertIsNone(ai.problema_allegati("gemini", [], {}))
        self.assertEqual(ai.problema_allegati("gemini", [png, gif], {}),
                         "«anim.gif» è una GIF, che Gemini non legge: toglilo dagli allegati o usa un altro fornitore.")
        self.assertIsNone(ai.problema_allegati("claude_code", [gif], {}))
        with mock.patch.object(ai, "GEMINI_PDF_PAGINE", 1):
            self.assertEqual(ai.problema_allegati("gemini", [pdf], {}),
                             "«es.pdf» ha 2 pagine e Gemini ne legge al massimo 1: toglilo dagli allegati o usa un altro fornitore.")
        with mock.patch.object(ai, "GEMINI_FILE_MAX", 100):
            self.assertTrue(ai.problema_allegati("gemini", [png, pdf], {}).startswith("Gli allegati sono troppo grandi per Gemini: "))
        # un allegato va intero con il suo messaggio
        testo = "".join(ai.stream("S", [], "Che cos'è?", [ai.allegato_come_materiale(png)], task="tutor"))
        self.assertEqual(testo, "Risposta di Gemini finta.")
        self.assertEqual([p["inlineData"]["mimeType"] for p in self.parti() if "inlineData" in p], ["image/png"])

    def test_spazio_finito_il_resto_come_testo(self):
        nuovo = aiuti.pdf_di_prova(["Nuovo."])
        mats = [self.file("foto.png", PNG + b"\x00" * 4000, "image/png", "2026-01-01T10:00:00"),
                self.file("vecchio.pdf", aiuti.pdf_di_prova(["Vecchio testo del corso, molto piu lungo del nuovo."]), "application/pdf", "2026-02-01T10:00:00"),
                self.file("nuovo.pdf", nuovo, "application/pdf", "2026-03-01T10:00:00")]
        with mock.patch.object(ai, "GEMINI_FILE_MAX", ai._base64(len(nuovo)) + 10):
            testo = "".join(ai.stream("S", [], "Riassumi", mats, task="tutor"))
        parti = self.parti()
        self.assertEqual([base64.b64decode(p["inlineData"]["data"]) for p in parti if "inlineData" in p], [nuovo])
        self.assertTrue(any("[pagina 1]\nVecchio testo del corso" in p.get("text", "") for p in parti))
        self.assertIn("«vecchio» è andato come testo estratto: intero non stava nella richiesta a Gemini.", testo)
        self.assertIn("Non ho potuto leggere «foto»: non stava nella richiesta a Gemini insieme agli altri file.", testo)

    def test_peso_dei_file_nel_contesto(self):
        # Gemini 2.5 Flash finto: 20.000 token di contesto, 8.192 per la risposta; 25 pagine ≈ 14.000 token
        db.set_setting("ai", {**db.get_settings()["ai"], "tasks": {"tutor": {"provider": "gemini", "model": "gemini-2.5-flash"}}})
        mats = [self.file("lungo.pdf", aiuti.pdf_di_prova([f"Pagina {i}." for i in range(25)]), "application/pdf", "2026-01-01T10:00:00"),
                self.file("breve.md", "Riassunto breve".encode(), "text/markdown", "2026-02-01T10:00:00")]
        testo = "".join(ai.stream("S", [], "Riassumi", mats, task="tutor"))
        self.assertIn("Per stare nel contesto di Gemini (20.000 token) ho tolto «lungo».", testo)
        parti = self.parti()
        self.assertFalse(any("inlineData" in p for p in parti))
        self.assertTrue(any("Riassunto breve" in p.get("text", "") for p in parti))


class Errori(ConFinto):
    def errore(self, **kw):
        with self.assertRaises(ai.AIError) as e:
            self.chiedi(**kw)
        return e.exception

    def test_limite_gratuito_e_a_pagamento(self):
        ritardo = {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "30s"}
        self.g.errore = errore_gemini(429, "RESOURCE_EXHAUSTED", "You exceeded your current quota.", [ritardo])
        e = self.errore()
        self.assertIsInstance(e, ai.NonDisponibile)
        self.assertEqual(str(e), "Hai raggiunto il limite gratuito di Gemini, riprova più tardi o usa un altro fornitore.")
        self.assertEqual(e.tipo, "limite")
        self.assertAlmostEqual(e.reset, time.time() + 30, delta=5)
        db.set_setting("ai", {**db.get_settings()["ai"], "gemini_pagamento": True})
        self.assertEqual(str(self.errore()), "Hai raggiunto il limite di richieste di Gemini, riprova più tardi o usa un altro fornitore.")

    def test_limite_del_giorno_e_modello_fuori_dal_piano_gratuito(self):
        quota = {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
                 "violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}
        self.g.errore = errore_gemini(429, "RESOURCE_EXHAUSTED", "Quota exceeded.", [quota])
        e = self.errore()
        self.assertGreater(e.reset, time.time() + 60, "il limite del giorno dura fino a mezzanotte del Pacifico")
        self.assertLessEqual(e.reset, time.time() + 86400 + 60)
        self.g.errore = errore_gemini(429, "RESOURCE_EXHAUSTED", "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-4-neon")
        self.assertIn("non è compreso nel piano gratuito di Gemini: scegli un modello Flash", str(self.errore()))

    def test_chiave_non_valida_o_diffusa(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "gemini_key": "AIzaChiaveSbagliata_000000000000000"})
        e = self.errore()
        self.assertEqual((type(e), e.tipo), (ai.NonDisponibile, "chiave"))
        self.assertIn("non è valida o è scaduta", str(e))
        db.set_setting("ai", {**db.get_settings()["ai"], "gemini_key": CHIAVE_GEMINI})
        self.g.errore = errore_gemini(403, "PERMISSION_DENIED", "Your API key was reported as leaked. Please use another API key.")
        self.assertIn("risulta diffusa", str(self.errore()))
        self.g.errore = errore_gemini(401, "UNAUTHENTICATED", "Request had invalid authentication credentials.")
        self.assertEqual(self.errore().tipo, "chiave")

    def test_modello_che_non_c_e_e_servizio(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "tasks": {"tutor": {"provider": "gemini", "model": "gemini-9-ultra"}}})
        e = self.errore()
        self.assertNotIsInstance(e, ai.NonDisponibile, "un modello sbagliato è un problema della richiesta")
        self.assertIn("Il modello «gemini-9-ultra» non è disponibile con la tua chiave", str(e))
        db.set_setting("ai", {**db.get_settings()["ai"], "tasks": {}})
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "gemini", "gemini_model": "gemini-3.8-flash"})
        self.g.errore = errore_gemini(503, "UNAVAILABLE", "The model is overloaded.")
        e = self.errore()
        self.assertEqual(e.tipo, "servizio")
        self.assertIn("Il servizio di Gemini ha un problema (errore 503)", str(e))

    def test_senza_internet(self):
        os.environ["LS_GEMINI_URL"] = aiuti.SPENTO
        e = self.errore()
        self.assertEqual((e.tipo, str(e)), ("rete", "Gemini non è raggiungibile: controlla la connessione a internet."))

    def test_filtri_di_sicurezza(self):
        self.g.blocco_domanda = "SAFETY"
        e = self.errore()
        self.assertNotIsInstance(e, ai.NonDisponibile)
        self.assertEqual(str(e), "Google ha bloccato la domanda con i suoi filtri di sicurezza (motivo: contenuti ritenuti "
                                 "pericolosi). Riformula la domanda o usa un altro fornitore.")
        self.g.blocco_domanda, self.g.blocco_risposta = None, "SPII"
        pezzi = []
        with self.assertRaises(ai.AIError) as e:
            for p in ai.stream("S", [], "domanda", task="tutor"):
                pezzi.append(p)
        self.assertEqual("".join(pezzi), "Risposta di Gemini finta.", "il testo arrivato prima resta")
        self.assertIn("Google ha bloccato la risposta con i suoi filtri di sicurezza (motivo: dati personali sensibili)", str(e.exception))

    def test_messaggi_senza_la_chiave(self):
        self.g.errore = (400, {"error": {"code": 400, "message": f"Bad request for key {CHIAVE_GEMINI}", "status": "INVALID_ARGUMENT"}})
        e = self.errore()
        self.assertNotIn(CHIAVE_GEMINI, str(e))
        self.assertIn("[chiave]", str(e))


class Catena(unittest.TestCase):
    """Il passaggio automatico con più riserve: Claude → Gemini → Ollama, Gemini principale → Ollama, Gemini senza chiave
    saltato, le pause per fornitore. Claude finto che fallisce, Gemini e Ollama finti."""

    @classmethod
    def setUpClass(cls):
        cls.g, cls.o = aiuti.FintoGemini(), aiuti.FintoOllama()

    @classmethod
    def tearDownClass(cls):
        cls.g.ferma()
        cls.o.ferma()

    def setUp(self):
        aiuti.db_nuovo("gemini-catena")
        os.environ["LS_GEMINI_URL"] = self.g.url
        gemini.dimentica()
        self.g.ripristina()
        self.o.richieste.clear()
        ai.riprova_claude()
        self.orig = dict(ai.PROVIDERS)
        self.claude = []

        def claude(*a, **k):
            self.claude.append(1)
            raise ai.NonDisponibile("API Error: Connection error.", "rete")
            yield ""
        ai.PROVIDERS["claude_code"] = claude
        self.imposta(riserve=[{"provider": "gemini", "model": "gemini-3.8-flash"}, {"provider": "ollama", "model": "qwen3.5:9b"}])

    def tearDown(self):
        ai.PROVIDERS.clear()
        ai.PROVIDERS.update(self.orig)
        os.environ["LS_GEMINI_URL"] = aiuti.SPENTO
        ai.riprova_claude()

    def imposta(self, **kw):
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "claude_code", "gemini_key": CHIAVE_GEMINI,
                              "ollama_url": self.o.url, "tasks": {}, **kw})

    def chiedi(self, task="tutor"):
        visto = []
        testo = "".join(ai.stream("S", [], "domanda", task=task, avvisa=visto.append))
        return testo, visto

    def test_claude_poi_gemini(self):
        testo, visto = self.chiedi()
        self.assertEqual(testo, "Risposta di Gemini finta.")
        self.assertEqual(visto[0]["label"], "Risposta di Gemini 3.8 Flash · medio: Claude non era disponibile, manca la connessione a internet")
        self.assertEqual(self.g.ultima()["corpo"]["generationConfig"]["thinkingConfig"]["thinkingLevel"], "medium", "lo sforzo dell'attività")
        self.assertEqual(self.o.richieste, [])
        # la pausa: la domanda dopo salta Claude
        self.chiedi()
        self.assertEqual(len(self.claude), 1)

    def test_claude_poi_gemini_al_limite_poi_ollama(self):
        self.g.errore = errore_gemini(429, "RESOURCE_EXHAUSTED", "Quota exceeded.")
        testo, visto = self.chiedi()
        self.assertEqual(testo, "Risposta locale finta.")
        self.assertEqual(visto[0]["label"], "Risposta di Qwen 3.5 9B (locale): Claude non era disponibile, manca la connessione a "
                                            "internet; Gemini non era disponibile, limite di Gemini raggiunto")
        self.assertEqual(ai.in_pausa("gemini")["tipo"], "limite")
        n = len(self.g.generazioni())
        testo, visto = self.chiedi()
        self.assertEqual(testo, "Risposta locale finta.")
        self.assertEqual(len(self.g.generazioni()), n, "Gemini in pausa: non si riprova a ogni domanda")
        self.assertIn("Gemini non era disponibile, limite di Gemini raggiunto", visto[0]["label"])
        ai.riprova_claude()
        self.assertIsNone(ai.in_pausa("gemini"))

    def test_gemini_principale_poi_ollama(self):
        self.imposta(riserve=[{"provider": "ollama", "model": "qwen3.5:9b"}],
                     tasks={"quiz": {"provider": "gemini", "model": "gemini-3.8-flash", "effort": "high"}})
        self.g.errore = errore_gemini(503, "UNAVAILABLE", "The model is overloaded.")
        testo, visto = self.chiedi("quiz")
        self.assertEqual(testo, "Risposta locale finta.")
        self.assertEqual(visto[0]["label"], "Risposta di Qwen 3.5 9B (locale): Gemini non era disponibile, il servizio di Gemini ha un problema")
        self.assertEqual(self.claude, [], "Claude non c'entra")
        self.assertIsNone(ai.in_pausa("claude_code"))

    def test_gemini_senza_chiave_saltato(self):
        self.imposta(gemini_key="")
        testo, visto = self.chiedi()
        self.assertEqual(testo, "Risposta locale finta.")
        self.assertEqual(visto[0]["label"], "Risposta di Qwen 3.5 9B (locale): Claude non era disponibile, manca la connessione a internet")
        self.assertEqual(self.g.generazioni(), [])

    def test_solo_gemini_di_riserva_che_si_blocca(self):
        self.imposta(riserve=[{"provider": "gemini", "model": "gemini-3.8-flash"}])
        self.g.blocco_domanda = "SAFETY"
        with self.assertRaises(ai.AIError) as e:
            self.chiedi()
        self.assertTrue(str(e.exception).startswith("Claude non è disponibile (manca la connessione a internet) e anche il "
                                                    "modello di riserva non ha risposto. Google ha bloccato la domanda"), str(e.exception))

    def test_riserve_ripulite_e_quelle_di_prima(self):
        self.assertEqual(ai.pulisci_riserve([{"provider": "gemini", "model": "gemini-3.8-flash"}, {"provider": "gemini", "model": "gemini-3.8-flash"},
                                             {"provider": "claude_code", "model": "opus"}, {"provider": "ollama", "model": "rm -rf /"},
                                             {"provider": "ollama", "model": "qwen3.5:4b"}, {"provider": "ollama", "model": "qwen3.5:9b"}, "x"]),
                         [{"provider": "gemini", "model": "gemini-3.8-flash"}, {"provider": "ollama", "model": "qwen3.5:4b"}])
        self.assertEqual(ai.riserve({"riserva": "qwen3.5:9b"}), [{"provider": "ollama", "model": "qwen3.5:9b"}])
        self.assertEqual(ai.riserve({"riserva": "qwen3.5:9b", "riserve": []}), [], "la scelta nuova vale")
        self.assertEqual(ai.riserva({"riserve": [{"provider": "gemini", "model": "gemini-3.8-flash"}, {"provider": "ollama", "model": "qwen3.5:4b"}]}), "qwen3.5:4b")
        st = ai.status()
        self.assertEqual(st["riserva"], {"provider": "gemini", "model": "gemini-3.8-flash", "label": "Gemini 3.8 Flash · medio"})
        self.assertEqual([r["usabile"] for r in st["riserve"]], [True, True])


class DalServer(unittest.TestCase):
    """La copia di prova del server con il Gemini finto: chiave, menu, chat a pezzi, «Ferma», e la chiave che non esce."""

    @classmethod
    def setUpClass(cls):
        cls.g = aiuti.FintoGemini()
        cls.s = aiuti.Server(nome="gemini", ambiente={"LS_GEMINI_URL": cls.g.url, "LS_DEBUG": "1"})
        cls.c = cls.s.post("/api/courses", {"name": "Elettronica"}).json
        cls.scope = f"course:{cls.c['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()
        cls.g.ferma()

    def setUp(self):
        self.g.ripristina()
        self.s.put("/api/settings", {"ai": {"provider": "claude_code", "tasks": {}, "gemini_pagamento": False}})
        self.s.post("/api/ai/riprova", {})

    def con_chiave(self, **tasks):
        r = self.s.post("/api/ai/gemini/prova", {"chiave": CHIAVE_GEMINI}).json
        self.assertTrue(r["ok"], r)
        self.s.put("/api/settings", {"ai": {"tasks": {t: {"provider": "gemini", "model": m} for t, m in tasks.items()}}})

    def chat(self, **extra):
        r = self.s.post("/api/ai/chat", {"scope": extra.pop("scope", self.scope), "message": "Spiegami il diodo", **extra})
        return leggi_sse(r.corpo) if r.stato == 200 else r

    def test_prova_la_chiave_e_rimuovi(self):
        self.s.delete("/api/ai/gemini/chiave")
        r = self.s.post("/api/ai/gemini/prova", {"chiave": "AIzaChiaveSbagliata_000000000000000"}).json
        self.assertEqual((r["ok"], r["salvata"]), (False, False))
        self.assertIn("non è valida", r["motivo"])
        self.assertFalse(self.s.get("/api/bootstrap").json["settings"]["ai"]["has_gemini_key"], "una chiave che non va non si salva")
        r = self.s.post("/api/ai/gemini/prova", {"chiave": "corta"}).json
        self.assertIn("non sembra giusta", r["motivo"])
        r = self.s.post("/api/ai/gemini/prova", {"chiave": "  " + CHIAVE_GEMINI + " "}).json
        self.assertEqual((r["ok"], r["salvata"], r["fine"], r["modelli"]), (True, True, "abcd", 4))
        a = self.s.get("/api/bootstrap").json["settings"]["ai"]
        self.assertEqual((a["has_gemini_key"], a["gemini_key_fine"], a["gemini_key"], a["gemini_model"]), (True, "abcd", "", "gemini-3.8-flash"))
        self.assertTrue(self.s.post("/api/ai/gemini/prova", {}).json["ok"], "senza chiave scritta prova quella salvata")
        self.assertTrue(self.s.get("/api/ai/status").json["has_gemini_key"])
        self.s.delete("/api/ai/gemini/chiave")
        self.assertFalse(self.s.get("/api/bootstrap").json["settings"]["ai"]["has_gemini_key"])
        self.assertFalse(self.s.post("/api/ai/gemini/prova", {}).json["ok"])

    def test_impostazioni_controllate(self):
        self.assertEqual(self.s.put("/api/settings", {"ai": {"gemini_key": "con spazi dentro"}}).stato, 400)
        a = self.s.put("/api/settings", {"ai": {"gemini_model": "../../x", "gemini_pagamento": "sì"}}).json["ai"]
        self.assertEqual((a["gemini_model"], a["gemini_pagamento"]), ("", False))
        a = self.s.put("/api/settings", {"ai": {"gemini_model": "gemini-3.5-flash-lite", "gemini_pagamento": True}}).json["ai"]
        self.assertEqual((a["gemini_model"], a["gemini_pagamento"]), ("gemini-3.5-flash-lite", True))
        self.s.put("/api/settings", {"ai": {"gemini_model": ""}})

    def test_menu_con_i_modelli_di_gemini(self):
        self.s.delete("/api/ai/gemini/chiave")
        m = self.s.get("/api/ai/models").json
        g = next(x for x in m["groups"] if x["provider"] == "gemini")
        self.assertEqual((g["available"], g["choices"], m["gemini"]["has_key"]), (False, [], False))
        self.con_chiave(flashcards="gemini-3.5-flash-lite")
        m = self.s.get("/api/ai/models").json
        g = next(x for x in m["groups"] if x["provider"] == "gemini")
        self.assertTrue(g["available"])
        self.assertEqual([c["label"] for c in g["choices"]], ["Gemini 3.8 Flash", "Gemini 3.5 Flash-Lite", "Gemini 2.5 Flash", "Gemini 4 Neon"])
        t = next(x for x in m["tasks"] if x["id"] == "flashcards")
        self.assertEqual((t["provider"], t["model"], t["effort"], t["label_now"]), ("gemini", "gemini-3.5-flash-lite", "low", "Gemini 3.5 Flash-Lite · basso"))
        self.assertEqual(m["gemini"]["predefinito"], "gemini-3.8-flash")

    def test_chat_a_pezzi_con_il_ragionamento(self):
        self.con_chiave(tutor="gemini-3.8-flash")
        self.g.pensiero = "Penso alla giunzione p-n."
        ev = self.chat()
        tipi = [e["t"] for e in ev]
        self.assertEqual((tipi[0], tipi[-1]), ("start", "done"), ev)
        self.assertEqual(ev[0]["model"], "Gemini 3.8 Flash · medio")
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), "Risposta di Gemini finta.")
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "thinking"), "Penso alla giunzione p-n.")
        conv = self.s.get(f"/api/ai/conversations/{ev[-1]['conversation_id']}").json
        self.assertEqual((conv["messages"][-1]["model"], conv["messages"][-1]["thinking"]), ("Gemini 3.8 Flash · medio", "Penso alla giunzione p-n."))
        # anche l'assistente e le generazioni
        ev = self.chat(scope="global", model={"provider": "gemini", "model": "gemini-4-neon"})
        self.assertEqual(ev[0]["model"], "Gemini 4 Neon · basso")

    def test_limite_e_filtri_dal_server(self):
        self.con_chiave(tutor="gemini-3.8-flash")
        self.g.errore = errore_gemini(429, "RESOURCE_EXHAUSTED", "Quota exceeded.")
        ev = self.chat()
        self.assertEqual(ev[-1]["t"], "error")
        self.assertEqual(ev[-1]["msg"], "Hai raggiunto il limite gratuito di Gemini, riprova più tardi o usa un altro fornitore.")
        self.g.errore, self.g.blocco_domanda = None, "PROHIBITED_CONTENT"
        ev = self.chat()
        self.assertIn("Google ha bloccato la domanda con i suoi filtri di sicurezza (motivo: contenuti vietati)", ev[-1]["msg"])

    def test_riserva_gemini_dal_server(self):
        """Claude finto senza rete: risponde Gemini, e la pagina riceve l'avviso; a metà risposta «Rifai con» Gemini."""
        self.con_chiave()
        r = self.s.put("/api/settings", {"ai": {"riserve": [{"provider": "gemini", "model": "gemini-3.8-flash"}, {"provider": "gemini", "model": "x y"},
                                                             {"provider": "ollama", "model": "qwen3.5:9b"}, {"provider": "ollama", "model": "qwen3.5:4b"}]}}).json
        self.assertEqual(r["ai"]["riserve"], [{"provider": "gemini", "model": "gemini-3.8-flash"}, {"provider": "ollama", "model": "qwen3.5:9b"}])
        self.s.risposta_ai("!!ERRORE API Error: Connection error.")
        ev = self.chat()
        self.assertEqual([e["model"] for e in ev if e["t"] == "riserva"],
                         ["Risposta di Gemini 3.8 Flash · medio: Claude non era disponibile, manca la connessione a internet"])
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), "Risposta di Gemini finta.")
        self.assertEqual(ev[-1]["model"], "Risposta di Gemini 3.8 Flash · medio: Claude non era disponibile, manca la connessione a internet")
        self.assertEqual(ev[-1]["status"]["pausa"]["claude_code"]["tipo"], "rete")
        # Claude che si ferma a metà: «Rifai con» la prima riserva, Gemini
        self.s.post("/api/ai/riprova", {})
        self.s.risposta_ai("!!PARZIALE API Error: Connection error.")
        ev = self.chat()
        self.assertEqual(ev[-1]["t"], "error")
        self.assertEqual(ev[-1]["rifai"], {"provider": "gemini", "model": "gemini-3.8-flash", "label": "Gemini 3.8 Flash · medio"})
        self.s.put("/api/settings", {"ai": {"riserve": []}})

    def test_ferma_interrompe_la_richiesta(self):
        """«Ferma» chiude la connessione della pagina: il server chiude quella con Gemini, che smette di generare."""
        self.con_chiave(tutor="gemini-3.8-flash")
        self.g.risposta, self.g.lento = "parola " * 200, 0.2
        c = http.client.HTTPConnection("127.0.0.1", aiuti.PORTA, timeout=10)
        corpo = json.dumps({"scope": self.scope, "message": "Scrivi tanto"})
        c.request("POST", "/api/ai/chat", corpo, {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{aiuti.PORTA}",
                                                  "Host": f"127.0.0.1:{aiuti.PORTA}", "Sec-Fetch-Site": "same-origin"})
        r = c.getresponse()
        self.assertEqual(r.status, 200)
        letto = b""
        while b'"delta"' not in letto:
            letto += r.read1(4096)
        r.close()                                   # «Ferma»: la pagina chiude la connessione
        c.close()
        self.assertTrue(self.g.chiusa.wait(10), "Gemini ha continuato a generare dopo «Ferma»")

    def allega(self, nome, dati):
        return self.s.chiedi("POST", f"/api/ai/allegati?scope={self.scope.replace(':', '%3A')}", dati=dati,
                             intestazioni={"X-Filename": nome, "Content-Type": "application/octet-stream"}).json

    def test_allegati_e_materiali_interi(self):
        self.con_chiave(tutor="gemini-3.8-flash")
        pdf = aiuti.pdf_di_prova(["Esercizio 1: la corrente nel diodo."])
        a, b = self.allega("foto.png", PNG), self.allega("esercizi.pdf", pdf)
        m = self.s.carica(self.c["id"], "scan.pdf", aiuti.pdf_di_prova([None])).json
        ev = self.chat(attachments=[a["id"], b["id"]], material_ids=[m["id"]])
        self.assertEqual(ev[-1]["t"], "done", ev)
        parti = self.g.ultima()["corpo"]["contents"][-1]["parts"]
        dentro = [p["inlineData"] for p in parti if "inlineData" in p]
        self.assertEqual(sorted(d["mimeType"] for d in dentro), ["application/pdf", "application/pdf", "image/png"])
        self.assertIn(pdf, [base64.b64decode(d["data"]) for d in dentro])
        self.assertEqual(parti[-1], {"text": "Spiegami il diodo"})
        # il messaggio dopo: gli allegati non tornano, l'AI sa solo che c'erano
        self.chat(conversation_id=ev[-1]["conversation_id"])
        corpo = self.g.ultima()["corpo"]
        self.assertFalse(any("inlineData" in p for c in corpo["contents"] for p in c["parts"]))
        self.assertIn("[immagine allegata prima: foto.png]", corpo["contents"][0]["parts"][0]["text"])
        # una GIF: detto prima, senza chiamare Gemini
        n = len(self.g.generazioni())
        r = self.chat(attachments=[self.allega("anim.gif", GIF)["id"]])
        self.assertEqual(r.stato, 400)
        self.assertEqual(r.json["error"], "«anim.gif» è una GIF, che Gemini non legge: toglilo dagli allegati o usa un altro fornitore.")
        self.assertEqual(len(self.g.generazioni()), n)

    def test_compatibilita_risposta_con_tutto(self):
        """Formule, blocchi del tutor, codice e azioni arrivano e si salvano tali e quali (il disegno: test_interfaccia)."""
        self.con_chiave(tutor="gemini-3.8-flash", assistente="gemini-3.8-flash")
        self.g.risposta = aiuti.RISPOSTA_CON_TUTTO
        ev = self.chat()
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), aiuti.RISPOSTA_CON_TUTTO)
        conv = self.s.get(f"/api/ai/conversations/{ev[-1]['conversation_id']}").json
        self.assertEqual(conv["messages"][-1]["content"], aiuti.RISPOSTA_CON_TUTTO)
        # il prompt di sistema del tutor è quello di sempre, con le istruzioni dei blocchi
        sistema = self.g.ultima()["corpo"]["systemInstruction"]["parts"][0]["text"]
        self.assertIn("```grafico", sistema)
        # l'assistente: le azioni dell'agenda nel prompt, lo stato di oggi prima della domanda
        self.chat(scope="global")
        corpo = self.g.ultima()["corpo"]
        self.assertIn("## Azioni nell'app", corpo["systemInstruction"]["parts"][0]["text"])
        self.assertEqual(len(corpo["contents"][-1]["parts"]), 2)
        self.assertEqual(corpo["contents"][-1]["parts"][-1], {"text": "Spiegami il diodo"})

    def test_compatibilita_quiz_flashcard_mappe(self):
        """Il JSON come lo scrive spesso Gemini: dentro ```json, con il LaTeX a barre singole (\\frac non è JSON valido)."""
        self.con_chiave(quiz="gemini-3.8-flash", flashcards="gemini-3.8-flash", mappe="gemini-3.8-flash")
        self.g.risposta = ('Ecco il quiz:\n```json\n{"title": "Quiz", "questions": [{"q": "Quanto vale $\\frac{1}{2}+\\frac{1}{2}$?", '
                           '"options": ["$1$", "$2$"], "answer": 0, "explanation": "Somma di $\\tfrac12$"}]}\n```')
        r = self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": self.c["id"], "n": 1})
        self.assertEqual(r.json["data"]["questions"][0]["q"], "Quanto vale $\\frac{1}{2}+\\frac{1}{2}$?")
        self.assertIn("Crea un quiz", self.g.ultima()["corpo"]["contents"][-1]["parts"][-1]["text"])
        self.g.risposta = ('```json\n{"title": "Diodi", "cards": [{"title": "Tensione di soglia", "front": "Quanto vale $V_\\gamma$?", '
                           '"back": "Circa $0{,}7\\,\\mathrm{V}$", "essence": "Soglia del silicio"}]}\n```')
        r = self.s.post("/api/ai/generate", {"kind": "flashcards", "course_id": self.c["id"], "n": 1})
        self.assertEqual(r.json["data"]["cards"][0]["back"], "Circa $0{,}7\\,\\mathrm{V}$")
        self.g.risposta = '{"title": "Diodo", "children": [{"label": "Giunzione p-n", "note": "$n$ e $p$"}]}'
        r = self.s.post("/api/ai/generate", {"kind": "map", "course_id": self.c["id"]})
        self.assertEqual(r.json["map"]["title"], "Diodo")
        self.assertEqual(len(self.g.generazioni()), 3)

    def test_compatibilita_dispensa_e_cronologia(self):
        self.con_chiave(dispensa="gemini-3.8-flash", tutor="gemini-3.8-flash")
        self.g.risposta = '<dispensa titolo="Il diodo">\n# Il diodo\nLa corrente: $I = I_s(e^{V/V_T}-1)$.\n</dispensa>'
        ev = self.chat(task="dispensa")
        self.assertEqual(ev[0]["task"], "dispensa")
        self.assertIn("Gemini 3.8 Flash", ev[-1]["model"])
        self.g.risposta = "Certo, continuiamo."
        self.chat(conversation_id=ev[-1]["conversation_id"])
        c = self.g.ultima()["corpo"]["contents"]
        self.assertEqual([x["role"] for x in c], ["user", "model", "user"])
        self.assertIn('<dispensa titolo="Il diodo">', c[1]["parts"][0]["text"])
        conv = self.s.get(f"/api/ai/conversations/{ev[-1]['conversation_id']}").json
        self.assertEqual([m["role"] for m in conv["messages"]], ["user", "assistant", "user", "assistant"])

    def test_guida_in_pdf(self):
        """La guida «Collegare Google Gemini» c'è, si scarica e la procedura guidata la propone (ai/models → gemini.guida)."""
        g = self.s.get("/docs/guida-gemini.pdf")
        self.assertEqual(g.stato, 200)
        self.assertTrue(g.corpo.startswith(b"%PDF-"))
        self.assertTrue(self.s.get("/api/ai/models").json["gemini"]["guida"])
        with open(os.path.join(os.path.dirname(ai.__file__), "static", "docs", "guida-gemini.html"), encoding="utf-8") as f:
            html = f.read()
        for url in gemini.LINK.values():          # gli indirizzi della guida sono quelli dell'app
            self.assertIn(f'href="{url}"', html)
        self.assertIn("abbonamento", html)

    def test_la_chiave_non_esce_mai(self):
        """La chiave non arriva mai alla pagina, all'esportazione, al backup scaricato, al registro, ai messaggi."""
        self.con_chiave(tutor="gemini-3.8-flash")
        self.chat()
        self.g.errore = (400, {"error": {"code": 400, "message": f"Bad request {CHIAVE_GEMINI}", "status": "INVALID_ARGUMENT"}})
        errore = self.chat()
        risposte = [self.s.get(p).testo for p in ("/api/ai/status", "/api/ai/models", "/api/bootstrap", "/api/export")]
        risposte.append(self.s.post("/api/ai/gemini/prova", {}).testo)
        risposte.append(json.dumps(errore, ensure_ascii=False))
        for t in risposte:
            self.assertNotIn(CHIAVE_GEMINI, t)
            self.assertNotIn(CHIAVE_GEMINI[:-4], t)
        self.assertNotIn("gemini_key_fine", self.s.get("/api/export").testo, "nell'esportazione nemmeno la fine")
        z = self.s.get("/api/export?formato=zip")
        self.assertNotIn(CHIAVE_GEMINI.encode(), z.corpo)
        for nome in zipfile.ZipFile(io.BytesIO(z.corpo)).namelist():
            self.assertNotIn(CHIAVE_GEMINI.encode(), zipfile.ZipFile(io.BytesIO(z.corpo)).read(nome))
        nome = self.s.post("/api/backups").json["name"]
        b = zipfile.ZipFile(io.BytesIO(self.s.get(f"/api/backups/{nome}").corpo)).read("life-suite.db")
        self.assertNotIn(CHIAVE_GEMINI.encode(), b, "la chiave è nel backup scaricato")
        self.assertIn(CHIAVE_GEMINI, json.dumps(self.s.sql("SELECT value FROM settings WHERE key='ai'")), "resta salvata sul Mac")
        self.s.log.flush()
        with open(os.path.join(self.s.cartella, "server.log"), encoding="utf-8", errors="replace") as f:
            registro = f.read()
        self.assertIn("/api/ai/gemini/prova", registro, "il registro con LS_DEBUG c'è")
        self.assertNotIn(CHIAVE_GEMINI, registro, "la chiave è nel registro del server")


if __name__ == "__main__":
    unittest.main()
