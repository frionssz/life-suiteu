// La console del Laboratorio codice (codecon.js): le immagini dei grafici di Python non diventano HTML (L2)
import { prova, uguale, vero } from './prova.js';
import { creaConsole } from '/js/codecon.js';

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
