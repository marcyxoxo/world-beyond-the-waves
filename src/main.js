// THE WORLD BEYOND THE WAVES — assembly, simulation clock and frame loop.
import * as THREE from 'three';
import { clamp, lerp, smooth, TAU } from './core/math.js';
import { U, SKY } from './core/glsl.js';
import { noiseTexture, causticTexture } from './core/textures.js';
import { createSky } from './world/sky.js';
import { createOcean } from './world/ocean.js';
import { terrainTexture, buildTerrain, height } from './world/terrain.js';
import { buildCity } from './world/city.js';
import { buildNature } from './world/nature.js';
import { buildReef } from './world/reef.js';
import { buildFauna } from './creatures/fauna.js';
import { createWhaleAssets, createWhale, defaultState } from './creatures/whale.js';
import { createSplash } from './fx/splash.js';
import { buildParticles } from './fx/particles.js';
import { createPost } from './fx/post.js';
import { breachState, ambientState, ambientBlowTime, companionState, COMPANIONS, EVENTS, HEAD, bulgeAt, cineP, cineTimeOf, slowRate, mistAt, BLOW_P } from './show/choreo.js';
import { cineCamera, createTour, createRig, createInput, applyShot, newShot, shotIndex, SHOTS, FILM_LENGTH, VIEWS } from './show/cameras.js';
import { createAudio } from './audio/audio.js';
import { buildOccupancy } from './show/occupancy.js';
import { createCuller, UNDER } from './world/cull.js';
import { createUI } from './ui/ui.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

const QUALITY = {
  low: { pr: 1.35, maxPixels: 0.85e6, skySize: 640, particles: 0.36, wake: 256, foam: 256, oceanRings: 150, oceanSegs: 160, foliage: 0.5, fauna: 0.55, whaleTex: 2048, reflScale: 0.34, ao: false, god: 12, godScale: 0.25, shadows: 0, detail: 0.62 },
  medium: { pr: 1.5, maxPixels: 1.6e6, skySize: 1024, particles: 0.62, wake: 384, foam: 512, oceanRings: 175, oceanSegs: 224, foliage: 0.75, fauna: 0.75, whaleTex: 2048, reflScale: 0.45, ao: true, god: 18, godScale: 0.33, shadows: 1024, detail: 0.8 },
  high: { pr: 1.75, maxPixels: 2.8e6, skySize: 1024, particles: 1, wake: 512, foam: 512, oceanRings: 225, oceanSegs: 320, foliage: 1, fauna: 1, whaleTex: 4096, reflScale: 0.52, ao: true, god: 26, godScale: 0.4, shadows: 2048, detail: 1 },
  ultra: { pr: 2, maxPixels: 5.2e6, skySize: 1536, particles: 1.35, wake: 512, foam: 512, oceanRings: 235, oceanSegs: 420, foliage: 1.2, fauna: 1.2, whaleTex: 4096, reflScale: 0.66, ao: true, god: 36, godScale: 0.5, shadows: 4096, detail: 1 },
};
function chooseQuality(gl) {
  const asked = params.get('q') || store.get('wbw.quality');
  if (QUALITY[asked]) return asked;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return 'low';
  const coarse = matchMedia('(pointer:coarse)').matches;
  if (coarse) return Math.min(screen.width, screen.height) < 820 ? 'low' : 'medium';
  if (/intel(?!.*arc)/i.test(gpu) || (navigator.hardwareConcurrency || 4) < 6) return 'medium';
  return 'high';
}

const FILM_T0 = 21;
const W1 = TAU / 118;
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function blendState(from, to, k) {
  if (k <= 0) return from;
  for (const key of ['x', 'y', 'z', 'amp', 'arch', 'turn', 'flap', 'twist', 'sweep', 'glow', 'reveal', 'wet']) from[key] = lerp(from[key], to[key], k);
  for (const key of ['yaw', 'pitch', 'roll']) from[key] = lerpAngle(from[key], to[key], k);
  from.phase = to.phase + Math.atan2(Math.sin(from.phase - to.phase), Math.cos(from.phase - to.phase)) * (1 - k);
  return from;
}
const tick = () => new Promise((r) => setTimeout(r, 30));

async function boot() {
  const canvas = document.getElementById('view');
  const handlers = {};
  const ui = createUI(handlers);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 unavailable');
  } catch (e) { ui.fail('This world needs WebGL 2. Try a recent Chrome, Safari, Edge or Firefox with hardware acceleration on.'); return; }
  const qName = chooseQuality(renderer.getContext());
  const Q = { name: qName, ...QUALITY[qName] };
  if (params.has('sky')) Q.skySize = +params.get('sky');
  ui.quality(qName);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = Q.shadows > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  if (TEST) renderer.debug.checkShaderErrors = true;

  const step = async (label, f) => { ui.progress(label, f); await tick(); };

  await step('Lighting the sky', 0.04);
  U.uNoise.value = noiseTexture(256);
  U.uCaustic.value = causticTexture(256);
  const sky = createSky(renderer, Q);
  const { cube, env } = sky.environment(renderer);

  await step('Raising the coast', 0.16);
  const terrainTex = terrainTexture();
  const opaque = new THREE.Scene(), sea = new THREE.Scene(), air = new THREE.Scene();
  opaque.add(buildTerrain(Q.detail < 0.7 ? 0.76 : (Q.detail < 1 ? 0.88 : 1)));

  await step('Filling the ocean', 0.26);
  const ocean = createOcean(renderer, Q, terrainTex, cube);

  await step('Growing the city', 0.36);
  const city = buildCity(Q);
  opaque.add(city.group); air.add(...city.air);

  await step('Planting the shore', 0.5);
  const culler = createCuller();
  const nature = buildNature(Q, culler);
  opaque.add(nature.group); if (nature.air.length) air.add(...nature.air);

  await step('Seeding the reefs', 0.6);
  const reef = buildReef(Q, culler);
  opaque.add(reef.group);

  await step('Waking the sea life', 0.68);
  const fauna = buildFauna(Q);
  opaque.add(fauna.solid); sea.add(fauna.sea); air.add(fauna.air);

  await step('Drawing the leviathan', 0.78);
  const assets = createWhaleAssets(Q);
  const whale = createWhale(assets, { main: true, motes: Math.round(2600 * Math.max(0.5, Q.particles)), seed: 12 });
  const pod = COMPANIONS.map((c, i) => createWhale(assets, { scale: c.scale, tint: c.tint, motes: Math.round(240 * Q.particles), seed: 40 + i }));
  const motesOf = (w) => {
    const m = w.group.children.find((c) => c.isPoints); if (!m) return;
    const holder = new THREE.Group(); holder.matrixAutoUpdate = false; holder.matrix = w.group.matrixWorld; holder.add(m); air.add(holder);
  };
  for (const w of [whale, ...pod]) { opaque.add(w.group); motesOf(w); }

  await step('Teaching water to fly', 0.88);
  const splash = createSplash(Q, whale.samples, cube);
  air.add(splash.group);
  const motes = buildParticles(Q, city.vents);
  sea.add(motes.sea); air.add(motes.air);

  // ------------------------------------------------------------ light rig
  const hemi = new THREE.HemisphereLight(0x6a58c8, 0x0a3a48, 0.75);
  const key = new THREE.DirectionalLight(0xe9a4ee, 1.75);
  const rim = new THREE.DirectionalLight(0xff8650, 1.05); rim.position.copy(SKY.sunDir).setY(0.2).multiplyScalar(100);
  const fill = new THREE.DirectionalLight(0x2fd4ff, 0.55); fill.position.set(-70, 36, 52);
  const lamp = new THREE.SpotLight(0xc4ecff, 0, 150, 0.46, 0.65, 1.25);
  opaque.add(hemi, key, key.target, rim, fill, lamp, lamp.target);
  opaque.environment = env; sea.environment = env; air.environment = env;
  opaque.environmentIntensity = 1.05;
  if (Q.shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(Q.shadows, Q.shadows);
    Object.assign(key.shadow.camera, { left: -105, right: 105, top: 105, bottom: -105, near: 20, far: 560 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.5; key.shadow.radius = 2.2;
  }
  const post = createPost(renderer, Q);
  const audio = createAudio();

  // ------------------------------------------------------------ state
  const camera = new THREE.PerspectiveCamera(55, 1, 0.25, 12000);
  camera.layers.enable(UNDER);
  const mirror = { n: 0, w: 0, pos: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), now: new THREE.Vector3() };
  const viewFrustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4(), bounds = new THREE.Sphere();
  const sim = { started: false, mode: 'film', time: FILM_T0, cineT: 0, tourT: 0, p: null, seq: null, paused: false, amb: 0, lens: 0, lensSeed: 1, camY: 10, fadeJob: null, fade: 0, lastBlow: -1e9, caption: -1, hidden: false };
  const rig = createRig(whale, buildOccupancy([city.group, reef.group, nature.group]));
  reef.register();
  const tour = createTour(whale, fauna);
  const shot = newShot();
  const input = createInput(canvas, (kind) => handlers.intent(kind));
  const stA = defaultState(), stB = defaultState(), stC = defaultState();
  const v = new THREE.Vector3(), fwd = new THREE.Vector3(), head = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), power: 0 };
  const threats = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];

  for (const e of EVENTS) ocean.addEvent(e[1], e[2], e[0], e[3], e[4], HEAD.x, HEAD.y);

  const syncAmbient = (p) => { const want = -37.49 - (sim.time + 36 - p); sim.amb = ((want % 118) + 118) % 118; };

  const breachP = () => (sim.mode === 'film' ? (sim.cineT > FILM_LENGTH ? cineP(FILM_LENGTH) + sim.cineT - FILM_LENGTH : cineP(sim.cineT)) : sim.p);

  function whalePose(p) {
    let st;
    if (p === null) st = ambientState(sim.time + sim.amb, stA);
    else {
      st = breachState(p, stB);
      if (p > 29) st = blendState(st, ambientState(sim.time + sim.amb, stC), smooth(29, 44, p));
    }
    whale.pose(st);
    return st;
  }

  const wakeS = [0.02, 0.2, 0.4, 0.6, 0.82, 1.02];
  function emitWake(p) {
    for (const w of [whale, ...pod]) {
      const k = w.scale;
      for (const s of wakeS) {
        w.spinePoint(s, v);
        const d = Math.abs(v.y);
        if (d < 15 * k + 1) {
          const near = clamp(1 - d / (7 * k + 1), 0, 1), deep = clamp(1 - d / (15 * k + 1), 0, 1);
          ocean.wake.add(v.x, v.z, (5.2 + 3.6 * (1 - s)) * k + 1, near * 0.95 * (k < 1 ? 0.6 : 1), deep * 1.25);
        }
      }
    }
    if (p !== null) {
      // light and disturbance welling up ahead of the rise
      const hump = bulgeAt(p);
      if (hump && hump[2] > 0.05) { ocean.wake.add(hump[0], hump[1], 13, hump[2] * 0.22, hump[2] * 1.05); ocean.wake.add(hump[0] + 7, hump[1] - 2.5, 8, hump[2] * 0.1, hump[2] * 0.7); }
      if (p > -0.4 && p < 1.8) ocean.wake.add(4, -126.5, 10, 1.4, 1.4);
      if (p > 7.34 && p < 8.5) for (let i = -2; i <= 2; i++) ocean.wake.add(-19.5 + HEAD.x * i * 10, -118.6 + HEAD.y * i * 10, 12 - Math.abs(i) * 1.5, 1.35, 1.15);
      if (p > 8.7 && p < 9.3) ocean.wake.add(-19.5, -118.6, 9, 1.8, 1);
      if (p > 9.2 && p < 9.9) ocean.wake.add(5, -127.5, 10, 1.5, 1);
    }
  }

  // deterministic replay of the water's memory after any jump in time
  function rebuildWake() {
    ocean.wake.clear(renderer);
    const p = breachP();
    const saved = sim.time, savedCine = sim.cineT;
    const span = 11, dt = 0.18;
    for (let q = span; q > 0; q -= dt) {
      sim.time = saved - q;
      const pq = p === null ? null : p - q;
      whalePose(pq === null || pq < -30 ? (p === null ? null : -30) : pq);
      pod.forEach((w, i) => w.pose(companionState(i, sim.time, w.state)));
      emitWake(pq);
      ocean.wake.step(renderer, dt);
    }
    sim.time = saved; sim.cineT = savedCine;
  }

  // ------------------------------------------------------------ sizing
  let scale = 1, viewW = 2, viewH = 2;
  function resize() {
    const cw = Math.max(2, window.innerWidth), ch = Math.max(2, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, Q.pr);
    let w = cw * dpr * scale, h = ch * dpr * scale;
    const cap = Q.maxPixels * scale * scale;
    if (w * h > cap) { const k = Math.sqrt(cap / (w * h)); w *= k; h *= k; }
    viewW = Math.round(w); viewH = Math.round(h);
    renderer.setSize(viewW, viewH, false);
    post.setSize(viewW, viewH, ocean);
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------ one frame
  function update(dt) {
    if (sim.recorder && (sim.mode !== 'film' || sim.cineT > FILM_LENGTH + 0.3)) finishRecording();
    const film = sim.mode === 'film';
    if (!sim.paused) {
      if (film) { if (sim.started) { sim.cineT += dt; sim.time = FILM_T0 + sim.cineT; } else sim.time += dt; }
      else {
        sim.time += dt;
        if (sim.p !== null) {
          sim.p += dt * (sim.seq ? slowRate(sim.p) : 1);
          if (sim.p > 44) sim.p = null;
        }
        if (sim.mode === 'tour') sim.tourT += dt;
      }
    }
    if (film && sim.cineT > FILM_LENGTH + 0.1 && !sim.ended) { sim.ended = true; syncAmbient(cineP(FILM_LENGTH)); ui.endCard(true); }
    if (sim.seq && sim.p !== null && sim.p > 14.6 && !sim.fadeJob) dip(() => { sim.seq = null; });
    if (sim.fadeJob) {
      const J = sim.fadeJob; J.t += dt;
      if (!J.done && J.t >= 0.34) { J.done = true; J.fn(); }
      sim.fade = J.t < 0.34 ? J.t / 0.34 : 1 - (J.t - 0.34) / 0.55;
      if (J.t > 0.9) { sim.fadeJob = null; sim.fade = 0; }
    }
    const p = breachP();
    U.uTime.value = sim.time;

    const st = whalePose(p);
    whale.lights(0, p === null ? 1 : 1 + 1.5 * Math.exp(-Math.pow((p + 1.6) / 1.9, 2)));
    pod.forEach((w, i) => w.pose(companionState(i, sim.time, w.state)));

    // water, spray and mist
    const breaching = p !== null && p > -20 && p < 40;
    U.uPhys.value = breaching ? p : -1000;
    U.uMist.value = breaching ? mistAt(p) : 0;
    const b = breaching ? bulgeAt(p) : null;
    if (b) ocean.setBulge(b[0], b[1], b[2], b[3]);
    else if (p === null && st.surf > 0.35) { whale.spinePoint(0.2, v); ocean.setBulge(v.x, v.z, 0.55 * smooth(0.35, 0.8, st.surf) * smooth(1, -3, v.y), 11); }
    else ocean.setBulge(0, 0, 0, 1);
    splash.setBreachActive(breaching && p > -1.6 && p < 24);
    if (p === null) {
      const off = sim.amb, tb = ambientBlowTime(sim.time + off) - off;
      if (sim.time >= tb && sim.time - tb < 0.6 && Math.abs(tb - sim.lastBlow) > 1) { sim.lastBlow = tb; whale.spinePoint(0.19, v); v.y = Math.max(v.y + 2.6, 0.4); splash.blow(v, tb); audio.event('blow', v); }
    }
    if (!sim.paused && dt > 0) { emitWake(breaching ? p : null); for (const bt of city.boatDef) if (bt.x !== undefined) ocean.wake.add(bt.x - bt.hx * 6 * bt.s, bt.z - bt.hz * 6 * bt.s, 2.6 * bt.s, 0.85, 0.4); ocean.wake.step(renderer, Math.min(dt, 0.1)); }

    // camera
    if (film) {
      const t = Math.min(sim.cineT, FILM_LENGTH);
      cineCamera(t, cineP(t), shot);
      if (sim.cineT > FILM_LENGTH) { const k = sim.cineT - FILM_LENGTH; shot.pos.x += Math.sin(k * 0.05) * 38; shot.pos.y += Math.sin(k * 0.031) * 12; }
    } else if (sim.seq) {
      cineCamera(clamp(cineTimeOf(sim.p), 29, 56), sim.p, shot);
    } else if (sim.mode === 'tour') {
      const info = tour.sample(sim.tourT, shot);
      if (info.index !== sim.caption) { sim.caption = info.index; ui.caption(info.name, 'Director’s tour'); }
    } else rig.update(dt, input, camera, shot);
    input.consume();
    applyShot(camera, shot, window.innerWidth / Math.max(1, window.innerHeight));
    const cy = camera.position.y;

    // lens effects: droplets when breaking back into air
    if (!film && !sim.seq) {
      if (sim.camY < -0.15 && cy >= -0.15) { sim.lens = 1; sim.lensSeed = (sim.lensSeed % 97) + 1; }
      sim.lens = Math.max(0, sim.lens - dt / 2.8);
    } else sim.lens = 0;
    if ((sim.camY < 0) !== (cy < 0) && sim.started) audio.event('surface', camera.position);
    sim.camY = cy;

    // her smaller kin are skipped while out of sight
    camera.updateMatrixWorld();
    viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const w of [whale, ...pod]) { w.spinePoint(0.45, bounds.center); bounds.radius = 42 * w.scale; w.group.visible = bounds.center.y > -5 && w === whale ? true : viewFrustum.intersectsSphere(bounds); }

    // creatures and city
    whale.spinePoint(0.28, v); threats[0].set(v.x, v.y, v.z, 25);
    whale.spinePoint(0.72, v); threats[1].set(v.x, v.y, v.z, 15);
    threats[2].set(camera.position.x, camera.position.y, camera.position.z, cy < 0 ? (sim.mode === 'sub' ? 10 : 6.5) : 0.01);
    fauna.update(sim.time, threats, breaching ? smooth(-8, -3, p) * smooth(9, 3, p) : 0);
    city.update(sim.time, camera);

    // lamp + shadows follow the viewer
    camera.getWorldDirection(fwd);
    const sub = !film && !sim.seq && sim.mode === 'sub';
    lamp.intensity = sub ? 300 : 0;
    lamp.position.copy(camera.position); lamp.position.y -= 1.2;
    lamp.target.position.copy(camera.position).addScaledVector(fwd, 20);
    head.power = sub ? 1 : 0; head.pos.copy(camera.position).addScaledVector(fwd, 1.5); head.pos.y -= 1.1; head.dir.copy(fwd);
    if (Q.shadows) {
      const reach = clamp(Math.abs(cy) * 1.2 + 45, 45, 95);
      v.copy(camera.position).addScaledVector(fwd, reach); v.y = Math.min(v.y, 20);
      if (breaching && p > -2 && p < 12) v.set(-6, 8, -122);
      v.x = Math.round(v.x / 3) * 3; v.y = Math.round(v.y / 3) * 3; v.z = Math.round(v.z / 3) * 3;
      key.target.position.copy(v); key.position.copy(v).addScaledVector(SKY.keyDir, 280);
    } else { key.position.copy(SKY.keyDir).multiplyScalar(100); }
    key.target.updateMatrixWorld(); lamp.target.updateMatrixWorld();

    // interface + sound
    const idx = film ? shotIndex(sim.cineT) : -1;
    if (film && sim.started && idx !== sim.caption) { sim.caption = idx; ui.caption(idx === 0 ? '' : SHOTS[idx].name, SHOTS[idx].line); }
    ui.film(film && sim.started, Math.min(1, sim.cineT / FILM_LENGTH), idx);
    ui.titleCard(film && sim.started && sim.cineT > 1.4 && sim.cineT < 7.4);
    if (film && sim.cineT > 58.2) ui.endCard(true);
    ui.sub(sub, Math.max(0, -cy), Math.atan2(fwd.x, -fwd.z), sub ? contacts() : null);
    ui.flying(!film && !sim.seq && rig.flies() && sim.mode !== 'tour');
    ui.cinema(film || !!sim.seq || sim.mode === 'tour');
    input.flyable = !film && !sim.seq && sim.mode !== 'tour' && rig.flies();

    whale.spinePoint(0.3, v);
    audio.update({ dt, time: sim.time, cam: camera, fwd, y: cy, whale: v, p: breaching ? p : null, paused: sim.paused, film: film ? sim.cineT : null, ground: height(camera.position.x, camera.position.z), sub });
  }

  const contactList = [];
  function contacts() {
    contactList.length = 0;
    for (const w of [whale, ...pod]) { w.spinePoint(0.4, v); contactList.push([v.x - camera.position.x, v.z - camera.position.z, w.scale]); }
    for (const m of fauna.mantas.list) contactList.push([m.mesh.position.x - camera.position.x, m.mesh.position.z - camera.position.z, 0.12]);
    return contactList;
  }

  const fx = { fade: 0, letter: 0, wash: 0, lens: 0, seed: 1, exposure: 1, bloom: 0.2, head: null, sub: 0, under: 0 };
  function draw() {
    const film = sim.mode === 'film', cy = camera.position.y;
    fx.fade = Math.max(sim.started ? shot.fade : 0, sim.fade);
    fx.letter = ((film && sim.cineT < 58.5) || sim.seq) && !sim.hidden ? 1 : 0;
    fx.wash = Math.max(shot.wash, sim.started ? clamp(1 - Math.abs(cy) / 0.9, 0, 1) * 0.65 : 0);
    fx.lens = Math.max(shot.lens, sim.lens); fx.seed = film || sim.seq ? 7 : sim.lensSeed;
    fx.exposure = shot.exposure; fx.bloom = shot.bloom;
    fx.sub = sim.mode === 'sub' && !sim.seq ? 1 : 0;
    fx.head = head.power ? head : null;
    fx.under = cy < 0 ? clamp(-cy / 0.4, 0, 1) * (fx.sub ? 0.4 : 1) : 0;
    culler.update(camera);
    // on lighter hardware the mirror is redrawn every other frame while the view holds steady
    camera.getWorldDirection(mirror.now);
    const reuse = Q.detail < 1 && !TEST && (++mirror.n & 1) === 1 && camera.position.distanceToSquared(mirror.pos) < 2.5 && mirror.now.dot(mirror.dir) > 0.9996 && mirror.w === canvas.width;
    if (!reuse) { mirror.pos.copy(camera.position); mirror.dir.copy(mirror.now); mirror.w = canvas.width; }
    post.render({ camera, sky, opaque, sea, air, ocean, fx, reflect: !reuse });
  }

  // ------------------------------------------------------------ commands
  function dip(fn) { sim.fadeJob = { t: 0, done: false, fn }; }
  const leaveFilm = () => {
    if (sim.mode !== 'film') return;
    const p = breachP();
    sim.p = p !== null && p > -13.5 && p < 44 ? p : null;
    if (sim.p !== null && sim.cineT <= FILM_LENGTH) syncAmbient(sim.p);
    sim.ended = false; ui.endCard(false); ui.titleCard(false);
  };
  function enterMode(name, instant) {
    const go = () => {
      leaveFilm();
      sim.seq = null; sim.paused = false; sim.caption = -1;
      if (name === 'tour') { sim.mode = 'tour'; sim.tourT = 0; }
      else { sim.mode = name; rig.enter(name, camera, companionState(1, sim.time, pod[1].state)); }
      ui.mode(name);
    };
    if (instant || name === 'free') go(); else dip(go);
  }
  function startFilm(t = 0) {
    sim.mode = 'film'; sim.cineT = t; sim.time = FILM_T0 + t; sim.seq = null; sim.p = null; sim.paused = false; sim.ended = false; sim.caption = -1; sim.amb = 0;
    ui.endCard(false); ui.mode('film');
    rebuildWake();
  }
  function triggerBreach() {
    if (sim.mode === 'film') { dip(() => { startFilm(29.4); sim.started = true; }); return; }
    if (sim.seq) return;
    dip(() => {
      sim.p = -9.4; sim.seq = { on: true }; syncAmbient(sim.p); sim.paused = false;
      rebuildWake(); ui.hint(false); ui.caption('The Breach', 'Touch or drag to take the camera back');
    });
  }

  function finishRecording() {
    const rec = sim.recorder; sim.recorder = null; ui.recording(false);
    if (rec && rec.state !== 'inactive') rec.stop();
  }
  function record() {
    if (sim.recorder) return;
    if (!window.MediaRecorder || !canvas.captureStream) { ui.toast('This browser cannot record the canvas'); return; }
    audio.start();
    try {
      const stream = canvas.captureStream(60);
      const sound = audio.stream(); if (sound) for (const t of sound.getAudioTracks()) stream.addTrack(t);
      const mimeType = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 14e6 });
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onstop = () => {
        const type = (mimeType || 'video/webm').split(';')[0];
        sim.clip = { blob: new Blob(parts, { type }), name: `world-beyond-the-waves.${type.includes('mp4') ? 'mp4' : 'webm'}` };
        ui.clipReady(true); ui.toast('Your recording is ready to save');
      };
      sim.started = true;
      dip(() => { startFilm(0); sim.recorder = rec; rec.start(1000); ui.recording(true); });
    } catch (e) { ui.toast('Recording could not start here'); }
  }

  Object.assign(handlers, {
    record,
    saveClip() { if (sim.clip) saveFile(sim.clip.blob, sim.clip.name); },
    begin(kind) {
      sim.started = true; audio.start();
      if (kind === 'film') dip(() => startFilm(0));
      else dip(() => { startFilm(0); sim.mode = 'film'; enterMode('coast', true); rig.az = 0.62; });
    },
    intent(kind) {
      if (!sim.started) return;
      if (kind === 'tap' || kind === 'down') { if (kind === 'tap') ui.poke(); return; }
      if (sim.fadeJob) return;
      if (sim.seq) { sim.seq = null; if (sim.mode !== 'tour' && rig.flies()) ui.mode(sim.mode); return; }
      if (sim.mode === 'film' && sim.cineT > 0.6) { enterMode('free', true); ui.toast('The camera is yours'); }
      else if (sim.mode === 'tour') { enterMode('free', true); ui.toast('The camera is yours'); }
    },
    mode(name) { sim.started = true; if (name === 'film') dip(() => startFilm(0)); else enterMode(name); },
    breach: triggerBreach,
    replay() { sim.started = true; dip(() => startFilm(0)); },
    shot(i) { sim.started = true; dip(() => startFilm(SHOTS[i].t0 + (i ? 0.02 : 0))); },
    pause() { sim.paused = !sim.paused; ui.paused(sim.paused); },
    lift(x) { input.lift = x; },
    volume(x) { audio.setVolume(x); },
    mute() { audio.start(); ui.muted(audio.toggleMute()); },
    quality(name) { store.set('wbw.quality', name); const u = new URL(location.href); u.searchParams.set('q', name); try { if (window.claude) location.reload(); else location.replace(u.href); } catch { location.reload(); } },
    hud() { sim.hidden = !sim.hidden; ui.hidden(sim.hidden); },
    fullscreen() { const d = document; if (d.fullscreenElement) d.exitFullscreen?.(); else d.documentElement.requestFullscreen?.().catch(() => ui.toast('Fullscreen is not available here')); },
    photo() {
      draw();
      canvas.toBlob((blob) => { if (blob) saveFile(blob, `world-beyond-the-waves-${Date.now() % 1e7}.png`); }, 'image/png');
    },
  });

  async function saveFile(blob, filename) {
    try {
      if (window.claude && window.claude.use) {
        const d = await window.claude.use('downloads');
        if (!d) { ui.toast('Saving is not available here. Use a screenshot instead.'); return; }
        await d.save({ filename, data: blob }); return;
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000); ui.toast(/\.png$/.test(filename) ? 'Photograph saved' : 'Recording saved');
    } catch (e) { if (e && e.code === 'declined') return; ui.toast('Could not save here. Try opening the page in a browser.'); }
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) return;
    if (/^Digit[1-8]$/.test(e.code)) handlers.shot(+e.code.slice(5) - 1);
    else if (e.code === 'KeyB') handlers.breach();
    else if (e.code === 'KeyM') handlers.mute();
    else if (e.code === 'KeyH') handlers.hud();
    else if (e.code === 'KeyF') handlers.fullscreen();
    else if (e.code === 'KeyR') handlers.replay();
    else if (e.code === 'KeyP') handlers.pause();
    else if (e.code === 'KeyC') { const order = ['tour', 'free', 'whale', 'eye', 'coast', 'city', 'aerial', 'under', 'deep', 'sub']; handlers.mode(order[(order.indexOf(sim.mode) + 1) % order.length]); }
  });
  document.addEventListener('visibilitychange', () => audio.visible(!document.hidden));
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.fail('The graphics context was lost. Reload to return to the sea.'); });

  // ------------------------------------------------------------ warm up and run
  await step('Letting the tide settle', 0.95);
  sim.cineT = 0; sim.time = FILM_T0;
  rebuildWake();
  update(0.016); draw();
  await tick();
  ui.progress('Ready', 1);

  if (TEST) {
    ui.testMode();
    const still = () => { update(0); draw(); };
    window.__world = {
      ready: true, quality: qName,
      film(t) { sim.started = true; startFilm(t); sim.paused = true; ui.testMode(); for (let i = 0; i < 2; i++) still(); },
      view(name, time = 33) {
        const V = VIEWS[name];
        ui.endCard(false); ui.hidden(true);
        sim.started = true; sim.mode = 'free'; sim.seq = null; sim.paused = true; sim.time = time; sim.amb = 0;
        sim.p = V.p ?? null; rebuildWake();
        rig.enter('free', camera); rig.pos.set(...V.pos); const d = new THREE.Vector3(...V.look).sub(rig.pos).normalize(); rig.yaw = Math.atan2(-d.x, -d.z); rig.pitch = Math.asin(d.y);
        still(); camera.fov; shot.fov = V.fov; applyShot(camera, shot, window.innerWidth / window.innerHeight); draw();
      },
      cam(pos, look, o = {}) {
        ui.endCard(false); ui.hidden(true);
        sim.started = true; sim.mode = 'free'; sim.seq = null; sim.paused = true; sim.time = o.time ?? 33; sim.amb = 0; sim.p = o.p ?? null;
        rebuildWake(); still(); shot.pos.set(...pos); shot.look.set(...look); shot.fov = o.fov ?? 55; shot.roll = 0; shot.fade = 0; shot.wash = 0; shot.lens = 0; shot.exposure = o.exposure ?? 1.05;
        applyShot(camera, shot, window.innerWidth / window.innerHeight); draw();
      },
      mode(name, seconds = 3) { ui.testMode(); ui.endCard(false); ui.hidden(false); sim.started = true; sim.p = null; sim.time = 33; sim.amb = 0; enterMode(name, true); sim.fadeJob = null; sim.fade = 0; rebuildWake(); for (let t = 0; t < seconds; t += 0.25) update(0.25); sim.paused = true; draw(); },
      tour(i, u = 0.5) { ui.testMode(); ui.endCard(false); sim.started = true; enterMode('tour', true); sim.time = 33; sim.amb = 0; sim.p = null; sim.tourT = tour.startOf(i) + tour.list[i].dur * u; sim.paused = true; rebuildWake(); still(); },
      whaleSkin() { sim.started = true; sim.mode = 'tour'; sim.time = 33; sim.amb = 0; sim.p = null; sim.paused = true; sim.tourT = tour.startOf(1) + 6; rebuildWake(); still(); },
      step(dt, n = 1) { sim.paused = false; for (let i = 0; i < n; i++) update(dt); draw(); },
      run(name, ...a) { handlers[name](...a); },
      pick(nx, ny) {
        const rc = new THREE.Raycaster(); rc.layers.enableAll(); rc.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), camera);
        const hits = rc.intersectObjects([opaque, sea, air], true).filter((h) => h.object.isMesh).slice(0, 3);
        return hits.map((h) => ({ d: +h.distance.toFixed(1), p: h.point.toArray().map((x) => +x.toFixed(1)), key: h.object.material.customProgramCacheKey ? h.object.material.customProgramCacheKey().slice(0, 40) : h.object.material.type, inst: h.instanceId, verts: h.object.geometry.attributes.position.count, scale: h.object.scale.x, op: h.object.position.toArray().map((x) => +x.toFixed(0)) }));
      },
      perf() {
        renderer.info.autoReset = false; renderer.info.reset(); draw();
        const out = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, points: renderer.info.render.points };
        renderer.info.autoReset = true;
        const meshes = [];
        for (const s of [opaque, sea, air]) s.traverse((o) => { if (o.geometry && o.visible) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : (g.isInstancedBufferGeometry ? Math.min(g.instanceCount, 1e6) : 1)); if (!o.isPoints) meshes.push([o.material.isShaderMaterial ? 'sm ' + ((o.material.vertexShader.match(/(attribute|in) [^;]+;/) || [''])[0]) + ' ' + ((o.material.vertexShader.match(/uniform [^;]+;/g) || []).slice(-1)[0] || '').slice(0, 60) : o.material.customProgramCacheKey().slice(0, 18), Math.round(n), o.isInstancedMesh ? o.count : 0, o.frustumCulled]); } });
        meshes.sort((a, b) => b[1] - a[1]);
        const by = {}; for (const [k, n] of meshes) by[k] = (by[k] || 0) + n;
        const gl = renderer.getContext(); let samplers = 0;
        for (const pr of renderer.info.programs) { const P = pr.program; let n = 0; const c = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS); for (let i = 0; i < c; i++) { const u = gl.getActiveUniform(P, i); if (u.type === gl.SAMPLER_2D || u.type === gl.SAMPLER_CUBE || u.type === gl.SAMPLER_2D_SHADOW) n += u.size; } samplers = Math.max(samplers, n); }
        out.samplers = samplers;
        out.by = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 14);
        out.top = meshes.slice(0, 12);
        return out;
      },
      uncull() { culler.reveal(); const u = culler.update; culler.update = () => {}; draw(); culler.update = u; },
      info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs.length, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, w: viewW, h: viewH, mode: sim.mode, p: breachP(), t: sim.cineT, cam: camera.position.toArray().map((x) => +x.toFixed(1)) }; },
    };
    return;
  }

  ui.ready();
  let last = performance.now(), ema = 16.7, since = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = (now - last) / 1000; last = now;
    const dt = clamp(raw, 0, 0.05);
    update(dt); draw();
    // keep motion fluid: trade resolution, never features
    if (sim.started && raw < 0.25) { ema = lerp(ema, raw * 1000, 0.05); since += raw; }
    if (since > 2.5 && !sim.recorder) {
      since = 0;
      if (ema > 30 && scale > 0.56) { scale = Math.max(0.55, scale * 0.86); resize(); }
      else if (ema < 17.5 && scale < 1) { scale = Math.min(1, scale * 1.09); resize(); }
    }
  }
  requestAnimationFrame(loop);
}

boot().catch((e) => {
  console.error(e);
  const el = document.getElementById('fail');
  if (el) { el.hidden = false; el.textContent = `Something went wrong while building the world: ${e.message || e}`; }
});
