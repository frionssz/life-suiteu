// chem.js: masse molari (pesi atomici IUPAC/CIAAW), forme VSEPR, numeri di ossidazione, risonanza, controlli
import { prova, uguale, vicino, vero, lancia } from './prova.js';
import { analizza, leggiFormula, hill } from '/js/chem.js';
import { LIBRERIA } from '/js/molib.js';
import { moleculeFile, readMoleculeFile } from '/js/molecule.js';

const LIB = Object.fromEntries(LIBRERIA.map(e => [e.k, e]));
const mol = k => { const { k: _, g, dove, ...m } = LIB[k]; return analizza(JSON.stringify(m)); };
const centrale = an => an.atoms.filter(a => a.e.s !== 'H').reduce((x, y) => (y.cov.length > x.cov.length ? y : x));

// masse molari di riferimento (g/mol, pesi atomici standard ridotti IUPAC 2021)
const MASSE = { acqua: 18.015, 'anidride-carbonica': 44.009, metano: 16.043, ammoniaca: 17.031, glucosio: 180.156,
  'cloruro-di-sodio': 58.44, 'acido-solforico': 98.07, benzene: 78.114, etanolo: 46.069, 'carbonato-di-calcio': 100.086 };

prova('masse molari', () => {
  for (const [k, m] of Object.entries(MASSE)) vicino(mol(k).massa.valore, m, 0.012, k);
});

prova('lo ione ha la massa degli elettroni in più', () => {
  const n = mol('nitrato');
  vicino(n.massa.valore, 62.004, 0.002, 'NO3−');
  uguale(n.carica, -1);
});

const FORME = { metano: 'tetraedrica', ammoniaca: 'piramidale trigonale', acqua: 'angolata', 'anidride-carbonica': 'lineare',
  'trifluoruro-di-boro': 'trigonale planare', 'esafluoruro-di-zolfo': 'ottaedrica', 'tetrafluoruro-di-xeno': 'planare quadrata',
  'pentacloruro-di-fosforo': 'bipiramidale trigonale', 'trifluoruro-di-cloro': 'a T', 'tetrafluoruro-di-zolfo': 'ad altalena',
  'difluoruro-di-xeno': 'lineare', 'cloruro-di-berillio': 'lineare', 'pentafluoruro-di-bromo': 'piramidale a base quadrata' };

prova('forme VSEPR dell\'atomo centrale', () => {
  for (const [k, f] of Object.entries(FORME)) uguale(centrale(mol(k)).vsepr.forma, f, k);
});

prova('ibridazione', () => {
  uguale(centrale(mol('metano')).vsepr.ibrido, 'sp³');
  uguale(centrale(mol('trifluoruro-di-boro')).vsepr.ibrido, 'sp²');
  uguale(centrale(mol('anidride-carbonica')).vsepr.ibrido, 'sp');
  uguale(centrale(mol('esafluoruro-di-zolfo')).vsepr.ibrido, 'sp³d²');
});

prova('numeri di ossidazione', () => {
  const ox = (k, s) => mol(k).atoms.find(a => a.e.s === s).ox;
  uguale(ox('acido-solforico', 'S'), 6, 'S in H2SO4');
  uguale(ox('ammoniaca', 'N'), -3, 'N in NH3');
  uguale(ox('permanganato-di-potassio', 'Mn'), 7, 'Mn in KMnO4');
  uguale(ox('acqua', 'O'), -2, 'O in H2O');
  uguale(ox('acqua-ossigenata', 'O'), -1, 'O in H2O2');
  uguale(ox('ossigeno', 'O'), 0, 'O2');
});

prova('formule limite di risonanza', () => {
  uguale(mol('nitrato').risonanza.forme.length, 3, 'NO3−');
  uguale(mol('carbonato').risonanza.forme.length, 3, 'CO3 2−');
  vero(mol('ozono').risonanza.forme.length >= 2, 'O3');
  vero(mol('benzene').aromatici?.length || mol('benzene').risonanza.forme.length >= 2, 'benzene');
});

prova('tutta la libreria è corretta per il controllo di chimica', () => {
  const rotte = LIBRERIA.filter(e => { try { return !mol(e.k).ok; } catch { return true; } }).map(e => e.k);
  uguale(rotte, [], 'composti della libreria che non passano i controlli');
});

const M = (atomi, legami, extra = {}) => analizza(JSON.stringify({ nome: 'x', tipo: 'molecola', atomi, legami, ...extra }));

prova('controlli: carbonio con cinque legami', () => {
  const an = M([{ id: 'C', el: 'C' }, ...[1, 2, 3, 4, 5].map(i => ({ id: `H${i}`, el: 'H' }))], [1, 2, 3, 4, 5].map(i => ['C', `H${i}`]));
  vero(!an.ok, 'CH5 accettato');
});

prova('controlli: carica totale che non torna', () => {
  const an = M([{ id: 'O', el: 'O', doppietti: 2 }, { id: 'H1', el: 'H' }, { id: 'H2', el: 'H' }], [['O', 'H1'], ['O', 'H2']],
    { tipo: 'ione', carica: -1 });
  vero(!an.ok, 'H2O con carica −1 accettata');
});

prova('descrizioni non leggibili', () => {
  lancia(() => analizza('non json'));
  lancia(() => analizza('{"atomi": []}'));
  const an = (() => { try { return M([{ id: 'X', el: 'Xx' }], []); } catch (e) { return { ok: false }; } })();
  vero(!an.ok, 'elemento inesistente accettato');
});

prova('tipi di legame con nomi di proprietà JavaScript rifiutati (L10)', () => {
  for (const t of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    lancia(() => M([{ id: 'O', el: 'O', doppietti: 2 }, { id: 'H1', el: 'H' }, { id: 'H2', el: 'H' }], [['O', 'H1', t], ['O', 'H2']]), /sconosciuto/, t);
  }
});

prova('formule: lettura e ordine di Hill', () => {
  const f = leggiFormula('C6H12O6')[0];
  uguale(f.conteggi.get('C'), 6);
  uguale(hill(new Map([['O', 1], ['H', 2]])), 'H2O');
  uguale(hill(new Map([['O', 6], ['C', 6], ['H', 12]])), 'C6H12O6');
  uguale(leggiFormula('SO4^2-')[0].carica, -2);
  vero(leggiFormula('CuSO4·5H2O').length > 0, 'idrato');
});

prova('molecola grande e densa non blocca la pagina', () => {
  // 90 atomi di carbonio (4005 legami) legati tutti con tutti: deve essere rifiutata in fretta, non calcolata per minuti
  const atomi = Array.from({ length: 90 }, (_, i) => ({ id: `C${i}`, el: 'C' }));
  const legami = [];
  for (let i = 0; i < 90; i++) for (let j = i + 1; j < 90; j++) legami.push([`C${i}`, `C${j}`]);
  const t = performance.now();
  try { M(atomi, legami); } catch { }
  vero(performance.now() - t < 2000, `analisi durata ${Math.round(performance.now() - t)} ms`);
});

prova('file .molecola.svg: una molecola valida si riapre, una che non torna dà un errore chiaro (L9)', async () => {
  const { k: _k, g: _g, dove: _d, ...acqua } = LIB['acqua'];
  const svg = await moleculeFile(JSON.stringify(acqua)).text();
  const ok = readMoleculeFile(svg);
  vero(ok.m.an.ok, 'la molecola salvata doveva riaprirsi');
  uguale(ok.m.an.formula, 'H2O');
  vicino(ok.m.an.massa.valore, 18.015, 0.012, 'massa');
  for (const rotta of ['Xx2Q7', '{"atomi": [{"id": "C", "el": "C", "h": 5}], "legami": []}',
    '{"atomi": [{"id": "C1", "el": "C", "h": 4}, {"id": "C2", "el": "C", "h": 4}], "legami": [["C1", "C2", 2]]}']) {
    const guasto = svg.replace(/(<metadata id="ls-molecola">)[\s\S]*?(<\/metadata>)/, (_, a, b) => a + rotta.replace(/&/g, '&amp;').replace(/</g, '&lt;') + b);
    const e = lancia(() => readMoleculeFile(guasto), null, `«${rotta}»: doveva dare un errore`);
    vero(e.message && e.message.length > 5, `messaggio vuoto per «${rotta}»`);
  }
});
