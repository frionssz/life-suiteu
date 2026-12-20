"""Lancia tutte le prove della Life SuiteU e stampa un riepilogo chiaro.

    .venv/bin/python tests/esegui.py              tutte le prove
    .venv/bin/python tests/esegui.py db server    solo alcune (test_db.py, test_server.py…)
    .venv/bin/python tests/esegui.py --veloce     senza le prove con Chrome (interfaccia e calcoli del frontend)

Le prove usano una copia sulla porta 8799 con dati finti in una cartella temporanea: i dati veri e il server vero
(porta 8790) non vengono toccati, e non parte nessuna chiamata vera all'AI.
Il riepilogo viene salvato anche in tests/ultimo-risultato.txt."""
import io, os, sys, time, unittest

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, QUI)
import aiuti  # noqa: E402  (prima di tutto: imposta la cartella dei dati di prova)

ORDINE = ["db", "conversazioni", "modelli", "fornitori", "gemini", "allegati", "memoria", "palazzi", "widget", "borsa", "ai", "agenda_ai", "contesto_assistente", "indici", "indici_assistente", "selezione", "coderun", "pdf", "server", "sicurezza", "nome", "windows", "descrittori", "frontend", "interfaccia", "selezione_ui", "selezione_ai"]
CON_CHROME = {"frontend", "interfaccia", "selezione_ui", "selezione_ai"}
NOMI = {"db": "Database", "conversazioni": "Cronologia delle chat", "modelli": "Modello per attività", "fornitori": "Claude e modelli locali", "gemini": "Google Gemini (finto)", "allegati": "Allegati della chat", "memoria": "Ripasso (memoria.py)", "palazzi": "Palazzi della memoria", "widget": "Suite a widget", "borsa": "Borsa (fonte finta)", "ai": "AI (fornitori finti)", "agenda_ai": "Agenda per tutor e assistente", "contesto_assistente": "Esami e materiali per l'Assistente", "indici": "Indici dei materiali", "indici_assistente": "Assistente con gli indici", "selezione": "Eliminare più eventi (server)", "coderun": "Laboratorio codice (server)",
        "pdf": "Dispense PDF", "server": "API del server", "sicurezza": "Sicurezza", "nome": "Nome dell'app", "windows": "Windows (simulato)", "descrittori": "File aperti (perdite)", "frontend": "Calcoli del frontend (Chrome)",
        "interfaccia": "Interfaccia (Chrome)", "selezione_ui": "Eliminare più eventi (Chrome)", "selezione_ai": "Proposte di eliminazione dell'AI (Chrome)"}


def motivo(err):
    """Una riga che spiega il fallimento: il messaggio scritto nella prova, se c'è."""
    tipo, valore, _ = err
    testo = str(valore).strip()
    righe = [r for r in testo.splitlines() if r.strip()]
    prima = righe[0] if righe else tipo.__name__
    if " : " in prima:
        prima = prima.split(" : ", 1)[1]
    if not issubclass(tipo, AssertionError):
        prima = f"{tipo.__name__}: {prima}"
    return prima[:260]


class Risultato(unittest.TestResult):
    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.ok, self.ko, self.saltate, self.con_sub = 0, [], [], set()

    def _nome(self, test, sub=None):
        mod, classe, metodo = test.id().split(".")[-3:]
        nome = metodo.replace("test_", "", 1).lstrip("0123456789_z").replace("_", " ") if metodo.startswith("test_") else metodo
        if metodo.startswith("test_z_"):
            nome = metodo[7:].replace("_", " ")
        voce = f"{classe} › {nome}"
        if sub is not None and sub._subDescription():
            voce += f" {sub._subDescription()}"
        return mod.replace("test_", ""), voce

    def _descr(self, test):
        # il primo paragrafo della descrizione della prova, su una riga
        return " ".join(r.strip() for r in (test._testMethodDoc or "").strip().split("\n\n")[0].splitlines())

    def addSuccess(self, test):
        super().addSuccess(test)
        if test.id() not in self.con_sub:
            self.ok += 1
            punto(".")

    def addSubTest(self, test, sub, err):
        super().addSubTest(test, sub, err)
        self.con_sub.add(test.id())
        if err is None:
            self.ok += 1
            punto(".")
        else:
            self.ko.append((*self._nome(test, sub), self._descr(test), motivo(err)))
            punto("F")

    def addFailure(self, test, err):
        super().addFailure(test, err)
        self.ko.append((*self._nome(test), self._descr(test), motivo(err)))
        punto("F")

    def addError(self, test, err):
        super().addError(test, err)
        nome = self._nome(test) if hasattr(test, "_testMethodName") else (test.id(), "preparazione")
        self.ko.append((*nome, self._descr(test) if hasattr(test, "_testMethodDoc") else "", motivo(err)))
        punto("E")

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self.saltate.append((*self._nome(test), reason))
        punto("s")


def punto(c):
    sys.stdout.write(c)
    sys.stdout.flush()


def main(argv):
    veloce = "--veloce" in argv
    scelti = [a.replace("test_", "").replace(".py", "") for a in argv if not a.startswith("--")] or ORDINE
    moduli = [m for m in ORDINE if m in scelti and not (veloce and m in CON_CHROME)]
    print("\n  Prove della Life SuiteU · copia di prova sulla porta", aiuti.PORTA, "· dati finti · nessuna AI vera\n")
    totale, t0, per_modulo = Risultato(), time.time(), []
    for m in moduli:
        r = Risultato()
        t = time.time()
        sys.stdout.write(f"  {NOMI[m]:<34} ")
        try:
            suite = unittest.defaultTestLoader.loadTestsFromName(f"test_{m}")
        except Exception as e:
            r.ko.append((m, "(caricamento)", "", f"{type(e).__name__}: {e}"))
        else:
            vecchio = sys.stderr
            sys.stderr = io.StringIO()          # i messaggi dei server di prova non sporcano il riepilogo
            try:
                suite.run(r)
            finally:
                sys.stderr = vecchio
        print(f"  {r.ok} ok, {len(r.ko)} fallite{f', {len(r.saltate)} saltate' if r.saltate else ''} ({time.time() - t:.0f} s)")
        totale.ok += r.ok
        totale.ko += r.ko
        totale.saltate += r.saltate
        per_modulo.append(m)
    durata = time.time() - t0

    righe = ["", "=" * 78,
             f"  RIEPILOGO: {totale.ok} prove passate, {len(totale.ko)} fallite"
             f"{f', {len(totale.saltate)} saltate' if totale.saltate else ''} · {durata / 60:.1f} minuti", "=" * 78]
    if totale.ko:
        righe.append("\n  FALLITE (se è un problema noto, lo trovi in tests/RAPPORTO.md o RAPPORTO-2.md):")
        for mod, voce, descr, perche in totale.ko:
            righe.append(f"\n  ✗ {NOMI.get(mod, mod)} › {voce}")
            if descr:
                righe.append(f"      {descr}")
            righe.append(f"      → {perche}")
    if totale.saltate:
        righe.append("\n  SALTATE:")
        for mod, voce, perche in totale.saltate:
            righe.append(f"  - {NOMI.get(mod, mod)} › {voce}: {perche}")
    if not totale.ko:
        righe.append("\n  Tutto a posto ✓")
    testo = "\n".join(righe)
    print(testo)
    with open(os.path.join(QUI, "ultimo-risultato.txt"), "w", encoding="utf-8") as f:
        f.write(f"Prove del {time.strftime('%d/%m/%Y %H:%M')} ({', '.join(per_modulo)})\n{testo}\n")
    return 0 if not totale.ko else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
