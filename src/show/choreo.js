// Choreography. The breach is authored in physical seconds `p` (nose breaks at p≈-1.1,
// apex p≈4.2, impact p≈7.4). Everything — pose, swim phase, water events, splashes — is a
// pure function of p, so it can be replayed, scrubbed or triggered from anywhere.
import * as THREE from 'three';
import { clamp, lerp, smooth, track, TAU } from '../core/math.js';
import { defaultState } from '../creatures/whale.js';

const D = Math.PI / 180;
//   p      x       z       y     pitch  roll
const PATH = [
  [-13, 185, -186.7, -50, 0, 0], [-9, 118.6, -164.5, -50, 3, 0], [-6, 66.4, -147.1, -46.5, 15, 0], [-3, 37.9, -137.6, -36.5, 36, -3],
  [-1.2, 20.9, -132, -25.5, 53, 0], [0, 11.4, -128.8, -15.5, 64, 3], [1.2, 5.7, -126.9, -2.5, 66, 17], [2.6, 0, -125, 12.5, 57, 46],
  [4.2, -5.7, -123.1, 20.5, 39, 86], [5.8, -11.4, -121.2, 17.5, 18, 121], [7, -17.1, -119.3, 7.6, 3, 141], [7.7, -19.9, -118.4, -.8, -6, 150],
  [9, -25, -118.8, -9.5, -11, 141], [12, -35.5, -128, -15, -4, 45], [15, -40, -146.5, -9.5, 4, 4], [18, -34, -167, -3.8, 2.5, -3],
  [21, -18.5, -184, -2.9, 0, 0], [25, 12, -199, -7, -4, 2], [31, 66, -205, -17, -7, 0], [40, 135, -186, -34, -8, 0],
];
const SWIM = [ // p, amp, flap, sweep, arch, glow, reveal, wet
  [-16, .55, -.08, .16, 0, .55, 0, 0], [-12.8, .6, -.08, .18, 0, .8, .34, 0], [-9, .72, -.05, .22, 0, 1.05, .8, 0],
  [-6, .95, -.14, .34, .02, 1.2, 1.16, 0], [-3.4, 1.15, -.2, .46, .02, 1.1, 1.32, 0], [-1.2, 1.1, -.16, .42, -.02, 1.3, 1.32, 0],
  [.2, .8, -.05, .26, -.07, 1.45, 1.32, 1], [1.8, .42, .2, .02, -.15, 1.5, 1.32, 1], [4.2, .2, .42, -.2, -.23, 1.55, 1.32, 1],
  [6, .2, .34, -.1, -.1, 1.5, 1.32, 1], [7.5, .45, .55, .14, .17, 1.55, 1.32, 1], [9.2, .6, .22, .22, .12, 1.3, 1.32, 1],
  [12, .68, .08, .18, 0, 1.05, 1.32, .8], [18, .55, .02, .12, 0, 1.0, 1.32, .75], [26, .62, .02, .14, 0, .95, 1.32, .3], [42, .55, 0, .14, 0, .9, 1.32, 0],
];
const FREQ = [[-30, .2], [-9, .24], [-6, .42], [-1.5, .5], [1, .3], [3, .13], [6, .17], [8, .3], [12, .24], [45, .2]];

const phaseTable = (() => {
  const out = []; let ph = 0;
  const o = [0];
  for (let i = 0; i <= 1600; i++) { const p = -30 + i * .05; out.push(ph); ph += TAU * track(FREQ, p, o)[0] * .05; }
  return out;
})();
const phaseAt = (p) => { const f = clamp((p + 30) / .05, 0, 1599); const i = f | 0; return lerp(phaseTable[i], phaseTable[i + 1], f - i); };

const _a = [], _b = [], _c = [], _s = [];
function pathAt(p, out) {
  if (p < -13) { const k = -13 - p; out[0] = 185 + k * 13; out[1] = -186.7 - k * 4.4; out[2] = -50 - k * .9; out[3] = 1; out[4] = 0; return out; }
  return track(PATH, p, out);
}
export function breachState(p, out = defaultState()) {
  const a = pathAt(p, _a), b = pathAt(p - .25, _b), c = pathAt(p + .25, _c);
  out.x = a[0]; out.z = a[1]; out.y = a[2]; out.pitch = a[3] * D; out.roll = a[4] * D;
  const yaw = Math.atan2(c[0] - b[0], c[1] - b[1]);
  out.yaw = yaw;
  const b2 = pathAt(p - 1.1, _b), c2 = pathAt(p + 1.1, _c);
  const ya = Math.atan2(a[0] - b2[0], a[1] - b2[1]), yb = Math.atan2(c2[0] - a[0], c2[1] - a[1]);
  let dy = Math.atan2(Math.sin(yb - ya), Math.cos(yb - ya)) / 1.1;
  const s = track(SWIM, p, _s);
  out.amp = s[0]; out.flap = s[1] + .07 * Math.sin(phaseAt(p) * .5) * (p < -2 || p > 10 ? 1 : .2); out.sweep = s[2]; out.arch = s[3];
  out.glow = s[4]; out.reveal = s[5]; out.wet = s[6];
  out.turn = clamp(-dy * 1.7, -.55, .55) * (p > 9 ? 1 : .35);
  out.twist = .08 + .1 * Math.sin(phaseAt(p) * .5 + 1) * out.amp;
  out.phase = phaseAt(p);
  return out;
}

// is (x, z) within `m` metres of her patrol circuit? Nothing tall is planted there.
export function inPatrol(x, z, m) {
  for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; if (Math.hypot(x - 48 - Math.cos(a) * 96, z + 217 - Math.sin(a) * 80) < m) return true; }
  return false;
}

// slow patrol with the occasional unhurried surfacing
export function ambientState(t, out = defaultState()) {
  const w = TAU / 118, a = t * w + 2.4;
  const surfPhase = (t + 31) * TAU / 64;
  const surf = Math.pow(Math.max(0, Math.sin(surfPhase)), 9);
  const dsurf = 9 * Math.pow(Math.max(0, Math.sin(surfPhase)), 8) * Math.cos(surfPhase) * TAU / 64;
  out.x = 48 + Math.cos(a) * 96; out.z = -217 + Math.sin(a) * 80;
  out.y = -27 + surf * 23.5 + Math.sin(t * .11) * 1.8;
  const dx = -Math.sin(a) * 96 * w, dz = Math.cos(a) * 80 * w, dy = dsurf * 23.5 + Math.cos(t * .11) * .2;
  out.yaw = Math.atan2(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz)) * .8;
  out.roll = Math.sin(t * .071) * .13 + Math.sin(t * .19) * .04;
  out.phase = t * TAU * .135; out.amp = .52 + .16 * Math.sin(t * .09); out.turn = -.2; out.arch = surf * .05;
  out.flap = .05 + Math.sin(t * .41) * .13; out.twist = .08 + Math.sin(t * .41 + 1.3) * .12; out.sweep = .12 + Math.sin(t * .23) * .08;
  out.glow = 1; out.reveal = 1.32; out.wet = surf > .7 ? .8 : 0;
  out.surf = surf;
  return out;
}
export function ambientBlowTime(t) { const period = 64; const k = Math.floor((t + 31) / period); return k * period - 31 + period * .25; }

const COMP = [
  { c: [100, -21, -517], rx: 58, rz: 42, T: 78, scale: .3, tint: [.04, 1, .68, .55], ph: .6, bob: 4 },
  { c: [172, -74, -232], rx: 74, rz: 96, T: 128, scale: .4, tint: [.62, .2, 1, .6], ph: 3.4, bob: 10 },
  { c: [226, -9, -190], rx: 62, rz: 104, T: 104, scale: .27, tint: [1, .32, .55, .45], ph: 5.0, bob: 5 },
];
export const COMPANIONS = COMP;
export function companionState(i, t, out) {
  const C = COMP[i], w = TAU / C.T * (i === 1 ? -1 : 1), a = t * w + C.ph;
  out.x = C.c[0] + Math.cos(a) * C.rx; out.z = C.c[2] + Math.sin(a) * C.rz;
  out.y = C.c[1] + Math.sin(t * .13 + C.ph) * C.bob;
  const dx = -Math.sin(a) * C.rx * w, dz = Math.cos(a) * C.rz * w, dy = Math.cos(t * .13 + C.ph) * C.bob * .13;
  out.yaw = Math.atan2(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz)); out.roll = Math.sin(t * .09 + C.ph) * .2;
  out.phase = t * TAU * (.27 - C.scale * .22) + C.ph * 4; out.amp = .66; out.turn = -Math.sign(w) * .24; out.arch = 0;
  out.flap = Math.sin(t * .62 + C.ph) * .2; out.twist = .1 + Math.sin(t * .62 + 1.2) * .13; out.sweep = .15;
  out.glow = .82; out.reveal = 1.32; out.wet = 0;
  return out;
}

// --------------------------------------------------------------- water events
export const HEAD = new THREE.Vector2(-.9487, .3162);
export const EVENTS = [
  // p, x, z, strength, type(.6 emergence, 1 impact, 2 ripple)
  [-.3, 3.2, -126.2, .52, .6], [1.9, 7, -127.2, .24, 2], [7.36, -19.5, -118.6, 1.0, 1.0], [8.75, -19.5, -118.6, .85, 2], [9.25, 5, -127.5, .40, .6], [20.2, -24, -178, .32, 2],
];
export const BLOW_P = 19.7;

export function bulgeAt(p) {
  if (p < -5.2 || p > -.35) return null;
  const s = pathAt(p, _s);
  const h = 1.75 * smooth(-5.2, -1.7, p) * smooth(-.35, -1.15, p);
  return [s[0] - 15, s[1] + 4.8, h, 15 - 3 * smooth(-4, -1, p)];
}

// cinematic time -> physical breach time, with slow motion over the apex
const rate = (p) => 1 - .46 * smooth(1.9, 2.8, p) * smooth(6.2, 4.9, p);
export const CINE_BREACH_T = 36.5;
const warp = (() => { const out = []; let p = -1.8; for (let i = 0; i <= 3600; i++) { out.push(p); p += rate(p) * .01; } return out; })();
export function cineP(t) {
  if (t <= CINE_BREACH_T) return t - (CINE_BREACH_T + 1.8);
  const f = clamp((t - CINE_BREACH_T) * 100, 0, warp.length - 2); const i = f | 0;
  return lerp(warp[i], warp[i + 1], f - i);
}
export function cineTimeOf(p) { let lo = 0, hi = 80; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (cineP(m) < p) lo = m; else hi = m; } return lo; }
export function slowRate(p) { return rate(p); }

// how much fine spray hangs in the air (lets the body's light bloom into it)
export function mistAt(p) {
  const bell = (c, a, b) => (p < c ? Math.exp(-Math.pow((p - c) / a, 2)) : Math.exp(-Math.pow((p - c) / b, 2)));
  return .0035 * bell(1.2, 1.6, 4) + .0115 * bell(8.2, .8, 4.5);
}
