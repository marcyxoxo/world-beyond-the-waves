// The camera department: an eight-shot film that is a pure function of time, a director's
// tour, and interactive rigs (free flight, whale follow, eye approach, orbits, submarine).
import * as THREE from 'three';
import { clamp, lerp, smooth, track, noise2, TAU } from '../core/math.js';
import { makeSpine, computeSpine, deformPoint, stateMatrix, defaultState, WL } from '../creatures/whale.js';
import { breachState, cineP } from './choreo.js';
import { height } from '../world/terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const _st = defaultState(), _sp = makeSpine(), _m = new THREE.Matrix4(), _rest = new THREE.Vector3();
// where a point of the whale's spine is at any breach time (seekable lagged follows)
export function whaleAt(p, s, out = new THREE.Vector3()) {
  breachState(p, _st); computeSpine(_st, _sp);
  _rest.set(0, 0, (0.4 - s) * WL);
  deformPoint(_sp, _st, _rest, s, 0, 0, out);
  return out.applyMatrix4(stateMatrix(_st, 1, _m));
}

export const SHOTS = [
  { t0: 0, t1: 9, name: 'The Planet', line: 'Where the tide keeps time with the rings' },
  { t0: 9, t1: 17.5, name: 'The City', line: 'Grown from light, coral and shell' },
  { t0: 17.5, t1: 25, name: 'Beneath the Surface', line: 'Half the city lives below' },
  { t0: 25, t1: 31.5, name: 'The Shadow', line: 'Something remembers the sky' },
  { t0: 31.5, t1: 36.5, name: 'The Approach', line: '' },
  { t0: 36.5, t1: 45, name: 'The Breach', line: '' },
  { t0: 45, t1: 51.5, name: 'The Impact', line: '' },
  { t0: 51.5, t1: 62, name: 'The Reveal', line: 'The world beyond the waves' },
];
export const FILM_LENGTH = 62;
export const shotIndex = (t) => { let i = 0; while (i < SHOTS.length - 1 && t >= SHOTS[i].t1) i++; return i; };

const ease = (u, k = 0.5) => lerp(u, u * u * (3 - 2 * u), k);
const _o = [0, 0, 0];
const path = (rows, u, out) => { track(rows, u, _o); return out.set(_o[0], _o[1], _o[2]); };
const bell = (x, c, w) => Math.exp(-Math.pow((x - c) / w, 2));
const shake = (out, t, amp) => {
  if (amp <= 0.001) return;
  out.pos.x += noise2(t * 11.3, 2.1) * amp; out.pos.y += noise2(t * 13.7, 7.7) * amp * 0.8;
  out.look.x += noise2(t * 9.1, 4.4) * amp * 1.6; out.look.y += noise2(t * 12.2, 9.9) * amp * 1.6;
  out.roll += noise2(t * 6.3, 1.3) * amp * 0.012;
};

export const newShot = () => ({ pos: V(0, 0, 0), look: V(0, 0, -1), fov: 50, roll: 0, fade: 0, wash: 0, lens: 0, exposure: 1, bloom: 0.22, pull: 1 });
const _a = V(0, 0, 0), _b = V(0, 0, 0);
const reset = (o) => { o.roll = 0; o.fade = 0; o.wash = 0; o.lens = 0; o.exposure = 1; o.bloom = 0.22; o.pull = 1; };

// the film. t in seconds; p is the breach clock that goes with it
export function cineCamera(t, p, out) {
  reset(out);
  const i = shotIndex(t), S = SHOTS[i], u = clamp((t - S.t0) / (S.t1 - S.t0), 0, 1);
  switch (i) {
    case 0: {
      const k = ease(u, 0.45);
      path([[0, -58, 15, 172], [0.5, -55, 8.6, 132], [1, -50.5, 5.4, 94]], k, out.pos);
      path([[0, 4, 128, -500], [0.55, 14, 96, -500], [1, 28, 62, -500]], k, out.look);
      out.fov = 56 - 3 * k;
      out.fade = 1 - smooth(0, 2.0, t);
      break;
    }
    case 1: {
      const k = ease(u, 0.35);
      path([[0, -152, 25, -246], [0.45, -62, 31, -352], [1, 88, 22, -452]], k, out.pos);
      path([[0, -100, 42, -430], [0.5, 56, 62, -566], [1, 228, 50, -642]], k, out.look);
      out.fov = 54;
      break;
    }
    case 2: {
      const k = ease(u, 0.3);
      path([[0, 92, 17, -455], [0.27, 95, 1.1, -470], [0.58, 82, -18, -462], [1, 41, -28, -421]], k, out.pos);
      path([[0, 178, -2, -600], [0.4, 168, -30, -590], [1, 118, -33, -560]], k, out.look);
      out.fov = 62;
      out.fade = bell(t, 25, 0.32);
      out.exposure = 1 + 0.12 * smooth(0.25, 0.5, u);
      break;
    }
    case 3: {
      const k = ease(u, 0.5);
      out.pos.set(lerp(98, 69, k), lerp(-43, -48, k), lerp(-110, -102, k));
      whaleAt(p - 0.55, 0.28, out.look); out.look.y += 1.5;
      out.fov = lerp(46, 48, k); out.pull = 1.22;
      out.fade = bell(t, 25, 0.32);
      out.exposure = 1.24;
      break;
    }
    case 4: {
      if (t < 34.5) {
        const k = (t - 31.5) / 3;
        out.pos.set(lerp(30, 27, k), lerp(-35, -22, ease(k, 0.6)), lerp(-104, -100, k));
        whaleAt(p - 0.3, 0.2, out.look);
        out.fov = 59; out.pull = 1.14; out.exposure = 1.24;
        out.fade = bell(t, 34.5, 0.1);
      } else {
        const k = (t - 34.5) / 2;
        out.pos.set(lerp(-31, -26.5, k), lerp(2.15, 2.5, k), lerp(-65, -69.5, k));
        out.look.set(9, lerp(0.4, 2.6, ease(k, 1)), -128);
        out.fov = lerp(47, 43, k);
        out.fade = bell(t, 34.5, 0.1);
        shake(out, t, 0.05 * smooth(35.4, 36.5, t));
      }
      break;
    }
    case 5: {
      const k = ease(u, 0.3);
      out.pos.set(lerp(7, 3, k), lerp(2.5, 3.5, k), lerp(-40, -33, k));
      whaleAt(p - 0.28, 0.36, _a); _a.y += 3.5;
      out.look.set(-3, 15, -122).lerp(_a, 0.5);
      out.fov = lerp(52, 48.5, k);
      shake(out, t, 0.28 * bell(p, 0.35, 0.7));
      out.bloom = 0.24;
      break;
    }
    case 6: {
      const k = ease(u, 0.5);
      path([[0, -47, 1.9, -61], [0.5, -52, 2.7, -52], [1, -62, 6.2, -29]], k, out.pos);
      whaleAt(Math.min(p, 8.3) - 0.2, 0.38, _a);
      out.look.set(-18, 5.5, -119).lerp(_a, 0.55 * (1 - smooth(0.35, 0.85, u)) + 0.15);
      out.fov = lerp(55, 59, smooth(0.25, 0.8, u));
      const hit = p > 7.38 ? Math.exp(-(p - 7.38) * 1.25) : 0;
      shake(out, t, hit * 0.9 + 0.06 * bell(p, 8.8, 0.5));
      out.lens = smooth(8.25, 8.9, p) * smooth(13.2, 9.6, p);
      out.wash = bell(p, 8.72, 0.2) * 0.35;
      break;
    }
    default: {
      const k = ease(u, 0.55);
      path([[0, -62, 6.2, -29], [0.42, -26, 33, 36], [1, 42, 108, 152]], k, out.pos);
      whaleAt(Math.min(p, 15), 0.4, _a);
      out.look.set(-18, 6, -119).lerp(_a, smooth(0, 0.22, u) * 0.7);
      _b.set(66, 30, -460);
      out.look.lerp(_b, smooth(0.18, 0.82, u));
      out.fov = lerp(58, 55, k);
      out.lens = smooth(8.25, 8.9, p) * smooth(13.2, 9.6, p);
    }
  }
  return out;
}

// -------------------------------------------------------------- director's tour
export function createTour(whale, fauna) {
  const shot = (name, dur, fn) => ({ name, dur, fn });
  const orbit = (o, c, r, h, a0, a1, u) => { const a = lerp(a0, a1, u); o.pos.set(c[0] + Math.sin(a) * r, h, c[2] + Math.cos(a) * r); o.look.set(c[0], c[1], c[2]); };
  const side = V(0, 0, 0), f = V(0, 0, 0), e = V(0, 0, 0), n = V(0, 0, 0);
  const list = [
    shot('Shell Beach', 11, (u, o) => { path([[0, -84, 6.4, 156], [1, -70, 4.4, 108]], u, o.pos); path([[0, -20, 44, -300], [1, 52, 58, -320]], u, o.look); o.fov = 55; }),
    shot('Skin of Constellations', 12, (u, o) => {
      whale.spinePoint(lerp(0.2, 0.46, u), e); whale.group.getWorldDirection(f);
      side.set(-f.z, 0, f.x).normalize();
      o.pos.copy(e).addScaledVector(side, lerp(19, 16, u)).addScaledVector(f, lerp(9, -2, u)); o.pos.y += lerp(5, 2, u);
      o.look.copy(e); o.fov = 48; o.exposure = 1.08;
    }),
    shot('Lily Gardens', 11, (u, o) => { orbit(o, [-132, 7, -318], 74, lerp(19, 13, u), 0.55, 1.5, u); o.fov = 50; }),
    shot('The Eye', 10, (u, o) => {
      whale.eyeWorld(-1, e); whale.eyeNormal(-1, n); whale.group.getWorldDirection(f);
      o.pos.copy(e).addScaledVector(n, lerp(13, 6.2, ease(u, 0.6))).addScaledVector(f, lerp(4.5, 1.6, u)); o.pos.y += lerp(1.4, 0.2, u);
      o.look.copy(e); o.fov = lerp(44, 36, u); o.exposure = 1.1;
    }),
    shot('The Spire Core', 12, (u, o) => { path([[0, 8, 34, -556], [0.5, 76, 74, -600], [1, 160, 118, -648]], u, o.pos); path([[0, 150, 96, -810], [1, 76, 160, -880]], u, o.look); o.fov = 56; }),
    shot('Wings Below', 11, (u, o) => {
      const m = fauna.mantas.list[0].mesh; m.getWorldDirection(f); side.set(-f.z, 0, f.x).normalize();
      o.pos.copy(m.position).addScaledVector(side, lerp(11, 7, u)).addScaledVector(f, lerp(-13, 3, u)); o.pos.y = Math.min(-2, o.pos.y + lerp(6, -3, u));
      o.look.copy(m.position).addScaledVector(f, 2); o.fov = 52; o.exposure = 1.1;
    }),
    shot('The Sunken Quarter', 12, (u, o) => { path([[0, 86, -24, -400], [0.5, 66, -23, -420], [1, 47, -22, -430]], u, o.pos); path([[0, 60, -25, -442], [0.6, 62, -20, -436], [1, 70, -21, -438]], u, o.look); o.fov = 52; o.exposure = 1.1; }),
    shot('The Helix', 11, (u, o) => { orbit(o, [-112, lerp(56, 112, u), -382], 148, lerp(30, 132, u), 0.2, 1.15, u); o.fov = 50; }),
    shot('Falling Islands', 11, (u, o) => { path([[0, -430, 176, -740], [1, -486, 232, -826]], u, o.pos); o.look.set(-610, 204, -958); o.fov = 48; }),
    shot('The Deep', 12, (u, o) => { path([[0, 254, -74, -206], [1, 216, -80, -168]], u, o.pos); path([[0, 180, -78, -140], [1, 150, -70, -120]], u, o.look); o.fov = 60; o.exposure = 1.42; }),
    shot('The Whole Coast', 13, (u, o) => { path([[0, -420, 245, 250], [1, -150, 196, 330]], u, o.pos); path([[0, -40, 0, -470], [1, 66, 18, -520]], u, o.look); o.fov = 52; }),
  ];
  const total = list.reduce((s, x) => s + x.dur, 0);
  return {
    list, total,
    sample(t, out) {
      reset(out);
      let k = ((t % total) + total) % total, i = 0;
      while (k >= list[i].dur) { k -= list[i].dur; i++; }
      list[i].fn(k / list[i].dur, out);
      out.fade = Math.max(1 - smooth(0, 0.55, k), smooth(list[i].dur - 0.45, list[i].dur, k));
      return { index: i, name: list[i].name };
    },
    startOf(i) { let s = 0; for (let k = 0; k < i; k++) s += list[k].dur; return s; },
  };
}

// ------------------------------------------------------------------- input
export function createInput(canvas, onIntent) {
  const keys = new Set();
  const st = { dx: 0, dy: 0, zoom: 0, joy: { x: 0, y: 0, on: false, ox: 0, oy: 0 }, lift: 0, keys, touched: 0, flyable: true };
  const pts = new Map();
  let pinch = 0, moved = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not fatal */ }
    const touch = e.pointerType !== 'mouse';
    const asJoy = touch && st.flyable && !st.joy.on && e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.45;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, joy: asJoy });
    if (asJoy) { st.joy.on = true; st.joy.ox = e.clientX; st.joy.oy = e.clientY; st.joy.x = st.joy.y = 0; }
    moved = 0; pinch = 0;
    onIntent('down');
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 8) onIntent('drag');
    if (p.joy) {
      st.joy.x = clamp((e.clientX - st.joy.ox) / 56, -1, 1); st.joy.y = clamp((e.clientY - st.joy.oy) / 56, -1, 1);
      return;
    }
    const looks = [...pts.values()].filter((q) => !q.joy);
    if (looks.length >= 2) {
      const d = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y);
      if (pinch) st.zoom += (d - pinch) / 90;
      pinch = d; return;
    }
    st.dx += dx; st.dy += dy;
  });
  const up = (e) => {
    const p = pts.get(e.pointerId); pts.delete(e.pointerId);
    if (p && p.joy) { st.joy.on = false; st.joy.x = st.joy.y = 0; }
    pinch = 0;
    if (p && moved < 6 && e.type === 'pointerup') onIntent('tap');
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom -= Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100); onIntent('wheel'); }, { passive: false });
  const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName) && e.code === 'Space') return;
    keys.add(e.code);
    if (MOVE.includes(e.code)) { e.preventDefault(); onIntent('move'); }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); pts.clear(); st.joy.on = false; st.joy.x = st.joy.y = 0; st.lift = 0; });
  st.consume = () => { st.dx = 0; st.dy = 0; st.zoom = 0; };
  return st;
}

// -------------------------------------------------------- interactive rigs
export function createRig(whale, space) {
  const R = {
    mode: 'free', pos: V(-60, 8, 120), vel: V(0, 0, 0), yaw: 0, pitch: 0, speed: 24,
    az: 0, el: 0.2, dist: 60, idle: 9, centre: V(0, 0, 0), follow: V(0, 0, 0), t: 0, init: false,
  };
  const f = V(0, 0, 0), s = V(0, 0, 0), e = V(0, 0, 0), n = V(0, 0, 0), want = V(0, 0, 0), dir = V(0, 0, 0), ray = V(0, 0, 0);
  // spring arm: prefer the asked-for angle, lift over obstacles, draw in as a last resort
  const springArm = (target, heading, near, dt) => {
    let bestLift = 0, bestLen = -1;
    for (const lift of [0, 0.22, 0.45, 0.72]) {
      const el = Math.min(R.el + lift, 1.3);
      ray.set(Math.sin(heading) * Math.cos(el), Math.sin(el), Math.cos(heading) * Math.cos(el));
      const len = space.clear(target, ray, near, R.dist);
      if (len > bestLen) { bestLen = len; bestLift = el - R.el; }
      if (len >= R.dist * 0.92) break;
    }
    const reach = bestLen >= R.dist ? R.dist : Math.max(near, bestLen - 3);
    if (R.arm === null) { R.arm = reach; R.lift = bestLift; }
    R.lift = lerp(R.lift, bestLift, 1 - Math.exp(-dt * 1.4));
    R.arm = lerp(R.arm, reach, 1 - Math.exp(-dt * (reach < R.arm ? 4.5 : 1.1)));
    const el = Math.min(R.el + R.lift, 1.3);
    ray.set(Math.sin(heading) * Math.cos(el), Math.sin(el), Math.cos(heading) * Math.cos(el));
    return out3.copy(target).addScaledVector(ray, Math.min(R.arm, R.dist));
  };
  const out3 = V(0, 0, 0);
  const aim = (from, to) => { dir.subVectors(to, from).normalize(); R.yaw = Math.atan2(-dir.x, -dir.z); R.pitch = Math.asin(clamp(dir.y, -1, 1)); };

  R.enter = (mode, camera, deep) => {
    R.mode = mode; R.t = 0; R.idle = 9; R.init = false; R.arm = null; R.lift = 0; R.vel.set(0, 0, 0);
    const place = (p, l) => { R.pos.set(...p); aim(R.pos, want.set(...l)); };
    if (mode === 'free') { R.pos.copy(camera.position); camera.getWorldDirection(dir); R.yaw = Math.atan2(-dir.x, -dir.z); R.pitch = Math.asin(clamp(dir.y, -1, 1)); R.speed = 24; }
    else if (mode === 'under') { place([60, -19, -402], [70, -23, -447]); R.speed = 12; }
    else if (mode === 'deep') {
      // arrive alongside the violet calf that haunts the trench
      if (deep) {
        const sx = Math.cos(deep.yaw), sz = -Math.sin(deep.yaw), fx = Math.sin(deep.yaw), fz = Math.cos(deep.yaw);
        const px = deep.x + sx * 25 + fx * 17, pz = deep.z + sz * 25 + fz * 17;
        place([px, Math.max(height(px, pz) + 4, deep.y - 7), pz], [deep.x - fx * 3, deep.y + 0.5, deep.z - fz * 3]);
      } else place([232, -88, -196], [196, -80, -160]);
      R.speed = 18;
    }
    else if (mode === 'sub') { place([-8, -15, -308], [60, -29, -432]); R.speed = 13; }
    else if (mode === 'whale') { R.az = 1.9; R.el = 0.16; R.dist = 56; }
    else if (mode === 'eye') { R.az = 0; R.el = 0; R.dist = 36; }
    else if (mode === 'aerial') { R.centre.set(20, 6, -430); R.dist = 590; R.az = -0.62; R.el = 0.38; }
    else if (mode === 'city') { R.centre.set(26, 52, -540); R.dist = 270; R.az = -0.3; R.el = 0.13; }
    else if (mode === 'coast') { R.centre.set(-96, 5, 30); R.dist = 112; R.az = 0.5; R.el = 0.12; }
  };

  R.flies = () => R.mode === 'free' || R.mode === 'under' || R.mode === 'deep' || R.mode === 'sub';

  R.update = (dt, input, camera, out) => {
    reset(out); R.t += dt;
    const dragging = input.dx || input.dy || input.zoom;
    R.idle = dragging ? 0 : R.idle + dt;
    const k = input.keys;
    if (R.flies()) {
      R.yaw -= input.dx * 0.0036; R.pitch = clamp(R.pitch - input.dy * 0.0032, -1.45, 1.45);
      f.set(-Math.sin(R.yaw) * Math.cos(R.pitch), Math.sin(R.pitch), -Math.cos(R.yaw) * Math.cos(R.pitch));
      s.set(Math.cos(R.yaw), 0, -Math.sin(R.yaw));
      const fw = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.joy.y;
      const rt = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.joy.x;
      const up = (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0) + input.lift;
      const boost = k.has('ShiftLeft') || k.has('ShiftRight') ? 3.2 : 1;
      const sub = R.mode === 'sub';
      want.set(0, 0, 0).addScaledVector(f, fw).addScaledVector(s, rt); want.y += up;
      if (want.lengthSq() > 1) want.normalize();
      want.multiplyScalar(R.speed * boost * (1 + Math.max(0, R.pos.y) / 55));
      R.vel.lerp(want, 1 - Math.exp(-dt * (sub ? 1.3 : 4.2)));
      R.vel.addScaledVector(f, input.zoom * R.speed * 0.9);
      R.pos.addScaledVector(R.vel, dt);
      R.pos.x = clamp(R.pos.x, -1400, 1400); R.pos.z = clamp(R.pos.z, -2100, 620); R.pos.y = clamp(R.pos.y, -118, 560);
      if (sub) R.pos.y = Math.min(R.pos.y, -1.6);
      const floor = height(R.pos.x, R.pos.z) + 1.8;
      if (R.pos.y < floor) { R.pos.y = floor; R.vel.y = Math.max(0, R.vel.y); }
      out.pos.copy(R.pos);
      if (sub) { out.pos.y += Math.sin(R.t * 0.9) * 0.16; out.pos.x += Math.sin(R.t * 0.57) * 0.08; out.roll = Math.sin(R.t * 0.43) * 0.012; }
      out.look.copy(out.pos).add(f);
      out.fov = sub ? 66 : 58;
      if (out.pos.y < 0) out.exposure = 1.12 + smooth(-45, -92, out.pos.y) * 0.34;
      return out;
    }
    if (R.mode === 'whale') {
      R.az -= input.dx * 0.0052; R.el = clamp(R.el + input.dy * 0.004, -1.1, 1.25); R.dist = clamp(R.dist * (1 - input.zoom * 0.1), 17, 170);
      if (R.idle > 3) R.az += dt * 0.035;
      whale.spinePoint(0.34, e); whale.group.getWorldDirection(f);
      if (!R.init || R.follow.distanceToSquared(e) > 3600) { R.follow.copy(e); R.heading = Math.atan2(f.x, f.z); R.init = true; }
      R.follow.lerp(e, 1 - Math.exp(-dt * 3.2));
      const h = Math.atan2(f.x, f.z); let d = Math.atan2(Math.sin(h - R.heading), Math.cos(h - R.heading));
      R.heading += d * (1 - Math.exp(-dt * 0.9));
      out.pos.copy(springArm(R.follow, R.heading + R.az, 17, dt));
      out.look.copy(R.follow); out.fov = 50;
    } else if (R.mode === 'eye') {
      R.az = clamp(R.az - input.dx * 0.004, -0.9, 0.9); R.el = clamp(R.el + input.dy * 0.003, -0.6, 0.6); R.dist = clamp(R.dist * (1 - input.zoom * 0.1), 4.6, 44);
      if (R.idle > 1.2) R.dist = lerp(R.dist, 6.8, 1 - Math.exp(-dt * 0.22));
      whale.eyeWorld(-1, e); whale.eyeNormal(-1, n); whale.group.getWorldDirection(f);
      if (!R.init) { R.follow.copy(n); R.init = true; }
      R.follow.lerp(n, 1 - Math.exp(-dt * 4)).normalize();
      dir.copy(R.follow).addScaledVector(f, 0.28 + R.az); dir.y += 0.08 + R.el; dir.normalize();
      out.pos.copy(e).addScaledVector(dir, R.dist);
      out.look.copy(e); out.fov = 42;
    } else {
      R.az -= input.dx * 0.0042; R.el = clamp(R.el + input.dy * 0.0028, 0.012, 1.35);
      R.dist = clamp(R.dist * (1 - input.zoom * 0.1), R.mode === 'coast' ? 30 : 110, 1300);
      if (R.idle > 2.5) R.az += dt * (R.mode === 'coast' ? 0.025 : 0.02) * (R.mode === 'coast' ? Math.cos(R.t * 0.07) * 2 : 1);
      out.pos.set(Math.sin(R.az) * Math.cos(R.el), Math.sin(R.el), Math.cos(R.az) * Math.cos(R.el)).multiplyScalar(R.dist).add(R.centre);
      out.pos.y = Math.max(out.pos.y, Math.max(0.9, height(out.pos.x, out.pos.z) + 2.4));
      out.look.copy(R.centre); out.fov = 52;
    }
    const floor = height(out.pos.x, out.pos.z) + 1.6;
    if (out.pos.y < floor) out.pos.y = floor;
    if (out.pos.y < 0) out.exposure = 1.1;
    return out;
  };
  return R;
}

export function applyShot(camera, s, aspect) {
  camera.position.copy(s.pos);
  // upright screens step back from the subjects that are wider than they are tall
  if (aspect < 1 && s.pull > 1) camera.position.sub(s.look).multiplyScalar(s.pull).add(s.look);
  camera.up.set(0, 1, 0);
  camera.lookAt(s.look);
  if (s.roll) camera.rotateZ(s.roll);
  // tall screens: open the lens so compositions keep their breadth
  const widen = aspect < 1 ? clamp(Math.pow(1 / aspect, 0.68), 1, 1.75) : 1;
  const fov = 2 * Math.atan(Math.tan(s.fov * Math.PI / 360) * widen) * 180 / Math.PI;
  if (Math.abs(camera.fov - fov) > 0.005 || Math.abs(camera.aspect - aspect) > 0.0005) { camera.fov = fov; camera.aspect = aspect; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
}

// six still viewpoints for checking the world (also reachable from photo mode)
export const VIEWS = {
  beach: { pos: [-69, 4.6, 132], look: [26, 62, -500], fov: 56 },
  aerial: { pos: [-330, 205, 130], look: [40, 14, -520], fov: 54 },
  ocean: { pos: [33, 1.7, -58], look: [-8, 15, -123], fov: 50, p: 3.4 },
  under: { pos: [52, -24, -432], look: [120, -34, -540], fov: 66 },
  breach: { pos: [5, 3.0, -35], look: [-2, 17, -122], fov: 50, p: 4.0 },
};
