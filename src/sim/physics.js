// Fahrphysik im Bahn-Koordinatensystem: s = Weg entlang der Bahn, phi = Winkel im Querschnitt.
// Querbewegung ist ein Pendel im Eiskanal: Fliehkraft drückt die Wand hinauf, Schwerkraft zieht runter.
import { sample, R, DS } from './track.js';

export const P = {
  G: 9.81,
  KD: 1.2e-3,   // Luftwiderstand pro v²
  MU: 0.008,    // Eisreibung
  KS: 0.08,     // Rutschen neben der Ideallinie
  KW: 0.02,     // Schlingern
  KU: 0.25,     // Lenken kostet etwas
  STEER: 3.2,   // Lenkkraft (rad/s²)
  DAMP: 0.7,
  AERO_KD: 0.5, // Luftwiderstand in Aero-Haltung
  AERO_STEER: 0.6, // Lenkkraft in Aero-Haltung
  TIP_IMP: 2.2,    // ab diesem Bandeneinschlag (rad/s) kippt man um
  AERO_LAG: 0.8,  // Zeitkonstante Kopf runter/hoch (s)
  AERO_EQ: 1.3,    // in Aero-Haltung drückt's dich in der Kurve so viel höher
  EXIT: 0.9,    // Nachschwingen am Kurvenausgang
  PHI_PER_G: 0.36,  // rad Wandhöhe pro g Querbeschleunigung
  WALL_RESERVE: 0.30, // Reserve über der höchsten Stelle der sauberen Fahrt (rad)
  TIP_SEV: 105,// km/h + 15·Querschwung: ab hier wird Kippen zum Unfall
};
export const LINE_TOL = 0.13; // grüne Zone um die Ideallinie (rad)
export const JUMP_MIN = 18, JUMP_IDEAL = 30, JUMP_MAX = 40;

// Wie weit es dich die Wand hinaufdrückt: proportional zur Querbeschleunigung (in g).
// 10 % mehr Tempo = 21 % mehr Querkraft = spürbar höher in der Kurve.
export function eqPhi(cen, gcos) { return Math.max(-2.2, Math.min(2.2, P.PHI_PER_G * cen / gcos)); }

export function idealInterval(v) { return Math.max(0.26, 0.8 - v * 0.045); } // am Anfang gemütlich, dann immer schneller

export function createRider() {
  return {
    s: 0, v: 0, phi: 0, dphi: 0, u: 0, state: 'ready', age: 0, t: 0, timing: false,
    aero: false, aeroK: 0, scrub: 0, runT: 0, trace: [], aeroT: 0, warnAero: false, result: null, splits: [], splitIdx: 0, bande: 0, touch: false, tipT: 0, tips: 0,
    lastStep: -1, steps: 0, stepQ: 0, jumpQ: 0, phiEq: 0, crashS: 0,
  };
}

function timing(r, T, ev) {
  if (!r.timing && r.result == null && r.state !== 'crash' && r.s >= T.startBeam) { r.timing = true; ev.push({ type: 'clock' }); }
  while (r.timing && r.s >= 40 + 10 * r.trace.length) r.trace.push(r.t);
  while (r.timing && r.splitIdx < T.splits.length && r.s >= T.splits[r.splitIdx].s) {
    r.splits.push(r.t); ev.push({ type: 'split', idx: r.splitIdx, t: r.t }); r.splitIdx++;
  }
  if (r.timing && r.s >= T.finishS) {
    r.timing = false; r.result = r.t; r.state = 'finish'; ev.push({ type: 'finish', t: r.t });
  }
}

function crash(r, ev, why) {
  r.state = 'crash'; r.timing = false; r.crashS = r.s; r.crashWhy = why; r.crashV = r.v; r.crashPhi = r.phi; r.crashSide = r.phi >= 0 ? 1 : -1;
  ev.push({ type: 'crash', why, v: r.v });
}

export function step(r, T, inp, dt, ev) {
  const S = sample(T, r.s), G = P.G;
  r.age += dt;
  if (r.timing) r.t += dt;
  const cosG = 1 / Math.sqrt(1 + S.grade * S.grade), sinG = S.grade * cosG;

  if (r.state === 'ready') {
    if (inp.step) { inp.step = false; r.state = 'push'; r.v = 1.4; r.lastStep = r.age; r.steps = 1; ev.push({ type: 'step', q: 1 }); }
    inp.jump = false;
    return;
  }
  r.runT += dt;
  if (r.state === 'push') {
    if (inp.step) {
      inp.step = false;
      const d = r.age - r.lastStep, id = idealInterval(r.v);
      const q = Math.max(0, 1 - Math.abs(d - id) / (id * 0.7));
      r.v += (0.25 + 0.8 * q) * Math.max(0, 1 - r.v / 12.5);
      r.lastStep = r.age; r.steps++; r.stepQ = q;
      ev.push({ type: 'step', q, early: d < id, dt: d - id });
    }
    r.v = Math.max(0.6, r.v + (G * sinG * 0.4 - 0.5) * dt);
    r.s += r.v * dt;
    if (inp.jump && r.s >= JUMP_MIN) {
      const q = r.s >= JUMP_IDEAL ? 1 : 1 - (JUMP_IDEAL - r.s) / (JUMP_IDEAL - JUMP_MIN);
      r.v += 0.3 + 0.6 * q; r.state = 'ride'; r.jumpQ = q; ev.push({ type: 'jump', q });
    } else if (r.s > JUMP_MAX) {
      r.v *= 0.86; r.state = 'ride'; r.jumpQ = 0; ev.push({ type: 'jump', q: 0, late: true });
    }
    inp.jump = false;
    timing(r, T, ev);
    return;
  }

  const v = r.v, cen = v * v * S.kappa;
  // Kopf runter/hoch wirkt nicht sofort: Körper braucht ~0,4 s zum Umlegen
  r.aeroK += ((inp.aero && r.state === 'ride' ? 1 : 0) - r.aeroK) * Math.min(1, dt / P.AERO_LAG);
  const ak = r.aeroK;
  r.phiEq = eqPhi(cen, G * cosG) * (1 + (P.AERO_EQ - 1) * ak); // flach liegend drückt's dich höher

  if (r.state === 'tipped' || r.state === 'crash' || r.state === 'finish') {
    r.aero = false; r.aeroK = 0; r.scrub = 0;
    const k = Math.min(1, dt * (r.state === 'crash' ? 0.8 : 1.6));
    r.phi += (r.phiEq * 0.6 - r.phi) * k; r.dphi = 0;
    const brake = r.state === 'tipped' ? 5 : r.state === 'crash' ? 7 : 5;
    r.v = Math.max(0, v + (G * sinG - brake) * dt);
    if (r.state === 'tipped') {
      r.v = Math.max(r.v, 5);
      r.tipT -= dt;
      if (r.tipT <= 0) { r.state = 'ride'; ev.push({ type: 'recover' }); }
    }
    r.s += r.v * dt;
    if (r.s > T.length - 1) { r.s = T.length - 1; r.v = 0; }
    timing(r, T, ev);
    return;
  }

  // Fahrt
  const u = inp.u;
  r.u = u;
  r.aero = !!inp.aero;
  r.warnAero = false;

  const exitKick = S.kappa * S.dk < 0 ? P.EXIT * v * v * S.dk : 0; // Kurvenausgang schlägt zur Gegenseite
  const dd = -(G * cosG / R) * (r.phi - r.phiEq) - P.DAMP * r.dphi + P.STEER * (1 + (P.AERO_STEER - 1) * ak) * u + S.bump + exitKick;
  r.dphi += dd * dt;
  r.phi += r.dphi * dt;
  const N = cen * Math.sin(r.phi) + G * cosG * Math.cos(r.phi) + R * r.dphi * r.dphi;
  const dev = r.phi - r.phiEq;
  r.scrub = v * dev * dev;
  let a = G * sinG - P.KD * (1 + (P.AERO_KD - 1) * ak) * v * v - P.MU * Math.max(N, 0) - P.KS * v * dev * dev - P.KW * v * r.dphi * r.dphi - P.KU * Math.abs(u);

  const side = r.phi >= 0 ? 1 : -1;
  const lim = side > 0 ? S.limR : S.limL;
  if (lim > 1.38) {
    // hohe Außenwand mit Kante: wer drüber kommt, fliegt aus der Kurve raus
    r.touch = false;
    if (Math.abs(r.phi) > lim + 0.08 || N < -2) { crash(r, ev, 'abflug'); r.dphi = 0; }
  } else {
    const wl = lim - 0.2;
    if (Math.abs(r.phi) > wl) {
      const imp = Math.max(0, r.dphi * side);
      r.phi = side * wl;
      if (imp > 0) r.dphi = -r.dphi * 0.35;
      if (!r.touch && imp > 0.3) {
        r.bande++;
        r.v *= 1 - 0.01 - 0.012 * Math.min(imp, 3);
        ev.push({ type: 'bande', imp });
        // harter Einschlag in die niedrige Bande (z. B. Innenbande nach der Kurve): umkippen
        if (imp > P.TIP_IMP) { r.state = 'tipped'; r.tipT = 2.4; r.tips++; r.dphi = 0; ev.push({ type: 'tip', v, d: imp }); }
      }
      a -= 1.5;
      r.touch = true;
    } else if (Math.abs(r.phi) < wl - 0.05) r.touch = false;
  }

  r.v = Math.max(0.5, r.v + a * dt);
  r.s += r.v * dt;
  timing(r, T, ev);
}

// Ideallinie: Fahrt immer im Gleichgewicht, ohne Fehler
export function computeIdeal(T) {
  const G = P.G;
  let v = 0;
  for (let i = 0; i < T.n; i++) {
    const s = i * DS;
    if (s < JUMP_IDEAL) { v = 11.5 * s / JUMP_IDEAL; T.idealPhi[i] = 0; T.idealV[i] = v; continue; }
    const g = T.grade[i], cosG = 1 / Math.sqrt(1 + g * g), sinG = g * cosG;
    const cen = v * v * T.kappa[i];
    const phi = eqPhi(cen, G * cosG);
    const N = cen * Math.sin(phi) + G * cosG * Math.cos(phi);
    const a = G * sinG - P.KD * v * v - P.MU * N - (s > T.finishS ? 5 : 0);
    v = Math.sqrt(Math.max(1, v * v + 2 * a * DS));
    T.idealPhi[i] = phi; T.idealV[i] = v;
  }
  // glätten, damit die Linie vor Kurven keinen Knick hat und früh hinaufzieht
  const src = T.idealPhi.slice(), W = 40, sig = 16;
  for (let i = 0; i < T.n; i++) {
    let sw = 0, sv = 0;
    for (let j = Math.max(0, i - W); j <= Math.min(T.n - 1, i + W); j++) { const w = Math.exp(-((j - i) ** 2) / (2 * sig * sig)); sw += w; sv += w * src[j]; }
    T.idealPhi[i] = sv / sw;
  }
  computeCurveLimits(T);
}

// Wandhöhe der Steilkurven: so hoch, wie die saubere Fahrt ohne Aero kommt, plus Reserve.
// Wer (z. B. mit Aero) deutlich schneller in die Kurve kommt, wird höher gedrückt und kracht über die Kante.
export function computeCurveLimits(T) {
  const maxPhi = new Float32Array(T.n), refPhi = new Float32Array(T.n), seen = new Uint8Array(T.n);
  const r = createRider(), inp = { u: 0, step: false, jump: false, aero: false }, ev = [];
  let next = 0;
  for (let k = 0; k < 240 * 120 && r.result == null; k++) {
    if ((r.state === 'ready' || r.state === 'push') && r.age >= next) { inp.step = true; next = r.age + idealInterval(r.v); }
    if (r.state === 'push' && r.s > JUMP_IDEAL + 2) inp.jump = true;
    inp.u = botInput(r, T);
    step(r, T, inp, 1 / 240, ev);
    const i = Math.min(T.n - 1, Math.round(r.s / DS));
    maxPhi[i] = Math.max(maxPhi[i], Math.abs(r.phi));
    refPhi[i] = r.phi; seen[i] = 1;
  }
  // sichtbare Ideallinie = saubere Referenzfahrt (geglättet), dort fährt ein guter Fahrer ohne Aero
  for (let i = 1; i < T.n; i++) if (!seen[i]) refPhi[i] = refPhi[i - 1];
  const W = 30, sig = 12;
  for (let i = 0; i < T.n; i++) {
    let sw = 0, sv = 0;
    for (let j = Math.max(0, i - W); j <= Math.min(T.n - 1, i + W); j++) { const w = Math.exp(-((j - i) ** 2) / (2 * sig * sig)); sw += w; sv += w * refPhi[j]; }
    T.idealPhi[i] = sv / sw;
  }
  const L = T.limL.slice(), Rr = T.limR.slice();
  for (let i = 0; i < T.n; i++) if (T.curve[i]) {
    let m = 0;
    for (let j = Math.max(0, i - 40); j <= Math.min(T.n - 1, i + 40); j++) m = Math.max(m, maxPhi[j]);
    const wall = Math.max(1.45, m + P.WALL_RESERVE);
    if (T.kappa[i] > 0 || (T.kappa[i] === 0 && Rr[i] > L[i])) T.limR[i] = wall; else T.limL[i] = wall;
  }
}

// Autopilot (für Tests und die Menü-Kamera)
export function botInput(r, T, skill = 1) {
  const S = sample(T, r.s + r.v * 0.25);
  const cosG = 1 / Math.sqrt(1 + S.grade * S.grade);
  const eq = eqPhi(r.v * r.v * S.kappa, P.G * cosG);
  const u = (2.2 * (eq - r.phi) - 1.0 * r.dphi) * skill;
  return Math.max(-1, Math.min(1, u));
}
