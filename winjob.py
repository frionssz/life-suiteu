"""Windows: i Job Object, per limitare e chiudere i programmi C e C++ del Laboratorio codice (solo ctypes, nessuna libreria).

Un Job Object è un contenitore di processi che il sistema sorveglia. Qui serve a quattro cose:
  - memoria: un tetto vero alla memoria impegnata da tutto il contenitore (il programma che chiede troppa non la ottiene);
  - processi: un solo processo attivo, quindi il programma non può avviarne altri (system(), CreateProcess…), e non può
    uscire dal contenitore (niente BREAKAWAY);
  - chiusura: quando il server si ferma (anche di colpo) il sistema chiude tutto quello che sta dentro; TerminateJobObject
    chiude il programma e i suoi figli in un colpo solo;
  - interfaccia: niente appunti, niente impostazioni di sistema, niente finestre di altri programmi.
Il tempo di CPU di tutto il contenitore si legge dal sistema. NON c'è isolamento dei file né della rete: vedi SECURITY.md.

Le strutture sono definite su ogni sistema (così le prove sulle loro dimensioni girano anche su Mac); le chiamate a Windows
partono solo da Windows."""
import ctypes, os, sys

IS_WIN = os.name == "nt"

# JOBOBJECTINFOCLASS
BASIC_ACCOUNTING, BASIC_LIMIT, BASIC_UI, EXTENDED_LIMIT = 1, 2, 4, 9
# LimitFlags
LIMIT_ACTIVE_PROCESS, LIMIT_JOB_TIME, LIMIT_JOB_MEMORY = 0x8, 0x4, 0x200
LIMIT_DIE_ON_UNHANDLED_EXCEPTION, LIMIT_KILL_ON_JOB_CLOSE = 0x400, 0x2000
# JOB_OBJECT_UILIMIT_*: handle di altri, appunti (lettura e scrittura), parametri di sistema, schermo, atomi globali, desktop, spegnimento
UILIMIT_TUTTO = 0x1 | 0x2 | 0x4 | 0x8 | 0x10 | 0x20 | 0x40 | 0x80
CREATE_SUSPENDED = 0x4


class BasicLimit(ctypes.Structure):
    _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64), ("PerJobUserTimeLimit", ctypes.c_int64),
                ("LimitFlags", ctypes.c_uint32), ("MinimumWorkingSetSize", ctypes.c_size_t),
                ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", ctypes.c_uint32),
                ("Affinity", ctypes.c_size_t), ("PriorityClass", ctypes.c_uint32), ("SchedulingClass", ctypes.c_uint32)]


class IoCounters(ctypes.Structure):
    _fields_ = [(n, ctypes.c_uint64) for n in ("ReadOperationCount", "WriteOperationCount", "OtherOperationCount",
                                                "ReadTransferCount", "WriteTransferCount", "OtherTransferCount")]


class ExtendedLimit(ctypes.Structure):
    _fields_ = [("BasicLimitInformation", BasicLimit), ("IoInfo", IoCounters), ("ProcessMemoryLimit", ctypes.c_size_t),
                ("JobMemoryLimit", ctypes.c_size_t), ("PeakProcessMemoryUsed", ctypes.c_size_t),
                ("PeakJobMemoryUsed", ctypes.c_size_t)]


class UiRestrictions(ctypes.Structure):
    _fields_ = [("UIRestrictionsClass", ctypes.c_uint32)]


class Accounting(ctypes.Structure):
    _fields_ = [("TotalUserTime", ctypes.c_int64), ("TotalKernelTime", ctypes.c_int64),
                ("ThisPeriodTotalUserTime", ctypes.c_int64), ("ThisPeriodTotalKernelTime", ctypes.c_int64),
                ("TotalPageFaultCount", ctypes.c_uint32), ("TotalProcesses", ctypes.c_uint32),
                ("ActiveProcesses", ctypes.c_uint32), ("TotalTerminatedProcesses", ctypes.c_uint32)]


_k32 = _nt = None


def _api():
    """kernel32 e ntdll con i tipi dichiarati (senza, su 64 bit gli handle verrebbero troncati a 32 bit)."""
    global _k32, _nt
    if _k32 is None:
        v = ctypes.c_void_p
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.CreateJobObjectW.restype, k.CreateJobObjectW.argtypes = v, [v, ctypes.c_wchar_p]
        k.SetInformationJobObject.restype = ctypes.c_int
        k.SetInformationJobObject.argtypes = [v, ctypes.c_int, v, ctypes.c_uint32]
        k.QueryInformationJobObject.restype = ctypes.c_int
        k.QueryInformationJobObject.argtypes = [v, ctypes.c_int, v, ctypes.c_uint32, v]
        k.AssignProcessToJobObject.restype, k.AssignProcessToJobObject.argtypes = ctypes.c_int, [v, v]
        k.TerminateJobObject.restype, k.TerminateJobObject.argtypes = ctypes.c_int, [v, ctypes.c_uint32]
        k.CloseHandle.restype, k.CloseHandle.argtypes = ctypes.c_int, [v]
        nt = ctypes.WinDLL("ntdll")
        nt.NtResumeProcess.restype, nt.NtResumeProcess.argtypes = ctypes.c_long, [v]
        _k32, _nt = k, nt
    return _k32, _nt


def _errore(cosa):
    return OSError(f"{cosa} (errore di Windows {ctypes.get_last_error()})")


class Job:
    """Un Job Object. memoria_mb = tetto alla memoria impegnata da tutto il contenitore (0 = nessuno); processi = quanti
    processi possono essere attivi insieme (0 = quanti si vuole); cpu_s = tetto al tempo di CPU in modo utente (0 = nessuno);
    interfaccia=True toglie appunti, impostazioni di sistema e finestre degli altri programmi. In ogni caso, chiudere il
    Job (o finire il server) chiude i processi che contiene."""

    def __init__(self, memoria_mb=0, processi=0, cpu_s=0, interfaccia=False):
        k, _ = _api()
        self.h = k.CreateJobObjectW(None, None)
        if not self.h:
            raise _errore("CreateJobObject")
        try:
            info = ExtendedLimit()
            b = info.BasicLimitInformation
            b.LimitFlags = LIMIT_KILL_ON_JOB_CLOSE | LIMIT_DIE_ON_UNHANDLED_EXCEPTION   # niente finestra «ha smesso di funzionare»
            if processi:
                b.LimitFlags |= LIMIT_ACTIVE_PROCESS
                b.ActiveProcessLimit = int(processi)
            if cpu_s:
                b.LimitFlags |= LIMIT_JOB_TIME
                b.PerJobUserTimeLimit = int(cpu_s * 10_000_000)            # unità da 100 nanosecondi
            if memoria_mb:
                b.LimitFlags |= LIMIT_JOB_MEMORY
                info.JobMemoryLimit = int(memoria_mb) * 1024 * 1024
            if not k.SetInformationJobObject(self.h, EXTENDED_LIMIT, ctypes.byref(info), ctypes.sizeof(info)):
                raise _errore("SetInformationJobObject (limiti)")
            if interfaccia:
                ui = UiRestrictions(UILIMIT_TUTTO)
                if not k.SetInformationJobObject(self.h, BASIC_UI, ctypes.byref(ui), ctypes.sizeof(ui)):
                    raise _errore("SetInformationJobObject (interfaccia)")
        except BaseException:
            self.chiudi()
            raise

    # il processo parte sospeso (CREATE_SUSPENDED), entra nel Job e solo allora riparte: non fa in tempo a creare figli fuori
    def assegna(self, p):
        k, _ = _api()
        if not k.AssignProcessToJobObject(self.h, int(p._handle)):
            raise _errore("AssignProcessToJobObject")

    def riprendi(self, p):
        _, nt = _api()
        if nt.NtResumeProcess(int(p._handle)) != 0:
            raise OSError("Non riesco a far ripartire il programma")

    def misure(self):
        """(secondi di CPU di tutto il Job, byte di memoria impegnata al massimo, processi attivi) o None."""
        if not self.h:
            return None
        k, _ = _api()
        a, e = Accounting(), ExtendedLimit()
        if not k.QueryInformationJobObject(self.h, BASIC_ACCOUNTING, ctypes.byref(a), ctypes.sizeof(a), None):
            return None
        if not k.QueryInformationJobObject(self.h, EXTENDED_LIMIT, ctypes.byref(e), ctypes.sizeof(e), None):
            return None
        return (a.TotalUserTime + a.TotalKernelTime) / 1e7, int(e.PeakJobMemoryUsed), int(a.ActiveProcesses)

    def uccidi(self):
        """Chiude il programma e tutti i processi del Job."""
        if self.h:
            _api()[0].TerminateJobObject(self.h, 1)

    def chiudi(self):
        if self.h:
            _api()[0].CloseHandle(self.h)
            self.h = None

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.chiudi()


# ---------------------------------------------------------------- perché è finito un programma (codici di Windows)
# (nome del segnale che la pagina già conosce, spiegazione)
ERRORI_WINDOWS = {
    0xC0000005: ("SIGSEGV", "accesso a una zona di memoria non valida (violazione di accesso)"),
    0xC00000FD: ("SIGSEGV", "overflow dello stack: forse una ricorsione che non finisce"),
    0xC0000094: ("SIGFPE", "divisione intera per zero"),
    0xC0000095: ("SIGFPE", "overflow in un calcolo tra interi"),
    0xC000008E: ("SIGFPE", "divisione per zero in virgola mobile"),
    0xC0000090: ("SIGFPE", "operazione non valida in virgola mobile"),
    0xC0000091: ("SIGFPE", "overflow in virgola mobile"),
    0xC000001D: ("SIGILL", "istruzione non valida"),
    0xC0000374: ("SIGABRT", "la memoria dinamica (heap) è stata danneggiata: forse una scrittura fuori da un array o un free() ripetuto"),
    0xC0000409: ("SIGABRT", "il programma si è interrotto da solo: controllo di sicurezza fallito, abort() o terminate()"),
    0xC0000135: (None, "manca una DLL del compilatore: il programma non è partito"),
    0xC000007B: (None, "il programma non si può avviare (file di 32 e 64 bit mescolati)"),
}


def spiega_uscita(codice):
    """{"segnale", "codice_win", "nota"} per un codice d'uscita di Windows che indica un errore (0xC…), altrimenti None."""
    if not isinstance(codice, int) or codice < 0:
        return None
    c = codice & 0xFFFFFFFF
    if c >> 28 != 0xC:
        return None
    nome, nota = ERRORI_WINDOWS.get(c, (None, "errore di Windows " + f"0x{c:08X}"))
    return {"segnale": nome, "codice_win": f"0x{c:08X}", "nota": nota}
