// circuit.js: lettura della descrizione, analisi nodale (MNA) confrontata con i valori calcolati a mano, porte logiche
import { prova, uguale, vicino, vero, lancia } from './prova.js';
import { parseVal, parseCircuit, simulate, logicEval, truthTable, layout, svgOf, EXAMPLES } from '/js/circuit.js';

const C = (componenti, extra = {}) => parseCircuit(JSON.stringify({ componenti, ...extra }));
const V = (out, n) => out.V.get(n);
const I = (out, id) => out.pins.get(id)[0];

// Kirchhoff ai nodi: la somma delle correnti che entrano nei piedini collegati a un nodo è zero
function kcl(spec, out) {
  const somma = new Map();
  spec.comps.forEach(c => (out.pins.get(c.id) || []).forEach((i, k) => somma.set(c.nodi[k], (somma.get(c.nodi[k]) || 0) + (i || 0))));
  for (const [n, s] of somma) vicino(s, 0, 1e-9, `KCL al nodo ${n}`);
}

prova('valori con i multipli', () => {
  const casi = { '4,7k': 4700, '4k7': 4700, '100n': 1e-7, '2,2 mA': 0.0022, '12 V': 12, '1M': 1e6, '1m': 0.001, '10 Ω': 10, '1µ': 1e-6, 220: 220 };
  for (const [s, v] of Object.entries(casi)) vicino(parseVal(isNaN(+s) ? s : +s), v, Math.abs(v) * 1e-9, s);
  vero(Number.isNaN(parseVal('abc')), 'abc');
  vero(Number.isNaN(parseVal(null)), 'null');
});

prova('valori negativi con il meno tipografico', () => {
  vicino(parseVal('-5 V'), -5, 1e-12, 'meno normale');
  vicino(parseVal('−5 V'), -5, 1e-12, 'meno tipografico «−»');
});

prova('partitore di tensione: 12 V su 10k e 4,7k', () => {
  const s = C([{ id: 'V1', tipo: 'V', valore: '12 V', nodi: ['in', '0'] }, { id: 'R1', tipo: 'R', valore: '10k', nodi: ['in', 'out'] },
    { id: 'R2', tipo: 'R', valore: '4,7k', nodi: ['out', '0'] }], { uscite: ['out'] });
  const o = simulate(s);
  uguale(o.mode, 'calcolato'); uguale(o.err, null);
  vicino(V(o, 'out'), 12 * 4.7 / 14.7, 1e-9, 'V(out)');
  vicino(I(o, 'R1'), 12 / 14700, 1e-12, 'I(R1)');
  kcl(s, o);
});

prova('generatore di corrente: 2 mA in 1k danno 2 V', () => {
  const s = C([{ id: 'I1', tipo: 'I', valore: '2m', nodi: ['0', 'a'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', '0'] }]);
  const o = simulate(s);
  vicino(V(o, 'a'), 2, 1e-9, 'V(a)');
  kcl(s, o);
});

prova('ponte di Wheatstone bilanciato: nessuna corrente nel ponte', () => {
  const s = C([{ id: 'V1', tipo: 'V', valore: '10', nodi: ['t', '0'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['t', 'a'] }, { id: 'R2', tipo: 'R', valore: '2k', nodi: ['a', '0'] },
    { id: 'R3', tipo: 'R', valore: '3k', nodi: ['t', 'b'] }, { id: 'R4', tipo: 'R', valore: '6k', nodi: ['b', '0'] },
    { id: 'R5', tipo: 'R', valore: '5k', nodi: ['a', 'b'] }]);
  const o = simulate(s);
  vicino(I(o, 'R5'), 0, 1e-12, 'I(R5)');
  vicino(V(o, 'a'), 20 / 3, 1e-9, 'V(a)');
  kcl(s, o);
});

prova('amplificatore invertente: guadagno −10', () => {
  const s = C([{ id: 'V1', tipo: 'V', valore: '0,5', nodi: ['in', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['in', 'n'] },
    { id: 'R2', tipo: 'R', valore: '10k', nodi: ['n', 'out'] }, { id: 'U1', tipo: 'OP', nodi: ['0', 'n', 'out'] }]);
  const o = simulate(s);
  vicino(V(o, 'out'), -5, 1e-9, 'V(out)');
  vicino(V(o, 'n'), 0, 1e-9, 'massa virtuale');
});

prova('amplificatore non invertente: guadagno 10', () => {
  const s = C([{ id: 'V1', tipo: 'V', valore: '1', nodi: ['in', '0'] }, { id: 'U1', tipo: 'OP', nodi: ['in', 'n', 'out'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['n', '0'] }, { id: 'R2', tipo: 'R', valore: '9k', nodi: ['out', 'n'] }]);
  vicino(V(simulate(s), 'out'), 10, 1e-9, 'V(out)');
});

prova('operazionale con retroazione positiva: avviso (L7); con quella negativa nessun avviso', () => {
  // ingressi scambiati rispetto al non invertente: l'uscita torna sull'ingresso +, il conto «torna» (10 V) ma satura
  const pos = simulate(C([{ id: 'V1', tipo: 'V', valore: '1', nodi: ['in', '0'] }, { id: 'U1', tipo: 'OP', nodi: ['n', 'in', 'out'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['n', '0'] }, { id: 'R2', tipo: 'R', valore: '9k', nodi: ['out', 'n'] }]));
  vero(pos.warn.some(w => /U1.*retroazione.*positiva/.test(w)), 'avviso mancante: ' + JSON.stringify(pos.warn));
  const neg = simulate(C([{ id: 'V1', tipo: 'V', valore: '1', nodi: ['in', '0'] }, { id: 'U1', tipo: 'OP', nodi: ['in', 'n', 'out'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['n', '0'] }, { id: 'R2', tipo: 'R', valore: '9k', nodi: ['out', 'n'] }]));
  uguale(neg.warn.filter(w => /retroazione/.test(w)), [], 'avviso inutile');
  const inv = simulate(C([{ id: 'V1', tipo: 'V', valore: '0,5', nodi: ['in', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['in', 'n'] },
    { id: 'R2', tipo: 'R', valore: '10k', nodi: ['n', 'out'] }, { id: 'U1', tipo: 'OP', nodi: ['0', 'n', 'out'] }]));
  uguale(inv.warn.filter(w => /retroazione/.test(w)), [], 'avviso inutile sull\'invertente');
  vicino(V(inv, 'out'), -5, 1e-9, 'il valore dell\'invertente non cambia');
});

prova('in continua il condensatore è aperto e l\'induttore è un filo', () => {
  const rc = simulate(C([{ id: 'V1', tipo: 'V', valore: '5', nodi: ['a', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', 'b'] },
    { id: 'C1', tipo: 'C', valore: '1u', nodi: ['b', '0'] }]));
  vicino(V(rc, 'b'), 5, 1e-6, 'V(b) con C'); vicino(I(rc, 'R1'), 0, 1e-9, 'I(R1) con C');
  const rl = simulate(C([{ id: 'V1', tipo: 'V', valore: '5', nodi: ['a', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', 'b'] },
    { id: 'L1', tipo: 'L', valore: '1m', nodi: ['b', '0'] }]));
  vicino(V(rl, 'b'), 0, 1e-9, 'V(b) con L'); vicino(I(rl, 'R1'), 0.005, 1e-12, 'I(R1) con L');
});

prova('interruttore aperto e chiuso', () => {
  const s = C([{ id: 'V1', tipo: 'V', valore: '9', nodi: ['a', '0'] }, { id: 'S1', tipo: 'SW', chiuso: false, nodi: ['a', 'b'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['b', '0'] }]);
  vicino(I(simulate(s), 'R1'), 0, 1e-9, 'aperto');
  vicino(I(simulate(s, { sw: { S1: true } }), 'R1'), 0.009, 1e-12, 'chiuso');
});

prova('due induttori in parallelo hanno una soluzione', () => {
  const o = simulate(C([{ id: 'V1', tipo: 'V', valore: '10', nodi: ['a', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', 'b'] },
    { id: 'L1', tipo: 'L', valore: '1m', nodi: ['b', '0'] }, { id: 'L2', tipo: 'L', valore: '2m', nodi: ['b', '0'] }]));
  uguale(o.err, null, 'errore');
  vicino(V(o, 'b'), 0, 1e-9, 'V(b)');
});

prova('anelli di soli fili: soluzione e avviso; con un generatore: errore (L6)', () => {
  // interruttore chiuso su un induttore: V(b) = 0, la corrente passa e Kirchhoff torna
  const s = C([{ id: 'V1', tipo: 'V', valore: '10', nodi: ['a', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', 'b'] },
    { id: 'L1', tipo: 'L', valore: '1m', nodi: ['b', '0'] }, { id: 'S1', tipo: 'SW', chiuso: true, nodi: ['b', '0'] }]);
  const o = simulate(s);
  uguale(o.err, null, 'errore');
  vicino(V(o, 'b'), 0, 1e-9, 'V(b)');
  vicino(I(o, 'R1'), 10 / 1000, 1e-12, 'I(R1)');
  vero(o.warn.some(w => /parallelo/.test(w)), 'manca l\'avviso sul parallelo');
  kcl(s, o);
  // un generatore cortocircuitato da un interruttore chiuso: errore, come prima
  const k = simulate(C([{ id: 'V1', tipo: 'V', valore: '5', nodi: ['a', '0'] }, { id: 'S1', tipo: 'SW', chiuso: true, nodi: ['a', '0'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', '0'] }]));
  vero(k.err, 'generatore in cortocircuito accettato');
});

prova('ingressi logici con nomi di proprietà JavaScript (L10)', () => {
  const s = C([{ id: 'U1', tipo: 'NOT', nodi: ['toString', 'Y'] }], { ingressi: { toString: 0 }, uscite: ['Y'] });
  uguale(logicEval(s, {}).val.get('Y'), 1, 'ingresso «toString» letto come 1');
});

prova('due generatori diversi in parallelo: errore chiaro', () => {
  const o = simulate(C([{ id: 'V1', tipo: 'V', valore: '5', nodi: ['a', '0'] }, { id: 'V2', tipo: 'V', valore: '3', nodi: ['a', '0'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', '0'] }]));
  vero(o.err, 'nessun errore');
});

prova('descrizioni sbagliate rifiutate con un messaggio', () => {
  lancia(() => parseCircuit('non json'), /JSON/);
  lancia(() => parseCircuit('{}'), /componenti/);
  lancia(() => C([{ id: 'X1', tipo: 'Teletrasporto', nodi: ['a', 'b'] }]));
  lancia(() => C(Array.from({ length: 41 }, (_, i) => ({ id: `R${i}`, tipo: 'R', valore: '1k', nodi: ['a', '0'] }))), /troppi/);
  lancia(() => C([{ id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', '0'] }], { ingressi: { Z: 1 } }), /non è collegato/);
});

prova('id con nomi di proprietà JavaScript non cambiano il circuito', () => {
  const s = C([{ id: 'V1', tipo: 'V', valore: '9', nodi: ['a', '0'] }, { id: 'toString', tipo: 'SW', chiuso: false, nodi: ['a', 'b'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['b', '0'] }]);
  vicino(I(simulate(s, { sw: {} }), 'R1'), 0, 1e-9, 'interruttore aperto che risulta chiuso');
});

const RETE = (tipo, n = 2) => C([{ id: 'U1', tipo, nodi: [...['A', 'B', 'C'].slice(0, n), 'Y'] }],
  { ingressi: Object.fromEntries(['A', 'B', 'C'].slice(0, n).map(k => [k, 0])), uscite: ['Y'] });
const TAB = { AND: [0, 0, 0, 1], OR: [0, 1, 1, 1], XOR: [0, 1, 1, 0], NAND: [1, 1, 1, 0], NOR: [1, 0, 0, 0] };

prova('porte logiche: tabelle di verità', () => {
  for (const [t, attesa] of Object.entries(TAB)) {
    const s = RETE(t);
    const got = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => logicEval(s, { A: a, B: b }).val.get('Y'));
    uguale(got, attesa, t);
  }
  uguale([0, 1].map(a => logicEval(RETE('NOT', 1), { A: a }).val.get('Y')), [1, 0], 'NOT');
  uguale([0, 1, 2, 3, 4, 5, 6, 7].map(k => logicEval(RETE('AND', 3), { A: k >> 2 & 1, B: k >> 1 & 1, C: k & 1 }).val.get('Y')),
    [0, 0, 0, 0, 0, 0, 0, 1], 'AND a 3 ingressi');
});

prova('semisommatore', () => {
  const s = C([{ id: 'U1', tipo: 'XOR', nodi: ['A', 'B', 'S'] }, { id: 'U2', tipo: 'AND', nodi: ['A', 'B', 'Cout'] }],
    { ingressi: { A: 0, B: 0 }, uscite: ['S', 'Cout'] });
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const v = logicEval(s, { A: a, B: b }).val;
    uguale(v.get('S') + 2 * v.get('Cout'), a + b, `${a}+${b}`);
  }
  vero(truthTable(s), 'tabella di verità mancante');
  uguale(simulate(s).mode, 'logico');
});

prova('gli esempi del laboratorio si leggono, si dispongono e si disegnano', () => {
  for (const ex of Object.values(EXAMPLES)) {
    const s = parseCircuit(JSON.stringify(ex));
    const L = layout(s);
    vero(L, 'layout vuoto');
    const o = simulate(s);
    if (o.mode === 'calcolato') kcl(s, o);
  }
});

prova('titoli e valori scritti dall\'AI non finiscono nel disegno come HTML', () => {
  // il valore di un diodo è testo libero (la sigla): è lì che può arrivare HTML
  const s = C([{ id: 'D1', tipo: 'D', valore: '<b onmouseover=alert(1)>', nodi: ['a', 'b'] },
    { id: 'R1', tipo: 'R', valore: '1k', nodi: ['b', '0'] }, { id: 'V1', tipo: 'V', valore: '5', nodi: ['a', '0'] }],
    { titolo: '<script>alert(1)</script>' });
  const svg = svgOf(layout(s), { standalone: true });
  const t = document.createElement('template'); t.innerHTML = svg;
  vero(!t.content.querySelector('script, img, b, [onerror], [onmouseover]'), 'elementi pericolosi nel disegno');
});

prova('scheda 3D: cambiando circuito le geometrie della scheda di prima si liberano, quelle condivise no (L8)', async () => {
  const { createViewer } = await import('/js/circuit3d.js');
  const THREE = await import('three');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:320px';
  document.body.appendChild(host);
  try {
    const v = createViewer(host);
    if (!v.renderer) return;   // niente WebGL in questo Chrome: non si può provare
    const circ = () => {
      const s = C([{ id: 'V1', tipo: 'V', valore: '5', nodi: ['a', '0'] }, { id: 'R1', tipo: 'R', valore: '1k', nodi: ['a', 'b'] },
        { id: 'R2', tipo: 'R', valore: '2k', nodi: ['b', '0'] }, { id: 'C1', tipo: 'C', valore: '1u', nodi: ['b', '0'] }]);
      return [s, layout(s), simulate(s)];
    };
    const mostra = () => { const [s, L, sim] = circ(); v.show(s, L, sim, {}); };
    mostra();
    // le geometrie della scheda: quante volte sono usate da una mesh
    const usi = new Map();
    for (const p of v.parts.values()) p.traverse(o => { if (o.geometry) usi.set(o.geometry, (usi.get(o.geometry) || 0) + 1); });
    vero(usi.size > 5, 'la scheda doveva avere delle geometrie: ' + usi.size);
    const liberate = new Set();
    for (const g of usi.keys()) g.addEventListener('dispose', () => liberate.add(g));
    mostra();   // un'altra scheda al posto della prima
    const proprie = [...usi].filter(([g, n]) => n === 1).map(([g]) => g), condivise = [...usi].filter(([g, n]) => n > 2).map(([g]) => g);
    vero(proprie.length > 3, 'servono geometrie proprie (reofori): ' + proprie.length);
    const mancano = proprie.filter(g => !liberate.has(g));
    uguale(mancano.length, 0, `geometrie della scheda di prima rimaste in memoria: ${mancano.length} su ${proprie.length}`);
    vero(condivise.length > 0 && condivise.every(g => !liberate.has(g)), 'una geometria condivisa è stata liberata');
    v.dispose();
  } finally { host.remove(); }
});
