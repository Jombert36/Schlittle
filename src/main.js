import '@fontsource/bebas-neue';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './ui/style.css';
import { buildTrack, TRACK_INFO, sample } from './sim/track.js';
import { createRider, step, computeIdeal, botInput, idealInterval, JUMP_MIN, JUMP_IDEAL, LINE_TOL } from './sim/physics.js';
import { createScene } from './game/scene.js';
import { createAudio } from './game/audio.js';
import * as L from './game/local.js';

const T = buildTrack();
computeIdeal(T);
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
const KEY = 'schlittle.runs.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const save = runs => { try { localStorage.setItem(KEY, JSON.stringify(runs)); } catch { /* egal */ } };
let runs = load();
const best = () => runs.reduce((b, r) => (!b || r.t < b.t ? r : b), null);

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

// ---------- Menü ----------
function weekLabel() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const d = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  const wd = (d.getUTCDay() + 6) % 7;
  const mon = new Date(d); mon.setUTCDate(d.getUTCDate() - wd);
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6);
  const th = new Date(mon); th.setUTCDate(mon.getUTCDate() + 3);
  const y0 = new Date(Date.UTC(th.getUTCFullYear(), 0, 1));
  const kw = 1 + Math.round(((th - y0) / 86400000 - 3 + ((y0.getUTCDay() + 6) % 7)) / 7);
  const dm = x => `${x.getUTCDate()}.${x.getUTCMonth() + 1}.`;
  return `KW ${kw} · ${dm(mon)}–${dm(sun)}`;
}
const esc = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TRACK_ID = 'gletscherle';
const currentRecord = () => L.getRecord(TRACK_ID, { t: recordGhost.t, name: 'Autopilotle', rec: recordGhost.rec });
function toast(html, dur = 2.6) { const t = $('toast'); t.innerHTML = html; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, dur * 1000); }
function trophy(id) {
  if (!L.unlock(id)) return;
  const tr = L.TROPHIES.find(x => x.id === id);
  setTimeout(() => toast(`Trophäe freigeschaltet:<b>${esc(tr.name)}</b>`, 3.2), 400 + (trophy.q = (trophy.q || 0) + 1) * 0);
}
function renderTrophies() {
  const got = L.getTrophies();
  $('trophyCount').textContent = `${Object.keys(got).length}/${L.TROPHIES.length}`;
  $('trophyGrid').innerHTML = L.TROPHIES.map(t => {
    const g = got[t.id], hide = t.hidden && !g;
    return `<div class="tro${g ? ' got' : ''}"><b>${hide ? '???' : esc(t.name)}</b><span>${hide ? 'Versteckte Trophäe' : esc(t.desc)}</span></div>`;
  }).join('');
}
function openModal(id) { $(id).hidden = false; if (id === 'nameModal') { $('nameInput').value = L.getName(); setTimeout(() => $('nameInput').focus(), 30); } if (id === 'trophyModal') renderTrophies(); }
const modalOpen = () => !$('nameModal').hidden || !$('trophyModal').hidden;
function saveName() {
  const n = $('nameInput').value.trim();
  if (!n) { $('nameInput').focus(); return; }
  L.setName(n); $('nameModal').hidden = true; $('hudName').textContent = n; renderMenu();
}
function shareText() {
  const wk = L.weekInfo(), rows = L.leaderboard(wk.id, L.getName(), runs, { name: 'Autopilotle', t: recordGhost.t }), me = rows.find(r => r.me);
  const spr = ['Bist du schneller als ich?', 'Kopf voraus und durch!', 'Trau dich in den Eiskanal.', 'Mach mir das nach.'];
  const line = me ? `🏆 ${fmt(me.t)} s · Rang ${me.rank} von ${rows.length} (${wk.label.split(' ·')[0]})` : '';
  return `Schlittle 🏔 ${spr[(Math.random() * spr.length) | 0]}\n${line}\nhttps://schlittle.web.app`;
}
async function share() {
  const text = shareText();
  if (coarseOnly && navigator.share) { try { await navigator.share({ text }); return; } catch { /* weiter mit Kopieren */ } }
  try { await navigator.clipboard.writeText(text); toast('Kopiert – jetzt einfügen und verschicken'); }
  catch { toast('Kopieren ging nicht. Text: ' + esc(text).replace(/\n/g, ' ')); }
}
function renderMenu() {
  const wk = L.weekInfo();
  $('weekLabel').textContent = wk.label;
  $('trackName').textContent = TRACK_INFO.name;
  let curves = 0, inC = false;
  for (let i = 0; i < T.n; i++) { const c = Math.sign(Math.abs(T.kappa[i]) > 0.004 ? T.kappa[i] : 0); if (c && c !== inC) curves++; inC = c; }
  const drop = T.py[0] - T.py[Math.round(T.finishS / 0.5)];
  $('trackInfo').textContent = `${TRACK_INFO.place} · ${Math.round(T.finishS).toLocaleString('de-AT')} m · ${curves} Kurven · ${Math.round(drop)} m Gefälle`;
  let vmax = 0; for (let i = 0; i < T.n; i++) vmax = Math.max(vmax, T.idealV[i]);
  $('pills').innerHTML = `<span>Läufe <b>${runs.length}</b></span><span>Ideal-Topspeed <b>${fmt(vmax * 3.6, 0)} km/h</b></span>`;
  const name = L.getName();
  const rows = L.leaderboard(wk.id, name, runs, { name: 'Autopilotle', t: recordGhost.t });
  $('boardInfo').textContent = `${rows.length} Fahrer`;
  $('runs').innerHTML = rows.map(r => `<div class="run${r.me ? ' me' : ''}"><span class="p">${r.rank}</span><span><span class="nm2">${esc(r.name)}</span>${r.bot ? '<span class="bt">Demo</span>' : ''}</span><span>${fmt(r.t)}</span><span>${r.points}</span></div>`).join('');
  const rec = currentRecord();
  $('recTime').textContent = fmt(rec.t) + ' s';
  $('recName').textContent = rec.name;
  const me = rows.find(r => r.me);
  $('myBestText').textContent = me ? `Dein Bestes: ${fmt(me.t)} s · Rang ${me.rank} · ${me.points} Punkte` : 'Noch keine Zeit diese Woche';
  $('shareBtn').hidden = !me;
  $('footName').textContent = name || '–';
  $('soundBtn').innerHTML = `Ton ${audio.muted ? 'an' : 'aus'} <kbd>M</kbd>`;
}
const coarseOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
$('touchHint').hidden = !coarseOnly;

// ---------- Spielzustand ----------
let mode = 'menu', r = null, ev = [], keys = {}, inp = { u: 0, step: false, jump: false }, endTimer = 0, promptT = 0, rideT = 0;
let beatNext = 0, beatLast = -1, recGhostRec = null;
let bannerT = 0, splitT = 0, rqT = 0, liveIdx = 0, refRun = null, curRec = [];
const arcPt = a => `${(90 * Math.sin(a)).toFixed(1)} ${(90 * Math.cos(a)).toFixed(1)}`;
const arc = (a0, a1) => `M ${arcPt(a0)} A 90 90 0 ${a1 - a0 > Math.PI ? 1 : 0} 0 ${arcPt(a1)}`;

function startRun() {
  if (!L.getName()) { openModal('nameModal'); return; }
  audio.init();
  if (L.countStart() >= 100) trophy('saint');
  $('hudName').textContent = L.getName();
  recGhostRec = currentRecord().rec || recordGhost.rec;
  r = createRider(); ev = []; inp = { u: 0, step: false, jump: false };
  view.reset(); mode = 'run'; endTimer = 0; rideT = 0;
  $('menu').hidden = true; $('result').hidden = true; $('hud').hidden = false;
  $('split').hidden = true; $('banner').hidden = true; $('live').hidden = true; liveIdx = 0; beatNext = 1e9; beatLast = -1; refRun = best(); curRec = []; view.hideGhosts();
  const own = refRun?.rec ? refRun : null;
  $('ghostInfo').innerHTML = `<span class="gk rec"></span>Bahnrekord ${fmt(recordGhost.t)}` + (own ? `<span class="gk own"></span>Deine Bestzeit ${fmt(own.t)}` : '');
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

function finishRun() {
  const b = best();
  const recBefore = currentRecord();
  const run = { week: L.weekInfo().id, t: r.result, splits: r.splits.slice(), trace: r.trace.slice(), rec: curRec, bande: r.bande, tips: r.tips, at: Date.now() };
  const isBest = !b || run.t < b.t;
  runs.push(run); runs = runs.slice(-200);
  for (const x of runs) if (x !== best() && x.rec) delete x.rec; // nur die Bestzeit behält ihr Replay
  save(runs);
  const sorted = [...runs].sort((x, y) => x.t - y.t), rank = sorted.indexOf(run) + 1;
  banner(isBest ? 'Bestzeit!' : 'Im Ziel', isBest ? 'green' : 'gold', 2.5);
  flash(isBest ? '#2ecc71' : '#e0362c');
  audio.finish(isBest);
  $('resHead').textContent = isBest ? 'Neue Bestzeit' : 'Im Ziel';
  $('resHead').className = 'rh' + (isBest ? ' green' : '');
  $('resTime').textContent = fmt(run.t);
  $('resSub').textContent = (b ? (isBest ? `${fmtDiff(run.t - b.t)} auf deine alte Bestzeit` : `${fmtDiff(run.t - b.t)} auf deine Bestzeit · Lauf ${rank} von ${runs.length}`) : 'Erster Lauf auf dieser Bahn')
    + ` · Top ${fmt(r.vmax * 3.6, 1)} km/h`;
  const rows = T.splits.map((s, i) => {
    const ref = b?.splits?.[i], d = ref != null ? run.splits[i] - ref : null;
    return `<span>${s.name}</span><b>${fmt(run.splits[i])}</b><span class="${d == null ? '' : d < 0 ? 'g' : 'r'}">${d == null ? '' : fmtDiff(d)}</span>`;
  });
  rows.push(`<span>Bandenkontakte</span><b>${run.bande}</b><span></span>`);
  if (run.tips) rows.push(`<span>Gekippt</span><b>${run.tips}</b><span class="r">teuer</span>`);
  $('resSplits').innerHTML = rows.join('');
  endTimer = 1.8;
  // Bahnrekord + Trophäen
  if (L.submitRecord(TRACK_ID, { t: run.t, name: L.getName() || 'Du', rec: curRec }) && run.t < recBefore.t) { trophy('record'); banner('Bahnrekord!', 'green', 3); }
  trophy('first');
  if (run.bande === 0 && run.tips === 0) trophy('clean');
  if (run.splits[0] != null && run.splits[0] < 4.78) trophy('rocket');
  if ((r.aeroTotal || 0) >= 20) trophy('aero');
  if (fmt(run.t) === '55,55') trophy('schnaps');
  if (Math.abs(run.t - recBefore.t - 0.01) < 0.005) trophy('krimi');
  const vh = L.viennaParts().h; if (vh >= 2 && vh < 4) trophy('night');
}
function crashRun(why) {
  trophy('splat');
  banner('Unfall', '', 3);
  flash('#e0362c'); audio.crash();
  $('resHead').textContent = 'Unfall · nicht gewertet';
  $('resHead').className = 'rh red';
  $('resTime').textContent = 'DNF';
  $('resSub').textContent = why === 'abflug' ? `Mit ${fmt(r.v * 3.6, 0)} km/h viel zu schnell für die Kurve, raus über die Bande. Die Sanitäter sind unterwegs.` : why === 'kippen' ? `Mit ${fmt(r.v * 3.6, 0)} km/h über die Kurvenkante gekracht. Die Sanitäter sind unterwegs.` : 'Volle Breitseite in die Bande. Die Sanitäter sind unterwegs.';
  $('resSplits').innerHTML = r.splits.map((t, i) => `<span>${T.splits[i].name}</span><b>${fmt(t)}</b><span></span>`).join('');
  endTimer = 3.2;
}

function handleEvents() {
  for (const e of ev) {
    switch (e.type) {
      case 'step':
        audio.step(e.q);
        $('rq').textContent = e.q > 0.85 ? 'Perfekt' : e.q > 0.55 ? 'Gut' : r.steps === 1 ? '' : e.early ? 'Zu früh' : 'Zu spät';
        rqT = 0.6;
        { const t = $('target'); t.classList.remove('hit', 'miss'); void t.offsetWidth; t.classList.add(e.q > 0.55 ? 'hit' : 'miss'); }
        break;
      case 'jump':
        audio.jump(e.q);
        banner(e.late ? 'Zu spät!' : e.q > 0.85 ? 'Perfekt drauf' : e.q > 0.5 ? 'Gut drauf' : 'Zu früh drauf', e.q > 0.85 ? 'green' : e.late ? '' : 'gold', 1.2);
        break;
      case 'split': showSplit(e.idx, e.t); break;
      case 'bande': audio.bande(e.imp); flash('#e0362c'); if (r.bande >= 10) trophy('banden'); break;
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
    if (r.s < JUMP_MIN) txt = '<kbd>Leertaste</kbd>, wenn der Ring den Kreis trifft';
    else { hot = r.s >= JUMP_IDEAL; txt = hot ? 'Jetzt <kbd>↓</kbd> aufspringen!' : '<kbd>↓</kbd> Aufspringen – knapp vor der roten Startlinie ist ideal'; }
  } else if (r.state === 'ride' && rideT < 5) txt = rideT < 2 ? '<kbd>←</kbd> <kbd>→</kbd> lenken · grüne Linie = Ideallinie · Gold = Rekord-Ghost' : '<kbd>↑</kbd> = Aero: schneller – aber in Kurven drückt\'s dich dann höher';
  pr.hidden = !txt; if (txt && pr.innerHTML !== txt) pr.innerHTML = txt; pr.classList.toggle('hot', hot);
  rh.hidden = !(r.state === 'push' || r.state === 'ready');
  if (r.state === 'push') {
    const p = (r.age - r.lastStep) / idealInterval(r.v);
    const ring = $('ring'), now = Math.abs(p - 1) < 0.3;
    ring.style.transform = `scale(${1 + Math.max(0, 1 - p) * 1.8})`;
    ring.style.opacity = p > 1.6 ? 0.3 : 1;
    ring.classList.toggle('now', now);
    $('target').classList.toggle('now', now);
  }
}

// ---------- Eingabe ----------
addEventListener('keydown', e => {
  const k = e.key;
  if (!$('nameModal').hidden) { if (k === 'Enter') saveName(); if (k === 'Escape' && L.getName()) $('nameModal').hidden = true; return; }
  if (!$('trophyModal').hidden) { if (k === 'Escape' || k === 'p' || k === 'P') $('trophyModal').hidden = true; return; }
  audio.init();
  if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
  if (k === 'm' || k === 'M') { audio.toggle(); $('muteChip').classList.toggle('off', audio.muted); if (mode === 'menu') renderMenu(); return; }
  if (mode === 'menu') {
    if ((k === ' ' || k === 'Enter') && !e.repeat) startRun();
    if (k === 'h' || k === 'H') $('help').hidden = !$('help').hidden;
    if (k === 'p' || k === 'P') openModal('trophyModal');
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
$('shareBtn').onclick = share; $('shareBtn2').onclick = share;
$('trophyBtn').onclick = () => openModal('trophyModal'); $('trophyClose').onclick = () => { $('trophyModal').hidden = true; };
$('nameOk').onclick = saveName;
$('renameLink').onclick = e => { e.preventDefault(); openModal('nameModal'); };
$('againBtn').onclick = startRun;
$('menuBtn').onclick = toMenu;
$('helpBtn').onclick = () => { $('help').hidden = !$('help').hidden; };
$('soundBtn').onclick = () => { audio.init(); audio.toggle(); renderMenu(); };

// ---------- Schleife ----------
let last = performance.now(), time = 0, botNext = 0;
const DT = 1 / 240;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
  if (mode === 'run' && r) {
    const target = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
    const n = Math.round(dt / DT) * X;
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
      view.setGhost('rec', 0xd4a63a, frameAt(recGhostRec, r.runT));
      if (r.aero) r.aeroTotal = (r.aeroTotal || 0) + dt;
      view.setGhost('own', 0x9fd0ff, refRun?.rec ? frameAt(refRun.rec, r.runT) : null);
    }
    handleEvents();
    updateHud(dt);
    if (endTimer > 0 && (endTimer -= dt) <= 0) $('result').hidden = false;
    const crowd = Math.max(0, 1 - Math.min(Math.abs(r.s - 20), Math.abs(r.s - T.finishS + 30)) / 70);
    audio.update(r.v * (r.aero ? 1.35 : 1), r.state !== 'ready' && r.state !== 'push' && r.v > 0.5, crowd, dt, r.state === 'ride' ? Math.min(1, Math.max(0, (r.scrub - 1.5) / 6)) : 0);
    $('aeroChip').classList.toggle('on', r.aero);
    document.querySelector('.tr').classList.toggle('aero', !!r.aero);
    $('streaks').classList.toggle('on', !!r.aero && r.v > 15);
    if (r.state === 'push' && r.age >= beatNext) { beatNext = r.lastStep + idealInterval(r.v); if (r.age - r.lastStep > 0.05) { audio.tick(); beatNext = 1e9; } }
    if (r.state === 'push' && beatNext === 1e9 && r.lastStep > beatLast) { beatLast = r.lastStep; beatNext = r.lastStep + idealInterval(r.v); }
  } else audio.update(0, false, 0, dt);
  view.update(r, dt, mode, time);
  view.render();
  requestAnimationFrame(frame);
}
if (params.get('name')) L.setName(params.get('name')); // Testhilfe
renderMenu();
if (!L.getName()) openModal('nameModal');
if (params.has('auto')) startRun();
requestAnimationFrame(frame);
window.__game = { get r() { return r; }, T, sample };
