// I blocchi del tutor: grafici (parser delle espressioni), azioni, dispense, blocchi da disegnare nel markdown
import { prova, uguale, vicino, vero, lancia, contiene } from './prova.js';
import { compile } from '/js/visual.js';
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
