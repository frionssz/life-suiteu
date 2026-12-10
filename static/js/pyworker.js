// ============ PYTHON NEL BROWSER (Web Worker del Laboratorio codice) ============
// Pyodide (static/vendor/pyodide: Python 3.14 compilato per il browser, con numpy e matplotlib) gira qui, in un thread a
// parte: la pagina non si blocca. Questo worker non parte dalla pagina dell'app ma da static/js/pysandbox.js, dentro un
// iframe isolato (origine opaca, niente cookie, rete limitata ai file di Pyodide): il programma non può usare l'API
// della Life SuiteU né andare in internet (L1). Il file arriva come blob, con LS_ORIGIN (l'indirizzo dell'app) in testa.
// Quando il programma chiede un valore (input()), questo worker si ferma su una richiesta al server della Life SuiteU
// che aspetta la riga scritta nella console (coderun.py fa solo da passacarte; l'id del canale è segreto e lo apre la
// pagina). Ferma: se il programma aspetta l'input, la richiesta torna con «stop» e Python riceve KeyboardInterrupt; se
// sta calcolando, la pagina chiude l'iframe e con lui il worker.
//
// Messaggi dalla pagina: {t:'boot'} · {t:'run', id, files:[{name,text}], main, mpl}
// Messaggi alla pagina: ready · bootfail · status · out · err · sys · input · got · img · done
/* global LS_ORIGIN */
// questo è un worker classico (da un blob in un'origine opaca Chrome non accetta un worker «module»). Pyodide capisce
// che tipo di worker è provando importScripts: senza, carica i suoi moduli con import(), che è quello che serve (non
// esiste un pyodide.asm.js classico). E un programma non può caricare script con importScripts
Object.defineProperty(self, 'importScripts', { value: undefined });
const BASE = LS_ORIGIN + '/vendor/pyodide/';   // assoluto: Pyodide non accetta una base relativa (e qui siamo in un blob)
// i pacchetti copiati nella Life SuiteU: gli altri non ci sono (import → ModuleNotFoundError, con un consiglio)
const INCLUSI = new Set(['numpy', 'matplotlib', 'contourpy', 'cycler', 'fonttools', 'kiwisolver', 'packaging', 'pillow', 'pyparsing', 'python-dateutil', 'pytz', 'six']);
const ATTESA = 10 * 60 * 1000;   // dieci minuti senza input: il programma si ferma
const post = m => self.postMessage(m);

let py = null, booting = null, run = null;
const intr = new Int32Array(1);   // il «Ctrl+C» di Pyodide: lo scrive solo questo worker, durante l'attesa dell'input

const HELPER = String.raw`
import sys, os, io, json, base64, shutil, builtins, traceback
_LS_PROJ = '/home/pyodide/progetto'

def _ls_show(*args, **kw):
    import warnings
    import matplotlib.pyplot as plt
    from _lsjs import img
    for n in plt.get_fignums():
        fig = plt.figure(n)
        buf = io.BytesIO()
        with warnings.catch_warnings():   # avvisi interni di matplotlib sul salvataggio, non del programma
            warnings.simplefilter('ignore', DeprecationWarning)
            fig.savefig(buf, format='png', dpi=110, bbox_inches='tight')
        img(base64.b64encode(buf.getvalue()).decode('ascii'))
    plt.close('all')

def _ls_prepare(files_json):
    shutil.rmtree(_LS_PROJ, ignore_errors=True)
    os.makedirs(_LS_PROJ, exist_ok=True)
    for name, text in json.loads(files_json):
        with open(os.path.join(_LS_PROJ, os.path.basename(name)), 'w', encoding='utf-8') as f:
            f.write(text)
    # i moduli del progetto della volta prima si ricaricano (lista.py cambiato nell'editor)
    for k, m in list(sys.modules.items()):
        f = getattr(m, '__file__', None) or ''
        if f.startswith(_LS_PROJ + '/'):
            del sys.modules[k]
    os.chdir(_LS_PROJ)
    if _LS_PROJ not in sys.path:
        sys.path.insert(0, _LS_PROJ)

def _ls_run(main, mpl):
    if mpl:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        plt.show = _ls_show
    ret, tb = 0, ''
    try:
        with open(main, encoding='utf-8') as f:
            src = f.read()
        code = compile(src, main, 'exec')
        exec(code, {'__name__': '__main__', '__file__': main, '__builtins__': builtins})
    except SystemExit as e:
        c = e.code
        if c is None:
            ret = 0
        elif isinstance(c, int):
            ret = c
        else:
            print(c, file=sys.stderr)
            ret = 1
    except BaseException as e:
        t = e.__traceback__
        if t is not None and t.tb_frame.f_code is _ls_run.__code__:
            t = t.tb_next   # il passaggio dentro questa funzione non interessa
        tb = ''.join(traceback.format_exception(type(e), e, t)).replace(_LS_PROJ + '/', '')
        if isinstance(e, ModuleNotFoundError) and e.name:
            tb += ('\nNel laboratorio Python ha la libreria standard, numpy e matplotlib: il modulo «%s» non c\'è '
                   '(e non si può installare con pip).\n' % e.name.split('.')[0])
        ret = 130 if isinstance(e, KeyboardInterrupt) else 1
    finally:
        if mpl and 'matplotlib.pyplot' in sys.modules:
            try:
                _ls_show()
            except Exception as e:
                print('Non riesco a mostrare il grafico:', e, file=sys.stderr)
        try:
            sys.stdout.flush(); sys.stderr.flush()
        except Exception:
            pass
    return [ret, tb]
`;

async function boot() {
  const { loadPyodide } = await import(BASE + 'pyodide.mjs');
  const lock = await (await fetch(BASE + 'pyodide-lock.json')).json();
  lock.packages = Object.fromEntries(Object.entries(lock.packages).filter(([k]) => INCLUSI.has(k)));
  py = await loadPyodide({ indexURL: BASE, lockFileContents: lock, packageBaseUrl: BASE, env: { HOME: '/home/pyodide', MPLBACKEND: 'Agg' } });
  const dec = { out: new TextDecoder(), err: new TextDecoder() };
  // isatty: l'output arriva riga per riga (non a blocchi alla fine); input() scrive la domanda e la svuota prima di leggere
  py.setStdout({ write: b => { post({ t: 'out', s: dec.out.decode(b, { stream: true }) }); return b.length; }, isatty: true });
  py.setStderr({ write: b => { post({ t: 'err', s: dec.err.decode(b, { stream: true }) }); return b.length; }, isatty: true });
  // autoEOF: ogni lettura restituisce una riga sola (senza, Pyodide chiederebbe righe finché non riempie il suo buffer);
  // la fine dell'input la aggiunge solo dopo un testo senza a capo, e le righe da qui finiscono sempre con l'a capo
  py.setStdin({ stdin: leggiRiga, autoEOF: true });
  py.setInterruptBuffer(intr);
  py.registerJsModule('_lsjs', { img: b64 => post({ t: 'img', png: b64 }) });
  py.runPython(HELPER);
}
const pronto = () => booting || (booting = boot().then(
  () => post({ t: 'ready', version: py.version }),
  err => { booting = null; py = null; post({ t: 'bootfail', s: String(err?.message || err) }); throw err; },
));

// una riga per input(): la chiede alla console (tramite il server) e aspetta. null = fine dell'input
function leggiRiga() {
  if (!run) return null;
  post({ t: 'input' });
  const t0 = Date.now(), r0 = run;
  try { return aspettaRiga(t0); } finally { r0.attesa += Date.now() - t0; }   // il tempo d'attesa non conta come calcolo
}
function aspettaRiga(t0) {
  for (;;) {
    let r;
    try {
      const x = new XMLHttpRequest();
      // senza corpo e senza intestazioni: una richiesta «semplice» (nessun preflight); vale solo l'id segreto
      x.open('POST', `${LS_ORIGIN}/api/code/stdin/${run.id}/wait`, false);
      x.send();
      if (x.status !== 200) throw new Error('errore ' + x.status);
      r = JSON.parse(x.responseText);
    } catch (e) {
      post({ t: 'sys', s: `L'input non arriva: ${e.message}. Il programma riceve la fine dell'input.` });
      return null;
    }
    if (r.t === 'line') { post({ t: 'got' }); return r.s + '\n'; }
    if (r.t === 'eof') { post({ t: 'got', eof: true }); return null; }
    if (r.t === 'stop') { run.stop = true; intr[0] = 2; return null; }
    if (Date.now() - t0 > ATTESA) { run.timeout = true; intr[0] = 2; return null; }
  }
}

async function esegui({ id, files, main, mpl }) {
  try { await pronto(); } catch { return; }
  run = { id, stop: false, timeout: false, attesa: 0 };
  intr[0] = 0;
  const sorgenti = files.filter(f => f.name.endsWith('.py')).map(f => f.text).join('\n');
  try {
    // numpy e matplotlib si caricano solo se il codice li importa (la prima volta ci vuole qualche secondo)
    await py.loadPackagesFromImports(sorgenti, {
      messageCallback: m => { const p = /^Loading (.+)$/.exec(m); if (p) post({ t: 'status', s: 'pacchetti', what: p[1] }); },
      errorCallback: m => post({ t: 'sys', s: m }),
    });
  } catch (e) { post({ t: 'sys', s: 'Non riesco a caricare un pacchetto: ' + (e?.message || e) }); }
  post({ t: 'status', s: 'esegue' });
  let ret = 1, tb = '';
  const t0 = performance.now();
  try {
    py.globals.get('_ls_prepare')(JSON.stringify(files.map(f => [f.name, f.text])));
    const r = py.globals.get('_ls_run')(main, !!mpl);
    [ret, tb] = r.toJs(); r.destroy();
  } catch (e) { tb = String(e?.message || e); }
  const ms = Math.max(0, performance.now() - t0 - run.attesa);
  const { stop, timeout } = run;
  run = null; intr[0] = 0;
  post({ t: 'done', code: stop || timeout ? 130 : ret, tb: stop || timeout ? '' : tb, ms, stopped: stop, timeout });
}

self.onmessage = e => {
  const m = e.data;
  if (m.t === 'boot') pronto().catch(() => { });
  else if (m.t === 'run') esegui(m);
};
