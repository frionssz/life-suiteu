"""Calcoli del frontend (circuiti, chimica, util.js, blocchi del tutor) provati dentro Chrome senza interfaccia.

I file tests/js/*.test.js vengono serviti alla pagina /__prove/ della copia di prova (intercettati da Chrome, non
passano dal server): così importano i moduli veri dell'app da /js/… come fa la pagina. Niente Node."""
import glob, json, os, re, unittest

import aiuti

QUI_JS = os.path.join(aiuti.QUI, "js")
FILE_JS = sorted(os.path.basename(p) for p in glob.glob(os.path.join(QUI_JS, "*.test.js")))


def runner_html():
    """La pagina delle prove: KaTeX e la stessa mappa degli import di index.html."""
    with open(os.path.join(aiuti.RADICE, "static", "index.html"), encoding="utf-8") as f:
        indice = f.read()
    mappa = re.search(r'<script type="importmap">[\s\S]*?</script>', indice)
    return f"""<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prove</title>
<link rel="stylesheet" href="/vendor/katex/katex.min.css"><link rel="stylesheet" href="/css/app.css">
<script src="/vendor/katex/katex.min.js"></script>
{mappa.group(0) if mappa else ''}</head><body><div id="toasts"></div><div id="view"></div>
<script type="module">
import {{ esegui }} from './prova.js';
const files = new URLSearchParams(location.search).get('file').split(',');
window.__prove = await esegui(files);
</script></body></html>"""


class CalcoliDelFrontend(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import cdp
        cls.s = aiuti.Server(nome="frontend")
        cls.c = cdp.Chrome()
        cls.c.servi("*/__prove/*", lambda nome: runner_html() if nome == "runner.html" else
                    (open(os.path.join(QUI_JS, nome), "rb").read() if os.path.isfile(os.path.join(QUI_JS, nome)) else None))

    @classmethod
    def tearDownClass(cls):
        cls.c.chiudi()
        cls.s.ferma()

    def test_prove_js(self):
        url = f"http://127.0.0.1:{aiuti.PORTA}/__prove/runner.html?file={','.join(FILE_JS)}"
        self.c.vai(url, pronto="Array.isArray(window.__prove)", timeout=120)
        risultati = self.c.valuta("window.__prove")
        self.assertTrue(risultati, "nessuna prova eseguita")
        for r in risultati:
            with self.subTest(f"{r['file']} · {r['nome']}"):
                self.assertTrue(r["ok"], r.get("errore"))
        # errori nella pagina fuori dalle prove (moduli che non si caricano…)
        self.c.pompa(0.3)
        altri = [e for e in self.c.errori if "favicon" not in e]
        self.assertEqual(altri, [], "errori nella console")


class CodiceSicuro(unittest.TestCase):
    """Controlli sul codice sorgente del frontend (non sulle librerie in vendor/)."""

    def test_niente_eval(self):
        trovati = []
        for p in glob.glob(os.path.join(aiuti.RADICE, "static", "js", "**", "*.js"), recursive=True):
            with open(p, encoding="utf-8") as f:
                for n, riga in enumerate(f, 1):
                    if re.search(r"\beval\s*\(|new\s+Function\s*\(|setTimeout\s*\(\s*['\"`]", riga):
                        trovati.append(f"{os.path.relpath(p, aiuti.RADICE)}:{n}")
        self.assertEqual(trovati, [])


if __name__ == "__main__":
    unittest.main()
