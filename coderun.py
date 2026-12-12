"""Laboratorio codice: la parte del server.

Python gira nel browser (Pyodide, in un Web Worker dentro un iframe isolato: static/pysandbox.html): qui non si esegue
niente. Quando il programma chiede un valore (input()), il worker si ferma con una richiesta che aspetta qui la riga che
scrivi nella console della pagina: il server fa solo da passacarte tra la console e il worker, con una coda per ogni
esecuzione. Funziona uguale dal Mac e dal telefono, senza header speciali (SharedArrayBuffer dal telefono non ci sarebbe:
la pagina arriva in http dalla rete).

L'iframe ha un'origine opaca e niente cookie (L1): non può usare l'API della Life SuiteU. Per questo il canale dell'input
lo apre la pagina (con la sua sessione) e il server gli dà un id segreto e casuale: il worker aspetta le righe con
quell'id, che vale solo per quel canale e solo finché l'esecuzione è aperta. Chi non ha l'id non legge niente.
"""
import queue, re, secrets, threading, time

RUN_ID = re.compile(r"[A-Za-z0-9_-]{16,64}")
POLL = 25            # secondi di una singola attesa: poi il worker richiede (e tiene il conto dei 10 minuti)
KEEP = 20 * 60       # una coda senza movimento da 20 minuti viene buttata
MAX_LINE = 64 * 1024
MAX_CANALI = 16      # esecuzioni di Python aperte insieme (schede, dispositivi): oltre, si chiude la più vecchia (B7)
MAX_CODA = 256       # righe in attesa in un canale (scritte prima che il programma le chieda): oltre, errore (B7)

_canali = {}         # id dell'esecuzione -> [coda, ultimo uso]
_lock = threading.Lock()


def _pulisci(now):
    for k in [k for k, (_, t) in _canali.items() if now - t > KEEP]:
        _canali.pop(k, None)


def stdin_open():
    """La pagina apre il canale dell'input di una nuova esecuzione: l'id è segreto (lo conosce solo la pagina, che lo
    passa al suo worker)."""
    now = time.time()
    with _lock:
        _pulisci(now)
        while len(_canali) >= MAX_CANALI:
            _canali.pop(min(_canali, key=lambda k: _canali[k][1]), None)
        run_id = secrets.token_urlsafe(24)
        _canali[run_id] = [queue.Queue(MAX_CODA), now]
        return run_id


def _canale(run_id):
    if not RUN_ID.fullmatch(run_id or ""):
        raise ValueError("esecuzione non valida")
    now = time.time()
    with _lock:
        _pulisci(now)
        c = _canali.get(run_id)
        if not c:
            raise LookupError("esecuzione finita")
        c[1] = now
        return c[0]


def _metti(run_id, item):
    try:
        _canale(run_id).put_nowait(item)
    except queue.Full:
        raise ValueError("troppe righe in attesa: il programma non le sta leggendo") from None


def stdin_send(run_id, item):
    """Dalla console: una riga ({"t": "line", "s": …}), la fine dell'input ({"t": "eof"}) o Ferma ({"t": "stop"}).
    Le righe scritte prima che il programma le chieda restano in coda, come nel Terminale."""
    if not RUN_ID.fullmatch(run_id or ""):
        raise ValueError("esecuzione non valida")
    t = item.get("t")
    if t == "line":
        _metti(run_id, {"t": "line", "s": str(item.get("s") or "")[:MAX_LINE]})
    elif t in ("eof", "stop"):
        _metti(run_id, {"t": t})
    elif t == "end":
        with _lock:
            _canali.pop(run_id, None)
    else:
        raise ValueError("comando non valido")


def stdin_wait(run_id):
    """Dal worker: aspetta (al massimo POLL secondi) la prossima riga. {"t": "again"} = niente ancora, richiedi;
    {"t": "eof"} se il canale non c'è più (esecuzione chiusa o id sbagliato)."""
    try:
        q = _canale(run_id)
    except LookupError:
        return {"t": "eof"}
    try:
        return q.get(timeout=POLL)
    except queue.Empty:
        return {"t": "again"}


# =============================================================================================================================
# C e C++ sul computer dove gira la Life SuiteU
# =============================================================================================================================
# Il programma viene compilato ed eseguito in una cartella temporanea nuova (cancellata alla fine), con un ambiente ripulito,
# i limiti del sistema (tempo di CPU, file scritti, processi, memoria dove si può) e, su macOS, dentro sandbox-exec: niente
# rete, scrittura solo nella sua cartella, nessuna lettura della cartella utente (Documenti, Scrivania, data/ della Life
# Suite). Su Windows il programma sta in un Job Object (winjob.py): tetto di memoria, un solo processo, chiusura di tutto
# insieme; ma NIENTE isolamento di file e rete (vedi SECURITY.md), per questo si accende a parte (Impostazioni). L'output arriva alla pagina mentre il programma gira (server.py lo manda in streaming) e quello che scrivi nella
# console arriva al suo stdin. Il limite di CPU non scatta mentre il programma aspetta l'input: fermo su read() non consuma
# CPU. Per l'attesa c'è un tempo a parte, misurato da quando il programma smette di calcolare e di scrivere.
# Un'esecuzione alla volta. Le rotte che chiamano tutto questo rispondono solo da questo computer (server.py, code_api).
import codecs, ctypes, glob, os, platform, secrets, shutil, signal, subprocess, sys, tempfile

import piattaforma
import winjob

IS_MAC, IS_WIN, IS_LINUX = sys.platform == "darwin", os.name == "nt", sys.platform.startswith("linux")
LIMITI = {"cpu_s": 10, "input_min": 10, "out_mb": 2, "mem_mb": 512}
STD = {"c": ("c99", "c11", "c17", "c23"), "cpp": ("c++11", "c++14", "c++17", "c++20", "c++23")}
EXT = {"c": (".c", ".h", ".txt", ".csv", ".dat"), "cpp": (".cpp", ".cc", ".cxx", ".hpp", ".hh", ".h", ".txt", ".csv", ".dat")}
SORGENTI = {"c": (".c",), "cpp": (".cpp", ".cc", ".cxx")}
NOME = re.compile(r"[^\W][\w .()-]{0,58}[\w)]")
COMPILA_S, TOTALE_S, FILE_MB = 30, 30 * 60, 10
# senza segni di vita dalla pagina per 3 minuti il programma si chiude (largo: Chrome rallenta i timer delle schede nascoste)
PING_S = 180
# le cartelle temporanee: «ls-code-<porta>-…» (server.py imposta la porta), così una copia di prova su un'altra porta non
# tocca mai i programmi della Life SuiteU vera
PREFISSO = "ls-code-"
# L11/L12: output del compilatore mostrato al massimo; cartella temporanea della corsa (spazio e numero di file);
# pezzi di output in coda tra i lettori e la pagina (oltre, il programma aspetta sulla scrittura invece di riempire la memoria)
MAX_CC = 1024 * 1024
MAX_TMP_MB, MAX_TMP_FILE = 200, 2000
CODA_PEZZI = 64
AVVIO = time.time()   # quando è partito questo server (pulisci_orfani tocca solo i processi partiti prima)
MAX_FILE, MAX_FILES = 1024 * 1024, 20


class Errore(Exception):
    pass


class Decodifica:
    """Dai byte dell'output di un programma al testo, a pezzi. Su Windows scrivere «\\n» con printf/cout dà «\\r\\n» (modo
    testo del sistema): per la console e per i programmi salvati il testo deve essere lo stesso che sul Mac, quindi «\\r\\n»
    diventa «\\n» (un «\\r» da solo, usato dalle barre di avanzamento, resta com'è). Un «\\r» in fondo a un pezzo aspetta il
    pezzo dopo per vedere se segue «\\n»."""

    def __init__(self, finestre=None):
        self.finestre = IS_WIN if finestre is None else finestre
        self.dec = codecs.getincrementaldecoder("utf-8")("replace")
        self.cr = False

    def __call__(self, b, fine=False):
        t = self.dec.decode(b, fine)
        if not self.finestre:
            return t
        if self.cr:
            t, self.cr = "\r" + t, False
        if t.endswith("\r") and not fine:
            t, self.cr = t[:-1], True
        return t.replace("\r\n", "\n")

    def fine(self):
        return self(b"", True)


class Occupato(Exception):
    pass


def limiti(v):
    """I limiti scelti nelle impostazioni (settings.code), dentro valori ragionevoli."""
    v = v if isinstance(v, dict) else {}
    def num(k, lo, hi):
        try:
            x = float(v.get(k, LIMITI[k]))
        except (TypeError, ValueError):
            x = LIMITI[k]
        return min(hi, max(lo, x))
    return {"cpu_s": int(num("cpu_s", 1, 120)), "input_min": num("input_min", 0.05, 60), "out_mb": num("out_mb", 0.1, 20),
            "mem_mb": int(num("mem_mb", 64, 8192))}


# ---------------------------------------------------------------- l'ambiente in cui girano compilatore e programma
def _home():
    return os.path.realpath(os.path.expanduser("~"))


def _q(p):
    return '"' + p.replace("\\", "\\\\").replace('"', '\\"') + '"'


def sandbox_ok():
    return IS_MAC and os.path.isfile("/usr/bin/sandbox-exec")


def profilo(tmp, prog=None):
    """Il profilo di sandbox-exec (macOS): niente rete IP, scrittura solo in tmp (e /dev/null…), niente lettura della
    cartella utente. Restano leggibili il sistema, gli strumenti di sviluppo e Homebrew.
    prog = il programma da eseguire (non il compilatore): può avviare solo se stesso e gli strumenti che scrivono i
    messaggi d'errore della modalità studio (atos, llvm-symbolizer). Niente shell, `open`, osascript né altre app."""
    esegui = ""
    if prog:
        esegui = ("(deny process-exec)"
                  f"(allow process-exec (literal {_q(prog)}) (literal \"/usr/bin/atos\") (literal \"/usr/bin/xcrun\")"
                  " (subpath \"/Library/Developer/CommandLineTools\") (regex #\"^/Applications/Xcode[^/]*\\.app/\"))"
                  "(deny appleevent-send)"
                  "(deny mach-lookup (global-name \"com.apple.coreservices.launchservicesd\"))")
    return ("(version 1)(allow default)" + esegui +
            "(deny network-outbound (remote ip))(deny network-inbound (local ip))(deny network-bind (local ip))"
            "(deny file-write*)"
            f"(allow file-write* (subpath {_q(tmp)}) (literal \"/dev/null\") (literal \"/dev/tty\") (literal \"/dev/dtracehelper\")"
            " (regex #\"^/dev/fd/\"))"
            f"(deny file-read* (subpath {_q(_home())}))"
            f"(allow file-read* (subpath {_q(tmp)}))")


# un piccolo Python mette i limiti del sistema e poi diventa il programma (exec): niente preexec_fn, che con i thread del
# server non è sicuro. Su macOS il programma parte dentro sandbox-exec
_WRAP = r"""
import os, resource, sys
cpu, fsize, nproc, mem = (int(x) for x in sys.argv[1:5])
def lim(r, soft, hard=None):
    try:
        resource.setrlimit(r, (soft, soft if hard is None else hard))
    except (ValueError, OSError):
        pass
if cpu:
    lim(resource.RLIMIT_CPU, cpu, cpu + 1)
lim(resource.RLIMIT_FSIZE, fsize)
lim(resource.RLIMIT_CORE, 0)
if nproc:
    lim(resource.RLIMIT_NPROC, nproc)
if mem:
    lim(resource.RLIMIT_AS, mem)
os.execvp(sys.argv[5], sys.argv[5:])
"""


def _processi_utente():
    try:
        r = subprocess.run(["ps", "-U", str(os.getuid()), "-o", "pid="], capture_output=True, text=True, timeout=5)
        return len(r.stdout.split())
    except Exception:
        return 0


def _avvolto(cmd, tmp, cpu=0, nproc=0, mem=0, prog=None):
    """Il comando con i limiti (e la sandbox su macOS; prog = il programma dello studente, vedi profilo)."""
    if IS_WIN:
        return cmd
    if sandbox_ok():
        cmd = ["/usr/bin/sandbox-exec", "-p", profilo(tmp, prog)] + cmd
    return [sys.executable, "-I", "-S", "-c", _WRAP, str(int(cpu)), str(FILE_MB * 1024 * 1024), str(int(nproc)), str(int(mem))] + cmd


def _ambiente(tmp, extra=None):
    env = {"PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "HOME": tmp, "TMPDIR": tmp, "TMP": tmp, "TEMP": tmp,
           "LANG": "en_US.UTF-8", "LC_ALL": "en_US.UTF-8", "TERM": "dumb",
           "ASAN_OPTIONS": "detect_leaks=0:abort_on_error=0:color=never" if IS_MAC else "abort_on_error=0:color=never",
           "UBSAN_OPTIONS": "print_stacktrace=1:color=never"}
    if IS_WIN:
        for k in ("SystemRoot", "SystemDrive", "WINDIR", "PATHEXT", "COMSPEC", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE"):
            if os.environ.get(k):
                env[k] = os.environ[k]
        env["PATH"] = os.environ.get("PATH", "")
        extra = {k.upper(): v for k, v in (extra or {}).items()}
    env.update(extra or {})
    if IS_WIN:
        env = {k.upper(): v for k, v in env.items()}
    return env


# ---------------------------------------------------------------- quanto lavora il programma (CPU e memoria)
class _TaskInfo(ctypes.Structure):
    _fields_ = [("virtual", ctypes.c_uint64), ("resident", ctypes.c_uint64), ("total_user", ctypes.c_uint64),
                ("total_system", ctypes.c_uint64), ("threads_user", ctypes.c_uint64), ("threads_system", ctypes.c_uint64)] + \
               [(f"x{i}", ctypes.c_int32) for i in range(12)]


class _Timebase(ctypes.Structure):
    _fields_ = [("numer", ctypes.c_uint32), ("denom", ctypes.c_uint32)]


_libproc = _tb = None
if IS_MAC:
    try:
        _libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
        _tb = _Timebase()
        ctypes.CDLL("/usr/lib/libSystem.dylib").mach_timebase_info(ctypes.byref(_tb))
    except OSError:
        _libproc = None


def misura(pid, handle=None):
    """(secondi di CPU, byte di memoria residente) di un processo, oppure None."""
    try:
        if _libproc is not None:
            ti = _TaskInfo()
            if _libproc.proc_pidinfo(pid, 4, 0, ctypes.byref(ti), ctypes.sizeof(ti)) != ctypes.sizeof(ti):
                return None
            return (ti.total_user + ti.total_system) * _tb.numer / _tb.denom / 1e9, ti.resident
        if IS_LINUX:
            with open(f"/proc/{pid}/stat") as f:
                st = f.read().rsplit(")", 1)[1].split()
            tick = os.sysconf("SC_CLK_TCK")
            return (int(st[11]) + int(st[12])) / tick, int(st[21]) * os.sysconf("SC_PAGE_SIZE")
        if IS_WIN and handle is not None:       # handle = il Job Object: CPU di tutto il contenitore e memoria impegnata
            m = handle.misure()
            return (m[0], m[1]) if m else None
    except (OSError, ValueError, IndexError):
        return None
    return None


def _discendenti(pid):
    try:
        r = subprocess.run(["ps", "-A", "-o", "pid=,ppid="], capture_output=True, text=True, timeout=5)
    except Exception:
        return []
    figli = {}
    for riga in r.stdout.splitlines():
        p = riga.split()
        if len(p) == 2 and p[0].isdigit() and p[1].isdigit():
            figli.setdefault(int(p[1]), []).append(int(p[0]))
    out, todo = [], [pid]
    while todo:
        for c in figli.get(todo.pop(), []):
            if c not in out:
                out.append(c)
                todo.append(c)
    return out


def _exe(pid):
    """Il percorso dell'eseguibile di un processo, come lo dà il sistema (non si può falsificare), o ""."""
    try:
        if IS_MAC and _libproc is not None:
            buf = ctypes.create_string_buffer(4096)
            return buf.value.decode("utf-8", "replace") if _libproc.proc_pidpath(int(pid), buf, 4096) > 0 else ""
        if IS_LINUX:
            return os.path.realpath(os.readlink(f"/proc/{pid}/exe"))
    except (OSError, ValueError):
        pass
    return ""


def _processi(colonne="pid="):
    """Le righe di `ps` per i processi di questo utente."""
    try:
        r = subprocess.run(["ps", "-U", str(os.getuid()), "-o", colonne], capture_output=True, text=True, timeout=5)
        return r.stdout.splitlines()
    except Exception:
        return []


def _della_corsa(tmp):
    """I processi di questo utente che eseguono un file della cartella temporanea della corsa: anche quelli che si sono
    staccati (fork + setsid) e non sono più figli del programma. Nella sandbox il programma non può avviare altri
    programmi, quindi ogni suo processo esegue il suo stesso file. Il percorso lo dà il sistema (non si può falsificare)."""
    if not tmp or not (IS_MAC or IS_LINUX):
        return []
    radice = os.path.realpath(tmp) + os.sep
    return [int(x) for x in (r.strip() for r in _processi())
            if x.isdigit() and int(x) != os.getpid() and _exe(x).startswith(radice)]


def _secondi_di_vita(etime):
    """«[[gg-]hh:]mm:ss» di `ps -o etime` in secondi."""
    giorni, _, resto = etime.strip().rpartition("-")
    parti = [int(x) for x in resto.split(":")]
    while len(parti) < 3:
        parti.insert(0, 0)
    return (int(giorni) if giorni else 0) * 86400 + parti[0] * 3600 + parti[1] * 60 + parti[2]


def _cartella_troppo_piena(tmp):
    """L12: la cartella della corsa ha superato lo spazio o il numero di file (il limite per file da solo non basta:
    tanti file da 10 MB riempirebbero il disco)."""
    tot, n = 0, 0
    for radice, cartelle, files in os.walk(tmp):
        n += len(files) + len(cartelle)
        for f in files:
            try:
                tot += os.lstat(os.path.join(radice, f)).st_size
            except OSError:
                pass
        if n > MAX_TMP_FILE or tot > MAX_TMP_MB * 1024 * 1024:
            return True
    return False


def _uccidi(p, tmp=None):
    """Chiude il programma e tutti i processi che ha creato (anche quelli usciti dal suo gruppo e, con tmp, quelli che
    si sono staccati del tutto)."""
    if p is None:
        return
    if IS_WIN:
        job = getattr(p, "_ls_job", None)
        if job is not None and job.h:
            job.uccidi()                     # il programma e tutti i suoi processi, in un colpo solo
        else:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
        return
    figli = _discendenti(p.pid) + _della_corsa(tmp)
    for f in (lambda: os.killpg(p.pid, signal.SIGKILL), *[lambda c=c: os.kill(c, signal.SIGKILL) for c in figli]):
        try:
            f()
        except (ProcessLookupError, PermissionError, OSError):
            pass


# ---------------------------------------------------------------- il compilatore: si cerca da solo, una volta
_UNBUF_C = """/* aggiunto dalla Life SuiteU: l'output esce subito, così le domande compaiono prima dell'attesa dell'input */
#include <stdio.h>
#if defined(_MSC_VER)
static void __cdecl ls_unbuf(void) { setvbuf(stdout, NULL, _IONBF, 0); setvbuf(stderr, NULL, _IONBF, 0); }
#pragma section(".CRT$XCU", read)
__declspec(allocate(".CRT$XCU")) void (__cdecl *ls_unbuf_p)(void) = ls_unbuf;
#else
__attribute__((constructor)) static void ls_unbuf(void) { setvbuf(stdout, NULL, _IONBF, 0); setvbuf(stderr, NULL, _IONBF, 0); }
#endif
"""
_UNBUF = {"c": ("__ls_unbuf.c", _UNBUF_C), "cpp": ("__ls_unbuf.cpp", _UNBUF_C.replace("<stdio.h>", "<cstdio>"))}
_PROVA = {"c": ("prova.c", '#include <stdio.h>\nint main(void) { printf("ok\\n"); return 0; }\n'),
          "cpp": ("prova.cpp", '#include <iostream>\nint main() { std::cout << "ok\\n"; return 0; }\n')}
_ril = {"t": 0, "v": None}
_ril_lock = threading.Lock()


def _run(cmd, timeout=20, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=timeout, stdin=subprocess.DEVNULL, **kw)
    except (OSError, subprocess.SubprocessError):
        return None


def _candidati():
    """I compilatori possibili, dal più adatto: [(tipo, cc, c++, variabili d'ambiente)]."""
    out = []
    if IS_MAC:
        clt = "/Library/Developer/CommandLineTools"
        if os.path.isfile(clt + "/usr/bin/clang"):
            sdk = clt + "/SDKs/MacOSX.sdk"
            out.append(("clang", clt + "/usr/bin/clang", clt + "/usr/bin/clang++", {"SDKROOT": sdk} if os.path.isdir(sdk) else {}))
        r = _run(["/usr/bin/xcode-select", "-p"], 10)
        if r and r.returncode == 0:   # senza strumenti per sviluppatori /usr/bin/clang aprirebbe la finestra di installazione
            cc, cxx, sdk = (_run(["/usr/bin/xcrun", "--sdk", "macosx", *a], 15) for a in (["-f", "clang"], ["-f", "clang++"], ["--show-sdk-path"]))
            if cc and cc.returncode == 0 and cxx and cxx.returncode == 0:
                out.append(("clang", cc.stdout.strip(), cxx.stdout.strip(), {"SDKROOT": sdk.stdout.strip()} if sdk and sdk.returncode == 0 else {}))
            out.append(("clang", "/usr/bin/clang", "/usr/bin/clang++", {}))
        sdk = next((x[3].get("SDKROOT") for x in out if x[3].get("SDKROOT")), None)
        for pre in ("/opt/homebrew", "/usr/local"):
            for g in sorted(glob.glob(pre + "/bin/gcc-[0-9]*"), reverse=True):
                gx = g.replace("/gcc-", "/g++-")
                if os.path.isfile(gx):
                    out.append(("gcc", g, gx, {"SDKROOT": sdk} if sdk else {}))
            if os.path.isfile(pre + "/opt/llvm/bin/clang"):
                out.append(("clang", pre + "/opt/llvm/bin/clang", pre + "/opt/llvm/bin/clang++", {"SDKROOT": sdk} if sdk else {}))
    elif IS_LINUX:
        for a, b, t in (("gcc", "g++", "gcc"), ("clang", "clang++", "clang")):
            if shutil.which(a) and shutil.which(b):
                out.append((t, shutil.which(a), shutil.which(b), {}))
    elif IS_WIN:
        out += _candidati_windows()
    return out


def _anteponi(cartella):
    """Windows: l'ambiente con la cartella del compilatore in testa al PATH. GCC e LLVM di MinGW cercano lì le loro DLL e
    i programmi di servizio (cc1, as, ld): senza, «gcc.exe» da solo spesso non parte."""
    return {"PATH": cartella + os.pathsep + os.environ.get("PATH", "")}


def _cartelle_compilatori_windows():
    """Dove cercare MinGW-w64, LLVM e simili, oltre al PATH: i posti dove li mettono gli installer più comuni (MSYS2,
    w64devkit, WinLibs, LLVM, Scoop, Chocolatey, WinGet, Dev-C++, Code::Blocks)."""
    sd = (os.environ.get("SystemDrive") or "C:") + os.sep
    casa = os.path.expanduser("~")
    progdata = os.environ.get("ProgramData") or os.path.join(sd, "ProgramData")
    loc = os.environ.get("LocalAppData") or ""
    cart = []
    for r in (sd + "msys64", os.path.join(casa, "msys64")):
        cart += [os.path.join(r, s_, "bin") for s_ in ("ucrt64", "clang64", "mingw64")]
    cart += [os.path.join(sd, d, "bin") for d in ("mingw64", "mingw32", "MinGW", "w64devkit", "TDM-GCC-64", "llvm-mingw", "winlibs")]
    cart += [os.path.join(sd, d, "mingw64", "bin") for d in ("winlibs", "mingw")]
    cart += [os.path.join(casa, d, "bin") for d in ("w64devkit", "mingw64", "llvm-mingw")]
    cart += [os.path.join(casa, "scoop", "shims"), os.path.join(casa, "scoop", "apps", "mingw", "current", "bin"),
             os.path.join(casa, "scoop", "apps", "w64devkit", "current", "bin"),
             os.path.join(casa, "scoop", "apps", "llvm", "current", "bin"),
             os.path.join(progdata, "chocolatey", "bin"), os.path.join(progdata, "mingw64", "mingw64", "bin")]
    for pf in piattaforma.cartelle_programmi():
        cart += [os.path.join(pf, "LLVM", "bin"), os.path.join(pf, "Dev-Cpp", "MinGW64", "bin"),
                 os.path.join(pf, "CodeBlocks", "MinGW", "bin")]
        cart += sorted(glob.glob(os.path.join(pf, "mingw-w64", "*", "mingw64", "bin")), reverse=True)
    if loc:
        cart.append(os.path.join(loc, "Microsoft", "WinGet", "Links"))
        pacchetti = os.path.join(loc, "Microsoft", "WinGet", "Packages")
        for pat in ("*/mingw64/bin", "*/ucrt64/bin", "*/bin", "*/*/bin"):
            cart += sorted(glob.glob(os.path.join(pacchetti, pat)))
    visti, out = set(), []
    for c in cart:
        k = os.path.normcase(os.path.normpath(c))
        if k not in visti:
            visti.add(k)
            out.append(c)
    return out


def _candidati_windows():
    """Windows, in ordine: GCC e clang già nel PATH, poi quelli nei posti usuali (MinGW), poi Visual Studio (MSVC)."""
    out, visti = [], set()

    def aggiungi(tipo, cc, cxx, env):
        k = os.path.normcase(os.path.normpath(cc))
        if k not in visti:
            visti.add(k)
            out.append((tipo, cc, cxx, env))
    cartelle = [None] + _cartelle_compilatori_windows()
    for tipo, a, b in (("gcc", "gcc", "g++"), ("clang", "clang", "clang++")):
        for c in cartelle:
            pa = shutil.which(a, path=c) if c else shutil.which(a)
            pb = shutil.which(b, path=c) if c else shutil.which(b)
            if pa and pb:
                aggiungi(tipo, pa, pb, _anteponi(os.path.dirname(pa)))
    cl = shutil.which("cl")
    if cl:
        aggiungi("msvc", cl, cl, {})
    else:
        env = _vcvars()
        if env:
            cl = shutil.which("cl", path=env.get("PATH") or env.get("Path"))
            if cl:
                aggiungi("msvc", cl, cl, env)
    return out


def _vcvars():
    """Windows: l'ambiente di Visual Studio Build Tools (vswhere + vcvars64.bat), se installati."""
    vsw = os.path.join(os.environ.get("ProgramFiles(x86)") or os.environ.get("ProgramFiles") or "C:\\Program Files (x86)",
                       "Microsoft Visual Studio", "Installer", "vswhere.exe")
    if not os.path.isfile(vsw):
        return None
    r = _run([vsw, "-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
              "-property", "installationPath"], 20)
    if not r or not r.stdout.strip():
        return None
    bat = os.path.join(r.stdout.strip().splitlines()[0], "VC", "Auxiliary", "Build", "vcvars64.bat")
    if not os.path.isfile(bat):
        return None
    # una sola stringa, che cmd legge com'è (con una lista Python metterebbe i \" che cmd non capisce)
    r = _run(f'cmd /s /c ""{bat}" >nul && set"', 60)
    if not r or r.returncode != 0:
        return None
    return {k.upper(): v for k, v in (l.split("=", 1) for l in r.stdout.splitlines() if "=" in l)}


def _versione(tipo, cc, env):
    if tipo == "msvc":
        r = _run([cc], 15, env={**os.environ, **env})
        m = re.search(r"Version ([\d.]+)", (r.stderr if r else "") or "")
        return f"MSVC {m.group(1)}" if m else "MSVC"
    r = _run([cc, "--version"], 15, env={**os.environ, **env})
    riga = (r.stdout if r else "").strip().splitlines()[:1]
    riga = riga[0] if riga else tipo
    m = re.search(r"(Apple clang|clang|gcc|GCC|g\+\+)[^\d]*([\d]+\.[\d.]+)", riga)
    if not m:
        return riga[:60]
    nome = "Apple clang" if "Apple" in riga else ("GCC" if tipo == "gcc" else "clang")
    return f"{nome} {m.group(2)}"


def _comando(tipo, cc, lang, std, studio, sorgenti, exe):
    if tipo == "msvc":
        s = {"c99": "c11", "c11": "c11", "c17": "c17", "c23": "clatest"}.get(std, "c17") if lang == "c" else \
            {"c++11": "c++14", "c++14": "c++14", "c++17": "c++17", "c++20": "c++20", "c++23": "c++latest"}.get(std, "c++20")
        return [cc, "/nologo", f"/std:{s}", "/W4", "/EHsc", "/utf-8", *(["/Zi", "/fsanitize=address"] if studio else []),
                *sorgenti, f"/Fe:{exe}"]
    return [cc, f"-std={std}", "-Wall", "-Wextra", "-g", "-fdiagnostics-color=never",
            *(["-fsanitize=address,undefined", "-fno-omit-frame-pointer"] if studio else []),
            *(["-static"] if IS_WIN and tipo == "gcc" else []),    # MinGW: le sue DLL stanno dentro il programma
            *sorgenti, "-o", exe, *(["-lm"] if lang == "c" else [])]


def _prova(tipo, cc, env, lang, studio=False):
    """Compila ed esegue un programma minimo, nelle stesse condizioni delle esecuzioni vere (sandbox compresa)."""
    tmp = os.path.realpath(tempfile.mkdtemp(prefix=PREFISSO))
    try:
        nome, testo = _PROVA[lang]
        with open(os.path.join(tmp, nome), "w") as f:
            f.write(testo)
        exe = os.path.join(tmp, "prova.exe" if IS_WIN else "prova")
        std = "c17" if lang == "c" else "c++20"
        r = _run(_avvolto(_comando(tipo, cc, lang, std, studio, [nome], exe), tmp, cpu=60), COMPILA_S, cwd=tmp, env=_ambiente(tmp, env))
        if not r or r.returncode != 0 or not os.path.isfile(exe):
            return False
        r = _run(_avvolto([exe], tmp, cpu=5), 15, cwd=tmp, env=_ambiente(tmp, env))
        return bool(r and r.returncode == 0 and r.stdout.strip() == "ok")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def rileva(forza=False):
    """Il compilatore scelto per C e per C++, con nome e versione (in cache per 10 minuti)."""
    with _ril_lock:
        if not forza and _ril["v"] is not None and time.time() - _ril["t"] < 600:
            return _ril["v"]
        out = {"c": None, "cpp": None, "sandbox": sandbox_ok(), "job": IS_WIN, "os": platform.system()}
        for tipo, cc, cxx, env in _candidati():
            for lang, exe in (("c", cc), ("cpp", cxx)):
                if out[lang] is None and _prova(tipo, exe, env, lang):
                    out[lang] = {"tipo": tipo, "cmd": exe, "env": env, "nome": _versione(tipo, exe, env),
                                 "sanitizer": _prova(tipo, exe, env, lang, studio=True)}
            if out["c"] and out["cpp"]:
                break
        _ril.update(t=time.time(), v=out)
        return out


def stato(forza=False, attendi=True):
    """Per la pagina: nomi e versioni, senza percorsi. attendi=False: None se il rilevamento non è ancora finito."""
    if not attendi and _ril["v"] is None:
        return None
    v = rileva(forza)
    pub = lambda x: {"nome": x["nome"], "sanitizer": x["sanitizer"], "tipo": x["tipo"]} if x else None
    return {"c": pub(v["c"]), "cpp": pub(v["cpp"]), "sandbox": v["sandbox"], "job": v.get("job", False), "os": v["os"]}


def rileva_in_sottofondo(porta):
    global PREFISSO
    PREFISSO = f"ls-code-{porta}-"
    def via():
        pulisci_orfani()
        rileva()
    threading.Thread(target=via, daemon=True).start()


# ---------------------------------------------------------------- un'esecuzione
_una = threading.Lock()
_corse = {}   # id -> _Corsa


class _Corsa:
    def __init__(self):
        self.id = secrets.token_urlsafe(12)
        self.proc = None
        self.job = None      # Windows: il Job Object del programma (winjob.py)
        self.tmp = None
        self.fermato = False
        self.ping = time.monotonic()   # l'ultimo segno di vita della pagina (ogni 5 s mentre il programma gira)
        self.lock = threading.Lock()
        self.basta = threading.Event()   # la corsa è finita: i lettori dell'output non aspettano più (L11)

    def scrivi(self, item):
        with self.lock:
            p = self.proc
            if not p or not p.stdin or p.stdin.closed:
                return False
            try:
                if item.get("t") == "eof":
                    p.stdin.close()
                else:
                    p.stdin.write((str(item.get("s") or "")[:MAX_LINE] + "\n").encode("utf-8"))
                    p.stdin.flush()
                return True
            except (BrokenPipeError, OSError, ValueError):
                return False


def occupato():
    return _una.locked()


def corsa(rid):
    return _corse.get(rid)


def valida(b):
    """Quello che arriva dalla pagina: linguaggio, standard, modalità studio e file (nomi e dimensioni controllati)."""
    lang = b.get("lang")
    if lang not in ("c", "cpp"):
        raise Errore("Linguaggio non valido")
    std = b.get("std") if b.get("std") in STD[lang] else ("c17" if lang == "c" else "c++20")
    files = b.get("files")
    if not isinstance(files, list) or not files or len(files) > MAX_FILES:
        raise Errore(f"Servono da 1 a {MAX_FILES} file")
    out, visti, tot = [], set(), 0
    for f in files:
        nome, testo = str((f or {}).get("name") or ""), (f or {}).get("text")
        if not NOME.fullmatch(nome) or not nome.lower().endswith(EXT[lang]) or nome.startswith("__ls_") or not isinstance(testo, str):
            raise Errore(f"Nome di file non valido: «{nome[:60]}»")
        if IS_WIN and RISERVATI_WIN.fullmatch(nome):
            raise Errore(f"«{nome}» è un nome riservato di Windows (come con, nul, aux, com1…): scegline un altro")
        if nome.lower() in visti:
            raise Errore(f"File ripetuto: «{nome}»")
        visti.add(nome.lower())
        tot += len(testo.encode("utf-8"))
        out.append((nome, testo))
    if tot > MAX_FILE:
        raise Errore("I file sono troppo grandi (al massimo 1 MB in tutto)")
    if not any(n.lower().endswith(SORGENTI[lang]) for n, _ in out):
        raise Errore("Manca un file da compilare (" + " o ".join(SORGENTI[lang]) + ")")
    return {"lang": lang, "std": std, "studio": bool(b.get("studio")), "files": out}


RISERVATI_WIN = re.compile(r"(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?")


def _riga_msvc(riga):
    """«main.c(12,5): error C2065: 'x': identificatore non dichiarato» → «main.c:12:5: error: C2065: 'x'…» (come GCC)."""
    m = re.match(r"^(\s*)(.+?)\((\d+)(?:,(\d+))?\)\s*:\s*(fatal error|error|warning)\s+(\w+)\s*:\s*(.*)$", riga)
    if not m:
        return riga
    sp, f, l, c, tipo, cod, msg = m.groups()
    return f"{sp}{f}:{l}:{c or 1}: {'error' if 'error' in tipo else 'warning'}: {cod}: {msg}"


class _RigheMsvc:
    """Converte l'output di cl riga per riga (una riga può arrivare a metà: il resto si tiene per il pezzo dopo)."""

    def __init__(self):
        self.resto = ""

    def __call__(self, testo, fine=False):
        testo = self.resto + testo
        righe = testo.split("\n")
        self.resto = "" if fine else righe.pop()
        return "\n".join(_riga_msvc(r) for r in righe) + ("\n" if righe and not fine else "")


def _popen(cmd, job=None, **kw):
    """Popen. Su Windows, con un Job Object, il programma parte sospeso, entra nel Job e solo allora riparte: non fa in
    tempo a creare processi che ne restino fuori."""
    if not (IS_WIN and job):
        return subprocess.Popen(cmd, **kw)
    p = subprocess.Popen(cmd, creationflags=kw.pop("creationflags", 0) | winjob.CREATE_SUSPENDED | piattaforma.CREATE_NO_WINDOW, **kw)
    p._ls_job = job
    try:
        job.assegna(p)
        job.riprendi(p)
    except BaseException:
        try:
            p.kill()
        except OSError:
            pass
        raise
    return p


def _togli_cartella(tmp):
    """Cancella la cartella della corsa. Su Windows un file resta occupato ancora un attimo dopo la chiusura del programma
    (e l'antivirus lo controlla): si riprova per qualche secondo."""
    for _ in range(10 if IS_WIN else 1):
        shutil.rmtree(tmp, ignore_errors=True)
        if not os.path.exists(tmp):
            return
        time.sleep(0.5)


def _leggi(stream, k, q, letti=None, basta=None):
    """Legge un canale del programma a pezzi. La coda è limitata (CODA_PEZZI): se la pagina legge piano, qui si aspetta
    e il programma si ferma sulla scrittura, invece di accumulare l'output nella memoria del server (L11). letti = un
    contatore [byte] condiviso, aggiornato qui: il limite dell'output vale anche quando la pagina è indietro.
    basta = un Event: la corsa è finita e nessuno legge più la coda (il lettore non resta fermo per sempre)."""
    def metti(x):
        while True:
            try:
                q.put(x, timeout=0.5)
                return True
            except queue.Full:
                if basta is not None and basta.is_set():
                    return False
    try:
        while True:
            b = os.read(stream.fileno(), 65536)
            if not b:
                break
            if letti is not None:
                letti[0] += len(b)
            if not metti((k, b)):
                return
    except (OSError, ValueError):
        pass
    finally:
        metti((k, None))


def esegui(spec, emit, lim, dati_dir):
    """Compila ed esegue; emit(dict) manda un evento alla pagina (se la pagina se ne va, emit solleva un errore e qui
    il programma viene chiuso). Eventi: start, cc, ccfatto, run, out, err, idle, busy, beat, exit."""
    if not _una.acquire(blocking=False):
        raise Occupato()
    c = _Corsa()
    _corse[c.id] = c
    tmp = None
    try:
        ril = rileva()
        comp = ril.get(spec["lang"])
        nome_l = "C" if spec["lang"] == "c" else "C++"
        if not comp:
            emit({"t": "exit", "motivo": "compilatore", "msg": f"Non trovo un compilatore {nome_l} su questo computer. "
                  "La guida del laboratorio spiega come installarlo."})
            return
        if spec["studio"] and not comp["sanitizer"]:
            spec["studio"] = False
            emit({"t": "cc", "s": f"(Modalità studio non disponibile con {comp['nome']}: compilo senza i controlli della memoria)\n"})
        tmp = c.tmp = os.path.realpath(tempfile.mkdtemp(prefix=PREFISSO))
        dd = os.path.realpath(dati_dir)
        if tmp == dd or tmp.startswith(dd + os.sep):
            raise Errore("Cartella temporanea non valida")
        for nome, testo in spec["files"]:
            with open(os.path.join(tmp, nome), "w", encoding="utf-8", newline="") as f:
                f.write(testo)
        un_nome, un_testo = _UNBUF[spec["lang"]]
        with open(os.path.join(tmp, un_nome), "w", encoding="utf-8") as f:
            f.write(un_testo)
        sorgenti = [n for n, _ in spec["files"] if n.lower().endswith(SORGENTI[spec["lang"]])]
        exe = os.path.join(tmp, "programma.exe" if IS_WIN else "programma")
        cmd = _comando(comp["tipo"], comp["cmd"], spec["lang"], spec["std"], spec["studio"], sorgenti + [un_nome], exe)
        vis = [os.path.basename(cmd[0]).replace(".exe", "")] + [a for a in cmd[1:] if a not in (un_nome, "-o", exe, "-fdiagnostics-color=never", "/nologo") and not a.startswith("/Fe:")]
        emit({"t": "start", "id": c.id, "compilatore": comp["nome"], "cmd": " ".join(vis), "studio": spec["studio"], "sandbox": ril["sandbox"], "job": IS_WIN})
        env = _ambiente(tmp, comp["env"])

        # --- compilazione (con tempo massimo: un compilatore bloccato non blocca il laboratorio)
        t0 = time.monotonic()
        cjob = winjob.Job() if IS_WIN else None      # solo per chiudere insieme compilatore e collegatore, se serve
        c.job = cjob
        msvc = _RigheMsvc() if comp["tipo"] == "msvc" else (lambda t, fine=False: t)
        with c.lock:
            c.proc = p = _popen(_avvolto(cmd, tmp, cpu=60), job=cjob, cwd=tmp, env=env, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=not IS_WIN)
        q = queue.Queue(CODA_PEZZI)
        threading.Thread(target=_leggi, args=(p.stdout, "cc", q, None, c.basta), daemon=True).start()
        dec, aperti, ultimo_battito = codecs.getincrementaldecoder("utf-8")("replace"), 1, time.monotonic()
        cc_byte = 0
        while aperti or p.poll() is None:
            try:
                k, b = q.get(timeout=0.25)
                if b is None:
                    aperti -= 1
                    resto = msvc("", True)
                    if resto:
                        emit({"t": "cc", "s": resto})
                elif cc_byte <= MAX_CC:
                    cc_byte += len(b)
                    testo = msvc(dec.decode(b).replace(tmp + os.sep, ""))
                    if testo:
                        emit({"t": "cc", "s": testo})
                    if cc_byte > MAX_CC:
                        emit({"t": "cc", "s": "\n(… i messaggi del compilatore continuano: mostrato solo il primo MB)\n"})
            except queue.Empty:
                pass
            if time.monotonic() - ultimo_battito > 1:
                emit({"t": "beat"})
                ultimo_battito = time.monotonic()
            if c.fermato or time.monotonic() - t0 > COMPILA_S:
                _uccidi(p)
                p.wait()
                emit({"t": "exit", "motivo": "fermato" if c.fermato else "compilazione-lenta"})
                return
        rc = p.wait()
        if cjob:
            cjob.chiudi()      # chiude anche quello che il compilatore si è lasciato dietro (es. mspdbsrv di Visual Studio)
            c.job = None
        emit({"t": "ccfatto", "ok": rc == 0, "ms": round((time.monotonic() - t0) * 1000)})
        if rc != 0 or not os.path.isfile(exe):
            emit({"t": "exit", "motivo": "compilazione", "code": rc})
            return

        # --- esecuzione
        nproc = (_processi_utente() + 64) if not IS_WIN else 0
        mem_as = lim["mem_mb"] * 1024 * 1024 if IS_LINUX and not spec["studio"] else 0
        # Windows: tetto alla memoria impegnata (con un po' di margine, così la pagina può dire «troppa memoria» prima che
        # malloc fallisca; in modalità studio, con i controlli della memoria, nessun tetto duro), un solo processo, CPU
        rjob = winjob.Job(memoria_mb=0 if spec["studio"] else lim["mem_mb"] + 16, processi=1, cpu_s=lim["cpu_s"] + 2,
                          interfaccia=True) if IS_WIN else None
        c.job = rjob
        with c.lock:
            c.proc = p = _popen(_avvolto([exe], tmp, cpu=lim["cpu_s"], nproc=nproc, mem=mem_as, prog=exe), job=rjob, cwd=tmp,
                                env=env,
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                start_new_session=not IS_WIN)
        emit({"t": "run"})
        q, letti = queue.Queue(CODA_PEZZI), [0]
        for s_, k in ((p.stdout, "out"), (p.stderr, "err")):
            threading.Thread(target=_leggi, args=(s_, k, q, letti, c.basta), daemon=True).start()
        decs = {k: Decodifica() for k in ("out", "err")}
        t0 = attivo = ultimo_battito = time.monotonic()
        cpu, rss, byte, aperti, fermo, motivo, finito, ru = 0.0, 0, 0, 2, False, None, None, None
        # L12: CPU e memoria contano per tutti i processi della corsa (i figli hanno ognuno il suo limite di CPU dal
        # sistema, ma insieme non devono superarlo). L'elenco dei processi e la cartella si ricontrollano ogni secondo
        altri, cpu_altri, rss_altri, ultimo_giro = [], {}, 0, 0.0
        attesa_s, out_max, mem_max = lim["input_min"] * 60, lim["out_mb"] * 1024 * 1024, lim["mem_mb"] * 1024 * 1024
        if IS_WIN and spec["studio"]:
            mem_max = 0       # AddressSanitizer impegna molta memoria per i suoi controlli: la si misura solo senza
        while True:
            try:
                k, b = q.get(timeout=0.25)
                if b is None:
                    aperti -= 1
                    resto = decs[k].fine()
                    if resto:
                        emit({"t": k, "s": resto})
                else:
                    byte += len(b)
                    attivo = time.monotonic()
                    emit({"t": k, "s": decs[k](b)})
                    if fermo:
                        fermo = False
                        emit({"t": "busy"})
            except queue.Empty:
                pass
            now = time.monotonic()
            if finito is None:
                if IS_WIN:
                    if p.poll() is not None:
                        finito = p.returncode
                else:
                    pid, st, r = os.wait4(p.pid, os.WNOHANG)
                    if pid:
                        finito, ru = os.waitstatus_to_exitcode(st), r
                        p.returncode = finito
            if finito is None:
                if now - ultimo_giro > 1:
                    ultimo_giro = now
                    if not IS_WIN:
                        altri = [x for x in set(_discendenti(p.pid) + _della_corsa(c.tmp)) if x != p.pid]
                        rss_altri = 0
                        for x in altri:
                            mx = misura(x)
                            if mx:
                                cpu_altri[x] = max(cpu_altri.get(x, 0.0), mx[0])
                                rss_altri += mx[1]
                    if _cartella_troppo_piena(c.tmp):
                        motivo = "disco"
                m = misura(p.pid, rjob)
                if m:
                    tot = m[0] + sum(cpu_altri.values())
                    if tot > cpu + 0.005:
                        attivo = now
                        if fermo:
                            fermo = False
                            emit({"t": "busy"})
                    cpu, rss = max(cpu, tot), m[1] + rss_altri
                # fermo da un po' (niente CPU, niente output): aspetta un input (o dorme)
                if not fermo and now - attivo > 0.45:
                    fermo = True
                    emit({"t": "idle"})
                if motivo:
                    pass   # già deciso (la cartella è piena)
                elif max(byte, letti[0]) > out_max:
                    motivo = "output"
                elif fermo and now - attivo > attesa_s:
                    motivo = "attesa"
                elif cpu > lim["cpu_s"] + 1.5:
                    motivo = "cpu"
                elif mem_max and rss > mem_max:
                    motivo = "memoria"
                elif now - t0 > TOTALE_S:
                    motivo = "tempo"
                elif c.fermato:
                    motivo = "fermato"
                elif now - c.ping > PING_S:
                    motivo = "pagina"
                if motivo:
                    _uccidi(p, c.tmp)
                    p.wait()
                    finito = p.returncode
            if now - ultimo_battito > 1:
                emit({"t": "beat"})
                ultimo_battito = now
            # finito: si raccoglie l'output rimasto (al massimo mezzo secondo, se un figlio tiene aperti i canali)
            if finito is not None and (aperti == 0 or now - attivo > 0.5):
                break
        if ru is not None:
            cpu = max(cpu, ru.ru_utime + ru.ru_stime + sum(cpu_altri.values()))
        win = None
        if rjob:
            m = rjob.misure()
            if m:
                cpu = max(cpu, m[0])
                # finito con un errore dopo aver toccato il tetto di memoria: malloc non ne ha più data
                if not motivo and finito and mem_max and m[1] > mem_max:
                    motivo = "memoria"
            win = winjob.spiega_uscita(finito)
        _uccidi(p, c.tmp)   # i processi figli rimasti in giro
        sig = -finito if finito is not None and finito < 0 else 0
        if not motivo and sig in (getattr(signal, "SIGXCPU", 24),):
            motivo = "cpu"
        emit({"t": "exit", "code": finito, "signal": sig, "segnale": signal.Signals(sig).name if sig else None,
              "motivo": motivo, "cpu": round(cpu, 3), "ms": round((time.monotonic() - t0) * 1000), "lim": lim, **(win or {})})
    finally:
        c.basta.set()
        with c.lock:
            p = c.proc
            c.proc = None
        if p is not None and p.poll() is None:
            _uccidi(p, c.tmp)
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                pass
        if c.job is not None:
            c.job.chiudi()      # Windows: chiude tutto quello che è ancora nel Job
            c.job = None
        _corse.pop(c.id, None)
        if tmp:
            _togli_cartella(tmp)
        _una.release()


def chiudi_tutto():
    """Il server si ferma: chiude i programmi che stanno girando e toglie le loro cartelle temporanee."""
    for c in list(_corse.values()):
        c.fermato = True
        _uccidi(c.proc, c.tmp)
        if c.job is not None:
            c.job.chiudi()
        if c.tmp:
            shutil.rmtree(c.tmp, ignore_errors=True)


def pulisci_orfani():
    """All'avvio: i programmi rimasti da un avvio precedente (server chiuso di colpo mentre giravano) e le loro cartelle.
    Si riconoscono dalla cartella temporanea nella riga di comando, con la porta di questo server."""
    base = os.path.join(os.path.realpath(tempfile.gettempdir()), PREFISSO)
    if not IS_WIN:
        # B7: solo i processi che eseguono un file di una cartella del laboratorio di questa porta (il percorso lo dà
        # il sistema) e partiti prima di questo server. Prima bastava avere quel testo nella riga di comando
        vita_server = time.time() - AVVIO
        for riga in _processi("pid=,etime="):
            parti = riga.split()
            if len(parti) != 2 or not parti[0].isdigit() or int(parti[0]) == os.getpid():
                continue
            try:
                prima = _secondi_di_vita(parti[1]) >= vita_server
            except ValueError:
                continue
            if prima and _exe(parti[0]).startswith(base):
                try:
                    os.kill(int(parti[0]), signal.SIGKILL)
                except OSError:
                    pass
    for d in glob.glob(base + "*"):
        shutil.rmtree(d, ignore_errors=True)


def ferma(rid):
    c = _corse.get(rid)
    if not c:
        return False
    c.fermato = True
    return True
