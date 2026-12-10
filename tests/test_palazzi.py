"""palazzi.py e le sue rotte: palazzi, stanze, postazioni, foto, cestino (anche con esami e schede eliminati),
passeggiata e richiamo con il ripasso della scheda, immagine vivida dal tutor (claude finto), esportazione."""
import json, os, unittest

import aiuti
import db
import memoria
import palazzi

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


class Palazzi(unittest.TestCase):
    def setUp(self):
        aiuti.db_nuovo("palazzi")
        self.a = db.insert("courses", {"name": "Analisi"})
        self.card = memoria.create_card({"course_id": self.a["id"], "kind": "domanda", "front": "Fubini?", "back": "integrali ripetuti"})

    def palazzo(self, **kw):
        return palazzi.create_palace({"title": "Casa", "course_id": self.a["id"], **kw})

    def test_nasce_con_una_stanza_e_si_riempie(self):
        p = self.palazzo()
        self.assertEqual([(r["title"], r["bg"], r["width"]) for r in p["rooms"]], [("Camera da letto", "stanza:camera", 1600)])
        rid = p["rooms"][0]["id"]
        l1 = palazzi.add_locus(rid, {"x": 0.2, "y": 1.7})
        l2 = palazzi.add_locus(rid, {"x": "x", "y": -3, "name": "  Armadio  "})
        self.assertEqual((l1["name"], l1["x"], l1["y"]), ("Postazione 1", 0.2, 1.0))      # coordinate tra 0 e 1
        self.assertEqual((l2["name"], l2["x"], l2["y"]), ("Armadio", 0.5, 0.0))
        palazzi.update_locus(l1["id"], {"card_id": self.card["id"], "vivid_kind": "testo", "vivid_text": "Un letto che integra"})
        with self.assertRaises(ValueError):
            palazzi.update_locus(l1["id"], {"card_id": "nonesiste"})
        with self.assertRaises(ValueError):
            palazzi.update_locus(l1["id"], {"vivid_kind": "video"})
        palazzi.reorder_loci(rid, [l2["id"], l1["id"]])
        loci = palazzi.get_palace(p["id"])["rooms"][0]["loci"]
        self.assertEqual([l["name"] for l in loci], ["Armadio", "Postazione 1"])
        self.assertEqual(loci[1]["card"]["title"], "Fubini?")
        info = palazzi.list_palaces()[0]
        self.assertEqual((info["n_stanze"], info["n_postazioni"], info["n_schede"], info["da_fare"]), (1, 2, 1, 1))
        with self.assertRaises(ValueError):
            palazzi.add_room(p["id"], {"bg": "stanza:garage"})
        palazzi.add_room(p["id"], {"bg": "stanza:cucina", "title": "La mia cucina"})
        r2 = palazzi.get_palace(p["id"])["rooms"][1]
        palazzi.reorder_rooms(p["id"], [r2["id"]])
        self.assertEqual([r["title"] for r in palazzi.get_palace(p["id"])["rooms"]], ["La mia cucina", "Camera da letto"])

    def test_da_fare_conta_schede_distinte_sospese_e_limite(self):
        """M13: «da fare» e il Richiamo contavano due volte la scheda su due postazioni, includevano le sospese e le
        nuove oltre il limite del giorno."""
        db.set_setting("memoria", {"nuove_al_giorno": 2})
        nuove = [memoria.create_card({"course_id": self.a["id"], "title": f"Nuova {i}"}) for i in range(4)]
        sospesa = memoria.create_card({"course_id": self.a["id"], "title": "Sospesa"})
        memoria.update_card(sospesa["id"], {"suspended": True})
        scaduta = memoria.create_card({"course_id": self.a["id"], "title": "Scaduta"})
        db.update("cards", scaduta["id"], {"srs_state": "ripasso", "due": "2000-01-01", "ivl": 3, "stability": 3, "difficulty": 5, "reps": 2})
        futura = memoria.create_card({"course_id": self.a["id"], "title": "Futura"})
        db.update("cards", futura["id"], {"srs_state": "ripasso", "due": "2999-01-01", "ivl": 3, "stability": 3, "difficulty": 5, "reps": 2})
        p = self.palazzo()
        rid = p["rooms"][0]["id"]
        # la prima nuova su due postazioni; poi le altre, la sospesa, la scaduta, la futura
        for c in [nuove[0], nuove[0], nuove[1], nuove[2], nuove[3], sospesa, scaduta, futura]:
            palazzi.update_locus(palazzi.add_locus(rid, {})["id"], {"card_id": c["id"]})
        da_fare = lambda: palazzi.list_palaces()[0]["da_fare"]
        passi = lambda: [s["card"]["title"] for s in palazzi.walk(p["id"], solo_da_fare=True)["steps"]]
        # limite 2: due nuove (le prime nella passeggiata) + la scaduta; la scheda doppia vale una volta
        self.assertEqual(passi(), ["Nuova 0", "Nuova 1", "Scaduta"])
        self.assertEqual(da_fare(), 3)
        self.assertEqual(palazzi.today()[0]["da_fare"], 3)
        # una nuova introdotta oggi in un altro modo: resta una sola nuova
        memoria.review(memoria.create_card({"course_id": self.a["id"], "title": "Altrove"})["id"], 3)
        self.assertEqual(passi(), ["Nuova 0", "Scaduta"])
        self.assertEqual(da_fare(), 2)
        # senza «solo da fare» la passeggiata le ha tutte (8 postazioni)
        self.assertEqual(len(palazzi.walk(p["id"])["steps"]), 8)

    def test_palazzo_generale_e_esame_che_non_esiste(self):
        self.assertIsNone(palazzi.create_palace({"title": "Generale"})["course_id"])
        with self.assertRaises(ValueError):
            palazzi.create_palace({"course_id": "nonesiste"})

    def test_disegno_del_tutor_ripulito(self):
        s = palazzi.clean_svg('prima <svg viewBox="0 0 10 10" onload="x()"><script>alert(1)</script><a href="https://x.it">'
                              '<circle r="2" onclick=\'y()\'/></a><foreignObject><b>h</b></foreignObject></svg> dopo')
        self.assertTrue(s.startswith("<svg") and s.endswith("</svg>"))
        for male in ("script", "onload", "onclick", "x.it", "foreignObject"):
            self.assertNotIn(male, s)
        self.assertEqual(palazzi.clean_svg("niente disegno"), "")

    def test_foto_della_stanza_sostituita_torna_dal_cestino(self):
        p = self.palazzo()
        rid = p["rooms"][0]["id"]
        r1, t0 = palazzi.set_room_photo(rid, PNG, ("png", "image/png"), "800", "600")
        self.assertIsNone(t0)
        f1 = r1["bg"][5:]
        self.assertTrue(os.path.isfile(db.mem_path(f1)) and f1.startswith(f"palazzi/{p['id']}/"))
        self.assertEqual((r1["width"], r1["height"]), (800, 600))
        r2, t1 = palazzi.set_room_photo(rid, JPG, ("jpg", "image/jpeg"))
        self.assertFalse(os.path.isfile(db.mem_path(f1)))
        db.restore_trash(t1)                                     # la foto di prima torna sulla stanza
        back = db.get_row("palace_rooms", rid)
        self.assertEqual((back["bg"], back["width"]), (f"foto:{f1}", 800))
        self.assertTrue(os.path.isfile(db.mem_path(f1)))
        room, t2 = palazzi.update_room(rid, {"bg": "stanza:aula"})   # di nuovo illustrata: la foto nel cestino
        self.assertEqual(room["bg"], "stanza:aula")
        self.assertTrue(t2)

    def test_immagine_vivida_foto_tolta_e_ripristinata(self):
        p = self.palazzo()
        l = palazzi.add_locus(p["rooms"][0]["id"], {})
        l1, _ = palazzi.set_locus_photo(l["id"], PNG, ("png", "image/png"))
        self.assertEqual(l1["vivid_kind"], "foto")
        l2, tid = palazzi.remove_locus_photo(l["id"])
        self.assertEqual((l2["vivid_file"], l2["vivid_kind"]), (None, "testo"))
        db.restore_trash(tid)
        l3 = db.get_row("palace_loci", l["id"])
        self.assertEqual((l3["vivid_file"], l3["vivid_kind"]), (l1["vivid_file"], "foto"))

    def test_cestino_palazzo_stanza_postazione(self):
        p = self.palazzo()
        rid = p["rooms"][0]["id"]
        palazzi.set_room_photo(rid, PNG, ("png", "image/png"))
        l = palazzi.add_locus(rid, {})
        palazzi.set_locus_photo(l["id"], PNG, ("png", "image/png"))
        tid = db.soft_delete("palaces", p["id"])
        self.assertEqual([db.conn().execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("palaces", "palace_rooms", "palace_loci")], [0, 0, 0])
        voce = [t for t in db.list_trash() if t["id"] == tid][0]
        self.assertEqual((voce["kind_label"], voce["extra"], voce["files"]), ("Palazzo della memoria", {"palace_rooms": 1, "palace_loci": 1}, 2))
        db.restore_trash(tid)
        q = palazzi.get_palace(p["id"])
        self.assertEqual(len(q["rooms"][0]["loci"]), 1)
        self.assertTrue(os.path.isfile(db.mem_path(q["rooms"][0]["bg"][5:])))
        t2 = db.soft_delete("palace_rooms", rid)                 # una stanza porta con sé le sue postazioni
        self.assertEqual(db.conn().execute("SELECT COUNT(*) FROM palace_loci").fetchone()[0], 0)
        db.restore_trash(t2)
        t3 = db.soft_delete("palace_loci", l["id"])
        db.restore_trash(t3)
        self.assertEqual(len(palazzi.get_palace(p["id"])["rooms"][0]["loci"]), 1)

    def test_scheda_ed_esame_nel_cestino(self):
        gen = palazzi.create_palace({"title": "Generale"})            # un palazzo generale usa una scheda di Analisi
        l = palazzi.add_locus(gen["rooms"][0]["id"], {})
        palazzi.update_locus(l["id"], {"card_id": self.card["id"]})
        mio = self.palazzo()
        t1 = db.soft_delete("cards", self.card["id"])
        self.assertIsNone(db.get_row("palace_loci", l["id"])["card_id"])   # la postazione resta, senza scheda
        db.restore_trash(t1)
        self.assertEqual(db.get_row("palace_loci", l["id"])["card_id"], self.card["id"])
        t2 = db.soft_delete("courses", self.a["id"])                  # l'esame porta con sé il suo palazzo, non quello generale
        self.assertEqual([p["title"] for p in palazzi.list_palaces()], ["Generale"])
        self.assertIsNone(db.get_row("palace_loci", l["id"])["card_id"])
        db.restore_trash(t2)
        self.assertEqual(sorted(p["title"] for p in palazzi.list_palaces()), ["Casa", "Generale"])
        self.assertEqual(db.get_row("palace_loci", l["id"])["card_id"], self.card["id"])
        self.assertTrue(palazzi.get_palace(mio["id"]))

    def test_passeggiata_richiamo_e_ripasso_di_oggi(self):
        p = self.palazzo()
        r1 = p["rooms"][0]["id"]
        r2 = palazzi.add_room(p["id"], {"bg": "stanza:cucina"})["id"]
        altra = memoria.create_card({"course_id": self.a["id"], "title": "Polari"})
        a = palazzi.add_locus(r2, {"name": "Frigo"})
        b = palazzi.add_locus(r1, {"name": "Letto"})
        palazzi.add_locus(r1, {"name": "Vuota"})                       # senza scheda
        palazzi.update_locus(a["id"], {"card_id": altra["id"]})
        palazzi.update_locus(b["id"], {"card_id": self.card["id"]})
        tutte = palazzi.walk(p["id"])["steps"]
        self.assertEqual([s["locus"]["name"] for s in tutte], ["Letto", "Vuota", "Frigo"])   # stanza dopo stanza
        self.assertIsNone(tutte[1]["card"])
        self.assertIn("preview", tutte[0]["card"])
        self.assertEqual([x["id"] for x in palazzi.today()], [p["id"]])
        self.assertEqual(memoria.summary()["palazzi"][0]["da_fare"], 2)
        memoria.review(self.card["id"], 3, mode="palazzo")               # il voto nel palazzo aggiorna la scheda
        da_fare = palazzi.walk(p["id"], solo_da_fare=True)["steps"]
        self.assertEqual([s["locus"]["name"] for s in da_fare], ["Frigo"])
        self.assertEqual(db.conn().execute("SELECT mode FROM card_reviews").fetchone()[0], "palazzo")

    def test_esportazione_e_importazione(self):
        p = self.palazzo()
        palazzi.add_locus(p["rooms"][0]["id"], {"name": "Lampada"})
        ex = db.export_all()
        self.assertEqual((len(ex["palaces"]), len(ex["palace_rooms"]), len(ex["palace_loci"])), (1, 1, 1))
        aiuti.db_nuovo("palazzi-import")
        db.import_all(ex, "merge")
        self.assertEqual(palazzi.get_palace(p["id"])["rooms"][0]["loci"][0]["name"], "Lampada")


# ------------------------------------------------------------------------------------------------ controllo 2
class CestinoInOrdineDiverso(unittest.TestCase):
    """Controllo 2: ripristini dal cestino in un ordine diverso da quello delle eliminazioni, foto sostituite, passeggiata
    con stanze vuote e schede eliminate."""

    def setUp(self):
        aiuti.db_nuovo("palazzi-ordine")
        self.a = db.insert("courses", {"name": "Analisi"})
        self.p = palazzi.create_palace({"title": "Casa", "course_id": self.a["id"]})
        self.r = self.p["rooms"][0]["id"]

    def visibili(self):
        return [l["id"] for r in palazzi.get_palace(self.p["id"])["rooms"] for l in r["loci"]]

    def test_postazione_ripristinata_con_la_stanza_nel_cestino(self):
        """M3: elimini una postazione, poi la sua stanza, e ripristini la postazione: è rifiutato con «Ripristina prima la
        stanza» (prima usciva dal cestino senza vedersi da nessuna parte)."""
        l1, l2 = palazzi.add_locus(self.r, {"name": "Lampada"}), palazzi.add_locus(self.r, {"name": "Letto"})
        t1 = db.soft_delete("palace_loci", l1["id"])
        t2 = db.soft_delete("palace_rooms", self.r)
        try:
            db.restore_trash(t1)
        except ValueError as e:                     # rifiutato, come un elemento senza il suo esame: va bene
            self.assertIn("stanza", str(e).lower())
            self.assertTrue(any(t["id"] == t1 for t in db.list_trash()), "rifiutato ma tolto dal cestino")
        else:
            self.fail("la postazione è uscita dal cestino ma la sua stanza è ancora nel cestino: non si vede")
        db.restore_trash(t2)
        db.restore_trash(t1)
        self.assertEqual(sorted(self.visibili()), sorted([l1["id"], l2["id"]]))

    def test_stanza_ripristinata_con_il_palazzo_nel_cestino(self):
        """M3: elimini una stanza, poi il palazzo, e ripristini la stanza: «Ripristina prima il palazzo»."""
        r2 = palazzi.add_room(self.p["id"], {"bg": "stanza:cucina"})["id"]
        t1 = db.soft_delete("palace_rooms", r2)
        t2 = db.soft_delete("palaces", self.p["id"])
        try:
            db.restore_trash(t1)
        except ValueError as e:
            self.assertIn("palazzo", str(e).lower())
        else:
            self.fail("la stanza è uscita dal cestino ma il suo palazzo è ancora nel cestino: non si vede")
        db.restore_trash(t2)
        db.restore_trash(t1)
        self.assertEqual(len(palazzi.get_palace(self.p["id"])["rooms"]), 2)

    def test_foto_nuova_non_resta_orfana(self):
        """M6: cambi la foto della stanza (la vecchia va nel cestino) e poi ripristini la vecchia: torna sulla stanza e la
        foto nuova va nel cestino con la sua voce (prima restava in data/memoria senza nessuno che la usasse)."""
        palazzi.set_room_photo(self.r, PNG, ("png", "image/png"), "800", "600")
        r2, t1 = palazzi.set_room_photo(self.r, JPG, ("jpg", "image/jpeg"), "600", "800")
        nuova = r2["bg"][5:]
        db.restore_trash(t1)
        usata = db.get_row("palace_rooms", self.r)["bg"] == f"foto:{nuova}"
        nel_cestino = any(nuova in json.loads(t["payload"]).get("memfiles", [])
                          for t in db.conn().execute("SELECT payload FROM trash"))
        self.assertTrue(usata or nel_cestino, "la foto nuova non è più di nessuno: né sulla stanza né nel cestino")

    def test_disegno_del_tutor_ripulito_anche_con_trucchi(self):
        """(difesa in profondità) la pulizia dell'SVG del tutor si aggira con tag spezzati e attributi dopo «/»: oggi
        è innocuo perché l'SVG si mostra solo dentro un <img>, ma il commento promette un file pulito anche se scaricato."""
        for sporco in ('<svg><scr<script>x</script>ipt>alert(1)</script><rect/></svg>', '<svg><rect/onload=alert(2) /></svg>'):
            pulito = palazzi.clean_svg(sporco).lower()
            self.assertNotIn("<script", pulito, sporco)
            self.assertNotIn("onload", pulito, sporco)

    def test_disegno_del_tutor_lista_bianca(self):
        """X5: restano forme, testo e gradienti con i loro attributi (anche viewBox e linearGradient con le maiuscole);
        stili, immagini, indirizzi esterni e «javascript:» no, e il testo non apre tag."""
        buono = ('<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"><stop offset="0" '
                 'stop-color="#f00"/></linearGradient></defs><rect width="10" height="5" fill="url(#g)"/>'
                 '<text x="1" y="2">Forza &amp; massa: 1&lt;2</text><path d="M0 0L5 5" stroke="#333"/></svg>')
        pulito = palazzi.clean_svg(buono)
        for pezzo in ('viewBox="0 0 400 300"', "<linearGradient", 'fill="url(#g)"', "<text", "Forza &amp; massa: 1&lt;2", '<path d="M0 0L5 5"'):
            self.assertIn(pezzo, pulito)
        sporco = ('<svg><rect width="3" style="background:url(http://x.it/a)" fill="url(http://x.it/b)" stroke="javascript:alert(1)"/>'
                  '<image href="http://x.it/c.png"/><use xlink:href="data:image/svg+xml,x"/><text x="1">&lt;script&gt;alert(1)&lt;/script&gt;</text>'
                  '<style>rect{fill:red}</style></svg>')
        p2 = palazzi.clean_svg(sporco).lower()
        for male in ("style", "x.it", "javascript", "<image", "<use", "xlink", "data:", "<script"):
            self.assertNotIn(male, p2, male)
        self.assertIn("<rect", p2)

    def test_passeggiata_con_stanze_vuote_e_schede_eliminate(self):
        vuota = palazzi.add_room(self.p["id"], {"bg": "stanza:bagno"})["id"]
        assert vuota
        c = memoria.create_card({"course_id": self.a["id"], "title": "Eliminata dopo"})
        l = palazzi.add_locus(self.r, {"name": "Comodino"})
        palazzi.update_locus(l["id"], {"card_id": c["id"]})
        db.soft_delete("cards", c["id"])
        w = palazzi.walk(self.p["id"])
        self.assertEqual([(s["locus"]["name"], s["card"]) for s in w["steps"]], [("Comodino", None)])
        self.assertEqual(palazzi.walk(self.p["id"], solo_da_fare=True)["steps"], [])
        self.assertEqual(palazzi.today(), [])


class MoltiPalazzi(unittest.TestCase):
    """Controllo 2: 50 palazzi da 3 stanze e 10 postazioni con le schede: elenco, ripasso di oggi e passeggiata veloci."""

    def test_cinquanta_palazzi(self):
        import time
        aiuti.db_nuovo("molti-palazzi")
        a = db.insert("courses", {"name": "Analisi"})
        with db.tx():
            for i in range(50):
                p = db.insert("palaces", {"course_id": a["id"], "title": f"Palazzo {i}", "position": i})
                for j in range(3):
                    r = db.insert("palace_rooms", {"palace_id": p["id"], "title": f"Stanza {j}", "bg": "stanza:camera", "position": j})
                    for k in range(10):
                        c = db.insert("cards", {"course_id": a["id"], "title": f"S {i}-{j}-{k}", "kind": "concetto"})
                        db.insert("palace_loci", {"room_id": r["id"], "position": k, "x": 0.5, "y": 0.5, "card_id": c["id"]})
        for nome, fn, tetto in (("elenco", palazzi.list_palaces, 1.0), ("ripasso di oggi", memoria.summary, 1.0),
                                ("un palazzo", lambda: palazzi.get_palace(p["id"]), 0.3), ("passeggiata", lambda: palazzi.walk(p["id"]), 0.5)):
            t0 = time.perf_counter()
            fn()
            self.assertLess(time.perf_counter() - t0, tetto, nome)
        self.assertEqual(len(palazzi.list_palaces()), 50)


class Rotte(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = aiuti.Server(nome="palazzi")

    @classmethod
    def tearDownClass(cls):
        cls.s.ferma()

    def test_rotte_dei_palazzi(self):
        s = self.s
        c = s.post("/api/courses", {"name": "Fisica"}).json
        card = s.post("/api/memoria/cards", {"course_id": c["id"], "title": "Lavoro", "essence": "forza per spostamento"}).json
        p = s.post("/api/memoria/palazzi", {"title": "Casa", "course_id": c["id"]})
        self.assertEqual(p.stato, 201)
        pid, rid = p.json["id"], p.json["rooms"][0]["id"]
        self.assertEqual(s.post("/api/memoria/palazzi", {"course_id": "nonesiste"}).stato, 400)
        self.assertEqual(s.get("/api/memoria/palazzi/nonesiste").stato, 404)
        self.assertEqual(len(s.post(f"/api/memoria/palazzi/{pid}/stanze", {"bg": "stanza:bagno"}).json["rooms"]), 2)
        self.assertEqual(s.post(f"/api/memoria/palazzi/{pid}/stanze", {"bg": "stanza:x"}).stato, 400)
        l = s.post(f"/api/memoria/stanze/{rid}/postazioni", {"x": 0.3, "y": 0.4}).json
        self.assertEqual(s.put(f"/api/memoria/postazioni/{l['id']}", {"card_id": card["id"], "name": "Comodino"}).json["name"], "Comodino")
        foto = s.chiedi("POST", f"/api/memoria/stanze/{rid}/foto", dati=PNG, intestazioni={"X-Width": "1200", "X-Height": "800"})
        self.assertEqual((foto.stato, foto.json["room"]["width"]), (200, 1200))
        self.assertEqual(s.get(f"/api/memoria/img/{foto.json['room']['bg'][5:]}").corpo, PNG)
        self.assertEqual(s.chiedi("POST", f"/api/memoria/stanze/{rid}/foto", dati=b"non immagine").stato, 415)
        self.assertEqual(s.chiedi("POST", f"/api/memoria/postazioni/{l['id']}/foto", dati=JPG).json["locus"]["vivid_kind"], "foto")
        self.assertEqual(s.delete(f"/api/memoria/postazioni/{l['id']}/foto").json["locus"]["vivid_file"], None)
        self.assertEqual(s.chiedi("POST", "/api/memoria/stanze/nonesiste/foto", dati=PNG).stato, 404)
        g = s.get(f"/api/memoria/palazzi/{pid}/passeggiata?solo=1").json
        self.assertEqual([x["locus"]["name"] for x in g["steps"]], ["Comodino"])
        self.assertEqual(s.get("/api/memoria/oggi").json["palazzi"][0]["id"], pid)
        self.assertEqual(s.get("/api/bootstrap").json["memoria"]["palazzi"][0]["da_fare"], 1)
        # immagine vivida: il claude finto risponde con il testo e un disegno (con uno script, che sparisce dopo il salvataggio)
        s.risposta_ai('Apri il comodino e ne esce una forza che spinge il cassetto.\n```svg\n<svg viewBox="0 0 400 300"><script>x</script><rect width="10" height="10"/></svg>\n```')
        v = s.post("/api/memoria/vivido", {"locus_id": l["id"]}).json
        self.assertTrue(v["testo"].startswith("Apri il comodino") and v["svg"].startswith("<svg"))
        salvata = s.put(f"/api/memoria/postazioni/{l['id']}", {"vivid_kind": "svg", "vivid_svg": v["svg"], "vivid_text": v["testo"]}).json
        self.assertNotIn("script", salvata["vivid_svg"])
        vuota = s.post(f"/api/memoria/stanze/{rid}/postazioni", {}).json
        self.assertEqual(s.post("/api/memoria/vivido", {"locus_id": vuota["id"]}).stato, 400)   # serve una scheda
        self.assertEqual(s.post(f"/api/memoria/stanze/{rid}/ordine", {"ids": [vuota["id"]]}).json[0]["id"], vuota["id"])
        d = s.delete(f"/api/memoria/palazzi/{pid}").json
        self.assertTrue(d["trash_id"])
        self.assertEqual(s.get("/api/memoria/palazzi").json, [])
        self.assertEqual(s.post(f"/api/trash/{d['trash_id']}/restore").stato, 200)
        self.assertEqual(len(s.get(f"/api/memoria/palazzi/{pid}").json["rooms"]), 2)

    def test_stanze_illustrate_e_guida(self):
        """Le cinque stanze illustrate e la guida in PDF (Impostazioni → Guide) ci sono e si scaricano."""
        for k in palazzi.STANZE:
            r = self.s.get(f"/img/stanze/{k}.svg")
            self.assertEqual(r.stato, 200, k)
            self.assertIn(b"<svg", r.corpo[:200])
        g = self.s.get("/docs/guida-memoria.pdf")
        self.assertTrue(g.stato == 200 and g.corpo.startswith(b"%PDF"))



class MisureDelleFoto(unittest.TestCase):
    """M12 (fase 4): le misure di una foto di stanza si leggono sul server dai byte (PNG, GIF, JPEG, WebP, AVIF), anche se la
    pagina non le manda (un AVIF che il browser non decodifica restava senza misure e la stanza veniva stirata a 16:10)."""

    def png(self, w, h):
        return b"\x89PNG\r\n\x1a\n" + (13).to_bytes(4, "big") + b"IHDR" + w.to_bytes(4, "big") + h.to_bytes(4, "big") + b"\x08\x02\x00\x00\x00" + b"\x00" * 20

    def jpeg(self, w, h):
        return (b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
                + b"\xff\xdb\x00\x04\x00\x00" + b"\xff\xc0\x00\x0b\x08" + h.to_bytes(2, "big") + w.to_bytes(2, "big") + b"\x01\x01\x11\x00" + b"\x00" * 8)

    def webp(self, w, h):
        return b"RIFF\x00\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x00\x00\x00\x00" + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little") + b"\x00" * 8

    def avif(self, w, h):
        return b"\x00\x00\x00\x1cftypavif\x00\x00\x00\x00avifmif1" + b"\x00\x00\x00\x14ispe\x00\x00\x00\x00" + w.to_bytes(4, "big") + h.to_bytes(4, "big") + b"\x00" * 16

    def test_le_misure_dai_byte(self):
        gif = b"GIF89a" + (640).to_bytes(2, "little") + (480).to_bytes(2, "little") + b"\x00" * 20
        for nome, dati, atteso in (("png", self.png(1200, 800), (1200, 800)), ("jpeg", self.jpeg(1600, 900), (1600, 900)),
                                   ("webp", self.webp(1000, 500), (1000, 500)), ("avif", self.avif(4032, 3024), (4032, 3024)),
                                   ("gif", gif, (640, 480))):
            self.assertEqual(palazzi.misure_immagine(dati), atteso, nome)
        for dati in (b"", b"niente", b"\x89PNG\r\n\x1a\n", self.png(0, 5), b"\xff\xd8\xff\xe0" + b"\x00" * 30):
            self.assertIsNone(palazzi.misure_immagine(dati))

    def test_una_foto_senza_misure_dalla_pagina_ha_quelle_vere(self):
        aiuti.db_nuovo("misure-m12")
        a = db.insert("courses", {"name": "Analisi"})
        p = palazzi.create_palace({"title": "Casa", "course_id": a["id"]})
        rid = p["rooms"][0]["id"]
        room, _ = palazzi.set_room_photo(rid, self.avif(3000, 2000), ("avif", "image/avif"))             # nessuna misura dalla pagina
        self.assertEqual((room["width"], room["height"]), (3000, 2000))
        room, _ = palazzi.set_room_photo(rid, self.png(900, 900), ("png", "image/png"), "1600", "1000")  # la pagina sbaglia: contano i byte
        self.assertEqual((room["width"], room["height"]), (900, 900))
        room, _ = palazzi.set_room_photo(rid, b"\x89PNG\r\n\x1a\n", ("png", "image/png"), "1600", "1000")  # byte illeggibili: valgono quelle della pagina
        self.assertEqual((room["width"], room["height"]), (1600, 1000))


if __name__ == "__main__":
    unittest.main()
