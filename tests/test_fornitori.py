"""Claude e i modelli locali insieme: ogni attività sceglie fornitore e modello (Claude Code, API Anthropic o un modello di
Ollama), anche al volo; i modelli di Ollama vengono dal suo elenco; le impostazioni di prima valgono come prima.
Con il «claude» finto e un Ollama finto (aiuti.FintoOllama): nessuna AI vera, nessun Ollama vero."""
import json, os, unittest

import aiuti
from aiuti import leggi_sse
import ai
import db
import modelli_locali
import pdftesto


class Risolvi(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("fornitori-risolvi")

    def test_ogni_attivita_il_suo_fornitore(self):
        cfg = {"provider": "claude_code", "tasks": {"flashcards": {"provider": "ollama", "model": "qwen3.5:4b"},
                                                    "dispensa": {"provider": "claude_code", "model": "sonnet", "effort": "high"},
                                                    "quiz": {"provider": "anthropic", "model": "fable", "effort": "low"}}}
        r = ai.resolve("flashcards", None, cfg)
        self.assertEqual((r["provider"], r["model"], r["effort"], r["label"]), ("ollama", "qwen3.5:4b", None, "Qwen 3.5 4B (locale)"))
        r = ai.resolve("dispensa", None, cfg)
        self.assertEqual((r["provider"], r["label"]), ("claude_code", "Sonnet · alto"))
        r = ai.resolve("quiz", None, cfg)
        self.assertEqual((r["provider"], r["model"]), ("anthropic", "fable"))           # Fable sì, con l'API
        self.assertEqual(ai.resolve("tutor", None, cfg)["provider"], "claude_code")      # le altre: il predefinito

    def test_scelta_al_volo_da_claude_a_locale_e_viceversa(self):
        cfg = {"provider": "claude_code", "tasks": {"flashcards": {"provider": "ollama", "model": "qwen3.5:4b"}}}
        r = ai.resolve("tutor", {"provider": "ollama", "model": "qwen3.5:9b"}, cfg)
        self.assertEqual((r["provider"], r["model"], r["effort"]), ("ollama", "qwen3.5:9b", None))
        # da locale a Claude: lo sforzo riparte dal predefinito dell'attività
        r = ai.resolve("flashcards", {"provider": "claude_code", "model": "opus"}, cfg)
        self.assertEqual((r["provider"], r["model"], r["effort"]), ("claude_code", "opus", "low"))
        # una scelta al volo di Claude senza fornitore, su un'attività locale, non cambia niente (come prima con Ollama)
        self.assertEqual(ai.resolve("flashcards", {"model": "opus"}, cfg)["provider"], "ollama")
        # nomi di modello non validi scartati
        self.assertEqual(ai.resolve("tutor", {"provider": "ollama", "model": "../x y"}, cfg)["provider"], "claude_code")

    def test_le_impostazioni_di_prima_valgono_come_prima(self):
        # Claude Code con scelte senza fornitore: identiche
        a = {"provider": "claude_code", "tasks": {"quiz": {"model": "opus", "effort": "high"}}}
        self.assertEqual((ai.resolve("quiz", None, a)["provider"], ai.resolve("quiz", None, a)["label"]), ("claude_code", "Opus · alto"))
        # con l'API predefinita le scelte senza fornitore vanno all'API
        a = {"provider": "anthropic", "tasks": {"quiz": {"model": "fable", "effort": "high"}}}
        self.assertEqual((ai.resolve("quiz", None, a)["provider"], ai.resolve("quiz", None, a)["model"]), ("anthropic", "fable"))
        # Ollama predefinito: tutte le attività sul suo modello, le scelte di Claude salvate restano ma non contano
        a = {"provider": "ollama", "ollama_model": "qwen3.5:9b", "tasks": {"quiz": {"model": "opus", "effort": "high"}}}
        for t in db.AI_ATTIVITA:
            r = ai.resolve(t, None, a)
            self.assertEqual((r["provider"], r["model"], r["effort"]), ("ollama", "qwen3.5:9b", None), t)
        # …e una scelta esplicita di Claude per un'attività vale anche con Ollama predefinito
        a["tasks"]["dispensa"] = {"provider": "claude_code", "model": "sonnet", "effort": "high"}
        self.assertEqual(ai.resolve("dispensa", None, a)["label"], "Sonnet · alto")

    def test_pulizia_delle_scelte(self):
        v = db.clean_ai_tasks({"tutor": {"provider": "ollama", "model": "qwen3.5:9b", "effort": "high"},
                               "quiz": {"provider": "ollama", "model": "rm -rf /"},
                               "mappe": {"provider": "ollama"},
                               "dispensa": {"provider": "sconosciuto", "model": "opus", "effort": "low"},
                               "flashcards": {"provider": "anthropic", "model": "haiku", "effort": "low"},
                               "assistente": {"provider": "ollama", "model": ["qwen"]}})
        self.assertEqual(v, {"tutor": {"provider": "ollama", "model": "qwen3.5:9b"},
                             "dispensa": {"model": "opus", "effort": "low"},
                             "flashcards": {"provider": "anthropic", "model": "haiku", "effort": "low"}})

    def test_nomi_dei_modelli_locali(self):
        casi = {"qwen3.5:9b": "Qwen 3.5 9B", "qwen3.5:4b": "Qwen 3.5 4B", "llama3.1": "Llama 3.1", "gemma4:12b": "Gemma 4 12B",
                "llava:latest": "Llava", "mistral": "Mistral", "deepseek-r1:7b": "Deepseek-r1 7B"}
        for n, atteso in casi.items():
            self.assertEqual(modelli_locali.nome_bello(n), atteso, n)

    def test_migrazione_all_avvio_non_cambia_niente(self):
        vecchio = {"provider": "ollama", "ollama_model": "qwen3.5:9b", "ollama_url": "http://127.0.0.1:9",
                   "tasks": {"tutor": {"model": "opus", "effort": "high"}}, "api_key": "sk-x", "effort": "high"}
        with db.tx():
            db.conn().execute("DELETE FROM settings WHERE key='ai'")
            db.conn().execute("INSERT INTO settings (key, value) VALUES ('ai', ?)", (json.dumps(vecchio),))
        db.init()
        a = db.get_raw("ai")
        for k, v in vecchio.items():
            self.assertEqual(a[k], v, k)                                                    # niente di perso
        self.assertEqual(ai.resolve("tutor", None, db.get_settings()["ai"])["label"], "Qwen 3.5 9B (locale)")


class ConOllamaFinto(unittest.TestCase):
    """La copia di prova del server con un Ollama finto: menu, scelte salvate e al volo, richieste al fornitore giusto."""

    @classmethod
    def setUpClass(cls):
        cls.o = aiuti.FintoOllama()
        cls.s = aiuti.Server(nome="fornitori")
        cls.c = cls.s.post("/api/courses", {"name": "Fisica II"}).json
        cls.scope = f"course:{cls.c['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()
        cls.o.ferma()

    def setUp(self):
        self.s.put("/api/settings", {"ai": {"provider": "claude_code", "tasks": {}, "ollama_url": self.o.url}})
        self.o.richieste.clear()
        self.o.risposta = "Risposta locale finta."

    def chat(self, scope, **extra):
        self.s.risposta_ai("Risposta di Claude finta.")
        n = len(self.s.chiamate_ai())
        ev = leggi_sse(self.s.post("/api/ai/chat", {"scope": scope, "message": "Ciao", **extra}).corpo)
        return ev, len(self.s.chiamate_ai()) > n

    def test_menu_con_i_modelli_di_ollama(self):
        m = self.s.get("/api/ai/models").json
        g = {x["provider"]: x for x in m["groups"]}
        self.assertEqual(set(g), {"claude_code", "anthropic", "ollama", "gemini"})
        self.assertFalse(g["gemini"]["available"])                                          # niente chiave di Gemini
        self.assertTrue(g["ollama"]["available"])
        self.assertEqual([(c["id"], c["label"], c["vision"], c["thinking"]) for c in g["ollama"]["choices"]],
                         [("qwen3.5:9b", "Qwen 3.5 9B", True, True), ("qwen3.5:4b", "Qwen 3.5 4B", True, True)])
        self.assertFalse(g["anthropic"]["available"])                                       # niente chiave
        self.assertEqual(m["ollama"]["installed"], ["qwen3.5:9b", "qwen3.5:4b"])
        t = {x["id"]: x for x in m["tasks"]}
        self.assertEqual((t["tutor"]["provider"], t["tutor"]["default"]["provider"]), ("claude_code", "claude_code"))

    def test_ollama_spento_lo_dice(self):
        self.s.put("/api/settings", {"ai": {"ollama_url": aiuti.SPENTO,
                                            "tasks": {"flashcards": {"provider": "ollama", "model": "qwen3.5:4b"}}}})
        m = self.s.get("/api/ai/models").json
        g = {x["provider"]: x for x in m["groups"]}
        self.assertEqual((g["ollama"]["available"], g["ollama"]["choices"], m["ollama"]["running"]), (False, [], False))
        # la scelta resta
        self.assertEqual({x["id"]: x for x in m["tasks"]}["flashcards"]["model"], "qwen3.5:4b")

    def test_capacita_da_api_show_se_i_tag_non_le_danno(self):
        vecchio = aiuti.FintoOllama({"llava:7b": ["completion", "vision"]}, capacita_nei_tag=False)
        try:
            self.s.put("/api/settings", {"ai": {"ollama_url": vecchio.url}})
            c = {x["provider"]: x for x in self.s.get("/api/ai/models").json["groups"]}["ollama"]["choices"]
            self.assertEqual([(x["id"], x["vision"], x["thinking"]) for x in c], [("llava:7b", True, False)])
            self.assertIn("llava:7b", vecchio.mostrati)
        finally:
            vecchio.ferma()

    def test_ogni_attivita_va_al_suo_fornitore(self):
        r = self.s.put("/api/settings", {"ai": {"tasks": {"flashcards": {"provider": "ollama", "model": "qwen3.5:4b"},
                                                          "assistente": {"provider": "ollama", "model": "qwen3.5:9b"}}}})
        self.assertEqual(r.json["ai"]["tasks"]["flashcards"], {"provider": "ollama", "model": "qwen3.5:4b"})
        # flashcard → Ollama, 4B
        self.o.risposta = '{"title": "F", "cards": [{"front": "a", "back": "b"}]}'
        n = len(self.s.chiamate_ai())
        g = self.s.post("/api/ai/generate", {"kind": "flashcards", "course_id": self.c["id"], "extra": "testo"})
        self.assertEqual(g.stato, 200, g)
        self.assertEqual(self.o.ultima()["model"], "qwen3.5:4b")
        self.assertEqual(len(self.s.chiamate_ai()), n, "Claude non è stato chiamato")
        # quiz → Claude
        self.s.risposta_ai('{"title": "Q", "questions": []}')
        k = len(self.o.richieste)
        self.assertEqual(self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": self.c["id"]}).stato, 200)
        self.assertEqual(len(self.o.richieste), k)
        self.assertGreater(len(self.s.chiamate_ai()), n)
        # assistente → Ollama 9B, con l'etichetta nella risposta e nella conversazione salvata
        self.o.risposta = "Risposta locale finta."
        ev, claude = self.chat("global")
        self.assertFalse(claude)
        self.assertEqual(self.o.ultima()["model"], "qwen3.5:9b")
        self.assertEqual(ev[-1]["model"], "Qwen 3.5 9B (locale)")
        cid = ev[-1]["conversation_id"]
        msgs = self.s.get(f"/api/ai/conversations/{cid}").json["messages"]
        self.assertEqual((msgs[-1]["content"], msgs[-1]["model"]), ("Risposta locale finta.", "Qwen 3.5 9B (locale)"))
        # tutor → Claude
        ev, claude = self.chat(self.scope)
        self.assertTrue(claude)
        self.assertEqual(ev[-1]["model"], "Sonnet · medio")

    def test_scelta_al_volo_nella_chat(self):
        ev, claude = self.chat(self.scope, model={"provider": "ollama", "model": "qwen3.5:9b"})
        self.assertFalse(claude)
        self.assertEqual((self.o.ultima()["model"], ev[-1]["model"]), ("qwen3.5:9b", "Qwen 3.5 9B (locale)"))
        # e viceversa: un'attività locale, la chat al volo con Claude
        self.s.put("/api/settings", {"ai": {"tasks": {"tutor": {"provider": "ollama", "model": "qwen3.5:4b"}}}})
        ev, claude = self.chat(self.scope, model={"provider": "claude_code", "model": "opus"})
        self.assertTrue(claude)
        a = self.s.chiamate_ai()[-1]["argv"]
        self.assertEqual((a[a.index("--model") + 1], a[a.index("--effort") + 1], ev[-1]["model"]), ("opus", "medium", "Opus · medio"))
        # il generatore al volo
        self.o.risposta = '{"title": "Q", "questions": []}'
        self.assertEqual(self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": self.c["id"],
                                                          "model": {"provider": "ollama", "model": "qwen3.5:4b"}}).stato, 200)
        self.assertEqual(self.o.ultima()["model"], "qwen3.5:4b")

    def test_allegati_con_un_modello_locale_scelto_per_l_attivita(self):
        senza = aiuti.FintoOllama({"llama3.1": ["completion"]})
        try:
            self.s.put("/api/settings", {"ai": {"ollama_url": senza.url, "tasks": {"tutor": {"provider": "ollama", "model": "llama3.1"}}}})
            png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                                "1f15c4890000000d49444154789c6300010000050001ff0d0a2db40000000049454e44ae426082")
            a = self.s.chiedi("POST", f"/api/ai/allegati?scope={self.scope.replace(':', '%3A')}", dati=png,
                              intestazioni={"X-Filename": "x.png", "Content-Type": "application/octet-stream"}).json
            r = self.s.post("/api/ai/chat", {"scope": self.scope, "message": "Cosa vedi?", "attachments": [a["id"]]})
            self.assertEqual(r.stato, 400)
            self.assertIn("non legge le immagini", r.json["error"])
            # lo stesso allegato con Claude (al volo) passa
            self.s.risposta_ai("Vedo un punto.")
            r = self.s.post("/api/ai/chat", {"scope": self.scope, "message": "Cosa vedi?", "attachments": [a["id"]],
                                             "model": {"provider": "claude_code", "model": "sonnet"}})
            self.assertEqual(r.stato, 200)
        finally:
            senza.ferma()

    def test_stato_dice_il_fornitore_del_tutor(self):
        st = self.s.get("/api/ai/status").json
        self.assertEqual((st["tutor_provider"], st["usa_claude_code"]), ("claude_code", True))
        tutte = {t: {"provider": "ollama", "model": "qwen3.5:9b"} for t in db.AI_ATTIVITA}
        self.s.put("/api/settings", {"ai": {"tasks": tutte}})
        st = self.s.get("/api/ai/status").json
        self.assertEqual((st["tutor_provider"], st["usa_claude_code"], st["model"]), ("ollama", False, "Qwen 3.5 9B (locale)"))


class MotiviDiClaude(unittest.TestCase):
    """Quali errori di Claude fanno passare al modello di riserva (e quali no)."""

    def test_riconoscimento(self):
        casi = {"API Error: Connection error.": "rete", "getaddrinfo ENOTFOUND api.anthropic.com": "rete",
                "fetch failed": "rete", "Claude AI usage limit reached|1765900000": "limite",
                "You've hit your limit · resets 5pm": "limite", "5-hour limit reached ∙ resets 3pm": "limite",
                "Invalid API key · Please run /login": "login", "OAuth token has expired": "login",
                "API Error: 529 {\"type\":\"overloaded_error\"}": "servizio", "API Error: 500 Internal server error": "servizio"}
        for testo, tipo in casi.items():
            e = ai.errore_claude(testo)
            self.assertIsInstance(e, ai.ClaudeNonDisponibile, testo)
            self.assertEqual(e.tipo, tipo, testo)
            self.assertEqual(str(e), testo)                                               # il messaggio resta quello
        for testo in ("Prompt is too long", "File non valido: PDF danneggiato", "Errore di Claude Code",
                      "Could not process image", "messages: text content blocks must be non-empty"):
            e = ai.errore_claude(testo)
            self.assertNotIsInstance(e, ai.ClaudeNonDisponibile, testo)
            self.assertIsInstance(e, ai.AIError)
        # il rate_limit_event «rejected» basta, qualunque sia il testo
        self.assertEqual(ai.errore_claude("errore qualsiasi", limite=True).tipo, "limite")

    def test_pausa(self):
        ai.riprova_claude()
        ora = 1_000_000.0
        ai.segna_pausa("claude_code", ai.ClaudeNonDisponibile("x", "rete"), ora)
        self.assertEqual({p: x["fino"] for p, x in ai.PAUSA.items()}, {"claude_code": ora + 300, "anthropic": ora + 300})
        ai.riprova_claude()
        ai.segna_pausa("claude_code", ai.ClaudeNonDisponibile("x", "limite", ora + 7200), ora)     # fino al reset
        self.assertEqual(list(ai.PAUSA), ["claude_code"])
        self.assertEqual(ai.PAUSA["claude_code"]["fino"], ora + 7200)
        ai.segna_pausa("claude_code", ai.ClaudeNonDisponibile("x", "limite", ora + 99 * 3600), ora)  # mai oltre 5 ore
        self.assertEqual(ai.PAUSA["claude_code"]["fino"], ora + 900)
        ai.riprova_claude()
        self.assertEqual(ai.PAUSA, {})


class RiservaDentro(unittest.TestCase):
    """ai.stream con fornitori finti: Claude Code mancante, il servizio dell'API, i generatori."""

    def setUp(self):
        aiuti.db_nuovo("fornitori-riserva")
        self.o = aiuti.FintoOllama()
        db.set_setting("ai", {**db.get_settings()["ai"], "ollama_url": self.o.url, "riserva": "qwen3.5:9b"})
        ai.riprova_claude()
        modelli_locali.dimentica()
        self._bin = ai.claude_bin

    def tearDown(self):
        ai.claude_bin = self._bin
        ai.riprova_claude()
        self.o.ferma()

    def test_claude_code_mancante(self):
        ai.claude_bin = lambda: None
        visto = []
        testo = "".join(ai.stream("S", [], "domanda", task="tutor", avvisa=visto.append))
        self.assertEqual(testo, "Risposta locale finta.")
        self.assertEqual(visto[0]["label"], "Risposta di Qwen 3.5 9B (locale): Claude non era disponibile, Claude Code non è installato su questo Mac")
        self.assertEqual(self.o.ultima()["model"], "qwen3.5:9b")

    def test_api_in_difficolta_e_generatori(self):
        orig = dict(ai.PROVIDERS)

        def rotto(*a, **k):
            raise ai.ClaudeNonDisponibile("Errore API (529): overloaded", "servizio")
            yield ""
        ai.PROVIDERS["anthropic"] = rotto
        try:
            db.set_setting("ai", {**db.get_settings()["ai"], "provider": "anthropic"})
            self.o.risposta = '{"title": "Quiz", "questions": []}'
            c = db.insert("courses", {"name": "Analisi"})
            self.assertEqual(ai.generate("quiz", c["id"])["title"], "Quiz")             # anche le generazioni
            self.assertEqual(ai.in_pausa("anthropic")["tipo"], "servizio")
            self.assertIsNone(ai.in_pausa("claude_code"))                                # solo l'API
        finally:
            ai.PROVIDERS.update(orig)

    def test_migrazione_del_modello_di_riserva(self):
        def con(raw, url):
            with db.tx():
                db.conn().execute("DELETE FROM settings WHERE key='ai'")
                db.conn().execute("INSERT INTO settings (key, value) VALUES ('ai', ?)", (json.dumps({**raw, "ollama_url": url}),))
            modelli_locali.dimentica()
            ai.migra_riserva()
            return db.get_raw("ai")
        self.assertEqual(con({"provider": "claude_code"}, self.o.url)["riserva"], "qwen3.5:9b")
        self.assertNotIn("riserva", con({"provider": "claude_code"}, aiuti.SPENTO))        # Ollama spento: si decide dopo
        self.assertEqual(con({"riserva": ""}, self.o.url)["riserva"], "")                  # una volta sola: la scelta resta
        altro = aiuti.FintoOllama({"llama3.1": ["completion"]})
        try:
            self.assertEqual(con({"provider": "claude_code"}, altro.url)["riserva"], "")
        finally:
            altro.ferma()


class RiservaDalServer(unittest.TestCase):
    """Il passaggio automatico dalla copia di prova: il claude finto che fallisce, l'Ollama finto che risponde."""

    @classmethod
    def setUpClass(cls):
        cls.o = aiuti.FintoOllama()
        cls.s = aiuti.Server(nome="riserva")
        cls.c = cls.s.post("/api/courses", {"name": "Elettronica"}).json
        cls.scope = f"course:{cls.c['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()
        cls.o.ferma()

    def setUp(self):
        self.s.put("/api/settings", {"ai": {"provider": "claude_code", "tasks": {}, "ollama_url": self.o.url, "riserva": "qwen3.5:9b"}})
        self.s.post("/api/ai/riprova", {})
        self.o.richieste.clear()
        self.o.risposta, self.o.errore = "Risposta locale finta.", None

    def chat(self, claude, **extra):
        self.s.risposta_ai(claude)
        n = len(self.s.chiamate_ai())
        r = self.s.post("/api/ai/chat", {"scope": extra.pop("scope", self.scope), "message": "Spiegami il diodo", **extra})
        return (leggi_sse(r.corpo) if r.stato == 200 else r), len(self.s.chiamate_ai()) - n

    def test_rete_assente_risponde_il_locale_e_poi_la_pausa(self):
        ev, claude = self.chat("!!ERRORE API Error: Connection error.")
        self.assertEqual(claude, 1)
        motivo = "Risposta di Qwen 3.5 9B (locale): Claude non era disponibile, manca la connessione a internet"
        self.assertEqual([e["model"] for e in ev if e["t"] == "riserva"], [motivo])
        self.assertEqual((ev[-1]["t"], ev[-1]["model"]), ("done", motivo))
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), "Risposta locale finta.")
        msgs = self.s.get(f"/api/ai/conversations/{ev[-1]['conversation_id']}").json["messages"]
        self.assertEqual(msgs[-1]["model"], motivo)
        st = ev[-1]["status"]
        self.assertEqual((st["pausa"]["claude_code"]["tipo"], st["pausa"]["anthropic"]["tipo"]), ("rete", "rete"))
        self.assertEqual(st["riserva"], {"provider": "ollama", "model": "qwen3.5:9b", "label": "Qwen 3.5 9B (locale)"})
        # durante la pausa: subito al modello locale, Claude non viene nemmeno provato
        ev, claude = self.chat("Risposta di Claude")
        self.assertEqual(claude, 0)
        self.assertEqual(ev[-1]["model"], motivo)
        # «Riprova Claude adesso»: la pausa finisce e risponde Claude
        self.assertEqual(self.s.post("/api/ai/riprova", {}).json["pausa"], {})
        ev, claude = self.chat("Risposta di Claude")
        self.assertEqual((claude, ev[-1]["model"]), (1, "Sonnet · medio"))

    def test_limite_del_piano_pausa_fino_al_reset(self):
        import time
        reset = int(time.time()) + 2 * 3600
        ev, _ = self.chat(f"!!LIMITE {reset}")
        self.assertIn("limite del piano raggiunto", ev[-1]["model"])
        self.assertEqual(ev[-1]["status"]["pausa"]["claude_code"]["fino"], reset)
        self.assertNotIn("anthropic", ev[-1]["status"]["pausa"])                          # l'API ha i suoi limiti

    def test_errore_della_richiesta_non_cambia_modello(self):
        ev, claude = self.chat("!!ERRORE Prompt is too long")
        self.assertEqual((ev[-1]["t"], ev[-1]["msg"]), ("error", "Prompt is too long"))
        self.assertFalse([e for e in ev if e["t"] == "riserva"])
        self.assertEqual((self.o.richieste, ev[-1]["status"]["pausa"]), ([], {}))

    def test_senza_modello_di_riserva_lo_dice(self):
        self.s.put("/api/settings", {"ai": {"riserva": ""}})
        ev, _ = self.chat("!!ERRORE API Error: Connection error.")
        self.assertEqual(ev[-1]["t"], "error")
        self.assertIn("API Error: Connection error.", ev[-1]["msg"])
        self.assertIn("modello di riserva", ev[-1]["msg"])
        self.assertEqual(self.o.richieste, [])
        # e senza riserva la pausa non ferma Claude: la domanda dopo prova di nuovo
        ev, claude = self.chat("Eccomi")
        self.assertEqual((claude, ev[-1]["t"]), (1, "done"))
        self.assertEqual(ev[-1]["status"]["pausa"], {}, "Claude ha risposto: la pausa finisce")

    def test_allegati_che_il_locale_non_legge(self):
        pdf = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
        a = self.s.chiedi("POST", f"/api/ai/allegati?scope={self.scope.replace(':', '%3A')}", dati=pdf,
                          intestazioni={"X-Filename": "esercizi.pdf", "Content-Type": "application/octet-stream"}).json
        ev, _ = self.chat("!!ERRORE API Error: Connection error.", attachments=[a["id"]])
        self.assertEqual(ev[-1]["t"], "error")
        self.assertIn("non può leggere gli allegati", ev[-1]["msg"])
        self.assertIn("PDF", ev[-1]["msg"])
        self.assertEqual(self.o.richieste, [])

    def test_a_meta_risposta_si_offre_rifai(self):
        ev, _ = self.chat("!!PARZIALE" + "Prima parte. " * 4)
        self.assertEqual(ev[-1]["t"], "error")
        self.assertEqual(ev[-1]["rifai"], {"provider": "ollama", "model": "qwen3.5:9b", "label": "Qwen 3.5 9B (locale)"})
        self.assertFalse([e for e in ev if e["t"] == "riserva"])
        self.assertEqual(self.o.richieste, [], "a metà non si cambia modello da soli")
        # «Rifai»: la stessa domanda al modello locale (scelta al volo)
        ev, claude = self.chat("non usato", model={"provider": "ollama", "model": "qwen3.5:9b"})
        self.assertEqual((claude, ev[-1]["model"]), (0, "Qwen 3.5 9B (locale)"))

    def test_anche_il_locale_non_risponde(self):
        self.s.put("/api/settings", {"ai": {"ollama_url": aiuti.SPENTO}})
        ev, _ = self.chat("!!ERRORE fetch failed")
        self.assertEqual(ev[-1]["t"], "error")
        self.assertIn("anche il modello di riserva non ha risposto", ev[-1]["msg"])

    def test_generazioni_e_assistente(self):
        self.s.risposta_ai("!!ERRORE API Error: Connection error.")
        self.o.risposta = '{"title": "F", "cards": [{"front": "a", "back": "b"}]}'
        r = self.s.post("/api/ai/generate", {"kind": "flashcards", "course_id": self.c["id"], "extra": "x"})
        self.assertEqual((r.stato, r.json["data"]["title"]), (200, "F"))
        self.o.risposta = "Ecco la tua giornata."
        ev, claude = self.chat("Ciao", scope="global")
        self.assertEqual(claude, 0)                                                       # già in pausa
        self.assertIn("Qwen 3.5 9B (locale)", ev[-1]["model"])

    def test_impostazione(self):
        self.assertEqual(self.s.put("/api/settings", {"ai": {"riserva": "qwen3.5:4b"}}).json["ai"]["riserva"], "qwen3.5:4b")
        self.assertEqual(self.s.put("/api/settings", {"ai": {"riserva": "x; rm -rf"}}).json["ai"]["riserva"], "")
        self.assertEqual(self.s.put("/api/settings", {"ai": {"riserva": None}}).json["ai"]["riserva"], "")


class Ragionamento(unittest.TestCase):
    """Il ragionamento dei modelli locali: acceso o spento per attività, mai nel testo della risposta, salvato a parte."""

    def test_acceso_e_spento_per_attivita(self):
        cfg = {"provider": "claude_code", "tasks": {t: {"provider": "ollama", "model": "qwen3.5:9b"} for t in db.AI_ATTIVITA}}
        atteso = {"tutor": True, "quiz": True, "dispensa": True, "flashcards": False, "assistente": False, "mappe": False,
                  "argomenti": False, "indici": False}
        self.assertEqual({t: ai.resolve(t, None, cfg)["think"] for t in db.AI_ATTIVITA}, atteso)
        cfg["tasks"]["tutor"]["think"] = False                                            # la riga lo spegne
        self.assertFalse(ai.resolve("tutor", None, cfg)["think"])
        # al volo: il modello cambia, il ragionamento della riga resta
        self.assertFalse(ai.resolve("tutor", {"provider": "ollama", "model": "qwen3.5:4b"}, cfg)["think"])
        # da una riga di Claude a un modello locale al volo: quello dell'attività
        self.assertTrue(ai.resolve("quiz", {"provider": "ollama", "model": "qwen3.5:4b"}, {"provider": "claude_code"})["think"])
        self.assertIsNone(ai.resolve("tutor", None, {"provider": "claude_code"})["think"])     # Claude: non c'entra
        self.assertEqual(db.clean_ai_tasks({"tutor": {"provider": "ollama", "model": "a", "think": "sì"}})["tutor"],
                         {"provider": "ollama", "model": "a"})

    def test_think_nel_testo_e_modelli_senza_ragionamento(self):
        o = aiuti.FintoOllama({"qwen3.5:9b": ["completion", "thinking"], "llama3.1": ["completion"]})
        try:
            p = []
            cfg = {"ollama_url": o.url, "ollama_model": "qwen3.5:9b", "ollama_think": True, "_pensiero": p.append}
            o.risposta = "<think>\nCalcolo la corrente: I = V/R.</think>\n\nLa corrente è 2 A."
            self.assertEqual("".join(ai.stream_ollama("S", [], "x", (), cfg)), "La corrente è 2 A.")
            self.assertEqual("".join(p).strip(), "Calcolo la corrente: I = V/R.")
            self.assertIs(o.ultima()["think"], True)
            o.risposta = "ok"                                                             # più corta di «<think>»
            self.assertEqual("".join(ai.stream_ollama("S", [], "x", (), cfg)), "ok")
            "".join(ai.stream_ollama("S", [], "x", (), {**cfg, "ollama_model": "llama3.1"}))
            self.assertNotIn("think", o.ultima(), "a un modello che non ragiona non si chiede")
            "".join(ai.stream_ollama("S", [], "x", (), {**cfg, "ollama_think": False}))
            self.assertIs(o.ultima()["think"], False)
        finally:
            o.ferma()


class RagionamentoDalServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.o = aiuti.FintoOllama()
        cls.s = aiuti.Server(nome="ragionamento")
        cls.c = cls.s.post("/api/courses", {"name": "Fisica II"}).json
        cls.scope = f"course:{cls.c['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()
        cls.o.ferma()

    def setUp(self):
        self.s.put("/api/settings", {"ai": {"provider": "claude_code", "ollama_url": self.o.url, "riserva": "qwen3.5:9b",
                                            "tasks": {"tutor": {"provider": "ollama", "model": "qwen3.5:9b"},
                                                      "flashcards": {"provider": "ollama", "model": "qwen3.5:4b"}}}})
        self.s.post("/api/ai/riprova", {})
        self.o.pensiero = "Il campo di una carica puntiforme va come 1/r^2, quindi raddoppiando r diventa un quarto."
        self.o.risposta = "Diventa un quarto."

    def test_chat_con_il_ragionamento(self):
        ev = leggi_sse(self.s.post("/api/ai/chat", {"scope": self.scope, "message": "Se raddoppio r?"}).corpo)
        self.assertIs(self.o.ultima()["think"], True)
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "thinking"), self.o.pensiero)
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), "Diventa un quarto.")
        cid = ev[-1]["conversation_id"]
        m = self.s.get(f"/api/ai/conversations/{cid}").json["messages"]
        self.assertEqual((m[-1]["content"], m[-1]["thinking"], m[0]["thinking"]), ("Diventa un quarto.", self.o.pensiero, None))
        # nel cestino e ritorno, e nell'esportazione, il ragionamento resta
        tid = self.s.delete(f"/api/ai/conversations/{cid}").json["trash_id"]
        self.assertEqual(self.s.post(f"/api/trash/{tid}/restore").stato, 200)
        self.assertEqual(self.s.get(f"/api/ai/conversations/{cid}").json["messages"][-1]["thinking"], self.o.pensiero)
        esportati = self.s.get("/api/export").json["chats"]
        self.assertIn(self.o.pensiero, [x.get("thinking") for x in esportati])

    def test_spento_per_le_flashcard_e_dalla_riga(self):
        self.o.risposta = '{"title": "F", "cards": [{"front": "a", "back": "b"}]}'
        self.assertEqual(self.s.post("/api/ai/generate", {"kind": "flashcards", "course_id": self.c["id"], "extra": "x"}).stato, 200)
        self.assertIs(self.o.ultima()["think"], False)
        self.s.put("/api/settings", {"ai": {"tasks": {"tutor": {"provider": "ollama", "model": "qwen3.5:9b", "think": False}}}})
        self.o.risposta = "Diventa un quarto."
        ev = leggi_sse(self.s.post("/api/ai/chat", {"scope": self.scope, "message": "Se raddoppio r?"}).corpo)
        self.assertIs(self.o.ultima()["think"], False)
        self.assertFalse([e for e in ev if e["t"] == "thinking"])

    def test_anche_con_il_modello_di_riserva(self):
        self.s.put("/api/settings", {"ai": {"tasks": {}}})                                   # il tutor torna a Claude
        self.s.risposta_ai("!!ERRORE API Error: Connection error.")
        ev = leggi_sse(self.s.post("/api/ai/chat", {"scope": self.scope, "message": "Se raddoppio r?"}).corpo)
        self.assertIs(self.o.ultima()["think"], True)
        self.assertTrue([e for e in ev if e["t"] == "thinking"])
        self.assertIn("Claude non era disponibile", ev[-1]["model"])


class TestoDeiPdf(unittest.TestCase):
    """I PDF per i modelli locali: il testo con il numero di pagina (PDFKit), le scansioni riconosciute."""

    def setUp(self):
        self.d = aiuti.nuova_cartella("pdf")

    def scrivi(self, nome, dati):
        p = os.path.join(self.d, nome)
        with open(p, "wb") as f:
            f.write(dati)
        return p

    def test_testo_con_le_pagine(self):
        p = self.scrivi("ohm.pdf", aiuti.pdf_di_prova(["Legge di Ohm: V = R I, la tensione e la corrente.", None,
                                                       "Il diodo conduce in un solo verso."]))
        t, problema = pdftesto.testo(p)
        self.assertIsNone(problema)
        self.assertIn("[pagina 1]\nLegge di Ohm: V = R I", t)
        self.assertIn("[pagina 2] (senza testo", t)                                         # una figura: segnata
        self.assertIn("[pagina 3]\nIl diodo conduce", t)

    def test_scansione_e_file_rotti(self):
        self.assertEqual(pdftesto.testo(self.scrivi("scan.pdf", aiuti.pdf_di_prova([None, None]))),
                         ("", "è una scansione senza testo (solo immagini)"))
        self.assertEqual(pdftesto.testo(self.scrivi("rotto.pdf", b"non sono un pdf"))[1], "non si riesce ad aprire")
        self.assertEqual(pdftesto.testo(os.path.join(self.d, "manca.pdf"))[1], "non si riesce ad aprire")

    def test_ricordato_finche_il_file_non_cambia(self):
        p = self.scrivi("a.pdf", aiuti.pdf_di_prova(["Prima versione del testo, abbastanza lunga."]))
        orig, chiamate = pdftesto.subprocess.run, []
        pdftesto.subprocess.run = lambda *a, **k: (chiamate.append(1), orig(*a, **k))[1]
        try:
            pdftesto.testo(p)
            pdftesto.testo(p)
            self.assertEqual(len(chiamate), 1)
            os.utime(p, ns=(1, 1))                                                          # il file cambia
            pdftesto.testo(p)
            self.assertEqual(len(chiamate), 2)
        finally:
            pdftesto.subprocess.run = orig


class Contesto(unittest.TestCase):
    """num_ctx e il taglio dei materiali (B12): niente più prompt tagliati in silenzio."""

    def test_tetto_per_ram_e_modello(self):
        o = aiuti.FintoOllama({"grande:9b": ["completion"], "corto:1b": ["completion"]}, contesto=262144)
        try:
            cfg = {"ollama_url": o.url}
            modelli_locali.dimentica()
            ai.modelli_locali.elenco(cfg)
            modelli_locali._ELENCO[o.url][1]["modelli"][0]["dimensione"] = 7_600_000_000         # come qwen3.5:9b
            self.assertEqual(modelli_locali.tetto(cfg, "grande:9b", ram=16), 32768)
            self.assertEqual(modelli_locali.tetto(cfg, "corto:1b", ram=16), 65536)
            self.assertEqual(modelli_locali.tetto(cfg, "grande:9b", ram=8), 8192)
            self.assertEqual(modelli_locali.tetto(cfg, "grande:9b", ram=64), 131072)
            o.contesto = 8192
            modelli_locali._CONTESTO.clear()
            self.assertEqual(modelli_locali.tetto(cfg, "corto:1b", ram=16), 8192)               # il massimo del modello
            self.assertEqual(modelli_locali.tetto({"ollama_url": aiuti.SPENTO}, "x", ram=16), 16384)   # sconosciuto: prudente
        finally:
            o.ferma()
            modelli_locali.dimentica()
        self.assertEqual([modelli_locali.gradino(t, 32768) for t in (100, 8192, 8193, 20000, 99999)],
                         [8192, 8192, 16384, 32768, 32768])

    def test_adatta(self):
        pezzi = [{"titolo": "Vecchio", "testo": "v" * 5000, "quando": "2026-01-01"},
                 {"titolo": "Nuovo", "testo": "n" * 5000, "quando": "2026-12-01"},
                 {"titolo": "Medio", "testo": "m" * 5000, "quando": "2026-06-01"}]
        storia = [{"role": "user", "content": "d" * 1000}, {"role": "assistant", "content": "r" * 1000},
                  {"role": "user", "content": "d2"}, {"role": "assistant", "content": "r2"}]
        # tutto ci sta: niente tolto
        p, h, tolti, acc, m = ai.adatta(1000, pezzi, storia, 100_000)
        self.assertEqual((len(p), len(h), tolti, acc, m), (3, 4, [], [], 0))
        # prima i materiali meno recenti, nell'ordine di prima
        p, h, tolti, acc, m = ai.adatta(1000, pezzi, storia, 13_000)
        self.assertEqual(([x["titolo"] for x in p], tolti, m), (["Nuovo"], ["Vecchio", "Medio"], 0))
        # poi i messaggi vecchi, ripartendo da una domanda
        p, h, tolti, acc, m = ai.adatta(1000, pezzi, storia, 6_100)
        self.assertEqual(([x["titolo"] for x in p], [x["content"] for x in h], acc, m), (["Nuovo"], ["d2", "r2"], [], 2))
        # infine si accorcia l'ultimo materiale (la domanda e il sistema restano interi)
        p, h, tolti, acc, m = ai.adatta(1000, pezzi, storia, 5_500)
        self.assertEqual((h, acc, m), ([], ["Nuovo"], 4))
        self.assertLessEqual(1000 + len(p[0]["testo"]), 5_500 + 80)
        self.assertIn("tagliato per stare nel contesto", p[0]["testo"])


class PdfEContestoDalServer(unittest.TestCase):
    """Dal server: i PDF scelti o allegati arrivano al modello locale come testo, le scansioni no (con un avviso), num_ctx
    e keep_alive nella richiesta, i materiali tolti per il contesto detti nella risposta."""

    @classmethod
    def setUpClass(cls):
        cls.o = aiuti.FintoOllama(contesto=16384)
        cls.s = aiuti.Server(nome="pdf-locali")
        cls.c = cls.s.post("/api/courses", {"name": "Elettrotecnica"}).json
        cls.scope = f"course:{cls.c['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()
        cls.o.ferma()

    def setUp(self):
        self.s.put("/api/settings", {"ai": {"ollama_url": self.o.url, "ollama_keep_alive": "5m",
                                            "tasks": {"tutor": {"provider": "ollama", "model": "qwen3.5:9b", "think": False}}}})
        self.o.risposta = "Risposta locale finta."

    def allega(self, nome, dati):
        return self.s.chiedi("POST", f"/api/ai/allegati?scope={self.scope.replace(':', '%3A')}", dati=dati,
                             intestazioni={"X-Filename": nome, "Content-Type": "application/octet-stream"}).json

    def chat(self, **extra):
        r = self.s.post("/api/ai/chat", {"scope": self.scope, "message": "Riassumi", **extra})
        return leggi_sse(r.corpo) if r.stato == 200 else r

    def test_pdf_tra_i_materiali_e_allegato(self):
        m = self.s.carica(self.c["id"], "ohm.pdf", aiuti.pdf_di_prova(["Legge di Ohm: V = R I spiegata bene.", "Seconda pagina sul diodo."])).json
        ev = self.chat(material_ids=[m["id"]])
        corpo = self.o.ultima()
        u = corpo["messages"][-1]["content"]
        self.assertIn('tipo="PDF"', u)
        self.assertIn("[pagina 1]\nLegge di Ohm: V = R I spiegata bene.", u)
        self.assertIn("[pagina 2]\nSeconda pagina sul diodo.", u)
        self.assertEqual((corpo["options"]["num_ctx"], corpo["keep_alive"]), (8192, "5m"))   # piccolo: il primo gradino
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), "Risposta locale finta.")
        # lo stesso come allegato
        a = self.allega("esercizi.pdf", aiuti.pdf_di_prova(["Esercizio 1: calcola la corrente nel circuito."]))
        ev = self.chat(attachments=[a["id"]])
        self.assertEqual(ev[-1]["t"], "done")
        self.assertIn("Esercizio 1: calcola la corrente", self.o.ultima()["messages"][-1]["content"])

    def test_scansioni(self):
        a = self.allega("scan.pdf", aiuti.pdf_di_prova([None]))
        r = self.chat(attachments=[a["id"]])
        self.assertEqual(r.stato, 400)
        self.assertIn("«scan.pdf» è una scansione senza testo", r.json["error"])
        # tra i materiali scelti: la risposta arriva, con l'avviso
        m = self.s.carica(self.c["id"], "appunti-scansionati.pdf", aiuti.pdf_di_prova([None, None])).json
        ev = self.chat(material_ids=[m["id"]])
        testo = "".join(e["text"] for e in ev if e["t"] == "delta")
        self.assertTrue(testo.endswith("_(Non ho potuto leggere «appunti-scansionati»: è una scansione senza testo (solo immagini).)_"), testo)
        self.assertIn("Materiali che non hai potuto leggere", self.o.ultima()["messages"][-1]["content"])

    def test_materiali_troppo_lunghi_tolti_e_detti(self):
        ids = []
        for i, nome in enumerate(("vecchio.md", "medio.md", "nuovo.md")):
            m = self.s.carica(self.c["id"], nome, (nome[:-3] + " ") * 3000).json               # ~20.000 caratteri ciascuno
            self.s.sql("UPDATE materials SET created_at=? WHERE id=?", (f"2026-0{i + 1}-01T10:00:00", m["id"]))
            ids.append(m["id"])
        ev = self.chat(material_ids=ids)
        u = self.o.ultima()
        testo = "".join(e["text"] for e in ev if e["t"] == "delta")
        self.assertIn("Per stare nel contesto del modello locale (16.384 token) ho tolto «vecchio» e «medio».", testo)
        self.assertNotIn("vecchio vecchio", u["messages"][-1]["content"])
        self.assertIn("nuovo nuovo", u["messages"][-1]["content"])
        self.assertEqual(u["options"]["num_ctx"], 16384)
        tot = sum(len(x["content"]) for x in u["messages"])
        self.assertLessEqual(tot // 3 + 4096, 16384, "il prompt sta nel contesto chiesto")

    def test_tieni_il_modello_in_memoria(self):
        for v, atteso in (("0", 0), ("30m", "30m"), ("boh", "5m")):
            r = self.s.put("/api/settings", {"ai": {"ollama_keep_alive": v}})
            self.assertEqual(r.json["ai"]["ollama_keep_alive"], v if v != "boh" else "5m")
            self.chat()
            self.assertEqual(self.o.ultima()["keep_alive"], atteso, v)


if __name__ == "__main__":
    unittest.main()
