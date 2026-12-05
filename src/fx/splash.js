// Water thrown by half a hundred metres of animal. Droplets leave from real points on the
// moving body (sampled with the same spine maths as the skin), torn crown sheets rise along
// the line of impact, spray hangs and catches the whale's light, rebound jets follow.
import * as THREE from 'three';
import { rng, TAU, clamp, lerp, smooth } from '../core/math.js';
import { U, NOISE, ATMOS, WHALE_LIT, shaderMat } from '../core/glsl.js';
import { makeSpine, computeSpine, deformPoint, stateMatrix } from '../creatures/whale.js';
import { breachState, HEAD, BLOW_P } from '../show/choreo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function poseCache() {
  const map = new Map();
  return (p) => {
    const k = Math.round(p * 25);
    let e = map.get(k);
    if (!e) { const st = breachState(k / 25), sp = makeSpine(); computeSpine(st, sp); e = { st, sp, M: stateMatrix(st, 1, new THREE.Matrix4()) }; map.set(k, e); }
    return e;
  };
}

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
class Emitter {
  constructor() { this.p = []; this.v = []; this.s = []; }
  add(p, t, v, life, a, b, c, d) { this.p.push(p.x, p.y, p.z, t); this.v.push(v.x, v.y, v.z, life); this.s.push(a, b, c, d); }
  get count() { return this.p.length / 4; }
  geometry() {
    const g = quad();
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(this.p), 4));
    g.setAttribute('aV', new THREE.InstancedBufferAttribute(new Float32Array(this.v), 4));
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(this.s), 4));
    g.instanceCount = this.count;
    return g;
  }
}

const PREMULT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

function dropletMaterial(uniforms) {
  return shaderMat({
    ...PREMULT, uniforms,
    vertex: /* glsl */`
      attribute vec4 aP,aV,aS;
      uniform float uPhys,uTime,uViewH,uClock;uniform vec4 uOrigin;
      varying vec3 vC;varying float vA;varying vec2 vQ;
      ${ATMOS}
      ${WHALE_LIT}
      void main(){
        float now=uClock>.5?uTime-uOrigin.w:uPhys;
        float age=now-aP.w;
        if(age<0.||age>aV.w){gl_Position=vec4(2.,2.,2.,1.);return;}
        float k=aS.w;vec3 g=vec3(0.,-9.8,0.);
        vec3 term=g/k;float e=exp(-k*age);
        vec3 p=uOrigin.xyz*step(.5,uClock)+aP.xyz+(aV.xyz-term)*(1.-e)/k+term*age;
        vec3 vel=(aV.xyz-term)*e+term;
        float h=aS.z;
        p+=vec3(sin(h*50.+age*3.1),sin(h*23.+age*2.3)*.4,cos(h*91.+age*2.7))*age*.22;
        vec4 c0=viewMatrix*vec4(p,1.),c1=viewMatrix*vec4(p-vel*.021,1.);
        vec3 d=c0.xyz-c1.xyz;
        vec2 dir=length(d.xy)>1e-4?normalize(d.xy):vec2(0.,1.);
        float stretch=min(length(d.xy)*.5,min(aS.x*3.2,.9));
        float dist=max(-c0.z,.3);
        float size=aS.x*(1.+age*.16);
        float minS=dist*1.15/uViewH;
        float thin=1.;if(size<minS){thin=pow(size/minS,1.2);size=minS;}
        vec3 ctr=(c0.xyz+c1.xyz)*.5;
        ctr.xy+=dir*position.x*(size+stretch)+vec2(-dir.y,dir.x)*position.y*size;
        gl_Position=projectionMatrix*vec4(ctr,1.);
        float life=age/aV.w;
        float alpha=smoothstep(0.,.07,age)*(1.-smoothstep(.65,1.,life))*smoothstep(-.9,.15,p.y)*thin;
        alpha*=pow(size/(size+stretch*.8),.55)*smoothstep(.6,3.,dist);
        vec3 amb=vec3(.20,.27,.52)+vec3(.24,.07,.17)*smoothstep(.4,1.,fract(h*7.));
        vec3 lit=amb*.82+whaleLight(p,vec3(0.,1.,0.))*1.05;
        float kind=aS.y;
        if(kind>.5&&kind<1.5)lit+=vec3(.05,.85,1.)*(1.25*(1.-life));
        if(kind>1.5&&kind<2.5)lit+=vec3(1.,.28,.72)*(.9*(1.-life*.7));
        if(kind>2.5&&kind<3.5)lit+=vec3(1.,.64,.24)*.9*(1.-life);
        float tw=pow(.5+.5*sin(uTime*9.+h*90.),18.);
        lit+=vec3(.8,.9,1.)*tw*.32;
        float op=kind>3.5?.20:.80;
        if(kind>3.5)lit=amb*1.05+whaleLight(p,vec3(0.,1.,0.))*.85+vec3(.02,.2,.28);
        vA=alpha*op;
        vC=attenuate(lit,p);
        vQ=position.xy;
      }`,
    fragment: /* glsl */`
      varying vec3 vC;varying float vA;varying vec2 vQ;
      void main(){
        float r=length(vQ);if(r>1.)discard;
        float a=smoothstep(1.,.28,r)*vA;
        vec3 c=vC*(1.+smoothstep(.55,.0,length(vQ-vec2(.2,.25)))*.7);
        gl_FragColor=vec4(c*a,a);
      }`,
  });
}

function mistMaterial(uniforms) {
  return shaderMat({
    ...PREMULT, uniforms,
    vertex: /* glsl */`
      attribute vec4 aP,aV,aS;
      uniform float uPhys,uTime,uClock;uniform vec4 uOrigin;
      varying vec3 vC;varying float vA;varying vec2 vQ;varying vec3 vSeed;varying float vY;
      ${ATMOS}
      ${WHALE_LIT}
      void main(){
        float now=uClock>.5?uTime-uOrigin.w:uPhys;
        float age=now-aP.w;
        if(age<0.||age>aV.w){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 p=uOrigin.xyz*step(.5,uClock)+aP.xyz+aV.xyz*(1.-exp(-1.15*age))/1.15+vec3(-.55,0.,.3)*age;
        p.y-=.17*age*age;p.y=max(p.y,.6);
        float size=aS.x+aS.y*sqrt(age);
        vec4 mv=viewMatrix*vec4(p,1.);
        float a=aS.z*6.28+age*(aS.z-.5)*.5,c=cos(a),s=sin(a);
        mv.xy+=mat2(c,s,-s,c)*position.xy*size;
        gl_Position=projectionMatrix*mv;
        vY=p.y+position.y*size;
        float life=age/aV.w;
        vA=aS.w*smoothstep(0.,.35,age)*pow(1.-life,1.5)*smoothstep(1.5,size*1.3+4.,-mv.z);
        vec3 lit=vec3(.085,.105,.235)+vec3(.12,.035,.09)*fract(aS.z*5.)+whaleLight(p,normalize(vec3(0.,1.,0.)))*.62;
        lit+=mix(vec3(.02,.20,.27),vec3(.12,.05,.30),fract(aS.z*11.))*(1.-life)*.6;
        vC=attenuate(lit,p);
        vQ=position.xy;vSeed=vec3(aS.z,fract(aS.z*13.),age);
      }`,
    fragment: /* glsl */`
      varying vec3 vC;varying float vA;varying vec2 vQ;varying vec3 vSeed;varying float vY;
      uniform sampler2D uNoise;
      void main(){
        float r=length(vQ);if(r>1.)discard;
        float n=texture2D(uNoise,vQ*.23+vSeed.xy+vec2(0.,vSeed.z*.021)).r;
        float n2=texture2D(uNoise,vQ*.61-vSeed.yx*3.-vec2(vSeed.z*.037,0.)).g;
        float d=smoothstep(1.,.15,r)*smoothstep(.30,.82,n*.65+n2*.5);
        float a=d*vA*smoothstep(-.2,2.4,vY);
        float speck=step(.80,n2)*smoothstep(.62,.9,texture2D(uNoise,vQ*2.3+vSeed.xy).a);
        gl_FragColor=vec4(vC*(a*(1.+speck*1.3)),a*.86);
      }`,
  });
}

// torn sheets of water: crowns and walls that rise, thin out into filaments and collapse
function crown(def) {
  const NA = 220, NV = 26, pos = [], idx = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NA; i++) pos.push(i / NA, j / NV, 0);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, shaderMat({
    ...PREMULT, side: THREE.DoubleSide,
    uniforms: { uC: { value: new THREE.Vector4(def.x, def.z, def.ax ?? HEAD.x, def.az ?? HEAD.y) }, uShape: { value: new THREE.Vector4(def.a, def.b, def.out, def.up) }, uT: { value: new THREE.Vector4(def.t, def.seed, def.alpha ?? 1, def.lean ?? .55) } },
    vertex: /* glsl */`
      uniform vec4 uC,uShape,uT;uniform float uPhys;uniform sampler2D uNoise;
      varying vec2 vP;varying vec3 vW;varying vec3 vN;varying float vAge;varying float vH;varying float vArc;
      vec3 sheet(float u,float v,float age){
        float th=u*6.2831853;
        vec2 ct=vec2(cos(th),sin(th));
        float n1=textureLod(uNoise,vec2(u*3.,uT.y),0.).r-.5;
        float n2=textureLod(uNoise,vec2(u*11.+uT.y,uT.y*3.),0.).g-.5;
        float n3=textureLod(uNoise,vec2(u*23.,uT.y*7.+.3),0.).r-.5;
        float lobe=max(.08,.72+n1*1.35+n2*.95);
        float finger=pow(max(0.,n3*1.7+n2*.9),1.6)*.42;
        float grow=(1.-exp(-age*.85))/.85;
        vec2 rad=uShape.xy+uShape.z*grow*(1.+n1*.7);
        vec2 e=ct*rad*(1.+n2*.22);
        vec2 nrm=normalize(ct/max(rad,vec2(.1)));
        float H=uShape.w*(age*1.05-.40*age*age)*lobe;
        H*=1.+finger*smoothstep(.55,1.,v)*.85;
        H=max(H,0.)*(.35+.65*smoothstep(0.,.22,age));
        float lean=pow(v,1.7)*(H*uT.w+age*uShape.z*.32)*(1.+n3*.8);
        e+=nrm*lean;
        float y=pow(v,.82)*H-.45-pow(v,3.)*H*.10*age;
        vec2 ax=uC.zw,pe=vec2(-ax.y,ax.x);
        vec2 w=uC.xy+ax*e.x+pe*e.y;
        w+=vec2(n2,n3)*v*v*age*2.2;
        vec2 cq=vec2(u*19.+uT.y,v*1.7-age*.33);
        vec3 curl=vec3(textureLod(uNoise,cq*.31,0.).r,textureLod(uNoise,cq*.37+.41,0.).g,textureLod(uNoise,cq*.29+.73,0.).r)-.5;
        float turb=v*(1.2+age*2.6)*(.35+.65*v);
        return vec3(w.x,y,w.y)+curl*turb*vec3(2.1,2.5,2.1);
      }
      void main(){
        float age=uPhys-uT.x;
        if(age<0.||age>3.4){gl_Position=vec4(2.,2.,2.,1.);return;}
        float u=position.x,v=position.y;
        vec3 p=sheet(u,v,age),pu=sheet(u+.003,v,age),pv=sheet(u,min(v+.03,1.),age),pv0=sheet(u,max(v-.03,0.),age);
        vN=normalize(cross(pu-p,pv-pv0)+vec3(1e-5));
        vP=vec2(u,v);vW=p;vAge=age;
        vArc=v*max(uShape.w*(age*1.05-.40*age*age),1.);
        vH=uShape.w*(age*1.05-.40*age*age);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragment: /* glsl */`
      varying vec2 vP;varying vec3 vW;varying vec3 vN;varying float vAge;varying float vH;varying float vArc;
      uniform vec4 uC,uShape,uT;uniform sampler2D uNoise;uniform float uTime;uniform samplerCube uEnvCube;
      ${ATMOS}
      ${WHALE_LIT}
      void main(){
        float around=vP.x*(uShape.x+uShape.y+uShape.z*min(vAge,1.6))*3.14159;
        vec2 q=vec2(around,vArc);
        vec2 warp=(texture2D(uNoise,q*.021+uT.y).rg-.5)*3.4;
        float s1=texture2D(uNoise,(q+warp)*vec2(.043,.031)+vec2(uT.y,-vAge*.21)).r;
        float s2=texture2D(uNoise,(q+warp*1.4)*vec2(.131,.094)+vec2(0.,-vAge*.52+uT.y)).g;
        float s3=texture2D(uNoise,(q+warp)*vec2(.39,.27)+vec2(uT.y*3.,-vAge*1.05)).r;
        float dens=s1*.55+s2*.42+s3*.30-.13;
        float tear=.17+vP.y*.23+smoothstep(.35,2.9,vAge)*.37;
        float body=smoothstep(tear,tear+.17,dens);
        float lip=smoothstep(.62,.98,vP.y);
        float drops=step(.80,texture2D(uNoise,q*vec2(.71,.55)-vec2(0.,vAge*1.7)).a)*smoothstep(tear-.12,tear+.05,dens)*lip;
        float a=max(body,drops*.9);
        a*=smoothstep(3.3,1.9,vAge)*smoothstep(0.,.1,vAge)*smoothstep(.2,1.3,vH)*uT.z;
        a*=1.-smoothstep(.92,1.,vP.y)*.7;
        if(a<.004)discard;
        vec3 V=normalize(cameraPosition-vW);
        vec3 N=normalize(vN);if(dot(N,V)<0.)N=-N;
        float F=.04+.96*pow(1.-max(dot(N,V),0.),4.);
        vec3 R=reflect(-V,N);R.y=abs(R.y);
        vec3 refl=textureCube(uEnvCube,R).rgb;
        float foam=smoothstep(tear+.19,tear+.02,dens)*.65+lip*.55+smoothstep(.20,.0,vP.y)*.8+drops;
        vec3 wl=whaleLight(vW,N);
        vec3 water=vec3(.012,.085,.14)+refl*(F*1.1+.10)+wl*.50;
        vec3 white=vec3(.23,.30,.56)+vec3(.20,.06,.15)*s2+wl*1.05;
        vec3 col=mix(water,white,clamp(foam,0.,1.));
        vec3 bio=mix(vec3(.02,.80,.95),vec3(.42,.16,1.),smoothstep(.38,.64,s1));
        col+=bio*(pow(s3,3.)*.55+smoothstep(.16,.0,vP.y)*.45)*exp(-vAge*.55);
        col=applyAtmosphere(col,vW);
        float al=a*(.30+.46*clamp(foam,0.,1.)+F*.2)*(.6+.4*smoothstep(.25,.7,s1));
        gl_FragColor=vec4(col*al,al);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 5;
  return m;
}

export function createSplash(Q, samples, envCube) {
  const r = rng(5150);
  const pose = poseCache();
  const body = samples.filter((s) => s.part === 0), fins = samples.filter((s) => s.part !== 0);
  const pick = () => (r() < 0.74 ? body[r() * body.length | 0] : fins[r() * fins.length | 0]);
  const world = (s, p, out) => { const e = pose(p); return deformPoint(e.sp, e.st, s.p, s.s, s.part, s.span, out).applyMatrix4(e.M); };
  const a = V(0, 0, 0), b = V(0, 0, 0), n = V(0, 0, 0), vel = V(0, 0, 0), v = V(0, 0, 0), pt = V(0, 0, 0);
  const tmp = { p: V(0, 0, 0), s: 0, part: 0, span: 0 };
  const kinematics = (s, p) => {
    world(s, p, a); world(s, p + 0.12, b); vel.subVectors(b, a).divideScalar(0.12);
    tmp.p.copy(s.p).addScaledVector(s.n, 0.7); tmp.s = s.s; tmp.part = s.part; tmp.span = s.span;
    world(tmp, p, n).sub(a).normalize();
  };
  const kindMix = () => { const q = r(); return q < 0.58 ? 0 : q < 0.82 ? 1 : q < 0.95 ? 2 : 3; };
  const drops = new Emitter(), mist = new Emitter();
  const D = Q.particles;
  const axisOut = (pos, p, out) => {
    const e = pose(p), yaw = e.st.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const dx = pos.x - e.st.x, dz = pos.z - e.st.z, al = dx * fx + dz * fz;
    out.set(dx - fx * al, 0, dz - fz * al);
    if (out.lengthSq() < 0.01) out.set(-fz, 0, fx);
    return out.normalize();
  };
  const side = V(0, 0, 0);

  // A — water torn upward where the body punches through the surface
  {
    let made = 0; const want = Math.round(10000 * D);
    for (let i = 0; i < want * 30 && made < want; i++) {
      const p = -1.25 + Math.pow(r(), 1.15) * 4.9, s = pick();
      world(s, p, pt); if (pt.y < -1.4 || pt.y > 1.9) continue;
      kinematics(s, p); if (vel.y < 0.6) continue;
      axisOut(a, p, side);
      const fast = Math.pow(r(), 2);
      v.copy(vel).multiplyScalar(r.range(0.35, 1.02)).addScaledVector(side, r.range(0.5, 5) + fast * 8).add(pt.set(r.range(-1.6, 1.6), r.range(0, 4) + fast * 8, r.range(-1.6, 1.6)));
      a.y = Math.max(a.y, 0.05); a.addScaledVector(side, r.range(0, 0.9));
      const big = r() < 0.07;
      drops.add(a, p + r.range(-0.03, 0.03), v, r.range(1.4, 4.2), big ? r.range(0.24, 0.52) : r.range(0.035, 0.16), big ? 0 : kindMix(), r(), big ? r.range(0.12, 0.25) : r.range(0.22, 0.75));
      if (made % 12 === 0) drops.add(a, p, v.multiplyScalar(0.82), r.range(1.2, 2.6), r.range(0.6, 1.5), 4, r(), 0.55);
      if (made % 75 === 0) mist.add(a, p, v.multiplyScalar(0.55), r.range(2.8, 5.5), r.range(0.8, 2), r.range(1.4, 3.2), r(), r.range(0.1, 0.2));
      made++;
    }
  }
  // B — streams and drips shed from the skin, fins and flukes in flight
  {
    let made = 0; const want = Math.round(13000 * D);
    for (let i = 0; i < want * 5 && made < want; i++) {
      const p = -0.7 + Math.pow(r(), 0.92) * 8.2;
      const s = r() < 0.48 ? fins[r() * fins.length | 0] : body[r() * body.length | 0];
      world(s, p, pt); if (pt.y < 0.8) continue;
      kinematics(s, p);
      // water leaves more readily from undersides, edges and trailing surfaces
      if (n.y > 0.55 && r() < 0.65) continue;
      const run = 1 + r() * 3 | 0;
      for (let k = 0; k < run; k++) {
        v.copy(vel).multiplyScalar(r.range(0.55, 0.93)).addScaledVector(n, r.range(0.15, 1.7)).add(pt.set(r.range(-0.5, 0.5), r.range(-0.6, 0.5), r.range(-0.5, 0.5)));
        world(s, p, a); a.addScaledVector(n, 0.12);
        const t = p + k * 0.035;
        drops.add(a, t, v, r.range(1.1, 3.4), r.range(0.03, 0.12) * (k ? 0.8 : 1.15), kindMix(), r(), r.range(0.12, 0.5));
        made++;
      }
      if (r() < 0.045) drops.add(a, p, v.multiplyScalar(0.92), r.range(0.8, 1.8), r.range(0.35, 0.95), 4, r(), 0.35);
    }
  }
  // C — the impact: walls of water driven out from under the whole flank
  {
    let made = 0; const want = Math.round(14000 * D);
    for (let i = 0; i < want * 12 && made < want; i++) {
      const p = r.range(6.75, 8.35), s = pick();
      world(s, p, pt); if (pt.y < -1.6 || pt.y > 1.8) continue;
      kinematics(s, p);
      axisOut(a, p, side);
      const power = Math.pow(r(), 1.7), sg = r() < 0.12 ? -1 : 1;
      v.copy(side).multiplyScalar(sg * (3.5 + power * 21 + r() * 3)).add(pt.set(r.range(-3, 3), 3 + Math.pow(r(), 1.5) * 20 * (1.15 - power * 0.6), r.range(-3, 3))).addScaledVector(vel, 0.18);
      a.y = Math.max(a.y, 0.05); a.addScaledVector(side, r.range(0, 2.2));
      const big = r() < 0.09;
      drops.add(a, p + r.range(0, 0.12), v, r.range(1.8, 5.2), big ? r.range(0.24, 0.55) : r.range(0.045, 0.2), big ? 0 : kindMix(), r(), big ? r.range(0.1, 0.22) : r.range(0.2, 0.7));
      if (made % 9 === 0) drops.add(a, p, v.multiplyScalar(0.8), r.range(1.4, 3.2), r.range(0.9, 2.2), 4, r(), 0.45);
      if (made % 62 === 0) mist.add(a, p + 0.15, v.multiplyScalar(0.62), r.range(4, 9), r.range(1.8, 4.2), r.range(2.8, 5.8), r(), r.range(0.17, 0.32));
      made++;
    }
    // jets flung from a ragged ellipse around the strike
    const m = Math.round(8000 * D);
    for (let i = 0; i < m; i++) {
      const th = r() * TAU, jet = Math.pow(Math.max(0, Math.sin(th * 7 + Math.sin(th * 3) * 2) * 0.6 + Math.sin(th * 17 + 1) * 0.4), 2);
      const al = Math.cos(th) * r.range(17, 27), ac = Math.sin(th) * r.range(5.5, 9.5);
      a.set(-19.5 + HEAD.x * al - HEAD.y * ac, 0.1, -118.6 + HEAD.y * al + HEAD.x * ac);
      side.set(HEAD.x * Math.cos(th) / 22 - HEAD.y * Math.sin(th) / 8, 0, HEAD.y * Math.cos(th) / 22 + HEAD.x * Math.sin(th) / 8).normalize();
      const sp = r.range(2, 8) + jet * r.range(5, 17);
      v.copy(side).multiplyScalar(sp).add(pt.set(r.range(-1, 1), r.range(3, 10) + jet * r.range(4, 19), r.range(-1, 1)));
      drops.add(a, 7.36 + r() * 0.4, v, r.range(1.6, 4.8), r.range(0.04, 0.22) + (r() < 0.04 ? 0.35 : 0), kindMix(), r(), r.range(0.18, 0.6));
    }
    for (let i = 0; i < Math.round(110 * D); i++) {
      const th = r() * TAU, al = Math.cos(th) * r.range(6, 25), ac = Math.sin(th) * r.range(2, 9);
      a.set(-19.5 + HEAD.x * al - HEAD.y * ac, r.range(0.5, 3), -118.6 + HEAD.y * al + HEAD.x * ac);
      v.set((a.x + 19.5) * r.range(0.15, 0.55), r.range(1.5, 9), (a.z + 118.6) * r.range(0.2, 0.7));
      mist.add(a, 7.4 + r() * 0.8, v.multiplyScalar(1.15), r.range(5, 11), r.range(2.5, 6), r.range(3.4, 7), r(), r.range(0.13, 0.26));
    }
  }
  for (let i = 0; i < Math.round(150 * Math.max(0.5, D)); i++) {
    const al = r.range(-23, 23), ac = r.range(-6, 6) * r();
    a.set(-19.5 + HEAD.x * al - HEAD.y * ac, r.range(0, 2.2), -118.6 + HEAD.y * al + HEAD.x * ac);
    v.set((a.x + 19.5) * r.range(0.05, 0.3) + r.range(-2, 2), r.range(3, 15) * (1 - Math.abs(al) / 34), (a.z + 118.6) * r.range(0.2, 0.9) + r.range(-2, 2));
    mist.add(a, 7.38 + r() * 0.55, v, r.range(2.8, 6), r.range(1.8, 3.4), r.range(2, 4.2), r(), r.range(0.2, 0.38));
  }
  // D — rebound jet, E — fluke strike, F — spout
  const column = (cx, cz, t, count, spread, upLo, upHi, lat, size) => {
    for (let i = 0; i < Math.round(count * D); i++) {
      const th = r() * TAU, d = Math.sqrt(r()) * spread, q = 1 - d / spread * 0.65;
      a.set(cx + Math.cos(th) * d, 0.1, cz + Math.sin(th) * d);
      v.set(Math.cos(th) * r() * lat, r.range(upLo, upHi) * q, Math.sin(th) * r() * lat);
      drops.add(a, t + r() * 0.32, v, r.range(1.6, 4.4), r.range(size[0], size[1]), kindMix(), r(), r.range(0.16, 0.5));
      if (i % 28 === 0) mist.add(a, t + r() * 0.3, v.multiplyScalar(0.55), r.range(3, 6.5), r.range(1, 2.2), r.range(1.2, 2.6), r(), r.range(0.1, 0.2));
    }
  };
  column(-19.5, -118.6, 8.72, 3400, 4.2, 7, 31, 2.6, [0.05, 0.26]);
  column(-8, -122.5, 8.95, 1000, 2.6, 5, 17, 2, [0.04, 0.18]);
  column(5, -127.5, 9.22, 2600, 5.5, 3, 19, 9, [0.045, 0.2]);
  column(3, -126.2, -0.3, 1500, 6, 3, 15, 6, [0.04, 0.18]);
  {
    const e = pose(BLOW_P), top = deformPoint(e.sp, e.st, V(0, 6.4, (0.4 - 0.19) * 56), 0.19, 0, 0, V(0, 0, 0)).applyMatrix4(e.M);
    top.y = Math.max(top.y, 0.5);
    for (let i = 0; i < Math.round(1500 * D); i++) {
      v.set(r.range(-1.8, 1.8) * r(), r.range(7, 21), r.range(-1.8, 1.8) * r());
      drops.add(top, BLOW_P + r() * 0.75, v, r.range(1.2, 3), r.range(0.035, 0.12), r() < 0.8 ? 0 : 1, r(), r.range(0.6, 1.5));
      if (i % 22 === 0) mist.add(top, BLOW_P + r() * 0.8, v.multiplyScalar(0.72), r.range(3, 6), r.range(0.6, 1.4), r.range(1.3, 2.7), r(), r.range(0.15, 0.28));
    }
  }

  const group = new THREE.Group();
  const uni = () => ({ uClock: { value: 0 }, uOrigin: { value: new THREE.Vector4() } });
  const dm = new THREE.Mesh(drops.geometry(), dropletMaterial(uni())); dm.frustumCulled = false; dm.renderOrder = 7;
  const mm = new THREE.Mesh(mist.geometry(), mistMaterial(uni())); mm.frustumCulled = false; mm.renderOrder = 6;
  group.add(mm, dm);
  const crowns = [
    { x: 2.4, z: -126, a: 6, b: 5.5, out: 3.6, up: 13, t: -.32, seed: .13 },
    { x: 4.4, z: -126.6, a: 10, b: 8.5, out: 5.5, up: 8, t: .5, seed: .37, alpha: .8 },
    { x: 4.6, z: -126.7, a: 9, b: 6.5, out: 2.5, up: 11, t: 1.4, seed: .52, alpha: .75, lean: .35 },
    { x: -19.5, z: -118.6, a: 22, b: 7, out: 8.5, up: 25, t: 7.33, seed: .71 },
    { x: -19, z: -118.8, a: 16, b: 4, out: 5, up: 33, t: 7.47, seed: .22, alpha: .9, lean: .3 },
    { x: -20, z: -118.5, a: 27, b: 11, out: 16, up: 12, t: 7.4, seed: .87, lean: .85 },
    { x: -19.5, z: -118.6, a: 2.8, b: 2.8, out: .6, up: 23, t: 8.72, seed: .45, lean: .08 },
    { x: 5, z: -127.5, a: 5.5, b: 4, out: 6.5, up: 13, t: 9.22, seed: .63, alpha: .9 },
  ].map((d) => { const c = crown(d); c.material.uniforms.uEnvCube = { value: envCube }; return c; });
  group.add(...crowns);

  // a reusable spout for unhurried surfacings (driven by wall-clock time)
  const bd = new Emitter(), bm = new Emitter(), o = V(0, 0, 0);
  for (let i = 0; i < Math.round(900 * D); i++) {
    v.set(r.range(-1.6, 1.6) * r(), r.range(7, 19), r.range(-1.6, 1.6) * r());
    bd.add(o, r() * 1.0, v, r.range(1.2, 2.8), r.range(0.035, 0.11), r() < 0.75 ? 0 : 1, r(), r.range(0.6, 1.5));
    if (i % 20 === 0) bm.add(o, r() * 1.0, v.multiplyScalar(0.72), r.range(3, 6), r.range(0.6, 1.3), r.range(1.2, 2.6), r(), r.range(0.14, 0.26));
  }
  const blowU = { uClock: { value: 1 }, uOrigin: { value: new THREE.Vector4(0, -100, 0, -1000) } };
  const b1 = new THREE.Mesh(bd.geometry(), dropletMaterial(blowU)); const b2 = new THREE.Mesh(bm.geometry(), mistMaterial(blowU));
  b1.frustumCulled = b2.frustumCulled = false; b1.renderOrder = 7; b2.renderOrder = 6;
  group.add(b2, b1);

  return {
    group, counts: { drops: drops.count, mist: mist.count },
    setBreachActive(on) { dm.visible = mm.visible = on; for (const c of crowns) c.visible = on; },
    blow(pos, time) { blowU.uOrigin.value.set(pos.x, Math.max(0.3, pos.y), pos.z, time); },
  };
}
