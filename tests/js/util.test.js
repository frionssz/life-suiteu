// util.js: escape, markdown sicuro, formule, blocchi del tutor
import { prova, uguale, vero, contiene, nonContiene, htmlSicuro } from './prova.js';
import { esc, safeUrl, safeColor, md, mathText, fmtShort, daysUntil, iso, parse, addDays, mondayOf, toMin, hexA } from '/js/util.js';

prova('esc rende innocui i caratteri HTML', () => {
  uguale(esc(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  uguale(esc(null), ''); uguale(esc(0), '0');
});

prova('safeUrl: solo link http(s) e mailto (C3)', () => {
  for (const ok of ['https://polito.it', 'http://a.it/x?y=1', 'mailto:a@b.it', ' HTTPS://A.IT ']) uguale(safeUrl(ok), ok.trim());
  for (const no of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>', 'vbscript:x', '//sito.it', '', null]) uguale(safeUrl(no), '#', String(no));
});

prova('safeColor: solo colori esadecimali (C3)', () => {
  uguale(safeColor('#2a7de1'), '#2a7de1');
  uguale(safeColor('#ABC'), '#ABC');
  uguale(safeColor('red;}" onmouseover="x'), '#9a8a83');
  uguale(safeColor('url(javascript:x)', '#000'), '#000');
  uguale(safeColor(undefined), '#9a8a83');
});

const ATTACCHI = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '[clic](javascript:alert(1))',
  '[clic](https://a.it/"onmouseover="alert(1))',
  '**<svg onload=alert(1)>**',
  '| a | b |\n|---|---|\n| <img src=x onerror=alert(1)> | x |',
  '# <iframe src=javascript:alert(1)>',
  '```js" onload="alert(1)\ncodice\n```',
  '> **Definizione** <a href="javascript:alert(1)">x</a>',
  '$<img src=x onerror=alert(1)>$',
  '$$\\href{javascript:alert(1)}{x}$$',
  '`<script>`',
];
ATTACCHI.forEach((a, i) => prova(`md non esegue codice (${i + 1}: ${a.slice(0, 30)})`, () => htmlSicuro(md(a), a)));

prova('md: link dentro un link non crea attributi (link con parentesi)', () => {
  htmlSicuro(md('Vedi [qui](https://a.it/(https://x/onmouseover=alert``//) per i dettagli'), 'link annidato');
});

prova('md: link normali', () => {
  const h = md('Vedi [il sito](https://www.polito.it/corsi) e https://example.org/x');
  contiene(h, '<a href="https://www.polito.it/corsi" target="_blank" rel="noopener">il sito</a>');
  contiene(h, 'href="https://example.org/x"');
});

prova('md: titoli, elenchi, tabelle, citazioni', () => {
  const h = md('# Titolo\n- uno\n- due\n1. primo\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n> **Teorema** testo\n\n---\n**grassetto** e *corsivo*');
  for (const p of ['<h2>Titolo</h2>', '<ul><li>uno</li><li>due</li></ul>', '<ol><li>primo</li></ol>', '<th>a</th>', '<td>2</td>',
    '<blockquote><strong>Teorema</strong> testo</blockquote>', '<hr>', '<strong>grassetto</strong>', '<em>corsivo</em>']) contiene(h, p);
});

prova('md: formule con KaTeX', () => {
  vero(window.katex, 'KaTeX non caricata');
  contiene(md('La formula $x^2 + y_1$ in linea'), 'class="katex"');
  contiene(md('$$\\int_0^1 f(x)\\,dx$$'), 'katex-display');
  contiene(md('\\(a+b\\) e \\[c\\]'), 'katex');
  // _ e * dentro le formule non diventano corsivo
  nonContiene(md('$a_1 * b_2 * c$'), '<em>');
});

prova('md: i prezzi non diventano formule', () => {
  nonContiene(md('Costa 5$ oppure 6$ al mese'), 'katex');
});

prova('md: il codice resta codice', () => {
  const h = md('```python\nprint("$x$ <b>")\n```');
  contiene(h, '<pre data-lang="python"><code>print(&quot;$x$ &lt;b&gt;&quot;)</code></pre>');
});

prova('md: caratteri segnaposto scritti nel testo non rompono la pagina', () => {
  // i PDF incollati possono contenere caratteri dell'area privata, gli stessi che md usa per le formule
  md('7 e poi $x$');
  mathText('3 $y$');
});

prova('mathText: testo sicuro con formule', () => {
  const h = mathText('<b>2</b> vale $\\frac{1}{2}$');
  contiene(h, '&lt;b&gt;2&lt;/b&gt;');
  contiene(h, 'katex');
  htmlSicuro(mathText('<img src=x onerror=alert(1)> $\\textcolor{red}{x}$'), 'mathText');
});

prova('date: settimana da lunedì e giorni mancanti', () => {
  uguale(iso(mondayOf(parse('2026-12-06'))), '2026-11-30');   // domenica → lunedì prima
  uguale(iso(mondayOf(parse('2026-11-30'))), '2026-11-30');
  uguale(iso(addDays(parse('2026-03-28'), 2)), '2026-03-30'); // cambio dell'ora legale
  uguale(iso(addDays(parse('2028-02-28'), 1)), '2028-02-29');
  uguale(fmtShort('2026-12-01'), '1 dic');
  uguale(daysUntil(iso(addDays(new Date(), 3))), 3);
  uguale(toMin('09:30'), 570); uguale(toMin(''), null);
  uguale(hexA('#ff0000', 0.5), 'rgba(255,0,0,0.5)');
});
