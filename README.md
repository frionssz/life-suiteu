# Life Suite

Una web app personale per organizzare giornata, agenda e studio universitario, con un assistente AI integrato. Gira **interamente in locale** sul tuo computer: niente account, niente server su internet, i dati restano sul tuo disco.

## Cosa fa

| Pagina | Contenuto |
| --- | --- |
| **Suite** | Stato della giornata, materie, meteo, programma di oggi, attività, obiettivi |
| **Agenda** | Calendario mese, settimana e giorno, eventi collegabili agli esami |
| **Studio AI** | Una pagina per ogni esame con argomenti, materiali (anche in cartelle), link, mappe concettuali e tutor AI |

Inoltre: assistente AI, export in PDF, timer di studio, temi chiaro e scuro, backup automatici giornalieri, cestino recuperabile, installabile come app (PWA).

## Requisiti

- **Python 3.10 o superiore**
- **macOS** consigliato: gli script `.command` e l'avvio automatico sono pensati per Mac. Il server funziona anche su Linux e Windows avviandolo a mano
- **Google Chrome** (o Edge, Brave, Chromium) per l'export in PDF
- Per l'AI, almeno uno tra:
  - **Claude Code** installato e collegato a un piano Claude
  - una **API key Anthropic** (a consumo)
  - **Ollama** con un modello scaricato (gratis, offline)

## Avvio

### Su Mac

1. Doppio clic su `avvia.command`. La prima volta crea l'ambiente Python e installa le dipendenze
2. Si apre il browser su `http://localhost:8790`

Per tenerla sempre accesa: doppio clic su `avvio-automatico-attiva.command` (per toglierla, `avvio-automatico-disattiva.command`).

### A mano (qualsiasi sistema)

```bash
python3 -m venv .venv
source .venv/bin/activate        # su Windows: .venv\Scripts\activate
pip install -r requirements.txt
python server.py
```

Poi apri `http://localhost:8790`.

### Opzioni

| Variabile | Default | A cosa serve |
| --- | --- | --- |
| `PORT` | `8790` | Porta del server |
| `HOST` | `0.0.0.0` | Indirizzo di ascolto (`127.0.0.1` per solo questo computer) |
| `LS_DATA_DIR` | `./data` | Cartella dei dati |

## Dati e privacy

Tutti i dati stanno nella cartella `data/`, creata al primo avvio: database SQLite, file caricati, backup e cestino. La cartella è esclusa da git tramite `.gitignore`, quindi **non finisce mai nel repository**.

Dagli altri dispositivi della rete di casa si accede solo dopo aver impostato un PIN (Impostazioni, PIN e sicurezza).

## Struttura

```
server.py      server HTTP, PIN, meteo, file, API
db.py          database SQLite, backup, export e import
ai.py          Claude Code, API Anthropic, Ollama, prompt di assistente e tutor
pdf.py         export PDF tramite Chrome senza interfaccia
static/        interfaccia (HTML, CSS, JavaScript senza framework)
docs/          guida completa al funzionamento
```

La spiegazione dettagliata è in [`docs/Come-funziona-la-Life-Suite.md`](docs/Come-funziona-la-Life-Suite.md).

## Licenze

Codice sotto licenza MIT (vedi `LICENSE`). Librerie incluse in `static/vendor/`: KaTeX e Plotly.js, entrambe MIT.
