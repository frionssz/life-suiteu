"""Le differenze tra macOS, Windows e Linux in un posto solo.

Il resto del programma chiede qui il sistema operativo, il nome da mostrare («Mac», «PC», «computer») e le poche cose
che cambiano da sistema a sistema (finestre dei sottoprocessi, console, memoria). Su macOS non cambia niente.
"""
import os, subprocess, sys

IS_WIN, IS_MAC = os.name == "nt", sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")
CREATE_NO_WINDOW = 0x08000000


def nome_dispositivo():
    """Come chiamare questo computer nei testi: «Mac», «PC» (Windows) o «computer»."""
    return "Mac" if IS_MAC else "PC" if IS_WIN else "computer"


def nome_sistema():
    return "macOS" if IS_MAC else "Windows" if IS_WIN else "Linux"


def avvia(log=None):
    """Da chiamare una volta all'avvio del server. Windows: console in UTF-8; se manca la console (pythonw, avvio
    automatico) l'output va nel file `log`; ogni sottoprocesso parte senza la finestra nera."""
    for nome in ("stdout", "stderr"):
        s = getattr(sys, nome, None)
        if s is None and log:
            try:
                f = open(log, "a", encoding="utf-8", errors="replace", buffering=1)
                setattr(sys, nome, f)
                s = f
            except OSError:
                pass
        try:
            if s is not None:
                s.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError, OSError):
            pass
    if IS_WIN:
        _senza_finestre()


def _senza_finestre():
    originale = subprocess.Popen.__init__
    if getattr(originale, "_ls_senza_finestre", False):
        return

    def init(self, *a, **kw):
        kw["creationflags"] = kw.get("creationflags", 0) | CREATE_NO_WINDOW
        originale(self, *a, **kw)
    init._ls_senza_finestre = True
    subprocess.Popen.__init__ = init


def alza_limite_file(voluto=4096):
    """Alza il numero di file che il programma può tenere aperti. Con launchd il limite di base è 256 (con il normale
    Terminale è 1 milione): bastano 80 connessioni del browser e il server non apre più né un file né il database.
    Ritorna il limite in vigore (None se non si sa: su Windows il sistema non lo limita così)."""
    try:
        import resource
    except ImportError:
        return None
    try:
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        forzato = os.environ.get("LS_LIMITE_FILE")       # solo per le prove: un limite basso, per vedere il server fermarsi
        if forzato and forzato.isdigit():
            resource.setrlimit(resource.RLIMIT_NOFILE, (int(forzato), hard))
            return int(forzato)
        if hard != resource.RLIM_INFINITY:
            voluto = min(voluto, hard)
        if soft != resource.RLIM_INFINITY and soft < voluto:
            resource.setrlimit(resource.RLIMIT_NOFILE, (voluto, hard))
            soft = voluto
        return None if soft == resource.RLIM_INFINITY else soft
    except (ValueError, OSError):
        return None


def file_aperti():
    """Quanti file (e socket) ha aperti questo programma adesso, o None se non si può sapere (Windows)."""
    for cartella in ("/dev/fd", "/proc/self/fd"):
        try:
            return len(os.listdir(cartella)) - 1      # -1: il descrittore aperto da listdir stesso
        except OSError:
            continue
    return None


def limite_file():
    """Il limite di file aperti in vigore adesso (None = nessuno o sconosciuto)."""
    try:
        import resource
        soft = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
        return None if soft == resource.RLIM_INFINITY else soft
    except (ImportError, ValueError, OSError):
        return None


def ram_gb():
    """La memoria del computer in GB, o None se non si sa (macOS e Linux la leggono in modelli_locali)."""
    if IS_WIN:
        import ctypes

        class MemoriaStato(ctypes.Structure):
            _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
        try:
            m = MemoriaStato()
            m.dwLength = ctypes.sizeof(m)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):
                return m.ullTotalPhys / 2**30
        except (OSError, AttributeError):
            pass
    return None


def variabile(nome):
    """Una variabile d'ambiente, o "" (così si possono comporre i percorsi senza controllare ogni volta)."""
    return os.environ.get(nome) or ""


def cartelle_programmi():
    """Windows: le cartelle dove si installano i programmi (Program Files, Program Files (x86), AppData\\Local\\Programs),
    senza doppioni né cartelle vuote."""
    out = []
    for v in ("ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"):
        p = variabile(v)
        if p and p not in out:
            out.append(p)
    loc = variabile("LocalAppData")
    if loc:
        out.append(os.path.join(loc, "Programs"))
        out.append(loc)
    return out


def python_console():
    """Il Python di questo ambiente con la console (su Windows pythonw.exe non ha l'output: per i sottoprocessi serve
    python.exe, che accanto a pythonw.exe c'è sempre)."""
    esegui = sys.executable
    if IS_WIN and os.path.basename(esegui).lower() == "pythonw.exe":
        console = os.path.join(os.path.dirname(esegui), "python.exe")
        if os.path.isfile(console):
            return console
    return esegui
