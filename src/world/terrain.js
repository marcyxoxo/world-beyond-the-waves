// One heightfield drives everything: coastline, beach, cliffs, mountains, islands,
// the shallow shelf, the city plateau, the breach trench and the eastern abyss.
import * as THREE from 'three';
import { clamp, lerp, smooth, noise2, fbm2, ridge2, track } from '../core/math.js';
import { U, stdMat } from '../core/glsl.js';

export const BREACH = new THREE.Vector3(0, 0, -125);
export const TERRAIN_TEX = { minX: -640, minZ: -1060, sizeX: 1280, sizeZ: 1540, w: 768, h: 924 };
export const ISLANDS = [
  { x: 455, z: -1080, r: 100, peak: 62 }, { x: 610, z: -430, r: 52, peak: 30 },
  { x: -30, z: -1250, r: 55, peak: 26 }, { x: 300, z: 330, r: 55, peak: 20 },
  { x: 980, z: -180, r: 135, peak: 105 }, { x: 860, z: -1500, r: 170, peak: 140 },
  { x: -560, z: 760, r: 130, peak: 70 }, { x: 1250, z: 700, r: 190, peak: 120 },
  { x: 118, z: -122, r: -1, peak: 0 },
];

const COAST = [[-3800, 120], [-2000, -120], [-1400, -190], [-1200, -245], [-1000, -300], [-800, -318], [-600, -262],
  [-450, -182], [-330, -154], [-220, -152], [-100, -114], [0, -83], [120, -66], [300, -52], [600, -36], [1500, -90]];

export function coastSD(x, z) {
  const cx = track(COAST, z, [0])[0] + fbm2(z * 0.011, 3.7, 3) * 26 + noise2(z * 0.05, 9.1) * 3.5;
  let sd = cx - x;
  const farZ = -1640 + fbm2(x * 0.0021, 8.2, 4) * 360 + smooth(300, 1600, x) * -500;
  sd = Math.max(sd, farZ - z);
  for (const I of ISLANDS) {
    if (I.r <= 0) continue;
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz);
    if (d > I.r * 2.6) continue;
    const a = Math.atan2(dz, dx);
    const r = I.r * (1 + 0.42 * fbm2(Math.cos(a) * 1.9 + I.x * 0.01, Math.sin(a) * 1.9 + I.z * 0.01, 3) * 1.6);
    sd = Math.max(sd, r - d);
  }
  return sd;
}

export function height(x, z, sdIn) {
  const sd = sdIn === undefined ? coastSD(x, z) : sdIn;
  if (sd >= 0) {
    let h = Math.min(sd * 0.068, 1.9) + Math.max(0, noise2(x * 0.09, z * 0.09)) * 0.35 * smooth(3, 14, sd);
    h += smooth(17, 120, sd) * (4 + 24 * clamp(fbm2(x * 0.008, z * 0.008, 4) + 0.5, 0, 1));
    const mt = smooth(90, 620, sd);
    if (mt > 0) h += mt * (14 + 190 * Math.pow(ridge2(x * 0.0021, z * 0.0021, 5), 2.1));
    const cliff = smooth(-940, -870, z) * smooth(-430, -500, z) * (x < 0 ? 1 : 0);
    if (cliff > 0) h += cliff * (smooth(16, 27, sd) * 30 + smooth(44, 56, sd) * 20) * (0.85 + 0.3 * noise2(x * 0.05, z * 0.05));
    for (const I of ISLANDS) {
      if (I.r <= 0) continue;
      const d = Math.hypot(x - I.x, z - I.z);
      if (d < I.r * 1.5) {
        const t = clamp(1 - d / (I.r * 1.15), 0, 1);
        h += Math.pow(t, 1.35) * I.peak * (0.45 + 1.1 * Math.pow(ridge2(x * 0.018, z * 0.018, 4), 2));
      }
    }
    return h;
  }
  const d = -sd;
  let h = -Math.min(d * 0.082, 6) - smooth(52, 150, d) * 16;
  h = lerp(h, -44, smooth(90, 260, d));
  const tx = (x - BREACH.x) / 175, tz = (z - BREACH.z) / 155;
  let trench = Math.exp(-(tx * tx + tz * tz) * (tx * tx + tz * tz));
  // the canyon the leviathan rises through, running out to the eastern deep
  const sx = 0.9487, sz = -0.3162, ax = x - BREACH.x, az = z - BREACH.z;
  const along = clamp(ax * sx + az * sz, 0, 330), off = Math.hypot(ax - sx * along, az - sz * along);
  const canyon = Math.exp(-Math.pow(off / 62, 4));
  trench = Math.max(trench, canyon);
  h = lerp(h, -112, trench * smooth(18, 85, d));
  const ca = Math.hypot((x - 80) / 430, (z + 700) / 330);
  const city = smooth(1.15, 0.65, ca);
  h = lerp(h, -38 + fbm2(x * 0.012, z * 0.012, 3) * 14, city * smooth(30, 120, d));
  const east = smooth(130, 430, x) * (1 - city);
  h = lerp(h, -158 + ridge2(x * 0.006, z * 0.006, 4) * 55, east * smooth(40, 170, d));
  const south = smooth(50, 330, z) * (1 - east);
  h = lerp(h, -78, south * smooth(60, 160, d));
  const detail = smooth(4, 32, d);
  h += detail * (fbm2(x * 0.028, z * 0.028, 4) * 5.5 + Math.pow(ridge2(x * 0.0125, z * 0.0125, 4), 4) * 20 * smooth(35, 110, d) * (1 - city * 0.8) * (1 - canyon * 0.85));
  return Math.min(h, -0.04 - d * 0.02);
}

export function groundY(x, z) { return height(x, z); }

export function terrainTexture() {
  const { minX, minZ, sizeX, sizeZ, w, h } = TERRAIN_TEX;
  const data = new Uint16Array(w * h * 4);
  const toH = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = minX + (i + 0.5) / w * sizeX, z = minZ + (j + 0.5) / h * sizeZ;
    const sd = coastSD(x, z);
    const k = (j * w + i) * 4;
    data[k] = toH(height(x, z, sd)); data[k + 1] = toH(clamp(sd, -500, 500)); data[k + 2] = 0; data[k + 3] = toH(1);
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Shared by water and sand so the wash on the beach and the waves offshore stay in step.
export const SHORE = /* glsl */`
uniform sampler2D uNoise;
float shoreNoise(vec2 xz){return texture2D(uNoise,xz*.0042).r;}
float shoreCrest(vec2 xz,float sd,float t){
  float d=-sd;
  float ph=d*.19+t*.82+shoreNoise(xz)*9.;
  float c=pow(.5+.5*cos(ph),5.);
  float skew=.5+.5*sin(ph);
  return c*(.75+.5*skew)*smoothstep(52.,16.,d)*smoothstep(-2.,5.,d);
}
float swashReach(vec2 xz,float t){
  float ph=t*.82+shoreNoise(xz)*9.;
  float s=fract(ph/6.2831853);
  float run=sin(3.14159*pow(s,.62));
  return .6+run*(7.5+5.*texture2D(uNoise,xz*.019).g);
}
`;

function colorFor(x, y, z, sd, slope, c) {
  const n = fbm2(x * 0.045, z * 0.045, 3), m = noise2(x * 0.011 + 31, z * 0.011);
  if (y >= -0.05) {
    const sand = [0.052 + n * 0.012, 0.022 + n * 0.006, 0.040 + n * 0.012];
    const veg = [0.007 + m * 0.004, 0.030 + n * 0.012, 0.034 + n * 0.014];
    const rock = [0.040 + n * 0.02, 0.035 + n * 0.015, 0.066 + n * 0.028];
    const high = [0.085, 0.075, 0.140];
    let v = smooth(12, 24, sd + n * 9);
    for (let i = 0; i < 3; i++) c[i] = lerp(sand[i], veg[i], v);
    const r = smooth(0.55, 1.05, slope);
    for (let i = 0; i < 3; i++) c[i] = lerp(c[i], rock[i], r);
    const hi = smooth(70, 190, y + n * 30);
    for (let i = 0; i < 3; i++) c[i] = lerp(c[i], high[i], hi * 0.8);
    if (y > 4) { const band = 0.82 + 0.28 * Math.sin(y * 0.55 + n * 5); for (let i = 0; i < 3; i++) c[i] *= lerp(1, band, r); }
  } else {
    const sand = [0.11 + n * 0.03, 0.105 + n * 0.03, 0.125 + n * 0.03];
    const rock = [0.028 + n * 0.015, 0.036 + n * 0.016, 0.062 + n * 0.02];
    const reef = [0.085 + m * 0.06, 0.036, 0.105 - m * 0.04];
    const r = smooth(0.35, 0.9, slope) * 0.9 + smooth(-45, -110, y) * 0.6;
    for (let i = 0; i < 3; i++) c[i] = lerp(sand[i], rock[i], clamp(r, 0, 1));
    const rf = smooth(0.08, 0.3, fbm2(x * 0.021 + 7, z * 0.021, 3));
    for (let i = 0; i < 3; i++) c[i] = lerp(c[i], reef[i], rf * 0.75);
  }
}

function patchGrid(x0, x1, z0, z1, step, skip, drop) {
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array(pos.length), sda = new Float32Array((nx + 1) * (nz + 1));
  const hs = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, k = j * (nx + 1) + i;
    const sd = coastSD(x, z), y = height(x, z, sd);
    hs[k] = y; sda[k] = sd; pos[k * 3] = x; pos[k * 3 + 1] = y - (drop && drop(x, z) ? 1.4 : 0); pos[k * 3 + 2] = z;
  }
  const c = [0, 0, 0];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i;
    const hx = hs[j * (nx + 1) + Math.min(nx, i + 1)] - hs[j * (nx + 1) + Math.max(0, i - 1)];
    const hz = hs[Math.min(nz, j + 1) * (nx + 1) + i] - hs[Math.max(0, j - 1) * (nx + 1) + i];
    const slope = Math.hypot(hx, hz) / (2 * step);
    colorFor(pos[k * 3], hs[k], pos[k * 3 + 2], sda[k], slope, c);
    col.set(c, k * 3);
  }
  const idx = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
    if (skip && skip(pos[a * 3], pos[a * 3 + 2], pos[e * 3], pos[e * 3 + 2])) continue;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSD', new THREE.BufferAttribute(sda, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// split one grid into index tiles that share its vertex buffers (no seams)
function tiles(g, tx, tz) {
  g.computeBoundingBox();
  const bb = g.boundingBox, p = g.attributes.position, idx = g.index.array, bins = Array.from({ length: tx * tz }, () => []);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    const i = Math.min(tx - 1, Math.floor((p.getX(a) - bb.min.x) / (bb.max.x - bb.min.x) * tx)), j = Math.min(tz - 1, Math.floor((p.getZ(a) - bb.min.z) / (bb.max.z - bb.min.z) * tz));
    bins[j * tx + i].push(a, idx[t + 1], idx[t + 2]);
  }
  const v = new THREE.Vector3();
  return bins.filter((b) => b.length).map((b) => {
    const h = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) h.setAttribute(k, g.attributes[k]);
    h.setIndex(new THREE.BufferAttribute(new Uint32Array(b), 1));
    const box = new THREE.Box3(); for (const i of b) box.expandByPoint(v.fromBufferAttribute(p, i));
    h.boundingBox = box; h.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return h;
  });
}

export function terrainMaterial() {
  return stdMat({ vertexColors: true, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.75 }, {
    key: 'terrain',
    vertexPars: 'attribute float aSD; varying float vSD;',
    vertex: 'vSD=aSD;',
    fragPars: `varying float vSD; ${SHORE}
      float gWet=0.; float gFilm=0.; float gEdge=0.;`,
    color: /* glsl */`
      {
        float g1=texture2D(uNoise,vWPos.xz*.23).g, g2=texture2D(uNoise,vWPos.xz*.037).r;
        diffuseColor.rgb*=.72+.34*g1+.34*g2;
        if(vWPos.y<-3.){
          float warp=texture2D(uNoise,vWPos.xz*.037).r*17.+texture2D(uNoise,vWPos.xz*.0093).g*29.;
          float rip=sin(dot(vWPos.xz,vec2(.87,.49))*2.1+warp);
          float speck=texture2D(uNoise,vWPos.xz*.093).b, speck2=texture2D(uNoise,vWPos.xz*.41).g;
          diffuseColor.rgb*=(.86+.2*rip)*(.5+.75*speck+.55*speck2*speck2);
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,1.25,1.15),smoothstep(.52,.72,texture2D(uNoise,vWPos.xz*.024).r));
        }
        if(vSD>-6.&&vWPos.y<2.3){
          float reach=swashReach(vWPos.xz,uTime);
          gWet=smoothstep(13.5,9.,vSD+g2*4.);
          gFilm=smoothstep(reach+.35,reach-.8,vSD)*step(-3.,vSD);
          float e=(vSD-reach)/.55; gEdge=exp(-e*e)*step(-3.,vSD);
        }
        diffuseColor.rgb*=1.-.42*gWet;
      }`,
    normal: /* glsl */`
      {
        vec3 wn=inverseTransformDirection(normal,viewMatrix);
        float fade=1.-smoothstep(60.,240.,distance(cameraPosition,vWPos));
        vec2 uv=vWPos.xz*.19+vec2(0.,sin(vWPos.x*.7)*.03);
        float e=1./256.;
        float h0=texture2D(uNoise,uv).r;
        vec2 gr=vec2(texture2D(uNoise,uv+vec2(e,0.)).r-h0,texture2D(uNoise,uv+vec2(0.,e)).r-h0);
        vec2 uv2=vWPos.xz*.031;
        float h1=texture2D(uNoise,uv2).g;
        vec2 gr2=vec2(texture2D(uNoise,uv2+vec2(e,0.)).g-h1,texture2D(uNoise,uv2+vec2(0.,e)).g-h1);
        wn.xz-=gr*5.*fade*(1.-gFilm)+gr2*(vWPos.y>18.?11.:4.);
        normal=normalize((viewMatrix*vec4(normalize(wn),0.)).xyz);
      }`,
    rough: 'roughnessFactor=mix(roughnessFactor,.34,gWet); roughnessFactor=mix(roughnessFactor,.09,gFilm);',
    emissive: /* glsl */`
      {
        float dist=distance(cameraPosition,vWPos);
        if(vSD>-6.&&vWPos.y<2.3){
          float lace=texture2D(uNoise,vWPos.xz*.085+vec2(uTime*.012,0.)).b;
          float lace2=texture2D(uNoise,vWPos.xz*.21-vec2(0.,uTime*.02)).b;
          float web=smoothstep(.36,.78,lace)*.7+smoothstep(.42,.82,lace2)*.5;
          vec3 bio=mix(vec3(.015,.78,.70),vec3(.03,.38,1.),texture2D(uNoise,vWPos.xz*.008).g);
          totalEmissiveRadiance+=bio*(gEdge*(.55+web*1.15)+gFilm*web*.20);
        }
        if(gWet>0.){
          vec2 cell=floor(vWPos.xz*5.5);
          float h=hash12(cell);
          float tw=.5+.5*sin(uTime*(1.+h*3.)+h*40.);
          vec2 f=fract(vWPos.xz*5.5)-.5;
          totalEmissiveRadiance+=vec3(.05,.85,.9)*step(.975,h)*smoothstep(.32,.0,length(f))*tw*gWet*1.8*(1.-smoothstep(30.,90.,dist));
        }
        if(vWPos.y<-3.){
          float patchy=smoothstep(.62,.8,texture2D(uNoise,vWPos.xz*.0115).g);
          vec2 q=vWPos.xz*1.15; vec2 cell=floor(q); float h=hash12(cell);
          vec2 f=fract(q)-.5-(hash22(cell)-.5)*.6;
          vec3 hue=h>.955?vec3(.85,.12,.8):(h>.93?vec3(.35,.2,1.):vec3(.03,.8,.85));
          float tw=.6+.4*sin(uTime*(.7+h*2.)+h*30.);
          totalEmissiveRadiance+=hue*step(.9,h)*smoothstep(.2,.0,length(f))*patchy*tw*1.5*(1.-smoothstep(50.,130.,dist));
          float vein=1.-abs(texture2D(uNoise,vWPos.xz*.019+texture2D(uNoise,vWPos.xz*.006).rg*.4).r*2.-1.);
          totalEmissiveRadiance+=vec3(.02,.30,.48)*pow(vein,22.)*patchy*.45;
        }
        if(vWPos.y>2.5){
          vec2 q=vWPos.xz*.6; vec2 cell=floor(q); float h=hash12(cell);
          float grove=smoothstep(.66,.84,texture2D(uNoise,vWPos.xz*.0043+.3).r);
          vec2 f=fract(q)-.5;
          totalEmissiveRadiance+=mix(vec3(.02,.7,.6),vec3(.55,.12,.85),step(.97,h))*step(.93,h)*grove*smoothstep(.3,0.,length(f))*.9*(1.-smoothstep(300.,1100.,dist));
        }
      }`,
  });
}

export function buildTerrain(detail = 1) {
  const group = new THREE.Group();
  const mat = terrainMaterial();
  const NX0 = -500, NX1 = 500, NZ0 = -1000, NZ1 = 430;
  // the detailed coast is one surface drawn as tiles, so everything off screen is skipped
  for (const g of tiles(patchGrid(NX0, NX1, NZ0, NZ1, 2.5 / detail), 6, 8)) { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; if (g.boundingBox.max.y < -0.4) m.layers.set(2); group.add(m); }
  const inside = (x, z) => x > NX0 && x < NX1 && z > NZ0 && z < NZ1;
  const far = patchGrid(-3400, 3000, -3800, 1600, 17 / detail,
    (x0, z0, x1, z1) => inside(x0 - 3, z0 - 3) && inside(x1 + 3, z1 + 3),
    (x, z) => inside(x, z));
  for (const g of tiles(far, 6, 6)) { const m = new THREE.Mesh(g, mat); if (g.boundingBox.max.y < -0.4) m.layers.set(2); group.add(m); }
  return group;
}
