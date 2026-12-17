import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); const errs=[]; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
await p.goto('http://localhost:4173/', { waitUntil: 'load' }); await new Promise(r=>setTimeout(r,4000));
await p.screenshot({ path: '/tmp/mobile.png' });
console.log(await p.evaluate(()=>[document.getElementById('menu').hidden, document.getElementById('mobile').hidden, !!document.querySelector('#nameModal:not([hidden])')]), errs.join('\n')||'no errors'); await b.close();
