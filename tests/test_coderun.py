"""coderun.py: controlli dei file, limiti, passacarte dell'input di Python, esecuzioni C vere nella sandbox
(programma normale, errore di compilazione, programma che aspetta input, limiti di tempo, CPU, output, Ferma)."""
import glob, os, subprocess, tempfile, threading, time, unittest

import aiuti
import coderun

coderun.PREFISSO = "ls-code-prove-"     # mai le cartelle del server vero (ls-code-8790-…)
DATI = aiuti.nuova_cartella("dati-codice")


class Controlli(unittest.TestCase):
    def test_file_validi(self):
        s = coderun.valida({"lang": "c", "std": "c99", "files": [{"name": "main.c", "text": "int main(){}"},
                                                                  {"name": "lista (2).h", "text": ""}]})
        self.assertEqual((s["std"], [n for n, _ in s["files"]]), ("c99", ["main.c", "lista (2).h"]))
        self.assertEqual(coderun.valida({"lang": "cpp", "std": "c++99", "files": [{"name": "a.cpp", "text": ""}]})["std"], "c++20")

    def test_file_rifiutati(self):
        cattivi = [
            {"lang": "python", "files": [{"name": "a.py", "text": ""}]},
            {"lang": "c", "files": []},
            {"lang": "c", "files": [{"name": "../main.c", "text": ""}]},
            {"lang": "c", "files": [{"name": "dir/main.c", "text": ""}]},
            {"lang": "c", "files": [{"name": ".main.c", "text": ""}]},
            {"lang": "c", "files": [{"name": "__ls_unbuf.c", "text": ""}]},
            {"lang": "c", "files": [{"name": "main.exe", "text": ""}]},
            {"lang": "c", "files": [{"name": "a.h", "text": ""}]},                                # niente da compilare
            {"lang": "c", "files": [{"name": "a.c", "text": ""}, {"name": "A.C", "text": ""}]},  # ripetuto
            {"lang": "c", "files": [{"name": "a.c", "text": None}]},
            {"lang": "c", "files": [{"name": "a.c", "text": "x" * (1024 * 1024 + 1)}]},
            {"lang": "c", "files": [{"name": f"f{i}.c", "text": ""} for i in range(21)]},
        ]
        for b in cattivi:
            with self.assertRaises(coderun.Errore, msg=str(b)[:80]):
                coderun.valida(b)

    def test_limiti(self):
        self.assertEqual(coderun.limiti(None), coderun.LIMITI)
        self.assertEqual(coderun.limiti({"cpu_s": 0, "input_min": 999, "out_mb": "x", "mem_mb": 10**9}),
                         {"cpu_s": 1, "input_min": 60, "out_mb": 2.0, "mem_mb": 8192})

    def test_profilo_della_sandbox(self):
        p = coderun.profilo("/tmp/x")
        self.assertIn("(deny network-outbound (remote ip))", p)
        self.assertIn("(deny file-write*)", p)
        self.assertIn(f'(deny file-read* (subpath "{os.path.realpath(os.path.expanduser("~"))}"))', p)


class InputDiPython(unittest.TestCase):
    def test_passacarte(self):
        rid = "prova-input-0001"
        coderun.stdin_send(rid, {"t": "line", "s": "prima"})
        coderun.stdin_send(rid, {"t": "line", "s": "x" * 100000})
        coderun.stdin_send(rid, {"t": "eof"})
        self.assertEqual(coderun.stdin_wait(rid), {"t": "line", "s": "prima"})
        self.assertEqual(len(coderun.stdin_wait(rid)["s"]), coderun.MAX_LINE)
        self.assertEqual(coderun.stdin_wait(rid), {"t": "eof"})
        coderun.stdin_send(rid, {"t": "end"})
        vecchio, coderun.POLL = coderun.POLL, 0.2
        try:
            self.assertEqual(coderun.stdin_wait("prova-input-0002"), {"t": "again"})
        finally:
            coderun.POLL = vecchio

    def test_id_e_comandi_non_validi(self):
        for rid in ("corto", "../../../etc", "a" * 65, "", None):
            with self.assertRaises(ValueError):
                coderun.stdin_send(rid, {"t": "line"})
        with self.assertRaises(ValueError):
            coderun.stdin_send("prova-input-0003", {"t": "rm -rf"})


COMP = coderun.rileva().get("c")


def esegui(sorgente, lim=None, durante=None, nome="main.c", studio=False):
    ev = []
    spec = coderun.valida({"lang": "c", "studio": studio, "files": [{"name": nome, "text": sorgente}]})

    def emit(o):
        ev.append(o)
        if durante:
            durante(o, ev)
    coderun.esegui(spec, emit, coderun.limiti(lim or {}), DATI)
    return ev


def uscita(ev):
    return next(e for e in reversed(ev) if e["t"] == "exit")


def testo(ev, k="out"):
    return "".join(e.get("s", "") for e in ev if e["t"] == k)


@unittest.skipUnless(COMP, "nessun compilatore C trovato")
class Esecuzioni(unittest.TestCase):
    def test_ciao(self):
        ev = esegui('#include <stdio.h>\nint main(void){ printf("ciao è\\n"); return 3; }')
        self.assertEqual(testo(ev), "ciao è\n")
        e = uscita(ev)
        self.assertEqual((e["code"], e["motivo"]), (3, None))
        self.assertTrue(any(x["t"] == "ccfatto" and x["ok"] for x in ev))

    def test_errore_di_compilazione(self):
        ev = esegui("int main(void){ return x; }")
        self.assertEqual(uscita(ev)["motivo"], "compilazione")
        cc = testo(ev, "cc")
        self.assertIn("error", cc)
        self.assertNotIn(tempfile.gettempdir(), cc)             # niente percorsi della cartella temporanea

    def test_programma_che_aspetta_input(self):
        def durante(o, ev):
            if o["t"] == "idle" and not any(x.get("_mandato") for x in ev):
                ev.append({"t": "_", "_mandato": True})
                c = coderun.corsa(next(x["id"] for x in ev if x["t"] == "start"))
                self.assertTrue(c.scrivi({"t": "line", "s": "21"}))
        ev = esegui('#include <stdio.h>\nint main(void){ int n; printf("Numero? "); if (scanf("%d", &n) != 1) return 1;'
                    ' printf("doppio %d\\n", 2 * n); return 0; }', durante=durante)
        self.assertEqual(testo(ev), "Numero? doppio 42\n")
        self.assertEqual(uscita(ev)["code"], 0)

    def test_fine_input(self):
        def durante(o, ev):
            if o["t"] == "idle":
                coderun.corsa(next(x["id"] for x in ev if x["t"] == "start")).scrivi({"t": "eof"})
        ev = esegui('#include <stdio.h>\nint main(void){ int c, n = 0; while ((c = getchar()) != EOF) n++; printf("%d", n); }',
                    durante=durante)
        self.assertEqual(testo(ev), "0")

    def test_attesa_dell_input_troppo_lunga(self):
        t = time.time()
        ev = esegui('#include <stdio.h>\nint main(void){ int n; scanf("%d", &n); return 0; }', lim={"input_min": 0.05})
        self.assertEqual(uscita(ev)["motivo"], "attesa")
        self.assertLess(time.time() - t, 30)

    def test_limite_di_cpu(self):
        ev = esegui("int main(void){ volatile unsigned long i = 0; for (;;) i++; }", lim={"cpu_s": 1})
        self.assertEqual(uscita(ev)["motivo"], "cpu")

    def test_limite_di_output(self):
        ev = esegui('#include <stdio.h>\nint main(void){ for (;;) puts("tanto output tanto output"); }', lim={"out_mb": 0.1})
        self.assertEqual(uscita(ev)["motivo"], "output")

    def test_ferma(self):
        def durante(o, ev):
            if o["t"] == "run":
                coderun.ferma(next(x["id"] for x in ev if x["t"] == "start"))
        ev = esegui("#include <unistd.h>\nint main(void){ sleep(60); }", durante=durante)
        self.assertEqual(uscita(ev)["motivo"], "fermato")

    def test_una_esecuzione_alla_volta(self):
        errori = []

        def durante(o, ev):
            if o["t"] == "idle" and not errori:
                try:
                    esegui("int main(void){return 0;}")
                except coderun.Occupato:
                    errori.append("occupato")
                coderun.ferma(next(x["id"] for x in ev if x["t"] == "start"))
        esegui('#include <stdio.h>\nint main(void){ int n; scanf("%d", &n); }', durante=durante)
        self.assertEqual(errori, ["occupato"])
        self.assertFalse(coderun.occupato())

    def test_sandbox(self):
        casa = os.path.realpath(os.path.expanduser("~"))
        bersaglio = os.path.join(casa, "ls-prova-sandbox-non-deve-esistere.txt")
        leggibile = os.path.realpath(__file__)            # dentro la cartella utente
        src = f'''#include <stdio.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
int main(void){{
  FILE *w = fopen("{bersaglio}", "w"); printf("scrittura-casa:%s\\n", w ? "SI" : "no");
  FILE *r = fopen("{leggibile}", "r"); printf("lettura-casa:%s\\n", r ? "SI" : "no");
  FILE *t = fopen("qui.txt", "w"); printf("scrittura-tmp:%s\\n", t ? "si" : "NO");
  int s = socket(AF_INET, SOCK_STREAM, 0); struct sockaddr_in a = {{0}}; a.sin_family = AF_INET; a.sin_port = htons({aiuti.PORTA});
  inet_pton(AF_INET, "1.1.1.1", &a.sin_addr);
  printf("rete:%s\\n", connect(s, (struct sockaddr*)&a, sizeof a) == 0 ? "SI" : "no");
  return 0; }}'''
        try:
            out = testo(esegui(src))
        finally:
            if os.path.exists(bersaglio):
                os.remove(bersaglio)
        self.assertIn("scrittura-casa:no", out)
        self.assertIn("lettura-casa:no", out)
        self.assertIn("scrittura-tmp:si", out)
        self.assertIn("rete:no", out)

    def test_cartella_temporanea_tolta(self):
        esegui("int main(void){return 0;}")
        self.assertEqual(glob.glob(os.path.join(os.path.realpath(tempfile.gettempdir()), coderun.PREFISSO + "*")), [])

    def test_nessun_processo_resta_acceso(self):
        """[BUG] un programma che si stacca (fork + setsid + exec) resta acceso dopo la fine e dopo Ferma."""
        src = ('#include <unistd.h>\nint main(void){ if (!fork()) { setsid(); if (!fork()) '
               'execl("/bin/sleep", "sleep", "47.123", (char*)0); _exit(0); } sleep(1); return 0; }')
        try:
            esegui(src)
            time.sleep(0.5)
            vivi = subprocess.run(["pgrep", "-f", "sleep 47.123"], capture_output=True, text=True).stdout.split()
            self.assertEqual(vivi, [], "un processo del programma è ancora acceso")
        finally:
            subprocess.run(["pkill", "-f", "sleep 47.123"], capture_output=True)


    def test_processo_staccato_senza_exec_viene_chiuso(self):
        """L4: un figlio che si stacca (fork + setsid) e resta in un ciclo, senza avviare altri programmi, viene chiuso
        alla fine: lo si ritrova dal file che esegue, che sta nella cartella temporanea della corsa."""
        src = ('#include <stdio.h>\n#include <unistd.h>\nint main(void){ pid_t p = fork(); if (!p) { setsid();'
               ' printf("figlio %d\\n", getpid()); for (;;) sleep(1); } sleep(1); return 0; }')
        ev = esegui(src)
        pid = next((int(r.split()[1]) for r in testo(ev).splitlines() if r.startswith("figlio ")), None)
        self.assertIsNotNone(pid, testo(ev))
        time.sleep(0.5)
        try:
            os.kill(pid, 0)
            vivo = True
            os.kill(pid, 9)
        except ProcessLookupError:
            vivo = False
        self.assertFalse(vivo, "il processo staccato è ancora acceso")

    @unittest.skipUnless(coderun.sandbox_ok(), "senza sandbox di macOS")
    def test_niente_shell_ne_altre_app(self):
        """L4: dentro la sandbox il programma non avvia una shell, `open` (le app) o altri programmi."""
        src = ('#include <stdio.h>\n#include <stdlib.h>\n#include <unistd.h>\n#include <sys/wait.h>\n'
               'int main(void){ int r = system("echo dentro-la-shell"); printf("system=%d\\n", r);'
               ' pid_t p = fork(); if (!p) { execl("/usr/bin/open", "open", "-g", "-a", "Calculator", (char*)0); printf("open negato\\n"); _exit(9); }'
               ' int st; waitpid(p, &st, 0); return 0; }')
        ev = esegui(src)
        out = testo(ev)
        self.assertNotIn("dentro-la-shell", out)
        self.assertIn("open negato", out)

    @unittest.skipUnless(coderun.sandbox_ok(), "senza sandbox di macOS")
    def test_modalita_studio_dice_ancora_la_riga(self):
        """L4: con gli altri programmi bloccati, gli errori della modalità studio indicano ancora file e riga."""
        if not (coderun.rileva().get("c") or {}).get("sanitizer"):
            self.skipTest("compilatore senza sanitizer")
        src = '#include <stdio.h>\nint main(void){\n  int a[3] = {1, 2, 3};\n  volatile int i = 5;\n  printf("%d\\n", a[i]);\n  return 0;\n}\n'
        ev = esegui(src, studio=True)
        self.assertRegex(testo(ev, "err"), r"main\.c:5", testo(ev, "err")[-800:])


if __name__ == "__main__":
    unittest.main()
