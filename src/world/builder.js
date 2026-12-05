// Merges thousands of architectural parts into a handful of draw calls. Each vertex carries
// a material id, tint, light colour and metre-scaled UVs so one shader can dress them all.
import * as THREE from 'three';
import { TAU } from '../core/math.js';

export const MAT = { FACADE: 0, PEARL: 1, GLOW: 2, METAL: 3, FOLIAGE: 4, GLASS: 5, PAD: 6, HUT: 7, DEEP: 8 };

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

export class Builder {
  // tessellation scale for lighter hardware
  static lod = 1;
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.emi = []; this.dat = []; this.idx = []; this.n = 0; }

  push(verts, uvs, tris, o) {
    const base = this.n, count = verts.length;
    const normals = verts.map(() => new THREE.Vector3());
    for (let t = 0; t < tris.length; t += 3) {
      const i = tris[t], j = tris[t + 1], k = tris[t + 2];
      _a.subVectors(verts[j], verts[i]); _b.subVectors(verts[k], verts[i]); _c.crossVectors(_a, _b);
      normals[i].add(_c); normals[j].add(_c); normals[k].add(_c);
    }
    // weld normals along wrap seams
    if (o.wrap) for (let r = 0; r < o.wrap.rows; r++) {
      const i = r * o.wrap.cols, j = i + o.wrap.cols - 1;
      _v.addVectors(normals[i], normals[j]); normals[i].copy(_v); normals[j].copy(_v);
    }
    const color = o.color || [0.1, 0.12, 0.18], emis = o.emis || [0, 0, 0], mat = o.mat ?? 0, seed = o.seed ?? 0.5;
    for (let i = 0; i < count; i++) {
      const p = verts[i], nr = normals[i].normalize();
      this.pos.push(p.x, p.y, p.z); this.nor.push(nr.x, nr.y, nr.z); this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(color[0], color[1], color[2]); this.emi.push(emis[0], emis[1], emis[2]); this.dat.push(mat, seed);
    }
    for (const t of tris) this.idx.push(base + t);
    this.n += count;
  }

  grid(fn, nu, nv, o, flip = false, wrap = false) {
    const verts = [], uvs = [], tris = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const out = fn(i / nu, j / nv); verts.push(out[0]); uvs.push(out[1]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + nu + 1, c = a + 1, d = b + 1;
      if (flip) tris.push(a, c, b, c, d, b); else tris.push(a, b, c, c, b, d);
    }
    this.push(verts, uvs, tris, wrap ? { ...o, wrap: { rows: nv + 1, cols: nu + 1 } } : o);
  }

  // surface of revolution: profile is [[radius, y], ...]
  lathe(x, y, z, profile, seg, o = {}) {
    if (Builder.lod < 1 && seg > 7) seg = Math.max(7, Math.round(seg * Builder.lod));
    const { twist = 0, sx = 1, sz = 1, lobes = 0, lobeAmp = 0, rot = 0, uvPolar = false, tilt } = o;
    const maxR = Math.max(...profile.map((p) => p[0]));
    const lens = [0];
    for (let i = 1; i < profile.length; i++) lens.push(lens[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
    const verts = [], uvs = [], tris = [], cols = seg + 1;
    profile.forEach(([r, py], j) => {
      for (let i = 0; i <= seg; i++) {
        const a0 = (i / seg) * TAU, a = a0 + rot + twist * py;
        const rr = r * (1 + lobeAmp * Math.cos(lobes * a0));
        const v = new THREE.Vector3(Math.cos(a) * rr * sx, py, Math.sin(a) * rr * sz);
        if (tilt) v.applyQuaternion(tilt);
        v.x += x; v.y += y; v.z += z;
        verts.push(v);
        uvs.push(uvPolar ? [i / seg, r / maxR] : [(i / seg) * TAU * maxR, y + py]);
      }
    });
    for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < seg; i++) {
      const a = j * cols + i, b = a + cols, c = a + 1, d = b + 1;
      tris.push(a, b, c, c, b, d);
    }
    this.push(verts, uvs, tris, { ...o, wrap: { rows: profile.length, cols } });
  }

  tube(points, radius, radial, steps, o = {}) {
    if (Builder.lod < 1) { if (radial > 5) radial = Math.max(5, Math.round(radial * Builder.lod)); if (steps > 8) steps = Math.max(8, Math.round(steps * Builder.lod)); }
    const closed = !!o.closed;
    const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.5);
    const frames = curve.computeFrenetFrames(steps, closed);
    const len = curve.getLength();
    const rf = typeof radius === 'function' ? radius : () => radius;
    const verts = [], uvs = [], tris = [], cols = radial + 1;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, p = curve.getPointAt(t), r = rf(t), N = frames.normals[j], B = frames.binormals[j];
      for (let i = 0; i <= radial; i++) {
        const a = (i / radial) * TAU, c = Math.cos(a), s = Math.sin(a);
        verts.push(new THREE.Vector3(p.x + (N.x * c + B.x * s * (o.flat || 1)) * r, p.y + (N.y * c + B.y * s * (o.flat || 1)) * r, p.z + (N.z * c + B.z * s * (o.flat || 1)) * r));
        uvs.push([(i / radial) * TAU * r, t * len]);
      }
    }
    for (let j = 0; j < steps; j++) for (let i = 0; i < radial; i++) {
      const a = j * cols + i, b = a + cols, c = a + 1, d = b + 1;
      tris.push(a, c, b, c, d, b);
    }
    this.push(verts, uvs, tris, { ...o, wrap: { rows: steps + 1, cols } });
  }

  torus(x, y, z, R, r, o = {}, seg = 40, rad = 6) {
    const { sx = 1, sz = 1, tilt, arc = TAU, start = 0 } = o;
    // small rings need far fewer sides than the great ones
    if (Builder.lod < 1) { seg = Math.max(12, Math.round(seg * (R > 9 ? 0.9 : Builder.lod * (R < 2.5 ? 0.75 : 1)))); rad = Math.max(3, Math.round(rad * Builder.lod)); }
    const verts = [], uvs = [], tris = [], cols = rad + 1;
    for (let j = 0; j <= seg; j++) {
      const a = start + (j / seg) * arc;
      for (let i = 0; i <= rad; i++) {
        const b = (i / rad) * TAU;
        const v = new THREE.Vector3(Math.cos(a) * (R + Math.cos(b) * r) * sx, Math.sin(b) * r, Math.sin(a) * (R + Math.cos(b) * r) * sz);
        if (tilt) v.applyQuaternion(tilt);
        v.x += x; v.y += y; v.z += z; verts.push(v); uvs.push([(i / rad) * TAU * r, a * R]);
      }
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < rad; i++) {
      const a = j * cols + i, b = a + cols, c = a + 1, d = b + 1;
      tris.push(a, c, b, c, d, b);
    }
    this.push(verts, uvs, tris, o);
  }

  box(x, y, z, w, h, d, rotY, o) {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const P = (lx, ly, lz) => new THREE.Vector3(x + lx * c + lz * s, y + ly, z - lx * s + lz * c);
    const face = (a, b, cc, dd, W, H) => this.push([a, b, cc, dd], [[0, y], [W, y], [0, y + H], [W, y + H]], [0, 1, 2, 2, 1, 3], o);
    const hx = w / 2, hz = d / 2;
    face(P(-hx, 0, hz), P(hx, 0, hz), P(-hx, h, hz), P(hx, h, hz), w, h);
    face(P(hx, 0, -hz), P(-hx, 0, -hz), P(hx, h, -hz), P(-hx, h, -hz), w, h);
    face(P(hx, 0, hz), P(hx, 0, -hz), P(hx, h, hz), P(hx, h, -hz), d, h);
    face(P(-hx, 0, -hz), P(-hx, 0, hz), P(-hx, h, -hz), P(-hx, h, hz), d, h);
    face(P(-hx, h, hz), P(hx, h, hz), P(-hx, h, -hz), P(hx, h, -hz), w, d);
  }

  blob(x, y, z, rx, ry, rz, o, seed = 1, rough = 0.28, seg = 9, rows = 6) {
    if (Builder.lod < 1) { seg = Math.max(6, Math.round(seg * (Builder.lod + 0.12))); rows = Math.max(4, Math.round(rows * (Builder.lod + 0.12))); }
    const verts = [], uvs = [], tris = [], cols = seg + 1;
    for (let j = 0; j <= rows; j++) {
      const ph = -Math.PI / 2 + (j / rows) * Math.PI;
      for (let i = 0; i <= seg; i++) {
        const th = ((i % seg) / seg) * TAU;
        const n = 1 + rough * (Math.sin(th * 3 + seed * 7 + ph * 5) * 0.5 + Math.sin(th * 5 - ph * 7 + seed * 3) * 0.5) * Math.cos(ph);
        verts.push(new THREE.Vector3(x + Math.cos(th) * Math.cos(ph) * rx * n, y + Math.sin(ph) * ry * n, z + Math.sin(th) * Math.cos(ph) * rz * n));
        uvs.push([(i / seg) * rx * 6, (j / rows) * ry * 2]);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
      const a = j * cols + i, b = a + cols, c = a + 1, d = b + 1;
      tris.push(a, b, c, c, b, d);
    }
    this.push(verts, uvs, tris, { ...o, wrap: { rows: rows + 1, cols } });
  }

  // double sided curved panel
  sheet(fn, nu, nv, o) {
    this.grid(fn, nu, nv, o, false);
    this.grid((u, v) => { const r = fn(u, v); return [r[0].clone().add(new THREE.Vector3(0.05, 0, 0.05)), r[1]]; }, nu, nv, o, true);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aEmis', new THREE.Float32BufferAttribute(this.emi, 3));
    g.setAttribute('aDat', new THREE.Float32BufferAttribute(this.dat, 2));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    this.pos = this.nor = this.uv = this.col = this.emi = this.dat = this.idx = null;
    return g;
  }
}
