import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1400, height: 800 });
await p.goto('http://localhost:4173/?name=Jomble', { waitUntil: 'load' }); await new Promise(r=>setTimeout(r,1500));
await p.keyboard.press('Enter'); await new Promise(r=>setTimeout(r,1200));
await p.screenshot({ path: '/home/user/shots/st0.png' });
for (let i=0;i<6;i++){ await p.keyboard.press(' '); await new Promise(r=>setTimeout(r,450)); }
await p.screenshot({ path: '/home/user/shots/st1.png' });
await b.close();
