import * as THREE from 'three';
import { OrbitControls } from './three/OrbitControls.js';
import { weite, zwischen, schwerpunkt, richtung, nachInnen, drin, versatz, fusspunkt, wuerfel } from './geometrie.js';
import { belebe, stelle, ort, belebeHeute, sturz, GLIEDER } from './leben.js';

const $ = (id) => document.getElementById(id);
// Ladeschirm: ein Schritt je geladener Datei und je Bauabschnitt
const LADESCHRITTE = 32;
let ladeschritt = 0;
function geschafft(was) {
  $('ladebalken').value = ++ladeschritt / LADESCHRITTE;
  $('laden').style.setProperty('--anteil', ladeschritt / LADESCHRITTE);
  return was;
}
// Vor jedem längeren Rechenstück aufrufen, sonst käme der Browser nicht zum Zeichnen. Im verdeckten Tab gibt es keine Bilder, dort geht es nach 100 ms weiter
async function abschnitt(text) {
  $('meldung').textContent = text;
  geschafft();
  await new Promise((weiter) => { requestAnimationFrame(() => setTimeout(weiter)); setTimeout(weiter, 100); });
}
const BELEGE = {
  belegt: ['Belegt durch Foto, Grundriss oder erhaltenen Bau', '#3f7a55'],
  plan: ['Aus dem Plan von 1767', '#5b8fbd'],
  karte: ['Aus der Karte von 1882', '#7a68ab'],
  atlas: ['Aus den Festungsplänen um 1872 und 1887', '#3c434c'],
  analogie: ['Analogie zu Neuf-Brisach', '#dba843'],
  vermutet: ['Vermutet', '#b8402f'],
};
const F = Object.fromEntries(Object.entries({
  wiese: '#848f5f', graben: '#76834f', gras: '#6c7b4c', pflaster: '#a79d8b', sand: '#b5a888', mauer: '#a3957f', weg: '#bfb294',
  wasser: '#5e8f92', holz: '#4a3324', traufe: '#6f5f50', schiefer: '#5f6369', putz: '#dccfb2', sandstein: '#b8a78c', quader: '#c2b79e',
  kamin: '#94705f', dunkel: '#3b342c', nische: '#93805f', stamm: '#5b4632', krone: '#566b3b', haube: '#4d555f', hof: '#a99a78', latten: '#8a745c', tor: '#6f5a45', backstein: '#a0705a', schotter: '#8f887c', schlick: '#7d715a', flur: '#ffffff',
}).map(([k, v]) => [k, new THREE.Color(v)]));
const ZIEGEL = ['#7d5244', '#845a4a', '#6f4b3f', '#806254', '#684a40'].map((c) => new THREE.Color(c));
const PUTZ = ['#ded5c0', '#d3c5a6', '#e2dccd', '#c8bca3', '#d4c4b0'].map((c) => new THREE.Color(c));
const SOHLE = -5;
// Oberfläche je Farbe. Kachelmaße in Metern, die Bilder (Poly Haven, CC0) sind auf Helligkeit 0,5 normiert
const KACHEL = { ziegel: [2.6, 2.6], schiefer: [3, 2.07], putz: [3.2, 3.2], stein: [3, 3], pflaster: [2, 2], gras: [4, 4], acker: [4, 4], weg: [4, 4], wasser: [30, 30], flur: [4, 4], backstein: [1.04, 1], bretter: [1.6, 3.2], quader: [2.4, 2.4] };
const OBERFLAECHE = new Map([
  ...ZIEGEL.map((c) => [c, 'ziegel']), ...PUTZ.map((c) => [c, 'putz']),
  ...Object.entries({
    wiese: 'gras', graben: 'gras', gras: 'gras', pflaster: 'pflaster', sand: 'weg', hof: 'weg', weg: 'weg', mauer: 'stein', sandstein: 'quader',
    quader: 'quader', kamin: 'backstein', backstein: 'backstein', latten: 'bretter', tor: 'bretter', schotter: 'weg', schlick: 'weg', flur: 'flur', schiefer: 'schiefer', haube: 'schiefer', wasser: 'wasser',
  }).map(([k, name]) => [F[k], name]),
]);

// ---------- Geometrie: Punkte sind [x, z] in Metern, Flächen landen als Dreiecke in einem Topf je Oberfläche ----------

// UV in Metern: waagerecht und in Falllinie der Fläche, damit Ziegelreihen parallel zur Traufe laufen
function kachelUV(a, b, c, [breite, hoehe]) {
  const [ux, uy, uz, vx, vy, vz] = [0, 1, 2].map((i) => b[i] - a[i]).concat([0, 1, 2].map((i) => c[i] - a[i]));
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, w = Math.hypot(nx, nz), steil = w / Math.hypot(w, ny);
  if (!(steil > 0.3)) return [a, b, c].map((p) => [p[0] / breite, p[2] / hoehe]);
  return [a, b, c].map((p) => [(p[0] * nz - p[2] * nx) / w / breite, p[1] / steil / hoehe]);
}
function dreieck(t, a, b, c, farbe, uv, bild = 'fassade') {
  const name = uv ? bild : OBERFLAECHE.get(farbe) ?? 'schlicht';
  const topf = (t[name] ??= { pos: [], uv: [], farbe: [] });
  topf.pos.push(...a, ...b, ...c);
  topf.farbe.push(farbe.r, farbe.g, farbe.b, farbe.r, farbe.g, farbe.b, farbe.r, farbe.g, farbe.b);
  topf.uv.push(...(uv ?? kachelUV(a, b, c, KACHEL[name] ?? [1, 1])).flat());
}
function viereck(t, a, b, c, d, farbe, uv, bild) {
  dreieck(t, a, b, c, farbe, uv && [uv[0], uv[1], uv[2]], bild);
  dreieck(t, a, c, d, farbe, uv && [uv[0], uv[2], uv[3]], bild);
}
const hoch = ([x, z], y) => [x, y, z];

function deckel(t, polygon, y, farbe, loecher = []) {
  const flach = [polygon, ...loecher].flat(), vec = (r) => r.map((p) => new THREE.Vector2(...p));
  for (const f of THREE.ShapeUtils.triangulateShape(vec(polygon), loecher.map(vec))) dreieck(t, ...f.map((i) => hoch(flach[i], y)), farbe);
}
// Das Fassadenbild hat 4 Achsen x 4 Geschosse, unten die Türen. Der Versatz hängt nur vom Ort ab.
function wand(t, a, b, y0, y1, farbe, geschosse, bild) {
  const n = Math.max(1, Math.round(weite(a, b) / 3.1)) / 4, u = (Math.abs(Math.round(a[0] * 7 + a[1] * 13)) % 4) / 4, h = geschosse / 4;
  viereck(t, hoch(a, y0), hoch(b, y0), hoch(b, y1), hoch(a, y1), farbe, geschosse ? [[u, 0], [u + n, 0], [u + n, h], [u, h]] : null, bild);
}
function prisma(t, polygon, y0, y1, seite, oben, geschosse, bild) {
  polygon.forEach((a, i) => wand(t, a, polygon[(i + 1) % polygon.length], y0, y1, seite, geschosse, bild));
  deckel(t, polygon, y1, oben);
}

// Querschnitt [[Abstand nach innen, Höhe, Farbe], …] an einer Linie entlangziehen, Höhen gelten über dem Gelände
function profil(t, linie, stufen, zu) {
  const ringe = stufen.map(([d]) => versatz(linie, d, zu)), auf = (p, y) => hoch(p, y + gelaende(p));
  for (let k = 1; k < stufen.length; k++)
    for (let i = 0; i < linie.length - (zu ? 0 : 1); i++) {
      const j = (i + 1) % linie.length, y0 = stufen[k - 1][1], y1 = stufen[k][1];
      viereck(t, auf(ringe[k - 1][i], y0), auf(ringe[k - 1][j], y0), auf(ringe[k][j], y1), auf(ringe[k][i], y1), stufen[k][2]);
    }
  if (zu || stufen.length < 3) return;
  const stirn = THREE.ShapeUtils.triangulateShape(stufen.map(([d, y]) => new THREE.Vector2(d, y)), []);
  for (const e of [0, linie.length - 1])
    for (const f of stirn) dreieck(t, ...f.map((k) => auf(ringe[k][e], stufen[k][1])), stufen[1][2]);
}

// Kasten um Mittelpunkt m, u = Richtung der Länge
function kasten(t, m, u, laenge, breite, y0, y1, farbe) {
  const v = [-u[1], u[0]], l = laenge / 2, b = breite / 2;
  const e = [[-l, -b], [l, -b], [l, b], [-l, b]].map(([s, q]) => [m[0] + u[0] * s + v[0] * q, m[1] + u[1] * s + v[1] * q]);
  prisma(t, e, y0, y1, farbe, farbe);
}

// Dach über Viereck q, First parallel zu q0-q1
function dach(t, q, traufe, first, walm, farbe, giebel, schlicht) {
  const u = richtung(zwischen(q[0], q[3], 0.5), zwischen(q[1], q[2], 0.5)), v = [-u[1], u[0]], ue = 0.4;
  const [a, b, c, d] = q.map((p, i) => {
    const s = i === 1 || i === 2 ? ue : -ue, w = i > 1 ? ue : -ue;
    return [p[0] + u[0] * s + v[0] * w, p[1] + u[1] * s + v[1] * w];
  });
  const l = weite(a, b), breite = weite(b, c), ein = walm ? Math.min(0.49, (breite * 0.42) / l) : 0;
  const m0 = zwischen(a, d, 0.5), m1 = zwischen(b, c, 0.5);
  const f0 = zwischen(m0, m1, ein), f1 = zwischen(m0, m1, 1 - ein);
  const y = traufe + first;
  viereck(t, hoch(a, traufe), hoch(b, traufe), hoch(f1, y), hoch(f0, y), farbe);
  viereck(t, hoch(c, traufe), hoch(d, traufe), hoch(f0, y), hoch(f1, y), farbe);
  dreieck(t, hoch(d, traufe), hoch(a, traufe), hoch(f0, y), walm ? farbe : giebel);
  dreieck(t, hoch(b, traufe), hoch(c, traufe), hoch(f1, y), walm ? farbe : giebel);
  if (schlicht) return;
  const brett = (e, ye, g, yg) => viereck(t, hoch(e, ye), hoch(g, yg), hoch(g, yg - 0.18), hoch(e, ye - 0.18), F.traufe);
  for (const [e, g, s] of [[a, b, 1], [c, d, -1]]) {
    brett(e, traufe, g, traufe);
    const auf = (p, w) => [p[0] + v[0] * w * s, p[1] + v[1] * w * s]; // w nach innen: Traufgesims an der Wand, Firstziegel über der Dachfläche
    viereck(t, hoch(auf(e, ue - 0.3), traufe - 0.06), hoch(auf(g, ue - 0.3), traufe - 0.06), hoch(auf(g, ue), traufe - 0.45), hoch(auf(e, ue), traufe - 0.45), F.quader);
    viereck(t, hoch(auf(f0, -0.22), y - (0.44 * first) / breite + 0.07), hoch(auf(f1, -0.22), y - (0.44 * first) / breite + 0.07), hoch(f1, y + 0.1), hoch(f0, y + 0.1), farbe);
  }
  if (!walm) for (const [e, g] of [[a, f0], [d, f0], [b, f1], [c, f1]]) brett(e, traufe, g, y);
}
// Kamin mit Abdeckplatte
function kamin(t, m, u, laenge, breite, y0, y1) {
  kasten(t, m, u, laenge, breite, y0, y1, F.kamin);
  kasten(t, m, u, laenge + 0.22, breite + 0.22, y1, y1 + 0.12, F.quader);
}
// Stufe vor jeder gemalten Tür (Achse 1 im Fassadenbild), gleiche Teilung und gleicher Versatz wie in wand()
function stufen(t, a, b) {
  const n = Math.max(1, Math.round(weite(a, b) / 3.1)), start = Math.abs(Math.round(a[0] * 7 + a[1] * 13)) % 4, u = richtung(a, b), vor = nachInnen(b, a);
  for (let k = 0; k < n; k++) if ((start + k) % 4 === 1) {
    const m = zwischen(a, b, (k + 0.5) / n);
    kasten(t, [m[0] + vor[0] * 0.2, m[1] + vor[1] * 0.2], u, 1.5, 0.6, 0, 0.17, F.quader);
  }
}
// Gaube: m = Mitte am Boden, u = Trauflinie, vor = Richtung zur Straße
function gaube(t, m, u, vor, breite, tief, y0, y1, farbe, dachfarbe) {
  const e = (s, q) => [m[0] + u[0] * s + vor[0] * q, m[1] + u[1] * s + vor[1] * q], b = breite / 2, v = tief / 2;
  const q = [e(-b, -v), e(-b, v), e(b, v), e(b, -v)];
  prisma(t, q, y0, y1, farbe, dachfarbe);
  dach(t, q, y1, breite * 0.35, false, dachfarbe, farbe, true);
  const f = (s, y) => { const [x, z] = e(s, v + 0.06); return [x, y, z]; };
  viereck(t, f(-b * 0.8, y1 - 1.35), f(b * 0.8, y1 - 1.35), f(b * 0.8, y1), f(-b * 0.8, y1), farbe, [[0.548, 0.51], [0.702, 0.51], [0.702, 0.735], [0.548, 0.735]], 'kaserne');
}
// Gauben auf beiden Dachseiten und Kamine am First
function dachaufbauten(t, q, traufe, first, gaubeAlle, kaminAlle, farbe) {
  const l = weite(q[0], q[1]), breite = weite(q[1], q[2]), u = richtung(q[0], q[1]), rand = breite * 0.45;
  const platz = l - 2 * rand;
  for (const [a, b, c, d] of [[q[0], q[1], q[2], q[3]], [q[2], q[3], q[0], q[1]]]) {
    const n = Math.floor(platz / gaubeAlle);
    for (let i = 0; i < n; i++) {
      const s = (rand + ((i + 0.5) * platz) / n) / l;
      const m = zwischen(zwischen(a, b, s), zwischen(d, c, s), 0.13);
      gaube(t, m, u, nachInnen(b, a), 1.5, 2.2, traufe + first * 0.12, traufe + first * 0.26 + 1.1, F.putz, farbe);
    }
  }
  const n = Math.floor(platz / kaminAlle);
  for (let i = 0; i < n; i++) {
    const s = (rand + ((i + 0.5) * platz) / n) / l;
    kamin(t, zwischen(zwischen(q[0], q[1], s), zwischen(q[3], q[2], s), 0.5), u, 1.5, 0.8, traufe + first * 0.7, traufe + first + 1.3);
  }
}
const bogenlinie = (s, breite, fuss, stich) => Array.from({ length: 13 }, (_, i) => {
  const w = Math.PI * (1 - i / 12);
  return [s + Math.cos(w) * breite / 2, fuss + Math.sin(w) * stich];
});
// Bogenöffnung als dunkle Fläche knapp vor der Wand, hoehe ist die Scheitelhöhe
function bogen(t, m, u, vor, breite, hoehe, farbe, sockel = 0.05) {
  const p = [[-breite / 2, sockel], ...bogenlinie(0, breite, hoehe - breite / 2, breite / 2), [breite / 2, sockel]]
    .map(([s, y]) => [m[0] + u[0] * s + vor[0] * 0.15, y, m[1] + u[1] * s + vor[1] * 0.15]);
  for (let i = 1; i < p.length - 1; i++) dreieck(t, p[0], p[i], p[i + 1], farbe);
}

// Einzelne Fenster in gleichen Abständen an der Wand a-b, Ausschnitt aus dem Fassadenbild
function fenster(t, a, b, n, y, breite = 1.05, hoehe = 1.5) {
  const u = richtung(a, b), [x, z] = nachInnen(a, b).map((w) => w * -0.06);
  for (let i = 0; i < n; i++) {
    const m = zwischen(a, b, (i + 0.5) / n), e = (s, h) => [m[0] + u[0] * s + x, y + h, m[1] + u[1] * s + z], w = breite / 2;
    viereck(t, e(-w, 0), e(w, 0), e(w, hoehe), e(-w, hoehe), F.putz, [[0.52, 0.51], [0.73, 0.51], [0.73, 0.75], [0.52, 0.75]], 'kaserne');
  }
}
// Achteckiger Helm oder runder Schlot aus [Radius, Höhe]-Ringen, der Abschnitt `offen` bekommt eine eigene Farbe
function helm(t, m, ringe, farbe, offen, farbeOffen) {
  const e = ([r, y], j) => [m[0] + r * Math.cos(((j + 0.5) * Math.PI) / 4), y, m[1] + r * Math.sin(((j + 0.5) * Math.PI) / 4)];
  for (let k = 1; k < ringe.length; k++)
    for (let i = 0; i < 8; i++) viereck(t, e(ringe[k - 1], i), e(ringe[k - 1], i + 1), e(ringe[k], i + 1), e(ringe[k], i), k === offen ? farbeOffen : farbe);
}
// Alles, was male() zeichnet, um h Meter anheben
function heben(t, h, male) {
  const ab = Object.fromEntries(Object.entries(t).map(([k, { pos }]) => [k, pos.length]));
  male();
  if (h) for (const [k, { pos }] of Object.entries(t)) for (let i = (ab[k] ?? 0) + 1; i < pos.length; i += 3) pos[i] += h;
}

// Bogenfenster mit Gewände in gleichen Abständen an der Wand a-b
function bogenfenster(t, a, b, n, breite, sockel, hoehe) {
  const u = richtung(a, b), aussen = nachInnen(a, b).map((w) => -w);
  for (let i = 0; i < n; i++) {
    const m = zwischen(a, b, (i + 0.5) / n);
    bogen(t, m, u, aussen.map((w) => w * 0.6), breite + 0.5, hoehe + 0.25, F.quader, sockel - 0.25);
    bogen(t, m, u, aussen, breite, hoehe, F.dunkel, sockel);
  }
}

// ---------- Stadt ----------

$('meldung').textContent = 'Pläne und Karten werden geladen';
const [daten, umland, relief, gegenwart, lebensdaten] = await Promise.all(['stadt', 'umland', 'hoehen', 'gegenwart', 'leben'].map(async (name) => {
  const r = await fetch(`data/${name}.json`);
  if (!r.ok) throw new Error(`data/${name}.json: HTTP ${r.status}`);
  return geschafft(await r.json());
})).catch((e) => { ladefehler(`Die Modelldaten ließen sich nicht laden (${e.message}).`); throw e; });

const M = daten.meta.m_pro_px;
const [X0, Y0, X1, Y1] = daten.meta.tisch;
const welt = ([x, y]) => [(x - (X0 + X1) / 2) * M, (y - (Y0 + Y1) / 2) * M];
const rechteck = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(welt);
const TISCH = rechteck(X0, Y0, X1, Y1);

// `zufall` verteilt Häuser und Bäume. Neue Bilder und Verzierungen nehmen `malzufall`, dann bleibt die Verteilung gleich
const zufall = wuerfel(1680), malzufall = wuerfel(1870);
const eins = (liste) => liste[Math.floor(zufall() * liste.length)];

const hauptbauten = [...daten.hauptbauten.map((h) => ({ ort: 'Festungsstadt Saarlouis', ...h })), ...umland.hauptbauten, ...gegenwart.hauptbauten];
const quellen = { ...daten.quellen, ...umland.quellen, ...gegenwart.quellen };
const [RX0, RY0, RX1, RY1] = umland.meta.rahmen, RAHMEN = rechteck(RX0, RY0, RX1, RY1);
// Hügel: Raster über dem ebenen Talboden, im Tal überall 0. Gleiche Dreiecke wie das Netz in huegel().
const RELIEF0 = (-(relief.n - 1) / 2) * relief.schritt;
const rasterhoehe = (i, j) => relief.hoehen[Math.min(relief.n - 1, Math.max(0, j)) * relief.n + Math.min(relief.n - 1, Math.max(0, i))];
function gelaende([x, z]) {
  const a = (x - RELIEF0) / relief.schritt, b = (z - RELIEF0) / relief.schritt, i = Math.floor(a), j = Math.floor(b), s = a - i, q = b - j;
  const h00 = rasterhoehe(i, j), h11 = rasterhoehe(i + 1, j + 1);
  return s > q ? h00 + (rasterhoehe(i + 1, j) - h00) * (s - q) + (h11 - h00) * q : h00 + (rasterhoehe(i, j + 1) - h00) * (q - s) + (h11 - h00) * s;
}

const objekte = Object.fromEntries([...daten.objekte, ...umland.objekte].map((o) => [o.id, { ...o, p: (o.polygon ?? o.linie ?? []).map(welt) }]));
const RUECKEN = Object.values(objekte).filter((o) => o.art === 'hoehe');
const markt = objekte.markt.p, marktmitte = schwerpunkt(markt);
const bauten = daten.objekte.filter((o) => o.art === 'bau' || o.art === 'kirche').map((o) => objekte[o.id]);
const baeume = [];
const baum = (p, y, groesse) => baeume.push([p[0] + zufall() - 0.5, y, p[1] + zufall() - 0.5, groesse * (0.85 + zufall() * 0.3)]);

const verbaut = (q) => {
  const m = schwerpunkt(q);
  return [m, ...q.map((p) => zwischen(p, m, 0.15))].some((p) => bauten.some((b) => drin(p, b.p)));
};
const amMarkt = ([x, z]) => x > markt[0][0] - 14 && x < markt[1][0] + 14 && z > markt[0][1] - 14 && z < markt[2][1] + 14;
const laengsZuerst = (q) => (weite(q[0], q[1]) >= weite(q[1], q[2]) ? q : [q[1], q[2], q[3], q[0]]);

const STIL = { // Wand, Dach, Fassadenbild
  sonst: [F.sandstein, F.schiefer, 'kaserne'], preussisch: [F.quader, F.schiefer, 'kaserne'], bahnhof: [F.quader, F.schiefer, 'kaserne'], abtei: [PUTZ[0], F.schiefer, 'fassade'],
  dorf: [PUTZ[1], ZIEGEL[1], 'fassade'], fabrik: [F.backstein, ZIEGEL[2]], huette: [PUTZ[0], ZIEGEL[2]], gerberei: [PUTZ[3], ZIEGEL[0]],
};
const VORGRAEBEN = Object.values(objekte).filter((o) => o.art === 'vorgraben').map((o) => o.p);
const BODEN = { 'land-stadt': F.pflaster, 'land-hornwerk': F.sand, 'land-werth': F.sand };
const baue = {
  land(t, { id, p, hoehe = 0 }) {
    p.forEach((a, i) => wand(t, a, p[(i + 1) % p.length], SOHLE, hoehe, F.mauer));
    deckel(t, p, hoehe, BODEN[id] ?? F.flur, VORGRAEBEN.filter((g) => drin(g[0], p)));
  },
  wasser(t, { p }) { deckel(t, p, SOHLE + 0.2, F.wasser); },
  rinne(t, o) { band(t, o, SOHLE + 0.15, F.wasser); },
  // Aus dem Land ausgeschnitten, mit Erdböschungen. Lünetten stehen darin auf eigenem Sockel. Tiefe und Wasserstand sind vermutet
  vorgraben(t, { p, trocken }) {
    profil(t, p, [[0, 0], [3, -1.8, F.gras]], true);
    deckel(t, p, trocken ? -1.7 : -1.2, trocken ? F.graben : F.wasser);
  },
  weg(t, o) {
    band(t, o, 0.25, F.weg);
    for (let i = 1; i < o.p.length; i++) { // Durchlass aus Mauerwerk, wo der Weg den Vorgraben quert
      const a = o.p[i - 1], b = o.p[i], n = Math.ceil(weite(a, b)), nass = Array.from({ length: n + 1 }, (_, k) => zwischen(a, b, k / n)).filter((q) => VORGRAEBEN.some((g) => drin(q, g)));
      if (nass.length) kasten(t, zwischen(nass[0], nass.at(-1), 0.5), richtung(a, b), weite(nass[0], nass.at(-1)) + 2, o.breite * M, -1.9, 0.2, F.mauer);
    }
    if (o.id === 'weg-frankreich') // Chaussee mit Baumreihen wie im Plan
      for (const d of [-7, 7]) reihe(versatz(o.p.slice(6), d, false), 12, (q) => baum(q, 0, 1));
  },
  platz(t, { p }) {
    deckel(t, p, 0.12, F.weg);
    for (const d of [7, 14]) reihe(versatz(p, d, true), 8, (q) => baum(q, 0, 0.9), true);
  },
  wall(t, { p, front }) {
    const h = front ? 5.5 : 7; // Hornwerk niedriger als der Hauptwall
    profil(t, p, [[0, 0], [0.4, 2.6, F.mauer], [5.5, h, F.gras], [8.5, h, F.gras], [9, h - 1.4, F.gras], [15, h - 1.4, F.sand], [20, 0, F.gras]], !front);
    reihe(versatz(p, 12, !front), 15, (q) => { if (zufall() < 0.4) baum(q, h - 1.4, 1.25); }, !front);
  },
  vorwerk(t, { p, front }) {
    prisma(t, p, SOHLE, 1.2, F.mauer, F.wiese);
    profil(t, p.slice(0, front), [[0, 1.2], [0.4, 2, F.mauer], [2.5, 3.4, F.gras], [4.5, 3.4, F.gras], [5.5, 1.2, F.gras]]);
  },
  tenaille(t, { p }) { prisma(t, p, SOHLE, -0.4, F.mauer, F.gras); },
  glacis(t, { p, tiefe = 45 }) { profil(t, p, [[0, 0], [0, 1.5, F.mauer], [-tiefe, 0, F.wiese]]); },
  // Brustwehr auf der Feindseite, rechts der Laufrichtung. Höhe vermutet
  erdwall(t, { linien }) { for (const l of linien) profil(t, l.map(welt), [[-7, 0], [-4.5, 1.4, F.gras], [-0.5, 1.4, F.gras], [1, 2.8, F.gras], [2.5, 2.6, F.gras], [6.5, 0, F.gras]]); },
  // Grenzpfähle. Die Linie dazwischen gab es in der Landschaft nicht, faerbe() zeigt sie nur bei gewähltem Rayon
  rayon(t, { linien }) {
    for (const l of linien.map((l) => l.map(welt))) {
      for (const q of l) heben(t, gelaende(q), () => kasten(t, q, [1, 0], 0.35, 0.35, 0, 2, F.holz));
      weg(t, l, 12, 0.9, ZIEGEL[0]);
    }
  },
  block: haeuser,
  bau(t, o) {
    const q = laengsZuerst(o.p), breite = weite(q[1], q[2]), first = o.first ?? breite * 0.42;
    const [farbe, deckung, bild] = STIL[o.stil] ?? STIL.sonst;
    heben(t, gelaende(q[0]) + (o.sockel ?? 0), () => { // sockel: Höhe des Vorwerks, auf dem der Bau steht
      prisma(t, q, o.unterkante ?? 0, o.hoehe, farbe, deckung, bild && o.geschosse, bild);
      dach(t, q, o.hoehe, first, o.dach === 'walm', deckung, farbe);
      if (bild && !o.unterkante) q.forEach((a, i) => stufen(t, a, q[(i + 1) % 4]));
      if (o.geschosse > 1 && deckung === F.schiefer) dachaufbauten(t, q, o.hoehe, first, 9, 17, F.schiefer);
      const seiten = [[q[0], q[1]], [q[2], q[3]]];
      if (o.stil === 'huette') { // nach der Lithografie von 1865: großes Bogenfenster in jedem Giebel, Lüfter auf dem First
        for (const [a, b] of [[q[1], q[2]], [q[3], q[0]]]) bogenfenster(t, a, b, 1, breite * 0.35, 0.3, Math.min(o.hoehe, breite * 0.4));
        kasten(t, schwerpunkt(q), richtung(q[0], q[1]), weite(q[0], q[1]) * 0.5, 1.8, o.hoehe + first * 0.8, o.hoehe + first + 0.8, F.latten);
      }
      if (['fabrik', 'huette'].includes(o.stil)) for (const [a, b] of seiten) bogenfenster(t, a, b, Math.round(weite(a, b) / 4.5), 1.8, 1.2, Math.min(3.9, o.hoehe - 0.6));
      if (o.stil === 'gerberei') for (const [a, b] of seiten) { // Trockenboden mit Lüftungsläden
        const [x, z] = nachInnen(a, b).map((w) => w * -0.1), e = (p, y) => [p[0] + x, y, p[1] + z];
        viereck(t, e(a, o.hoehe * 0.55), e(b, o.hoehe * 0.55), e(b, o.hoehe), e(a, o.hoehe), F.latten);
        fenster(t, a, b, Math.round(weite(a, b) / 4), 1.2);
      }
    });
  },
  kirche, tor, bruecke,

  // ---------- Umland nach der Karte von 1882 ----------
  boden(t, { p, loecher = [] }) {
    const l = loecher.map((r) => r.map(welt));
    deckel(t, p, -0.05, F.flur, [...l, ...VORGRAEBEN.filter((g) => drin(g[0], p) && !l.some((r) => drin(g[0], r)))]);
  },
  saar(t, { p, loecher = [], ufer }) {
    deckel(t, p, SOHLE + 0.2, F.wasser, loecher.map((l) => l.map(welt)));
    for (const l of ufer) profil(t, l.map(welt), [[0, SOHLE + 0.1], [-1.8, SOHLE + 1.25, F.schlick], [-7.4, -0.05, F.gras], [-9.5, 0.08, F.gras]]);
  },
  teich(t, { p }) { deckel(t, p, 0.12, F.wasser); },
  bach(t, { linien, breite }) {
    for (const l of linien.map((l) => l.map(welt))) {
      const [a, b] = l.slice(-2), muendet = Object.values(objekte).some((o) => o.art === 'saar' && drin(b, o.p));
      weg(t, muendet ? l.slice(0, -1) : l, breite * M, 0.1, F.wasser);
      if (!muendet) continue;
      const v = nachInnen(a, b).map((w) => (w * breite * M) / 2), e = ([x, z], s, y) => [x + v[0] * s, y, z + v[1] * s]; // das letzte Stück läuft die Böschung hinab
      viereck(t, e(a, -1, 0.1), e(b, -1, SOHLE + 0.3), e(b, 1, SOHLE + 0.3), e(a, 1, 0.1), F.wasser);
    }
  },
  strasse(t, { linien, breiten }) { linien.forEach((l, i) => weg(t, l.map(welt), breiten[i], 0.25, F.weg)); },
  bahn(t, { p }) {
    profil(t, p, [[-6.5, 0], [-4.6, 0.7, F.schotter], [4.6, 0.7, F.schotter], [6.5, 0, F.gras]]);
    let s = 0;
    for (let i = 1; i < p.length; i++) { // zwei Gleise, Schwellen und Schienen sind gezeichnet
      const l = weite(p[i - 1], p[i]) / 3.2;
      for (const d of [-1.9, 1.9]) {
        const e = versatz(p, d - 1.35), f = versatz(p, d + 1.35), auf = (q) => hoch(q, 0.78 + gelaende(q));
        viereck(t, auf(e[i - 1]), auf(e[i]), auf(f[i]), auf(f[i - 1]), F.flur, [[0, s], [0, s + l], [1, s + l], [1, s]], 'gleis');
      }
      s += l;
    }
  },
  dorf, torbau, faehre, friedhof, fernorte,
  dorfkirche(t, o) { heben(t, Math.max(0, gelaende(welt(o.turm)) - 0.2), () => dorfkirche(t, o)); },
  hoehe(t, o) { huegel(t, (m) => drin(m, o.p)); },
  ruine(t, { linien, stuempfe }) { // Mauerreste mit Lücken, Turmstümpfe und Schutt. Eigener Würfel, damit sich sonst nichts verschiebt
    const w = wuerfel(1354);
    for (const l of linien.map((l) => l.map(welt))) for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1], l[i]], n = Math.ceil(weite(a, b) / 1.7), u = richtung(a, b);
      for (let k = 0, h = 1.5; k < n; k++) {
        const m = zwischen(a, b, (k + 0.5) / n), g = gelaende(m);
        h = THREE.MathUtils.clamp(h + (w() - 0.5) * 1.6, 0.1, 3.2);
        if (h > 0.5) kasten(t, m, u, weite(a, b) / n + 0.05, 1.6, g - 1.5, g + h, F.mauer);
        if (w() < 0.45) { const q = [m[0] + (w() - 0.5) * 9, m[1] + (w() - 0.5) * 9], y = gelaende(q), d = w() * 3; kasten(t, q, [Math.cos(d), Math.sin(d)], 0.6 + w() * 1.3, 0.5 + w() * 0.8, y - 0.5, y + 0.2 + w() * 0.5, F.mauer); }
      }
    }
    for (const [x, y, r, h] of stuempfe) for (let i = 0, m = welt([x, y]), g = gelaende(m); i < 8; i++) { // Ring aus acht Stücken, zur einen Seite ausgebrochen
      const d = (i * Math.PI) / 4, q = [m[0] + Math.cos(d) * r, m[1] + Math.sin(d) * r];
      kasten(t, q, [-Math.sin(d), Math.cos(d)], r * 0.86, 1.4, g - 2, g + h * (0.35 + 0.5 * Math.abs(Math.cos(d / 2)) + w() * 0.15), F.mauer);
    }
  },
  schlot(t, { p, hoehe }) {
    const r = weite(p[0], p[1]) / 2;
    helm(t, schwerpunkt(p), [[r, 0], [r * 0.6, hoehe], [r * 0.8, hoehe + 0.3], [r * 0.8, hoehe + 1], [r * 0.4, hoehe + 1]], F.backstein);
  },
  gasbehaelter(t, { p, hoehe }) { prisma(t, p, 0, hoehe * 0.35, F.backstein, F.haube); prisma(t, versatz(p, 0.5, true), 0, hoehe, F.haube, F.haube); },
};

// Weg oder Bach. An Hängen feiner geteilt und etwas höher, damit das Gelände nicht durchstößt
function weg(t, linie, breite, y, farbe) {
  const fein = linie.flatMap((b, i) => {
    const a = linie[i - 1];
    if (!a || !(gelaende(a) || gelaende(b) || gelaende(zwischen(a, b, 0.5)))) return [b];
    const n = Math.ceil(weite(a, b) / 20);
    return Array.from({ length: n }, (_, k) => zwischen(a, b, (k + 1) / n));
  });
  const am = fein.some((p) => gelaende(p) > 0) ? 0.35 : 0;
  profil(t, fein, [[-breite / 2, y + am], [breite / 2, y + am, farbe]]);
}

// Südwestdeutsches Einhaus: Wohnteil, Stall und Scheune unter einem First, traufständig in der Zeile
function einhaus(t, a, b, tiefe) {
  const u = richtung(a, b), v = nachInnen(a, b), l = weite(a, b), vor = v.map((w) => -w);
  const pkt = (s, q) => [a[0] + u[0] * s + v[0] * q, a[1] + u[1] * s + v[1] * q];
  const farbe = eins(PUTZ), ziegel = eins(ZIEGEL), zwei = zufall() < 0.8, traufe = (zwei ? 5.4 : 3.5) + zufall() * 0.7, first = tiefe * (0.46 + zufall() * 0.1);
  const q = [pkt(0, 0), pkt(l, 0), pkt(l, tiefe), pkt(0, tiefe)];
  const wohn = l < 9 ? l : l * (0.45 + zufall() * 0.1), links = zufall() < 0.5, grenze = links ? wohn : l - wohn;
  heben(t, Math.min(gelaende(a), gelaende(b)) - 0.1, () => {
    const teil = (s0, s1, bewohnt) => {
      wand(t, pkt(s0, 0), pkt(s1, 0), 0, traufe, farbe, bewohnt && (zwei ? 2 : 1));
      wand(t, pkt(s1, tiefe), pkt(s0, tiefe), 0, traufe, farbe, bewohnt && (zwei ? 2 : 1));
      if (bewohnt) return stufen(t, pkt(s0, 0), pkt(s1, 0));
      const m = (s0 + s1) / 2, tor = Math.min(3.1, (s1 - s0) * 0.6), h = Math.min(3.7, traufe - 0.4);
      bogen(t, pkt(m, 0), u, vor.map((w) => w * 0.6), tor + 0.5, h + 0.25, F.quader);
      bogen(t, pkt(m, 0), u, vor, tor, h, F.tor);
    };
    if (links || wohn === l) { teil(0, grenze || l, true); if (wohn < l) teil(grenze, l, false); } else { teil(0, grenze, false); teil(grenze, l, true); }
    for (const [c, d] of [[q[1], q[2]], [q[3], q[0]]]) wand(t, c, d, 0, traufe, farbe);
    dach(t, q, traufe, first, false, ziegel, farbe);
    kamin(t, pkt(links ? wohn * 0.75 : l - wohn * 0.75, tiefe * 0.5), u, 0.9, 0.7, traufe + first * 0.7, traufe + first + 0.9);
  });
}
// Straßenfront in Häuser von rund 13,5 m Breite teilen
function hauszeile(z, haus) {
  const l = z.map(welt), lang = l.map(() => 0);
  for (let i = 1; i < l.length; i++) lang[i] = lang[i - 1] + weite(l[i - 1], l[i]);
  const ganz = lang.at(-1), n = Math.max(1, Math.round(ganz / 13.5));
  const bei = (s) => { const i = Math.max(1, lang.findIndex((w) => w >= s - 1e-6)); return zwischen(l[i - 1], l[i], (s - lang[i - 1]) / (lang[i] - lang[i - 1])); };
  const grenzen = Array.from({ length: n + 1 }, (_, k) => ((k + (k && k < n ? (zufall() - 0.5) * 0.35 : 0)) * ganz) / n);
  for (let k = 0; k < n; k++) haus(bei(grenzen[k]), bei(grenzen[k + 1]), umland.meta.haustiefe - zufall() * 1.2);
}
// Orte außerhalb des Kartenrahmens: nur Wände und Dach, dazu die Kirchen
function fernorte(t, { zeilen, kirchen }) {
  for (const z of zeilen) hauszeile(z, (a, b, tiefe) => {
    const v = nachInnen(a, b).map((w) => w * tiefe), q = [a, b, [b[0] + v[0], b[1] + v[1]], [a[0] + v[0], a[1] + v[1]]], farbe = eins(PUTZ), traufe = 4.6 + zufall() * 1.6;
    heben(t, Math.min(...q.map(gelaende)) - 0.2, () => {
      q.forEach((c, i) => wand(t, c, q[(i + 1) % 4], 0, traufe, farbe, i % 2 ? 0 : 2));
      dach(t, q, traufe, tiefe * 0.5, false, eins(ZIEGEL), farbe, true);
    });
  });
  for (const k of kirchen) heben(t, gelaende(welt(k.turm)) - 0.2, () => dorfkirche(t, { ...k, p: k.polygon.map(welt) }));
}
function dorf(t, { zeilen, neben }) {
  for (const z of zeilen) hauszeile(z, (a, b, tiefe) => einhaus(t, a, b, tiefe));
  for (const p of neben) { // Schuppen, Ställe und Hinterhäuser
    const q = laengsZuerst(p.map(welt)), breite = weite(q[1], q[2]), traufe = 2.8 + zufall() * 1.4, farbe = zufall() < 0.35 ? F.latten : eins(PUTZ), ziegel = eins(ZIEGEL);
    heben(t, gelaende(q[0]) - 0.1, () => {
      prisma(t, q, 0, traufe, farbe, ziegel);
      dach(t, q, traufe, Math.min(5.5, breite * 0.45), false, ziegel, farbe);
      if (weite(q[0], q[1]) > 6) bogen(t, zwischen(q[0], q[1], 0.5), richtung(q[0], q[1]), nachInnen(q[1], q[0]), 2.4, 2.6, F.tor);
    });
  }
}

const SUEDEN = [0.736, 0.677]; // Himmelsrichtung im Plan, wie im Generator der Karte
const HAUBEN = { // Ringe je halbe Turmbreite, der dunkle Abschnitt ist die offene Laterne
  laterne: [[1.12, 0], [1.08, 0.35], [0.8, 0.9], [0.46, 1.15], [0.42, 1.2], [0.42, 1.95], [0.54, 2], [0.42, 2.3], [0.12, 2.65], [0.03, 3.4]],
  haube: [[1.12, 0], [1.16, 0.3], [0.92, 0.85], [0.5, 1.2], [0.4, 1.5], [0.42, 1.7], [0.16, 2.2], [0.03, 3]],
  reiter: [[1.12, 0], [1.08, 0.25], [0.7, 1], [0.5, 1.15], [0.48, 1.95], [0.62, 2.05], [0.4, 2.55], [0.2, 3], [0.15, 3.5], [0.03, 6]], // nach dem Stich der Abtei um 1865
  spitz: [[1.15, 0], [0.95, 0.3], [0.03, 3.4]],
};
// Bruchsteinmauer mit Tor, Mittelweg und Grabreihen. Lage und Umriss nach der Karte von 1882, alles Übrige vermutet
function friedhof(t, o) {
  const tor = welt(o.tor), n = o.p.length, i = o.p.findIndex((a, k) => { const b = o.p[(k + 1) % n]; return weite(a, tor) + weite(tor, b) - weite(a, b) < 0.05; });
  const u = richtung(o.p[i], o.p[(i + 1) % n]), am = (s) => [tor[0] + u[0] * s, tor[1] + u[1] * s];
  deckel(t, o.p, 0.12, F.gras);
  profil(t, [am(1.5), ...o.p.map((_, k) => o.p[(i + 1 + k) % n]), am(-1.5)], [[0, 0], [0, 1.3, F.mauer], [0.45, 1.3, F.mauer], [0.45, 0, F.mauer]]);
  for (const s of [-1.75, 1.75]) { kasten(t, am(s), u, 0.7, 0.7, 0, 2, F.quader); kasten(t, am(s), u, 0.9, 0.9, 2, 2.15, F.sandstein); }
  for (const l of o.wege) weg(t, l.map(welt), 1.7, 0.2, F.weg);
  const kreuz = (m, r, h, dick, farbe) => { kasten(t, m, r, dick, dick, 0.1, h, farbe); kasten(t, m, r, h * 0.55, dick, h * 0.62, h * 0.62 + dick, farbe); };
  for (const f of o.felder) {
    const [a, b, , d] = f.map(welt), quer = richtung(a, b), laengs = richtung(a, d);
    for (let s = 1.6; s < weite(a, d) - 1; s += 2.4) for (let q = 0.7; q < weite(a, b) - 0.4; q += 1.4) {
      const z = zufall(), m = [a[0] + quer[0] * q + laengs[0] * s, a[1] + quer[1] * q + laengs[1] * s], h = 0.8 + zufall() * 0.5, fuss = [m[0] + laengs[0] * 1.05, m[1] + laengs[1] * 1.05];
      if (z > 0.74) continue; // freie Stelle
      kasten(t, fuss, laengs, 1.7, 0.75, 0.1, 0.27, z < 0.3 ? F.gras : F.sand);
      if (z < 0.3) { kasten(t, m, quer, 0.55, 0.36, 0.1, 0.42, F.sandstein); kreuz(m, quer, h + 0.5, 0.15, F.sandstein); }
      else if (z < 0.58) kreuz(m, quer, h + 0.2, 0.09, F.holz);
      else kasten(t, m, quer, 0.62, 0.16, 0.1, h + 0.1, F.quader);
    }
  }
  const k = welt(o.kreuz); // Hochkreuz am Ende des Mittelwegs
  kasten(t, k, u, 1.9, 1.9, 0.1, 0.45, F.sandstein); kasten(t, k, u, 1.1, 1.1, 0.45, 1.2, F.sandstein);
  heben(t, 1.1, () => kreuz(k, u, 3.4, 0.26, F.sandstein));
}

function dorfkirche(t, o) {
  const q = laengsZuerst(o.p), m = schwerpunkt(q), turm = welt(o.turm), b = o.turmbreite, u = richtung(q[0], q[1]), v = [-u[1], u[0]], breite = weite(q[1], q[2]);
  const nach = Math.sign((m[0] - turm[0]) * u[0] + (m[1] - turm[1]) * u[1]) || 1, l = weite(q[0], q[1]) / 2; // Richtung vom Turm zum Chor
  prisma(t, q, 0, o.hoehe, PUTZ[2], F.schiefer);
  dach(t, q, o.hoehe, o.first, false, F.schiefer, PUTZ[2]);
  for (const [c, d] of [[q[0], q[1]], [q[2], q[3]]]) {
    const r = nachInnen(d, c), amTurm = weite(c, turm) < weite(d, turm), tuer = o.tuer && r[0] * SUEDEN[0] + r[1] * SUEDEN[1] > 0;
    bogenfenster(t, tuer && amTurm ? zwischen(c, d, 0.18) : c, tuer && !amTurm ? zwischen(d, c, 0.18) : d, o.achsen, 1.3, o.hoehe * 0.3, o.hoehe * 0.82);
    if (!tuer) continue;
    const e = zwischen(amTurm ? c : d, amTurm ? d : c, 0.1);
    bogen(t, e, u, r.map((w) => w * 0.6), 1.7, 2.75, F.quader);
    bogen(t, e, u, r, 1.2, 2.5, F.tor);
  }
  if (o.chor) { // dreiseitiger Schluss
    const r = breite * 0.42, e = [[-0.3, -1], [0.55, -1], [1.15, -0.42], [1.15, 0.42], [0.55, 1], [-0.3, 1]].map(([s, w]) => [m[0] + u[0] * nach * (l + s * r) + v[0] * nach * w * r, m[1] + u[1] * nach * (l + s * r) + v[1] * nach * w * r]);
    prisma(t, e, 0, o.hoehe * 0.94, PUTZ[2], F.schiefer);
    const spitze = [m[0] + u[0] * nach * l, o.hoehe * 0.94 + o.first * 0.75, m[1] + u[1] * nach * l];
    for (let i = 0; i < 5; i++) dreieck(t, hoch(e[i], o.hoehe * 0.94), hoch(e[i + 1], o.hoehe * 0.94), spitze, F.schiefer);
    for (const i of [1, 2, 3]) bogenfenster(t, ...(nach > 0 ? [e[i], e[i + 1]] : [e[i + 1], e[i]]), 1, 1.2, o.hoehe * 0.3, o.hoehe * 0.8);
  }
  const unten = o.reiter ? o.hoehe : 0;
  kasten(t, turm, u, b, b, unten, o.turmhoehe, o.reiter ? F.haube : PUTZ[2]);
  if (!o.reiter) kasten(t, turm, u, b + 0.5, b + 0.5, o.turmhoehe - 0.5, o.turmhoehe, F.quader);
  for (const [w, r] of [[u, v], [u, v.map((x) => -x)], [v, u], [v, u.map((x) => -x)]]) // Schallöffnungen
    bogen(t, [turm[0] + (r[0] * b) / 2, turm[1] + (r[1] * b) / 2], w, r, b * 0.26, o.turmhoehe - 1, F.dunkel, o.turmhoehe - 1 - b * 0.55);
  if (!o.reiter && !o.tuer) bogen(t, [turm[0] - (u[0] * nach * b) / 2, turm[1] - (u[1] * nach * b) / 2], v, u.map((x) => -x * nach), 1.7, 3.1, F.dunkel);
  if (o.haube === 'zelt') { // flaches vierseitiges Dach mit Kugel und Kreuz, Gesims unter dem Glockengeschoss
    const e = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, w]) => [turm[0] + (u[0] * s + v[0] * w) * (b / 2 + 0.4), o.turmhoehe, turm[1] + (u[1] * s + v[1] * w) * (b / 2 + 0.4)]), y = o.turmhoehe + b * 0.36;
    e.forEach((p, i) => dreieck(t, p, e[(i + 1) % 4], [turm[0], y, turm[1]], F.schiefer));
    kasten(t, turm, u, b + 0.3, b + 0.3, o.turmhoehe - 1.5 - b * 0.55, o.turmhoehe - 1.3 - b * 0.55, F.quader);
    helm(t, turm, [[0.05, y - 0.1], [0.24, y + 0.1], [0.24, y + 0.3], [0.05, y + 0.5]], F.haube);
    kasten(t, turm, v, 0.07, 0.07, y, y + 1.5, F.haube); kasten(t, turm, v, 0.65, 0.07, y + 1, y + 1.07, F.haube);
    return;
  }
  helm(t, turm, HAUBEN[o.haube].map(([r, h]) => [(r * b) / 2 * 1.08, o.turmhoehe + (h * b) / 2]), F.haube, { laterne: 5, reiter: 4 }[o.haube], F.dunkel);
}
function torbau(t, { p, hoehe }) {
  const q = laengsZuerst(p), innen = versatz(q, 1.3, true);
  prisma(t, q, 0, hoehe, PUTZ[1], F.schiefer);
  for (const [a, b] of [[q[0], q[1]], [q[2], q[3]]]) {
    const u = richtung(a, b), vor = nachInnen(b, a), m = zwischen(a, b, 0.5);
    bogen(t, m, u, vor.map((w) => w * 0.6), 4.3, 4.1, F.quader);
    bogen(t, m, u, vor, 3.6, 3.75, F.dunkel);
    fenster(t, a, b, 3, hoehe - 2.5);
  }
  profil(t, q, [[-0.35, hoehe], [1.3, hoehe + 3.6, F.schiefer]], true); // Mansarddach, abgewalmt
  dach(t, innen, hoehe + 3.6, 2.2, true, F.schiefer, F.schiefer, true);
}
// shortcut: einfacher Kahn, Seil und Anleger fehlen, ergänzen sobald ein Bild der Fähre vorliegt
function faehre(t, { p }) {
  const u = richtung(p[0], p[1]), m = zwischen(p[0], p[1], 0.35), v = [-u[1], u[0]], y = SOHLE + 0.2;
  kasten(t, m, u, 12, 3.6, y - 0.3, y + 0.45, F.weg);
  for (const s of [-1.8, 1.8]) kasten(t, [m[0] + v[0] * s, m[1] + v[1] * s], u, 13.5, 0.25, y - 0.3, y + 1, F.holz);
}
const teile = (f, n) => { // Dreieck n-mal vierteln
  if (!n) return [f];
  const [a, b, c] = f, m = (p, q) => p.map((w, i) => (w + q[i]) / 2), ab = m(a, b), bc = m(b, c), ca = m(c, a);
  return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]].flatMap((d) => teile(d, n - 1));
};
// Gelände über dem Talboden. Auf benannten Rücken (art hoehe) feiner geteilt, damit gehoert() sie sauber herausschneiden kann
function huegel(t, gehoert) {
  const n = relief.n - 1, d = relief.schritt, e = (i, j) => hoch([RELIEF0 + i * d, RELIEF0 + j * d], rasterhoehe(i, j)), uv = (f) => f.map(([x, , z]) => [x / KACHEL.flur[0], z / KACHEL.flur[1]]);
  const kisten = RUECKEN.map(({ p }) => [0, 1].flatMap((k) => [Math.min(...p.map((q) => q[k])) - d, Math.max(...p.map((q) => q[k])) + d]));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [a, b, c, f] = [e(i, j), e(i + 1, j), e(i + 1, j + 1), e(i, j + 1)], nah = kisten.some(([x0, x1, z0, z1]) => a[0] > x0 && a[0] < x1 && a[2] > z0 && a[2] < z1);
    for (const g of [[a, b, c], [a, c, f]]) if (g.some((p) => p[1] > 0))
      for (const k of teile(g, nah ? 3 : 0)) if (gehoert([(k[0][0] + k[1][0] + k[2][0]) / 3, (k[0][2] + k[1][2] + k[2][2]) / 3])) dreieck(t, ...k, F.flur, uv(k), 'flur');
  }
}

function band(t, { p, breite }, y, farbe) {
  const b = (breite * M) / 2;
  profil(t, p, [[-b, y], [b, y, farbe]]);
}
function reihe(linie, abstand, setze, zu) {
  linie.forEach((a, i) => {
    const b = linie[(i + 1) % linie.length];
    if (!zu && i === linie.length - 1) return;
    const n = Math.max(1, Math.round(weite(a, b) / abstand));
    for (let k = 0; k < n; k++) setze(zwischen(a, b, k / n));
  });
}

// Blockrand mit typisierten Häusern: Maße nach Neuf-Brisach (Median 13 x 9 m, Traufe 8 m)
function haeuser(t, { p }) {
  const umfang = p.reduce((s, a, i) => s + weite(a, p[(i + 1) % p.length]), 0);
  const halb = (2 * Math.abs(THREE.ShapeUtils.area(p.map((q) => new THREE.Vector2(...q))))) / umfang;
  const tiefe = Math.min(9, halb * 0.75);
  if (halb > tiefe + 2) deckel(t, versatz(p, tiefe * 0.8, true), 0.1, F.hof);
  const hinten = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], l = weite(a, b), rest = l - tiefe;
    if (rest < 5) return;
    const u = richtung(a, b), v = nachInnen(a, b);
    const pkt = (s, q) => [a[0] + u[0] * s + v[0] * q, a[1] + u[1] * s + v[1] * q];
    const n = Math.max(1, Math.round(rest / 11.5));
    const grenzen = Array.from({ length: n + 1 }, (_, k) => ((k + (k && k < n ? (zufall() - 0.5) * 0.4 : 0)) * rest) / n);
    for (let k = 0; k < n; k++) {
      const s0 = grenzen[k], s1 = grenzen[k + 1];
      const q = [pkt(s0, 0), pkt(s1, 0), pkt(s1, tiefe), pkt(s0, tiefe)];
      if (verbaut(q)) continue;
      const geschosse = amMarkt(q[0]) && amMarkt(q[1]) ? 3 : zufall() < 0.25 ? 3 : 2;
      const traufe = geschosse * 3.1 + 0.8 + zufall() * 0.9, first = tiefe * (0.4 + zufall() * 0.1);
      const farbe = eins(PUTZ), ziegel = zufall() < 0.15 ? F.schiefer : eins(ZIEGEL);
      prisma(t, q, 0, traufe, farbe, ziegel, geschosse);
      dach(t, q, traufe, first, false, ziegel, farbe);
      kamin(t, pkt(s0 + (s1 - s0) * (0.2 + zufall() * 0.6), tiefe * 0.5), u, 1, 0.7, traufe + first * 0.7, traufe + first + 1.1);
      for (const i of [0, 2]) stufen(t, q[i], q[i + 1]);
      if (zufall() < 0.45) gaube(t, pkt((s0 + s1) / 2, tiefe * 0.13), u, v.map((w) => -w), 1.5, 2, traufe + first * 0.1, traufe + first * 0.26 + 1.1, farbe, ziegel);
      if (halb > tiefe + 8 && zufall() < 0.6) { // Hinterhaus im Hof
        const h = [pkt(s0 + 1, tiefe), pkt(s0 + 6, tiefe), pkt(s0 + 6, tiefe + 6), pkt(s0 + 1, tiefe + 6)];
        hinten.push(schwerpunkt(h));
        prisma(t, h, 0, 3.6, farbe, ziegel);
        dach(t, h, 3.6, 1.6, false, ziegel, farbe);
      }
    }
  });
  if (halb > 24) {
    const m = schwerpunkt(p);
    for (const q of p) for (const s of [0.45, 0.7]) if (hinten.every((h) => weite(h, zwischen(q, m, s)) > 6)) baum(zwischen(q, m, s), 0, 0.7);
  }
}

function kirche(t) {
  const turm = welt([5928, 2924]), u = [1, 0];
  const teil = (r, hoehe, first, achsen) => {
    const q = laengsZuerst(rechteck(...r));
    prisma(t, q, 0, hoehe, F.sandstein, F.schiefer);
    dach(t, q, hoehe, first, false, F.schiefer, F.sandstein);
    for (const [a, b] of [[q[0], q[1]], [q[2], q[3]]]) bogenfenster(t, a, b, achsen, 1.7, 3, hoehe - 1.5);
  };
  teil([5892, 2700, 5964, 2925], 12, 9, 7);
  teil([5863, 2776, 5994, 2824], 11, 6, 4);
  const schiffe = rechteck(5874, 2824, 5982, 2925);
  prisma(t, schiffe, 0, 7, F.sandstein, F.schiefer);
  for (const i of [1, 3]) bogenfenster(t, schiffe[i], schiffe[(i + 1) % 4], 4, 1.4, 1.8, 5.8);
  const vorn = rechteck(5880, 2920, 5977, 2948); // Fassade mit Dreiecksgiebel
  prisma(t, vorn, 0, 11.5, F.sandstein, F.sandstein);
  dach(t, [vorn[1], vorn[2], vorn[3], vorn[0]], 11.5, 4, false, F.schiefer, F.sandstein);
  bogen(t, welt([5928, 2948]), u, [0, 1], 3, 5.5, F.dunkel);
  // Turmhöhen aus dem Foto vor 1879 geschätzt, Maßstab ist die Traufe der Nachbarhäuser
  kasten(t, turm, u, 9.5, 9.5, 0, 21, F.sandstein);
  kasten(t, turm, u, 10.5, 10.5, 21, 21.7, F.quader);
  kasten(t, turm, u, 7.6, 7.6, 21.7, 26.5, F.sandstein);
  for (const [r, w] of [[[1, 0], [0, 1]], [[1, 0], [0, -1]], [[0, 1], [1, 0]], [[0, 1], [-1, 0]]])
    viereck(t, ...[[-1, 22.6], [1, 22.6], [1, 25.6], [-1, 25.6]].map(([s, y]) =>
      [turm[0] + r[0] * s + w[0] * 3.9, y, turm[1] + r[1] * s + w[1] * 3.9]), F.dunkel);
  helm(t, turm, [[5.4, 26.5], [5.2, 27.6], [4.4, 29], [2.9, 30.2], [2, 30.6], [2, 34.6], [2.5, 34.8], [2.1, 36], [1, 37], [0.25, 37.8], [0.12, 41]], F.haube, 5, F.sandstein);
}

function tor(t, { p, hoehe }) {
  const m = schwerpunkt(p), b = weite(p[1], p[2]), tief = weite(p[0], p[1]), stadt = Math.sign(marktmitte[0] - m[0]);
  // Stadtseite breit mit drei Bögen, Feldseite nur das Portal (Fotos um 1887)
  for (const [breite, laenge, h] of [[b, tief * 0.6, hoehe - 0.8], [11, tief, hoehe]]) {
    const mitte = [m[0] + (stadt * (tief - laenge)) / 2, m[1]];
    kasten(t, mitte, [0, 1], breite, laenge, 0, h, F.quader);
    kasten(t, mitte, [0, 1], breite + 0.8, laenge + 0.8, h - 1.4, h - 0.9, F.sandstein);
  }
  for (const [seite, dz, farbe] of [[stadt, 0, F.dunkel], [stadt, -7.5, F.nische], [stadt, 7.5, F.nische], [-stadt, 0, F.dunkel]])
    bogen(t, [m[0] + (seite * tief) / 2, m[1] + dz], [0, 1], [seite, 0], 4.6, 5.6, farbe);
}

function bruecke(t, { p: [a, b], breite, pfeiler, eisbrecher }) {
  const l = weite(a, b), u = richtung(a, b), v = [-u[1], u[0]], w = (breite * M) / 2, feld = l / pfeiler, oben = 0.3;
  const loecher = Array.from({ length: pfeiler }, (_, i) => {
    const s = (i + 0.5) * feld, lw = feld * 0.7, stich = Math.min(lw / 2, 2.8);
    return [[s - lw / 2, SOHLE - 0.1], ...bogenlinie(s, lw, -0.8 - stich, stich), [s + lw / 2, SOHLE - 0.1]];
  });
  const kontur = [[0, SOHLE - 0.3], [l, SOHLE - 0.3], [l, oben], [0, oben]];
  const alle = [kontur, ...loecher], flach = alle.flat();
  const vec = (r) => r.map((q) => new THREE.Vector2(...q));
  const pkt = ([s, y], q) => [a[0] + u[0] * s + v[0] * q, y, a[1] + u[1] * s + v[1] * q];
  for (const f of THREE.ShapeUtils.triangulateShape(vec(kontur), loecher.map(vec)))
    for (const q of [-w, w]) dreieck(t, ...f.map((i) => pkt(flach[i], q)), F.quader);
  for (const loch of loecher)
    for (let i = 1; i < loch.length; i++) viereck(t, pkt(loch[i - 1], -w), pkt(loch[i], -w), pkt(loch[i], w), pkt(loch[i - 1], w), F.mauer);
  viereck(t, pkt([0, oben], -w), pkt([l, oben], -w), pkt([l, oben], w), pkt([0, oben], w), F.weg);
  const mitte = zwischen(a, b, 0.5);
  for (const q of [-w, w]) kasten(t, [mitte[0] + v[0] * q, mitte[1] + v[1] * q], u, l, 0.3, oben, oben + 1, F.quader);
  if (eisbrecher) for (let i = 0; i <= pfeiler; i++) kasten(t, zwischen(a, b, i / pfeiler), v, 2 * w + 7, feld * 0.22, SOHLE, -1.5, F.mauer);
}

// ---------- Szene ----------

const leinwand = $('bild');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true });
} catch (e) {
  ladefehler('Dieser Browser stellt kein WebGL bereit, das Modell braucht es zum Zeichnen.');
  throw e;
}
// Auf langsamen Geräten sinkt die Auflösung während der Bewegung, im Stand gilt wieder die volle
// shortcut: schaerfeBewegt steigt bis zum Neuladen nicht wieder, ändern falls das jemandem auffällt
const PUNKTE = Math.min(devicePixelRatio, 2);
let schaerfe = 1, schaerfeBewegt = 1, takt = 16, zuletzt = 0;
function aufloesung(s) {
  if (s === schaerfe) return;
  schaerfe = s;
  renderer.setPixelRatio(PUNKTE * s);
}
renderer.setPixelRatio(PUNKTE);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; // Gebäude bewegen sich nicht, neu berechnet wird nur bei neuem Blickausschnitt. Figuren haben eigene Schatten

const szene = new THREE.Scene();
const DUNST = new THREE.Color('#bccddb');
szene.fog = new THREE.Fog(DUNST, 1000, 8000);
szene.add(new THREE.HemisphereLight('#cddbea', '#8a7c66', 2.1));
const sonne = new THREE.DirectionalLight('#ffe6c2', 3.9);
const SONNE = new THREE.Vector3(-520, 500, 420).normalize(); // Westen, rund 37° hoch: Nachmittag im Sommer
sonne.castShadow = true;
sonne.shadow.mapSize.set(4096, 4096);
const SONNENWEG = 3400, SCHATTENTIEFE = 6700;
Object.assign(sonne.shadow.camera, { near: 100, far: 100 + SCHATTENTIEFE });
szene.add(sonne, sonne.target);
// Der Schattenausschnitt folgt dem Blick, sonst wäre er auf mehreren Kilometern zu grob
let schattenRadius = 0;
function schattenNach(ziel, abstand) {
  const r = THREE.MathUtils.clamp(abstand * 1.1, 140, 2400);
  if (schattenRadius && ziel.distanceTo(sonne.target.position) < schattenRadius * 0.2 && Math.abs(r / schattenRadius - 1) < 0.2) return;
  schattenRadius = r;
  sonne.target.position.copy(ziel);
  sonne.position.copy(ziel).addScaledVector(SONNE, SONNENWEG);
  Object.assign(sonne.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
  sonne.shadow.camera.updateProjectionMatrix();
  // normalBias scheidet aus, die Flächen haben keine einheitliche Umlaufrichtung
  sonne.shadow.bias = -(0.06 + (3 * r) / 4096) / SCHATTENTIEFE;
  renderer.shadowMap.needsUpdate = true;
}

function textur(breite, hoehe, male, farbraum = THREE.SRGBColorSpace) {
  const c = document.createElement('canvas');
  c.width = breite; c.height = hoehe;
  male(c.getContext('2d'));
  return kacheln(new THREE.CanvasTexture(c), farbraum);
}
function kacheln(t, farbraum) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = farbraum;
  t.anisotropy = 8;
  return t;
}

// Fassade: 4 Achsen x 4 Geschosse, 256 px entsprechen 3,1 m. Unterste Reihe mit Tür.
const fassade = (laeden) => textur(1024, 1024, (g) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) { // Putz: feine Flecken
    const v = 215 + Math.floor(zufall() * 40);
    g.fillStyle = `rgba(${v},${v - 3},${v - 8},.16)`;
    const r = 2 + zufall() * 9;
    g.fillRect(zufall() * 1024, zufall() * 1024, r, r);
  }
  const sockel = g.createLinearGradient(0, 940, 0, 1024); // Spritzwasser am Boden
  sockel.addColorStop(0, 'rgba(120,105,85,0)'); sockel.addColorStop(1, 'rgba(120,105,85,.55)');
  g.fillStyle = sockel; g.fillRect(0, 940, 1024, 84);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    const x = i * 256 + 128, unten = (4 - k) * 256;
    if (k === 0 && i === 1) { // Tür
      g.fillStyle = '#e9dcc4'; g.fillRect(x - 60, unten - 208, 120, 208);
      g.fillStyle = '#5a4632'; g.fillRect(x - 46, unten - 194, 92, 188);
      g.fillStyle = '#33383a'; g.fillRect(x - 40, unten - 188, 80, 28);
      g.fillStyle = '#463524'; for (const [a, b] of [[-38, -150], [6, -150], [-38, -76], [6, -76]]) g.fillRect(x + a, unten + b, 32, 62);
      g.fillStyle = '#b9a585'; g.fillRect(x - 66, unten - 8, 132, 8);
      continue;
    }
    const y = unten - 214, zu = laeden && (i * 7 + k * 5) % 6 === 0;
    g.fillStyle = '#e9dcc4'; g.fillRect(x - 57, y - 14, 114, 166); // Sandsteingewände
    g.fillStyle = '#cfc0a4'; g.fillRect(x - 64, y + 146, 128, 12);
    g.fillStyle = 'rgba(70,55,40,.35)'; g.fillRect(x - 60, y + 158, 120, 5);
    const glas = g.createLinearGradient(0, y, 0, y + 138);
    glas.addColorStop(0, '#1d2326'); glas.addColorStop(.35, '#3b4649'); glas.addColorStop(1, '#56605f');
    g.fillStyle = glas; g.fillRect(x - 43, y, 86, 138);
    if ((i + k) % 3 === 1) { g.fillStyle = 'rgba(226,218,198,.6)'; g.fillRect(x - 43, y + 6, 22, 132); g.fillRect(x + 21, y + 6, 22, 132); } // Vorhang
    g.fillStyle = '#e6dfcd'; // Sprossen
    for (const a of [-43, -4, 37]) g.fillRect(x + a, y, a === -4 ? 8 : 6, 138);
    for (const b of [0, 44, 90, 132]) g.fillRect(x - 43, y + b, 86, 5);
    g.fillStyle = 'rgba(20,16,12,.5)'; g.fillRect(x - 43, y, 86, 7);
    if (!laeden) continue;
    for (const a of zu ? [-43, 1] : [-101, 59]) { // Klappläden
      g.fillStyle = '#8a968c'; g.fillRect(x + a, y - 2, 42, 142);
      g.fillStyle = '#737f75'; for (let b = 8; b < 132; b += 9) if (b < 62 || b > 72) g.fillRect(x + a + 6, y + b, 30, 4);
      g.fillStyle = 'rgba(40,34,26,.4)'; g.fillRect(x + a, y + 140, 42, 4);
    }
  }
});
// Dieselben Achsen als flache Formen, je Bauteil eine Farbe: für Höhen und Glanz
const fassadenform = (laeden, { wand, gewaende, bank, glas, sprosse, laden, tuer }) => (g) => {
  const feld = (farbe, ...r) => { g.fillStyle = farbe; g.fillRect(...r); };
  feld(wand, 0, 0, 1024, 1024);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    const x = i * 256 + 128, unten = (4 - k) * 256, y = unten - 214, zu = laeden && (i * 7 + k * 5) % 6 === 0;
    if (k === 0 && i === 1) {
      feld(gewaende, x - 60, unten - 208, 120, 208); feld(tuer, x - 46, unten - 194, 92, 188);
      for (const [a, b] of [[-38, -150], [6, -150], [-38, -76], [6, -76]]) feld(sprosse, x + a, unten + b, 32, 62);
      feld(glas, x - 40, unten - 188, 80, 28); feld(bank, x - 66, unten - 8, 132, 8);
      continue;
    }
    feld(gewaende, x - 57, y - 14, 114, 166); feld(bank, x - 64, y + 146, 128, 12); feld(glas, x - 43, y, 86, 138);
    for (const a of [-43, -4, 37]) feld(sprosse, x + a, y, a === -4 ? 8 : 6, 138);
    for (const b of [0, 44, 90, 132]) feld(sprosse, x - 43, y + b, 86, 5);
    if (laeden) for (const a of zu ? [-43, 1] : [-101, 59]) feld(laden, x + a, y - 2, 42, 142);
  }
};
// Gezeichnete Höhen (Grauwerte) in eine Normalenkarte umrechnen
function reliefAus(breite, hoehe, staerke, male) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = breite; c.height = hoehe;
  male(g);
  const h = g.getImageData(0, 0, breite, hoehe).data, w = (x, y) => h[(((y + hoehe) % hoehe) * breite + ((x + breite) % breite)) * 4];
  return textur(breite, hoehe, (ziel) => {
    const bild = ziel.createImageData(breite, hoehe);
    for (let y = 0; y < hoehe; y++) for (let x = 0; x < breite; x++) {
      const a = (w(x - 1, y) - w(x + 1, y)) * staerke, b = (w(x, y + 1) - w(x, y - 1)) * staerke, l = 127 / Math.hypot(a, b, 1), i = (y * breite + x) * 4;
      bild.data[i] = 128 + a * l; bild.data[i + 1] = 128 + b * l; bild.data[i + 2] = 128 + l; bild.data[i + 3] = 255;
    }
    ziel.putImageData(bild, 0, 0);
  }, THREE.NoColorSpace);
}
const fassadenrelief = (laeden) => ({
  normalMap: reliefAus(1024, 1024, 0.02, fassadenform(laeden, { wand: '#808080', gewaende: '#989898', bank: '#b4b4b4', glas: '#303030', sprosse: '#505050', laden: '#a4a4a4', tuer: '#404040' })),
  roughnessMap: textur(1024, 1024, fassadenform(laeden, { wand: '#00f000', gewaende: '#00e000', bank: '#00d000', glas: '#001800', sprosse: '#00a000', laden: '#00a000', tuer: '#009000' }), THREE.NoColorSpace),
});
// Quadermauerwerk: 8 Lagen je 30 cm auf 2,4 m, mittlere Helligkeit wie bei den Kacheln in data/texturen
const LAGEN = Array.from({ length: 8 }, (_, y) => {
  const steine = [];
  for (let x = malzufall() * 90, ende = x + 512; x < ende;) { const b = ende - x < 190 ? ende - x : 95 + malzufall() * 75; steine.push([x, y * 64, b, malzufall()]); x += b; }
  return steine;
}).flat();
const quaderform = (fuge, stein, korn) => (g) => {
  g.fillStyle = fuge; g.fillRect(0, 0, 512, 512);
  for (const [x, y, b, w] of LAGEN) for (const d of [0, -512]) { g.fillStyle = stein(w); g.fillRect(x + d + 1.5, y + 1.5, b - 3, 61); }
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${malzufall() < 0.5 ? '90,80,66' : '235,230,220'},${korn})`; g.fillRect(malzufall() * 512, malzufall() * 512, 1 + malzufall() * 5, 1 + malzufall() * 2.5); }
};
const QUADER = [
  textur(512, 512, quaderform('#9c948a', (w) => `rgb(${174 + w * 32},${173 + w * 30},${170 + w * 27})`, 0.1)),
  reliefAus(512, 512, 0.02, quaderform('#606060', (w) => `rgb(${[0, 1, 2].map(() => 142 + w * 16)})`, 0.07)),
];
// Zwei Schienen auf Schwellen, 2,7 m breit und 3,2 m lang
const gleis = textur(128, 256, (g) => {
  g.fillStyle = '#7f776b'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 2600; i++) { const w = 80 + Math.floor(zufall() * 90); g.fillStyle = `rgb(${w},${w - 6},${w - 14})`; g.fillRect(zufall() * 128, zufall() * 256, 3, 3); }
  g.fillStyle = '#4b3d30'; for (let y = 16; y < 256; y += 64) g.fillRect(6, y, 116, 22);
  for (const x of [26, 98]) { g.fillStyle = '#3a332d'; g.fillRect(x - 4, 0, 9, 256); g.fillStyle = '#a7a39c'; g.fillRect(x - 1, 0, 3, 256); }
});
const backstein = textur(256, 256, (g) => { // 4 Steine je 26 cm, 12 Lagen je 8,3 cm
  g.fillStyle = '#b3a898'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 12; y++) for (let x = -1; x < 4; x++) {
    const w = 190 + Math.floor(zufall() * 65);
    g.fillStyle = `rgb(${w},${w - 8},${w - 12})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 21.33 + 2, 60, 18);
    if (x < 0 && y % 2) g.fillRect(3 * 64 + 34, y * 21.33 + 2, 60, 18);
  }
});
const bretter = textur(256, 256, (g) => { // 8 senkrechte Bretter
  for (let x = 0; x < 8; x++) {
    const w = 175 + Math.floor(zufall() * 70);
    g.fillStyle = `rgb(${w},${w - 4},${w - 10})`; g.fillRect(x * 32, 0, 32, 256);
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(60,45,30,${0.05 + zufall() * 0.12})`; g.fillRect(x * 32 + zufall() * 30, zufall() * 200 - 20, 1.5, 60 + zufall() * 190); }
    g.fillStyle = 'rgba(30,22,14,.8)'; g.fillRect(x * 32, 0, 3, 256);
  }
});
// Flurkarte: Ackerstreifen, Wiesen, Gärten und Wald als Farbe über dem ganzen Rahmen, rund 1 m je Bildpunkt
const FLURMASS = [(RX1 - RX0) * M, (RY1 - RY0) * M];
const FLURHOEHE = Math.round((4096 * (RY1 - RY0)) / (RX1 - RX0));
const flurkarte = textur(4096, FLURHOEHE, (g) => {
  g.scale(4096 / (RX1 - RX0), FLURHOEHE / (RY1 - RY0));
  g.translate(-RX0, -RY0);
  const pfad = (p) => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); };
  const flaeche = (p, farbe) => { pfad(p); g.closePath(); g.fillStyle = farbe; g.fill(); };
  const ACKER = ['#a0966a', '#a59b6c', '#979065', '#8d8364', '#877a5e', '#858b60', '#8d9164', '#7e875b', '#938a64'];
  const streifen = ([a, b, c, d], breite, farben) => {
    const n = Math.max(1, Math.round(weite(a, d) / breite));
    for (let i = 0; i < n; i++) flaeche([zwischen(a, d, i / n), zwischen(b, c, i / n), zwischen(b, c, (i + 1.02) / n), zwischen(a, d, (i + 1.02) / n)], eins(farben));
  };
  const gewann = (q) => { // Viereck teilen, bis ein Gewann übrig bleibt, dann in Streifen legen
    if (weite(q[0], q[1]) < weite(q[1], q[2])) q = [q[1], q[2], q[3], q[0]];
    if (weite(q[0], q[1]) < 1250 && (weite(q[1], q[2]) < 800 || zufall() < 0.15)) return streifen(q, 30 + zufall() * 26, ACKER);
    const s = 0.38 + zufall() * 0.24, m = zwischen(q[0], q[1], s), n = zwischen(q[3], q[2], s + (zufall() - 0.5) * 0.12);
    gewann([q[0], m, n, q[3]]); gewann([m, q[1], q[2], n]);
  };
  gewann([[RX0 - 3000, RY0 - 1500], [RX1 + 500, RY0 - 3500], [RX1 + 3000, RY1 + 1500], [RX0 - 500, RY1 + 3500]]);
  const { wiese, beet, garten, wald, vorfeld } = umland.flur;
  for (const p of wiese) flaeche(p, '#7c8a57');
  for (const [liste, breite, farben] of [[beet, 24, ['#75824f', '#7f8a56', '#877c5e', '#6f7c4c', '#8c8260']], [garten, 15, ['#74804f', '#7a8553', '#827a5b', '#6f7c4d']]])
    for (const p of liste) {
      const [x, y] = [0, 1].map((k) => p.map((q) => q[k]).sort((a, b) => a - b)), a = [x[0], y[0]], b = [x.at(-1), y.at(-1)], h = (b[0] - a[0]) * 0.4;
      g.save(); pfad(p); g.closePath(); g.clip();
      streifen([[a[0], a[1] - h], [b[0], a[1]], [b[0], b[1] + h], [a[0], b[1]]], breite, farben);
      g.restore();
    }
  for (const p of wald) flaeche(p, '#56633c');
  for (const p of vorfeld) flaeche(p, `#${F.wiese.getHexString()}`);
  g.strokeStyle = 'rgba(178,165,134,.85)'; g.lineWidth = 14;
  for (const p of umland.pfade) { pfad(p); g.stroke(); }
});
flurkarte.wrapS = flurkarte.wrapT = THREE.MirroredRepeatWrapping;

// Wellen als Relief: ganzzahlige Schwingungen, damit die Kachel nahtlos bleibt
const wellen = textur(256, 256, (g) => {
  const bild = g.createImageData(256, 256), W = Array.from({ length: 14 }, () => {
    const f = 3 + zufall() * 16, w = zufall() * 6.28;
    return [Math.round(Math.cos(w) * f), Math.round(Math.sin(w) * f), zufall() * 6.28];
  });
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    let dx = 0, dy = 0;
    for (const [a, b, c] of W) { const k = Math.cos((a * x + b * y) * 0.024544 + c) * 0.05; dx += k * a / 8; dy += k * b / 8; }
    bild.data.set([128 + dx * 127, 128 + dy * 127, 250, 255], (y * 256 + x) * 4);
  }
  g.putImageData(bild, 0, 0);
}, THREE.NoColorSpace);

// Drei nahtlose Rauschfelder in Rot, Grün und Blau: Wolken, Flecken und Wolkenschatten
const rauschen = textur(256, 256, (g) => {
  const bild = g.createImageData(256, 256), glatt = (t) => t * t * (3 - 2 * t);
  for (let kanal = 0; kanal < 4; kanal++) for (let n = 4, staerke = 0.5; n <= 64; n *= 2, staerke /= 2) {
    const gitter = Array.from({ length: n * n }, malzufall);
    for (let i = 0; i < 65536; i++) {
      if (kanal === 3) { bild.data[i * 4 + 3] = 255; continue; }
      const x = ((i % 256) / 256) * n, y = (Math.floor(i / 256) / 256) * n, x0 = Math.floor(x), y0 = Math.floor(y), a = glatt(x - x0), b = glatt(y - y0);
      const w = (u, v) => gitter[(v % n) * n + (u % n)];
      bild.data[i * 4 + kanal] += 255 * staerke * ((w(x0, y0) * (1 - a) + w(x0 + 1, y0) * a) * (1 - b) + (w(x0, y0 + 1) * (1 - a) + w(x0 + 1, y0 + 1) * a) * b);
    }
  }
  g.putImageData(bild, 0, 0);
}, THREE.NoColorSpace);
rauschen.anisotropy = 1;

// Himmel hinter allem: Verlauf, Schein um die Sonne und eine ebene Wolkendecke. Dient auch als Spiegelbild, dann mit dunklem Boden
const himmel = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, toneMapped: false,
  uniforms: { rauschen: { value: rauschen }, sonne: { value: SONNE }, dunst: { value: DUNST }, boden: { value: new THREE.Color('#5d5a48') }, spiegel: { value: 1 } },
  vertexShader: `varying vec3 vRichtung;
    void main() { vRichtung = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w; }`,
  fragmentShader: `varying vec3 vRichtung; uniform sampler2D rauschen; uniform vec3 sonne, dunst, boden; uniform float spiegel;
    float dichte(vec2 p) { return texture2D(rauschen, p * 0.05).r * 0.55 + texture2D(rauschen, p * 0.17 + 0.3).g * 0.3 + texture2D(rauschen, p * 0.6).b * 0.15; }
    void main() {
      vec3 d = normalize(vRichtung);
      float hoch = max(d.y, 0.0), nah = max(dot(d, sonne), 0.0);
      vec3 farbe = mix(mix(dunst, vec3(0.27, 0.47, 0.72), smoothstep(0.0, 0.35, hoch)), vec3(0.09, 0.22, 0.47), smoothstep(0.2, 1.0, hoch));
      farbe += vec3(1.0, 0.82, 0.58) * (pow(nah, 6.0) * 0.12 + pow(nah, 60.0) * 0.25);
      vec2 p = d.xz / (hoch + 0.09);
      float w = dichte(p), licht = clamp(0.62 + (w - dichte(p + sonne.xz * 0.45)) * 4.5, 0.0, 1.0);
      farbe = mix(farbe, mix(vec3(0.5, 0.56, 0.65), vec3(1.0, 0.98, 0.94), licht), smoothstep(0.5, 0.66, w) * smoothstep(0.015, 0.16, hoch) * 0.9);
      farbe = mix(farbe, boden, spiegel * smoothstep(0.0, -0.08, d.y));
      gl_FragColor = vec4(farbe, 1.0);
      #include <colorspace_fragment>
    }`,
}));
himmel.renderOrder = 2;
himmel.frustumCulled = false;
const spiegelwelt = new THREE.Scene();
spiegelwelt.add(himmel);
const spiegelbild = new THREE.PMREMGenerator(renderer).fromScene(spiegelwelt).texture;
himmel.material.uniforms.spiegel.value = 0;
szene.add(himmel);

const lader = new THREE.TextureLoader();
const lade = async (name, farbraum) => geschafft(kacheln(await lader.loadAsync(`data/texturen/${name}.jpg`), farbraum));
// Außerhalb des Kartenrahmens gilt dieses Bild: ±14 km um die Tischmitte, aus den Karten von 1882 berechnet
const FERN = 28000, fernflur = kacheln(await lader.loadAsync('data/fernflur.jpg').catch((e) => { ladefehler('Das Bild data/fernflur.jpg ließ sich nicht laden.'); throw e; }), THREE.SRGBColorSpace);
geschafft();
const BILDER = Object.fromEntries(await Promise.all(['ziegel', 'schiefer', 'putz', 'stein', 'pflaster', 'gras', 'acker', 'weg']
  .map(async (n) => [n, await Promise.all([lade(n, THREE.SRGBColorSpace), lade(`${n}-relief`, THREE.NoColorSpace)])])).catch((e) => {
  ladefehler('Die Texturen in data/texturen ließen sich nicht laden.');
  throw e;
}));
BILDER.quader = QUADER;

// Höhenbild des ganzen Rahmens von oben, siehe unten. Seine Verkleinerungsstufen sind mittlere Höhen der Umgebung
const HOEHENMASS = Math.max(RAHMEN[2][0] - RAHMEN[0][0], RAHMEN[2][1] - RAHMEN[0][1]), HOEHENMITTE = zwischen(RAHMEN[0], RAHMEN[2], 0.5), HOEHENPUNKTE = Math.min(4096, renderer.capabilities.maxTextureSize);
const GEMEINSAM = { rauschen: { value: rauschen }, hoehenbild: { value: null } };
// Zusatz für alle Oberflächen: Ragt die Umgebung im Mittel über den Punkt hinaus, kommt weniger Himmelslicht an (Höfe, Gassen, Gräben). Dazu Wolkenschatten
function einbetten(m) {
  const eigenes = m.onBeforeCompile;
  m.onBeforeCompile = (sh) => {
    eigenes(sh);
    Object.assign(sh.uniforms, GEMEINSAM);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWelt;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 weltort = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        weltort = instanceMatrix * weltort;
      #endif
      vWelt = (modelMatrix * weltort).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWelt; uniform sampler2D rauschen, hoehenbild;
      vec2 hoehenort() { return vec2(vWelt.x - ${HOEHENMITTE[0].toFixed(1)}, ${HOEHENMITTE[1].toFixed(1)} - vWelt.z) / ${HOEHENMASS.toFixed(1)} + 0.5; }
      float umgebung(float stufe) { // mittlere Höhe im Umkreis, vier Abtastungen gegen Treppen. Außerhalb des Bildes die eigene Höhe
        vec2 o = hoehenort(), innen = step(abs(o - 0.5), vec2(0.49)), d = vec2(0.35 * exp2(stufe) / ${HOEHENPUNKTE.toFixed(1)}, 0.0);
        return mix(vWelt.y, 0.25 * (textureLod(hoehenbild, o + d.xy, stufe).r + textureLod(hoehenbild, o - d.xy, stufe).r + textureLod(hoehenbild, o + d.yx, stufe).r + textureLod(hoehenbild, o - d.yx, stufe).r), innen.x * innen.y);
      }`).replace('#include <aomap_fragment>', `#include <aomap_fragment>
      float zu = 0.0;
      for (float stufe = 1.0; stufe < 4.5; stufe++) zu += clamp((umgebung(stufe) - vWelt.y) / (exp2(stufe) * ${(HOEHENMASS / HOEHENPUNKTE).toFixed(3)}), 0.0, 1.0);
      float frei = 0.3 + 0.7 * exp(-0.8 * zu), wolken = 1.0 - 0.3 * smoothstep(0.47, 0.62, texture2D(rauschen, vWelt.xz / 5200.0).r * 0.7 + texture2D(rauschen, vWelt.xz / 1300.0).g * 0.3);
      reflectedLight.indirectDiffuse *= frei; reflectedLight.indirectSpecular *= frei;
      reflectedLight.directDiffuse *= mix(1.0, frei, 0.25) * wolken; reflectedLight.directSpecular *= wolken;`);
  };
  m.customProgramCacheKey = () => eigenes.toString();
  return m;
}

const stoff = (mehr) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, ...mehr });
// Grobe Helligkeitsschwankung: trägt die Fernwirkung und bricht das Wiederholungsmuster
const SCHWANKUNG = { gras: 0.75, acker: 0.6, weg: 0.5, pflaster: 0.45, stein: 0.3, putz: 0.25, ziegel: 0.3, schiefer: 0.25, quader: 0.3 };
function kachelstoff(name, mehr) {
  const [map, normalMap] = BILDER[name];
  const m = stoff({ map, normalMap, color: new THREE.Color(2, 2, 2), ...mehr });
  m.defines = { SCHWANKUNG: SCHWANKUNG[name].toFixed(2) };
  if (['gras', 'weg', 'pflaster'].includes(name)) m.defines.EBEN = ''; // helle und dunkle Stellen der Kachel ausgleichen, sonst fällt die Wiederholung auf
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `vec4 kachel = texture2D(map, vMapUv);
      #ifdef EBEN
        kachel.rgb *= 0.5 / textureLod(map, vMapUv, 6.0).rgb;
      #endif
      diffuseColor *= kachel;
      diffuseColor.rgb *= max(0.3, 1.0 + SCHWANKUNG * (texture2D(rauschen, vMapUv * 0.045).r + texture2D(rauschen, vMapUv.yx * 0.0071).g - 1.0));`);
  };
  return m;
}
const FASSADEN = { fassade: fassade(true), kaserne: fassade(false) }, RELIEFS = { fassade: fassadenrelief(true), kaserne: fassadenrelief(false) };
// Glas spiegelt den Himmel. Das Umgebungslicht kommt wie bei den übrigen Wänden nur vom HemisphereLight
function fassadenstoff(name, mehr) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, map: FASSADEN[name], ...RELIEFS[name], envMap: spiegelbild, envMapIntensity: 2, ...mehr });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', 'vec3 ohneBild = irradiance;\n#include <lights_fragment_maps>\nirradiance = ohneBild;');
  };
  return m;
}
// Am Ufer trüb und bräunlich, in der Mitte dunkel. Windflecken rauen die Spiegelung auf
function wasserstoff(mehr) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: '#3c4a45', normalMap: wellen, normalScale: new THREE.Vector2(0.16, 0.16), envMap: spiegelbild, envMapIntensity: 0.65, ...mehr });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.16, 0.085), 0.85 * smoothstep(0.1, 2.6, umgebung(3.0) - vWelt.y));`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0', // zweite, gedrehte Welle gegen das Kachelmuster
        '(texture2D(normalMap, vNormalMapUv).xyz + texture2D(normalMap, vNormalMapUv.yx * 0.37 + 0.2).xyz) - 1.0'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.07 + 0.22 * smoothstep(0.4, 0.62, texture2D(rauschen, vWelt.xz / 260.0).g);');
  };
  return m;
}
// Boden: Farbe aus der Flurkarte, Körnung aus der Graskachel, auf braunen Streifen aus der Ackerkachel
function flurstoff(mehr) {
  const m = stoff({ map: BILDER.gras[0], normalMap: BILDER.gras[1], normalScale: new THREE.Vector2(0.5, 0.5), color: new THREE.Color(2, 2, 2), vertexColors: false, ...mehr });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { flurkarte: { value: flurkarte }, fernflur: { value: fernflur }, acker: { value: BILDER.acker[0] }, ecke: { value: new THREE.Vector2(...RAHMEN[0]) }, mass: { value: new THREE.Vector2(...FLURMASS) } });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D flurkarte, fernflur, acker; uniform vec2 ecke, mass;').replace('#include <map_fragment>', `
      vec2 ort = vMapUv * ${KACHEL.flur[0].toFixed(1)}, lage = (ort - ecke) / mass, ueber = max(-lage, lage - 1.0) * mass;
      vec3 flur = mix(texture2D(flurkarte, vec2(lage.x, 1.0 - lage.y)).rgb, texture2D(fernflur, vec2(ort.x, -ort.y) / ${FERN.toFixed(1)} + 0.5).rgb, smoothstep(0.0, 60.0, max(ueber.x, ueber.y)));
      float schwankung = texture2D(rauschen, vMapUv * 0.045).r + texture2D(rauschen, vMapUv.yx * 0.0071).g - 1.0;
      vec3 gras = texture2D(map, vMapUv).rgb * 0.5 / textureLod(map, vMapUv, 6.0).rgb;
      diffuseColor.rgb *= flur * mix(gras, texture2D(acker, vMapUv).rgb, smoothstep(0.0, 0.05, flur.r - flur.g)) * max(0.3, 1.0 + 0.5 * schwankung);`);
  };
  return m;
}
const alleStoffe = (mehr) => Object.fromEntries(Object.entries({
  schlicht: stoff(mehr),
  ...Object.fromEntries(Object.entries({ gleis, backstein, bretter }).map(([k, map]) => [k, stoff({ map, ...mehr })])),
  ...Object.fromEntries(Object.keys(FASSADEN).map((k) => [k, fassadenstoff(k, mehr)])),
  ...Object.fromEntries(Object.keys(BILDER).map((k) => [k, kachelstoff(k, mehr)])),
  flur: flurstoff(mehr),
  wasser: wasserstoff(mehr),
}).map(([k, m]) => [k, einbetten(m)]));
const STOFF = alleStoffe(), GEWAEHLT = alleStoffe({ emissive: '#c0341f', emissiveIntensity: 0.4 });
const BELEGSTOFF = Object.fromEntries(Object.entries(BELEGE)
  .map(([k, [, farbe]]) => [k, einbetten(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: farbe }))]));
const [NEUTRAL, NEUTRAL_NASS] = ['#a9a598', '#8199a3'].map((color) => einbetten(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color })));

const hauptVon = {};
hauptbauten.forEach((h) => h.objekte.forEach((id) => { hauptVon[id] = h; }));
const netze = [], GELAENDE = ['umgebung', 'hoehe'], v3 = new THREE.Vector3();
// Große Netze in Kacheln von 4 km teilen, damit nur sichtbare Stücke gezeichnet werden
function stuecke({ pos, uv, farbe }) {
  if (pos.length < 90000) return [{ pos, uv, farbe }];
  const kacheln = {};
  for (let i = 0; i < pos.length; i += 9) (kacheln[Math.floor(pos[i] / 4000) * 100 + Math.floor(pos[i + 2] / 4000)] ??= []).push(i / 9);
  const teil = (werte, n, dreiecke) => {
    const aus = new Float32Array(dreiecke.length * n);
    dreiecke.forEach((d, j) => { for (let k = 0; k < n; k++) aus[j * n + k] = werte[d * n + k]; });
    return aus;
  };
  return Object.values(kacheln).map((d) => ({ pos: teil(pos, 9, d), uv: teil(uv, 6, d), farbe: teil(farbe, 9, d) }));
}
function insBild(t, o) {
  for (const [art, { pos, uv, farbe }] of Object.entries(t).flatMap(([k, topf]) => stuecke(topf).map((n) => [k, n]))) {
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(farbe, 3));
    g.computeVertexNormals();
    if (art === 'flur' && GELAENDE.includes(o.art)) { // weiche Hänge. Die Dreiecke liegen mit der Rückseite nach oben, daher -1
      const a = g.attributes.position, n = g.attributes.normal, d = relief.schritt, fertig = new Map(); // jeder Punkt gehört zu rund sechs Dreiecken
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i), z = a.getZ(i), ort = x * 1e5 + z;
        if (!fertig.has(ort)) fertig.set(ort, v3.set((gelaende([x + d, z]) - gelaende([x - d, z])) / (2 * d), -1, (gelaende([x, z + d]) - gelaende([x, z - d])) / (2 * d)).normalize().toArray());
        n.setXYZ(i, ...fertig.get(ort));
      }
    }
    const netz = new THREE.Mesh(g, STOFF[art]);
    netz.receiveShadow = true;
    netz.castShadow = !GELAENDE.includes(o.art); // die Hänge sind flacher als der Sonnenstand
    netz.userData = { o, stoff: art };
    if (art === 'flur') netz.renderOrder = 1; // der teuerste Shader zuletzt, dann entfällt Verdecktes
    szene.add(netz);
    netze.push(netz);
  }
}
const bauliste = Object.values(objekte), portion = Math.ceil(bauliste.length / 6);
for (const [i, o] of bauliste.entries()) {
  if (i % portion === 0) await abschnitt('Wälle, Straßen und Häuser werden gebaut');
  const t = {};
  baue[o.art](t, o);
  insBild(t, o);
}
{ // Grabensohle unter der Stadt und Hügel am Rand
  const t = {};
  deckel(t, TISCH, SOHLE, F.graben);
  huegel(t, (m) => !RUECKEN.some((o) => drin(m, o.p)));
  insBild(t, { art: 'umgebung' });
}
{ // Höhenbild: einmal von oben zeichnen, das Rot ist die Höhe in Metern
  const h = HOEHENMASS / 2, oben = new THREE.OrthographicCamera(-h, h, h, -h, 1, 2000);
  oben.position.set(HOEHENMITTE[0], 1000, HOEHENMITTE[1]);
  oben.up.set(0, 0, -1);
  oben.lookAt(HOEHENMITTE[0], 0, HOEHENMITTE[1]);
  const bild = new THREE.WebGLRenderTarget(HOEHENPUNKTE, HOEHENPUNKTE, { type: THREE.HalfFloatType, format: THREE.RedFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  szene.overrideMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float hoehe; void main() { hoehe = (modelMatrix * vec4(position, 1.0)).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float hoehe; void main() { gl_FragColor = vec4(hoehe, 0.0, 0.0, 1.0); }',
  });
  himmel.visible = false;
  renderer.setRenderTarget(bild);
  renderer.render(szene, oben);
  renderer.setRenderTarget(null);
  himmel.visible = true;
  szene.overrideMaterial = null;
  bild.depthTexture?.dispose();
  GEMEINSAM.hoehenbild.value = bild.texture;
}

await abschnitt('Bäume werden gepflanzt');
const lage = new THREE.Matrix4(), farbton = new THREE.Color();
// Blattwerk: linke Bildhälfte dicht (Kern), rechte Hälfte Büschel mit Lücken
const blattwerk = textur(512, 256, (g) => {
  g.scale(2, 2);
  g.fillStyle = '#5c5c5c'; g.fillRect(0, 0, 128, 128);
  for (const [anzahl, wurf, lang, breit] of [[1100, zufall, 3.6, 1.9], [2600, malzufall, 3, 1.5]]) for (let i = 0; i < anzahl; i++) {
    const w = wurf() * 6.28, r = wurf() * (38 + 20 * Math.sin(w * 5)), dicht = i % 3 === 0, v = 95 + Math.floor(wurf() * 160);
    g.fillStyle = `rgb(${v},${v},${Math.floor(v * 0.9)})`;
    g.beginPath();
    g.ellipse(dicht ? wurf() * 122 + 3 : 192 + Math.cos(w) * r, dicht ? wurf() * 128 : 64 + Math.sin(w) * r, lang, breit, wurf() * 3.14, 0, 6.29);
    g.fill();
  }
});
const laubwerk = (kugeln, bueschel, groesser) => {
  const pos = [], uv = [], normal = [], v = new THREE.Vector3(), q = new THREE.Quaternion();
  const punkt = (x, y, z, a, b) => { pos.push(x, y, z); uv.push(a, b); normal.push(...v.set(x, y * 0.8 + 0.6, z).normalize()); };
  for (const [dx, dy, dz, r] of kugeln) {
    const p = new THREE.IcosahedronGeometry(r, 0).attributes.position;
    for (let i = 0; i < p.count; i++) punkt(p.getX(i) + dx, p.getY(i) + dy, p.getZ(i) + dz, 0.05 + (p.getX(i) / r + 1) * 0.2, (p.getY(i) / r + 1) / 2);
  }
  for (let i = 0; i < bueschel; i++) { // Büschel, gleichmäßig über die Kugel verteilt
    const h = 1 - (2 * (i + 0.5)) / bueschel, w = i * 2.4, k = Math.sqrt(1 - h * h), r = 1.9 + zufall() * 1.1, g = (0.75 + zufall() * 0.45) * groesser;
    q.setFromEuler(new THREE.Euler(zufall() * 6.28, zufall() * 6.28, zufall() * 6.28));
    const ecke = [[-g, -g], [g, -g], [g, g], [-g, g]].map(([a, b]) => v.set(a, b, 0).applyQuaternion(q).toArray());
    for (const e of [0, 1, 2, 0, 2, 3]) punkt(Math.cos(w) * k * r + ecke[e][0], h * r + 0.3 + ecke[e][1], Math.sin(w) * k * r + ecke[e][2], [0.52, 0.98, 0.98, 0.52][e], [0, 0, 1, 1][e]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
};
const laubstoff = new THREE.MeshLambertMaterial({ map: blattwerk, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, color: new THREE.Color(2.4, 2.4, 2.4) });
laubstoff.onBeforeCompile = (sh) => {
  // Jede Krone bekommt aus ihrem Standort eine eigene Form: schlank bis breit, mit Beulen. Unten und innen ist sie dunkler
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vKrone;').replace('#include <begin_vertex>', `#include <begin_vertex>
    vKrone = transformed.y;
    #ifdef USE_INSTANCING
      vec2 wurf = fract(sin(instanceMatrix[3].xz * vec2(0.1299, 0.7823)) * 437.585);
      vec3 weg = normalize(transformed + 0.001);
      transformed *= vec3(1.17 - 0.34 * wurf.x, 0.82 + 0.45 * wurf.x, 1.17 - 0.34 * wurf.x);
      transformed *= 1.0 + 0.15 * sin(dot(weg, vec3(3.1, 4.3, 2.7)) * 1.6 + wurf.x * 40.0) + 0.1 * sin(dot(weg.zxy, vec3(5.2, 3.7, 4.9)) + wurf.y * 40.0);
    #endif`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKrone;').replace('#include <map_fragment>', `#include <map_fragment>
    diffuseColor.rgb *= mix(0.5, 1.15, smoothstep(-2.6, 2.8, vKrone)) * (vMapUv.x < 0.5 ? 0.78 : 1.0);`);
  // Normalen zeigen aus der Krone, auch auf den Rückseiten der Büschel
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
};
einbetten(laubstoff);
// Ab GROB sind Kronen keine 10 Bildpunkte mehr breit, dann genügt die Form `fern` ohne Stamm
const haine = [], GROB = 800;
function pflanze(liste, laub, fern) {
  const krone = new THREE.InstancedMesh(laub, laubstoff, liste.length), stamm = new THREE.InstancedMesh(STAMM, STAMMSTOFF, liste.length);
  liste.forEach(([x, y, z, s], i) => {
    stamm.setMatrixAt(i, lage.makeScale(s, s, s).setPosition(x, y + 2 * s, z));
    krone.setMatrixAt(i, lage.makeRotationY(zufall() * 6.28).scale(new THREE.Vector3(s, s * (0.95 + zufall() * 0.3), s)).setPosition(x, y + 5.4 * s, z));
    krone.setColorAt(i, farbton.copy(F.krone).multiplyScalar(0.75 + zufall() * 0.45));
  });
  for (const n of [krone, stamm]) { n.castShadow = true; szene.add(n); }
  stamm.receiveShadow = true;
  if (!fern) return;
  const grob = new THREE.InstancedMesh(fern, laubstoff, liste.length);
  Object.assign(grob, { instanceMatrix: krone.instanceMatrix, instanceColor: krone.instanceColor, castShadow: true });
  krone.computeBoundingSphere();
  szene.add(grob);
  haine.push({ nah: [krone, stamm], grob, kugel: krone.boundingSphere });
}
const STAMM = new THREE.CylinderGeometry(0.2, 0.32, 4, 5, 1, true), STAMMSTOFF = new THREE.MeshLambertMaterial({ color: F.stamm });
pflanze(baeume, laubwerk([[0, 0, 0, 2.2], [0.9, 1.1, 0.5, 1.5], [-1, 0.4, -0.7, 1.4]], 70, 1));
{ // Umland: einfachere Kronen, in Blöcken von 1100 m, damit nur sichtbare gezeichnet werden
  const bloecke = {}, laub = laubwerk([[0, 0, 0, 2.1], [0.7, 1, 0.4, 1.4]], 26, 1.25), fern = laubwerk([[0, 0.3, 0, 2.9]], 0, 1);
  for (const [px, py, s] of umland.baeume) {
    const p = welt([px, py]);
    (bloecke[p.map((w) => Math.floor(w / 1100))] ??= []).push([p[0], gelaende(p), p[1], s * (0.8 + zufall() * 0.4)]);
  }
  for (const liste of Object.values(bloecke)) pflanze(liste, laub, fern);
}

{ // Wald jenseits des Rahmens: eine grobe Krone je 40 m, wo die Fernflur Waldfarbe zeigt. Weiter weg genügt die Farbe
  const n = FERN / 40, c = document.createElement('canvas'), bloecke = {}, laub = laubwerk([[0, 0, 0, 1]], 0, 1), stoff = new THREE.MeshLambertMaterial();
  stoff.onBeforeCompile = (sh) => { // einzelne Wipfel auf den groben Kronen
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 0.35 + 1.3 * texture2D(rauschen, vWelt.xz / 90.0).b;`);
  };
  einbetten(stoff);
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(fernflur.image, 0, 0, n, n);
  const bild = g.getImageData(0, 0, n, n).data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 4, p = [i, j].map((w) => (w + 0.5 + (zufall() - 0.5) * 0.7) * 40 - FERN / 2);
    const weg = Math.max(RAHMEN[0][0] - p[0], p[0] - RAHMEN[2][0], RAHMEN[0][1] - p[1], p[1] - RAHMEN[2][1]);
    if (weg > 210 && weg < 4200 && bild[k] * 0.21 + bild[k + 1] * 0.72 + bild[k + 2] * 0.07 < 101) (bloecke[p.map((w) => Math.floor(w / 2000))] ??= []).push(p);
  }
  const lichtung = Object.values(objekte).filter((o) => o.art === 'ruine').map((o) => schwerpunkt(o.linien.flat().map(welt)));
  for (const liste of Object.values(bloecke)) {
    const kronen = new THREE.InstancedMesh(laub, stoff, liste.length);
    liste.forEach((p, i) => {
      const r = (21 + zufall() * 9) * !lichtung.some((m) => weite(m, p) < 85); // Größe 0 statt Weglassen, sonst verschöbe sich der übrige Wald
      kronen.setMatrixAt(i, lage.makeRotationY(zufall() * 6.28).scale(v3.set(r, 11 + zufall() * 8, r)).setPosition(p[0], gelaende(p) + 5, p[1]));
      kronen.setColorAt(i, farbton.copy(F.krone).multiplyScalar(0.38 + zufall() * 0.26));
    });
    szene.add(kronen);
  }
}

// Punkte mit Durchmesser in Metern und weichem Rand
function punktstoff() {
  const stoff = new THREE.PointsMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  stoff.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('void main() {', 'attribute float groesse;\nvoid main() {').replace('gl_PointSize = size;', 'gl_PointSize = size * groesse * projectionMatrix[1][1];');
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));');
  };
  return stoff;
}
{ // Rauchfahnen, wo ein Schornstein `rauch` trägt. Sie stehen still und treiben mit Westwind nach Osten
  const ort = [], farbe = [], groesse = [];
  for (const { p, hoehe } of Object.values(objekte).filter((o) => o.rauch)) for (let i = 0; i < 60; i++) {
    const [x, z] = schwerpunkt(p), s = (i / 59) ** 1.6, weit = s * 230, r = () => (malzufall() - 0.5) * 14 * s;
    ort.push(x + SUEDEN[1] * weit + r(), hoehe + 1.5 + 62 * s ** 0.6 + r(), z - SUEDEN[0] * weit + r());
    farbe.push(...[0.05, 0.047, 0.043].map((w) => w + 0.3 * s), 0.6 * (1 - s)); // wird mit dem Abstand dünner und heller
    groesse.push(4 + 44 * s);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, werte, n] of [['position', ort, 3], ['color', farbe, 4], ['groesse', groesse, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(werte, n));
  szene.add(new THREE.Points(g, punktstoff()));
}

await abschnitt('Die Stadt wird belebt');
// ---------- Belebte Szenerie: Figuren aus leben.js. Alles Bewegte liegt auf einer eigenen Ebene und wird im Stand über das Standbild gezeichnet ----------

const BEWEGT = 1, JE_BILD = { dunkel: { value: 0 } }; // dunkel = Schleier der Hologramme, den das Standbild schon enthält
for (const o of szene.children) if (o.isLight) o.layers.enable(BEWEGT);
const bewegt = (o) => { o.layers.set(BEWEGT); o.frustumCulled = false; szene.add(o); return o; };

const { figuren, zuege, faehren } = belebe(lebensdaten, objekte, { welt, hoehe: boden(), haustiefe: umland.meta.haustiefe });
// Höhe, auf der jemand geht: Straße, Festungswerk, Marktplatz oder Gelände. Straßen liegen am Hang höher, siehe weg()
function boden() {
  const werke = daten.objekte.filter((o) => o.art === 'vorwerk').map((o) => objekte[o.id].p), stadt = objekte['land-stadt'].p, felder = {}, FELD = 50;
  for (const o of Object.values(objekte).filter((o) => ['strasse', 'weg', 'bruecke'].includes(o.art))) (o.linien?.map((l) => l.map(welt)) ?? [o.p]).forEach((l, i) => {
    const halb = (o.breiten?.[i] ?? o.breite * M) / 2 + 0.3;
    for (let k = 1; k < l.length; k++) {
      const [a, b] = [l[k - 1], l[k]], [x0, x1, z0, z1] = [0, 1].flatMap((j) => [Math.floor((Math.min(a[j], b[j]) - halb) / FELD), Math.floor((Math.max(a[j], b[j]) + halb) / FELD)]);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) (felder[`${x},${z}`] ??= []).push([a, b, halb]);
    }
  });
  return (q, art) => {
    const g = gelaende(q);
    if (art === 'gleis') return g + 0.8;
    if (werke.some((p) => drin(q, p))) return 1.22;
    if (drin(q, markt)) return 0.13;
    if (drin(q, stadt)) return 0.01;
    return g + (felder[q.map((w) => Math.floor(w / FELD))]?.some(([a, b, halb]) => weite(q, zwischen(a, b, fusspunkt(q, a, b))) < halb) ? (g ? 0.62 : 0.27) : 0.02);
  };
}

// Bausatz: Teile [Form, Ort, Farbe, gefärbt je Figur, Gelenkhöhe, Schrittseite]. x zeigt nach vorn, y nach oben, der Nullpunkt liegt am Boden
const kiste = (l, h, b) => new THREE.BoxGeometry(l, h, b), kegel = (oben, unten, h, n = 7) => new THREE.CylinderGeometry(oben, unten, h, n), kugel = (r) => new THREE.IcosahedronGeometry(r, 1);
const rad = (r) => kegel(r, r, 0.09, 14).rotateX(Math.PI / 2), walze = (r, l, n = 12) => kegel(r, r, l, n).rotateZ(Math.PI / 2);
const beine = (hoehe, dick, farbe, x = [0], breit = 0.1) => x.flatMap((v, i) => [-1, 1].map((s) => [kiste(dick, hoehe, dick), [v, hoehe / 2, s * breit], farbe, 0, hoehe, s * (i % 2 ? -1 : 1)]));
const raeder = (r, x, b, farbe) => x.flatMap((v) => [-1, 1].flatMap((s) => (farbe ? [rad(r)] : [new THREE.TorusGeometry(r - 0.04, 0.04, 4, 16), ...[0, 1, 2, 3].map((k) => kiste(2 * r - 0.06, 0.04, 0.04).rotateZ((k * Math.PI) / 4))]).map((form) => [form, [v, r, s * b], farbe ?? '#5a4634']))); // ohne Farbe mit Speichen
const HAUT = '#c99c7c', DUNKEL = '#2c2926', HOLZ = '#7a5f45', EISEN = '#24282a';
const mensch = (hose) => [...beine(0.82, 0.15, hose), [kugel(0.115), [0, 1.6, 0], HAUT]];
const arme = (farbe, gefaerbt) => [-1, 1].map((s) => [kiste(0.11, 0.62, 0.1), [0, 1.1, s * 0.25], farbe, gefaerbt, 1.4, -s * 0.7]);
const tier = (farbe, hoehe, lang, dick) => [...beine(hoehe * 0.55, 0.13, farbe, [lang * 0.38, -lang * 0.38], dick * 0.6).map((t) => [t[0], t[1], '#ffffff', 1, t[4], t[5]]), [walze(dick, lang), [0, hoehe * 0.72, 0], '#ffffff', 1]];
const BAUSATZ = {
  mann: [...mensch('#4a443c'), ...arme('#ffffff', 1), [kegel(0.17, 0.24, 0.72), [0, 1.13, 0], '#ffffff', 1], [kegel(0.12, 0.125, 0.14), [0, 1.75, 0], DUNKEL], [kegel(0.2, 0.2, 0.02), [0, 1.69, 0], DUNKEL]],
  frau: [[kegel(0.13, 0.42, 1.02, 9), [0, 0.52, 0], '#ffffff', 1], [kegel(0.15, 0.17, 0.45), [0, 1.22, 0], '#8a7f74'], ...arme('#8a7f74'), [kugel(0.115), [0, 1.56, 0], HAUT], [kugel(0.135), [-0.035, 1.6, 0], '#e4ddcd']],
  soldat: [...mensch('#3d4046'), ...arme('#27324d'), [kegel(0.18, 0.22, 0.7), [0, 1.13, 0], '#27324d'], [kegel(0.185, 0.185, 0.05), [0, 1.0, 0], '#17181a'], [kegel(0.09, 0.14, 0.15), [0, 1.74, 0], '#17181a'], [kegel(0.005, 0.02, 0.12, 5), [0, 1.87, 0], '#c9a34c'], [kiste(0.05, 1.35, 0.05).rotateZ(0.25), [-0.05, 1.45, 0.2], '#4b3524']],
  pferd: [...tier('#fff', 1.55, 1.6, 0.31), [kegel(0.13, 0.22, 0.8).rotateZ(-0.75), [0.98, 1.45, 0], '#ffffff', 1], [walze(0.1, 0.52, 7).rotateZ(-0.5), [1.38, 1.68, 0], '#ffffff', 1], [kegel(0.03, 0.08, 0.7, 5).rotateZ(-0.25), [-0.9, 0.95, 0], DUNKEL], [kiste(0.12, 0.7, 0.7), [0.62, 1.2, 0], '#4a3324']],
  ochse: [...tier('#fff', 1.45, 1.75, 0.36), [kegel(0.2, 0.28, 0.5).rotateZ(-1.2), [1.05, 1.2, 0], '#ffffff', 1], [walze(0.14, 0.5, 7).rotateZ(-0.6), [1.42, 1.15, 0], '#ffffff', 1], [kegel(0.025, 0.045, 0.75, 5).rotateX(Math.PI / 2), [1.25, 1.36, 0], '#e8dfc8'], [kiste(0.12, 0.12, 1.1), [0.95, 1.5, 0], HOLZ]],
  schaf: [...beine(0.32, 0.06, DUNKEL, [0.22, -0.22], 0.1), [walze(0.22, 0.75, 8), [0, 0.5, 0], '#ffffff', 1], [kugel(0.12), [0.45, 0.62, 0], '#5a4d42']],
  kutsche: [...raeder(0.42, [0.95], 0.72), ...raeder(0.55, [-0.75], 0.72), [kiste(1.5, 0.55, 1.15), [-0.1, 0.85, 0], '#ffffff', 1], [kiste(1.2, 0.75, 1.1), [-0.15, 1.5, 0], '#ffffff', 1], [kiste(0.7, 0.4, 1.12), [-0.15, 1.6, 0], '#161a1d'], [kiste(1.35, 0.08, 1.2), [-0.15, 1.91, 0], DUNKEL], [kiste(0.5, 0.1, 1), [0.85, 1.2, 0], DUNKEL], [kegel(0.15, 0.2, 0.7), [0.85, 1.55, 0], '#33302c'], [kugel(0.12), [0.85, 2, 0], HAUT], [kegel(0.11, 0.12, 0.2), [0.85, 2.16, 0], DUNKEL], ...[-0.3, 0.3].map((s) => [kiste(2.2, 0.06, 0.06), [2.2, 0.85, s * 1.2], HOLZ])],
  omnibus: [...raeder(0.45, [1.2], 0.85), ...raeder(0.6, [-1.1], 0.85), [kiste(3.1, 1.75, 1.6), [0, 1.65, 0], '#b8923a'], [kiste(2.8, 0.62, 1.64), [0, 1.95, 0], '#1d2427'], ...[-0.93, 0, 0.93].map((x) => [kiste(0.12, 0.64, 1.66), [x, 1.95, 0], '#b8923a']), [kiste(3.5, 0.1, 1.7), [0.1, 2.57, 0], '#5b3a28'], [kiste(0.5, 0.1, 1.3), [1.8, 1.6, 0], DUNKEL], [kegel(0.15, 0.2, 0.7), [1.8, 1.98, 0], '#33302c'], [kugel(0.12), [1.8, 2.42, 0], HAUT], [kiste(1.4, 0.35, 1), [-0.6, 2.78, 0], '#6d5237'], [kiste(2.6, 0.08, 0.08), [2.9, 0.9, 0], HOLZ]],
  karren: [...raeder(0.45, [1.1], 0.75), ...raeder(0.55, [-1.1], 0.75), [kiste(3.3, 0.12, 1.2), [0, 0.95, 0], HOLZ], ...[-1, 1].map((s) => [kiste(3.4, 0.55, 0.06).rotateX(s * 0.35), [0, 1.25, s * 0.72], HOLZ]), [kegel(0.35, 0.72, 0.6, 4).rotateY(Math.PI / 4).scale(2.1, 1, 0.95), [0, 1.35, 0], '#ffffff', 1], [kiste(2.4, 0.08, 0.08), [2.6, 0.85, 0], HOLZ]],
  pflug: [...raeder(0.3, [0.5], 0.35), [kiste(2.2, 0.1, 0.1), [0, 0.5, 0], HOLZ], [kiste(0.5, 0.5, 0.12).rotateZ(0.5), [-0.4, 0.2, 0], EISEN], ...[-0.25, 0.25].map((s) => [kiste(1.1, 0.06, 0.06).rotateZ(-0.45), [-1.3, 0.72, s], HOLZ])],
  stand: [[kiste(1, 0.1, 2.2), [0, 0.85, 0], HOLZ], [kiste(0.9, 0.8, 2.1), [0, 0.42, 0], '#a48e6c'], ...[-1, 1].flatMap((s) => [[kiste(0.07, 2.2, 0.07), [0.5, 1.1, s * 1.15], HOLZ], [kiste(0.07, 2.5, 0.07), [-0.9, 1.25, s * 1.15], HOLZ]]), [kiste(1.9, 0.05, 2.6).rotateZ(-0.2), [-0.15, 2.4, 0], '#ffffff', 1], ...[-0.8, -0.3, 0.25, 0.8].map((z, i) => [kegel(0.24, 0.18, 0.2, 8), [0, 1, z], ['#8fa04c', '#b5633a', '#d2b24a', '#a8493a'][i]])],
  // Preußische Bahnfahrzeuge um 1870, vereinfacht. Alle Maße vermutet
  lok: [...raeder(0.8, [-0.4, 1.5], 0.78, '#6b2620'), ...raeder(0.5, [3], 0.78, '#6b2620'), [kiste(7.4, 0.2, 2.5), [0, 1.25, 0], EISEN], [walze(0.66, 4.6), [1.1, 2.15, 0], '#26382e'], [walze(0.7, 0.12), [3.4, 2.15, 0], EISEN], [kegel(0.32, 0.2, 1.5, 10), [2.9, 3.4, 0], EISEN], [kegel(0.24, 0.32, 0.25, 10), [2.9, 4.25, 0], EISEN], [kegel(0.3, 0.36, 0.65, 10), [1, 3, 0], '#b08a3e'], [kiste(1.7, 1.1, 2.4), [-2.1, 1.9, 0], '#26382e'], [kiste(0.1, 1.1, 2.4), [-1.3, 2.95, 0], '#26382e'], [kiste(1.9, 0.1, 2.6), [-2.1, 3.5, 0], DUNKEL], [kiste(0.08, 1.1, 0.08), [-2.95, 2.95, 1.1], EISEN], [kiste(0.08, 1.1, 0.08), [-2.95, 2.95, -1.1], EISEN], [kiste(0.15, 0.35, 2.5), [3.75, 1.05, 0], '#8c2f22']],
  tender: [...raeder(0.5, [-1.6, 0, 1.6], 0.78, '#6b2620'), [kiste(5.2, 0.2, 2.4), [0, 1.15, 0], EISEN], [kiste(5, 1.25, 2.3), [0, 1.85, 0], '#26382e'], [kegel(0.6, 1.5, 0.6, 4).rotateY(Math.PI / 4).scale(1.8, 1, 0.9), [0.2, 2.7, 0], '#1b1a19']],
  wagen: [...raeder(0.5, [-2.6, 2.6], 0.78, EISEN), [kiste(8.2, 0.2, 2.4), [0, 1.1, 0], EISEN], [kiste(8, 2, 2.6), [0, 2.2, 0], '#ffffff', 1], ...[-3, -1, 1, 3].map((x) => [kiste(1.5, 0.75, 2.64), [x, 2.55, 0], '#1d2427']), ...[-2, 0, 2].map((x) => [kiste(0.05, 1.9, 2.65), [x, 2.2, 0], DUNKEL]), [kiste(8.4, 0.14, 2.8), [0, 3.27, 0], '#6d6a66'], [kiste(8.4, 0.12, 1.6), [0, 3.38, 0], '#6d6a66']],
  gepaeckwagen: [...raeder(0.5, [-2.6, 2.6], 0.78, EISEN), [kiste(8.2, 0.2, 2.4), [0, 1.1, 0], EISEN], [kiste(8, 2, 2.6), [0, 2.2, 0], '#5d4a34'], ...[-1.6, 1.6].map((x) => [kiste(1.7, 1.7, 2.66), [x, 2.1, 0], '#4a3a29']), [kiste(8.4, 0.14, 2.8), [0, 3.27, 0], '#6d6a66']],
  kohlewagen: [...raeder(0.48, [-1.7, 1.7], 0.78, EISEN), [kiste(5.9, 0.2, 2.3), [0, 1.05, 0], EISEN], [kiste(5.7, 1, 2.5), [0, 1.65, 0], '#6a5541'], [kegel(0.75, 1.7, 0.45, 4).rotateY(Math.PI / 4).scale(2.2, 1, 0.95), [0, 2.35, 0], '#1b1a19']],
};
BAUSATZ.kind = BAUSATZ.frau;
const TOENE = { // Farben je Figur
  mann: ['#4d4a45', '#5c4a38', '#3b4450', '#6d6252', '#726a5e', '#42382f'], frau: ['#5a4a5e', '#3d4c5c', '#7a4a42', '#6a6a52', '#4a4a4a', '#8a7460'], kind: ['#7f8a96', '#a08a6a', '#8a5a4c'],
  pferd: ['#5b3a26', '#7a4d2e', '#2f2620', '#8f8579'], ochse: ['#a8703f', '#8a5230', '#c9a274', '#d8cbb4'], schaf: ['#d9d1bd', '#cfc5ae', '#e2dccb'], kutsche: ['#2b3a33', '#4b2623', '#26303f'], karren: ['#1f1d1b', '#b59a55', '#8a7a4a', '#6b5a44'],
  stand: ['#c9b48a', '#b06a50', '#d8d0ba', '#7f8f86'], wagen: ['#6a3b2a', '#3f5241', '#8a7444'],
};
const MASSE = {}, SICHT = { schaf: 900, kind: 1200, mann: 1500, frau: 1500, soldat: 1500 }, FERN_SICHT = 2600, BAHNSICHT = 9000; // Meter, ab denen eine Figur kleiner als ein Bildpunkt wird
function bausatz(teile) {
  const pos = [], normal = [], farbe = [], gelenk = [], c = new THREE.Color();
  for (const [form, ort, ton, gefaerbt = 0, hoehe = 0, seite = 0] of teile) {
    const g = (form.index ? form.toNonIndexed() : form.clone()).translate(...ort), n = g.attributes.position.count;
    pos.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array); c.set(ton);
    for (let i = 0; i < n; i++) { farbe.push(c.r, c.g, c.b); gelenk.push(seite, hoehe, gefaerbt); }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, werte] of Object.entries({ position: pos, normal, color: farbe, gelenk })) g.setAttribute(name, new THREE.Float32BufferAttribute(werte, 3));
  return g;
}
const figurenstoff = new THREE.MeshLambertMaterial({ vertexColors: true });
figurenstoff.onBeforeCompile = (sh) => { // Beine und Arme schwingen um ihr Gelenk, die Farbe der Figur trifft nur gefärbte Teile
  Object.assign(sh.uniforms, JE_BILD);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 gelenk; attribute vec2 schritt;')
    .replace('#include <color_vertex>', 'vColor = vec4(color * mix(vec3(1.0), instanceColor, gelenk.z), 1.0);')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += (gelenk.y - transformed.y) * gelenk.x * schritt.y * sin(schritt.x);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dunkel;').replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.03, 0.1, 0.17), dunkel);');
};
einbetten(figurenstoff);
const scharen = Object.entries(Object.groupBy(figuren, (f) => f.art)).map(([art, liste]) => {
  const g = bausatz(BAUSATZ[art]), netz = bewegt(new THREE.InstancedMesh(g, figurenstoff, liste.length));
  g.computeBoundingBox();
  MASSE[art] = g.boundingBox.getSize(new THREE.Vector3()).toArray();
  netz.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(liste.length * 3), 3);
  g.setAttribute('schritt', new THREE.InstancedBufferAttribute(new Float32Array(liste.length * 2), 2));
  netz.receiveShadow = true;
  for (const f of liste) {
    f.farbe = new THREE.Color(TOENE[art]?.[Math.floor(f.ton * TOENE[art].length)] ?? '#ffffff').multiplyScalar(0.85 + ((f.ton * 97) % 1) * 0.3);
    f.groesse *= art === 'kind' ? 0.62 + ((f.ton * 31) % 1) * 0.2 : ['mann', 'frau'].includes(art) ? 0.93 + ((f.ton * 53) % 1) * 0.13 : 1;
  }
  return { art, liste, netz, sicht: SICHT[art] ?? (['lok', 'tender', 'wagen', 'gepaeckwagen', 'kohlewagen'].includes(art) ? BAHNSICHT : FERN_SICHT) };
});
// Schatten: ein Rechteck am Boden je Figur, der Shader rechnet den Schatten eines Quaders mit den Maßen der Figur
const schattennetz = bewegt(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { sonne: { value: new THREE.Vector2(-SONNE.x / SONNE.y, -SONNE.z / SONNE.y) } },
  vertexShader: `attribute vec3 masse; uniform vec2 sonne; varying vec2 vOrt, vWurf, vHalb;
    void main() {
      vec2 u = instanceMatrix[0].xz, v = instanceMatrix[2].xz;
      vWurf = vec2(dot(sonne, u), dot(sonne, v)) * masse.y; vHalb = masse.xz * 0.42;
      vOrt = mix(min(-vHalb, vWurf - vHalb), max(vHalb, vWurf + vHalb), position.xz + 0.5);
      vec4 w = instanceMatrix * vec4(vOrt.x, 0.05, vOrt.y, 1.0);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `varying vec2 vOrt, vWurf, vHalb;
    void main() { // Anteil des Sonnenstrahls, der im Quader liegt
      vec2 w = vWurf + step(abs(vWurf), vec2(1e-4)) * 1e-4, a = (vOrt - vHalb) / w, b = (vOrt + vHalb) / w, von = min(a, b), bis = max(a, b);
      float drin = min(min(bis.x, bis.y), 1.0) - max(max(von.x, von.y), 0.0);
      gl_FragColor = vec4(0.05, 0.06, 0.09, 0.42 * smoothstep(0.0, 0.18, drin));
    }`,
}), figuren.length));
schattennetz.geometry.setAttribute('masse', new THREE.InstancedBufferAttribute(new Float32Array(figuren.length * 3), 3));
schattennetz.renderOrder = 2;

// Dampf der Lokomotiven: jede Wolke entsteht dort, wo der Schornstein in diesem Augenblick war, und treibt mit dem Westwind
const WOLKEN = 40, DAMPFZEIT = 9, dampf = bewegt(new THREE.Points(new THREE.BufferGeometry(), punktstoff()));
for (const [name, n] of [['position', 3], ['color', 4], ['groesse', 1]]) dampf.geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(zuege.length * WOLKEN * n), n));
dampf.renderOrder = 2;
function dampfe(t) {
  const { position, color, groesse } = dampf.geometry.attributes;
  let n = 0;
  for (const z of zuege) for (let i = 0; i < WOLKEN; i++) {
    const alter = ((t + (i * DAMPFZEIT) / WOLKEN) % DAMPFZEIT), da = t - alter + z.start, s = z.plan.s(da) - 1, tempo = z.plan.s(da + 0.5) - s - 1;
    if (s < 0 || s > z.weg.l) continue;
    const [x, zz, y] = ort(z.weg, s), a = alter / DAMPFZEIT, kraft = Math.min(1, 0.25 + tempo / 5);
    position.setXYZ(n, x + SUEDEN[1] * alter * 2.2 + Math.sin(i * 12.9 + z.start) * a * 1.5, y + 4.4 + 7 * kraft * Math.sqrt(a), zz - SUEDEN[0] * alter * 2.2 + Math.sin(i * 78.2) * a * 1.5);
    color.setXYZW(n, 0.62, 0.62, 0.6, 0.55 * kraft * (1 - a) * Math.min(1, alter * 4));
    groesse.setX(n++, 1 + 6 * a * (0.5 + kraft / 2));
  }
  dampf.geometry.setDrawRange(0, n);
  for (const a of [position, color, groesse]) a.needsUpdate = true;
}

const faehrnetze = faehren.map((f) => [f, netze.filter((n) => n.userData.o.id === f.id)]);
for (const [, teile] of faehrnetze) for (const n of teile) { n.layers.set(BEWEGT); n.castShadow = false; }

// Stellt alle Figuren auf den Zeitpunkt t in Sekunden
function bewege(t) {
  const { masse } = schattennetz.geometry.attributes, m = lage.elements, k = kamera.position;
  let schatten = 0;
  for (const { art, liste, netz, sicht } of scharen) {
    const { schritt } = netz.geometry.attributes, [lang, hoch, breit] = MASSE[art];
    let n = 0;
    for (const f of liste) {
      const o = stelle(f, t);
      if (!o || (o[0] - k.x) ** 2 + (o[2] - k.y) ** 2 + (o[1] - k.z) ** 2 > sicht * sicht) continue;
      const [x, z, yWeg, ux, uz, weg] = o, g = f.groesse, y = art === 'schaf' ? gelaende([x, z]) : yWeg; // die Herde läuft breit neben ihrem Weg
      lage.set(ux * g, 0, -uz * g, x, 0, g, 0, y, uz * g, 0, ux * g, z, 0, 0, 0, 1);
      netz.setMatrixAt(n, lage);
      netz.setColorAt(n, f.farbe);
      schritt.setXY(n++, (f.gleichschritt ? 0 : f.ton * 6.28) + (weg / g) * 4.2, f.fest ? 0 : 0.42);
      schattennetz.setMatrixAt(schatten, lage);
      masse.setXYZ(schatten++, lang, hoch, breit);
    }
    netz.count = n;
    netz.instanceMatrix.needsUpdate = netz.instanceColor.needsUpdate = schritt.needsUpdate = true;
  }
  schattennetz.count = schatten;
  schattennetz.instanceMatrix.needsUpdate = masse.needsUpdate = true;
  for (const [f, teile] of faehrnetze) for (const n of teile) { const s = f.m(t) - f.l * 0.35; n.position.set(f.u[0] * s, 0, f.u[1] * s); }
  dampfe(t);
  if (lichter.visible) bewegeHeute(t);
}

await abschnitt('Hologramme werden vorbereitet');
// ---------- Gegenwart: Fixpunkte von heute als Hologramme über dem Tal von 1870 ----------

const LICHT = Object.fromEntries(Object.entries({ cyan: '#62e6ff', wasser: '#4aa8ff', hin: '#ff6a55', her: '#ffe7b0', gold: '#ffd23c', beton: '#c9a4ff', gruen: '#7dff9a', wahl: '#ffc25c' }).map(([k, v]) => [k, new THREE.Color(v)]));
for (const [k, c] of Object.entries(LICHT)) OBERFLAECHE.set(c, k);
// Endquerschnitte eines Balkens von a nach b, Punkte sind hier [x, y, z]
function enden(a, b, breite, hoehe) {
  const d = new THREE.Vector3(...b).sub(v3.set(...a)).normalize(), s = new THREE.Vector3(d.z, 0, -d.x);
  if (s.lengthSq() < 1e-6) s.x = 1; // senkrechter Balken
  const o = new THREE.Vector3().crossVectors(d, s.normalize());
  return [a, b].map((p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => new THREE.Vector3(...p).addScaledVector(s, (i * breite) / 2).addScaledVector(o, (k * hoehe) / 2).toArray()));
}
function balken(t, a, b, breite, hoehe, farbe = LICHT.cyan) {
  const [u, w] = enden(a, b, breite, hoehe);
  for (const f of [u, w, ...u.map((_, i) => [u[i], u[(i + 1) % 4], w[(i + 1) % 4], w[i]])]) viereck(t, ...f, farbe);
}
// Vier Gurte, auf jeder Seite eine Strebe im Zickzack
function fachwerk(t, a, b, breite, hoehe, felder) {
  const [u, w] = enden(a, b, breite, hoehe), auf = (i, k) => u[i % 4].map((x, j) => x + ((w[i % 4][j] - x) * k) / felder), dick = breite / 14;
  for (let i = 0; i < 4; i++) {
    balken(t, u[i], w[i], dick, dick);
    for (let k = 0; k < felder; k++) balken(t, auf(i + (k % 2), k), auf(i + 1 - (k % 2), k + 1), dick, dick);
  }
}
const baueHeute = {
  halde(t, { ecke, schritt, spalten, hoehen }) {
    const [x0, z0] = welt(ecke), e = (k) => { const p = [x0 + (k % spalten) * schritt, z0 + Math.floor(k / spalten) * schritt]; return hoch(p, Math.max(hoehen[k], gelaende(p))); };
    hoehen.forEach((_, k) => {
      const q = [k, k + 1, k + spalten + 1, k + spalten];
      if ((k + 1) % spalten && q[2] < hoehen.length && q.some((i) => hoehen[i])) viereck(t, ...q.map(e), LICHT.cyan);
    });
  },
  saarpolygon(t, { p, sockel, hoehe }) { // zwei Türme im Winkel von 45 Grad, im Grundriss ein Z
    const ecken = p.map((q, i) => hoch(q, i % 3 ? sockel + hoehe - 2 : sockel));
    for (let i = 1; i < 4; i++) { fachwerk(t, ecken[i - 1], ecken[i], 5, 4.4, 8); balken(t, ecken[i - 1], ecken[i], 4.4, 3.8); }
  },
  // Umriss in Stufen [Größe, Höhe] nach oben gezogen
  kristall(t, { p, stufen }) {
    const c = schwerpunkt(p), ringe = stufen.map(([s, y]) => p.map((q) => hoch(zwischen(c, q, s), y)));
    for (let k = 1; k < ringe.length; k++) p.forEach((_, i) => { const j = (i + 1) % p.length; viereck(t, ringe[k - 1][i], ringe[k - 1][j], ringe[k][j], ringe[k][i], LICHT.cyan); });
    deckel(t, ringe.at(-1).map(([x, , z]) => [x, z]), stufen.at(-1)[1], LICHT.cyan);
  },
  bahnhof(t, o) {
    baueHeute.kristall(t, o);
    for (const b of o.bahnsteige) prisma(t, b.map(welt), 0, 1, LICHT.cyan, LICHT.cyan);
  },
  hochofen(t, { p, turm, erhitzer, kamin, band }) { // Lage nach dem Luftbild, alle Höhen vermutet
    const m = welt(turm), q = laengsZuerst(p), b = welt(band[0]), r = richtung(b, m), sack = [m[0] + r[0] * 24, m[1] + r[1] * 24], C = LICHT.cyan;
    prisma(t, q, 0, 16, C, C);
    dach(t, q, 16, 7, false, C, C, true);
    helm(t, m, [[6, 8], [6.5, 18], [7.5, 24], [5, 44], [2.5, 50], [2.5, 58]], C); // Ofen
    fachwerk(t, hoch(m, 0), hoch(m, 78), 17, 17, 7);
    for (const y of [46, 62, 78]) kasten(t, m, r, 21, 21, y, y + 1, C); // Bühnen
    helm(t, m, [[1, 79], [1, 92]], C);
    balken(t, hoch(m, 82), hoch(sack, 34), 3, 3); // Gichtgasrohr zum Staubsack
    helm(t, sack, [[1, 6], [5, 13], [5, 28], [1.5, 35]], C);
    for (const e of erhitzer) helm(t, welt(e), [[4.6, 0], [4.6, 36], [3.7, 39.5], [1.8, 41.5], [0, 42]], C); // Winderhitzer
    helm(t, welt(kamin), [[3.2, 0], [2.3, 66]], C);
    fachwerk(t, hoch(b, 10), hoch(m, 70), 5, 5, 16); // Schrägband für Koks und Erz
  },
  saarlauf(t, { p, breite }) { weg(t, p, breite * M, 1.2, LICHT.wasser); },
  hafen(t, { p }) { deckel(t, p, 1.2, LICHT.wasser); },
  autobahn(t, { linien, breite }) { // Lichtspuren, je Fahrtrichtung eine Farbe
    for (const l of linien) weg(t, l.map(welt), breite * M, 3, l.at(-1)[0] > l[0][0] ? LICHT.hin : LICHT.her);
  },
  werk(t, { hallen, hoehe }) {
    for (const h of hallen.map((h) => h.map(welt))) { const y = h.map(gelaende); prisma(t, h, Math.min(...y), Math.max(...y) + hoehe, LICHT.cyan, LICHT.cyan); }
  },
  siedlung(t, { haeuser, hoehe }) {
    for (const [x, y, laenge, breite, grad] of haeuser) {
      const m = welt([x, y]), w = (grad * Math.PI) / 180, u = [Math.cos(w), Math.sin(w)], g = gelaende(m);
      kasten(t, m, u, laenge, breite, g, g + hoehe, LICHT.cyan);
    }
  },
  graeberfeld(t, o) { // Grabreihen alle 4 m, längs der längsten Seite jedes Felds
    for (const p of o.felder.map((f) => f.map(welt))) {
      const [a, b] = p.map((q, i) => [q, p[(i + 1) % p.length]]).sort((e, f) => weite(...f) - weite(...e))[0], u = richtung(a, b), v = [-u[1], u[0]];
      const q = p.map((e) => [e[0] * u[0] + e[1] * u[1], e[0] * v[0] + e[1] * v[1]]), tiefen = q.map((e) => e[1]);
      for (let d = Math.min(...tiefen) + 2; d < Math.max(...tiefen); d += 4) {
        const s = q.flatMap((e, i) => { const f = q[(i + 1) % q.length]; return e[1] > d !== f[1] > d ? [e[0] + ((f[0] - e[0]) * (d - e[1])) / (f[1] - e[1])] : []; }).sort((e, f) => e - f);
        for (let i = 1; i < s.length; i += 2) if (s[i] - s[i - 1] > 4) weg(t, [s[i - 1] + 1, s[i] - 1].map((e) => [u[0] * e + v[0] * d, u[1] * e + v[1] * d]), 1.6, 0.6, LICHT.gruen);
      }
    }
    for (const l of o.wege) weg(t, l.map(welt), 2.2, 0.4, LICHT.her);
    baueHeute.werk(t, o);
  },
  platz(t, { p, hoehe, linien, breite }) { deckel(t, p, hoehe, LICHT.cyan); for (const l of linien) weg(t, l.map(welt), breite, hoehe + 0.3, LICHT.her); }, // über den Brüstungen der alten Brücke, `linien` = Markierung im Pflaster
  landebahn(t, { linien, breite }) { for (const l of linien) weg(t, l.map(welt), breite * M, 0.5, LICHT.her); },
  haengedach(t, o) { heben(t, gelaende(schwerpunkt(o.p)), () => baueHeute.kristall(t, o)); }, // Stufen über dem Gelände, zur Mitte hin tiefer
  sendemast(t, { ort, hoehe }) { const m = welt(ort), g = gelaende(m); for (let k = 0; k < GLIEDER; k++) fachwerk(t, ...[k, k + 1].map((i) => hoch(m, g + (hoehe * i) / GLIEDER)), 3.4, 3.4, 6); }, // je Glied ein Stück, damit er knicken kann
  windraeder(t, { raeder }) { // nur die Masten, die Rotoren drehen sich in `lichter`
    for (const [x, y, nabe] of raeder) { const m = welt([x, y]), g = gelaende(m); helm(t, m, [[2.6, g], [1.5, g + nabe]], LICHT.cyan); }
  },
  kirche(t, o) { // Helmringe wie bei helm(), Höhen in Metern über dem Talboden
    baueHeute.kristall(t, o);
    for (const { ort, breite, hoehe, grad, helm: ringe } of o.tuerme) {
      const m = welt(ort), w = (grad * Math.PI) / 180;
      kasten(t, m, [Math.cos(w), Math.sin(w)], breite, breite, 0, hoehe, LICHT.cyan);
      helm(t, m, ringe, LICHT.cyan);
    }
  },
  trasse(t, { linien, breite }) { // Punkte [x, y, Höhe über dem Gelände], jede Richtung rechts ihrer Mittellinie
    linien.forEach((l, i) => {
      const fein = l.flatMap((b, k) => { // höchstens 20 m je Stück, damit der Hang nicht durchstößt
        const a = l[k - 1] ?? b, n = Math.ceil((weite(a, b) * M) / 20) || 1;
        return Array.from({ length: n }, (_, j) => a.map((w, m) => w + ((b[m] - w) * (j + 1)) / n));
      });
      const p = fein.map(welt), [a, b] = [0.2, 0.2 + breite * M].map((d) => versatz(p, d).map((q, k) => hoch(q, fein[k][2] + 0.3 + gelaende(q))));
      for (let k = 1; k < p.length; k++) viereck(t, a[k - 1], b[k - 1], b[k], a[k], i % 2 ? LICHT.her : LICHT.hin);
    });
  },
  balkenbruecke(t, { linien, breite, hoehe, pfeiler }) { // je Fahrtrichtung ein Überbau, `pfeiler` als Anteil der Länge
    for (const l of linien) {
      const [a, b] = l.map(welt), u = richtung(a, b);
      balken(t, hoch(a, hoehe - 0.6), hoch(b, hoehe - 0.6), breite * M, 1.2);
      for (const k of pfeiler) kasten(t, zwischen(a, b, k), u, 1.6, breite * M * 0.7, 0, hoehe - 1.2, LICHT.cyan);
    }
  },
  // Stabbogen nach Foto: Die Fahrbahn hängt an zwei Stahlbögen. `stich` = Bogenhöhe, `abstand` = Bögen auseinander, beides in Metern
  bogenbruecke(t, o) {
    baueHeute.balkenbruecke(t, o);
    const [a, b] = o.linien[0].map(welt), u = richtung(a, b), n = 12, bogen = (k) => o.hoehe + (o.stich * 4 * k * (n - k)) / n ** 2;
    const auf = (k, s, y) => { const m = zwischen(a, b, k / n), d = (s * o.abstand) / 2; return [m[0] - u[1] * d, y, m[1] + u[0] * d]; };
    for (let k = 1; k <= n; k++) {
      for (const s of [-1, 1]) {
        balken(t, auf(k - 1, s, bogen(k - 1)), auf(k, s, bogen(k)), 0.8, 1.1);
        if (k < n) balken(t, auf(k, s, o.hoehe), auf(k, s, bogen(k)), 0.15, 0.15); // Hänger
      }
      if (k > 1 && k < n - 1) balken(t, auf(k, -1, bogen(k)), auf(k, 1, bogen(k)), 0.5, 0.5);
    }
  },
  gleisspur(t, { p, breite }) { for (const s of [-1, 1]) weg(t, versatz(p, (s * breite * M) / 4), 0.35, 0.6, LICHT.her); },
  // Deutsches Strebengerüst nach Fotos: `p` = Schacht und Maschinenhaus, dorthin laufen Streben und Seile
  foerderturm(t, { p: [m, haus], hoehe }) {
    const r = richtung(m, haus), s = [-r[1], r[0]], C = LICHT.cyan, buehne = hoehe * 0.72, auf = (vor, quer, y) => [m[0] + r[0] * vor + s[0] * quer, y, m[1] + r[1] * vor + s[1] * quer];
    heben(t, gelaende(m), () => {
      fachwerk(t, auf(0, 0, 0), auf(0, 0, buehne), 8, 8, 5); // Führungsgerüst
      kasten(t, m, r, 13, 11, buehne, buehne + 0.8, C);
      fachwerk(t, auf(0, 0, buehne + 0.8), auf(0, 0, hoehe), 9, 9, 1); // offener Kranaufbau
      for (const k of [-1, 1]) {
        balken(t, auf(4.5 * k, -5.5, hoehe), auf(4.5 * k, 5.5, hoehe), 0.6, 0.6);
        balken(t, auf(-5.5, 4.5 * k, hoehe), auf(5.5, 4.5 * k, hoehe), 0.6, 0.6);
        fachwerk(t, auf(23, 8 * k, 0), auf(3, 3.5 * k, buehne), 2.2, 2.2, 10); // Streben
        const rad = (w) => auf(3 * Math.cos(w), 2 * k, buehne + 4 + 3 * Math.sin(w)); // Seilscheibe, 6 m
        for (let i = 0; i < 16; i++) balken(t, rad((i * Math.PI) / 8), rad(((i + 1) * Math.PI) / 8), 0.3, 0.3);
        for (let i = 0; i < 4; i++) balken(t, rad((i * Math.PI) / 4), rad((i * Math.PI) / 4 + Math.PI), 0.15, 0.15);
        balken(t, rad(Math.PI / 3), auf(weite(m, haus) - 8, 2 * k, 10), 0.12, 0.12); // Seil
      }
    });
  },
  giebelhalle(t, { p, traufe, first }) {
    const q = laengsZuerst(p), C = LICHT.cyan;
    heben(t, gelaende(schwerpunkt(p)), () => { prisma(t, q, 0, traufe, C, C); dach(t, q, traufe, first, false, C, C, true); });
  },
  park(t, { p, wasser, wege, baeume }) { // Baumhöhen vermutet, nach der Reihenfolge gestreut
    deckel(t, p, 3, LICHT.gruen);
    for (const w of wasser) deckel(t, w.map(welt), 3.3, LICHT.wasser);
    for (const w of wege) weg(t, w.map(welt), 2.2, 3.3, LICHT.her);
    baeume.forEach((b, i) => { const h = 11 + ((i * 7) % 10); helm(t, welt(b), [[0.3, 3], [0.3, 3 + h * 0.2], [h * 0.27, 3 + h * 0.55], [0, 3 + h]], LICHT.gruen); });
  },
  bunker(t, { haeuser }) { // ein Kasten je Bunker und ein Lichtstrahl, damit man ihn aus der Ferne findet
    for (const q of haeuser) { const m = welt(q), g = gelaende(m); kasten(t, m, [1, 0], 12, 9, g, g + 3, LICHT.beton); helm(t, m, [[0.7, g + 3], [0.35, g + 60]], LICHT.beton); }
  },
  erhalten(t, { bauten }) { // goldene Hülle in der Form des Baus von 1870, etwas größer, damit sie nicht in seinen Wänden liegt
    for (const id of bauten) {
      const c = schwerpunkt(objekte[id].p), f = 1.012;
      for (const n of netze.filter((n) => n.userData.o.id === id)) {
        const a = n.geometry.attributes.position, e = (i) => [c[0] + (a.getX(i) - c[0]) * f, a.getY(i) * f + 0.05, c[1] + (a.getZ(i) - c[1]) * f];
        for (let i = 0; i < a.count; i += 3) dreieck(t, e(i), e(i + 1), e(i + 2), LICHT.gold);
      }
    }
  },
};
// Durchscheinende Fläche mit hellem Rand. Eine Leuchtlinie alle `linien` Meter Höhe liest sich am Haus als Geschoss, an der Halde als Höhenlinie
const schein = (licht, linien = 3) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { licht: { value: licht }, linien: { value: linien } },
  vertexShader: `varying vec3 vWelt, vNormale;
    void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWelt = w.xyz; vNormale = normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `varying vec3 vWelt, vNormale; uniform vec3 licht; uniform float linien;
    void main() {
      vec3 n = normalize(vNormale), blick = cameraPosition - vWelt;
      float rand = 1.0 - abs(dot(normalize(blick), n)), h = vWelt.y / linien, d = max(fwidth(h), 1e-5);
      float zeile = (1.0 - smoothstep(0.0, 1.5 * d, abs(fract(h + 0.5) - 0.5))) * (1.0 - smoothstep(0.15, 0.5, d)) * step(abs(n.y), 0.99);
      gl_FragColor = vec4(licht, (0.16 + 0.3 * rand * rand + 0.4 * zeile) * (1.0 - 0.5 * smoothstep(4000.0, 14000.0, length(blick))));
      #include <colorspace_fragment>
    }`,
});
function leuchtnetz(g, licht, linien, winkel = 20) {
  g.computeVertexNormals();
  const netz = new THREE.Mesh(g, schein(licht, linien)), kanten = new THREE.EdgesGeometry(g, winkel);
  for (const [depthFunc, opacity] of [[THREE.LessEqualDepth, 0.85], [THREE.GreaterDepth, 0.2]]) // was die alte Stadt verdeckt, schimmert durch
    netz.add(new THREE.LineSegments(kanten, new THREE.LineBasicMaterial({ color: licht, transparent: true, depthWrite: false, toneMapped: false, fog: false, depthFunc, opacity })));
  netz.renderOrder = 4;
  for (const l of netz.children) l.renderOrder = 5;
  return netz;
}
const hologramme = [];
for (const o of gegenwart.objekte) {
  const t = {};
  baueHeute[o.art](t, { ...o, p: (o.polygon ?? o.linie ?? []).map(welt) });
  for (const [k, { pos }] of Object.entries(t)) {
    const netz = leuchtnetz(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), LICHT[k], o.leuchtlinien, o.art === 'halde' ? 180 : 20); // Halde: nur der Fuß, das Relief zeigen die Höhenlinien
    netz.userData = { o, licht: LICHT[k] };
    szene.add(netz);
    hologramme.push(netz);
  }
}
// Die Sendemasten Europe 1 stürzen ein, wenn der Zeiger sie berührt, bleiben kurz liegen und wachsen nach.
// `verbiege` rechnet jeden Punkt des Netzes aus der stehenden Form, die Seile lösen sich gleich zu Beginn
const masten = gegenwart.objekte.filter((o) => o.art === 'sendemast').map((o) => {
  const netz = hologramme.find((n) => n.userData.o === o), fuss = welt(o.ort), g = gelaende(fuss), seile = [];
  for (const [glied, weit] of [[2, 55], [4, 100], [6.4, 150]]) for (let k = 0; k < 3; k++) {
    const w = (k * Math.PI * 2) / 3 + 0.5, a = [fuss[0] + Math.cos(w) * weit, fuss[1] + Math.sin(w) * weit], q = zwischen(a, fuss, 0.45);
    seile.push({ glied, anker: hoch(a, gelaende(a)), ende: hoch(q, gelaende(q) + 0.5) });
  }
  const linien = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(seile.length * 6), 3)), new THREE.LineBasicMaterial({ color: LICHT.cyan, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false, fog: false }));
  linien.renderOrder = 5;
  const formen = [netz, ...netz.children].map(({ geometry: { attributes: { position } } }) => ({ position, steht: position.array.slice() }));
  netz.add(linien);
  netz.traverse((n) => { n.frustumCulled = false; });
  const m = { id: o.id, netz, fuss, g, hoehe: o.hoehe, grad: o.grad, seile, linien, formen: [...new Map(formen.map((f) => [f.position, f])).values()], phase: 'steht', seit: 0, faellig: false };
  verbiege(m, 0);
  return m;
});
function verbiege(m, s) {
  const { punkte, glieder } = sturz(m, s, gelaende), l = m.hoehe / GLIEDER;
  for (const { position, steht } of m.formen) {
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [0, 1, 2].map((j) => steht[i * 3 + j]), h = THREE.MathUtils.clamp((y - m.g) / l, 0, GLIEDER - 1e-6), k = Math.floor(h), f = h - k;
      const [a, b] = [punkte[k], punkte[k + 1]], { u, neigung } = glieder[k], sin = Math.sin(neigung), laengs = (x - m.fuss[0]) * u[0] + (z - m.fuss[1]) * u[1], kippt = laengs * (Math.cos(neigung) - 1);
      position.setXYZ(i, x + a[0] + (b[0] - a[0]) * f - m.fuss[0] + u[0] * kippt, a[1] + (b[1] - a[1]) * f + (1.7 - laengs) * sin, z + a[2] + (b[2] - a[2]) * f - m.fuss[1] + u[1] * kippt);
    }
    position.needsUpdate = true;
  }
  const seil = m.linien.geometry.attributes.position, los = THREE.MathUtils.clamp((s - 0.06) / 0.5, 0, 1) ** 2;
  m.seile.forEach(({ glied, anker, ende }, i) => {
    const k = Math.floor(glied), oben = punkte[k].map((w, j) => w + (punkte[k + 1][j] - w) * (glied - k));
    seil.setXYZ(i * 2, ...anker);
    seil.setXYZ(i * 2 + 1, ...oben.map((w, j) => w + (ende[j] - w) * los));
  });
  seil.needsUpdate = true;
  m.netz.geometry.computeBoundingSphere(); // sonst träfe der Zeiger den liegenden Mast nicht
}
// Bewegte Lichter: Autos, Züge, Schiffe und Rotoren. Sie liegen wie die Figuren auf der Ebene BEWEGT und sind nicht anklickbar
const lichter = new THREE.Group(), { fahrten } = belebeHeute(gegenwart.objekte, { welt, hoehe: gelaende });
const quader = (l, h, b, unten = 0) => new THREE.BoxGeometry(l, h, b).toNonIndexed().translate(0, unten + h / 2, 0);
const FAHRZEUG = { triebwagen: [quader(22.4, 3.7, 2.9, 0.4), LICHT.her, 1.8], strassenbahn: [quader(10.5, 3.2, 2.2, 0.3), LICHT.her, 1.6], schiff: [quader(105, 4.4, 11), LICHT.wasser, 2.2] };
const flieger = {}; // Schulterdecker, 11 m Spannweite, Bug in Richtung x
for (const [a, b, breite, hoehe] of [[[-4.6, 0.2, 0], [0, 0, 0], 0.7, 0.8], [[0, 0, 0], [3, 0, 0], 1.2, 1.4], [[0.7, 0.8, -5.5], [0.7, 0.8, 5.5], 1.5, 0.18], [[-4.2, 0.4, -1.8], [-4.2, 0.4, 1.8], 0.9, 0.14], [[-4, 0.4, 0], [-4.6, 2, 0], 0.14, 1]]) balken(flieger, a, b, breite, hoehe, LICHT.her);
FAHRZEUG.flugzeug = [new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(flieger.her.pos, 3)), LICHT.her, 20];
const fahrzeuge = fahrten.filter((f) => f.art !== 'auto').map((f) => [f, leuchtnetz(...FAHRZEUG[f.art])]), autos = fahrten.filter((f) => f.art === 'auto');
const fluegel = {}, N = Math.atan2(-SUEDEN[1], SUEDEN[0]); // im Westwind wie der Rauch der Hütte
for (let k = 0; k < 3; k++) { const w = (k * Math.PI * 2) / 3; balken(fluegel, [0, 0, 0], [Math.cos(w), Math.sin(w), 0], 0.02, 0.07); }
const rotoren = gegenwart.objekte.find((o) => o.art === 'windraeder').raeder.map(([x, y, nabe, rotor], i) => {
  const netz = leuchtnetz(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(fluegel.cyan.pos, 3)), LICHT.cyan, 20), m = welt([x, y]);
  netz.position.set(...hoch(m, gelaende(m) + nabe));
  netz.scale.setScalar(rotor / 2);
  netz.rotation.set(0, N, i, 'YXZ');
  netz.userData.tempo = 75 / rotor; // große Rotoren drehen langsamer
  return netz;
});
const autolichter = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(autos.length * 3), 3)), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { licht: { value: new THREE.Color('#fff6dc') } },
  vertexShader: 'varying float vFern; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vFern = gl_Position.w; gl_PointSize = clamp(6000.0 / vFern, 3.0, 16.0); }',
  fragmentShader: 'varying float vFern; uniform vec3 licht; void main() { gl_FragColor = vec4(licht, (1.0 - smoothstep(0.12, 0.5, length(gl_PointCoord - 0.5))) * (1.0 - 0.7 * smoothstep(3000.0, 12000.0, vFern)));\n#include <colorspace_fragment>\n}',
}));
autolichter.frustumCulled = false;
autolichter.renderOrder = 5;
lichter.add(autolichter, ...rotoren, ...fahrzeuge.map(([, n]) => n));
lichter.traverse((n) => n.layers.set(BEWEGT));
szene.add(lichter);
function bewegeHeute(t) {
  const { position } = autolichter.geometry.attributes;
  autos.forEach((f, i) => { const [x, z, y] = stelle(f, t) ?? [0, 0, -1000]; position.setXYZ(i, x, y, z); });
  position.needsUpdate = true;
  for (const n of rotoren) n.rotation.z = n.userData.tempo * t + n.id;
  for (const [f, n] of fahrzeuge) {
    const o = stelle(f, t);
    n.visible = !!o;
    if (o) { n.position.set(o[0], o[2], o[1]); n.rotation.y = Math.atan2(-o[4], o[3]); }
    if (f.art !== 'flugzeug') continue;
    const vor = stelle(f, t - 1), nach = stelle(f, t + 1), weg = Math.hypot(nach[0] - vor[0], nach[1] - vor[1]), drehung = Math.atan2(vor[3] * nach[4] - vor[4] * nach[3], vor[3] * nach[3] + vor[4] * nach[4]);
    n.rotation.set(weg > 40 ? Math.atan((drehung * weg) / 39) : 0, n.rotation.y, weg > 40 ? Math.atan2(nach[2] - vor[2], weg) : 0, 'YZX'); // Schräglage aus Kurve und Tempo, am Boden keine
    n.scale.setScalar(THREE.MathUtils.clamp(kamera.position.distanceTo(n.position) / 450, 1, 14)); // aus der Ferne größer, sonst fände man sie nicht
  }
}
// Dämpft die Landschaft von 1870, sonst gingen die Hologramme im Tageslicht unter
const schleier = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, uniforms: { anteil: { value: 0 } },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform float anteil; void main() { gl_FragColor = vec4(0.03, 0.1, 0.17, anteil); }',
}));
schleier.renderOrder = 3;
schleier.frustumCulled = false;
szene.add(schleier);

// ---------- Bedienung ----------

const kamera = new THREE.PerspectiveCamera(38, 1, 8, 20000);
const steuerung = new OrbitControls(kamera, leinwand);
Object.assign(steuerung, { enableDamping: true, dampingFactor: 0.09, minDistance: 18, maxDistance: 7000, keyPanSpeed: 30, screenSpacePanning: false, zoomToCursor: true });
steuerung.listenToKeyEvents(leinwand);
const blickauf = (ziel, von, hoehe) => ({ blick: new THREE.Vector3(...hoch(welt(ziel), 0)), ort: new THREE.Vector3(...hoch(welt(von), hoehe)) });
const START = blickauf([5620, 3400], [5150, 7100], 700), ALLES = blickauf([3500, 9000], [3000, 30500], 4700);

let schmutzig = true, belebt = false, uhr = 0, flug = null, gewaehlt = null, aufbau = 0, schwebt = null, leistenhoehe = 0; // aufbau = Zeitpunkt, ab dem die Hologramme aus dem Boden wachsen, schwebt = Mast unter dem Zeiger
steuerung.addEventListener('change', () => { schmutzig = true; }); // Das Mausrad ruft update() selbst auf, die Zeichenschleife sieht danach keine Bewegung mehr
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
function fliege(blick, ort) {
  blick.y = gelaende([blick.x, blick.z]); // dort hält ihn auch die Zeichenschleife
  const lage = (von, nach) => new THREE.Spherical().setFromVector3(v3.subVectors(von, nach)), s0 = lage(kamera.position, steuerung.target), s1 = lage(ort, blick);
  s1.theta = s0.theta + Math.atan2(Math.sin(s1.theta - s0.theta), Math.cos(s1.theta - s0.theta)); // auf dem kürzeren Weg um das Ziel schwenken
  flug = { t0: performance.now(), dauer: ruhig.matches ? 0 : Math.min(3000, 1100 + kamera.position.distanceTo(ort) / 2), b0: steuerung.target.clone(), blick, s0, s1 };
}
// Zu einem Ort fahren und die Blickrichtung behalten, `weit` ist etwa der Abstand der Kamera
function fliegeZu({ x, z }, weit) {
  const von = kamera.position.clone().sub(steuerung.target).setY(0).normalize(), blick = new THREE.Vector3(x, 0, z);
  fliege(blick, blick.clone().addScaledVector(von, weit * 0.78).setY(gelaende([x, z]) + weit * 0.62));
}
leinwand.addEventListener('pointerdown', () => { flug = null; });
leinwand.addEventListener('wheel', () => { flug = null; }, { passive: true });

function schild(text, klasse, punkt, h) {
  const b = $('marken').appendChild(document.createElement('b'));
  b.textContent = text;
  b.className = klasse;
  return { h, b, punkt, breit: b.offsetWidth, hoch: b.offsetHeight };
}
const namen = umland.orte.map(([name, x, y, rang]) => { const p = welt([x, y]); return schild(name, `ort rang${rang}`, new THREE.Vector3(...hoch(p, gelaende(p) + [170, 110, 130][rang - 1]))); });
const marken = hauptbauten.map((h, i) => {
  const kiste = new THREE.Box3();
  for (const n of h.jahr ? hologramme : netze) if (h.objekte.includes(n.userData.o.id)) kiste.expandByObject(n);
  h.mitte = kiste.getCenter(new THREE.Vector3()).setY(0);
  h.groesse = kiste.getSize(new THREE.Vector3()).setY(0).length();
  const punkt = new THREE.Vector3(h.mitte.x, kiste.max.y + 5, h.mitte.z);
  if (h.id === 'h-wall') punkt.set(...hoch(welt([6227, 1760]), 12)); // Mitte der Stadt wäre irreführend
  if (h.marke) h.mitte.copy(punkt.set(...hoch(welt(h.marke), (h.markenhoehe ?? 14) + gelaende(welt(h.marke))))).setY(0);
  h.marke = punkt;
  return h.jahr ? schild(h.name, 'heute', punkt, h) : schild(i + 1, '', punkt, h);
});
const schilder = [...marken.filter((m) => m.h.jahr), ...namen, ...marken.filter((m) => !m.h.jahr)]; // wer zuerst kommt, behält seinen Platz
const knoepfe = hauptbauten.map((h, i) => {
  const k = document.createElement('button'), nr = document.createElement('span'), name = document.createElement('span');
  k.type = 'button';
  nr.textContent = h.jahr ?? i + 1;
  name.textContent = h.name;
  k.append(nr, name);
  k.addEventListener('click', () => { if (h === gewaehlt) stuerze(h); waehle(h, true); });
  if (h.jahr) { $('heute').appendChild(document.createElement('li')).append(k); return k; }
  if (h.ort !== hauptbauten[i - 1]?.ort) {
    $('bauten').appendChild(document.createElement('h2')).textContent = h.ort;
    $('bauten').appendChild(document.createElement('ol')).start = i + 1;
  }
  $('bauten').lastChild.appendChild(document.createElement('li')).append(k);
  return k;
});
for (const [text, farbe] of Object.values(BELEGE)) {
  const li = $('belege').appendChild(document.createElement('li')), i = document.createElement('i');
  i.style.background = farbe;
  li.append(i, text);
}
$('belege').appendChild(document.createElement('li')).textContent = 'Die Farbe gilt für Lage und Grundriss, bei Wohnblöcken und Dörfern für die Häuserzeilen. Höhen sind meist aus Neuf-Brisach übertragen oder aus Fotos geschätzt.';

const OHNE_PLAN = ['glacis', 'weg', 'vorgraben', 'platz', 'rinne', 'wasser', 'tenaille', 'land', 'bahn', 'friedhof', 'erdwall']; // Saar, Bäche und Straßen verdeckt die Karte selbst, außerhalb bleiben sie sichtbar
let planflaechen;
function faerbe() {
  const beleg = $('mit-beleg').checked, plan = $('mit-plan').checked && !!planflaechen;
  for (const n of netze) {
    const { o, stoff: art } = n.userData;
    n.visible = !(plan && OHNE_PLAN.includes(o.art)) && !(o.art === 'rayon' && art === 'ziegel' && !gewaehlt?.objekte.includes(o.id));
    n.material = gewaehlt?.objekte.includes(o.id) ? GEWAEHLT[art]
      : !beleg ? STOFF[art]
      : ['wasser', 'rinne', 'saar', 'bach', 'teich'].includes(o.art) ? (art === 'wasser' ? NEUTRAL_NASS : NEUTRAL)
      : ['land', 'umgebung', 'boden', 'hoehe'].includes(o.art) ? NEUTRAL : BELEGSTOFF[o.beleg];
  }
  $('belege').hidden = !beleg;
  for (const n of hologramme) {
    n.visible = $('mit-heute').checked;
    n.material.uniforms.licht.value = gewaehlt?.objekte.includes(n.userData.o.id) ? LICHT.wahl : n.userData.licht;
    for (const l of n.children) l.material.color = n.material.uniforms.licht.value;
  }
  schleier.visible = lichter.visible = $('mit-heute').checked;
  // Figuren sind keine belegten Objekte, deshalb fehlen sie über dem Plan und bei den Beleggraden
  belebt = $('mit-leben').checked && !beleg && !plan;
  for (const n of [...scharen.map((s) => s.netz), schattennetz, dampf]) n.visible = belebt;
  renderer.shadowMap.needsUpdate = schmutzig = true;
}

function waehle(h, hinfliegen) {
  gewaehlt = h;
  knoepfe.forEach((k, i) => k.setAttribute('aria-current', hauptbauten[i] === h));
  marken.forEach((m) => m.b.classList.toggle('aktiv', m.h === h));
  $('tafel').hidden = !h;
  faerbe();
  if (!h) return;
  $('name').textContent = h.name;
  $('datierung').textContent = h.datierung + (h.nr ? ` · Nr.\u00a0${h.nr} im Plan von 1767` : '');
  $('text').textContent = h.text;
  $('beleg').firstChild.style.background = BELEGE[h.beleg][1];
  $('beleg').lastChild.textContent = BELEGE[h.beleg][0];
  $('tafel').scrollTop = 0; // sonst beginnt die nächste Tafel mitten im Text
  $('foto').hidden = !h.foto;
  $('quellen').replaceChildren(...h.quellen.map((q) => {
    const li = document.createElement('li'), { titel, url } = quellen[q];
    if (url) Object.assign(li.appendChild(document.createElement('a')), { href: url, textContent: titel, target: '_blank', rel: 'noopener' });
    else li.textContent = titel; // gedruckte Karten ohne Fundstelle im Netz
    return li;
  }));
  if (!hinfliegen) return;
  if (h.ansicht) { const z = blickauf(...h.ansicht); return fliege(z.blick, z.ort); }
  fliegeZu(h.mitte, h.weite ?? THREE.MathUtils.clamp(h.groesse * 2.1, 170, 1300));
}
function schliesse() {
  const i = hauptbauten.indexOf(gewaehlt);
  waehle(null);
  knoepfe[i]?.focus();
}
$('zu').addEventListener('click', schliesse);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && gewaehlt) schliesse(); });
for (const [id, z] of [['uebersicht', START], ['alle-orte', ALLES]]) $(id).addEventListener('click', () => { waehle(null); fliege(z.blick.clone(), z.ort.clone()); });
for (const id of ['mit-beleg', 'mit-leben']) $(id).addEventListener('change', faerbe);
$('mit-heute').addEventListener('change', () => {
  const an = $('mit-heute').checked;
  $('heute').hidden = !an;
  if (an) aufbau = performance.now(); else schwebt = null;
  if (!an && gewaehlt?.jahr) waehle(null); else faerbe();
});
// Kompass: NORD ist der Kamerawinkel beim Blick nach Norden
const NORD = Math.atan2(...SUEDEN), rose = $('rose').firstElementChild;
$('rose').addEventListener('click', () => {
  const s = new THREE.Spherical().setFromVector3(v3.subVectors(kamera.position, steuerung.target));
  s.theta = NORD;
  fliege(steuerung.target.clone(), new THREE.Vector3().setFromSpherical(s).add(steuerung.target));
});
$('zentrieren').addEventListener('click', () => {
  const mitte = (gewaehlt?.mitte ?? START.blick).clone().clamp(GRENZE.min, GRENZE.max);
  fliege(mitte, kamera.position.clone().sub(steuerung.target).add(mitte));
});

// Die Karte von 1882 liegt auf dem Gelände, der Plan von 1767 darüber.
// Beide Bilder kommen gleich nach dem Start: three.js zeichnet eine Textur ohne Bild schwarz, und beim Umschalten kann der Server schon beendet sein
const ladePlan = () => Promise.all(['plan-1767', 'karte-1882'].map((datei) => lader.loadAsync(`data/${datei}.jpg`)));
let planbilder = ladePlan();
planbilder.catch(() => {}); // gemeldet wird erst beim Umschalten
function legeAus(bild, x0, y0, x1, y1, teile, hoehe) {
  bild.colorSpace = THREE.SRGBColorSpace;
  bild.anisotropy = 8;
  const g = new THREE.PlaneGeometry((x1 - x0) * M, (y1 - y0) * M, ...teile).rotateX(-Math.PI / 2), p = g.attributes.position;
  const [mx, mz] = welt([(x0 + x1) / 2, (y0 + y1) / 2]);
  for (let i = 0; i < p.count; i++) { const h = gelaende([p.getX(i) + mx, p.getZ(i) + mz]); p.setY(i, h ? h + 0.9 : hoehe); }
  g.computeVertexNormals();
  const n = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: bild }));
  n.position.set(mx, 0, mz);
  n.receiveShadow = true;
  szene.add(n);
  return n;
}
$('mit-plan').addEventListener('change', async () => {
  $('plan-fehler').hidden = true;
  if ($('mit-plan').checked && !planflaechen) {
    try {
      const [plan, karte] = await (planbilder ??= ladePlan());
      planflaechen ??= [legeAus(plan, X0, Y0, X1, Y1, [1, 1], 0.7), legeAus(karte, RX0, RY0, RX1, RY1, [175, 178], 0.5)];
    } catch {
      planbilder = null; // beim nächsten Umschalten neu versuchen
      $('mit-plan').checked = false;
      $('plan-fehler').hidden = false;
    }
  }
  for (const n of planflaechen ?? []) n.visible = $('mit-plan').checked;
  faerbe();
});

const strahl = new THREE.Raycaster();
strahl.layers.enable(BEWEGT);
function unterZeiger(e) { // Schild oder Bau. Ortsnamen haben keinen Listeneintrag `h`, Bauten kein Schild `b`
  const r = leinwand.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const m = schilder.find(({ kasten: k }) => k && x > k[0] && x < k[2] && y > k[1] && y < k[3]);
  if (m) return m;
  strahl.setFromCamera(new THREE.Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), kamera);
  const treffer = strahl.intersectObjects([...netze, ...hologramme].filter((n) => n.visible), false)[0];
  const mast = masten.find((m) => { // Masten sind aus der Ferne nur wenige Bildpunkte breit, deshalb zählen 10 daneben noch. Gemessen wird am stehenden Mast, auch wenn er liegt
    if (!m.netz.visible) return false;
    const [a, b] = [m.g, m.g + m.hoehe].map((y) => new THREE.Vector3(...hoch(m.fuss, y))), [p, q] = [a, b].map((w) => w.clone().project(kamera)), bild = (w) => [((w.x + 1) / 2) * r.width, ((1 - w.y) / 2) * r.height];
    if (p.z > 1 || q.z > 1) return false;
    const s = fusspunkt([x, y], bild(p), bild(q));
    return weite([x, y], zwischen(bild(p), bild(q), s)) < 10 && !(treffer?.distance < kamera.position.distanceTo(a.lerp(b, s)) - 40); // 40 m Spielraum am Fuß
  });
  return { h: hauptVon[mast?.id ?? treffer?.object.userData.o.id] };
}
const mastVon = (h) => masten.find((m) => h?.objekte.includes(m.id));
function stuerze(h) { const m = mastVon(h); if (m) m.faellig = true; } // fällt, sobald die Kamera angekommen ist
function bewegeMasten(jetzt) {
  for (const m of masten) {
    const t = jetzt - m.seit, wechsle = (phase) => Object.assign(m, { phase, seit: jetzt });
    if (m.phase === 'steht') {
      if (m.id !== schwebt && !(m.faellig && !flug)) continue;
      m.faellig = false;
      wechsle('fällt');
    } else if (m.phase === 'fällt') {
      const s = ruhig.matches ? 1 : Math.min(1, t / 3000);
      verbiege(m, s);
      if (s === 1) wechsle('liegt');
    } else if (m.phase === 'liegt') {
      if (m.id === schwebt) m.seit = jetzt;
      if (m.id === schwebt || t < 1500) continue;
      verbiege(m, 0);
      m.netz.scale.y = 0.001;
      wechsle('wächst');
    } else {
      const w = ruhig.matches ? 1 : 1 - (1 - Math.min(1, t / 1500)) ** 3;
      m.netz.scale.y = Math.max(0.001, w);
      m.netz.position.y = m.g * (1 - m.netz.scale.y); // wächst aus dem Hang, nicht aus dem Talboden
      if (w === 1) wechsle('steht');
    }
    schmutzig = true;
  }
}
let gedrueckt = null;
leinwand.addEventListener('pointerdown', (e) => { gedrueckt = [e.clientX, e.clientY]; });
leinwand.addEventListener('pointerup', (e) => {
  if (!gedrueckt || Math.hypot(e.clientX - gedrueckt[0], e.clientY - gedrueckt[1]) > 5) return; // war Drehen, kein Klick
  const { h, b, punkt } = unterZeiger(e);
  if (h && (b || e.pointerType !== 'mouse')) stuerze(h); // die Maus hat ihn schon beim Berühren umgeworfen
  if (h) return waehle(h, !!b); // ein Klick auf den Bau selbst öffnet nur die Tafel
  if (b) { waehle(null); fliegeZu(punkt, 1300); }
});
leinwand.addEventListener('pointermove', (e) => {
  if (e.buttons) return;
  const { h, b } = unterZeiger(e);
  leinwand.style.cursor = h || b ? 'pointer' : 'grab';
  leinwand.title = h?.name ?? b?.textContent ?? '';
  schwebt = mastVon(h)?.id ?? null;
});
leinwand.addEventListener('pointerleave', () => { schwebt = null; });

new ResizeObserver(() => {
  const { clientWidth: b, clientHeight: h } = leinwand.parentElement;
  renderer.setSize(b, h, false);
  kamera.aspect = b / h;
  kamera.updateProjectionMatrix();
  leistenhoehe = $('leiste').offsetHeight;
  schmutzig = true;
}).observe(leinwand.parentElement);

kamera.position.copy(START.ort);
steuerung.target.copy(START.blick);
kamera.layers.enable(BEWEGT);
$('mit-leben').checked = !ruhig.matches;
bewegeHeute(0);
faerbe();
// Standbild: Ruht die Kamera, werden STUFEN Bilder mit leicht versetzter Sonne und Kamera gemittelt. Das glättet Schatten, Laub und Kanten
const STUFEN = 32, vollbild = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, uniforms: { bild: { value: null }, anteil: { value: 1 } },
  vertexShader: 'varying vec2 vOrt; void main() { vOrt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'varying vec2 vOrt; uniform sampler2D bild; uniform float anteil; void main() { gl_FragColor = vec4(texture2D(bild, vOrt).rgb, anteil); }',
}));
vollbild.frustumCulled = false;
const vollbildszene = new THREE.Scene().add(vollbild);
// Über dem Standbild laufen die Figuren weiter: Das Vollbild bringt Farbe und Tiefe zurück, dann wird nur die Ebene BEWEGT gezeichnet
const standbild = new THREE.Mesh(vollbild.geometry, new THREE.ShaderMaterial({
  depthFunc: THREE.AlwaysDepth, uniforms: { bild: { value: null }, tiefe: { value: null } },
  vertexShader: vollbild.material.vertexShader,
  fragmentShader: 'varying vec2 vOrt; uniform sampler2D bild; uniform highp sampler2D tiefe; void main() { gl_FragColor = vec4(texture2D(bild, vOrt).rgb, 1.0); gl_FragDepth = texture2D(tiefe, vOrt).r; }',
}));
standbild.frustumCulled = false;
const standbildszene = new THREE.Scene().add(standbild);
function zeigeStandbild() {
  if (!belebt) return male(mittel.texture, 1, null);
  Object.assign(standbild.material.uniforms, { bild: { value: mittel.texture }, tiefe: { value: tiefe.depthTexture } });
  JE_BILD.dunkel.value = schleier.visible ? schleier.material.uniforms.anteil.value : 0;
  renderer.autoClear = false;
  renderer.render(standbildszene, kamera);
  kamera.layers.set(BEWEGT);
  renderer.render(szene, kamera);
  kamera.layers.enable(0);
  renderer.autoClear = true;
  JE_BILD.dunkel.value = 0;
}
let stufe = 0, kopie, mittel, tiefe;
function male(bild, anteil, ziel) {
  Object.assign(vollbild.material.uniforms, { bild: { value: bild }, anteil: { value: anteil } });
  renderer.autoClear = false;
  renderer.setRenderTarget(ziel);
  renderer.render(vollbildszene, kamera);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;
}
function verfeinere() {
  const { width: b, height: h } = leinwand;
  if (kopie?.image.width !== b || kopie.image.height !== h) {
    kopie?.dispose(); mittel?.dispose(); tiefe?.dispose();
    kopie = new THREE.FramebufferTexture(b, h);
    mittel = new THREE.WebGLRenderTarget(b, h, { type: THREE.HalfFloatType, depthBuffer: false });
    tiefe = new THREE.WebGLRenderTarget(b, h, { depthTexture: new THREE.DepthTexture(b, h), colorSpace: renderer.outputColorSpace });
    tiefe.isXRRenderTarget = true; // three.js nimmt dann dieselben Shader wie für den Bildschirm, statt alle neu zu übersetzen
  }
  if (belebt) {
    kamera.layers.disable(BEWEGT);
    if (!stufe) { renderer.setRenderTarget(tiefe); renderer.render(szene, kamera); renderer.setRenderTarget(null); }
  }
  const { x, z } = sonne.position, w = stufe * 2.4, r = SONNENWEG * 0.012 * Math.sqrt(stufe / STUFEN), versetzt = (k) => ((stufe * k + 0.5) % 1) - 0.5; // Stufe 0 ist das Bild aus der Bewegung
  sonne.position.x += Math.cos(w) * r;
  sonne.position.z += Math.sin(w) * r;
  kamera.setViewOffset(b, h, versetzt(0.7549), versetzt(0.5698), b, h);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(szene, kamera);
  sonne.position.x = x;
  sonne.position.z = z;
  kamera.clearViewOffset();
  renderer.copyFramebufferToTexture(kopie);
  male(kopie, 1 / ++stufe, mittel);
  kamera.layers.enable(BEWEGT);
  zeigeStandbild();
}

await abschnitt('Das erste Bild wird gezeichnet');
const [ECKE0, , ECKE1] = rechteck(...umland.meta.blick), GRENZE = new THREE.Box3(new THREE.Vector3(...hoch(ECKE0, 0)), new THREE.Vector3(...hoch(ECKE1, 0)));
for (const p of [...namen.map((n) => n.punkt), ...gegenwart.hauptbauten.map((h) => new THREE.Vector3(...hoch(welt(h.ansicht[0]), 0)))]) GRENZE.expandByPoint(p); // jeder Ortsname und jeder Fixpunkt lässt sich anfahren
const v = new THREE.Vector3(), HOEHE_MIN = 13;
let gezeichnet = 0;
renderer.setAnimationLoop((jetzt) => {
  const dauer = jetzt - zuletzt;
  zuletzt = jetzt;
  if (belebt) uhr += Math.min(dauer, 100) / 1000; // steht, solange der Tab verdeckt oder die Szenerie aus ist
  if (flug) {
    const s = flug.dauer ? Math.min(1, Math.max(0, (jetzt - flug.t0) / flug.dauer)) : 1, w = s * s * (3 - 2 * s);
    steuerung.target.lerpVectors(flug.b0, flug.blick, w);
    const { s0, s1 } = flug, lerp = THREE.MathUtils.lerp;
    kamera.position.setFromSphericalCoords(lerp(s0.radius, s1.radius, w), lerp(s0.phi, s1.phi, w), lerp(s0.theta, s1.theta, w)).add(steuerung.target);
    if (s === 1) flug = null;
    schmutzig = true;
  }
  if (aufbau) {
    const s = ruhig.matches ? 1 : THREE.MathUtils.clamp((jetzt - aufbau) / 1500, 0.001, 1), w = 1 - (1 - s) ** 3;
    for (const n of [...hologramme, lichter]) n.scale.y = w;
    schleier.material.uniforms.anteil.value = 0.45 * w;
    if (s === 1) aufbau = 0;
    schmutzig = true;
  } else bewegeMasten(jetzt);
  steuerung.target.clamp(GRENZE.min, GRENZE.max);
  steuerung.target.y = gelaende([steuerung.target.x, steuerung.target.z]);
  const vorher = kamera.position.distanceTo(steuerung.target);
  steuerung.maxPolarAngle = Math.min(1.45, Math.acos(Math.min(1, HOEHE_MIN / vorher))); // nicht zwischen die Häuser tauchen
  const bewegt = steuerung.update(), boden = gelaende([kamera.position.x, kamera.position.z]) + HOEHE_MIN;
  if (kamera.position.y < boden) { // nicht in die Hänge tauchen
    kamera.position.y = boden;
    kamera.lookAt(steuerung.target);
  }
  if (!bewegt && !schmutzig) { // nur zeichnen, wenn sich etwas ändert, danach das Standbild verfeinern
    if (stufe === STUFEN && (!belebt || jetzt - gezeichnet < 30)) return; // im Stand genügen 30 Bilder je Sekunde
    gezeichnet = jetzt;
    if (belebt) bewege(uhr);
    if (stufe === STUFEN) return zeigeStandbild();
    aufloesung(1);
    return verfeinere();
  }
  if (bewegt) {
    if (dauer < 250) takt += (Math.min(dauer, 50) - takt) * 0.1; // gedeckelt, damit ein einzelner Hänger nicht zählt
    if (takt > 24 && schaerfeBewegt > 0.5) { schaerfeBewegt -= 0.25; takt = 16; }
    aufloesung(schaerfeBewegt);
  }
  schmutzig = false;
  if (stufe) renderer.shadowMap.needsUpdate = true; // die Schatten der letzten Stufe sind versetzt
  stufe = 0;
  const abstand = kamera.position.distanceTo(steuerung.target);
  kamera.near = Math.max(0.5, abstand * 0.03); // wandert mit, sonst flimmern Wege auf den Wiesen
  kamera.updateProjectionMatrix();
  Object.assign(szene.fog, { near: abstand * 0.9 + 700, far: abstand * 0.9 + 12500 });
  for (const { nah, grob, kugel } of haine) {
    grob.visible = kamera.position.distanceTo(kugel.center) - kugel.radius > GROB;
    for (const n of nah) n.visible = !grob.visible;
  }
  schattenNach(steuerung.target, abstand);
  if (belebt) bewege(uhr);
  renderer.render(szene, kamera);
  const { clientWidth: b, clientHeight: h } = leinwand;
  rose.style.transform = `rotate(${steuerung.getAzimuthalAngle() - NORD}rad)`;
  const belegt = [], heute = $('mit-heute').checked;
  for (const m of schilder) { // was ein anderes Schild überdecken würde, entfällt, bis man näher kommt
    v.copy(m.punkt).project(kamera);
    const x = ((v.x + 1) / 2) * b, y = ((1 - v.y) / 2) * h, k = [x - m.breit / 2, y - m.hoch, x + m.breit / 2, y];
    const weg = v.z > 1 || k[1] < leistenhoehe || (m.h?.jahr && !heute) || (m.h !== gewaehlt && belegt.some((n) => k[0] < n[2] - 3 && k[2] > n[0] + 3 && k[1] < n[3] - 3 && k[3] > n[1] + 3));
    m.b.hidden = weg;
    m.kasten = weg ? null : k;
    if (weg) continue;
    belegt.push(k);
    m.b.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    if (m.h && !m.h.jahr) continue;
    v.copy(m.punkt).setY(gelaende([m.punkt.x, m.punkt.z])).project(kamera); // Faden bis zum Boden
    m.b.style.setProperty('--faden', `${Math.max(0, ((1 - v.y) / 2) * h - y)}px`);
  }
});
for (const e of document.querySelectorAll('[inert]')) e.inert = false;
$('laden').classList.add('fertig'); // blendet mit dem ersten Bild aus
