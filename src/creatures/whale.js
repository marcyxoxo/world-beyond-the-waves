// THE LEVIATHAN. A humpback built from anatomical profiles: jaw line and lip, ventral
// pleats, rostral tubercles, blowhole, brow and layered eye, knobbed flippers, serrated
// flukes, barnacles. A spine table bends it in the vertex shader, and the same maths runs
// on the CPU so splashes leave from exactly where the body is.
import * as THREE from 'three';
import { rng, TAU, clamp, lerp, smooth, track } from '../core/math.js';
import { U, NOISE, ATMOS, patch, shaderMat } from '../core/glsl.js';

export const WL = 56;
const L = WL;
const PI = Math.PI;
const SS = [0, .02, .06, .12, .18, .25, .32, .40, .50, .60, .68, .76, .84, .90, .95, 1];
const HT = [.004, .016, .030, .045, .060, .082, .095, .098, .092, .078, .062, .046, .033, .024, .016, .008];
const HB = [.006, .040, .062, .085, .100, .112, .115, .108, .092, .072, .055, .040, .030, .022, .014, .006];
const WD = [.008, .040, .060, .078, .092, .103, .108, .102, .086, .062, .043, .027, .017, .012, .010, .006];
const prof = (arr) => { const rows = SS.map((s, i) => [s, arr[i]]); const o = [0]; return (s) => track(rows, s, o)[0]; };
const htop = prof(HT), hbot = prof(HB), wid = prof(WD);
const MOUTH = [[0, .006], [.05, .004], [.12, -.006], [.19, -.024], [.235, -.045], [.25, -.056]];
const mouthY = (s) => track(MOUTH, s, [0])[0] * L;
const closeK = (s) => Math.min(1, Math.sqrt(Math.max(0, s) / .011 + .0004)) * Math.min(1, Math.sqrt(Math.max(0, 1.001 - s) / .008 + .0004));
const expo = (d, w) => Math.exp(-(d / w) * (d / w));

function basePoint(s, a, out) {
  const cx = Math.sin(a), cy = -Math.cos(a);
  const n = cy > 0 ? lerp(2.65, 2.1, smooth(0, .26, s)) : 2.2;
  const k = closeK(s);
  out.set(wid(s) * L * Math.sign(cx) * Math.pow(Math.abs(cx), 2 / n) * k,
    (cy >= 0 ? htop(s) : hbot(s)) * L * Math.sign(cy) * Math.pow(Math.abs(cy), 2 / n) * k,
    (.4 - s) * L);
  return out;
}
function alphaForY(s, y) {
  const n = y > 0 ? lerp(2.65, 2.1, smooth(0, .26, s)) : 2.2;
  const h = (y > 0 ? htop(s) : hbot(s)) * L * closeK(s);
  const cy = Math.sign(y) * Math.pow(Math.min(.999, Math.abs(y) / h), n / 2);
  return Math.acos(-cy);
}
const radiusAt = (s) => Math.max(.35, (wid(s) + (htop(s) + hbot(s)) / 2) / 2 * L * closeK(s));

const EYE_S = .228, EYE_A = PI / 2 - .12, EYE_R = .0098 * L;
const PEC_S = .31, PEC_A = PI / 2 - .62;
const PEC_ROOT = basePoint(PEC_S, PEC_A, new THREE.Vector3()).multiply(new THREE.Vector3(.86, .9, 1));
const PEC_LEN = .31 * L;
function pecFrame(side) {
  const S = new THREE.Vector3(side * .78, -.42, -.46).normalize();
  const F = new THREE.Vector3(0, 0, 1).addScaledVector(S, -S.z).normalize();
  const N = new THREE.Vector3().crossVectors(F, S).multiplyScalar(side).normalize();
  return { S, F, N, root: new THREE.Vector3(PEC_ROOT.x * side, PEC_ROOT.y, PEC_ROOT.z) };
}
const PEC_CHORD = [[0, .064], [.15, .074], [.4, .064], [.65, .051], [.85, .036], [.93, .026], [.98, .014], [1, .003]];
const FLUKE_CHORD = [[0, .088], [.2, .086], [.5, .066], [.75, .046], [.9, .028], [1, .003]];
const KNOBS = [.13, .23, .33, .43, .52, .61, .69, .77, .84, .90, .955];
const airfoil = (t) => 5 * (.2969 * Math.sqrt(t) - .126 * t - .3516 * t * t + .2843 * t * t * t - .1036 * t * t * t * t);

function pecPoint(side, u, t, face, out) {
  const { S, F, N, root } = pecFrame(side);
  const c = track(PEC_CHORD, u, [0])[0] * L;
  let knob = 0; for (const uk of KNOBS) knob += expo(u - uk, .019);
  const nose = 1 - smooth(0, .34, t);
  const lead = c * .44 - Math.pow(u, 2.2) * .03 * L + knob * .0058 * L * nose;
  const along = lead - t * (c + knob * .0038 * L * nose);
  const th = lerp(.19, .085, u) * c * (1 + Math.max(0, .13 - u) * 7) * (1 + knob * .28 * nose);
  const camber = .055 * c * Math.sin(PI * t) * (1 - u * .5);
  const droop = -.04 * L * Math.pow(u, 2.4);
  return out.copy(root).addScaledVector(S, u * PEC_LEN).addScaledVector(F, along)
    .addScaledVector(N, camber + droop + (face ? -1 : 1) * th * airfoil(t) * .5);
}
function flukePoint(u, t, face, out) {
  const au = Math.abs(u), zr = (.4 - .962) * L;
  const le = zr + L * (.05 - .118 * Math.pow(au, 1.7));
  const c = track(FLUKE_CHORD, au, [0])[0] * L;
  const serr = Math.pow(Math.abs(Math.sin(u * 41 + Math.sin(u * 13))), 3) * .0027 * L * smooth(.07, .2, au) * smooth(1, .85, au);
  const te = le - c + .019 * L * expo(u, .045) + serr;
  const th = (lerp(.0175, .0022, Math.pow(au, .65)) + .008 * expo(u, .085)) * L;
  return out.set(u * .17 * L, .016 * L * au * au * au + .0016 * L * Math.sin(au * 9) * t + (face ? -1 : 1) * th * airfoil(t) * .5, lerp(le, te, t));
}

// ------------------------------------------------------------------ geometry
class Parts {
  constructor() { this.p = []; this.nrm = []; this.info = []; this.fin = []; this.uv = []; this.idx = []; this.n = 0; }
  add(verts, normals, info, fin, uv, tris) {
    for (let i = 0; i < verts.length; i++) {
      this.p.push(verts[i].x, verts[i].y, verts[i].z); this.nrm.push(normals[i].x, normals[i].y, normals[i].z);
      this.info.push(...info[i]); this.fin.push(...fin[i]); this.uv.push(...uv[i]);
    }
    for (const t of tris) this.idx.push(this.n + t);
    this.n += verts.length;
  }
}
function normalsOf(verts, tris) {
  const n = verts.map(() => new THREE.Vector3()), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let t = 0; t < tris.length; t += 3) {
    const i = tris[t], j = tris[t + 1], k = tris[t + 2];
    a.subVectors(verts[j], verts[i]); b.subVectors(verts[k], verts[i]); a.cross(b);
    n[i].add(a); n[j].add(a); n[k].add(a);
  }
  return n;
}
function weld(verts, normals) {
  const map = new Map();
  verts.forEach((v, i) => { const k = `${Math.round(v.x * 500)},${Math.round(v.y * 500)},${Math.round(v.z * 500)}`; let a = map.get(k); if (!a) map.set(k, a = []); a.push(i); });
  const s = new THREE.Vector3();
  for (const a of map.values()) { if (a.length < 2) continue; s.set(0, 0, 0); for (const i of a) s.add(normals[i]); for (const i of a) normals[i].copy(s); }
}
function gridTris(nu, nv, flip) {
  const t = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1, c = a + 1, d = b + 1;
    if (flip) t.push(a, c, b, b, c, d); else t.push(a, b, c, b, d, c);
  }
  return t;
}

function buildGeometry(hi) {
  const P = new Parts(), V3 = () => new THREE.Vector3();
  const r = rng(424242);
  const samples = [];

  // feature anchors
  const eyes = [1, -1].map((side) => basePoint(EYE_S, side > 0 ? EYE_A : TAU - EYE_A, V3()));
  const blow = basePoint(.19, PI, V3());
  const tubercles = [];
  const tub = (s, a, rr, h) => tubercles.push({ c: basePoint(s, a, V3()), r: rr, h, s, a });
  for (let i = 0; i < 8; i++) tub(.012 + i * .0215, PI + r.range(-.05, .05), r.range(.34, .5), r.range(.2, .34));
  for (const sd of [1, -1]) {
    for (let i = 0; i < 7; i++) { const s = .018 + i * .025; tub(s, PI - sd * (.52 + r.range(-.07, .07)), r.range(.32, .48), r.range(.17, .3)); }
    for (let i = 0; i < 9; i++) { const s = .012 + i * .019; tub(s, sd > 0 ? alphaForY(s, mouthY(s) + .0105 * L) : TAU - alphaForY(s, mouthY(s) + .0105 * L), r.range(.24, .4), r.range(.12, .22)); }
    for (let i = 0; i < 8; i++) { const s = .014 + i * .017; tub(s, sd > 0 ? alphaForY(s, mouthY(s) - .026 * L * smooth(0, .07, s)) : TAU - alphaForY(s, mouthY(s) - .026 * L * smooth(0, .07, s)), r.range(.22, .42), r.range(.1, .22)); }
  }

  const tmp = V3();
  function detailed(s, a, out) {
    basePoint(s, a, out);
    const len = Math.hypot(out.x, out.y) || 1, rx = out.x / len, ry = out.y / len;
    let d = 0;
    const as = a > PI ? a - TAU : a;
    let below = 1;
    if (s < .252) {
      const dy = out.y - mouthY(s), fade = smooth(.252, .226, s) * smooth(0, .006, s), side = smooth(.08, .45, Math.abs(Math.sin(a)));
      d -= .0062 * L * expo(dy, .0028 * L) * fade * side;
      d += .0032 * L * expo(dy + .0082 * L, .005 * L) * fade * side;
      d += .0013 * L * expo(dy - .0062 * L, .0036 * L) * fade * side;
      below = lerp(1, smooth(-.006 * L, -.017 * L, dy), fade);
    }
    const pm = smooth(1.42, 1.06, Math.abs(as)) * smooth(.012, .045, s) * smooth(.58, .45, s) * below;
    if (pm > 0) {
      const g = Math.pow(Math.abs(Math.sin(17 * as + Math.sin(s * 23) * .35 * smooth(.2, .5, s))), .42);
      d -= (.0049 * L * (1 - g) - .0006 * L) * pm;
    }
    for (const E of eyes) {
      const q = out.distanceTo(E); if (q > 3.2) continue;
      d -= .0042 * L * expo(q, .0135 * L);
      d += .0052 * L * expo(tmp.copy(E).setY(E.y + .019 * L).distanceTo(out), .0125 * L);
      d += .0022 * L * expo(tmp.copy(E).setY(E.y - .018 * L).distanceTo(out), .011 * L);
    }
    const qb = out.distanceTo(blow);
    if (qb < 4.5) {
      d += .0125 * L * expo(qb, .029 * L);
      d -= .0068 * L * expo(Math.abs(out.x) - .0065 * L - (out.z - blow.z) * .08, .0017 * L) * expo(out.z - blow.z, .015 * L);
    }
    for (const t of tubercles) {
      const q = out.distanceTo(t.c); if (q >= t.r) continue;
      const k = 1 - (q / t.r) * (q / t.r); d += t.h * k * k;
    }
    if (s > .72 && s < .9) d += .0062 * L * Math.pow(Math.max(0, Math.sin((s - .72) * TAU / .027)), 2) * expo(a - PI, .27) * smooth(.72, .75, s) * smooth(.9, .83, s);
    d += .0024 * L * expo(a - PI, .12) * smooth(.21, .3, s) * smooth(.66, .54, s);
    // soft folds where the tail stock flexes and behind the flipper
    d += .0011 * L * Math.sin(s * 520 + Math.sin(a * 3) * 2) * smooth(.74, .8, s) * smooth(.94, .86, s) * expo(Math.abs(as) - 1.6, .9);
    d += .0013 * L * Math.sin((s * 1.9 + as * .12) * 260) * expo(s - .35, .025) * expo(Math.abs(as) - 1.0, .35);
    out.x += rx * d; out.y += ry * d;
    return out;
  }

  // ---- body
  const Ns = hi ? 360 : 150, Nt = hi ? 272 : 96;
  {
    const verts = [], info = [], fin = [], uv = [];
    for (let i = 0; i <= Ns; i++) {
      const s = Math.pow(i / Ns, 1.24);
      for (let j = 0; j <= Nt; j++) {
        const a = (j / Nt) * TAU;
        verts.push(detailed(s, a, V3())); info.push([s, 0, 0, 0]); fin.push([0, 0]); uv.push([s, .5 * j / Nt]);
      }
    }
    const tris = gridTris(Ns, Nt, false), nrm = normalsOf(verts, tris);
    for (let i = 0; i <= Ns; i++) { const a = i * (Nt + 1), b = a + Nt; tmp.addVectors(nrm[a], nrm[b]); nrm[a].copy(tmp); nrm[b].copy(tmp); }
    nrm.forEach((n) => n.normalize());
    P.add(verts, nrm, info, fin, uv, tris);
    const stepI = Math.max(1, Math.round(Ns / 62)), stepJ = Math.max(1, Math.round(Nt / 36));
    for (let i = 2; i < Ns; i += stepI) for (let j = (i % 3); j < Nt; j += stepJ) { const k = i * (Nt + 1) + j; samples.push({ p: verts[k].clone(), n: nrm[k].clone(), s: info[k][0], part: 0, span: 0 }); }
  }

  // two-faced aerofoil surfaces
  function foil(nu, nt, u0, u1, point, infoFn, uvFn, flipUpper, sampleEvery, part) {
    const all = { v: [], i: [], f: [], u: [], t: [] };
    for (let face = 0; face < 2; face++) {
      const base = all.v.length;
      for (let i = 0; i <= nu; i++) {
        const u = lerp(u0, u1, i / nu);
        for (let j = 0; j <= nt; j++) {
          const t = .5 - .5 * Math.cos(PI * j / nt);
          all.v.push(point(u, t, face, V3())); all.i.push(infoFn(u, t)); all.f.push([u, t]); all.u.push(uvFn(u, t, face));
        }
      }
      for (const t of gridTris(nu, nt, face === 0 ? flipUpper : !flipUpper)) all.t.push(base + t);
    }
    const nrm = normalsOf(all.v, all.t); weld(all.v, nrm); nrm.forEach((n) => n.normalize());
    P.add(all.v, nrm, all.i, all.f, all.u, all.t);
    for (let k = 3; k < all.v.length; k += sampleEvery) samples.push({ p: all.v[k].clone(), n: nrm[k].clone(), s: all.i[k][0], part, span: all.i[k][2] });
  }
  for (const side of [1, -1]) {
    const k = side > 0 ? 0 : 1, part = side > 0 ? 1 : 2;
    foil(hi ? 110 : 40, hi ? 30 : 12, 0, 1, (u, t, f, o) => pecPoint(side, u, t, f, o),
      (u, t) => [PEC_S, part, u, Math.max(smooth(.62, 1, t), smooth(.88, 1, u))],
      (u, t, f) => [u * .65, .51 + .2 * k + .1 * f + .085 * t], side < 0, hi ? 23 : 5, part);
  }
  foil(hi ? 120 : 48, hi ? 28 : 12, -1, 1, flukePoint,
    (u, t) => { const q = flukePoint(u, t, 0, V3()); return [.4 - q.z / L, 3, Math.abs(u), Math.max(smooth(.66, 1, t), smooth(.9, 1, Math.abs(u)))]; },
    (u, t, f) => [.66 + (u + 1) / 2 * .34, .51 + .2 * f + .19 * t], false, hi ? 19 : 5, 3);

  // dorsal fin
  {
    const na = 36, nb = 14;
    const baseAt = (a) => { const s = .612 + a * .108; return basePoint(s, PI, V3()).setX(0).add(new THREE.Vector3(0, -.18, 0)); };
    const tipOff = new THREE.Vector3(0, .029 * L, -.027 * L);
    const verts = [], info = [], fin = [], uv = [], tris = [];
    for (let f = 0; f < 2; f++) {
      const b0 = verts.length;
      for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
        const a = i / na, b = j / nb, h = Math.pow(Math.sin(PI * Math.min(1, Math.pow(a, 1.25) * .96 + .02)), .85);
        const p = baseAt(a); p.addScaledVector(tipOff, Math.pow(b, 1.1) * h); p.z -= Math.sin(b * PI) * .006 * L * (a > .5 ? -1 : 1) * h;
        p.x += (f ? -1 : 1) * .0062 * L * Math.pow(1 - b * h, 1.5) * Math.pow(Math.sin(PI * a), .5);
        verts.push(p); const s = .4 - p.z / L; info.push([s, 4, b, smooth(.6, 1, b) * h]); fin.push([a, b]); uv.push([.25 * f + .24 * b, .91 + .085 * a]);
      }
      for (const t of gridTris(na, nb, f === 1)) tris.push(b0 + t);
    }
    const nrm = normalsOf(verts, tris); weld(verts, nrm); nrm.forEach((n) => n.normalize());
    P.add(verts, nrm, info, fin, uv, tris);
  }

  // eyes with lids
  const eyeFrames = [];
  [1, -1].forEach((side, idx) => {
    const E = detailed(EYE_S, side > 0 ? EYE_A : TAU - EYE_A, V3());
    const n = new THREE.Vector3(side, .02, .2).normalize();
    const T = new THREE.Vector3(0, 0, 1).addScaledVector(n, -n.z).normalize();
    const B = new THREE.Vector3().crossVectors(T, n).multiplyScalar(side).normalize();
    const C = E.clone().addScaledVector(n, -EYE_R * .42);
    eyeFrames.push({ C, n, T, B });
    const ni = 28, nj = 40, verts = [], nrm = [], info = [], fin = [], uv = [];
    for (let i = 0; i <= ni; i++) {
      const th = (i / ni) * 1.9;
      for (let j = 0; j <= nj; j++) {
        const ph = (j / nj) * TAU;
        const d = n.clone().multiplyScalar(Math.cos(th)).addScaledVector(T, Math.sin(th) * Math.cos(ph)).addScaledVector(B, Math.sin(th) * Math.sin(ph));
        const bulge = 1 + .06 * smooth(.72, .5, Math.sin(th));
        verts.push(C.clone().addScaledVector(d, EYE_R * bulge)); nrm.push(d); info.push([.4 - C.z / L, 5, side, 0]); fin.push([d.dot(T), d.dot(B)]); uv.push([.99, .99]);
      }
    }
    P.add(verts, nrm, info, fin, uv, gridTris(ni, nj, side > 0));
    const lid = (a0, a1, ring, rad, lift) => {
      const pts = [];
      for (let k = 0; k <= 16; k++) { const a = lerp(a0, a1, k / 16); pts.push(C.clone().addScaledVector(n, EYE_R * lift).addScaledVector(T, Math.cos(a) * EYE_R * ring * 1.16).addScaledVector(B, Math.sin(a) * EYE_R * ring)); }
      const curve = new THREE.CatmullRomCurve3(pts), seg = 40, rs = 10, fr = curve.computeFrenetFrames(seg, false);
      const v = [], vn = [], vi = [], vf = [], vu = [];
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, q = curve.getPointAt(t), w = rad * EYE_R * (.18 + .82 * Math.pow(Math.sin(PI * t), .55));
        for (let j = 0; j <= rs; j++) { const a = j / rs * TAU, d = fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a)); v.push(q.clone().addScaledVector(d, w)); vn.push(d); vi.push([.4 - q.z / L, 6, 0, 0]); vf.push([0, 0]); vu.push([.99, .99]); }
      }
      P.add(v, vn, vi, vf, vu, gridTris(seg, rs, true));
    };
    lid(-.06, PI + .06, .86, .27, .6); lid(PI - .06, TAU + .06, .85, .2, .6);
    lid(.35, PI - .25, 1.34, .17, .28); lid(.7, PI - .7, 1.72, .12, .1); lid(PI + .5, TAU - .4, 1.3, .13, .25);
  });

  // barnacle crusts
  {
    const barnacle = (pos, nrmv, size, s, part, span) => {
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrmv);
      const profile = [[1.15, -.25], [.9, .22], [.62, .55], [.42, .6], [.28, .34], [.02, .3]];
      const seg = 9, v = [], vn = [], vi = [], vf = [], vu = [];
      profile.forEach(([rr, y], i) => {
        for (let j = 0; j <= seg; j++) {
          const a = j / seg * TAU, w = 1 + .17 * Math.sin(a * 3 + pos.x * 9) + (j % 2) * .08;
          const p = new THREE.Vector3(Math.cos(a) * rr * w, y, Math.sin(a) * rr * w).multiplyScalar(size).applyQuaternion(q).add(pos);
          v.push(p); vi.push([part ? PEC_S : .4 - pos.z / L, part || 7, span, -1]); vf.push([rr, y]); vu.push([.99, .99]);
        }
      });
      const tris = gridTris(profile.length - 1, seg, false);
      const nn = normalsOf(v, tris); nn.forEach((n) => n.normalize());
      // keep crater normals facing away from the skin
      if (nn[seg + 3].dot(v[seg + 3].clone().sub(pos)) < 0) { nn.forEach((n) => n.negate()); for (let k = 0; k < tris.length; k += 3) { const t = tris[k + 1]; tris[k + 1] = tris[k + 2]; tris[k + 2] = t; } }
      P.add(v, nn, vi, vf, vu, tris);
    };
    const N = hi ? 1 : .35;
    const onBody = (s, a, size) => { const p = detailed(s, a, V3()), e = .004; const du = detailed(s + e, a, V3()).sub(p), dv = detailed(s, a + .02, V3()).sub(p); const n = du.cross(dv).normalize(); barnacle(p, n, size, s, 0, 0); };
    for (const t of tubercles) if (r() < .34) for (let k = 0; k < 1 + r() * 3 * N; k++) onBody(t.s + r.range(-.006, .006), t.a + r.range(-.07, .07), r.range(.055, .15));
    for (let i = 0; i < 90 * N; i++) onBody(.008 + Math.pow(r(), 1.7) * .075, r.range(-.55, .55), r.range(.05, .17));
    for (const side of [1, -1]) {
      for (let i = 0; i < 46 * N; i++) {
        const uk = KNOBS[3 + (r() * 8 | 0)], u = clamp(uk + r.range(-.018, .018), 0, .985), face = r() < .6 ? 0 : 1;
        const t = r.range(.004, .07), p = pecPoint(side, u, t, face, V3()), f = pecFrame(side);
        barnacle(p, f.F.clone().multiplyScalar(.8).addScaledVector(f.N, face ? -.6 : .6).normalize(), r.range(.045, .13), PEC_S, side > 0 ? 1 : 2, u);
      }
      for (let i = 0; i < 26 * N; i++) { const u = side * r.range(.8, .975), t = r.range(.02, .55), p = flukePoint(u, t, 1, V3()); barnacle(p, new THREE.Vector3(0, -1, .15).normalize(), r.range(.045, .12), 1, 0, 0); }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(P.info, 4));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(P.fin, 2));
  g.setIndex(P.idx);
  return { geometry: g, samples, eyeFrames, tubercles };
}

// ------------------------------------------------------------------ markings
function paintMarkings(size, tubercles) {
  const r = rng(77007);
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, size, size); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round'; x.lineJoin = 'round'; return [c, x]; };
  const [c0, g0] = make(), [c1, g1] = make();
  const S = size;
  const body = { map: (s, a) => [s * S, (1 - .5 * ((((a % TAU) + TAU) % TAU) / TAU)) * S], pu: () => S / L, pv: (s) => .5 * S / (TAU * radiusAt(s)) };
  const pec = (k, f) => ({ map: (u, t) => [u * .65 * S, (1 - (.51 + .2 * k + .1 * f + .085 * t)) * S], pu: () => .65 * S / PEC_LEN, pv: (u) => .085 * S / Math.max(1, track(PEC_CHORD, u, [0])[0] * L) });
  const flk = (f) => ({ map: (u, t) => [(.66 + (u + 1) / 2 * .34) * S, (1 - (.51 + .2 * f + .19 * t)) * S], pu: () => .34 * S / (.34 * L), pv: (u) => .19 * S / Math.max(1, track(FLUKE_CHORD, Math.abs(u), [0])[0] * L) });
  const chan = (c, i) => { const v = Math.round(clamp(i, 0, 1) * 255); return c === 0 ? `rgb(${v},0,0)` : c === 1 ? `rgb(0,${v},0)` : `rgb(0,0,${v})`; };
  function stroke(ctx, R, pts, width, c, inten, taper = true) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n, k = taper ? Math.pow(Math.sin(PI * Math.min(1, t * .9 + .05)), .6) : 1;
      const a = R.map(pts[i][0], pts[i][1]), b = R.map(pts[i + 1][0], pts[i + 1][1]);
      if (Math.abs(a[1] - b[1]) > S * .2) continue;
      ctx.lineWidth = Math.max(.7, width * k * Math.sqrt(R.pu() * R.pv(pts[i][0])));
      ctx.strokeStyle = chan(c, inten * (.35 + .65 * k)); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
  }
  const glowLine = (ctx, R, pts, w, c, inten, taper) => { stroke(ctx, R, pts, w * 4.2, c, inten * .085, taper); stroke(ctx, R, pts, w * 2, c, inten * .16, taper); stroke(ctx, R, pts, w, c, inten * .85, taper); };
  function dot(ctx, R, s, a, rad, c, inten, halo = 3.4) {
    const p = R.map(s, a), rx = rad * R.pu(s), ry = rad * R.pv(s);
    ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(Math.max(.6, rx), Math.max(.6, ry));
    if (halo > 0) { const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, halo); gr.addColorStop(0, chan(c, inten * .34)); gr.addColorStop(.35, chan(c, inten * .09)); gr.addColorStop(1, '#000'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, halo, 0, TAU); ctx.fill(); }
    ctx.fillStyle = chan(c, inten); ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
  }
  const path = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

  // -- neural pathways: trunks sweeping back from the face, forking like dendrites
  for (const sd of [1, -1]) {
    const A = (a) => sd > 0 ? a : TAU - a;
    const trunks = [[2.93, .05, .93, .06], [2.5, .1, .9, .13], [2.08, .19, .99, .15], [1.68, .26, .97, .13], [1.22, .33, .9, .12], [.62, .56, .97, .13]];
    for (const [a0, s0, s1, amp] of trunks) {
      const ph = r() * 9, f = r.range(10, 17);
      const at = (s) => a0 + amp * Math.sin(s * f + ph) + amp * .45 * Math.sin(s * f * 2.6 + ph * 2) + (Math.PI / 2 - a0) * smooth(.8, 1.02, s) * .35;
      glowLine(g0, body, path(150, (t) => { const s = lerp(s0, s1, t); return [s, A(at(s))]; }), r.range(.05, .085), 0, 1, true);
      stroke(g1, body, path(90, (t) => { const s = lerp(s0, s1, t); return [s, A(at(s))]; }), .17, 2, .55, true);
      for (let s = s0 + .02; s < s1 - .03; s += r.range(.018, .042)) {
        const dir = r() < .5 ? -1 : 1, len = r.range(.025, .085), spread = r.range(.18, .55) * dir, curl = r.range(-.25, .25);
        const br = (t) => [s + len * t, A(at(s) + spread * Math.sin(t * PI * .55) + curl * t * t)];
        glowLine(g0, body, path(24, br), r.range(.022, .045), 0, .78, false);
        const e = br(1); dot(g0, body, e[0], e[1], r.range(.07, .13), 0, .95, 3);
        dot(g0, body, s, A(at(s)), r.range(.08, .14), 0, 1, 2.6);
        if (r() < .55) { const m = br(r.range(.35, .7)), l2 = len * .55, sp2 = r.range(-.3, .3); glowLine(g0, body, path(12, (t) => [m[0] + l2 * t, m[1] + sd * sp2 * t * t + sd * .07 * Math.sin(t * 7) * t]), .018, 0, .55, false); }
      }
    }
    // concentric arcs flowing around the eye and along the face
    for (let k = 0; k < 5; k++) {
      const R0 = 1.35 + k * .62, a0 = r.range(.1, 1.2), a1 = a0 + r.range(2.2, 4);
      glowLine(g0, body, path(60, (t) => { const q = lerp(a0, a1, t), s = EYE_S + Math.cos(q) * R0 * 1.25 / L; return [s, A(EYE_A + Math.sin(q) * R0 / radiusAt(s) + .03 * Math.sin(q * 5 + k))]; }), .034 - k * .003, 0, .8 - k * .08, true);
    }
    for (let k = 0; k < 6; k++) { const off = .55 + k * .17, s0 = .015 + r() * .04, s1 = .17 + r() * .09; glowLine(g0, body, path(50, (t) => { const s = lerp(s0, s1, t); return [s, A(PI - off - .1 * Math.sin(t * 5 + k) - t * t * .25)]; }), .026, 0, .6, true); }
  }

  // -- constellations: clustered stars joined by hair-fine links
  for (let c = 0; c < 120; c++) {
    const s = .1 + Math.pow(r(), 1.1) * .76, a = PI + (r() < .5 ? -1 : 1) * Math.pow(r(), .8) * 2.0, R = radiusAt(s);
    const n = 3 + (r() * 6 | 0), pts = [[s, a]];
    for (let i = 1; i < n; i++) { const p = pts[i - 1], th = r.range(-1.3, 1.3) + (r() < .5 ? 0 : PI * .7), d = r.range(.45, 1.35); pts.push([p[0] + Math.cos(th) * d / L, p[1] + Math.sin(th) * d / R]); }
    stroke(g0, body, pts, .012, 1, .17, false);
    if (n > 4) stroke(g0, body, [pts[1], pts[n - 2]], .009, 1, .11, false);
    pts.forEach((p, i) => dot(g0, body, p[0], p[1], i === 0 ? r.range(.1, .15) : r.range(.04, .085), 1, r.range(.7, 1), i === 0 ? 4 : 2.8));
  }
  for (let i = 0; i < 2600; i++) { const s = r.range(.03, .98), a = PI + (r() < .5 ? -1 : 1) * Math.pow(r(), .7) * 2.35; dot(g0, body, s, a, .014 + Math.pow(r(), 4) * .045, 1, r.range(.25, .9), r() < .07 ? 3.5 : 0); }

  // -- gold points: jaw rows, eye crown, tubercle tips, pleat beads
  for (const sd of [1, -1]) {
    const A = (a) => sd > 0 ? a : TAU - a;
    for (const [off, from, to, sz, sp] of [[-.0165, .018, .238, .105, .0125], [-.031, .05, .262, .075, .0145], [.017, .09, .205, .06, .0155]]) {
      for (let s = from; s < to; s += sp) { const y = mouthY(Math.min(s, .245)) + off * L * (off < 0 ? smooth(0, .06, s) : 1); dot(g0, body, s, A(alphaForY(s, y)), sz * r.range(.75, 1.2), 2, r.range(.75, 1), 3.6); }
    }
    for (let k = 0; k < 17; k++) { const q = -.2 + k / 16 * (PI + .75), R0 = 1.12; const s = EYE_S + Math.cos(q) * R0 * 1.2 / L; dot(g0, body, s, A(EYE_A + Math.sin(q) * R0 / radiusAt(s)), .052 + (k % 3 === 0 ? .026 : 0), 2, .95, 3.2); }
    for (let g = 1; g <= 6; g += 1) { const a = g * PI / 17; for (let s = .07 + g * .008; s < .3 + g * .03; s += .016 + r() * .012) dot(g0, body, s, A(a + PI / 34), r.range(.022, .05), 2, r.range(.4, .95), 3); }
    for (let k = 0; k < 40; k++) { const s = r.range(.3, .86); dot(g0, body, s, A(r.range(.55, 1.5)), r.range(.03, .07), 2, r.range(.5, .85), 3.4); }
  }
  for (const t of tubercles) dot(g0, body, t.s, t.a, .062, 2, .62, 2.6);

  // -- seam glow: lips, throat grooves
  for (const sd of [1, -1]) {
    const A = (a) => sd > 0 ? a : TAU - a;
    glowLine(g1, body, path(110, (t) => { const s = .004 + t * .238; return [s, A(alphaForY(s, mouthY(s) - .0026 * L))]; }), .052, 0, 1, false);
    glowLine(g1, body, path(100, (t) => { const s = .006 + t * .236; return [s, A(alphaForY(s, mouthY(s) - .0135 * L))]; }), .02, 0, .4, true);
  }
  for (let g = -7; g <= 7; g++) {
    const a = g * PI / 17 + .0001, bright = r.range(.35, 1) * (1 - Math.abs(g) / 11);
    const s1 = .42 + r() * .13 - Math.abs(g) * .012;
    const line = path(110, (t) => { const s = lerp(.03 + r() * .0005, s1, t); return [s, a - Math.sin(s * 23) * .35 / 17 * smooth(.2, .5, s)]; });
    if (g === 0) { stroke(g1, body, line.map((p) => [p[0], .004]), .05, 0, .5); continue; }
    glowLine(g1, body, line, .038, 0, bright, true);
  }

  // -- scars, rake marks and old rings
  for (let i = 0; i < 70; i++) {
    const s = r.range(.02, .93), a = r() * TAU, R = radiusAt(s), len = r.range(.5, 3.4), th = r.range(-.7, .7) + (r() < .2 ? PI / 2 : 0), n = r() < .3 ? 3 : 1, curve = r.range(-.4, .4);
    for (let k = 0; k < n; k++) stroke(g1, body, path(14, (t) => [s + (Math.cos(th) * len * t) / L - Math.sin(th) * k * .17 / L, a + (Math.sin(th) * len * t + curve * t * t + Math.cos(th) * k * .17) / R]), r.range(.012, .036), 1, r.range(.22, .7), true);
  }
  for (let i = 0; i < 60; i++) { const s = r.range(.03, .8), a = r() * TAU, R = radiusAt(s), rr = r.range(.07, .2); stroke(g1, body, path(16, (t) => [s + Math.cos(t * TAU) * rr / L, a + Math.sin(t * TAU) * rr / R]), .03, 1, r.range(.25, .6), false); }

  // -- fins: radiating veins, edge light, beads
  for (let k = 0; k < 2; k++) for (let f = 0; f < 2; f++) {
    const R = pec(k, f);
    for (let v = 0; v < 5; v++) {
      const t0 = .24 + v * .13;
      const at = (u) => .45 + (t0 - .45) * smooth(0, .4, u) + .05 * Math.sin(u * 13 + v * 2);
      glowLine(g0, R, path(70, (q) => [q * (.94 - Math.abs(v - 2) * .1), at(q)]), .036, 0, .85, true);
      for (let u = .12 + v * .03; u < .8; u += r.range(.07, .14)) glowLine(g0, R, path(14, (q) => [u + q * .09, at(u) + (v < 2 ? -1 : 1) * q * q * .33 + .01]), .019, 0, .6, false);
    }
    for (const uk of KNOBS) dot(g0, R, uk, .055, .1, 2, .9, 3.2);
    for (let i = 0; i < 190; i++) dot(g0, R, r.range(.05, .96), r.range(.08, .95), .016 + Math.pow(r(), 4) * .06, 1, r.range(.35, 1), r() < .1 ? 3.4 : 0);
    glowLine(g1, R, path(90, (q) => [q, .975]), .09, 0, .95, false);
    stroke(g1, R, path(40, (q) => [.08 + q * .84, .5 + .22 * Math.sin(q * 7 + k)]), .22, 2, .25, true);
    for (let i = 0; i < 14; i++) { const u = r.range(.1, .85), t = r.range(.15, .8); stroke(g1, R, path(8, (q) => [u + q * r.range(.03, .11), t + q * .12 * (r() - .5)]), .03, 1, .5, true); }
  }
  for (let f = 0; f < 2; f++) {
    const R = flk(f);
    for (const sd of [1, -1]) {
      for (let v = 0; v < 8; v++) {
        const end = (v + .6) / 8.4;
        const line = path(50, (q) => [sd * (.02 + end * Math.pow(q, 1.15)), .3 + .62 * Math.pow(q, 1.7) - .1 * Math.sin(q * PI) * (v / 8)]);
        glowLine(g0, R, line, .034, 0, .8, true);
        const e = line[42]; dot(g0, R, e[0], e[1], .09, 0, .9, 3);
      }
      glowLine(g0, R, path(60, (q) => [sd * q * .95, .14 + .12 * q + .03 * Math.sin(q * 22)]), .042, 0, .8, true);
    }
    for (let i = 0; i < 280; i++) dot(g0, R, r.range(-.96, .96), r.range(.08, .94), .016 + Math.pow(r(), 4) * .065, 1, r.range(.3, 1), r() < .1 ? 3.4 : 0);
    for (let u = -.93; u <= .93; u += .062) dot(g0, R, u, .885, .08, 2, .8, 3.2);
    glowLine(g1, R, path(120, (q) => [q * 1.96 - .98, .97]), .1, 0, 1, false);
    for (let i = 0; i < 24; i++) { const u = r.range(-.9, .8), t = r.range(.2, .85); stroke(g1, R, path(8, (q) => [u + q * r.range(.02, .09), t + q * .2 * (r() - .5)]), .03, 1, .55, true); }
  }

  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  return [tex(c0), tex(c1)];
}

// ------------------------------------------------------------------ shaders
const NSP = 64, S0 = -.02, S1 = 1.12;
const DEFORM = /* glsl */`
attribute vec4 aInfo;
uniform sampler2D uSpine;
uniform vec4 uPec;
uniform vec3 uPecRoot;
vec3 qrot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 axrot(vec3 v,vec3 a,float g){float c=cos(g),s=sin(g);return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c);}
void spineAt(float s,out vec3 P,out vec4 Q){
  float f=clamp((s-(${S0.toFixed(3)}))/${(S1 - S0).toFixed(3)},0.,1.)*${(NSP - 1).toFixed(1)};
  int i=int(min(floor(f),${(NSP - 2).toFixed(1)}));float k=f-float(i);
  P=mix(texelFetch(uSpine,ivec2(i,0),0).xyz,texelFetch(uSpine,ivec2(i+1,0),0).xyz,k);
  Q=normalize(mix(texelFetch(uSpine,ivec2(i,1),0),texelFetch(uSpine,ivec2(i+1,1),0),k));
}
void deformWhale(inout vec3 p,inout vec3 n,vec4 info){
  float s=info.x;
  if(info.y>.5&&info.y<2.5){
    float side=info.y<1.5?1.:-1.;
    vec3 root=uPecRoot*vec3(side,1.,1.);
    vec3 S=normalize(vec3(side*.78,-.42,-.46));
    vec3 F=normalize(vec3(0.,0.,1.)-S*S.z);
    float k=mix(.55,1.,info.z);
    vec3 l=p-root;
    float flap=side*uPec.x*k;
    float tw=-side*uPec.y*k*(.4+info.z),sw=side*uPec.z*k;
    l=axrot(l,S,tw);n=axrot(n,S,tw);
    l=axrot(l,F,flap);n=axrot(n,F,flap);
    l=axrot(l,vec3(0.,1.,0.),sw);n=axrot(n,vec3(0.,1.,0.),sw);
    p=root+l;
  }
  vec3 P;vec4 Q;spineAt(s,P,Q);
  vec3 o=p-vec3(0.,0.,(.4-s)*${L.toFixed(1)});
  p=P+qrot(Q,o);n=qrot(Q,n);
}
`;

const RAMP = /* glsl */`
vec3 whaleRamp(float s){
  vec3 c=mix(vec3(1.,.13,.58),vec3(.46,.13,1.),smoothstep(.06,.30,s));
  c=mix(c,vec3(.075,.31,1.),smoothstep(.28,.50,s));
  c=mix(c,vec3(.015,.78,1.),smoothstep(.48,.74,s));
  return mix(c,vec3(.02,1.,.76),smoothstep(.82,1.04,s));
}
`;
const rampJS = (s) => {
  const m = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  let c = m([1, .13, .58], [.46, .13, 1], smooth(.06, .3, s)); c = m(c, [.075, .31, 1], smooth(.28, .5, s)); c = m(c, [.015, .78, 1], smooth(.48, .74, s));
  return m(c, [.02, 1, .76], smooth(.82, 1.04, s));
};

function whaleMaterial(uniforms) {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: .44, metalness: .08, clearcoat: .4, clearcoatRoughness: .24, envMapIntensity: .62 });
  return patch(mat, {
    key: 'whale', uniforms, caustics: 1.3, whaleLit: .035,
    vertexPars: `attribute vec2 aFin;varying vec3 vRest;varying vec4 vInfo;varying vec2 vAtlas;varying vec2 vFin;varying vec3 vEyeTS;
      uniform vec3 uEyeC,uEyeT,uEyeB,uEyeN;
      ${DEFORM}
      vec3 gP;`,
    vertexNormal: 'gP=position;deformWhale(gP,objectNormal,aInfo);',
    vertex: /* glsl */`
      transformed=gP;
      vRest=position;vInfo=aInfo;vAtlas=uv;vFin=aFin;vEyeTS=vec3(0.,0.,1.);
      if(aInfo.y>4.5&&aInfo.y<5.5){
        vec3 P;vec4 Q;spineAt(aInfo.x,P,Q);
        vec3 cam=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        vec3 v=qrot(vec4(-Q.xyz,Q.w),normalize(cam-gP));
        vec3 mir=vec3(sign(aInfo.z),1.,1.);
        vEyeTS=vec3(dot(v,uEyeT*mir),dot(v,uEyeB*mir),dot(v,uEyeN*mir));
      }`,
    fragPars: /* glsl */`
      varying vec3 vRest;varying vec4 vInfo;varying vec2 vAtlas;varying vec2 vFin;varying vec3 vEyeTS;
      uniform sampler2D uMarks0,uMarks1;
      uniform float uGlow,uReveal,uWet;
      uniform vec4 uTint;
      ${RAMP}
      vec3 gE=vec3(0.);float gRough=.44;float gH=0.;
      vec2 cell3(vec3 p){
        vec3 b=floor(p-.5);float f1=9.,f2=9.;
        for(int i=0;i<8;i++){
          vec3 c=b+vec3(float(i&1),float((i>>1)&1),float((i>>2)&1));
          float d=length(c+.2+.6*hash33(c)-p);
          if(d<f1){f2=f1;f1=d;}else if(d<f2)f2=d;
        }
        return vec2(f1,f2);
      }`,
    color: /* glsl */`
      {
        float s=vInfo.x,part=floor(vInfo.y+.5);
        vec3 rp=vRest;
        vec3 m0=texture2D(uMarks0,vAtlas).rgb,m1=texture2D(uMarks1,vAtlas).rgb;
        float dist=length(vViewPosition);
        float fine=1.-smoothstep(35.,110.,dist);
        float n1=fbm3(rp*.33),n2=vnoise(rp*1.45+3.),n3=vnoise(rp*6.5);
        float up=1.;float belly=0.;
        if(part<.5){
          up=abs(fract(vAtlas.y*2.+.5)-.5)*2.;
          belly=smoothstep(.43,.2,up+(n1-.5)*.36)*smoothstep(.72,.42,s);
        }
        vec3 base=mix(vec3(.0085,.0165,.0390),vec3(.0030,.0062,.0180),smoothstep(.45,.95,up));
        base*=.55+n1*.78+(n2-.5)*.34+(n3-.5)*.22*fine;
        float pale=belly*smoothstep(.40,.66,fbm3(rp*vec3(.46,.46,.17)+9.));
        float edgeS=s;
        if(part>.5&&part<2.5){
          float face=floor(mod(vAtlas.y-.51+.002,.2)/.1);
          pale=face>.5?smoothstep(.44,.70,n1+.1*vInfo.z+(n2-.5)*.22):smoothstep(.64,.82,n1+vInfo.z*.22+(n2-.5)*.2)*.7;
          edgeS=.24+vInfo.z*.55;
        }else if(part>2.5&&part<3.5){
          float face=floor((vAtlas.y-.51+.002)/.2);
          pale=face>.5?smoothstep(.43,.6,n1+(n2-.5)*.3)*smoothstep(.97,.55,vFin.y)*smoothstep(.08,.24,abs(vFin.x)):smoothstep(.72,.86,n1)*.4;
          edgeS=.74+vInfo.z*.3;
        }
        base=mix(base,vec3(.054,.064,.108)*(.55+n2*.85+(n3-.5)*.35),pale*.9);
        base=mix(base,vec3(.115,.130,.175),clamp(m1.g*.9,0.,1.));
        base+=m1.b*vec3(.004,.010,.022);
        gRough=.40+(n2-.5)*.18+m1.g*.25+pale*.1;
        gH=m1.b*.55-m1.g*.28+(n2-.5)*.16+((vnoise(rp*5.2)-.5)*.095+(vnoise(rp*17.)-.5)*.035)*fine;
        // wrinkled skin: long soft creases
        gH+=(vnoise(vec3(rp.x*3.4,rp.y*3.4,rp.z*.55))-.5)*.13*fine;

        // -------- light written on the body
        vec3 col=whaleRamp(edgeS+(n1-.5)*.24);
        col=mix(col,uTint.rgb,uTint.a);
        float reveal=1.-smoothstep(uReveal-.16,uReveal+.01,edgeS);
        float breathe=.80+.20*sin(uTime*.85-edgeS*3.1);
        float pp=fract(edgeS*1.12-uTime*.21+n1*.13);
        float wave=exp(-pow((pp-.5)*8.5,2.));
        float front=exp(-pow((edgeS-uReveal+.09)*16.,2.))*step(uReveal,1.12);
        gE=col*m0.r*(.34+wave*1.75+front*2.4);
        float tw=.68+.32*sin(uTime*(1.1+hash13w(floor(rp*3.))*2.4)+hash13w(floor(rp*3.)+7.)*40.);
        gE+=mix(col,vec3(.72,.86,1.),.52)*m0.g*1.55*tw;
        gE+=vec3(1.,.53,.11)*m0.b*(1.5+wave*.9)*(.8+.2*tw);
        vec3 seam=mix(vec3(1.,.40,.16),vec3(.92,.12,.72),smoothstep(.05,.2,s));
        seam=mix(seam,col,smoothstep(.2,.42,s));
        if(part>.5)seam=mix(col,vec3(.50,.20,1.),.35);
        gE+=seam*m1.r*(.52+.36*sin(uTime*1.2-edgeS*17.+n1*6.)+wave*.7)*1.65;
        // cellular light: living tissue patches over brow, shoulders and flank
        float region=smoothstep(.50,.68,fbm3(rp*.19+31.))*smoothstep(.92,.55,s)*(1.-pale*.35);
        region+=expo2((s-.13)/.07)*smoothstep(.42,.62,n1)*.7;
        if(region>.01){
          vec2 c=cell3(rp*1.38+n2*.55);
          float web=1.-smoothstep(.015,.12,c.y-c.x);
          float core=smoothstep(.24,.0,c.x);
          vec3 cc=mix(whaleRamp(edgeS+.17),col,n2);
          cc=mix(cc,uTint.rgb,uTint.a);
          gE+=cc*region*(web*(.13+wave*.32)+core*.20)*(fine*.8+.2)+cc*region*.012;
          gH+=web*region*.10*fine;
        }
        vec3 mc=floor(rp*5.4);float mh=hash13w(mc);
        gE+=col*step(.9915,mh)*smoothstep(.34,.05,length(fract(rp*5.4)-.5))*(.5+.5*sin(uTime*2.+mh*900.))*1.5*fine;
        // light diffusing beneath the skin around every pathway
        vec3 soft=texture2D(uMarks0,vAtlas,3.4).rgb;
        gE+=col*soft.r*(.85+wave*1.9)+mix(col,vec3(.6,.75,1.),.4)*soft.g*.55+vec3(1.,.5,.12)*soft.b*1.6;
        gE+=seam*texture2D(uMarks1,vAtlas,2.8).r*(1.05+wave*1.3);
        gE*=breathe*reveal*uGlow*1.3*(1.+.6*smoothstep(0.,-9.,vWPos.y));
        // the dark hide keeps a faint body of its own colour, so folds and mottling read
        gE+=min(base,vec3(.016,.028,.058))*vec3(.5,.78,1.35)*(.42+.3*vnoise(rp*.55+uTime*.05))*(1.-pale*.75);
        // translucent fin edges
        if(vInfo.w>0.){
          float e=pow(vInfo.w,2.6);
          vec3 ec=mix(col,vec3(.52,.18,1.),.45);
          gE+=ec*e*(.16+.12*vnoise(rp*2.1+uTime*.4))*(.35+.65*uGlow*reveal);
          base=mix(base,ec*.06,e*.6);
        }
        if(vInfo.w<-.5||part>6.5){
          float lip=smoothstep(.3,.62,vFin.y);
          base=mix(vec3(.045,.050,.062),vec3(.17,.17,.185),lip)*(.55+n3);
          gE=col*smoothstep(.45,.25,vFin.x)*.05*uGlow*reveal;gRough=.88;gH=0.;
        }
        if(part>5.5&&part<6.5){base*=.8;gE*=.15;gRough=.5;}
        if(part>4.5&&part<5.5){
          vec2 uvI=vFin-vEyeTS.xy/max(vEyeTS.z,.35)*.15;
          float d=length(vFin),di=length(uvI),ang=atan(uvI.y,uvI.x);
          float iris=smoothstep(.745,.69,d);
          float fib=vnoise(vec3(ang*11.,di*7.,1.))*.65+vnoise(vec3(ang*31.,di*19.,4.))*.35;
          vec3 ic=mix(vec3(1.,.60,.09),vec3(.80,.16,.045),smoothstep(.28,.66,di))*(.30+fib*1.35);
          ic+=vec3(1.,.82,.32)*exp(-pow((di-.31)/.045,2.))*.9;
          ic*=1.-smoothstep(.56,.72,di)*.82;
          float pupil=smoothstep(.285,.235,length(uvI*vec2(.80,1.34)));
          ic=mix(ic,vec3(.002),pupil);
          float ring=exp(-pow((d-.755)/.028,2.));
          base=mix(vec3(.0035,.0045,.010),ic*.10,iris);
          gE=ic*iris*(.78+.12*sin(uTime*.7))*(.4+.6*uGlow)+vec3(.05,.65,.9)*ring*.38;
          float c1=smoothstep(.10,.035,length(vFin-vEyeTS.xy*.16-vec2(.17,.24)));
          float c2=smoothstep(.05,.015,length(vFin-vEyeTS.xy*.12-vec2(-.24,-.15)));
          gE+=vec3(.75,.9,1.)*(c1*1.7+c2*.8);
          gRough=.03;gH=0.;
        }
        // water sheeting off the skin
        if(uWet>.001&&vWPos.y>-.5){
          float st=vnoise(vec3(vWPos.x*1.9,vWPos.y*.30+uTime*3.4,vWPos.z*1.9));
          float st2=vnoise(vec3(vWPos.x*5.2,vWPos.y*.9+uTime*6.2,vWPos.z*5.2));
          float film=smoothstep(.56,.86,st*.7+st2*.38)*uWet;
          gRough=mix(gRough,.06,uWet*.72);
          gE+=mix(vec3(.10,.24,.55),col*.8,.4)*film*.055;
          gH+=film*.16;
        }
        diffuseColor.rgb=base;
      }`,
    rough: 'roughnessFactor=clamp(gRough,.03,1.);',
    normal: /* glsl */`
      {
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
        vec3 r1=cross(sy,normal),r2=cross(normal,sx);
        float det=dot(sx,r1);
        vec2 dh=vec2(dFdx(gH),dFdy(gH))*.42;
        normal=normalize(abs(det)*normal-sign(det)*(dh.x*r1+dh.y*r2));
      }`,
    emissive: /* glsl */`
      {
        float ndv=abs(dot(normalize(normal),normalize(vViewPosition)));
        float rim=pow(1.-ndv,3.4);
        vec3 rc=mix(vec3(.10,.17,.85),whaleRamp(vInfo.x),.45);
        gE+=rc*rim*.13*(.45+.55*uGlow*smoothstep(0.,.5,uReveal));
        totalEmissiveRadiance+=gE;
      }`,
  });
}

function depthMaterial(uniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${DEFORM}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{vec3 nn=vec3(0.,1.,0.);deformWhale(transformed,nn,aInfo);}');
  };
  m.customProgramCacheKey = () => 'whaleDepth';
  return m;
}

export function createWhaleAssets(Q) {
  const hero = buildGeometry(true);
  const marks = paintMarkings(Q.whaleTex, hero.tubercles);
  const small = buildGeometry(false);
  return { hero, small, marks };
}

export function createWhale(assets, o = {}) {
  const data = o.main ? assets.hero : assets.small;
  const spineData = new Float32Array(NSP * 2 * 4);
  const spineTex = new THREE.DataTexture(spineData, NSP, 2, THREE.RGBAFormat, THREE.FloatType);
  spineTex.magFilter = spineTex.minFilter = THREE.NearestFilter; spineTex.needsUpdate = true;
  const eye = data.eyeFrames[0];
  const uniforms = {
    uSpine: { value: spineTex }, uPec: { value: new THREE.Vector4() }, uPecRoot: { value: PEC_ROOT.clone() },
    uEyeC: { value: eye.C }, uEyeT: { value: eye.T }, uEyeB: { value: eye.B }, uEyeN: { value: eye.n },
    uMarks0: { value: assets.marks[0] }, uMarks1: { value: assets.marks[1] },
    uGlow: { value: 1 }, uReveal: { value: 1.3 }, uWet: { value: 0 }, uTint: { value: new THREE.Vector4(...(o.tint || [0, 0, 0, 0])) },
  };
  const material = whaleMaterial(uniforms);
  // the fragment shader needs two tiny helpers that live outside the main body
  const inner = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    inner(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('vec3 gE=vec3(0.);float gRough', 'float hash13w(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}\nfloat expo2(float x){return exp(-x*x);}\nvec3 gE=vec3(0.);float gRough');
  };
  const mesh = new THREE.Mesh(data.geometry, material);
  mesh.frustumCulled = false; mesh.castShadow = !!o.main; mesh.receiveShadow = !!o.main;
  mesh.customDepthMaterial = depthMaterial(uniforms);
  const group = new THREE.Group(); group.add(mesh);
  group.scale.setScalar(o.scale || 1);

  const spine = makeSpine();

  // drifting motes shed by the body
  let motes = null;
  if (o.motes) {
    const N = o.motes, r = rng(o.seed || 12), pos = new Float32Array(N * 3), info = new Float32Array(N * 4), v = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const trail = r() < .28;
      const s = trail ? r.range(.7, 1.11) : r.range(.02, 1.02), a = r() * TAU;
      basePoint(Math.min(s, .99), a, v);
      const out = 1.02 + Math.pow(r(), 2.2) * (trail ? 3.5 : 1.25), add = Math.pow(r(), 2) * 4.5;
      pos.set([v.x * out + Math.sin(a) * add, v.y * out - Math.cos(a) * add + (trail ? r.range(-4, 4) : 0), (.4 - s) * L], i * 3);
      info.set([s, 0, r(), Math.pow(r(), 3)], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
    motes = new THREE.Points(g, shaderMat({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertex: /* glsl */`
        uniform float uTime,uViewH,uGlow,uReveal;uniform vec4 uTint;
        varying vec3 vC;
        ${DEFORM}
        ${ATMOS}
        ${RAMP}
        void main(){
          vec3 p=position;float h=aInfo.z;
          p+=vec3(sin(uTime*(.23+h*.4)+h*40.),cos(uTime*(.19+h*.33)+h*71.),sin(uTime*.17+h*23.))*(.5+h*1.1);
          p.z-=fract(h*7.+uTime*.035*(1.+h))*5.-2.5;
          vec3 n=vec3(0.,1.,0.);deformWhale(p,n,vec4(aInfo.x,0.,0.,0.));
          vec4 w=modelMatrix*vec4(p,1.);vec4 mv=viewMatrix*w;gl_Position=projectionMatrix*mv;
          vec3 c=mix(whaleRamp(aInfo.x),uTint.rgb,uTint.a);
          if(h>.93)c=vec3(1.,.66,.22);
          float tw=pow(.5+.5*sin(uTime*(.8+h*2.)+h*57.),2.);
          float rv=1.-smoothstep(uReveal-.16,uReveal+.01,aInfo.x);
          float px=(.07+aInfo.w*.23)*uViewH*.85/max(-mv.z,1.);
          vC=attenuate(c*tw*uGlow*rv*(.5+aInfo.w*1.4),w.xyz)*min(1.,px*.6+.12)*smoothstep(1.5,7.,-mv.z);
          gl_PointSize=clamp(px,1.,22.);
        }`,
      fragment: 'varying vec3 vC;void main(){float r=length(gl_PointCoord*2.-1.);float a=exp(-r*r*7.)*smoothstep(1.,.7,r);gl_FragColor=vec4(vC*a,1.);}',
    }));
    motes.frustumCulled = false; group.add(motes);
  }

  const state = defaultState();
  const emit = [.12, .32, .55, .82];
  const w = {
    group, mesh, motes, uniforms, state, samples: data.samples, scale: o.scale || 1,
    pose(st) {
      Object.assign(state, st);
      computeSpine(state, spine);
      for (let i = 0; i < NSP; i++) { spineData.set(spine.P[i].toArray(), i * 4); spineData.set(spine.Q[i].toArray(), (NSP + i) * 4); }
      spineTex.needsUpdate = true;
      uniforms.uPec.value.set(state.flap, state.twist, state.sweep, 0);
      uniforms.uGlow.value = state.glow; uniforms.uReveal.value = state.reveal; uniforms.uWet.value = state.wet;
      group.position.set(state.x, state.y, state.z);
      group.quaternion.setFromEuler(_e.set(-state.pitch, state.yaw, state.roll, 'YXZ'));
      group.updateMatrixWorld(true);
    },
    spinePoint(s, out) { const f = clamp((s - S0) / (S1 - S0), 0, 1) * (NSP - 1), i = Math.min(NSP - 2, f | 0); return out.copy(spine.P[i]).lerp(spine.P[i + 1], f - i).applyMatrix4(group.matrixWorld); },
    eyeWorld(side, out) { const E = data.eyeFrames[side > 0 ? 0 : 1]; deformPoint(spine, state, E.C.clone().addScaledVector(E.n, EYE_R), EYE_S, 0, 0, out); return out.applyMatrix4(group.matrixWorld); },
    eyeNormal(side, out) { const E = data.eyeFrames[side > 0 ? 0 : 1]; return out.copy(E.n).transformDirection(group.matrixWorld); },
    lights(slotBase = 0, power = 1) {
      emit.forEach((s, i) => {
        w.spinePoint(s, _v);
        const rv = 1 - smooth(state.reveal - .16, state.reveal + .01, s);
        const c = rampJS(s), k = (.36 * state.glow * rv + .015) * power * (.86 + .14 * Math.sin(U.uTime.value * .85 - s * 3.1));
        U.uWLPos.value[slotBase + i].set(_v.x, _v.y, _v.z, .030);
        U.uWLCol.value[slotBase + i].set(c[0] * k, c[1] * k, c[2] * k);
      });
    },
  };
  w.pose(state);
  return w;
}

const _v = new THREE.Vector3(), _e = new THREE.Euler(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);

export function defaultState() {
  return { x: 40, y: -30, z: -220, yaw: 0, pitch: 0, roll: 0, phase: 0, amp: 1, arch: 0, turn: 0, flap: 0, twist: 0, sweep: 0, glow: 1, reveal: 1.3, wet: 0 };
}
export function makeSpine() { return { P: Array.from({ length: NSP }, () => new THREE.Vector3()), Q: Array.from({ length: NSP }, () => new THREE.Quaternion()) }; }

function frameAt(st, s) {
  const a = .014 + .30 * Math.pow(Math.max(0, s - .25) / .75, 1.8);
  let pitch = st.amp * a * Math.sin(st.phase - 5.2 * s);
  if (s > .95) pitch += .38 * st.amp * smooth(.95, 1.06, s) * Math.sin(st.phase - .95 * 5.2 - 1.25);
  pitch += st.arch * (s - .4) * 1.3;
  return [pitch, st.turn * (s - .4) * 1.2];
}
export function computeSpine(st, spine) {
  const ds = (S1 - S0) / (NSP - 1);
  const i0 = Math.round((.4 - S0) / ds);
  const set = (i) => { const s = S0 + i * ds; const [p, y] = frameAt(st, s); spine.Q[i].setFromAxisAngle(AY, y).multiply(_qa.setFromAxisAngle(AX, -p)); };
  const walk = (from, s, to, out) => { const [p, y] = frameAt(st, (s + to) / 2); const d = (to - s) * L; return out.set(from.x - Math.cos(p) * Math.sin(y) * d, from.y - Math.sin(p) * d, from.z - Math.cos(p) * Math.cos(y) * d); };
  const s0 = S0 + i0 * ds;
  walk(_v.set(0, 0, 0), .4, s0, spine.P[i0]); set(i0);
  for (let i = i0 + 1; i < NSP; i++) { walk(spine.P[i - 1], S0 + (i - 1) * ds, S0 + i * ds, spine.P[i]); set(i); }
  for (let i = i0 - 1; i >= 0; i--) { walk(spine.P[i + 1], S0 + (i + 1) * ds, S0 + i * ds, spine.P[i]); set(i); }
}
const _o = new THREE.Vector3(), _P = new THREE.Vector3(), _Q = new THREE.Quaternion();
const pecCache = [pecFrame(1), pecFrame(-1)];
export function deformPoint(spine, st, rest, s, part, span, out) {
  out.copy(rest);
  if (part === 1 || part === 2) {
    const side = part === 1 ? 1 : -1, f = pecCache[part - 1], k = lerp(.55, 1, span);
    out.sub(f.root);
    out.applyQuaternion(_qb.setFromAxisAngle(f.S, -side * st.twist * k * (.4 + span)));
    out.applyQuaternion(_qb.setFromAxisAngle(f.F, side * st.flap * k));
    out.applyQuaternion(_qb.setFromAxisAngle(AY, side * st.sweep * k));
    out.add(f.root); s = PEC_S;
  }
  const g = clamp((s - S0) / (S1 - S0), 0, 1) * (NSP - 1), i = Math.min(NSP - 2, g | 0), k = g - i;
  _P.copy(spine.P[i]).lerp(spine.P[i + 1], k); _Q.copy(spine.Q[i]).slerp(spine.Q[i + 1], k);
  _o.set(out.x, out.y, out.z - (.4 - s) * L).applyQuaternion(_Q);
  return out.copy(_P).add(_o);
}
export function stateMatrix(st, scale, out) {
  _qb.setFromEuler(_e.set(-st.pitch, st.yaw, st.roll, 'YXZ'));
  return out.compose(_v.set(st.x, st.y, st.z), _qb, _P.set(scale, scale, scale));
}
