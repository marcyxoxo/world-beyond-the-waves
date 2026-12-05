// The sea: three scales of Gerstner swell + FFT ripple normals, breaking coastal waves and
// swash, impact waves from the whale, a persistent wake/foam field, planar reflections,
// depth-aware refraction, bioluminescent currents and a Snell window from below.
import * as THREE from 'three';
import { TAU, lerp, smooth } from '../core/math.js';
import { U, NOISE, ATMOS, WHALE_LIT, shaderMat } from '../core/glsl.js';
import { SHORE, TERRAIN_TEX, BREACH } from './terrain.js';
import { foamTexture, oceanNormalTexture } from '../core/textures.js';

// [direction deg (0=+x, 90=+z), wavelength m, amplitude m, steepness]
const WAVES = [
  [196, 118, 0.56, 0.55], [222, 74, 0.37, 0.55], [163, 47, 0.235, 0.6],
  [247, 29.5, 0.15, 0.65], [137, 19.4, 0.108, 0.68], [208, 13.2, 0.078, 0.7],
  [281, 9.1, 0.053, 0.7], [108, 6.7, 0.037, 0.65], [186, 4.6, 0.024, 0.6], [236, 3.2, 0.015, 0.55], [152, 38, 0.10, 0.4], [260, 90, 0.2, 0.4],
].map(([deg, L, A, Q], i) => {
  const a = deg * Math.PI / 180, k = TAU / L;
  return { dx: Math.cos(a), dz: Math.sin(a), k, A, Q, w: Math.sqrt(9.81 * k) * 0.9, phase: (i * 2.399) % TAU, L };
});

export function waveHeight(x, z, t) {
  let px = x, pz = z, y = 0;
  for (let it = 0; it < 3; it++) {
    let ox = 0, oz = 0; y = 0;
    for (const w of WAVES) {
      const th = w.k * (w.dx * px + w.dz * pz) - w.w * t + w.phase;
      const s = Math.sin(th); ox -= w.dx * w.Q * w.A * s; oz -= w.dz * w.Q * w.A * s; y += w.A * Math.cos(th);
    }
    px = x - ox; pz = z - oz;
  }
  return y;
}

const NE = 8;
const WAVE_GLSL = /* glsl */`
#define NW 12
#define NE ${NE}
uniform vec4 uWaveA[NW];
uniform vec4 uWaveB[NW];
uniform vec4 uEv[NE];
uniform vec4 uEvB[NE];
uniform vec4 uBulge;
uniform float uPhys;
uniform float uTime;
uniform sampler2D uTerrain;
uniform vec4 uTerrRect;
${SHORE}
vec2 terrainAt(vec2 p){
  vec2 uv=(p-uTerrRect.xy)/uTerrRect.zw;
  if(uv.x<=0.||uv.y<=0.||uv.x>=1.||uv.y>=1.)return vec2(-90.,-400.);
  return textureLod(uTerrain,uv,0.).rg;
}
float waveAtt(float sd){return mix(.10,1.,smoothstep(-2.,58.,-sd));}
float eventH(vec2 p,out float foam){
  float h=0.;foam=0.;
  for(int i=0;i<NE;i++){
    vec4 E=uEv[i];if(E.w<=0.)continue;
    float age=uPhys-E.z;if(age<0.||age>46.)continue;
    vec2 d=p-E.xy;vec4 B=uEvB[i];
    if(B.x<1.5){
      vec2 ax=B.yz;float a=dot(d,ax),b=dot(d,vec2(-ax.y,ax.x));
      float st=mix(2.25,1.05,smoothstep(0.,8.,age));
      d=vec2(a/st,b*1.08);
    }
    float r=length(d);if(r>300.)continue;
    float s=E.w;
    if(B.x<1.5){
      float ang=atan(d.y,d.x);
      float rough=texture2D(uNoise,vec2(ang*.955,r*.012-age*.02)).r-.5;
      float front=7.+13.5*age+rough*5.;
      float fx=(r-front)/(3.6+age*1.25);
      float dec=exp(-age/10.)/(1.+r/62.);
      h+=s*3.5*exp(-fx*fx)*dec*smoothstep(0.,.55,age)*(1.+rough*.8);
      float behind=front-r;
      if(behind>0.)h+=s*1.25*sin(behind*.86+rough*3.)*exp(-behind/27.)*smoothstep(0.,7.,behind)*dec;
      h-=s*4.4*exp(-r*r/150.)*smoothstep(0.,.2,age)*exp(-age*1.45)*B.x;
      float t2=(age-1.55)/.55;h+=s*4.4*exp(-r*r/48.)*exp(-t2*t2)*B.x;
      float R=(9.+27.*(1.-exp(-age/3.4))+age*.5)*(1.+rough*.7);
      foam+=s*smoothstep(R,R*.30,r)*exp(-age/12.5)*smoothstep(0.,.32,age)*1.55;
      foam+=s*exp(-fx*fx*2.2)*exp(-age/3.8)*.7*smoothstep(0.,.45,age);
    }else{
      float front=9.*age,behind=front-r;
      if(behind>-3.)h+=s*.6*sin(behind*1.25)*exp(-abs(behind)/8.)*exp(-age/7.)/(1.+r/34.);
      foam+=s*exp(-r*r/(30.+age*40.))*exp(-age/5.)*.45;
    }
  }
  return h;
}
float bulgeH(vec2 p){
  if(uBulge.z<=0.)return 0.;
  vec2 d=p-uBulge.xy;float r2=dot(d,d)/(uBulge.w*uBulge.w);if(r2>7.)return 0.;
  float n=texture2D(uNoise,p*.021+vec2(uTime*.11,-uTime*.083)).g-.5;
  float n2=texture2D(uNoise,p*.058-vec2(uTime*.19,uTime*.14)).r-.5;
  return uBulge.z*exp(-r2)*(1.+n*1.5)+n2*uBulge.z*1.1*exp(-r2*.55);
}
float shoreLift(vec2 p,float sd){
  if(sd<-54.)return 0.;
  float h=shoreCrest(p,min(sd,1.),uTime)*.62;
  if(sd>-14.)h+=swashReach(p,uTime)*.070*smoothstep(-14.,-1.,sd);
  return h;
}
`;

function gridGeometry(rings, segs) {
  const radii = [0];
  let r = 0;
  for (let i = 0; i < rings; i++) { r += Math.max(0.42, r * (rings > 220 ? 0.029 : 0.040)); radii.push(r); }
  radii.push(r * 1.8, 9000, 26000);
  const n = radii.length;
  const pos = new Float32Array(n * (segs + 1) * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j <= segs; j++) {
    const a = (j / segs) * TAU, k = (i * (segs + 1) + j) * 3;
    pos[k] = radii[i]; pos[k + 1] = a; pos[k + 2] = 0;
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

class WakeField {
  constructor(size) {
    this.size = 820; this.res = size;
    this.min = new THREE.Vector2(BREACH.x - this.size / 2 + 20, BREACH.z - this.size / 2 + 20);
    const opt = { type: THREE.HalfFloatType, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(size, size, opt); this.b = new THREE.WebGLRenderTarget(size, size, opt);
    this.cam = new THREE.Camera();
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.decay = new THREE.ShaderMaterial({
      uniforms: { uPrev: { value: null }, uDt: { value: 0.016 }, uTx: { value: 1 / size } }, depthTest: false,
      vertexShader: 'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 vUv;uniform sampler2D uPrev;uniform float uDt,uTx;void main(){
        vec4 c=texture2D(uPrev,vUv);
        vec4 n=(texture2D(uPrev,vUv+vec2(uTx,0.))+texture2D(uPrev,vUv-vec2(uTx,0.))+texture2D(uPrev,vUv+vec2(0.,uTx))+texture2D(uPrev,vUv-vec2(0.,uTx)))*.25;
        c=mix(c,n,min(uDt*5.,.6));
        gl_FragColor=vec4(min(c.r,1.7)*exp(-uDt/7.5),min(c.g,2.)*exp(-uDt/5.5),0.,1.);}`,
    });
    this.decayScene = new THREE.Scene();
    const dm = new THREE.Mesh(tri, this.decay); dm.frustumCulled = false; this.decayScene.add(dm);
    const MAX = 1200; this.max = MAX;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3); this.par = new Float32Array(MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aPar', new THREE.BufferAttribute(this.par, 3).setUsage(THREE.DynamicDrawUsage));
    this.splat = new THREE.ShaderMaterial({
      uniforms: { uMin: { value: this.min }, uSize: { value: this.size }, uRes: { value: size }, uDt: { value: 0.016 } },
      depthTest: false, transparent: true, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aPar;uniform vec2 uMin;uniform float uSize,uRes,uDt;varying vec2 vI;void main(){
        vec2 uv=(position.xy-uMin)/uSize;gl_Position=vec4(uv*2.-1.,0.,1.);gl_PointSize=clamp(aPar.x*2.*uRes/uSize,1.,200.);vI=aPar.yz*uDt;}`,
      fragmentShader: `varying vec2 vI;void main(){float r=length(gl_PointCoord*2.-1.);float a=smoothstep(1.,0.,r);gl_FragColor=vec4(vI*a,0.,1.);}`,
    });
    this.points = new THREE.Points(g, this.splat); this.points.frustumCulled = false;
    this.splatScene = new THREE.Scene(); this.splatScene.add(this.points);
    this.n = 0;
  }
  add(x, z, radius, foam, glow) {
    if (this.n >= this.max) return;
    const i = this.n++ * 3;
    this.pos[i] = x; this.pos[i + 1] = z; this.pos[i + 2] = 0;
    this.par[i] = radius; this.par[i + 1] = foam; this.par[i + 2] = glow;
  }
  step(r, dt) {
    this.decay.uniforms.uPrev.value = this.a.texture; this.decay.uniforms.uDt.value = dt;
    r.setRenderTarget(this.b); r.render(this.decayScene, this.cam);
    if (this.n) {
      const g = this.points.geometry;
      g.attributes.position.needsUpdate = true; g.attributes.aPar.needsUpdate = true; g.setDrawRange(0, this.n);
      this.splat.uniforms.uDt.value = dt;
      r.autoClear = false; r.render(this.splatScene, this.cam); r.autoClear = true;
    }
    r.setRenderTarget(null);
    [this.a, this.b] = [this.b, this.a];
    this.n = 0;
  }
  clear(r) {
    const c = r.getClearColor(new THREE.Color()), al = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    for (const t of [this.a, this.b]) { r.setRenderTarget(t); r.clear(); }
    r.setRenderTarget(null); r.setClearColor(c, al);
  }
}

export function createOcean(renderer, Q, terrainTex, envCube) {
  const wake = new WakeField(Q.wake);
  wake.clear(renderer);
  const waveA = WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.A));
  const waveB = WAVES.map((w) => new THREE.Vector4(w.w, w.Q, w.phase, w.L));
  const events = Array.from({ length: NE }, () => new THREE.Vector4(0, 0, -999, 0));
  const eventsB = Array.from({ length: NE }, () => new THREE.Vector4(2, 1, 0, 0));
  const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const T = TERRAIN_TEX;
  const uniforms = {
    uWaveA: { value: waveA }, uWaveB: { value: waveB }, uEv: { value: events }, uEvB: { value: eventsB }, uBulge: { value: new THREE.Vector4() },
    uTerrain: { value: terrainTex }, uTerrRect: { value: new THREE.Vector4(T.minX, T.minZ, T.sizeX, T.sizeZ) },
    uDetail: { value: oceanNormalTexture(256) }, uFoam: { value: foamTexture(Q.foam) }, uEnvCube: { value: envCube },
    uWake: { value: wake.a.texture }, uWakeRect: { value: new THREE.Vector4(wake.min.x, wake.min.y, wake.size, wake.size) },
    uRefl: { value: reflRT.texture }, uReflM: { value: new THREE.Matrix4() },
    uScene: { value: null }, uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.5 }, uFar: { value: 30000 }, uPix: { value: 0.001 }, uCenter: { value: new THREE.Vector3() },
    uInvViewProj: { value: new THREE.Matrix4() },
  };

  const material = shaderMat({
    uniforms, side: THREE.DoubleSide,
    vertex: /* glsl */`
      uniform vec3 uCenter;
      varying vec3 vWorld;varying vec2 vBase;varying float vViewZ;
      ${WAVE_GLSL}
      void main(){
        float r=position.x;
        vec2 p=uCenter.xz+r*vec2(cos(position.y),sin(position.y));
        float spacing=max(.42,r*.036);
        vec2 ter=terrainAt(p);
        float att=waveAtt(ter.g);
        vec3 o=vec3(0.);
        for(int i=0;i<NW;i++){
          vec4 A=uWaveA[i],B=uWaveB[i];
          float f=smoothstep(2.1*spacing,4.2*spacing,B.w);if(f<=0.)continue;
          float amp=A.w*f*att,th=A.z*dot(A.xy,p)-B.x*uTime+B.z;
          o.xz-=A.xy*B.y*amp*sin(th);o.y+=amp*cos(th);
        }
        float fm;
        o.y+=eventH(p,fm)*step(spacing,6.)+bulgeH(p)+shoreLift(p,ter.g);
        vec3 w=vec3(p.x+o.x,o.y,p.y+o.z);
        vWorld=w;vBase=p;
        vec4 mv=viewMatrix*vec4(w,1.);vViewZ=-mv.z;
        gl_Position=projectionMatrix*mv;
      }`,
    fragment: /* glsl */`
      precision highp float;
      varying vec3 vWorld;varying vec2 vBase;varying float vViewZ;
      uniform sampler2D uDetail,uFoam,uWake,uRefl,uScene,uDepth;
      uniform samplerCube uEnvCube;
      uniform vec4 uWakeRect,uPulse;uniform mat4 uReflM,uInvViewProj;
      uniform vec2 uRes;uniform float uNear,uFar,uPix;
      uniform vec3 uPlanetDir;
      ${NOISE}
      ${ATMOS}
      ${WHALE_LIT}
      ${WAVE_GLSL}
      float linZ(float d){return (uNear*uFar)/(uFar-d*(uFar-uNear));}
      vec2 slopeAt(vec2 uv){return (texture2D(uDetail,uv).rg-.5)*4.76;}
      vec2 detailSlope(vec2 p,float dist,float calm){
        float t=uTime;
        vec2 s=slopeAt(p/101.+t*vec2(-.0075,.0031))*.045;
        s+=slopeAt(mat2(.8,.6,-.6,.8)*p/33.+t*vec2(-.019,-.008))*.062*calm;
        s+=slopeAt(mat2(.6,-.8,.8,.6)*p/12.3+t*vec2(-.036,.027))*.070*calm;
        s+=slopeAt(mat2(.28,.96,-.96,.28)*p/4.1+t*vec2(.071,-.049))*.060*calm*smoothstep(190.,35.,dist);
        s+=slopeAt(p/1.37-t*vec2(.13,.09))*.032*calm*smoothstep(55.,8.,dist);
        return s;
      }
      vec3 bioColor(vec2 q){return mix(vec3(.012,.60,.72),vec3(.26,.075,.95),smoothstep(.41,.63,texture2D(uNoise,q*.0017+.2).r));}
      vec3 currents(vec2 q,float dist,float sd,float stir){
        float t=uTime;
        vec2 w=texture2D(uNoise,q*.0039+t*.0011).rg;
        float r1=1.-abs(texture2D(uNoise,q*.0092+w*.85-t*.0017).r*2.-1.);
        float r2=1.-abs(texture2D(uNoise,q*.0247+w*1.65+t*.0024).g*2.-1.);
        float patchy=smoothstep(.49,.70,texture2D(uNoise,q*.0029+.37).g);
        float flow=.5+.5*sin(q.x*.083+q.y*.057-t*.85+w.x*23.);
        float cur=(pow(r1,17.)*.85+pow(r2,24.)*.55*r1)*patchy*(.35+.9*flow);
        vec3 col=bioColor(q)*cur*.34;
        float near=1.-smoothstep(45.,170.,dist);
        if(near>0.){
          vec2 g=q*1.7+w*3.;vec2 c=floor(g);float h=hash12(c);
          vec2 f=fract(g)-.5-(hash22(c)-.5)*.55;
          float tw=pow(.5+.5*sin(t*(1.1+h*2.3)+h*53.),3.);
          float shore=smoothstep(-34.,-3.,sd);
          float gate=.992-patchy*.022-shore*.045-stir*.17;
          col+=mix(vec3(.06,.9,.95),vec3(.55,.3,1.),step(.996,h))*step(gate,h)*smoothstep(.17,0.,length(f))*tw*near*(1.4+stir*1.6);
        }
        float age=t-uPulse.z;
        if(age>0.&&age<14.){
          float d=distance(q,uPulse.xy),x=(d-age*42.)/(7.+age*2.);
          float ring=exp(-x*x)*exp(-age/4.5)*uPulse.w;
          col+=bioColor(q+age*9.)*ring*(.07+cur*3.5+pow(r2,9.)*.7);
        }
        return col;
      }
      void main(){
        vec3 P=vWorld;vec3 toCam=cameraPosition-P;float dist=length(toCam);vec3 V=toCam/dist;
        vec2 ter=terrainAt(vBase);float sd=ter.g;
        float att=waveAtt(sd);
        float pix=dist*uPix/max(abs(V.y),.22);
        vec3 dx=vec3(1.,0.,0.),dz=vec3(0.,0.,1.);
        for(int i=0;i<NW;i++){
          vec4 A=uWaveA[i],B=uWaveB[i];
          float f=smoothstep(1.1*pix,3.6*pix,B.w);if(f<=0.)continue;
          float amp=A.w*f*att,th=A.z*dot(A.xy,vBase)-B.x*uTime+B.z,wa=A.z*amp,c=cos(th),s=sin(th);
          dx+=vec3(-A.x*A.x*B.y*wa*c,-A.x*wa*s,-A.x*A.y*B.y*wa*c);
          dz+=vec3(-A.x*A.y*B.y*wa*c,-A.y*wa*s,-A.y*A.y*B.y*wa*c);
        }
        vec3 nw=cross(dz,dx);
        float J=dx.x*dz.z-dx.z*dz.x;
        vec2 slope=-nw.xz/max(nw.y,.2);
        float ef0,ef1,ef2;float e=.5+min(pix,3.)*.6;
        float h0=eventH(vBase,ef0)+bulgeH(vBase)+shoreLift(vBase,sd);
        vec2 tx=terrainAt(vBase+vec2(e,0.)),tz=terrainAt(vBase+vec2(0.,e));
        float hx=eventH(vBase+vec2(e,0.),ef1)+bulgeH(vBase+vec2(e,0.))+shoreLift(vBase+vec2(e,0.),tx.g);
        float hz=eventH(vBase+vec2(0.,e),ef2)+bulgeH(vBase+vec2(0.,e))+shoreLift(vBase+vec2(0.,e),tz.g);
        slope+=vec2(hx-h0,hz-h0)/e;
        vec2 wuv=(P.xz-uWakeRect.xy)/uWakeRect.zw;
        vec2 wk=vec2(0.);
        if(wuv.x>0.&&wuv.y>0.&&wuv.x<1.&&wuv.y<1.){
          wk=texture2D(uWake,wuv).rg;
          float wx=texture2D(uWake,wuv+vec2(1.6/uWakeRect.z,0.)).r,wz=texture2D(uWake,wuv+vec2(0.,1.6/uWakeRect.w)).r;
          slope+=vec2(wx-wk.r,wz-wk.r)*.32;
        }
        float gust=texture2D(uNoise,P.xz*.00115+uTime*vec2(-.0015,.0008)).r;
        float calm=(.52+1.15*smoothstep(.34,.7,gust))*mix(.62,1.,smoothstep(-1.,30.,-sd))*(1.+min(ef0,1.)*1.4+wk.r*.8);
        slope+=detailSlope(P.xz,dist,calm);
        vec3 N=normalize(vec3(-slope.x,1.,-slope.y));

        vec2 suv=gl_FragCoord.xy/uRes;
        bool under=!gl_FrontFacing;
        if(under){
          vec3 Nd=-N,I=-V;
          vec3 Tr=refract(I,Nd,1.333);
          vec3 Rr=reflect(I,Nd);
          vec3 inner=waterInscatter(-9.,Rr.y)*1.15;
          inner+=currents(P.xz,dist*2.6+34.,sd,wk.g)*.55;
          float F=1.;vec3 outC=vec3(0.);bool obj=false;
          if(dot(Tr,Tr)>.001){
            float ct=clamp(dot(Tr,N),0.,1.);
            F=.02+.98*pow(1.-ct,5.);
            F=mix(F,1.,smoothstep(.22,0.,ct));
            outC=textureCube(uEnvCube,Tr).rgb*1.25+vec3(.004,.02,.03);
            vec2 uv2=clamp(suv+(viewMatrix*vec4(N-vec3(0.,1.,0.),0.)).xy*.09,.001,.999);
            float d2=texture2D(uDepth,uv2).r;
            if(d2<.9999999&&linZ(d2)>vViewZ+.4){
              vec4 wp=uInvViewProj*vec4(uv2*2.-1.,d2*2.-1.,1.);
              if(wp.y/wp.w>.2){outC=texture2D(uScene,uv2).rgb;obj=true;}
            }
          }
          float fm=clamp(ef0+wk.r,0.,1.);
          vec3 lace=texture2D(uFoam,P.xz*.07).rgb;
          float fmask=smoothstep(.25,.8,lace.r*.8+lace.b*.4)*fm;
          vec3 col;
          if(obj)col=outC*(1.-F)*(1.-fmask*.6)+applyAtmosphere(inner*F,P);
          else col=applyAtmosphere(mix(outC,inner,F)*(1.-fmask*.55),P);
          col+=attenuate((bioColor(P.xz)*wk.g*.22+vec3(.02,.07,.1)*fmask),P);
          gl_FragColor=vec4(col,1.);return;
        }

        float NoV=max(dot(N,V),.015);
        float F=.021+.979*pow(1.-NoV,5.);
        // planar reflection, stretched vertically as the sea roughens with distance
        vec4 q=uReflM*vec4(P.x,0.,P.z,1.);
        vec2 ruv=q.xy/q.w;
        vec3 nv=(viewMatrix*vec4(N.x,0.,N.z,0.)).xyz;
        float fall=1./(1.+dist*.0021);
        ruv+=vec2(nv.x*.075,(nv.y-nv.z*.35)*.12)*(.35+.65*fall);
        float lod=clamp(log2(dist/140.+1.)*1.05,0.,3.2);
        float spread=.0035+.019*smoothstep(10.,420.,dist)*calm*.7;
        vec3 refl=vec3(0.);float ws=0.;
        float jit=hash12(gl_FragCoord.xy)-.5;
        for(int i=-2;i<=2;i++){
          float fi=float(i)+jit*.7;float w=exp(-fi*fi*.42);
          vec2 u=clamp(ruv+vec2(nv.x*fi*.004,fi*spread),.0015,.9985);
          refl+=textureLod(uRefl,u,lod).rgb*w;ws+=w;
        }
        refl/=ws;
        // refraction through the surface
        float sz=linZ(texture2D(uDepth,suv).r);
        float thick=max(sz-vViewZ,0.);
        vec2 off=nv.xy*.045*clamp(thick*.22,0.,1.)*(.3+.7/(1.+dist*.012));
        vec2 uv2=clamp(suv+off,.001,.999);
        float sz2=linZ(texture2D(uDepth,uv2).r);
        if(sz2<vViewZ+.05){uv2=suv;sz2=sz;}
        vec3 refr=texture2D(uScene,uv2).rgb;
        float path=max(sz2-vViewZ,0.);
        float vert=max(P.y-ter.r,0.);
        refr=mix(refr,vec3(.003,.065,.088),(1.-exp(-min(path,60.)*.16))*.42*smoothstep(-130.,-4.,-vert*4.));
        refr*=1.-.12*smoothstep(0.,3.,path);

        vec3 R=reflect(-V,N);R.y=abs(R.y);
        vec3 sunLow=normalize(vec3(uSunDir.x,.075,uSunDir.z));
        vec3 glint=vec3(2.6,.72,.30)*pow(max(dot(R,sunLow),0.),420.)*1.5+vec3(1.5,.28,1.05)*pow(max(dot(R,uPlanetDir),0.),620.)*1.9;
        glint*=smoothstep(.0,.45,F+.1);
        vec3 sunH=normalize(vec3(uSunDir.x,0.,uSunDir.z));
        float sss=pow(clamp(dot(-V,sunH)*.5+.5,0.,1.),3.5)*clamp(P.y*.75+.22,0.,1.2)*(1.-NoV*.7);
        vec3 sub=vec3(.004,.095,.115)*sss*smoothstep(500.,60.,dist);
        sub+=vec3(.0016,.0105,.022)*(1.-F);
        vec2 par=P.xz-V.xz/max(V.y,.28)*2.1;
        sub+=currents(par,dist,sd,wk.g)*(1.-F*.6);
        sub+=bioColor(P.xz)*wk.g*.16*(.4+texture2D(uNoise,P.xz*.07+uTime*.05).g);

        // whale light: glow from below, glints from above
        vec3 wl=vec3(0.);
        for(int i=0;i<4;i++){
          vec3 L=uWLPos[i].xyz,C=uWLCol[i];
          if(dot(C,C)<1e-5)continue;
          if(L.y<0.){
            vec2 hd=par-L.xz;float k=exp(-dot(hd,hd)/(105.-L.y*6.))*exp(L.y*.044);
            wl+=C*k*.78*(.65+.7*texture2D(uNoise,par*.045+uTime*.03).r)*(1.-F*.72);
          }else{
            vec3 d=L-P;float r2=dot(d,d);vec3 l=d*inversesqrt(r2);
            wl+=C*(pow(max(dot(R,l),0.),38.)*(1500./(r2+500.))*1.3*(F*3.+.12)+22./(r2+210.)*.10);
          }
        }

        // foam
        float crestC=shoreCrest(vBase,min(sd,1.),uTime);
        float shoreF=smoothstep(.42,.98,crestC)*smoothstep(-44.,-14.,sd)*1.0+smoothstep(-21.,-1.5,sd)*.40;
        float edgeF=smoothstep(.34,.015,vert)*step(-24.,sd)*.95;
        float capF=smoothstep(.60,.22,J)*.62*smoothstep(700.,90.,dist);
        float amount=clamp(shoreF+edgeF+capF+ef0+wk.r*.74,0.,1.35);
        float mask=0.,bubbles=0.,grain=.5;
        if(amount>.002){
          vec2 flow=texture2D(uNoise,P.xz*.017).rg-.5;
          vec4 a=texture2D(uFoam,P.xz*.062+flow*.16+uTime*vec2(.006,.002));
          vec4 b=texture2D(uFoam,P.xz*.171-flow*.11-uTime*vec2(.004,.011));
          float lace=a.r*.66+b.r*.30+a.b*.30-.08;
          mask=smoothstep(1.02-amount*.92,1.34-amount*.80,lace+.06);
          vec4 c3=texture2D(uFoam,P.xz*.39+flow*.2+uTime*vec2(-.012,.007));
          grain=smoothstep(.2,.9,lace*.7+c3.r*.55);
          mask=max(mask,smoothstep(.85,1.35,amount)*smoothstep(.12,.72,b.g*.55+c3.r*.6+lace*.25));
          // broad torn patches that survive distance, so churned water never reads as a flat disc
          float big=texture2D(uNoise,P.xz*.027+flow*.55+uTime*.0021).r, big2=texture2D(uNoise,P.xz*.081-flow*.4).g;
          float patchy=smoothstep(.34,.68,big*.62+big2*.52);
          mask*=mix(1.,.08+1.08*patchy,clamp((wk.r+ef0)*2.2,0.,1.)*(1.-clamp(shoreF*2.,0.,1.)));
          bubbles=b.g*b.a;
        }
        float shoreGlow=(shoreF*1.05+edgeF*1.1)*smoothstep(-40.,-2.,sd);
        vec3 foamBase=vec3(.092,.158,.29)+refl*.16+whaleLight(P,N)*.62;
        vec3 shoreHue=mix(vec3(.018,.86,.74),vec3(.03,.42,1.05),smoothstep(.35,.66,texture2D(uNoise,P.xz*.0071).g));
        vec3 foamCol=foamBase*(.45+1.05*grain)+shoreHue*shoreGlow*(.24+.5*grain+bubbles*1.15)+mix(bioColor(P.xz),vec3(.012,.60,.72),.6)*(wk.g*.44+clamp(ef0,0.,1.)*.12)+vec3(.05,.07,.12)*clamp(ef0+wk.r,0.,1.);

        float haze=1.-exp(-dist*.00046*exp(-0.));
        vec3 ac=airHaze(vec3(-V.x,max(-V.y,0.),-V.z));
        vec3 surf=mix(refl*vec3(.90,.94,1.)+glint,ac,haze)*F;
        vec3 col=refr*(1.-F)+surf+mix(sub+wl,vec3(0.),haze);
        col=mix(col,mix(foamCol,ac,haze),clamp(mask*min(amount*1.15,1.),0.,.95));
        col+=shoreHue*mask*shoreGlow*.12*grain;
        if(wk.g>.004){
          // excited plankton riding on the skin of the sea
          vec2 q2=P.xz+(texture2D(uNoise,P.xz*.031).rg-.5)*7.;
          float veil=texture2D(uNoise,q2*.058+uTime*.012).r, fleck=texture2D(uNoise,q2*.31-uTime*.018).g;
          col+=bioColor(P.xz)*min(wk.g,1.6)*(.035+.17*smoothstep(.5,.74,veil)+.42*smoothstep(.66,.84,fleck)*veil)*(1.-haze)*(1.-mask*.7);
        }
        if(uBulge.z>.02){
          // the sea lights up where she is about to break through
          float bh=bulgeH(vBase);
          if(bh>.02){
            vec2 bd=(P.xz-uBulge.xy)/uBulge.w;float core=exp(-dot(bd,bd)*.9);
            float net=1.-abs(texture2D(uNoise,P.xz*.047+uTime*vec2(.021,-.013)).r*2.-1.);
            float net2=1.-abs(texture2D(uNoise,P.xz*.113-uTime*vec2(.018,.024)).g*2.-1.);
            float fleck=smoothstep(.68,.86,texture2D(uNoise,P.xz*.36+uTime*.03).g);
            col+=bioColor(P.xz)*core*min(uBulge.z,1.8)*(.05+.33*pow(net,9.)+.24*pow(net2,12.)+.3*fleck)*(1.-haze)*(1.-mask*.6);
          }
        }
        col+=whaleScatter(cameraPosition,-V,dist,0.);
        // soften the waterline against sand and rock
        float soft=smoothstep(.0,.2,vert+mask*.07);
        if(sd>-26.) col=mix(texture2D(uScene,suv).rgb,col,soft);
        gl_FragColor=vec4(col,1.);
      }`,
  });

  const mesh = new THREE.Mesh(gridGeometry(Q.oceanRings, Q.oceanSegs), material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);

  // ---- planar reflection camera (oblique near plane clips everything under water)
  const vcam = new THREE.PerspectiveCamera();
  const camPos = new THREE.Vector3(), dir = new THREE.Vector3(), target = new THREE.Vector3(), upv = new THREE.Vector3();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4();
  function reflectionCamera(camera) {
    camera.getWorldPosition(camPos); camera.getWorldDirection(dir);
    vcam.position.set(camPos.x, -camPos.y, camPos.z);
    target.copy(camPos).addScaledVector(dir, 10); target.y = -target.y;
    upv.set(0, 1, 0).applyQuaternion(camera.quaternion); upv.y = -upv.y;
    vcam.up.copy(upv); vcam.lookAt(target);
    vcam.near = camera.near; vcam.far = camera.far;
    vcam.updateMatrixWorld();
    vcam.projectionMatrix.copy(camera.projectionMatrix);
    vcam.userData.skyProjection = vcam.userData.skyProjection || new THREE.Matrix4();
    vcam.userData.skyProjection.copy(camera.projectionMatrix);
    uniforms.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    plane.set(new THREE.Vector3(0, 1, 0), 0.35).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = vcam.projectionMatrix.elements;
    qv.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(qv));
    p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
    vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
    return vcam;
  }

  let evHead = 0;
  return {
    scene, mesh, material, uniforms, wake, reflRT, reflectionCamera, events, eventsB,
    clearEvents() { for (const e of events) e.set(0, 0, -999, 0); evHead = 0; },
    addEvent(x, z, t0, strength, type, ax = 1, az = 0) {
      const i = evHead++ % NE; events[i].set(x, z, t0, strength); eventsB[i].set(type, ax, az, 0);
    },
    setBulge(x, z, h, r) { uniforms.uBulge.value.set(x, z, h, r); },
    update(camera) {
      camera.getWorldPosition(uniforms.uCenter.value);
      uniforms.uWake.value = wake.a.texture;
      uniforms.uNear.value = camera.near; uniforms.uFar.value = camera.far;
      uniforms.uInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      uniforms.uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, uniforms.uRes.value.y);
    },
  };
}
