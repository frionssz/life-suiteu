// I blocchi del tutor: grafici (parser delle espressioni), azioni, dispense, blocchi da disegnare nel markdown
import { prova, uguale, vicino, vero, lancia, contiene } from './prova.js';
import { compile, hydrate, releasePlots } from '/js/visual.js';
import { splitActions } from '/js/ai.js';
import { splitDoc } from '/js/dispensa.js';
import { md } from '/js/util.js';

const f = (s, x = 0, y = 0) => compile(s, ['x', 'y'])({ x, y });

prova('grafici: espressioni e precedenze', () => {
  uguale(f('2*x^2 + 1', 3), 19);
  uguale(f('-x^2', 2), -4);
  uguale(f('2^3^2'), 512);
  vicino(f('sin(pi/2)'), 1, 1e-12);
  vicino(f('ln(e)'), 1, 1e-12);
  uguale(f('abs(-3) + |x|', -2), 5);
  uguale(f('max(1, x, 3)', 7), 7);
  uguale(f('2x', 4), 8);                       // moltiplicazione implicita
  uguale(f('x^2 + y^2 <= 4 && y >= 0', 1, 1), 1);
  uguale(f('0 <= x <= 2', 3), 0);
  vicino(f('sqrt(x) + cbrt(8)', 9), 5, 1e-12);
});

prova('grafici: niente codice eseguito dalle espressioni', () => {
  for (const cattiva of ['alert(1)', 'window', 'x.constructor', 'fetch("/api/export")', '"testo"', 'x;y', '`a`', 'globalThis']) {
    lancia(() => compile(cattiva, ['x'])({ x: 1 }), null, `accettata: ${cattiva}`);
  }
  lancia(() => compile('x +', ['x']));
  lancia(() => compile('sin(', ['x']));
});

prova('azioni proposte: lettura del blocco', () => {
  const t = 'Ecco il piano.\n```azioni\n[{"type": "event", "title": "Studio", "date": "2026-12-02"}]\n```';
  const r = splitActions(t);
  uguale(r.clean, 'Ecco il piano.');
  uguale(r.actions.length, 1);
  uguale(splitActions('```azioni\nnon json\n```').actions, []);
  uguale(splitActions('Sto scrivendo\n```azioni\n[{"type"').clean, 'Sto scrivendo');   // ancora in arrivo
  uguale(splitActions('{"type": "event"}').actions, []);
});

prova('azioni proposte: solo tipi, date e orari validi (C3, A1)', () => {
  const blocco = a => splitActions('```azioni\n' + JSON.stringify(a) + '\n```').actions;
  uguale(blocco([{ type: '<img src=x onerror=alert(1)>', title: 't' }]), []);
  uguale(blocco([{ type: 'toString', title: 't' }]), []);
  uguale(blocco([{ type: 'task', title: '' }, { type: 'task' }, null, 5]), []);
  uguale(blocco([{ type: 'event', title: 'Senza data valida', date: 'domani' }]), []);
  const [t] = blocco([{ type: 'task', title: 'Esercizi', due: 'venerdì', priority: 'alta' }]);
  uguale([t.title, t.due, t.priority], ['Esercizi', undefined, 'alta']);
  const [e] = blocco([{ type: 'event', title: 'Lezione', date: '2026-12-03', start: '9:00', end: '<b>11</b>', links: [{ url: 'https://a.it' }, 'x'] }]);
  uguale([e.date, e.start, e.end, e.links.length], ['2026-12-03', '9:00', undefined, 1]);
  uguale(typeof blocco([{ type: 'goal', title: { a: 1 } }])[0], 'undefined');
});

prova('dispense: titolo, corpo, chiusura', () => {
  const d = splitDoc('Ecco la dispensa.\n<dispensa titolo="Derivate">\n# Derivate\n## Definizione\nTesto\n</dispensa>\nBuono studio');
  uguale(d.title, 'Derivate');
  uguale(d.closed, true);
  uguale(d.before, 'Ecco la dispensa.');
  uguale(d.after, 'Buono studio');
  vero(!d.body.startsWith('# Derivate'), 'titolo ripetuto non tolto');
  const p = splitDoc('Inizio <dispensa titolo="Integ');
  vero(p && !p.closed, 'dispensa a metà');
  uguale(splitDoc('nessuna dispensa qui'), null);
});

prova('blocchi da disegnare nel markdown', () => {
  contiene(md('```circuito\n{"componenti": []}\n```'), 'data-viz="circuito"');
  contiene(md('```molecola\n{}\n```'), 'data-viz="molecola"');
  contiene(md('```grafico\n{}\n```'), 'data-viz="grafico"');
  contiene(md('```svg\n<svg></svg>\n```'), 'data-viz="svg"');
  contiene(md('```circuito\n{"componenti": ['), 'arrivato incompleto');
  contiene(md('```grafico\n{', { live: true }), 'viz-wait');
});

prova('grafici: nomi ereditati dall\'oggetto non sono funzioni né costanti (B11)', () => {
  for (const nome of ['constructor(2)', 'constructor', 'toString(1)', 'hasOwnProperty(1)', '__proto__', 'valueOf']) {
    lancia(() => compile(nome, ['x'])({ x: 1 }), null, `accettato: ${nome}`);
  }
  vicino(f('sin(pi/2) + e - e'), 1, 1e-12);        // le vere funzioni e costanti restano
});

prova('grafici: espressioni troppo lunghe si rifiutano (B11)', () => {
  lancia(() => compile('('.repeat(5000) + '1' + ')'.repeat(5000), ['x']), /troppo lunga/);
  lancia(() => compile('1+'.repeat(400) + '1', ['x']), /troppo lunga/);
  uguale(f('1+'.repeat(100) + '1'), 101);
});

prova('grafici: tetto a regioni, implicite, livelli e funzioni (B11)', async () => {
  const { fig2d, fig3d } = await import('/js/visual.js');
  const tema = { ink: '#000', soft: '#666', grid: '#ddd', axis: '#999', bg: '#fff' };
  const molte = n => Array.from({ length: n }, (_, i) => ({ f: `x + ${i}`, condizione: `x > ${i % 3}` }));
  const r = fig2d({ x: [-5, 5], y: [-5, 5], regioni: molte(500) }, tema);
  uguale(r.data.length, 8 * 3, 'regioni: al massimo 8');
  const i = fig2d({ x: [-5, 5], y: [-5, 5], implicite: molte(500) }, tema);
  uguale(i.data.length, 12);
  const l = fig2d({ x: [-5, 5], y: [-5, 5], livelli: [{ f: 'x*y', valori: Array.from({ length: 300 }, (_, k) => k) }] }, tema);
  uguale(l.data.length, 24, 'livelli: al massimo 24 valori');
  const fu = fig2d({ funzioni: molte(500) }, tema);
  uguale(fu.data.length, 30);
  const s3 = fig3d({ superfici: molte(500).map(o => ({ z: o.f })) }, tema);
  uguale(s3.data.length, 8);
  // un uso normale non cambia
  const ok = fig2d({ funzioni: [{ f: 'x^2' }, { f: 'sin(x)' }], regioni: [{ condizione: 'x^2+y^2<4' }] }, tema);
  uguale(ok.data.length, 2 + 3);
});

prova('grafici Plotly: si liberano con releasePlots e, quando se ne disegna uno nuovo, quelli già tolti dalla pagina (A8)', async () => {
  const grafico = () => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:320px';
    root.innerHTML = '<pre class="viz-src" data-viz="grafico">' + JSON.stringify({ x: [-3, 3], funzioni: [{ f: 'x^2' }] }).replace(/</g, '&lt;') + '</pre>';
    document.body.appendChild(root);
    hydrate(root, {});
    return root;
  };
  const pronto = async root => {
    for (let i = 0; i < 300; i++) { const el = root.querySelector('.viz-plot'); if (el?._fullLayout) return el; await new Promise(r => setTimeout(r, 50)); }
    throw new Error('il grafico non è stato disegnato');
  };
  const a = grafico(), elA = await pronto(a);
  vero(elA.data && elA.data.length > 0, 'il grafico doveva avere dei dati');
  // 1) liberazione a mano, prima di svuotare una chat
  releasePlots(a);
  vero(!elA._fullLayout && !elA.data, 'dopo releasePlots il grafico tiene ancora i suoi dati');
  a.remove();
  // 2) un grafico di un messaggio tolto dalla pagina senza liberarlo: lo libera il grafico nuovo
  const b = grafico(), elB = await pronto(b);
  b.remove();
  vero(!!elB._fullLayout, 'prima non doveva essere stato liberato');
  const c = grafico(), elC = await pronto(c);
  vero(!elB._fullLayout && !elB.data, 'il grafico tolto dalla pagina non è stato liberato dal nuovo');
  vero(!!elC._fullLayout, 'il grafico nuovo e ancora nella pagina doveva restare');
  c.remove(); releasePlots();
  vero(!elC._fullLayout, 'releasePlots() senza argomenti doveva liberare quello tolto dalla pagina');
});
