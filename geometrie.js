// Ebene Geometrie, gemeinsam für app.js, leben.js und tools/check.mjs. Punkte sind [x, z]
export const weite = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const zwischen = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const schwerpunkt = (p) => p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
export const richtung = (a, b) => { const l = weite(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
export const nachInnen = (a, b) => { const [x, z] = richtung(a, b); return [-z, x]; };
export const drin = ([x, z], p) => p.reduce((innen, [ax, az], i) => {
  const [bx, bz] = p[(i + 1) % p.length];
  return (az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !innen : innen;
}, false);
// Fußpunkt von q auf der Strecke a-b als Anteil 0 bis 1
export const fusspunkt = (q, a, b) => Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));

// Linie um d Meter nach innen versetzen, Ecken auf Gehrung
export function versatz(linie, d, zu) {
  const n = linie.length;
  return linie.map((p, i) => {
    const vor = zu || i > 0 ? nachInnen(linie[(i - 1 + n) % n], p) : null;
    const nach = zu || i < n - 1 ? nachInnen(p, linie[(i + 1) % n]) : null;
    const a = vor ?? nach, b = nach ?? vor;
    const k = d / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

// fester Startwert (mulberry32), damit die Stadt bei jedem Laden gleich aussieht
export const wuerfel = (saat) => () => {
  saat = (saat + 0x6d2b79f5) | 0;
  let t = Math.imul(saat ^ (saat >>> 15), 1 | saat);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
