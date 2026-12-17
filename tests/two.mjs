import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1400, height: 800 });
await p.goto('http://localhost:4173/?auto&bot&x=5', { waitUntil: 'load' });
for (let i=0;i<60;i++){ await new Promise(r=>setTimeout(r,1000)); const st=await p.evaluate(()=>window.__game.r?.state); if(st==='finish') break; }
await new Promise(r=>setTimeout(r,2500));
await p.keyboard.press('r');
await new Promise(r=>setTimeout(r,7000));
await p.screenshot({ path: '/home/user/shots/live.png' });
console.log(await p.evaluate(()=>{const r=window.__game.r;return `s=${r.s.toFixed(0)} state=${r.state} t=${r.t.toFixed(2)}`}));
await b.close();
