import puppeteer from 'puppeteer-core';
const [,, url, out, ...waits] = process.argv;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage(); await p.setViewport({ width: 1400, height: 800 });
const logs=[]; p.on('console', m => logs.push(m.type()+': '+m.text())); p.on('pageerror', e => logs.push('ERR '+e.message));
await p.goto(url, { waitUntil: 'load' });
let i=0; for (const w of (waits.length?waits:['3'])) { await new Promise(r=>setTimeout(r, +w*1000)); await p.screenshot({ path: out.replace('.png', `_${i++}.png`) });
 const st = await p.evaluate(()=>{const r=window.__game?.r; return r?`s=${r.s.toFixed(0)} v=${(r.v*3.6).toFixed(0)} state=${r.state} t=${r.t.toFixed(2)} phi=${(r.phi*57.3).toFixed(0)}`:'menu'}); console.log(st); }
console.log(logs.slice(0,15).join('\n')); await b.close();
