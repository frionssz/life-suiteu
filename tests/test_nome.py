"""Il nome dell'app: quello che si vede è «Life SuiteU»; i nomi tecnici (file, cartelle, formato dei backup, etichetta
dell'avvio automatico, intestazioni) restano com'erano, così i dati e i backup di prima continuano a funzionare.
Prova di sola lettura sui file della cartella: non avvia niente."""
import os, re, unittest

import aiuti

VECCHIO = re.compile(r"\bLife" + " " + r"Suite\b(?!U)")       # scritto a pezzi: questa riga non deve far scattare la prova
DOPPIO = "Suite" + "UU"
SALTA_CARTELLE = {"data", ".venv", ".git", "backup-stile", "__pycache__", "node_modules"}
ESTENSIONI = (".py", ".js", ".html", ".css", ".json", ".md", ".command", ".txt")


def file_visibili():
    for cartella, sotto, nomi in os.walk(aiuti.RADICE):
        sotto[:] = [d for d in sotto if d not in SALTA_CARTELLE]
        rel = os.path.relpath(cartella, aiuti.RADICE)
        for n in nomi:
            if not n.endswith(ESTENSIONI) and not n.endswith(".command"):
                continue
            if n.startswith("RAPPORTO"):                       # i rapporti storici restano com'erano
                continue
            if rel.startswith(os.path.join("static", "vendor")) and n != "LEGGIMI.md":    # librerie di altri
                continue
            yield os.path.join(cartella, n)


def leggi(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


class NomeDellApp(unittest.TestCase):
    def test_nessun_testo_con_il_nome_vecchio(self):
        """Nessun file dell'app (pagina, server, guide, script, documenti) dice il nome vecchio (senza la U finale), e nessuno ha la U doppia."""
        vecchi, doppi = [], []
        for p in file_visibili():
            for i, riga in enumerate(leggi(p).splitlines(), 1):
                if VECCHIO.search(riga):
                    vecchi.append(f"{os.path.relpath(p, aiuti.RADICE)}:{i}")
                if DOPPIO in riga:
                    doppi.append(f"{os.path.relpath(p, aiuti.RADICE)}:{i}")
        self.assertEqual(vecchi, [], "nome vecchio ancora presente")
        self.assertEqual(doppi, [], "nome con la U doppia")

    def test_pagina_e_manifest(self):
        """Titolo, nome per la schermata Home e marchio della barra laterale dicono «Life SuiteU»; il manifest ha lo stesso nome."""
        import json
        html = leggi(os.path.join(aiuti.RADICE, "static", "index.html"))
        self.assertIn("<title>Life SuiteU</title>", html)
        self.assertIn('name="apple-mobile-web-app-title" content="Life SuiteU"', html)
        self.assertIn('<b id="pg-title">Life SuiteU</b>', html)
        m = json.loads(leggi(os.path.join(aiuti.RADICE, "static", "manifest.json")))
        self.assertEqual((m["name"], m["short_name"]), ("Life SuiteU", "Life SuiteU"))

    def test_i_nomi_tecnici_non_cambiano(self):
        """Quello che deve restare identico: formato dei backup, etichetta launchd, intestazioni, formato della fisica, file scaricati."""
        r = aiuti.RADICE
        self.assertIn('"app": "life-suite"', leggi(os.path.join(r, "db.py")))
        self.assertIn("life-suite.json", leggi(os.path.join(r, "db.py")))
        self.assertIn("data.app !== 'life-suite'", leggi(os.path.join(r, "static", "js", "settings.js")))
        self.assertIn("local.life-suite", leggi(os.path.join(r, "avvio-automatico-attiva.command")))
        server = leggi(os.path.join(r, "server.py"))
        self.assertIn("X-LS-", server)
        self.assertIn('"LifeSuite/1.0"', server)
        self.assertIn("life-suite/fisica", leggi(os.path.join(r, "static", "js", "fisica.js")))
        self.assertIn("life-suite-{time.strftime('%Y-%m-%d')}.zip", server)       # il nome del file scaricato
        self.assertIn("life-suite-local/1.0", server)                                # lo User-Agent


if __name__ == "__main__":
    unittest.main()
