// Deterministic helpers: every part of the world is a function of seed + time,
// so the cinematic can be replayed, scrubbed and re-entered at any moment.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const fract = (x) => x - Math.floor(x);
export const TAU = Math.PI * 2;

export function rng(seed = 1) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

const PERM = new Uint8Array(512);
{
  const r = rng(90210);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function grad2(h, x, y) {
  switch (h & 7) {
    case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
    case 4: return x; case 5: return -x; case 6: return y; default: return -y;
  }
}
// Perlin noise, optionally periodic (px, py) for tileable textures.
export function noise2(x, y, px = 256, py = 256) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const X0 = ((xi % px) + px) % px, Y0 = ((yi % py) + py) % py;
  const X1 = (X0 + 1) % px, Y1 = (Y0 + 1) % py;
  const h = (a, b) => PERM[(PERM[a & 255] + b) & 511];
  const u = fade(xf), v = fade(yf);
  return lerp(
    lerp(grad2(h(X0, Y0), xf, yf), grad2(h(X1, Y0), xf - 1, yf), u),
    lerp(grad2(h(X0, Y1), xf, yf - 1), grad2(h(X1, Y1), xf - 1, yf - 1), u),
    v) * 0.9;
}
export function fbm2(x, y, oct = 4, lac = 2.03, gain = 0.5) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; x = x * lac + 17.17; y = y * lac + 5.31; a *= gain; }
  return s / n;
}
export function ridge2(x, y, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(noise2(x, y)); s += a * v * v; n += a; x = x * 2.07 + 3.1; y = y * 2.07 + 9.4; a *= 0.52; }
  return s / n;
}
function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

// Non-uniform Catmull-Rom over rows [t, a, b, c ...]. Returns array of values.
export function track(rows, t, out = []) {
  const n = rows.length, m = rows[0].length - 1;
  if (t <= rows[0][0]) { for (let k = 0; k < m; k++) out[k] = rows[0][k + 1]; return out; }
  if (t >= rows[n - 1][0]) { for (let k = 0; k < m; k++) out[k] = rows[n - 1][k + 1]; return out; }
  let i = 0; while (t > rows[i + 1][0]) i++;
  const p1 = rows[i], p2 = rows[i + 1], p0 = rows[i - 1] || p1, p3 = rows[i + 2] || p2;
  const h = p2[0] - p1[0], u = (t - p1[0]) / h, u2 = u * u, u3 = u2 * u;
  for (let k = 1; k <= m; k++) {
    let m1 = (p2[k] - p0[k]) / Math.max(1e-6, p2[0] - p0[0]);
    let m2 = (p3[k] - p1[k]) / Math.max(1e-6, p3[0] - p1[0]);
    const d = (p2[k] - p1[k]) / h;
    // limit tangents so curves never overshoot between keys
    if (d === 0) { m1 = 0; m2 = 0; }
    else {
      if (m1 / d < 0) m1 = 0; if (m2 / d < 0) m2 = 0;
      m1 = Math.sign(m1) * Math.min(Math.abs(m1), Math.abs(3 * d));
      m2 = Math.sign(m2) * Math.min(Math.abs(m2), Math.abs(3 * d));
    }
    out[k - 1] = (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * h * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * h * m2;
  }
  return out;
}

// Monotone-ish smooth profile lookup for [x, y] control points.
export function profile(pts) {
  return (x) => track(pts, x, [0])[0];
}
