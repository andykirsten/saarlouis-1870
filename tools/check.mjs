// Selbsttest der Modelldaten: node tools/check.mjs
import { readFileSync } from 'node:fs';
import { belebe, belebeHeute, ort, stelle, sturz } from '../leben.js';
import { schwerpunkt } from '../geometrie.js';

const lies = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const stadt = lies('stadt'), umland = lies('umland'), gegenwart = lies('gegenwart'), relief = lies('hoehen');
const { meta } = stadt, M = meta.m_pro_px;
const fehler = [];
const pruefe = (ok, text) => { if (!ok) fehler.push(text); };
const BELEGE = ['belegt', 'plan', 'karte', 'atlas', 'analogie', 'vermutet'];

const flaeche = (p) => p.reduce((s, [x, y], i) => {
  const [u, v] = p[(i + 1) % p.length];
  return s + x * v - u * y;
}, 0) / 2;
const seite = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const kreuzen = (a, b, c, e) => seite(a, b, c) * seite(a, b, e) < 0 && seite(c, e, a) * seite(c, e, b) < 0;
const weite = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const abstand = ([x, y], [a, b], [c, e]) => {
  const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2)));
  return Math.hypot(x - a - t * (c - a), y - b - t * (e - b));
};
const drin = ([x, y], p) => p.reduce((innen, [ax, ay], i) => {
  const [bx, by] = p[(i + 1) % p.length];
  return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !innen : innen;
}, false);

// Umrisse, Ausgangsdaten und Listeneinträge aller drei Dateien. Hologramme dürfen bis an den Rand des Geländes reichen
const rand = ((relief.n - 1) / 2) * relief.schritt / M, mx = (meta.tisch[0] + meta.tisch[2]) / 2, my = (meta.tisch[1] + meta.tisch[3]) / 2;
const ids = new Set();
for (const [datei, [x0, y0, x1, y1]] of [[stadt, meta.tisch], [umland, umland.meta.blick], [gegenwart, [mx - rand, my - rand, mx + rand, my + rand]]])
  for (const o of datei.objekte) {
    pruefe(!ids.has(o.id), `${o.id}: doppelte id`);
    ids.add(o.id);
    pruefe(BELEGE.includes(o.beleg), `${o.id}: Beleggrad fehlt`);
    const p = o.polygon ?? o.linie ?? (datei === gegenwart ? [...(o.linien ?? []), ...(o.hallen ?? []), ...(o.felder ?? []), ...(o.wege ?? []), o.ort ? [o.ort] : [], o.haeuser ?? [], o.raeder ?? [], o.ecke ? [o.ecke] : []].flat() : []);
    pruefe(p.length || o.linien?.length || o.zeilen?.length || o.bauten?.length, `${o.id}: ohne Geometrie`);
    // Boden, Saar, Bahn, Straßen und Bäche laufen absichtlich über den Kartenrand hinaus
    if (!['boden', 'saar', 'bahn'].includes(o.art)) pruefe(p.every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1), `${o.id}: Punkt außerhalb des Rahmens`);
    if (!o.polygon) continue;
    pruefe(flaeche(p) > 0, `${o.id}: läuft nicht im Uhrzeigersinn`);
    for (let i = 0; i < p.length; i++)
      for (let j = i + 2; j < p.length; j++)
        if (kreuzen(p[i], p[i + 1], p[j], p[(j + 1) % p.length])) fehler.push(`${o.id}: Kanten ${i} und ${j} kreuzen sich`);
  }
const quellen = { ...stadt.quellen, ...umland.quellen, ...gegenwart.quellen }, hauptbauten = [...stadt.hauptbauten, ...umland.hauptbauten, ...gegenwart.hauptbauten];
for (const h of hauptbauten) {
  pruefe(BELEGE.includes(h.beleg), `${h.id}: Beleggrad fehlt`);
  pruefe(h.quellen.length && h.quellen.every((q) => quellen[q]), `${h.id}: Quelle fehlt`);
  pruefe(h.objekte.length && h.objekte.every((o) => ids.has(o)), `${h.id}: unbekanntes Objekt`);
}

// Ähnlichkeitstransformation Plan -> Meter, als komplexe Zahlen: w = a * conj(z) + b
const pp = meta.passpunkte;
const mittel = (f) => pp.reduce((s, q) => s + f(q), 0) / pp.length;
const zx = mittel((q) => q.plan[0]), zy = mittel((q) => -q.plan[1]);
const wx = mittel((q) => q.m[0]), wy = mittel((q) => q.m[1]);
let re = 0, im = 0, n = 0;
for (const { plan: [x, y], m: [e, no] } of pp) {
  const a = x - zx, b = -y - zy, c = e - wx, f = no - wy;
  re += c * a + f * b; im += f * a - c * b; n += a * a + b * b;
}
re /= n; im /= n;
const massstab = Math.hypot(re, im);
const abw = pp.map(({ plan: [x, y], m: [e, no] }) => {
  const a = x - zx, b = -y - zy;
  return Math.hypot(re * a - im * b + wx - e, im * a + re * b + wy - no);
});
const rms = Math.hypot(...abw) / Math.sqrt(abw.length);
pruefe(rms < 10, `Passpunkte: mittlere Abweichung ${rms.toFixed(1)} m statt unter 10 m`);
pruefe(Math.abs(massstab / M - 1) < 0.01, `Maßstab ${massstab.toFixed(4)} passt nicht zu meta.m_pro_px`);

// Grabenbreite: Abstand Eskarpe-Kontreskarpe. Das Museum nennt 36 m für den Hauptgraben am Französischen Tor.
const punkte = Object.fromEntries(stadt.objekte.map((o) => [o.id, o.polygon ?? o.linie]));
const zurKontreskarpe = (q) => Math.min(...punkte['land-stadtseite'].map((p, i, l) => abstand(q, p, l[(i + 1) % l.length]))) * M;
const mitte = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const w = punkte.hauptwall;
const bastion = [[9, 10], [10, 11], [14, 15], [15, 16], [19, 20], [20, 21]].map(([a, b]) => zurKontreskarpe(mitte(w[a], w[b])));
const amTor = (punkte['ravelin-9'][3][0] - punkte['tenaille-8'][2][0]) * M;
const grabenMittel = bastion.reduce((a, b) => a + b) / bastion.length;
pruefe(Math.abs(grabenMittel - 36) < 7, `Hauptgraben vor den Bastionen ${grabenMittel.toFixed(1)} m statt rund 36 m`);

// Vorgraben: app.js schneidet ihn aus der Landfläche, dazu muss er mit ganzer Breite in genau einer liegen
const schneiden = (p, r) => p.some((a, i) => r.some((c, k) => kreuzen(a, p[(i + 1) % p.length], c, r[(k + 1) % r.length])));
const imLand = (p, { polygon, loecher = [] }) => drin(p[0], polygon) && !loecher.some((l) => drin(p[0], l)) && ![polygon, ...loecher].some((r) => schneiden(p, r));
for (const [datei, art] of [[stadt, 'land'], [umland, 'boden']]) {
  const graeben = datei.objekte.filter((o) => o.art === 'vorgraben');
  for (const o of graeben) {
    pruefe(datei.objekte.filter((l) => l.art === art && imLand(o.polygon, l)).length === 1, `${o.id}: liegt nicht ganz in einer Landfläche`);
    for (const g of graeben) if (g !== o) pruefe(!schneiden(o.polygon, g.polygon) && !drin(o.polygon[0], g.polygon), `${o.id}: überschneidet ${g.id}`);
  }
}
// Reduits stehen ganz auf einem Vorwerk, Blockhäuser und Magazine nie im Graben
for (const { objekte } of [stadt, umland]) {
  const werke = objekte.filter((o) => o.art === 'vorwerk'), graeben = objekte.filter((o) => o.art === 'vorgraben');
  for (const o of objekte.filter((o) => o.art === 'bau')) {
    const auf = werke.some((w) => o.polygon.every((q) => drin(q, w.polygon)) && !schneiden(o.polygon, w.polygon));
    pruefe(!!o.sockel === auf, `${o.id}: Sockel und Vorwerk passen nicht zusammen`);
    if (!auf) pruefe(!graeben.some((g) => schneiden(o.polygon, g.polygon) || drin(o.polygon[0], g.polygon)), `${o.id}: steht im Vorgraben`);
  }
}
// Rayonpfähle: Das Reichsrayongesetz von 1871 legt den I. Rayon auf 600 m fest, den II. auf weitere 375 m
{
  const krone = stadt.objekte.filter((o) => o.id.startsWith('glacis-aussen')).flatMap((o) => o.linie.slice(1).map((b, i) => [o.linie[i], b]));
  umland.objekte.find((o) => o.id === 'rayon').linien.forEach((l, i) => {
    const m = l.reduce((s, q) => s + Math.min(...krone.map(([a, b]) => abstand(q, a, b))) * M, 0) / l.length;
    pruefe(Math.abs(m - [600, 975][i]) < 40, `Rayon ${i + 1}: Pfähle im Mittel ${m.toFixed(0)} m vor der Glaciskrone`);
    console.log(`Rayon ${i + 1}: ${l.length} Pfähle, im Mittel ${m.toFixed(0)} m vor der Glaciskrone`);
  });
}

// Karte von 1882 gegen erhaltene Bauten, vor dem Entzerren gemessen
const karte = umland.meta.kontrollen.map((k) => weite(k.karte, k.heute) * M), karteMittel = karte.reduce((a, b) => a + b) / karte.length;
pruefe(karteMittel < 25, `Karte von 1882: im Mittel ${karteMittel.toFixed(1)} m neben erhaltenen Bauten statt unter 25 m`);

// Kein Haus in der Saar, auf dem Gleis oder auf Stadtgebiet
const nach = (id) => umland.objekte.find((o) => o.id === id);
const saar = umland.objekte.filter((o) => o.art === 'saar'), gleis = nach('bahn').linie;
const imWasser = (q) => saar.some((s) => drin(q, s.polygon) && !(s.loecher ?? []).some((l) => drin(q, l)));
const zumGleis = (q) => Math.min(...gleis.slice(1).map((b, i) => abstand(q, gleis[i], b))) * M;
const vieleck = ({ linie: l, tiefe }) => l.slice(1).flatMap((b, i) => { // Ecken der Häuserzeile, dazwischen alle 5 m ein Punkt
  const a = l[i], lang = weite(a, b), v = [-(b[1] - a[1]) / lang, (b[0] - a[0]) / lang], stuecke = Math.max(1, Math.ceil((lang * M) / 5));
  return Array.from({ length: stuecke + 1 }, (_, k) => k / stuecke).flatMap((t) => [0, tiefe / M].map((d) => [a[0] + (b[0] - a[0]) * t + v[0] * d, a[1] + (b[1] - a[1]) * t + v[1] * d]));
});
let haeuser = 0;
for (const o of umland.objekte) {
  const teile = o.art === 'dorf' ? [...o.zeilen.map((linie) => vieleck({ linie, tiefe: umland.meta.haustiefe })), ...o.neben]
    : ['bau', 'dorfkirche', 'torbau', 'schlot', 'gasbehaelter'].includes(o.art) ? [o.polygon] : [];
  teile.forEach((p, i) => {
    haeuser++;
    pruefe(!p.some(imWasser), `${o.id} ${i}: steht in der Saar`);
    const g = Math.min(...p.map(zumGleis));
    pruefe(g > 4.6, `${o.id} ${i}: ${g.toFixed(1)} m neben der Gleismitte`);
  });
}

// Kein Einzelbau in einer Häuserzeile
const zeilen = umland.objekte.filter((o) => o.art === 'dorf').flatMap((o) => o.zeilen.map((linie, i) => [`${o.id} ${i}`, vieleck({ linie, tiefe: umland.meta.haustiefe })]));
for (const o of umland.objekte.filter((o) => ['bau', 'dorfkirche'].includes(o.art))) for (const [name, p] of zeilen) pruefe(!p.some((q) => drin(q, o.polygon)), `${name}: steht in ${o.id}`);

// Gewässer: Ellbach und Prims münden in die Saar, der Hüttenkanal zweigt von der Prims ab und kehrt zu ihr zurück
const prims = nach('prims').linien[0], kanal = nach('prims-kanal').linien[0];
for (const [name, l] of [['Ellbach', nach('baeche').linien[0]], ['Prims', prims]]) pruefe(imWasser(l.at(-1)) && !imWasser(l.at(-2)) && weite(l.at(-1), l.at(-2)) * M < 10, `${name}: letztes Stück muss von der Böschungskante in die Saar führen`);
for (const l of [prims, kanal]) pruefe(l.slice(2).every((c, i) => (l[i + 1][0] - l[i][0]) * (c[0] - l[i + 1][0]) + (l[i + 1][1] - l[i][1]) * (c[1] - l[i + 1][1]) > 0), 'Prims oder Hüttenkanal: Linie läuft zurück');
for (const q of [kanal[0], kanal.at(-1)]) pruefe(Math.min(...prims.slice(1).map((b, i) => abstand(q, prims[i], b))) * M < 10, `Hüttenkanal: Ende ${q} liegt nicht an der Prims`);

// Dillinger Hütte: kein Schornstein in einer Halle oder im Weiher, keine Halle im Weiher
const huette = umland.objekte.filter((o) => o.id.startsWith('huette'));
for (const a of huette) for (const b of huette) if (a !== b && a.art !== 'teich' && b.art !== 'schlot') pruefe(!a.polygon.some((q) => drin(q, b.polygon)), `${a.id}: steht in ${b.id}`);

// Friedhof: die Kapelle steht darauf, sonst kein Haus und keine Straße. Der Steinrausch war 1882 unbebaut
const ecken = (o) => (o.art === 'dorf' ? [...o.zeilen.map((linie) => vieleck({ linie, tiefe: umland.meta.haustiefe })), ...o.neben] : ['bau', 'dorfkirche'].includes(o.art) ? [o.polygon] : []);
pruefe(nach('apollonia').polygon.every((q) => drin(q, nach('friedhof').polygon)), 'apollonia: steht nicht auf dem Friedhof');
for (const flaeche of ['friedhof', 'friedhof-saarlouis', 'steinrausch'].map(nach)) for (const o of umland.objekte) {
  if (o.id !== 'apollonia') pruefe(!ecken(o).some((p) => p.some((q) => drin(q, flaeche.polygon)) || flaeche.polygon.some((q) => drin(q, p))), `${o.id}: Haus auf ${flaeche.id}`);
  if (o.art === 'strasse' && flaeche.art === 'friedhof') for (const l of o.linien) pruefe(!l.slice(1).some((b, i) => drin(b, flaeche.polygon) || flaeche.polygon.some((c, k, r) => kreuzen(l[i], b, c, r[(k + 1) % r.length]))), `Straße über ${flaeche.id}`);
}

// Höhenzüge: höchster Rasterpunkt im Umkreis von 500 m gegen den Gipfel im feinen Raster derselben Quelle. Null im Raster sind 182 m NN
for (const [name, x, z, soll] of [['Limberg', -5413, 1135, 364], ['Saargau bei Gisingen', -6798, 4250, 374], ['Schloßberg Felsberg', -1713, 4391, 353], ['Litermont', -5500, -8500, 412], ['Steinrausch', -326, -2637, 213]]) {
  const [i, j] = [x, z].map((v) => Math.round(v / relief.schritt) + (relief.n - 1) / 2);
  const ist = 182 + Math.max(...Array.from({ length: 121 }, (_, k) => relief.hoehen[(j - 5 + Math.floor(k / 11)) * relief.n + i - 5 + (k % 11)]));
  pruefe(Math.abs(ist - soll) <= 10, `${name}: ${ist} m statt ${soll} m`);
}

// Naht: Entlang der Tischkante muss innen und außen dasselbe Wasser liegen
const [x0, y0, x1, y1] = meta.tisch, land = stadt.objekte.filter((o) => o.art === 'land');
const innen = (q) => drin(q, punkte.saar) && !land.some((l) => drin(q, l.polygon));
const naht = [['Nord', x0, x1, (s, d) => [s, y0 + d]], ['West', y0, y1, (s, d) => [x0 + d, s]], ['Süd', x0, x1, (s, d) => [s, y1 - d]], ['Ost', y0, y1, (s, d) => [x1 - d, s]]].map(([name, a, b, q]) => {
  let falsch = 0, nass = 0;
  for (let s = a + 2; s < b; s += 2) { const i = innen(q(s, 4)), o = imWasser(q(s, -4)); nass += i; falsch += i !== o; }
  pruefe(falsch * 2 * M < 8, `Naht ${name}: Ufer weichen zusammen ${(falsch * 2 * M).toFixed(1)} m voneinander ab`);
  return `${name} ${(nass * 2 * M).toFixed(0)} m Wasser, ${(falsch * 2 * M).toFixed(1)} m versetzt`;
});
// Gegenwart: Blickziele auf dem Gelände, vollständiges Haldenraster und das Saarpolygon obenauf
for (const { id, jahr, ansicht } of gegenwart.hauptbauten) {
  const [zx1, zy1] = ansicht?.[0] ?? []; // `GRENZE` in app.js wächst mit den Blickzielen
  pruefe(jahr && Math.abs(zx1 - mx) < rand && Math.abs(zy1 - my) < rand, `${id}: Jahr oder Blickziel fehlt oder liegt außerhalb`);
}
{ // Die goldenen Hüllen brauchen einen Bau von 1870. Züge halten am Hauptbahnhof, Straßenbahn und Schiffe verlassen nie ihren Weg
  const o = (id) => gegenwart.objekte.find((q) => q.id === id), welt = ([x, y]) => [x * M, y * M];
  for (const id of o('heute-erhalten').bauten) pruefe([...stadt.objekte, ...umland.objekte].some((q) => q.id === id), `heute-erhalten: ${id} fehlt`);
  const { fahrten, zuege } = belebeHeute(gegenwart.objekte, { welt, hoehe: () => 0 }), hbf = schwerpunkt(o('heute-bahnhof').polygon.map(welt));
  for (const z of zuege) pruefe(z.plan.s(-z.start) >= 0 && weite(ort(z.weg, z.halt - 23), hbf) < 60, 'Regionalbahn hält nicht am Hauptbahnhof');
  for (const f of fahrten) for (let t = 0; t < 3000; t += 37) { const q = stelle(f, t); pruefe(!q || q.every(Number.isFinite), `${f.art}: ungültige Position`); if (f.art === 'strassenbahn') pruefe(q && Math.hypot(q[3], q[4]) > 0.9, 'Straßenbahn: ohne Richtung'); }
}
{ // Die Brücken führen wirklich über Gleis und Fluss, Bäume und Teiche liegen im Stadtgarten
  const o = (id) => gegenwart.objekte.find((q) => q.id === id), park = o('heute-stadtgarten');
  for (const [bruecke, unten] of [['heute-fraulautern-bruecke', 'heute-gleis'], ['heute-peter-neis', 'heute-saar'], ['heute-bruecke', 'heute-saar'], ['heute-haengebruecke', 'heute-saar']])
    pruefe(o(bruecke).linien.every(([a, b]) => o(unten).linie.some((c, i, l) => i && kreuzen(a, b, l[i - 1], c))), `${bruecke}: führt nicht über ${unten}`);
  // Die B 405 führt von Fraulautern über die Peter-Neis-Brücke bis Felsberg, auf der Brücke in deren Höhe
  const [[x0, y0], [x1, y1]] = o('heute-peter-neis').linien[0], mitte = [(x0 + x1) / 2, (y0 + y1) / 2], nah = (name, q) => weite(umland.orte.find(([n]) => n === name).slice(1, 3), q) * M < 700;
  for (const l of o('heute-b405').linien) {
    pruefe(l.some((b, i) => i && abstand(mitte, l[i - 1], b) * M < 3 && Math.min(l[i - 1][2], b[2]) > o('heute-peter-neis').hoehe - 0.3), 'heute-b405: nicht auf der Peter-Neis-Brücke');
    pruefe(['Fraulautern', 'Felsberg'].every((ort) => nah(ort, l[0]) || nah(ort, l.at(-1))), 'heute-b405: endet nicht in Fraulautern und Felsberg');
  }
  const an = (id, q) => Math.min(...o(id).linien.flatMap((l) => l.slice(1).map((b, i) => abstand(q, l[i], b) * M)));
  for (const l of o('heute-lisdorf-strasse').linien) pruefe([l[0], l.at(-1)].some((q) => an('heute-b405', q) < 5), 'heute-lisdorf-strasse: endet nicht an der B 405');
  for (const l of o('heute-dreieck').linien) pruefe([l[0], l.at(-1)].every((q) => an('heute-autobahn', q) < 6 && q[2] === 3), 'heute-dreieck: Rampe endet nicht auf der Autobahn');
  pruefe([...park.baeume, ...park.wasser.flat()].every((q) => drin(q, park.polygon)), 'heute-stadtgarten: Baum oder Teich außerhalb');
}
{ // Flugzeuge: genug Abstand voneinander, über Hügeln, Windrädern und Sendemasten, auf der Bahn am Boden
  const auf = ([x, y]) => [(x - mx) * M, (y - my) * M], hoehe = (q) => { const [i, j] = q.map((w) => Math.min(relief.n - 1, Math.max(0, Math.round(w / relief.schritt + (relief.n - 1) / 2)))); return relief.hoehen[j * relief.n + i]; };
  const flieger = belebeHeute(gegenwart.objekte, { welt: auf, hoehe }).fahrten.filter((f) => f.art === 'flugzeug'), { takt } = gegenwart.objekte.find((q) => q.id === 'heute-flugplatz').plan;
  const tuerme = gegenwart.objekte.flatMap((q) => (q.art === 'sendemast' ? [[auf(q.ort), q.hoehe]] : q.art === 'windraeder' ? q.raeder.map(([x, y, nabe, rotor]) => [auf([x, y]), nabe + rotor / 2]) : [])).map(([q, h]) => [q, h + hoehe(q)]);
  let naechster = Infinity, amBoden = 0;
  pruefe(flieger.length === 6 && flieger.every((f) => Math.abs(f.plan.dauer - takt) < 0.01 && f.plan.s(1) === 0), 'Flugzeuge: Umlauf passt nicht in den Takt');
  for (let t = 0; t < takt; t++) {
    const orte = flieger.map((f) => stelle(f, t));
    amBoden += orte.filter((q) => q[2] - hoehe(q) < 2).length;
    orte.forEach((q, i) => {
      for (const p of orte.slice(i + 1)) naechster = Math.min(naechster, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
      for (const [ort, h] of tuerme) pruefe(weite(q, ort) > 150 || q[2] > h + 40, `Flugzeug: zu nah an einem Turm bei ${ort.map(Math.round)}`);
      if (q[2] > 420) pruefe(q[2] - hoehe(q) > 120, `Flugzeug: zu tief über dem Hang bei ${q.map(Math.round)}`);
    });
  }
  pruefe(naechster > 15, `Flugzeuge kommen sich auf ${naechster.toFixed(0)} m nahe`);
  console.log(`Flugzeuge: Umlauf ${takt} s, kleinster Abstand ${naechster.toFixed(0)} m, im Schnitt ${(amBoden / takt).toFixed(1)} von ${flieger.length} am Boden, Tempo ${flieger.slice(0, 3).map((f) => Math.round((f.plan.s(f.plan.dauer / 2 + 1) - f.plan.s(f.plan.dauer / 2)) * 3.6)).join(', ')} km/h`);
}
{ // Sendemasten: stehen gerade, sinken stetig, liegen am Ende ganz am Boden, nicht auf der Sendehalle und nicht auf dem anderen Mast
  const hang = ([x, z]) => 180 + x / 50 - z / 80, auf = (q) => [q[0] * M, q[1] * M], halle = gegenwart.objekte.find((q) => q.id === 'heute-sendehalle').polygon.map(auf);
  const masten = gegenwart.objekte.filter((q) => q.art === 'sendemast').map((q) => ({ id: q.id, fuss: auf(q.ort), hoehe: q.hoehe, grad: q.grad }));
  for (const m of masten) {
    const lage = Array.from({ length: 61 }, (_, k) => sturz(m, k / 60, hang).punkte), ueber = ([x, y, z]) => y - hang([x, z]), spitze = lage.map((p) => ueber(p.at(-1)));
    pruefe(Math.abs(spitze[0] - m.hoehe) < 1e-6 && lage[0].every(([x, , z]) => weite([x, z], m.fuss) < 1e-6), `${m.id}: steht nicht gerade`);
    pruefe(spitze.every((h, k) => !k || h <= spitze[k - 1]) && lage.flat().every((p) => ueber(p) > -1e-6), `${m.id}: steigt beim Einsturz oder versinkt`);
    pruefe(lage[60].every((p) => ueber(p) < 0.01), `${m.id}: liegt am Ende nicht am Boden`);
    for (const p of lage.map((l) => l.map(([x, , z]) => [x, z]))) pruefe(!p.some((q) => drin(q, halle) || masten.some((n) => n !== m && weite(q, n.fuss) < 40)), `${m.id}: fällt auf die Sendehalle oder den anderen Mast`);
  }
}
const halde = gegenwart.objekte.find((o) => o.art === 'halde'), polygon = gegenwart.objekte.find((o) => o.art === 'saarpolygon');
pruefe(halde.hoehen.length % halde.spalten === 0, 'Halde: Raster unvollständig');
for (const [x, y] of polygon.linie) {
  const [i, j] = [x - halde.ecke[0], y - halde.ecke[1]].map((v) => Math.round((v * M) / halde.schritt)), h = halde.hoehen[j * halde.spalten + i];
  pruefe(Math.abs(h - polygon.sockel) < 6, `Saarpolygon: Halde dort ${h} m statt ${polygon.sockel} m`);
}
// Jeder Ortsname schwebt über Häusern
const hausecken = [...umland.objekte.flatMap((o) => o.zeilen ?? []), ...stadt.objekte.map((o) => o.polygon ?? [])].flat();
for (const [name, ...q] of umland.orte) pruefe(hausecken.some((e) => weite(e, q) * M < 400), `${name}: kein Haus im Umkreis von 400 m`);
// Belebte Szenerie: Niemand steht in einem Haus, im Wasser oder im Graben. Personenzüge halten am Bahnhof, Züge fahren nicht ineinander
{
  const welt = ([x, y]) => [(x - mx) * M, (y - my) * M], zurueck = ([x, z]) => [x / M + mx, z / M + my];
  const objekte = Object.fromEntries([...stadt.objekte, ...umland.objekte].map((o) => [o.id, { ...o, p: (o.polygon ?? o.linie ?? []).map(welt) }]));
  const { figuren, zuege, faehren } = belebe(lies('leben'), objekte, { welt, hoehe: () => 0, haustiefe: umland.meta.haustiefe });
  const kisten = (liste) => liste.map((p) => [p, Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]);
  const trifft = (q, liste) => liste.some(([p, ax, ay, bx, by]) => q[0] > ax && q[0] < bx && q[1] > ay && q[1] < by && drin(q, p));
  const fest = kisten([...stadt.objekte.filter((o) => ['block', 'kirche'].includes(o.art) || (o.art === 'bau' && !o.unterkante)).map((o) => o.polygon), ...umland.objekte.flatMap((o) => (o.art === 'dorf' ? [...o.zeilen.flatMap((l) => l.slice(1).map((b, i) => { const v = vieleck({ linie: [l[i], b], tiefe: umland.meta.haustiefe }); return [v[0], v.at(-2), v.at(-1), v[1]]; })), ...o.neben] : ecken(o))), ...umland.objekte.filter((o) => o.art === 'schlot').map((o) => o.polygon)]);
  const nass = kisten(saar.map((s) => s.polygon)), boden = kisten(stadt.objekte.filter((o) => ['land', 'vorwerk'].includes(o.art)).map((o) => o.polygon)), bruecken = stadt.objekte.filter((o) => o.art === 'bruecke');
  const aufBruecke = (q) => bruecken.some((o) => abstand(q, ...o.linie) < o.breite / 2);
  const schlecht = {};
  for (let i = 0; i < 40; i++) for (const f of figuren) {
    const o = stelle(f, i * 97.3);
    if (!o || f.offen) continue;
    const q = zurueck(o), imTisch = q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1;
    const wo = trifft(q, fest) ? 'im Haus' : aufBruecke(q) ? '' : imTisch ? (trifft(q, boden) ? '' : 'im Graben') : trifft(q, nass) && imWasser(q) ? 'im Wasser' : '';
    if (wo) (schlecht[`${f.art} ${wo}`] ??= []).push(q.map(Math.round));
  }
  for (const [wer, orte] of Object.entries(schlecht)) fehler.push(`Szenerie: ${wer}, ${orte.length}-mal, etwa bei ${orte.slice(0, 6).join(' / ')}`);
  for (const z of zuege) {
    if (z.halt) {
      const steht = Array.from({ length: Math.ceil(z.plan.dauer) }, (_, t) => t).filter((t) => Math.abs(z.plan.s(t) - z.halt) < 0.01).length, [x, y] = zurueck(ort(z.weg, z.halt - 34)), [bx, by] = nach('bahnhof-mitte').polygon[0];
      pruefe(steht >= 45 && Math.hypot(x - bx, y - by) * M < 45, `Personenzug: hält ${steht} s, ${(Math.hypot(x - bx, y - by) * M).toFixed(0)} m neben dem Bahnhof`);
    }
    for (const a of zuege) if (a !== z && a.weg === z.weg) for (let t = 0; t < z.plan.dauer; t += 5) {
      const [p, q] = [a, z].map((e) => e.plan.s(t + e.start));
      if (p < z.weg.l && q < z.weg.l && Math.abs(p - q) < 150) { fehler.push('Zwei Züge auf demselben Gleis kommen sich zu nah'); break; }
    }
  }
  for (const f of faehren) for (let t = 0; t < 600; t += 7) { const s = f.m(t); if (!(s >= 8 && s <= f.l - 8)) { fehler.push(`${f.id}: fährt aufs Ufer`); break; } }
  pruefe(figuren.length > 1000, `Szenerie: nur ${figuren.length} Figuren`);
}
pruefe(relief.hoehen.length === relief.n ** 2 && relief.hoehen.every((h) => h >= 0), 'hoehen.json: Raster unvollständig');

console.log(`${ids.size} Objekte, ${hauptbauten.length} Listeneinträge, ${haeuser} Häuserzeilen und Einzelbauten im Umland`);
console.log(`Maßstab ${massstab.toFixed(4)} m/px, Passpunkte RMS ${rms.toFixed(1)} m (${abw.map((v) => v.toFixed(1)).join(', ')})`);
console.log(`Hauptgraben vor Bastionsflächen ${bastion.map((v) => v.toFixed(0)).join(', ')} m, Mittel ${grabenMittel.toFixed(1)} m; am Französischen Tor (Tenaille bis Ravelin) ${amTor.toFixed(1)} m`);
console.log(`Karte von 1882: ${umland.meta.kontrollen.map((k, i) => `${k.name} ${karte[i].toFixed(1)} m`).join('; ')}; Mittel ${karteMittel.toFixed(1)} m`);
console.log(`Naht: ${naht.join('; ')}`);
if (fehler.length) { console.error('FEHLER\n' + fehler.join('\n')); process.exit(1); }
console.log('ok');
