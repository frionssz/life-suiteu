// ============ PYTHON ISOLATO (dentro static/pysandbox.html, in un iframe con origine opaca) ============
// L1: il Python del Laboratorio codice non deve poter usare l'API della Life SuiteU con la sessione di chi lo apre.
// Questa pagina gira in un iframe con sandbox="allow-scripts" (senza allow-same-origin): origine opaca, niente cookie,
// le risposte del server non si leggono. La Content-Security-Policy della pagina (server.py) limita la rete ai file
// di Pyodide, al worker e all'attesa dell'input. Il worker nasce da un blob, eredita la stessa politica e quindi
// anche un `import js; js.fetch(...)` dentro il programma non arriva da nessun'altra parte.
//
// Con la pagina dell'app si parla solo con un MessageChannel: l'app manda la porta con {t:'ls-port'}; da lì i messaggi
// vanno al worker e tornano indietro così come sono (l'app controlla quello che riceve).
(() => {
  'use strict';
  const ORIGIN = new URL(location.href).origin;   // l'origine dell'indirizzo (quella del documento è opaca: «null»)
  let port = null, worker = null, coda = [];

  function aPagina(m) { try { port?.postMessage(m); } catch { } }

  async function avvia() {
    try {
      const r = await fetch(ORIGIN + '/js/pyworker.js', { credentials: 'omit' });
      if (!r.ok) throw new Error('errore ' + r.status);
      // il worker conosce la base dei file di Pyodide e l'indirizzo dell'input (da un blob gli indirizzi relativi non valgono)
      const testa = `const LS_ORIGIN = ${JSON.stringify(ORIGIN)};\n`;
      const url = URL.createObjectURL(new Blob([testa, await r.text()], { type: 'text/javascript' }));
      worker = new Worker(url);   // classico: un worker «module» da un blob in un'origine opaca Chrome lo rifiuta
      // l'indirizzo del blob si libera solo dopo il primo messaggio: il browser lo legge dopo, non subito
      worker.addEventListener('message', () => URL.revokeObjectURL(url), { once: true });
    } catch (e) {
      aPagina({ t: 'bootfail', s: 'Non riesco a preparare Python: ' + (e?.message || e) });
      return;
    }
    worker.onmessage = e => aPagina(e.data);
    worker.onerror = e => { e.preventDefault?.(); aPagina({ t: 'werr', s: e.message || 'errore del worker' }); };
    worker.onmessageerror = () => aPagina({ t: 'werr', s: 'messaggio non leggibile' });
    const q = coda; coda = null;
    for (const m of q) worker.postMessage(m);
  }

  addEventListener('message', e => {
    if (port || e.source !== parent || e.data?.t !== 'ls-port' || !e.ports?.[0]) return;
    port = e.ports[0];
    port.onmessage = ev => {
      const m = ev.data;
      if (!m || (m.t !== 'boot' && m.t !== 'run')) return;
      if (coda) coda.push(m); else worker?.postMessage(m);
    };
    aPagina({ t: 'sandbox' });
    avvia();
  });
})();
