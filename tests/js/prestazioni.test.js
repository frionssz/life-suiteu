// Prestazioni dell'interfaccia (I14): l'elenco dei palazzi non si riscarica a ogni ridisegno, «Mostra altre» aggiunge solo
// le righe nuove senza rifare quelle già a schermo
import { prova, uguale, vero } from './prova.js';
import { api } from '/js/store.js';

// un fetch finto che conta le richieste per indirizzo e risponde con il JSON dato
function finto(risposte) {
  const vero = window.fetch, conteggio = {};
  window.fetch = (url, o = {}) => {
    const u = String(url).replace(/^.*\/api\//, '');
    const chiave = Object.keys(risposte).find(k => u.startsWith(k));
    if (!chiave) return vero(url, o);
    conteggio[chiave] = (conteggio[chiave] || 0) + 1;
    const r = typeof risposte[chiave] === 'function' ? risposte[chiave](u, o) : risposte[chiave];
    return Promise.resolve(new Response(JSON.stringify(r), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
  return { conteggio, ripristina: () => { window.fetch = vero; } };
}
const pausa = ms => new Promise(r => setTimeout(r, ms));

prova('palazzi: l\'elenco non si riscarica a ogni ridisegno, ma sì dopo una scrittura (I14)', async () => {
  const { mountPalaces } = await import('/js/palazzi.js');
  const f = finto({ 'memoria/palazzi': [{ id: 'p1', title: 'Casa', course_id: null, n_stanze: 2, n_postazioni: 5, n_schede: 3, da_fare: 0, copertina: null }], 'prova/scrittura': { ok: true } });
  const root = document.createElement('div');
  document.body.appendChild(root);
  try {
    await mountPalaces(root);
    uguale(f.conteggio['memoria/palazzi'], 1, 'prima richiesta');
    vero(root.textContent.includes('Casa'), 'elenco non disegnato');
    // altri ridisegni di seguito, anche contemporanei: nessuna richiesta in più
    await Promise.all([mountPalaces(root), mountPalaces(root)]);
    await mountPalaces(root);
    uguale(f.conteggio['memoria/palazzi'], 1, 'richieste dopo tre ridisegni');
    vero(root.textContent.includes('Casa'), 'elenco sparito al ridisegno');
    // una scrittura (qualunque) invalida la copia
    await api('prova/scrittura', { method: 'POST', body: {} });
    await mountPalaces(root);
    uguale(f.conteggio['memoria/palazzi'], 2, 'dopo una scrittura si riscarica');
  } finally { f.ripristina(); root.remove(); }
});

prova('schede: «Mostra altre» aggiunge solo le righe nuove, quelle già a schermo restano gli stessi elementi (I14)', async () => {
  const { mountCardList, cardListHTML } = await import('/js/memoria.js');
  const carta = i => ({ id: 'c' + i, title: 'Scheda ' + i, essence: 'Essenza ' + i, kind: 'concetto', status: 'nuova', tags: [], course_id: null, topic_id: null, n_links: 0 });
  const TOT = 130;
  const f = finto({
    'memoria/cards': (u) => { const off = +(new URLSearchParams(u.split('?')[1]).get('offset') || 0); return { items: Array.from({ length: Math.min(100, TOT - off) }, (_, i) => carta(off + i)), total: TOT }; },
    'memoria/tags': [],
  });
  const root = document.createElement('div');
  root.innerHTML = cardListHTML('prestazioni-test');
  document.body.appendChild(root);
  try {
    mountCardList(root.firstElementChild, { courseId: 'prestazioni-test' });
    const righe = () => root.querySelectorAll('.sk-row');
    for (let i = 0; i < 100 && righe().length < 100; i++) await pausa(50);
    uguale(righe().length, 100, 'prime righe');
    const prima = righe()[0], decima = righe()[10];
    prima.__segno = 'io';
    root.querySelector('[data-skmore]').click();
    for (let i = 0; i < 100 && righe().length < TOT; i++) await pausa(50);
    uguale(righe().length, TOT, 'righe dopo «Mostra altre»');
    vero(righe()[0] === prima && righe()[10] === decima && prima.__segno === 'io', 'le righe già a schermo sono state rifatte');
    vero(!root.querySelector('[data-skmore]'), 'il pulsante doveva sparire: non resta niente da mostrare');
    uguale(righe()[TOT - 1].textContent.includes('Scheda ' + (TOT - 1)), true, 'ultima riga');
  } finally { f.ripristina(); root.remove(); }
});
