// All textures are synthesised at load time: noise atlas, lacy foam,
// FFT ocean ripple normals, and photon-traced caustics from the same sea surface.
import * as THREE from 'three';
import { rng, noise2, clamp } from './math.js';

function dataTex(data, size, { srgb = false } = {}) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function worleyGrid(cells, seed) {
  const r = rng(seed);
  const pts = new Float32Array(cells * cells * 2);
  for (let i = 0; i < cells * cells; i++) { pts[i * 2] = r(); pts[i * 2 + 1] = r(); }
  return (u, v) => {
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
    let f1 = 9, f2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ((xi + i) % cells + cells) % cells, cy = ((yi + j) % cells + cells) % cells, k = (cy * cells + cx) * 2;
      const dx = xi + i + pts[k] - x, dy = yi + j + pts[k + 1] - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return [f1, f2];
  };
}

export function noiseTexture(S = 256) {
  const d = new Uint8Array(S * S * 4);
  const w = worleyGrid(16, 7);
  const r = rng(11);
  const per = (u, v, base, oct, off) => {
    let a = 0.5, s = 0, n = 0, f = base;
    for (let o = 0; o < oct; o++) { s += a * noise2(u * f + off, v * f + off * 1.7, f, f); n += a; f *= 2; a *= 0.55; }
    return s / n;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, k = (y * S + x) * 4;
    d[k] = clamp(per(u, v, 4, 5, 3) * 1.25 + 0.5, 0, 1) * 255;
    d[k + 1] = clamp(per(u, v, 6, 5, 41) * 1.25 + 0.5, 0, 1) * 255;
    d[k + 2] = clamp(w(u, v)[0], 0, 1) * 255;
    d[k + 3] = r() * 255;
  }
  return dataTex(d, S);
}

export function foamTexture(S = 512) {
  const d = new Uint8Array(S * S * 4);
  const a = worleyGrid(13, 3), b = worleyGrid(31, 5), c = worleyGrid(67, 9);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let u = x / S, v = y / S; const k = (y * S + x) * 4;
    const wu = u + noise2(u * 8, v * 8, 8, 8) * 0.035, wv = v + noise2(u * 8 + 5, v * 8 + 9, 8, 8) * 0.035;
    const A = a(wu, wv), B = b(wu, wv), C = c(wu, wv);
    const lace = (p, s) => Math.pow(1 - clamp((p[1] - p[0]) * s, 0, 1), 2.2);
    d[k] = clamp(lace(A, 1.7) * 0.75 + lace(B, 1.9) * 0.45, 0, 1) * 255;          // lacy web
    d[k + 1] = clamp(lace(B, 1.5) * 0.65 + lace(C, 1.8) * 0.55, 0, 1) * 255;      // fine bubbles
    d[k + 2] = clamp(0.5 + noise2(u * 5, v * 5, 5, 5) * 0.6 + noise2(u * 17, v * 17, 17, 17) * 0.35, 0, 1) * 255; // breakup
    d[k + 3] = clamp((1 - C[0] * 1.5), 0, 1) * 255;                                // droplets
  }
  return dataTex(d, S);
}

function fft(re, im, n, offset, stride, inverse) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) {
      const a = offset + i * stride, b = offset + j * stride;
      let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI / len) * (inverse ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = offset + (i + k) * stride, b = offset + (i + k + len / 2) * stride;
        const vr = re[b] * cr - im[b] * ci, vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
function ifft2(re, im, n) {
  for (let y = 0; y < n; y++) fft(re, im, n, y * n, 1, true);
  for (let x = 0; x < n; x++) fft(re, im, n, x, n, true);
}

// Phillips-spectrum sea patch -> tileable slopes + height.
function seaPatch(N, seed, windX, windY, cut) {
  const r = rng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r() + 1e-9)) * Math.cos(2 * Math.PI * r());
  const H = [new Float64Array(N * N), new Float64Array(N * N)];
  const Sx = [new Float64Array(N * N), new Float64Array(N * N)];
  const Sz = [new Float64Array(N * N), new Float64Array(N * N)];
  const wl = Math.hypot(windX, windY); windX /= wl; windY /= wl;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const kx = (i < N / 2 ? i : i - N), kz = (j < N / 2 ? j : j - N);
    const k = Math.hypot(kx, kz); const idx = j * N + i;
    if (k < 1.5) continue;
    const dot = (kx * windX + kz * windY) / k;
    const L = 14;
    let P = Math.exp(-1 / Math.pow(k / N * L * 2.2, 2)) / Math.pow(k, 4) * (0.25 + 0.75 * dot * dot);
    P *= Math.exp(-Math.pow(k / (N * cut), 2));
    const amp = Math.sqrt(P);
    const hr = gauss() * amp, hi = gauss() * amp;
    H[0][idx] = hr; H[1][idx] = hi;
    const w = 2 * Math.PI;
    Sx[0][idx] = -hi * kx * w; Sx[1][idx] = hr * kx * w;
    Sz[0][idx] = -hi * kz * w; Sz[1][idx] = hr * kz * w;
  }
  ifft2(H[0], H[1], N); ifft2(Sx[0], Sx[1], N); ifft2(Sz[0], Sz[1], N);
  const norm = (a) => { let m = 0; for (let i = 0; i < a.length; i++) m += a[i] * a[i]; const s = 1 / Math.sqrt(m / a.length + 1e-12); const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] * s; return o; };
  return { h: norm(H[0]), sx: norm(Sx[0]), sz: norm(Sz[0]) };
}

export function oceanNormalTexture(N = 256) {
  const p = seaPatch(N, 1234, 1.0, 0.35, 0.28);
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    d[i * 4] = clamp(p.sx[i] * 0.21 + 0.5, 0, 1) * 255;
    d[i * 4 + 1] = clamp(p.sz[i] * 0.21 + 0.5, 0, 1) * 255;
    d[i * 4 + 2] = clamp(p.h[i] * 0.2 + 0.5, 0, 1) * 255;
    d[i * 4 + 3] = 255;
  }
  return dataTex(d, N);
}

// Caustics: refract a grid of light rays through a rippled surface and bin where they land.
export function causticTexture(N = 256) {
  const p = seaPatch(N, 77, 0.6, 1.0, 0.075);
  const acc = new Float32Array(N * N);
  const SS = 3, D = 3.4;
  const bil = (a, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const g = (i, j) => a[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
    return (g(xi, yi) * (1 - fx) + g(xi + 1, yi) * fx) * (1 - fy) + (g(xi, yi + 1) * (1 - fx) + g(xi + 1, yi + 1) * fx) * fy;
  };
  for (let j = 0; j < N * SS; j++) for (let i = 0; i < N * SS; i++) {
    const x = i / SS, y = j / SS;
    const tx = x - bil(p.sx, x, y) * D, ty = y - bil(p.sz, x, y) * D;
    const xi = Math.floor(tx), yi = Math.floor(ty), fx = tx - xi, fy = ty - yi;
    const add = (a, b, w) => { acc[(((b % N) + N) % N) * N + (((a % N) + N) % N)] += w; };
    add(xi, yi, (1 - fx) * (1 - fy)); add(xi + 1, yi, fx * (1 - fy)); add(xi, yi + 1, (1 - fx) * fy); add(xi + 1, yi + 1, fx * fy);
  }
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const v = acc[i] / (SS * SS);
    const c = clamp(Math.pow(v, 1.6) * 0.2, 0, 1) * 255;
    d[i * 4] = c; d[i * 4 + 1] = c; d[i * 4 + 2] = c; d[i * 4 + 3] = 255;
  }
  return dataTex(d, N);
}

export function softDotTexture(S = 64) {
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5) / S * 2 - 1, dy = (y + 0.5) / S * 2 - 1, r = Math.sqrt(dx * dx + dy * dy);
    const a = clamp(Math.exp(-r * r * 5.5) - Math.exp(-5.5), 0, 1) * 255;
    d[(y * S + x) * 4] = d[(y * S + x) * 4 + 1] = d[(y * S + x) * 4 + 2] = 255; d[(y * S + x) * 4 + 3] = a;
  }
  const t = dataTex(d, S); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
