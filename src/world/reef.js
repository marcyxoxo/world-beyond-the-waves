// The drowned gardens: branching, brain, tube and fan corals, ember mushrooms, kelp,
// anemones, crystal clusters and the lantern stalks of the deep.
import * as THREE from 'three';
import { rng, TAU, clamp, lerp, smooth, fbm2, noise3 } from '../core/math.js';
import { Soft, softMaterial, instances, rockGeometry, rockMaterial } from './nature.js';
import { height, coastSD } from './terrain.js';
import { inPatrol } from '../show/choreo.js';
import { UNDER } from './cull.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NONE = [0, 0, 0];
const k = (c, s) => [c[0] * s, c[1] * s, c[2] * s];

function branching(seed, base, glow) {
  const r = rng(seed), s = new Soft();
  const grow = (o, dir, len, rad, depth) => {
    const bend = V(r.range(-0.4, 0.4), r.range(0.1, 0.5), r.range(-0.4, 0.4));
    const mid = o.clone().addScaledVector(dir, len * 0.5).addScaledVector(bend, len * 0.25);
    const end = o.clone().addScaledVector(dir, len).addScaledVector(bend, len * 0.35);
    s.tube([o, mid, end], (t) => rad * (1 - t * 0.35) * (1 + 0.12 * Math.sin(t * 31)), 6, 8, base, (t) => (depth === 0 ? k(glow, Math.pow(t, 3)) : k(glow, 0.015)), (t) => (3 - depth) * 0.015 + t * 0.02);
    if (depth > 0) {
      const n = 2 + (r() < 0.45 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const d = end.clone().sub(mid).normalize().add(V(r.range(-0.9, 0.9), r.range(-0.1, 0.7), r.range(-0.9, 0.9))).normalize();
        grow(end, d, len * r.range(0.62, 0.82), rad * 0.62, depth - 1);
      }
    } else s.ball(end, rad * 1.25, k(base, 2), k(glow, 1.5), 0.08, 6, 4);
  };
  for (let i = 0; i < 3; i++) grow(V(r.range(-0.3, 0.3), -0.25, r.range(-0.3, 0.3)), V(r.range(-0.5, 0.5), 1, r.range(-0.5, 0.5)).normalize(), r.range(0.7, 1.15), 0.18, 3);
  return s.geometry();
}

function brain(seed, base, glow) {
  const s = new Soft(), M = Math.round(64 * (0.25 + 0.75 * Soft.lod)), N = Math.round(40 * (0.25 + 0.75 * Soft.lod));
  for (let j = 0; j <= N; j++) {
    const ph = (j / N) * Math.PI * 0.56;
    for (let i = 0; i <= M; i++) {
      const th = (i / M) * TAU;
      const d = V(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      const w = noise3(d.x * 2.2 + seed, d.y * 2.2, d.z * 2.2);
      const m = Math.abs(Math.sin(noise3(d.x * 3.4, d.y * 3.4 + seed, d.z * 3.4) * 17));
      const groove = smooth(0.32, 0.0, m);
      const rr = 1 + w * 0.28 - groove * 0.075;
      s.vert(V(d.x * rr, d.y * rr * 0.72 - 0.1, d.z * rr), k(base, 0.75 + (1 - groove) * 0.7), k(glow, groove * 0.62), 0);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = j * (M + 1) + i, b = a + M + 1; s.tri(a, a + 1, b); s.tri(a + 1, b + 1, b); }
  return s.geometry();
}

function tubes(seed, base, glow) {
  const r = rng(seed), s = new Soft();
  for (let t = 0; t < 11; t++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.75, h = r.range(0.7, 2.4) * (1 - d * 0.45), R = r.range(0.11, 0.25);
    const p0 = V(Math.cos(a) * d, -0.2, Math.sin(a) * d), p2 = V(Math.cos(a) * (d + h * 0.3), h, Math.sin(a) * (d + h * 0.3)), p1 = p0.clone().lerp(p2, 0.5).add(V(r.range(-0.1, 0.1), h * 0.1, r.range(-0.1, 0.1)));
    s.tube([p0, p1, p2], (u) => R * (0.85 + 0.25 * u + 0.14 * Math.pow(u, 8) + 0.05 * Math.sin(u * 25)), 9, 10, base, (u) => (u > 0.93 ? glow : k(glow, 0.03 * u)), (u) => u * 0.02);
    s.ball(p2.clone().add(V(0, -0.06, 0)), R * 0.9, k(base, 0.2), k(glow, 0.45), 0, 8, 4, 0.2);
  }
  return s.geometry();
}

function fan(seed, base, glow) {
  const r = rng(seed), s = new Soft();
  const grow = (o, ang, len, w, depth) => {
    const end = V(o.x + Math.sin(ang) * len, o.y + Math.cos(ang) * len, o.z + r.range(-0.05, 0.05));
    const mid = o.clone().lerp(end, 0.5).add(V(r.range(-0.08, 0.08), 0, r.range(-0.04, 0.04)));
    s.tube([o, mid, end], (t) => w * (1 - t * 0.35), 4, 5, base, () => k(glow, depth === 0 ? 0.8 : 0.08 + (4 - depth) * 0.04), () => Math.max(0, end.y) * 0.035);
    if (depth > 0) {
      grow(end, ang - r.range(0.25, 0.6), len * r.range(0.66, 0.86), w * 0.66, depth - 1);
      grow(end, ang + r.range(0.25, 0.6), len * r.range(0.66, 0.86), w * 0.66, depth - 1);
      if (r() < 0.6) grow(end, ang + r.range(-0.15, 0.15), len * 0.7, w * 0.55, depth - 1);
      // webbing
      const a = s.vert(o, k(base, 0.6), k(glow, 0.012), Math.max(0, o.y) * 0.035);
      const b = s.vert(V(end.x + len * 0.3, end.y, end.z), k(base, 0.9), k(glow, 0.05), end.y * 0.035);
      const c = s.vert(V(end.x - len * 0.3, end.y, end.z), k(base, 0.9), k(glow, 0.05), end.y * 0.035);
      s.tri(a, b, c);
    } else s.ball(end, w * 1.5, base, k(glow, 1.4), end.y * 0.035, 5, 3);
  };
  grow(V(0, -0.2, 0), r.range(-0.1, 0.1), 0.85, 0.13, 4);
  return s.geometry();
}

function mushroom(seed) {
  const r = rng(seed), s = new Soft();
  const n = 2 + (r() * 4 | 0);
  for (let m = 0; m < n; m++) {
    const a = r() * TAU, d = m ? r.range(0.35, 1.1) : 0, h = m ? r.range(0.4, 1.3) : r.range(1.5, 2.2), R = h * r.range(0.38, 0.55);
    const top = V(Math.cos(a) * d * 1.3 + r.range(-0.15, 0.15), h, Math.sin(a) * d * 1.3);
    s.tube([V(Math.cos(a) * d * 0.6, -0.2, Math.sin(a) * d * 0.6), V(Math.cos(a) * d, h * 0.55, Math.sin(a) * d), top], (t) => R * 0.2 * (1.2 - t * 0.5), 7, 8, [0.09, 0.05, 0.055], (t) => [0.16 * t * t, 0.045 * t * t, 0.035 * t * t], (t) => t * 0.015);
    const seg = 2 * Math.round(14 * (0.4 + 0.6 * Soft.lod)), base = s.n;
    const rings = [[0.02, 0.5], [0.35, 0.46], [0.68, 0.34], [0.9, 0.17], [1.0, 0.0], [0.93, -0.035], [0.55, 0.07], [0.12, 0.12]];
    rings.forEach(([rr, y], j) => {
      for (let i = 0; i <= seg; i++) {
        const an = i / seg * TAU, wav = 1 + 0.035 * Math.sin(an * 5) * (rr > 0.8 ? 1 : 0);
        const spot = Math.max(0, noise3(Math.cos(an) * rr * 4 + m, rr * 5, Math.sin(an) * rr * 4) - 0.28) * 3;
        const under = j >= 5, gill = under && i % 2 === 0 ? 1 : 0.28;
        const edge = j === 4 ? 1 : 0;
        // lit veins fan out from the crown of the cap
        const vein = rr > 0.2 && rr < 0.8 && i % 4 === 0 ? 0.42 : 0;
        const glow = under ? [1.25 * gill, 0.36 * gill, 0.12 * gill] : [0.19 + spot * 1.1 + edge * 1.2 + vein, 0.036 + spot * 0.52 + edge * 0.2 + vein * 0.34, 0.065 + spot * 0.2 + edge * 0.32 + vein * 0.4];
        s.vert(V(top.x + Math.cos(an) * R * rr * wav, top.y + R * y * 0.95, top.z + Math.sin(an) * R * rr * wav), [0.17, 0.045, 0.062], glow, 0.015);
      }
    });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) { const p = base + j * (seg + 1) + i, q = p + seg + 1; s.tri(p, q, p + 1); s.tri(p + 1, q, q + 1); }
  }
  return s.geometry();
}

function kelp(seed) {
  const r = rng(seed), s = new Soft();
  for (let f = 0; f < 4; f++) {
    const H = r.range(5.5, 11), ox = r.range(-0.8, 0.8), oz = r.range(-0.8, 0.8), N = Math.round(36 * (0.2 + 0.8 * Soft.lod)), base = s.n, tw = r() * TAU;
    for (let j = 0; j <= N; j++) {
      const t = j / N, y = t * H - 0.3, a = tw + t * 5.5;
      const cx = ox + Math.sin(t * 6 + f) * 0.35 * t, cz = oz + Math.cos(t * 4.4 + f * 2) * 0.35 * t;
      const w = (0.07 + 0.46 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05))) * (1 + 0.22 * Math.sin(t * 33));
      for (let i = -2; i <= 2; i++) {
        const u = i / 2, ru = Math.sin(t * 40 + i * 3) * 0.06 * Math.abs(u);
        const edge = Math.abs(i) === 2 ? 1 : 0;
        s.vert(V(cx + Math.cos(a) * w * u + Math.sin(a) * ru, y, cz + Math.sin(a) * w * u - Math.cos(a) * ru), [0.012, 0.062 + t * 0.03, 0.05], [0.004, (edge * 0.11 + (i === 0 ? 0.02 : 0)) * t, (edge * 0.1) * t], Math.pow(t, 1.5) * 1.5);
      }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < 4; i++) { const p = base + j * 5 + i, q = p + 5; s.tri(p, q, p + 1); s.tri(p + 1, q, q + 1); }
    for (let b = 0; b < 5; b++) { const t = r.range(0.4, 0.98); s.ball(V(ox + Math.sin(t * 6 + f) * 0.35 * t, t * H - 0.3, oz + Math.cos(t * 4.4 + f * 2) * 0.35 * t), 0.11, [0.03, 0.1, 0.08], [0.1, 0.95, 0.62], Math.pow(t, 1.5) * 1.5, 6, 4); }
  }
  return s.geometry();
}

function anemone(seed, base, glow) {
  const r = rng(seed), s = new Soft();
  s.tube([V(0, -0.2, 0), V(0, 0.2, 0), V(0, 0.46, 0)], (t) => 0.42 - t * 0.1, 10, 4, k(base, 0.7), () => k(glow, 0.03), () => 0);
  s.ball(V(0, 0.46, 0), 0.34, base, k(glow, 0.2), 0, 12, 6, 0.4);
  for (let i = 0; i < 46; i++) {
    const a = r() * TAU, d = Math.sqrt(r()), len = r.range(0.55, 1.15), out = 0.2 + d * 0.9;
    const p0 = V(Math.cos(a) * d * 0.36, 0.5, Math.sin(a) * d * 0.36), p2 = V(Math.cos(a) * out * len, 0.5 + len * (1.15 - d * 0.65), Math.sin(a) * out * len), p1 = p0.clone().lerp(p2, 0.5).add(V(0, 0.22, 0));
    s.tube([p0, p1, p2], (t) => 0.038 * (1 - t * 0.6), 4, 7, base, (t) => k(glow, Math.pow(t, 4) * 1.05), (t) => t * t * 0.3);
  }
  return s.geometry();
}

function crystals(seed, base, glow) {
  const r = rng(seed), s = new Soft();
  for (let c = 0; c < 9; c++) {
    const a = r() * TAU, tilt = c ? r.range(0.15, 0.85) : 0.05, h = c ? r.range(0.7, 2.1) : r.range(2.6, 3.4), R = h * r.range(0.09, 0.15);
    const dir = V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir), o = V(Math.cos(a) * tilt * 0.5, -0.2, Math.sin(a) * tilt * 0.5);
    for (let f = 0; f < 6; f++) {
      const a0 = f / 6 * TAU, a1 = (f + 1) / 6 * TAU;
      const P = (an, rr, y) => V(Math.cos(an) * rr, y, Math.sin(an) * rr).applyQuaternion(q).add(o);
      const g0 = k(glow, 0.04), g1 = k(glow, 0.34), g2 = k(glow, f % 2 ? 1.15 : 0.62);
      const v0 = s.vert(P(a0, R * 0.8, 0), base, g0, 0), v1 = s.vert(P(a1, R * 0.8, 0), base, g0, 0), v2 = s.vert(P(a1, R, h * 0.8), base, g1, 0), v3 = s.vert(P(a0, R, h * 0.8), base, g1, 0);
      s.tri(v0, v1, v2); s.tri(v0, v2, v3);
      const t0 = s.vert(P(a0, R, h * 0.8), base, g1, 0), t1 = s.vert(P(a1, R, h * 0.8), base, g1, 0), t2 = s.vert(P(0, 0, h), base, g2, 0);
      s.tri(t0, t1, t2);
    }
  }
  const g = s.geometry().toNonIndexed(); g.computeVertexNormals(); return g;
}

function stalk(seed, glow) {
  const r = rng(seed), s = new Soft();
  const n = 3 + (r() * 3 | 0);
  for (let i = 0; i < n; i++) {
    const H = r.range(3.5, 9), a = r() * TAU, l = r.range(0.6, 2.2);
    const pts = [V(r.range(-0.4, 0.4), -0.4, r.range(-0.4, 0.4)), V(Math.cos(a) * l * 0.25, H * 0.45, Math.sin(a) * l * 0.25), V(Math.cos(a) * l * 0.55, H * 0.85, Math.sin(a) * l * 0.55), V(Math.cos(a) * l, H, Math.sin(a) * l), V(Math.cos(a) * l * 1.35, H * 0.9, Math.sin(a) * l * 1.35)];
    s.tube(pts, (t) => 0.15 * (1 - t) + 0.025, 5, 18, [0.025, 0.02, 0.05], (t) => (Math.sin(t * 62) > 0.93 ? k(glow, 0.3) : NONE), (t) => t * t * 0.55);
    s.ball(pts[4].clone().add(V(0, -0.26, 0)), 0.26, k(glow, 0.1), k(glow, 1.5), 0.55, 9, 6, 1.3);
    for (let f = 0; f < 6; f++) { const fa = f / 6 * TAU; s.tube([pts[4].clone().add(V(Math.cos(fa) * 0.16, -0.4, Math.sin(fa) * 0.16)), pts[4].clone().add(V(Math.cos(fa) * 0.35, -1.1, Math.sin(fa) * 0.35)), pts[4].clone().add(V(Math.cos(fa) * 0.25, -1.9, Math.sin(fa) * 0.25))], (t) => 0.018 * (1 - t) + 0.006, 3, 8, [0.02, 0.02, 0.04], (t) => k(glow, t > 0.85 ? 0.9 : 0.08), (t) => 0.55 + t * 0.4); }
  }
  return s.geometry();
}

export function buildReef(Q, culler) {
  const r = rng(1717), group = new THREE.Group();
  const D = Q.foliage;
  const coralMat = softMaterial('coral', { roughness: 0.55 }, { amp: 0.5, speed: 0.75, pulse: 1.0, caustics: 1.5 });
  const kelpMat = softMaterial('kelp', { roughness: 0.5 }, { amp: 0.62, speed: 0.62, pulse: 0.8, caustics: 1.4 });
  const crystalMat = softMaterial('crystal', { roughness: 0.14, metalness: 0.5, envMapIntensity: 1.4 }, { amp: 0, pulse: 0.7 });
  const PINK = [0.95, 0.10, 0.52], CYAN = [0.03, 0.82, 0.95], VIO = [0.45, 0.14, 1.0], TURQ = [0.04, 0.95, 0.66], AMB = [1.0, 0.45, 0.1], BLUE = [0.1, 0.3, 1.0];
  const make = (lod) => { Soft.lod = lod; const set = [
    { g: [branching(1, [0.10, 0.025, 0.065], PINK), branching(7, [0.025, 0.065, 0.095], CYAN), branching(13, [0.06, 0.028, 0.11], VIO)], m: coralMat, s: [0.8, 2.3] },
    { g: [brain(2, [0.05, 0.062, 0.075], TURQ), brain(9, [0.085, 0.038, 0.075], PINK)], m: coralMat, s: [0.55, 2.4] },
    { g: [tubes(3, [0.085, 0.035, 0.10], VIO), tubes(8, [0.11, 0.05, 0.04], AMB)], m: coralMat, s: [0.8, 1.9] },
    { g: [fan(4, [0.09, 0.03, 0.09], PINK), fan(14, [0.03, 0.05, 0.11], BLUE), fan(24, [0.03, 0.07, 0.08], TURQ)], m: coralMat, s: [1.0, 2.9] },
    { g: [mushroom(5), mushroom(15), mushroom(25)], m: coralMat, s: [0.6, 2.2] },
    { g: [anemone(6, [0.075, 0.025, 0.085], PINK), anemone(16, [0.02, 0.07, 0.085], CYAN)], m: coralMat, s: [0.7, 1.9] },
    { g: [kelp(10), kelp(20)], m: kelpMat, s: [0.55, 1.45] },
    { g: [crystals(11, [0.03, 0.06, 0.1], CYAN), crystals(21, [0.07, 0.03, 0.11], VIO)], m: crystalMat, s: [0.8, 2.6] },
    { g: [stalk(12, CYAN), stalk(22, VIO), stalk(32, PINK)], m: kelpMat, s: [0.8, 2.1] },
  ]; Soft.lod = 1; return set; };
  const kinds = make(0.64), lite = make(0.3);
  const lists = kinds.map((K) => K.g.map(() => []));
  const rocks = [];
  const put = (kind, x, z, sMul = 1) => {
    const K = kinds[kind], i = r() * K.g.length | 0;
    let s = lerp(K.s[0], K.s[1], Math.pow(r(), 1.7)) * sMul;
    const y = height(x, z);
    // keep her patrol circuit open: only low growth beneath it
    if (inPatrol(x, z, 13)) s = Math.min(s, Math.max(0.45, (-37 - y) / 3.2));
    lists[kind][i].push({ x, y: y - 0.12 * s, z, s, ry: r() * TAU, rx: r.range(-0.12, 0.12), rz: r.range(-0.12, 0.12) });
  };
  // gardens: clustered colonies around rock anchors
  const garden = (n, x0, x1, z0, z1, dMin, dMax, weights, per, scale = 1) => {
    const tot = weights.reduce((a, w) => a + w[1], 0);
    const pick = () => { let v = r() * tot; for (const w of weights) { v -= w[1]; if (v <= 0) return w[0]; } return weights[0][0]; };
    let c = 0;
    for (let i = 0; i < n * 12 && c < n; i++) {
      const x = r.range(x0, x1), z = r.range(z0, z1), sd = coastSD(x, z);
      if (sd > -4) continue;
      const y = height(x, z, sd); if (-y < dMin || -y > dMax) continue;
      c++;
      const main = pick(), rs = r.range(0.8, 3.4) * scale;
      if (r() < 0.75) rocks.push({ x, y: y - rs * 0.25, z, s: rs, ry: r() * TAU, sy: r.range(0.45, 0.85) });
      const m = Math.round(per * r.range(0.6, 1.5));
      for (let j = 0; j < m; j++) {
        const a = r() * TAU, d = rs * 0.7 + Math.pow(r(), 0.8) * 5.5 * scale, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (coastSD(px, pz) > -4) continue;
        const kd = r() < 0.55 ? main : pick();
        if (kd === 6 && height(px, pz) > -8) continue;
        put(kd, px, pz, scale);
      }
    }
  };
  const n = (v) => Math.round(v * D);
  // sunlit shelf along the beach
  garden(n(70), -200, -30, -120, 330, 2.2, 22, [[5, 3], [6, 2], [1, 2], [0, 1.4], [3, 1], [2, 1]], 7, 0.62);
  garden(n(46), -240, -80, -330, -120, 2.2, 26, [[5, 2], [6, 3], [1, 2], [0, 2], [3, 1], [4, 1]], 8, 0.8);
  // beneath the city
  garden(n(90), -70, 210, -560, -300, 18, 60, [[0, 3], [3, 2.4], [2, 2], [1, 2], [4, 2.4], [6, 2], [5, 1.4], [7, 0.6]], 11, 1.1);
  garden(n(34), 20, 120, -490, -370, 18, 60, [[4, 3], [0, 3], [3, 2], [2, 2], [5, 2]], 12, 1.0);
  garden(n(70), -150, 330, -800, -540, 18, 70, [[0, 2], [3, 2], [2, 2], [4, 1.5], [6, 2], [7, 1]], 8, 1.45);
  // canyon walls and the deep
  garden(n(80), -110, 260, -280, 40, 40, 130, [[8, 3], [7, 2], [4, 1.6], [3, 1], [2, 1]], 6, 1.25);
  garden(n(60), 150, 460, -420, 120, 70, 200, [[8, 4], [7, 2], [2, 1], [1, 1]], 6, 1.9);
  garden(n(36), -90, 140, 40, 330, 30, 110, [[8, 2], [6, 2], [3, 1], [0, 1], [7, 1]], 7, 1.3);
  // a few colossal fans and mushrooms as landmarks
  for (const [kd, x, z, s] of [[4, 62, -432, 3.1], [4, 24, -396, 2.4], [3, 94, -430, 2.6], [3, -6, -446, 2.8], [4, 130, -500, 3.6], [7, 100, -210, 3.2], [7, 20, -226, 2.6], [8, 160, -118, 3], [4, -30, -330, 2.2], [3, 60, -366, 2.2]]) put(kd, x, z, s);

  const drowned = (g, m, list, far, near, max) => {
    const mesh = instances(g, m, list); mesh.layers.set(UNDER); group.add(mesh);
    return () => culler.add(mesh, { far, near, max, under: true, min: 0.004 });
  };
  const later = [];
  kinds.forEach((K, kd) => K.g.forEach((g, i) => { if (lists[kd][i].length) later.push(drowned(g, K.m, lists[kd][i], lite[kd].g[i], 34, kd === 8 || kd === 7 ? 230 : 195)); }));
  const rm = rockMaterial('reefrock', 1.25);
  const rg = [rockGeometry(21, 3), rockGeometry(33, 3)], rl = [rockGeometry(21, 1), rockGeometry(33, 1)];
  [0, 1].forEach((k) => later.push(drowned(rg[k], rm, rocks.filter((_, i) => i % 2 === k), rl[k], 55, 200)));
  return { group, register: () => later.forEach((f) => f()) };
}
