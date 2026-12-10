// ============ LA CONSOLE DEL LABORATORIO CODICE ============
// Output e errori del programma (in colori diversi), le risposte che scrivi accanto alle domande, i grafici come
// immagini, e la riga per l'input: Invio manda la riga al programma, Ctrl+D (o «Fine input») la fine dell'input.
// Le righe che citano un file del progetto e una riga (errori di compilazione, traceback di Python, AddressSanitizer…)
// diventano collegamenti: portano a quella riga nell'editor.
import { esc, I } from './util.js';

const MAX_RIGHE = 6000;   // oltre, le righe più vecchie lasciano il posto alle nuove
const MAX_RIGA_COLLEGAMENTI = 2000;   // una riga più lunga non si cerca: le espressioni regolari rallentano (L5)

// dove punta una riga della console: { file, riga, col, da, a } (da/a = la parte da rendere cliccabile) oppure null
const PATTERN = [
  // Python: File "main.py", line 4, in <module>
  [/File "([^"]+)", line (\d+)/, m => ({ file: m[1], riga: +m[2] })],
  // AddressSanitizer: #0 0x1000 in main main.c:12:5
  [/ in \S+ ((?:[^\s:]*\/)?[\w.-]+\.(?:c|h|cc|cpp|cxx|hpp|hh)):(\d+)(?::(\d+))?/, m => ({ file: m[1], riga: +m[2], col: +m[3] || 1, skip: m[0].indexOf(m[1]) })],
  // clang, gcc, UBSan: main.c:12:5: error: …   (anche «In file included from lista.h:3:»)
  [/((?:[^\s:]*\/)?[\w.-]+\.(?:c|h|cc|cpp|cxx|hpp|hh|py|m)):(\d+)(?::(\d+))?(?=:|,|$)/, m => ({ file: m[1], riga: +m[2], col: +m[3] || 1 })],
  // MSVC: main.c(12): error C2065
  [/((?:[^\s(]*[\\/])?[\w.-]+\.(?:c|h|cc|cpp|cxx|hpp|hh))\((\d+)(?:,(\d+))?\)/, m => ({ file: m[1], riga: +m[2], col: +m[3] || 1 })],
  // Octave: parse error near line 3 of file /…/main.m   ·   error: … near line 3, column 5
  [/near line (\d+)(?:,? column (\d+))?(?: of file (\S+))?/, m => ({ file: m[3] || '', riga: +m[1], col: +m[2] || 1, octave: true })],
];
const base = p => p.split(/[\\/]/).pop();

export function trovaPosto(testo, files, principale) {
  if (testo.length > MAX_RIGA_COLLEGAMENTI) return null;
  for (const [re, f] of PATTERN) {
    const m = re.exec(testo);
    if (!m) continue;
    const p = f(m);
    p.file = p.file ? base(p.file) : principale;
    if (!files.includes(p.file)) continue;
    const da = m.index + (p.skip || 0);
    return { ...p, da, a: m.index + m[0].length };
  }
  return null;
}

// host: dove va la console; files(): i nomi dei file del progetto; principale(): il file che parte
export function creaConsole({ files = () => [], principale = () => '', onRiga, onFine, onVai } = {}) {
  const root = document.createElement('div');
  root.className = 'kc';
  root.innerHTML = `<div class="kc-prep" hidden><label><span>Input preparato <small>una riga per ogni valore che il programma chiederà; quando finiscono, scrivi tu</small></span>
      <textarea class="in kc-prept" rows="3" spellcheck="false" placeholder="5&#10;3&#10;Mario"></textarea></label></div>
    <div class="kc-out" role="log" aria-label="Output del programma" tabindex="0"><div class="kc-vuota">${I.code}<span>Premi <b>Avvia</b> (<kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}</kbd>+<kbd>Invio</kbd>): l'output del programma compare qui, e quando ti chiede un valore lo scrivi qui sotto.</span></div></div>
    <form class="kc-in" hidden><span class="kc-pr" aria-hidden="true">›</span>
      <input class="kc-field" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" aria-label="Input del programma" placeholder="Scrivi e premi Invio">
      <button type="button" class="btn ghost sm kc-eof" title="Manda la fine dell'input (Ctrl+D)">Fine input</button></form>`;
  const out = root.querySelector('.kc-out'), form = root.querySelector('.kc-in'), field = root.querySelector('.kc-field');
  const prep = root.querySelector('.kc-prep'), prepT = root.querySelector('.kc-prept');
  let cur = null, curK = '', coda = [], raf = 0, storia = [], hi = -1, testo = [];

  const vicinoFondo = () => out.scrollHeight - out.scrollTop - out.clientHeight < 60;
  const riga = k => { const d = document.createElement('div'); d.className = 'kc-l ' + k; out.appendChild(d); return d; };
  // una riga finita: se cita un file del progetto diventa cliccabile
  const chiudi = el => {
    if (!el || el._linked) return;
    el._linked = true;
    if (el.firstElementChild) return;   // c'è già qualcosa dentro (la tua risposta): resta com'è
    const t = el.textContent;
    if (!t) return;
    const p = trovaPosto(t, files(), principale());
    if (!p) return;
    el.innerHTML = `${esc(t.slice(0, p.da))}<a href="#" class="kc-loc" data-file="${esc(p.file)}" data-riga="${p.riga}" data-col="${p.col || 1}" title="Vai alla riga ${p.riga} di ${esc(p.file)}">${esc(t.slice(p.da, p.a))}</a>${esc(t.slice(p.a))}`;
  };
  // il testo arriva a pezzi: la riga in corso (cur) si allunga finché non arriva un a capo
  const scrivi = (k, s) => {
    const parti = s.split('\n');
    for (let i = 0; i < parti.length; i++) {
      if (i > 0) { if (!cur) { cur = riga(k); curK = k; } chiudi(cur); cur = null; }   // un a capo (anche su una riga vuota)
      const pz = parti[i];
      if (!pz) continue;
      if (cur && curK !== k) { chiudi(cur); cur = null; }   // output ed errori non si mescolano sulla stessa riga
      if (!cur) { cur = riga(k); curK = k; }
      cur.appendChild(document.createTextNode(pz));
    }
  };
  const flush = () => {
    raf = 0;
    const giu = vicinoFondo();
    for (const op of coda) op();
    coda = [];
    const tante = out.childElementCount - MAX_RIGHE;
    for (let i = 0; i < tante; i++) out.firstElementChild.remove();
    if (giu) out.scrollTop = out.scrollHeight;
  };
  const metti = op => { coda.push(op); if (!raf) raf = requestAnimationFrame(flush); };
  const ricorda = (k, s) => { testo.push([k, s]); };

  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = field.value;
    field.value = ''; hi = -1;
    if (v) storia.push(v);
    onRiga?.(v);
  });
  field.addEventListener('keydown', e => {
    if ((e.key === 'd' || e.key === 'D') && e.ctrlKey) { e.preventDefault(); onFine?.(); return; }
    // freccia su/giù: le risposte già date
    if (e.key === 'ArrowUp' && storia.length) { e.preventDefault(); hi = hi < 0 ? storia.length - 1 : Math.max(0, hi - 1); field.value = storia[hi]; }
    if (e.key === 'ArrowDown' && hi >= 0) { e.preventDefault(); hi = hi + 1 < storia.length ? hi + 1 : -1; field.value = hi < 0 ? '' : storia[hi]; }
  });
  root.querySelector('.kc-eof').addEventListener('click', () => onFine?.());
  out.addEventListener('click', e => {
    const a = e.target.closest('.kc-loc');
    if (!a) return;
    e.preventDefault();
    onVai?.(a.dataset.file, +a.dataset.riga, +a.dataset.col);
  });

  return {
    el: root,
    // una nuova esecuzione: la console si svuota e mostra cosa parte
    nuova(titolo) {
      coda = []; cancelAnimationFrame(raf); raf = 0;
      out.innerHTML = ''; cur = null; testo = [];
      const d = riga('sys kc-start'); d.textContent = titolo;
      ricorda('sys', titolo + '\n');
    },
    pulisci() {
      coda = []; cancelAnimationFrame(raf); raf = 0; cur = null; testo = [];
      out.innerHTML = '';
    },
    scrivi(k, s) { if (!s) return; ricorda(k, s); metti(() => scrivi(k, s)); },
    // una riga del sistema (non del programma): avvisi, fine dell'esecuzione
    sys(s, cls = '') { ricorda('sys', s + '\n'); metti(() => { chiudi(cur); cur = null; const d = riga('sys ' + cls); d.textContent = s; }); },
    // quello che hai scritto, accanto alla domanda (preparato = preso dall'«Input preparato»)
    eco(s, { preparato = false, fine = false } = {}) {
      ricorda('in', fine ? '⌃D\n' : s + '\n');
      metti(() => {
        if (!cur) { cur = riga('out'); curK = 'out'; }
        const sp = document.createElement('span');
        sp.className = 'kc-eco' + (preparato ? ' prep' : '') + (fine ? ' eof' : '');
        sp.textContent = fine ? 'fine input' : s;
        if (preparato) sp.title = "Dall'input preparato";
        cur.appendChild(sp);
        cur._linked = true; cur = null;
      });
    },
    immagine(b64) {
      ricorda('sys', '[grafico]\n');
      metti(() => {
        chiudi(cur); cur = null;
        // l'immagine arriva dal programma: solo base64 vero, e messa come proprietà (mai dentro innerHTML, dove un
        // «x" onerror="…» eseguirebbe codice nella pagina)
        if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return;
        const f = document.createElement('figure'); f.className = 'kc-img';
        const img = document.createElement('img');
        img.alt = 'Grafico del programma'; img.src = 'data:image/png;base64,' + b64;
        f.appendChild(img);
        out.appendChild(f);
        img.addEventListener('load', () => { out.scrollTop = out.scrollHeight; }, { once: true });
      });
    },
    // la riga dell'input: visibile durante l'esecuzione; attesa = il programma sta aspettando (prende il fuoco)
    input(visibile, { attesa = false, fuoco = true } = {}) {
      form.hidden = !visibile;
      form.classList.toggle('attesa', !!attesa);
      root.classList.toggle('running', !!visibile);
      if (visibile && attesa && fuoco) requestAnimationFrame(() => { if (!form.hidden && !field.matches(':focus')) field.focus({ preventScroll: true }); out.scrollTop = out.scrollHeight; });
    },
    focusInput() { if (!form.hidden) field.focus(); },
    // «Input preparato»
    preparato: {
      get aperto() { return !prep.hidden; },
      apri(on) { prep.hidden = !on; if (on) prepT.focus(); },
      get testo() { return prepT.value; },
      set testo(v) { prepT.value = v || ''; },
      righe() { const t = prepT.value.replace(/\r/g, ''); return t ? t.replace(/\n$/, '').split('\n') : []; },
      el: prepT,
    },
    // il testo della console (output, errori e risposte), per il tutor
    trascrizione(max = 12000) {
      const s = testo.map(([k, x]) => (k === 'in' ? '⟨' + x.replace(/\n$/, '') + '⟩\n' : x)).join('');
      return s.length > max ? '…\n' + s.slice(-max) : s;
    },
    // le righe con un file e una riga (per sottolineare gli errori nell'editor)
    posti() {
      flush();
      return [...out.querySelectorAll('.kc-l')].map(l => {
        const t = l.textContent, p = trovaPosto(t, files(), principale());
        return p ? { ...p, testo: t, err: l.classList.contains('err') || /error|errore/i.test(t) } : null;
      }).filter(Boolean);
    },
  };
}
