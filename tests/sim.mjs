import { buildTrack, DS } from '../src/sim/track.js';
import { createRider, step, computeIdeal, botInput, idealInterval, JUMP_IDEAL } from '../src/sim/physics.js';
const T = buildTrack(process.argv[2]); computeIdeal(T);
console.log('len', T.length.toFixed(0), 'finish', T.finishS, 'drop', (T.py[0]-T.py[Math.round(T.finishS/DS)]).toFixed(1));
// self-intersection
let minD=1e9; for(let i=0;i<T.n;i+=10)for(let j=i+200;j<T.n;j+=10){const d=Math.hypot(T.px[i]-T.px[j],T.pz[i]-T.pz[j]);if(d<minD)minD=d;}
console.log('min distance non-adjacent', minD.toFixed(1));
let vmax=0;for(let i=0;i<T.n;i++)vmax=Math.max(vmax,T.idealV[i]);console.log('ideal vmax km/h',(vmax*3.6).toFixed(1));
const maxPhi=Math.max(...T.idealPhi)*57.3, minPhi=Math.min(...T.idealPhi)*57.3;console.log('ideal phi range',minPhi.toFixed(0),maxPhi.toFixed(0));
function run(mode, skill=1, digital=false, aero=false){
  const r=createRider(), inp={u:0,step:false,jump:false}; const ev=[]; const dt=1/240; let next=0; let uu=0;
  for(let k=0;k<240*200;k++){
    if(r.state==='ready'||r.state==='push'){ if(r.age>=next){inp.step=true; next=r.age+idealInterval(r.v)*(mode==='sloppy'?1.3:1);} if(r.s>=JUMP_IDEAL+1)inp.jump=true; }
    if(mode==='none') inp.u=0; else { let t=botInput(r,T,skill); if(digital) t=Math.abs(t)>0.3?Math.sign(t):0; uu+= Math.max(-6*dt,Math.min(6*dt,t-uu)); inp.u=digital?uu:t; }
    inp.aero = aero && Math.abs(T.kappa[Math.round(r.s/DS)]||0) < 0.01; step(r,T,inp,dt,ev);
    if(r.result!=null||r.state==='crash'&&r.v<0.1) break;
  }
  const evs={};;ev.forEach(e=>evs[e.type]=(evs[e.type]||0)+1);
  console.log(mode, skill, digital?'dig':'', 'state',r.state,'time',r.result?.toFixed(2),'s',r.s.toFixed(0),'splits',r.splits.map(x=>x.toFixed(2)).join(' '),'bande',r.bande,'tips',r.tips, JSON.stringify(evs), 'crashS', r.crashS?.toFixed(0));
}
run('bot',1,false,true); run('bot',1.67,false,true); run('bot'); run('bot',1,true); run('bot',0.6,true); run('bot',0.3); run('none'); run('sloppy');
// Kreuzungen: horizontale Nähe mit Höhenabstand
let worst=1e9; for(let i=0;i<T.n;i+=4)for(let j=i+120;j<T.n;j+=4){const d=Math.hypot(T.px[i]-T.px[j],T.pz[i]-T.pz[j]);if(d<12){worst=Math.min(worst,Math.abs(T.py[i]-T.py[j])); }}
console.log('crossing min vertical gap', worst.toFixed(1));
