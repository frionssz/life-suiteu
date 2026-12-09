// Suite a widget, controllo 2: tipi con il nome di una proprietà di JavaScript (come L10 del primo controllo).
import { prova, vero } from './prova.js';
import { usabile, misureDi, registra, TIPI } from '/js/widgets.js';

prova('[BUG] un widget di tipo «constructor» o «toString» (da un layout importato) è sconosciuto, non «usabile»', () => {
  for (const t of ['constructor', 'tostring', 'valueof', 'hasownproperty']) {
    vero(!usabile(t), `«${t}» risulta un tipo di widget usabile (TIPI.${t} = ${typeof TIPI[t]})`);
    vero(Array.isArray(misureDi(t, 'mac')), `misure di «${t}»`);
  }
  vero(!usabile('__proto__'), '«__proto__»');
});

prova('un tipo registrato davvero resta usabile (Object.hasOwn non lo esclude) e un suo disponibile() che fallisce no', () => {
  registra('tipo-prova-x9', { nome: 'Prova' });
  registra('tipo-prova-x9b', { nome: 'Prova 2', disponibile: () => { throw new Error('no'); } });
  try {
    vero(usabile('tipo-prova-x9'), 'un tipo registrato è usabile');
    vero(misureDi('tipo-prova-x9', 'mac').join() === 's,m,l', 'le sue misure');
    vero(!usabile('tipo-prova-x9b'), 'se disponibile() dà errore il tipo non è usabile');
  } finally { delete TIPI['tipo-prova-x9']; delete TIPI['tipo-prova-x9b']; }
});
