import { buildTrack, DS } from '../src/sim/track.js';
import { createRider, step, computeIdeal, botInput, idealInterval, P, eqPhi } from '../src/sim/physics.js';
const id = process.argv[2] || 'gletscherle-2';
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
Object.assign(P, args);
const T=buildTrack(id);computeIdeal(T);
let worst=1e9,minD=1e9; for(let i=0;i<T.n;i+=4)for(let j=i+120;j<T.n;j+=4){const d=Math.hypot(T.px[i]-T.px[j],T.pz[i]-T.pz[j]);minD=Math.min(minD,d);if(d<12)worst=Math.min(worst,Math.abs(T.py[i]-T.py[j]));}
console.log(id, T.name, 'Ziel', T.finishS, 'm, Gefälle', (T.py[0]-T.py[Math.round(T.finishS/DS)]).toFixed(0), 'minAbstand', minD.toFixed(1), 'Kreuzung Höhe', worst===1e9?'-':worst.toFixed(1));
for (const mode of ['off','smart','aggr','all','hold']) { const r=createRider(),inp={u:0},ev=[];let nx=0; let margin=9, ms=0;
 for(let k=0;k<240*120;k++){ if(r.state==='ready'||r.state==='push'){if(r.age>=nx){inp.step=true;nx=r.age+idealInterval(r.v);} if(r.s>31)inp.jump=true;}
  const i=Math.round(r.s/DS), ia=Math.min(T.n-1,Math.round((r.s+r.v*1.3)/DS));
  inp.aero = (mode==='aggr' && !(T.steep[i] && Math.abs(r.phi)>0.7)) || mode==='all' || mode==='hold' || (mode==='smart'&&!T.steep[i]&&!T.steep[ia]);
  if (mode==='hold') { inp.u = Math.max(-1,Math.min(1, 2.2*(0-r.phi)-1.0*r.dphi)); }
  else inp.u = Math.max(-1,Math.min(1,botInput(r,T,inp.aero?1/P.AERO_STEER:1)));
  step(r,T,inp,1/240,ev);
  if (r.state==='ride') { const lim = r.phi>=0?T.limR[i]:T.limL[i]; if (lim>1.38 && lim-Math.abs(r.phi)<margin){margin=lim-Math.abs(r.phi);ms=r.s;} }
  if(r.result!=null||r.state==='crash'&&r.v<0.1)break;}
 console.log(mode.padEnd(6), r.state.padEnd(7), ev.filter(e=>e.type==='crash').map(e=>e.why+'@'+r.crashS.toFixed(0)).join(','), 'tips',r.tips, r.result?.toFixed(2)??'', 'minMargin', margin.toFixed(2),'@',ms.toFixed(0)); }
