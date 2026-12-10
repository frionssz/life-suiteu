// La console del Laboratorio codice (codecon.js): le immagini dei grafici di Python non diventano HTML (L2)
import { prova, uguale, vero } from './prova.js';
import { creaConsole, trovaPosto } from '/js/codecon.js';

const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));

prova('immagini della console: niente codice da un base64 finto (L2)', async () => {
  const con = creaConsole();
  document.body.appendChild(con.el);
  window.__xss_console = 0;
  con.immagine('x" onerror="window.__xss_console=1');
  con.immagine('iVBORw0KGgo=');
  await frame(); await frame();
  const imgs = [...con.el.querySelectorAll('.kc-img img')];
  vero(imgs.every(i => !i.hasAttribute('onerror')), "attributo onerror su un'immagine");
  uguale(imgs.length, 1, 'immagini mostrate');
  uguale(imgs[0].getAttribute('src'), 'data:image/png;base64,iVBORw0KGgo=');
  await frame();
  uguale(window.__xss_console, 0);
  con.el.remove();
});

prova('righe lunghissime della console: nessun blocco della pagina, le righe normali restano collegamenti (L5)', () => {
  const files = ['main.c'];
  for (const riga of ['a.'.repeat(60000), '/a'.repeat(60000), 'a'.repeat(120000), ' in x ' + 'a.'.repeat(60000)]) {
    const t = performance.now();
    uguale(trovaPosto(riga, files, 'main.c'), null);
    vero(performance.now() - t < 300, `riga di ${riga.length} caratteri: ${Math.round(performance.now() - t)} ms`);
  }
  const p = trovaPosto('main.c:12:5: error: manca un punto e virgola', files, 'main.c');
  uguale([p.file, p.riga, p.col], ['main.c', 12, 5]);
  // anche una riga di buona lunghezza (sotto il tetto) si collega
  const lunga = 'x '.repeat(500) + 'main.c:7:1: error';
  uguale(trovaPosto(lunga, files, 'main.c').riga, 7);
});
