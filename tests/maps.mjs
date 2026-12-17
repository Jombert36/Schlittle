// Draufsicht aller Bahnen als PNG: node tests/maps.mjs out.png
import puppeteer from 'puppeteer-core';
import { buildTrack, TRACKS, ROTATION, DS } from '../src/sim/track.js';
import { computeIdeal } from '../src/sim/physics.js';
import { weekOf } from '../src/sim/time.js';
const out = process.argv[2] || '/tmp/maps.png';
const weeks = {}; let d = Date.UTC(2026, 11, 16, 12);
for (let k = 0; k < 7; k++) { const w = weekOf(d + k * 7 * 864e5); const id = k === 0 ? 'gletscherle-2' : ROTATION[(k - 1) % ROTATION.length]; (weeks[id] ||= []).push('KW ' + w.number); }
const data = ['gletscherle-2', ...ROTATION.filter(x => x !== 'gletscherle-2')].map(id => {
  const T = buildTrack(id); computeIdeal(T); const pts = [];
  for (let i = 0; i < T.n; i += 4) pts.push([T.px[i], T.pz[i], T.py[i], i * DS <= T.finishS]);
  let curves = 0, inC = 0; for (let i = 0; i < T.n; i++) { const c = Math.sign(Math.abs(T.kappa[i]) > 0.004 ? T.kappa[i] : 0); if (c && c !== inC) curves++; inC = c; }
  return { id, name: T.name, len: Math.round(T.finishS), curves, weeks: (weeks[id] || []).join(', '), pts };
});
const html = `<html><body style="margin:0;background:#dce8f7;font-family:sans-serif"><canvas id=c width=1500 height=1000></canvas><script>
const D=${JSON.stringify(data)};const c=document.getElementById('c').getContext('2d');
D.forEach((t,k)=>{const ox=(k%3)*500, oy=Math.floor(k/3)*500;c.fillStyle=k?'#fff':'#fff8e6';c.fillRect(ox+8,oy+8,484,484);
 let a=1e9,b=-1e9,e=1e9,f=-1e9,hy=-1e9,ly=1e9;t.pts.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);e=Math.min(e,p[1]);f=Math.max(f,p[1]);hy=Math.max(hy,p[2]);ly=Math.min(ly,p[2]);});
 const sc=Math.min(400/(b-a),340/(f-e)), cx=ox+250-(a+b)/2*sc, cy=oy+290-(e+f)/2*sc;
 for(let i=1;i<t.pts.length;i++){const p=t.pts[i-1],q=t.pts[i];const h=(p[2]-ly)/(hy-ly);c.strokeStyle=q[3]?'hsl('+(220-h*200)+',70%,'+(35+h*15)+'%)':'#aab';c.lineWidth=7;c.lineCap='round';c.beginPath();c.moveTo(cx+p[0]*sc,cy+p[1]*sc);c.lineTo(cx+q[0]*sc,cy+q[1]*sc);c.stroke();}
 const s=t.pts[0];c.fillStyle='#e0362c';c.beginPath();c.arc(cx+s[0]*sc,cy+s[1]*sc,9,0,7);c.fill();
 c.fillStyle='#1d2440';c.font='bold 30px sans-serif';c.fillText(t.name,ox+24,oy+50);c.font='17px sans-serif';c.fillStyle='#6b7490';
 c.fillText(t.len+' m · '+t.curves+' Kurven · '+t.weeks,ox+24,oy+76);});
</script></body></html>`;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const p = await b.newPage(); await p.setViewport({ width: 1500, height: 1000 }); await p.setContent(html); await p.screenshot({ path: out }); await b.close();
