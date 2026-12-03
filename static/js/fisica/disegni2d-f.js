// ============ LABORATORIO FISICA: I DISEGNI 2D DELL'INDUZIONE (fase 5) ============
// Binari con la barra, spira che attraversa la zona del campo, alternatore visto in sezione. La superficie che
// conta per il flusso è velata di viola; la corrente indotta ha le sue frecce (arancioni, come le cariche positive che
// si muovono) lungo il circuito, nel verso dato dalla legge di Lenz. I vettori (v, F_B, F) li aggiunge vista2d.js.
import { pt, zigzag } from './vista2d.js';
import { n2, testo } from './disegni2d.js';
import { punta } from './disegni2d-c.js';
import { grigliaB, filoSezione, fc } from './disegni2d-d.js';
import { fmt } from './unita.js';

// le frecce della corrente lungo un circuito chiuso (punti in pixel, nel verso antiorario del mondo): una a metà di
// ogni lato, girate se la corrente è negativa (verso orario)
function frecceCorrente(P, I) {
  if (!I) return '';
  const pts = I > 0 ? P : [...P].reverse();
  let s = '';
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 24) continue;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    s += punta((a[0] + b[0]) / 2 + ux * 6, (a[1] + b[1]) / 2 + uy * 6, ux, uy, 11, 5, 'f2-corr');
  }
  return s;
}
const valori = righe => testo(10, 16, righe.filter(Boolean).join(' · '), 'f2-nota', 'start');

// ================================================================ BARRA SUI BINARI (vista dall'alto)
// se la barra va lontano la vista la segue (camera): binari e resistenza si disegnano con lei, il campo resta fermo
const barra_binari = {
  camera: (S, st) => Math.max(0, S.corpi.barra.x - st.moto.geo.xcam),
  ingombro(moto) {
    const g = moto.geo, X = Math.max(Math.min(g.xmax, g.xcam + g.L), g.x0 + 0.2 * g.L), S = Math.max(X, g.L);
    return [-0.14 * S, -g.L / 2 - 0.42 * g.L, X + 0.12 * S, g.L / 2 + 0.42 * g.L];
  },
  fisso(D, st) {
    const g = st.moto.geo, [x0, y0, x1, y1] = D.mondo();
    return grigliaB(D.X(x0), D.Y(y1) + 22, D.X(x1), D.Y(y0) - 26, Math.sign(g.B), 44);
  },
  mobile(D, S, st) {
    const g = st.moto.geo, x = S.corpi.barra.x, L = g.L, out = [];
    for (const y of [L / 2, -L / 2]) out.push(`<line class="f2-binario" x1="${n2(D.X(0))}" y1="${n2(D.Y(y))}" x2="${n2(Math.min(D.X(g.xmax + 2 * L), D.W + 40))}" y2="${n2(D.Y(y))}"/>`);
    // la resistenza che chiude i binari in x = 0
    const [rx, ra] = D.P([0, L / 2]), [, rb] = D.P([0, -L / 2]);
    if (rx > -20) out.push(zigzag(rx, ra, rx, rb, 6, 6), testo(rx - 10, (ra + rb) / 2 + 4, 'R', 'f2-nota', 'end'));
    const [ax, ay] = D.P([0, L / 2]), [bx, by] = D.P([x, -L / 2]);
    // la superficie del circuito (quella del flusso) e la barra
    out.push(`<rect class="f2-flusso" x="${n2(Math.min(ax, bx))}" y="${n2(ay)}" width="${n2(Math.abs(bx - ax))}" height="${n2(by - ay)}"/>`);
    out.push(`<line class="f2-barra" x1="${n2(bx)}" y1="${n2(D.Y(L / 2 + 0.08 * L))}" x2="${n2(bx)}" y2="${n2(D.Y(-L / 2 - 0.08 * L))}"/>`);
    // il circuito in verso antiorario: binario sotto verso +x, barra verso +y, binario sopra verso −x, resistenza verso −y
    if (st.opz.corrente !== false) out.push(frecceCorrente([[ax, by], [bx, by], [bx, ay], [ax, ay]], S.val.I));
    out.push(valori([`ε = ${fc(S.val.fem, 'potenziale')}`, `I = ${fc(S.val.I, 'corrente')}${S.val.I ? ` (${S.val.I > 0 ? 'antioraria' : 'oraria'})` : ''}`, `Φ = ${fc(S.val.Phi, 'flusso_magnetico')}`, `B ${g.B > 0 ? '⊙' : g.B < 0 ? '⊗' : '= 0'}`]));
    return out.join('');
  },
};

// ================================================================ SPIRA CHE ATTRAVERSA UNA ZONA DI CAMPO
const spira_campo = {
  ingombro(moto) {
    const g = moto.geo, xa = Math.min(g.xmin, 0), xb = Math.max(g.xmax, g.D), S = Math.max(xb - xa, g.b), H = Math.max(g.b * 0.85, 0.22 * S);
    return [xa - 0.06 * S, -H, xb + 0.06 * S, H];
  },
  fisso(D, st) {
    const g = st.moto.geo, [, y0, , y1] = D.mondo(), out = [], [xa, ya] = D.P([0, y1]), [xb, yb] = D.P([g.D, y0]);
    out.push(`<rect class="f2-zonab forte" x="${n2(xa)}" y="${n2(ya + 22)}" width="${n2(xb - xa)}" height="${n2(yb - ya - 48)}"/>`);
    out.push(grigliaB(xa, ya + 26, xb, yb - 28, Math.sign(g.B), 34));
    for (const x of [xa, xb]) out.push(`<line class="f2-bordo" x1="${n2(x)}" y1="${n2(ya + 22)}" x2="${n2(x)}" y2="${n2(yb - 26)}"/>`);
    out.push(testo((xa + xb) / 2, ya + 38, `zona del campo, D = ${fmt(g.D, 'm')}`));
    return out.join('');
  },
  mobile(D, S, st) {
    const g = st.moto.geo, x = S.corpi.spira.x, out = [];
    const [ax, ay] = D.P([x, g.b / 2]), [bx, by] = D.P([x + g.a, -g.b / 2]);
    out.push(`<rect class="f2-spira-r" x="${n2(ax)}" y="${n2(ay)}" width="${n2(bx - ax)}" height="${n2(by - ay)}"/>`);
    // il verso antiorario: lato sotto verso +x, lato davanti verso +y, lato sopra verso −x, lato dietro verso −y
    if (st.opz.corrente !== false) out.push(frecceCorrente([[ax, by], [bx, by], [bx, ay], [ax, ay]], S.val.I));
    out.push(valori([`Φ = ${fc(S.val.Phi, 'flusso_magnetico')}`, `ε = ${fc(S.val.fem, 'potenziale')}`, `I = ${fc(S.val.I, 'corrente')}${S.val.I ? ` (${S.val.I > 0 ? 'antioraria' : 'oraria'})` : ''}`]));
    return out.join('');
  },
};

// ================================================================ ALTERNATORE (sezione: l'asse esce dal foglio)
const alternatore = {
  ingombro(moto) { const a = moto.geo.a; return [-1.22 * a, -0.8 * a, 1.22 * a, 0.8 * a]; },
  fisso(D, st) {
    const g = st.moto.geo, a = g.a, out = [];
    // le espansioni polari: N a sinistra, S a destra (B va da N a S, lungo +x)
    for (const [x, nome, cls] of [[-1, 'N', 'nord'], [1, 'S', 'sud']]) {
      const [px, py] = D.P([x > 0 ? 0.78 * a : -1.08 * a, 0.62 * a]), w = 0.3 * a * D.s, h = 1.24 * a * D.s;
      out.push(`<rect class="f2-polo ${cls}" x="${n2(px)}" y="${n2(py)}" width="${n2(w)}" height="${n2(h)}" rx="3"/>`, testo(px + w / 2, py + h / 2 + 5, nome, 'f2-polot'));
    }
    if (g.B) for (const y of [-0.45, -0.22, 0, 0.22, 0.45]) {
      const [xa, yy] = D.P([-0.76 * a, y * a]), [xb] = D.P([0.76 * a, y * a]);
      out.push(`<line class="f2-lb" x1="${n2(xa)}" y1="${n2(yy)}" x2="${n2(xb)}" y2="${n2(yy)}"/>`, punta(xa + (xb - xa) * 0.18, yy, 1, 0, 7, 3, 'f2-lbf'), punta(xa + (xb - xa) * 0.86, yy, 1, 0, 7, 3, 'f2-lbf'));
    }
    // il verso di rotazione (antiorario) attorno all'asse
    const [ox, oy] = D.P([0, 0]), r = 0.66 * a * D.s;
    out.push(`<path class="f2-ang" d="M ${pt(ox + r * Math.cos(0.5), oy - r * Math.sin(0.5))} A ${n2(r)} ${n2(r)} 0 0 0 ${pt(ox + r * Math.cos(1.25), oy - r * Math.sin(1.25))}"/>`, punta(ox + r * Math.cos(1.3), oy - r * Math.sin(1.3), -Math.sin(1.3), -Math.cos(1.3), 7, 3, 'f2-angf'), testo(ox + (r + 12) * Math.cos(0.9), oy - (r + 12) * Math.sin(0.9), 'ω'));
    out.push(`<circle class="f2-perno" cx="${n2(ox)}" cy="${n2(oy)}" r="3"/>`);
    if (g.dinamo) out.push(testo(10, D.H - 30, 'con il commutatore la corrente nel circuito esterno non cambia verso', 'f2-nota', 'start'));
    return out.join('');
  },
  mobile(D, S, st) {
    const g = st.moto.geo, a = g.a, th = S.corpi.spira.th, Ic = S.corpi.spira.Ic, out = [];
    const u = [-Math.sin(th), Math.cos(th)], r1 = D.P([u[0] * a / 2, u[1] * a / 2]), r2 = D.P([-u[0] * a / 2, -u[1] * a / 2]), [ox, oy] = D.P([0, 0]);
    out.push(`<line class="f2-bobina-s" x1="${n2(r2[0])}" y1="${n2(r2[1])}" x2="${n2(r1[0])}" y2="${n2(r1[1])}"/>`);
    // la normale n e l'angolo θ tra n e B
    const n = [Math.cos(th), Math.sin(th)], ln = 0.42 * a * D.s, ex = ox + n[0] * ln, ey = oy - n[1] * ln;
    out.push(`<line class="f2-ang" x1="${n2(ox)}" y1="${n2(oy)}" x2="${n2(ex)}" y2="${n2(ey)}" stroke-dasharray="4 3"/>`, punta(ex, ey, n[0], -n[1], 7, 3, 'f2-angf'), testo(ex + n[0] * 12, ey - n[1] * 12 + 4, 'n'));
    const thn = Math.atan2(Math.sin(th), Math.cos(th)), ra = 0.2 * a * D.s;
    if (Math.abs(thn) > 0.08) out.push(`<path class="f2-ang" d="M ${pt(ox + ra, oy)} A ${n2(ra)} ${n2(ra)} 0 0 ${thn > 0 ? 0 : 1} ${pt(ox + ra * Math.cos(thn), oy - ra * Math.sin(thn))}"/>`, testo(ox + (ra + 9) * Math.cos(thn / 2), oy - (ra + 9) * Math.sin(thn / 2) + 4, 'θ'));
    // i due lati in sezione: nel lato 1 la corrente esce dal foglio se Ic > 0
    const on = st.opz.corrente !== false;
    out.push(filoSezione(r1[0], r1[1], on ? Ic : 0, '1'), filoSezione(r2[0], r2[1], on ? -Ic : 0, '2'));
    out.push(valori([`Φ = ${fc(S.val.Phi, 'flusso_magnetico')}`, `ε = ${fc(S.val.fem, 'potenziale')}`, `I = ${fc(S.val.I, 'corrente')}`, `θ = ${fmt(S.val.theta, '°', 3)}`]));
    return out.join('');
  },
};

export const DISEGNI_F = { barra_binari, spira_campo, alternatore };
