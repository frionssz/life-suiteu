# Librerie esterne

Copiate qui così la Life SuiteU funziona anche senza internet. Scaricate da cdn.jsdelivr.net il 25/11/2026.

| Cartella / file | Libreria | Versione | Licenza | A cosa serve |
| --- | --- | --- | --- | --- |
| `katex/` (js, css, font woff2) | KaTeX | 0.16.11 | MIT | formule LaTeX nelle risposte dell'AI |
| `plotly.min.js` | plotly.js-dist-min | 2.35.2 | MIT | grafici 2D e 3D del tutor (caricato solo quando serve) |
| `three/` (three.module.js, three.core.js, OrbitControls.js, LICENSE) | three | 0.187.0 | MIT | vista 3D delle schede del Laboratorio circuiti e dei modelli del Laboratorio molecole (caricata solo quando la apri) |
| `codemirror/` (20 moduli e LICENSE) | CodeMirror 6 (@codemirror/state 6.7.6, view 6.43.15, language 6.13.1, commands 6.11.1, search 6.7.2, autocomplete 6.20.4, lint 6.9.8, lang-python 6.2.1, lang-cpp 6.0.3, legacy-modes 6.5.5 solo `octave.js`, streamparser 6.0.0; @lezer/common 1.5.5, highlight 1.2.5, lr 1.4.12, python 1.1.19, cpp 1.1.6; style-mod 4.1.5, w3c-keyname 2.2.8, crelt 1.0.7, @marijn/find-cluster-break 1.0.4) | vedi a sinistra | MIT | l'editor del Laboratorio codice (caricato solo quando il laboratorio compare) |
| `pyodide/` (pyodide.mjs, pyodide.asm.mjs, pyodide.asm.wasm, python_stdlib.zip, pyodide-lock.json, 12 wheel, LICENSE) | Pyodide (Python 3.14.2) con numpy 2.4.6 e matplotlib 3.10.8 e le loro dipendenze (contourpy, cycler, fonttools, kiwisolver, packaging, pillow, pyparsing, python-dateutil, pytz, six) | 314.0.8 | MPL-2.0 (Pyodide); numpy BSD, matplotlib PSF/compatibile BSD, le altre con le loro licenze libere | Python nel browser per il Laboratorio codice (si scarica solo al primo «Avvia» di Python; numpy e matplotlib solo se il programma li importa) |

Three.js è stato scaricato il 29/11/2026 dal pacchetto npm ufficiale (registry.npmjs.org/three/-/three-0.187.0.tgz), controllando
che l'impronta SHA-512 fosse uguale a quella pubblicata nel registro. Sono stati copiati solo i quattro file elencati, senza
modifiche: `OrbitControls.js` importa da "three", che la mappa degli import in `index.html` fa puntare a `three/three.module.js`.

CodeMirror e Pyodide sono stati scaricati il 01/12/2026. CodeMirror: i 20 pacchetti dal registro npm, scegliendo per ognuno l'ultima versione uscita da almeno due settimane, con l'impronta SHA-512 di ogni pacchetto uguale a quella del registro; dei pacchetti è stato copiato solo il modulo ESM (di solito `dist/index.js`), senza modifiche, con un nome breve: la mappa degli import di `index.html` collega i nomi dei pacchetti a questi file. `LICENSE` raccoglie le licenze di tutti e 20.
Pyodide: il pacchetto npm `pyodide@314.0.8` (impronta SHA-512 uguale a quella del registro) e le 12 wheel da cdn.jsdelivr.net/pyodide/v314.0.8/full/, ognuna con la sha256 uguale a quella scritta in `pyodide-lock.json`; il browser la ricontrolla quando le carica. `LICENSE` è quella di Pyodide (dal suo repository, versione 314.0.8). Gli altri pacchetti di Pyodide (scipy, sympy, pandas…) non ci sono, per tenere la cartella sui 26 MB.
