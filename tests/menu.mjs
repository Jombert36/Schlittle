import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1400, height: 900 });
const errs=[]; p.on('pageerror', e => errs.push(e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'load' }); await new Promise(r=>setTimeout(r,2500));
await p.screenshot({ path: '/home/user/shots/name.png' });
await p.goto('http://localhost:4173/?auto&bot&x=5&name=Jomble', { waitUntil: 'load' });
for (let i=0;i<60;i++){ await new Promise(r=>setTimeout(r,1000)); const st=await p.evaluate(()=>window.__game.r?.state); if(st==='finish') break; }
await new Promise(r=>setTimeout(r,3500));
await p.screenshot({ path: '/home/user/shots/res.png' });
await p.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,1500));
await p.screenshot({ path: '/home/user/shots/menu2.png', fullPage: false });
await p.keyboard.press('p'); await new Promise(r=>setTimeout(r,800));
await p.screenshot({ path: '/home/user/shots/tro.png' });
console.log(errs.join('\n')||'no errors'); await b.close();
