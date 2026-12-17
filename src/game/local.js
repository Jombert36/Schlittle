// Lokaler Testmodus: Name, Wochenrangliste mit Demo-Bots, Rekorde, Trophäen.
// Später ersetzt Firebase diese Funktionen; die Schnittstelle bleibt gleich.

const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* egal */ } };

// ---------- Zeit / Woche (Wien) ----------
export function viennaParts(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour };
}
export function weekInfo(now = new Date()) {
  const v = viennaParts(now);
  const d = new Date(Date.UTC(v.y, v.m - 1, v.d));
  const wd = (d.getUTCDay() + 6) % 7;
  const mon = new Date(d); mon.setUTCDate(d.getUTCDate() - wd);
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6);
  const th = new Date(mon); th.setUTCDate(mon.getUTCDate() + 3);
  const y0 = new Date(Date.UTC(th.getUTCFullYear(), 0, 1));
  const kw = 1 + Math.round(((th - y0) / 86400000 - 3 + ((y0.getUTCDay() + 6) % 7)) / 7);
  const dm = x => `${x.getUTCDate()}.${x.getUTCMonth() + 1}.`;
  return { id: `${th.getUTCFullYear()}-W${String(kw).padStart(2, '0')}`, kw, label: `KW ${kw} · ${dm(mon)}–${dm(sun)}` };
}

// ---------- Name = Konto ----------
export const getName = () => get('schlittle.name', '');
export const setName = n => set('schlittle.name', n.trim().slice(0, 24));
export const nameKey = n => 'n:' + n.trim().toLowerCase();

// ---------- Weltcup-Punkte ----------
export const WC_POINTS = [100, 80, 60, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

// ---------- Demo-Bots (nur lokal) ----------
const BOTS = ['Rodl-Rudi', 'Eiskanal-Erna', 'Kufen-Kurt', 'Schlitten-Sepp', 'Gerti Gleitmann', 'Fritz Frostbeule', 'Toni Kopfvoraus', 'Bauchklatscher Bernd', 'Hansi Hundertstel'];
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
function botTimes(week, recordT) {
  let x = hash(week) || 1;
  const rnd = () => ((x = Math.imul(x, 48271) % 2147483647) >>> 0) / 2147483647;
  return BOTS.map((name, i) => ({ name, t: +(recordT + 0.25 + i * 0.55 + rnd() * 0.5).toFixed(2), bot: true }));
}

// ---------- Rangliste ----------
// runs: eigene Läufe (mit week); autopilot: { name, t } als Bahnrekord-Vorgabe
export function leaderboard(week, myName, runs, autopilot) {
  const mine = runs.filter(r => (r.week || week) === week).reduce((b, r) => (!b || r.t < b.t ? r : b), null);
  const rows = [{ name: autopilot.name, t: +autopilot.t.toFixed(2), bot: true }, ...botTimes(week, autopilot.t)];
  if (mine && myName) rows.push({ name: myName, t: mine.t, me: true });
  rows.sort((a, b) => a.t - b.t);
  rows.forEach((r, i) => { r.rank = i + 1; r.points = WC_POINTS[i] || 0; });
  return rows;
}

// Bahnrekord: ewig, nur besser überschreibt
export function getRecord(trackId, fallback) {
  const r = get('schlittle.record.' + trackId, null);
  return r && r.t < fallback.t ? r : fallback;
}
export function submitRecord(trackId, rec) {
  const cur = get('schlittle.record.' + trackId, null);
  if (!cur || rec.t < cur.t) { set('schlittle.record.' + trackId, rec); return true; }
  return false;
}

// ---------- Trophäen ----------
export const TROPHIES = [
  { id: 'first', name: 'Erste Fahrt', desc: 'Einen Lauf ins Ziel gebracht' },
  { id: 'clean', name: 'Saubere Sache', desc: 'Ein Lauf ohne Bande und ohne Kippen' },
  { id: 'rocket', name: 'Startrakete', desc: 'Startzeit unter 4,78 s' },
  { id: 'aero', name: 'Kopf runter', desc: '20 Sekunden Aero in einem Lauf' },
  { id: 'banden', name: 'Bandenküsser', desc: '10 Bandenkontakte in einem Lauf' },
  { id: 'record', name: 'Bahnrekord', desc: 'Den Bahnrekord geholt' },
  { id: 'krimi', name: 'Hundertstel-Krimi', desc: 'Genau 0,01 s hinter dem Bahnrekord' },
  { id: 'schnaps', name: 'Schnapszeit', desc: 'Exakt 55,55 s', hidden: true },
  { id: 'night', name: 'Nachtfahrt', desc: 'Zwischen 2 und 4 Uhr ins Ziel', hidden: true },
  { id: 'splat', name: 'Bauchklatscher', desc: 'Einen echten Unfall gebaut', hidden: true },
  { id: 'saint', name: 'Eisheiliger', desc: '100 Läufe gestartet' },
];
export const getTrophies = () => get('schlittle.trophies', {});
export function unlock(id) {
  const t = getTrophies();
  if (t[id]) return false;
  t[id] = Date.now(); set('schlittle.trophies', t);
  return true;
}
export function countStart() { const n = get('schlittle.starts', 0) + 1; set('schlittle.starts', n); return n; }
