// Everything else that lives here. Each kind has its own anatomy and way of moving:
// four fish species, mantas, two jellyfish, lantern serpents, swimming nautiluses,
// reef crawlers, drifting krill, sky rays and the great drifters above the city.
import * as THREE from 'three';
import { rng, TAU, clamp, lerp, smooth, noise3 } from '../core/math.js';
import { U, NOISE, ATMOS, stdMat, shaderMat } from '../core/glsl.js';
import { Soft, softMaterial, shellCreature } from '../world/nature.js';
import { height, coastSD } from '../world/terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PI = Math.PI;

// ------------------------------------------------------------------ fish
function fishBody(s, o) {
  // loft: o.top / o.bot / o.wid are functions of u (0 snout .. 1 tail root)
  const N = Math.round(26 * (0.3 + 0.7 * Soft.lod)), M = Math.round(14 * (0.35 + 0.65 * Soft.lod)), base = s.n;
  for (let j = 0; j <= N; j++) {
    const u = j / N, z = (0.5 - u) * o.len;
    for (let i = 0; i <= M; i++) {
      const a = (i / M) * TAU, cy = Math.cos(a), cx = Math.sin(a);
      const y = (cy >= 0 ? o.top(u) : o.bot(u)) * cy, x = o.wid(u) * cx;
      const { c, g } = o.paint(u, cy, cx);
      s.vert(V(x, y, z), c, g, u);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = base + j * (M + 1) + i, b = a + M + 1; s.tri(a, b, a + 1); s.tri(a + 1, b, b + 1); }
}
function fin(s, pts, o, c, gEdge) {
  const base = s.n;
  pts.forEach((p, i) => s.vert(p, c, i === 0 ? [gEdge[0] * 0.08, gEdge[1] * 0.08, gEdge[2] * 0.08] : gEdge, clamp(0.5 - p.z / o.len, 0, 1.6)));
  for (let i = 1; i < pts.length - 1; i++) s.tri(base, base + i, base + i + 1);
}
const eyes = (s, o, u, y, r, c) => { for (const sd of [-1, 1]) { s.ball(V(sd * o.wid(u) * 0.86, y, (0.5 - u) * o.len), r, [0.002, 0.003, 0.006], c, u, 8, 5); } };
const bump = (u, p, q) => Math.pow(Math.max(0, Math.sin(PI * Math.pow(u, p))), q);

function dartFish() {
  const s = new Soft();
  const o = { len: 1, top: (u) => 0.115 * bump(u, 0.75, 0.8) + 0.012, bot: (u) => 0.1 * bump(u, 0.7, 0.9) + 0.012, wid: (u) => 0.058 * bump(u, 0.7, 0.8) + 0.006 };
  o.paint = (u, cy, cx) => {
    const line = Math.exp(-Math.pow((cy - 0.12) / 0.13, 2)) * Math.abs(cx);
    const dots = line * (Math.sin(u * 55) > 0.1 ? 1 : 0.15) * smooth(0.12, 0.2, u);
    return { c: cy > 0.3 ? [0.02, 0.06, 0.11] : [0.28, 0.36, 0.46], g: [0.03 * dots, 1.05 * dots, 1.15 * dots] };
  };
  fishBody(s, o);
  const tc = [0.03, 0.1, 0.16], tg = [0.02, 0.35, 0.5];
  fin(s, [V(0, 0, -0.45), V(0, 0.2, -0.74), V(0, 0.07, -0.63), V(0, 0, -0.55)], o, tc, tg);
  fin(s, [V(0, 0, -0.45), V(0, 0, -0.55), V(0, -0.07, -0.63), V(0, -0.19, -0.73)], o, tc, tg);
  fin(s, [V(0, 0.09, 0.07), V(0, 0.2, -0.1), V(0, 0.07, -0.19)], o, tc, tg);
  for (const sd of [-1, 1]) fin(s, [V(sd * 0.055, -0.03, 0.17), V(sd * 0.17, -0.1, 0.02), V(sd * 0.055, -0.05, 0.07)], o, tc, tg);
  eyes(s, o, 0.12, 0.025, 0.024, [0.3, 0.9, 0.95]);
  return s.geometry();
}
function angelFish() {
  const s = new Soft();
  const o = { len: 0.82, top: (u) => 0.33 * bump(u, 0.82, 1.15) + 0.016, bot: (u) => 0.29 * bump(u, 0.85, 1.2) + 0.016, wid: (u) => 0.062 * bump(u, 0.65, 0.8) + 0.005 };
  o.paint = (u, cy, cx) => {
    const bar = Math.pow(Math.max(0, Math.sin(u * 21 + cy * 1.8)), 7) * smooth(0.18, 0.32, u);
    const rim = smooth(0.84, 0.99, Math.abs(cy));
    return { c: [0.07 + bar * 0.08, 0.025, 0.16 + (1 - u) * 0.08], g: [0.9 * bar + 0.2 * rim, 0.07 * bar + 0.1 * rim, 0.62 * bar + 0.95 * rim] };
  };
  fishBody(s, o);
  const c = [0.06, 0.02, 0.13], g = [0.6, 0.1, 0.8];
  fin(s, [V(0, 0.24, 0.02), V(0, 0.52, -0.13), V(0, 0.92, -0.78), V(0, 0.3, -0.24), V(0, 0.16, -0.27)], o, c, g);
  fin(s, [V(0, -0.2, 0.02), V(0, -0.14, -0.27), V(0, -0.29, -0.24), V(0, -0.84, -0.72), V(0, -0.47, -0.1)], o, c, g);
  fin(s, [V(0, 0, -0.38), V(0, 0.24, -0.62), V(0, 0.07, -0.56), V(0, -0.07, -0.56), V(0, -0.24, -0.62)], o, c, g);
  for (const sd of [-1, 1]) fin(s, [V(sd * 0.04, -0.2, 0.14), V(sd * 0.12, -0.66, -0.2), V(sd * 0.05, -0.23, 0.06)], o, c, [0.95, 0.5, 0.2]);
  eyes(s, o, 0.14, 0.055, 0.038, [1.2, 0.75, 0.2]);
  return s.geometry();
}
function ribbonFish() {
  const s = new Soft();
  const o = { len: 2.6, top: (u) => 0.085 * (1 - u * 0.72) * smooth(0, 0.09, u) + 0.012, bot: (u) => 0.075 * (1 - u * 0.72) * smooth(0, 0.09, u) + 0.01, wid: (u) => 0.045 * (1 - u * 0.78) * smooth(0, 0.07, u) + 0.006 };
  o.paint = (u, cy) => { const p = Math.pow(Math.max(0, Math.sin(u * 72)), 12) * Math.exp(-Math.pow(cy / 0.3, 2)); return { c: [0.012, 0.075, 0.085], g: [0.03 * p, 1.4 * p, 1.0 * p] }; };
  fishBody(s, o);
  for (const [sg, h] of [[1, 0.17], [-1, 0.09]]) {
    const N = 34, base = s.n;
    for (let j = 0; j <= N; j++) {
      const u = 0.1 + j / N * 0.9, z = (0.5 - u) * o.len, y = sg * (sg > 0 ? o.top(u) : o.bot(u)) * 0.85;
      const w = h * (1 - u * 0.5) * (1 + 0.28 * Math.sin(j * 2.1));
      s.vert(V(0, y, z), [0.01, 0.08, 0.09], [0, 0.04, 0.05], u);
      s.vert(V(0, y + sg * w, z - 0.07), [0.01, 0.11, 0.12], [0.06, 0.5, 0.55], u);
    }
    for (let j = 0; j < N; j++) { const a = base + j * 2; s.tri(a, a + 1, a + 2); s.tri(a + 2, a + 1, a + 3); }
  }
  // chin filaments
  for (const sd of [-1, 1]) s.tube([V(sd * 0.02, -0.04, 1.22), V(sd * 0.12, -0.22, 1.1), V(sd * 0.18, -0.3, 0.72)], (t) => 0.008 * (1 - t) + 0.003, 3, 8, [0.01, 0.08, 0.09], (t) => (t > 0.8 ? [1.4, 0.6, 0.15] : [0, 0.05, 0.05]), (t) => 0.05 + t * 0.2);
  eyes(s, o, 0.075, 0.022, 0.025, [1.2, 0.95, 0.3]);
  return s.geometry();
}
function puffFish() {
  const s = new Soft(), r = rng(6);
  const o = { len: 0.92, top: (u) => 0.31 * bump(u, 0.62, 0.62) * (1 - smooth(0.78, 0.98, u) * 0.75) + 0.02, bot: (u) => 0.3 * bump(u, 0.66, 0.6) * (1 - smooth(0.78, 0.98, u) * 0.75) + 0.02, wid: (u) => 0.28 * bump(u, 0.6, 0.65) * (1 - smooth(0.7, 0.98, u) * 0.8) + 0.012 };
  o.paint = (u, cy, cx) => {
    const sp = smooth(0.25, 0.45, noise3(u * 11, cy * 4.4, cx * 4.4));
    return { c: cy > -0.1 ? [0.05, 0.028, 0.085] : [0.2, 0.12, 0.1], g: [1.35 * sp * smooth(-0.6, 0.1, cy), 0.58 * sp * smooth(-0.6, 0.1, cy), 0.07 * sp] };
  };
  fishBody(s, o);
  for (let i = 0; i < 46; i++) {
    const u = r.range(0.22, 0.74), a = r() * TAU, cy = Math.cos(a), cx = Math.sin(a);
    const p = V(o.wid(u) * cx * 0.95, (cy >= 0 ? o.top(u) : o.bot(u)) * cy * 0.95, (0.5 - u) * o.len), n = V(cx, cy, 0).normalize();
    s.tube([p, p.clone().addScaledVector(n, 0.055).add(V(0, 0, -0.025)), p.clone().addScaledVector(n, 0.09).add(V(0, 0, -0.07))], (t) => 0.012 * (1 - t) + 0.001, 3, 4, [0.07, 0.045, 0.08], (t) => (t > 0.7 ? [1.0, 0.45, 0.08] : [0, 0, 0]), () => u);
  }
  fin(s, [V(0, 0, -0.38), V(0, 0.15, -0.64), V(0, 0, -0.6), V(0, -0.15, -0.64)], o, [0.08, 0.035, 0.07], [0.8, 0.3, 0.08]);
  for (const sd of [-1, 1]) fin(s, [V(sd * 0.26, 0, 0.02), V(sd * 0.45, 0.13, -0.17), V(sd * 0.47, -0.02, -0.2), V(sd * 0.25, -0.08, -0.09)], o, [0.07, 0.03, 0.08], [0.8, 0.3, 0.55]);
  eyes(s, o, 0.2, 0.1, 0.072, [0.25, 1.2, 1.1]);
  return s.geometry();
}

const SCHOOL_N = 20;
function fishMaterial(species, schools, sizes, uniforms) {
  const o = [
    { amp: 0.115, k: 5.2, f: 9.5, mode: 0 },
    { amp: 0.07, k: 3.2, f: 4.4, mode: 0 },
    { amp: 0.15, k: 11.0, f: 6.4, mode: 0 },
    { amp: 0.05, k: 2.4, f: 6.0, mode: 1 },
  ][species];
  return stdMat({ vertexColors: true, roughness: species === 0 ? 0.22 : 0.42, metalness: species === 0 ? 0.72 : 0.35, side: THREE.DoubleSide, envMapIntensity: 1.2 }, {
    key: 'fish' + species, caustics: 1.5, uniforms,
    vertexPars: /* glsl */`
      attribute vec3 aGlow;attribute float aSway;attribute vec4 aFish;attribute vec4 aFish2;
      varying vec3 vGlow;varying vec4 vObj;
      uniform vec4 uSchoolA[${SCHOOL_N}];uniform vec4 uSchoolB[${SCHOOL_N}];
      uniform vec4 uThreat[3];uniform float uScatter;
      vec3 schoolPos(vec4 A,vec4 B,float t){
        float a=t*B.x+B.y;
        return A.xyz+vec3(cos(a)*B.z+cos(a*2.3+B.y)*B.z*.16,sin(a*1.7+B.y*3.)*A.w+sin(a*3.1)*A.w*.35,sin(a)*B.w+sin(a*1.9)*B.w*.2);
      }
      vec3 gFishPos;mat3 gFishRot;`,
    vertexNormal: /* glsl */`
      {
        int si=int(aFish2.x+.5);
        vec4 A=uSchoolA[si],B=uSchoolB[si];
        float lag=aFish.x*2.4/max(abs(B.x)*max(B.z,B.w),.5);
        float t=uTime-lag*.35;
        vec3 c=schoolPos(A,B,t),c2=schoolPos(A,B,t+.12);
        float h=aFish.w;
        vec3 spread=vec3(aFish.x,aFish.y,aFish.z);
        vec3 wob=vec3(sin(uTime*(.5+h*.6)+h*31.),sin(uTime*(.43+h*.5)+h*57.)*.6,cos(uTime*(.37+h*.7)+h*13.))*aFish2.z;
        vec3 fwd=normalize(c2-c+vec3(1e-4));
        vec3 side=normalize(cross(vec3(0.,1.,0.),fwd)),up=cross(fwd,side);
        vec3 off=(side*spread.x+up*spread.y+fwd*spread.z)*(1.+uScatter*aFish2.w*2.6)+wob*(1.+uScatter*aFish2.w*2.);
        vec3 p=c+off;
        vec3 vel=(c2-c)/.12+(vec3(cos(uTime*(.5+h*.6)+h*31.),0.,-sin(uTime*(.37+h*.7)+h*13.))*aFish2.z*.5);
        vec3 push=vec3(0.);
        for(int i=0;i<3;i++){
          if(uThreat[i].w<=0.)continue;
          vec3 d=p-uThreat[i].xyz;float l=length(d);
          if(l<uThreat[i].w){float k=1.-l/uThreat[i].w;push+=normalize(d+vec3(.01,h-.5,.02))*k*k*(3.-2.*k)*uThreat[i].w*.72;}
        }
        p+=push;
        p.y=min(p.y,-1.1-h);
        vec3 dir=normalize(vel+push*2.2+vec3(1e-4));
        vec3 sd=normalize(cross(vec3(0.,1.,0.),dir)),u2=cross(dir,sd);
        gFishRot=mat3(sd,u2,dir);gFishPos=p;
        objectNormal=gFishRot*objectNormal;
      }`,
    vertex: /* glsl */`
      {
        float u=aSway;float h=aFish.w;
        float w=sin(u*${o.k.toFixed(1)}-uTime*${o.f.toFixed(1)}*(.82+h*.36)-h*40.);
        vObj=vec4(position,h);
        ${o.mode === 0
          ? `transformed.x+=w*${o.amp.toFixed(3)}*(u*u+.06);`
          : `transformed.x+=w*${o.amp.toFixed(3)}*u*u*2.;transformed.y*=1.+.05*sin(uTime*2.2+h*20.);if(abs(position.x)>.28)transformed.y+=sin(uTime*13.+h*9.+position.z*5.)*.07;`}
        transformed*=aFish2.y;
        transformed=gFishRot*transformed+gFishPos;
        vGlow=aGlow*(.72+.28*sin(uTime*(1.4+h)+h*50.+u*5.));
      }`,
    fragPars: 'varying vec3 vGlow;varying vec4 vObj;',
    // overlapping scales, a pale belly and a shifting sheen, fading out before they can shimmer
    color: /* glsl */`
      {
        vec2 s=vec2(vObj.z*30.,vObj.y*44.);s.x+=step(1.,mod(s.y,2.))*.5;
        vec2 q=fract(s)-.5;float rim=smoothstep(.22,.52,length(q+vec2(.14,0.)));
        float near=clamp(1.15-length(fwidth(s))*1.5,0.,1.);
        diffuseColor.rgb*=mix(1.,1.18-.62*rim,near);
        diffuseColor.rgb*=.86+.28*sin(vObj.z*7.+vObj.y*19.+vObj.w*23.);
      }`,
    emissive: /* glsl */`
      totalEmissiveRadiance+=vGlow+diffuseColor.rgb*.05;
      {float g=1.-abs(dot(normal,normalize(vViewPosition)));
      vec3 sheen=.5+.5*cos(6.2831*(vec3(.52,.66,.86)+g*.75+vObj.z*.5+vObj.w*.2));
      totalEmissiveRadiance+=sheen*vec3(.55,.8,1.)*(g*g*.13+.008);}`,
    side: THREE.DoubleSide,
  });
}

function buildFish(Q, group) {
  Soft.lod = Q.detail < 0.7 ? 0.55 : (Q.detail < 1 ? 0.75 : 1);
  const geos = [dartFish(), angelFish(), ribbonFish(), puffFish()];
  Soft.lod = 1;
  // [species, x, y, z, bob, speed, rx, rz, count, spread, size]
  const S = [
    [0, 6, -17, -128, 2.5, 0.19, 30, 24, 150, 5.5, 1.1], [0, -22, -27, -112, 3.5, -0.15, 36, 30, 130, 6.2, 1.1],
    [0, 78, -17, -452, 2.4, 0.17, 30, 26, 110, 4.5, 0.95], [0, 40, -24, -505, 3, -0.12, 52, 36, 90, 5, 1],
    [0, -96, -5, 70, 0.8, 0.14, 15, 40, 80, 2.8, 0.55], [0, 96, -52, -190, 5, 0.1, 44, 30, 100, 8, 1.5],
    [1, 56, -27, -430, 2, 0.11, 21, 17, 42, 5, 1.55], [1, 20, -21, -330, 2.5, -0.09, 34, 24, 34, 5, 1.7],
    [1, -90, -7.5, -40, 1, 0.1, 17, 28, 24, 3.2, 1.05], [1, 28, -38, -150, 4, -0.08, 30, 34, 36, 7, 2.1],
    [1, 120, -23, -540, 2, 0.08, 36, 28, 30, 6, 1.8],
    [2, 70, -31, -405, 2.5, -0.13, 28, 20, 24, 4.5, 1.25], [2, -12, -45, -176, 5, 0.1, 46, 30, 36, 7, 1.7],
    [2, 112, -66, -158, 5, -0.085, 40, 38, 30, 8, 2.1], [2, -94, -4.6, 160, 0.7, 0.12, 12, 30, 16, 2.6, 0.75],
    [3, 82, -33, -470, 1.5, 0.055, 18, 15, 16, 7, 1.7], [3, -2, -31, -372, 2, -0.045, 26, 18, 14, 8, 1.8],
    [3, -92, -8, 24, 0.6, 0.06, 10, 18, 9, 4, 0.85], [3, 36, -60, -108, 3, 0.04, 28, 24, 16, 10, 2.4],
    [0, 150, -40, -330, 6, -0.07, 70, 50, 110, 9, 1.35],
  ];
  const schoolsA = S.map((s) => new THREE.Vector4(s[1], s[2], s[3], s[4]));
  const r = rng(2024);
  const schoolsB = S.map((s) => new THREE.Vector4(s[5], r() * TAU, s[6], s[7]));
  const threat = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
  const uniforms = { uSchoolA: { value: schoolsA }, uSchoolB: { value: schoolsB }, uThreat: { value: threat }, uScatter: { value: 0 } };
  geos.forEach((geo, sp) => {
    const a = [], b = [];
    S.forEach((s, si) => {
      if (s[0] !== sp) return;
      const n = Math.max(4, Math.round(s[8] * Q.fauna));
      for (let i = 0; i < n; i++) {
        let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1);
        a.push(x * s[9], y * s[9] * 0.5, z * s[9] * 1.35, r());
        b.push(si, s[10] * r.range(0.68, 1.25), r.range(0.3, 1.2) * (sp === 3 ? 1.4 : 1), r.range(0.3, 1));
      }
    });
    const g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'color', 'aGlow', 'aSway']) g.setAttribute(k, geo.getAttribute(k));
    g.setIndex(geo.index);
    g.setAttribute('aFish', new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
    g.setAttribute('aFish2', new THREE.InstancedBufferAttribute(new Float32Array(b), 4));
    g.instanceCount = a.length / 4;
    const m = new THREE.Mesh(g, fishMaterial(sp, schoolsA, null, uniforms)); m.frustumCulled = false;
    group.add(m);
  });
  return { threat, uniforms };
}

// ------------------------------------------------------------------ mantas
function mantaGeometry() {
  const pos = [], info = [], idx = [];
  let n = 0;
  const lead = (x) => { const a = Math.abs(x); return 0.4 - 0.36 * Math.pow(a, 1.35) - 0.1 * Math.pow(a, 6) - 0.04 * Math.exp(-a * a * 90); };
  const trail = (x) => { const a = Math.abs(x); return -0.43 + 0.17 * Math.pow(a, 0.62) + 0.075 * Math.sin(a * PI) * 0.0 - 0.1 * Math.pow(a, 3.2) * 1.0 - 0.0; };
  const NX = 64, NZ = 22;
  for (let f = 0; f < 2; f++) {
    const base = n;
    for (let i = 0; i <= NX; i++) {
      const x = -1 + 2 * i / NX, a = Math.abs(x), le = lead(x), te = Math.min(trail(x), le - 0.012);
      for (let j = 0; j <= NZ; j++) {
        const t = j / NZ, z = lerp(le, te, t);
        const th = (0.105 * Math.exp(-a * a * 17) + 0.04 * Math.pow(1 - a, 1.6) + 0.004) * Math.pow(Math.sin(PI * Math.pow(t, 0.72)), 0.8);
        const y = (f === 0 ? th : -th * 0.62) - 0.025 * a * a;
        pos.push(x, y, z); info.push(f, t, 0, 0); n++;
      }
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const a = base + i * (NZ + 1) + j, b = a + NZ + 1; if (f === 0) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const tube = (pts, rf, rad, steps, flat, part) => {
    const curve = new THREE.CatmullRomCurve3(pts), fr = curve.computeFrenetFrames(steps, false), base = n;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, p = curve.getPointAt(t), r = rf(t);
      for (let i = 0; i <= rad; i++) { const a = i / rad * TAU; const q = p.clone().addScaledVector(fr.normals[j], Math.cos(a) * r).addScaledVector(fr.binormals[j], Math.sin(a) * r); q.y = p.y + (q.y - p.y) * flat; pos.push(q.x, q.y, q.z); info.push(Math.sin(a) > 0 ? 0 : 1, t, part, 0); n++; }
    }
    for (let j = 0; j < steps; j++) for (let i = 0; i < rad; i++) { const a = base + j * (rad + 1) + i, b = a + rad + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  for (const s of [-1, 1]) {
    // rolled cephalic fins reaching forward
    tube([V(s * 0.12, 0.005, 0.33), V(s * 0.165, -0.005, 0.45), V(s * 0.14, -0.04, 0.56), V(s * 0.085, -0.075, 0.585)], (t) => 0.043 * (1 - t * 0.75) + 0.004, 10, 20, 0.62, 1);
    // eyes on the head corners
    tube([V(s * 0.172, 0.022, 0.318), V(s * 0.188, 0.022, 0.325), V(s * 0.198, 0.022, 0.33)], (t) => 0.021 * Math.sin(PI * (t * 0.8 + 0.1)), 8, 6, 1, 3);
  }
  tube([V(0, 0.03, -0.36), V(0, 0.015, -0.7), V(0, 0.0, -1.2), V(0, -0.015, -1.85)], (t) => 0.02 * Math.pow(1 - t, 1.5) + 0.0025, 6, 50, 1, 2);
  tube([V(0, 0.06, -0.32), V(0, 0.14, -0.43), V(0, 0.095, -0.46)], (t) => 0.026 * (1 - t) + 0.002, 6, 8, 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function mantaMaterial(uniforms) {
  return stdMat({ roughness: 0.34, metalness: 0.18, side: THREE.DoubleSide }, {
    key: 'manta', uniforms, caustics: 1.4,
    vertexPars: /* glsl */`attribute vec4 aInfo;varying vec4 vI;varying vec3 vO;uniform vec4 uManta;
      float flapY(vec3 p,float t){
        float a=abs(p.x);
        float w=sin(t-a*2.15+p.z*1.7);
        float y=w*pow(a,1.55)*uManta.y-cos(t)*.035*(1.-a);
        if(p.z<-.4)y+=sin(t*.8+p.z*3.2)*.09*(-.4-p.z);
        return y+p.x*p.x*uManta.z*.2;
      }`,
    vertexNormal: `{
      float t=uManta.x;float e=.02;
      float dx=(flapY(position+vec3(e,0.,0.),t)-flapY(position-vec3(e,0.,0.),t))/(2.*e);
      float dz=(flapY(position+vec3(0.,0.,e),t)-flapY(position-vec3(0.,0.,e),t))/(2.*e);
      objectNormal=normalize(vec3(objectNormal.x-dx*objectNormal.y,objectNormal.y+dx*objectNormal.x+dz*objectNormal.z,objectNormal.z-dz*objectNormal.y));
    }`,
    vertex: 'vI=aInfo;vO=position;{float a=abs(position.x);transformed.y+=flapY(position,uManta.x);transformed.x*=1.-pow(a,2.)*.06*(.5+.5*sin(uManta.x-a*2.));}',
    fragPars: 'varying vec4 vI;varying vec3 vO;uniform vec4 uManta;uniform vec3 uHueA,uHueB;vec3 mE=vec3(0.);',
    color: /* glsl */`
      {
        float a=abs(vO.x);float top=1.-vI.x;
        float n=fbm3(vO*vec3(7.,9.,9.)+uManta.w*13.);
        vec3 back=vec3(.006,.012,.030)*(.6+n);
        vec3 bellyC=vec3(.19,.22,.31)*(.75+n*.5);
        // chevrons that follow the wing and rays fanning from the shoulders
        float chev=vO.z+a*.34-.03*sin(a*19.);
        float lines=smoothstep(.014,.002,abs(fract(chev*7.5)-.5)/7.5)*smoothstep(.12,.3,a)*smoothstep(.97,.75,a);
        float ang=atan(vO.z-.16,a-.02);
        float rays=smoothstep(.09,.0,abs(fract(ang*7.)-.5))*smoothstep(.16,.38,a)*smoothstep(.95,.5,a);
        vec2 q=vec2(a*17.,vO.z*17.);vec2 c=floor(q);float h=hash12(c+uManta.w*19.);
        float spots=step(.80,h)*smoothstep(.3,.08,length(fract(q)-.5-(hash22(c)-.5)*.35))*smoothstep(.75,.25,a);
        float spine=exp(-a*a*900.)*smoothstep(.55,.9,sin(vO.z*62.))*smoothstep(-.45,-.1,vO.z)*smoothstep(.34,.2,vO.z);
        float shoulder=exp(-pow((length(vec2(a-.2,(vO.z-.1)*1.25))-.115)/.012,2.));
        float edge=smoothstep(.9,1.,vI.y)*smoothstep(.1,.35,a)+smoothstep(.93,1.,a);
        float flow=.45+.55*pow(.5+.5*sin(a*9.-uTime*2.1+uManta.w*7.),3.);
        vec3 col=mix(uHueA,uHueB,smoothstep(.2,.8,a+(n-.5)*.3));
        mE=(col*(lines*.55+rays*.32)*flow+vec3(.75,.92,1.)*spots*.7*uHueA+uHueB*spine*1.5+uHueA*shoulder*.95)*top;
        mE+=col*edge*(.55+.45*flow);
        // belly: paired gill slits and a personal spot pattern
        float gill=0.;
        if(top<.5){
          for(int i=0;i<5;i++){float fz=.215-float(i)*.052;float d=abs(vO.z-fz-(a-.12)*(a-.12)*1.2);gill=max(gill,smoothstep(.010,.003,d)*step(.055,a)*step(a,.19-float(i)*.008));}
          float mark=smoothstep(.62,.74,vnoise(vec3(a*13.,vO.z*13.,uManta.w*9.)))*smoothstep(.16,.3,a);
          bellyC=mix(bellyC,vec3(.02,.025,.05),mark);
          mE+=uHueA*gill*.55+uHueB*mark*.1*flow;
          bellyC*=1.-gill*.8;
        }
        vec3 base=mix(back,bellyC,1.-top);
        if(vI.z>.5){base=back*1.4;mE=col*smoothstep(.75,1.,vI.y)*(vI.z<1.5?1.1:.0)+(vI.z>1.5&&vI.z<2.5?uHueB*step(.9,sin(vI.y*75.))*.7:vec3(0.));}
        if(vI.z>2.5){base=vec3(.002);mE=vec3(.9,.75,.25)*smoothstep(.45,.8,vI.y);}
        diffuseColor.rgb=base;
      }`,
    emissive: 'totalEmissiveRadiance+=mE*(.9+.25*sin(uTime*.9+uManta.w*20.));',
    side: THREE.DoubleSide,
  });
}

function buildMantas(Q, group) {
  const geo = mantaGeometry();
  // centre, radii, depth bob, angular speed, half span
  const defs = [
    { c: [6, -15, -104], rx: 34, rz: 26, y: 4, w: 0.085, s: 4.4, a: [0.02, 0.85, 1.0], b: [0.45, 0.14, 1.0] },
    { c: [70, -19, -446], rx: 30, rz: 24, y: 3, w: -0.1, s: 3.6, a: [0.03, 1.0, 0.8], b: [0.08, 0.3, 1.0] },
    { c: [52, -29, -396], rx: 44, rz: 36, y: 5, w: 0.065, s: 5.6, a: [0.1, 0.6, 1.0], b: [0.9, 0.12, 0.7] },
    { c: [-84, -7, 40], rx: 15, rz: 46, y: 1.4, w: 0.075, s: 2.4, a: [0.02, 0.9, 0.95], b: [0.4, 0.2, 1.0] },
    { c: [62, -47, -168], rx: 62, rz: 40, y: 8, w: -0.052, s: 7.4, a: [0.35, 0.2, 1.0], b: [0.02, 0.8, 1.0] },
    { c: [20, -25, -300], rx: 55, rz: 44, y: 4, w: 0.058, s: 3.2, a: [0.02, 0.85, 1.0], b: [0.95, 0.2, 0.6] },
    { c: [-40, -12, -205], rx: 28, rz: 52, y: 3, w: -0.07, s: 2.7, a: [0.05, 0.7, 1.0], b: [0.5, 0.15, 1.0] },
    { c: [180, -58, -300], rx: 80, rz: 60, y: 12, w: 0.036, s: 8.2, a: [0.2, 0.35, 1.0], b: [0.9, 0.15, 0.8] },
  ];
  const r = rng(808);
  const list = defs.map((d, i) => {
    const uniforms = { uManta: { value: new THREE.Vector4(0, 0.33, 0, i / 8) }, uHueA: { value: new THREE.Vector3(...d.a) }, uHueB: { value: new THREE.Vector3(...d.b) } };
    const m = new THREE.Mesh(geo, mantaMaterial(uniforms)); m.scale.setScalar(d.s); m.frustumCulled = false; group.add(m);
    return { mesh: m, uniforms, ...d, ph: r() * TAU, f: r.range(1.5, 2.3) / Math.sqrt(d.s / 3.5) };
  });
  const p = new THREE.Vector3(), q = new THREE.Vector3(), e = new THREE.Euler();
  const at = (d, t, out) => { const a = d.ph + t * d.w; return out.set(d.c[0] + Math.cos(a) * d.rx + Math.cos(a * 2.7) * d.rx * 0.12, d.c[1] + Math.sin(a * 1.6 + d.ph) * d.y, d.c[2] + Math.sin(a) * d.rz); };
  function update(t) {
    for (const d of list) {
      at(d, t, p); at(d, t + 0.4, q).sub(p);
      const yaw = Math.atan2(q.x, q.z), pitch = Math.atan2(q.y, Math.hypot(q.x, q.z));
      at(d, t + 1.6, q); const q2 = at(d, t + 2.0, new THREE.Vector3()).sub(q); let turn = Math.atan2(q2.x, q2.z) - yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const phase = t * d.f + d.ph * 3 + Math.sin(t * 0.17 + d.ph) * 1.6;
      d.mesh.position.copy(p); d.mesh.position.y += Math.sin(phase - 0.9) * d.s * 0.06;
      d.mesh.quaternion.setFromEuler(e.set(-pitch + Math.sin(phase) * 0.04, yaw, -turn * 0.9, 'YXZ'));
      const glide = smooth(-0.3, 0.5, Math.sin(t * 0.23 + d.ph));
      d.uniforms.uManta.value.x = phase; d.uniforms.uManta.value.y = 0.16 + 0.24 * glide; d.uniforms.uManta.value.z = 1 - glide;
    }
  }
  return { update, list };
}

// ------------------------------------------------------------------ jellyfish
const PULSE = /* glsl */`
float pulse(float x){float p=fract(x);return p<.28?sin(p/.28*1.5707963):.5+.5*cos((p-.28)/.72*3.14159265);}
`;
function jellyGeometry(kind, lod = 1) {
  const pos = [], info = [], idx = [];
  let n = 0;
  const push = (x, y, z, a, b, c, d) => { pos.push(x, y, z); info.push(a, b, c, d); return n++; };
  // bell: info = (part, v apex->rim, angle01, layer)
  const NA = Math.round(64 * (0.35 + 0.65 * lod)), NV = Math.round(22 * (0.35 + 0.65 * lod));
  for (let layer = 0; layer < 2; layer++) {
    const base = n;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      let r, y;
      if (kind === 0) { r = Math.sin(v * 1.72) * 1.0; y = Math.cos(v * 1.72) * 0.72 + 0.08 - smooth(0.86, 1, v) * 0.05; }
      else { r = Math.sin(v * 1.55) * 0.66 * (1 + 0.12 * Math.sin(v * 6)); y = Math.cos(v * 1.55) * 1.45; }
      if (layer) { r *= 0.8; y = y * 0.72 + 0.02; }
      for (let i = 0; i <= NA; i++) {
        const a = i / NA * TAU;
        const sc = kind === 0 ? 1 + 0.055 * Math.abs(Math.sin(a * 8)) * smooth(0.8, 1, v) : 1 + 0.09 * Math.pow(Math.abs(Math.cos(a * 4)), 6) * Math.sin(v * PI * 0.8);
        push(Math.cos(a) * r * sc, y - (kind === 0 ? 0.06 * Math.abs(Math.sin(a * 8)) * smooth(0.9, 1, v) : 0), Math.sin(a) * r * sc, 0, v, i / NA, layer);
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const p = base + j * (NA + 1) + i, q = p + NA + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  const r = rng(kind + 3);
  // ribbons: info = (part, along, id, edge)
  const ribbon = (ax, ay, az, len, width, part, id, segs, frill) => {
    segs = Math.max(8, Math.round(segs * (0.15 + 0.85 * lod)));
    const base = n, dir = Math.atan2(az, ax) + PI / 2;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, w = width * (part === 2 ? Math.sin(PI * Math.min(1, t * 0.86 + 0.08)) : 1 - t * 0.75);
      const tw = dir + (part === 2 ? t * 4 + id * 9 : 0);
      for (let k = -1; k <= 1; k++) {
        const ru = frill ? Math.sin(t * 46 + k * 2 + id * 20) * w * 0.55 * Math.abs(k) : 0;
        push(ax + Math.cos(tw) * w * k - Math.sin(tw) * ru, ay - t * len, az + Math.sin(tw) * w * k + Math.cos(tw) * ru, part, t, id, k);
      }
    }
    for (let j = 0; j < segs; j++) for (let k = 0; k < 2; k++) { const p = base + j * 3 + k, q = p + 3; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  };
  if (kind === 0) {
    for (let i = 0; i < 44; i++) { const a = i / 44 * TAU; ribbon(Math.cos(a) * 0.985, -0.03, Math.sin(a) * 0.985, r.range(0.7, 1.9), 0.0085, 1, i / 44, 22, false); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; ribbon(Math.cos(a) * 0.14, 0.2, Math.sin(a) * 0.14, r.range(2.3, 3.1), 0.17, 2, i / 4, 46, true); }
  } else {
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; ribbon(Math.cos(a) * 0.65, 0.03, Math.sin(a) * 0.65, r.range(4.2, 7), 0.019, 1, i / 8, 64, false); }
    ribbon(0, 0.55, 0, 2.4, 0.2, 2, 0.1, 40, true); ribbon(0.05, 0.5, 0.03, 1.8, 0.13, 2, 0.62, 34, true);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  return g;
}
function jellyMaterial(kind, sky) {
  return shaderMat({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertex: /* glsl */`
      attribute vec4 aInfo;attribute vec4 aPos;attribute vec4 aCol;
      varying vec4 vI;varying vec3 vC;varying vec3 vW;varying vec3 vN;varying float vPh;varying float vSeed;
      uniform float uTime;
      ${PULSE}
      void main(){
        float seed=aCol.w;float rate=${sky ? '.085' : '.27'}*(.8+fract(seed*7.13)*.45);
        float ph=uTime*rate+seed;
        vec3 p=position;float part=aInfo.x;
        float c=pulse(ph);
        if(part<.5){
          float v=aInfo.y;float rim=smoothstep(.2,1.,v);
          p.xz*=1.-c*.27*rim+.03*sin(aInfo.z*25.13+uTime*1.3)*rim*rim;
          p.y*=1.+c*.2*(1.-rim*.4);p.y+=c*.1*rim;
        }else{
          float t=aInfo.y;
          float c2=pulse(ph-t*.42);
          p.xz*=1.-c2*.3*(1.-t*.55)+(part>1.5?0.:t*t*.22);
          float lag=uTime*(.8+fract(seed*3.)*.4)-t*4.6+aInfo.z*17.+seed*9.;
          p.x+=sin(lag)*t*.34+sin(lag*2.1+3.)*t*.1+t*t*.55*sin(uTime*.11+seed*6.);
          p.z+=cos(lag*.87+1.7)*t*.34+t*t*.45*cos(uTime*.09+seed*4.);
          p.y+=pulse(ph-t*.5-.1)*t*(part>1.5?.2:.45);
        }
        float s=aPos.w;
        float rise=(pulse(ph-.12)-.5)*.22;
        float tilt=.2*sin(uTime*.07+seed*11.);
        p.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*p.xy;
        vec3 w=aPos.xyz+p*s+vec3(sin(uTime*.041+seed*7.)*s*1.5,(rise+sin(uTime*.063+seed*13.)*.9)*s,cos(uTime*.037+seed*3.)*s*1.5);
        vW=w;vI=aInfo;vC=aCol.rgb;vPh=ph;vSeed=seed;
        vec3 nn=part<.5?normalize(vec3(position.x,max(position.y,0.)*${kind === 0 ? '1.7' : '.5'},position.z)+1e-4):vec3(0.,0.,1.);
        vN=nn;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragment: /* glsl */`
      varying vec4 vI;varying vec3 vC;varying vec3 vW;varying vec3 vN;varying float vPh;varying float vSeed;
      uniform float uTime;
      ${NOISE}
      ${ATMOS}
      ${PULSE}
      void main(){
        float part=vI.x;vec3 col=vec3(0.);float alpha=0.;
        float c=pulse(vPh);
        vec3 V=normalize(cameraPosition-vW);
        if(part<.5){
          float v=vI.y,a=vI.z,layer=vI.w;
          float f=pow(1.-abs(dot(vN,V)),1.7);
          ${kind === 0 ? `
          float canal=smoothstep(.10,.0,abs(fract(a*16.+sin(v*9.)*.06)-.5))*smoothstep(.2,.55,v);
          float branch=smoothstep(.1,.0,abs(fract(a*48.+sin(v*23.+a*100.)*.17)-.5))*smoothstep(.68,.92,v)*.55;
          float ringc=exp(-pow((v-.955)/.014,2.));
          vec2 g=vec2(a*4.,v);float gx=(fract(g.x+.125)-.5)*1.6,gy=(v-.34)*3.1;
          float gon=exp(-pow((length(vec2(gx,gy))-.38)/.075,2.))*step(gy,.28)*(1.-layer);
          float dots=step(.965,sin(a*201.)*.5+.5)*exp(-pow((v-.985)/.012,2.));
          col=vC*(f*.62+.055+canal*(.34+.3*sin(v*14.-uTime*2.4+vSeed*20.))+branch*.3+ringc*.85);
          col+=mix(vec3(1.,.18,.62),vec3(1.,.55,.2),step(.7,fract(vSeed*5.)))*gon*1.35+vec3(.8,.95,1.)*dots*2.;
          alpha=.055+f*.3+canal*.1+gon*.4+ringc*.2;
          ` : `
          float row=smoothstep(.065,.012,abs(fract(a*8.+.5)-.5));
          float beat=pow(.5+.5*sin(v*62.-uTime*8.+floor(a*8.)*1.3),4.);
          vec3 iris=.5+.5*cos(6.2831*(v*1.6-uTime*.32+vSeed+vec3(.0,.33,.67)));
          float vessel=smoothstep(.05,.0,abs(fract(a*8.+.5+sin(v*17.+a*8.)*.1)-.25))*.5;
          float core=exp(-pow((v-.12)/.11,2.))*layer;
          col=vC*(f*.55+.04+vessel*.25)+mix(vC,iris,.62)*row*(beat*1.25+.09)*smoothstep(.04,.2,v)*(1.-layer)+vec3(1.,.6,.25)*core*1.1;
          alpha=.05+f*.27+row*.12+core*.4;
          `}
          col*=.82+.4*c+(layer>.5?.12:0.);
        }else{
          float t=vI.y;
          float fade=1.-smoothstep(.75,1.,t);
          if(part<1.5){
            float bead=pow(.5+.5*sin(t*${kind === 0 ? '40.' : '120.'}-uTime*2.6+vI.z*50.),10.);
            col=vC*(.2*(1.-t*.6)+bead*${kind === 0 ? '.55' : '1.1'})*fade;alpha=.12*fade;
          }else{
            float e=abs(vI.w);
            float vein=smoothstep(.1,.0,abs(fract(t*9.+e*1.7)-.5));
            col=mix(vC,vec3(1.,.35,.75),.35)*(.07+e*e*.42+vein*.13+pow(.5+.5*sin(t*30.-uTime*2.+vI.z*30.),8.)*.35)*fade;alpha=(.09+e*.1)*fade;
          }
        }
        ${sky ? 'col*=.78;alpha*=1.05;' : ''}
        float dist=distance(cameraPosition,vW);
        col=attenuate(col,vW)*smoothstep(.8,4.,dist);
        alpha*=smoothstep(.8,4.,dist)*exp(-dist*.0006);
        gl_FragColor=vec4(col,clamp(alpha,0.,.85));
      }`,
  });
}
function jellies(kind, list, sky) {
  const g = jellyGeometry(kind, jellyDetail);
  const p = [], c = [];
  for (const j of list) { p.push(j[0], j[1], j[2], j[3]); c.push(...j[4], j[5]); }
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(p), 4));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(c), 4));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, jellyMaterial(kind, sky)); m.frustumCulled = false; m.renderOrder = 4;
  return m;
}
let jellyDetail = 1;
function buildJellies(Q, sea, air) {
  jellyDetail = Q.detail;
  const r = rng(3131), hues = [[0.05, 0.75, 0.95], [0.38, 0.22, 1.0], [0.9, 0.16, 0.7], [0.08, 0.95, 0.75], [0.12, 0.35, 1.0]];
  const a = [], b = [];
  const cluster = (arr, n, x, y, z, rx, ry, rz, s0, s1) => {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 20; k++) {
        const px = x + r.range(-rx, rx), py = y + r.range(-ry, ry), pz = z + r.range(-rz, rz), s = lerp(s0, s1, Math.pow(r(), 1.8));
        if (height(px, pz) > py - s * 4 || py > -s * 2 - 1) continue;
        arr.push([px, py, pz, s, r.pick(hues), r()]); break;
      }
    }
  };
  const f = Q.fauna;
  cluster(a, Math.round(18 * f), 70, -19, -428, 38, 10, 40, 0.55, 2.2);
  cluster(a, Math.round(14 * f), 6, -22, -250, 60, 12, 60, 0.7, 2.6);
  cluster(a, Math.round(10 * f), 20, -38, -100, 70, 20, 50, 0.8, 3.4);
  cluster(a, Math.round(16 * f), 190, -70, -250, 120, 40, 200, 1.4, 6);
  cluster(a, Math.round(5 * f), -90, -8, 90, 20, 3, 90, 0.35, 0.8);
  cluster(b, Math.round(10 * f), 80, -23, -480, 55, 10, 50, 0.6, 1.5);
  cluster(b, Math.round(8 * f), 55, -52, -170, 80, 22, 60, 1.0, 2.6);
  cluster(b, Math.round(14 * f), 220, -88, -220, 110, 40, 200, 1.4, 4.2);
  // two close companions for the underwater viewpoints
  a.push([63.5, -17.5, -431, 1.15, [0.05, 0.75, 0.95], 0.41], [55, -22, -437, 0.7, [0.9, 0.16, 0.7], 0.77]);
  b.push([71, -25, -440, 1.3, [0.38, 0.22, 1.0], 0.12]);
  sea.add(jellies(0, a, false), jellies(1, b, false));
  air.add(
    jellies(0, [[-212, 138, -520, 22, [0.1, 0.62, 1.0], 0.13], [-335, 205, -820, 31, [0.75, 0.18, 0.9], 0.58], [455, 232, -980, 36, [0.1, 0.8, 0.95], 0.87], [-505, 116, -470, 12, [0.95, 0.28, 0.6], 0.31]], true),
    jellies(1, [[-150, 98, -690, 8, [0.45, 0.25, 1.0], 0.66], [330, 160, -330, 7, [0.1, 0.75, 1.0], 0.22], [-420, 80, -300, 6, [0.95, 0.2, 0.7], 0.93]], true),
  );
}

// ------------------------------------------------------------------ lantern serpents
function serpentGeometry() {
  const s = new Soft();
  const N = 130, M = 10;
  for (let j = 0; j <= N; j++) {
    const u = j / N;
    const R = (0.46 * Math.pow(Math.sin(PI * Math.min(1, u * 0.93 + 0.035)), 0.55) * (1 - u * 0.7) + 0.02) * (u < 0.05 ? 0.75 + u * 5 : 1);
    for (let i = 0; i <= M; i++) {
      const a = i / M * TAU, cy = Math.cos(a), cx = Math.sin(a);
      const lamp = Math.pow(Math.max(0, Math.sin(u * 130)), 22) * Math.exp(-Math.pow((cy + 0.35) / 0.25, 2));
      const rib = Math.pow(Math.max(0, Math.sin(u * 260)), 8) * 0.12;
      s.vert(V(cx * R * 0.8, cy * R, -u), [0.012 + rib * 0.1, 0.012 + rib * 0.12, 0.04 + rib * 0.2], [lamp * 2.2, lamp * 1.05, lamp * 0.25], u);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = j * (M + 1) + i, b = a + M + 1; s.tri(a, b, a + 1); s.tri(a + 1, b, b + 1); }
  for (const sg of [1, -1]) {
    const base = s.n;
    for (let j = 0; j <= 90; j++) {
      const u = 0.06 + j / 90 * 0.94, R = 0.46 * (1 - u * 0.7), h = (0.34 + 0.24 * Math.abs(Math.sin(u * 95))) * (1 - u * 0.55) * (sg > 0 ? 1 : 0.55);
      s.vert(V(0, sg * R * 0.8, -u), [0.03, 0.01, 0.07], [0.05, 0.02, 0.12], u);
      s.vert(V(0, sg * (R + h), -u - 0.008), [0.05, 0.02, 0.1], j % 3 === 0 ? [0.7, 0.18, 1.1] : [0.12, 0.05, 0.3], u);
    }
    for (let j = 0; j < 90; j++) { const a = base + j * 2; s.tri(a, a + 1, a + 2); s.tri(a + 2, a + 1, a + 3); }
  }
  // crest, whiskers and eyes
  for (const sd of [-1, 1]) {
    s.ball(V(sd * 0.27, 0.13, -0.028), 0.085, [0.002, 0.002, 0.004], [0.15, 1.5, 1.3], 0.028, 9, 6);
    for (let k = 0; k < 3; k++) s.tube([V(sd * 0.18, -0.1 - k * 0.07, 0.0), V(sd * (0.8 + k * 0.3), -0.3 - k * 0.3, -0.04), V(sd * (0.9 + k * 0.4), -0.5 - k * 0.45, -0.14 - k * 0.02)], (t) => 0.02 * (1 - t) + 0.005, 3, 10, [0.02, 0.02, 0.05], (t) => (t > 0.85 ? [0.1, 1.4, 1.2] : [0, 0.04, 0.05]), (t) => 0.02 + t * 0.12);
  }
  return s.geometry();
}
function serpent(geo, o) {
  const uniforms = { uPathA: { value: new THREE.Vector4(...o.c, o.y) }, uPathB: { value: new THREE.Vector4(o.w, o.ph, o.rx, o.rz) }, uSerp: { value: new THREE.Vector2(o.len, o.girth) } };
  const mat = stdMat({ vertexColors: true, roughness: 0.3, metalness: 0.5, side: THREE.DoubleSide }, {
    key: 'serpent', uniforms, caustics: 0.8, side: THREE.DoubleSide,
    vertexPars: /* glsl */`attribute vec3 aGlow;attribute float aSway;varying vec3 vGlow;uniform vec4 uPathA,uPathB;uniform vec2 uSerp;
      vec3 serpPath(float t){float a=t*uPathB.x+uPathB.y;return uPathA.xyz+vec3(cos(a)*uPathB.z+sin(a*3.1)*uPathB.z*.14,sin(a*2.2)*uPathA.w+sin(a*5.3)*uPathA.w*.28,sin(a)*uPathB.w+cos(a*2.7)*uPathB.w*.12);}
      vec3 gS;`,
    vertexNormal: /* glsl */`{
      float spd=max(abs(uPathB.x)*(uPathB.z+uPathB.w)*.5,.5);
      float tz=uTime-(-position.z)*uSerp.x/spd;
      vec3 c=serpPath(tz),c1=serpPath(tz+.08);
      vec3 f=normalize(c1-c),sd=normalize(cross(vec3(0.,1.,0.),f)),up=cross(f,sd);
      float u=aSway;
      float wv=sin(u*17.-uTime*2.6+uPathB.y*5.)*(.25+u*1.5)*uSerp.y;
      float wv2=cos(u*11.-uTime*1.7)*u*uSerp.y*.8;
      float headBack=max(position.z,0.)*0.;
      gS=c+sd*(position.x*uSerp.y+wv)+up*(position.y*uSerp.y+wv2);
      objectNormal=normalize(sd*objectNormal.x+up*objectNormal.y+f*objectNormal.z);
    }`,
    vertex: 'transformed=gS;vGlow=aGlow*(.6+.4*sin(uTime*3.-aSway*34.));',
    fragPars: 'varying vec3 vGlow;',
    emissive: 'totalEmissiveRadiance+=vGlow;',
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; return m;
}

// ------------------------------------------------------------------ drifting krill
function krill(Q) {
  const r = rng(9090), N = Math.round(5200 * Q.particles), pos = [], info = [];
  const clouds = [[66, -23, -420, 22], [-6, -33, -145, 40], [48, -55, -190, 46], [110, -30, -520, 36], [-80, -8, -30, 18], [200, -75, -260, 70], [20, -14, -240, 30]];
  for (let i = 0; i < N; i++) { const c = clouds[i % clouds.length]; let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1); pos.push(c[0] + x * c[3], c[1] + y * c[3] * 0.32, c[2] + z * c[3]); info.push(r(), r(), i % clouds.length); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  const p = new THREE.Points(g, shaderMat({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertex: /* glsl */`attribute vec3 aInfo;uniform float uTime,uViewH;varying vec3 vC;varying float vA;
      ${ATMOS}
      void main(){
        float h=aInfo.x,t=uTime*(.35+aInfo.y*.3);
        vec3 p=position+vec3(sin(t+h*60.)*1.4+sin(t*.31+position.y*.2)*2.2,sin(t*.7+h*33.)*.8+pow(.5+.5*sin(t*4.2+h*90.),6.)*.35,cos(t*.9+h*17.)*1.4);
        p.y=min(p.y,-.7);
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        vec3 c=h<.6?vec3(.04,.85,.95):(h<.85?vec3(.45,.25,1.):(h<.95?vec3(1.,.22,.65):vec3(1.,.65,.2)));
        float fl=.3+.7*pow(.5+.5*sin(uTime*(.9+aInfo.y*1.8)+h*47.),4.);
        float px=(.09+aInfo.y*.12)*uViewH*.85/max(-mv.z,.8);
        vC=attenuate(c*fl*1.25,p)*min(1.,px*.55+.1);
        vA=cos(sin(t+h*9.)*1.4);
        gl_PointSize=clamp(px,1.,18.);
      }`,
    fragment: 'varying vec3 vC;varying float vA;void main(){vec2 q=gl_PointCoord*2.-1.;float c=cos(vA),s=sin(vA);q=mat2(c,s,-s,c)*q;float r=length(q*vec2(1.,2.2));float a=exp(-r*r*3.4)*smoothstep(1.,.6,length(q));gl_FragColor=vec4(vC*a,1.);}',
  }));
  p.frustumCulled = false; return p;
}

// ------------------------------------------------------------------ reef crawlers
function crawlerGeometry() {
  const s = new Soft();
  const shellC = [0.06, 0.025, 0.075];
  s.ball(V(0, 0.34, 0), 0.4, shellC, [0, 0.015, 0.025], 0, 18, 10, 0.55);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; s.ball(V(Math.cos(a) * 0.23, 0.5, Math.sin(a) * 0.23), 0.045, shellC, [0.04, 0.95, 0.85], 0, 7, 4); }
  s.ball(V(0, 0.57, 0), 0.085, shellC, [1.1, 0.2, 0.65], 0, 9, 6);
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const z = 0.2 - k * 0.22, ph = (k + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2;
      s.tube([V(sd * 0.28, 0.3, z), V(sd * 0.62, 0.52, z * 1.4), V(sd * 0.84, -0.02, z * 1.9)], (t) => 0.045 * (1 - t) + 0.01, 5, 10, shellC, (t) => (t > 0.92 ? [0.05, 0.8, 0.9] : [0, 0, 0]), (t) => t * ph);
    }
    s.tube([V(sd * 0.1, 0.43, 0.33), V(sd * 0.17, 0.74, 0.55), V(sd * 0.24, 0.8, 0.72)], () => 0.017, 4, 8, shellC, () => [0, 0, 0], () => 0);
    s.ball(V(sd * 0.24, 0.8, 0.73), 0.05, [0.002, 0.002, 0.004], [1.4, 0.8, 0.15], 0, 7, 5);
    s.tube([V(sd * 0.22, 0.26, 0.28), V(sd * 0.42, 0.22, 0.55), V(sd * 0.24, 0.24, 0.72)], (t) => 0.055 + 0.04 * Math.sin(t * PI) * t, 6, 8, shellC, (t) => (t > 0.85 ? [0.5, 0.12, 0.75] : [0, 0, 0]), () => 0);
  }
  return s.geometry();
}
function buildCrawlers(Q, group) {
  const geo = crawlerGeometry(), r = rng(616);
  const mat = stdMat({ vertexColors: true, roughness: 0.32, metalness: 0.45 }, {
    key: 'crawler', caustics: 1.6,
    vertexPars: 'attribute vec3 aGlow;attribute float aSway;attribute vec4 aWalk;varying vec3 vGlow;',
    vertexNormal: '{float a=aWalk.w+sin(uTime*.09*aWalk.y+aWalk.x*20.)*1.4;float c=cos(a),s=sin(a);objectNormal.xz=mat2(c,-s,s,c)*objectNormal.xz;}',
    vertex: /* glsl */`{
      vec3 p=position;
      if(aSway>0.){float ph=uTime*5.*aWalk.y+aWalk.x*30.+(aSway>1.2?3.14159:0.);float k=aSway>1.?aSway*.5:aSway;p.y+=max(0.,sin(ph))*.17*k;p.z+=cos(ph)*.13*k;}
      float a=aWalk.w+sin(uTime*.09*aWalk.y+aWalk.x*20.)*1.4;float c=cos(a),s=sin(a);
      p.xz=mat2(c,-s,s,c)*p.xz;
      float go=sin(uTime*.075*aWalk.y+aWalk.x*50.)*aWalk.z;
      p.x+=sin(aWalk.w)*go;p.z+=cos(aWalk.w)*go;
      transformed=p;vGlow=aGlow*(.65+.35*sin(uTime*2.+aWalk.x*40.));
    }`,
    fragPars: 'varying vec3 vGlow;',
    emissive: 'totalEmissiveRadiance+=vGlow;',
  });
  const spots = [];
  const find = (n, cx, cz, R, s0, s1) => { let c = 0; for (let i = 0; i < n * 10 && c < n; i++) { const x = cx + r.range(-R, R), z = cz + r.range(-R, R), y = height(x, z); if (y > -3 || coastSD(x, z) > -6) continue; spots.push([x, y, z, r.range(s0, s1)]); c++; } };
  find(30, 62, -420, 26, 0.5, 1.5); find(20, 0, -360, 50, 0.7, 2); find(14, -95, 20, 28, 0.3, 0.7); find(16, 100, -190, 60, 1.5, 3.5); find(20, 110, -520, 70, 0.8, 2.2);
  const n = spots.length, walk = new Float32Array(n * 4);
  const g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'color', 'aGlow', 'aSway']) g.setAttribute(k, geo.getAttribute(k));
  g.setIndex(geo.index);
  const m = new THREE.InstancedMesh(g, mat, n), M = new THREE.Matrix4(), q = new THREE.Quaternion();
  spots.forEach((p, i) => { walk.set([r(), r.range(0.6, 1.5), r.range(0.6, 2.4), r() * TAU], i * 4); M.compose(V(p[0], p[1] - 0.02, p[2]), q, V(p[3], p[3], p[3])); m.setMatrixAt(i, M); });
  g.setAttribute('aWalk', new THREE.InstancedBufferAttribute(walk, 4));
  m.frustumCulled = false; group.add(m);
}

// ------------------------------------------------------------------ sky rays
function skyRayGeometry() {
  const s = new Soft();
  const NX = 24, NZ = 5;
  for (let i = 0; i <= NX; i++) {
    const x = -1 + 2 * i / NX, a = Math.abs(x), le = 0.28 - 0.38 * a * a, te = -0.12 - 0.22 * a + 0.07 * Math.abs(Math.sin(a * 13)) * a;
    for (let j = 0; j <= NZ; j++) {
      const t = j / NZ, z = lerp(le, Math.min(te, le - 0.02), t), th = 0.07 * Math.exp(-a * a * 22) * Math.sin(PI * Math.min(1, t * 0.9 + 0.05));
      const edge = smooth(0.65, 1, t) * a + smooth(0.9, 1, a);
      s.vert(V(x, th, z), [0.02, 0.022, 0.05], [edge * 0.1 + (a < 0.06 && j === 2 ? 0.5 : 0), edge * 0.5, edge * 0.75 + (a < 0.06 && j === 2 ? 0.3 : 0)], a);
    }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const a = i * (NZ + 1) + j, b = a + NZ + 1; s.tri(a, b, a + 1); s.tri(b, b + 1, a + 1); }
  for (const sd of [-0.08, 0.08]) s.tube([V(sd, 0, -0.14), V(sd * 2.2, -0.03, -0.55), V(sd * 2.6, -0.06, -1.05)], (t) => 0.012 * (1 - t) + 0.003, 3, 12, [0.02, 0.02, 0.05], (t) => (t > 0.8 ? [1.2, 0.35, 0.75] : [0, 0.03, 0.05]), () => 0);
  return s.geometry();
}
function buildSkyRays(Q, group) {
  const geo = skyRayGeometry(), r = rng(1212);
  const flocks = [[-120, 64, -330, 70, 0.11], [150, 175, -780, 190, -0.045], [260, 82, -430, 90, 0.07], [-260, 120, -760, 130, 0.05], [40, 48, -120, 120, -0.06]];
  const a = [], b = [];
  flocks.forEach((f, k) => { const n = Math.round((k === 1 ? 20 : 11) * Q.fauna); for (let i = 0; i < n; i++) { a.push(f[0], f[1], f[2], f[3] * r.range(0.86, 1.14)); b.push(f[4], k * 1.9 + r.range(-0.32, 0.32), r.range(-8, 8), r.range(0.9, 2.5) * (k === 1 ? 1.6 : 1)); } });
  const g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'color', 'aGlow', 'aSway']) g.setAttribute(k, geo.getAttribute(k));
  g.setIndex(geo.index);
  g.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
  g.setAttribute('aOrbit2', new THREE.InstancedBufferAttribute(new Float32Array(b), 4));
  g.instanceCount = a.length / 4;
  const mat = stdMat({ vertexColors: true, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }, {
    key: 'skyray', side: THREE.DoubleSide,
    vertexPars: 'attribute vec3 aGlow;attribute float aSway;attribute vec4 aOrbit,aOrbit2;varying vec3 vGlow;vec3 gR;',
    vertexNormal: /* glsl */`{
      float an=uTime*aOrbit2.x+aOrbit2.y;float h=fract(aOrbit2.y*7.3+aOrbit2.w);
      vec3 c=aOrbit.xyz+vec3(cos(an)*aOrbit.w,aOrbit2.z+sin(an*2.+h*6.)*5.+sin(uTime*.4+h*20.)*2.,sin(an)*aOrbit.w*.7);
      vec3 f=normalize(vec3(-sin(an)*aOrbit.w,cos(an*2.+h*6.)*4.,cos(an)*aOrbit.w*.7)*sign(aOrbit2.x));
      vec3 sd=normalize(cross(vec3(0.,1.,0.),f)),up=cross(f,sd);
      float ph=uTime*(3.4+h*1.6)/sqrt(aOrbit2.w)+h*40.;
      float soar=smoothstep(-.2,.6,sin(uTime*.31+h*30.));
      vec3 p=position;p.y+=sin(ph-aSway*1.5)*pow(aSway,1.3)*(.12+.34*(1.-soar))+aSway*aSway*.14*soar;
      gR=c+(sd*p.x+up*p.y+f*p.z)*aOrbit2.w;
      objectNormal=normalize(sd*objectNormal.x+up*objectNormal.y+f*objectNormal.z);
    }`,
    vertex: 'transformed=gR;vGlow=aGlow;',
    fragPars: 'varying vec3 vGlow;',
    emissive: 'totalEmissiveRadiance+=vGlow*.9;',
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; group.add(m);
}

export function buildFauna(Q) {
  const solid = new THREE.Group(), sea = new THREE.Group(), air = new THREE.Group();
  const fish = buildFish(Q, solid);
  const mantas = buildMantas(Q, solid);
  buildJellies(Q, sea, air);
  Soft.lod = Q.detail < 0.7 ? 0.45 : (Q.detail < 1 ? 0.7 : 1);
  buildCrawlers(Q, solid);
  Soft.lod = 1;
  // everything so far lives beneath the surface, so the mirror never needs it
  for (const m of solid.children) m.traverse((o) => o.layers.set(2));
  buildSkyRays(Q, solid);
  sea.add(krill(Q));

  const sg = serpentGeometry();
  const deepOnes = [
    serpent(sg, { c: [92, -64, -190], y: 9, w: 0.075, ph: 0.4, rx: 70, rz: 52, len: 26, girth: 1.5 }),
    serpent(sg, { c: [210, -92, -300], y: 16, w: -0.044, ph: 2.9, rx: 120, rz: 150, len: 48, girth: 3.0 }),
    serpent(sg, { c: [74, -29, -438], y: 3.5, w: -0.13, ph: 4.1, rx: 30, rz: 24, len: 10, girth: 0.6 }),
  ];
  for (const m of deepOnes) { m.traverse((o) => o.layers.set(2)); solid.add(m); }

  // swimming nautiluses that jet along in pulses
  Soft.lod = Q.detail < 0.7 ? 0.5 : (Q.detail < 1 ? 0.75 : 1);
  const shell = shellCreature(31);
  Soft.lod = 1;
  const nm = softMaterial('nautilus', { roughness: 0.24, metalness: 0.6, envMapIntensity: 1.3 }, { amp: 0.05, speed: 2, pulse: 1.4 });
  const r = rng(515), nauts = [];
  const defs = [[58, -20, -418], [68, -27, -452], [90, -23, -470], [34, -30, -392], [-4, -26, -170], [30, -45, -120], [70, -58, -150], [120, -34, -500], [-30, -18, -250], [150, -62, -280], [50.5, -21.5, -427]];
  defs.forEach((d, i) => {
    const m = new THREE.Mesh(shell, nm), s = i === 10 ? 0.75 : r.range(0.55, 1.7);
    m.scale.setScalar(s); m.layers.set(2); solid.add(m);
    nauts.push({ m, d, ph: r() * TAU, rad: i === 10 ? 3 : r.range(6, 18), w: r.range(0.035, 0.08) * (r() < 0.5 ? -1 : 1), s });
  });

  function update(t, threats, scatter) {
    mantas.update(t);
    for (let i = 0; i < 3; i++) fish.threat[i].copy(threats[i] || _zero);
    fish.uniforms.uScatter.value = scatter;
    for (const n of nauts) {
      const jet = t * 1.1 + n.ph, surge = Math.sin(jet * 2) * 0.5 / 2;
      const a = n.ph + (t + surge) * n.w;
      n.m.position.set(n.d[0] + Math.cos(a) * n.rad, n.d[1] + Math.sin(t * 0.21 + n.ph) * 1.6 + Math.sin(jet * 2 - 1) * 0.13 * n.s, n.d[2] + Math.sin(a) * n.rad);
      n.m.rotation.set(0, -a + (n.w > 0 ? 0 : Math.PI), -0.45 + Math.sin(jet * 2) * 0.12, 'YXZ');
    }
  }
  return { solid, sea, air, update, mantas };
}
const _zero = new THREE.Vector4();
