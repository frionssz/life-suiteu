"""Windows (e Linux), senza avere Windows: tutto quello che si può controllare simulando il sistema.

Gli script .bat si leggono (righe a capo, accenti, parentesi), le funzioni che cambiano da sistema a sistema si provano
con il sistema finto, il resto (Job Object, Chrome e Edge, compilatori) ha le sue prove più sotto. Quello che solo un PC
Windows vero può dire sta in tests/PROVA-WINDOWS.md."""
import http.server, io, os, re, subprocess, sys, tempfile, threading, time, unittest
from unittest import mock

import aiuti
import piattaforma

RADICE = aiuti.RADICE
sys.path.insert(0, os.path.join(RADICE, "strumenti"))
import avvio  # noqa: E402

BAT = ["avvia.bat", "avvio-automatico-attiva.bat", "avvio-automatico-disattiva.bat", os.path.join("strumenti", "prepara-windows.bat"),
       os.path.join("strumenti", "prova-tutto.bat")]


def leggi_bytes(rel):
    with open(os.path.join(RADICE, rel), "rb") as f:
        return f.read()


class ScriptBat(unittest.TestCase):
    """Gli errori più comuni dei .bat si vedono anche da qui: righe a capo, codifica, caratteri che cmd interpreta."""

    def test_righe_a_capo_di_windows(self):
        for rel in BAT:
            b = leggi_bytes(rel)
            self.assertEqual(b.count(b"\n"), b.count(b"\r\n"), f"{rel}: ogni riga deve finire con CRLF")
            self.assertFalse(b.startswith(b"\xef\xbb\xbf"), f"{rel}: niente BOM")

    def test_codifica_utf8_prima_degli_accenti(self):
        for rel in BAT:
            righe = leggi_bytes(rel).decode("utf-8").split("\r\n")
            chcp = next((i for i, r in enumerate(righe) if r.lower().startswith("chcp 65001")), None)
            self.assertIsNotNone(chcp, f"{rel}: manca «chcp 65001»")
            for i, r in enumerate(righe[:chcp]):
                self.assertTrue(r.isascii(), f"{rel} riga {i + 1}: caratteri non ASCII prima di chcp 65001")

    def test_niente_che_cmd_interpreta_male(self):
        for rel in BAT:
            testo = leggi_bytes(rel).decode("utf-8")
            self.assertNotIn("EnableDelayedExpansion", testo, f"{rel}: con «!» nel percorso si romperebbe")
            for n, r in enumerate(testo.split("\r\n"), 1):
                if re.match(r"\s*(echo|if .* echo)\b", r, re.I) and not r.strip().startswith("rem"):
                    corpo = re.sub(r"\^[()]", "", r)
                    for c in "()&|<>":
                        if c in corpo.split("echo", 1)[1]:
                            self.fail(f"{rel} riga {n}: «{c}» senza ^ dentro un echo: {r.strip()[:60]}")
                    # i percent: solo variabili %NOME%, %errorlevel% ecc.
                    resto = re.sub(r"%(~[a-z]+)?[A-Za-z_0-9*]+%?", "", r)
                    self.assertNotIn("%", resto, f"{rel} riga {n}: % da raddoppiare")

    def test_avvia_fa_quello_che_deve(self):
        t = leggi_bytes("avvia.bat").decode("utf-8")
        for pezzo in ("title Life SuiteU", 'cd /d "%~dp0"', "prepara-windows.bat", "avvio.py porta", "server.py", "-X utf8",
                      "http://localhost:%PORT%"):
            self.assertIn(pezzo, t)
        p = leggi_bytes(os.path.join("strumenti", "prepara-windows.bat")).decode("utf-8")
        for pezzo in ("py -3", "call :prova python", "(3, 10)", "python.org/downloads", "Add python.exe to PATH", "pause",
                      "-m venv .venv", "avvio.py prepara"):
            self.assertIn(pezzo, p)
        self.assertLess(p.index("py -3"), p.index("call :prova python"), "prima «py -3», poi «python»")

    def test_avvio_automatico_senza_amministratore(self):
        a = leggi_bytes("avvio-automatico-attiva.bat").decode("utf-8")
        self.assertIn("Startup", a)
        self.assertIn("LS_PYW", a)
        self.assertIn("pythonw.exe", leggi_bytes(os.path.join("strumenti", "prepara-windows.bat")).decode().lower())
        self.assertNotIn("schtasks", a.lower())
        self.assertNotIn("ExecutionPolicy", a)
        self.assertNotIn("runas", a.lower())
        d = leggi_bytes("avvio-automatico-disattiva.bat").decode("utf-8")
        self.assertIn("Life SuiteU.lnk", d)
        self.assertIn("Life SuiteU.lnk", a)

    def test_gitattributes_e_requisiti(self):
        ga = leggi_bytes(".gitattributes").decode()
        self.assertIn("*.bat text eol=crlf", ga)
        nomi = {avvio.nome_pacchetto(r) for r in avvio.leggi_requisiti(os.path.join(RADICE, "requirements.txt"))}
        self.assertEqual(nomi, {"anthropic", "certifi", "pypdf", "tzdata"})
        for rel in ("avvia.command", "avvio-automatico-attiva.command"):
            self.assertIn("avvio.py prepara", leggi_bytes(rel).decode())
            self.assertTrue(os.access(os.path.join(RADICE, rel), os.X_OK), f"{rel} non è eseguibile")


class AvvioPy(unittest.TestCase):
    def test_nome_pacchetto(self):
        for riga, nome in (("pypdf", "pypdf"), ("PyPDF>=4.0", "pypdf"), ("anthropic==0.40", "anthropic"),
                           ("pkg[extra]~=1.2", "pkg"), ("x ; python_version<'3.12'", "x")):
            self.assertEqual(avvio.nome_pacchetto(riga), nome)

    def _server(self, risposta):
        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(s):
                s.send_response(risposta[0])
                s.end_headers()
                s.wfile.write(risposta[1])

            def log_message(s, *a):
                pass
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        return srv.server_address[1]

    def test_stato_porta(self):
        self.assertEqual(avvio.stato_porta(self._server((200, b'{"pin": false}'))), 0)       # la Life SuiteU risponde
        self.assertEqual(avvio.stato_porta(self._server((404, b"<html>altro</html>"))), 2)   # un altro programma
        self.assertEqual(avvio.stato_porta(self._server((200, b"<html>altro</html>"))), 2)
        import socket
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        libera = s.getsockname()[1]
        s.close()
        self.assertEqual(avvio.stato_porta(libera, 0.5), 1)                                    # nessuno ascolta

    def test_apri_aspetta_il_server(self):
        porta = self._server((200, b'{"a": 1}'))
        aperti = []
        self.assertTrue(avvio.apri(porta, 5, aperti.append))
        self.assertEqual(aperti, [f"http://localhost:{porta}"])
        self.assertFalse(avvio.apri(1, 0.6, aperti.append))      # niente server: non apre niente, non resta bloccato
        self.assertEqual(len(aperti), 1)

    def _req(self, testo="anthropic\ncertifi\n# commento\npypdf\n"):
        d = aiuti.nuova_cartella("req")
        with open(os.path.join(d, "requirements.txt"), "w") as f:
            f.write(testo)
        return d, os.path.join(d, "segno")

    def test_prepara_tutto_bene_e_non_ripete(self):
        d, segno = self._req()
        chiamate = []
        pip = lambda a: (chiamate.append(a), (0, []))[1]
        out = io.StringIO()
        self.assertEqual(avvio.prepara(d, pip, out.write, segno), 0)
        self.assertEqual(len(chiamate), 1)
        self.assertEqual(avvio.prepara(d, pip, out.write, segno), 0)
        self.assertEqual(len(chiamate), 1, "requirements.txt invariato: non si reinstalla")
        with open(os.path.join(d, "requirements.txt"), "a") as f:
            f.write("nuova\n")
        avvio.prepara(d, pip, out.write, segno)
        self.assertGreater(len(chiamate), 1, "requirements.txt cambiato: si reinstalla")

    def test_prepara_pypdf_non_si_installa_si_va_avanti(self):
        d, segno = self._req()
        def pip(a):
            return (1, ["ERROR: no matching distribution"]) if a[-1] == "pypdf" or a[0] == "-r" else (0, [])
        out = []
        self.assertEqual(avvio.prepara(d, pip, out.append, segno), 0)
        self.assertIn("pypdf", " ".join(out))
        self.assertIn("vado avanti senza", " ".join(out))
        # riprova solo dopo un giorno
        chiamate = []
        self.assertEqual(avvio.prepara(d, lambda a: (chiamate.append(a), (0, []))[1], out.append, segno), 0)
        self.assertEqual(chiamate, [])
        vecchio = time.time() - avvio.RIPROVA_S - 10
        os.utime(segno, (vecchio, vecchio))
        avvio.prepara(d, lambda a: (chiamate.append(a), (0, []))[1], out.append, segno)
        self.assertTrue(chiamate)

    def test_prepara_libreria_necessaria_mancante(self):
        d, segno = self._req()
        out = []
        pip = lambda a: (1, ["ERROR: offline"]) if a[-1] in ("anthropic", ) or a[0] == "-r" else (0, [])
        self.assertEqual(avvio.prepara(d, pip, out.append, segno), 1)
        self.assertIn("anthropic", " ".join(out))
        self.assertFalse(os.path.exists(segno))
        self.assertEqual(avvio.prepara(os.path.join(d, "non-c-e"), pip, out.append, segno), 1)


class Piattaforma(unittest.TestCase):
    def test_nomi_del_dispositivo(self):
        for mac, win, linux, atteso in ((True, False, False, "Mac"), (False, True, False, "PC"), (False, False, True, "computer")):
            with mock.patch.object(piattaforma, "IS_MAC", mac), mock.patch.object(piattaforma, "IS_WIN", win), \
                    mock.patch.object(piattaforma, "IS_LINUX", linux):
                self.assertEqual(piattaforma.nome_dispositivo(), atteso)

    def test_sottoprocessi_senza_finestra_nera(self):
        visti = []
        originale = subprocess.Popen.__init__
        subprocess.Popen.__init__ = lambda self, *a, **kw: visti.append(kw)
        try:
            piattaforma._senza_finestre()
            piattaforma._senza_finestre()                       # chiamarla due volte non somma i filtri
            subprocess.Popen(["x"])
            subprocess.Popen(["x"], creationflags=0x200)
        finally:
            subprocess.Popen.__init__ = originale
        self.assertEqual(visti[0]["creationflags"], piattaforma.CREATE_NO_WINDOW)
        self.assertEqual(visti[1]["creationflags"], 0x200 | piattaforma.CREATE_NO_WINDOW)
        self.assertEqual(len(visti), 2)

    def test_senza_console_il_log_va_su_file(self):
        d = aiuti.nuova_cartella("log")
        log = os.path.join(d, "server.log")
        vecchi = sys.stdout, sys.stderr
        try:
            sys.stdout = sys.stderr = None                       # come con pythonw
            piattaforma.avvia(log)
            print("✦ Life SuiteU è attiva", flush=True)
            sys.stdout.flush()
            scritto = open(log, encoding="utf-8").read()
        finally:
            f = sys.stdout
            sys.stdout, sys.stderr = vecchi
            if f is not None and f not in vecchi:
                f.close()
        self.assertIn("✦ Life SuiteU è attiva", scritto)

    def test_cartelle_programmi(self):
        env = {"ProgramFiles": r"C:\Program Files", "ProgramW6432": r"C:\Program Files", "ProgramFiles(x86)": r"C:\Program Files (x86)",
               "LocalAppData": r"C:\Users\Ä Ö\AppData\Local"}
        with mock.patch.dict(os.environ, env, clear=True):
            c = piattaforma.cartelle_programmi()
        self.assertEqual(c[:2], [r"C:\Program Files", r"C:\Program Files (x86)"])
        self.assertEqual(len(c), len(set(c)))
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(piattaforma.cartelle_programmi(), [])

    def test_server_si_prende_la_porta_in_esclusiva_su_windows(self):
        import server
        with mock.patch.object(piattaforma, "IS_WIN", True):
            self.assertTrue(hasattr(server.Server, "server_bind"))
        self.assertTrue(issubclass(server.Server, http.server.ThreadingHTTPServer))


class BrowserPerIPdf(unittest.TestCase):
    """Windows: dove cerca Chrome o Edge per le dispense (percorsi finti in una cartella temporanea, con spazi e accenti)."""

    def setUp(self):
        import pdf
        self.pdf = pdf
        self.radice = aiuti.nuova_cartella("pc con accènti")
        self.env = {"ProgramFiles": os.path.join(self.radice, "Program Files"),
                    "ProgramW6432": os.path.join(self.radice, "Program Files"),
                    "ProgramFiles(x86)": os.path.join(self.radice, "Program Files (x86)"),
                    "LocalAppData": os.path.join(self.radice, "Utente Màrio", "AppData", "Local"), "PATH": ""}
        for p in (mock.patch.object(piattaforma, "IS_WIN", True), mock.patch.dict(os.environ, self.env, clear=True),
                  mock.patch.object(pdf, "_registro_windows", lambda exe: None)):
            p.start()
            self.addCleanup(p.stop)

    def _crea(self, *parti):
        p = os.path.join(self.radice, *parti)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as f:
            f.write("exe finto")
        os.chmod(p, 0o755)
        return p

    def test_nessun_browser(self):
        self.assertIsNone(self.pdf.chrome_bin())

    def test_edge_c_e_sempre(self):
        edge = self._crea("Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe")
        self.assertEqual(self.pdf.chrome_bin(), edge)

    def test_chrome_ha_la_precedenza(self):
        self._crea("Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe")
        chrome = self._crea("Program Files", "Google", "Chrome", "Application", "chrome.exe")
        self.assertEqual(self.pdf.chrome_bin(), chrome)

    def test_chrome_installato_per_un_solo_utente(self):
        chrome = self._crea("Utente Màrio", "AppData", "Local", "Google", "Chrome", "Application", "chrome.exe")
        self.assertEqual(self.pdf.chrome_bin(), chrome)

    def test_brave_e_dal_registro(self):
        brave = self._crea("Program Files", "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
        self.assertEqual(self.pdf.chrome_bin(), brave)
        portatile = self._crea("Portatili", "Chrome", "chrome.exe")
        with mock.patch.object(self.pdf, "_registro_windows", lambda exe: f'"{portatile}"' if exe == "chrome.exe" else None):
            self.assertEqual(self.pdf.chrome_bin(), portatile)

    def test_nel_path(self):
        c = self._crea("strumenti portatili", "msedge.exe")
        with mock.patch.dict(os.environ, {"PATH": os.path.dirname(c)}):
            self.assertEqual(self.pdf.chrome_bin(), c)

    def test_senza_doppioni(self):
        c = self.pdf.candidati()
        self.assertEqual(len(c), len({x.lower() for x in c}))

    def test_su_mac_restano_i_percorsi_di_prima(self):
        with mock.patch.object(piattaforma, "IS_WIN", False):
            c = self.pdf.candidati()
        self.assertIn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", c)
        self.assertEqual(len(c), len(self.pdf.CANDIDATES))

    def test_python_senza_finestra_per_i_sottoprocessi(self):
        d = aiuti.nuova_cartella("venv")
        for n in ("pythonw.exe", "python.exe"):
            open(os.path.join(d, n), "w").close()
        with mock.patch.object(sys, "executable", os.path.join(d, "pythonw.exe")):
            self.assertEqual(piattaforma.python_console(), os.path.join(d, "python.exe"))
        with mock.patch.object(sys, "executable", os.path.join(d, "python.exe")):
            self.assertEqual(piattaforma.python_console(), os.path.join(d, "python.exe"))


class TestoDeiPdfSenzaPdfkit(unittest.TestCase):
    """Windows e Linux: il testo dei PDF con pypdf. Su macOS PDFKit resta il primo, pypdf la riserva."""

    def setUp(self):
        import pdftesto
        self.t = pdftesto
        self.d = aiuti.nuova_cartella("pdf-pypdf")
        self.t._RICORDATI.clear()
        self.addCleanup(self.t._RICORDATI.clear)
        if not self.t._pypdf_ok():
            self.skipTest("pypdf non installato (si installa con avvia.bat / avvia.command)")

    def scrivi(self, nome, dati):
        p = os.path.join(self.d, nome)
        with open(p, "wb") as f:
            f.write(dati)
        return p

    def senza_pdfkit(self):
        m = mock.patch.object(self.t, "_pdfkit_ok", lambda: False)
        m.start()
        self.addCleanup(m.stop)

    def test_testo_con_le_pagine(self):
        self.senza_pdfkit()
        p = self.scrivi("ohm.pdf", aiuti.pdf_di_prova(["Legge di Ohm: V = R I, la tensione e la corrente.", None,
                                                       "Il diodo conduce in un solo verso."]))
        t, problema = self.t.testo(p)
        self.assertIsNone(problema)
        self.assertIn("[pagina 1]\nLegge di Ohm: V = R I", t)
        self.assertIn("[pagina 2] (senza testo", t)
        self.assertIn("[pagina 3]\nIl diodo conduce", t)

    def test_scansione_rotto_mancante(self):
        self.senza_pdfkit()
        self.assertEqual(self.t.testo(self.scrivi("scan.pdf", aiuti.pdf_di_prova([None, None]))),
                         ("", "è una scansione senza testo (solo immagini)"))
        self.assertEqual(self.t.testo(self.scrivi("rotto.pdf", b"non sono un pdf"))[1], "non si riesce ad aprire")
        self.assertEqual(self.t.testo(os.path.join(self.d, "manca.pdf"))[1], "non si riesce ad aprire")

    def test_pdf_con_password(self):
        self.senza_pdfkit()
        from pypdf import PdfReader, PdfWriter
        w = PdfWriter(clone_from=PdfReader(io.BytesIO(aiuti.pdf_di_prova(["Testo segreto del compito."]))))
        try:
            w.encrypt("segreta", algorithm="RC4-128")
        except Exception as e:                                   # senza librerie di cifratura pypdf non sa scrivere
            self.skipTest(f"pypdf non cifra senza librerie aggiuntive: {type(e).__name__}")
        b = io.BytesIO()
        w.write(b)
        self.assertEqual(self.t.testo(self.scrivi("pw.pdf", b.getvalue())), ("", "è protetto da password"))

    def test_nome_con_spazi_e_accenti(self):
        self.senza_pdfkit()
        p = self.scrivi("Dispensa di Elettrotècnica (2).pdf", aiuti.pdf_di_prova(["Il trasformatore ideale, con rapporto di spire."]))
        self.assertIn("trasformatore", self.t.testo(p)[0])

    def test_riserva_su_mac_quando_pdfkit_non_legge(self):
        p = self.scrivi("a.pdf", aiuti.pdf_di_prova(["Testo letto con la riserva pypdf, abbastanza lungo."]))
        originale = self.t._esegui

        def finto(cmd, timeout):
            if cmd[0] == "osascript":
                return {"pagine": [], "errore": "illeggibile"}
            return originale(cmd, timeout)
        with mock.patch.object(self.t, "_pdfkit_ok", lambda: True), mock.patch.object(self.t, "_esegui", finto):
            self.assertIn("riserva pypdf", self.t.testo(p)[0])
        self.t._RICORDATI.clear()
        # PDFKit dice «protetto»: è così, pypdf non lo apre di nascosto
        chiamate = []
        with mock.patch.object(self.t, "_pdfkit_ok", lambda: True), mock.patch.object(
                self.t, "_esegui", lambda c, t: (chiamate.append(c[0]), {"pagine": [], "errore": "protetto"})[1]):
            self.assertEqual(self.t.testo(p)[1], "è protetto da password")
        self.assertEqual(chiamate, ["osascript"])

    def test_senza_niente_lo_dice_e_non_lo_ricorda(self):
        p = self.scrivi("a.pdf", aiuti.pdf_di_prova(["Un testo qualunque abbastanza lungo."]))
        with mock.patch.object(self.t, "_pdfkit_ok", lambda: False), mock.patch.object(self.t, "_pypdf_ok", lambda: False), \
                mock.patch.object(piattaforma, "IS_MAC", False):
            t, problema = self.t.testo(p)
        self.assertEqual(t, "")
        self.assertIn("pypdf", problema)
        self.assertEqual(len(self.t._RICORDATI), 0, "così, installando pypdf, funziona senza riavviare")


# ---------------------------------------------------------------------------------------------------------- C e C++
def which_finto(nome, mode=None, path=None):
    """shutil.which come su Windows: aggiunge «.exe» e cerca nelle cartelle date (o nel PATH)."""
    for d in (path if path is not None else os.environ.get("PATH", "")).split(os.pathsep):
        for ext in ("", ".exe"):
            f = os.path.join(d, nome + ext)
            if d and os.path.isfile(f):
                return f
    return None


class CompilatoriWindows(unittest.TestCase):
    """La ricerca di GCC, clang e MSVC su un Windows finto: cartelle vere in una cartella temporanea."""

    def setUp(self):
        import coderun
        self.c = coderun
        self.r = aiuti.nuova_cartella("disco c")
        self.env = {"SystemDrive": self.r, "ProgramData": os.path.join(self.r, "ProgramData"), "PATH": "",
                    "ProgramFiles": os.path.join(self.r, "Program Files"), "ProgramFiles(x86)": os.path.join(self.r, "Program Files (x86)"),
                    "LocalAppData": os.path.join(self.r, "Users", "Màrio Rossi", "AppData", "Local")}
        casa = os.path.join(self.r, "Users", "Màrio Rossi")
        for m in (mock.patch.object(self.c, "IS_WIN", True), mock.patch.object(self.c, "IS_MAC", False),
                  mock.patch.object(self.c, "IS_LINUX", False), mock.patch.object(piattaforma, "IS_WIN", True),
                  mock.patch.dict(os.environ, self.env, clear=True), mock.patch.object(self.c.shutil, "which", which_finto),
                  mock.patch("os.path.expanduser", lambda p: p.replace("~", casa))):
            m.start()
            self.addCleanup(m.stop)
        self.casa = casa

    def crea(self, *parti):
        p = os.path.join(self.r, *parti)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "w").close()
        return p

    def coppia(self, *cartella, a="gcc", b="g++"):
        x = self.crea(*cartella, a + ".exe")
        y = self.crea(*cartella, b + ".exe")
        return x, y

    def test_niente(self):
        self.assertEqual(self.c._candidati(), [])

    def test_gcc_nel_path(self):
        cc, cxx = self.coppia("tools", "bin")
        with mock.patch.dict(os.environ, {"PATH": os.path.dirname(cc)}):
            c = self.c._candidati()
        self.assertEqual([(t, a, b) for t, a, b, _ in c], [("gcc", cc, cxx)])
        self.assertTrue(c[0][3]["PATH"].startswith(os.path.dirname(cc) + os.pathsep), "la cartella del compilatore va in testa al PATH")

    def test_msys2_e_w64devkit_senza_path(self):
        u = self.coppia("msys64", "ucrt64", "bin")
        w = self.coppia("w64devkit", "bin")
        c = self.c._candidati()
        self.assertEqual([(t, a) for t, a, _, _ in c], [("gcc", u[0]), ("gcc", w[0])])

    def test_llvm_e_winget_e_scoop(self):
        a = self.coppia("Program Files", "LLVM", "bin", a="clang", b="clang++")
        b = self.coppia("Users", "Màrio Rossi", "AppData", "Local", "Microsoft", "WinGet", "Packages", "BrechtSanders.WinLibs_x", "mingw64", "bin")
        d = self.coppia("Users", "Màrio Rossi", "scoop", "shims")
        trovati = {x[1] for x in self.c._candidati()}
        self.assertEqual(trovati, {a[0], b[0], d[0]})

    def test_gcc_prima_di_clang_e_senza_doppioni(self):
        g = self.coppia("msys64", "ucrt64", "bin")
        k = self.coppia("msys64", "clang64", "bin", a="clang", b="clang++")
        with mock.patch.dict(os.environ, {"PATH": os.path.dirname(g[0])}):       # lo stesso GCC anche nel PATH
            c = self.c._candidati()
        self.assertEqual([(t, a) for t, a, _, _ in c], [("gcc", g[0]), ("clang", k[0])])

    def test_msvc_gia_nel_prompt_degli_sviluppatori(self):
        cl = self.crea("VS", "bin", "cl.exe")
        with mock.patch.dict(os.environ, {"PATH": os.path.dirname(cl)}):
            self.assertEqual(self.c._candidati(), [("msvc", cl, cl, {})])

    def test_msvc_con_vswhere_e_vcvars(self):
        vsw = self.crea("Program Files (x86)", "Microsoft Visual Studio", "Installer", "vswhere.exe")
        inst = os.path.join(self.r, "Program Files", "Microsoft Visual Studio", "2022", "BuildTools")
        bat = os.path.join(inst, "VC", "Auxiliary", "Build", "vcvars64.bat")
        os.makedirs(os.path.dirname(bat))
        open(bat, "w").close()
        cl = self.crea("VS", "Hostx64", "x64", "cl.exe")
        chiamate = []

        def finto(cmd, timeout=20, **kw):
            chiamate.append(cmd)
            if isinstance(cmd, list):
                self.assertEqual(cmd[0], vsw)
                self.assertIn("Microsoft.VisualStudio.Component.VC.Tools.x86.x64", cmd)       # gli strumenti C++, non solo Visual Studio
                return subprocess.CompletedProcess(cmd, 0, inst + "\n", "")
            return subprocess.CompletedProcess(cmd, 0, f"Path={os.path.dirname(cl)}\nINCLUDE=C:\\inc\nBrutta riga senza uguale\n", "")
        with mock.patch.object(self.c, "_run", finto):
            c = self.c._candidati()
        self.assertEqual(len(c), 1)
        tipo, a, b, env = c[0]
        self.assertEqual((tipo, a), ("msvc", cl))
        self.assertEqual(env["INCLUDE"], "C:\\inc")
        self.assertEqual(env["PATH"], os.path.dirname(cl), "i nomi delle variabili sono in maiuscolo: «Path» e «PATH» sono la stessa")
        riga = chiamate[1]
        self.assertIsInstance(riga, str, "una sola stringa: con una lista Python metterebbe i \\\" che cmd non capisce")
        self.assertTrue(riga.startswith('cmd /s /c ""') and bat in riga and riga.endswith('set"'), riga)

    def test_comandi(self):
        cmd = lambda tipo, lang="c", std="c17", studio=False: self.c._comando(tipo, "cc", lang, std, studio, ["a.c"], "a.exe")
        self.assertIn("-static", cmd("gcc"))
        self.assertNotIn("-static", cmd("clang"))
        self.assertNotIn("-fsanitize=address,undefined", cmd("gcc"))
        m = cmd("msvc", std="c23")
        self.assertIn("/std:clatest", m)
        self.assertIn("/Fe:a.exe", m)
        self.assertIn("/utf-8", m)
        self.assertIn("/std:c++20", cmd("msvc", "cpp", "c++20"))
        self.assertIn("/fsanitize=address", cmd("msvc", studio=True))
        with mock.patch.object(self.c, "IS_WIN", False):
            self.assertNotIn("-static", cmd("gcc"))

    def test_ambiente_pulito_con_un_solo_path(self):
        os.environ.update({"SystemRoot": r"C:\Windows", "ANTHROPIC_API_KEY": "segreta", "PATH": r"C:\tools"})
        env = self.c._ambiente(r"C:\tmp", {"Path": r"C:\VC\bin", "INCLUDE": r"C:\inc"})
        self.assertEqual([k for k in env if k == "PATH"], ["PATH"])
        self.assertEqual(env["PATH"], r"C:\VC\bin")
        self.assertEqual(env["INCLUDE"], r"C:\inc")
        self.assertEqual(env["SYSTEMROOT"], r"C:\Windows")
        self.assertNotIn("ANTHROPIC_API_KEY", env)
        self.assertEqual(len(env), len({k.upper() for k in env}))

    def test_nomi_riservati(self):
        for nome in ("con.c", "NUL.c", "aux.cpp", "com1.c", "LPT9.cpp", "Prn.h"):
            with self.assertRaises(self.c.Errore, msg=nome):
                self.c.valida({"lang": "c" if nome.endswith((".c", ".h")) else "cpp", "files": [{"name": nome, "text": ""}, {"name": "ok.c", "text": ""}]})
        for nome in ("console.c", "auxiliary.c", "com10.c", "main.c"):
            self.c.valida({"lang": "c", "files": [{"name": nome, "text": ""}]})
        with mock.patch.object(self.c, "IS_WIN", False):
            self.c.valida({"lang": "c", "files": [{"name": "con.c", "text": ""}]})        # fuori da Windows non è un problema


class DiagnosticiMsvc(unittest.TestCase):
    def test_righe(self):
        import coderun
        for prima, dopo in (
                ("main.c(12,5): error C2065: 'x': identificatore non dichiarato", "main.c:12:5: error: C2065: 'x': identificatore non dichiarato"),
                ("main.c(7): warning C4100: 'argc': parametro formale non referenziato", "main.c:7:1: warning: C4100: 'argc': parametro formale non referenziato"),
                ("lista (2).c(3): fatal error C1083: impossibile aprire x.h", "lista (2).c:3:1: error: C1083: impossibile aprire x.h"),
                ("   main.c(4,1): error C2143: errore di sintassi", "   main.c:4:1: error: C2143: errore di sintassi"),
                ("Microsoft (R) C/C++ Optimizing Compiler", "Microsoft (R) C/C++ Optimizing Compiler"),
                ("main.c", "main.c"), ("", "")):
            self.assertEqual(coderun._riga_msvc(prima), dopo)

    def test_pezzi_spezzati(self):
        import coderun
        conv = coderun._RigheMsvc()
        out = conv("main.c(1,2): error C1: a\nmain.c(3,") + conv("4): warning C2: b\nfine") + conv("", True)
        self.assertEqual(out, "main.c:1:2: error: C1: a\nmain.c:3:4: warning: C2: b\nfine")


class JobObject(unittest.TestCase):
    def test_dimensioni_delle_strutture(self):
        import ctypes, winjob
        if ctypes.sizeof(ctypes.c_void_p) != 8:
            self.skipTest("le dimensioni di Windows a 64 bit")
        self.assertEqual(ctypes.sizeof(winjob.BasicLimit), 64)
        self.assertEqual(ctypes.sizeof(winjob.IoCounters), 48)
        self.assertEqual(ctypes.sizeof(winjob.ExtendedLimit), 144)
        self.assertEqual(ctypes.sizeof(winjob.UiRestrictions), 4)
        self.assertEqual(ctypes.sizeof(winjob.Accounting), 48)
        self.assertEqual(winjob.ExtendedLimit.BasicLimitInformation.offset, 0)
        self.assertEqual(winjob.ExtendedLimit.ProcessMemoryLimit.offset, 112)
        self.assertEqual(winjob.ExtendedLimit.JobMemoryLimit.offset, 120)
        self.assertEqual(winjob.BasicLimit.LimitFlags.offset, 16)
        self.assertEqual(winjob.BasicLimit.ActiveProcessLimit.offset, 40)

    def test_valori_dei_limiti(self):
        import winjob
        self.assertEqual(winjob.LIMIT_KILL_ON_JOB_CLOSE, 0x2000)
        self.assertEqual(winjob.LIMIT_JOB_MEMORY, 0x200)
        self.assertEqual(winjob.LIMIT_ACTIVE_PROCESS, 0x8)
        self.assertEqual(winjob.LIMIT_JOB_TIME, 0x4)
        self.assertEqual(winjob.LIMIT_DIE_ON_UNHANDLED_EXCEPTION, 0x400)
        self.assertEqual(winjob.UILIMIT_TUTTO, 0xFF)
        self.assertEqual((winjob.BASIC_ACCOUNTING, winjob.BASIC_UI, winjob.EXTENDED_LIMIT), (1, 4, 9))
        self.assertEqual(winjob.CREATE_SUSPENDED, 0x4)

    def test_perche_e_finito(self):
        import winjob
        self.assertEqual(winjob.spiega_uscita(3221225477)["segnale"], "SIGSEGV")
        self.assertEqual(winjob.spiega_uscita(0xC0000005)["codice_win"], "0xC0000005")
        self.assertEqual(winjob.spiega_uscita(0xC0000094)["segnale"], "SIGFPE")
        self.assertEqual(winjob.spiega_uscita(0xC00000FD)["segnale"], "SIGSEGV")
        self.assertIn("ricorsione", winjob.spiega_uscita(0xC00000FD)["nota"])
        self.assertEqual(winjob.spiega_uscita(0xC0000409)["segnale"], "SIGABRT")
        self.assertIsNone(winjob.spiega_uscita(0xC0000135)["segnale"])
        self.assertIn("0xC0000999", winjob.spiega_uscita(0xC0000999)["nota"])
        for normale in (0, 1, 3, 255, -11, None, 0x80000003, 2147483648):
            self.assertIsNone(winjob.spiega_uscita(normale), normale)

    def test_job_con_chiamate_finte(self):
        """Il Job chiede a Windows quello che deve, nell'ordine giusto (le chiamate vere sono finte)."""
        import winjob
        chiamate = []

        class K:
            def __getattr__(self, nome):
                def f(*a):
                    chiamate.append((nome, a))
                    return 1 if nome != "CreateJobObjectW" else 777
                return f
        k = K()
        with mock.patch.object(winjob, "_api", lambda: (k, k)):
            j = winjob.Job(memoria_mb=528, processi=1, cpu_s=12, interfaccia=True)
            self.assertEqual(j.h, 777)
            nomi = [n for n, _ in chiamate]
            self.assertEqual(nomi, ["CreateJobObjectW", "SetInformationJobObject", "SetInformationJobObject"])
            j.uccidi()
            j.chiudi()
            j.chiudi()                                              # due volte non fa danni
        self.assertEqual([n for n, _ in chiamate].count("CloseHandle"), 1)
        self.assertEqual(chiamate[3][0], "TerminateJobObject")


class AvvioDelProgramma(unittest.TestCase):
    """Il programma parte sospeso, entra nel Job e solo allora riparte; il Job lo chiude tutto insieme."""

    def setUp(self):
        import coderun
        self.c = coderun
        p = mock.patch.object(coderun, "IS_WIN", True)
        p.start()
        self.addCleanup(p.stop)

    def test_ordine_sospeso_assegna_riprendi(self):
        import winjob
        registro = []

        class Job:
            def assegna(s, p): registro.append("assegna")
            def riprendi(s, p): registro.append("riprendi")

        class Finto:
            def __init__(s, cmd, **kw):
                registro.append(("popen", kw.get("creationflags")))
        with mock.patch.object(self.c.subprocess, "Popen", Finto):
            p = self.c._popen(["x"], job=Job(), cwd="/")
        flag = registro[0][1]
        self.assertTrue(flag & winjob.CREATE_SUSPENDED)
        self.assertTrue(flag & piattaforma.CREATE_NO_WINDOW)
        self.assertEqual(registro[1:], ["assegna", "riprendi"])
        self.assertIsNotNone(p._ls_job)

    def test_se_non_entra_nel_job_non_parte(self):
        morti = []

        class Job:
            def assegna(s, p): raise OSError("AssignProcessToJobObject (errore di Windows 5)")
            def riprendi(s, p): raise AssertionError("non deve ripartire")

        class Finto:
            def __init__(s, cmd, **kw): pass
            def kill(s): morti.append(1)
        with mock.patch.object(self.c.subprocess, "Popen", Finto):
            with self.assertRaises(OSError):
                self.c._popen(["x"], job=Job())
        self.assertEqual(morti, [1])

    def test_uccidi_usa_il_job_e_non_taskkill(self):
        chiusi = []

        class Job:
            h = 5
            def uccidi(s): chiusi.append(1)

        class P:
            pid = 99
            _ls_job = Job()
        with mock.patch.object(self.c.subprocess, "run", side_effect=AssertionError("taskkill non serve")):
            self.c._uccidi(P())
        self.assertEqual(chiusi, [1])

    def test_senza_job_si_usa_taskkill(self):
        chiamate = []

        class P:
            pid = 99
        with mock.patch.object(self.c.subprocess, "run", lambda cmd, **kw: chiamate.append(cmd)):
            self.c._uccidi(P())
        self.assertEqual(chiamate, [["taskkill", "/F", "/T", "/PID", "99"]])

    def test_misure_dal_job(self):
        class Job:
            def misure(s): return (1.5, 4096, 1)
        with mock.patch.object(self.c, "_libproc", None):
            self.assertEqual(self.c.misura(1, Job()), (1.5, 4096))

    def test_programmi_senza_job_su_mac_come_prima(self):
        with mock.patch.object(self.c, "IS_WIN", False):
            visti = []
            with mock.patch.object(self.c.subprocess, "Popen", lambda cmd, **kw: visti.append(kw)):
                self.c._popen(["x"], job=object(), cwd="/")
        self.assertNotIn("creationflags", visti[0])


class ConsensoWindows(unittest.TestCase):
    """Su Windows C e C++ partono solo dopo la conferma in Impostazioni (e la conferma è di questo computer)."""

    def setUp(self):
        aiuti.db_nuovo("consenso")
        import server, coderun, db
        self.server, self.coderun, self.db = server, coderun, db
        c = db.insert("courses", {"name": "Programmazione", "features": {"codice": {"abilitato": True, "on": True, "cpp": True, "avvertenze": True}}})
        self.cid = c["id"]
        self.risposte = []
        self.fermo = type("Fermo", (), {})()
        self.fermo.err = lambda code, msg, extra=None: self.risposte.append((code, msg))
        self.fermo.send_response = lambda *a: (_ for _ in ()).throw(StopIteration("passato: sarebbe partito"))

    def corpo(self):
        return {"course_id": self.cid, "lang": "c", "files": [{"name": "main.c", "text": "int main(void){return 0;}"}]}

    def test_senza_conferma_non_parte(self):
        with mock.patch.object(self.coderun, "IS_WIN", True):
            self.server.Handler.code_run(self.fermo, self.corpo())
        self.assertEqual(self.risposte[0][0], 403)
        self.assertIn("Impostazioni → Laboratorio codice", self.risposte[0][1])

    def test_con_la_conferma_parte(self):
        self.db.set_setting("codice_windows", {"ok": True, "quando": "2026-12-12 10:00"})
        with mock.patch.object(self.coderun, "IS_WIN", True):
            with self.assertRaises(StopIteration):
                self.server.Handler.code_run(self.fermo, self.corpo())
        self.assertEqual(self.risposte, [])

    def test_su_mac_non_serve(self):
        with mock.patch.object(self.coderun, "IS_WIN", False):
            with self.assertRaises(StopIteration):
                self.server.Handler.code_run(self.fermo, self.corpo())

    def test_la_conferma_non_viaggia_nei_backup(self):
        self.db.set_setting("codice_windows", {"ok": True, "quando": "x"})
        nome = self.db.backup("prova")
        copia = os.path.join(aiuti.nuova_cartella("bk"), "copia.db")
        __import__("shutil").copyfile(os.path.join(self.db.BACKUPS, nome), copia)
        self.db._ripulisci(copia, chiavi=True)                       # la copia che si scarica
        import sqlite3
        c = sqlite3.connect(copia)
        try:
            self.assertEqual(c.execute("SELECT count(*) FROM settings WHERE key='codice_windows'").fetchone()[0], 0)
        finally:
            c.close()

    def test_un_ripristino_non_cambia_la_conferma_di_questo_pc(self):
        self.db.set_setting("codice_windows", {"ok": True, "quando": "x"})
        nome = self.db.backup("prima")
        self.db.set_setting("codice_windows", {"ok": False, "quando": None})
        self.db.restore_backup(nome)
        self.assertFalse(self.db.get_settings()["codice_windows"]["ok"])

    def test_rotta_della_conferma_e_bootstrap(self):
        import aiuti as A
        srv = A.Server()
        self.addCleanup(srv.ferma)
        h = {"Origin": f"http://127.0.0.1:{srv.porta}", "X-LS-Code": "1", "Content-Type": "application/json"}
        r = srv.chiedi("POST", "/api/code/windows-consenso", json_={"ok": True}, intestazioni=h)
        self.assertEqual(r.stato, 200, r)
        self.assertTrue(r.json["ok"])
        self.assertTrue(r.json["quando"])
        b = srv.chiedi("GET", "/api/bootstrap").json
        self.assertTrue(b["settings"]["codice_windows"]["ok"])
        self.assertIn("dispositivo", b["server"])
        self.assertIn(b["server"]["sistema"], ("macOS", "Windows", "Linux"))
        r = srv.chiedi("POST", "/api/code/windows-consenso", json_={"ok": False}, intestazioni=h)
        self.assertFalse(r.json["ok"])
        # senza le intestazioni della pagina (un altro sito) non si può dare il consenso
        r = srv.chiedi("POST", "/api/code/windows-consenso", json_={"ok": True}, intestazioni={"Origin": "http://altro.example"})
        self.assertEqual(r.stato, 403)
        self.assertFalse(srv.chiedi("GET", "/api/bootstrap").json["settings"]["codice_windows"]["ok"])


class AltriPunti(unittest.TestCase):
    """Quello che su Windows va diversamente: Claude Code, percorsi, nomi dei file, memoria, tipi dei file."""

    def test_claude_exe_e_cmd(self):
        import ai
        d = aiuti.nuova_cartella("claude win")
        casa = os.path.join(d, "Utente Ö")
        os.makedirs(os.path.join(casa, ".local", "bin"))
        exe = os.path.join(casa, ".local", "bin", "claude.exe")
        open(exe, "w").close()
        env = {"LocalAppData": os.path.join(casa, "AppData", "Local"), "AppData": os.path.join(casa, "AppData", "Roaming"), "PATH": ""}
        with mock.patch.object(piattaforma, "IS_WIN", True), mock.patch.dict(os.environ, env, clear=True), \
                mock.patch("os.path.expanduser", lambda p: p.replace("~", casa)), mock.patch.object(ai.shutil, "which", lambda n: None):
            self.assertEqual(ai.claude_bin(), exe)
            # installato con npm: c'è un claude.cmd; il programma vero, se c'è, sta in node_modules accanto
            npm = os.path.join(casa, "AppData", "Roaming", "npm")
            os.makedirs(os.path.join(npm, "node_modules", "@anthropic-ai", "claude-code", "bin"))
            os.remove(exe)
            open(os.path.join(npm, "claude.cmd"), "w").close()
            self.assertEqual(ai.claude_bin(), os.path.join(npm, "claude.cmd"))
            nativo = os.path.join(npm, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")
            open(nativo, "w").close()
            self.assertEqual(ai.claude_bin(), nativo)

    def test_prompt_di_sistema_su_windows(self):
        import ai
        with mock.patch.object(piattaforma, "IS_WIN", True):
            self.assertEqual(ai.system_argv_max(r"C:\u\claude.exe"), ai.SYSTEM_ARGV_MAX_WIN)
            self.assertEqual(ai.system_argv_max(r"C:\u\claude.CMD"), 0)
            grande = ("riga di istruzioni è\n" * 3000)
            testa, resto = ai.dividi_system(grande, ai.system_argv_max(r"C:\u\claude.exe"))
            self.assertLessEqual(len(testa.encode("utf-8")), ai.SYSTEM_ARGV_MAX_WIN)
            self.assertEqual(testa + resto, grande, "niente si perde: il resto va nella richiesta")
            testa, resto = ai.dividi_system("istruzioni\ncon più righe", ai.system_argv_max(r"C:\u\claude.cmd"))
            self.assertEqual((testa, resto), ("", "istruzioni\ncon più righe"), "un .cmd non riceve argomenti su più righe")
        with mock.patch.object(piattaforma, "IS_WIN", False):
            self.assertEqual(ai.system_argv_max("/usr/bin/claude"), ai.SYSTEM_ARGV_MAX)

    def test_percorsi_dei_dati_su_windows(self):
        import db
        base = aiuti.nuova_cartella("dati-win")
        with mock.patch.object(db, "_WIN", True):
            for brutto in ("curr/file.txt:flusso", "C:foo.txt", "a/.../b.txt", "a/ . /b.txt", "../fuori.txt", "/assoluto.txt"):
                with self.assertRaises(ValueError, msg=brutto):
                    db.inside(base, brutto)
            self.assertTrue(db.inside(base, "esame1/ab12_Dispensa 2 (finale).pdf").startswith(os.path.realpath(base)))
        if os.name != "nt":
            with mock.patch.object(db, "_WIN", False):
                db.inside(base, "a:b.txt")           # su Mac i due punti sono lettere come le altre
        else:
            # su un Windows vero «a:b.txt» è «b.txt» sul disco A:, cioè fuori dalla cartella: lo rifiuta comunque il
            # controllo del percorso (la prova di sopra, con _WIN finto, non può dire il contrario)
            with self.assertRaises(ValueError):
                db.inside(base, "a:b.txt")

    def test_nomi_dei_file_senza_punto_finale(self):
        import re
        safe = lambda n: re.sub(r"[^\w.\- ]+", "_", n)[:120].rstrip(" .") or "file"
        self.assertEqual(safe("relazione finale. "), "relazione finale")
        self.assertEqual(safe("..."), "file")

    def test_tipi_dei_file_come_prima_anche_con_il_registro_di_windows(self):
        import mimetypes, server
        mimetypes.add_type("text/plain", ".js")              # come farebbe un programma che cambia il registro
        mimetypes.add_type("text/javascript", ".js")         # (server.py lo rimette: qui si controlla solo che esista)
        for ext, tipo in ((".js", "text/javascript"), (".css", "text/css"), (".json", "application/json"),
                          (".svg", "image/svg+xml"), (".wasm", "application/wasm"), (".woff2", "font/woff2"),
                          (".webmanifest", "application/manifest+json"), (".html", "text/html"), (".pdf", "application/pdf")):
            self.assertEqual(mimetypes.guess_type("x" + ext)[0], tipo, ext)

    def test_ram_su_windows(self):
        import modelli_locali
        with mock.patch.object(piattaforma, "IS_WIN", True), mock.patch.object(piattaforma, "ram_gb", lambda: 15.7):
            self.assertEqual(modelli_locali.ram_gb(), 15.7)
        self.assertGreater(modelli_locali.ram_gb(), 1)         # su questo computer, qualunque sia

    def test_testi_con_il_nome_del_computer(self):
        import ai
        with mock.patch.object(piattaforma, "IS_MAC", False), mock.patch.object(piattaforma, "IS_WIN", True):
            self.assertEqual(piattaforma.nome_dispositivo(), "PC")
        self.assertIn("questo", ai.FRASE_MOTIVO["assente"])


if __name__ == "__main__":
    unittest.main()
