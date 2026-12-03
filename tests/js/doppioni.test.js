// Doppioni al caricamento dei materiali: l'impronta sha256 calcolata nel browser (quella in JavaScript, usata quando
// crypto.subtle manca, contro i vettori di prova del NIST e contro crypto.subtle), il nome libero «nome (2).pdf» e
// la classificazione dei file già presenti (stesso contenuto, oppure stesso nome con contenuto diverso).
import { prova, uguale, vero } from './prova.js';
import { creaSha256, impronta } from '/js/impronta.js';
import { nomeLibero, classificaDoppioni } from '/js/folders.js';

const testo = s => new TextEncoder().encode(s);
const sha = dati => { const h = creaSha256(); h.update(dati); return h.hex(); };
const subtle = async dati => [...new Uint8Array(await crypto.subtle.digest('SHA-256', dati))].map(x => x.toString(16).padStart(2, '0')).join('');
// byte pseudo-casuali ripetibili
function byte(n, seme = 1) {
  const a = new Uint8Array(n);
  let x = seme >>> 0 || 1;
  for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; a[i] = x & 255; }
  return a;
}

prova('sha256 in JavaScript: i vettori di prova del NIST (FIPS 180-4)', () => {
  uguale(sha(testo('')), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'vuoto');
  uguale(sha(testo('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'abc');
  uguale(sha(testo('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1', '448 bit');
  uguale(sha(testo('a'.repeat(1000000))), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0', 'un milione di «a»');
});

prova('sha256 in JavaScript uguale a crypto.subtle, a pezzi di ogni misura (bordi dei blocchi da 64 byte)', async () => {
  for (const n of [1, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000, 70001]) {
    const d = byte(n, n), atteso = await subtle(d);
    uguale(sha(d), atteso, `${n} byte in un pezzo`);
    for (const passo of [1, 7, 63, 64, 65, 1000]) {
      const h = creaSha256();
      for (let o = 0; o < n; o += passo) h.update(d.subarray(o, o + passo));
      uguale(h.hex(), atteso, `${n} byte a pezzi da ${passo}`);
    }
  }
});

prova('impronta di un File: crypto.subtle e JavaScript a pezzi da 4 MB danno lo stesso risultato', async () => {
  for (const n of [0, 3, 4 * 1024 * 1024 + 7]) {
    const f = new File([byte(n, 9)], 'x.pdf');
    const a = await impronta(f), b = await impronta(f, { soloJs: true });
    uguale(b, a, `${n} byte`);
    vero(/^[0-9a-f]{64}$/.test(a), 'esadecimale di 64 cifre');
  }
});

prova('nome libero per «Tieni entrambi»: «nome (2).pdf», poi (3)…, senza estensione, nomi con (n) e maiuscole', () => {
  uguale(nomeLibero('appunti.pdf', new Set(['appunti.pdf'])), 'appunti (2).pdf');
  uguale(nomeLibero('appunti.pdf', new Set(['appunti.pdf', 'appunti (2).pdf'])), 'appunti (3).pdf');
  uguale(nomeLibero('Appunti.PDF', new Set(['appunti.pdf', 'appunti (2).pdf'])), 'Appunti (3).PDF');
  uguale(nomeLibero('appunti (2).pdf', new Set(['appunti.pdf', 'appunti (2).pdf'])), 'appunti (3).pdf');
  uguale(nomeLibero('LEGGIMI', new Set(['leggimi'])), 'LEGGIMI (2)');
  uguale(nomeLibero('archivio.tar.gz', new Set(['archivio.tar.gz'])), 'archivio.tar (2).gz');
});

prova('i doppioni: stesso contenuto (anche con un altro nome) o stesso nome con contenuto diverso', () => {
  const esistenti = [
    { id: 'a', filename: 'Lezione 1.pdf', size: 100, sha256: 'aaa' },
    { id: 'b', filename: 'esame.pdf', size: 200, sha256: 'bbb' },
    { id: 'c', filename: 'vecchio.pdf', size: 300, sha256: null },   // impronta sconosciuta (file mancante)
  ];
  const f = (name, size, sha = null) => ({ file: { name, size }, sha });
  const r = classificaDoppioni([
    f('copia.pdf', 100, 'aaa'),        // stesso contenuto, altro nome
    f('ESAME.pdf', 200, 'zzz'),        // stesso nome (maiuscole), stessa dimensione, contenuto diverso
    f('esame.pdf', 999),               // stesso nome, dimensione diversa
    f('nuovo.pdf', 100, 'ccc'),        // stessa dimensione, contenuto diverso, nome nuovo: non è un doppione
    f('vecchio.pdf', 300, 'ddd'),      // l'impronta del vecchio non si conosce: conta il nome
    f('altro.pdf', 300, null),
  ], esistenti);
  uguale(JSON.stringify(r.map(d => [d.i, d.tipo, d.m.id])), JSON.stringify([[0, 'uguale', 'a'], [1, 'nome', 'b'], [2, 'nome', 'b'], [4, 'nome', 'c']]));
});
