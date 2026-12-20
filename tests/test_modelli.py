"""«Modello per attività»: ogni tipo di richiesta all'AI usa il modello e lo sforzo giusti (predefiniti, scelte salvate,
scelta al volo di una sola richiesta o chat), migrazione dalle impostazioni di prima, Ollama che ignora lo sforzo.
Con il «claude» finto e un'API finta: nessuna chiamata vera."""
import json, os, sqlite3, unittest

import aiuti
from aiuti import leggi_sse
import ai
import db

PREDEFINITI = {"dispensa": ("sonnet", "high"), "tutor": ("sonnet", "medium"), "quiz": ("sonnet", "medium"),
               "mappe": ("sonnet", "low"), "flashcards": ("haiku", "low"), "assistente": ("haiku", "low"),
               "argomenti": ("haiku", "low"), "indici": ("haiku", "low")}


class Risolvi(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("modelli-risolvi")

    def test_predefiniti_di_ogni_attivita(self):
        self.assertEqual(set(db.AI_ATTIVITA), set(PREDEFINITI))
        for t, (m, e) in PREDEFINITI.items():
            r = ai.resolve(t, None, {"provider": "claude_code"})
            self.assertEqual((r["model"], r["effort"]), (m, e), t)
        self.assertEqual(ai.resolve("tutor", None, {"provider": "claude_code"})["label"], "Sonnet · medio")
        self.assertEqual(ai.resolve("dispensa", None, {"provider": "claude_code"})["label"], "Sonnet · alto")

    def test_scelta_salvata_e_scelta_al_volo(self):
        cfg = {"provider": "claude_code", "tasks": {"quiz": {"model": "opus", "effort": "high"}, "mappe": {"model": "haiku"}}}
        self.assertEqual(ai.resolve("quiz", None, cfg)["label"], "Opus · alto")
        self.assertEqual(ai.resolve("mappe", None, cfg)["label"], "Haiku · basso")          # lo sforzo manca: predefinito
        self.assertEqual(ai.resolve("tutor", None, cfg)["label"], "Sonnet · medio")          # un'altra attività non cambia
        r = ai.resolve("quiz", {"model": "haiku"}, cfg)
        self.assertEqual((r["model"], r["effort"]), ("haiku", "high"))                       # al volo: solo il modello
        # valori sbagliati scartati, attività sconosciuta = tutor
        self.assertEqual(ai.resolve("quiz", {"model": "gpt-9", "effort": "enorme"}, cfg)["label"], "Opus · alto")
        self.assertEqual(ai.resolve("boh", None, cfg)["task"], "tutor")
        self.assertEqual(ai.resolve("quiz", "opus", cfg)["label"], "Opus · alto")

    def test_fable_solo_con_l_api(self):
        self.assertEqual(ai.resolve("tutor", {"model": "fable"}, {"provider": "anthropic"})["model"], "fable")
        self.assertEqual(ai.resolve("tutor", {"model": "fable"}, {"provider": "claude_code"})["model"], "opus")

    def test_ollama_predefinito_e_scelte_di_claude_senza_fornitore(self):
        # con Ollama come fornitore predefinito, una scelta di Claude senza fornitore (come quelle salvate prima) non conta
        r = ai.resolve("dispensa", {"model": "opus", "effort": "high"}, {"provider": "ollama", "ollama_model": "llama3.1"})
        self.assertEqual((r["provider"], r["model"], r["effort"], r["label"]), ("ollama", "llama3.1", None, "Llama 3.1 (locale)"))

    def test_pulizia_delle_scelte(self):
        v = db.clean_ai_tasks({"tutor": {"model": "opus", "effort": "x", "altro": 1}, "boh": {"model": "opus"}, "quiz": "opus",
                               "mappe": {"model": "fable", "effort": "low"}, "dispensa": {}})
        self.assertEqual(v, {"tutor": {"model": "opus"}, "mappe": {"model": "fable", "effort": "low"}})
        self.assertEqual(db.clean_ai_tasks(None), {})


class Migrazione(unittest.TestCase):
    def avvia(self, ai_vecchio):
        aiuti.db_nuovo("modelli-migra")
        with db.tx():
            db.conn().execute("DELETE FROM settings WHERE key='ai'")
            if ai_vecchio is not None:
                db.conn().execute("INSERT INTO settings (key, value) VALUES ('ai', ?)", (json.dumps(ai_vecchio),))
        db.init()
        return db.get_settings()["ai"]

    def test_le_scelte_di_prima_diventano_la_chat_del_tutor(self):
        a = self.avvia({"provider": "claude_code", "claude_code_model": "opus", "api_model": "claude-sonnet-5-5", "effort": "high",
                        "api_key": "sk-x"})
        self.assertEqual(a["tasks"], {"tutor": {"model": "opus", "effort": "high"}})
        self.assertEqual((a["claude_code_model"], a["api_model"], a["effort"], a["api_key"]), ("opus", "claude-sonnet-5-5", "high", "sk-x"))
        self.assertEqual(ai.resolve("tutor", None, a)["label"], "Opus · alto")
        self.assertEqual(ai.resolve("quiz", None, a)["label"], "Sonnet · medio")             # gli altri: predefiniti

    def test_con_l_api_conta_il_modello_dell_api(self):
        a = self.avvia({"provider": "anthropic", "claude_code_model": "opus", "api_model": "claude-haiku-5-5", "effort": "low"})
        self.assertEqual(a["tasks"], {"tutor": {"model": "haiku", "effort": "low"}})

    def test_senza_scelte_esplicite_era_opus_medio(self):
        a = self.avvia({"provider": "claude_code", "ollama_url": "http://localhost:11434"})
        self.assertEqual(a["tasks"], {"tutor": {"model": "opus", "effort": "medium"}})

    def test_una_volta_sola_e_senza_impostazioni_si_parte_dai_predefiniti(self):
        a = self.avvia({"provider": "claude_code", "claude_code_model": "opus", "effort": "high"})
        db.set_setting("ai", {**db.get_raw("ai"), "tasks": {}})                                # «Ripristina predefiniti»
        db.init()
        self.assertEqual(db.get_settings()["ai"]["tasks"], {})
        a = self.avvia(None)
        self.assertEqual(a["tasks"], {})
        self.assertEqual(ai.resolve("tutor", None, a)["label"], "Sonnet · medio")

    def test_importazione_pulisce_le_scelte(self):
        self.avvia({"provider": "claude_code"})
        db.import_all({"app": "life-suite", "settings": {"ai": {"tasks": {"quiz": {"model": "opus", "effort": "zzz"}, "x": {}},
                                                                    "provider": "ollama"}}}, "replace")   # «Unisci» tiene le impostazioni che ci sono (D7)
        a = db.get_settings()["ai"]
        self.assertEqual(a["tasks"], {"quiz": {"model": "opus"}})
        self.assertEqual(a["provider"], "claude_code")


class DalServer(unittest.TestCase):
    """Il comando del claude finto (--model, --effort) per ogni percorso della richiesta."""

    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="modelli")
        cls.c = cls.s.post("/api/courses", {"name": "Fisica"}).json
        cls.scope = f"course:{cls.c['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def setUp(self):
        self.s.put("/api/settings", {"ai": {"tasks": {}}})

    def argv(self):
        a = self.s.chiamate_ai()[-1]["argv"]
        return a[a.index("--model") + 1], a[a.index("--effort") + 1]

    def chat(self, scope, **extra):
        self.s.risposta_ai("ok")
        ev = leggi_sse(self.s.post("/api/ai/chat", {"scope": scope, "message": "ciao", **extra}).corpo)
        return ev

    def test_ogni_percorso_ha_la_sua_attivita(self):
        casi = [("assistente", lambda: self.chat("global")), ("tutor", lambda: self.chat(self.scope)),
                ("dispensa", lambda: self.chat(self.scope, task="dispensa")), ("argomenti", lambda: self.chat(self.scope, task="argomenti"))]
        for attivita, chiedi in casi:
            ev = chiedi()
            self.assertEqual(self.argv(), PREDEFINITI[attivita], attivita)
            self.assertEqual((ev[0]["task"], ev[-1]["model"]), (attivita, ai.resolve(attivita, None, {"provider": "claude_code"})["label"]))
        # il campo task non si può usare per scegliere altre attività, né fuori dal tutor
        self.chat(self.scope, task="quiz")
        self.assertEqual(self.argv(), PREDEFINITI["tutor"])
        self.chat("global", task="dispensa")
        self.assertEqual(self.argv(), PREDEFINITI["assistente"])

    def test_generazioni(self):
        casi = {"quiz": '{"title": "Q", "questions": []}', "flashcards": '{"title": "F", "cards": []}',
                "map": '{"title": "M", "children": []}', "card": '{"kind": "domanda", "title": "T", "front": "f", "back": "b"}'}
        for kind, risposta in casi.items():
            self.s.risposta_ai(risposta)
            r = self.s.post("/api/ai/generate", {"kind": kind, "course_id": self.c["id"], "extra": "testo"})
            self.assertEqual(r.stato, 200, (kind, r))
            attesa = {"quiz": "quiz", "flashcards": "flashcards", "map": "mappe", "card": "argomenti"}[kind]
            self.assertEqual(self.argv(), PREDEFINITI[attesa], kind)

    def test_scelte_salvate_e_scelta_al_volo(self):
        self.s.put("/api/settings", {"ai": {"tasks": {"quiz": {"model": "opus", "effort": "high"}, "tutor": {"model": "haiku", "effort": "medium"}}}})
        self.s.risposta_ai('{"title": "Q", "questions": []}')
        self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": self.c["id"]})
        self.assertEqual(self.argv(), ("opus", "high"))
        # al volo: vale solo per quella richiesta
        self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": self.c["id"], "model": {"model": "haiku"}})
        self.assertEqual(self.argv(), ("haiku", "high"))
        self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": self.c["id"]})
        self.assertEqual(self.argv(), ("opus", "high"))
        self.chat(self.scope)
        self.assertEqual(self.argv(), ("haiku", "medium"))
        ev = self.chat(self.scope, model={"model": "opus"})
        self.assertEqual(self.argv(), ("opus", "medium"))
        self.assertEqual(ev[-1]["model"], "Opus · medio")
        self.chat(self.scope)
        self.assertEqual(self.argv(), ("haiku", "medium"))
        self.chat(self.scope, model={"model": "gpt-9", "effort": "enorme"})
        self.assertEqual(self.argv(), ("haiku", "medium"))

    def test_impostazioni_e_menu(self):
        r = self.s.put("/api/settings", {"ai": {"tasks": {"quiz": {"model": "boh"}, "mappe": {"model": "opus", "effort": "high"}}}})
        self.assertEqual(r.json["ai"]["tasks"], {"mappe": {"model": "opus", "effort": "high"}})
        m = self.s.get("/api/ai/models").json
        self.assertEqual([c["id"] for c in m["choices"]], ["haiku", "sonnet", "opus"])
        t = {x["id"]: x for x in m["tasks"]}
        self.assertEqual(set(t), set(PREDEFINITI))
        self.assertEqual((t["mappe"]["model"], t["mappe"]["effort"]), ("opus", "high"))
        self.assertEqual(t["mappe"]["default"], {"provider": "claude_code", "model": "sonnet", "effort": "low"})
        self.assertEqual(t["quiz"]["label_now"], "Sonnet · medio")
        self.assertEqual(self.s.get("/api/ai/status").json["model"], "Sonnet · medio")


class ConOllamaEApi(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("modelli-fornitori")
        self.visto = {}
        prova = self

        def finto(system, history, message, materials=(), cfg=None, snapshot=""):
            prova.visto = dict(cfg)
            yield "ok"
        self._orig = dict(ai.PROVIDERS)
        ai.PROVIDERS.update({"ollama": finto, "anthropic": finto, "claude_code": finto})

    def tearDown(self):
        ai.PROVIDERS.update(self._orig)

    def test_ollama_ignora_modello_e_sforzo_delle_attivita(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "ollama", "ollama_model": "llama3.1",
                              "tasks": {"dispensa": {"model": "opus", "effort": "high"}}})
        "".join(ai.stream("s", [], "m", task="dispensa", override={"model": "opus"}))
        self.assertEqual((self.visto["ollama_model"], self.visto["effort"]), ("llama3.1", "medium"))   # il valore di prima, mai quello dell'attività
        self.assertEqual(ai.resolve("dispensa", None)["effort"], None)

    def test_api_riceve_il_nome_completo(self):
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "anthropic", "tasks": {"quiz": {"model": "opus", "effort": "high"}}})
        "".join(ai.stream("s", [], "m", task="quiz"))
        self.assertEqual((self.visto["api_model"], self.visto["effort"]), ("claude-opus-5-5", "high"))
        "".join(ai.stream("s", [], "m", task="flashcards"))
        self.assertEqual((self.visto["api_model"], self.visto["effort"]), ("claude-haiku-5-5", "low"))


if __name__ == "__main__":
    unittest.main()
