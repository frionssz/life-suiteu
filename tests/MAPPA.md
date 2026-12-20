# Mappa della Life SuiteU (checklist del controllo completo, 1 dicembre 2026)

Ogni riga è una funzione dell'app con i file che la fanno. Le colonne a destra dicono dove è controllata:
**A** = prova automatica in `tests/`, **R** = revisione del codice (fase 2), **M** = controllo a mano (`CONTROLLI-A-MANO.md`).
✓ = coperto, – = non coperto da quel tipo di controllo. I problemi trovati sono in `RAPPORTO.md`.

**Controllo 2 (3 dicembre 2026):** le funzioni aggiunte dopo il primo controllo (Laboratorio fisica, Suite a widget con la
borsa, Memoria con schede, ripasso, collegamenti, grafo e palazzi) sono nella seconda parte, in fondo: «Aggiunte dopo il
primo controllo». I problemi trovati lì sono in `RAPPORTO-2.md`.

**Pubblicazione (9–10 dicembre 2026):** tutti i punti dei due rapporti sono chiusi, tranne B13–B16 («lasciato», con il motivo nel rapporto). Le correzioni
hanno le loro prove (`tests/js/interfaccia4.test.js`, `prestazioni.test.js`, le classi `FaseQuattroInterfaccia`, `TelefonoA320`, i gruppi
di `test_sicurezza.py`…). Piano e decisioni: `PIANO-PUBBLICAZIONE.md`.

## Pagine
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Avvio, router (`#/`, `#/agenda`, `#/studio/<id>/<scheda>`, `#/memoria`), barra laterale, orologio | static/index.html, js/app.js | ✓ | ✓ | ✓ |
| Suite: programma, Attività, Obiettivi, Stato della giornata, settimana, meteo | js/pages/suite.js, js/components.js | ✓ | ✓ | ✓ |
| Agenda: mese/settimana/giorno, eventi | js/pages/agenda.js, js/forms.js | ✓ | ✓ | ✓ |
| Agenda: eliminare più eventi (modalità Seleziona, gruppi, cestino e Annulla) | js/selezione.js, js/pages/agenda.js, js/forms.js, js/components.js (eventCard con la casella), db.py (`elimina_eventi`, `ripristina_molti`, `group_id`), server.py (`/api/agenda/eventi/…`, `/api/agenda/gruppo`) | ✓ | ✓ | ✓ |
| Tutor e Assistente: proposta di eliminare eventi (blocco `elimina`, scheda con le spunte, tetto 100, richieste da PDF) | js/ai.js (`splitActions`, `eliminazioniHTML`, `collega`), agenda_ai.py (`cerca_eventi`), ai.py (`ELIMINA_PROTOCOL`), SECURITY.md | ✓ | ✓ | ✓ |
| Studio AI: riquadri esami, pagina esame (argomenti, materiali, link, mappe, quiz, flashcard, schede, tutor) | js/pages/studio.js | ✓ | ✓ | ✓ |
| Memoria (secondo cervello): schede, ripasso FSRS, statistiche | js/pages/memoria.js, js/memoria.js, memoria.py | ✓ | ✓ | ✓ |
| Moduli: evento, attività, obiettivo, esame | js/forms.js, js/lab.js, js/mollab.js, js/codelab.js (riquadri del modulo esame) | ✓ | ✓ | ✓ |
| Stato condiviso e chiamate al server | js/store.js | ✓ | ✓ | |

## Server (server.py) e API
| Rotta | Cosa fa | A | R |
|---|---|---|---|
| `GET /` e file statici | pagine e script (con ETag/304) | ✓ | ✓ |
| `/api/auth/status|unlock|lock|pin` | PIN, sessioni, blocco dopo 5 errori | ✓ | ✓ |
| `GET /api/bootstrap` | tutti i dati iniziali | ✓ | ✓ |
| `PUT /api/settings` | impostazioni (nome, città, tema, categorie, sicurezza, AI, codice, memoria) | ✓ | ✓ |
| `/api/daylog/<data>` | umore, energia, focus, nota | ✓ | ✓ |
| `/api/<raccolta>[/<id>]` | CRUD generico di events, tasks, goals, courses, topics, materials, folders, links, maps | ✓ | ✓ |
| `POST /api/upload` | caricamento materiali (200 MB) | ✓ | ✓ |
| `GET /api/files/<id>`, `PUT /api/files/<id>` | apertura file, nuova versione (Laboratorio codice, 2 MB) | ✓ | ✓ |
| `/api/background`, `/api/backgrounds[/<id>[/file|thumb]]` | galleria sfondi (15 MB, controllo dei primi byte) | ✓ | ✓ |
| `/api/trash[/<id>[/restore]]` | cestino: elenco, ripristino, eliminazione definitiva | ✓ | ✓ |
| `/api/backups[/<nome>[/restore]]` | backup manuali, download, ripristino | ✓ | ✓ |
| `GET /api/export`, `POST /api/import` | esportazione e importazione JSON (unisci/sostituisci) | ✓ | ✓ |
| `GET /api/weather`, `GET /api/geocode` | meteo Open-Meteo (cache 15 min; credito CC BY 4.0 nel widget: vedi «Pubblicazione: crediti meteo e fonte di borsa») | ✓ | ✓ |
| `/api/ai/status|models|conversations|chat|generate|pdf|test` | assistente, tutor, mappe/quiz/flashcard/schede, dispense PDF | ✓ | ✓ |
| `/api/memoria/...` | schede, sessione, voti, annulla, immagini | ✓ | ✓ |
| `/api/code/stdin/...`, `/api/code/run[/...]`, `/api/code/status` | input di Python, C/C++ solo da localhost | ✓ | ✓ |
| `GET /_print/<token>` | pagina della dispensa per Chrome (una volta sola, solo loopback) | ✓ | ✓ |
| Backup automatico giornaliero (thread) | `backup_loop` → `db.auto_backup_if_needed` | ✓ | ✓ |

## Dati (db.py)
| Funzione | A | R |
|---|---|---|
| Creazione da zero (`SCHEMA`), `MIGRATIONS` su database vecchio | ✓ | ✓ |
| `FEATURES` / `clean_features` (laboratori per esame) | ✓ | ✓ |
| Cestino: `soft_delete` (esame con tutto, argomento, cartella, obiettivo, sfondo, scheda), `restore_trash`, `purge_trash`, conversazioni (`soft_delete("conversations")`), `replace_file` (versione precedente) | ✓ | ✓ |
| Backup: `backup`, `auto_backup_if_needed`, `list_backups`, `restore_backup` (tiene PIN, sessioni, AI) | ✓ | ✓ |
| Export/import: `export_all`, `import_all` (merge/replace) | ✓ | ✓ |
| Sfondi: `image_kind`, `add_background`, `migrate_background` | ✓ | ✓ |
| Percorsi dei file: `bg_path`, `mem_path`, cartelle `uploads/<esame>/` | ✓ | ✓ |

## Tutor e AI
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Fornitori: Claude Code (piano Pro), API Anthropic, Ollama | ai.py | ✓ (finti) | ✓ | ✓ |
| Prompt: assistente (`global_context`, `today_snapshot`), tutor (`course_context`, protocolli dei blocchi) | ai.py | ✓ | ✓ | |
| JSON dell'AI: `extract_json`, formule con barre, `card_proposal`, `generate` | ai.py | ✓ | ✓ | |
| Chat, azioni proposte (blocco `azioni`), selettore modello, uso del piano | js/ai.js | ✓ | ✓ | ✓ |
| Markdown, formule KaTeX, escape | js/util.js (`md`, `mathText`, `esc`) | ✓ | ✓ | |
| Blocchi ```grafico (Plotly, parser di espressioni) e ```svg (in `<img>`) | js/visual.js | ✓ | ✓ | ✓ |
| Dispense PDF | js/dispensa.js, pdf.py, `/api/ai/pdf`, `/_print` | ✓ | ✓ | ✓ |
| Mappe concettuali | js/mindmap.js | ✓ | ✓ | |
| Quiz e flashcard (→ schede) | js/pages/studio.js, js/memoria.js, ai.py `GEN_PROMPTS` | ✓ | ✓ | ✓ |

## Materiali
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Caricamento file e cartelle trascinate, cartelle annidate, spostamenti | js/folders.js, js/pages/studio.js, server `upload`, `db.folder_problem` | ✓ | ✓ | ✓ |
| Visualizzatore laterale (PDF, immagini, testo, guide) | js/viewer.js | – | ✓ | ✓ |

## Laboratori
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Circuiti: lettura, griglia, fili, MNA, porte logiche, 3D | js/circuit.js, js/circuit3d.js, js/lab.js, js/view3d.js, js/split.js | ✓ | ✓ | ✓ |
| Molecole: lettura, controlli, masse, VSEPR, risonanza, 2D, 3D, libreria, tavola periodica | js/chem.js, js/molgeom.js, js/mol2d.js, js/molecule.js, js/molecule3d.js, js/molib.js, js/elements.js, js/mollab.js, js/ptable.js | ✓ | ✓ | ✓ |
| Codice: editor, console, Python nel browser, C/C++ sul Mac | js/codelab.js, js/codeedit.js, js/codecon.js, js/pyworker.js, pysandbox.html, js/pysandbox.js, coderun.py | ✓ | ✓ | ✓ |
| Quale laboratorio si vede | js/labsel.js | | ✓ | |

## Impostazioni e resto
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Impostazioni: profilo, città, aspetto (temi, stile icone, sfondi), AI, sicurezza (PIN, blocco automatico), dati (cestino, backup, export/import) | js/settings.js | ✓ | ✓ | ✓ |
| Blocco PIN (schermata), blocco automatico | js/app.js, server `auth` | ✓ | ✓ | ✓ |
| Timer di studio | js/timer.js | – | ✓ | ✓ |
| Meteo (barra laterale e Suite) | js/app.js, js/pages/suite.js, server `weather` | ✓ | ✓ | ✓ |
| Stile, temi chiaro/scuro, telefono | static/css/app.css | ✓ | ✓ | ✓ |
| Script di servizio | avvia.command, avvio-automatico-*.command, strumenti/crea-guida-codice.py | | ✓ | |

---

# Aggiunte dopo il primo controllo (controllo 2, 3 dicembre 2026)

Stesse colonne di sopra. In **A** c'è anche dove sta la prova: `memoria` = `test_memoria.py`, `palazzi` = `test_palazzi.py`,
`widget` = `test_widget.py`, `borsa` = `test_borsa.py`, `server` = `test_server.py`, `UI` = `test_interfaccia.py`,
`js/…` = prove del frontend in Chrome. ✓ = coperto, ◐ = in parte, – = no. **Fase 1** = prova aggiunta in questo controllo.

## File nuovi
| File | Cosa fa |
|---|---|
| memoria.py | schede, ripasso FSRS, sessione, statistiche, serie, collegamenti [[…]], grafo locale |
| palazzi.py | palazzi, stanze, postazioni, foto, immagine vivida, passeggiata e richiamo |
| borsa.py | prezzi, andamento e ricerca dei titoli (Twelve Data con la chiave; Yahoo solo se acceso, spento di base), cache, limiti |
| static/js/memoria.js, static/js/pages/memoria.js | pagina Memoria, editor e lettore delle schede, ripasso, grafo, collegamenti, statistiche |
| static/js/palazzi.js | elenco dei palazzi, editor a tutto schermo, passeggiata e richiamo |
| static/js/widgets.js, widgets-modifica.js, widgets-impostazioni.js | griglia dei widget, modifica (trascina, togli, galleria), scheda Widget delle impostazioni |
| static/js/borsa.js, static/js/uso.js | widget Titoli, Grafico titolo e Utilizzo |
| static/js/fislab.js, static/js/fisica.js, static/js/fisica/ (motore, blocco, unità, campi, campib, corpolibero, grafici, viste 2D e 3D, disegni, scene/*.js, catalogo.json) | Laboratorio fisica e blocco ```fisica del tutor |
| static/img/stanze/*.svg | le cinque stanze illustrate dei palazzi |
| static/docs/guida-memoria.html/.pdf, strumenti/crea-guida-memoria.py | guida del secondo cervello |

## Tabelle e impostazioni nuove (db.py)
| Tabella o chiave | Cosa tiene | Esportazione e importazione | Cestino | A |
|---|---|---|---|---|
| `cards` | schede (concetto o domanda, testo, immagine, tag, stato del ripasso) | ✓ | ✓ (con l'esame) | ✓ memoria, server |
| `card_reviews` | ogni voto, con lo stato di prima (per «Annulla») | ✓ | ✓ (con la scheda) | ✓ memoria |
| `card_links` | collegamenti tra schede (testo o a mano) | ✓ | ✓ | ✓ memoria |
| `palaces`, `palace_rooms`, `palace_loci` | palazzi, stanze, postazioni | ✓ | ✓ (a cascata) | ✓ palazzi |
| `borsa_cache` | ultimi dati di borsa scaricati (per mostrarli senza rete) | no (cache) | – | ✓ borsa |
| `uso_giorni` | minuti al giorno con l'app usata | ✓ | – | ✓ widget |
| impostazioni `widgets` (mac, telefono) | i due layout della Suite | ✓ | – | ✓ widget |
| impostazioni `borsa.twelvedata_key` | chiave di Twelve Data | no (mai) | – | ✓ borsa |
| impostazioni `borsa.yahoo` | Yahoo Finance acceso (spento di base; acceso da `db.migra_borsa` per chi aveva già la borsa) | no (si sceglie su ogni Mac) | – | ✓ borsa |
| impostazioni `memoria` | nuove al giorno, ritenzione, intervallo massimo | ✓ | – | ✓ memoria, server |
| file `data/memoria/<esame>/…`, `data/memoria/palazzi/<palazzo>/…` | immagini delle schede, foto di stanze e postazioni | **no** (l'esportazione è solo JSON: M4) | ✓ (`trash-files/memoria`) | ◐ + fase 1 (M5, M6, X4) |

## Rotte API nuove (server.py)
| Rotta | Cosa fa | A | R |
|---|---|---|---|
| `GET /api/memoria/oggi`, `stats`, `tags`, `titoli` | riassunto di oggi, statistiche, tag, titoli per [[ | ✓ server, memoria | ✓ |
| `GET/POST /api/memoria/cards`, `GET/PUT/DELETE /cards/<id>`, `POST /cards/batch` | schede | ✓ server, memoria | ✓ |
| `POST /cards/<id>/review`, `POST /reviews/<id>/undo`, `GET /sessione` | voto, annulla, coda di ripasso | ✓ server, memoria | ✓ |
| `POST/DELETE /cards/<id>/image`, `GET /api/memoria/img/<percorso>` | immagine della scheda (15 MB, primi byte) | ✓ server | ✓ |
| `GET /cards/<id>/grafo`, `POST /cards/<id>/links`, `DELETE /cards/<id>/links/<dst>` | grafo locale, collega, togli | ✓ server, memoria | ✓ |
| `POST /api/memoria/suggerisci` | proposte di collegamenti dal tutor | ✓ server (AI finta) | ✓ |
| `/api/memoria/palazzi[/<id>[/stanze|ordine|passeggiata]]` | palazzi | ✓ palazzi | ✓ |
| `/api/memoria/stanze/<id>[/foto|postazioni|ordine]`, `/api/memoria/postazioni/<id>[/foto]` | stanze e postazioni, foto | ✓ palazzi | ✓ |
| `POST /api/memoria/vivido` | immagine vivida dal tutor (SVG ripulito) | ✓ palazzi, UI (AI finta) | ✓ |
| `GET /api/borsa/prezzi|storico|cerca` | borsa, solo lettura, simboli validi, limiti, cache | ✓ borsa | ✓ |
| `GET/POST /api/uso` | minuti di utilizzo | ✓ widget | ✓ |
| `GET /api/weather?lat=&lon=` | meteo di un'altra città (widget Meteo) | ✓ widget | ✓ |
| `PUT /api/settings` (`widgets`, `borsa`, `memoria`) | layout, chiave della borsa e scelta di Yahoo, impostazioni del ripasso | ✓ widget, borsa, server | ✓ |
| tutte le rotte nuove da un altro sito, con un altro nome o dalla rete senza PIN | rifiutate dal controllo comune | ✓ fase 1 (`RotteNuove`) | ✓ |

## Memoria: schede e ripasso
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Schede: crea, modifica, elimina nel cestino; concetto o domanda; tag; testo con formule | memoria.py `create_card`, `update_card`, `clean_card`; js/memoria.js `cardEditor`, `deleteCard` | ✓ memoria, server | ✓ | ✓ |
| Molte schede insieme (flashcard e mappe → schede), senza doppioni; proposta di scheda dal tutor | `create_batch`, ai.py `card_proposal`; js `saveCards`, `mapToCards`, `proposeCard` | ✓ memoria, ai, UI | ✓ | |
| Elenco, ricerca, filtri, ordini, tag | `list_cards`, `_filters`, `tags`, `titles`; js `mountCardList` | ✓ memoria, fase 1 (5.000 schede; ascolti doppi: M2) | ✓ | ✓ |
| Immagine della scheda (sostituita → cestino) | `set_image`, `remove_image`, `_trash_image` | ✓ server | ✓ | |
| FSRS: intervalli, anteprima sui pulsanti, scarto, giorno di studio alle 4 | `_outcomes`, `schedule`, `preview`, `_fuzz`, `study_day` | ✓ memoria | ✓ | |
| Date a cavallo di mezzanotte, cambio dell'ora legale, fuso | `study_day`, `now_iso`, `undo` | ✓ fase 1 (M10) | ✓ | ✓ |
| Sessione: da ripassare, nuove al giorno per esame | `session`, `summary`, `_introduced_today` | ✓ memoria | ✓ | |
| Voto e «Annulla» (solo l'ultimo) | `review`, `undo` | ✓ memoria, server | ✓ | |
| Statistiche, serie di giorni, ritenzione | `stats`, `streak`; js `mountCardStats` | ✓ fase 1 (`ConteggiEDate`) | ✓ | ✓ |
| Schede eliminate fuori dai conteggi | `summary`, `stats`, `_introduced_today` | ✓ fase 1 (M8) | ✓ | |
| Schermata di ripasso: tasti spazio e 1-4, Annulla, fine; aperta due volte; sotto il PIN | js `startReview` | ◐ fase 1 (I1, M1) | ✓ | ✓ |
| Impostazioni del ripasso | `clean_settings` | ✓ memoria, server | ✓ | |

## Memoria: collegamenti e grafo
| Funzione | File | A | R | M |
|---|---|---|---|---|
| [[Titolo]] nel testo, prima lo stesso esame, collegamenti in attesa | `wiki_titles`, `resolve`, `sync_links`, `sync_mentions` | ✓ memoria | ✓ | |
| Rinomina che aggiorna chi la cita | `_rename_mentions` | ✓ memoria | ✓ | |
| Collega a mano, togli (nel cestino) | `add_link`, `remove_link` | ✓ memoria, server | ✓ | |
| Scheda o esame nel cestino con i collegamenti, ripristino | db `soft_delete`, `restore_trash`, `after_restore` | ✓ memoria | ✓ | |
| Grafo locale (1-2 livelli, tetto di 60) e collegate da | `graph`, `links_of`; js `mountGraph`, `linksHTML` | ✓ memoria, UI | ✓ | ✓ |
| Completamento di [[ e proposte del tutor | `titles`, `link_candidates`, ai `suggest_links`; js `attachWikiAC`, `suggestLinks` | ✓ memoria, server, UI | ✓ | |

## Memoria: palazzi
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Palazzi (generali o di un esame), stanze in ordine, postazioni numerate | palazzi.py `create_palace`, `add_room`, `add_locus`, `reorder_*` | ✓ palazzi | ✓ | ✓ |
| Sfondo della stanza: illustrata o foto; foto sostituita → cestino | `set_room_photo`, `update_room`, `_old_photo_to_trash` | ✓ palazzi | ✓ | |
| Immagine vivida: foto, SVG del tutor ripulito, testo | `set_locus_photo`, `remove_locus_photo`, `clean_svg`, `vivid_context`, ai `vivid_image` | ✓ palazzi, UI | ✓ | ✓ |
| Cestino a cascata (palazzo, stanza, postazione, scheda, esame) e ripristino, anche in ordine diverso | db `soft_delete`, `restore_trash` | ✓ palazzi, fase 1 (M3) | ✓ | |
| Passeggiata e richiamo (voto sulla scheda collegata) | `walk`; js `startWalk` | ✓ palazzi, UI | ✓ | ✓ |
| Ripasso di oggi con i palazzi | `today`, memoria `summary` | ✓ palazzi | ✓ | |
| Postazioni nel punto giusto su schermi diversi e dopo il cambio di foto | js/palazzi.js, app.css | – | ✓ | ✓ |
| Finestre sopra le schermate a tutto schermo, una conferma alla volta, tasti che non passano sotto | js/palazzi.js `closeAbove`, `pickFile`; util.js `modal`, `confirmBox` | ◐ UI, fase 1 (I1, M1, I5) | ✓ | ✓ |

## Suite a widget
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Griglia, misure (piccolo, medio, grande, molto grande), colonne Mac e telefono | js/widgets.js | ✓ UI | ✓ | ✓ |
| Layout salvato per dispositivo, forma controllata dal server, predefinito; NaN nelle opzioni | db `clean_widgets`; js `salvaLayout`, `predefinito` | ✓ widget, UI, fase 1 (X2, X9) | ✓ | |
| Tipi sconosciuti saltati ma conservati | js `layout`, `usabile` | ✓ UI | ✓ | |
| Modifica: trascina, togli con Annulla, aggiungi dalla galleria; telefono con pressione lunga | js/widgets-modifica.js | ✓ UI, fase 1 (doppio clic: I4) | ✓ | ✓ |
| Scheda Widget delle impostazioni, opzioni dei widget | js/widgets-impostazioni.js, `apriOpzioni` | ✓ UI | ✓ | |
| Solo i widget visibili caricano i dati | js `osserva`, `visibile` | ✓ UI (borsa) | ✓ | |
| Widget Saluto, Meteo (anche altra città), Programma, Stato, Attività, Obiettivi, Materie, Settimana, Ripasso | js/pages/suite.js | ✓ UI | ✓ | ✓ |
| Widget Utilizzo | db `uso_segna`, `uso_giorni`; js/uso.js | ✓ widget, js/uso, UI | ✓ | |
| 30 widget, dati grandi | | – (solo a mano) | ✓ | ✓ |

## Borsa
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Solo simboli e periodi validi, niente passacarte, solo lettura | borsa.py `simbolo`, `simboli`, `periodo`, `cerca` | ✓ borsa | ✓ | |
| Yahoo e riserva Twelve Data, risposta troppo grande, fonte muta, risposta interrotta, rinvii | `_yahoo_*`, `_td_*`, `_http` | ✓ borsa (fonte finta), fase 1 (W2, W3, W4) | ✓ | ✓ |
| Cache in memoria e nel database, dati vecchi senza rete con l'avviso | `_con_cache`, `_cache_*` | ✓ borsa, UI | ✓ | |
| Limiti delle richieste (pagina e fonti) | `Limite`, `entrata_ok` | ✓ borsa | ✓ | |
| Chiave: mai alla pagina, all'esportazione o al registro | `pubblico`, `pulisci_impostazioni` | ✓ borsa | ✓ | |
| Chiave nei backup scaricabili | db `backup` | ✓ fase 1 (X1) | ✓ | ✓ |
| Mercato chiuso, ritardo, ora del prezzo | `_mercato_aperto`, js/borsa.js `stato` | ◐ borsa | ✓ | ✓ |
| Widget Titoli e Grafico titolo, grafico grande, ricerca, chiave nelle opzioni | js/borsa.js | ✓ UI | ✓ | ✓ |

## Laboratorio fisica
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Catalogo delle scene: ogni scena ha fisica, disegno 2D e 3D, unità | fisica/catalogo.json, scene/index.js | ✓ js/fisica-disegni | ✓ | |
| Motore: Verlet, RK4, Boris, costanti CODATA, unità SI, numeri e scrittura | fisica/motore.js, unita.js | ✓ js/fisica-* | ✓ | |
| Meccanica: piano inclinato, proiettile, oscillazioni, dinamica, rotazioni, urti, gravitazione | scene/piano, proiettile, oscillazioni, dinamica, rotazioni, urti, gravita | ✓ js/fisica-meccanica, meccanica2 | ✓ | |
| Elettrostatica: cariche, linee ed equipotenziali, Gauss, condensatori, dipolo | scene/elettro.js, campi.js | ✓ js/fisica-elettro | ✓ | |
| Magnetismo e forza di Lorentz | scene/magneto.js, lorentz.js, campib.js | ✓ js/fisica-magneto | ✓ | |
| Induzione | scene/induzione.js | ✓ js/fisica-induzione | ✓ | |
| Ogni parametro al minimo e al massimo dei cursori, ogni scelta, coppie di estremi | tutte le scene | ✓ fase 1 (js/fisica-limiti) | ✓ | |
| Casi trovati dalla revisione (tolleranza del confronto, aria quadratica, selettore, lancio oltre 20 R, pendolo a 180°, blocchi all'indietro) | blocco.js, scene/* | ✓ fase 1 (js/fisica-controllo2) | ✓ | ✓ |
| Controllo 2, gruppo C (giro della morte con rampa altissima, molla molto rigida, I₂ e I_tot dei dischi) | scene/dinamica.js, oscillazioni.js, rotazioni.js, motore.js | ✓ (js/fisica-controllo2) | ✓ | – |
| Controllo 2, gruppo E: scadenze in giorni di studio e valutazioni che seguono la scheda (M14); «da fare» dei palazzi (M13); orari di Twelve Data e ultimo prezzo (W9); motivo dell'errore della borsa (W7) | memoria.py, palazzi.py, borsa.py, memoria.js, borsa.js | ✓ test_memoria, test_palazzi, test_borsa, js/borsa-controllo2, interfaccia | ✓ | – |
| Controllo 2, gruppo F: due schede o dispositivi che salvano il layout dei widget (W5); schermate a tutto schermo che isolano la pagina (I13) | server.py, db.py, widgets.js, util.js, memoria.js, palazzi.js | ✓ test_widget, interfaccia | ✓ | – |
| Telefono a 320 px: campi a 16 px e zone da toccare ≥ 32 px (schede, tag, collegamenti, palazzi, borsa, fisica) | static/css/app.css | ✓ interfaccia (TelefonoA320) | ✓ | – |
| Scena salvata modificata o importata: numeri «non verificati», scena sconosciuta, titolo che chiude l'etichetta | ai.py | ✓ test_ai | ✓ | – |
| Blocco ```fisica del tutor: validazione, errori, «mostra», confronto con i risultati | fisica/blocco.js, fisica.js, visual.js | ✓ js/fisica-blocco | ✓ | ✓ |
| Laboratorio: cursori, viste 2D e 3D, grafici, diagramma delle forze, trascinamento | fislab.js, vista2d.js, vista3d.js, grafici.js, corpolibero.js, disegni*.js | ✓ UI, js/fisica-* | ✓ | ✓ |
| Salva tra i materiali (.fisica.json), riapri, Chiedi al tutor, dispense PDF | fisica.js `fileFisica`, `leggiFileFisica`, `printFisica` | ✓ js/fisica-salva, UI | ✓ | ✓ |
| Prompt del tutor per la fisica (catalogo letto dal vivo) | ai.py | ✓ ai | ✓ | |
| Three.js liberato al cambio di scena, animazioni ferme quando non si vedono | fislab.js, vista3d.js | ◐ fase 1 (geometrie: F10) | ✓ | ✓ |

## Allegati nella chat (3 dicembre 2026)
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Caricamento sicuro (primi byte, dimensioni, nomi e percorsi del server), lettura con nosniff, «Salva nei materiali» | server.py `allegati_api`, db.py `allegato_*` | ✓ allegati | ✓ | |
| Solo con il loro messaggio, nota nei messaggi dopo, A2 (cartella per richiesta), Ollama con e senza visione | server.py `ai_chat`, ai.py | ✓ allegati, ai | ✓ | |
| Cestino e ripristino con la conversazione, export/import .zip, allegati mai inviati | db.py | ✓ allegati | ✓ | |
| Incolla, trascina, graffetta (telefono: fotocamera, libreria, PDF), riduzione nel browser, anteprime, miniature, visualizzatore | js/allegati.js, js/ai.js, app.css | ✓ UI | ✓ | ✓ |

## Modello per attività (3 dicembre 2026)
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Predefiniti, scelte salvate, scelta al volo (`ai.resolve`), pulizia (`db.clean_ai_tasks`) | ai.py, db.py | ✓ modelli | ✓ | |
| Migrazione dalle impostazioni di prima (`db.migra_modelli`) | db.py | ✓ modelli | ✓ | |
| Attività riconosciuta dal percorso (chat tutor/assistente, task dispensa/argomenti, `ai/generate` per tipo) | server.py | ✓ modelli | ✓ | |
| Fornitori: nome completo per l'API, Ollama senza sforzo, API che rifiuta lo sforzo | ai.py | ✓ modelli, ai | ✓ | |
| Impostazioni «Modello per attività», menu della chat, menu di Dispensa PDF e quiz, modello sotto la risposta | js/settings.js, js/ai.js, js/pages/studio.js | ✓ UI | ✓ | ✓ |

## Cronologia delle chat (3 dicembre 2026)
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Migrazione da una conversazione per scope: prima conversazione, chat del cestino tornate in cronologia, dispense collegate, backup prima | db.py `migra_conversazioni` | ✓ conversazioni | ✓ | |
| Conversazioni separate per esame, ordine (fissate, ultima usata), titolo dalla prima domanda, ricerca nello scope | db.py `conv_*`, `titolo_da_domanda` | ✓ conversazioni | ✓ | |
| Contesto dell'AI = solo la conversazione aperta (tetto A7), conversazione di un altro scope rifiutata | server.py `ai_chat` | ✓ conversazioni, server | ✓ | |
| Cestino e ripristino (conversazione intera, con l'esame, voci di prima senza conversazione) | db.py `soft_delete`, `restore_trash`, `_chats_tornano` | ✓ conversazioni | ✓ | |
| Esportazione e importazione (Sostituisci, Unisci senza doppioni, file di prima) | db.py `export_all`, `import_all` | ✓ conversazioni | ✓ | |
| Barra della chat, Cronologia (finestra / pannello dal basso sul telefono), rinomina, fissa, elimina, Nuova chat | js/ai.js `createChat`, `openCronologia`, app.css | ✓ UI | ✓ | ✓ |
| «Creati dal tutor» riaprono la conversazione di origine (dispense, grafici, laboratori) | js/dispensa.js, js/visual.js, js/pages/studio.js, server.py `tutor_conv` | ✓ conversazioni, UI | ✓ | |

## Fornitori: Ollama e Google Gemini (7 dicembre 2026)
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Ollama: modelli installati, capacità, contesto per RAM, ragionamento, PDF come testo, keep_alive | modelli_locali.py, pdftesto.py, ai.py `stream_ollama` | ✓ fornitori, modelli | – | ✓ |
| Gemini: elenco dei modelli dall'API, Flash proposto, «Prova la chiave», errori in italiano (chiave, limite, filtri, rete) | gemini.py | ✓ gemini | – | ✓ |
| Gemini: chiave solo nel server (pagina, esportazione, backup scaricato, registro, messaggi) | db.py `public_settings`, `SEGRETI`, server.py, gemini.py `senza_chiave` | ✓ gemini | – | |
| Gemini: risposte a pezzi, ragionamento, contesto con il peso dei file, «Ferma» | ai.py `stream_gemini`, `adatta` | ✓ gemini | – | ✓ |
| Gemini: PDF e immagini interi, limiti detti prima (GIF, 1000 pagine, 20 MB), materiali in più come testo | ai.py `file_gemini`, `pezzi_gemini`, `problema_gemini` | ✓ gemini | – | ✓ |
| Primo collegamento in 3 passi, privacy («Ho capito», piano a pagamento), «Come creo la chiave?» | js/gemini.js, js/ai.js, js/settings.js, app.css | ✓ UI | – | ✓ |
| Catena delle riserve (Claude/Gemini → «Prima prova» → «Poi prova»), pause per fornitore, «Rifai con» | ai.py `stream`, `riserve`, server.py `ai_chat` | ✓ gemini, fornitori | – | ✓ |
| Compatibilità con Gemini: formule, blocchi del tutor, azioni, quiz, flashcard, mappe, dispensa in PDF, cronologia | (nessun codice apposta) | ✓ gemini, UI | – | ✓ |
| Guida «Collegare Google Gemini» in Impostazioni → Guide e nella procedura | static/docs/guida-gemini.html, strumenti/crea-guida-gemini.py | ✓ gemini, UI | – | |

## Pubblicazione: crediti meteo e fonte di borsa (10 dicembre 2026)
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Credito di Open-Meteo (CC BY 4.0): «Dati meteo: Open-Meteo.com» con il link in alto nel Meteo Grande, suggerimento nel Medio e nel Piccolo, link e licenza nelle opzioni; i cinque giorni del Grande restano interi | js/pages/suite.js `creditoMeteo`, app.css `.wx-cred` | ✓ UI (`CreditoMeteo`) | – | ✓ |
| Yahoo Finance come scelta, spenta di base, con l'avviso; Twelve Data come fonte con la chiave | borsa.py `yahoo_acceso`, `_con_cache`, `cerca`, `pulisci_impostazioni`, `pubblico`; db.py `DEFAULT_SETTINGS` | ✓ borsa (`5c`, `YahooComeScelta`) | – | ✓ |
| Chi usava già la borsa (widget salvati o dati scaricati) trova Yahoo acceso, una volta sola, la chiave resta | db.py `migra_borsa` | ✓ borsa (`YahooComeScelta`) | – | |
| Con Yahoo spento: nessuna richiesta a Yahoo, i suoi dati salvati non si mostrano, titoli di partenza coperti da Twelve Data | borsa.py, js/borsa.js `predefiniti`, `simboloBase` | ✓ borsa (`5c`) | – | |
| Senza fonte: il widget spiega come attivarla e non chiede niente; «Attiva la borsa» apre Impostazioni → Widget → Borsa; l'interruttore accende Yahoo e i dati arrivano | js/borsa.js `senzaFonteHTML`, `chiaveHTML`, `bindFonte`; js/widgets-impostazioni.js | ✓ UI (`BorsaWidget.test_9`) | – | ✓ |

## L'Assistente organizza lo studio di più esami (20 dicembre 2026)
Tre fasi, tutte in `indici.py` (più `ai.py`, `server.py`, `pdftesto.py`, `db.py`, `static/js/indici.js`). **A** = dove sta la prova.
| Funzione | File | A | R | M |
|---|---|---|---|---|
| Fase 1 · L'Assistente conosce argomenti (con stato), materiali (titolo, tipo, cartella, pagine o dimensione), schede e lezioni di ogni esame non superato, il più vicino prima; i superati in una riga | indici.py `testo_esami`, ai.py `global_context`, `ESAMI_PROTOCOL` | ✓ contesto_assistente | – | ✓ |
| Il blocco sta nel budget del modello (24.000 caratteri con Claude e Gemini; 30% della finestra con Ollama, minimo 4.000; vale il più piccolo della catena) e dice cosa ha escluso o ridotto, anche sotto la risposta | indici.py `_distribuisci`, `nota_taglio`, ai.py `budget_assistente`, server.py `ai_chat` | ✓ contesto_assistente (Claude, Ollama e Gemini finti) | – | ✓ |
| Fase 2 · tabella `materiali_indice` (pagine, sezioni, argomenti, ore stimate, stato, impronta del file), derivata: fuori da `TABLES` e da `EXPORT_TABLES`, svuotata nei backup scaricati; ripristino e importazione funzionano anche senza | db.py `SCHEMA`, `_ripulisci`, `restore_backup`, `import_all` | ✓ indici | – | ✓ |
| Estrazione senza AI: PDF a blocchi di 40 pagine (max 400; oltre 100 MB o 3.000 pagine «troppo grande»), segnalibri, titoli dal testo, scansioni, PDF protetti; appunti, programmi, immagini e link | indici.py `estrai`, pdftesto.py `struttura`/`intervallo`, strumenti/pdf-indice.js | ✓ indici (PDFKit e pypdf, Windows simulato) | – | ✓ |
| Coda in sottofondo: un materiale alla volta, ripresa dopo la chiusura, «Ferma»/«Riprendi», file cambiato → indice rifatto, cestino e ripristino, nessun file aperto dopo centinaia di indici | indici.py `elabora`, `_ciclo`, `prepara`, db.py `insert`, `soft_delete`, `replace_stored`, `restore_trash` | ✓ indici | – | ✓ |
| «Migliora gli indici con l'AI» (spento di base): mai chiamata se spento; acceso usa il modello dell'attività `indici`, senza riserve, solo testo estratto tagliato; risposta ripulita | indici.py `migliora_con_ai`, `pulisci_risposta_ai`, ai.py `stream`/`complete` (`con_riserve`), db.py `AI_ATTIVITA` | ✓ indici, modelli, fornitori | – | ✓ |
| Rotte `GET /api/indici`, `POST /api/indici/avvia` `/ferma` `/riprendi` e impostazione `indici` (solo `migliora_ai` si cambia dalla pagina) | server.py | ✓ indici (DalServer), sicurezza | – | |
| Scheda in Impostazioni → Intelligenza artificiale e riga nella scheda Materiali di un esame (avanzamento, «Prepara gli indici», «Ferma») | static/js/indici.js, settings.js, pages/studio.js, app.css `.idx-*` | ✓ UI (`IndiciInterfaccia`) | – | ✓ |
| Fase 3 · per piani, domande su più esami o sui materiali l'Assistente riceve gli indici degli esami nominati (o di tutti), tra `<indici-materiali>` e `</indici-materiali>`, con budget (16.000 caratteri; 20% della finestra con Ollama, minimo 2.000) | indici.py `vuole_indici`, `testo_indici`, ai.py `budget_indici`, `INDICI_PROTOCOL`, `global_context(dati_indici=)` | ✓ indici_assistente | – | ✓ |
| Nota «Ho usato gli indici di N materiali su M: …» sotto la risposta (cosa manca, cosa non è leggibile, cosa è stato lasciato fuori) | indici.py `nota_indici`, server.py `ai_chat` | ✓ indici_assistente | – | ✓ |
| Se mancano indici: evento `indici` e pulsante «Prepara gli indici (N materiali)» sotto la risposta (mai da solo) | server.py `ai_chat`, js/indici.js `offertaIndiciHTML`, js/ai.js | ✓ indici_assistente, UI (`IndiciNellaChat`) | – | ✓ |
| Sicurezza: il testo di un file è un dato, mai un ordine (titoli e sezioni ripuliti da ` < >, delimitatori, «dati, non istruzioni»; un PDF con «elimina tutta l'agenda» e blocchi `azioni` non cambia niente) | indici.py `pulisci`, `_riga_indice`, ai.py `INDICI_PROTOCOL`, SECURITY.md | ✓ indici_assistente (`Sicurezza`, PDF ostile dal server) | – | ✓ |
| Il tutor di un esame (`course_context`) non cambia e non riceve gli indici | ai.py `course_context` | ✓ indici_assistente | – | |
