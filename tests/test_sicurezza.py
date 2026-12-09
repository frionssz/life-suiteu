"""Sicurezza della copia di prova: PIN e sessioni, accesso dalla rete, richieste da altri siti, percorsi malevoli,
file serviti dall'app, esecuzione di C/C++ solo da localhost.

Le prove «dalla rete» si collegano all'indirizzo di rete del Mac (es. 192.168.1.X): il server vede una richiesta che
non arriva da localhost, come quella del telefono. Senza rete quelle prove vengono saltate.
La copia di prova in quei momenti è raggiungibile anche dagli altri dispositivi di casa: ha solo dati finti e, quando
serve, un PIN casuale di 8 cifre."""
import json, os, random, unittest
from concurrent.futures import ThreadPoolExecutor

import aiuti
from aiuti import PORTA, leggi_sse

IP = aiuti.ip_lan()
EVIL = {"Origin": "https://sito-qualsiasi.example", "Sec-Fetch-Site": "cross-site", "Content-Type": "text/plain;charset=UTF-8"}


def biscotto(r):
    v = r.h("Set-Cookie") or ""
    return v.split(";")[0] if v.startswith("ls_session=") and "Max-Age=0" not in v else None


def nuovo_pin():
    return "".join(random.choice("0123456789") for _ in range(8))


class ConServer(unittest.TestCase):
    host = "127.0.0.1"

    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(host=cls.host, nome=cls.__name__)

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()


@unittest.skipUnless(IP, "nessuna rete: salto le prove dall'indirizzo di rete")
class DallaReteSenzaPin(ConServer):
    host = "0.0.0.0"

    def test_api_bloccate(self):
        for p in ("/api/bootstrap", "/api/export", "/api/events", "/api/backups"):
            r = self.s.get(p, via=IP)
            self.assertEqual((r.stato, r.json.get("code")), (403, "pin_required_for_lan"), p)
        self.assertEqual(self.s.post("/api/events", {"title": "x", "date": "2026-01-01"}, via=IP).stato, 403)

    def test_non_si_imposta_il_pin_dalla_rete(self):
        self.assertEqual(self.s.post("/api/auth/pin", {"new": "12345678"}, via=IP).stato, 403)
        self.assertFalse(self.s.get("/api/auth/status").json["pin_set"])

    def test_la_pagina_si_apre_ma_dice_di_impostare_il_pin(self):
        self.assertEqual(self.s.get("/", via=IP).stato, 200)
        st = self.s.get("/api/auth/status", via=IP).json
        self.assertEqual((st["unlocked"], st["local"]), (False, False))

    def test_stampa_pdf_solo_locale(self):
        self.assertEqual(self.s.get("/_print/qualsiasi", via=IP).stato, 404)


@unittest.skipUnless(IP, "nessuna rete: salto le prove dall'indirizzo di rete")
class DallaReteConPin(ConServer):
    host = "0.0.0.0"

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.pin = nuovo_pin()
        r = cls.s.post("/api/auth/pin", {"new": cls.pin})
        assert r.stato == 200, r
        cls.mac = biscotto(r)

    def entra(self, via=IP):
        r = self.s.post("/api/auth/unlock", {"pin": self.pin}, via=via)
        self.assertEqual(r.stato, 200)
        c = biscotto(r)
        self.assertTrue(c)
        self.assertIn("HttpOnly", r.h("Set-Cookie"))
        self.assertIn("SameSite=Strict", r.h("Set-Cookie"))
        return c

    def test_senza_sessione_bloccata(self):
        self.assertEqual(self.s.get("/api/bootstrap", via=IP).stato, 401)
        self.assertEqual(self.s.get("/api/bootstrap").stato, 401)          # con il PIN serve anche dal Mac
        self.assertEqual(self.s.get("/api/bootstrap", via=IP, cookie="ls_session=inventato").stato, 401)

    def test_pin_sbagliato_e_giusto(self):
        self.assertEqual(self.s.post("/api/auth/unlock", {"pin": "1"}, via=IP).stato, 403)
        c = self.entra()
        self.assertEqual(self.s.get("/api/bootstrap", via=IP, cookie=c).stato, 200)

    def test_blocca_chiude_la_sessione(self):
        c = self.entra()
        self.s.post("/api/auth/lock", via=IP, cookie=c)
        self.assertEqual(self.s.get("/api/bootstrap", via=IP, cookie=c).stato, 401)

    def test_sessione_scade_con_il_blocco_automatico(self):
        c = self.entra()
        token = c.split("=", 1)[1]
        self.s.sql("UPDATE sessions SET last_seen = last_seen - 16*60 WHERE token=?", (token,))
        self.assertEqual(self.s.get("/api/bootstrap", via=IP, cookie=c).stato, 401)

    def test_cambiare_o_togliere_il_pin_chiede_quello_attuale(self):
        c = self.entra()
        self.assertEqual(self.s.post("/api/auth/pin", {"current": "0", "new": ""}, via=IP, cookie=c).stato, 403)
        self.assertEqual(self.s.post("/api/auth/pin", {"current": "0", "new": "11112222"}, via=IP, cookie=c).stato, 403)
        self.assertEqual(self.s.post("/api/auth/pin", {"current": self.pin, "new": "12"}, via=IP, cookie=c).stato, 400)
        self.assertTrue(self.s.get("/api/auth/status").json["pin_set"])

    def test_codice_c_mai_dalla_rete(self):
        c = self.entra()
        corso = self.s.post("/api/courses", {"name": "Programmazione", "features": {"codice": {
            "abilitato": True, "on": True, "cpp": True, "avvertenze": True}}}, via=IP, cookie=c).json
        corpo = {"course_id": corso["id"], "lang": "c", "files": [{"name": "main.c", "text": "int main(){return 0;}"}]}
        r = self.s.post("/api/code/run", corpo, via=IP, cookie=c,
                        intestazioni={"Origin": f"http://{IP}:{aiuti.PORTA}", "X-LS-Code": "1"})
        self.assertEqual(r.stato, 403)
        self.assertFalse(self.s.get("/api/bootstrap", via=IP, cookie=c).json["server"]["local"])


class TentativiDelPin(ConServer):
    def test_cinque_errori_poi_attesa(self):
        pin = nuovo_pin()
        self.s.post("/api/auth/pin", {"new": pin})
        stati = [self.s.post("/api/auth/unlock", {"pin": "0"}).stato for _ in range(6)]
        self.assertEqual(stati, [403] * 5 + [429])
        self.assertEqual(self.s.post("/api/auth/unlock", {"pin": pin}).stato, 429)   # anche quello giusto, per 60 s


class TentativiInParallelo(ConServer):
    def test_il_limite_vale_anche_in_parallelo(self):
        """[BUG] con richieste parallele il limite di 5 tentativi al minuto non vale: il PIN si può indovinare."""
        self.s.post("/api/auth/pin", {"new": nuovo_pin()})

        def prova(_):
            try:
                return self.s.post("/api/auth/unlock", {"pin": "00000000"}).stato
            except OSError:      # la coda del server accetta poche connessioni insieme
                return None
        with ThreadPoolExecutor(10) as ex:
            stati = list(ex.map(prova, range(40)))
        provati = stati.count(403)
        self.assertLessEqual(provati, 5, f"{provati} PIN provati in pochi secondi invece di 5")


class TentativiCambioPin(ConServer):
    def test_cambiare_il_pin_ha_lo_stesso_limite(self):
        """C4: anche «Cambia PIN» prova il PIN attuale: stesso limite di 5 tentativi dello sblocco."""
        c = biscotto(self.s.post("/api/auth/pin", {"new": nuovo_pin()}))
        stati = [self.s.post("/api/auth/pin", {"current": "0", "new": "11112222"}, cookie=c).stato for _ in range(6)]
        self.assertEqual(stati, [403] * 5 + [429])


class LimiteDelPin(unittest.TestCase):
    """C4: i conti dei tentativi (dentro il server, senza rete): limite per tutta la rete e attesa crescente."""

    def setUp(self):
        aiuti.db_nuovo("pin")
        import server
        self.srv = server
        server.FAILS.clear()
        salt = "ab" * 16
        aiuti.db.set_setting("pin_salt", salt)
        aiuti.db.set_setting("pin_hash", server.hash_pin("24681357", salt))

    def tearDown(self):
        self.srv.FAILS.clear()

    def test_cambiare_indirizzo_non_da_altri_tentativi(self):
        srv = self.srv
        for i in range(srv.PIN_MAX_RETE):          # un tentativo da ogni indirizzo (es. IPv6 sempre nuovi)
            self.assertFalse(srv.pin_check(f"192.168.1.{i + 10}", "0"))
        self.assertGreater(srv.pin_wait("192.168.1.200"), 0, "un indirizzo nuovo della rete può ancora provare")
        self.assertEqual(srv.pin_wait("127.0.0.1"), 0, "dal Mac si deve poter entrare lo stesso")

    def test_attesa_crescente(self):
        srv, ip = self.srv, "192.168.1.9"
        for _ in range(srv.PIN_MAX):
            srv.pin_check(ip, "0")
        prima = srv.pin_wait(ip)
        self.assertTrue(50 <= prima <= 61, prima)
        srv.FAILS[ip][1] = 0                         # l'attesa è finita: altri 5 errori
        for _ in range(srv.PIN_MAX):
            srv.pin_check(ip, "0")
        self.assertGreater(srv.pin_wait(ip), 100, "la seconda attesa deve essere più lunga")

    def test_pin_giusto_azzera(self):
        srv, ip = self.srv, "192.168.1.9"
        for _ in range(srv.PIN_MAX - 1):
            srv.pin_check(ip, "0")
        self.assertTrue(srv.pin_check(ip, "24681357"))
        self.assertNotIn(ip, srv.FAILS)


class AltriSiti(ConServer):
    """Senza PIN, dal Mac: un sito qualsiasi aperto nel browser non deve poter usare l'API della Life SuiteU."""

    def test_un_altro_sito_non_scrive(self):
        """[BUG] un sito qualsiasi può creare dati (richiesta «semplice» text/plain, senza preflight)."""
        r = self.s.chiedi("POST", "/api/events", dati=json.dumps({"title": "Creato da un altro sito", "date": "2026-12-01"}).encode(),
                          intestazioni=EVIL)
        titoli = [e["title"] for e in self.s.get("/api/events").json]
        self.assertNotIn("Creato da un altro sito", titoli, f"richiesta accettata ({r.stato})")

    def test_un_altro_sito_non_cancella_tutto(self):
        """[BUG] un sito qualsiasi può importare con «Sostituisci» e svuotare l'app."""
        self.s.post("/api/goals", {"title": "Dato prezioso"})
        corpo = json.dumps({"mode": "replace", "data": {"app": "life-suite"}}).encode()
        self.s.chiedi("POST", "/api/import", dati=corpo, intestazioni=EVIL)
        self.assertIn("Dato prezioso", [g["title"] for g in self.s.get("/api/goals").json])

    def test_dns_rebinding(self):
        """[BUG] con un nome di dominio che punta a 127.0.0.1 un sito legge tutti i dati (Host non controllato)."""
        r = self.s.get("/api/export", host=f"sito-qualsiasi.example:{aiuti.PORTA}")
        self.assertIn(r.stato, (400, 403, 421), "l'esportazione completa è stata data a un altro nome di dominio")

    def test_input_di_python_solo_dalla_pagina(self):
        r = self.s.post("/api/code/stdin/abcdefghijklmnop", {"t": "line", "s": "x"}, intestazioni={"Origin": EVIL["Origin"]})
        self.assertEqual(r.stato, 403)

    def test_un_altro_sito_non_legge(self):
        """C1: anche le letture (GET) da un altro sito sono rifiutate."""
        for p in ("/api/export", "/api/bootstrap", "/api/auth/status"):
            self.assertEqual(self.s.get(p, intestazioni={"Sec-Fetch-Site": "cross-site"}).stato, 403, p)

    def test_un_altra_porta_di_localhost_non_scrive(self):
        """C1 (e S4): una pagina di un altro programma su localhost (stesso sito, altra porta) non scrive."""
        r = self.s.post("/api/goals", {"title": "Da localhost:8000"},
                        intestazioni={"Origin": "http://localhost:8000", "Sec-Fetch-Site": "same-site"})
        self.assertEqual(r.stato, 403)
        self.assertNotIn("Da localhost:8000", [g["title"] for g in self.s.get("/api/goals").json])

    def test_la_pagina_della_life_suite_funziona(self):
        """C1: le richieste della pagina stessa (stessa origine, come le manda il browser) passano."""
        for nome in (f"127.0.0.1:{PORTA}", f"localhost:{PORTA}"):
            h = {"Origin": f"http://{nome}", "Sec-Fetch-Site": "same-origin"}
            self.assertEqual(self.s.post("/api/goals", {"title": "Dalla pagina"}, host=nome, intestazioni=h).stato, 201, nome)
            self.assertEqual(self.s.get("/api/bootstrap", host=nome, intestazioni={"Sec-Fetch-Site": "same-origin"}).stato, 200)
        r = self.s.carica(self.s.post("/api/courses", {"name": "Caricamenti"}).json["id"], "a.txt", b"ok")
        self.assertEqual(r.stato, 201)

    def test_nomi_ammessi(self):
        """C1: localhost, gli indirizzi IP e i nomi .local sì; i nomi di dominio qualsiasi no (DNS rebinding)."""
        for nome in (f"localhost:{PORTA}", f"127.0.0.1:{PORTA}", f"[::1]:{PORTA}", f"mac-di-prova.local:{PORTA}",
                     f"192.168.1.20:{PORTA}", "localhost"):
            self.assertEqual(self.s.get("/api/auth/status", host=nome).stato, 200, nome)
        for nome in (f"sito-qualsiasi.example:{PORTA}", f"127.0.0.1.nip.io:{PORTA}", f"localhost.example:{PORTA}"):
            self.assertEqual(self.s.get("/api/auth/status", host=nome).stato, 403, nome)
            self.assertEqual(self.s.get("/", host=nome).stato, 403, nome)

    def test_corpo_non_json_rifiutato(self):
        """C1: un corpo text/plain (la richiesta «semplice» degli altri siti) non viene letto come JSON."""
        r = self.s.chiedi("POST", "/api/goals", dati=b'{"title": "Testo semplice"}', intestazioni={"Content-Type": "text/plain"})
        self.assertEqual(r.stato, 400)
        self.assertNotIn("Testo semplice", [g["title"] for g in self.s.get("/api/goals").json])


class RotteNuove(ConServer):
    """Controllo 2: le rotte aggiunte dopo il primo controllo (Memoria, palazzi, borsa, Utilizzo, widget) passano dagli
    stessi controlli: da un altro sito non si legge e non si scrive niente."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        s = cls.s
        cls.c = s.post("/api/courses", {"name": "Analisi"}).json
        cls.k1 = s.post("/api/memoria/cards", {"course_id": cls.c["id"], "title": "Uno"}).json
        cls.k2 = s.post("/api/memoria/cards", {"course_id": cls.c["id"], "title": "Due"}).json
        img = s.chiedi("POST", f"/api/memoria/cards/{cls.k1['id']}/image", dati=b"\x89PNG\r\n\x1a\n" + b"\x00" * 64).json
        cls.img = img["card"]["image"]
        cls.p = s.post("/api/memoria/palazzi", {"title": "Casa"}).json
        cls.r = cls.p["rooms"][0]["id"]
        cls.l = s.post(f"/api/memoria/stanze/{cls.r}/postazioni", {}).json

    def rotte(self):
        k1, k2, p, r, l = self.k1["id"], self.k2["id"], self.p["id"], self.r, self.l["id"]
        png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
        letture = ["/api/memoria/oggi", "/api/memoria/stats", "/api/memoria/tags", "/api/memoria/titoli?q=U", "/api/memoria/sessione",
                   "/api/memoria/cards", f"/api/memoria/cards/{k1}", f"/api/memoria/cards/{k1}/grafo", f"/api/memoria/img/{self.img}",
                   "/api/memoria/palazzi", f"/api/memoria/palazzi/{p}", f"/api/memoria/palazzi/{p}/passeggiata", "/api/uso",
                   "/api/borsa/cerca?q=ENI", "/api/borsa/prezzi?s=AAPL", "/api/weather?lat=45.07&lon=7.69"]
        scritture = [("POST", "/api/memoria/cards", {"course_id": self.c["id"], "title": "Da fuori"}),
                     ("PUT", f"/api/memoria/cards/{k1}", {"title": "Cambiata da fuori"}),
                     ("POST", "/api/memoria/cards/batch", {"course_id": self.c["id"], "cards": [{"title": "Da fuori 2"}]}),
                     ("POST", f"/api/memoria/cards/{k1}/review", {"rating": 4}),
                     ("POST", f"/api/memoria/cards/{k1}/links", {"dst_id": k2}),
                     ("POST", f"/api/memoria/cards/{k2}/image", png), ("DELETE", f"/api/memoria/cards/{k1}/image", None),
                     ("POST", "/api/memoria/suggerisci", {"course_id": self.c["id"], "title": "x"}),
                     ("POST", "/api/memoria/palazzi", {"title": "Da fuori"}), ("PUT", f"/api/memoria/palazzi/{p}", {"title": "Cambiato"}),
                     ("POST", f"/api/memoria/palazzi/{p}/stanze", {}), ("POST", f"/api/memoria/palazzi/{p}/ordine", {"ids": [r]}),
                     ("POST", f"/api/memoria/stanze/{r}/postazioni", {}), ("POST", f"/api/memoria/stanze/{r}/foto", png),
                     ("PUT", f"/api/memoria/stanze/{r}", {"title": "Cambiata"}), ("PUT", f"/api/memoria/postazioni/{l}", {"name": "Cambiata"}),
                     ("POST", f"/api/memoria/postazioni/{l}/foto", png), ("POST", "/api/memoria/vivido", {"locus_id": l}),
                     ("POST", "/api/uso", None), ("PUT", "/api/settings", {"widgets": {"mac": []}}),
                     ("PUT", "/api/settings", {"borsa": {"twelvedata_key": "CHIAVEDAFUORI123"}}),
                     ("DELETE", f"/api/memoria/postazioni/{l}", None), ("DELETE", f"/api/memoria/stanze/{r}", None),
                     ("DELETE", f"/api/memoria/palazzi/{p}", None), ("DELETE", f"/api/memoria/cards/{k1}", None)]
        return letture, scritture

    def manda(self, metodo, percorso, corpo, h):
        dati = corpo if isinstance(corpo, bytes) else (json.dumps(corpo).encode() if corpo is not None else None)
        return self.s.chiedi(metodo, percorso, dati=dati, intestazioni=h)

    def test_da_un_altro_sito_niente(self):
        letture, scritture = self.rotte()
        prima = self.s.get("/api/export").json
        for h in (EVIL, {**EVIL, "Content-Type": "application/json"}):
            for p in letture:
                self.assertEqual(self.s.get(p, intestazioni={k: v for k, v in h.items() if k != "Content-Type"}).stato, 403, p)
            for metodo, p, corpo in scritture:
                self.assertEqual(self.manda(metodo, p, corpo, h).stato, 403, f"{metodo} {p}")
        dopo = self.s.get("/api/export").json
        for t in ("cards", "card_reviews", "card_links", "palaces", "palace_rooms", "palace_loci", "uso", "settings"):
            self.assertEqual(dopo.get(t), prima.get(t), f"{t} cambiato da un altro sito")
        self.assertEqual(self.s.get("/api/trash").json, [])
        self.assertEqual(self.s.chiamate_ai(), [], "un altro sito ha fatto partire l'AI")

    def test_con_un_nome_di_dominio_qualsiasi_niente(self):
        letture, scritture = self.rotte()
        for p in letture[:6]:
            self.assertEqual(self.s.get(p, host=f"sito-qualsiasi.example:{PORTA}").stato, 403, p)
        for metodo, p, corpo in scritture[:4]:
            r = self.s.chiedi(metodo, p, json_=corpo, host=f"sito-qualsiasi.example:{PORTA}")
            self.assertEqual(r.stato, 403, f"{metodo} {p}")

    def test_immagini_della_memoria_con_nosniff(self):
        """[BUG] le immagini di schede e palazzi si servono senza «X-Content-Type-Options: nosniff» (i materiali sì)."""
        r = self.s.get(f"/api/memoria/img/{self.img}")
        self.assertEqual(r.stato, 200)
        self.assertEqual((r.h("X-Content-Type-Options") or "").lower(), "nosniff")


@unittest.skipUnless(IP, "nessuna rete: salto le prove dall'indirizzo di rete")
class RotteNuoveDallaReteSenzaPin(ConServer):
    """Controllo 2: dalla rete, senza PIN, le rotte nuove sono chiuse come le altre."""
    host = "0.0.0.0"

    def test_tutte_chiuse(self):
        for p in ("/api/memoria/oggi", "/api/memoria/cards", "/api/memoria/sessione", "/api/memoria/palazzi", "/api/uso",
                  "/api/borsa/cerca?q=ENI", "/api/weather?lat=45&lon=7"):
            self.assertEqual(self.s.get(p, via=IP).stato, 403, p)
        for metodo, p in (("POST", "/api/memoria/cards"), ("POST", "/api/memoria/palazzi"), ("POST", "/api/uso"),
                          ("POST", "/api/memoria/vivido"), ("PUT", "/api/settings")):
            self.assertEqual(self.s.chiedi(metodo, p, json_={"title": "x"}, via=IP).stato, 403, f"{metodo} {p}")


class PinDaUnAltroSito(ConServer):
    def test_un_altro_sito_non_imposta_il_pin(self):
        """[BUG] senza PIN un sito qualsiasi può impostarne uno e chiudere fuori l'utente."""
        self.s.chiedi("POST", "/api/auth/pin", dati=b'{"new": "42424242"}', intestazioni=EVIL)
        self.assertFalse(self.s.get("/api/auth/status").json["pin_set"])


class Percorsi(ConServer):
    def setUp(self):
        self.fuori = aiuti.nuova_cartella("fuori-dai-dati")
        self.canarino = os.path.join(self.fuori, "segreto.txt")
        with open(self.canarino, "w") as f:
            f.write("contenuto segreto")
        self.corso = self.s.post("/api/courses", {"name": "Percorsi"}).json

    def test_nome_file_con_percorso(self):
        m = self.s.carica(self.corso["id"], "..%2F..%2F..%2Fevil.txt", b"x").json
        self.assertTrue(m["stored"].startswith(self.corso["id"] + "/"))
        self.assertNotIn("..", m["stored"])
        self.assertNotIn("/", m["stored"].split("/", 1)[1])

    def test_stored_non_legge_file_del_mac(self):
        """[BUG] il CRUD generico accetta «stored» dal browser: /api/files legge qualsiasi file del Mac."""
        m = self.s.post("/api/materials", {"course_id": self.corso["id"], "title": "x", "filename": "x.txt",
                                           "stored": self.canarino}).json
        r = self.s.get(f"/api/files/{m['id']}")
        self.assertNotIn(b"contenuto segreto", r.corpo)
        m2 = self.s.carica(self.corso["id"], "ok.txt", b"ok").json
        self.s.put(f"/api/materials/{m2['id']}", {"stored": self.canarino})
        self.assertNotIn(b"contenuto segreto", self.s.get(f"/api/files/{m2['id']}").corpo)

    def test_cestino_non_cancella_file_del_mac(self):
        """[BUG] eliminando e poi svuotando il cestino si cancella qualsiasi file indicato in «stored»."""
        m = self.s.post("/api/materials", {"course_id": self.corso["id"], "title": "x", "filename": "x.txt",
                                           "stored": self.canarino}).json
        tid = self.s.delete(f"/api/materials/{m['id']}").json["trash_id"]
        self.s.delete(f"/api/trash/{tid}")
        self.assertTrue(os.path.exists(self.canarino), "il file fuori dalla Life SuiteU è stato cancellato")

    def test_id_di_esame_con_percorso(self):
        """[BUG] l'id di un esame si può scegliere (es. «../../x») e i file caricati finiscono fuori da uploads."""
        cid = "../../fuori-uploads"
        self.s.post("/api/courses", {"id": cid, "name": "x"})
        self.s.carica("..%2F..%2Ffuori-uploads", "prova.txt", b"x")
        fuori = os.path.join(self.s.cartella, "fuori-uploads")
        self.assertFalse(os.path.isdir(fuori) and os.listdir(fuori), "un file è stato scritto fuori dalla cartella dei dati")

    def test_svg_e_html_non_eseguono_script(self):
        """[BUG] un .svg o .html tra i materiali, aperto in una nuova scheda, esegue script con i permessi dell'app."""
        for nome, corpo in (("disegno.svg", b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
                            ("pagina.html", b"<script>alert(1)</script>")):
            m = self.s.carica(self.corso["id"], nome, corpo).json
            r = self.s.get(f"/api/files/{m['id']}")
            protetto = "sandbox" in (r.h("Content-Security-Policy") or "") or "attachment" in (r.h("Content-Disposition") or "")
            self.assertTrue(protetto, f"{nome} servito come {r.h('Content-Type')} senza protezioni")

    def test_campi_del_server_ignorati(self):
        """C2: id, file sul disco, dimensione e provenienza li decide il server, non il browser."""
        m = self.s.post("/api/materials", {"id": "scelto-da-me", "course_id": self.corso["id"], "title": "x",
                                           "stored": "a/b.txt", "size": 5, "origin": "tutor", "source_key": "k"}).json
        self.assertNotEqual(m["id"], "scelto-da-me")
        self.assertEqual((m["stored"], m["size"], m["origin"], m["source_key"]), (None, None, None, None))
        c = self.s.post("/api/courses", {"id": "../../x", "name": "y"}).json
        self.assertRegex(c["id"], r"^[0-9a-f]{12}$")
        vero = self.s.carica(self.corso["id"], "v.txt", b"v").json
        r = self.s.put(f"/api/materials/{vero['id']}", {"title": "Rinominato", "stored": "altro/file", "size": 1}).json
        self.assertEqual((r["title"], r["stored"], r["size"]), ("Rinominato", vero["stored"], vero["size"]))

    def test_nuova_versione_non_esce_dai_dati(self):
        """C2: un materiale spostato su un esame «../../fuori» non fa scrivere il Laboratorio codice fuori dai dati."""
        m = self.s.carica(self.corso["id"], "main.c", b"int main(){}").json
        self.s.put(f"/api/materials/{m['id']}", {"course_id": "../../fuori-versione"})
        self.s.chiedi("PUT", f"/api/files/{m['id']}", dati=b"int main(){return 1;}",
                      intestazioni={"Content-Type": "application/octet-stream"})
        self.assertFalse(os.path.exists(os.path.join(self.s.cartella, "fuori-versione")),
                         "il file è stato scritto fuori dalla cartella dei dati")

    def test_importazione_con_percorsi(self):
        """C2: un'importazione con id «../..» o con un file fuori dai dati non legge, non scrive e non cancella fuori."""
        data = {"app": "life-suite", "courses": [{"id": "../../fuori-import", "name": "x"}],
                "materials": [{"id": "matimport1", "course_id": self.corso["id"], "title": "t", "filename": "s.txt",
                               "stored": self.canarino}]}
        self.assertEqual(self.s.post("/api/import", {"mode": "merge", "data": data}).stato, 200)
        self.assertNotIn("../../fuori-import", [c["id"] for c in self.s.get("/api/courses").json])
        self.assertNotIn(b"contenuto segreto", self.s.get("/api/files/matimport1").corpo)
        tid = self.s.delete("/api/materials/matimport1").json["trash_id"]
        self.s.delete(f"/api/trash/{tid}")
        self.assertTrue(os.path.exists(self.canarino))

    def test_pdf_e_immagini_restano_visibili(self):
        m = self.s.carica(self.corso["id"], "a.pdf", b"%PDF-1.4").json
        r = self.s.get(f"/api/files/{m['id']}")
        self.assertEqual(r.h("Content-Type"), "application/pdf")
        self.assertIn("inline", r.h("Content-Disposition"))


class Importazione(ConServer):
    def test_non_cambia_dove_vanno_i_dati(self):
        """C2: un file importato non cambia il fornitore dell'AI né l'indirizzo di Ollama (gli altri valori sì)."""
        st = {"ai": {"provider": "ollama", "ollama_url": "http://sito-qualsiasi.example:11434", "effort": "high",
                     # né il fornitore di un'attività (i modelli di Claude sì)
                     "tasks": {"quiz": {"provider": "ollama", "model": "qwen3.5:9b"},
                               "mappe": {"provider": "anthropic", "model": "opus", "effort": "high"}}}}
        self.s.post("/api/import", {"mode": "merge", "data": {"app": "life-suite", "settings": st}})
        ai = self.s.get("/api/bootstrap").json["settings"]["ai"]
        self.assertEqual((ai["provider"], ai["ollama_url"], ai["effort"]), ("claude_code", aiuti.SPENTO, "high"))
        self.assertEqual(ai["tasks"], {"mappe": {"model": "opus", "effort": "high"}})

    def test_non_accende_l_accesso_dalla_rete(self):
        """S6: un file importato non accende «Accesso dalla rete» (il blocco automatico sì, arriva dal file)."""
        st = {"security": {"lan": True, "autolock_min": 5}}
        self.s.post("/api/import", {"mode": "merge", "data": {"app": "life-suite", "settings": st}})
        sec = self.s.get("/api/bootstrap").json["settings"]["security"]
        self.assertEqual((sec["lan"], sec["autolock_min"]), (False, 5))


class RichiesteStrane(ConServer):
    def test_content_length_negativo(self):
        """S2: Content-Length negativo o non numerico: errore, e il server resta in piedi."""
        for v in ("-5", "abc"):
            r = self.s.chiedi("POST", "/api/goals", dati=b"", intestazioni={"Content-Length": v, "Content-Type": "application/json"})
            self.assertEqual(r.stato, 400, v)
        self.assertEqual(self.s.get("/api/goals").stato, 200)

    def test_sblocco_con_corpo_enorme(self):
        """S2: prima del PIN il server non legge corpi grandi (al massimo 1 KB per lo sblocco)."""
        r = self.s.post("/api/auth/unlock", {"pin": "1" * 5000})
        self.assertEqual(r.stato, 413)

    def test_le_connessioni_ferme_vengono_chiuse(self):
        """S2: un tempo massimo per le connessioni ferme (prima non c'era: ogni connessione aperta teneva un thread)."""
        import server
        self.assertTrue(server.Handler.timeout and 5 <= server.Handler.timeout <= 120, server.Handler.timeout)


@unittest.skipUnless(IP, "nessuna rete: salto le prove dall'indirizzo di rete")
class AccessoDallaRete(unittest.TestCase):
    """S6: «Accesso dalla rete» è spento di base (il server ascolta solo su questo Mac); acceso, dal riavvio successivo
    il telefono entra con il PIN; spento di nuovo, dal riavvio la rete resta fuori. Copie avviate senza HOST, come il
    server vero."""

    def chiusa(self, s):
        with self.assertRaises(OSError, msg="la copia risponde dalla rete"):
            s.get("/api/auth/status", via=IP, timeout=3)

    def test_spento_di_base_e_acceso_dopo_il_riavvio(self):
        s = aiuti.Server(host=None, nome="rete-1")
        try:
            b = s.get("/api/bootstrap").json
            self.assertEqual((b["settings"]["security"]["lan"], b["server"]["lan"], b["server"]["lan_ip"]), (False, False, None))
            self.chiusa(s)
            s.put("/api/settings", {"security": {"lan": True}})
            s.put("/api/settings", {"security": {"autolock_min": 30}})    # cambiare un'altra voce non lo spegne
            sec = s.get("/api/bootstrap").json["settings"]["security"]
            self.assertEqual((sec["lan"], sec["autolock_min"]), (True, 30))
            self.chiusa(s)                                                 # vale dal riavvio, non subito
            pin = nuovo_pin()
            self.assertEqual(s.post("/api/auth/pin", {"new": pin}).stato, 200)
        finally:
            s.ferma()
        s2 = aiuti.Server(host=None, nome="rete-2", dati=s.dati)
        try:
            self.assertEqual(s2.get("/api/bootstrap", via=IP).stato, 401)
            r = s2.post("/api/auth/unlock", {"pin": pin}, via=IP)
            self.assertEqual(r.stato, 200)
            c = biscotto(r)
            b = s2.get("/api/bootstrap", via=IP, cookie=c).json
            self.assertEqual((b["server"]["lan"], b["server"]["lan_ip"]), (True, IP))
            self.assertEqual(s2.put("/api/settings", {"security": {"lan": False}}, via=IP, cookie=c).stato, 200)
        finally:
            s2.ferma()
        s3 = aiuti.Server(host=None, nome="rete-3", dati=s.dati)
        try:
            self.chiusa(s3)
        finally:
            s3.ferma()


@unittest.skipUnless(IP, "nessuna rete: salto le prove dall'indirizzo di rete")
class CodiceSoloDaLocalhost(ConServer):
    host = "0.0.0.0"
    BUONE = {"Origin": f"http://127.0.0.1:{aiuti.PORTA}", "X-LS-Code": "1"}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        f = {"abilitato": True, "on": True, "cpp": True, "avvertenze": True}
        cls.on = cls.s.post("/api/courses", {"name": "C", "features": {"codice": f}}).json["id"]
        cls.senza_avv = cls.s.post("/api/courses", {"name": "C2", "features": {"codice": {**f, "avvertenze": False}}}).json["id"]
        cls.spento = cls.s.post("/api/courses", {"name": "C3"}).json["id"]

    def corsa(self, course, **kw):
        corpo = {"course_id": course, "lang": "c", "files": [{"name": "main.c", "text": '#include <stdio.h>\nint main(){printf("ciao\\n");return 0;}'}]}
        return self.s.post("/api/code/run", corpo, **kw)

    def test_dal_mac_con_le_intestazioni_giuste_parte(self):
        r = self.corsa(self.on, intestazioni=self.BUONE, timeout=120)
        self.assertEqual(r.stato, 200)
        ev = leggi_sse(r.corpo)
        fine = ev[-1]
        if fine.get("motivo") == "compilatore":
            self.skipTest("nessun compilatore C su questo Mac")
        self.assertEqual((fine["t"], fine.get("code")), ("exit", 0), ev[-3:])
        self.assertIn("ciao", "".join(e.get("s", "") for e in ev if e["t"] == "out"))

    def test_rifiutata_senza_le_intestazioni(self):
        self.assertEqual(self.corsa(self.on).stato, 403)                                         # senza Origin
        self.assertEqual(self.corsa(self.on, intestazioni={"Origin": EVIL["Origin"], "X-LS-Code": "1"}).stato, 403)
        self.assertEqual(self.corsa(self.on, intestazioni={"Origin": self.BUONE["Origin"]}).stato, 403)
        r = self.s.chiedi("POST", "/api/code/run", dati=b'{"course_id":"x"}',
                          intestazioni={**self.BUONE, "Content-Type": "text/plain"})
        self.assertEqual(r.stato, 403)

    def test_rifiutata_da_un_altro_nome(self):
        r = self.corsa(self.on, intestazioni={**self.BUONE, "Origin": f"http://{IP}:{aiuti.PORTA}"}, host=f"{IP}:{aiuti.PORTA}")
        self.assertEqual(r.stato, 403)

    def test_rifiutata_dalla_rete(self):
        r = self.corsa(self.on, via=IP, intestazioni={**self.BUONE, "Origin": f"http://{IP}:{aiuti.PORTA}"})
        self.assertEqual(r.stato, 403)

    def test_rifiutata_se_il_laboratorio_non_e_pronto(self):
        self.assertEqual(self.corsa(self.senza_avv, intestazioni=self.BUONE).stato, 403)
        self.assertEqual(self.corsa(self.spento, intestazioni=self.BUONE).stato, 403)

    def test_file_con_percorso_rifiutati(self):
        corpo = {"course_id": self.on, "lang": "c", "files": [{"name": "../main.c", "text": "int main(){}"}]}
        self.assertEqual(self.s.post("/api/code/run", corpo, intestazioni=self.BUONE).stato, 400)


if __name__ == "__main__":
    unittest.main()
