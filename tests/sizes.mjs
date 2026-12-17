import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const w = ms => new Promise(r=>setTimeout(r,ms));
for (const [W,H] of [[1920,1080],[1280,720],[1024,640],[800,600]]) {
  const p = await b.newPage(); await p.setViewport({ width: W, height: H });
  await p.goto('http://localhost:4173/?name=Jomble', { waitUntil: 'load' }); await w(1500);
  await p.screenshot({ path: `/home/user/shots/z_${W}_menu.png` });
  await p.keyboard.press('l'); await w(700); await p.screenshot({ path: `/home/user/shots/z_${W}_board.png` }); await p.keyboard.press('Escape');
  await p.goto('http://localhost:4173/?auto&bot&name=Jomble&s=1500', { waitUntil: 'load' }); await w(1200);
  await p.screenshot({ path: `/home/user/shots/z_${W}_hud.png` });
  await w(5500); await p.screenshot({ path: `/home/user/shots/z_${W}_res.png` });
  await p.close();
}
await b.close();
