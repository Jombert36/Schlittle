// Speicherung wie bei Aufwindle: Firebase (Firestore + anonyme Anmeldung), wenn konfiguriert,
// sonst lokal im Browser (Testmodus mit Demo-Fahrern). Wertung: Zeit, kleiner ist besser.
import { encodeFrames, decodeFrames } from './ghostcodec.js';

export const WC_POINTS = [100, 80, 60, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const wcPoints = (rank) => (rank >= 1 && rank <= 30 ? WC_POINTS[rank - 1] : 0);

const env = import.meta.env || {};
const cfg = { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID };
export const ONLINE = !!cfg.apiKey;

let fs = null, db = null, uid = null, authUid = null, myName = '';
// Der Name ist die Identität: gleicher Name = gleicher Fahrer, auf jedem Gerät (Groß/Klein egal)
export const nameKey = (n) => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');
const idFor = (n) => 'n:' + nameKey(n).replace(/\//g, '_');
export function setPlayerName(name) { myName = name || ''; uid = myName ? idFor(myName) : authUid; }
export const isMe = (r) => !!r && (r.uid === uid || (!!myName && nameKey(r.name) === nameKey(myName)));
export const myUid = () => uid;

let ready = null;
export const initBackend = () => (ready ||= doInit());
async function doInit() {
  if (ONLINE) {
    const [{ initializeApp }, auth, firestore] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
    const app = initializeApp(cfg);
    fs = firestore; db = firestore.getFirestore(app);
    const a = auth.getAuth(app);
    if (env.VITE_FIREBASE_EMULATOR === '1') {
      firestore.connectFirestoreEmulator(db, '127.0.0.1', 8080);
      auth.connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true });
    }
    authUid = (await auth.signInAnonymously(a)).user.uid;
  } else {
    authUid = localStorage.getItem('schlittle.uid');
    if (!authUid) { authUid = 'local-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('schlittle.uid', authUid); }
  }
  setPlayerName(myName);
  return uid;
}

// ---------- lokal ----------
const LKEY = 'schlittle.local.v3';
const lload = () => { try { return JSON.parse(localStorage.getItem(LKEY)) || { results: {}, ghosts: {}, records: {} }; } catch { return { results: {}, ghosts: {}, records: {} }; } };
const lsave = (d) => { try { localStorage.setItem(LKEY, JSON.stringify(d)); } catch { /* voll */ } };

// Demo-Konkurrenz für den Testmodus (pro Woche fix, rund um die Autopilot-Zeit)
const BOTS = ['Rodl-Rudi', 'Eiskanal-Erna', 'Kufen-Kurt', 'Schlitten-Sepp', 'Gerti Gleitmann', 'Fritz Frostbeule', 'Toni Kopfvoraus', 'Bauchklatscher Bernd', 'Hansi Hundertstel'];
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export function seedDemo(week, baseT, track) {
  if (ONLINE) return;
  const d = lload();
  if (Object.values(d.results).some((r) => r.weekId === week.id && r.demo)) return;
  let x = hash(week.id) || 1;
  const rnd = () => ((x = Math.imul(x, 48271) % 2147483647) >>> 0) / 2147483647;
  const rows = [{ name: 'Autopilotle', t: baseT }, ...BOTS.map((name, i) => ({ name, t: baseT + 0.25 + i * 0.55 + rnd() * 0.5 }))];
  for (const b of rows) {
    const u = 'demo-' + nameKey(b.name);
    d.results[week.id + '_' + u] = { weekId: week.id, season: week.season, track, name: b.name, uid: u, time: +b.t.toFixed(2), ts: 0, demo: true };
  }
  lsave(d);
}

// ---------- Wochenergebnis ----------
export async function getMyResult(weekId) {
  await ready;
  let rows;
  if (!ONLINE) rows = Object.values(lload().results).filter((r) => r.weekId === weekId && isMe(r));
  else {
    const [own, same] = await Promise.all([
      fs.getDoc(fs.doc(db, 'results', weekId + '_' + uid)),
      myName ? fs.getDocs(fs.query(fs.collection(db, 'results'), fs.where('weekId', '==', weekId), fs.where('name', '==', myName))) : null,
    ]);
    rows = [...(own.exists() ? [own.data()] : []), ...(same ? same.docs.map((x) => x.data()) : [])];
  }
  rows.sort((a, b) => a.time - b.time);
  return rows[0] || null;
}

// speichert nur, wenn schneller als bisher. frames = Ghost dieser Fahrt
export async function submitResult(result, frames) {
  await ready;
  const id = result.weekId + '_' + uid;
  const doc = { ...result, uid, ts: Date.now() };
  const prev = await getMyResult(result.weekId);
  if (prev && prev.time <= result.time) return { improved: false, prev };
  const ghost = { uid, weekId: result.weekId, name: result.name, time: result.time, frames: encodeFrames(frames) };
  if (!ONLINE) { const d = lload(); d.results[id] = doc; d.ghosts[id] = ghost; lsave(d); return { improved: true, prev }; }
  const batch = fs.writeBatch(db);
  batch.set(fs.doc(db, 'results', id), doc);
  batch.set(fs.doc(db, 'ghosts', id), ghost);
  await batch.commit();
  return { improved: true, prev };
}

export async function getMyGhost(weekId) {
  await ready;
  const id = weekId + '_' + uid;
  let g;
  if (!ONLINE) g = lload().ghosts[id];
  else { const s = await fs.getDoc(fs.doc(db, 'ghosts', id)); g = s.exists() ? s.data() : null; }
  return g ? { ...g, rec: decodeFrames(g.frames) } : null;
}

// Name ändern = als anderer Fahrer weiter. Nur Groß-/Kleinschreibung wird im eigenen Eintrag nachgezogen.
export async function renameMe(weekId, name) {
  await ready;
  const same = nameKey(name) === nameKey(myName);
  setPlayerName(name);
  if (!same) return;
  const id = weekId + '_' + uid;
  if (!ONLINE) { const d = lload(); if (d.results[id]) { d.results[id].name = name; lsave(d); } return; }
  const snap = await fs.getDoc(fs.doc(db, 'results', id));
  if (snap.exists()) await fs.updateDoc(fs.doc(db, 'results', id), { name });
}

export async function getBoard(weekId, max = 100) {
  await ready;
  let rows;
  if (!ONLINE) rows = Object.values(lload().results).filter((r) => r.weekId === weekId);
  else {
    const q = fs.query(fs.collection(db, 'results'), fs.where('weekId', '==', weekId), fs.orderBy('time', 'asc'), fs.limit(max * 2));
    rows = (await fs.getDocs(q)).docs.map((x) => x.data());
  }
  rows.sort((a, b) => a.time - b.time || a.ts - b.ts);
  const seen = new Set();
  rows = rows.filter((r) => { const k = nameKey(r.name); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
  let rank = 0, last = null;
  rows.forEach((r, i) => { if (r.time !== last) { rank = i + 1; last = r.time; } r.rank = rank; r.wc = wcPoints(rank); });
  return rows;
}

// Rang einer Zeit in einer Woche (auch außerhalb der Top 100)
export async function rankOf(weekId, time) {
  await ready;
  if (!ONLINE) return Object.values(lload().results).filter((r) => r.weekId === weekId && r.time < time).length + 1;
  const snap = await fs.getCountFromServer(fs.query(fs.collection(db, 'results'), fs.where('weekId', '==', weekId), fs.where('time', '<', time)));
  return snap.data().count + 1;
}

export async function getMyResults() {
  await ready;
  let rows;
  if (!ONLINE) rows = Object.values(lload().results).filter(isMe);
  else {
    const qs = [fs.getDocs(fs.query(fs.collection(db, 'results'), fs.where('uid', '==', uid)))];
    if (myName) qs.push(fs.getDocs(fs.query(fs.collection(db, 'results'), fs.where('name', '==', myName))));
    rows = (await Promise.all(qs)).flatMap((q) => q.docs.map((x) => x.data()));
  }
  const best = new Map();
  for (const r of rows) if (!best.has(r.weekId) || best.get(r.weekId).time > r.time) best.set(r.weekId, r);
  return [...best.values()];
}

// ---------- Gesamtweltcup ----------
const seasonCache = new Map();
export async function getSeasonStandings(weeks, currentWeekId) {
  const boards = await Promise.all(weeks.map(async (w) => {
    if (w.id !== currentWeekId && seasonCache.has(w.id)) return seasonCache.get(w.id);
    const b = await getBoard(w.id, 40);
    if (w.id !== currentWeekId) seasonCache.set(w.id, b);
    return b;
  }));
  const table = new Map();
  weeks.forEach((w, wi) => {
    for (const r of boards[wi]) {
      if (!r.wc) continue;
      const k = nameKey(r.name);
      const e = table.get(k) || { uid: r.uid, name: r.name, points: 0, wins: 0, starts: 0, lastWeek: '' };
      e.points += r.wc; e.starts++;
      if (r.rank === 1) e.wins++;
      if (w.id >= e.lastWeek) { e.name = r.name; e.lastWeek = w.id; }
      table.set(k, e);
    }
  });
  const rows = [...table.values()].sort((a, b) => b.points - a.points || b.wins - a.wins);
  let rank = 0, last = null;
  rows.forEach((r, i) => { if (r.points !== last) { rank = i + 1; last = r.points; } r.rank = rank; });
  return rows;
}

// ---------- Bahnrekord (ewig, mit Ghost) ----------
const recId = (track) => String(track).replace(/\//g, '_');
export async function getTrackRecord(track) {
  await ready;
  let r;
  if (!ONLINE) r = lload().records[recId(track)];
  else { const s = await fs.getDoc(fs.doc(db, 'records', recId(track))); r = s.exists() ? s.data() : null; }
  return r ? { ...r, rec: r.frames ? decodeFrames(r.frames) : null } : null;
}
export async function submitRecord(track, name, time, weekId, frames) {
  await ready;
  const rec = { track, name, time, uid, weekId, ts: Date.now(), frames: encodeFrames(frames) };
  if (!ONLINE) {
    const d = lload(), cur = d.records[recId(track)];
    if (cur && cur.time <= time) return false;
    d.records[recId(track)] = rec; lsave(d); return true;
  }
  const ref = fs.doc(db, 'records', recId(track));
  return fs.runTransaction(db, async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists() && cur.data().time <= time) return false;
    tx.set(ref, rec);
    return true;
  });
}

// ---------- Trophäen (ein Dokument pro Fahrer) ----------
const TKEY = 'schlittle.trophies.v2';
const emptyTrophies = (name) => ({ name, got: {}, c: {} });
export async function getTrophies(name = myName) {
  await ready;
  if (!name) return emptyTrophies('');
  if (!ONLINE) { const all = JSON.parse(localStorage.getItem(TKEY) || '{}'); return all[idFor(name)] || emptyTrophies(name); }
  const snap = await fs.getDoc(fs.doc(db, 'trophies', idFor(name)));
  return snap.exists() ? { ...emptyTrophies(name), ...snap.data() } : emptyTrophies(name);
}
export async function saveTrophies(doc) {
  await ready;
  if (!myName) return;
  const d = { name: myName, got: doc.got || {}, c: doc.c || {}, ts: Date.now() };
  if (!ONLINE) { const all = JSON.parse(localStorage.getItem(TKEY) || '{}'); all[idFor(myName)] = d; localStorage.setItem(TKEY, JSON.stringify(all)); return; }
  await fs.setDoc(fs.doc(db, 'trophies', idFor(myName)), d);
}
