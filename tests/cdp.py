"""Chrome senza interfaccia pilotato con il protocollo DevTools (CDP), solo con la libreria standard di Python.

Niente librerie nuove: il WebSocket (RFC 6455, quanto basta per CDP) è scritto qui sotto.
Chrome parte con un profilo nuovo in una cartella temporanea, quindi non tocca il Chrome di tutti i giorni.
"""
import base64, json, os, socket, subprocess, time, urllib.parse, urllib.request

import aiuti
import pdf   # chrome_bin(): lo stesso Chrome che usa la Life SuiteU per i PDF


class ErroreJS(Exception):
    pass


class WebSocket:
    def __init__(self, url):
        u = urllib.parse.urlparse(url)
        self.s = socket.create_connection((u.hostname, u.port), timeout=30)
        chiave = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET {u.path} HTTP/1.1\r\nHost: {u.hostname}:{u.port}\r\nUpgrade: websocket\r\n"
                        f"Connection: Upgrade\r\nSec-WebSocket-Key: {chiave}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        self.buf = bytearray()
        while b"\r\n\r\n" not in self.buf:
            pezzo = self.s.recv(4096)
            if not pezzo:
                raise ConnectionError("Chrome ha chiuso il WebSocket")
            self.buf += pezzo
        testa, _, resto = bytes(self.buf).partition(b"\r\n\r\n")
        if b" 101 " not in testa.split(b"\r\n")[0]:
            raise ConnectionError("WebSocket rifiutato: " + testa[:200].decode(errors="replace"))
        self.buf = bytearray(resto)

    def invia(self, testo, op=0x1):
        dati = testo.encode() if isinstance(testo, str) else testo
        n = len(dati)
        testa = bytearray([0x80 | op])
        if n < 126:
            testa.append(0x80 | n)
        elif n < 65536:
            testa.append(0x80 | 126)
            testa += n.to_bytes(2, "big")
        else:
            testa.append(0x80 | 127)
            testa += n.to_bytes(8, "big")
        maschera = os.urandom(4)
        testa += maschera
        if n:
            m = (maschera * (n // 4 + 1))[:n]
            dati = (int.from_bytes(dati, "big") ^ int.from_bytes(m, "big")).to_bytes(n, "big")
        self.s.sendall(bytes(testa) + dati)

    def _frame(self):
        b = self.buf
        if len(b) < 2:
            return None
        n, pos = b[1] & 0x7F, 2
        if n == 126:
            if len(b) < 4:
                return None
            n, pos = int.from_bytes(b[2:4], "big"), 4
        elif n == 127:
            if len(b) < 10:
                return None
            n, pos = int.from_bytes(b[2:10], "big"), 10
        if b[1] & 0x80:
            pos += 4
        if len(b) < pos + n:
            return None
        fin, op, dati = b[0] & 0x80, b[0] & 0x0F, bytes(b[pos:pos + n])
        del self.buf[:pos + n]
        return fin, op, dati

    def ricevi(self, fine):
        """Il prossimo messaggio di testo, aspettando al massimo fino all'istante «fine» (TimeoutError)."""
        parti = []
        while True:
            f = self._frame()
            if f is None:
                resta = fine - time.time()
                if resta <= 0:
                    raise TimeoutError
                self.s.settimeout(min(resta, 2))
                try:
                    pezzo = self.s.recv(1 << 20)
                except socket.timeout:
                    continue
                if not pezzo:
                    raise ConnectionError("Chrome ha chiuso il WebSocket")
                self.buf += pezzo
                continue
            fin, op, dati = f
            if op == 0x8:
                raise ConnectionError("Chrome ha chiuso il WebSocket")
            if op == 0x9:
                self.invia(dati, op=0xA)
                continue
            if op == 0xA:
                continue
            parti.append(dati)
            if fin:
                return b"".join(parti).decode("utf-8", "replace")

    def chiudi(self):
        try:
            self.s.close()
        except OSError:
            pass


class Chrome:
    """Un Chrome senza interfaccia con una scheda. Raccoglie gli errori della console e delle pagine."""

    def __init__(self, larghezza=1440, altezza=900):
        exe = pdf.chrome_bin()
        if not exe:
            raise RuntimeError("Chrome non trovato")
        self.profilo = aiuti.nuova_cartella("chrome")
        self.proc = subprocess.Popen(
            [exe, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={self.profilo}", "--no-first-run",
             "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--use-mock-keychain",
             "--password-store=basic", "--disable-background-networking", "--mute-audio",
             f"--window-size={larghezza},{altezza}", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        file_porta, fine = os.path.join(self.profilo, "DevToolsActivePort"), time.time() + 30
        while not (os.path.exists(file_porta) and open(file_porta).read().strip()):
            if time.time() > fine or self.proc.poll() is not None:
                self.chiudi()
                raise RuntimeError("Chrome non è partito")
            time.sleep(0.1)
        porta = int(open(file_porta).read().split()[0])
        schede = json.load(urllib.request.urlopen(f"http://127.0.0.1:{porta}/json/list", timeout=10))
        scheda = next(t for t in schede if t.get("type") == "page")
        self.ws = WebSocket(scheda["webSocketDebuggerUrl"])
        self.n, self.errori, self.servi_fn, self.richieste = 0, [], None, []
        for m in ("Page.enable", "Runtime.enable", "Log.enable", "Network.enable"):
            self.chiama(m)

    # ---------------------------------------------------------------- protocollo
    def manda(self, metodo, **params):
        self.n += 1
        self.ws.invia(json.dumps({"id": self.n, "method": metodo, "params": params}))
        return self.n

    def chiama(self, metodo, timeout=60, **params):
        mid, fine = self.manda(metodo, **params), time.time() + timeout
        while True:
            msg = json.loads(self.ws.ricevi(fine))
            if "method" in msg:
                self._evento(msg)
            elif msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{metodo}: {msg['error'].get('message')}")
                return msg.get("result", {})

    def pompa(self, secondi=0.2):
        """Lascia passare gli eventi per un po' (errori della console, richieste intercettate)."""
        fine = time.time() + secondi
        try:
            while True:
                msg = json.loads(self.ws.ricevi(fine))
                if "method" in msg:
                    self._evento(msg)
        except TimeoutError:
            pass

    def _evento(self, msg):
        m, p = msg["method"], msg.get("params", {})
        if m == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            testo = (d.get("exception") or {}).get("description") or d.get("text")
            self.errori.append(f"eccezione: {testo} ({d.get('url', '')}:{d.get('lineNumber', '')})")
        elif m == "Runtime.consoleAPICalled" and p.get("type") in ("error", "assert"):
            args = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
            self.errori.append(f"console.error: {args}")
        elif m == "Log.entryAdded" and p.get("entry", {}).get("level") == "error":
            e = p["entry"]
            self.errori.append(f"log: {e.get('text')} {e.get('url', '')}")
        elif m == "Network.requestWillBeSent":
            r = p.get("request", {})
            self.richieste.append((r.get("method"), r.get("url")))
        elif m == "Fetch.requestPaused" and self.servi_fn:
            self.servi_fn(p)

    # ---------------------------------------------------------------- comodità
    def valuta(self, espressione, timeout=60):
        """Esegue JavaScript nella pagina (anche con await) e restituisce il valore."""
        r = self.chiama("Runtime.evaluate", timeout=timeout, expression=espressione, awaitPromise=True,
                        returnByValue=True, userGesture=True)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            raise ErroreJS((d.get("exception") or {}).get("description") or d.get("text"))
        return r.get("result", {}).get("value")

    def aspetta(self, espressione, timeout=15, intervallo=0.1):
        fine = time.time() + timeout
        while time.time() < fine:
            try:
                v = self.valuta(f"!!({espressione})")   # un elemento della pagina arriverebbe come {} (falso in Python)
                if v:
                    return v
            except ErroreJS:
                pass
            self.pompa(intervallo)
        raise TimeoutError(f"non è mai vero: {espressione}")

    def vai(self, url, pronto="document.readyState === 'complete'", timeout=30):
        self.chiama("Page.navigate", url=url)
        return self.aspetta(pronto, timeout=timeout)

    def schermo(self, larghezza, altezza, telefono=False):
        self.chiama("Emulation.setDeviceMetricsOverride", width=larghezza, height=altezza,
                    deviceScaleFactor=3 if telefono else 1, mobile=telefono)
        self.chiama("Emulation.setTouchEmulationEnabled", enabled=telefono)

    def tema(self, scuro):
        self.chiama("Emulation.setEmulatedMedia",
                    features=[{"name": "prefers-color-scheme", "value": "dark" if scuro else "light"}])

    def servi(self, schema, cartella):
        """Le richieste che corrispondono a «schema» (es. */__prove/*) ricevono i file di «cartella» (o generati)."""
        tipi = {".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json"}

        def gestisci(p):
            nome = urllib.parse.urlparse(p["request"]["url"]).path.rsplit("/", 1)[-1]
            if callable(cartella):
                corpo = cartella(nome)
            else:
                percorso = os.path.join(cartella, nome)
                corpo = open(percorso, "rb").read() if os.path.isfile(percorso) else None
            if corpo is None:
                self.manda("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=404, body="")
                return
            self.manda("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200,
                       responseHeaders=[{"name": "Content-Type", "value": tipi.get(os.path.splitext(nome)[1], "text/plain")},
                                        {"name": "Cache-Control", "value": "no-store"}],
                       body=base64.b64encode(corpo if isinstance(corpo, bytes) else corpo.encode()).decode())
        self.servi_fn = gestisci
        self.chiama("Fetch.enable", patterns=[{"urlPattern": schema}])

    def file_in_input(self, selettore, percorsi):
        doc = self.chiama("DOM.getDocument", depth=-1)
        nodo = self.chiama("DOM.querySelector", nodeId=doc["root"]["nodeId"], selector=selettore)["nodeId"]
        if not nodo:
            raise RuntimeError(f"nessun elemento {selettore}")
        self.chiama("DOM.setFileInputFiles", files=percorsi, nodeId=nodo)

    def screenshot(self, percorso):
        dati = self.chiama("Page.captureScreenshot", format="png")["data"]
        with open(percorso, "wb") as f:
            f.write(base64.b64decode(dati))

    def chiudi(self):
        try:
            self.ws.chiudi()
        except Exception:
            pass
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
