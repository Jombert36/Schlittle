import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1400, height: 900 });
const errs=[]; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
const w = ms => new Promise(r=>setTimeout(r,ms));
await p.goto('http://localhost:4173/?auto&bot&x=5&skill=1.2&name=Jomble', { waitUntil: 'load' });
for (let i=0;i<60;i++){ await w(1000); const st=await p.evaluate(()=>window.__game.r?.state); if(st==='finish') break; }
await w(5000);
await p.screenshot({ path: '/home/user/shots/s_res.png' });
await p.keyboard.press('Escape'); await w(1500);
await p.screenshot({ path: '/home/user/shots/s_menu.png' });
await p.keyboard.press('l'); await w(800); await p.screenshot({ path: '/home/user/shots/s_board.png' });
await p.keyboard.press('w'); await w(800); await p.screenshot({ path: '/home/user/shots/s_wc.png' });
await p.keyboard.press('Escape'); await p.keyboard.press('s'); await w(1200); await p.screenshot({ path: '/home/user/shots/s_stats.png' });
await p.keyboard.press('Escape'); await p.keyboard.press('p'); await w(800); await p.screenshot({ path: '/home/user/shots/s_tro.png' });
console.log(await p.evaluate(() => JSON.stringify(Object.keys(JSON.parse(localStorage.getItem('schlittle.local.v2')).records))));
console.log(errs.join('\n')||'no errors'); await b.close();
