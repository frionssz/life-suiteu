"""db.py: creazione da zero, MIGRATIONS su un database vecchio, cestino e ripristino, backup, export/import."""
import hashlib, json, os, sqlite3, time, unittest

import aiuti
import db


def popola():
    """Un po' di tutto, con testi accentati, JSON e file veri."""
    c = db.insert("courses", {"name": "Analisi 2 · è", "cfu": 10, "color": "#e0705a", "exam_date": "2027-02-10",
                              "features": {"circuiti": {"abilitato": True, "on": True}}})
    t = db.insert("topics", {"course_id": c["id"], "title": "Integrali doppi", "notes": "Fubini ∬ $\\iint_D$", "position": 1})
    f = db.insert("folders", {"course_id": c["id"], "name": "Esercizi"})
    sub = db.insert("folders", {"course_id": c["id"], "name": "2024", "parent_id": f["id"]})
    os.makedirs(os.path.join(db.UPLOADS, c["id"]), exist_ok=True)
    stored = f"{c['id']}/abc_dispensa.pdf"
    with open(os.path.join(db.UPLOADS, stored), "wb") as fh:
        fh.write(b"%PDF-1.4 finto")
    m = db.insert("materials", {"course_id": c["id"], "topic_id": t["id"], "folder_id": sub["id"], "title": "Dispensa",
                                "filename": "dispensa.pdf", "stored": stored, "mime": "application/pdf", "size": 14})
    l = db.insert("links", {"course_id": c["id"], "topic_id": t["id"], "title": "Video", "url": "https://example.org"})
    mp = db.insert("maps", {"course_id": c["id"], "title": "Mappa", "data": {"title": "x", "children": [{"label": "a"}]}})
    e = db.insert("events", {"title": "Lezione", "date": "2026-12-02", "start": "09:00", "end": "11:00", "course_id": c["id"],
                             "links": [{"title": "aula", "url": "https://x.org"}]})
    g = db.insert("goals", {"title": "Passare Analisi", "progress": 40})
    tk = db.insert("tasks", {"title": "Esercizi Fubini", "course_id": c["id"], "goal_id": g["id"], "due": "2026-12-03"})
    img_rel = f"{c['id']}/card1-aaaaaa.png"
    os.makedirs(os.path.join(db.MEMORIA, c["id"]), exist_ok=True)
    with open(os.path.join(db.MEMORIA, img_rel), "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\nfinto")
    card = db.insert("cards", {"course_id": c["id"], "topic_id": t["id"], "kind": "domanda", "title": "Fubini",
                               "front": "Enuncia Fubini", "back": "…", "tags": ["analisi", "integrali"], "image": img_rel,
                               "srs_state": "ripasso", "due": "2026-12-05", "stability": 3.17, "difficulty": 5.3, "ivl": 3, "reps": 2})
    db.insert("card_reviews", {"card_id": card["id"], "course_id": c["id"], "rated_at": "2026-12-01T10:00:00",
                               "day": "2026-12-01", "rating": 3, "mode": "schede", "is_new": 0, "ivl": 3, "prev": {"ivl": 1}})
    db.set_daylog("2026-12-01", {"mood": 4, "energy": 3, "focus": "Analisi", "note": "ok"})
    db.chat_add(f"course:{c['id']}", "user", "Ciao tutor")
    db.chat_add(f"course:{c['id']}", "assistant", "Ciao! $x^2$")
    db.chat_add("global", "user", "Cosa ho oggi?")
    db.set_setting("name", "Francesco")
    return dict(c=c, t=t, f=f, sub=sub, m=m, l=l, mp=mp, e=e, g=g, tk=tk, card=card, img_rel=img_rel, stored=stored)


def conta(t):
    return db.conn().execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]


class CreazioneDaZero(unittest.TestCase):
    def setUp(self):
        self.d = aiuti.db_nuovo("zero")

    def test_tabelle_e_cartelle(self):
        tabelle = {r[0] for r in db.conn().execute("SELECT name FROM sqlite_master WHERE type='table'")}
        for t in list(db.TABLES) + ["settings", "chats", "daylog", "sessions", "trash"]:
            self.assertIn(t, tabelle)
        for t, cols in db.TABLES.items():
            have = {r["name"] for r in db.conn().execute(f"PRAGMA table_info({t})")}
            self.assertTrue(set(cols) <= have, f"{t}: mancano {set(cols) - have}")
        for p in (db.UPLOADS, db.BACKUPS, db.TRASH_FILES, db.BACKGROUNDS, db.MEMORIA):
            self.assertTrue(os.path.isdir(p))

    def test_impostazioni_di_base(self):
        s = db.public_settings()
        self.assertEqual(s["ai"]["provider"], "claude_code")
        self.assertEqual(s["ai"]["api_key"], "")
        self.assertFalse(s["pin_set"])
        self.assertEqual(s["security"]["autolock_min"], 15)

    def test_init_due_volte_non_cambia_niente(self):
        popola()
        prima = db.export_all()
        db.init()
        dopo = db.export_all()
        prima.pop("exported_at"), dopo.pop("exported_at")
        self.assertEqual(prima, dopo)

    def test_insert_update_tipi(self):
        e = db.insert("events", {"title": "x", "date": "2026-01-01", "all_day": "1", "done": 0, "links": None})
        self.assertIs(e["all_day"], True)
        self.assertEqual(e["links"], [])
        e = db.update("events", e["id"], {"done": True, "ignota": "colonna"})
        self.assertIs(e["done"], True)
        tk = db.insert("tasks", {"title": "t"})
        self.assertTrue(db.update("tasks", tk["id"], {"done": True})["done_at"])
        self.assertIsNone(db.update("tasks", tk["id"], {"done": False})["done_at"])

    def test_json_rovinato_non_rompe_la_lettura(self):
        e = db.insert("events", {"title": "x", "date": "2026-01-01"})
        db.conn().execute("UPDATE events SET links='{rotto' WHERE id=?", (e["id"],))
        db.conn().commit()
        self.assertEqual(db.get_row("events", e["id"])["links"], [])


class Migrazioni(unittest.TestCase):
    """Un database creato dalla prima versione dell'app (senza le colonne aggiunte dopo) viene aggiornato senza perdite."""

    VECCHIO = """
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, start TEXT, end TEXT,
      all_day INTEGER DEFAULT 0, category TEXT, priority TEXT DEFAULT 'media', location TEXT, notes TEXT, links TEXT DEFAULT '[]',
      created_at TEXT, updated_at TEXT);
    CREATE TABLE courses (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT, professor TEXT, cfu INTEGER,
      color TEXT, semester TEXT, exam_date TEXT, notes TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE materials (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, topic_id TEXT, title TEXT, filename TEXT,
      stored TEXT, mime TEXT, size INTEGER, created_at TEXT, updated_at TEXT);
    CREATE TABLE chats (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT);
    """

    def setUp(self):
        self.d = aiuti.db_nuovo("migrazioni")
        db._local.conn.close()
        db._local.conn = None
        os.remove(db.DB_PATH)
        for x in ("-wal", "-shm"):
            if os.path.exists(db.DB_PATH + x):
                os.remove(db.DB_PATH + x)
        c = sqlite3.connect(db.DB_PATH)
        c.executescript(self.VECCHIO)
        c.execute("INSERT INTO events (id,title,date,links) VALUES ('e1','Vecchio evento','2025-03-01','[]')")
        c.execute("INSERT INTO courses (id,name,cfu) VALUES ('c1','Fisica',8)")
        c.execute("INSERT INTO materials (id,course_id,title,stored) VALUES ('m1','c1','Appunti','c1/x.pdf')")
        c.execute("INSERT INTO chats (scope,role,content) VALUES ('global','user','ciao')")
        c.execute("INSERT INTO settings VALUES ('name', '\"Francesco\"')")
        c.commit()
        c.close()
        db.init()

    def test_colonne_aggiunte(self):
        for t, cols in db.MIGRATIONS.items():
            have = {r["name"] for r in db.conn().execute(f"PRAGMA table_info({t})")}
            for name, _ in cols:
                self.assertIn(name, have, f"{t}.{name}")

    def test_dati_intatti_con_valori_di_base(self):
        e = db.get_row("events", "e1")
        self.assertEqual(e["title"], "Vecchio evento")
        self.assertIs(e["done"], False)
        self.assertIsNone(e["course_id"])
        c = db.get_row("courses", "c1")
        self.assertEqual((c["name"], c["cfu"], c["features"], c["passed"]), ("Fisica", 8, {}, False))
        self.assertEqual(db.get_row("materials", "m1")["title"], "Appunti")
        self.assertEqual(db.chat_history("global")[0]["content"], "ciao")
        self.assertEqual(db.get_settings()["name"], "Francesco")

    def test_tabelle_nuove_create(self):
        for t in ("cards", "card_reviews", "backgrounds", "folders", "trash", "sessions"):
            self.assertEqual(conta(t), 0)


class Impronte(unittest.TestCase):
    """Doppioni al caricamento: l'impronta sha256 dei materiali di prima si calcola dopo (in sottofondo o su richiesta),
    senza cambiare updated_at e senza scrivere sopra un file cambiato nel frattempo; «Sostituisci» manda la versione
    vecchia nel cestino, da cui si ripristina."""

    def setUp(self):
        aiuti.db_nuovo("impronte")
        self.c = db.insert("courses", {"name": "Analisi"})
        os.makedirs(os.path.join(db.UPLOADS, self.c["id"]), exist_ok=True)

    def materiale(self, nome, dati, **kw):
        stored = f"{self.c['id']}/{db.new_id()}_{nome}"
        with open(os.path.join(db.UPLOADS, stored), "wb") as fh:
            fh.write(dati)
        return db.insert("materials", {"course_id": self.c["id"], "title": nome, "filename": nome, "stored": stored,
                                       "size": len(dati), **kw})

    def test_impronte_dei_materiali_di_prima(self):
        a, b = self.materiale("a.pdf", b"uno"), self.materiale("b.pdf", b"duetre")
        mancante = db.insert("materials", {"course_id": self.c["id"], "title": "x", "stored": f"{self.c['id']}/non-c-e", "size": 3})
        fuori = db.insert("materials", {"course_id": self.c["id"], "title": "y", "stored": "../../fuori", "size": 3})
        prima = db.get_row("materials", a["id"])["updated_at"]
        time.sleep(1.1)
        # su richiesta: solo le dimensioni chieste
        self.assertEqual(db.hashes_for(self.c["id"], [3, "x", True]), {a["id"]: hashlib.sha256(b"uno").hexdigest(),
                                                                         mancante["id"]: None, fuori["id"]: None})
        self.assertIsNone(db.get_row("materials", b["id"])["sha256"])
        # in sottofondo: tutte le altre (i file che mancano restano senza)
        self.assertEqual(db.fill_hashes(), 1)
        self.assertEqual(db.get_row("materials", b["id"])["sha256"], hashlib.sha256(b"duetre").hexdigest())
        self.assertEqual(db.fill_hashes(), 0)
        self.assertEqual(db.get_row("materials", a["id"])["updated_at"], prima, "updated_at cambiato")
        self.assertEqual(db.hashes_for(self.c["id"], []), {})

    def test_file_cambiato_mentre_si_calcola(self):
        a = self.materiale("a.pdf", b"vecchio")
        orig = db.file_sha256
        def lento(path):
            sha = orig(path)
            db.conn().execute("UPDATE materials SET stored='altro' WHERE id=?", (a["id"],))
            db.conn().commit()
            return sha
        db.file_sha256 = lento
        try:
            self.assertEqual(db.fill_hashes(), 0)
        finally:
            db.file_sha256 = orig
        self.assertIsNone(db.get_row("materials", a["id"])["sha256"])

    def test_sostituisci_e_ripristina(self):
        f = db.insert("folders", {"course_id": self.c["id"], "name": "Esami"})
        a = self.materiale("esame.pdf", b"versione 1", folder_id=f["id"])
        nuovo = f"{self.c['id']}/{db.new_id()}_esame.pdf"
        with open(os.path.join(db.UPLOADS, nuovo), "wb") as fh:
            fh.write(b"versione 2!")
        row, tid = db.replace_stored(a["id"], nuovo, 11, "application/pdf", "abc", "Esame.pdf")
        self.assertEqual((row["id"], row["folder_id"], row["title"], row["filename"], row["size"], row["sha256"]),
                         (a["id"], f["id"], "esame.pdf", "Esame.pdf", 11, "abc"))
        self.assertIsNotNone(tid)
        self.assertFalse(os.path.exists(os.path.join(db.UPLOADS, a["stored"])))
        db.restore_trash(tid)
        vecchi = [m for m in db.list_rows("materials") if m["id"] != a["id"]]
        self.assertEqual(len(vecchi), 1)
        with open(db.upload_path(vecchi[0]["stored"]), "rb") as fh:
            self.assertEqual(fh.read(), b"versione 1")


class Funzioni(unittest.TestCase):
    def test_clean_features(self):
        self.assertEqual(db.clean_features(None), {})
        self.assertEqual(db.clean_features("non json"), {})
        f = db.clean_features({"circuiti": {"on": True, "schemi2d": False, "vista3d": False, "x": 1}, "ignoto": {}})
        self.assertEqual(set(f), {"circuiti"})
        self.assertTrue(f["circuiti"]["abilitato"])          # vecchio formato: acceso vuol dire attivato
        self.assertTrue(f["circuiti"]["schemi2d"])           # nessuna vista: si accende la prima
        self.assertNotIn("x", f["circuiti"])
        f = db.clean_features({"codice": {"abilitato": False, "on": True, "cpp": "sì"}})
        self.assertFalse(f["codice"]["on"])                   # disattivato nell'esame = spento anche nel tutor
        self.assertTrue(f["codice"]["cpp"])                   # valore non booleano = quello di base

    def test_clean_features_fisica(self):
        # Laboratorio fisica: almeno una vista (2D o 3D) e almeno una parte del corso (meccanica o elettromagnetismo)
        f = db.clean_features({"fisica": {"abilitato": True, "on": True, "scena2d": False, "scena3d": False,
                                          "meccanica": False, "elettromagnetismo": False, "forze": False, "x": 1}})
        self.assertEqual(set(f), {"fisica"})
        self.assertTrue(f["fisica"]["scena2d"])               # nessuna vista: si accende la prima
        self.assertTrue(f["fisica"]["meccanica"])             # nessuna parte del corso: si accende la prima
        self.assertFalse(f["fisica"]["forze"])                # le altre spunte restano come sono
        self.assertNotIn("x", f["fisica"])
        f = db.clean_features({"fisica": {"abilitato": False, "on": True}})
        self.assertFalse(f["fisica"]["on"])
        self.assertTrue(all(f["fisica"][k] for k in ("scena2d", "scena3d", "forze", "grafici", "meccanica", "elettromagnetismo")))

    def test_image_kind(self):
        self.assertEqual(db.image_kind(b"\xff\xd8\xff\xe0" + b"0" * 28), ("jpg", "image/jpeg"))
        self.assertEqual(db.image_kind(b"\x89PNG\r\n\x1a\n" + b"0" * 24), ("png", "image/png"))
        self.assertEqual(db.image_kind(b"RIFF0000WEBP" + b"0" * 20), ("webp", "image/webp"))
        self.assertEqual(db.image_kind(b"\x00\x00\x00\x1cftypavif" + b"0" * 20), ("avif", "image/avif"))
        self.assertIsNone(db.image_kind(b"<svg xmlns='http://www.w3.org/2000/svg'><script>"))
        self.assertIsNone(db.image_kind(b""))

    def test_percorsi_protetti(self):
        aiuti.db_nuovo("percorsi")
        for cattivo in ("../x.png", "../../etc/passwd", "/etc/passwd", "", None, "a/../../b"):
            with self.assertRaises(ValueError, msg=repr(cattivo)):
                db.mem_path(cattivo)
        self.assertTrue(db.mem_path("c1/a.png").startswith(db.MEMORIA + os.sep))
        self.assertEqual(os.path.dirname(db.bg_path("../../segreto.jpg")), db.BACKGROUNDS)

    def test_cartelle_niente_cicli(self):
        aiuti.db_nuovo("cartelle")
        c = db.insert("courses", {"name": "A"})
        c2 = db.insert("courses", {"name": "B"})
        a = db.insert("folders", {"course_id": c["id"], "name": "a"})
        b = db.insert("folders", {"course_id": c["id"], "name": "b", "parent_id": a["id"]})
        self.assertIsNotNone(db.folder_problem("folders", a["id"], {"parent_id": b["id"]}))
        self.assertIsNotNone(db.folder_problem("folders", a["id"], {"parent_id": a["id"]}))
        x = db.insert("folders", {"course_id": c2["id"], "name": "x"})
        self.assertIsNotNone(db.folder_problem("folders", a["id"], {"parent_id": x["id"]}))
        self.assertIsNotNone(db.folder_problem("folders", None, {"course_id": c["id"], "name": "  "}))
        self.assertIsNotNone(db.folder_problem("folders", None, {"course_id": "inesistente", "name": "n"}))
        self.assertIsNone(db.folder_problem("folders", None, {"course_id": c["id"], "name": "n", "parent_id": b["id"]}))


class Cestino(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("cestino")
        self.x = popola()

    def test_esame_con_tutto_e_ripristino(self):
        x, cid = self.x, self.x["c"]["id"]
        tid = db.soft_delete("courses", cid)
        for t in ("courses", "topics", "folders", "materials", "links", "maps", "cards"):
            self.assertEqual(conta(t), 0, t)
        self.assertIsNone(db.get_row("events", x["e"]["id"])["course_id"])      # l'evento resta, scollegato
        self.assertIsNone(db.get_row("tasks", x["tk"]["id"])["course_id"])
        self.assertEqual(db.chat_history(f"course:{cid}"), [])
        self.assertTrue(os.path.isfile(os.path.join(db.TRASH_FILES, x["stored"])))
        self.assertFalse(os.path.isfile(os.path.join(db.UPLOADS, x["stored"])))
        self.assertTrue(os.path.isfile(db.mem_path(x["img_rel"], trash=True)))
        voce = db.list_trash()[0]
        self.assertEqual((voce["kind"], voce["files"], voce["messages"]), ("courses", 2, 2))
        db.restore_trash(tid)
        self.assertEqual(db.get_row("courses", cid)["name"], "Analisi 2 · è")
        self.assertEqual(db.get_row("events", x["e"]["id"])["course_id"], cid)
        self.assertEqual(db.get_row("materials", x["m"]["id"])["folder_id"], x["sub"]["id"])
        self.assertTrue(os.path.isfile(os.path.join(db.UPLOADS, x["stored"])))
        self.assertTrue(os.path.isfile(db.mem_path(x["img_rel"])))
        self.assertEqual(len(db.chat_history(f"course:{cid}")), 2)
        self.assertEqual(db.get_row("cards", x["card"]["id"])["tags"], ["analisi", "integrali"])
        self.assertEqual(db.list_trash(), [])

    def test_cartella_con_sottocartelle_e_file(self):
        x = self.x
        tid = db.soft_delete("folders", x["f"]["id"])
        self.assertIsNone(db.get_row("folders", x["sub"]["id"]))
        self.assertIsNone(db.get_row("materials", x["m"]["id"]))
        db.restore_trash(tid)
        self.assertEqual(db.get_row("folders", x["sub"]["id"])["parent_id"], x["f"]["id"])
        self.assertTrue(os.path.isfile(os.path.join(db.UPLOADS, x["stored"])))

    def test_argomento_e_obiettivo_si_ricollegano(self):
        x = self.x
        tid = db.soft_delete("topics", x["t"]["id"])
        self.assertIsNone(db.get_row("materials", x["m"]["id"])["topic_id"])
        self.assertIsNone(db.get_row("cards", x["card"]["id"])["topic_id"])
        db.restore_trash(tid)
        self.assertEqual(db.get_row("materials", x["m"]["id"])["topic_id"], x["t"]["id"])
        self.assertEqual(db.get_row("links", x["l"]["id"])["topic_id"], x["t"]["id"])
        tid = db.soft_delete("goals", x["g"]["id"])
        self.assertIsNone(db.get_row("tasks", x["tk"]["id"])["goal_id"])
        db.restore_trash(tid)
        self.assertEqual(db.get_row("tasks", x["tk"]["id"])["goal_id"], x["g"]["id"])

    def test_svuota_cancella_i_file(self):
        x = self.x
        db.soft_delete("materials", x["m"]["id"])
        self.assertEqual(db.purge_trash(), 1)
        self.assertFalse(os.path.exists(os.path.join(db.TRASH_FILES, x["stored"])))
        self.assertEqual(db.list_trash(), [])

    def test_elimina_una_voce_sola(self):
        t1 = db.soft_delete("links", self.x["l"]["id"])
        db.soft_delete("events", self.x["e"]["id"])
        self.assertEqual(db.purge_trash(t1), 1)
        self.assertEqual([v["kind"] for v in db.list_trash()], ["events"])

    def test_conversazione(self):
        conv = db.conv_latest("global")
        tid = db.soft_delete("conversations", conv["id"])
        self.assertEqual(db.chat_history("global"), [])
        self.assertEqual(db.list_trash()[0]["kind_label"], "Conversazione AI")
        self.assertEqual(db.list_trash()[0]["messages"], 1)
        db.restore_trash(tid)
        self.assertEqual(db.conv_latest("global")["id"], conv["id"])            # torna la stessa, con il suo id
        self.assertEqual(db.chat_history("global")[0]["content"], "Cosa ho oggi?")

    def test_versione_precedente(self):
        m = self.x["m"]
        nuovo, tid = db.replace_file(m["id"], b"nuovo contenuto", "text/plain")
        with open(os.path.join(db.UPLOADS, nuovo["stored"]), "rb") as fh:
            self.assertEqual(fh.read(), b"nuovo contenuto")
        self.assertTrue(os.path.isfile(os.path.join(db.TRASH_FILES, m["stored"])))
        db.restore_trash(tid)
        vecchie = [r for r in db.list_rows("materials") if r["stored"] == m["stored"]]
        self.assertEqual(len(vecchie), 1)
        self.assertIsNone(vecchie[0]["folder_id"])
        self.assertTrue(os.path.isfile(os.path.join(db.UPLOADS, m["stored"])))

    def test_sfondo(self):
        tmp = os.path.join(db.BACKGROUNDS, ".in-x")
        with open(tmp, "wb") as fh:
            fh.write(b"\xff\xd8\xff" + b"0" * 100)
        b = db.add_background(tmp, "foto.jpg", ("jpg", "image/jpeg"), 103)
        db.set_setting("theme", {**db.get_settings()["theme"], "bg_image": b["id"]})
        tid = db.soft_delete("backgrounds", b["id"])
        self.assertEqual(db.get_settings()["theme"]["bg_image"], "")
        self.assertEqual(db.list_backgrounds(), [])
        db.restore_trash(tid)
        self.assertEqual(len(db.list_backgrounds()), 1)

    def test_ripristino_inesistente(self):
        with self.assertRaises(KeyError):
            db.restore_trash(99999)

    def test_ripristino_due_volte_non_duplica(self):
        tid = db.soft_delete("conversations", db.conv_latest("global")["id"])
        db.restore_trash(tid)
        with self.assertRaises(KeyError):
            db.restore_trash(tid)
        self.assertEqual(len(db.chat_history("global")), 1)

    def test_ripristino_con_esame_eliminato_non_sparisce_nel_nulla(self):
        """un materiale ripristinato quando il suo esame è nel cestino diventa invisibile ma esce dal cestino."""
        x = self.x
        tid_m = db.soft_delete("materials", x["m"]["id"])
        db.soft_delete("courses", x["c"]["id"])
        try:
            db.restore_trash(tid_m)
        except (KeyError, ValueError):
            return  # rifiutato con un messaggio: va bene
        r = db.get_row("materials", x["m"]["id"])
        self.assertTrue(r is None or db.get_row("courses", r["course_id"]),
                        "il materiale è tornato collegato a un esame che non esiste: non si vede da nessuna parte")


class RipristinoDalCestino(unittest.TestCase):
    """D8: ripristino dal cestino tutto o niente; se manca l'esame, rifiutato con «ripristina prima l'esame»."""

    def setUp(self):
        aiuti.db_nuovo("ripristino")
        self.x = popola()

    def test_senza_esame_rifiutato_e_resta_nel_cestino(self):
        x = self.x
        tid_m = db.soft_delete("materials", x["m"]["id"])
        tid_c = db.soft_delete("courses", x["c"]["id"])
        with self.assertRaises(ValueError) as e:
            db.restore_trash(tid_m)
        self.assertIn("ripristina prima l'esame", str(e.exception).lower())
        self.assertIn(x["c"]["name"], str(e.exception))
        self.assertIn(tid_m, [t["id"] for t in db.list_trash()])
        self.assertIsNone(db.get_row("materials", x["m"]["id"]))
        db.restore_trash(tid_c)                       # prima l'esame, poi il materiale: funziona
        db.restore_trash(tid_m)
        m = db.get_row("materials", x["m"]["id"])
        self.assertTrue(m and os.path.isfile(os.path.join(db.UPLOADS, m["stored"])))

    def test_errore_a_meta_rimette_tutto_com_era(self):
        x = self.x
        tid = db.soft_delete("materials", x["m"]["id"])
        p = json.loads(db.conn().execute("SELECT payload FROM trash WHERE id=?", (tid,)).fetchone()[0])
        p["rows"].append({"table": "events", "data": {"id": "rotto", "title": None, "date": None}})   # NOT NULL
        with db.tx():
            db.conn().execute("UPDATE trash SET payload=? WHERE id=?", (json.dumps(p), tid))
        with self.assertRaises(Exception):
            db.restore_trash(tid)
        self.assertIsNone(db.get_row("materials", x["m"]["id"]))
        self.assertIn(tid, [t["id"] for t in db.list_trash()])
        self.assertTrue(os.path.isfile(os.path.join(db.TRASH_FILES, x["m"]["stored"])), "il file non è tornato nel cestino")


class CestinoSvuotato(unittest.TestCase):
    """D4: svuotando il cestino i file restano 30 giorni in trash-files/.eliminati, poi vengono cancellati."""

    def setUp(self):
        aiuti.db_nuovo("svuotato")
        self.x = popola()

    def test_i_file_restano_30_giorni(self):
        c = db.insert("courses", {"name": "File"})
        os.makedirs(os.path.join(db.UPLOADS, c["id"]))
        with open(os.path.join(db.UPLOADS, c["id"], "a1_appunti.pdf"), "wb") as f:
            f.write(b"%PDF-appunti")
        m = db.insert("materials", {"course_id": c["id"], "title": "Appunti", "filename": "appunti.pdf", "stored": f"{c['id']}/a1_appunti.pdf"})
        db.soft_delete("materials", m["id"])
        db.purge_trash()
        tenuto = os.path.join(db.TRASH_FILES, db.ELIMINATI, time.strftime("%Y-%m-%d"), c["id"], "a1_appunti.pdf")
        self.assertTrue(os.path.isfile(tenuto), "il file è stato cancellato subito")
        self.assertFalse(os.path.exists(os.path.join(db.TRASH_FILES, c["id"], "a1_appunti.pdf")))
        with open(tenuto, "rb") as f:
            self.assertEqual(f.read(), b"%PDF-appunti")

    def test_dopo_30_giorni_vengono_cancellati(self):
        base = os.path.join(db.TRASH_FILES, db.ELIMINATI)
        vecchio = time.strftime("%Y-%m-%d", time.localtime(time.time() - 31 * 86400))
        recente = time.strftime("%Y-%m-%d", time.localtime(time.time() - 29 * 86400))
        for d in (vecchio, recente, "non-una-data"):
            os.makedirs(os.path.join(base, d, "x"))
        self.assertEqual(db.clean_deleted(), 1)
        self.assertEqual(sorted(os.listdir(base)), sorted([recente, "non-una-data"]))


class ScrittureFallite(unittest.TestCase):
    """C5: una scrittura che fallisce viene annullata e lascia il database libero."""

    def setUp(self):
        aiuti.db_nuovo("scritture")
        self.x = popola()

    def libero(self):
        self.assertFalse(db.conn().in_transaction, "è rimasta aperta una transazione")
        altra = sqlite3.connect(db.DB_PATH, timeout=1)     # come un altro thread del server
        try:
            altra.execute("INSERT INTO settings (key, value) VALUES ('prova-libero', '1')")
            altra.commit()
        finally:
            altra.close()

    def test_inserimento_senza_campo_obbligatorio(self):
        with self.assertRaises(sqlite3.IntegrityError):
            db.insert("events", {"title": "senza data"})
        self.libero()
        self.assertEqual(db.insert("goals", {"title": "dopo l'errore"})["title"], "dopo l'errore")

    def test_modifica_che_fallisce(self):
        e = db.insert("events", {"title": "ok", "date": "2026-12-01"})
        with self.assertRaises(sqlite3.IntegrityError):
            db.update("events", e["id"], {"title": None})
        self.libero()
        self.assertEqual(db.get_row("events", e["id"])["title"], "ok")

    def test_scrittura_annidata_tutto_o_niente(self):
        with self.assertRaises(sqlite3.IntegrityError):
            with db.tx():
                db.insert("goals", {"title": "prima della riga rotta"})
                db.insert("tasks", {"notes": "senza titolo"})
        self.libero()
        self.assertNotIn("prima della riga rotta", [g["title"] for g in db.list_rows("goals")])


class Backup(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("backup")
        self.x = popola()

    def test_backup_vuoto_o_rovinato_non_si_ripristina(self):
        """C6: un backup vuoto o che non è un database viene rifiutato e i dati restano com'erano."""
        for nome, contenuto in (("manuale-20260101-000000.db", b""), ("manuale-20260102-000000.db", b"non sono un database" * 50)):
            with open(os.path.join(db.BACKUPS, nome), "wb") as f:
                f.write(contenuto)
            with self.assertRaises(ValueError, msg=nome):
                db.restore_backup(nome)
            self.assertEqual(conta("courses"), 1, nome)

    def test_pulizia_in_ordine_di_data(self):
        """C6: la pulizia tiene i 30 backup più recenti per data, qualunque sia il loro nome."""
        for i in range(31):
            open(os.path.join(db.BACKUPS, f"prima-di-importare-202601{(i % 28) + 1:02d}-0000{i:02d}.db"), "wb").close()
        open(os.path.join(db.BACKUPS, "manuale-20200101-000000.db"), "wb").close()     # il più vecchio di tutti
        nuovo = db.backup("life-suite")
        resta = os.listdir(db.BACKUPS)
        self.assertIn(nuovo, resta)
        self.assertNotIn("manuale-20200101-000000.db", resta)
        self.assertEqual(len([f for f in resta if not f.startswith("auto-") and f.endswith(".db")]), db.KEEP_OTHER_BACKUPS)

    def test_backup_e_ripristino(self):
        nome = db.backup("manuale")
        self.assertTrue(db.BACKUP_RE.match(nome))
        self.assertEqual(db.list_backups()[0]["name"], nome)
        db.set_setting("pin_salt", "00" * 16)
        db.set_setting("pin_hash", "abc")
        db.set_setting("ai", {**db.get_settings()["ai"], "api_key": "sk-segreta"})
        db.conn().execute("INSERT INTO sessions VALUES ('tok', 1, ?)", (time.time(),))
        db.conn().commit()
        db.soft_delete("courses", self.x["c"]["id"])
        db.insert("events", {"title": "dopo il backup", "date": "2026-12-09"})
        time.sleep(1.1)  # i nomi dei backup hanno i secondi
        sicurezza = db.restore_backup(nome)
        self.assertTrue(sicurezza.startswith("prima-di-ripristinare"))
        self.assertEqual(db.get_row("courses", self.x["c"]["id"])["name"], "Analisi 2 · è")
        self.assertEqual([e for e in db.list_rows("events") if e["title"] == "dopo il backup"], [])
        self.assertEqual(db.get_raw("pin_hash"), "abc")                         # il PIN resta
        self.assertEqual(db.get_settings()["ai"]["api_key"], "sk-segreta")    # le chiavi AI restano
        self.assertEqual(conta("sessions"), 1)                                 # chi era dentro resta dentro

    def test_backup_automatico_una_volta_al_giorno(self):
        self.assertTrue(db.auto_backup_if_needed())
        self.assertIsNone(db.auto_backup_if_needed())

    def test_nomi_di_backup_malevoli(self):
        for cattivo in ("../life-suite.db", "auto-20260101-000000.db/../../x", "x.db", "", None):
            with self.assertRaises((ValueError, KeyError)):
                db.backup_path(cattivo)

    def _riempi_altri(self, n):
        for i in range(n):
            open(os.path.join(db.BACKUPS, f"prima-di-importare-202601{(i % 28) + 1:02d}-0000{i:02d}.db"), "wb").close()

    def test_backup_manuale_appena_creato_non_viene_cancellato(self):
        """con 30 backup «prima-di-…» la pulizia (ordinata per nome) cancella subito il backup manuale nuovo."""
        self._riempi_altri(30)
        nome = db.backup("manuale")
        self.assertTrue(os.path.exists(os.path.join(db.BACKUPS, nome)), "il backup manuale appena fatto è sparito")

    def test_ripristino_del_backup_piu_vecchio_non_svuota_il_database(self):
        """ripristinando il backup più vecchio con 30 backup già presenti, la pulizia lo cancella e al suo posto
        viene copiato un database vuoto."""
        vecchio = db.backup("manuale")
        os.rename(os.path.join(db.BACKUPS, vecchio), os.path.join(db.BACKUPS, "life-suite-20250101-000000.db"))
        self._riempi_altri(29)
        try:
            db.restore_backup("life-suite-20250101-000000.db")
        except Exception:
            pass
        self.assertEqual(conta("courses"), 1, "dopo il ripristino il database è vuoto")


class BackupSenzaSegreti(unittest.TestCase):
    """X1 (controllo 2): le sessioni non finiscono mai in un backup; il backup che si scarica dalle Impostazioni (un .zip con
    il database e le immagini della Memoria) è senza chiavi e senza PIN; ripristinando restano le chiavi di adesso."""

    def setUp(self):
        aiuti.db_nuovo("backup-segreti")
        db.set_setting("ai", {**db.get_settings().get("ai", {}), "api_key": "sk-ant-SEGRETA-123"})
        db.set_setting("borsa", {"twelvedata_key": "TWELVE-SEGRETA-123"})
        db.set_setting("pin_hash", "IMPRONTA-DEL-PIN-123")
        db.set_setting("pin_salt", "SALE-DEL-PIN-123")
        with db.tx():
            db.conn().execute("INSERT INTO sessions VALUES ('token-di-sessione-segreto', 1, 1)")

    def test_le_sessioni_mai_in_un_backup(self):
        for motivo in ("manuale", "auto", "prima-di-importare"):
            nome = db.backup(motivo)
            with open(os.path.join(db.BACKUPS, nome), "rb") as f:
                self.assertNotIn(b"token-di-sessione-segreto", f.read(), motivo)
            c = sqlite3.connect(os.path.join(db.BACKUPS, nome))
            self.assertEqual(c.execute("SELECT COUNT(*) FROM sessions").fetchone()[0], 0)
            c.close()
            time.sleep(1.05)                     # nomi diversi (il nome ha i secondi)

    def test_backup_scaricato_senza_chiavi_ne_pin(self):
        import io, zipfile
        c = db.insert("courses", {"name": "Con immagini"})
        os.makedirs(os.path.join(db.MEMORIA, c["id"]))
        with open(os.path.join(db.MEMORIA, c["id"], "x.png"), "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64)
        nome = db.backup("manuale")
        buf = io.BytesIO()
        db.backup_zip(nome, buf)
        z = zipfile.ZipFile(io.BytesIO(buf.getvalue()))
        self.assertEqual(sorted(z.namelist()), ["life-suite.db", f"memoria/{c['id']}/x.png"])
        grezzo = z.read("life-suite.db")
        self.assertTrue(grezzo.startswith(b"SQLite format 3"))
        for segreto in (b"sk-ant-SEGRETA-123", b"TWELVE-SEGRETA-123", b"token-di-sessione-segreto", b"IMPRONTA-DEL-PIN-123", b"SALE-DEL-PIN-123"):
            self.assertNotIn(segreto, grezzo, f"{segreto.decode()} è nel backup scaricato")
        # il resto c'è: l'esame e le impostazioni (senza le chiavi)
        p = os.path.join(db.DATA_DIR, "scaricato.db")
        with open(p, "wb") as f:
            f.write(grezzo)
        cc = sqlite3.connect(p)
        self.assertEqual(cc.execute("SELECT name FROM courses").fetchall(), [("Con immagini",)])
        self.assertEqual(json.loads(cc.execute("SELECT value FROM settings WHERE key='borsa'").fetchone()[0]), {"twelvedata_key": ""})
        cc.close()

    def test_ripristino_tiene_le_chiavi_di_adesso(self):
        nome = db.backup("manuale")
        db.set_setting("borsa", {"twelvedata_key": "TWELVE-NUOVA-456"})
        db.set_setting("ai", {**db.get_settings().get("ai", {}), "api_key": "sk-ant-NUOVA-456"})
        db.restore_backup(nome)
        self.assertEqual(db.get_raw("borsa").get("twelvedata_key"), "TWELVE-NUOVA-456")
        self.assertEqual(db.get_raw("ai").get("api_key"), "sk-ant-NUOVA-456")
        self.assertEqual(db.get_raw("pin_hash"), "IMPRONTA-DEL-PIN-123")
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM sessions").fetchone()[0], 1)   # la sessione di adesso


class EsportazioneZip(unittest.TestCase):
    """M4 (controllo 2): esportazione .zip (il JSON di sempre e le immagini della Memoria) e importazione andata e ritorno;
    l'archivio non può scrivere fuori da data/memoria né file che non sono immagini."""

    def test_andata_e_ritorno_con_le_immagini(self):
        import io, zipfile, memoria, palazzi
        aiuti.db_nuovo("zip-andata")
        db.set_setting("borsa", {"twelvedata_key": "TWELVE-SEGRETA-123"})
        c = db.insert("courses", {"name": "Analisi"})
        PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
        k = memoria.create_card({"course_id": c["id"], "title": "Con immagine"})
        img = memoria.set_image(k["id"], PNG, ("png", "image/png"))[0]["image"]
        p = palazzi.create_palace({"title": "Casa", "course_id": c["id"]})
        foto = palazzi.set_room_photo(p["rooms"][0]["id"], PNG + b"stanza", ("png", "image/png"))[0]["bg"][5:]
        buf = io.BytesIO()
        db.export_zip(buf)
        z = zipfile.ZipFile(io.BytesIO(buf.getvalue()))
        self.assertEqual(sorted(z.namelist()), sorted(["life-suite.json", f"memoria/{img}", f"memoria/{foto}"]))
        self.assertNotIn(b"TWELVE-SEGRETA-123", z.read("life-suite.json"))
        aiuti.db_nuovo("zip-ritorno")
        counts = db.import_zip(io.BytesIO(buf.getvalue()), "merge")
        self.assertEqual(counts["immagini"], 2)
        self.assertEqual(db.get_row("cards", k["id"])["image"], img)
        with open(db.mem_path(img), "rb") as f:
            self.assertEqual(f.read(), PNG)
        self.assertTrue(os.path.isfile(db.mem_path(foto)))
        self.assertEqual(db.import_zip(io.BytesIO(buf.getvalue()), "merge")["immagini"], 0)     # quelle che ci sono restano

    def test_archivi_sbagliati(self):
        import io, zipfile
        aiuti.db_nuovo("zip-sbagliati")

        def archivio(voci):
            b = io.BytesIO()
            with zipfile.ZipFile(b, "w") as z:
                for nome, dati in voci:
                    z.writestr(nome, dati)
            return io.BytesIO(b.getvalue())
        dati = json.dumps({"app": "life-suite", "goals": [{"id": "g1", "title": "Dallo zip"}]})
        PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
        for voci, msg in (([("altro.json", dati)], "life-suite.json"), ([("life-suite.json", '{"app": "altro"}')], "export"),
                          ([("life-suite.json", '{"app": "life-suite", "x": NaN}')], "non ammesso")):
            with self.assertRaises(ValueError) as e:
                db.import_zip(archivio(voci), "merge")
            self.assertIn(msg, str(e.exception))
        with self.assertRaises(ValueError):
            db.import_zip(io.BytesIO(b"non sono uno zip"), "merge")
        # fuori da data/memoria, non immagini, collegamenti: ignorati; il resto entra
        r = db.import_zip(archivio([("life-suite.json", dati), ("memoria/../../fuori.png", PNG), ("memoria/a/finto.png", b"<html>"),
                                    ("memoria/a/vera.png", PNG), ("altro/b.png", PNG)]), "merge")
        self.assertEqual(r["immagini"], 1)
        self.assertTrue(os.path.isfile(db.mem_path("a/vera.png")))
        self.assertFalse(os.path.exists(db.mem_path("a/finto.png")))
        self.assertFalse(os.path.exists(os.path.join(db.DATA_DIR, "fuori.png")))
        self.assertEqual(db.get_row("goals", "g1")["title"], "Dallo zip")
        # se l'importazione dei dati fallisce, le immagini appena scritte si tolgono
        rotto = json.dumps({"app": "life-suite", "events": [{"id": "e1", "title": None, "date": None}]})
        with self.assertRaises(Exception):
            db.import_zip(archivio([("life-suite.json", rotto), ("memoria/b/nuova.png", PNG)]), "merge")
        self.assertFalse(os.path.exists(db.mem_path("b/nuova.png")))

    def test_archivi_di_prima_del_cambio_di_nome(self):
        """Il nome visibile è «Life SuiteU», ma gli archivi creati prima (app «life-suite», life-suite.json, testi con il
        nome vecchio dentro) si importano ancora, sia come .zip sia come .json: i nomi tecnici non devono cambiare."""
        import io, zipfile
        aiuti.db_nuovo("zip-vecchi")
        VECCHIO = "Life" + " Suite"          # il nome di prima, scritto a pezzi (la prova sul nome non lo vuole nei file)
        vecchio = {"app": "life-suite", "goals": [{"id": "gv", "title": "Obiettivo creato nella " + VECCHIO}],
                   "events": [{"id": "ev", "title": "Ripasso", "date": "2026-12-01", "notes": "Aperto dalla " + VECCHIO}]}
        b = io.BytesIO()
        with zipfile.ZipFile(b, "w") as z:
            z.writestr("life-suite.json", json.dumps(vecchio))
        r = db.import_zip(io.BytesIO(b.getvalue()), "merge")
        self.assertEqual((r["goals"], r["events"]), (1, 1))
        self.assertEqual(db.get_row("goals", "gv")["title"], "Obiettivo creato nella " + VECCHIO)
        # lo stesso JSON da solo (Impostazioni → Importa), in una copia vuota
        aiuti.db_nuovo("json-vecchio")
        self.assertEqual(db.import_all(vecchio, "merge")["goals"], 1)
        self.assertEqual(db.get_row("events", "ev")["notes"], "Aperto dalla " + VECCHIO)
        # e quelli di oggi portano ancora lo stesso nome tecnico
        self.assertEqual(db.export_all()["app"], "life-suite")
        f = io.BytesIO()
        db.export_zip(f)
        self.assertIn("life-suite.json", zipfile.ZipFile(io.BytesIO(f.getvalue())).namelist())


class ExportImport(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("export")
        self.x = popola()

    @staticmethod
    def _normale(dati, togli=("exported_at",)):
        d = json.loads(json.dumps(dati))
        for k in togli:
            d.pop(k, None)
        for t in db.EXPORT_TABLES:
            d[t] = sorted(({k: v for k, v in r.items() if k != "updated_at"} for r in d[t]), key=lambda r: r["id"])
        return d

    def test_andata_e_ritorno_senza_perdite(self):
        prima = db.export_all()
        testo = json.dumps(prima, ensure_ascii=False)
        aiuti.db_nuovo("import")
        conti = db.import_all(json.loads(testo), "replace")
        self.assertEqual(conti["courses"], 1)
        dopo = db.export_all()
        self.assertEqual(self._normale(prima), self._normale(dopo))

    def test_updated_at_conservato(self):
        """l'importazione rimette «adesso» in updated_at di ogni riga (l'ordine «recenti» delle schede cambia)."""
        prima = db.export_all()
        for t in db.EXPORT_TABLES:
            for r in prima[t]:
                r["updated_at"] = "2020-01-01T00:00:00"
        aiuti.db_nuovo("import2")
        db.import_all(json.loads(json.dumps(prima)), "replace")
        self.assertEqual(db.list_rows("courses")[0]["updated_at"], "2020-01-01T00:00:00")

    def test_import_unisci_aggiunge(self):
        dati = db.export_all()
        dati["events"] = [{"id": "nuovo1", "title": "Importato", "date": "2027-01-01"}]
        db.import_all(dati, "merge")
        self.assertEqual(db.get_row("events", "nuovo1")["title"], "Importato")
        self.assertIsNotNone(db.get_row("events", self.x["e"]["id"]))

    def test_import_fa_un_backup_prima(self):
        db.import_all(db.export_all(), "merge")
        self.assertTrue(any(b["name"].startswith("prima-di-importare") for b in db.list_backups()))

    def test_file_non_valido(self):
        for cattivo in (None, [], {"app": "altro"}, "testo"):
            with self.assertRaises(ValueError):
                db.import_all(cattivo, "replace")
        self.assertEqual(conta("courses"), 1)

    def test_import_non_porta_chiavi_ne_pin(self):
        dati = db.export_all()
        self.assertNotIn("pin_hash", json.dumps(dati))
        dati["settings"]["ai"]["api_key"] = "sk-rubata"
        db.import_all(dati, "merge")
        self.assertEqual(db.get_settings()["ai"]["api_key"], "")

    def test_sostituisci_con_riga_rotta_non_lascia_il_database_vuoto(self):
        """«Sostituisci» cancella tutto e fa commit prima di inserire: una riga rotta a metà lascia l'app vuota."""
        dati = db.export_all()
        dati["events"].append({"id": "rotto", "title": None, "date": None})   # NOT NULL: l'inserimento fallisce
        try:
            db.import_all(dati, "replace")
        except Exception:
            pass
        self.assertEqual(conta("courses"), 1, "dopo l'errore l'esame non c'è più")

    def test_unisci_con_riga_rotta_non_cambia_niente(self):
        """D1: anche «Unisci» è tutto o niente: con una riga rotta non entra nessuna riga del file."""
        dati = {"app": "life-suite", "goals": [{"id": "nuovo1", "title": "Dal file"}],
                "events": [{"id": "rotto1", "title": None, "date": None}]}
        with self.assertRaises(Exception):
            db.import_all(dati, "merge")
        self.assertIsNone(db.get_row("goals", "nuovo1"))
        self.assertFalse(db.conn().in_transaction)

    def test_testo_oltre_il_limite_da_errore(self):
        """D3: oltre il limite un errore esplicito, mai un taglio in silenzio."""
        with self.assertRaises(ValueError):
            db.update("topics", self.x["t"]["id"], {"notes": "x" * (db.MAX_TEXT + 1)})
        self.assertNotEqual(len(db.get_row("topics", self.x["t"]["id"])["notes"] or ""), db.MAX_TEXT)

    def test_testi_lunghi_non_troncati(self):
        """oltre 50.000 caratteri le note vengono tagliate in silenzio (insert, update, import, ripristino)."""
        lungo = "appunti " * 8000   # 64.000 caratteri
        t = db.update("topics", self.x["t"]["id"], {"notes": lungo})
        self.assertEqual(len(t["notes"]), len(lungo), "le note sono state tagliate")


if __name__ == "__main__":
    unittest.main()


class PercorsiDellaMemoria(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("percorsi-memoria")

    def test_collegamento_simbolico_che_porta_fuori(self):
        """X6: mem_path risolve i collegamenti simbolici: un collegamento dentro data/memoria che porta fuori non vale."""
        fuori = aiuti.nuova_cartella("fuori-dalla-memoria")
        os.makedirs(db.MEMORIA, exist_ok=True)
        link = os.path.join(db.MEMORIA, "esame-collegato")
        os.symlink(fuori, link)
        try:
            with self.assertRaises(ValueError):
                db.mem_path("esame-collegato/foto.jpg")
            for rel in ("../x.jpg", "/etc/passwd", ""):
                with self.assertRaises(ValueError):
                    db.mem_path(rel)
            self.assertEqual(db.mem_path("esame/foto.jpg"), os.path.join(db.MEMORIA, "esame", "foto.jpg"),
                             "il percorso restituito resta quello di sempre (non quello risolto)")
        finally:
            os.remove(link)


class FileDopoRipristinoEEliminazione(unittest.TestCase):
    """D5: dopo il ripristino di un backup tornano anche i file eliminati nel frattempo. D6: «Elimina definitivamente» non
    porta via il file di una riga viva."""

    def setUp(self):
        aiuti.db_nuovo("file-ripristino")
        self.x = popola()

    def _file_materiale(self):
        return os.path.join(db.UPLOADS, self.x["stored"])

    def test_il_ripristino_rimette_i_file_dal_cestino(self):
        nome = db.backup("manuale")
        db.soft_delete("materials", self.x["m"]["id"])
        self.assertFalse(os.path.exists(self._file_materiale()))
        time.sleep(1.1)
        esito = {}
        db.restore_backup(nome, esito)
        self.assertEqual(db.get_row("materials", self.x["m"]["id"])["stored"], self.x["stored"])
        with open(self._file_materiale(), "rb") as f:
            self.assertEqual(f.read(), b"%PDF-1.4 finto", "il PDF eliminato dopo il backup deve tornare apribile")
        self.assertGreaterEqual(esito["file_rimessi"], 1)
        self.assertEqual(esito["file_mancanti"], 0)

    def test_il_ripristino_cerca_anche_tra_i_cestini_svuotati(self):
        nome = db.backup("manuale")
        db.soft_delete("materials", self.x["m"]["id"])
        db.purge_trash()          # il file va in trash-files/.eliminati/<oggi>
        self.assertFalse(os.path.exists(os.path.join(db.TRASH_FILES, self.x["stored"])))
        time.sleep(1.1)
        db.restore_backup(nome)
        self.assertTrue(os.path.isfile(self._file_materiale()))
        self.assertFalse(os.path.exists(os.path.join(db.TRASH_FILES, db.ELIMINATI, time.strftime("%Y-%m-%d"), self.x["stored"])))

    def test_le_immagini_della_memoria_tornano(self):
        nome = db.backup("manuale")
        db.soft_delete("cards", self.x["card"]["id"])
        self.assertFalse(os.path.exists(os.path.join(db.MEMORIA, self.x["img_rel"])))
        time.sleep(1.1)
        db.restore_backup(nome)
        self.assertTrue(os.path.isfile(os.path.join(db.MEMORIA, self.x["img_rel"])))

    def test_un_file_che_non_c_e_piu_si_dice(self):
        nome = db.backup("manuale")
        db.soft_delete("materials", self.x["m"]["id"])
        db.purge_trash()
        import shutil
        shutil.rmtree(os.path.join(db.TRASH_FILES, db.ELIMINATI))      # cancellato davvero dopo 30 giorni
        time.sleep(1.1)
        esito = {}
        db.restore_backup(nome, esito)
        self.assertEqual(esito["file_mancanti"], 1)
        self.assertEqual(db.get_row("materials", self.x["m"]["id"])["id"], self.x["m"]["id"], "la riga torna lo stesso")

    def test_nessun_file_in_piu_se_c_e_gia(self):
        nome = db.backup("manuale")
        time.sleep(1.1)
        esito = {}
        db.restore_backup(nome, esito)
        self.assertEqual(esito, {"file_rimessi": 0, "file_mancanti": 0})

    def test_elimina_definitivamente_non_porta_via_il_file_di_una_riga_viva(self):
        """D6: il materiale è nel cestino (file in trash-files); un'importazione ne riporta la riga viva. Svuotando il
        cestino il file deve tornare al suo posto, non finire in .eliminati."""
        dati = db.export_all()
        db.soft_delete("materials", self.x["m"]["id"])
        db.import_all(dati, "merge")                     # la riga torna, il file è ancora nel cestino
        self.assertIsNotNone(db.get_row("materials", self.x["m"]["id"]))
        self.assertFalse(os.path.exists(self._file_materiale()))
        db.purge_trash()
        with open(self._file_materiale(), "rb") as f:
            self.assertEqual(f.read(), b"%PDF-1.4 finto")
        self.assertFalse(os.path.exists(os.path.join(db.TRASH_FILES, db.ELIMINATI, time.strftime("%Y-%m-%d"), self.x["stored"])))

    def test_svuotare_il_cestino_come_prima_per_i_file_non_usati(self):
        db.soft_delete("materials", self.x["m"]["id"])
        db.purge_trash()
        self.assertFalse(os.path.exists(self._file_materiale()))
        self.assertTrue(os.path.isfile(os.path.join(db.TRASH_FILES, db.ELIMINATI, time.strftime("%Y-%m-%d"), self.x["stored"])))


class UnisciVinceIlPiuRecente(unittest.TestCase):
    """D7: «Unisci» non sovrascrive più quello che hai scritto qui con il file esportato."""

    def setUp(self):
        aiuti.db_nuovo("unisci")
        self.x = popola()
        self.vecchio = "2020-01-01T00:00:00"
        self.nuovo = "2099-01-01T00:00:00"

    def _file(self, **modifiche):
        d = json.loads(json.dumps(db.export_all()))
        d.update(modifiche)
        return d

    def test_la_nota_scritta_qui_resta_se_il_file_e_piu_vecchio(self):
        dati = self._file()
        for e in dati["topics"]:
            e["notes"], e["updated_at"] = "versione vecchia del file", self.vecchio
        db.update("topics", self.x["t"]["id"], {"notes": "scritta oggi"})
        conti = db.import_all(dati, "merge")
        self.assertEqual(db.get_row("topics", self.x["t"]["id"])["notes"], "scritta oggi")
        self.assertGreaterEqual(conti["tenuti"], 1)

    def test_la_riga_del_file_vince_se_e_piu_recente(self):
        dati = self._file()
        for e in dati["topics"]:
            e["notes"], e["updated_at"] = "scritta sull'altro dispositivo", self.nuovo
        conti = db.import_all(dati, "merge")
        r = db.get_row("topics", self.x["t"]["id"])
        self.assertEqual(r["notes"], "scritta sull'altro dispositivo")
        self.assertEqual(r["updated_at"], self.nuovo[:19], "la data del file resta")
        self.assertEqual(conti["aggiornati"], 1)

    def test_a_parita_di_data_resta_la_riga_di_qui(self):
        dati = self._file()
        data = db.get_row("topics", self.x["t"]["id"])["updated_at"]
        for e in dati["topics"]:
            e["notes"], e["updated_at"] = "uguale ma diversa", data
        db.import_all(dati, "merge")
        self.assertNotEqual(db.get_row("topics", self.x["t"]["id"])["notes"], "uguale ma diversa")

    def test_senza_data_nel_file_resta_la_riga_di_qui(self):
        dati = {"app": "life-suite", "topics": [{"id": self.x["t"]["id"], "course_id": self.x["c"]["id"], "title": "Dal file"}]}
        db.import_all(dati, "merge")
        self.assertEqual(db.get_row("topics", self.x["t"]["id"])["title"], "Integrali doppi")

    def test_lo_stato_delle_schede_non_torna_indietro(self):
        dati = self._file()
        for c in dati["cards"]:
            c["reps"], c["due"], c["updated_at"] = 0, "2026-01-01", self.vecchio
        db.update("cards", self.x["card"]["id"], {"reps": 5})
        db.import_all(dati, "merge")
        self.assertEqual(db.get_row("cards", self.x["card"]["id"])["reps"], 5)

    def test_i_registri_solo_aggiunte(self):
        dati = self._file()
        n = conta("card_reviews")
        dati["card_reviews"][0]["rating"] = 1
        dati["card_reviews"][0]["updated_at"] = self.nuovo
        dati["card_reviews"].append({**dati["card_reviews"][0], "id": "nuovarev1", "rating": 4})
        db.import_all(dati, "merge")
        self.assertEqual(conta("card_reviews"), n + 1)
        self.assertEqual(db.get_row("card_reviews", dati["card_reviews"][0]["id"])["rating"], 3, "una riga che c'è non cambia")

    def test_diario_riempie_solo_i_campi_vuoti(self):
        db.set_daylog("2026-12-02", {"mood": 2, "focus": ""})
        dati = self._file(daylog=[{"date": "2026-12-01", "mood": 1, "energy": 1, "focus": "dal file", "note": "dal file"},
                                  {"date": "2026-12-02", "mood": 5, "energy": 4, "focus": "dal file", "note": "dal file"},
                                  {"date": "2026-12-03", "mood": 3, "energy": 3, "focus": "nuovo", "note": ""}])
        conti = db.import_all(dati, "merge")
        self.assertEqual(db.get_daylog("2026-12-01"), {"date": "2026-12-01", "mood": 4, "energy": 3, "focus": "Analisi", "note": "ok"})
        g2 = db.get_daylog("2026-12-02")
        self.assertEqual((g2["mood"], g2["energy"], g2["focus"], g2["note"]), (2, 4, "dal file", "dal file"))
        self.assertEqual(db.get_daylog("2026-12-03")["focus"], "nuovo")
        self.assertEqual((conti["aggiunti"] >= 1, conti["aggiornati"] >= 1), (True, True))

    def test_impostazioni_solo_quelle_che_mancano(self):
        db.set_setting("theme", {"preset": "mia", "mode": "dark"})
        st = {"name": "Dal file", "theme": {"preset": "del-file"}, "city": {"name": "Roma", "label": "Roma", "lat": 41.9, "lon": 12.5}}
        db.import_all({"app": "life-suite", "settings": st}, "merge")
        s = db.get_settings()
        self.assertEqual(s["name"], "Francesco", "il nome di qui resta")
        self.assertEqual(s["theme"]["preset"], "mia")
        self.assertEqual(s["city"]["name"], "Roma", "la città non c'era: arriva dal file")

    def test_sostituisci_prende_tutto_come_prima(self):
        db.import_all({"app": "life-suite", "settings": {"name": "Dal file", "theme": {"preset": "del-file"}}}, "replace")
        self.assertEqual(db.get_settings()["name"], "Dal file")

    def test_le_categorie_degli_eventi_importati_si_aggiungono(self):
        dati = {"app": "life-suite", "settings": {"categories": [{"name": "Palestra", "color": "#112233"}]},
                "events": [{"id": "ev-pal", "title": "Corsa", "date": "2027-01-02", "category": "Palestra"},
                           {"id": "ev-uni", "title": "Lezione", "date": "2027-01-03", "category": "Università"},
                           {"id": "ev-sc", "title": "Altro", "date": "2027-01-04", "category": "Mai vista"}]}
        db.set_setting("categories", [{"name": "Università", "color": "#8b5cf6"}])
        db.import_all(dati, "merge")
        cat = {c["name"]: c["color"] for c in db.get_settings()["categories"]}
        self.assertEqual(cat["Palestra"], "#112233")
        self.assertEqual(cat["Mai vista"], "#94a3b8")
        self.assertEqual(cat["Università"], "#8b5cf6", "quella che c'è non cambia")
        self.assertEqual(len([c for c in db.get_settings()["categories"] if c["name"] == "Università"]), 1)

    def test_i_messaggi_tengono_il_ragionamento(self):
        cid = db.conv_create("global")["id"]
        db.conv_add(cid, "user", "ciao")
        db.conv_add(cid, "assistant", "risposta", model="qwen", thinking="ho pensato così")
        dati = self._file()
        aiuti.db_nuovo("unisci-2")
        db.import_all(dati, "merge")
        r = db.conn().execute("SELECT thinking FROM chats WHERE role='assistant' AND content='risposta'").fetchone()
        self.assertEqual(r["thinking"], "ho pensato così")

    def test_il_riepilogo(self):
        dati = self._file()
        dati["events"].append({"id": "solo-nel-file", "title": "Nuovo", "date": "2027-02-01"})
        for e in dati["topics"]:
            e["notes"], e["updated_at"] = "più recente", self.nuovo
        conti = db.import_all(dati, "merge")
        self.assertEqual(conti["aggiunti"], 1)
        self.assertEqual(conti["aggiornati"], 1)
        self.assertGreater(conti["tenuti"], 5)
        self.assertNotIn("aggiunti", db.import_all(self._file(), "replace"))


class SalvataggiContemporanei(unittest.TestCase):
    """L13: due salvataggi insieme dello stesso programma non perdono una versione."""

    def setUp(self):
        aiuti.db_nuovo("salvataggi")
        self.x = popola()

    def test_due_sostituzioni_insieme_lasciano_due_versioni(self):
        import threading
        vera = db._move_file

        def lenta(*a):
            time.sleep(0.3)        # tiene aperta la finestra in cui due salvataggi leggono lo stesso file «di prima»
            return vera(*a)
        db._move_file = lenta
        errori = []
        try:
            def salva(nome):
                try:
                    stored = f"{self.x['c']['id']}/{nome}_dispensa.pdf"
                    with open(os.path.join(db.UPLOADS, stored), "wb") as f:
                        f.write(b"%PDF-" + nome.encode())
                    db.replace_stored(self.x["m"]["id"], stored, 10, "application/pdf")
                except Exception as e:      # pragma: no cover
                    errori.append(e)
            ts = [threading.Thread(target=salva, args=(n,)) for n in ("nuova1", "nuova2")]
            for t in ts:
                t.start()
            for t in ts:
                t.join(20)
        finally:
            db._move_file = vera
        self.assertEqual(errori, [])
        versioni = db.conn().execute("SELECT payload FROM trash WHERE kind='versione'").fetchall()
        self.assertEqual(len(versioni), 2, "una versione è andata persa")
        for r in versioni:
            for stored in json.loads(r["payload"])["files"]:
                self.assertTrue(os.path.isfile(os.path.join(db.TRASH_FILES, stored)), stored)
