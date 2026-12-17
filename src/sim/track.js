// Bahn: Mittellinie aus Geraden und Kurven (mit Übergangsbögen), Höhenprofil, Wandhöhen.
// Reines JS ohne Three.js, damit die Simulation auch headless läuft.

export const DS = 0.5;      // Abtastung in m
export const R = 1.8;       // Radius des Eiskanal-Querschnitts in m
const DEG = Math.PI / 180;
const LT = 30;              // Länge der Übergangsbögen in m

// ['S', Länge] Gerade · ['C', Winkel (+ = links), Radius] Kurve · ['F', Länge] Auslauf nach dem Ziel
// Bahnen-Katalog. Eine Bahn pro Woche (Mo 0:00 – So 23:59 Wien).
// WICHTIG: laufende und vergangene Wochen nie ändern. Neue Bahnen nur HINTEN an ROTATION anhängen.
export const TRACKS = {
  'gletscherle-2': { name: 'Eiskanal Gletscherle', segs: [
    ['S', 55], ['C', 60, 34], ['S', 30], ['C', -110, 24], ['S', 30], ['C', 140, 22],
    ['S', 45], ['C', -80, 30], ['C', 80, 30], ['S', 45], ['C', -320, 30], ['S', 55],
    ['C', 115, 23], ['S', 35], ['C', -95, 22], ['S', 35], ['C', 70, 32],
    ['S', 35], ['C', -290, 27], ['S', 35], ['C', 150, 17], ['S', 30], ['C', -70, 30], ['S', 70], ['F', 95], // 2. Kreisel + Haarnadel
  ] },
  'wirbele-1': { name: 'Eiskanal Wirbele', segs: [ // drei Kreisel
    ['S', 55], ['C', -70, 32], ['S', 35], ['C', 330, 28], ['S', 50], ['C', -100, 24], ['S', 35], ['C', 85, 30],
    ['S', 40], ['C', -300, 26], ['S', 45], ['C', 120, 22], ['S', 35], ['C', -75, 30], ['S', 40], ['C', 60, 34],
    ['S', 35], ['C', 280, 25], ['S', 40], ['C', -90, 28], ['S', 65], ['F', 95],
  ] },
  'nadele-1': { name: 'Eiskanal Nadele', segs: [ // Haarnadeln
    ['S', 55], ['C', 55, 34], ['S', 40], ['C', -170, 18], ['S', 45], ['C', 165, 18], ['S', 50], ['C', -60, 32],
    ['C', 60, 32], ['S', 40], ['C', -175, 17], ['S', 45], ['C', 90, 26], ['S', 35], ['C', 170, 18], ['S', 50],
    ['C', -80, 30], ['S', 35], ['C', -160, 19], ['S', 40], ['C', 100, 25], ['S', 70], ['F', 95],
  ] },
  'gamsle-1': { name: 'Eiskanal Gamsle', segs: [ // schnell, Schlangenlinien + Steilkurven
    ['S', 60], ['C', 45, 40], ['S', 35], ['C', -120, 26], ['S', 40], ['C', 60, 36], ['C', -60, 36], ['C', 60, 36],
    ['S', 45], ['C', 135, 24], ['S', 45], ['C', -50, 40], ['C', 50, 40], ['S', 40], ['C', -150, 23], ['S', 40],
    ['C', 70, 34], ['C', -70, 34], ['S', 35], ['C', 125, 25], ['S', 45], ['C', -110, 27], ['S', 75], ['F', 95],
  ] },
  'zirbele-1': { name: 'Eiskanal Zirbele', segs: [ // Labyrinth + großer Kreisel
    ['S', 55], ['C', -65, 32], ['S', 35], ['C', 130, 23], ['S', 35], ['C', -55, 34], ['C', 55, 34], ['C', -55, 34],
    ['S', 40], ['C', 360, 30], ['S', 50], ['C', -140, 21], ['S', 40], ['C', 90, 27], ['S', 35], ['C', -100, 24],
    ['S', 40], ['C', 165, 18], ['S', 40], ['C', -70, 32], ['S', 70], ['F', 95],
  ] },
  'foehnle-1': { name: 'Eiskanal Föhnle', segs: [ // weite, schnelle Bögen und Doppel-Haarnadel am Schluss
    ['S', 60], ['C', 50, 42], ['S', 40], ['C', -95, 32], ['S', 45], ['C', 110, 30], ['S', 50], ['C', -70, 38],
    ['S', 40], ['C', 240, 31], ['S', 50], ['C', -85, 30], ['S', 45], ['C', 100, 30], ['S', 30], ['C', -165, 21],
    ['S', 35], ['C', 165, 20], ['S', 40], ['C', -60, 34], ['S', 75], ['F', 95],
  ] },
};
// Reihenfolge ab KW 52/2026 (Mo 21.12.2026), danach wiederholt sie sich
export const ROTATION = ['wirbele-1', 'gamsle-1', 'nadele-1', 'zirbele-1', 'foehnle-1', 'gletscherle-2'];
const ROT_START = Date.UTC(2026, 11, 20, 23); // Mo 21.12.2026 0:00 Wien
const WEEK_MS = 7 * 864e5;
export function trackIdForWeek(week) {
  if (week.start < ROT_START - 864e5) return 'gletscherle-2'; // KW 51/2026 und davor
  const k = Math.round((week.start - ROT_START) / WEEK_MS);
  return ROTATION[((k % ROTATION.length) + ROTATION.length) % ROTATION.length];
}
export const DEFAULT_TRACK = 'gletscherle-2';

export function buildTrack(id = DEFAULT_TRACK) {
  const SEGS = (TRACKS[id] || TRACKS[DEFAULT_TRACK]).segs;
  const kap = [];
  const fill = (k, len) => { for (let i = 0, n = Math.round(len / DS); i < n; i++) kap.push(k); };
  let finishS = 0;
  for (const sg of SEGS) {
    if (sg[0] === 'S') fill(0, sg[1]);
    else if (sg[0] === 'F') { finishS = kap.length * DS; fill(0, sg[1]); }
    else {
      const A = sg[1] * DEG, Rc = sg[2], km = Math.sign(A) / Rc;
      const hold = Math.abs(A) * Rc - LT, nT = Math.round(LT / DS);
      for (let i = 0; i < nT; i++) kap.push(km * (0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / nT)));
      fill(km, hold);
      for (let i = 0; i < nT; i++) kap.push(km * (0.5 + 0.5 * Math.cos(Math.PI * (i + 0.5) / nT)));
    }
  }
  const n = kap.length;
  const T = {
    id, name: (TRACKS[id] || TRACKS[DEFAULT_TRACK]).name, n, length: (n - 1) * DS, finishS, startBeam: 40, steep: new Uint8Array(n), curve: new Uint8Array(n),
    kappa: Float32Array.from(kap),
    px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
    fx: new Float32Array(n), fy: new Float32Array(n), fz: new Float32Array(n),
    rx: new Float32Array(n), rz: new Float32Array(n),
    ux: new Float32Array(n), uy: new Float32Array(n), uz: new Float32Array(n),
    grade: new Float32Array(n), limL: new Float32Array(n), limR: new Float32Array(n),
    bump: new Float32Array(n), dk: new Float32Array(n), idealPhi: new Float32Array(n), idealV: new Float32Array(n),
  };
  const gradeAt = s => {
    if (s < 45) return 0.035;
    if (s > finishS) return -0.17;
    if (s > finishS - 70) return 0.03;
    return 0.19 + 0.03 * Math.sin(s / 70) + 0.015 * Math.sin(s / 23 + 1);
  };
  let th = 0, x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) {
    const s = i * DS, g = gradeAt(s);
    T.px[i] = x; T.py[i] = y; T.pz[i] = z; T.grade[i] = g;
    let fx = -Math.sin(th), fy = -g, fz = -Math.cos(th);
    const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    T.fx[i] = fx; T.fy[i] = fy; T.fz[i] = fz;
    const rl = Math.hypot(fz, fx), rx = -fz / rl, rz = fx / rl;
    T.rx[i] = rx; T.rz[i] = rz;
    T.ux[i] = -rz * fy; T.uy[i] = rz * fx - rx * fz; T.uz[i] = rx * fy;
    th += kap[i] * DS;
    x += -Math.sin(th) * DS; z += -Math.cos(th) * DS; y -= g * DS;
  }
  // Wandhöhen (Winkel im Querschnitt): Außenwand der Kurven steigt hoch, Innenwand niedrig
  const W = Math.round(22 / DS);
  for (let i = 0; i < n; i++) {
    let km = 0;
    for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (Math.abs(kap[j]) > Math.abs(km)) km = kap[j];
    T.steep[i] = Math.abs(km) >= 1 / 31 ? 1 : 0;
    T.curve[i] = Math.abs(km) >= 1 / 45 ? 1 : 0; // alle echten Kurven bekommen eine hohe Wand mit Kante
    const c = Math.min(1, Math.abs(km) * 38);
    const outer = (56 + c * 54) * DEG, inner = (56 - c * 14) * DEG;
    T.limR[i] = km > 0 ? outer : (km < 0 ? inner : 56 * DEG);
    T.limL[i] = km < 0 ? outer : (km > 0 ? inner : 56 * DEG);
  }
  for (const arr of [T.limL, T.limR]) for (let pass = 0; pass < 3; pass++) {
    const c = arr.slice();
    for (let i = 0; i < n; i++) {
      let sum = 0, cnt = 0;
      for (let j = Math.max(0, i - 12); j <= Math.min(n - 1, i + 12); j++) { sum += c[j]; cnt++; }
      arr[i] = sum / cnt;
    }
  }
  for (let i = 1; i < n - 1; i++) T.dk[i] = (kap[i + 1] - kap[i - 1]) / (2 * DS);
  // Unebenheiten (deterministisch), vor allem auf Geraden
  for (let i = 0; i < n; i++) {
    const s = i * DS, straight = 1 - Math.min(1, Math.abs(kap[i]) * 40);
    T.bump[i] = 0 * (0.9 * Math.sin(s / 7.3 + 1.7) + 0.7 * Math.sin(s / 3.1 + 0.4) + 0.8 * Math.sin(s / 13.7 + 2.9)) * (0.35 + 0.65 * straight) * (s > 45 && s < finishS ? 1 : 0);
  }
  const L = finishS;
  T.splits = [
    { s: 100, name: 'Startzeit' },
    { s: Math.round(L * 0.42), name: 'Zwischenzeit 1' },
    { s: Math.round(L * 0.74), name: 'Zwischenzeit 2' },
  ];
  return T;
}

const out = {};
export function sample(T, s) {
  let f = s / DS;
  if (f < 0) f = 0; if (f > T.n - 1.001) f = T.n - 1.001;
  const i = f | 0, t = f - i, j = i + 1;
  const L = a => a[i] + (a[j] - a[i]) * t;
  out.px = L(T.px); out.py = L(T.py); out.pz = L(T.pz);
  out.fx = L(T.fx); out.fy = L(T.fy); out.fz = L(T.fz);
  out.rx = L(T.rx); out.rz = L(T.rz);
  out.ux = L(T.ux); out.uy = L(T.uy); out.uz = L(T.uz);
  out.kappa = L(T.kappa); out.grade = L(T.grade);
  out.limL = L(T.limL); out.limR = L(T.limR); out.bump = L(T.bump);
  out.idealPhi = L(T.idealPhi); out.dk = L(T.dk);
  return out;
}

// Punkt im Querschnitt: phi = 0 Boden, + rechts die Wand hinauf
export function pointAt(T, s, phi, lift = 0, target = {}) {
  const S = sample(T, s);
  const c = Math.cos(phi), si = Math.sin(phi);
  const a = R * (1 - c) + lift * c, b = R * si - lift * si;
  target.x = S.px + S.ux * a + S.rx * b;
  target.y = S.py + S.uy * a;
  target.z = S.pz + S.uz * a + S.rz * b;
  return target;
}
