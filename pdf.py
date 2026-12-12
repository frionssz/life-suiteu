"""Dispense in PDF create dal tutor.

Il tutor scrive la dispensa in markdown dentro <dispensa titolo="…">…</dispensa>. Il browser la trasforma in HTML
(formule già impaginate da KaTeX, grafici e disegni già trasformati in immagini: vedi static/js/dispensa.js) e la manda
qui. Il server la mette dentro una pagina con lo stile di static/css/dispensa.css e la fa stampare in PDF da Google
Chrome (o Edge, Brave, Chromium) in modalità invisibile, senza interfaccia.

Chrome apre la pagina da http://127.0.0.1 con un indirizzo usa e getta: niente file locali a portata della pagina,
e la pagina non può leggere nient'altro dell'app (non ha la sessione del PIN). Una Content-Security-Policy (PRINT_CSP)
vieta script, cornici e collegamenti: solo i fogli di stile dell'app, i suoi font e le immagini già incorporate.
"""
import datetime, html, os, re, secrets, shutil, subprocess, tempfile, threading, time

import piattaforma

CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "~/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
]
# Windows: dove stanno i browser basati su Chromium (Edge c'è in ogni Windows 10 e 11)
WIN_BROWSER = [
    ("Chrome", ("Google", "Chrome", "Application", "chrome.exe"), "chrome.exe"),
    ("Edge", ("Microsoft", "Edge", "Application", "msedge.exe"), "msedge.exe"),
    ("Brave", ("BraveSoftware", "Brave-Browser", "Application", "brave.exe"), "brave.exe"),
    ("Chromium", ("Chromium", "Application", "chrome.exe"), "chrome.exe"),
]
MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre",
        "novembre", "dicembre"]

PRINT_CSP = ("default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; "
             "base-uri 'none'; form-action 'none'")
JOBS = {}            # token -> (html, scadenza): pagine da stampare, servite una sola volta a Chrome
SERVED = set()       # i token la cui pagina è stata data a Chrome: solo allora il PDF è la dispensa
JOBS_LOCK = threading.Lock()
RUN_LOCK = threading.Lock()   # una stampa alla volta: Chrome è pesante


class PdfError(Exception):
    pass


def _registro_windows(exe):
    """Windows: il percorso di un programma dal registro («App Paths»), o None."""
    try:
        import winreg
    except ImportError:
        return None
    for radice in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        try:
            with winreg.OpenKey(radice, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" + exe) as k:
                return winreg.QueryValue(k, None) or None
        except OSError:
            continue
    return None


def candidati():
    """I percorsi dove cercare il browser, in ordine: Chrome, Edge, Brave, Chromium."""
    if not piattaforma.IS_WIN:
        return [os.path.expanduser(c) for c in CANDIDATES]
    out = []
    for _, rel, exe in WIN_BROWSER:
        out += [os.path.join(base, *rel) for base in piattaforma.cartelle_programmi()]
        reg = _registro_windows(exe)
        if reg:
            out.append(reg.strip('"'))
    for d in os.environ.get("PATH", "").split(os.pathsep):       # un Chrome portatile o messo nel PATH
        out += [os.path.join(d.strip('"'), n) for n in ("chrome.exe", "msedge.exe") if d]
    visti = []
    for p in out:
        if p.lower() not in [v.lower() for v in visti]:
            visti.append(p)
    return visti


def chrome_bin():
    for p in candidati():
        if os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    return None


def _togli_cartella(percorso):
    """Cancella la cartella temporanea. Su Windows Chrome tiene qualche file ancora un attimo: si riprova."""
    for _ in range(6 if piattaforma.IS_WIN else 1):
        shutil.rmtree(percorso, ignore_errors=True)
        if not os.path.exists(percorso):
            return
        time.sleep(0.5)


def take_job(token):
    """La pagina da stampare, una volta sola."""
    with JOBS_LOCK:
        now = time.time()
        for k in [k for k, (_, exp) in JOBS.items() if exp < now]:
            JOBS.pop(k, None)
        job = JOBS.pop(token, None)
        if job:
            SERVED.add(token)
    return job[0] if job else None


def _css_str(s):
    return '"' + re.sub(r'[\\"\n\r]', " ", s) + '"'


def _hex(c):
    return c if isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c) else "#e0705a"


def page(course, title, fragment):
    """La pagina completa della dispensa: intestazione, corpo e piè di pagina con i numeri."""
    today = datetime.date.today()
    when = f"{today.day} {MESI[today.month - 1]} {today.year}"
    name = course.get("name") or "Corso"
    # il corpo arriva dal browser: niente script, niente cornici o oggetti incorporati
    body = re.sub(r"<\s*(script|iframe|object|embed|link|meta|base|form)\b[\s\S]*?(?:</\s*\1\s*>|/?>)", "", fragment,
                  flags=re.I)
    return f"""<!doctype html>
<html lang="it"><head><meta charset="utf-8"><title>{html.escape(title)}</title>
<link rel="stylesheet" href="/vendor/katex/katex.min.css"><link rel="stylesheet" href="/css/dispensa.css">
<style>:root{{--accent:{_hex(course.get("color"))}}}
@page{{@bottom-left{{content:{_css_str(name + " · " + title)}}}}}</style></head>
<body><header class="cover">
  <div class="kicker"><span>{html.escape(name)}</span><span>Dispensa</span></div>
  <h1>{html.escape(title)}</h1>
  <div class="byline">Scritta dal tutor AI della Life SuiteU · {when}</div>
</header>
<main class="doc">{body}</main></body></html>"""


def render(page_html, port, timeout=120):
    """Stampa la pagina in PDF con Chrome senza interfaccia. Restituisce i byte del PDF."""
    exe = chrome_bin()
    if not exe:
        raise PdfError("Per creare i PDF serve Google Chrome (o Edge, Brave, Chromium) installato su questo computer.")
    token = None
    tmp = tempfile.mkdtemp(prefix="ls-pdf-")
    out = os.path.join(tmp, "dispensa.pdf")
    cmd = [exe, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
           "--disable-extensions", "--disable-sync", "--use-mock-keychain", "--password-store=basic",
           f"--user-data-dir={os.path.join(tmp, 'profilo')}",
           "--no-pdf-header-footer", "--generate-pdf-document-outline", "--virtual-time-budget=15000",
           f"--print-to-pdf={out}", ""]
    try:
        with RUN_LOCK:
            # la pagina si registra solo quando tocca a questa stampa: in coda dietro un'altra non può scadere
            token = secrets.token_urlsafe(24)
            with JOBS_LOCK:
                JOBS[token] = (page_html, time.time() + timeout + 30)
            cmd[-1] = f"http://127.0.0.1:{port}/_print/{token}"
            try:
                r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
                                   stdin=subprocess.DEVNULL)
            except subprocess.TimeoutExpired:
                raise PdfError("Chrome ci sta mettendo troppo a creare il PDF. Riprova.")
        # se la pagina non è mai stata data a Chrome, il PDF contiene la risposta d'errore del server, non la dispensa
        with JOBS_LOCK:
            servita = token in SERVED
        if not servita:
            raise PdfError("La pagina della dispensa non è arrivata a Chrome: il PDF non è stato salvato. Riprova.")
        if not os.path.isfile(out) or os.path.getsize(out) < 500:
            err = (r.stderr or b"").decode(errors="replace").strip().splitlines()[-1:] or [""]
            raise PdfError(f"Chrome non è riuscito a creare il PDF. {err[0][:200]}".strip())
        with open(out, "rb") as f:
            return f.read()
    finally:
        with JOBS_LOCK:
            JOBS.pop(token, None)
            SERVED.discard(token)
        _togli_cartella(tmp)
