// Coast and geology: palms, alien forests, shell creatures and glow sprouts on the beach,
// a perforated bone-coral cliff, sea stacks and arches, waterfalls, floating islands and
// layered distant ranges.
import * as THREE from 'three';
import { rng, TAU, clamp, lerp, smooth, noise3, fbm2, ridge2 } from '../core/math.js';
import { stdMat, shaderMat, NOISE, ATMOS } from '../core/glsl.js';
import { Builder } from './builder.js';
import { height, coastSD, ISLANDS } from './terrain.js';
import { UNDER } from './cull.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Geometry with vertex colour (albedo), aGlow (light) and aSway (wind weight).
export class Soft {
  // level of detail applied to everything built while it is set below 1
  static lod = 1;
  constructor() { this.p = []; this.c = []; this.g = []; this.w = []; this.i = []; this.n = 0; }
  vert(v, c, g, w) { this.p.push(v.x, v.y, v.z); this.c.push(c[0], c[1], c[2]); this.g.push(g[0], g[1], g[2]); this.w.push(w); return this.n++; }
  tri(a, b, c) { this.i.push(a, b, c); }
  tube(pts, rf, radial, steps, c, gf, wf) {
    if (Soft.lod < 1) { radial = Math.max(3, Math.round(radial * (0.35 + 0.65 * Soft.lod))); steps = Math.max(3, Math.round(steps * Soft.lod)); }
    const curve = new THREE.CatmullRomCurve3(pts), fr = curve.computeFrenetFrames(steps, false), base = this.n;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, p = curve.getPointAt(t), r = rf(t);
      for (let i = 0; i <= radial; i++) {
        const a = (i / radial) * TAU, v = p.clone().addScaledVector(fr.normals[j], Math.cos(a) * r).addScaledVector(fr.binormals[j], Math.sin(a) * r);
        this.vert(v, c, gf(t, a), wf(t));
      }
    }
    for (let j = 0; j < steps; j++) for (let i = 0; i < radial; i++) { const a = base + j * (radial + 1) + i, b = a + radial + 1; this.tri(a, a + 1, b); this.tri(a + 1, b + 1, b); }
  }
  ball(o, r, c, g, w, seg = 8, rows = 5, sy = 1) {
    if (Soft.lod < 1) { seg = Math.max(4, Math.round(seg * (0.35 + 0.65 * Soft.lod))); rows = Math.max(2, Math.round(rows * Soft.lod)); }
    const base = this.n;
    for (let j = 0; j <= rows; j++) { const ph = -Math.PI / 2 + j / rows * Math.PI; for (let i = 0; i <= seg; i++) { const th = i / seg * TAU; this.vert(V(o.x + Math.cos(th) * Math.cos(ph) * r, o.y + Math.sin(ph) * r * sy, o.z + Math.sin(th) * Math.cos(ph) * r), c, g, w); } }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = base + j * (seg + 1) + i, b = a + seg + 1; this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

export function softMaterial(key, params = {}, extra = {}) {
  return stdMat({ vertexColors: true, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide, ...params }, {
    key, caustics: extra.caustics ?? 1.3,
    vertexPars: `attribute vec3 aGlow;attribute float aSway;varying vec3 vGlow;varying float vPhase;`,
    vertex: /* glsl */`
      vGlow=aGlow;
      {
        vec4 ip=vec4(0.,0.,0.,1.);
        #ifdef USE_INSTANCING
        ip=instanceMatrix*ip;
        #endif
        ip=modelMatrix*ip;
        float ph=ip.x*.37+ip.z*.23;vPhase=ph;
        float t=uTime*${(extra.speed ?? 1.0).toFixed(2)};
        float a=aSway*${(extra.amp ?? 0.35).toFixed(3)};
        transformed.x+=(sin(t*1.15+ph+position.y*.18)+.45*sin(t*2.6+ph*1.7+position.z*.5))*a;
        transformed.z+=cos(t*.93+ph*1.3+position.y*.21)*a*.75;
        transformed.y+=sin(t*1.9+ph+position.x*.4)*a*.22;
      }`,
    fragPars: 'varying vec3 vGlow;varying float vPhase;',
    emissive: `totalEmissiveRadiance+=vGlow*(.68+.32*sin(uTime*${(extra.pulse ?? 1.3).toFixed(2)}+vPhase*3.1+vWPos.y*.7))*(1.+1.1*smoothstep(-48.,-84.,vWPos.y));`,
    side: THREE.DoubleSide,
  });
}

export function instances(geo, mat, list, shadow = false) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  list.forEach((it, i) => {
    e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'); q.setFromEuler(e);
    M.compose(V(it.x, it.y, it.z), q, V(it.s * (it.sx || 1), it.s * (it.sy || 1), it.s * (it.sz || 1)));
    m.setMatrixAt(i, M);
    if (it.tint) m.setColorAt(i, new THREE.Color(...it.tint));
  });
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  m.castShadow = shadow;
  return m;
}

function palmGeometry(seed) {
  const r = rng(seed), s = new Soft();
  const H = r.range(9, 15), lean = r.range(2.2, 6.5);
  const trunk = [V(0, -0.6, 0), V(lean * 0.18, H * 0.34, r.range(-0.4, 0.4)), V(lean * 0.55, H * 0.7, r.range(-0.6, 0.6)), V(lean, H, 0)];
  const bark = [0.020, 0.012, 0.022];
  s.tube(trunk, (t) => lerp(0.46, 0.17, t) * (1 + 0.12 * Math.pow(Math.abs(Math.sin(t * 52)), 6)), 7, 40, bark, () => [0, 0, 0], (t) => t * t * 0.45);
  const top = trunk[3];
  const nF = 13;
  for (let f = 0; f < nF; f++) {
    const a = f / nF * TAU + r.range(-0.25, 0.25), len = r.range(4.2, 6.6), lift = r.range(0.1, 1.25);
    const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x);
    const spine = (t) => top.clone().addScaledVector(dir, len * t * (1 - 0.12 * t)).add(V(0, lift * len * t * 0.62 - len * 0.78 * t * t, 0));
    s.tube([spine(0), spine(0.33), spine(0.66), spine(1)], (t) => 0.075 * (1 - t) + 0.012, 3, 10, [0.012, 0.03, 0.025], () => [0, 0, 0], (t) => 0.45 + t * 0.7);
    const glowC = r() < 0.12 ? [0.02, 0.5, 0.42] : [0, 0, 0];
    const nL = 19;
    for (let i = 1; i < nL; i++) {
      const t = i / nL, p = spine(t), p2 = spine(Math.min(1, t + 0.06)), fw = p2.clone().sub(p).normalize();
      const L = len * 0.34 * Math.sin(Math.PI * (t * 0.82 + 0.13)) * r.range(0.85, 1.15);
      for (const sg of [-1, 1]) {
        const tip = p.clone().addScaledVector(side, sg * L * 0.74).addScaledVector(fw, L * 0.55).add(V(0, -L * 0.46, 0));
        const leaf = [0.006 + r() * 0.006, 0.026 + r() * 0.018, 0.024 + r() * 0.012];
        const w = 0.45 + t * 0.9;
        const i0 = s.vert(p.clone(), leaf, [0, 0, 0], w), i1 = s.vert(p.clone().addScaledVector(fw, 0.34), leaf, [0, 0, 0], w), i2 = s.vert(tip, leaf, [glowC[0] * 0.8, glowC[1] * 0.8, glowC[2] * 0.8], w + 0.25);
        s.tri(i0, i1, i2);
      }
    }
  }
  for (let k = 0; k < 4; k++) s.ball(top.clone().add(V(r.range(-0.3, 0.3), -0.35, r.range(-0.3, 0.3))), 0.24, [0.03, 0.015, 0.01], [0.05, 0.018, 0.004], 0.45);
  return s.geometry();
}

function alienTree(kind, seed) {
  const r = rng(seed), s = new Soft();
  const bark = [0.018, 0.016, 0.036];
  if (kind === 0) {
    const H = 8;
    s.tube([V(0, -1, 0), V(0.5, H * 0.45, 0.2), V(-0.2, H * 0.75, 0), V(0.3, H, 0)], (t) => 0.5 * (1 - t * 0.7), 5, 8, bark, () => [0, 0, 0], (t) => t * 0.2);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU, o = V(Math.cos(a) * r.range(1, 3), H + r.range(-1, 1.2), Math.sin(a) * r.range(1, 3));
      s.ball(o, r.range(1.4, 2.4), [0.008, 0.045, 0.048], [0, 0.006, 0.008], 0.35, 7, 4, 0.42);
      if (i % 2 === 0) s.tube([o.clone().add(V(0, -0.4, 0)), o.clone().add(V(0.1, -2.1, 0.1)), o.clone().add(V(0, -3.6, 0))], (t) => 0.03, 3, 6, bark, (t) => (t > 0.8 ? [0.05, 1.2, 0.95] : [0, 0.05, 0.05]), (t) => 0.2 + t);
    }
  } else if (kind === 1) {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + r(), L = r.range(4, 8.5);
      const pts = [V(0, -0.5, 0), V(Math.cos(a) * L * 0.18, L * 0.65, Math.sin(a) * L * 0.18), V(Math.cos(a) * L * 0.48, L * 0.92, Math.sin(a) * L * 0.48), V(Math.cos(a) * L * 0.62, L * 0.7, Math.sin(a) * L * 0.62), V(Math.cos(a) * L * 0.5, L * 0.6, Math.sin(a) * L * 0.5)];
      s.tube(pts, (t) => 0.34 * (1 - t) + 0.05, 4, 12, [0.016, 0.022, 0.048], (t) => (t > 0.88 ? [0.7, 0.12, 0.95] : [0, 0, 0]), (t) => t * 0.55);
    }
  } else {
    const H = 11;
    s.tube([V(0, -1, 0), V(0.3, H * 0.5, 0), V(-0.15, H, 0.1)], (t) => 0.42 - t * 0.22, 6, 9, [0.03, 0.025, 0.06], () => [0, 0, 0], (t) => t * 0.2);
    const base = s.n, seg = 16;
    const prof = [[3.7, H - 0.9], [3.3, H + 0.05], [2.1, H + 0.9], [0.9, H + 1.4], [0.02, H + 1.55]];
    prof.forEach(([rr, y], j) => { for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, w = 1 + 0.08 * Math.sin(a * 5); s.vert(V(Math.cos(a) * rr * w, y, Math.sin(a) * rr * w), [0.035, 0.018, 0.075], j === 0 ? [0.04, 0.75, 1.05] : j === 1 && i % 2 === 0 ? [0.2, 0.05, 0.4] : [0, 0, 0.012], 0.22); } });
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const a = base + j * (seg + 1) + i, b = a + seg + 1; s.tri(a, b, a + 1); s.tri(a + 1, b, b + 1); }
  }
  return s.geometry();
}

export function shellCreature(seed) {
  const r = rng(seed), s = new Soft();
  const turns = 2.35, N = Math.round(150 * (0.3 + 0.7 * Soft.lod)), M = Math.round(18 * (0.45 + 0.55 * Soft.lod)), base = s.n;
  const spine = (t) => { const th = t * turns * TAU, R = 0.11 * Math.exp(t * 2.45); return { c: V(Math.cos(th) * R, Math.sin(th) * R, 0), th, R }; };
  for (let j = 0; j <= N; j++) {
    const t = j / N, { c, th, R } = spine(t), radial = V(Math.cos(th), Math.sin(th), 0);
    const ridge = 1 + 0.17 * Math.pow(Math.abs(Math.sin(th * 9.5)), 9) + 0.04 * Math.sin(th * 33);
    for (let i = 0; i <= M; i++) {
      const a = i / M * TAU, tr = R * 0.5 * ridge * (j === N ? 1.14 : 1);
      const v = c.clone().addScaledVector(radial, Math.cos(a) * tr).add(V(0, 0, Math.sin(a) * tr * 0.92));
      const band = 0.5 + 0.5 * Math.sin(th * 9.5 * 2);
      const col = [0.055 + band * 0.06, 0.05 + band * 0.045, 0.10 + band * 0.07];
      const groove = Math.pow(Math.max(0, Math.sin(th * 9.5 + 1.6)), 24) * (Math.abs(Math.sin(a)) > 0.55 ? 1 : 0) * smooth(0.35, 0.6, t);
      s.vert(v, col, [0.01 * groove, 0.34 * groove, 0.38 * groove], 0);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = base + j * (M + 1) + i, b = a + M + 1; s.tri(a, b, a + 1); s.tri(a + 1, b, b + 1); }
  // jewel eyes along the whorl
  for (let k = 0; k < 15; k++) {
    const t = 0.46 + k / 15 * 0.52, { c, th, R } = spine(t);
    for (const sg of [-1, 1]) {
      const p = c.clone().add(V(Math.cos(th) * R * 0.16, Math.sin(th) * R * 0.16, sg * R * 0.47));
      s.ball(p, R * 0.068, [0.01, 0.05, 0.06], [0.05, 1.5, 1.35], 0, 7, 4);
    }
  }
  const end = spine(1), tan = V(-Math.sin(end.th), Math.cos(end.th), 0);
  s.ball(end.c, end.R * 0.34, [0.045, 0.02, 0.06], [0.015, 0.03, 0.05], 0, 12, 8);
  for (let k = 0; k < 11; k++) {
    const off = V(r.range(-0.2, 0.2), r.range(-0.3, 0.2), r.range(-0.4, 0.4)).multiplyScalar(end.R);
    const p0 = end.c.clone().add(off), p1 = p0.clone().addScaledVector(tan, end.R * r.range(0.45, 0.75)).add(V(0, -end.R * 0.2, off.z * 0.5));
    const p2 = p1.clone().addScaledVector(tan, end.R * 0.35).add(V(r.range(-0.2, 0.2) * end.R, -end.R * r.range(0.05, 0.3), off.z * 0.8));
    s.tube([p0, p1, p2], (t) => end.R * 0.062 * (1 - t) + 0.012, 5, 12, [0.07, 0.035, 0.085], (t) => (t > 0.86 ? [0.05, 0.85, 0.8] : [0, 0, 0]), (t) => t * 0.1);
  }
  const g = s.geometry();
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox.min.y * 0.82, 0);
  return g;
}

function sproutGeometry(seed) {
  const r = rng(seed), s = new Soft();
  const n = 3 + (r() * 3 | 0);
  for (let k = 0; k < n; k++) {
    const h = r.range(0.5, 1.7), a = r() * TAU, d = Math.cos(a), e = Math.sin(a), l = r.range(0.2, 0.55);
    const pts = [V(d * 0.08, -0.1, e * 0.08), V(d * l * 0.35, h * 0.6, e * l * 0.35), V(d * l, h, e * l), V(d * l * 1.45, h * 0.88, e * l * 1.45), V(d * l * 1.2, h * 0.76, e * l * 1.2)];
    const c = r() < 0.75 ? [0.03, 0.9, 1.0] : [0.55, 0.2, 1.0];
    s.tube(pts, (t) => 0.045 * (1 - t) + 0.014, 4, 14, [0.01, 0.06, 0.08], (t) => [c[0] * t * t * 0.55, c[1] * t * t * 0.55, c[2] * t * t * 0.55], (t) => t * 0.2);
    s.ball(pts[4], 0.07, [0.02, 0.1, 0.12], [c[0] * 2.2, c[1] * 2.2, c[2] * 2.2], 0.2, 6, 4);
  }
  return s.geometry();
}

export function rockGeometry(seed, detail = 4) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, v = new THREE.Vector3(), col = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * 1.5 + seed, v.y * 1.5, v.z * 1.5), n2 = noise3(v.x * 3.8, v.y * 3.8 + seed, v.z * 3.8), n3 = noise3(v.x * 9 + seed, v.y * 9, v.z * 9);
    const ledge = Math.pow(Math.abs(Math.sin(v.y * 8 + n * 2)), 0.35);
    v.multiplyScalar(1 + n * 0.45 + n2 * 0.2 + n3 * 0.07 + (ledge - 0.8) * 0.09);
    p.setXYZ(i, v.x, v.y, v.z);
    const k = 0.8 + n2 * 0.5 + (ledge - 0.8) * 0.6;
    col.push(0.036 * k, 0.032 * k, 0.062 * k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function rockMaterial(key = 'rock', glow = 1) {
  return stdMat({ vertexColors: true, roughness: 0.82, metalness: 0.08, flatShading: false }, {
    key,
    emissive: /* glsl */`
      {
        float v=1.-abs(vnoise(vWPos*.19)*2.-1.);
        float v2=smoothstep(.55,.8,vnoise(vWPos*.047+7.));
        totalEmissiveRadiance+=mix(vec3(.02,.55,.62),vec3(.36,.09,.8),vnoise(vWPos*.021))*pow(v,26.)*v2*${glow.toFixed(2)}*.8;
        vec3 c=floor(vWPos*.9);float h=hash12(c.xz+c.y*3.7);
        totalEmissiveRadiance+=vec3(.03,.8,.85)*step(.986,h)*v2*smoothstep(.34,.05,length(fract(vWPos*.9)-.5))*${glow.toFixed(2)}*1.3;
      }`,
  });
}

// a tall eroded sea spire
function spireGeometry(seed) {
  const r = rng(seed), g = new THREE.CylinderGeometry(0.02, 1, 1, Math.round(36 * (0.35 + 0.65 * Soft.lod)), Math.round(70 * Soft.lod), true);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position, v = new THREE.Vector3(), col = [];
  const bx = r.range(-0.18, 0.18), bz = r.range(-0.18, 0.18);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x), y = v.y;
    const flute = noise3(Math.cos(a) * 2.4 + seed, y * 2.2, Math.sin(a) * 2.4);
    const crag = noise3(Math.cos(a) * 6 + seed, y * 11, Math.sin(a) * 6);
    const taper = Math.pow(1 - y, 0.75) * 0.9 + 0.12 * (1 - y) + 0.25 * Math.max(0, noise3(y * 5, seed, 0)) * (1 - y);
    const rr = (taper + 0.015) * (1 + flute * 0.75 + crag * 0.3);
    const wx = Math.cos(a) * rr * 0.34 + bx * y * y + noise3(y * 3, seed, 1) * 0.06 * y, wz = Math.sin(a) * rr * 0.34 + bz * y * y;
    p.setXYZ(i, wx, y + (y > 0.99 ? r() * 0.02 : 0) + crag * 0.014, wz);
    const k = 0.75 + crag * 0.5 + 0.25 * Math.sin(y * 46 + flute * 4);
    col.push(0.038 * k, 0.032 * k, 0.066 * k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function ridgeRing(radius, hMin, hMax, seed, tone, cx = 0, cz = -500) {
  const N = 900, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU, x = cx + Math.sin(a) * radius, z = cz - Math.cos(a) * radius;
    const n = ridge2(Math.cos(a) * 11 + seed, Math.sin(a) * 11, 6), m = clamp(fbm2(Math.cos(a) * 2.4 + seed, Math.sin(a) * 2.4, 3) * 2.4 + 0.45, 0, 1);
    const peaks = Math.pow(Math.max(0, ridge2(Math.cos(a) * 27 + seed, Math.sin(a) * 27, 3) - 0.55) * 2.2, 3);
    // gaps in the range sink fully beneath the sea instead of leaving a ruled line on the horizon
    const t = clamp((m - 0.03) / 0.3, 0, 1);
    const h = lerp(-9, Math.max(1.5, lerp(hMin, hMax, Math.pow(n, 2.6) * 1.45) * m + peaks * hMax * 0.42 * m), t * t * (3 - 2 * t));
    pos.push(x, -8, z, x, h, z); uv.push(i / N, 0, i / N, 1);
  }
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = shaderMat({
    uniforms: { uTone: { value: tone } }, side: THREE.DoubleSide,
    vertex: 'varying vec3 vP;varying vec2 vUv;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragment: /* glsl */`varying vec3 vP;varying vec2 vUv;uniform float uTone,uTime;
      ${NOISE}
      ${ATMOS}
      void main(){
        vec3 d=normalize(vP-rayOrigin());
        float s=max(dot(normalize(d.xz),normalize(uSunDir.xz)),0.);
        float gul=vnoise(vec3(vUv.x*900.,vP.y*.035,1.))*.6+vnoise(vec3(vUv.x*2600.,vP.y*.09,4.))*.4;
        vec3 c=vec3(.010,.010,.030)*(.65+gul*.9);
        c+=vec3(.08,.022,.07)*smoothstep(.55,.9,gul)*(.3+s);
        vec3 h=airHaze(vec3(d.x,max(d.y,0.),d.z));
        float f=uTone+(1.-smoothstep(0.,90.,vP.y))*.16;
        c=mix(c,h*mix(.98,.86,smoothstep(2.,55.,vP.y)),clamp(f,0.,.97));
        vec2 q=vec2(vUv.x*2300.,vP.y*.22);vec2 id=floor(q);float r=hash12(id);
        float town=smoothstep(.68,.86,vnoise(vec3(vUv.x*70.,2.,3.)));
        float pt=step(.965,r)*town*smoothstep(26.,4.,vP.y)*smoothstep(.38,.1,length(fract(q)-.5));
        c+=mix(vec3(1.,.56,.2),vec3(.2,.8,1.),step(.987,r))*pt*(1.-uTone*.55)*1.5;
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}

function waterfall(top, base, width, seed) {
  const N = 26, pos = [], uv = [], idx = [];
  const side = V(-(base.z - top.z), 0, base.x - top.x).normalize();
  const fwd = base.clone().sub(top).setY(0).normalize();
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = V(lerp(top.x, base.x, Math.pow(t, 0.55)), lerp(top.y, base.y, Math.pow(t, 1.45)), lerp(top.z, base.z, Math.pow(t, 0.55)));
    const w = width * (0.5 + t * 0.75) * 0.5;
    for (let k = -2; k <= 2; k++) {
      const q = p.clone().addScaledVector(side, k / 2 * w).addScaledVector(fwd, (1 - (k * k) / 4) * 1.2);
      pos.push(q.x, q.y, q.z); uv.push((k + 2) / 4, t);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k, b = a + 5; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, shaderMat({
    uniforms: { uSeed: { value: seed } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertex: 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragment: /* glsl */`varying vec2 vUv;varying vec3 vP;uniform float uTime,uSeed;uniform sampler2D uNoise;
      ${ATMOS}
      void main(){
        float s=texture2D(uNoise,vec2(vUv.x*1.7+uSeed,vUv.y*.62-uTime*.34)).r;
        float s2=texture2D(uNoise,vec2(vUv.x*4.6+uSeed*2.,vUv.y*1.5-uTime*.72)).g;
        float edge=smoothstep(0.,.22,vUv.x)*smoothstep(1.,.78,vUv.x);
        float a=edge*smoothstep(.28,.78,s*.6+s2*.55)*smoothstep(0.,.05,vUv.y)*(.9-.25*vUv.y)+edge*smoothstep(.7,1.,vUv.y)*.35*s;
        vec3 c=mix(vec3(.05,.30,.52),vec3(.34,.86,1.05),smoothstep(.45,.85,s2))+vec3(.2,.05,.3)*s;
        gl_FragColor=vec4(applyAtmosphere(c*.95,vP),clamp(a*.92,0.,1.));
      }`,
  }));
  m.renderOrder = 3;
  return m;
}

export function buildNature(Q, culler) {
  const r = rng(4711);
  const group = new THREE.Group(), air = [];
  const dens = Q.foliage;

  // ---- palms
  const atDetail = (lod, f) => { Soft.lod = lod; const g = f(); Soft.lod = 1; return g; };
  // instanced, culled, and swapped for a lighter form beyond `near`
  const scatter = (make, seeds, lists, mat, o) => seeds.forEach((a, i) => {
    if (!lists[i].length) return;
    const mesh = instances(atDetail(o.lod, () => make(...a)), mat, lists[i], o.shadow); group.add(mesh);
    if (o.noMirror && Q.detail < 1) mesh.layers.set(UNDER);
    culler.add(mesh, { far: atDetail(o.lite, () => make(...a)), near: o.near, max: o.max, min: o.min });
  });
  const palms = [0, 1, 2, 3];
  const palmMat = softMaterial('palm', { roughness: 0.85 }, { amp: 0.2, speed: 0.9 });
  const plists = palms.map(() => []);
  const place = (n, z0, z1, sd0, sd1, s0, s1) => {
    let c = 0;
    for (let i = 0; i < n * 12 && c < n; i++) {
      const z = r.range(z0, z1), x = r.range(-460, -30), sd = coastSD(x, z);
      if (sd < sd0 || sd > sd1) continue;
      const y = height(x, z, sd);
      plists[r() * palms.length | 0].push({ x, y: y - 0.3, z, s: r.range(s0, s1), ry: r.range(-0.9, 0.9), rz: r.range(-0.1, 0.1), rx: r.range(-0.09, 0.09) });
      c++;
    }
  };
  place(Math.round(75 * dens), -60, 330, 9, 30, 0.8, 1.45);
  place(Math.round(120 * dens), -40, 360, 24, 75, 1.0, 1.75);
  place(Math.round(130 * dens), -330, -40, 8, 55, 0.7, 1.3);
  place(Math.round(120 * dens), -1000, -330, 5, 24, 0.9, 1.5);
  place(Math.round(80 * dens), 330, 700, 8, 80, 0.9, 1.6);
  // hero palms framing the opening composition
  for (const [x, z, s, ry, rz] of [[-67, 116, 1.5, 0.15, -0.14], [-73, 134, 1.75, -0.35, -0.05], [-79, 96, 1.55, 0.55, 0.02], [-86, 125, 2.0, 0.05, 0.03], [-70, 78, 1.15, -0.1, -0.2], [-92, 70, 1.8, 0.4, 0.0], [-76, 168, 1.6, -0.5, -0.1]]) {
    const wx = Math.min(x, x), sd = coastSD(wx, z), xx = sd < 6 ? wx - (8 - sd) : wx;
    plists[r() * palms.length | 0].push({ x: xx, y: height(xx, z) - 0.4, z, s, ry, rz });
  }
  scatter(palmGeometry, [[3], [11], [29], [47]], plists, palmMat, { lod: 0.72, lite: 0.36, near: 120, max: 1500, shadow: true });

  // ---- alien forest on the hills, islands and far shores
  const treeMat = softMaterial('tree', { roughness: 0.8 }, { amp: 0.14, speed: 0.7, pulse: 0.9 });
  const trees = [atDetail(0.4, () => alienTree(0, 5)), atDetail(0.4, () => alienTree(1, 9)), atDetail(0.4, () => alienTree(2, 13))];
  const tl = [[], [], []];
  const forest = (n, x0, x1, z0, z1, s0, s1) => {
    let c = 0;
    for (let i = 0; i < n * 14 && c < n; i++) {
      const x = r.range(x0, x1), z = r.range(z0, z1), sd = coastSD(x, z);
      if (sd < 16) continue;
      const y = height(x, z, sd); if (y > 120) continue;
      const clump = fbm2(x * 0.016, z * 0.016, 3);
      if (clump < -0.03 && r() < 0.85) continue;
      const k = clump > 0.12 ? 0 : r() < 0.55 ? 1 : 2;
      tl[k].push({ x, y: y - 0.7, z, s: r.range(s0, s1), ry: r() * TAU }); c++;
    }
  };
  forest(Math.round(620 * dens), -330, -95, -150, 420, 0.55, 1.25);
  forest(Math.round(520 * dens), -520, -170, -560, -150, 0.7, 1.5);
  forest(Math.round(620 * dens), -720, -270, -1300, -560, 0.9, 1.9);
  forest(Math.round(700 * dens), -900, 900, -2150, -1610, 1.4, 2.8);
  for (const I of ISLANDS) if (I.r > 40) forest(Math.round(I.r * 0.8 * dens), I.x - I.r, I.x + I.r, I.z - I.r, I.z + I.r, 0.7, 1.5);
  scatter(alienTree, [[0, 5], [1, 9], [2, 13]], tl, treeMat, { lod: 0.7, lite: 0.28, near: 130, max: 4300, min: 0.0026, noMirror: Q.detail < 0.7 });

  // ---- shell creatures and glow sprouts along the tide line
  const shellMat = softMaterial('shell', { roughness: 0.26, metalness: 0.62, envMapIntensity: 1.35 }, { amp: 0.02, pulse: 1.1 });
  const shells = [0, 1];
  const sl = [[], []];
  const beach = (n, z0, z1, sd0, sd1, fn) => {
    let c = 0;
    for (let i = 0; i < n * 20 && c < n; i++) { const z = r.range(z0, z1), x = r.range(-330, -25), sd = coastSD(x, z); if (sd < sd0 || sd > sd1) continue; fn(x, height(x, z, sd), z); c++; }
  };
  beach(44, -150, 250, 2.5, 13, (x, y, z) => sl[r() * 2 | 0].push({ x, y: y - 0.12, z, s: r() < 0.14 ? r.range(1.5, 2.5) : r.range(0.35, 1.05), ry: r() * TAU, rz: r.range(-0.2, 0.2), rx: r.range(-0.3, 0.3) }));
  beach(10, -40, 190, -3, 2, (x, y, z) => sl[r() * 2 | 0].push({ x, y: y - 0.3, z, s: r.range(0.7, 1.5), ry: r() * TAU, rz: r.range(-0.3, 0.3) }));
  for (const [x, z, s, ry] of [[-66.5, 108, 1.35, 0.7], [-70, 87, 0.8, 2.6], [-72, 122, 0.6, -0.6], [-67.5, 72, 1.2, 1.4], [-71, 58, 0.9, -1.2], [-65, 40, 0.8, 0.4]]) { const sd = coastSD(x, z), xx = x - Math.max(0, 5 - sd); sl[0].push({ x: xx, y: height(xx, z) - 0.15, z, s, ry }); }
  scatter(shellCreature, [[2], [8]], sl, shellMat, { lod: 0.85, lite: 0.25, near: 42, max: 520, shadow: true, noMirror: true });
  const sproutMat = softMaterial('sprout', { roughness: 0.5 }, { amp: 0.09, speed: 1.7, pulse: 2.1 });
  const sprouts = [0, 1, 2];
  const spl = [[], [], []];
  beach(Math.round(230 * dens), -300, 300, 3, 22, (x, y, z) => spl[r() * 3 | 0].push({ x, y, z, s: r.range(0.4, 1.15), ry: r() * TAU }));
  beach(Math.round(110 * dens), -820, -300, 4, 20, (x, y, z) => spl[r() * 3 | 0].push({ x, y, z, s: r.range(1.2, 2.6), ry: r() * TAU }));
  scatter(sproutGeometry, [[1], [6], [12]], spl, sproutMat, { lod: 0.7, lite: 0.25, near: 48, max: 520, noMirror: true });

  // pebbles
  {
    const g = rockGeometry(3, 1), mat = rockMaterial('pebble', 0.8), list = [];
    beach(Math.round(520 * dens), -180, 320, 2, 20, (x, y, z) => list.push({ x, y: y - 0.04, z, s: Math.pow(r(), 3) * 0.75 + 0.08, ry: r() * TAU, sy: 0.55 }));
    const mesh = instances(g, mat, list); group.add(mesh); mesh.layers.set(UNDER); culler.add(mesh, { max: 180, min: 0.004 });
  }

  // ---- perforated bone-coral cliffs behind the beach
  {
    const b = new Soft();
    const lattice = (cx, cz, R, H, n, seed) => {
      const q = rng(seed);
      const col = () => { const k = q.range(0.7, 1.45); return [0.040 * k, 0.033 * k, 0.064 * k]; };
      const nodes = [];
      for (let i = 0; i < n; i++) {
        const a = q() * TAU, d = Math.sqrt(q()) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 1.5, y0 = height(x, z) - 3;
        const h = H * q.range(0.35, 1) * (1 - d / R * 0.45);
        const pts = [V(x, y0, z)];
        for (let k = 1; k <= 4; k++) pts.push(V(lerp(x, cx, k * 0.11) + q.range(-5, 5), y0 + h * k / 4, lerp(z, cz, k * 0.09) + q.range(-5, 5)));
        const rad = q.range(1.2, 3.4);
        b.tube(pts, (t) => rad * (1.15 - t * 0.86) * (1 + 0.34 * Math.sin(t * 23 + i)), 9, 30, col(), (t, ang) => (Math.sin(t * 40 + i * 3) > 0.985 && Math.cos(ang * 2) > 0.5 ? [0.02, 0.5, 0.55] : [0, 0, 0]), () => 0);
        nodes.push(pts[2], pts[3]);
      }
      for (let i = 0; i < n * 1.6; i++) {
        const a = q.pick(nodes), c = q.pick(nodes); if (a === c || a.distanceTo(c) > 17) continue;
        const m = a.clone().lerp(c, 0.5).add(V(q.range(-3, 3), q.range(1, 6), q.range(-3, 3)));
        const rad = q.range(0.45, 1.25);
        b.tube([a, m, c], (t) => rad * (1 + 0.7 * Math.pow(Math.abs(t - 0.5) * 2, 3)), 7, 14, col(), () => [0, 0, 0], () => 0);
      }
    };
    lattice(-152, -84, 20, 48, 17, 21);
    lattice(-137, -52, 10, 22, 8, 33);
    lattice(-172, 262, 22, 40, 13, 57);
    const m = new THREE.Mesh(b.geometry(), softMaterial('lattice', { roughness: 0.66, metalness: 0.18, side: THREE.FrontSide }, { amp: 0 }));
    m.castShadow = true; group.add(m);
  }

  // ---- sea stacks, spires and arches
  {
    const mat = rockMaterial('spire', 0.9);
    const geos = [atDetail(0.72, () => spireGeometry(1)), atDetail(0.72, () => spireGeometry(7)), atDetail(0.72, () => spireGeometry(19))];
    const lean = [atDetail(0.36, () => spireGeometry(1)), atDetail(0.36, () => spireGeometry(7)), atDetail(0.36, () => spireGeometry(19))];
    const lists = [[], [], []];
    const add = (x, z, h, w, y) => lists[r() * 3 | 0].push({ x, y: y ?? Math.min(-2, height(x, z) * 0.25) - 2, z, s: h, sx: w, sz: w, ry: r() * TAU });
    const cluster = (x, z, h, n, spread) => { add(x, z, h, 1); for (let i = 0; i < n; i++) add(x + r.range(-spread, spread), z + r.range(-spread, spread), h * r.range(0.18, 0.62), r.range(0.8, 1.6)); };
    cluster(548, -318, 92, 8, 34); cluster(705, -790, 148, 10, 55); cluster(780, 170, 120, 8, 46); cluster(-60, -1340, 72, 6, 38);
    cluster(980, -180, 190, 9, 80); cluster(1250, -860, 230, 8, 90); cluster(1500, -2100, 330, 8, 150); cluster(-1250, -2200, 300, 9, 160);
    cluster(300, 342, 40, 5, 28); cluster(-560, 760, 130, 7, 70); cluster(1250, 700, 210, 9, 90); cluster(210, 910, 74, 6, 30);
    for (const [x, z, h] of [[-300, -700, 108], [-345, -760, 136], [-265, -1000, 90], [-420, -520, 84], [-250, 330, 66], [-310, 150, 92], [-430, -1180, 170]]) cluster(x, z, h, 4, 22);
    geos.forEach((g, i) => { const m = instances(g, mat, lists[i]); m.material = mat; group.add(m); culler.add(m, { far: lean[i], near: 420, min: 0.0012 }); });
    // natural arches
    const arch = (x, z, R, th, yaw) => {
      const g = new THREE.TorusGeometry(R, th, 20, 90, Math.PI * 1.12); const p = g.attributes.position, v = new THREE.Vector3(), c = [];
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = noise3(v.x * 0.09, v.y * 0.09, v.z * 0.09 + R), n2 = noise3(v.x * 0.27, v.y * 0.27, v.z * 0.27); const a = Math.atan2(v.y, v.x), cx = Math.cos(a) * R, cy = Math.sin(a) * R; const k = 1 + n * 0.75 + n2 * 0.35; p.setXYZ(i, cx + (v.x - cx) * k, cy + (v.y - cy) * k, v.z * k * 1.25); const s = 0.8 + n2 * 0.5; c.push(0.038 * s, 0.033 * s, 0.066 * s); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.position.set(x, -R * 0.2, z); m.rotation.y = yaw; group.add(m);
    };
    arch(505, -165, 30, 7.5, 0.7); arch(-30, -1215, 42, 9, 0.2); arch(690, -520, 55, 12, -0.5);
  }

  // ---- reef rocks near the breach, breaking the surface here and there
  {
    const g = rockGeometry(9, 3), mat = rockMaterial('searock', 1), list = [];
    for (const [x, z, s] of [[-58, 44, 1.7], [-52, 33, 0.9], [-66, -12, 2.3], [-38, 150, 1.1], [-120, -190, 3.4], [-108, -182, 1.6], [96, -236, 3.8], [104, -228, 1.8], [175, -150, 5], [-30, 215, 2.2]]) list.push({ x, y: -s * 0.18, z, s, ry: r() * TAU, sy: 0.72 });
    group.add(instances(g, mat, list));
  }

  // ---- waterfalls from the western cliffs
  const falls = [];
  for (const [z, w] of [[-545, 9], [-668, 14], [-806, 7], [-875, 10]]) {
    const find = (sd) => { let lo = -900, hi = 0; for (let i = 0; i < 34; i++) { const m = (lo + hi) / 2; if (coastSD(m, z) > sd) lo = m; else hi = m; } return lo; };
    const xt = find(29), xb = find(11);
    const top = V(xt, height(xt, z) + 0.8, z), base = V(xb + 1.5, Math.max(0.4, height(xb, z)), z);
    const m = waterfall(top, base, w, z * 0.01); air.push(m); falls.push({ top, base, w });
  }

  // ---- floating islands with their own falls
  {
    const mat = rockMaterial('floatrock', 1.5);
    const isl = [[-610, 236, -960, 62], [655, 305, -1420, 90], [-820, 165, -380, 38], [905, 190, -760, 33], [-250, 330, -1780, 70]];
    isl.forEach(([x, y, z, R], k) => {
      const g = rockGeometry(40 + k, 5), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.y > 0.12) v.y = 0.12 + (v.y - 0.12) * 0.22; else if (v.y < 0) { const t = -v.y; v.y *= 1.35 + noise3(v.x * 4, 0, v.z * 4) * 0.9; v.x *= 1 - t * 0.5; v.z *= 1 - t * 0.5; } p.setXYZ(i, v.x, v.y, v.z); }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.scale.setScalar(R); m.rotation.y = k * 1.7; group.add(m);
      const list = [[], [], []];
      for (let i = 0; i < R * 0.7; i++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.75; list[r() * 3 | 0].push({ x: x + Math.cos(a) * d, y: y + R * 0.13, z: z + Math.sin(a) * d, s: r.range(0.8, 1.8), ry: r() * TAU }); }
      list.forEach((l, i) => { if (l.length) group.add(instances(trees[i], treeMat, l)); });
      const a = k * 2.1;
      const top = V(x + Math.cos(a) * R * 0.72, y + R * 0.1, z + Math.sin(a) * R * 0.72);
      air.push(waterfall(top, V(top.x + Math.cos(a) * 12, 0, top.z + Math.sin(a) * 12), R * 0.13, k + 5));
      falls.push({ top, base: V(top.x + Math.cos(a) * 12, 1, top.z + Math.sin(a) * 12), w: R * 0.16 });
    });
  }

  // ---- distant ranges
  group.add(ridgeRing(3500, 14, 150, 3.1, 0.42), ridgeRing(4700, 30, 300, 8.7, 0.64), ridgeRing(6400, 60, 520, 15.2, 0.82));

  return { group, air, falls };
}
