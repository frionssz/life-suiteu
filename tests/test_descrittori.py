"""File aperti: il server non deve perderne (bug «Too many open files» dopo qualche giorno acceso) e, se finiscono lo
stesso, deve chiudersi con un errore chiaro invece di restare acceso senza rispondere (così launchd lo riavvia).

Causa trovata: ogni connessione del browser ha un thread, ogni thread si apriva la sua connessione al database (tre file:
database, -wal, -shm) e non la chiudeva mai; launchd dà solo 256 file aperti. Chiuderla non basta (SQLite tiene aperto il
file di una connessione chiusa finché un'altra ha un blocco): ora le connessioni si riusano da un thread al successivo."""
import concurrent.futures as cf, http.client, os, socket, subprocess, sys, threading, time, unittest
from unittest import mock

import aiuti
import db
import piattaforma
import server


def file_aperti(pid):
    """I file aperti dal processo `pid`, o None se qui non si può contare (Windows)."""
    if os.path.isdir(f"/proc/{pid}/fd"):
        return len(os.listdir(f"/proc/{pid}/fd"))
    if sys.platform == "darwin":
        r = subprocess.run(["lsof", "-p", str(pid)], capture_output=True, text=True, timeout=30)
        return max(0, len(r.stdout.splitlines()) - 1)
    return None


def connessioni_db(pid):
    if sys.platform != "darwin" and not os.path.isdir(f"/proc/{pid}/fd"):
        return None
    if os.path.isdir(f"/proc/{pid}/fd"):
        n = 0
        for f in os.listdir(f"/proc/{pid}/fd"):
            try:
                n += os.readlink(f"/proc/{pid}/fd/{f}").endswith("life-suite.db")
            except OSError:
                pass
        return n
    r = subprocess.run(["lsof", "-p", str(pid)], capture_output=True, text=True, timeout=30)
    return sum(1 for r_ in r.stdout.splitlines() if r_.rstrip().endswith("life-suite.db"))


@unittest.skipIf(file_aperti(os.getpid()) is None, "contare i file aperti non è possibile su questo sistema")
class NonPerdeFile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="descrittori")
        c = cls.s.post("/api/courses", {"name": "Esame di prova"}).json
        cls.file = cls.s.carica(c["id"], "appunti.txt", b"ciao " * 1000).json["id"]

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def richiesta(self, i):
        percorsi = ["/", "/css/app.css", "/js/app.js", "/api/bootstrap", "/api/auth/status", "/api/courses",
                    f"/api/files/{self.file}", "/api/materials", "/non-esiste", "/api/files/inesistente"]
        for _ in range(5):
            try:
                c = http.client.HTTPConnection("127.0.0.1", aiuti.PORTA, timeout=15)
                h = {"Host": f"127.0.0.1:{aiuti.PORTA}", "Connection": "close" if i % 2 else "keep-alive"}
                if i % 7 == 0:   # un caricamento che si interrompe a metà: il corpo finisce prima del previsto
                    c.request("POST", "/api/courses", body=b'{"name": "interrotto', headers={**h, "Content-Length": "500"})
                    if i % 2:
                        c.sock.shutdown(socket.SHUT_WR)      # «ho finito»: il server risponde con un errore e chiude
                        while c.sock.recv(4096):
                            pass
                    else:
                        c.sock.close()                       # oppure la connessione cade e basta
                        time.sleep(0.02)
                    return 0
                if i % 11 == 0:  # un corpo che non è JSON
                    c.request("POST", "/api/courses", body=b"{non json", headers={**h, "Content-Type": "application/json"})
                else:
                    c.request("GET", percorsi[i % len(percorsi)], headers=h)
                r = c.getresponse()
                r.read()
                c.close()
                return r.status
            except OSError:
                time.sleep(0.05)
        return -1

    def carico(self, n):
        with cf.ThreadPoolExecutor(6) as ex:
            return list(ex.map(self.richiesta, range(n)))

    def test_qualche_migliaio_di_richieste_e_i_file_aperti_restano_stabili(self):
        pid = self.s.proc.pid
        self.carico(1500)                      # riscaldamento: le connessioni riusabili arrivano al massimo di richieste insieme
        time.sleep(2)
        prima, db_prima = file_aperti(pid), connessioni_db(pid)
        esiti = self.carico(2500)
        time.sleep(2)
        dopo, db_dopo = file_aperti(pid), connessioni_db(pid)
        self.assertNotIn(-1, esiti, "alcune richieste non hanno avuto risposta")
        self.assertEqual(self.s.get("/api/auth/status").stato, 200, "il server non risponde più")
        # con 6 richieste alla volta bastano una dozzina di connessioni (e meno di 100 file in tutto). Prima della correzione
        # ne restavano 110-130 aperte (circa 200-300 file) già dopo qualche migliaio di richieste, e crescevano ancora
        self.assertLess(db_dopo, 30, f"{db_dopo} connessioni al database aperte dopo 4000 richieste con 6 alla volta")
        self.assertLess(dopo, 120, f"{dopo} file aperti dopo 4000 richieste con 6 alla volta")
        self.assertLessEqual(dopo, prima + 90, f"i file aperti salgono: {prima} → {dopo} dopo 2500 richieste")
        self.assertLessEqual(db_dopo, db_prima + 30, f"connessioni al database: {db_prima} → {db_dopo}")

    def test_giri_ripetuti_non_aggiungono_niente(self):
        pid = self.s.proc.pid
        self.carico(1500)
        time.sleep(2)
        a = file_aperti(pid)
        for _ in range(3):
            self.carico(1000)
        time.sleep(2)
        self.assertLessEqual(file_aperti(pid), a + 90)
        self.assertLess(connessioni_db(pid), 30)


class ConnessioneDelThread(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("fd")
        with db._LIBERE_LOCK:
            db._LIBERE.clear()

    def test_la_connessione_passa_al_thread_dopo(self):
        viste = []

        def lavoro():
            c = db.conn()
            c.execute("SELECT 1").fetchone()
            viste.append(c)
            db.rilascia_connessione()
            viste.append(getattr(db._local, "conn", "x"))

        for _ in range(3):
            t = threading.Thread(target=lavoro)
            t.start()
            t.join()
        self.assertIs(viste[0], viste[2])          # lo stesso oggetto: riusata, non una nuova per ogni thread
        self.assertIs(viste[0], viste[4])
        self.assertIsNone(viste[1])
        self.assertEqual(len(db._LIBERE), 1)
        self.assertEqual(viste[0].execute("SELECT 2").fetchone()[0], 2)   # e funziona

    def test_senza_connessione_non_fa_niente(self):
        t = threading.Thread(target=db.rilascia_connessione)
        t.start()
        t.join()
        self.assertEqual(db._LIBERE, [])

    def test_una_transazione_rimasta_aperta_si_annulla(self):
        db.conn().execute("CREATE TABLE IF NOT EXISTS fd_t (a)")
        db.conn().commit()
        db.conn().execute("INSERT INTO fd_t VALUES (1)")
        self.assertTrue(db.conn().in_transaction)
        db.rilascia_connessione()
        c = db.conn()
        self.assertFalse(c.in_transaction)
        self.assertEqual(c.execute("SELECT COUNT(*) FROM fd_t").fetchone()[0], 0)

    def test_lo_stato_del_thread_si_azzera(self):
        db._local.tx = 3
        db.conn()
        db.rilascia_connessione()
        self.assertEqual(db._local.tx, 0)

    def test_oltre_il_massimo_si_chiude(self):
        con = [db._nuova_connessione() for _ in range(3)]
        with mock.patch.object(db, "LIBERE_MAX", 2):
            for c in con:
                db._local.conn = c
                db.rilascia_connessione()
        self.assertEqual(len(db._LIBERE), 2)
        with self.assertRaises(Exception):
            con[2].execute("SELECT 1")             # la terza è stata chiusa davvero

    def test_tx_e_conn_funzionano_con_una_connessione_riusata(self):
        for _ in range(3):
            with db.tx() as c:
                c.execute("CREATE TABLE IF NOT EXISTS fd_u (a)")
                c.execute("INSERT INTO fd_u VALUES (1)")
            db.rilascia_connessione()
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM fd_u").fetchone()[0], 3)

    def test_la_richiesta_la_rilascia_anche_se_fallisce(self):
        chiamate = []
        srv = object.__new__(server.Server)
        with mock.patch.object(db, "rilascia_connessione", lambda: chiamate.append(1)), \
             mock.patch("socketserver.ThreadingMixIn.process_request_thread", side_effect=RuntimeError("x")):
            with self.assertRaises(RuntimeError):
                srv.process_request_thread(None, ("127.0.0.1", 1))
        self.assertEqual(chiamate, [1])


class ReteDiSicurezza(unittest.TestCase):
    def test_un_picco_passeggero_non_ferma_il_server(self):
        with mock.patch.object(piattaforma, "file_aperti", return_value=30), \
             mock.patch.object(piattaforma, "limite_file", return_value=256), \
             mock.patch.object(server, "chiudi_per_descrittori") as chiudi:
            server.descrittori_finiti("prova")
        chiudi.assert_not_called()

    def test_se_i_file_restano_quasi_tutti_occupati_si_chiude(self):
        with mock.patch.object(piattaforma, "file_aperti", return_value=250), \
             mock.patch.object(piattaforma, "limite_file", return_value=256), \
             mock.patch.object(server, "chiudi_per_descrittori") as chiudi:
            server.descrittori_finiti("accept")
        chiudi.assert_called_once()
        self.assertIn("250 file aperti su 256", chiudi.call_args[0][0])

    def test_se_non_si_sa_contare_si_chiude_comunque(self):     # Windows: l'errore 24 è già la prova
        with mock.patch.object(piattaforma, "file_aperti", return_value=None), \
             mock.patch.object(piattaforma, "limite_file", return_value=None), \
             mock.patch.object(server, "chiudi_per_descrittori") as chiudi:
            server.descrittori_finiti("accept")
        chiudi.assert_called_once()

    def test_il_messaggio_e_il_codice_di_uscita(self):
        import io
        err = io.StringIO()
        with mock.patch.object(sys, "stderr", err), mock.patch.object(server.os, "_exit", side_effect=SystemExit(75)) as uscita, \
             mock.patch.object(server.coderun, "chiudi_tutto"):
            with self.assertRaises(SystemExit):
                server.chiudi_per_descrittori("prova")
        uscita.assert_called_once_with(75)
        self.assertIn("Too many open files", err.getvalue())
        self.assertIn("launchd", err.getvalue())

    def test_il_controllo_periodico_chiude_oltre_il_90_per_cento(self):
        vere = server.time.sleep
        n = []

        def sonno(_):
            n.append(1)
            if len(n) > 2:
                raise KeyboardInterrupt
        with mock.patch.object(server.time, "sleep", sonno), \
             mock.patch.object(piattaforma, "file_aperti", return_value=240), \
             mock.patch.object(piattaforma, "limite_file", return_value=256), \
             mock.patch.object(server, "chiudi_per_descrittori", side_effect=SystemExit(75)) as chiudi:
            with self.assertRaises(SystemExit):
                server.controllo_file_loop()
        chiudi.assert_called_once()
        self.assertIs(server.time.sleep, vere)

    def test_il_controllo_periodico_non_fa_niente_sotto_soglia(self):
        n = []

        def sonno(_):
            n.append(1)
            if len(n) > 2:
                raise KeyboardInterrupt
        with mock.patch.object(server.time, "sleep", sonno), \
             mock.patch.object(piattaforma, "file_aperti", return_value=60), \
             mock.patch.object(piattaforma, "limite_file", return_value=256), \
             mock.patch.object(server, "chiudi_per_descrittori") as chiudi:
            with self.assertRaises(KeyboardInterrupt):
                server.controllo_file_loop()
        chiudi.assert_not_called()

    def test_il_limite_si_alza_da_256(self):
        try:
            import resource
        except ImportError:
            self.skipTest("senza resource (Windows)")
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        try:
            resource.setrlimit(resource.RLIMIT_NOFILE, (256, hard))
            self.assertEqual(piattaforma.limite_file(), 256)
            nuovo = piattaforma.alza_limite_file()
            self.assertGreaterEqual(nuovo, 256)
            self.assertEqual(piattaforma.limite_file(), nuovo)
            if hard in (resource.RLIM_INFINITY, 0) or hard >= 4096:
                self.assertEqual(nuovo, 4096)
        finally:
            resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))

    def test_il_numero_di_file_aperti_si_legge(self):
        n = piattaforma.file_aperti()
        if os.name == "nt":
            self.assertIsNone(n)
        else:
            self.assertGreater(n, 2)
            f = open(__file__, "rb")
            try:
                self.assertEqual(piattaforma.file_aperti(), n + 1)
            finally:
                f.close()


@unittest.skipIf(os.name == "nt", "senza limiti di file come su macOS e Linux")
class ServerVeroSenzaFile(unittest.TestCase):
    """Il caso che ha fermato il server: i file finiscono. Con un limite basso (LS_LIMITE_FILE) si riempie il server
    di connessioni ferme, finché accept() non ha più file: deve chiudersi con l'errore chiaro e il codice 75."""

    def test_si_chiude_con_un_errore_chiaro(self):
        s = aiuti.Server(nome="senza-file", ambiente={"LS_LIMITE_FILE": "90"})
        socks = []
        try:
            fine = time.time() + 40
            while s.proc.poll() is None and time.time() < fine and len(socks) < 400:
                try:
                    k = socket.create_connection(("127.0.0.1", aiuti.PORTA), timeout=2)
                    k.sendall(b"GET /api/auth/status HTTP/1.1\r\nHost: 127.0.0.1:%d\r\n\r\n" % aiuti.PORTA)   # resta aperta
                    socks.append(k)
                except OSError:
                    pass
                time.sleep(0.02)
            try:
                codice = s.proc.wait(20)
            except subprocess.TimeoutExpired:
                self.fail(f"il server è rimasto acceso senza file liberi ({len(socks)} connessioni aperte)")
            self.assertEqual(codice, 75)
            self.assertIn("Too many open files", s.registro())
            self.assertIn("si chiude", s.registro())
        finally:
            for k in socks:
                k.close()
            s.ferma()


if __name__ == "__main__":
    unittest.main()
