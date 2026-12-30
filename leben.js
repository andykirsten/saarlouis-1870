// Belebte Szenerie um 1870: Wege, Fahrpläne und Figuren. Alles ist vermutet.
// Jede Position folgt allein aus der Zeit, es gibt keinen Zustand. So kann tools/check.mjs jeden Zeitpunkt prüfen
import { weite, zwischen, schwerpunkt, richtung, nachInnen, versatz, fusspunkt, drin, wuerfel } from './geometrie.js';

// ---------- Wege ----------

// Linie mit Längenangabe. `hoehe` liefert die Höhe des Wegs, Punkte sind danach [x, z, y]
export function strecke(linie, hoehe) {
  const p = [linie[0]], s = [0];
  for (let i = 1; i < linie.length; i++) {
    const a = linie[i - 1], b = linie[i], n = Math.ceil(weite(a, b) / 6);
    for (let k = 1; k <= n; k++) { p.push(zwischen(a, b, k / n)); s.push(s.at(-1) + weite(a, b) / n); }
  }
  return { p: p.map((q) => [...q, hoehe(q)]), s, l: s.at(-1) };
}
// Punkt bei s Metern: [x, z, y]
export function ort({ p, s }, m) {
  let a = 0, b = s.length - 1;
  while (b - a > 1) { const c = (a + b) >> 1; if (s[c] <= m) a = c; else b = c; }
  const t = Math.max(0, Math.min(1, (m - s[a]) / (s[b] - s[a] || 1)));
  return p[a].map((w, i) => w + (p[b][i] - w) * t);
}
// Länge, bei der die Strecke dem Punkt q am nächsten kommt
export function naechste({ p, s }, q) {
  let nah = Infinity, m = 0;
  for (let i = 1; i < p.length; i++) {
    const t = fusspunkt(q, p[i - 1], p[i]), d = weite(q, zwischen(p[i - 1], p[i], t));
    if (d < nah) { nah = d; m = s[i - 1] + (s[i] - s[i - 1]) * t; }
  }
  return m;
}
// Hin und zurück, immer rechts der Mitte. Am Ende wendet ein Bogen mit Radius r
export function rundweg(linie, d, r = d) {
  const roh = strecke(linie, () => 0), e = Math.min(2 * r, roh.l / 3), innen = roh.p.filter((_, i) => roh.s[i] > e && roh.s[i] < roh.l - e).map(([x, z]) => [x, z]);
  const gekuerzt = [ort(roh, e).slice(0, 2), ...innen, ort(roh, roh.l - e).slice(0, 2)].filter((q, i, l) => !i || weite(q, l[i - 1]) > 0.5);
  const seite = (l) => {
    const u = richtung(l.at(-2), l.at(-1)), v = [-u[1], u[0]], vor = Math.sqrt(r * r - d * d), w0 = Math.atan2(d, -vor), n = 12;
    const bogen = Array.from({ length: n - 1 }, (_, k) => { const w = w0 - ((k + 1) / n) * 2 * w0; return [l.at(-1)[0] + u[0] * (vor + r * Math.cos(w)) + v[0] * r * Math.sin(w), l.at(-1)[1] + u[1] * (vor + r * Math.cos(w)) + v[1] * r * Math.sin(w)]; });
    return [...versatz(l, d), ...bogen];
  };
  const ring = [...seite(gekuerzt), ...seite([...gekuerzt].reverse())];
  return [...ring, ring[0]];
}
// Kürzester Weg im Straßennetz. Linienenden schließen an die nächste Linie an, wenn sie höchstens 8 m entfernt ist
export function strassennetz(linien) {
  const l = linien.map((p) => [...p]), kanten = new Map();
  const verbinde = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) kanten.set(x, [...(kanten.get(x) ?? []), y]); };
  linien.forEach((p, i) => {
    for (const e of [p[0], p.at(-1)]) {
      let nah = 8, wo;
      l.forEach((q, j) => { if (j !== i) for (let k = 1; k < q.length; k++) { const f = zwischen(q[k - 1], q[k], fusspunkt(e, q[k - 1], q[k])), d = weite(e, f); if (d < nah) { nah = d; wo = [q, k, f]; } } });
      if (!wo) continue;
      const [q, k, f] = wo, da = [q[k - 1], q[k]].find((c) => weite(c, f) < 0.5);
      if (!da) q.splice(k, 0, f);
      verbinde(e, da ?? f);
    }
  });
  for (const p of l) for (let i = 1; i < p.length; i++) verbinde(p[i - 1], p[i]);
  const knoten = [...kanten.keys()], bei = (q) => knoten.reduce((a, b) => (weite(q, b) < weite(q, a) ? b : a));
  return (von, nach) => {
    const start = bei(von), ziel = bei(nach), weg = new Map([[start, 0]]), vor = new Map(), offen = new Set([start]);
    while (offen.size) {
      const a = [...offen].reduce((x, y) => (weg.get(y) < weg.get(x) ? y : x));
      if (a === ziel) break;
      offen.delete(a);
      for (const b of kanten.get(a)) { const d = weg.get(a) + weite(a, b); if (d < (weg.get(b) ?? Infinity)) { weg.set(b, d); vor.set(b, a); offen.add(b); } }
    }
    if (!weg.has(ziel)) throw new Error(`Kein Straßenweg von ${von} nach ${nach}`);
    const p = [ziel];
    while (p[0] !== start) p.unshift(vor.get(p[0]));
    return p.filter((q, i) => !i || weite(q, p[i - 1]) > 0.5);
  };
}

// ---------- Fahrpläne: Weg in Abhängigkeit von der Zeit, mit Anfahren und Bremsen an jedem Halt ----------

// Ein Halt kann mit `v` ein eigenes Tempo für die Strecke bis zu ihm vorgeben
export function fahrplan(l, v, a = 1, halte = []) {
  const teile = [];
  let t = 0, s = 0, steht = false;
  for (const h of [...halte, { s: l, dauer: 0 }]) {
    const d = h.s - s, bremst = h.dauer > 0, k = steht + bremst, vmax = h.v ?? v, tempo = k ? Math.min(vmax, Math.sqrt((2 * a * d) / k)) : vmax, r = tempo / a, dauer = d / tempo + (r * k) / 2;
    if (d > 0) { teile.push([t, s, d, tempo, steht ? r : 0, bremst ? r : 0, dauer]); t += dauer; }
    if (h.dauer) teile.push([t, h.s, 0]);
    t += h.dauer;
    s = h.s; steht = bremst;
  }
  return { dauer: t, s(zeit) {
    const m = ((zeit % t) + t) % t, [t0, s0, d, tempo, an, ab, dauer] = teile.findLast((e) => e[0] <= m), w = m - t0;
    if (!d) return s0;
    if (w < an) return s0 + (tempo * w * w) / (2 * an);
    if (w > dauer - ab) return s0 + d - (tempo * (dauer - w) ** 2) / (2 * ab);
    return s0 + tempo * (w - an / 2);
  } };
}
// Ort und Richtung einer Figur: [x, z, y, Richtung x, z, gefahrene Meter] oder null, wenn sie nicht auf der Strecke ist
export function stelle(f, zeit) {
  if (f.fest) return f.fest;
  const m = f.plan.s(zeit + f.start), s = m - f.ab, { l } = f.weg, um = (w) => (f.offen ? w : ((w % l) + l) % l);
  if (f.offen && (s > l || s - f.achse < 0)) return null;
  const a = ort(f.weg, um(s)), b = ort(f.weg, um(s - f.achse)), d = weite(b, a) || 1, u = [(a[0] - b[0]) / d, (a[1] - b[1]) / d];
  return [(a[0] + b[0]) / 2 - u[1] * f.quer, (a[1] + b[1]) / 2 + u[0] * f.quer, (a[2] + b[2]) / 2, ...u, m];
}

// ---------- Figuren ----------

const GESPANN = { // Der Fuhrmann geht links. Teile je Gefährt: [Art, Abstand hinter der Spitze, seitlicher Versatz, Achsabstand]
  omnibus: [['pferd', 0, -0.6, 1.5], ['pferd', 0, 0.6, 1.5], ['omnibus', 4.2, 0, 2.4]],
  kutsche: [['pferd', 0, 0, 1.5], ['kutsche', 3.2, 0, 1.8]],
  fuhrwerk: [['pferd', 0, -0.55, 1.5], ['pferd', 0, 0.55, 1.5], ['karren', 3.6, 0, 2.2], ['mann', 1.2, -1.5, 0.3]],
  ochsen: [['ochse', 0, -0.55, 1.4], ['ochse', 0, 0.55, 1.4], ['karren', 3.4, 0, 2.2], ['mann', 0.4, -1.4, 0.3]],
  pflug: [['ochse', 0, -0.55, 1.4], ['ochse', 0, 0.55, 1.4], ['pflug', 2.6, 0, 1], ['mann', 5, 0, 0.3]],
};
const TEMPO = { omnibus: 3, kutsche: 3, fuhrwerk: 1, ochsen: 0.8, pflug: 0.6 };
export const ZUGTAKT = 330, PERSONENZUG = 68; // Sekunden zwischen zwei Zügen je Richtung, Länge in Metern

// objekte: id -> Objekt mit `p` in Metern. welt: Plan -> Meter. hoehe(q): Höhe des begehbaren Bodens
export function belebe(daten, objekte, { welt, hoehe, haustiefe }) {
  const zufall = wuerfel(1871), figuren = [], alle = Object.values(objekte), neu = (art, mehr) => figuren.push({ art, start: 0, ab: 0, quer: 0, achse: 0.3, ton: zufall(), groesse: 1, ...mehr });
  const wer = () => { const z = zufall(); return z < 0.46 ? 'mann' : z < 0.9 ? 'frau' : 'kind'; };
  const gehen = (weg, anzahl, tempo = 0.85) => { // Spaziergänger, jeder dritte in Begleitung
    for (let i = 0; i < anzahl; i++) {
      const plan = fahrplan(weg.l, tempo + zufall() * 0.45), start = zufall() * plan.dauer, zuZweit = zufall() < 0.35;
      neu(wer(), { weg, plan, start, quer: zuZweit ? -0.35 : 0 });
      if (zuZweit) neu(wer(), { weg, plan, start: start + 0.15, quer: 0.35 });
    }
  };
  // Häuserzeilen als Vierecke je Teilstück. Ein Rundgang, der durch ein Haus liefe, entfällt
  const haeuser = alle.filter((o) => o.art === 'dorf').flatMap((o) => [...o.zeilen.flatMap((z) => { const l = z.map(welt), h = versatz(l, haustiefe); return l.slice(1).map((b, i) => [l[i], b, h[i + 1], h[i]]); }), ...o.neben.map((p) => p.map(welt))])
    .concat(alle.filter((o) => ['bau', 'dorfkirche'].includes(o.art)).map((o) => o.p));
  const raster = {}, FELD = 40; // Häuser je Feld, sonst kostet die Prüfung aller Wege beim Laden eine halbe Sekunde
  for (const p of haeuser) {
    const [x0, x1, z0, z1] = [0, 1].flatMap((j) => { const w = p.map((q) => q[j]); return [Math.floor(Math.min(...w) / FELD), Math.floor(Math.max(...w) / FELD)]; });
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) (raster[`${x},${z}`] ??= []).push(p);
  }
  const frei = (weg) => ![-0.5, 0.5].flatMap((d) => versatz(weg.p, d)).flatMap((q, i, l) => (i ? [q, zwischen(q, l[i - 1], 0.33), zwischen(q, l[i - 1], 0.67)] : [q])).some((q) => raster[q.map((w) => Math.floor(w / FELD))]?.some((p) => drin(q, p)));
  const steht = (art, q, [x, z]) => { const l = Math.hypot(x, z); neu(art, { fest: [...q, hoehe(q), x / l, z / l, 0] }); };

  // Stadt: rund um die Häuserblöcke und auf der Promenade zwischen den Baumreihen des Marktes
  for (const o of alle.filter((o) => o.art === 'block')) {
    const ring = versatz(o.p, -1.6, true), weg = strecke(zufall() < 0.5 ? [...ring, ring[0]] : [ring[0], ...[...ring].reverse()], hoehe);
    gehen(weg, Math.round(weg.l / 26));
  }
  const allee = versatz(objekte.markt.p, 10.5, true);
  gehen(strecke([...allee, allee[0]], hoehe), 26);
  gehen(strecke([...allee].reverse().concat([allee.at(-1)]), hoehe), 14);
  // Dörfer: vor den Häuserzeilen, die Häuser stehen auf der Seite von nachInnen()
  for (const o of alle.filter((o) => o.art === 'dorf')) for (const z of o.zeilen) {
    const front = strecke(versatz(z.map(welt), -1.9), () => 0);
    if (front.l < 25) continue;
    const weg = strecke(rundweg(front.p.map(([x, y]) => [x, y]), 0.5), hoehe);
    if (frei(weg)) gehen(weg, Math.max(1, Math.round(front.l / 75)));
  }

  // Garnison: Posten, eine marschierende und eine angetretene Abteilung auf dem Exerzierplatz
  for (const [x, y, ...blick] of daten.posten) steht('soldat', welt([x, y]), blick);
  const karree = daten.abteilung.map(welt), runde = strecke([...karree, karree[0]], hoehe), marsch = fahrplan(runde.l, 1.25);
  for (let i = 0; i < 24; i++) neu('soldat', { weg: runde, plan: marsch, ab: Math.floor(i / 3) * 1.3, quer: ((i % 3) - 1) * 0.75, gleichschritt: true });
  const { ort: mitte, blick, reihen, spalten } = daten.antreten, m = welt(mitte);
  for (let r = 0; r < reihen; r++) for (let i = 0; i < spalten; i++) steht('soldat', [m[0] + (i - spalten / 2) * 0.8, m[1] + r * 1.4], blick);
  steht('soldat', [m[0], m[1] - 5], [-blick[0], -blick[1]]);

  // Markt auf dem Schweinemarkt am Französischen Tor
  for (const [x, y, ...b] of daten.stand) {
    const q = welt([x, y]);
    steht('stand', q, b);
    steht('frau', [q[0], q[1] - b[1] * 1.3], b);
    if (zufall() < 0.7) steht(wer(), [q[0] + zufall() - 0.5, q[1] + b[1] * 1.8], [-b[0], -b[1]]);
  }
  const kunden = daten.kunden.map(welt);
  gehen(strecke([...kunden, kunden[0]], hoehe), 14, 0.5);

  // Fuhrwerke
  const linien = alle.flatMap((o) => (o.art === 'strasse' ? o.linien.map((l) => l.map(welt)) : ['weg', 'bruecke'].includes(o.art) ? [o.p] : []));
  const netz = strassennetz([...linien, ...daten.strassen.map((l) => l.map(welt))]);
  const spanne = (art, weg, plan, start) => { for (const [teil, ab, quer, achse] of GESPANN[art]) neu(teil, { weg, plan, start, ab, quer, achse, ton: zufall() }); };
  for (const r of daten.routen) {
    const linie = netz(welt(r.von), welt(r.nach)), weg = strecke(rundweg(linie, r.spur, Math.max(3.4, r.spur)), hoehe), tempo = TEMPO[r.art];
    const plan = fahrplan(weg.l, tempo, 0.6, r.halt ? [{ s: 14, dauer: r.halt }, { s: weg.l / 2 + 14, dauer: r.halt }] : []);
    for (let i = 0; i < r.anzahl; i++) spanne(r.art, weg, plan, ((i + 0.15 + (r.halt ? 0 : zufall() * 0.6)) / r.anzahl) * plan.dauer);
  }

  // Umland: Pflüger und eine Schafherde mit Schäfer auf dem Steinrausch
  for (const f of daten.felder) {
    const weg = strecke(rundweg(f.map(welt), 1.2, 3.4), hoehe), plan = fahrplan(weg.l, TEMPO.pflug);
    spanne('pflug', weg, plan, zufall() * plan.dauer);
  }
  const weide = daten.herde.weg.map(welt), trift = strecke([...weide, weide[0]], hoehe), zieht = fahrplan(trift.l, 0.3);
  neu('mann', { weg: trift, plan: zieht });
  for (let i = 0; i < daten.herde.schafe; i++) neu('schaf', { weg: trift, plan: zieht, ab: 4 + zufall() * 16, quer: (zufall() - 0.5) * 12, achse: 0.8, groesse: 0.85 + zufall() * 0.3 });

  // Bahn: je Richtung abwechselnd ein Personenzug mit Halt am Bahnhof und ein Kohlezug, der durchfährt
  const bahnhof = schwerpunkt(objekte['bahnhof-mitte'].p), zuege = [];
  for (const hin of [true, false]) {
    const gleis = strecke(versatz(hin ? objekte.bahn.p : [...objekte.bahn.p].reverse(), 1.9), (q) => hoehe(q, 'gleis')), halt = naechste(gleis, bahnhof) + PERSONENZUG / 2;
    const plaene = { personen: fahrplan(gleis.l + 300, 12.5, 0.35, [{ s: halt, dauer: 50 }]), kohle: fahrplan(gleis.l + 300, 12.5, 0.35) };
    const anzahl = 2 * Math.ceil(plaene.personen.dauer / ZUGTAKT / 2), umlauf = anzahl * ZUGTAKT;
    // Der erste Personenzug steht 20 (Gegenrichtung 185) Sekunden nach dem Laden am Bahnsteig
    let an = 0; while (plaene.personen.s(an) < halt - 0.01) an += 1;
    for (let i = 0; i < anzahl; i++) {
      const art = i % 2 ? 'kohle' : 'personen', p = plaene[art], start = an - (hin ? 20 : 185) + i * ZUGTAKT;
      const plan = { dauer: umlauf, s: (t) => { const w = ((t % umlauf) + umlauf) % umlauf; return w < p.dauer - 0.01 ? p.s(w) : gleis.l + 1e4; } }, zug = { weg: gleis, plan, start, offen: true };
      neu('lok', { ...zug, ab: 0.6, achse: 6 });
      neu('tender', { ...zug, ab: 8.6, achse: 4 });
      if (art === 'kohle') for (let k = 0; k < 16; k++) neu('kohlewagen', { ...zug, ab: 15 + k * 6.6, achse: 4.4 });
      else for (let k = 0; k < 6; k++) neu(k ? 'wagen' : 'gepaeckwagen', { ...zug, ab: 15.4 + k * 8.9, achse: 6 });
      zuege.push({ ...zug, art, halt: art === 'personen' ? halt : null });
    }
  }
  const gleis = zuege[0].weg, s = naechste(gleis, bahnhof), g = ort(gleis, s), zum = Math.sign(richtung(ort(gleis, s - 5), g)[0] * (bahnhof[1] - g[1]) - richtung(ort(gleis, s - 5), g)[1] * (bahnhof[0] - g[0]));
  for (let i = 0; i < 16; i++) { // Reisende zwischen Empfangsgebäude und Gleis
    const a = ort(gleis, s - 26 + i * 3.4), v = nachInnen(ort(gleis, s - 27 + i * 3.4), a), d = zum * (7 + zufall() * 3);
    steht(wer(), [a[0] + v[0] * d, a[1] + v[1] * d], [-v[0] * zum, -v[1] * zum]);
  }
  // Fähren pendeln, ohne zu wenden
  const faehren = alle.filter((o) => o.art === 'faehre').map((o) => {
    const l = weite(...o.p), weg = l - 17, plan = fahrplan(2 * weg, 0.7, 0.2, [{ s: weg, dauer: 30 }, { s: 2 * weg - 0.01, dauer: 30 }]);
    return { id: o.id, u: richtung(...o.p), l, m: (t) => { const w = plan.s(t); return 8.5 + (w < weg ? w : 2 * weg - w); } };
  });
  return { figuren, zuege, faehren };
}

// ---------- Gegenwart: was sich in den Hologrammen bewegt. Fahrzeuge wie Figuren, siehe stelle() ----------

export function belebeHeute(objekte, { welt, hoehe }) {
  const zufall = wuerfel(2026), fahrten = [], o = (id) => objekte.find((q) => q.id === id), neu = (art, mehr) => fahrten.push({ art, start: 0, ab: 0, quer: 0, achse: 1, offen: true, ...mehr });
  // Höhe je Punkt der Linie, dazwischen gerade
  const steigend = (linie) => {
    const p = linie.map(welt);
    return strecke(p, (q) => {
      let nah = Infinity, y = 0;
      for (let i = 1; i < p.length; i++) { const t = fusspunkt(q, p[i - 1], p[i]), d = weite(q, zwischen(p[i - 1], p[i], t)); if (d < nah) { nah = d; y = linie[i - 1][2] + (linie[i][2] - linie[i - 1][2]) * t; } }
      return y + hoehe(q);
    });
  };
  const autos = (weg, tempo, abstand, quer) => {
    for (let i = 0, n = Math.round(weg.l / abstand); i < n; i++) {
      const plan = fahrplan(weg.l, tempo * (0.85 + zufall() * 0.3));
      neu('auto', { weg, plan, start: ((i + zufall() * 0.8) / n) * plan.dauer, quer });
    }
  };
  for (const l of o('heute-autobahn').linien) autos(strecke(l.map(welt), (q) => hoehe(q) + 4), 31, 190, 0);
  for (const [id, abstand, quer] of [['heute-strasse', 75, 2.7], ['heute-b405', 150, 2.1], ['heute-lisdorf-strasse', 150, 2.1], ['heute-dreieck', 150, 3]])
    for (const l of o(id).linien) autos(steigend(l.map(([x, y, h]) => [x, y, h + 1])), 12, abstand, quer);

  // Regionalbahn auf den heutigen Gleisen, hält am Hauptbahnhof
  const bahn = o('heute-gleis').linie.map(welt);
  const hbf = schwerpunkt(o('heute-bahnhof').polygon.map(welt)), zuege = [];
  for (const hin of [true, false]) {
    const weg = strecke(versatz(hin ? bahn : [...bahn].reverse(), 1.9), (q) => hoehe(q) + 1), halt = naechste(weg, hbf) + 23, plan = fahrplan(weg.l + 60, 30, 0.8, [{ s: halt, dauer: 45 }]);
    let an = 0; while (plan.s(an) < halt - 0.01) an += 1;
    for (const k of [0, 1]) {
      const zug = { weg, plan, start: an - (hin ? 12 : 70) + (k * plan.dauer) / 2, halt };
      for (const wagen of [0, 1]) neu('triebwagen', { ...zug, ab: 1 + wagen * 23, achse: 20 });
      zuege.push(zug);
    }
  }
  // Straßenbahn: pendelt, ohne zu wenden, und wartet an beiden Enden
  const gleis = strecke(o('heute-tram').linie.map(welt), (q) => hoehe(q) + 0.5), l = gleis.l - 10, takt = fahrplan(2 * l, 6, 0.6, [{ s: l / 2, dauer: 20 }, { s: 1.5 * l, dauer: 20 }]);
  const pendel = { dauer: takt.dauer, s: (t) => { const w = (takt.s(t) + l / 2) % (2 * l); return 9 + (w < l ? w : 2 * l - w); } };
  for (const k of [0.1, 0.6]) neu('strassenbahn', { weg: gleis, plan: pendel, start: k * takt.dauer, achse: 8 });
  // Güterschiffe auf dem neuen Saarlauf, rechts der Mitte
  const saar = o('heute-saar').linie.map(welt);
  for (const linie of [saar, [...saar].reverse()]) {
    const weg = strecke(linie, (q) => hoehe(q) + 1.2), plan = fahrplan(weg.l + 110, 3), mitte = naechste(weg, schwerpunkt(o('heute-bruecke').linien[0].map(welt)));
    for (const k of [0, 1, 2]) neu('schiff', { weg, plan, start: (mitte - (linie === saar ? 250 : 900)) / 3 + (k * plan.dauer) / 3, achse: 90, quer: 11 });
  }
  // Sportflugzeuge aus Düren: Start nach Westen gegen den Wind, eine Runde über die Karte, Landung, auf dem Rollweg zurück.
  // Alle fliegen gleich lang, deshalb wiederholt sich die Folge auf der Bahn und niemand kommt sich in die Quere
  const flug = o('heute-flugplatz'), [ende, anfang] = [o('heute-landebahn').linien[0][0], o('heute-landebahn').linien[0].at(-1)].map(welt), n = flug.routen.length * 2;
  const rollweg = o('heute-rollweg').linien[0].map(welt), zurueck = weite(rollweg[0], ende) < weite(rollweg.at(-1), ende) ? rollweg : [...rollweg].reverse();
  const rund = (p) => { for (let k = 0; k < 5; k++) p = [p[0], ...p.slice(1).flatMap((b, i) => [zwischen(p[i], b, 0.25), zwischen(p[i], b, 0.75)]), p.at(-1)]; return p; }; // Ecken abschneiden
  const { dauer: luft, takt: umlauf, abheben, steigen, sinken } = flug.plan, halt = zwischen(anfang, ende, 0.93), a = 2.5;
  flug.routen.forEach(({ hoehe: reise, punkte }, i) => {
    const runde = rund([ende, ...punkte.map(welt), anfang]), weg = strecke([zurueck.at(-1), ...runde, ende, ...zurueck], () => 0);
    const l = strecke([zurueck.at(-1), ...runde, halt], () => 0).l, auf = l - weite(anfang, halt) + 60, g = hoehe(anfang); // auf = Aufsetzpunkt
    weg.p.forEach((q, k) => { q[2] = Math.max(hoehe(q), g + Math.min(reise - g, steigen * (weg.s[k] - abheben), sinken * (auf - weg.s[k]))) + 1; });
    const tempo = (a * (luft - Math.sqrt(luft * luft - (4 * l) / a))) / 2, halte = [{ s: 0, dauer: 1 }, { s: l, dauer: 3, v: tempo }, { s: weg.l, dauer: 0.1, v: 11 }];
    halte[0].dauer += umlauf - fahrplan(weg.l, tempo, a, halte).dauer; // Rest der Zeit am Start warten
    const plan = fahrplan(weg.l, tempo, a, halte);
    for (const k of [0, 1]) neu('flugzeug', { weg, plan, start: ((i + k * flug.routen.length) / n) * umlauf, achse: 3, offen: false });
  });
  return { fahrten, zuege };
}

// Einsturz eines Sendemasts: Gelenkpunkte [x, y, z] vom Fuß zur Spitze und je Glied Fallrichtung und Neigung.
// s läuft von 0 (steht) bis 1 (liegt). Der untere Teil kippt nach `grad`, der obere knickt fast in die Gegenrichtung ab
export const GLIEDER = 7;
export function sturz({ fuss, hoehe, grad }, s, boden) {
  let [x, z] = fuss, h = 0;
  const l = hoehe / GLIEDER, punkte = [[x, boden(fuss), z]], glieder = [];
  for (let k = 0; k < GLIEDER; k++) {
    const beginn = 0.06 * Math.abs(k - 2.5), q = Math.max(0, (s - beginn) / (1 - beginn)), neigung = (q ** 1.8 * Math.PI) / 2;
    const w = ((grad + (k < 3 ? 0 : 155)) * Math.PI) / 180, u = [Math.cos(w), Math.sin(w)];
    x += u[0] * l * Math.sin(neigung);
    z += u[1] * l * Math.sin(neigung);
    h += l * Math.cos(neigung);
    punkte.push([x, boden([x, z]) + h, z]);
    glieder.push({ u, neigung });
  }
  return { punkte, glieder };
}
