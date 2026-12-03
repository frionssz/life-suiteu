// Suite a widget, controllo 2: tipi con il nome di una proprietà di JavaScript (come L10 del primo controllo).
import { prova, vero } from './prova.js';
import { usabile, misureDi, TIPI } from '/js/widgets.js';

prova('[BUG] un widget di tipo «constructor» o «toString» (da un layout importato) è sconosciuto, non «usabile»', () => {
  for (const t of ['constructor', 'tostring', 'valueof', 'hasownproperty']) {
    vero(!usabile(t), `«${t}» risulta un tipo di widget usabile (TIPI.${t} = ${typeof TIPI[t]})`);
    vero(Array.isArray(misureDi(t, 'mac')), `misure di «${t}»`);
  }
  vero(!usabile('__proto__'), '«__proto__»');
});
