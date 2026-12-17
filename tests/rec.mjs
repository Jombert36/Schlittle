import puppeteer from 'puppeteer-core';
const [,, W = 1400, H = 800] = process.argv;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: +W, height: +H });
const errs=[]; p.on('pageerror', e => errs.push(e.message));
const w = ms => new Promise(r=>setTimeout(r,ms));
await p.goto('http://localhost:4173/?auto&bot&x=6&skill=1.2&name=Jomble', { waitUntil: 'load' });
let shotSlow = false;
for (let i=0;i<400;i++){ await w(250); const st=await p.evaluate(()=>{const r=window.__game.r;return {s:r.s,f:window.__game.T.finishS,slow:document.body.classList.contains('slowmo'),state:r.state}}); if(st.slow&&!shotSlow){shotSlow=true;await p.screenshot({path:'/home/user/shots/r_slow.png'});} if(st.state==='finish') break; }
await w(1200); await p.screenshot({ path: '/home/user/shots/r_banner.png' });
await w(3000); await p.screenshot({ path: "/home/user/shots/r_mid.png" }); await w(3500); await p.screenshot({ path: "/home/user/shots/r_res.png" }); await w(5000); await p.screenshot({ path: "/home/user/shots/r_res2.png" });
console.log('slow', shotSlow, errs.join('\n')||'no errors'); await b.close();
