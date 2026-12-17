import '@fontsource/bebas-neue';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './ui/style.css';
import { buildTrack, sample, trackIdForWeek, TRACKS } from './sim/track.js';
import { createRider, step, computeIdeal, botInput, idealInterval, JUMP_MIN, JUMP_IDEAL, LINE_TOL } from './sim/physics.js';
import { createScene } from './game/scene.js';
import { createAudio } from './game/audio.js';
import * as backend from './game/backend.js';
import * as trophies from './game/trophies.js';
import { weekOf, viennaParts, seasonWeeksUntil, seasonLabel } from './sim/time.js';

const params0 = new URLSearchParams(location.search);
// Bahn der Woche (Testhilfe ?track=id nur außerhalb der Live-Version)
const TRACK_ID = import.meta.env.MODE !== 'production' && TRACKS[params0.get('track')] ? params0.get('track') : trackIdForWeek(weekOf());
const T = buildTrack(TRACK_ID);
computeIdeal(T);
const TRACK_INFO = { name: T.name };
const view = createScene(document.getElementById('c'), T);
const audio = createAudio();
const params = new URLSearchParams(location.search);
const BOT = params.has('bot');
const X = +params.get('x') || 1; // Testhilfe: Zeitraffer
const CRASH = +params.get('crash') || 0;
const $ = id => document.getElementById(id);
const fmt = (t, d = 2) => t.toFixed(d).replace('.', ',');
const fmtDiff = d => (d < 0 ? '−' : '+') + fmt(Math.abs(d));

// ---------- Speicher (nur lokal im Prototyp) ----------
const KEY = 'schlittle.runs.v2';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const save = runs => { try { localStorage.setItem(KEY, JSON.stringify(runs)); } catch { /* egal */ } };
let runs = load();
const myRuns = () => runs.filter(r => (r.track || 'gletscherle-2') === TRACK_ID);
const best = () => myRuns().reduce((b, r) => (!b || r.t < b.t ? r : b), null);

// ---------- Replays / Ghosts ----------
const FRAME = 0.05;
function record(r, rec) {
  if (r.state === 'ready') return;
  while (rec.length * FRAME <= r.runT) rec.push([+r.s.toFixed(2), +r.phi.toFixed(3), r.state === 'push' ? 1 : 0]);
}
function frameAt(rec, t) {
  if (!rec || !rec.length) return null;
  const f = t / FRAME, i = Math.floor(f);
  if (i >= rec.length - 1) return rec[rec.length - 1];
  const a = rec[i], b = rec[i + 1], k = f - i;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2]];
}
// Bahnrekord-Ghost: bis es eine globale Rangliste gibt, fährt der Autopilot vor
const recordGhost = (() => {
  const g = createRider(), gi = { u: 0, step: false, jump: false }, gev = [], rec = [];
  let next = 0;
  for (let k = 0; k < 240 * 120 && g.result == null; k++) {
    if ((g.state === 'ready' || g.state === 'push') && g.age >= next) { gi.step = true; next = g.age + idealInterval(g.v); }
    if (g.state === 'push' && g.s > JUMP_IDEAL + 2) gi.jump = true;
    gi.u = botInput(g, T);
    step(g, T, gi, 1 / 240, gev);
    record(g, rec);
  }
  return { t: g.result, rec, name: 'Bahnrekord' };
})();

// ---------- Menü + Systeme (wie Aufwindle) ----------
const esc = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { week: weekOf(), board: [], myBest: null, record: null, ownGhost: null, name: (localStorage.getItem('schlittle.name') || '').replace(/^"|"$/g, '') };
const weekLabel = (w = S.week) => { const a = new Date(w.start), b = new Date(w.end - 864e5), f = d => new Intl.DateTimeFormat('de-AT', { timeZone: 'Europe/Vienna', day: 'numeric', month: 'numeric' }).format(d); return `KW ${w.number} · ${f(a)}–${f(b)}`; };
// Bahnrekord: global gespeichert, solange keiner existiert fährt der Autopilot die Vorgabe
// Bahnrekord nur von echten Fahrern (kein Autopilot mehr). Noch keiner: t = Infinity, kein Gold-Geist
const currentRecord = () => S.record ? { t: S.record.time, name: S.record.name, rec: S.record.rec, uid: S.record.uid } : { t: Infinity, name: '–', rec: null };
const fmtT = t => (Number.isFinite(t) ? fmt(t) : '–');
function toast(html, dur = 2.6) { const t = $('toast'); t.innerHTML = html; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, dur * 1000); }
function trophyToasts(list) { list.forEach((tr, i) => setTimeout(() => { toast(`<span class="ti">${tr.icon}</span>Neue Trophäe<b>${esc(tr.name)}</b><small>${esc(tr.desc)}</small>`, 3.4); audio.split?.(true); }, 500 + i * 3600)); }
function cabinetHtml(doc, own) {
  const got = doc.got || {}, n = trophies.TROPHIES.filter(t => got[t.id]).length;
  const list = own ? trophies.TROPHIES : trophies.TROPHIES.filter(t => got[t.id] || !t.hidden);
  const d = ts => new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'numeric', year: '2-digit' }).format(new Date(ts));
  return `<div class="tsub">${n} von ${trophies.TROPHIES.length}</div><div id="trophyGrid">` + list.map(t => {
    const g = got[t.id], hide = t.hidden && !g;
    return `<div class="tro${g ? ' got' : ''}"><i>${hide ? '?' : t.icon}</i><b>${hide ? '???' : esc(t.name)}</b><span>${hide ? 'Versteckte Trophäe' : esc(t.desc)}</span>${g ? `<em>${d(g)}</em>` : ''}</div>`;
  }).join('') + '</div>';
}
// großes Fenster für Trophäen, Weltcup, Statistik
function panel(title, sub, tabs = '') {
  $('panel').hidden = false;
  $('panelBox').innerHTML = `<div class="rh">${title}</div>${sub ? `<div class="psub">${sub}</div>` : ''}<div class="ptabs">${tabs}<button class="sb" id="pclose">Zurück <kbd>Esc</kbd></button></div><div id="pbody" class="pbody muted">Lade …</div>`;
  $('pclose').onclick = closePanel;
  return $('pbody');
}
const closePanel = () => { $('panel').hidden = true; panelKind = null; };
let panelKind = null;
async function showTrophies(name = S.name) {
  const own = backend.isMe({ name });
  panelKind = 'trophies';
  const body = panel(own ? 'Deine Trophäen' : esc(name), own ? 'Jede Trophäe gibt es einmal. Versteckte musst du erst finden.' : 'Trophäen');
  try { const doc = own ? await trophies.myTrophies(true) : await backend.getTrophies(name); body.classList.remove('muted'); body.innerHTML = own || Object.keys(doc.got || {}).length ? cabinetHtml(doc, own) : 'Noch keine Trophäen.'; }
  catch (e) { console.error(e); body.textContent = 'Konnte nicht geladen werden. Internet weg?'; }
}
const nameLinks = el => el.querySelectorAll('[data-n]').forEach(a => { a.onclick = ev2 => { ev2.preventDefault(); showTrophies(a.dataset.n); }; });
async function showBoard(tab = 'week') {
  panelKind = 'board';
  const tabs = `<button class="sb${tab === 'week' ? ' on' : ''}" data-t="week">Woche <kbd>L</kbd></button><button class="sb${tab === 'season' ? ' on' : ''}" data-t="season">Weltcup <kbd>W</kbd></button>`;
  const body = panel(tab === 'week' ? 'Rangliste · ' + esc(TRACK_INFO.name) : 'Gesamtweltcup · ' + seasonLabel(S.week.season),
    tab === 'week' ? weekLabel() + ' · schnellste Zeit zählt · Top 30 bekommen Weltcup-Punkte' : 'Weltcup-Punkte der Top 30 jeder Woche, laufende Woche vorläufig', tabs);
  $('panelBox').querySelectorAll('[data-t]').forEach(b => { b.onclick = () => showBoard(b.dataset.t); });
  try {
    let html;
    if (tab === 'week') {
      const rows = S.board = await backend.getBoard(S.week.id, 100);
      html = rows.length ? `<table><thead><tr><th>#</th><th>Name</th><th class="num">Startzeit</th><th class="num">Zeit</th><th class="num">Rückstand</th><th class="num">Punkte</th></tr></thead><tbody>${rows.map(x => `<tr class="${backend.isMe(x) ? 'me' : ''}"><td>${x.rank}</td><td><a href="#" data-n="${esc(x.name)}">${esc(x.name)}</a>${x.demo ? ' <span class="bt">Demo</span>' : ''}</td><td class="num">${x.splits?.[0] != null ? fmt(x.splits[0]) : '–'}</td><td class="num"><b>${fmt(x.time)}</b></td><td class="num">${x.rank > 1 ? '+' + fmt(x.time - rows[0].time) : ''}</td><td class="num">${x.wc || ''}</td></tr>`).join('')}</tbody></table>` : 'Noch keine Zeiten diese Woche.';
    } else {
      const rows = await backend.getSeasonStandings(seasonWeeksUntil(S.week), S.week.id);
      html = rows.length ? `<table><thead><tr><th>#</th><th>Name</th><th class="num">Siege</th><th class="num">Punkteränge</th><th class="num">Punkte</th></tr></thead><tbody>${rows.map(x => `<tr class="${backend.isMe(x) ? 'me' : ''}"><td>${x.rank}</td><td><a href="#" data-n="${esc(x.name)}">${esc(x.name)}</a></td><td class="num">${x.wins}</td><td class="num">${x.starts}</td><td class="num"><b>${x.points}</b></td></tr>`).join('')}</tbody></table>` : 'Noch keine Punkte in dieser Saison.';
    }
    if (panelKind !== 'board') return;
    body.classList.remove('muted'); body.innerHTML = html; nameLinks(body);
  } catch (e) { console.error(e); body.textContent = 'Konnte nicht geladen werden. Internet weg?'; }
}
async function showStats() {
  panelKind = 'stats';
  const body = panel('Deine Statistik · ' + seasonLabel(S.week.season), esc(S.name));
  try {
    const all = await backend.getMyResults();
    const mine = all.filter(x => x.season === S.week.season).sort((a, b) => (a.weekId < b.weekId ? 1 : -1));
    for (const x of mine) { x.rank = await backend.rankOf(x.weekId, x.time); x.wc = backend.wcPoints(x.rank); }
    const st = await backend.getSeasonStandings(seasonWeeksUntil(S.week), S.week.id);
    const doc = await trophies.myTrophies(true).catch(() => null);
    if (panelKind !== 'stats') return;
    const me = st.find(x => backend.isMe(x)), rec = currentRecord(), cnt = f => mine.filter(f).length;
    const bestT = mine.length ? mine.reduce((a, b) => (b.time < a.time ? b : a)) : null;
    body.classList.remove('muted');
    body.innerHTML = `<div class="facts">
      <div class="fact"><b>${me ? me.rank + '.' : '–'}</b>im Weltcup</div>
      <div class="fact"><b>${mine.reduce((a, x) => a + x.wc, 0)}</b>WC-Punkte</div>
      <div class="fact"><b>${cnt(x => x.rank === 1)}</b>Siege</div>
      <div class="fact"><b>${cnt(x => x.rank <= 3)}</b>Podestplätze</div>
      <div class="fact"><b>${cnt(x => x.rank <= 10)}</b>Top 10</div>
      <div class="fact"><b>${backend.isMe(rec) ? 1 : 0}</b>Bahnrekorde</div>
      <div class="fact"><b>${mine.length}</b>Wochen gefahren</div>
      <div class="fact"><b>${doc?.c?.runs || 0}</b>Läufe gesamt</div>
      <div class="fact"><b>${bestT ? fmt(bestT.time) : '–'}</b>Beste Zeit</div>
    </div>` + (mine.length ? `<table><thead><tr><th>KW</th><th>Bahn</th><th class="num">Zeit</th><th class="num">Rang</th><th class="num">WC</th></tr></thead><tbody>${mine.map(x => `<tr><td>${esc(x.weekId.split('-W')[1])}</td><td>${esc(x.trackName || TRACK_INFO.name)}</td><td class="num">${fmt(x.time)}</td><td class="num">${x.rank}</td><td class="num">${x.wc || ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Noch keine Zeiten in dieser Saison.</p>');
  } catch (e) { console.error(e); body.textContent = 'Konnte nicht geladen werden.'; }
}
function openModal(id) { $(id).hidden = false; if (id === 'nameModal') { $('nameInput').value = S.name; setTimeout(() => $('nameInput').focus(), 30); } }
const modalOpen = () => !$('nameModal').hidden || !$('panel').hidden;
async function saveName() {
  const n = $('nameInput').value.trim().slice(0, 24);
  if (!n) { $('nameInput').focus(); return; }
  S.name = n; localStorage.setItem('schlittle.name', n);
  $('nameModal').hidden = true; $('hudName').textContent = n;
  trophies.resetTrophyCache();
  await backend.renameMe(S.week.id, n).catch(console.error);
  refresh();
}
function shareText() {
  const me = S.myBest, row = S.board.find(x => backend.isMe(x));
  const spr = ['Bist du schneller als ich?', 'Kopf voraus und durch!', 'Trau dich in den Eiskanal.', 'Mach mir das nach.'];
  const line = me ? `\n🏔 ${fmt(me.time)} s${row ? ` · Platz ${row.rank}` : ''} im „${TRACK_INFO.name}“ (KW ${S.week.number})` : '';
  const recLine = S.record && backend.isMe(S.record) ? `\n🏆 Bahnrekord: ${fmt(S.record.time)} s` : '';
  return `🏆 ${spr[(Math.random() * spr.length) | 0]}${line}${recLine}\n👉 ${SITE}`;
}
const SITE = /^https?:\/\/[^/]*\.(web|firebase)app/.test(location.origin) ? location.origin + '/' : 'https://schlittle.web.app';
async function share() {
  const text = shareText();
  if (coarseOnly && navigator.share) { try { await navigator.share({ title: 'Schlittle', text }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Kopiert – jetzt einfügen und verschicken'); }
  catch { toast('Kopieren ging nicht. Text: ' + esc(text).replace(/\n/g, ' ')); }
}
// Rangliste, eigene Bestzeit, Rekord und eigenen Ghost neu laden
async function refresh() {
  try {
    const [board, mine, rec] = await Promise.all([backend.getBoard(S.week.id, 100), backend.getMyResult(S.week.id), backend.getTrackRecord(TRACK_ID)]);
    S.board = board; S.myBest = mine; S.record = rec;
    const local = best();
    if (mine && (!local?.rec || local.t > mine.time + 0.005) && (!S.ownGhost || S.ownGhost.time > mine.time)) S.ownGhost = await backend.getMyGhost(S.week.id).catch(() => null);
  } catch (e) { console.error(e); toast('Verbindung zur Rangliste fehlgeschlagen'); }
  if (mode === 'menu') renderMenu();
}
let trophyCheckAt = 0;
function maybeCheckTrophies() {
  if (!S.name || Date.now() - trophyCheckAt < 10 * 60 * 1000) return;
  trophyCheckAt = Date.now();
  trophies.checkFinished(S.week).then(trophyToasts).catch(console.error);
}
function renderMenu() {
  $('weekLabel').textContent = weekLabel();
  $('trackName').textContent = TRACK_INFO.name;
  let curves = 0, inC = false;
  for (let i = 0; i < T.n; i++) { const c = Math.sign(Math.abs(T.kappa[i]) > 0.004 ? T.kappa[i] : 0); if (c && c !== inC) curves++; inC = c; }
  const drop = T.py[0] - T.py[Math.round(T.finishS / 0.5)];
  $('trackInfo').textContent = `${Math.round(T.finishS).toLocaleString('de-AT')} m · ${curves} Kurven · ${Math.round(drop)} m Gefälle`;
  $('pills').innerHTML = `<span>Läufe <b>${myRuns().length}</b></span>`;
  const rows = S.board.slice(0, 10), me = S.board.find(x => backend.isMe(x));
  if (me && !rows.includes(me)) rows.push(me);
  $('boardInfo').textContent = `${S.board.length} Fahrer · noch ${untilEnd()}`;
  $('runs').innerHTML = rows.length ? rows.map(x => `<div class="run${backend.isMe(x) ? ' me' : ''}"><span class="p">${x.rank}</span><span><a href="#" class="nm2" data-n="${esc(x.name)}">${esc(x.name)}</a>${x.demo ? '<span class="bt">Demo</span>' : ''}</span><span>${fmt(x.time)}</span><span>${x.wc || ''}</span></div>`).join('') : '<div class="run empty">Noch keine Zeiten diese Woche. Fahr die erste!</div>';
  nameLinks($('runs'));
  const rec = currentRecord();
  $('recTime').textContent = Number.isFinite(rec.t) ? fmt(rec.t) + ' s' : 'noch offen';
  $('recName').textContent = rec.name;
  $('myBestText').textContent = S.myBest ? `Dein Bestes: ${fmt(S.myBest.time)} s · Rang ${me?.rank ?? '–'} · ${me?.wc || 0} Punkte` : 'Noch keine Zeit diese Woche';
  $('shareBtn').hidden = !S.myBest;
  $('footName').textContent = S.name || '–';
  $('modeInfo').textContent = backend.ONLINE ? 'Online-Rangliste' : 'Testmodus: Rangliste mit Demo-Fahrern, nur lokal';
  $('soundBtn').innerHTML = `Ton ${audio.muted ? 'an' : 'aus'} <kbd>M</kbd>`;
  maybeCheckTrophies();
  fitMenu();
}
// Menü passt sich jeder Fenstergröße an: alles inkl. Start-Knopf ohne Scrollen sichtbar
const menuIn = (() => { const m = $('menu'), d = document.createElement('div'); d.id = 'menuIn'; while (m.firstChild) d.appendChild(m.firstChild); m.appendChild(d); return d; })();
function fitMenu() {
  if ($('menu').hidden) return;
  menuIn.style.zoom = 1;
  const z = Math.max(0.45, Math.min(1.3, (innerHeight - 24) / menuIn.scrollHeight, (innerWidth - 24) / Math.max(menuIn.scrollWidth, 900)));
  menuIn.style.zoom = z.toFixed(3);
}
addEventListener('resize', fitMenu);
function untilEnd() {
  const ms = S.week.end - Date.now(), d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24;
  return d > 0 ? `${d} T ${h} Std` : `${h} Std ${Math.floor(ms / 6e4) % 60} Min`;
}
const coarseOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
$('touchHint').hidden = !coarseOnly;

// ---------- Spielzustand ----------
let showGhosts = localStorage.getItem('schlittle.ghosts') !== '0';
let mode = 'menu', r = null, ev = [], keys = {}, inp = { u: 0, step: false, jump: false }, endTimer = 0, promptT = 0, rideT = 0;
let beatNext = 0, beatLast = -1, recGhostRec = null;
let bannerT = 0, splitT = 0, rqT = 0, liveIdx = 0, refRun = null, curRec = [];
const arcPt = a => `${(90 * Math.sin(a)).toFixed(1)} ${(90 * Math.cos(a)).toFixed(1)}`;
const arc = (a0, a1) => `M ${arcPt(a0)} A 90 90 0 ${a1 - a0 > Math.PI ? 1 : 0} 0 ${arcPt(a1)}`;

function startRun() {
  if (MOBILE) return;
  if (!S.name) { openModal('nameModal'); return; }
  if (trackIdForWeek(weekOf()) !== TRACK_ID && !params.has('track')) { location.reload(); return; } // neue Bahn
  if (weekOf().id !== S.week.id) { S.week = weekOf(); S.board = []; S.myBest = null; S.ownGhost = null; refresh(); } // neue Woche
  closePanel(); slowT = 0; slowDone = false; simAcc = 0; $('recBanner').hidden = true;
  audio.init();
  $('hudName').textContent = S.name;
  $('ghostChip').classList.toggle('off', !showGhosts); $('ghostInfo').style.opacity = showGhosts ? 1 : 0.35;
  recGhostRec = currentRecord().rec;
  r = createRider(); ev = []; inp = { u: 0, step: false, jump: false };
  view.reset(); mode = 'run'; endTimer = 0; rideT = 0;
  $('menu').hidden = true; $('result').hidden = true; $('hud').hidden = false;
  $('split').hidden = true; $('banner').hidden = true; $('live').hidden = true; liveIdx = 0; beatNext = 1e9; beatLast = -1; refRun = best(); curRec = []; view.hideGhosts();
  if (S.ownGhost && (!refRun?.rec || S.ownGhost.time < refRun.t - 0.005)) refRun = { t: S.ownGhost.time, rec: S.ownGhost.rec, splits: S.myBest?.splits, trace: null };
  // hältst du selbst den Rekord, ist dein Bestes derselbe Lauf: nur ein (lila) Rekord-Geist
  if (backend.isMe(currentRecord())) refRun = refRun ? { ...refRun, rec: null } : null;
  const own = refRun?.rec ? refRun : null;
  $('ghostInfo').innerHTML = (recGhostRec ? `<span class="gk rec"></span>Bahnrekord ${fmt(currentRecord().t)}` : '') + (own ? `<span class="gk own"></span>Deine Bestzeit ${fmt(own.t)}` : '');
  $('ghostInfo').hidden = !recGhostRec && !own;
  if (params.get('s')) { r.s = +params.get('s'); r.state = 'ride'; r.v = 32; r.timing = true; r.splitIdx = T.splits.filter(x => x.s < r.s).length; r.splits = T.splits.slice(0, r.splitIdx).map(() => 0); } // Testhilfe
}
function toMenu() {
  mode = 'menu'; r = null;
  $('menu').hidden = false; $('result').hidden = true; $('hud').hidden = true;
  renderMenu();
}
function flash(color) {
  const e = $('edge'); e.style.setProperty('--edge', color);
  e.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => e.classList.remove('on')));
}
function banner(text, cls = '', dur = 1.6) { const b = $('banner'); b.textContent = text; b.className = cls; b.hidden = false; bannerT = dur; }

function showSplit(idx, t) {
  const b = best(), ref = b?.splits?.[idx];
  $('splitName').textContent = T.splits[idx].name;
  $('splitTime').textContent = fmt(t);
  const el = $('split');
  el.className = 'split';
  if (ref != null) {
    const d = t - ref; $('splitDiff').textContent = fmtDiff(d);
    el.classList.add(d < 0 ? 'good' : 'bad'); flash(d < 0 ? '#2ecc71' : '#e0362c'); audio.split(d < 0);
  } else { $('splitDiff').textContent = ''; audio.split(true); }
  el.hidden = false; splitT = 3.5;
}

// Zwischenzeiten aus einem Ghost (Frames alle 0,05 s ab erstem Schritt, Zeit läuft ab der Startlinie)
function splitsFromFrames(rec) {
  if (!rec?.length) return null;
  const tAt = s0 => { for (let k = 1; k < rec.length; k++) if (rec[k][0] >= s0) { const a = rec[k - 1][0], b2 = rec[k][0]; return (k - 1 + (s0 - a) / Math.max(1e-6, b2 - a)) * FRAME; } return null; };
  const t0 = tAt(T.startBeam); if (t0 == null) return null;
  const out = T.splits.map(x => { const t = tAt(x.s); return t == null ? null : t - t0; });
  return out.every(x => x != null) ? out : null;
}
function setResRec(name, t, wipe) {
  const el = $('resRec');
  const html = `<span class="rl">Bahnrekord</span><span class="rv">${Number.isFinite(t) ? fmt(t) + ' s' : 'noch offen'}</span><span class="rn">${esc(name)}</span>`;
  if (!wipe) { el.innerHTML = `<div class="rrin">${html}</div>`; return; }
  el.innerHTML = `<div class="rrin out">${el.querySelector('.rrin')?.innerHTML || ''}</div><div class="rrin in">${html}</div>`;
}
function celebrate(name, margin, before) {
  const g = $('recBanner');
  g.innerHTML = `<div class="k">Neuer Bahnrekord</div><div class="n">${esc(name)}</div><div class="d">${Number.isFinite(margin) ? `${fmt(margin)} s schneller als ${esc(before.name)}${margin < 0.05 ? ' · Hundertstel-Krimi!' : ''}` : 'Der allererste Bahnrekord!'}</div>`;
  g.hidden = false; g.classList.remove('show'); void g.offsetWidth; g.classList.add('show');
  clearTimeout(celebrate.h); celebrate.h = setTimeout(() => { g.hidden = true; }, 5200);
  view.fireworks(7); audio.celebrate(); flash('#ffffff'); $('banner').hidden = true; bannerT = 0;
  $('ghostInfo').innerHTML = `<span class="gk rec"></span>Bahnrekord ${fmt(r.result)} · ${esc(name)}`;
}
function finishRun() {
  const b = best();
  const recBefore = currentRecord();
  const run = { week: S.week.id, track: TRACK_ID, t: r.result, splits: r.splits.slice(), trace: r.trace.slice(), rec: curRec, bande: r.bande, tips: r.tips, at: Date.now() };
  const isBest = !b || run.t < b.t;
  runs.push(run); runs = runs.slice(-200);
  for (const x of runs) if (x !== best() && x.rec) delete x.rec; // nur die Bestzeit behält ihr Replay
  save(runs);
  const sorted = myRuns().sort((x, y) => x.t - y.t), rank = sorted.indexOf(run) + 1;
  banner(isBest ? 'Bestzeit!' : 'Im Ziel', isBest ? 'green' : 'ice', 2.5);
  flash(isBest ? '#2ecc71' : '#e0362c');
  audio.finish(isBest);
  $('resHead').textContent = isBest ? 'Neue Bestzeit' : 'Im Ziel';
  $('resHead').className = 'rh' + (isBest ? ' green' : '');
  $('resTime').textContent = fmt(run.t);
  $('resSub').textContent = (b ? (isBest ? `${fmtDiff(run.t - b.t)} auf deine alte Bestzeit` : `${fmtDiff(run.t - b.t)} auf deine Bestzeit · Lauf ${rank} von ${myRuns().length}`) : 'Erster Lauf auf dieser Bahn')
    + ` · Top ${fmt(r.vmax * 3.6, 1)} km/h`;
  // Sektoren: Zeit pro Sektor, Differenz zu deiner bisherigen Bestzeit und zum Bahnrekord
  const cuts = [0, ...run.splits, run.t];
  const toCuts = (sp, t) => (sp?.length === run.splits.length && t ? [0, ...sp, t] : null);
  const own = toCuts(b?.splits, b?.t), rec = toCuts(splitsFromFrames(recBefore.rec), recBefore.t);
  const secD = (ref, i) => (ref ? (cuts[i + 1] - cuts[i]) - (ref[i + 1] - ref[i]) : null);
  const dCell = d => `<span class="${d == null || Math.abs(d) < 0.005 ? '' : d < 0 ? 'g' : 'r'}">${d == null ? '–' : Math.abs(d) < 0.005 ? '±0,00' : fmtDiff(d)}</span>`;
  const sec = cuts.slice(1).map((c, i) => ({ t: c - cuts[i], dOwn: secD(own, i), dRec: secD(rec, i) }));
  const bestGain = own ? sec.reduce((m, x, i) => (x.dOwn < sec[m].dOwn ? i : m), 0) : -1;
  const names = ['Start', 'Sektor 2', 'Sektor 3', 'Sektor 4'];
  const rows = [`<span class="hd"></span><span class="hd">Zeit</span><span class="hd">Dein Bestes</span><span class="hd">Rekord</span>`];
  sec.forEach((x, i) => rows.push(`<span>${names[i]}${i === bestGain && x.dOwn < 0 ? ' <em class="gain">hier geholt</em>' : ''}</span><b>${fmt(x.t)}</b>${dCell(x.dOwn)}${dCell(x.dRec)}`));
  rows.push(`<span>Gesamt</span><b>${fmt(run.t)}</b>${dCell(b ? run.t - b.t : null)}${dCell(Number.isFinite(recBefore.t) ? run.t - recBefore.t : null)}`);
  rows.push(`<span>Bandenkontakte</span><b>${run.bande}</b><span></span><span></span>`);
  if (run.tips) rows.push(`<span>Gekippt</span><b>${run.tips}</b><span class="r">teuer</span><span></span>`);
  $('resSplits').innerHTML = rows.join('');
  endTimer = 1.8;
  const isRecord = run.t < recBefore.t - 0.0001, margin = recBefore.t - run.t;
  $('recShare').hidden = !isRecord; $('shareBtn2').hidden = isRecord;
  setResRec(isRecord ? recBefore.name : currentRecord().name, isRecord ? recBefore.t : currentRecord().t, false);
  if (isRecord) {
    endTimer = 5.4; // erst die Rekord-Show, danach das Ergebnisfenster
    celebrate(S.name, margin, recBefore);
    S.record = { time: +run.t.toFixed(2), name: S.name, rec: curRec.slice(), uid: backend.myUid() }; // ab sofort bist du der Rekord-Ghost
    setTimeout(() => setResRec(S.name, run.t, true), 5800);
  } else if (run.t - recBefore.t < 0.05) setTimeout(() => banner('Hundertstel-Krimi!', 'ice', 2.4), 900);
  // Online speichern: Wochenzeit (nur wenn schneller), Bahnrekord, Trophäen
  const frames = curRec.slice(), splits = run.splits.map(x => +x.toFixed(2)), time = +run.t.toFixed(2);
  (async () => {
    try {
      const res = await backend.submitResult({ weekId: S.week.id, season: S.week.season, track: TRACK_ID, trackName: TRACK_INFO.name, name: S.name, time, splits }, frames);
      if (res.improved) { S.myBest = { time, splits }; S.ownGhost = null; }
      let newRecord = false;
      if (time < recBefore.t) newRecord = await backend.submitRecord(TRACK_ID, S.name, time, S.week.id, frames);
      if (newRecord) S.record = { time, name: S.name, rec: frames, uid: backend.myUid() };
      trophyToasts(await trophies.afterRun({ time, crashed: false, splits, bande: run.bande, tips: run.tips, aeroT: r?.aeroTotal || 0, record: { time: recBefore.t }, newRecord }));
      S.board = await backend.getBoard(S.week.id, 100);
    } catch (e) { console.error(e); toast('Zeit konnte nicht gespeichert werden. Internet weg?'); }
  })();
}
function crashRun(why) {
  trophies.afterRun({ crashed: true }).then(trophyToasts).catch(console.error);
  banner('Unfall', '', 3);
  flash('#e0362c'); audio.crash();
  $('resHead').textContent = 'Unfall · nicht gewertet';
  $('resHead').className = 'rh red';
  $('resTime').textContent = 'DNF';
  $('resSub').textContent = why === 'abflug' ? `Mit ${fmt(r.v * 3.6, 0)} km/h viel zu schnell für die Kurve, über die Kante raus und ab ins Gelände. Die Sanitäter sind unterwegs.` : why === 'kippen' ? `Mit ${fmt(r.v * 3.6, 0)} km/h über die Kurvenkante gekracht. Die Sanitäter sind unterwegs.` : 'Volle Breitseite in die Bande. Die Sanitäter sind unterwegs.';
  $('resSplits').innerHTML = r.splits.map((t, i) => `<span>${T.splits[i].name}</span><b>${fmt(t)}</b><span></span><span></span>`).join('');
  endTimer = 3.2;
}

function handleEvents() {
  for (const e of ev) {
    switch (e.type) {
      case 'step':
        audio.step(e.q);
        { // Rückmeldung mit Abweichung in Sekunden, damit man versteht warum
          const off = e.dt != null ? ` <small>${fmt(Math.abs(e.dt))} s ${e.early ? 'zu früh' : 'zu spät'}</small>` : '';
          $('rq').innerHTML = r.steps === 1 ? '' : e.q > 0.85 ? 'Perfekt' : (e.q > 0.55 ? 'Gut' : e.early ? 'Zu früh' : 'Zu spät') + off;
        }
        rqT = 0.9;
        { const t = $('target'); t.classList.remove('hit', 'miss'); void t.offsetWidth; t.classList.add(e.q > 0.55 ? 'hit' : 'miss'); }
        break;
      case 'jump':
        audio.jump(e.q);
        banner(e.late ? 'Zu spät!' : e.q > 0.85 ? 'Perfekt drauf' : e.q > 0.5 ? 'Gut drauf' : 'Zu früh drauf', e.q > 0.85 ? 'green' : e.late ? '' : 'ice', 1.2);
        break;
      case 'split': showSplit(e.idx, e.t); break;
      case 'bande': audio.bande(e.imp); flash('#e0362c'); break;
      case 'tip': audio.tip(); flash('#e0362c'); banner(e.aero ? 'Mit Kopf unten gekippt!' : 'Gekippt!', '', 2.2); break;
      case 'recover': break;
      case 'crash': crashRun(e.why); break;
      case 'finish': finishRun(); break;
    }
  }
  ev.length = 0;
}

function updateGauge() {
  const g = $('gauge');
  const show = r.state === 'ride';
  g.hidden = !show;
  if (!show) return;
  const S = sample(T, r.s), ip = S.idealPhi, dev = r.phi - ip;
  const tr = arc(-S.limL, S.limR); $('gTrack').setAttribute('d', tr); $('gBack').setAttribute('d', tr);
  $('gZone').setAttribute('d', arc(ip - LINE_TOL, ip + LINE_TOL));
  const dot = $('gDot');
  dot.setAttribute('cx', (90 * Math.sin(r.phi)).toFixed(1)); dot.setAttribute('cy', (90 * Math.cos(r.phi)).toFixed(1));
  const a = Math.abs(dev), col = a < LINE_TOL ? '#2ecc71' : a < LINE_TOL * 2.2 ? '#f1c40f' : '#e0362c';
  dot.setAttribute('fill', col);
  let lbl = 'Auf Linie';
  if (a >= LINE_TOL) {
    if (Math.abs(ip) < 0.15) lbl = dev > 0 ? 'Zu weit rechts' : 'Zu weit links';
    else lbl = Math.abs(r.phi) > Math.abs(ip) ? 'Zu hoch' : 'Zu tief';
  }
  const l = $('gLabel'); l.textContent = lbl; l.style.color = col;
}
function updateLive() {
  const ref = refRun?.trace;
  if (!ref) return;
  while (liveIdx < r.trace.length) {
    const k = liveIdx++;
    if (ref[k] == null) continue;
    const d = r.trace[k] - ref[k], el = $('live');
    el.textContent = Math.abs(d) < 0.005 ? '±0,00' : fmtDiff(d); el.className = Math.abs(d) < 0.005 ? '' : d < 0 ? 'good' : 'bad'; el.hidden = false;
  }
}
function updateHud(dt) {
  updateLive();
  $('hudTime').textContent = fmt(r.result ?? r.t);
  $('hudSpeed').textContent = fmt(r.v * 3.6, 1);
  $('progFill').style.width = Math.min(100, r.s / T.finishS * 100) + '%';
  if ((bannerT -= dt) <= 0) $('banner').hidden = true;
  if ((splitT -= dt) <= 0) $('split').hidden = true;
  if ((rqT -= dt) <= 0) $('rq').textContent = '';
  const pr = $('prompt'), rh = $('rhythm');
  let txt = '', hot = false;
  if (r.state === 'ready') txt = '<kbd>Leertaste</kbd> im Takt drücken – anschieben!';
  else if (r.state === 'push') {
    if (r.s < JUMP_MIN) txt = '<kbd>Leertaste</kbd> genau, wenn der Ring den Kreis trifft (grün = perfekt)';
    else { hot = r.s >= JUMP_IDEAL; txt = hot ? 'Jetzt <kbd>↓</kbd> aufspringen!' : '<kbd>↓</kbd> Aufspringen – knapp vor der roten Startlinie ist ideal'; }
  } else if (r.state === 'ride' && rideT < 5) txt = rideT < 2 ? '<kbd>←</kbd> <kbd>→</kbd> lenken · Lila = Rekord-Ghost' : '<kbd>↑</kbd> = Aero: schneller – aber in Kurven drückt\'s dich dann höher';
  pr.hidden = !txt; if (txt && pr.innerHTML !== txt) pr.innerHTML = txt; pr.classList.toggle('hot', hot);
  rh.hidden = !(r.state === 'push' || r.state === 'ready');
  if (r.state === 'push') {
    const p = (r.age - r.lastStep) / idealInterval(r.v);
    // grün genau im Perfekt-Fenster; der Ring läuft weich durch den Kreis und verblasst danach
    const ring = $('ring'), now = Math.abs(p - 1) < 0.105;
    const e2 = Math.min(1, p), sc = p <= 1 ? 1 + (1 - e2) * (1 - e2) * 1.2 + (1 - e2) * 0.6 : Math.max(0.45, 1 - (p - 1) * 0.9);
    ring.style.transform = `scale(${sc.toFixed(3)})`;
    ring.style.opacity = p <= 1 ? Math.min(1, 0.35 + p) : Math.max(0.15, 1 - (p - 1) * 1.6);
    ring.classList.toggle('now', now);
    $('target').classList.toggle('now', now);
  }
}

function toggleGhosts() {
  showGhosts = !showGhosts; localStorage.setItem('schlittle.ghosts', showGhosts ? '1' : '0');
  $('ghostChip').classList.toggle('off', !showGhosts); $('ghostInfo').style.opacity = showGhosts ? 1 : 0.35;
  if (!showGhosts) view.hideGhosts();
  toast(showGhosts ? 'Geister an' : 'Geister aus', 1.2);
}
// ---------- Eingabe ----------
addEventListener('keydown', e => {
  const k = e.key;
  if (!$('nameModal').hidden) { if (k === 'Enter') saveName(); if (k === 'Escape' && S.name) $('nameModal').hidden = true; return; }
  if (!$('panel').hidden) {
    const kl = k.toLowerCase();
    if (k === 'Escape' || (kl === 'p' && panelKind === 'trophies') || (kl === 's' && panelKind === 'stats')) closePanel();
    else if (kl === 'l' || kl === 'w') showBoard(kl === 'l' ? 'week' : 'season');
    return;
  }
  audio.init();
  if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
  if (k === 'g' || k === 'G') { toggleGhosts(); return; }
  if (k === 'm' || k === 'M') { audio.toggle(); $('muteChip').classList.toggle('off', audio.muted); if (mode === 'menu') renderMenu(); return; }
  if (mode === 'menu') {
    if ((k === ' ' || k === 'Enter') && !e.repeat) startRun();
    if (k === 'h' || k === 'H') { $('help').hidden = !$('help').hidden; fitMenu(); }
    if (k === 'p' || k === 'P') showTrophies();
    if (k === 'l' || k === 'L') showBoard('week');
    if (k === 'w' || k === 'W') showBoard('season');
    if (k === 's' || k === 'S') showStats();
    if (k === 't' || k === 'T') share();
    return;
  }
  if (k === 'Escape') return toMenu();
  if (k === 'r' || k === 'R') return startRun();
  if (!$('result').hidden && (k === 'Enter' || k === ' ') && !e.repeat) return startRun();
  if (!$('result').hidden && (k === 't' || k === 'T')) return share();
  if (k === ' ' && !e.repeat) inp.step = true;
  if (k === 'ArrowDown' && !e.repeat) inp.jump = true;
  keys[k] = true;
});
addEventListener('keyup', e => { keys[e.key] = false; });
addEventListener('blur', () => { keys = {}; });
$('goBtn').onclick = startRun;
$('shareBtn').onclick = share; $('shareBtn2').onclick = share; $('recShare').onclick = share;
$('trophyBtn').onclick = () => showTrophies(); $('boardBtn').onclick = () => showBoard('week'); $('wcBtn').onclick = () => showBoard('season'); $('statsBtn').onclick = showStats;
$('nameOk').onclick = saveName;
$('renameLink').onclick = e => { e.preventDefault(); openModal('nameModal'); };
$('againBtn').onclick = startRun;
$('menuBtn').onclick = toMenu;
$('helpBtn').onclick = () => { $('help').hidden = !$('help').hidden; fitMenu(); };
$('soundBtn').onclick = () => { audio.init(); audio.toggle(); renderMenu(); };

// ---------- Schleife ----------
let last = performance.now(), time = 0, botNext = 0, simAcc = 0, slowT = 0, slowDone = false;
const DT = 1 / 240;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
  if (mode === 'run' && r) {
    const target = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
    // Zeitlupe kurz vor dem Ziel, wenn ein Bahnrekord drin sein könnte
    if (r.state === 'ride' && r.s > T.finishS - 22 && r.s < T.finishS && !slowDone) {
      const proj = r.t + (T.finishS - r.s) / Math.max(1, r.v);
      if (Number.isFinite(currentRecord().t) && proj < currentRecord().t + 0.15) slowT = 1;
    }
    if (slowT > 0 && r.result != null) { slowT -= dt * 1.4; if (slowT <= 0) slowDone = true; }
    const scale = slowT > 0 ? 0.22 : 1;
    simAcc += dt * X * scale;
    const n = Math.floor(simAcc / DT); simAcc -= n * DT;
    for (let i = 0; i < n; i++) {
      if (BOT) {
        if ((r.state === 'ready' || r.state === 'push') && r.age >= botNext) { inp.step = true; botNext = r.age + idealInterval(r.v); }
        if (r.state === 'push' && r.s > JUMP_IDEAL + 2) inp.jump = true;
        inp.u = CRASH && r.s > Math.abs(CRASH) ? Math.sign(CRASH) : botInput(r, T, +params.get('skill') || 1);
      } else {
        inp.u += Math.max(-7 * DT, Math.min(7 * DT, target - inp.u));
        inp.aero = !!keys.ArrowUp;
      }
      step(r, T, inp, DT, ev);
      r.vmax = Math.max(r.vmax || 0, r.v);
      if (r.state !== 'crash' && r.result == null) record(r, curRec);
    }
    if (r.state === 'ride') rideT += dt;
    if (r.state !== 'ready') {
      view.setGhost('rec', 0xb48cff, showGhosts ? frameAt(recGhostRec, r.runT) : null);
      if (r.aero) r.aeroTotal = (r.aeroTotal || 0) + dt;
      view.setGhost('own', 0x9fd0ff, showGhosts && refRun?.rec ? frameAt(refRun.rec, r.runT) : null);
    }
    handleEvents();
    updateHud(dt);
    if (endTimer > 0 && (endTimer -= dt) <= 0) { $('result').hidden = false; $('recBanner').hidden = true; }
    const crowd = Math.max(0, 1 - Math.min(Math.abs(r.s - 20), Math.abs(r.s - T.finishS + 30)) / 70);
    audio.update(r.v, r.state !== 'ready' && r.state !== 'push' && r.v > 0.5, crowd, dt, r.state === 'ride' ? Math.min(1, Math.max(0, (r.scrub - 1.5) / 6)) : 0, r.aeroK || 0);
    $('aeroChip').classList.toggle('on', r.aero);
    document.querySelector('.tr').classList.toggle('aero', !!r.aero);
    $('streaks').style.opacity = r.v > 15 ? (r.aeroK || 0).toFixed(2) : 0;
    if (r.state === 'push' && r.age >= beatNext) { beatNext = r.lastStep + idealInterval(r.v); if (r.age - r.lastStep > 0.05) { audio.tick(); beatNext = 1e9; } }
    if (r.state === 'push' && beatNext === 1e9 && r.lastStep > beatLast) { beatLast = r.lastStep; beatNext = r.lastStep + idealInterval(r.v); }
  } else audio.update(0, false, 0, dt);
  view.update(r, slowT > 0 ? dt * 0.3 : dt, mode, time);
  document.body.classList.toggle('slowmo', slowT > 0);
  view.render();
  requestAnimationFrame(frame);
}
if (params.get('name')) { S.name = params.get('name'); localStorage.setItem('schlittle.name', S.name); } // Testhilfe
backend.setPlayerName(S.name);
renderMenu();
// Handy/Tablet ohne Tastatur: gar nicht zum Startbildschirm, nur Hinweis (Testhilfe ?mobil)
const MOBILE = coarseOnly || params.has('mobil');
if (MOBILE) {
  $('menu').hidden = true; $('mobile').hidden = false;
  $('mWeek').textContent = weekLabel(); $('mTrack').textContent = TRACK_INFO.name;
  $('mShare').onclick = async () => {
    const url = location.origin + location.pathname, text = `Schlittle, der Eiskanal der Woche 🏔 ${url}`;
    try { if (navigator.share) await navigator.share({ title: 'Schlittle', text }); else { await navigator.clipboard.writeText(url); toast('Link kopiert'); } }
    catch (e) { if (e?.name !== 'AbortError') { try { await navigator.clipboard.writeText(url); toast('Link kopiert'); } catch { /* egal */ } } }
  };
}
backend.initBackend().then(() => { backend.seedDemo(S.week, recordGhost.t, TRACK_ID); return refresh(); }).catch(e => { console.error(e); toast('Verbindung zur Rangliste fehlgeschlagen'); });
if (!S.name && !MOBILE) openModal('nameModal');
if (params.has('auto') && !MOBILE) startRun();
requestAnimationFrame(frame);
window.__game = { get r() { return r; }, T, sample };
