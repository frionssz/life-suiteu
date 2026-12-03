"""pdf.py: la pagina della dispensa, i lavori di stampa usa e getta, la stampa vera con Chrome (copia di prova)."""
import socket, time, unittest

import aiuti
import pdf

CHROME = pdf.chrome_bin()


class Pagina(unittest.TestCase):
    def test_niente_script_e_testi_sicuri(self):
        p = pdf.page({"name": "Analisi <b>2</b>", "color": "red; } body{display:none"}, 'Titolo "x" </style>',
                     '<p>ok</p><script>alert(1)</script><iframe src="x"></iframe><IMG src=x><form action=y>z</form>')
        self.assertNotIn("<script", p.lower())
        self.assertNotIn("<iframe", p.lower())
        self.assertNotIn("<form", p.lower())
        self.assertIn("<p>ok</p>", p)
        self.assertIn("Analisi &lt;b&gt;2&lt;/b&gt;", p)
        self.assertIn("--accent:#e0705a", p)                  # colore non valido → quello di base
        self.assertNotIn('"x" </style>', p.split("<body>")[0].split("</title>")[1])

    def test_lavoro_una_volta_sola(self):
        with pdf.JOBS_LOCK:
            pdf.JOBS["t1"] = ("<p>uno</p>", time.time() + 60)
            pdf.JOBS["vecchio"] = ("<p>scaduto</p>", time.time() - 1)
        self.assertEqual(pdf.take_job("t1"), "<p>uno</p>")
        self.assertIsNone(pdf.take_job("t1"))
        self.assertIsNone(pdf.take_job("vecchio"))
        self.assertIsNone(pdf.take_job("inventato"))

    def test_csp_della_stampa(self):
        for parte in ("default-src 'none'", "form-action 'none'", "base-uri 'none'"):
            self.assertIn(parte, pdf.PRINT_CSP)
        self.assertNotIn("script-src", pdf.PRINT_CSP)


@unittest.skipUnless(CHROME, "Chrome non installato")
class Stampa(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="pdf")
        cls.c = cls.s.post("/api/courses", {"name": "Analisi 2", "color": "#2a7de1"}).json

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def test_dispensa_salvata_una_volta(self):
        corpo = {"course_id": self.c["id"], "title": "Integrali   doppi", "key": "chiave-1",
                 "html": "<h2>Fubini</h2><p>Testo con formula</p>" * 20}
        r = self.s.post("/api/ai/pdf", corpo, timeout=150)
        self.assertEqual(r.stato, 201, r)
        m = r.json
        self.assertEqual((m["title"], m["origin"], m["mime"]), ("Integrali doppi", "tutor", "application/pdf"))
        f = self.s.get(f"/api/files/{m['id']}")
        self.assertTrue(f.corpo.startswith(b"%PDF"))
        self.assertGreater(len(f.corpo), 2000)
        r2 = self.s.post("/api/ai/pdf", corpo, timeout=150)
        self.assertEqual(r2.json["id"], m["id"])            # stessa dispensa: nessun doppione

    def test_richieste_sbagliate(self):
        self.assertEqual(self.s.post("/api/ai/pdf", {"course_id": "x", "html": "<p>x</p>"}).stato, 400)
        self.assertEqual(self.s.post("/api/ai/pdf", {"course_id": self.c["id"], "html": "   "}).stato, 400)

    def test_tempo_massimo(self):
        with self.assertRaises(pdf.PdfError):
            pdf.render("<p>x</p>", aiuti.PORTA, timeout=0.01)

    def test_pagina_irraggiungibile_non_diventa_un_pdf(self):
        with socket.socket() as sk:
            sk.bind(("127.0.0.1", 0))
            porta_chiusa = sk.getsockname()[1]
        with self.assertRaises(pdf.PdfError):
            pdf.render(pdf.page({"name": "x"}, "T", "<p>x</p>"), porta_chiusa, timeout=60)

    def test_pagina_scaduta_non_diventa_un_pdf(self):
        """[BUG] se la pagina della dispensa non c'è più (lavoro scaduto mentre aspettava in coda), Chrome stampa la
        risposta d'errore del server e quella viene salvata come dispensa."""
        # il lavoro viene registrato in questo processo, ma a rispondere è la copia di prova: per lei il token non esiste
        with self.assertRaises(pdf.PdfError):
            pdf.render(pdf.page({"name": "x"}, "T", "<p>x</p>"), aiuti.PORTA, timeout=60)


if __name__ == "__main__":
    unittest.main()
