// Sonnenstand für Wien (vereinfachte astronomische Formeln, Genauigkeit ~1°)
const RAD = Math.PI / 180;
export const VIENNA = { lat: 48.2082, lon: 16.3738 };

export function sunPosition(date, lat = VIENNA.lat, lon = VIENNA.lon) {
  const d = date.getTime() / 86400000 - 10957.5; // Tage seit J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
  const H = (gmst * 15 + lon) * RAD - ra;
  const la = lat * RAD;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(H));
  return { alt, az }; // az: von Norden im Uhrzeigersinn
}

// Testhilfe: ?h=12 setzt die Wiener Uhrzeit auf 12 Uhr (heute)
export function viennaDate() {
  const now = new Date();
  const h = new URLSearchParams(location.search).get('h');
  if (h == null) return now;
  const vh = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', hour: 'numeric', hourCycle: 'h23' }).format(now);
  const off = ((vh - now.getUTCHours()) + 24) % 24;
  const d = new Date(now);
  d.setUTCHours(Math.floor(+h) - off, (+h % 1) * 60, 0, 0);
  return d;
}
