"""server.py: ogni rotta API su una copia avviata con PORT=8799 e dati temporanei. Casi normali, dati sbagliati
o mancanti, file troppo grandi. Le prove di sicurezza (PIN, rete, percorsi malevoli, codice) sono in test_sicurezza.py."""
import hashlib, http.client, json, os, socket, time, unittest

import aiuti
from aiuti import leggi_sse

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


def risposta_o_niente(fn):
    """Il server deve rispondere sempre: se chiude la connessione senza risposta (eccezione non gestita) → None."""
    try:
        return fn()
    except (http.client.RemoteDisconnected, ConnectionResetError, http.client.BadStatusLine):
        return None


class ConServer(unittest.TestCase):
    host = "127.0.0.1"

    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(host=cls.host, nome=cls.__name__)

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def esame(self, **kw):
        r = self.s.post("/api/courses", {"name": "Esame di prova", **kw})
        self.assertEqual(r.stato, 201, r)
        return r.json


class Avvio(ConServer):
    """L'avvio deve rispondere subito, anche su un computer appena configurato (le prove su GitHub, o il Mac di un utente
    nuovo): niente ricerche di rete prima di aprire la porta, e le pulizie dopo."""

    def test_la_porta_si_apre_senza_ricerca_dns(self):
        """HTTPServer di Python chiama socket.getfqdn() (DNS inverso, a volte decine di secondi): qui non deve succedere."""
        from unittest import mock
        import server
        def mai(*a, **kw):
            raise AssertionError("getfqdn chiamata all'apertura della porta")
        with mock.patch.object(socket, "getfqdn", mai), mock.patch.object(socket, "gethostbyaddr", mai):
            srv = server.Server(("127.0.0.1", 0), server.Handler)
        try:
            self.assertEqual(srv.server_port, srv.server_address[1])
        finally:
            srv.server_close()

    def test_il_registro_dice_in_quanto_e_partita(self):
        self.assertRegex(self.s.registro(), r"Pronta in \d+\.\d s")

    def test_le_pulizie_vanno_dopo_l_avvio(self):
        """main() apre la porta prima di allegati orfani, richieste a metà e modello di riserva (che chiede a Ollama)."""
        import inspect, server
        main = inspect.getsource(server.main)
        self.assertLess(main.index("Server((HOST, PORT), Handler)"), main.index("dopo_l_avvio"))
        for chiamata in ("allegati_orfani", "pulisci_richieste", "migra_riserva"):
            self.assertNotIn(chiamata, main)
            self.assertIn(chiamata, inspect.getsource(server.dopo_l_avvio))

    def test_le_richieste_a_meta_di_questo_avvio_non_si_toccano(self):
        import ai, db
        base = os.path.join(ai.WORKDIR, "richieste")
        os.makedirs(os.path.join(base, "vecchia"), exist_ok=True)
        os.makedirs(os.path.join(base, "nuova"), exist_ok=True)
        passato = ai.AVVIO - 100
        os.utime(os.path.join(base, "vecchia"), (passato, passato))
        ai.pulisci_richieste()
        self.assertFalse(os.path.exists(os.path.join(base, "vecchia")))
        self.assertTrue(os.path.exists(os.path.join(base, "nuova")))


class Statici(ConServer):
    def test_pagina_e_script(self):
        r = self.s.get("/")
        self.assertEqual(r.stato, 200)
        self.assertIn("text/html", r.h("Content-Type"))
        r = self.s.get("/js/app.js")
        self.assertEqual((r.stato, r.h("Content-Type")), (200, "text/javascript; charset=utf-8"))
        r2 = self.s.get("/js/app.js", intestazioni={"If-None-Match": r.h("ETag")})
        self.assertEqual(r2.stato, 304)

    def test_percorsi_fuori_da_static(self):
        indice = self.s.get("/").corpo
        for p in ("/../data/life-suite.db", "/..%2f..%2fserver.py", "/js/../../server.py", "/../../../etc/passwd"):
            r = self.s.get(p)
            self.assertEqual(r.corpo, indice, p)

    def test_metodi_non_permessi(self):
        self.assertEqual(self.s.post("/index.html", {}).stato, 405)
        self.assertEqual(self.s.get("/api/qualcosa-che-non-esiste").stato, 404)


class Raccolte(ConServer):
    def test_bootstrap(self):
        b = self.s.get("/api/bootstrap").json
        for k in ("settings", "today", "ai", "server", "events", "tasks", "courses", "materials", "backgrounds", "memoria"):
            self.assertIn(k, b)
        self.assertEqual(b["server"]["port"], aiuti.PORTA)
        self.assertTrue(b["server"]["local"])
        self.assertEqual(b["settings"]["ai"]["api_key"], "")

    def test_crud_evento_e_cestino(self):
        r = self.s.post("/api/events", {"title": "Lezione", "date": "2026-12-02", "start": "09:00", "links": [{"url": "https://x.org"}]})
        self.assertEqual(r.stato, 201)
        eid = r.json["id"]
        self.assertEqual(self.s.get(f"/api/events/{eid}").json["links"][0]["url"], "https://x.org")
        self.assertTrue(any(e["id"] == eid for e in self.s.get("/api/events").json))
        r = self.s.put(f"/api/events/{eid}", {"title": "Lezione spostata", "done": True})
        self.assertEqual((r.json["title"], r.json["done"]), ("Lezione spostata", True))
        tid = self.s.delete(f"/api/events/{eid}").json["trash_id"]
        self.assertEqual(self.s.get(f"/api/events/{eid}").stato, 404)
        self.assertTrue(any(v["id"] == tid for v in self.s.get("/api/trash").json))
        self.assertEqual(self.s.post(f"/api/trash/{tid}/restore").stato, 200)
        self.assertEqual(self.s.get(f"/api/events/{eid}").json["title"], "Lezione spostata")

    def test_id_sconosciuti(self):
        self.assertEqual(self.s.get("/api/tasks/nonesiste").stato, 404)
        self.assertEqual(self.s.put("/api/tasks/nonesiste", {"title": "x"}).stato, 404)
        self.assertEqual(self.s.delete("/api/tasks/nonesiste").stato, 404)
        self.assertEqual(self.s.post("/api/trash/999999/restore").stato, 404)

    def test_json_non_valido(self):
        r = self.s.chiedi("POST", "/api/events", dati=b"{non json", intestazioni={"Content-Type": "application/json"})
        self.assertEqual(r.stato, 400)

    def test_corpo_troppo_grande(self):
        r = risposta_o_niente(lambda: self.s.chiedi("POST", "/api/events", dati=b"{}",
                                                    intestazioni={"Content-Length": str(21 * 1024 * 1024),
                                                                  "Content-Type": "application/json"}, timeout=5))
        self.assertTrue(r is None or r.stato in (400, 413))


class DatiSbagliati(ConServer):
    """Richieste con dati sbagliati: il server deve rispondere con un errore chiaro e restare utilizzabile.
    Server a parte, perché oggi una di queste richieste blocca le scritture di tutte le prove successive."""

    def test_json_che_non_e_un_oggetto(self):
        """un corpo JSON che è una lista o un numero fa cadere la richiesta senza risposta."""
        r = risposta_o_niente(lambda: self.s.chiedi("POST", "/api/events", dati=b"[1, 2]",
                                                    intestazioni={"Content-Type": "application/json"}))
        self.assertIsNotNone(r, "il server ha chiuso la connessione senza rispondere")
        self.assertEqual(r.stato, 400)

    def test_campo_obbligatorio_mancante(self):
        """un evento senza titolo o data fa cadere la richiesta (errore SQLite non gestito) invece di dire cosa manca."""
        r = risposta_o_niente(lambda: self.s.post("/api/events", {"title": "senza data"}))
        self.assertIsNotNone(r, "il server ha chiuso la connessione senza rispondere")
        self.assertEqual(r.stato, 400)

    def test_z_dopo_una_scrittura_fallita_si_salva_ancora(self):
        """dopo una scrittura fallita (es. un'azione dell'AI con un evento senza data) il database resta bloccato:
        ogni salvataggio successivo fallisce dopo 15 s, finché il server non viene riavviato."""
        risposta_o_niente(lambda: self.s.post("/api/tasks", {"notes": "attività senza titolo"}))
        r = risposta_o_niente(lambda: self.s.post("/api/goals", {"title": "Obiettivo dopo l'errore"}, timeout=25))
        self.assertTrue(r is not None and r.stato == 201, "il salvataggio dopo l'errore non è riuscito")


class Altre(ConServer):
    def test_cartelle(self):
        c = self.esame()
        self.assertEqual(self.s.post("/api/folders", {"course_id": c["id"], "name": "  "}).stato, 400)
        a = self.s.post("/api/folders", {"course_id": c["id"], "name": " Esercizi "}).json
        self.assertEqual(a["name"], "Esercizi")
        b = self.s.post("/api/folders", {"course_id": c["id"], "name": "2024", "parent_id": a["id"]}).json
        self.assertEqual(self.s.put(f"/api/folders/{a['id']}", {"parent_id": b["id"]}).stato, 400)

    def test_impostazioni(self):
        r = self.s.put("/api/settings", {"name": "Prova", "ai": {"api_key": "sk-prova", "provider": "claude_code"},
                                         "code": {"cpu_s": 99999, "mem_mb": "x"}, "memoria": {"nuove_al_giorno": -5}})
        s = r.json
        self.assertEqual((s["name"], s["ai"]["api_key"], s["ai"]["has_api_key"]), ("Prova", "", True))
        self.assertEqual((s["code"]["cpu_s"], s["code"]["mem_mb"]), (120, 512))
        self.assertEqual(s["memoria"]["nuove_al_giorno"], 0)
        s = self.s.put("/api/settings", {"ai": {"api_key": ""}}).json
        self.assertTrue(s["ai"]["has_api_key"])                 # campo vuoto = non cambiare
        s = self.s.put("/api/settings", {"ai": {"clear_api_key": True}}).json
        self.assertFalse(s["ai"]["has_api_key"])
        self.assertNotIn("sk-prova", self.s.get("/api/export").testo)

    def test_diario(self):
        r = self.s.put("/api/daylog/2026-12-01", {"mood": 4, "focus": "Analisi", "ignoto": 1})
        self.assertEqual((r.json["mood"], r.json["focus"]), (4, "Analisi"))
        self.assertEqual(self.s.get("/api/daylog/2026-12-01").json["focus"], "Analisi")

    def test_meteo_senza_citta_non_va_in_rete(self):
        self.assertEqual(self.s.get("/api/weather").json, {"configured": False})


class File(ConServer):
    def interrotto(self, percorso, metodo="POST", intestazioni=None):
        """Manda una richiesta che dichiara 1000 byte, ne spedisce 100 e chiude la connessione (Wi-Fi caduto)."""
        h = {"Host": f"127.0.0.1:{aiuti.PORTA}", "Content-Length": "1000", "Content-Type": "application/octet-stream",
             **(intestazioni or {})}
        with socket.create_connection(("127.0.0.1", aiuti.PORTA), timeout=10) as so:
            so.sendall((f"{metodo} {percorso} HTTP/1.1\r\n" + "".join(f"{k}: {v}\r\n" for k, v in h.items()) + "\r\n").encode()
                       + b"x" * 100)
            so.shutdown(socket.SHUT_WR)
            try:
                so.recv(4096)
            except OSError:
                pass
        time.sleep(0.3)

    def test_caricamento_interrotto_non_diventa_un_materiale(self):
        """D9: un caricamento interrotto a metà non viene salvato come materiale (né resta un file a metà)."""
        c = self.esame()
        self.interrotto(f"/api/upload?course_id={c['id']}", intestazioni={"X-Filename": "interrotto.pdf"})
        self.assertNotIn("interrotto.pdf", [m["filename"] for m in self.s.get("/api/materials").json])
        cartella = os.path.join(self.s.dati, "uploads", c["id"])
        self.assertEqual(os.listdir(cartella) if os.path.isdir(cartella) else [], [])

    def test_nuova_versione_interrotta_non_rovina_il_file(self):
        """D9: un salvataggio del Laboratorio codice interrotto a metà lascia il file com'era."""
        c = self.esame()
        m = self.s.carica(c["id"], "main.c", b"int main(){return 0;}").json
        prima = len(self.s.get("/api/trash").json)
        self.interrotto(f"/api/files/{m['id']}", metodo="PUT")
        self.assertEqual(self.s.get(f"/api/files/{m['id']}").corpo, b"int main(){return 0;}")
        self.assertEqual(len(self.s.get("/api/trash").json), prima, "è comparsa una «versione precedente»")

    def test_carica_e_apri(self):
        c = self.esame()
        r = self.s.carica(c["id"], "Appunti%20%C3%A8.txt", b"ciao")
        self.assertEqual(r.stato, 201)
        m = r.json
        self.assertEqual((m["filename"], m["size"], m["course_id"]), ("Appunti è.txt", 4, c["id"]))
        f = self.s.get(f"/api/files/{m['id']}")
        self.assertEqual(f.corpo, b"ciao")
        self.assertIn("filename*=UTF-8''Appunti%20%C3%A8.txt", f.h("Content-Disposition"))

    def test_impronta_al_caricamento_e_sostituisci(self):
        """Doppioni: il server salva l'impronta del file arrivato; «Sostituisci» (replace=id) mette il file nuovo al posto
        del materiale vecchio (stessa cartella e titolo) e manda quello vecchio nel cestino; solo materiali dello
        stesso esame; l'impronta non si cambia dal browser."""
        c, altro = self.esame(), self.esame()
        f = self.s.post("/api/folders", {"course_id": c["id"], "name": "Esami"}).json
        m = self.s.carica(c["id"], "esame.pdf", b"versione 1", folder_id=f["id"], title="Esame%20di%20luglio").json
        self.assertEqual(m["sha256"], hashlib.sha256(b"versione 1").hexdigest())
        imp = self.s.post("/api/impronte", {"course_id": c["id"], "sizes": [10, 99]}).json
        self.assertEqual(imp, {m["id"]: m["sha256"]})
        self.assertEqual(self.s.post("/api/impronte", {"course_id": "nonesiste", "sizes": [1]}).stato, 400)
        self.assertEqual(self.s.post("/api/impronte", {"course_id": c["id"]}).stato, 400)
        prima = len(self.s.get("/api/trash").json)
        r = self.s.carica(c["id"], "Esame%20nuovo.pdf", b"versione 2!", replace=m["id"])
        self.assertEqual(r.stato, 200)
        n = r.json["material"]
        self.assertEqual((n["id"], n["folder_id"], n["title"], n["filename"], n["size"]), (m["id"], f["id"], "Esame di luglio", "Esame nuovo.pdf", 11))
        self.assertEqual(n["sha256"], hashlib.sha256(b"versione 2!").hexdigest())
        self.assertEqual(self.s.get(f"/api/files/{m['id']}").corpo, b"versione 2!")
        self.assertEqual(len(self.s.get("/api/trash").json), prima + 1, "la versione vecchia va nel cestino")
        self.assertEqual(len([x for x in self.s.get("/api/materials").json if x["course_id"] == c["id"]]), 1)
        # un materiale di un altro esame, o che non c'è: niente
        self.assertEqual(self.s.carica(altro["id"], "x.pdf", b"x", replace=m["id"]).stato, 404)
        self.assertEqual(self.s.carica(c["id"], "x.pdf", b"x", replace="nonesiste").stato, 404)
        self.assertEqual(self.s.get(f"/api/files/{m['id']}").corpo, b"versione 2!")
        # l'impronta la decide il server
        self.s.put(f"/api/materials/{m['id']}", {"sha256": "finta", "title": "Luglio"})
        x = self.s.get(f"/api/materials/{m['id']}").json
        self.assertEqual((x["title"], x["sha256"]), ("Luglio", n["sha256"]))

    def test_argomento_e_cartella_di_un_altro_esame_ignorati(self):
        a, b = self.esame(), self.esame()
        t = self.s.post("/api/topics", {"course_id": b["id"], "title": "altro"}).json
        f = self.s.post("/api/folders", {"course_id": b["id"], "name": "altro"}).json
        m = self.s.carica(a["id"], "x.txt", b"x", topic_id=t["id"], folder_id=f["id"]).json
        self.assertEqual((m["topic_id"], m["folder_id"]), (None, None))

    def test_caricamento_sbagliato(self):
        c = self.esame()
        self.assertEqual(self.s.carica("nonesiste", "x.txt", b"x").stato, 400)
        self.assertEqual(self.s.chiedi("POST", f"/api/upload?course_id={c['id']}", dati=b"").stato, 413)
        r = risposta_o_niente(lambda: self.s.chiedi(
            "POST", f"/api/upload?course_id={c['id']}", dati=b"x",
            intestazioni={"Content-Length": str(201 * 1024 * 1024), "X-Filename": "enorme.bin"}, timeout=5))
        self.assertTrue(r is not None and r.stato == 413, r)

    def test_nuova_versione_di_un_file(self):
        c = self.esame()
        m = self.s.carica(c["id"], "main.c", b"int main(){}").json
        r = self.s.chiedi("PUT", f"/api/files/{m['id']}", dati=b"int main(){return 1;}", intestazioni={"X-Mime": "text/x-c"})
        self.assertEqual(r.stato, 200)
        self.assertEqual(self.s.get(f"/api/files/{m['id']}").corpo, b"int main(){return 1;}")
        self.assertIsNotNone(r.json["trash_id"])
        self.assertEqual(self.s.chiedi("PUT", "/api/files/nonesiste", dati=b"x").stato, 404)
        r = risposta_o_niente(lambda: self.s.chiedi("PUT", f"/api/files/{m['id']}", dati=b"x" * (2 * 1024 * 1024 + 10)))
        self.assertTrue(r is not None and r.stato == 413, r)

    def test_sfondi(self):
        r = self.s.chiedi("POST", "/api/backgrounds", dati=JPG, intestazioni={"X-Filename": "foto.jpg", "X-Width": "800"})
        self.assertEqual(r.stato, 201)
        bid = r.json["id"]
        self.assertEqual(self.s.get(f"/api/backgrounds/{bid}/file").corpo, JPG)
        self.assertEqual(self.s.chiedi("PUT", f"/api/backgrounds/{bid}/thumb", dati=PNG).stato, 415)
        self.assertEqual(self.s.chiedi("PUT", f"/api/backgrounds/{bid}/thumb", dati=JPG).stato, 200)
        self.assertEqual(self.s.chiedi("POST", "/api/backgrounds", dati=b"<svg><script>alert(1)</script></svg>").stato, 415)
        self.assertEqual(self.s.chiedi("POST", "/api/backgrounds", dati=b"").stato, 400)
        r = self.s.chiedi("POST", "/api/backgrounds", dati=JPG + b"0" * (15 * 1024 * 1024))
        self.assertEqual(r.stato, 413)
        self.assertEqual(self.s.delete(f"/api/backgrounds/{bid}").stato, 200)
        self.assertEqual(self.s.get(f"/api/backgrounds/{bid}/file").stato, 404)


class CestinoBackupExport(ConServer):
    def test_backup(self):
        r = self.s.post("/api/backups")
        self.assertEqual(r.stato, 201)
        nome = r.json["name"]
        self.assertIn(nome, [b["name"] for b in self.s.get("/api/backups").json])
        scaricato = self.s.get(f"/api/backups/{nome}")
        import io, zipfile
        self.assertEqual((scaricato.h("Content-Type"), scaricato.h("Content-Disposition")), ("application/zip", f"attachment; filename={nome[:-3]}.zip"))
        self.assertTrue(zipfile.ZipFile(io.BytesIO(scaricato.corpo)).read("life-suite.db").startswith(b"SQLite format 3"))
        self.assertEqual(self.s.get("/api/backups/..%2Flife-suite.db").stato, 404)
        self.assertEqual(self.s.post("/api/backups/manuale-20000101-000000.db/restore").stato, 404)
        self.assertEqual(self.s.post(f"/api/backups/{nome}/restore").stato, 200)

    def test_esportazione_e_importazione_zip(self):
        """M4: «Esporta tutto» dà un .zip (JSON e immagini della Memoria); l'importazione accetta il .zip e il .json di prima."""
        import io, zipfile
        c = self.s.post("/api/courses", {"name": "Da zippare"}).json
        k = self.s.post("/api/memoria/cards", {"course_id": c["id"], "title": "Con immagine"}).json
        img = self.s.chiedi("POST", f"/api/memoria/cards/{k['id']}/image", dati=PNG).json["card"]["image"]
        r = self.s.get("/api/export?formato=zip")
        self.assertEqual(r.h("Content-Type"), "application/zip")
        self.assertIn(".zip", r.h("Content-Disposition"))
        z = zipfile.ZipFile(io.BytesIO(r.corpo))
        self.assertIn(f"memoria/{img}", z.namelist())
        self.assertIn("Da zippare", z.read("life-suite.json").decode())
        os.remove(os.path.join(self.s.dati, "memoria", img))          # sulla copia di prova: l'immagine sparisce...
        r2 = self.s.chiedi("POST", "/api/import?mode=merge", dati=r.corpo, intestazioni={"Content-Type": "application/zip"})
        self.assertEqual((r2.stato, r2.json["counts"]["immagini"]), (200, 1))
        self.assertEqual(self.s.get(f"/api/memoria/img/{img}").corpo, PNG)   # ...e torna dall'archivio
        for corpo, modo in ((b"non zip", "merge"), (r.corpo, "cancella")):
            self.assertEqual(self.s.chiedi("POST", f"/api/import?mode={modo}", dati=corpo, intestazioni={"Content-Type": "application/zip"}).stato, 400)

    def test_export_import(self):
        self.s.post("/api/goals", {"title": "Obiettivo da esportare"})
        r = self.s.get("/api/export")
        self.assertIn("attachment", r.h("Content-Disposition"))
        dati = r.json
        self.assertEqual(self.s.post("/api/import", {"mode": "cancella-tutto", "data": dati}).stato, 400)
        self.assertEqual(self.s.post("/api/import", {"mode": "replace", "data": {"app": "altro"}}).stato, 400)
        r = self.s.post("/api/import", {"mode": "replace", "data": dati})
        self.assertEqual(r.stato, 200)
        self.assertIn("Obiettivo da esportare", [g["title"] for g in self.s.get("/api/goals").json])

    def test_elimina_una_voce_non_svuota_tutto(self):
        """DELETE /api/trash/<id non numerico> (es. «undefined») svuota l'intero cestino."""
        a = self.s.post("/api/links", {"course_id": "x", "title": "a", "url": "https://a.org"}).json
        b = self.s.post("/api/links", {"course_id": "x", "title": "b", "url": "https://b.org"}).json
        self.s.delete(f"/api/links/{a['id']}")
        self.s.delete(f"/api/links/{b['id']}")
        prima = len(self.s.get("/api/trash").json)
        self.s.delete("/api/trash/undefined")
        self.assertEqual(len(self.s.get("/api/trash").json), prima, "il cestino è stato svuotato del tutto")

    def test_id_del_cestino_non_validi(self):
        """D2: «0», un id negativo o uno con altro dopo rispondono 400 e non toccano il cestino; DELETE /api/trash lo svuota."""
        a = self.s.post("/api/links", {"course_id": "x", "title": "a", "url": "https://a.org"}).json
        self.s.delete(f"/api/links/{a['id']}")
        prima = len(self.s.get("/api/trash").json)
        for p in ("/api/trash/0", "/api/trash/-1", "/api/trash/abc/restore"):
            self.assertEqual(self.s.delete(p).stato if "restore" not in p else self.s.post(p).stato, 400, p)
        self.assertEqual(len(self.s.get("/api/trash").json), prima)
        self.assertEqual(self.s.delete("/api/trash").stato, 200)
        self.assertEqual(self.s.get("/api/trash").json, [])


class Memoria(ConServer):
    def test_schede_ripasso_immagini(self):
        c = self.esame()
        r = self.s.post("/api/memoria/cards", {"course_id": c["id"], "kind": "domanda", "front": "2+2?", "back": "4"})
        self.assertEqual(r.stato, 201)
        cid = r.json["id"]
        self.assertEqual(self.s.post("/api/memoria/cards", {"course_id": "nonesiste", "title": "x"}).stato, 400)
        self.assertEqual(self.s.get("/api/memoria/cards?course_id=" + c["id"]).json["total"], 1)
        self.assertEqual(self.s.post(f"/api/memoria/cards/{cid}/review", {"rating": 9}).stato, 400)
        rv = self.s.post(f"/api/memoria/cards/{cid}/review", {"rating": 3}).json
        self.assertEqual(self.s.post(f"/api/memoria/reviews/{rv['review_id']}/undo").json["card"]["srs_state"], "nuova")
        img = self.s.chiedi("POST", f"/api/memoria/cards/{cid}/image", dati=PNG)
        self.assertEqual(img.stato, 200)
        rel = img.json["card"]["image"]
        self.assertEqual(self.s.get(f"/api/memoria/img/{rel}").corpo, PNG)
        self.assertEqual(self.s.chiedi("POST", f"/api/memoria/cards/{cid}/image", dati=b"GIF? no").stato, 415)
        self.assertIn(self.s.get("/api/memoria/img/../../life-suite.db").stato, (400, 404))
        self.assertEqual(self.s.get("/api/memoria/cards/nonesiste").stato, 404)
        batch = self.s.post("/api/memoria/cards/batch", {"course_id": c["id"], "cards": [{"front": "a?", "back": "b"}]})
        self.assertEqual(len(batch.json["cards"]), 1)
        self.assertEqual(self.s.delete(f"/api/memoria/cards/{cid}").stato, 200)
        for p in ("oggi", "stats", "tags", "titoli?q=a", "sessione"):
            self.assertEqual(self.s.get(f"/api/memoria/{p}").stato, 200, p)

    def test_collegamenti_grafo_e_proposte_del_tutor(self):
        """Fase 2: «Collega» e togli (nel cestino), il grafo, le proposte del tutor (claude finto, numeri controllati)."""
        c = self.esame()
        nuova = lambda **kw: self.s.post("/api/memoria/cards", {"course_id": c["id"], **kw}).json
        a = nuova(title="Fubini")
        b = nuova(title="Polari", content="Con [[Fubini]] e [[Jacobiano]]")
        x = nuova(title="Serie")
        v = self.s.get(f"/api/memoria/cards/{b['id']}").json
        self.assertEqual(v["links"]["wiki"], {"Fubini": a["id"], "Jacobiano": None})
        self.assertEqual([y["title"] for y in self.s.get(f"/api/memoria/cards/{a['id']}").json["links"]["entranti"]], ["Polari"])
        r = self.s.post(f"/api/memoria/cards/{x['id']}/links", {"dst_id": a["id"]})
        self.assertEqual([y["title"] for y in r.json["links"]["uscenti"]], ["Fubini"])
        self.assertEqual(self.s.post(f"/api/memoria/cards/{x['id']}/links", {"dst_id": x["id"]}).stato, 400)
        self.assertEqual(self.s.post(f"/api/memoria/cards/{x['id']}/links", {"dst_id": "nonesiste"}).stato, 404)
        g = self.s.get(f"/api/memoria/cards/{a['id']}/grafo?livelli=2").json
        self.assertEqual(sorted(n["title"] for n in g["nodes"]), ["Fubini", "Polari", "Serie"])
        self.assertEqual(self.s.get("/api/memoria/cards/nonesiste/grafo").stato, 404)
        self.assertEqual(self.s.get(f"/api/memoria/cards?course_id={c['id']}&q=Fubini").json["items"][0]["n_links"], 2)
        d = self.s.delete(f"/api/memoria/cards/{x['id']}/links/{a['id']}")
        self.assertEqual((d.json["links"]["uscenti"], bool(d.json["trash_id"])), ([], True))
        self.assertEqual(self.s.delete(f"/api/memoria/cards/{b['id']}/links/{a['id']}").stato, 404)   # scritto nel testo
        self.assertEqual(self.s.post(f"/api/trash/{d.json['trash_id']}/restore").stato, 200)
        self.assertEqual(len(self.s.get(f"/api/memoria/cards/{x['id']}").json["links"]["uscenti"]), 1)
        # proposte del tutor: il finto risponde con i numeri dell'elenco (uno fuori elenco, uno ripetuto: scartati)
        self.s.risposta_ai('```json\n{"collegamenti": [{"n": 1, "motivo": "prerequisito"}, {"n": 99}, {"n": 1}]}\n```')
        p = self.s.post("/api/memoria/suggerisci", {"course_id": c["id"], "title": "Nuova idea", "content": "testo",
                                                     "escludi": [b["id"]]})
        self.assertEqual(p.stato, 200, p)
        self.assertEqual(p.json["candidati"], 2)          # Fubini e Serie (Polari è esclusa)
        self.assertEqual(len(p.json["proposte"]), 1)
        self.assertIn(p.json["proposte"][0]["title"], ("Fubini", "Serie"))
        self.assertEqual(p.json["proposte"][0]["motivo"], "prerequisito")
        # una scheda salvata: si escludono lei e quelle già collegate (qui tutte) → nessuna domanda all'AI
        prima = len(self.s.chiamate_ai())
        q = self.s.post("/api/memoria/suggerisci", {"course_id": c["id"], "card_id": a["id"], "escludi": [x["id"]]}).json
        self.assertEqual((q["proposte"], q["candidati"], len(self.s.chiamate_ai())), ([], 0, prima))
        self.assertEqual(self.s.post("/api/memoria/suggerisci", {"course_id": "nonesiste"}).stato, 400)
        self.s.risposta_ai("non è JSON")
        self.assertEqual(self.s.post("/api/memoria/suggerisci", {"course_id": c["id"], "title": "y"}).stato, 502)


class LimitiDiFrequenza(ConServer):
    """Controllo 2, X3: ricerca della città, «aggiorna» del meteo e le chiamate all'AI della Memoria hanno un limite
    (429 con un messaggio chiaro). Internet è chiuso: le richieste verso Open-Meteo trovano un proxy che non risponde."""

    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(host=cls.host, nome=cls.__name__, ambiente={"HTTPS_PROXY": "http://127.0.0.1:9", "https_proxy": "http://127.0.0.1:9"})

    def test_ricerca_della_citta(self):
        """Il limite scatta prima di chiamare internet. Le 31 richieste partono a gruppi di 8 insieme: una dopo
        l'altra, su Windows, ognuna aspetta due secondi il rifiuto della connessione e dopo un minuto la finestra del limite
        si è già svuotata (31 insieme sarebbero troppe per la coda di connessioni del server)."""
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(8) as ex:
            stati = sorted(ex.map(lambda _: self.s.get("/api/geocode?q=Roma").stato, range(31)))
        self.assertEqual(stati, [429] + [502] * 30, "30 richieste partono (qui internet è chiuso), la 31ª è respinta prima")

    def test_aggiorna_del_meteo(self):
        stati = [self.s.get("/api/weather?lat=45&lon=7&refresh=1").stato for _ in range(7)]
        self.assertEqual(stati, [502] * 6 + [429])
        self.assertEqual(self.s.get("/api/weather?lat=45&lon=7").stato, 502, "senza «aggiorna» non c'è limite")

    def test_chiamate_all_ai_della_memoria(self):
        import threading, time
        c = self.esame()
        for t in ("Fubini", "Serie"):
            self.s.post("/api/memoria/cards", {"course_id": c["id"], "title": t})
        suggerisci = lambda **kw: self.s.post("/api/memoria/suggerisci", {"course_id": c["id"], "title": "Nuova", **kw})
        # nessun candidato = nessuna domanda all'AI = nessun limite consumato
        tutte = [x["id"] for x in self.s.get(f"/api/memoria/cards?course_id={c['id']}").json["items"]]
        for _ in range(15):
            self.assertEqual(suggerisci(escludi=tutte).stato, 200)
        # due richieste lente in corso: la terza dice di aspettare
        self.s.risposta_ai('!!LENTO```json\n{"collegamenti": [{"n": 1, "motivo": "prerequisito di un altro argomento"}]}\n```')
        lente = [threading.Thread(target=lambda: suggerisci()) for _ in range(2)]
        for t in lente:
            t.start()
        time.sleep(1.0)
        terza = suggerisci()
        self.assertEqual(terza.stato, 429, terza)
        self.assertIn("già lavorando", terza.json["error"])
        for t in lente:
            t.join()
        # finite le due, si riparte; ma al minuto ne bastano 12
        self.s.risposta_ai('```json\n{"collegamenti": [{"n": 1}]}\n```')
        stati = [suggerisci().stato for _ in range(12)]
        self.assertIn(429, stati, "dopo 12 chiamate in un minuto la prossima dice di aspettare")
        self.assertEqual(stati[0], 200)
        r = suggerisci()
        self.assertEqual((r.stato, "Troppe richieste" in r.json["error"]), (429, True))


class NumeriNonFiniti(ConServer):
    """Controllo 2: NaN e Infinity (validi per Python, non per il JSON del browser) non devono entrare nei dati."""

    def json_valido(self, r, cosa):
        def no(x):
            raise ValueError(f"{x} nella risposta")
        try:
            json.loads(r.testo, parse_constant=no)
        except ValueError as e:
            self.fail(f"{cosa}: la risposta non è JSON valido per il browser ({e})")

    def test_opzioni_dei_widget_con_nan(self):
        """X2: un layout con NaN nelle opzioni di un widget (PUT o importazione) è rifiutato; prima rendeva il bootstrap
        non leggibile e la pagina diceva «Impossibile avviare» a ogni apertura."""
        corpo = b'{"widgets": {"mac": [{"id": "w1", "tipo": "meteo", "misura": "m", "opzioni": {"x": NaN}}]}}'
        self.assertEqual(self.s.chiedi("PUT", "/api/settings", dati=corpo, intestazioni={"Content-Type": "application/json"}).stato, 400)
        self.json_valido(self.s.get("/api/bootstrap"), "bootstrap")
        # se nel database ci fossero già (dati di prima): la risposta resta JSON valido, con null al loro posto
        self.s.sql("UPDATE settings SET value=? WHERE key='widgets'", ('{"mac": [{"id": "w1", "tipo": "meteo", "misura": "m", "opzioni": {"x": NaN}}], "telefono": null}',))
        self.json_valido(self.s.get("/api/bootstrap"), "bootstrap con NaN nel database")

    def test_importazione_con_numeri_enormi(self):
        """X2: un'importazione con 1e999 (Infinity per Python) è rifiutata; prima il palazzo e la scheda non si aprivano
        più (risposta non JSON)."""
        c = self.s.post("/api/courses", {"name": "Infinito"}).json
        p = self.s.post("/api/memoria/palazzi", {"title": "Palazzo infinito"}).json
        r = p["rooms"][0]["id"]
        dati = ('{"mode": "merge", "data": {"app": "life-suite", '
                f'"palace_loci": [{{"id": "pinf1", "room_id": "{r}", "x": 1e999, "y": 0.5}}], '
                f'"cards": [{{"id": "cinf1", "course_id": "{c["id"]}", "title": "Stabile", "srs_state": "ripasso", '
                f'"stability": 1e999, "difficulty": 5, "due": "2000-01-01", "last_review": "1999-12-01"}}]}}}}')
        self.s.chiedi("POST", "/api/import", dati=dati.encode(), intestazioni={"Content-Type": "application/json"})
        self.json_valido(self.s.get(f"/api/memoria/palazzi/{p['id']}"), "palazzo")
        for rotta in ("/api/memoria/cards/cinf1", "/api/memoria/sessione"):
            r = self.s.get(rotta)
            self.assertNotEqual(r.stato, 500, rotta)
            self.json_valido(r, rotta)


class AiConFinto(ConServer):
    """Le rotte dell'AI con il «claude» finto: nessuna chiamata vera."""

    def test_chat_in_streaming_e_cronologia(self):
        self.s.risposta_ai("Ciao, sono il tutor **finto**. $x^2$")
        c = self.esame()
        r = self.s.post("/api/ai/chat", {"scope": f"course:{c['id']}", "message": "Spiegami le derivate"})
        ev = leggi_sse(r.corpo)
        self.assertEqual(ev[0]["t"], "start")
        self.assertEqual(ev[-1]["t"], "done")
        self.assertEqual("".join(e["text"] for e in ev if e["t"] == "delta"), "Ciao, sono il tutor **finto**. $x^2$")
        cid = ev[-1]["conversation_id"]
        self.assertEqual(ev[-1]["title"], "Spiegami le derivate")      # titolo dalla prima domanda
        storia = self.s.get(f"/api/ai/conversations/{cid}").json["messages"]
        self.assertEqual([m["role"] for m in storia], ["user", "assistant"])
        chiamata = self.s.chiamate_ai()[-1]
        self.assertIn("Spiegami le derivate", chiamata["prompt"])
        i = chiamata["argv"].index("--tools")
        self.assertEqual(chiamata["argv"][i + 1], "")           # senza materiali: nessuno strumento
        sistema = chiamata["argv"][chiamata["argv"].index("--system-prompt") + 1]
        if os.name == "nt":
            # un claude.cmd non riceve argomenti su più righe: su Windows le istruzioni di sistema vanno nella richiesta
            self.assertEqual(sistema, "")
            sistema = chiamata["prompt"]
        self.assertIn("Esame di prova", sistema)
        self.assertEqual(self.s.delete(f"/api/ai/conversations/{cid}").stato, 200)
        self.assertEqual(self.s.get(f"/api/ai/conversations?scope=course:{c['id']}").json, [])
        self.assertEqual(self.s.get(f"/api/ai/conversations/{cid}").stato, 404)

    def test_errore_a_meta_risposta_conserva_il_testo(self):
        """A4: un errore dell'AI a metà risposta (es. il limite delle 5 ore) non fa sparire domanda e testo già arrivato."""
        self.s.risposta_ai("!!PARZIALE" + "Prima parte della spiegazione. " * 3)
        ev = leggi_sse(self.s.post("/api/ai/chat", {"message": "Domanda interrotta"}).corpo)
        self.assertEqual(ev[-1]["t"], "error", ev[-2:])
        self.assertTrue(any(e["t"] == "delta" for e in ev))
        storia = self.s.get(f"/api/ai/conversations/{ev[-1]['conversation_id']}").json["messages"]
        self.assertEqual(storia[-2]["content"], "Domanda interrotta")
        self.assertIn("Prima parte della spiegazione.", storia[-1]["content"])
        self.assertIn("Risposta interrotta", storia[-1]["content"])

    def test_cronologia_accorciata_per_l_ai(self):
        """A7: le dispense e il codice dei messaggi vecchi non vengono rimandati interi all'AI a ogni domanda."""
        righe = [("user", "Fammi una dispensa"), ("assistant", '<dispensa titolo="Derivate">\n' + "CORPO-DELLA-DISPENSA " * 500 + "\n</dispensa>"),
                 ("user", "Guarda il mio codice\n<laboratorio-codice>\nCODICE-ALLEGATO\n</laboratorio-codice>"), ("assistant", "Ok"),
                 ("user", "Ultima domanda"), ("assistant", "Ultima risposta")]
        self.s.sql("INSERT INTO conversations (id, scope, title, created_at, updated_at) VALUES ('cvA7', 'global', 'A7', "
                   "'2026-12-01T10:00:00', '2026-12-01T10:00:00')")
        for ruolo, testo in righe:
            self.s.sql("INSERT INTO chats (scope, role, content, created_at, conversation_id) VALUES ('global', ?, ?, "
                       "'2026-12-01T10:00:00', 'cvA7')", (ruolo, testo))
        self.s.risposta_ai("ok")
        self.s.post("/api/ai/chat", {"message": "E adesso?", "conversation_id": "cvA7"})
        prompt = self.s.chiamate_ai()[-1]["prompt"]
        self.assertNotIn("CORPO-DELLA-DISPENSA", prompt)
        self.assertNotIn("CODICE-ALLEGATO", prompt)
        self.assertIn("dispensa «Derivate»", prompt)
        self.assertIn("Ultima risposta", prompt)

    def test_errore_dell_ai(self):
        self.s.risposta_ai("!!ERRORE limite raggiunto")
        prima = len(self.s.get("/api/ai/conversations?scope=global").json)
        ev = leggi_sse(self.s.post("/api/ai/chat", {"message": "ciao"}).corpo)
        self.assertEqual(ev[-1]["t"], "error")
        # il limite del piano senza un modello di riserva: il messaggio di Claude, più dove sceglierne uno
        self.assertTrue(ev[-1]["msg"].startswith("limite raggiunto (Per non restare senza risposta scegli un modello di riserva"))
        self.assertIsNone(ev[-1]["conversation_id"])            # nessuna risposta: nessuna conversazione vuota
        self.assertEqual(len(self.s.get("/api/ai/conversations?scope=global").json), prima)
        self.assertEqual(self.s.post("/api/ai/chat", {"message": "   "}).stato, 400)

    def test_quiz_e_mappa(self):
        c = self.esame()
        self.s.risposta_ai('Ecco:\n```json\n{"title": "Quiz", "questions": [{"q": "$\\frac{1}{2}$?", "options": ["a","b"], "answer": 0}]}\n```')
        r = self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": c["id"], "n": 1})
        self.assertEqual(r.json["data"]["questions"][0]["q"], "$\\frac{1}{2}$?")
        self.s.risposta_ai('{"title": "Centro", "children": [{"label": "ramo"}]}')
        r = self.s.post("/api/ai/generate", {"kind": "map", "course_id": c["id"]})
        self.assertEqual(r.json["map"]["title"], "Centro")
        self.assertEqual(self.s.post("/api/ai/generate", {"kind": "romanzo", "course_id": c["id"]}).stato, 502)
        self.s.risposta_ai("niente json qui")
        self.assertEqual(self.s.post("/api/ai/generate", {"kind": "quiz", "course_id": c["id"]}).stato, 502)

    def test_stato_e_uso_del_piano(self):
        self.s.risposta_ai("ok")
        self.s.post("/api/ai/chat", {"message": "ciao"})
        st = self.s.get("/api/ai/status").json
        self.assertTrue(st["claude_code"])
        self.assertEqual(st["plan_usage"]["windows"]["five_hour"]["pct"], 12)



class CategorieCambiate(ConServer):
    """U10 (fase 4): rinominando o togliendo una categoria, gli eventi e gli obiettivi che la usavano la seguono
    (prima restavano orfani). Tutto in una transazione con il salvataggio delle categorie."""

    def test_rinomina_e_rimozione(self):
        s = self.s
        cats = s.get("/api/bootstrap").json["settings"]["categories"]
        vecchia, altra = cats[0]["name"], cats[1]["name"]
        ev = s.post("/api/events", {"title": "Lezione", "date": "2026-12-10", "category": vecchia}).json
        ob = s.post("/api/goals", {"title": "Obiettivo", "category": vecchia}).json
        ev2 = s.post("/api/events", {"title": "Altra", "date": "2026-12-10", "category": altra}).json
        nuove = [{**cats[0], "name": "Università"}] + cats[1:]
        r = s.put("/api/settings", {"categories": nuove, "categorie_cambio": {vecchia: "Università"}})
        self.assertEqual(r.stato, 200, r)
        d = s.get("/api/bootstrap").json
        self.assertEqual(next(e for e in d["events"] if e["id"] == ev["id"])["category"], "Università")
        self.assertEqual(next(g for g in d["goals"] if g["id"] == ob["id"])["category"], "Università")
        self.assertEqual(next(e for e in d["events"] if e["id"] == ev2["id"])["category"], altra)
        # tolta: chi la usava passa a un'altra
        r = s.put("/api/settings", {"categories": nuove[1:], "categorie_cambio": {"Università": altra}})
        self.assertEqual(r.stato, 200, r)
        d = s.get("/api/bootstrap").json
        self.assertEqual(next(e for e in d["events"] if e["id"] == ev["id"])["category"], altra)
        # un cambio sbagliato non cambia niente (tutto o niente)
        for brutto in ([1, 2], {"a": 5}, {"x": ""}):
            r = s.put("/api/settings", {"categories": nuove, "categorie_cambio": brutto})
            self.assertEqual(r.stato, 400, brutto)
        self.assertEqual(s.get("/api/bootstrap").json["settings"]["categories"], nuove[1:])


if __name__ == "__main__":
    unittest.main()
