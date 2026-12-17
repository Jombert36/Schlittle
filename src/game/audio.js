// Komplett synthetischer Sound per WebAudio: Kufen auf Eis, Bande, Publikum, Kuhglocken, Tröten
export function createAudio() {
  let ctx = null, master, noiseBuf, rumbleGain, rumbleF, hissGain, hissF, crowdGain, scrapeGain, muted = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (filterType, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f).connect(g).connect(master); src.start(0, Math.random() * 2);
      return [f, g];
    };
    [rumbleF, rumbleGain] = loop('lowpass', 200, 1);
    [hissF, hissGain] = loop('bandpass', 5200, 1.5);
    let cf; [cf, crowdGain] = loop('bandpass', 900, 0.6);
    let sf; [sf, scrapeGain] = loop('bandpass', 2600, 3);
  }

  function env(node, t, peak, attack, decay) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function burst(freq, type, peak, decay, q = 1) {
    if (!ctx) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); src.connect(f).connect(g).connect(master);
    env(g, t, peak, 0.005, decay); src.start(t, Math.random()); src.stop(t + decay + 0.05);
  }
  function tone(freq, type, peak, decay, t0 = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq; o.connect(g).connect(master);
    env(g, t, peak, 0.01, decay); o.start(t); o.stop(t + decay + 0.05);
  }

  return {
    init,
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.7; return muted; },
    get muted() { return muted; },
    // aero 0..1 (gleitend): Fahrtwind wird tiefer und voller, Tempo-Klang folgt nur der echten Geschwindigkeit
    update(v, riding, crowd, dt, scrape = 0, aero = 0) {
      if (!ctx) return;
      const t = ctx.currentTime, x = Math.min(1, v / 36);
      scrapeGain.gain.setTargetAtTime(riding ? scrape * 0.35 : 0, t, 0.05);
      rumbleGain.gain.setTargetAtTime(riding ? 0.08 + x * 0.5 : 0, t, 0.2);
      rumbleF.frequency.setTargetAtTime(90 + x * 420, t, 0.25);
      hissGain.gain.setTargetAtTime(riding ? x * x * 0.12 * (1 + 0.7 * aero) : 0, t, 0.25);
      hissF.frequency.setTargetAtTime(5200 - 2200 * aero, t, 0.25);
      crowdGain.gain.setTargetAtTime(crowd * (0.18 + 0.08 * Math.sin(t * 1.7)), t, 0.3);
      if (crowd > 0.3 && Math.random() < dt * 2.2 * crowd) this.cowbell();
      if (crowd > 0.5 && Math.random() < dt * 0.4) this.troete();
    },
    step(q) { burst(1800 + q * 900, 'bandpass', 0.25, 0.08, 2); if (q > 0.8) tone(880, 'sine', 0.04, 0.08); },
    jump(q) { burst(600, 'lowpass', 0.35, 0.18); if (q > 0.8) tone(1320, 'sine', 0.06, 0.15); },
    bande(imp) { const p = Math.min(1, 0.25 + imp * 0.2); burst(320, 'lowpass', p, 0.25); tone(70, 'sine', p * 0.6, 0.2); burst(3500, 'highpass', p * 0.2, 0.12); },
    tip() { burst(400, 'lowpass', 0.6, 0.6); burst(2500, 'bandpass', 0.3, 0.9, 0.7); },
    crash() { burst(200, 'lowpass', 0.9, 0.9); tone(55, 'sine', 0.7, 0.6); burst(2000, 'bandpass', 0.5, 1.2, 0.5); setTimeout(() => burst(260, 'lowpass', 0.6, 0.5), 260); },
    tick() { tone(1760, 'square', 0.05, 0.04); },
    cowbell() {
      const f = 520 + Math.random() * 140;
      tone(f, 'square', 0.025, 0.35); tone(f * 1.48, 'square', 0.018, 0.25);
    },
    troete() { const f = 220 + Math.random() * 120; tone(f, 'sawtooth', 0.035, 0.7); tone(f * 1.01, 'sawtooth', 0.03, 0.7); },
    split(good) { tone(good ? 988 : 523, 'triangle', 0.12, 0.25); tone(good ? 1318 : 440, 'triangle', 0.1, 0.3, 0.12); },
    // Bahnrekord: Knall, Fanfare, Kuhglocken und Tröten
    celebrate() {
      burst(150, 'lowpass', 0.9, 0.5); tone(60, 'sine', 0.6, 0.4);
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 'triangle', 0.16, 0.5, 0.15 + i * 0.11));
      for (let k = 0; k < 14; k++) setTimeout(() => (k % 3 ? this.cowbell() : this.troete()), 250 + k * 170);
      for (let k = 0; k < 8; k++) setTimeout(() => burst(900 + Math.random() * 1500, 'bandpass', 0.35, 0.3), 600 + k * 380);
    },
    finish(best) { [523, 659, 784, best ? 1046 : 784].forEach((f, i) => tone(f, 'triangle', 0.15, 0.4, i * 0.12)); this.troete(); },
  };
}
