"""Allegati nella chat (immagini e PDF): caricamento sicuro (tipo dai primi byte, dimensioni, nomi e percorsi decisi dal
server), allegati mandati all'AI SOLO con il loro messaggio, Ollama senza visione, cestino e ripristino con la
conversazione, esportazione .zip andata e ritorno, allegati mai inviati. Con il «claude» finto: nessuna AI vera."""
import io, json, os, time, unittest, urllib.parse, zipfile

import aiuti
from aiuti import leggi_sse
import ai
import db

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PDF = b"%PDF-1.4\n% finto\n"


class NelDatabase(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("allegati-db")
        self.corso = db.insert("courses", {"name": "Analisi"})
        self.scope = f"course:{self.corso['id']}"

    def allegato(self, dati=PNG, nome="foto.png", scope=None, ext="png", mime="image/png"):
        fid = db.new_id()
        stored = f"2026-12/{fid}.{ext}"
        p = db.allegato_path(stored)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(dati)
        return db.insert("chat_files", {"scope": scope or self.scope, "filename": nome, "stored": stored, "mime": mime,
                                        "size": len(dati)}, rid=fid)

    def conversazione(self, allegati):
        conv = db.conv_create(self.scope, "Guarda la foto")
        db.conv_add(conv["id"], "user", "Guarda la foto", attachments=[{"id": a["id"], "name": a["filename"], "mime": a["mime"],
                                                                         "size": a["size"]} for a in allegati])
        db.allegati_lega(allegati, conv["id"])
        db.conv_add(conv["id"], "assistant", "Vedo un integrale")
        return conv

    def test_tipo_dai_primi_byte(self):
        self.assertEqual(db.allegato_kind(PNG[:32]), ("png", "image/png"))
        self.assertEqual(db.allegato_kind(JPG[:32]), ("jpg", "image/jpeg"))
        self.assertEqual(db.allegato_kind(PDF[:32]), ("pdf", "application/pdf"))
        for finto in (b"<html><script>alert(1)</script>", b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"PK\x03\x04zip",
                      b"%PDX", b"GIF8", b""):
            self.assertIsNone(db.allegato_kind(finto[:32]), finto)

    def test_percorsi_solo_dentro_allegati(self):
        for cattivo in ("../life-suite.db", "2026-12/../../x.png", "/etc/passwd", "2026-12/a.exe", "2026-12/a b.png",
                        "2026-12/sub/a.png", "", None):
            with self.assertRaises(ValueError, msg=cattivo):
                db.allegato_path(cattivo)
        self.assertTrue(db.allegato_path("2026-12/abc_1.pdf").startswith(db.allegati_dir() + os.sep))
        self.assertEqual(db.allegato_nome("../../etc/pa\x00sswd.png"), "passwd.png")
        self.assertEqual(db.allegato_nome("C:\\Users\\x\\foto.jpg"), "foto.jpg")
        self.assertEqual(db.allegato_nome(""), "allegato")

    def test_da_usare(self):
        a, b = self.allegato(), self.allegato(scope="global")
        self.assertEqual([r["id"] for r in db.allegati_da_usare([a["id"]], self.scope)], [a["id"]])
        with self.assertRaises(ValueError):
            db.allegati_da_usare([b["id"]], self.scope)                       # di un altro scope
        with self.assertRaises(ValueError):
            db.allegati_da_usare(["../x"], self.scope)
        with self.assertRaises(ValueError):
            db.allegati_da_usare([self.allegato()["id"] for _ in range(6)], self.scope)
        self.conversazione([a])
        with self.assertRaises(ValueError):
            db.allegati_da_usare([a["id"]], self.scope)                       # già usato in un messaggio

    def test_cestino_e_ripristino_con_la_conversazione(self):
        a = self.allegato()
        conv = self.conversazione([a])
        p = db.allegato_path(a["stored"])
        tid = db.soft_delete("conversations", conv["id"])
        self.assertFalse(os.path.exists(p))
        self.assertTrue(os.path.isfile(db.allegato_path(a["stored"], trash=True)))
        self.assertIsNone(db.get_row("chat_files", a["id"]))
        self.assertEqual(db.list_trash()[0]["files"], 1)
        db.restore_trash(tid)
        self.assertTrue(os.path.isfile(p))
        self.assertEqual(db.get_row("chat_files", a["id"])["conversation_id"], conv["id"])
        self.assertEqual(db.conv_messages(conv["id"])[0]["attachments"][0]["name"], "foto.png")
        # con l'esame: tutto nel cestino e indietro
        tid = db.soft_delete("courses", self.corso["id"])
        self.assertFalse(os.path.exists(p))
        db.restore_trash(tid)
        self.assertTrue(os.path.isfile(p))
        # svuotando il cestino il file resta 30 giorni in .eliminati
        db.soft_delete("conversations", conv["id"])
        db.purge_trash()
        self.assertFalse(os.path.exists(db.allegato_path(a["stored"], trash=True)))
        self.assertTrue(any(a["stored"].split("/")[1] in fs for _, _, fs in os.walk(os.path.join(db.TRASH_FILES, db.ELIMINATI))))

    def test_esportazione_zip_andata_e_ritorno(self):
        a, b = self.allegato(), self.allegato(PDF, "esercizi.pdf", ext="pdf", mime="application/pdf")
        conv = self.conversazione([a, b])
        mai = self.allegato()                                                 # mai inviato: non si esporta
        buf = io.BytesIO()
        db.export_zip(buf)
        z = zipfile.ZipFile(io.BytesIO(buf.getvalue()))
        nomi = set(z.namelist())
        self.assertIn("allegati/" + a["stored"], nomi)
        self.assertIn("allegati/" + b["stored"], nomi)
        self.assertNotIn("allegati/" + mai["stored"], nomi)
        dati = json.loads(z.read("life-suite.json"))
        self.assertEqual({r["id"] for r in dati["chat_files"]}, {a["id"], b["id"]})
        # su un'altra installazione
        aiuti.db_nuovo("allegati-db-2")
        path = os.path.join(db.DATA_DIR, "x.zip")
        with open(path, "wb") as f:
            f.write(buf.getvalue())
        db.import_zip(path, "replace")
        with open(db.allegato_path(b["stored"]), "rb") as f:
            self.assertEqual(f.read(), PDF)
        msgs = db.conv_messages(conv["id"])
        self.assertEqual([x["name"] for x in msgs[0]["attachments"]], ["foto.png", "esercizi.pdf"])

    def test_importazione_maliziosa(self):
        """Un archivio con un allegato travestito, uno non elencato, un percorso fuori e una riga senza conversazione."""
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            dati = {"app": "life-suite", "chat_files": [
                {"id": "f1", "conversation_id": "c1", "scope": "global", "stored": "2026-12/f1.png", "mime": "image/png"},
                {"id": "f2", "conversation_id": None, "scope": "global", "stored": "2026-12/f2.png", "mime": "image/png"},
                {"id": "f3", "conversation_id": "c1", "scope": "global", "stored": "../../../evil.png", "mime": "image/png"}]}
            z.writestr("life-suite.json", json.dumps(dati))
            z.writestr("allegati/2026-12/f1.png", b"<html>non un'immagine</html>")
            z.writestr("allegati/2026-12/f2.png", PNG)
            z.writestr("allegati/2026-12/f9.png", PNG)
            z.writestr("allegati/../../../evil.png", PNG)
        path = os.path.join(db.DATA_DIR, "m.zip")
        with open(path, "wb") as f:
            f.write(buf.getvalue())
        db.import_zip(path, "merge")
        self.assertEqual([r["id"] for r in db.list_rows("chat_files")], ["f1"])
        for rel in ("2026-12/f1.png", "2026-12/f2.png", "2026-12/f9.png"):
            self.assertFalse(os.path.exists(os.path.join(db.allegati_dir(), rel)), rel)
        self.assertFalse(os.path.exists(os.path.join(db.DATA_DIR, "..", "evil.png")))

    def test_mai_inviati_si_tolgono_dopo_24_ore(self):
        vecchio, nuovo = self.allegato(), self.allegato()
        usato = self.allegato()
        self.conversazione([usato])
        with db.tx():
            db.conn().execute("UPDATE chat_files SET created_at='2020-01-01T00:00:00' WHERE id IN (?, ?)", (vecchio["id"], usato["id"]))
        self.assertEqual(db.allegati_orfani(), 1)
        self.assertIsNone(db.get_row("chat_files", vecchio["id"]))
        self.assertFalse(os.path.exists(db.allegato_path(vecchio["stored"])))
        self.assertIsNotNone(db.get_row("chat_files", nuovo["id"]))
        self.assertIsNotNone(db.get_row("chat_files", usato["id"]))

    def test_nota_nei_messaggi_di_prima(self):
        self.assertEqual(ai.nota_allegati([{"name": "es.jpg", "mime": "image/jpeg"}, {"name": "t.pdf", "mime": "application/pdf"}]),
                         "[immagine allegata prima: es.jpg]\n[PDF allegato prima: t.pdf]")


class DalServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="allegati")
        cls.corso = cls.s.post("/api/courses", {"name": "Fisica"}).json
        cls.scope = f"course:{cls.corso['id']}"

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def carica(self, dati, nome="foto.png", scope=None):
        q = urllib.parse.urlencode({"scope": scope or self.scope})
        return self.s.chiedi("POST", f"/api/ai/allegati?{q}", dati=dati,
                             intestazioni={"X-Filename": urllib.parse.quote(nome), "Content-Type": "application/octet-stream"})

    def chat(self, testo, allegati=(), conv=None, scope=None, risposta="ok"):
        self.s.risposta_ai(risposta)
        corpo = {"scope": scope or self.scope, "message": testo, "attachments": list(allegati)}
        if conv:
            corpo["conversation_id"] = conv
        r = self.s.post("/api/ai/chat", corpo)
        return r, (leggi_sse(r.corpo) if r.stato == 200 else None)

    def test_caricamento_sicuro(self):
        r = self.carica(PNG, "../../schermata.png")
        self.assertEqual(r.stato, 201, r)
        self.assertEqual((r.json["name"], r.json["mime"]), ("schermata.png", "image/png"))
        riga = self.s.sql("SELECT stored, conversation_id FROM chat_files WHERE id=?", (r.json["id"],))[0]
        self.assertRegex(riga[0], r"^\d{4}-\d{2}/[A-Za-z0-9_-]+\.png$")
        self.assertIsNone(riga[1])
        # il nome non decide il tipo: un JPEG chiamato .png diventa .jpg; un HTML chiamato .jpg è rifiutato
        self.assertEqual(self.carica(JPG, "foto.png").json["name"], "foto.jpg")
        for dati, nome in ((b"<html><script>alert(1)</script></html>", "foto.jpg"), (b"<svg onload='x'/>", "disegno.png"),
                           (b"PK\x03\x04" + b"0" * 40, "compiti.pdf"), (b"%PDX finto", "finto.pdf")):
            self.assertEqual(self.carica(dati, nome).stato, 415, nome)
        self.assertEqual(self.carica(b"").stato, 413)
        self.assertEqual(self.carica(PNG + b"0" * (10 * 1024 * 1024)).stato, 413)           # immagine oltre 10 MB
        self.assertEqual(self.carica(PNG, scope="course:../../x").stato, 400)
        self.assertEqual(self.carica(PNG, scope="course:nonesiste").stato, 400)
        # lettura: tipo dal database e nosniff
        g = self.s.get(f"/api/ai/allegati/{r.json['id']}")
        self.assertEqual((g.stato, g.corpo), (200, PNG))
        self.assertEqual(g.h("X-Content-Type-Options"), "nosniff")
        self.assertEqual(self.s.get("/api/ai/allegati/..%2F..%2Fx").stato, 404)
        self.assertEqual(self.s.get("/api/chat_files").stato, 404)                         # niente CRUD generico

    def test_mandati_solo_con_il_loro_messaggio(self):
        a = self.carica(PNG, "esercizio.png").json
        r, ev = self.chat("Risolvi l'esercizio", [a["id"]], risposta="Ecco la soluzione")
        cid = ev[-1]["conversation_id"]
        ch = self.s.chiamate_ai()[-1]
        dirs = [ch["argv"][i + 1] for i, x in enumerate(ch["argv"]) if x == "--add-dir"]
        self.assertEqual(len(dirs), 1)
        self.assertEqual(ch["cartelle"][dirs[0]], ["01-esercizio.png"])                     # A2: solo l'allegato
        self.assertIn("01-esercizio.png", ch["prompt"])
        msgs = self.s.get(f"/api/ai/conversations/{cid}").json["messages"]
        self.assertEqual(msgs[0]["attachments"], [{"id": a["id"], "name": "esercizio.png", "mime": "image/png", "size": len(PNG)}])
        # il messaggio dopo: l'AI sa che c'era, ma non lo riceve di nuovo
        self.chat("E il punto b?", conv=cid)
        ch = self.s.chiamate_ai()[-1]
        self.assertNotIn("--add-dir", ch["argv"])
        self.assertIn("[immagine allegata prima: esercizio.png]", ch["prompt"])
        # un allegato già usato non si può riusare (va riallegato)
        r, _ = self.chat("Di nuovo", [a["id"]], conv=cid)
        self.assertEqual(r.stato, 400)
        # né in un altro scope
        b = self.carica(PNG, scope="global").json
        r, _ = self.chat("x", [b["id"]])
        self.assertEqual(r.stato, 400)
        self.assertEqual(self.chat("x", ["a"] * 6)[0].stato, 400)

    def test_risposta_fallita_lascia_l_allegato_libero(self):
        a = self.carica(PDF, "testo.pdf").json
        r, ev = self.chat("Leggi", [a["id"]], risposta="!!ERRORE limite")
        self.assertEqual(ev[-1]["t"], "error")
        self.assertIsNone(self.s.sql("SELECT conversation_id FROM chat_files WHERE id=?", (a["id"],))[0][0])
        r, ev = self.chat("Leggi", [a["id"]])
        self.assertEqual(ev[-1]["t"], "done")

    def test_salva_nei_materiali(self):
        f = self.s.post("/api/folders", {"course_id": self.corso["id"], "name": "Foto"}).json
        altro = self.s.post("/api/courses", {"name": "Altro"}).json
        a = self.carica(PNG, "lavagna.png").json
        self.chat("Guarda", [a["id"]])
        m = self.s.post(f"/api/ai/allegati/{a['id']}/materiale", {"course_id": self.corso["id"], "folder_id": f["id"]})
        self.assertEqual(m.stato, 201, m)
        self.assertEqual((m.json["folder_id"], m.json["filename"], m.json["mime"]), (f["id"], "lavagna.png", "image/png"))
        self.assertEqual(self.s.get(f"/api/files/{m.json['id']}").corpo, PNG)
        r = self.s.post(f"/api/ai/allegati/{a['id']}/materiale", {"course_id": altro["id"], "folder_id": f["id"]})
        self.assertEqual(r.stato, 400)                                                      # cartella di un altro esame
        self.assertEqual(self.s.post(f"/api/ai/allegati/{a['id']}/materiale", {}).stato, 400)

    def test_ollama_senza_visione_rifiutato_prima(self):
        self.s.put("/api/settings", {"ai": {"provider": "ollama", "ollama_url": "http://127.0.0.1:9", "ollama_model": "llama3.1"}})
        try:
            a = self.carica(PNG).json
            r, _ = self.chat("Cosa vedi?", [a["id"]])
            self.assertEqual(r.stato, 400)
            self.assertIn("non legge le immagini", r.json["error"])
            self.assertFalse(self.s.get("/api/ai/models").json["ollama"]["vision"])
        finally:
            self.s.put("/api/settings", {"ai": {"provider": "claude_code"}})

    def test_eliminare_la_conversazione_porta_gli_allegati_nel_cestino(self):
        a = self.carica(PNG, "x.png").json
        _, ev = self.chat("Guarda", [a["id"]])
        cid = ev[-1]["conversation_id"]
        tid = self.s.delete(f"/api/ai/conversations/{cid}").json["trash_id"]
        self.assertEqual(self.s.get(f"/api/ai/allegati/{a['id']}").stato, 404)
        self.assertEqual(self.s.post(f"/api/trash/{tid}/restore").stato, 200)
        self.assertEqual(self.s.get(f"/api/ai/allegati/{a['id']}").corpo, PNG)


class ConOllama(unittest.TestCase):
    """Ollama: con un modello senza visione la richiesta con immagini è rifiutata con un messaggio chiaro; con la
    visione le immagini vanno nel campo images; i PDF mai."""

    def setUp(self):
        aiuti.db_nuovo("allegati-ollama")
        self.visione, self.mandato = False, None
        prova = self

        class Risposta:
            def __init__(self, corpo):
                self.corpo = corpo

            def read(self):
                return self.corpo

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def __iter__(self):
                return iter([json.dumps({"message": {"content": "ok"}, "done": True}).encode()])

        def apri(req, timeout=None):
            if req.full_url.endswith("/api/show"):
                return Risposta(json.dumps({"capabilities": ["completion"] + (["vision"] if prova.visione else [])}).encode())
            prova.mandato = json.loads(req.data)
            return Risposta(b"")
        self._orig, ai.urllib.request.urlopen = ai.urllib.request.urlopen, apri
        ai._VISIONE.clear()
        db.set_setting("ai", {**db.get_settings()["ai"], "provider": "ollama", "ollama_model": "llava"})

    def tearDown(self):
        ai.urllib.request.urlopen = self._orig
        ai._VISIONE.clear()

    def test_senza_visione_avviso_chiaro(self):
        cfg = db.get_settings()["ai"]
        self.assertIn("non legge le immagini", ai.problema_ollama([{"mime": "image/png"}], cfg))
        self.assertIn("PDF", ai.problema_ollama([{"mime": "application/pdf"}], cfg))
        self.assertIsNone(ai.problema_ollama([], cfg))

    def test_con_visione_le_immagini_vanno_nel_campo_images(self):
        self.visione = True
        cfg = db.get_settings()["ai"]
        self.assertIsNone(ai.problema_ollama([{"mime": "image/png"}], cfg))
        self.assertIn("PDF", ai.problema_ollama([{"mime": "application/pdf"}], cfg))
        stored = "2026-12/abc.png"
        p = db.allegato_path(stored)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(PNG)
        m = ai.allegato_come_materiale({"filename": "abc.png", "mime": "image/png", "size": len(PNG), "stored": stored})
        "".join(ai.stream_ollama("S", [], "cosa vedi?", [m], cfg))
        self.assertEqual(len(self.mandato["messages"][-1]["images"]), 1)
        self.assertNotIn("non leggibili", self.mandato["messages"][-1]["content"])


if __name__ == "__main__":
    unittest.main()
