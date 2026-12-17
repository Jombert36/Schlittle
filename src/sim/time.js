// Wochen- und Saisonlogik, alles in Wiener Zeit (Europe/Vienna)
const TZ = 'Europe/Vienna';
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short',
});

export function viennaParts(ms = Date.now()) {
  const p = {};
  for (const { type, value } of fmt.formatToParts(new Date(ms))) p[type] = value;
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second, wd };
}

// Offset Wien gegenüber UTC in ms für einen Zeitpunkt
function viennaOffset(ms) {
  const p = viennaParts(ms);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// UTC-Zeitstempel für eine Wiener Ortszeit
export function viennaToUtc(y, m, d, h = 0, min = 0) {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let ms = guess - viennaOffset(guess);
  ms = guess - viennaOffset(ms);
  return ms;
}

const pad = (n) => String(n).padStart(2, '0');

// ISO-Kalenderwoche einer zivilen (UTC-normalisierten) Montagsdatums
function isoWeek(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day + 3); // Donnerstag
  const wy = date.getUTCFullYear();
  const firstThu = new Date(Date.UTC(wy, 0, 4));
  const w = 1 + Math.round(((date - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return { wy, w };
}

export function weekOf(ms = Date.now()) {
  const p = viennaParts(ms);
  const monday = new Date(Date.UTC(p.y, p.m - 1, p.d - p.wd));
  return weekFromMonday(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
}

function weekFromMonday(y, m, d) {
  const { wy, w } = isoWeek(y, m, d);
  const id = `${wy}-W${pad(w)}`;
  const start = viennaToUtc(y, m, d);
  const nm = new Date(Date.UTC(y, m - 1, d + 7));
  const end = viennaToUtc(nm.getUTCFullYear(), nm.getUTCMonth() + 1, nm.getUTCDate());
  const season = m >= 7 ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`;
  return { id, number: w, year: wy, monday: `${y}-${pad(m)}-${pad(d)}`, start, end, season };
}

export function weekById(id) {
  const [wyS, wS] = id.split('-W');
  const wy = +wyS, w = +wS;
  const jan4 = new Date(Date.UTC(wy, 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (w - 1) * 7);
  return weekFromMonday(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
}

// Saison läuft von der ersten Juliwoche bis Ende Juni ("2026-27")
export function seasonLabel(season) {
  const [a, b] = season.split('-');
  return `Saison ${a}/${b}`;
}

// Alle Wochen der Saison bis einschließlich der aktuellen
export function seasonWeeksUntil(week) {
  const out = [];
  let cur = week;
  while (cur.season === week.season) {
    out.unshift(cur);
    cur = weekOf(cur.start - 3 * 86400000);
    if (out.length > 60) break;
  }
  return out;
}
