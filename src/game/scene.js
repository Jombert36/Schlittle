import * as THREE from 'three';
import { R, DS, sample, pointAt } from '../sim/track.js';
import { eqPhi, P } from '../sim/physics.js';
import { sunPosition, viennaDate } from './sun.js';

const C = {
  navy: 0x1d2440, navy2: 0x2b3a67, gold: 0xffffff, red: 0xe0362c, green: 0x2ecc71, white: 0xffffff,
  grey: 0x6b7490, ice: 0xe8f0fa, wall: 0x3b4662, tree: 0x1f4a35, trunk: 0x5a3a24, snow: 0xf2f5fa,
};
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...o });

function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

function geo(pos, idx, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createScene(canvas, T) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 2500);
  scene.fog = new THREE.Fog(0xdce8f7, 120, 900);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xb8c4d8, 1.4);
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 200 });
  sun.shadow.bias = -0.0005;
  scene.add(hemi, sun, sun.target);

  const rand = rng(51);
  const tmp = {};

  // ---------- Eiskanal ----------
  const NJ = 20, STEP = 2; // Querschnitt-Segmente, jede 2. Abtastung = 1 m
  const rows = Math.floor((T.n - 1) / STEP) + 1;
  {
    const pos = [], col = [], idx = [];
    const ice = new THREE.Color(C.ice), deep = new THREE.Color(0xc9d9ee);
    for (let r = 0; r < rows; r++) {
      const i = r * STEP, s = i * DS, a0 = -T.limL[i], a1 = T.limR[i];
      for (let j = 0; j <= NJ; j++) {
        const phi = a0 + (a1 - a0) * j / NJ;
        pointAt(T, s, phi, 0, tmp);
        pos.push(tmp.x, tmp.y, tmp.z);
        const c = ice.clone().lerp(deep, Math.min(1, Math.abs(phi) / 1.6) * 0.8 + (rand() * 0.06));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < NJ; j++) {
      const a = r * (NJ + 1) + j, b = a + NJ + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const m = new THREE.Mesh(geo(pos, idx, col), mat(0xffffff, { vertexColors: true, roughness: 0.35, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    scene.add(m);
  }
  // Wandkrone und Außenwand (abwechselnde Segmente alle 3 m als Tempo-Hinweis)
  {
    const pos = [], col = [];
    const cA = new THREE.Color(C.wall), cB = new THREE.Color(0x56638a), cF = new THREE.Color(0x2c3550);
    const P = [];
    for (const side of [-1, 1]) {
      P.length = 0;
      for (let r = 0; r < rows; r++) {
        const i = r * STEP, s = i * DS, lim = side > 0 ? T.limR[i] : T.limL[i];
        pointAt(T, s, side * lim, 0, tmp);
        const ox = T.rx[i] * side * 0.5, oz = T.rz[i] * side * 0.5;
        P.push([[tmp.x, tmp.y, tmp.z], [tmp.x + ox, tmp.y + 0.05, tmp.z + oz], [tmp.x + ox, T.py[i] - 2.4, tmp.z + oz]]);
      }
      for (let r = 0; r < rows - 1; r++) for (let k = 0; k < 2; k++) {
        const a0 = P[r][k], a1 = P[r][k + 1], b0 = P[r + 1][k], b1 = P[r + 1][k + 1];
        const c = k === 1 ? cF : ((r / 3 | 0) % 2 ? cB : cA);
        const tri = side > 0 ? [a0, b0, a1, a1, b0, b1] : [a0, a1, b0, a1, b1, b0];
        for (const v of tri) { pos.push(...v); col.push(c.r, c.g, c.b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
  let liveLine = null;
  const SHOW_IDEAL = false; // Ideallinie aus (Jomb 2026-12-17: der Rekord-Geist zeigt allen die Linie)
  // Ideallinie: Fläche, die nach außen ausfadet; Farbe zeigt live, wie gut man liegt
  const lineMat = new THREE.MeshBasicMaterial({ color: C.green, vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const arrowMat = new THREE.MeshBasicMaterial({ color: C.green, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  {
    const W = 0.34, NC = 12;
    const ip = s2 => T.idealPhi[Math.min(T.n - 1, Math.max(0, Math.round(s2 / DS)))];
    const pos = [], col = [], idx = [];
    for (let r = 0; r < rows; r++) {
      const i = r * STEP, s2 = i * DS, p = T.idealPhi[i];
      for (let j = 0; j <= NC; j++) {
        const d = -W + 2 * W * j / NC, x = d / W;
        pointAt(T, s2, p + d, 0.01, tmp); pos.push(tmp.x, tmp.y, tmp.z);
        col.push(1, 1, 1, 0.62 * Math.exp(-x * x * 3.2) * (1 - x * x));
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < NC; j++) {
      const a2 = r * (NC + 1) + j, b2 = a2 + NC + 1;
      idx.push(a2, a2 + 1, b2, a2 + 1, b2 + 1, b2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    // Ideallinie: weicher Streifen, der nach links und rechts langsam in die Bahnfarbe übergeht
    {
      const HW = 0.13, NCL = 12, lp = [], lc = [], li = [];
      for (let r = 0; r < rows; r++) {
        const i = r * STEP, s2 = i * DS, p = T.idealPhi[i];
        for (let j = 0; j <= NCL; j++) {
          const x = -1 + 2 * j / NCL;
          pointAt(T, s2, p + x * HW, 0.012, tmp); lp.push(tmp.x, tmp.y, tmp.z);
          lc.push(0.18, 0.8, 0.44, 0.42 * Math.exp(-x * x * 4.5) * (1 - x * x));
        }
      }
      for (let r = 0; r < rows - 1; r++) for (let j = 0; j < NCL; j++) { const a2 = r * (NCL + 1) + j, b2 = a2 + NCL + 1; li.push(a2, a2 + 1, b2, a2 + 1, b2 + 1, b2); }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 4));
      lg.setIndex(li);
      const lm = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      lm.frustumCulled = false; if (SHOW_IDEAL) scene.add(lm);
      if (SHOW_IDEAL) liveLine = { geo: lg, HW, NCL, lo: 0, hi: rows - 1, prof: Array.from({ length: NCL + 1 }, (_, j) => { const x = -1 + 2 * j / NCL; return 0.42 * Math.exp(-x * x * 4.5) * (1 - x * x); }) };
    }
    // dezente Pfeile in der Mitte
    const cp = [], ci = [];
    const P3 = (s2, off) => { pointAt(T, s2, ip(s2) + off, 0.016, tmp); return [tmp.x, tmp.y, tmp.z]; };
    for (let s0 = 45; s0 < T.finishS - 4; s0 += 6) for (const sd of [-1, 1]) {
      const v = [P3(s0, sd * 0.09), P3(s0 + 1.3, 0), P3(s0 + 0.4, sd * 0.09), P3(s0 + 1.7, 0)];
      const base = cp.length / 3;
      for (const q of v) cp.push(...q);
      ci.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }

  }
  const cGood = new THREE.Color(C.green), cMid = new THREE.Color(0xf1c40f), cBad = new THREE.Color(C.red), cLine = new THREE.Color();
  function setLineColor(dev) {
    const t = Math.min(1, Math.max(0, Math.abs(dev) - 0.06) / 0.45);
    if (t < 0.5) cLine.copy(cGood).lerp(cMid, t * 2); else cLine.copy(cMid).lerp(cBad, (t - 0.5) * 2);
    lineMat.color.lerp(cLine, 0.25); arrowMat.color.copy(lineMat.color);
  }

  // rote Kante oben an den Steilkurven: da kracht man dagegen
  {
    const kp = [], ki = [];
    for (const side of [-1, 1]) {
      let run = null;
      for (let r = 0; r < rows; r++) {
        const i = r * STEP, s2 = i * DS, lim = side > 0 ? T.limR[i] : T.limL[i];
        const on = T.curve[i] && lim > 1.38;
        if (!on) { run = null; continue; }
        const base = kp.length / 3;
        for (const d of [0.07, 0]) { pointAt(T, s2, side * (lim - d), 0.01, tmp); kp.push(tmp.x, tmp.y, tmp.z); }
        if (run != null) ki.push(run, run + 1, base, run + 1, base + 1, base);
        run = base;
      }
    }
    if (false && kp.length) scene.add( // rote Kante entfernt (Jomb): Rot heißt nur noch "Linie zu schnell"
      new THREE.Mesh(geo(kp, ki), new THREE.MeshBasicMaterial({ color: C.red, side: THREE.DoubleSide })));
  }

  // Aufsprungzone (gold) auf dem Eis
  {
    const zone = (s0, s1, color, op) => {
      const zp = [], zi = [];
      const n = Math.max(1, Math.round(s1 - s0));
      // Querschnitt der ganzen Bahnbreite
      // viele Punkte quer, damit die Linie der Rundung des Kanals folgt und nicht in der Luft hängt
      const NQ = 16;
      for (let k = 0; k <= n; k++) for (let q2 = 0; q2 <= NQ; q2++) { pointAt(T, s0 + (s1 - s0) * k / n, -0.95 + 1.9 * q2 / NQ, 0.015, tmp); zp.push(tmp.x, tmp.y, tmp.z); }
      for (let k = 0; k < n; k++) for (let q2 = 0; q2 < NQ; q2++) { const a2 = k * (NQ + 1) + q2, b2 = a2 + NQ + 1; zi.push(a2, a2 + 1, b2, a2 + 1, b2 + 1, b2); }
      scene.add(new THREE.Mesh(geo(zp, zi), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })));
    };
    zone(39.75, 40.25, C.red, 0.95); // Startlinie
  }

  // ---------- Gelände ----------
  const coarse = [];
  for (let i = 0; i < T.n; i += 10) coarse.push([T.px[i], T.pz[i], T.py[i]]);
  const noise = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) * 0.6 + Math.sin(x * 0.053 + z * 0.041) * 0.4;
  function groundInfo(x, z) {
    let sw = 0, sh = 0, md = 1e9, mh = 0, clamp = 1e9;
    for (const c of coarse) {
      const dx = x - c[0], dz = z - c[1], d2 = dx * dx + dz * dz;
      if (d2 < md) { md = d2; mh = c[2]; }
      if (d2 < 1600) clamp = Math.min(clamp, c[2] - 2.2 + Math.max(0, Math.sqrt(d2) - 12) * 0.6);
      const w = Math.exp(-d2 / 1800); sw += w; sh += w * c[2];
    }
    const d = Math.sqrt(md);
    let h = (sw > 1e-6 ? sh / sw : mh) - 1.2 + Math.min(60, Math.max(0, d - 8) * 0.22) + noise(x, z) * Math.min(1, d / 25) * 6;
    h = Math.min(h, clamp);
    return { h, d };
  }
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const c of coarse) { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minZ = Math.min(minZ, c[1]); maxZ = Math.max(maxZ, c[1]); }
  const M = 260;
  minX -= M; maxX += M; minZ -= M; maxZ += M;
  {
    const G = 8, nx = Math.ceil((maxX - minX) / G), nz = Math.ceil((maxZ - minZ) / G);
    const pos = [], col = [], idx = [];
    const snow = new THREE.Color(C.snow), shade = new THREE.Color(0xd5deeb);
    for (let iz = 0; iz <= nz; iz++) for (let ix = 0; ix <= nx; ix++) {
      const x = minX + ix * G + (rand() - 0.5) * 3, z = minZ + iz * G + (rand() - 0.5) * 3;
      const { h } = groundInfo(x, z);
      pos.push(x, h, z);
      const c = snow.clone().lerp(shade, rand() * 0.7); col.push(c.r, c.g, c.b);
    }
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const a = iz * (nx + 1) + ix, b = a + nx + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const m = new THREE.Mesh(geo(pos, idx, col), mat(0xffffff, { vertexColors: true }));
    m.receiveShadow = true;
    scene.add(m);
  }
  // Berge am Horizont
  {
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, rad = Math.max(maxX - minX, maxZ - minZ) * 0.75;
    const mg = new THREE.ConeGeometry(1, 1, 7);
    const mm = new THREE.InstancedMesh(mg, mat(0xc7d2e4), 34);
    const o = new THREE.Object3D();
    for (let k = 0; k < 34; k++) {
      const a = k / 34 * Math.PI * 2 + rand() * 0.2, r = rad * (1 + rand() * 0.4), h = 180 + rand() * 260;
      o.position.set(cx + Math.cos(a) * r, T.py[0] - 120 + h / 2, cz + Math.sin(a) * r);
      o.scale.set(200 + rand() * 200, h, 200 + rand() * 200); o.rotation.y = rand() * 3; o.updateMatrix();
      mm.setMatrixAt(k, o.matrix);
    }
    scene.add(mm);
  }
  // Bäume
  {
    const N = 2200;
    const cone = new THREE.ConeGeometry(1.7, 5.5, 6); cone.translate(0, 3.6, 0);
    const trunk = new THREE.CylinderGeometry(0.25, 0.3, 1.2, 5); trunk.translate(0, 0.6, 0);
    const im = new THREE.InstancedMesh(cone, mat(C.tree), N), it = new THREE.InstancedMesh(trunk, mat(C.trunk), N);
    im.castShadow = true;
    const o = new THREE.Object3D(), c = new THREE.Color();
    let k = 0, tries = 0;
    while (k < N && tries < N * 6) {
      tries++;
      const x = minX + rand() * (maxX - minX), z = minZ + rand() * (maxZ - minZ);
      const { h, d } = groundInfo(x, z);
      if (d < 8) continue;
      o.position.set(x, h - 0.2, z); const sc = 0.7 + rand() * 0.9; o.scale.set(sc, sc * (0.9 + rand() * 0.4), sc); o.rotation.y = rand() * 6; o.updateMatrix();
      im.setMatrixAt(k, o.matrix); it.setMatrixAt(k, o.matrix);
      im.setColorAt(k, c.setHex(C.tree).offsetHSL(0, 0, (rand() - 0.5) * 0.06));
      k++;
    }
    im.count = it.count = k;
    scene.add(im, it);
  }

  // Stützen, wo die Bahn über dem Gelände schwebt
  {
    const pg = new THREE.BoxGeometry(0.7, 1, 0.7); pg.translate(0, 0.5, 0);
    const pm = mat(0x8c93a6);
    for (let i = 0; i < T.n; i += 10) {
      const { h } = groundInfo(T.px[i], T.pz[i]);
      const gap = T.py[i] - 2.4 - h;
      if (gap < 2.5) continue;
      let blocked = false;
      for (let j = 0; j < T.n; j += 4) if (Math.abs(j - i) > 60 && Math.hypot(T.px[j] - T.px[i], T.pz[j] - T.pz[i]) < 4.5) { blocked = true; break; }
      if (!blocked && i % 100 === 0) { // nur wenige Stützen (alle ~50 m), mittig unter der Bahn
        const p = new THREE.Mesh(pg, pm);
        p.position.set(T.px[i], h, T.pz[i]);
        p.scale.set(1.3, gap + 2.2, 1.3); p.castShadow = true; scene.add(p);
      }
      if (blocked && i % 30 === 0) { // Brückenträger über der unteren Bahn
        const bm = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.8, 1.2), pm);
        bm.position.set(T.px[i], T.py[i] - 1.6, T.pz[i]); bm.rotation.y = Math.atan2(-T.fx[i], -T.fz[i]); scene.add(bm);
      }
    }
  }

  // ---------- Lampen ----------
  const glowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,248,225,1)'); gr.addColorStop(0.25, 'rgba(255,240,200,0.55)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  const lamps = [];
  {
    const pole = new THREE.CylinderGeometry(0.12, 0.16, 10, 5); pole.translate(0, 5, 0);
    const head = new THREE.BoxGeometry(0.9, 0.5, 0.5);
    const poleMat = mat(0x3a4152);
    let side = 1;
    for (let s = 20; s < T.length - 10; s += 26) {
      const i = Math.round(s / DS), lim = side > 0 ? T.limR[i] : T.limL[i];
      pointAt(T, s, side * lim, 0, tmp);
      const x = tmp.x + T.rx[i] * side * 3.2, z = tmp.z + T.rz[i] * side * 3.2, y = T.py[i] - 2.2;
      const p = new THREE.Mesh(pole, poleMat); p.position.set(x, y, z); scene.add(p);
      const hd = new THREE.Mesh(head, lampHeadMat); hd.position.set(x - T.rx[i] * side * 0.6, y + 10, z - T.rz[i] * side * 0.6); scene.add(hd);
      const sp = new THREE.Sprite(glowMat); sp.position.copy(hd.position); sp.scale.setScalar(7); scene.add(sp);
      lamps.push(sp);
      side = -side;
    }
  }

  // ---------- Start, Ziel, Publikum, Banden ----------
  const place = (obj, s, phi, lift = 0) => {
    const i = Math.round(Math.min(T.n - 1, Math.max(0, s / DS)));
    pointAt(T, s, phi, lift, tmp); obj.position.set(tmp.x, tmp.y, tmp.z);
    obj.rotation.y = Math.atan2(-T.fx[i], -T.fz[i]);
    return obj;
  };
  {
    const house = new THREE.Group();
    // Starthaus als offene Halle: der Fahrer startet unterm Dach, die Kamera steht dahinter
    for (const sd of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 8), mat(C.navy)); w.position.set(sd * 4.5, 2.2, 4); w.castShadow = true; house.add(w);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 8.05), mat(C.gold)); st.position.set(sd * 4.5, 3.7, 4); house.add(st);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(9.5, 5, 0.5), mat(C.navy)); back.position.set(0, 2.2, 8); house.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 8.6), mat(C.red)); roof.position.set(0, 4.9, 4); house.add(roof);
    // Eiskanal läuft nahtlos in die Halle hinein: Querschnitt vom Bahnanfang 8 m nach hinten verlängert
    {
      const S0 = sample(T, 0), a0 = -T.limL[0], a1 = T.limR[0], ND = 8;
      const back = (x, y, z, d) => [x - S0.fx * d, y - S0.fy * d, z - S0.fz * d];
      const ice = new THREE.Color(C.ice), deep = new THREE.Color(0xc9d9ee), wallC = new THREE.Color(C.wall), wallF = new THREE.Color(0x2c3550);
      const pos = [], col = [], idx = [];
      const prof = [];
      for (let j = 0; j <= NJ; j++) { const phi = a0 + (a1 - a0) * j / NJ; pointAt(T, 0, phi, 0, tmp); prof.push([tmp.x, tmp.y, tmp.z, ice.clone().lerp(deep, Math.min(1, Math.abs(phi) / 1.6) * 0.8)]); }
      for (const side of [-1, 1]) { // Krone + Außenwand
        pointAt(T, 0, side > 0 ? a1 : a0, 0, tmp);
        const ox = T.rx[0] * side * 0.5, oz = T.rz[0] * side * 0.5;
        const ext = [[tmp.x + ox, tmp.y + 0.05, tmp.z + oz, wallC], [tmp.x + ox, T.py[0] - 2.4, tmp.z + oz, wallF]];
        if (side < 0) prof.unshift(...ext.reverse()); else prof.push(...ext);
      }
      const W = prof.length;
      for (let d = 0; d <= ND; d++) for (const q of prof) { pos.push(...back(q[0], q[1], q[2], d)); col.push(q[3].r, q[3].g, q[3].b); }
      for (let d = 0; d < ND; d++) for (let j = 0; j < W - 1; j++) { const a = d * W + j, b = a + W; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const m = new THREE.Mesh(geo(pos, idx, col), mat(0xffffff, { vertexColors: true, roughness: 0.35, side: THREE.DoubleSide }));
      m.receiveShadow = true; scene.add(m);
      // Hallenboden auf Höhe der Wandkrone
      const fl = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 8), mat(0xc9d3e2)); fl.receiveShadow = true;
      pointAt(T, 0, a1, 0, tmp);
      house.userData.floorY = tmp.y; house.userData.floor = fl;
    }
    scene.add(place(house, 0, 0));
    { // Boden links und rechts vom Kanal, oben bündig mit der Wandkrone
      const fl = house.userData.floor, S0 = sample(T, 0);
      for (const sd of [-1, 1]) {
        const f = fl.clone(); f.scale.x = 0.33;
        pointAt(T, 0, 0, 0, tmp);
        f.position.set(tmp.x + S0.rx * sd * 3.2 - S0.fx * 4, house.userData.floorY - 0.1, tmp.z + S0.rz * sd * 3.2 - S0.fz * 4);
        f.rotation.y = house.rotation.y; scene.add(f);
      }
    }
    // Lichtschranke Start
    for (const sd of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 0.2), mat(C.red));
      place(post, T.startBeam, sd * 1.1, -0.7); scene.add(post);
    }
    // Zielbogen
    const arch = new THREE.Group();
    const w = 9;
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), mat(C.navy)); p.position.set(sd * w / 2, 2.5, 0); p.castShadow = true; arch.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 1.6, 0.7), mat(C.red)); beam.position.set(0, 6.2, 0); arch.add(beam);
    const gb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.25, 0.75), mat(C.gold)); gb.position.set(0, 5.35, 0); arch.add(gb);
    scene.add(place(arch, T.finishS, 0));
    // Ziellinie
    const line = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.02, 0.25), new THREE.MeshBasicMaterial({ color: C.red }));
    place(line, T.finishS, 0, 0.02); scene.add(line);
    // Werbebanden und Publikum
    const crowdGeo = new THREE.BoxGeometry(0.45, 1.2, 0.35); crowdGeo.translate(0, 0.6, 0);
    const crowd = new THREE.InstancedMesh(crowdGeo, mat(0xffffff), 900);
    const pal = [C.red, C.navy2, C.gold, 0x2e7d4f, 0xffffff, 0x8a3ab9, 0x1f7fd1, C.red];
    const o = new THREE.Object3D(), c = new THREE.Color();
    let k = 0;
    const zones = [[-6, 45], [T.finishS - 110, T.finishS + 60], [T.splits[1].s - 25, T.splits[1].s + 25], [T.splits[2].s - 25, T.splits[2].s + 25]];
    for (const [a, b2] of zones) for (let s = Math.max(2, a); s < b2 && k < 900; s += 0.8) for (const sd of [-1, 1]) {
      if (rand() < 0.35 || k >= 900) continue;
      const i = Math.round(Math.min(T.n - 1, s / DS)), lim = sd > 0 ? T.limR[i] : T.limL[i];
      pointAt(T, s, sd * lim, 0, tmp);
      const off = 1.4 + rand() * 4;
      const x = tmp.x + T.rx[i] * sd * off, z = tmp.z + T.rz[i] * sd * off;
      o.position.set(x, T.py[i] - 2.2 + groundLift(off), z); o.rotation.y = rand() * 6;
      const sc = 0.85 + rand() * 0.3; o.scale.set(sc, sc, sc); o.updateMatrix();
      crowd.setMatrixAt(k, o.matrix); crowd.setColorAt(k, c.setHex(pal[(rand() * pal.length) | 0])); k++;
    }
    function groundLift() { return 0; }
    crowd.count = k; crowd.castShadow = true;
    scene.add(crowd);
    const boardMats = [mat(C.red), mat(C.navy), mat(C.gold)];
    const boardGeo = new THREE.BoxGeometry(0.15, 0.9, 3.6);
    let bi = 0;
    for (const [a, b2] of zones) for (let s = Math.max(4, a); s < b2; s += 4) for (const sd of [-1, 1]) {
      const i = Math.round(Math.min(T.n - 1, s / DS)), lim = sd > 0 ? T.limR[i] : T.limL[i];
      pointAt(T, s, sd * lim, 0, tmp);
      const bd = new THREE.Mesh(boardGeo, boardMats[bi++ % 3]);
      bd.position.set(tmp.x + T.rx[i] * sd * 0.9, Math.max(tmp.y, T.py[i]) + 0.1, tmp.z + T.rz[i] * sd * 0.9);
      bd.rotation.y = Math.atan2(-T.fx[i], -T.fz[i]);
      scene.add(bd);
    }
  }

  // ---------- Fahrer ----------
  const rider = new THREE.Group();
  const body = new THREE.Group(); rider.add(body);
  const sled = new THREE.Group(); body.add(sled);
  const box = (w, h, d, color, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  box(0.44, 0.06, 1.1, 0x2a2f3a, 0, 0.09, 0, sled);
  box(0.03, 0.05, 1.18, 0xc9d1dd, 0.18, 0.035, 0, sled);
  box(0.03, 0.05, 1.18, 0xc9d1dd, -0.18, 0.035, 0, sled);
  const prone = new THREE.Group(); prone.name = 'prone'; body.add(prone);
  box(0.42, 0.24, 0.78, C.navy, 0, 0.25, -0.08, prone);
  box(0.12, 0.02, 0.7, C.gold, 0, 0.375, -0.08, prone);
  const helmet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mat(C.red)); helmet.position.set(0, 0.29, -0.6); helmet.castShadow = true; prone.add(helmet);
  box(0.2, 0.07, 0.06, 0x111111, 0, 0.27, -0.75, prone);
  for (const sd of [-1, 1]) {
    box(0.14, 0.13, 0.82, C.navy2, sd * 0.1, 0.22, 0.68, prone);
    box(0.12, 0.1, 0.16, 0x111318, sd * 0.1, 0.2, 1.14, prone);
    box(0.1, 0.1, 0.55, C.navy2, sd * 0.25, 0.18, -0.02, prone);
  }
  const runner = new THREE.Group(); runner.name = 'runner'; body.add(runner); runner.position.set(-0.45, 0, 0.35);
  const legs = [];
  for (const sd of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sd * 0.1, 0.9, 0); runner.add(leg);
    box(0.14, 0.9, 0.14, C.navy2, 0, -0.45, 0, leg); box(0.13, 0.1, 0.24, 0x111318, 0, -0.9, -0.05, leg);
    legs.push(leg);
  }
  const torso = new THREE.Group(); torso.position.set(0, 0.9, 0); torso.rotation.x = -1.1; runner.add(torso);
  box(0.4, 0.68, 0.24, C.navy, 0, 0.34, 0, torso);
  const h2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mat(C.red)); h2.position.set(0, 0.82, 0); torso.add(h2);
  // Arme: beide Hände am Schlittengriff (Koordinaten im Läufer-System)
  for (const [sx, gz] of [[-0.12, -0.6], [0.12, -0.42]]) {
    const a = new THREE.Vector3(sx, 1.15, -0.5), b2 = new THREE.Vector3(0.27, 0.16, gz), d = b2.clone().sub(a);
    const arm = box(0.1, d.length(), 0.1, C.navy2, 0, 0, 0, runner);
    arm.position.copy(a).add(b2).multiplyScalar(0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    box(0.09, 0.07, 0.11, 0x111318, b2.x, b2.y + 0.02, b2.z, runner);
  }
  scene.add(rider);

  // ---------- Schneeflocken um die Kamera (Tempo-Hinweis) ----------
  const FL = 1400, BOX = 36;
  const flakePos = new Float32Array(FL * 3);
  for (let k = 0; k < FL * 3; k++) flakePos[k] = (rand() - 0.5) * BOX;
  const flakeGeo = new THREE.BufferGeometry(); flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
  const flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({ color: 0xffffff, map: glowTex, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false }));
  flakes.frustumCulled = false; scene.add(flakes);
  function updateFlakes(dt) {
    const cp = camera.position, h = BOX / 2;
    for (let k = 0; k < FL; k++) {
      let y = flakePos[k * 3 + 1] - dt * 1.2;
      flakePos[k * 3 + 1] = y;
      for (let a = 0; a < 3; a++) {
        let v = flakePos[k * 3 + a], c = a === 0 ? cp.x : a === 1 ? cp.y : cp.z;
        if (v < c - h) v += BOX; else if (v > c + h) v -= BOX;
        flakePos[k * 3 + a] = v;
      }
    }
    flakeGeo.attributes.position.needsUpdate = true;
  }

  // ---------- Eisspray beim Rutschen ----------
  const SP = 500;
  const spPos = new Float32Array(SP * 3).fill(-9999), spVel = new Float32Array(SP * 3), spLife = new Float32Array(SP);
  const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({ color: 0xeaf4ff, map: glowTex, size: 0.32, transparent: true, opacity: 0.95, depthWrite: false }));
  spray.frustumCulled = false; scene.add(spray);
  let spNext = 0, spAcc = 0;
  function updateSpray(dt, intensity, sideSign) {
    spAcc += intensity * 260 * dt;
    while (spAcc >= 1) {
      spAcc -= 1;
      const k = spNext; spNext = (spNext + 1) % SP;
      const back = (rand() - 0.2) * 0.9;
      spPos[k * 3] = rider.position.x + Z.x * back + X.x * sideSign * 0.25;
      spPos[k * 3 + 1] = rider.position.y + Z.y * back + 0.05;
      spPos[k * 3 + 2] = rider.position.z + Z.z * back + X.z * sideSign * 0.25;
      const out = 1.5 + rand() * 3, upv = 1 + rand() * 2.5, fwd = (rand() * 0.5) * spV;
      spVel[k * 3] = X.x * sideSign * out + Y.x * upv - Z.x * fwd;
      spVel[k * 3 + 1] = X.y * sideSign * out + Y.y * upv - Z.y * fwd;
      spVel[k * 3 + 2] = X.z * sideSign * out + Y.z * upv - Z.z * fwd;
      spLife[k] = 0.35 + rand() * 0.35;
    }
    for (let k = 0; k < SP; k++) {
      if (spLife[k] <= 0) { spPos[k * 3 + 1] = -9999; continue; }
      spLife[k] -= dt;
      spVel[k * 3 + 1] -= 9.81 * dt;
      spPos[k * 3] += spVel[k * 3] * dt; spPos[k * 3 + 1] += spVel[k * 3 + 1] * dt; spPos[k * 3 + 2] += spVel[k * 3 + 2] * dt;
    }
    spGeo.attributes.position.needsUpdate = true;
  }
  let spV = 0;

  // ---------- Blut ----------
  const bloodGeo = new THREE.CircleGeometry(1, 7);
  const bloodMat = new THREE.MeshBasicMaterial({ color: 0x7d0a0e, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false, transparent: true, opacity: 0.92 });
  const bloods = [];
  function addBlood(s, phi, size, stretch) {
    const S = sample(T, s), c = Math.cos(phi), si = Math.sin(phi);
    const nx = S.ux * c - S.rx * si, ny = S.uy * c, nz = S.uz * c - S.rz * si;
    pointAt(T, s, phi + (rand() - 0.5) * 0.15, 0.01, tmp);
    const m = new THREE.Mesh(bloodGeo, bloodMat);
    m.position.set(tmp.x, tmp.y, tmp.z);
    const n = new THREE.Vector3(nx, ny, nz), f = new THREE.Vector3(S.fx, S.fy, S.fz);
    const xa = new THREE.Vector3().crossVectors(f, n).normalize(), ya = new THREE.Vector3().crossVectors(n, xa);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xa, ya, n));
    m.scale.set(size, size * stretch, 1);
    scene.add(m); bloods.push(m);
  }
  function clearBlood() { for (const b of bloods) scene.remove(b); bloods.length = 0; }

  // ---------- Licht nach Wiener Sonne ----------
  const sky = new THREE.Color(), sunDir = new THREE.Vector3();
  let night = 0;
  function updateSky() {
    const { alt, az } = sunPosition(viennaDate());
    const day = THREE.MathUtils.smoothstep(alt, -0.12, 0.12);
    const dusk = Math.max(0, 1 - Math.abs(alt) / 0.15) * 0.8;
    night = 1 - day;
    sky.set(0x141b33).lerp(new THREE.Color(0xdce8f7), day).lerp(new THREE.Color(0xf0b892), dusk * 0.5);
    scene.background = sky; scene.fog.color.copy(sky);
    scene.fog.near = 80 + day * 80; scene.fog.far = 500 + day * 500;
    if (day > 0.05) {
      sunDir.set(Math.sin(az) * Math.cos(alt), Math.max(0.08, Math.sin(alt)), -Math.cos(az) * Math.cos(alt)).normalize();
      sun.color.set(0xffffff).lerp(new THREE.Color(0xffb27a), dusk);
      sun.intensity = 0.6 + 2.2 * day;
    } else {
      sunDir.set(0.25, 1, 0.35).normalize(); // Flutlicht von oben
      sun.color.set(0xfff1d8); sun.intensity = 1.7;
    }
    hemi.intensity = 0.55 + day * 1.05;
    hemi.color.set(day > 0.5 ? 0xffffff : 0x9aa6c8);
    hemi.groundColor.set(day > 0.5 ? 0xb8c4d8 : 0x4a5370);
    for (const l of lamps) l.visible = night > 0.4;
    lampHeadMat.color.set(night > 0.4 ? 0xfff4d6 : 0xb8bfcc);
  }
  updateSky();
  setInterval(updateSky, 60000);

  // ---------- Kamera ----------
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), v3 = new THREE.Vector3(), up = new THREE.Vector3();
  let camInit = false;
  function setCam(px, py, pz, lx, ly, lz, ux, uy, uz, k) {
    v3.set(px, py, pz);
    if (!camInit || k >= 1) { camPos.copy(v3); camLook.set(lx, ly, lz); camInit = true; }
    else { camPos.lerp(v3, k); camLook.lerp(v3.set(lx, ly, lz), k); }
    camera.position.copy(camPos); camera.up.set(ux, uy, uz); camera.lookAt(camLook);
  }

  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  let tumble = 0, tipRoll = 0, lastBloodS = -1, aeroCam = 0;
  // Abflug: über die Kurvenkante raus, ballistisch durch die Luft ins Gelände
  let fly = null;
  const flyPos = new THREE.Vector3(), flyVel = new THREE.Vector3(), flyCam = new THREE.Vector3();
  const splatMat = new THREE.MeshBasicMaterial({ color: 0x9e1010, transparent: true, opacity: 0.85, depthWrite: false });
  const splats = [];
  function splat(x, y, z, size) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(size, 10), splatMat);
    m.rotation.x = -Math.PI / 2; m.scale.y = 1 + rand() * 1.5; m.rotation.z = rand() * 6;
    m.position.set(x, y + 0.06, z); scene.add(m); splats.push(m);
  }

  // Ideallinie live (Jomb: Option A): zeigt für DEIN aktuelles Tempo, wo dich die Kurve hindrückt.
  // Genau dieser Wert entscheidet auch übers Rutschen/Eisspray: auf der Linie spritzt nichts.
  let lineV = 0;
  function updateLiveLine(r, dt) {
    const L = liveLine; if (!L || (!r && L.static)) return;
    L.static = !r;
    const pos = L.geo.attributes.position.array, col = L.geo.attributes.color.array, W = L.NCL + 1;
    const riding = r && r.state !== 'ready' && r.state !== 'push';
    lineV += ((r ? r.v : 0) - lineV) * Math.min(1, dt * 6);
    const ak = r?.aeroK || 0, af = 1 + (P.AERO_EQ - 1) * ak;
    const r0 = r ? Math.max(0, Math.floor((r.s - 12) / (DS * STEP))) : 0;
    const r1 = r ? Math.min(rows - 1, Math.ceil((r.s + 170) / (DS * STEP))) : rows - 1;
    // alte Zeilen außerhalb des Fensters ausblenden
    for (let rr = L.lo; rr <= L.hi; rr++) if (rr < r0 || rr > r1) for (let j = 0; j < W; j++) col[(rr * W + j) * 4 + 3] = 0;
    for (let rr = r0; rr <= r1; rr++) {
      const i = rr * STEP, s2 = i * DS, g = T.grade[i], cosG = 1 / Math.sqrt(1 + g * g);
      let p = riding ? eqPhi(lineV * lineV * T.kappa[i], P.G * cosG) * af : T.idealPhi[i];
      // nie über der Kante: knapp darunter begrenzen, zu schnell = Linie färbt sich dort rot
      const lim = (p >= 0 ? T.limR[i] : T.limL[i]) - L.HW - 0.06, over = Math.max(0, Math.abs(p) - lim);
      if (over > 0) p = Math.sign(p) * lim;
      const red = Math.min(1, over / 0.12);
      const cr = 0.18 + (0.88 - 0.18) * red, cg = 0.8 + (0.22 - 0.8) * red, cb = 0.44 + (0.17 - 0.44) * red;
      const d = r ? s2 - r.s : 0, fade = !r ? 1 : d < 0 ? Math.max(0, 1 + d / 12) : Math.max(0, 1 - Math.max(0, d - 90) / 80);
      for (let j = 0; j < W; j++) {
        const x = -1 + 2 * j / L.NCL, k = rr * W + j;
        pointAt(T, s2, p + x * L.HW, 0.012, tmp);
        pos[k * 3] = tmp.x; pos[k * 3 + 1] = tmp.y; pos[k * 3 + 2] = tmp.z;
        col[k * 4] = cr; col[k * 4 + 1] = cg; col[k * 4 + 2] = cb; col[k * 4 + 3] = L.prof[j] * fade;
      }
    }
    L.lo = r0; L.hi = r1;
    L.geo.attributes.position.needsUpdate = true; L.geo.attributes.color.needsUpdate = true;
  }

  function update(r, dt, mode, time) {
    if (mode === 'menu') {
      rider.visible = false;
      const s = (time * 9) % (T.finishS - 40) + 20;
      const S = sample(T, s);
      const lx = S.px + S.fx * 30, ly = S.py + S.fy * 30, lz = S.pz + S.fz * 30;
      setCam(S.px - S.fx * 4, S.py + 9, S.pz - S.fz * 4, lx, ly, lz, 0, 1, 0, 1 - Math.exp(-dt * 3));
      followShadow(S.px, S.py, S.pz);
      return;
    }
    rider.visible = true;
    const S = sample(T, r.s);
    const c = Math.cos(r.phi), si = Math.sin(r.phi);
    pointAt(T, r.s, r.phi, 0, tmp);
    // Basis: X seitlich auf der Oberfläche, Y Normale (zur Kanalmitte), Z nach hinten
    X.set(S.rx * c + S.ux * si, S.uy * si, S.rz * c + S.uz * si);
    Y.set(S.ux * c - S.rx * si, S.uy * c, S.uz * c - S.rz * si);
    Z.set(-S.fx, -S.fy, -S.fz);
    M4.makeBasis(X, Y, Z);
    rider.position.set(tmp.x, tmp.y, tmp.z);
    rider.quaternion.setFromRotationMatrix(M4);

    const pushing = r.state === 'ready' || r.state === 'push';
    runner.visible = pushing; prone.visible = !pushing;
    if (pushing) {
      const ph = r.state === 'push' ? r.age * (8 + r.v * 0.9) : 0;
      legs[0].rotation.x = Math.sin(ph) * 0.7; legs[1].rotation.x = -Math.sin(ph) * 0.7;
    }
    body.rotation.set(0, 0, 0); body.position.set(0, 0, 0);
    if (r.state === 'tipped') { tipRoll = Math.min(1, tipRoll + dt * 5); }
    else tipRoll = Math.max(0, tipRoll - dt * 3);
    body.rotation.z = -Math.sign(r.phi || 1) * tipRoll * 1.9;
    if (r.state === 'crash' && r.crashWhy !== 'abflug') {
      tumble += dt * Math.max(0, r.v) * 0.45;
      body.rotation.set(Math.sin(tumble * 0.7) * 0.6, tumble * 0.4, tumble);
      body.position.y = 0.25 + Math.abs(Math.sin(tumble * 1.3)) * 0.3;
      if (r.v > 0.5 && r.s - lastBloodS > 0.35) {
        lastBloodS = r.s;
        addBlood(r.s, r.phi, 0.12 + rand() * 0.25, 1.5 + rand() * 2.5);
      }
    } else { tumble = 0; lastBloodS = -1; }

    // Kamera hinter dem Fahrer
    const back = pushing ? 6.5 : 4.0;
    const Sb = sample(T, r.s - back);
    const camPhi = r.phi * 0.22;
    aeroCam = r.aeroK || 0; // gleitet mit der Körperhaltung
    const cs = r.s - back, deficit = Math.max(0, -cs); // am Start steht die Kamera hinten im Starthaus
    pointAt(T, Math.max(0, cs), camPhi, pushing ? 2.4 : 1.3 - aeroCam * 0.3, tmp);
    if (deficit) { const S0 = sample(T, 0); tmp.x -= S0.fx * deficit; tmp.y -= S0.fy * deficit; tmp.z -= S0.fz * deficit; }
    const shake = pushing ? 0 : Math.min(0.06, r.v * r.v * 0.00004);
    const px = tmp.x + (Math.random() - 0.5) * shake, py = tmp.y + 0.35 + (Math.random() - 0.5) * shake, pz = tmp.z + (Math.random() - 0.5) * shake;
    const fov = 70 + Math.min(20, r.v * 0.5) + aeroCam * 6;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    pointAt(T, r.s + (pushing ? 6 : 10), r.phi * 0.55, pushing ? 0.1 : 0.3, tmp);
    const roll = r.phi * 0.38;
    const k = r.state === 'crash' ? 1 - Math.exp(-dt * 2) : 1 - Math.exp(-dt * 30);
    setCam(px, py, pz, tmp.x, tmp.y, tmp.z, -Sb.rx * Math.sin(roll), Math.cos(roll), -Sb.rz * Math.sin(roll), k);
    if (r.state === 'crash' && r.crashWhy === 'abflug') {
      if (!fly) {
        const Sc = sample(T, r.crashS), side = r.crashSide || 1;
        pointAt(T, r.crashS, side * (Math.abs(r.crashPhi || 1.6) + 0.1), 0.3, flyPos);
        const v0 = r.crashV || 30;
        // vorwärts + nach außen (seitlich weg von der Bahnmitte) + etwas hoch
        flyVel.set(Sc.fx * v0 * 0.85 + Sc.rx * side * v0 * 0.3, 4 + v0 * 0.08, Sc.fz * v0 * 0.85 + Sc.rz * side * v0 * 0.3);
        pointAt(T, r.crashS - 9, 0, 4.5, flyCam);
        fly = { spin: 0, bounces: 0, rest: false };
      }
      if (!fly.rest) {
        flyVel.y -= 9.81 * dt;
        flyPos.addScaledVector(flyVel, dt);
        fly.spin += dt * (2 + flyVel.length() * 0.25);
        const gh = groundInfo(flyPos.x, flyPos.z).h;
        if (flyPos.y < gh + 0.25) {
          flyPos.y = gh + 0.25;
          if (fly.bounces < 6 && flyVel.length() > 2.5) splat(flyPos.x, gh, flyPos.z, 0.4 + rand() * 0.5);
          flyVel.y = Math.abs(flyVel.y) * 0.32; flyVel.x *= 0.55; flyVel.z *= 0.55; fly.bounces++;
          if (flyVel.length() < 1.2) fly.rest = true;
        }
      }
      runner.visible = false; prone.visible = true;
      rider.position.copy(flyPos);
      rider.rotation.set(fly.spin * 0.9, fly.spin * 0.4, fly.spin * 1.3);
      body.rotation.set(0, 0, 0); body.position.set(0, 0, 0);
      // Kamera bleibt an der Kurve stehen und schaut hinterher
      setCam(flyCam.x, flyCam.y, flyCam.z, flyPos.x, flyPos.y, flyPos.z, 0, 1, 0, 1 - Math.exp(-dt * 3));
    } else fly = null;
    followShadow(rider.position.x, rider.position.y, rider.position.z);
    updateFlakes(dt);
    spV = r.v;
    const dev = r.phi - r.phiEq;
    updateSpray(dt, r.state === 'ride' ? Math.min(1, Math.max(0, (r.scrub - 1.5) / 6)) : 0, dev > 0 ? -1 : 1);
    helmet.position.set(0, 0.29 - 0.08 * aeroCam, -0.6 - 0.04 * aeroCam);
  }
  function followShadow(x, y, z) {
    sun.target.position.set(x, y, z);
    sun.position.set(x + sunDir.x * 80, y + sunDir.y * 80, z + sunDir.z * 80);
  }
  function reset() { clearBlood(); camInit = false; tumble = 0; tipRoll = 0; fly = null; for (const m of splats) { scene.remove(m); m.geometry.dispose(); } splats.length = 0; }

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  // ---------- Ghosts ----------
  const ghosts = {};
  const gX = new THREE.Vector3(), gY = new THREE.Vector3(), gZ = new THREE.Vector3(), gM = new THREE.Matrix4();
  function ghost(key, color) {
    if (ghosts[key]) return ghosts[key];
    const g = rider.clone(true);
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false });
    g.traverse(o => { if (o.isMesh) { o.material = m; o.castShadow = false; } });
    g.position.set(0, -9999, 0); g.rotation.set(0, 0, 0);
    g.children[0].rotation.set(0, 0, 0); g.children[0].position.set(0, 0, 0);
    scene.add(g);
    return (ghosts[key] = g);
  }
  function setGhost(key, color, f) {
    const g = ghost(key, color);
    if (!f) { g.visible = false; return; }
    g.visible = true;
    const [s2, phi, pushing] = f;
    const S = sample(T, s2), c = Math.cos(phi), si = Math.sin(phi);
    pointAt(T, s2, phi, 0, tmp);
    gX.set(S.rx * c + S.ux * si, S.uy * si, S.rz * c + S.uz * si);
    gY.set(S.ux * c - S.rx * si, S.uy * c, S.uz * c - S.rz * si);
    gZ.set(-S.fx, -S.fy, -S.fz);
    gM.makeBasis(gX, gY, gZ);
    g.position.set(tmp.x, tmp.y, tmp.z); g.quaternion.setFromRotationMatrix(gM);
    g.getObjectByName('prone').visible = !pushing;
    g.getObjectByName('runner').visible = !!pushing;
  }
  function hideGhosts() { for (const k in ghosts) ghosts[k].visible = false; }

  // ---------- Feuerwerk über dem Ziel (Bahnrekord) ----------
  const FW_N = 1600, fwPos = new Float32Array(FW_N * 3), fwCol = new Float32Array(FW_N * 3), fwVel = new Float32Array(FW_N * 3), fwLife = new Float32Array(FW_N);
  const fwGeo = new THREE.BufferGeometry();
  fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3)); fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3));
  const fw = new THREE.Points(fwGeo, new THREE.PointsMaterial({ size: 0.9, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  fw.frustumCulled = false; fw.visible = false; scene.add(fw);
  let fwT = 0, fwNext = 0, fwI = 0;
  const FW_COLS = [[1, 0.8, 0.25], [0.18, 0.8, 0.44], [1, 0.25, 0.2], [1, 1, 1], [0.55, 0.75, 1]];
  function fireworks(sec = 6) { fwT = sec; fwNext = 0; fw.visible = true; fwLife.fill(0); }
  function burstAt(x, y, z) {
    const c = FW_COLS[(rand() * FW_COLS.length) | 0];
    for (let k = 0; k < 160; k++) {
      const i = fwI = (fwI + 1) % FW_N, u = rand() * 2 - 1, th = rand() * Math.PI * 2, sp = 9 + rand() * 5, rr = Math.sqrt(1 - u * u);
      fwPos.set([x, y, z], i * 3); fwVel.set([rr * Math.cos(th) * sp, u * sp, rr * Math.sin(th) * sp], i * 3);
      fwCol.set(c, i * 3); fwLife[i] = 1.6 + rand() * 0.6;
    }
  }
  function updateFireworks(dt) {
    if (!fw.visible) return;
    fwT -= dt;
    if (fwT > 0 && (fwNext -= dt) <= 0) {
      fwNext = 0.25 + rand() * 0.35;
      const S = sample(T, T.finishS + 10 + rand() * 30);
      burstAt(S.px + S.rx * (rand() - 0.5) * 30, S.py + 18 + rand() * 12, S.pz + S.rz * (rand() - 0.5) * 30);
    }
    let alive = 0;
    for (let i = 0; i < FW_N; i++) {
      if (fwLife[i] <= 0) { fwPos[i * 3 + 1] = -1e5; continue; }
      alive++; fwLife[i] -= dt;
      fwVel[i * 3 + 1] -= 6 * dt; for (let a = 0; a < 3; a++) { fwVel[i * 3 + a] *= 1 - dt * 1.2; fwPos[i * 3 + a] += fwVel[i * 3 + a] * dt; }
      const f = Math.min(1, fwLife[i]); fwCol[i * 3] *= 1 - dt * 0.4 * (1 - f); fwCol[i * 3 + 1] *= 1 - dt * 0.4 * (1 - f); fwCol[i * 3 + 2] *= 1 - dt * 0.4 * (1 - f);
    }
    fwGeo.attributes.position.needsUpdate = true; fwGeo.attributes.color.needsUpdate = true;
    if (fwT <= 0 && !alive) fw.visible = false;
  }

  return {
    update: (r, dt, mode, time) => { update(r, dt, mode, time); updateLiveLine(mode === 'menu' ? null : r, dt); updateFireworks(dt); }, reset: () => { reset(); fwT = 0; fwLife.fill(0); fw.visible = false; }, addBlood, setGhost, hideGhosts, fireworks,
    render: () => renderer.render(scene, camera),
    get night() { return night; },
  };
}
