// Trophäen wie bei Aufwindle: jede gibt es einmal, manche sind versteckt, nicht rückwirkend.
import * as backend from './backend.js';
import { viennaParts, weekOf, seasonWeeksUntil } from '../sim/time.js';

export const TROPHY_START_WEEK = '2026-W52'; // Wochen-Trophäen werden erst ab dieser Woche gewertet

export const TROPHIES = [
  // Erfolge
  { id: 'wochensieg', name: 'Wochensieger', desc: 'Eine Woche gewinnen', icon: '🥇' },
  { id: 'stockerl', name: 'Stockerl', desc: 'Eine Woche unter den Top 3 beenden', icon: '🏅' },
  { id: 'blech', name: 'Blech', desc: 'Eine Woche genau auf Platz 4 beenden', icon: '🥫', hidden: true },
  { id: 'weltcup', name: 'Weltcupsieger', desc: 'Den Gesamtweltcup einer Saison gewinnen', icon: '🏆' },
  { id: 'record', name: 'Bahnrekord', desc: 'Den Bahnrekord holen', icon: '⏱️' },
  // Meilensteine
  { id: 'first', name: 'Erste Fahrt', desc: 'Einen Lauf ins Ziel bringen', icon: '🐣' },
  { id: 'clean', name: 'Saubere Sache', desc: 'Ein Lauf ohne Bande und ohne Kippen', icon: '✨' },
  { id: 'rocket', name: 'Startrakete', desc: 'Startzeit unter 5,20 s (perfekt angeschoben)', icon: '🚀' },
  { id: 'aero', name: 'Kopf runter', desc: '20 Sekunden Aero in einem Lauf', icon: '🥶' },
  { id: 'saint', name: 'Eisheiliger', desc: '100 Läufe', icon: '😇' },
  { id: 'lauf1000', name: 'Eisfresser', desc: '1000 Läufe', icon: '🦖' },
  { id: 'stammgast', name: 'Stammgast', desc: '10 Wochen am Stück mitfahren', icon: '🍺' },
  // Lustige und versteckte
  { id: 'banden', name: 'Bandenküsser', desc: '10 Bandenkontakte in einem Lauf', icon: '💋', hidden: true },
  { id: 'krimi', name: 'Hundertstel-Krimi', desc: 'Genau 0,01 s hinter dem Bahnrekord', icon: '🤏', hidden: true },
  { id: 'schnaps', name: 'Schnapszeit', desc: 'Exakt 55,55 s', icon: '🥃', hidden: true },
  { id: 'dejavu', name: 'Déjà-vu', desc: 'Zweimal hintereinander exakt dieselbe Zeit', icon: '🔁', hidden: true },
  { id: 'night', name: 'Nachtfahrt', desc: 'Zwischen 2 und 4 Uhr ins Ziel', icon: '🦉', hidden: true },
  { id: 'frueh', name: 'Frühaufsteher', desc: 'Zwischen 5 und 6 Uhr ins Ziel', icon: '🐓', hidden: true },
  { id: 'splat', name: 'Bauchklatscher', desc: 'Einen echten Unfall bauen', icon: '🩸', hidden: true },
  { id: 'bruchpilot', name: 'Bruchpilot', desc: '5 Unfälle an einem Tag', icon: '🩼', hidden: true },
  { id: 'nieaufgeben', name: 'Nie aufgeben', desc: '50 Läufe an einem Tag', icon: '🔥', hidden: true },
];
export const TROPHY_BY_ID = Object.fromEntries(TROPHIES.map((t) => [t.id, t]));

let doc = null;
export async function myTrophies(force = false) { if (!doc || force) doc = await backend.getTrophies(); return doc; }
export function resetTrophyCache() { doc = null; }
function award(d, ids, out) { for (const id of ids) if (!d.got[id]) { d.got[id] = Date.now(); out.push(TROPHY_BY_ID[id]); } }

// nach jedem Lauf (Ziel oder Unfall). Gibt neu gewonnene Trophäen zurück.
export async function afterRun({ time, crashed, splits, bande, tips, aeroT, record, newRecord }) {
  const d = await myTrophies();
  const c = d.c, out = [], ids = [];
  const vp = viennaParts(), today = `${vp.y}-${vp.m}-${vp.d}`;
  if (c.day !== today) { c.day = today; c.dayRuns = 0; c.dayCrashes = 0; }
  c.runs = (c.runs || 0) + 1; c.dayRuns++;
  if (c.runs >= 100) ids.push('saint');
  if (c.runs >= 1000) ids.push('lauf1000');
  if (c.dayRuns >= 50) ids.push('nieaufgeben');
  if (crashed) {
    c.dayCrashes++; ids.push('splat');
    if (c.dayCrashes >= 5) ids.push('bruchpilot');
  } else {
    const t2 = Math.round(time * 100) / 100;
    ids.push('first');
    if (bande === 0 && tips === 0) ids.push('clean');
    if (splits?.[0] != null && splits[0] < 5.2) ids.push('rocket');
    if (aeroT >= 20) ids.push('aero');
    if (bande >= 10) ids.push('banden');
    if (Math.abs(t2 - 55.55) < 0.001) ids.push('schnaps');
    if (c.lastTime === t2) ids.push('dejavu');
    if (record && !newRecord && Math.abs(t2 - Math.round(record.time * 100) / 100 - 0.01) < 0.001) ids.push('krimi');
    if (newRecord) ids.push('record');
    if (vp.h >= 2 && vp.h < 4) ids.push('night');
    if (vp.h === 5) ids.push('frueh');
    c.lastTime = t2;
  }
  award(d, ids, out);
  await backend.saveTrophies(d).catch(console.error);
  return out;
}

// beim Öffnen des Menüs: abgeschlossene Woche und Saison auswerten (höchstens einmal pro Woche)
export async function checkFinished(week) {
  const prev = weekOf(week.start - 3 * 86400000);
  if (prev.id < TROPHY_START_WEEK) return [];
  const d = await myTrophies();
  const c = d.c, out = [], ids = [];
  if (c.checkedWeek === prev.id) return [];
  const board = await backend.getBoard(prev.id, 10).catch(() => null);
  if (!board) return [];
  const me = board.find((r) => backend.isMe(r));
  if (me && me.rank === 1) ids.push('wochensieg');
  if (me && me.rank <= 3) ids.push('stockerl');
  if (me && me.rank === 4) ids.push('blech');
  const have = new Set((await backend.getMyResults().catch(() => [])).map((r) => r.weekId));
  let streak = 0, w = prev;
  while (w.id >= TROPHY_START_WEEK && have.has(w.id) && streak < 10) { streak++; w = weekOf(w.start - 3 * 86400000); }
  if (streak >= 10) ids.push('stammgast');
  if (prev.season !== week.season) {
    const st = await backend.getSeasonStandings(seasonWeeksUntil(prev), prev.id).catch(() => []);
    if (st.find((r) => backend.isMe(r))?.rank === 1) ids.push('weltcup');
  }
  c.checkedWeek = prev.id;
  award(d, ids, out);
  await backend.saveTrophies(d).catch(console.error);
  return out;
}
