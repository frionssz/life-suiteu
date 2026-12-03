"""Cronologia delle chat: più conversazioni per esame e per l'Assistente AI (tabella conversations, chats.conversation_id).
Migrazione da un database di prima, conversazioni separate, cestino e ripristino, esportazione andata e ritorno, e (con
la copia del server) il contesto giusto quando si cambia conversazione."""
import json, os, sqlite3, unittest

import aiuti
from aiuti import leggi_sse
import db


def conta(t, where="", params=()):
    return db.conn().execute(f"SELECT COUNT(*) FROM {t}" + (f" WHERE {where}" if where else ""), params).fetchone()[0]


class Titolo(unittest.TestCase):
    def test_titolo_dalla_prima_domanda(self):
        self.assertEqual(db.titolo_da_domanda("Spiegami le **derivate**"), "Spiegami le derivate")
        lungo = db.titolo_da_domanda("Mi spieghi per bene come si calcola il flusso del campo elettrico attraverso una superficie chiusa?")
        self.assertLessEqual(len(lungo), db.TITOLO_MAX + 1)
        self.assertTrue(lungo.endswith("…"))
        self.assertFalse(lungo[:-1].endswith(" "))
        # gli allegati (codice del laboratorio, scena di fisica) non finiscono nel titolo
        t = db.titolo_da_domanda("Perché non va?\n\n<laboratorio-codice>\nprint(1/0)\n</laboratorio-codice>")
        self.assertEqual(t, "Perché non va?")
        self.assertEqual(db.titolo_da_domanda("<laboratorio-fisica>scena</laboratorio-fisica>"), "Conversazione")
        self.assertEqual(db.titolo_da_domanda("   "), "Conversazione")


class MigrazioneDaDatabaseVecchio(unittest.TestCase):
    """Un database di prima della cronologia: una sola conversazione per scope e le chat chiuse con «Nuova chat» nel
    cestino (tipo «chat»)."""
    VECCHIO = """
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE courses (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT, professor TEXT, cfu INTEGER,
      color TEXT, semester TEXT, exam_date TEXT, notes TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE materials (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, topic_id TEXT, title TEXT, filename TEXT,
      stored TEXT, mime TEXT, size INTEGER, created_at TEXT, updated_at TEXT, folder_id TEXT, origin TEXT, source_key TEXT,
      sha256 TEXT);
    CREATE TABLE chats (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT);
    CREATE TABLE trash (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT, label TEXT,
      payload TEXT NOT NULL, deleted_at TEXT);
    """
    MESSAGGI = [("course:fis", "user", "Che cos'è il **lavoro**?", "2026-11-20T10:00:00"),
                ("course:fis", "assistant", 'Ecco una dispensa.\n<dispensa titolo="Lavoro ed energia">\n# Lavoro\n</dispensa>', "2026-11-20T10:01:00"),
                ("global", "user", "Cosa ho oggi?", "2026-11-21T08:00:00"),
                ("global", "assistant", "Niente in agenda.", "2026-11-21T08:00:05"),
                ("course:ana", "user", "Integrali doppi", "2026-11-22T09:00:00"),
                ("course:ana", "assistant", "Fubini…", "2026-11-22T09:00:10"),
                ("course:fis", "user", "E la potenza?", "2026-11-23T11:00:00"),
                ("course:fis", "assistant", "P = L/t", "2026-11-23T11:00:09")]

    def setUp(self):
        self.d = aiuti.db_nuovo("conv-migrazione")
        db._local.conn.close()
        db._local.conn = None
        for x in ("", "-wal", "-shm"):
            if os.path.exists(db.DB_PATH + x):
                os.remove(db.DB_PATH + x)
        c = sqlite3.connect(db.DB_PATH)
        c.executescript(self.VECCHIO)
        c.execute("INSERT INTO courses (id,name) VALUES ('fis','Fisica 1'), ('ana','Analisi 2')")
        c.execute("INSERT INTO materials (id,course_id,title,filename,stored,mime,origin) VALUES "
                  "('m1','fis','Lavoro ed energia','Lavoro.pdf','fis/x.pdf','application/pdf','tutor')")
        c.executemany("INSERT INTO chats (scope,role,content,created_at) VALUES (?,?,?,?)", self.MESSAGGI)
        vecchie = [("global", [("user", "Domanda vecchia all'assistente", "2026-10-01T10:00:00"), ("assistant", "Risposta vecchia", "2026-10-01T10:00:03")]),
                   ("course:fis", [("user", "Vecchia domanda di fisica", "2026-10-05T10:00:00"), ("assistant", "Vecchia risposta", "2026-10-05T10:00:04")]),
                   ("course:sparito", [("user", "Esame eliminato per sempre", "2026-09-01T10:00:00")])]
        for scope, msgs in vecchie:
            payload = {"rows": [], "relink": [], "chats": [{"scope": scope, "role": r, "content": t, "created_at": w} for r, t, w in msgs], "files": []}
            c.execute("INSERT INTO trash (kind,item_id,label,payload,deleted_at) VALUES ('chat',?,?,?,'2026-10-10T10:00:00')",
                      (scope, "Tutor", json.dumps(payload)))
        c.commit()
        c.close()
        db.init()

    def test_una_conversazione_per_scope_senza_perdere_messaggi(self):
        self.assertEqual(conta("chats", "conversation_id IS NULL"), 0)
        # gli 8 messaggi di prima + i 4 delle due chat del cestino ripristinate (quella dell'esame sparito resta lì)
        self.assertEqual(conta("chats"), 12)
        prima = db.conv_list("course:fis")
        # la conversazione di adesso (la più recente) e quella vecchia del cestino: separate
        self.assertEqual([c["title"] for c in prima], ["Che cos'è il lavoro?", "Vecchia domanda di fisica"])
        self.assertEqual([c["messages"] for c in prima], [4, 2])
        self.assertEqual((prima[0]["created_at"], prima[0]["updated_at"]), ("2026-11-20T10:00:00", "2026-11-23T11:00:09"))
        msgs = db.conv_messages(prima[0]["id"], 50)
        self.assertEqual([m["content"] for m in msgs], [t for s, r, t, w in self.MESSAGGI if s == "course:fis"])
        self.assertEqual([c["title"] for c in db.conv_list("global")], ["Cosa ho oggi?", "Domanda vecchia all'assistente"])
        self.assertEqual([c["title"] for c in db.conv_list("course:ana")], ["Integrali doppi"])
        # si riapre quella di adesso, come prima
        self.assertEqual(db.chat_history("global")[-1]["content"], "Niente in agenda.")

    def test_cestino_e_backup(self):
        voci = db.list_trash()
        self.assertEqual(len(voci), 1, "resta solo la chat dell'esame che non c'è più")
        self.assertIn("course:sparito", json.dumps(json.loads(db.conn().execute("SELECT payload FROM trash").fetchone()[0])))
        backup = [b for b in os.listdir(db.BACKUPS) if b.startswith("prima-delle-conversazioni-")]
        self.assertEqual(len(backup), 1)

    def test_seconda_volta_non_cambia_niente(self):
        prima = (conta("conversations"), conta("chats"), conta("trash"))
        n_backup = len(os.listdir(db.BACKUPS))
        db.init()
        self.assertEqual((conta("conversations"), conta("chats"), conta("trash")), prima)
        self.assertEqual(len(os.listdir(db.BACKUPS)), n_backup, "nessun backup se non c'è niente da migrare")

    def test_dispensa_collegata_alla_sua_conversazione(self):
        conv = db.conv_list("course:fis")[0]
        self.assertEqual(db.get_row("materials", "m1")["conversation_id"], conv["id"])

    def test_colonne_e_tabella_nuove(self):
        have = {r["name"] for r in db.conn().execute("PRAGMA table_info(chats)")}
        self.assertIn("conversation_id", have)
        have = {r["name"] for r in db.conn().execute("PRAGMA table_info(materials)")}
        self.assertIn("conversation_id", have)


class ConversazioniNelDatabase(unittest.TestCase):
    def setUp(self):
        self.d = aiuti.db_nuovo("conv")
        self.fis = db.insert("courses", {"name": "Fisica"})
        self.ana = db.insert("courses", {"name": "Analisi"})
        self.a = db.conv_create(f"course:{self.fis['id']}", "Prima domanda di fisica")
        db.conv_add(self.a["id"], "user", "Prima domanda di fisica")
        db.conv_add(self.a["id"], "assistant", "Il campo elettrico è…")
        self.b = db.conv_create(f"course:{self.fis['id']}", "Seconda conversazione")
        db.conv_add(self.b["id"], "user", "Seconda conversazione")
        db.conv_add(self.b["id"], "assistant", "Va bene")
        self.c = db.conv_create(f"course:{self.ana['id']}", "Analisi")
        db.conv_add(self.c["id"], "user", "Il campo di esistenza")

    def test_separate_per_esame(self):
        self.assertEqual({c["id"] for c in db.conv_list(f"course:{self.fis['id']}")}, {self.a["id"], self.b["id"]})
        self.assertEqual([c["id"] for c in db.conv_list(f"course:{self.ana['id']}")], [self.c["id"]])
        self.assertEqual(db.conv_list("global"), [])

    def test_ordine_fissate_in_cima(self):
        fis = f"course:{self.fis['id']}"
        self.assertEqual([c["id"] for c in db.conv_list(fis)], [self.b["id"], self.a["id"]])   # la più recente in cima
        db.conv_update(self.a["id"], {"pinned": True})
        self.assertEqual([c["id"] for c in db.conv_list(fis)], [self.a["id"], self.b["id"]])
        self.assertIs(db.conv_get(self.a["id"])["pinned"], True)
        # rinominare non la sposta e non cambia «ultima modifica»
        prima = db.conv_get(self.b["id"])["updated_at"]
        db.conv_update(self.b["id"], {"title": "  Il mio   titolo  "})
        self.assertEqual(db.conv_get(self.b["id"])["title"], "Il mio titolo")
        self.assertEqual(db.conv_get(self.b["id"])["updated_at"], prima)

    def test_ricerca_solo_nel_suo_esame(self):
        res = db.conv_list(f"course:{self.fis['id']}", "CAMPO")
        self.assertEqual([c["id"] for c in res], [self.a["id"]])            # «campo» c'è anche in Analisi, ma lì non conta
        self.assertIn("campo elettrico", res[0]["snippet"])
        self.assertEqual([c["id"] for c in db.conv_list(f"course:{self.fis['id']}", "seconda")], [self.b["id"]])
        self.assertEqual(db.conv_list(f"course:{self.fis['id']}", "nessuna traccia"), [])

    def test_elimina_e_ripristina_intera(self):
        m = db.insert("materials", {"course_id": self.fis["id"], "title": "Dispensa", "origin": "tutor",
                                    "conversation_id": self.a["id"]})
        tid = db.soft_delete("conversations", self.a["id"])
        self.assertIsNone(db.conv_get(self.a["id"]))
        self.assertEqual(conta("chats", "conversation_id=?", (self.a["id"],)), 0)
        self.assertEqual(db.conv_messages(self.b["id"]), db.conv_messages(self.b["id"]))       # le altre non cambiano
        self.assertEqual(len(db.conv_messages(self.b["id"])), 2)
        voce = db.list_trash()[0]
        self.assertEqual((voce["kind"], voce["messages"]), ("conversations", 2))
        self.assertIn("Prima domanda di fisica", voce["label"])
        self.assertIn("Tutor di Fisica", voce["label"])
        db.restore_trash(tid)
        back = db.conv_get(self.a["id"])
        self.assertEqual(back["title"], self.a["title"])
        self.assertEqual([x["content"] for x in db.conv_messages(self.a["id"])], ["Prima domanda di fisica", "Il campo elettrico è…"])
        self.assertEqual(db.get_row("materials", m["id"])["conversation_id"], self.a["id"])

    def test_esame_nel_cestino_con_le_sue_conversazioni(self):
        tid = db.soft_delete("courses", self.fis["id"])
        self.assertEqual(db.conv_list(f"course:{self.fis['id']}"), [])
        self.assertEqual(conta("chats", "scope=?", (f"course:{self.fis['id']}",)), 0)
        self.assertEqual(len(db.conv_list(f"course:{self.ana['id']}")), 1)
        # una conversazione da sola non torna senza il suo esame
        db.restore_trash(tid)
        convs = db.conv_list(f"course:{self.fis['id']}")
        self.assertEqual({c["id"] for c in convs}, {self.a["id"], self.b["id"]})
        self.assertEqual(sum(c["messages"] for c in convs), 4)

    def test_conversazione_senza_esame_non_torna(self):
        tid = db.soft_delete("conversations", self.c["id"])
        db.soft_delete("courses", self.ana["id"])
        with self.assertRaises(ValueError):
            db.restore_trash(tid)

    def test_voce_vecchia_senza_conversazione_diventa_nuova(self):
        """Un esame eliminato prima della cronologia: i suoi messaggi tornano in una conversazione nuova."""
        e = db.insert("courses", {"name": "Chimica"})
        scope = f"course:{e['id']}"
        tid = db.soft_delete("courses", e["id"])
        c = db.conn()
        p = json.loads(c.execute("SELECT payload FROM trash WHERE id=?", (tid,)).fetchone()[0])
        p["chats"] = [{"scope": scope, "role": "user", "content": "Che cos'è una mole?", "created_at": "2026-09-01T10:00:00"},
                      {"scope": scope, "role": "assistant", "content": "Un numero di particelle", "created_at": "2026-09-01T10:00:02"}]
        with db.tx():
            c.execute("UPDATE trash SET payload=? WHERE id=?", (json.dumps(p), tid))
        db.restore_trash(tid)
        convs = db.conv_list(scope)
        self.assertEqual([(x["title"], x["messages"]) for x in convs], [("Che cos'è una mole?", 2)])

    def test_esportazione_andata_e_ritorno(self):
        db.conv_update(self.b["id"], {"pinned": True, "title": "Fissata"})
        dati = json.loads(json.dumps(db.export_all()))
        self.assertEqual(len(dati["conversations"]), 3)
        self.assertTrue(all(m.get("conversation_id") for m in dati["chats"]))
        foto = lambda: (sorted((c["id"], c["scope"], c["title"], c["pinned"]) for c in db.list_rows("conversations")),
                        [tuple(r) for r in db.conn().execute("SELECT conversation_id, role, content FROM chats ORDER BY conversation_id, id")])
        prima = foto()
        db.import_all(dati, "replace")
        self.assertEqual(foto(), prima)
        db.import_all(dati, "merge")                                     # «Unisci» lo stesso file: niente doppioni
        self.assertEqual(foto(), prima)
        # «Unisci» in un database dove una conversazione non c'è: torna con i suoi messaggi
        db.soft_delete("conversations", self.a["id"])
        db.purge_trash()
        db.import_all(dati, "merge")
        self.assertEqual(foto(), prima)

    def test_importazione_di_un_file_di_prima(self):
        vecchio = {"app": "life-suite", "version": 1, "courses": [{"id": self.fis["id"], "name": "Fisica"}],
                   "chats": [{"scope": f"course:{self.fis['id']}", "role": "user", "content": "Domanda di un file vecchio", "created_at": "2026-01-01T10:00:00"},
                             {"scope": f"course:{self.fis['id']}", "role": "assistant", "content": "Risposta", "created_at": "2026-01-01T10:00:01"}]}
        db.import_all(vecchio, "replace")
        convs = db.conv_list(f"course:{self.fis['id']}")
        self.assertEqual([(c["title"], c["messages"]) for c in convs], [("Domanda di un file vecchio", 2)])


class ConversazioniDalServer(unittest.TestCase):
    """Le rotte /api/ai/conversations e la chat con il «claude» finto."""

    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="conversazioni")

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def esame(self, nome="Elettrotecnica"):
        return self.s.post("/api/courses", {"name": nome}).json

    def chiedi(self, scope, testo, conv=None, risposta="ok"):
        self.s.risposta_ai(risposta)
        corpo = {"scope": scope, "message": testo}
        if conv:
            corpo["conversation_id"] = conv
        return leggi_sse(self.s.post("/api/ai/chat", corpo).corpo)

    def test_contesto_giusto_al_cambio_di_conversazione(self):
        c = self.esame()
        scope = f"course:{c['id']}"
        a = self.chiedi(scope, "Domanda ALFA sulla legge di Ohm", risposta="Risposta ALFA")[-1]["conversation_id"]
        b = self.chiedi(scope, "Domanda BETA sui condensatori", risposta="Risposta BETA")[-1]["conversation_id"]
        self.assertNotEqual(a, b, "senza conversation_id nasce una conversazione nuova")
        self.chiedi(scope, "Continua", conv=b)
        prompt = self.s.chiamate_ai()[-1]["prompt"]
        self.assertIn("Risposta BETA", prompt)
        self.assertNotIn("ALFA", prompt)
        self.chiedi(scope, "E ancora", conv=a)
        prompt = self.s.chiamate_ai()[-1]["prompt"]
        self.assertIn("Risposta ALFA", prompt)
        self.assertNotIn("BETA", prompt)
        lista = self.s.get(f"/api/ai/conversations?scope={scope}").json
        self.assertEqual([x["id"] for x in lista], [a, b])                    # l'ultima usata in cima
        self.assertEqual([x["messages"] for x in lista], [4, 4])
        self.assertEqual(lista[1]["title"], "Domanda BETA sui condensatori")

    def test_conversazione_di_un_altro_esame_rifiutata(self):
        c1, c2 = self.esame("Uno"), self.esame("Due")
        a = self.chiedi(f"course:{c1['id']}", "Ciao")[-1]["conversation_id"]
        r = self.s.post("/api/ai/chat", {"scope": f"course:{c2['id']}", "message": "x", "conversation_id": a})
        self.assertEqual(r.stato, 400)
        r = self.s.post("/api/ai/chat", {"scope": "global", "message": "x", "conversation_id": "nonesiste"})
        self.assertEqual(r.stato, 404)
        self.assertEqual(self.s.get("/api/ai/conversations?scope=../../x").stato, 400)

    def test_rinomina_fissa_cerca_elimina(self):
        g1 = self.chiedi("global", "Organizza la giornata", risposta="Ecco il programma")[-1]["conversation_id"]
        g2 = self.chiedi("global", "Cosa ho domani?", risposta="Lezione di fisica")[-1]["conversation_id"]
        r = self.s.put(f"/api/ai/conversations/{g1}", {"title": "Giornata", "pinned": True})
        self.assertEqual((r.json["title"], r.json["pinned"]), ("Giornata", True))
        ids = [x["id"] for x in self.s.get("/api/ai/conversations?scope=global").json]
        self.assertEqual(ids[0], g1)
        trovate = self.s.get("/api/ai/conversations?scope=global&q=fisica").json
        self.assertEqual([x["id"] for x in trovate], [g2])
        self.assertIn("fisica", trovate[0]["snippet"])
        tid = self.s.delete(f"/api/ai/conversations/{g2}").json["trash_id"]
        self.assertNotIn(g2, [x["id"] for x in self.s.get("/api/ai/conversations?scope=global").json])
        self.assertEqual(self.s.post(f"/api/trash/{tid}/restore").stato, 200)
        msgs = self.s.get(f"/api/ai/conversations/{g2}").json["messages"]
        self.assertEqual([m["content"] for m in msgs], ["Cosa ho domani?", "Lezione di fisica"])
        # non è una raccolta del CRUD generico
        self.assertEqual(self.s.get("/api/conversations").stato, 404)

    def test_grafico_salvato_ricorda_la_conversazione(self):
        c = self.esame("Segnali")
        a = self.chiedi(f"course:{c['id']}", "Disegna una sinusoide")[-1]["conversation_id"]
        altro = self.chiedi("global", "Ciao")[-1]["conversation_id"]
        q = f"/api/upload?course_id={c['id']}&origin=tutor&title=Sinusoide&conversation_id="
        m = self.s.chiedi("POST", q + a, dati=b"\x89PNG\r\n\x1a\nfinto", intestazioni={"X-Filename": "s.png", "X-Mime": "image/png"}).json
        self.assertEqual(m["conversation_id"], a)
        m = self.s.chiedi("POST", q + altro, dati=b"\x89PNG\r\n\x1a\nfinto", intestazioni={"X-Filename": "s.png", "X-Mime": "image/png"}).json
        self.assertIsNone(m["conversation_id"], "una conversazione di un altro scope non si collega")
        # il browser non può cambiarla a mano
        r = self.s.put(f"/api/materials/{m['id']}", {"conversation_id": a})
        self.assertIsNone(r.json["conversation_id"])


if __name__ == "__main__":
    unittest.main()
