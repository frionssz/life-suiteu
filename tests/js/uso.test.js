// uso.js: il widget «Utilizzo» (scala dei livelli, durate, caselle dei giorni)
import { prova, uguale, vero, contiene, nonContiene, htmlSicuro } from './prova.js';
import { fmtDurata, riferimento, livello, utilizzoHTML, SETTIMANE } from '/js/uso.js';
import { TIPI } from '/js/widgets.js';

prova('fmtDurata: minuti e ore', () => {
  uguale(fmtDurata(0), '0 min'); uguale(fmtDurata(45), '45 min'); uguale(fmtDurata(60), '1 h');
  uguale(fmtDurata(72), '1 h 12 min'); uguale(fmtDurata(undefined), '0 min'); uguale(fmtDurata(-3), '0 min');
});

prova('livelli: rispetto al giorno più usato, ma almeno un\'ora', () => {
  uguale(riferimento({}), 60);
  uguale(riferimento({ a: 3 }), 60);                  // i primi giorni pochi minuti non sono «accesi»
  uguale(riferimento({ a: 30, b: 200 }), 200);
  uguale([0, 1, 14, 15, 30, 45, 60].map(m => livello(m, 60)), [0, 1, 1, 2, 3, 4, 4]);
  uguale(livello(3, riferimento({ a: 3 })), 1);
  uguale(livello(200, 200), 4);
});

prova('il widget: solo Medio, una volta sola', () => {
  const d = TIPI.utilizzo;
  vero(d, 'widget non registrato');
  uguale(d.misure, ['m']); uguale(d.unico, true);
});

prova('caselle: oggi segnato, giorni futuri vuoti, mesi e totale', () => {
  // mercoledì 2 dicembre 2026: la colonna di oggi ha lun 30 nov, mar 1 dic, mer 2 (oggi) e 4 giorni vuoti
  const html = utilizzoHTML({ oggi: '2026-12-02', giorni: { '2026-12-02': 72, '2026-12-01': 240, '2026-11-30': 10, '2026-10-01': 500 } }, '');
  htmlSicuro(html, 'widget utilizzo');
  const t = document.createElement('template'); t.innerHTML = html;
  const col = t.content.querySelectorAll('.uso-sett');
  uguale(col.length, SETTIMANE);
  const prima = col[0].querySelectorAll('.uso-c');
  uguale(prima.length, 7);
  uguale([...prima].map(c => c.classList.contains('vuota')), [false, false, false, true, true, true, true]);
  vero(prima[2].classList.contains('oggi'), 'oggi non segnato');
  uguale(t.content.querySelectorAll('.uso-c.oggi').length, 1);
  // il riferimento è il giorno più usato del periodo (500 min): 240 = livello 2, 72 = livello 1
  uguale([...prima].slice(0, 3).map(c => c.dataset.l), ['1', '2', '1']);
  contiene(prima[2].title, 'Mercoledì 2 dicembre · 1 h 12 min');
  contiene(col[0].querySelector('.uso-mese').textContent, 'dic');
  contiene(html, 'Oggi 1 h 12 min');
  contiene(html, 'Ultimi 30 giorni · <b>5 h 22 min</b>');          // 72 + 240 + 10 (il 1 ottobre è fuori)
  const tutte = [...t.content.querySelectorAll('.uso-c[data-uso]')];
  uguale(tutte.length, SETTIMANE * 7 - 4);
  uguale(tutte.filter(c => c.dataset.l === '4').length, 1);          // il 1 ottobre
});

prova('caselle: senza dati, primo giorno ed errore', () => {
  contiene(utilizzoHTML(null, ''), 'Carico…');
  nonContiene(utilizzoHTML(null, ''), 'Oggi ');
  contiene(utilizzoHTML({ oggi: '2026-12-02', giorni: {} }, ''), 'Si conta da oggi');
  const err = utilizzoHTML(null, '<img src=x onerror=alert(1)>');
  htmlSicuro(err, 'errore');
  contiene(err, 'Utilizzo non disponibile');
  // dati strani dal server: niente HTML, numeri non validi = nessun uso
  const strano = utilizzoHTML({ oggi: '2026-12-02', giorni: { '2026-12-02': '<b>x</b>', '2026-12-01': 'NaN' } }, '');
  htmlSicuro(strano, 'dati strani');
  contiene(strano, 'Oggi 0 min');
});
