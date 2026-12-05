// The city: five districts with their own architecture and lighting identity, landmark
// silhouettes, bridges, floating habitats, coastal villages, an underwater quarter,
// traffic lanes, boats and promenade life.
import * as THREE from 'three';
import { rng, TAU, clamp, lerp, smooth } from '../core/math.js';
import { U, stdMat, shaderMat, NOISE, ATMOS } from '../core/glsl.js';
import { Builder, MAT } from './builder.js';
import { height, coastSD } from './terrain.js';
import { waveHeight } from './ocean.js';
import { inPatrol } from '../show/choreo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const C = {
  cyan: [0.04, 0.82, 1.0], turq: [0.03, 1.0, 0.72], cobalt: [0.08, 0.26, 1.0], violet: [0.46, 0.14, 1.0],
  magenta: [1.0, 0.09, 0.62], pink: [1.0, 0.28, 0.55], amber: [1.0, 0.50, 0.13], gold: [1.0, 0.72, 0.30], white: [0.7, 0.85, 1.0],
};
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const GLASS_DARK = [0.030, 0.045, 0.078], GLASS_BLUE = [0.022, 0.055, 0.100], GLASS_PLUM = [0.060, 0.030, 0.080];
const PEARL = [0.30, 0.36, 0.48], PEARL_WARM = [0.40, 0.31, 0.38], STEEL = [0.075, 0.09, 0.13], LEAF = [0.012, 0.062, 0.050];

function cityMaterial() {
  return stdMat({ vertexColors: true, roughness: 0.3, metalness: 0.6, envMapIntensity: 1.15 }, {
    key: 'city', caustics: 0.9, whaleLit: 0.8,
    vertexPars: 'attribute vec2 aUv;attribute vec3 aEmis;attribute vec2 aDat;varying vec2 vMUv;varying vec3 vEmis;varying vec2 vDat;',
    vertex: 'vMUv=aUv;vEmis=aEmis;vDat=aDat;',
    fragPars: 'varying vec2 vMUv;varying vec3 vEmis;varying vec2 vDat;vec3 gE=vec3(0.);float gR=.4;float gM=.5;',
    color: /* glsl */`
    {
      float m=floor(vDat.x+.5),seed=vDat.y;
      gE=vec3(0.);gR=.32;gM=.6;
      if(m<.5||m>7.5){
        bool deep=m>7.5;
        vec2 size=deep?vec2(3.4,3.4):vec2(2.3,3.7);
        vec2 cell=vMUv/size,id=floor(cell),f=fract(cell);
        vec2 fw=fwidth(cell);
        float det=1.-smoothstep(.38,.95,max(fw.x,fw.y));
        float win=deep?smoothstep(.36,.28,length(f-.5)):step(.13,f.x)*step(f.x,.87)*step(.24,f.y)*step(f.y,.84);
        float h=hash12(id+seed*47.),h2=hash12(id*1.73+seed*13.);
        float tower=hash11(seed*91.7);
        float floorLit=step(.87,hash12(vec2(id.y,seed*191.)));
        float cluster=smoothstep(.35,.75,vnoise(vec3(id*.17,seed*40.)));
        float lit=max(step(.93-cluster*.38-tower*.08,h),floorLit*step(.18,h));
        vec3 wc=mix(vEmis,vec3(1.,.56,.22),step(.80,h2));
        wc=mix(wc,vec3(.55,.75,1.),step(.62,h2)*step(h2,.70));
        float inner=.55+.45*step(.5,fract(f.x*3.+h2*3.))+.3*(1.-f.y);
        vec3 detail=wc*win*lit*inner*(.22+.85*h2*h2);
        vec3 avg=mix(vEmis,vec3(1.,.6,.3),.2)*(.07+.15*cluster+floorLit*.17);
        gE=mix(avg,detail,det);
        // vertical light strips and sky-lobby bands
        float per=11.+seed*13.;
        float sx=abs(fract(vMUv.x/per+seed)-.5)*per;
        float strip=smoothstep(.24+fwidth(vMUv.x),.08,sx)*step(.42,hash11(floor(vMUv.x/per+seed)+seed*7.));
        float run=.65+.35*sin(vMUv.y*.11-uTime*(.7+seed)+seed*20.);
        gE+=vEmis*strip*run*1.25;
        float bp=29.+seed*31.;
        float by=abs(fract(vMUv.y/bp+seed*.7)-.5)*bp;
        gE+=mix(vEmis,vec3(1.,.75,.5),.25)*smoothstep(.55+fwidth(vMUv.y),.2,by)*.85;
        diffuseColor.rgb*=mix(1.25,.62,win*det);
        gR=mix(.40,.10,win);gM=.72;
        if(deep){gR=.55;gE*=1.35;}
      }else if(m<1.5){
        vec2 p=vMUv/vec2(4.4,6.2),f=abs(fract(p)-.5);
        float line=max(smoothstep(.485,.5,f.x),smoothstep(.485,.5,f.y))*(1.-smoothstep(.1,.4,fwidth(p.x)));
        diffuseColor.rgb*=1.-.35*line+(hash12(floor(p)+seed)-.5)*.18;
        diffuseColor.rgb*=.8+.35*vnoise(vWPos*.23);
        gR=.33;gM=.45;
        gE=vEmis*line*.12;
      }else if(m<2.5){
        float pulse=.72+.28*sin(vMUv.y*.09-uTime*1.5+seed*30.);
        float run=pow(.5+.5*sin(vMUv.y*.031+vMUv.x*.02-uTime*.9+seed*11.),14.);
        gE=vEmis*(1.35*pulse+run*1.4);
        diffuseColor.rgb*=.25;gR=.5;gM=.1;
      }else if(m<3.5){
        diffuseColor.rgb*=.75+.5*vnoise(vWPos*.5);gR=.38;gM=.82;
        gE=vEmis*.05;
      }else if(m<4.5){
        float n=vnoise(vWPos*1.4),n2=vnoise(vWPos*3.7);
        diffuseColor.rgb*=.45+n*.8+n2*.5;gR=.86;gM=0.;
        vec3 c=floor(vWPos*1.7);float h=hash12(c.xz+c.y*7.3);
        float tw=.6+.4*sin(uTime*1.4+h*50.);
        gE=vEmis*step(.955,h)*tw*1.25*smoothstep(.75,.25,length(fract(vWPos*1.7)-.5));
      }else if(m<5.5){
        vec3 vd=normalize(cameraPosition-vWPos);
        float fl=smoothstep(.34,.5,abs(fract(vWPos.y/3.9)-.5));
        float rib=smoothstep(.44,.5,abs(fract(vMUv.x/5.5)-.5));
        float rooms=smoothstep(.40,.78,vnoise(vWPos*vec3(.19,.26,.19)+seed*20.));
        float rooms2=smoothstep(.55,.8,vnoise(vWPos*vec3(.55,.9,.55)+seed*7.));
        vec3 warm=mix(vEmis,vec3(1.,.62,.28),smoothstep(.55,.8,vnoise(vWPos*.083+seed*5.)));
        gE=warm*(.055+rooms*(.36+rooms2*.55)*(1.-fl*.75))+vEmis*(rib*.45+fl*.09);
        diffuseColor.rgb*=.7;gR=.06;gM=.88;
      }else if(m<6.5){
        float a=vMUv.x*6.2831853,r=vMUv.y;
        float wig=vnoise(vec3(cos(a)*4.+seed*9.,sin(a)*4.,r*7.))-.5;
        float v1=abs(sin(a*11.+wig*3.2+r*1.5));
        float v2=abs(sin(a*33.+wig*7.+r*14.));
        float ring=abs(sin(r*26.+wig*4.));
        float veins=smoothstep(.12,.0,v1)*smoothstep(.04,.25,r)+smoothstep(.16,.0,v2)*smoothstep(.45,.9,r)*.45+smoothstep(.09,.0,ring)*.28;
        float edge=smoothstep(.935,.99,r);
        float flow=.6+.4*sin(uTime*1.1-r*9.+seed*20.);
        diffuseColor.rgb*=.55+.8*vnoise(vWPos*.33)+veins*.4;
        gE=vEmis*(veins*flow*.62+edge*1.0);gR=.55;gM=.08;
      }else{
        vec2 cell=vMUv/vec2(1.5,2.1),id=floor(cell),f=fract(cell);
        float det=1.-smoothstep(.4,1.,max(fwidth(cell).x,fwidth(cell).y));
        float win=step(.2,f.x)*step(f.x,.8)*step(.2,f.y)*step(f.y,.75)*step(.38,hash12(id+seed*31.));
        float flick=.9+.1*sin(uTime*2.+hash12(id)*30.);
        gE=mix(vEmis*.17,vEmis*win*1.55*flick,det);
        diffuseColor.rgb*=.8+.4*vnoise(vWPos*.8);gR=.7;gM=.15;
      }
    }`,
    rough: 'roughnessFactor=gR;metalnessFactor=gM;',
    emissive: 'totalEmissiveRadiance+=gE*(1.+1.15*smoothstep(0.,-12.,vWPos.y));',
  });
}

// ------------------------------------------------------------ architecture kit
function pylon(b, x, z, r, o) {
  const g = height(x, z);
  if (g > -1) return;
  b.lathe(x, g - 3, z, [[r * 1.9, 0], [r * 1.15, 4], [r * 0.82, -g * 0.55 + 3], [r, -g + 2.2], [r * 1.18, -g + 3.4], [r * 0.9, -g + 3.9]], 14,
    { mat: MAT.DEEP, color: [0.028, 0.04, 0.062], emis: o.emis, seed: o.seed, lobes: 5, lobeAmp: 0.07 });
  for (let y = g + 8; y < -4; y += 11) b.torus(x, y, z, r * 1.25, 0.28, { mat: MAT.GLOW, color: [0, 0, 0], emis: mul(o.emis, 0.8), seed: o.seed }, 28, 5);
}

function ringTrim(b, x, y, z, R, emis, seed, r = 0.35, extra = {}) { b.torus(x, y, z, R, r, { mat: MAT.GLOW, emis, seed, ...extra }, Math.max(20, Math.min(64, R * 3 | 0)), 5); }

function garden(b, r, x, y, z, R, count, accent) {
  for (let i = 0; i < count; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * R, s = r.range(0.8, 2.6);
    b.blob(x + Math.cos(a) * d, y + s * 0.45, z + Math.sin(a) * d, s, s * r.range(0.55, 1.1), s, { mat: MAT.FOLIAGE, color: [LEAF[0] * r.range(0.7, 1.8), LEAF[1] * r.range(0.7, 1.4), LEAF[2] * r.range(0.8, 1.7)], emis: r.pick(accent), seed: r() }, r() * 9, 0.42, 7, 4);
  }
}

function disc(b, x, y, z, R, o) {
  b.lathe(x, y, z, [[0.2, -R * 0.2], [R * 0.45, -R * 0.15], [R * 0.9, -R * 0.045], [R, 0], [R, 0], [R * 0.99, 0.9], [R * 0.99, 0.9], [R * 0.93, 1.15], [R * 0.93, 1.15], [0.1, 1.2]], o.seg || 30,
    { mat: MAT.PEARL, color: o.color || PEARL, emis: mul(o.emis, 0.6), seed: o.seed, sx: o.sx || 1, sz: o.sz || 1, rot: o.rot || 0 });
  b.torus(x, y + 0.34, z, R * 1.004, 0.24, { mat: MAT.GLOW, emis: mul(o.emis, 1.0), seed: o.seed, sx: o.sx || 1, sz: o.sz || 1 }, 48, 5);
  b.lathe(x, y - R * 0.13, z, [[R * 0.52, -0.9], [R * 0.52, 0.7]], 24, { mat: MAT.GLASS, color: GLASS_BLUE, emis: mul(o.emis, 0.75), seed: o.seed });
}

function needleSpire(b, r, x, z, H, R, pal) {
  const seed = r(), e = r.pick(pal), e2 = r.pick(pal), lobes = 3 + (r() * 4 | 0), tw = r.range(-0.005, 0.005);
  pylon(b, x, z, R * 0.9, { emis: e, seed });
  b.lathe(x, 0, z, [[R * 1.55, 0], [R * 1.5, 3], [R * 1.08, 6], [R, H * 0.12], [R * 0.86, H * 0.36], [R * 0.9, H * 0.38], [R * 0.64, H * 0.58], [R * 0.67, H * 0.6], [R * 0.4, H * 0.79], [R * 0.42, H * 0.8], [R * 0.17, H * 0.93], [0.25, H]], 26,
    { mat: MAT.FACADE, color: r() < 0.5 ? GLASS_DARK : GLASS_BLUE, emis: e, seed, lobes, lobeAmp: 0.17, twist: tw });
  const fins = 2 + (r() * 3 | 0), a0 = r() * TAU;
  for (let f = 0; f < fins; f++) {
    const a = a0 + f / fins * TAU, base = r.range(0.02, 0.2) * H, top = r.range(0.62, 1.04) * H, out = R * r.range(1.45, 2.1);
    const edge = (v) => R * 0.45 + (out - R * 0.45) * Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.82 + 0.16)), 1.5) * (1 - v * 0.62);
    const P = (rad, v) => V(x + Math.cos(a + v * tw * H) * rad, base + v * (top - base), z + Math.sin(a + v * tw * H) * rad);
    b.sheet((u, v) => [P(lerp(R * 0.3, edge(v), u), v), [u * out, base + v * (top - base)]], 3, 22, { mat: f % 2 ? MAT.PEARL : MAT.FACADE, color: f % 2 ? PEARL : GLASS_DARK, emis: e2, seed: seed + f * 0.13 });
    b.tube(Array.from({ length: 12 }, (_, i) => P(edge(i / 11) + 0.15, i / 11)), 0.3, 4, 30, { mat: MAT.GLOW, emis: mul(e2, 0.95), seed });
  }
  b.lathe(x, H - 0.5, z, [[0.6, 0], [0.22, H * 0.09], [0.04, H * 0.17]], 6, { mat: MAT.METAL, color: STEEL, emis: e, seed });
  for (const t of [0.37, 0.59, 0.795]) { const rr = R * (t < 0.4 ? 1.2 : t < 0.7 ? 0.98 : 0.74); ringTrim(b, x, H * t, z, rr, mul(e, 1.1), seed); }
  if (r() < 0.55) disc(b, x, H * r.range(0.4, 0.72), z, R * r.range(1.5, 2.1), { emis: e2, seed });
}

function discStack(b, r, x, z, H, R, pal) {
  const seed = r(), e = r.pick(pal), e2 = r.pick(pal);
  pylon(b, x, z, R * 1.2, { emis: e, seed });
  b.lathe(x, 0, z, [[R * 1.7, 0], [R * 1.55, 2.5], [R * 0.85, 8], [R * 0.72, H * 0.5], [R * 0.62, H * 0.9], [R * 0.8, H * 0.93], [R * 0.3, H], [0.2, H + 2]], 18,
    { mat: MAT.FACADE, color: GLASS_BLUE, emis: e, seed, lobes: 6, lobeAmp: 0.08 });
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * TAU + seed * 6;
    b.tube([V(x + Math.cos(a) * R * 1.35, 0, z + Math.sin(a) * R * 1.35), V(x + Math.cos(a) * R * 0.95, H * 0.5, z + Math.sin(a) * R * 0.95), V(x + Math.cos(a) * R * 0.75, H * 0.92, z + Math.sin(a) * R * 0.75)], 0.55, 5, 24, { mat: MAT.PEARL, color: PEARL, emis: e, seed });
  }
  const n = 3 + (r() * 4 | 0);
  for (let i = 0; i < n; i++) {
    const t = 0.16 + (i + r() * 0.6) / (n + 0.4) * 0.76, rr = R * r.range(1.7, 3.1) * (1 - t * 0.35);
    const ox = r.range(-0.4, 0.4) * R, oz = r.range(-0.4, 0.4) * R, y = H * t;
    disc(b, x + ox, y, z + oz, rr, { emis: i % 2 ? e : e2, seed: seed + i * 0.07, sz: r.range(0.72, 1), rot: r() * 3 });
    garden(b, r, x + ox, y + 1.1, z + oz, rr * 0.8, 4 + (rr / 2 | 0), [C.turq, C.cyan, C.amber]);
    if (r() < 0.4) b.lathe(x + ox + rr * 0.35, y + 1.2, z + oz, [[rr * 0.28, 0], [rr * 0.26, rr * 0.14], [rr * 0.17, rr * 0.25], [0.05, rr * 0.3]], 14, { mat: MAT.GLASS, color: GLASS_BLUE, emis: e2, seed });
  }
  b.lathe(x, H + 1.5, z, [[0.45, 0], [0.12, H * 0.1], [0.02, H * 0.15]], 5, { mat: MAT.METAL, color: STEEL, emis: e, seed });
}

function twistTower(b, r, x, z, H, R, pal) {
  const seed = r(), e = r.pick(pal), tw = r.range(0.008, 0.015) * (r() < 0.5 ? -1 : 1), lobes = 3 + (r() * 2 | 0);
  pylon(b, x, z, R * 1.1, { emis: e, seed });
  const prof = Array.from({ length: 26 }, (_, i) => { const t = i / 25; return [R * (1.18 - 0.5 * t + 0.16 * Math.sin(t * Math.PI * 2.4 + seed * 5)) * (i === 25 ? 0.2 : 1), t * H]; });
  b.lathe(x, 0, z, prof, 30, { mat: MAT.FACADE, color: r() < 0.5 ? GLASS_PLUM : GLASS_DARK, emis: e, seed, lobes, lobeAmp: 0.24, twist: tw });
  for (let k = 0; k < lobes; k++) {
    b.tube(prof.filter((_, i) => i % 2 === 0).map(([rr, y]) => { const a = k / lobes * TAU + tw * y; return V(x + Math.cos(a) * rr * 1.255, y, z + Math.sin(a) * rr * 1.255); }), 0.36, 4, 48, { mat: MAT.GLOW, emis: mul(e, 0.9), seed: seed + k * 0.2 });
  }
  b.lathe(x, H, z, [[R * 0.5, 0], [R * 0.62, 3], [R * 0.36, 8], [0.1, 15]], 16, { mat: MAT.GLASS, color: GLASS_BLUE, emis: e, seed });
  ringTrim(b, x, H + 0.4, z, R * 0.66, mul(e, 1.3), seed, 0.5);
}

function sailTower(b, r, x, z, H, W, yaw, pal) {
  const seed = r(), e = r.pick(pal), c = Math.cos(yaw), s = Math.sin(yaw);
  const L = (lx, y, lz) => V(x + lx * c + lz * s, y, z - lx * s + lz * c);
  pylon(b, x, z, W * 0.32, { emis: e, seed });
  const surf = (side) => (u, v) => {
    const wv = W * Math.pow(1 - v, 0.62) * (1 + 0.28 * Math.sin(v * Math.PI));
    const lx = (u - 0.32) * wv * 1.35 + v * v * W * 0.55;
    const lz = side * (Math.sin(u * Math.PI) * wv * 0.26 + 0.35);
    return [L(lx, 2 + v * H, lz), [u * W * 1.35, 2 + v * H]];
  };
  b.grid(surf(1), 16, 36, { mat: MAT.FACADE, color: GLASS_BLUE, emis: e, seed }, true);
  b.grid(surf(-1), 16, 36, { mat: MAT.FACADE, color: GLASS_DARK, emis: e, seed: seed + 0.3 }, false);
  for (const u of [0, 1]) b.tube(Array.from({ length: 16 }, (_, i) => surf(0)(u, i / 15)[0]), 0.75, 6, 40, { mat: MAT.PEARL, color: PEARL, emis: e, seed });
  b.tube(Array.from({ length: 16 }, (_, i) => surf(0)(-0.025, i / 15)[0]), 0.33, 4, 40, { mat: MAT.GLOW, emis: mul(e, 1.15), seed });
  for (let k = 1; k < 7; k++) { const v = k / 7.4; b.tube([0, 0.25, 0.5, 0.75, 1].map((u) => surf(1.1)(u, v)[0]), 0.2, 4, 16, { mat: MAT.GLOW, emis: mul(e, 0.5), seed: seed + k }); }
  disc(b, x, 3.5, z, W * 0.85, { emis: e, seed, sz: 0.6, rot: -yaw });
  garden(b, r, x, 4.6, z, W * 0.6, 10, [C.turq, C.amber]);
}

function coralTower(b, r, x, z, H, R, pal) {
  const seed = r(), e = r.pick(pal), e2 = r.pick(pal);
  pylon(b, x, z, R * 1.2, { emis: e, seed });
  const trunk = (px, pz, y0, dirx, dirz, len, rad, depth) => {
    const mid = V(px + dirx * len * 0.35 + r.range(-3, 3), y0 + len * 0.5, pz + dirz * len * 0.35 + r.range(-3, 3));
    const end = V(px + dirx * len * 0.6, y0 + len, pz + dirz * len * 0.6);
    b.tube([V(px, y0 - 1, pz), mid, end], (t) => rad * (1 - t * 0.42) * (1 + 0.16 * Math.sin(t * 19 + seed * 9)), 12, 26, { mat: MAT.FACADE, color: GLASS_PLUM, emis: e, seed: seed + depth * 0.11 });
    if (depth > 0) {
      const n = 2 + (r() * 2 | 0);
      for (let i = 0; i < n; i++) { const a = r() * TAU; trunk(end.x, end.z, end.y, Math.cos(a) * 0.75, Math.sin(a) * 0.75, len * r.range(0.44, 0.7), rad * 0.52, depth - 1); }
      ringTrim(b, end.x, end.y, end.z, rad * 0.75, mul(e2, 1.1), seed);
    } else {
      const s = rad * r.range(1.7, 2.7);
      b.blob(end.x, end.y + s * 0.55, end.z, s, s * 0.85, s, { mat: MAT.GLASS, color: GLASS_PLUM, emis: e2, seed: r() }, r() * 9, 0.08, 16, 10);
      ringTrim(b, end.x, end.y + s * 0.42, end.z, s * 1.02, mul(e, 1.0), seed, 0.28);
    }
  };
  trunk(x, z, 0, 0, 0, H * 0.55, R, 2);
  for (let i = 0; i < 4; i++) { const a = r() * TAU; b.tube([V(x + Math.cos(a) * R * 3, -1, z + Math.sin(a) * R * 3), V(x + Math.cos(a) * R * 1.8, H * 0.07, z + Math.sin(a) * R * 1.8), V(x, H * 0.2, z)], (t) => R * 0.34 * (1 - t * 0.4), 7, 16, { mat: MAT.PEARL, color: PEARL_WARM, emis: e, seed }); }
  disc(b, x, 4, z, R * 3, { emis: e2, seed, color: PEARL_WARM });
  garden(b, r, x, 5, z, R * 2.6, 9, [C.magenta, C.violet, C.amber]);
}

function pearlDome(b, r, x, z, rx, ry, e) {
  const seed = r();
  pylon(b, x, z, rx * 0.4, { emis: e, seed });
  const prof = Array.from({ length: 24 }, (_, i) => { const a = -0.95 + i / 23 * (Math.PI / 2 + 0.95); return [Math.max(0.2, Math.cos(a) * rx), (Math.sin(a) + 0.8) * ry]; });
  b.lathe(x, 0, z, prof, 48, { mat: MAT.GLASS, color: GLASS_BLUE, emis: mul(e, 0.9), seed });
  for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; b.tube(prof.filter((_, i) => i % 2 === 0).concat([[0.2, 1.8 * ry]]).map(([rr, y]) => V(x + Math.cos(a) * rr * 1.015, y, z + Math.sin(a) * rr * 1.015)), 0.55, 5, 30, { mat: MAT.PEARL, color: PEARL, emis: e, seed }); }
  for (const t of [0.3, 0.8, 1.35]) { const a = Math.asin(clamp(t - 0.8, -1, 1)); ringTrim(b, x, t * ry, z, Math.cos(a) * rx * 1.03, mul(e, 1.05), seed, 0.5); }
  disc(b, x, 4.5, z, rx * 1.35, { emis: e, seed });
  garden(b, r, x, 5.6, z, rx * 1.25, 16, [C.turq, C.cyan]);
  b.lathe(x, ry * 1.8, z, [[2.2, 0], [0.5, 8], [0.05, 24]], 8, { mat: MAT.METAL, color: STEEL, emis: e, seed });
}

function shellHall(b, r, x, z, R, yaw, e) {
  const seed = r();
  pylon(b, x, z, R * 0.35, { emis: e, seed });
  disc(b, x, 3, z, R * 1.25, { emis: e, seed, color: PEARL_WARM });
  for (let k = 0; k < 5; k++) {
    const a = yaw + (k - 2) * 0.34, s = 1 - Math.abs(k - 2) * 0.16;
    const f = (u, v) => {
      const w = (u - 0.5) * R * 0.85 * s * Math.sin(Math.PI * Math.min(1, v * 0.78 + 0.11));
      const fwd = -R * 0.5 + v * R * 1.1 * s, up = 4 + Math.sin(v * Math.PI * 0.62) * R * 1.15 * s - Math.pow((u - 0.5) * 2, 2) * R * 0.16 + Math.sin(u * Math.PI * 7) * 0.5;
      return [V(x + Math.cos(a) * fwd - Math.sin(a) * w, up, z + Math.sin(a) * fwd + Math.cos(a) * w), [u * R * 0.85, v * R * 1.7]];
    };
    b.sheet(f, 14, 20, { mat: MAT.PEARL, color: k % 2 ? PEARL_WARM : PEARL, emis: e, seed: seed + k * 0.17 });
    for (const u of [0, 0.5, 1]) b.tube(Array.from({ length: 12 }, (_, i) => f(u, i / 11)[0].clone().add(V(0, 0.35, 0))), 0.24, 4, 24, { mat: MAT.GLOW, emis: mul(e, u === 0.5 ? 0.55 : 1.05), seed: seed + k });
  }
  b.blob(x, 7, z, R * 0.45, R * 0.3, R * 0.45, { mat: MAT.GLASS, color: GLASS_PLUM, emis: mul(C.amber, 0.9), seed }, 2, 0.03, 20, 10);
}

function helixTower(b, r, x, z, H) {
  const seed = 0.37;
  pylon(b, x, z, 13, { emis: C.cyan, seed });
  b.lathe(x, 0, z, [[23, 0], [23, 4], [17, 7], [13, 12], [10.5, H * 0.35], [8.5, H * 0.62], [9.5, H * 0.65], [6.5, H * 0.86], [8, H * 0.88], [4, H * 0.95], [1, H]], 32, { mat: MAT.FACADE, color: GLASS_PLUM, emis: C.violet, seed, lobes: 8, lobeAmp: 0.07 });
  // grand entrance arch
  b.torus(x, 4, z + 22.6, 7, 0.9, { mat: MAT.GLOW, emis: mul(C.gold, 1.6), seed, tilt: new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2), arc: Math.PI, start: Math.PI }, 30, 6);
  b.blob(x, 4, z + 18.5, 6.4, 6, 3.4, { mat: MAT.GLOW, emis: mul(C.amber, 0.65), seed }, 1, 0, 16, 8);
  for (let s = 0; s < 2; s++) {
    const cols = s ? C.cyan : C.magenta;
    const turns = 3.6, y0 = 10, y1 = H * 0.86;
    const rad = (v) => lerp(25, 11.5, v);
    const f = (rr) => (v) => { const a = s * Math.PI + v * turns * TAU; return V(x + Math.cos(a) * rr(v), lerp(y0, y1, v), z + Math.sin(a) * rr(v)); };
    b.sheet((u, v) => { const p = f((t) => lerp(rad(t) * 0.5, rad(t), u))(v); return [p, [u * 14, v * 700]]; }, 3, 220, { mat: MAT.PEARL, color: PEARL, emis: cols, seed });
    b.tube(Array.from({ length: 90 }, (_, i) => f((t) => rad(t) + 0.2)(i / 89)), 0.62, 5, 260, { mat: MAT.GLOW, emis: mul(cols, 1.2), seed: seed + s });
    b.tube(Array.from({ length: 90 }, (_, i) => f((t) => rad(t) * 0.99)(i / 89).add(V(0, 2.6, 0))), 0.16, 4, 260, { mat: MAT.GLOW, emis: mul(C.gold, 0.9), seed });
  }
  for (const t of [0.2, 0.42, 0.64, 0.87]) { disc(b, x, H * t, z, lerp(21, 12, t), { emis: t % 0.4 < 0.2 ? C.cyan : C.magenta, seed: t }); garden(b, r, x, H * t + 1.2, z, lerp(19, 11, t), 8, [C.magenta, C.turq]); }
  b.lathe(x, H - 2, z, [[2.4, 0], [3.2, 6], [1.1, 11], [0.5, 30], [0.05, 46]], 10, { mat: MAT.METAL, color: STEEL, emis: C.cyan, seed });
  for (let i = 0; i < 3; i++) ringTrim(b, x, H + 8 + i * 8, z, 7 - i * 1.8, mul(i % 2 ? C.magenta : C.cyan, 1.6), seed + i, 0.35);
}

function haloSpire(b, r, x, z, H) {
  const seed = 0.81;
  pylon(b, x, z, 22, { emis: C.cyan, seed });
  disc(b, x, 5, z, 46, { emis: C.cyan, seed, seg: 48 });
  garden(b, r, x, 6.2, z, 42, 34, [C.turq, C.cyan, C.amber]);
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * TAU + 0.5;
    const path = [[27, 3], [17, H * 0.18], [10, H * 0.42], [7.5, H * 0.66], [8.5, H * 0.78], [3.2, H * 0.91], [0.4, H * 0.99]].map(([rr, y]) => V(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr));
    b.tube(path, (t) => lerp(7.4, 0.7, t), 12, 70, { mat: MAT.FACADE, color: GLASS_BLUE, emis: k === 1 ? C.violet : C.cyan, seed: seed + k * 0.05 });
    b.tube(path.map((p) => p.clone().add(V(Math.cos(a) * lerp(7.9, 0.9, p.y / H), 0, Math.sin(a) * lerp(7.9, 0.9, p.y / H)))), 0.5, 4, 70, { mat: MAT.GLOW, emis: mul(C.cyan, 1.25), seed: seed + k });
  }
  b.lathe(x, 0, z, [[6, 0], [3.4, H * 0.4], [2.6, H * 0.8], [1, H], [0.12, H * 1.16]], 12, { mat: MAT.FACADE, color: GLASS_DARK, emis: C.white, seed });
  for (const t of [0.18, 0.42, 0.66]) disc(b, x, H * t, z, lerp(25, 15, t), { emis: C.cyan, seed: t });
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.20, 0, 0.13));
  b.torus(x, H * 0.80, z, 47, 2.6, { mat: MAT.PEARL, color: PEARL, emis: C.cyan, seed, tilt: q }, 96, 10);
  b.torus(x, H * 0.80, z, 50.2, 0.62, { mat: MAT.GLOW, emis: mul(C.cyan, 1.9), seed, tilt: q }, 128, 5);
  b.torus(x, H * 0.80, z, 43.4, 0.42, { mat: MAT.GLOW, emis: mul(C.magenta, 1.7), seed: 0.2, tilt: q }, 128, 5);
  b.torus(x, H * 0.835, z, 31, 0.38, { mat: MAT.GLOW, emis: mul(C.gold, 1.1), seed: 0.5, tilt: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, 0, -0.1)) }, 96, 4);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, p = V(Math.cos(a) * 47, 0, Math.sin(a) * 47).applyQuaternion(q).add(V(x, H * 0.8, z)); b.tube([p, V(x, H * 0.8 + 3, z)], 0.35, 4, 6, { mat: MAT.METAL, color: STEEL, emis: C.cyan, seed }); }
}

function hut(b, r, x, y, z, s, e) {
  const seed = r(), kind = r() * 3 | 0;
  if (kind === 0) {
    b.lathe(x, y, z, [[s, 0], [s * 1.02, s * 0.9]], 10, { mat: MAT.HUT, color: [0.11, 0.07, 0.10], emis: e, seed });
    b.lathe(x, y + s * 0.9, z, [[s * 1.35, 0], [s * 1.0, s * 0.35], [s * 0.35, s * 0.85], [0.05, s * 1.35]], 10, { mat: MAT.PEARL, color: [0.10, 0.13, 0.22], emis: e, seed });
    ringTrim(b, x, y + s * 0.92, z, s * 1.34, mul(e, 0.9), seed, 0.1);
  } else if (kind === 1) {
    const yaw = r() * TAU;
    b.box(x, y, z, s * 2.1, s * 1.15, s * 1.5, yaw, { mat: MAT.HUT, color: [0.10, 0.075, 0.12], emis: e, seed });
    b.box(x, y + s * 1.15, z, s * 2.5, s * 0.2, s * 1.9, yaw, { mat: MAT.METAL, color: STEEL, emis: e, seed });
    b.box(x, y + s * 1.35, z, s * 1.3, s * 0.65, s, yaw, { mat: MAT.HUT, color: [0.09, 0.07, 0.11], emis: e, seed: seed + 0.4 });
  } else {
    b.blob(x, y + s * 0.5, z, s * 1.2, s, s * 1.2, { mat: MAT.HUT, color: [0.09, 0.08, 0.13], emis: e, seed }, 3, 0.02, 12, 8);
    ringTrim(b, x, y + s * 0.15, z, s * 1.2, mul(e, 0.7), seed, 0.1);
  }
}

function lilyPad(b, x, z, R, e, seed, y = 0.9) {
  const prof = [[0.2, 0.15], [R * 0.3, 0.45], [R * 0.7, 0.62], [R * 0.95, 0.72], [R, 1.35], [R * 1.02, 1.3], [R * 0.97, 0], [R * 0.4, -1.4], [0.2, -1.8]];
  b.lathe(x, y, z, prof.slice().reverse(), 56, { mat: MAT.PAD, color: [0.014, 0.075, 0.062], emis: e, seed, uvPolar: true, lobes: 23, lobeAmp: 0.016 });
}

function bridge(b, p0, p1, arch, width, e, seed) {
  const n = 22, pts = [], dir = p1.clone().sub(p0), len = dir.length();
  const side = V(-dir.z, 0, dir.x).normalize();
  for (let i = 0; i <= n; i++) { const t = i / n; const p = p0.clone().lerp(p1, t); p.y += Math.sin(t * Math.PI) * arch; pts.push(p); }
  b.tube(pts, width * 0.5, 8, 70, { mat: MAT.PEARL, color: PEARL, emis: e, seed, flat: 0.28 });
  for (const s of [-1, 1]) {
    b.tube(pts.map((p) => p.clone().addScaledVector(side, s * width * 0.52).add(V(0, 0.2, 0))), 0.19, 4, 80, { mat: MAT.GLOW, emis: mul(e, 1.25), seed: seed + s * 0.1 });
    b.tube(pts.map((p) => p.clone().addScaledVector(side, s * width * 0.47).add(V(0, 1.55, 0))), 0.085, 3, 60, { mat: MAT.GLOW, emis: mul(C.gold, 0.5), seed });
  }
  // piers and under-arches
  const spans = Math.max(1, Math.round(len / 46));
  for (let k = 0; k < spans; k++) {
    const t0 = k / spans, t1 = (k + 1) / spans;
    const at = (t) => { const p = p0.clone().lerp(p1, t); p.y += Math.sin(t * Math.PI) * arch; return p; };
    const a = at(t0), c = at(t1), m = at((t0 + t1) / 2); m.y -= 0.9;
    const foot = (p) => V(p.x, Math.min(p.y - 6, 0.6), p.z);
    if (Math.max(a.y, c.y) < 45) {
      b.tube([foot(a), a.clone().lerp(m, 0.45).add(V(0, -1.6, 0)), m.clone().add(V(0, -0.6, 0)), c.clone().lerp(m, 0.45).add(V(0, -1.6, 0)), foot(c)], 0.8, 6, 30, { mat: MAT.PEARL, color: PEARL, emis: e, seed });
      for (const p of [a, c]) if (p.y > 1) { b.lathe(p.x, -1, p.z, [[2.2, 0], [1.1, 2.4], [0.8, p.y + 0.8]], 10, { mat: MAT.METAL, color: STEEL, emis: e, seed }); pylon(b, p.x, p.z, 1.6, { emis: e, seed }); ringTrim(b, p.x, 1.3, p.z, 1.9, mul(e, 1), seed, 0.16); }
    }
  }
  return pts;
}

export function buildCity(Q) {
  Builder.lod = Q.detail;
  const r = rng(8675309);
  const mat = cityMaterial();
  const group = new THREE.Group();
  const lights = [];
  const addLight = (x, y, z, c, size, blink = 0) => lights.push([x, y, z, c, size, blink]);
  const chunk = (fn, shadow) => {
    const b = new Builder(); fn(b);
    const m = new THREE.Mesh(b.build(), mat); m.castShadow = shadow; m.receiveShadow = shadow; group.add(m); return m;
  };
  const taken = [];
  const free = (x, z, rr) => { for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < t[2] + rr) return false; taken.push([x, z, rr]); return true; };
  const scatter = (cx, cz, R, n, rr, fn) => {
    let done = 0;
    for (let i = 0; i < n * 14 && done < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.82;
      if (coastSD(x, z) > -22 || !free(x, z, rr)) continue;
      fn(x, z, done++);
    }
  };

  // C: Lily Gardens (nearest district, warm lanterns around magenta/cyan helix)
  const HX = -112, HZ = -382;
  free(HX, HZ, 48);
  const walk = [V(-166, 2.4, -262), V(-146, 4.2, -292), V(-122, 3.2, -322), V(-112, 2.6, -350)];
  chunk((b) => {
    lilyPad(b, HX, HZ, 40, C.turq, 0.13, 1.1);
    helixTower(b, r, HX, HZ, 158);
    const pads = [[-62, -362, 19], [-80, -420, 23], [-150, -424, 18], [-45, -312, 12], [-162, -350, 13], [-8, -388, 15], [-185, -462, 21], [-96, -296, 8], [-30, -450, 10]];
    pads.forEach(([x, z, R], i) => {
      free(x, z, R);
      const e = [C.turq, C.cyan, C.violet][i % 3];
      lilyPad(b, x, z, R, e, i * 0.113, 0.65 + (i % 3) * 0.2);
      pylon(b, x, z, R * 0.09, { emis: e, seed: i * 0.1 });
      for (let k = 0; k < Math.floor(R / 4.2); k++) {
        const a = r() * TAU, d = r.range(0.15, 0.66) * R, s = r.range(1.4, 2.5);
        hut(b, r, x + Math.cos(a) * d, 1.7, z + Math.sin(a) * d, s, r.pick([C.amber, C.gold, C.amber, C.cyan, C.pink]));
        addLight(x + Math.cos(a) * d + s * 1.6, 4.1, z + Math.sin(a) * d, mul(C.amber, 1.4), 3.4);
      }
      garden(b, r, x, 1.6, z, R * 0.75, Math.floor(R / 2), [C.magenta, C.turq, C.amber]);
    });
    // luminous flower sculptures
    for (let i = 0; i < 16; i++) {
      const a = r() * TAU, d = r.range(44, 92), x = HX + Math.cos(a) * d, z = HZ + Math.sin(a) * d * 0.8, s = r.range(1.4, 3.6), e = r.pick([C.pink, C.magenta, C.gold, C.cyan, C.violet]);
      if (coastSD(x, z) > -10) continue;
      b.lathe(x, -0.5, z, [[0.35, 0], [0.2, s + 1]], 5, { mat: MAT.FOLIAGE, color: LEAF, emis: e, seed: r() });
      for (let p = 0; p < 9; p++) { const pa = p / 9 * TAU; b.sheet((u, v) => { const w = (u - 0.5) * s * 0.8 * Math.sin(Math.PI * v), o = v * s * 1.5, y = s + 0.7 + Math.pow(v, 1.7) * s * 0.75; return [V(x + Math.cos(pa) * o - Math.sin(pa) * w, y, z + Math.sin(pa) * o + Math.cos(pa) * w), [u, v]]; }, 4, 6, { mat: MAT.METAL, color: [e[0] * 0.22, e[1] * 0.12, e[2] * 0.22], emis: mul(e, 3.2), seed: r() }); }
      b.blob(x, s + 1.1, z, s * 0.34, s * 0.34, s * 0.34, { mat: MAT.GLOW, emis: mul(C.gold, 1.3), seed: r() }, 1, 0, 8, 5);
    }
    // market promenade from the beach to the helix tower
    bridge(b, V(-166, 2.4, -262), V(-143, 4.0, -296), 0.8, 9, C.cyan, 0.3);
    bridge(b, V(-143, 4.0, -296), V(-114, 2.6, -346), 3.2, 9, C.pink, 0.6);
    const curve = new THREE.CatmullRomCurve3(walk);
    for (let i = 0; i < 26; i++) {
      const t = (i + 0.5) / 26, p = curve.getPointAt(t), tg = curve.getTangentAt(t), side = V(-tg.z, 0, tg.x).normalize().multiplyScalar(i % 2 ? 6.4 : -6.4);
      const q = p.clone().add(side);
      disc(b, q.x, p.y - 0.9, q.z, 2.9, { emis: C.cyan, seed: r(), seg: 14 });
      hut(b, r, q.x, p.y + 0.3, q.z, r.range(1.15, 1.75), r.pick([C.amber, C.gold, C.amber, C.pink, C.turq]));
      const lp = p.clone().add(side.clone().multiplyScalar(0.55));
      b.lathe(lp.x, p.y, lp.z, [[0.09, 0], [0.07, 3]], 4, { mat: MAT.METAL, color: STEEL });
      b.blob(lp.x, p.y + 3.2, lp.z, 0.36, 0.36, 0.36, { mat: MAT.GLOW, emis: mul(C.gold, 2.2), seed: r() }, 1, 0, 6, 4);
      addLight(lp.x, p.y + 3.2, lp.z, mul(C.gold, 1.1), 3.2);
    }
    // inter-district bridges
    bridge(b, V(-86, 3, -420), V(-40, 3, -532), 11, 7, C.cyan, 0.2);
    bridge(b, V(-12, 3, -394), V(78, 4, -600), 17, 8, C.violet, 0.45);
    bridge(b, V(-180, 3, -470), V(-192, 4, -560), 7, 6, C.magenta, 0.7);
    bridge(b, V(-80, 3, -420), V(-150, 3, -424), 4, 5, C.turq, 0.9);
    bridge(b, V(-66, 2.5, -366), V(-8, 2.5, -388), 5, 5, C.pink, 0.15);
  }, true);

  // A: Coral Quarter (organic, violet / pink)
  const coral = [C.magenta, C.violet, C.pink, C.violet];
  chunk((b) => {
    shellHall(b, r, -165, -560, 30, 0.55, C.pink); free(-165, -560, 40);
    shellHall(b, r, -250, -760, 24, -0.4, C.violet); free(-250, -760, 32);
    scatter(-170, -690, 150, 10, 18, (x, z, i) => coralTower(b, r, x, z, r.range(62, 132) * (i === 0 ? 1.35 : 1), r.range(4.4, 8), coral));
    scatter(-200, -640, 160, 5, 12, (x, z) => shellHall(b, r, x, z, r.range(9, 15), r() * TAU, r.pick(coral)));
    scatter(-190, -900, 190, 8, 16, (x, z) => twistTower(b, r, x, z, r.range(64, 140), r.range(5, 8.5), coral));
  }, true);

  // B: Spire Core (cyan / turquoise needles, the halo landmark)
  const core = [C.cyan, C.cyan, C.turq, C.cobalt, C.white];
  chunk((b) => {
    haloSpire(b, r, 92, -872, 372); free(92, -872, 70);
    for (const [x, z, H, R] of [[150, -690, 236, 11.5], [215, -805, 285, 12.5], [34, -720, 178, 9.5], [196, -965, 252, 11]]) { free(x, z, 28); needleSpire(b, r, x, z, H, R, core); }
    for (const [x, z, H, R] of [[96, -622, 128, 7], [-30, -845, 196, 8.5], [265, -720, 150, 7.5]]) { free(x, z, 26); discStack(b, r, x, z, H, R, core); }
    scatter(130, -790, 215, 9, 19, (x, z) => needleSpire(b, r, x, z, r.range(86, 172), r.range(5.5, 9), core));
    scatter(80, -760, 240, 8, 18, (x, z) => twistTower(b, r, x, z, r.range(54, 122), r.range(5, 8), core));
    scatter(60, -640, 190, 7, 15, (x, z) => discStack(b, r, x, z, r.range(42, 92), r.range(3.6, 5.8), core));
  }, true);
  chunk((b) => {
    // sky bridges knitting the core together
    for (const [a, c, e] of [[V(150, 118, -690), V(215, 132, -805), C.cyan], [V(34, 86, -720), V(96, 78, -622), C.turq], [V(215, 188, -805), V(94, 206, -868), C.magenta], [V(196, 96, -965), V(100, 112, -875), C.cyan], [V(150, 62, -690), V(265, 70, -720), C.violet]]) {
      const mid = a.clone().lerp(c, 0.5).add(V(0, 7, 0));
      b.tube([a, mid, c], 1.5, 8, 40, { mat: MAT.GLASS, color: GLASS_BLUE, emis: mul(e, 0.9), seed: r() });
      b.tube([a.clone().add(V(0, -1.7, 0)), mid.clone().add(V(0, -1.7, 0)), c.clone().add(V(0, -1.7, 0))], 0.24, 4, 40, { mat: MAT.GLOW, emis: mul(e, 1.1), seed: r() });
    }
  }, false);

  // D: Glass Harbour (domes, sails, violet-blue with amber life)
  const harbour = [C.cobalt, C.violet, C.cyan, C.cobalt, C.amber];
  chunk((b) => {
    pearlDome(b, r, 276, -535, 29, 46, C.cobalt); free(276, -535, 46);
    pearlDome(b, r, 372, -700, 17, 26, C.violet); free(372, -700, 30);
    for (const [x, z, H, W, yaw] of [[208, -560, 112, 30, 0.35], [356, -565, 86, 25, -0.5], [330, -790, 168, 34, 0.9], [188, -495, 56, 17, -0.2], [440, -840, 120, 30, 0.1]]) { free(x, z, W); sailTower(b, r, x, z, H, W, yaw, harbour); }
    scatter(330, -660, 165, 9, 17, (x, z) => discStack(b, r, x, z, r.range(38, 108), r.range(3.8, 6), harbour));
    scatter(330, -690, 210, 7, 15, (x, z) => needleSpire(b, r, x, z, r.range(60, 150), r.range(4, 6.5), harbour));
    bridge(b, V(240, 4, -545), V(150, 5, -628), 9, 7, C.cobalt, 0.4);
    bridge(b, V(300, 5, -548), V(372, 5, -690), 15, 7, C.violet, 0.8);
    bridge(b, V(208, 3, -566), V(190, 3, -497), 4, 5, C.amber, 0.2);
  }, true);

  // E: far skyline fading into haze
  chunk((b) => {
    const pal = [C.cyan, C.cobalt, C.violet, C.magenta, C.turq, C.amber];
    const far = (x, z, H, R) => {
      const seed = r(), e = r.pick(pal), g = Math.max(0, height(x, z)), kind = r() * 3 | 0;
      const prof = kind === 0 ? [[R, 0], [R * 0.8, H * 0.5], [R * 0.42, H * 0.82], [0.2, H]] : kind === 1 ? [[R * 0.8, 0], [R * 0.75, H * 0.72], [R * 1.7, H * 0.76], [R * 1.6, H * 0.8], [R * 0.4, H * 0.86], [0.2, H]] : [[R * 1.1, 0], [R * 0.7, H * 0.3], [R, H * 0.62], [R * 0.7, H * 0.9], [0.2, H * 0.97]];
      b.lathe(x, g - 1, z, prof, 8, { mat: MAT.FACADE, color: GLASS_DARK, emis: e, seed, twist: r.range(-0.006, 0.006), lobes: 4, lobeAmp: 0.12 });
      if (r() < 0.5) ringTrim(b, x, g + H * r.range(0.55, 0.85), z, R * 1.5, mul(e, 1.5), seed, 0.8);
      if (H > 100) addLight(x, g + H + 2, z, [1.6, 0.2, 0.25], 3.2, r() * 6 + 1);
    };
    for (let i = 0; i < 62; i++) { const x = r.range(-230, 780), z = r.range(-1520, -1060) + Math.abs(x - 150) * 0.1; if (coastSD(x, z) < -12) far(x, z, r.range(34, 130) + 130 * Math.pow(r(), 4) * Math.exp(-Math.pow((x - 140) / 330, 2)), r.range(5, 13)); }
    for (let i = 0; i < 110; i++) { const x = r.range(-900, 1100), z = r.range(-2250, -1600); const sd = coastSD(x, z); if (sd > 8 && sd < 330) far(x, z, r.range(18, 82), r.range(4, 10)); }
    far(-640, -1500, 210, 15); far(640, -1360, 250, 14); far(420, -1470, 190, 12);
  }, false);

  // floating habitats tethered above the water
  const floaters = [[236, 142, -668, 21, C.cyan], [-62, 205, -905, 27, C.violet], [372, 98, -470, 12, C.amber], [-270, 125, -640, 15, C.magenta], [60, 285, -1180, 34, C.turq]];
  chunk((b) => {
    for (const [x, y, z, R, e] of floaters) {
      const seed = r();
      b.lathe(x, y, z, [[0.3, -R * 1.15], [R * 0.2, -R * 0.75], [R * 0.34, -R * 0.55], [R * 0.82, -R * 0.2], [R, 0], [R, 0], [R * 0.94, 1], [0.1, 1.1]], 22, { mat: MAT.PEARL, color: [0.085, 0.09, 0.15], emis: e, seed, lobes: 7, lobeAmp: 0.09 });
      ringTrim(b, x, y - 0.1, z, R * 1.06, mul(e, 1.3), seed, 0.45);
      ringTrim(b, x, y - R * 0.5, z, R * 0.45, mul(e, 1.0), seed, 0.3);
      b.blob(x, y - R * 1.22, z, R * 0.12, R * 0.17, R * 0.12, { mat: MAT.GLOW, emis: mul(e, 2.4), seed }, 1, 0, 8, 6);
      for (let k = 0; k < 6; k++) { const a = r() * TAU, d = r.range(0, 0.6) * R; b.lathe(x + Math.cos(a) * d, y + 1, z + Math.sin(a) * d, [[R * 0.13, 0], [R * 0.1, R * r.range(0.3, 0.9)], [0.05, R * r.range(0.95, 1.25)]], 10, { mat: MAT.FACADE, color: GLASS_BLUE, emis: e, seed: r() }); }
      b.lathe(x, y + 1, z, [[R * 0.42, 0], [R * 0.38, R * 0.18], [R * 0.2, R * 0.34], [0.05, R * 0.4]], 18, { mat: MAT.GLASS, color: GLASS_BLUE, emis: e, seed });
      garden(b, r, x, y + 1, z, R * 0.85, R * 0.8 | 0, [e, C.turq]);
      addLight(x, y - R * 1.25, z, mul(e, 2.2), R * 0.8);
    }
  }, false);

  // coastal villages and settlements on far shores
  chunk((b) => {
    const village = (cx, cz, R, n, scale) => {
      let c = 0;
      for (let i = 0; i < n * 8 && c < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const sd = coastSD(x, z); if (sd < 4) continue;
        const y = height(x, z, sd); c++;
        const s = r.range(1.5, 2.8) * scale, e = r.pick([C.amber, C.gold, C.amber, C.pink, C.cyan]);
        b.lathe(x, y - 4, z, [[s * 0.8, 0], [s * 0.7, 4.2]], 8, { mat: MAT.METAL, color: STEEL, emis: e });
        hut(b, r, x, y, z, s, e);
        if (c % 3 === 0) addLight(x, y + s * 2.4, z, mul(e, 1.3), 4 * scale);
      }
    };
    village(-190, -245, 36, 14, 1);
    village(-175, -150, 28, 7, 0.9);
    village(-330, -600, 70, 16, 1.2);
    village(-380, -1080, 90, 24, 1.7);
    village(610, -430, 56, 12, 1.2);
    village(300, 330, 55, 7, 1);
    village(455, -1080, 105, 20, 1.8);
    village(980, -180, 130, 20, 2.1);
    village(-200, -1760, 220, 34, 2.4);
    village(700, -1860, 240, 30, 2.6);
    // lighthouse needles on islets
    for (const [x, z] of [[610, -430], [-30, -1250], [300, 330]]) { const y = height(x, z); b.lathe(x, y - 3, z, [[4, 0], [2.2, 20], [1.2, 34], [2.6, 36], [0.1, 42]], 10, { mat: MAT.PEARL, color: PEARL, emis: C.cyan }); b.blob(x, y + 34.5, z, 1.8, 1.4, 1.8, { mat: MAT.GLOW, emis: mul(C.cyan, 3), seed: 0.3 }, 1, 0, 8, 6); addLight(x, y + 35, z, [0.5, 2, 2.4], 14, 1.2); }
  }, false);

  // underwater quarter
  const vents = [];
  // open water for the dive: nothing is built across the camera's descent past the sunken ring
  const inDive = (x, z, m) => {
    const ax = 95, az = -470, bx = 40 - ax, bz = -420 - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
    return Math.hypot(x - ax - bx * t, z - az - bz * t) < m || Math.hypot(x - 60, z + 420) < m;
  };
  chunk((b) => {
    const domes = [];
    for (let i = 0; i < 60 && domes.length < 17; i++) {
      const x = r.range(-40, 245), z = r.range(-650, -330);
      const g = height(x, z); if (g > -22) continue;
      const R = r.range(6.5, 16) * (domes.length === 0 ? 1.5 : 1);
      if (inDive(x, z, R * 1.3 + 8) || inPatrol(x, z, R * 1.3 + 15) || domes.some((d) => Math.hypot(d.x - x, d.z - z) < d.R + R + 7)) continue;
      const cap = Math.min(R, -g - 7);
      domes.push({ x, z, g, R, cap });
      const e = r.pick([C.cyan, C.turq, C.violet, C.cyan, C.amber]), seed = r();
      b.lathe(x, g - 4, z, [[R * 1.3, 0], [R * 1.22, 6], [R * 1.05, 7.5]], 28, { mat: MAT.DEEP, color: [0.03, 0.042, 0.065], emis: e, seed, lobes: 8, lobeAmp: 0.05 });
      const prof = Array.from({ length: 11 }, (_, k) => { const a = k / 10 * Math.PI / 2; return [Math.max(0.15, Math.cos(a) * R), Math.sin(a) * cap]; });
      b.lathe(x, g + 3.4, z, prof, 32, { mat: MAT.GLASS, color: GLASS_BLUE, emis: mul(e, 1.2), seed });
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; b.tube(prof.map(([rr, y]) => V(x + Math.cos(a) * rr * 1.02, g + 3.4 + y, z + Math.sin(a) * rr * 1.02)), 0.3, 4, 20, { mat: MAT.METAL, color: STEEL, emis: e }); }
      ringTrim(b, x, g + 3.5, z, R * 1.06, mul(e, 1.5), seed, 0.42);
      b.lathe(x, g + 3.4 + cap - 0.3, z, [[1.2, 0], [0.7, 1.4], [0.1, 4.5]], 8, { mat: MAT.PEARL, color: PEARL, emis: e });
      addLight(x, g + 3.4 + cap + 4.6, z, mul(e, 2.4), 5, r() * 2 + 0.4);
      vents.push([x + R * 1.6, height(x + R * 1.6, z), z]);
    }
    for (let i = 1; i < domes.length; i++) {
      const d = domes[i];
      let best = domes[0], bd = 1e9; for (let j = 0; j < i; j++) { const q = Math.hypot(domes[j].x - d.x, domes[j].z - d.z); if (q < bd) { bd = q; best = domes[j]; } }
      const a = V(d.x, d.g + 4.5, d.z), c = V(best.x, best.g + 4.5, best.z), m = a.clone().lerp(c, 0.5); m.y = Math.max(m.y + 3, height(m.x, m.z) + 5);
      b.tube([a, m, c], 1.5, 8, 28, { mat: MAT.GLASS, color: GLASS_BLUE, emis: mul(C.cyan, 0.8), seed: r() });
      for (let k = 1; k < 8; k++) { const p = new THREE.CatmullRomCurve3([a, m, c]).getPoint(k / 8); b.torus(p.x, p.y, p.z, 1.65, 0.14, { mat: MAT.GLOW, emis: mul(C.turq, 0.9), tilt: new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), c.clone().sub(a).normalize()) }, 16, 4); }
    }
    // drowned spires and coral habitats
    for (let i = 0; i < 80; i++) {
      const x = r.range(-90, 300), z = r.range(-720, -290), g = height(x, z);
      if (g > -24 || inDive(x, z, 13) || inPatrol(x, z, 17) || domes.some((d) => Math.hypot(d.x - x, d.z - z) < d.R + 5)) continue;
      const H = r.range(8, Math.min(27, -g - 5)), R = r.range(1.4, 3.8), e = r.pick([C.cyan, C.turq, C.violet, C.magenta, C.amber]);
      b.lathe(x, g - 2, z, [[R * 1.7, 0], [R, H * 0.25], [R * 0.75, H * 0.62], [R * 1.45, H * 0.72], [R * 1.5, H * 0.8], [R * 0.55, H * 0.9], [0.15, H]], 12, { mat: MAT.DEEP, color: [0.035, 0.05, 0.075], emis: e, seed: r(), lobes: 4, lobeAmp: 0.1, twist: r.range(-0.03, 0.03) });
      ringTrim(b, x, g - 2 + H * 0.76, z, R * 1.62, mul(e, 1.3), r(), 0.24);
    }
    // great sunken ring
    const gy = height(70, -455);
    b.torus(70, gy + 12, -455, 19, 1.7, { mat: MAT.DEEP, color: [0.035, 0.05, 0.08], emis: C.turq, tilt: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.15, 0, 0.2)) }, 90, 10);
    b.torus(70, gy + 12, -455, 16.7, 0.4, { mat: MAT.GLOW, emis: mul(C.turq, 2), tilt: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.15, 0, 0.2)) }, 120, 5);
    vents.push([70, gy, -455]);
  }, false);

  // ---------------------------------------------------------------- lights
  for (const t of [[150, 238, -690], [215, 288, -805], [92, 434, -872], [196, 254, -965], [-112, 206, -382], [330, 172, -790], [276, 110, -535], [34, 182, -720]]) addLight(t[0], t[1], t[2], [2.8, 0.35, 0.5], 7, r() * 1.4 + 0.7);
  for (let i = 0; i < 230; i++) { const x = r.range(-210, 40), z = r.range(-470, -280); if (coastSD(x, z) > -6) continue; addLight(x, r.range(0.7, 1.2), z, mul(r.pick([C.amber, C.gold, C.pink, C.turq]), 0.9), r.range(1.1, 2.4), r() < 0.4 ? r() + 0.2 : 0); }
  for (let i = 0; i < 520; i++) { const x = r.range(-1200, 1300), z = r.range(-2300, -1560); const sd = coastSD(x, z); if (sd < 2 || sd > 400) continue; addLight(x, height(x, z, sd) + 2, z, mul(r.pick([C.amber, C.gold, C.cyan, C.pink]), 1.2), r.range(3.4, 7)); }
  {
    const N = lights.length, p = new Float32Array(N * 3), c = new Float32Array(N * 3), s = new Float32Array(N * 2);
    lights.forEach((l, i) => { p.set([l[0], l[1], l[2]], i * 3); c.set(l[3], i * 3); s.set([l[4], l[5]], i * 2); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(c, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(s, 2));
    const pts = new THREE.Points(g, shaderMat({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertex: `attribute vec3 aColor;attribute vec2 aInfo;varying vec3 vC;uniform float uTime,uViewH;
        ${ATMOS}
        void main(){vec4 w=modelMatrix*vec4(position,1.);vec4 mv=viewMatrix*w;gl_Position=projectionMatrix*mv;
          float bl=aInfo.y>0.?smoothstep(.55,.95,sin(uTime*aInfo.y*1.9+position.x)):1.;
          float fl=.88+.12*sin(uTime*2.1+position.x*3.+position.z);
          float px=aInfo.x*uViewH*.85/max(-mv.z,1.);
          vC=attenuate(aColor*bl*fl,w.xyz)*min(1.,px*.55+.25);
          gl_PointSize=clamp(px,1.6,64.);}`,
      fragment: 'varying vec3 vC;void main(){float r=length(gl_PointCoord*2.-1.);float a=exp(-r*r*16.)+exp(-r*r*3.6)*.16;a*=smoothstep(1.,.7,r);gl_FragColor=vec4(vC*a*.82,1.);}',
    }));
    pts.frustumCulled = false; group.userData.lights = pts;
  }

  // ---------------------------------------------------------------- traffic
  const lanes = [
    { pts: [V(30, 64, -590), V(190, 78, -640), V(270, 92, -790), V(190, 105, -940), V(10, 88, -930), V(-60, 70, -740)], n: 22, speed: 24, col: C.cyan },
    { pts: [V(-170, 22, -300), V(-60, 30, -340), V(40, 26, -480), V(110, 38, -590), V(40, 46, -700), V(-110, 34, -620), V(-200, 28, -470)], n: 20, speed: 19, col: C.amber },
    { pts: [V(190, 178, -460), V(420, 160, -640), V(400, 190, -900), V(120, 232, -1060), V(-160, 200, -920), V(-110, 170, -600)], n: 16, speed: 34, col: C.magenta },
    { pts: [V(120, 18, -560), V(250, 24, -470), V(430, 20, -600), V(370, 30, -830), V(220, 22, -760)], n: 16, speed: 21, col: C.violet },
    { pts: [V(-360, 95, -1000), V(-80, 120, -1280), V(380, 110, -1300), V(720, 140, -1000), V(500, 118, -380), V(900, 90, -200), V(200, 160, 500), V(-420, 140, -300)], n: 22, speed: 52, col: C.white },
  ].map((l) => { l.curve = new THREE.CatmullRomCurve3(l.pts, true, 'centripetal'); l.len = l.curve.getLength(); return l; });
  const nPods = lanes.reduce((a, l) => a + l.n, 0);
  const podGeo = new THREE.SphereGeometry(1, 12, 8);
  podGeo.scale(0.85, 0.6, 2.6);
  const pods = new THREE.InstancedMesh(podGeo, stdMat({ color: 0x1a2438, roughness: 0.25, metalness: 0.8 }, { key: 'pod', emissive: 'totalEmissiveRadiance+=vec3(.5,.8,1.)*smoothstep(.62,.98,abs(sin(vWPos.y*5.)))*.35;' }), nPods);
  pods.frustumCulled = false;
  const TR = 16;
  const trailPos = new Float32Array(nPods * TR * 3), trailCol = new Float32Array(nPods * TR * 4);
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
  {
    let k = 0;
    for (const l of lanes) for (let i = 0; i < l.n; i++) for (let t = 0; t < TR; t++) { trailCol.set([l.col[0], l.col[1], l.col[2], 1 - t / TR], k * 4); k++; }
  }
  tg.setAttribute('aColor', new THREE.BufferAttribute(trailCol, 4));
  const trails = new THREE.Points(tg, shaderMat({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertex: `attribute vec4 aColor;varying vec3 vC;uniform float uViewH;
      ${ATMOS}
      void main(){vec4 w=vec4(position,1.);vec4 mv=viewMatrix*w;gl_Position=projectionMatrix*mv;
        float px=(.9+2.1*aColor.a)*uViewH*.9/max(-mv.z,1.);
        vC=attenuate(aColor.rgb*(pow(aColor.a,1.8)*1.1+step(.99,aColor.a)*1.6),w.xyz)*min(1.,px*.5+.2);
        gl_PointSize=clamp(px,1.4,30.);}`,
    fragment: 'varying vec3 vC;void main(){float r=length(gl_PointCoord*2.-1.);float a=exp(-r*r*5.)*smoothstep(1.,.6,r);gl_FragColor=vec4(vC*a,1.);}',
  }));
  trails.frustumCulled = false;

  // ---------------------------------------------------------------- boats
  const boatB = new Builder();
  {
    const hull = (u, v) => { const x = (u - 0.5) * 2, w = (1 - Math.pow(Math.abs(x), 2.6)) * 1.9 + 0.02, a = (v - 0.5) * Math.PI; return [V(Math.sin(a) * w, 0.9 - Math.cos(a) * (1.35 - x * x * 0.5), x * 6.5), [u * 13, v * 4]]; };
    boatB.grid(hull, 20, 10, { mat: MAT.PEARL, color: [0.1, 0.12, 0.2], emis: C.cyan }, false);
    boatB.box(0, 0.75, -0.8, 2.6, 1.2, 4.2, 0, { mat: MAT.HUT, color: [0.08, 0.07, 0.12], emis: C.amber });
    boatB.box(0, 1.95, -1.3, 2, 0.25, 2.6, 0, { mat: MAT.METAL, color: STEEL });
    for (const s of [-1, 1]) boatB.tube([V(s * 0.2, 1.05, 6.4), V(s * 1.9, 0.9, 1.5), V(s * 1.85, 0.9, -2), V(s * 0.3, 1.0, -6.3)], 0.09, 4, 24, { mat: MAT.GLOW, emis: mul(C.cyan, 1.8) });
    boatB.lathe(0, 2.1, -1.4, [[0.08, 0], [0.05, 2.4]], 4, { mat: MAT.METAL, color: STEEL });
    boatB.blob(0, 4.6, -1.4, 0.25, 0.25, 0.25, { mat: MAT.GLOW, emis: mul(C.pink, 3) }, 1, 0, 6, 4);
  }
  const NB = 13;
  const boats = new THREE.InstancedMesh(boatB.build(), mat, NB);
  boats.frustumCulled = false;
  const br = rng(55);
  const boatDef = Array.from({ length: NB }, (_, i) => ({
    cx: [-40, 110, 250, -80, 190, 60, 330, -130, 20, 400, -20, 520, 120][i], cz: [-250, -470, -430, -520, -300, -980, -460, -490, -560, -990, -215, -260, 240][i],
    rx: br.range(25, 70), rz: br.range(18, 46), w: br.range(0.045, 0.11) * (br() < 0.5 ? -1 : 1), ph: br() * TAU, s: br.range(0.7, 1.35),
  }));

  // ---------------------------------------------------------------- promenade people
  const personGeo = new THREE.CapsuleGeometry(0.28, 0.95, 3, 6); personGeo.translate(0, 0.76, 0);
  const NP = 90;
  const people = new THREE.InstancedMesh(personGeo, stdMat({ color: 0x1c1630, roughness: 0.8 }, { key: 'person', emissive: 'totalEmissiveRadiance+=vec3(.14,.07,.10)+vec3(.2,.9,1.)*smoothstep(.12,.0,abs(fract(vWPos.y*.92+.3)-.5))*.22;' }), NP);
  const walkCurve = new THREE.CatmullRomCurve3(walk);
  const pr = rng(31);
  const folk = Array.from({ length: NP }, () => ({ o: pr(), v: pr.range(0.006, 0.016) * (pr() < 0.5 ? -1 : 1), s: pr.range(-3.1, 3.1) }));
  people.frustumCulled = false;

  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), t = new THREE.Vector3(), up = V(0, 1, 0);
  function update(time, camera) {
    let k = 0, ti = 0;
    for (const l of lanes) for (let i = 0; i < l.n; i++) {
      const base = (i / l.n + time * l.speed / l.len + 100) % 1;
      l.curve.getPointAt(base, p); l.curve.getTangentAt(base, t);
      p.y += Math.sin(i * 9.1) * 3.5;
      M.lookAt(p, t.clone().negate().add(p), up); q.setFromRotationMatrix(M);
      M.compose(p, q, sc); pods.setMatrixAt(k++, M);
      for (let j = 0; j < TR; j++) {
        const u = (base - j * 1.7 / l.len + 1) % 1; l.curve.getPointAt(u, p); p.y += Math.sin(i * 9.1) * 3.5;
        trailPos.set([p.x, p.y, p.z], ti * 3); ti++;
      }
    }
    pods.instanceMatrix.needsUpdate = true; tg.attributes.position.needsUpdate = true;
    boatDef.forEach((d, i) => {
      const a = d.ph + time * d.w;
      p.set(d.cx + Math.cos(a) * d.rx, 0, d.cz + Math.sin(a) * d.rz);
      p.y = waveHeight(p.x, p.z, time) * 0.8 + 0.2;
      const yaw = Math.atan2(-Math.sin(a) * d.rx * Math.sign(d.w), Math.cos(a) * d.rz * Math.sign(d.w));
      q.setFromEuler(new THREE.Euler(Math.sin(time * 0.9 + i) * 0.035, yaw, Math.sin(time * 1.2 + i * 2) * 0.06));
      M.compose(p, q, sc.setScalar(d.s)); boats.setMatrixAt(i, M); sc.setScalar(1);
      d.x = p.x; d.z = p.z; d.hx = Math.sin(yaw); d.hz = Math.cos(yaw);
    });
    boats.instanceMatrix.needsUpdate = true;
    folk.forEach((f, i) => {
      const u = ((f.o + time * f.v) % 1 + 1) % 1; walkCurve.getPointAt(u, p); walkCurve.getTangentAt(u, t);
      p.x += -t.z * f.s; p.z += t.x * f.s; p.y += 0.35 + Math.abs(Math.sin(time * 5 + i)) * 0.05;
      M.makeTranslation(p.x, p.y, p.z); people.setMatrixAt(i, M);
    });
    people.instanceMatrix.needsUpdate = true;
  }

  group.add(pods, boats, people);
  return { group, air: [group.userData.lights, trails], update, boatDef, vents, floaters, material: mat };
}
