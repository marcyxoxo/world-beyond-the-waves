// Twilight sky: baked nebula dome, live cloud banks and aurora, stars, two moons and a
// ringed gas giant with banded atmosphere, banded translucent rings and mutual shadows.
import * as THREE from 'three';
import { rng, clamp, noise2 } from '../core/math.js';
import { U, SKY, NOISE, ATMOS, shaderMat, dirFrom } from '../core/glsl.js';

const DIST = 1000;
const PLANET_R = DIST * Math.sin(11.2 * Math.PI / 180);
const RING_IN = PLANET_R * 1.28, RING_OUT = PLANET_R * 2.42;

const CLOUDS = /* glsl */`
uniform sampler2D uNoise;
uniform float uTime;
// two billowed banks hugging the horizon with a sun-facing lit edge, plus high wisps
float bankDensity(vec2 p,float seed){
  float a=texture2D(uNoise,p*vec2(1.,1.)+seed).r;
  float b=texture2D(uNoise,p*vec2(2.7,2.4)+seed*1.7).g;
  float w=1.-texture2D(uNoise,p*vec2(1.9,2.1)+seed*.3).b;
  return a*.55+b*.28+w*.30-.08;
}
vec4 cloudLayer(vec3 d){
  float az=atan(d.x,-d.z)/6.2831853;
  vec3 acc=vec3(0.);float alpha=0.;
  float sunS=max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz)),0.);
  vec2 toSun=vec2(atan(uSunDir.x,-uSunDir.z)/6.2831853-az,0.);
  toSun.x-=floor(toSun.x+.5);
  for(int i=0;i<2;i++){
    float fi=float(i);
    float top=i==0?.165:.085;
    float base=i==0?.028:.006;
    float env=smoothstep(base,base+.018,d.y)*smoothstep(top,base+.025,d.y);
    if(env<=0.)continue;
    vec2 p=vec2(az*(3.+fi*2.)+uTime*(.00045+fi*.0002),d.y*(5.2+fi*4.));
    float dn=bankDensity(p,.13+fi*.41);
    float th=.60+smoothstep(base,top,d.y)*.20;
    float m=smoothstep(th,th+.13,dn)*env;
    if(m<=0.)continue;
    float up=bankDensity(p+vec2(sign(toSun.x)*.012,-.045),.13+fi*.41);
    float lit=clamp((dn-up)*5.5+.16,0.,1.);
    vec3 body=mix(vec3(.030,.016,.072),vec3(.085,.028,.125),sunS);
    vec3 rim=mix(vec3(.30,.075,.40),vec3(1.30,.34,.20),pow(sunS,2.2));
    vec3 c=mix(body,rim,lit*(.55+.45*sunS));
    c+=vec3(.55,.08,.28)*smoothstep(.07,.012,d.y)*(.25+.75*sunS)*.55;
    float a=m*(i==0?.80:.92);
    acc=acc*(1.-a)+c*a;alpha=alpha*(1.-a)+a;
  }
  if(d.y>.05){
    vec2 q=d.xz/(d.y+.16);
    q=mat2(.86,.5,-.5,.86)*q;
    float w=texture2D(uNoise,q*.11+uTime*.0006).g;
    float s=texture2D(uNoise,vec2(q.x*.075+uTime*.0011,q.y*.42)+w*.38).r;
    float s2=texture2D(uNoise,vec2(q.x*.2,q.y*1.05)+w*.55+.4).g;
    float m=smoothstep(.55,.86,s*.72+s2*.38)*smoothstep(.05,.2,d.y)*smoothstep(.75,.22,d.y);
    m*=smoothstep(.34,.66,texture2D(uNoise,q*.043+.7).r);
    vec3 c=mix(vec3(.37,.085,.30),vec3(.045,.095,.29),smoothstep(.07,.30,d.y));
    c=mix(c,vec3(.95,.30,.24),pow(sunS,5.)*smoothstep(.28,.06,d.y));
    float a=m*.62;
    acc=acc+c*a*(1.-alpha);alpha=alpha+a*(1.-alpha);
  }
  return vec4(acc,alpha);
}
`;

const BAKE = /* glsl */`
varying vec3 vDir;
${NOISE}
${ATMOS}
void main(){
  vec3 d=normalize(vDir);
  float e=d.y;
  float s=max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz)),0.);
  vec3 c=horizonColor(d);
  c=mix(c,vec3(.135,.030,.205),smoothstep(.012,.115,e));
  c=mix(c,vec3(.030,.026,.138),smoothstep(.095,.25,e));
  c=mix(c,vec3(.0052,.0175,.070),smoothstep(.21,.46,e));
  c=mix(c,vec3(.0012,.0040,.021),smoothstep(.42,.98,e));
  float band=exp(-pow((e-.030)/.030,2.));
  c+=vec3(.52,.055,.19)*band*(.22+1.0*s*s);
  float sg=max(dot(d,normalize(vec3(uSunDir.x,.015,uSunDir.z))),0.);
  c+=vec3(1.5,.46,.12)*pow(sg,30.)*exp(-max(e,0.)*24.)+vec3(.34,.07,.10)*pow(sg,6.)*exp(-max(e,0.)*9.);
  // milky way
  vec3 nm=normalize(vec3(.62,.55,.56));
  float bd=dot(d,nm);
  float mw=exp(-pow(bd/.23,2.));
  vec3 w=vec3(fbm3(d*3.1),fbm3(d*3.1+19.),fbm3(d*3.1+41.))-.5;
  float st=fbm3(d*5.5+w*2.4);
  float fine=fbm3(d*17.+w*3.);
  float dust=smoothstep(.46,.66,fbm3(d*8.5+w*1.6+7.));
  vec3 neb=mix(vec3(.030,.012,.085),vec3(.006,.050,.095),smoothstep(.35,.65,fbm3(d*2.2+3.)));
  neb=mix(neb,vec3(.095,.034,.070),smoothstep(.55,.75,st)*.8);
  float vis=smoothstep(.04,.3,e);
  c+=neb*mw*pow(st,2.2)*(1.1+fine*1.6)*vis*1.7;
  c*=1.-mw*dust*.42*vis;
  // luminous filaments
  vec3 fd=normalize(vec3(-.62,.43,-.65)),fd2=normalize(vec3(.83,.30,-.28));
  float r1=1.-abs(fbm3(d*6.+w*3.5)*2.-1.),r2=1.-abs(fbm3(d*9.5+w*5.+13.)*2.-1.);
  float m1=pow(max(dot(d,fd),0.),9.),m2=pow(max(dot(d,fd2),0.),14.);
  c+=vec3(.052,.030,.150)*(pow(r1,7.)+pow(r2,12.)*.6)*m1*vis*1.6;
  c+=vec3(.012,.060,.165)*(pow(r2,8.)+pow(r1,14.)*.5)*m2*vis*1.8;
  c+=vec3(.010,.006,.034)*m1*fbm3(d*4.+w*2.)*vis*2.;
  // dust of faint stars
  for(int k=0;k<2;k++){
    float sc=k==0?170.:330.;
    vec3 q=d*sc,id=floor(q);vec3 h=hash33(id+float(k)*17.);
    vec3 f=fract(q)-.5-(h-.5)*.5;
    float pr=.045+mw*.20*(k==1?1.:.4);
    if(hash12(id.xy+id.z*31.)<pr){
      float dot_=exp(-dot(f,f)*(k==0?48.:36.));
      c+=mix(vec3(.55,.68,1.),vec3(1.,.74,.55),h.x)*dot_*pow(h.y,3.)*(k==0?.85:.5)*smoothstep(.02,.2,e);
    }
  }
  if(e<0.) c=horizonColor(d)*mix(1.,.25,smoothstep(0.,-.5,e));
  gl_FragColor=vec4(c,1.);
}`;

function bakeSky(renderer, size) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.1, 100, rt);
  const sc = new THREE.Scene();
  sc.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), shaderMat({
    side: THREE.BackSide, depthWrite: false,
    vertex: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragment: BAKE,
  })));
  cam.update(renderer, sc);
  return rt;
}

function ringTexture() {
  const N = 2048, d = new Uint8Array(N * 4), r = rng(4242);
  const bands = [];
  for (let i = 0; i < 170; i++) bands.push([r(), 0.0015 + Math.pow(r(), 3) * 0.018, r.range(-0.55, 0.65)]);
  const zones = [
    [0.00, 0.17, 0.16, [0.40, 0.22, 0.78]], [0.17, 0.22, 0.34, [0.25, 0.34, 0.80]], [0.22, 0.50, 0.80, [0.10, 0.62, 0.72]],
    [0.50, 0.565, 0.05, [0.05, 0.25, 0.4]], [0.565, 0.70, 0.62, [0.18, 0.80, 0.82]], [0.70, 0.716, 0.04, [0.1, 0.3, 0.3]],
    [0.716, 0.775, 0.50, [0.36, 0.72, 0.84]], [0.775, 0.84, 0.07, [0.2, 0.3, 0.55]], [0.84, 0.852, 0.72, [0.70, 0.92, 0.95]],
    [0.852, 0.925, 0.15, [0.08, 0.40, 0.55]], [0.925, 0.972, 0.46, [0.08, 0.88, 0.68]], [0.972, 0.981, 1.0, [0.45, 1.0, 0.82]], [0.981, 1.0, 0.08, [0.1, 0.6, 0.5]],
  ];
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const z = zones.find((q) => u <= q[1]) || zones[zones.length - 1];
    let m = 1;
    for (const [p, w, a] of bands) { const t = (u - p) / w; if (Math.abs(t) < 2.5) m += a * Math.exp(-t * t); }
    m *= 0.86 + 0.28 * noise2(u * 230, 3.3) + 0.2 * noise2(u * 610, 9.1);
    const edge = Math.min(1, u * 40) * Math.min(1, (1 - u) * 90);
    const dens = clamp(z[2] * m, 0, 1) * edge;
    const bright = 0.75 + 0.35 * noise2(u * 57, 1.7) + 0.2 * clamp(m - 1, 0, 1);
    d[i * 4] = clamp(z[3][0] * bright, 0, 1) * 255; d[i * 4 + 1] = clamp(z[3][1] * bright, 0, 1) * 255; d[i * 4 + 2] = clamp(z[3][2] * bright, 0, 1) * 255; d[i * 4 + 3] = dens * 255;
  }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const SKY_VERT = 'varying vec3 vP;varying vec3 vN;varying vec3 vL;void main(){vL=position;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}';

export function createSky(renderer, Q) {
  const bake = bakeSky(renderer, Q.skySize);
  const scene = new THREE.Scene();
  const common = { uBake: { value: bake.texture }, uCamY: { value: 10 } };

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const bg = new THREE.Mesh(tri, shaderMat({
    uniforms: common, depthTest: false, depthWrite: false,
    vertex: /* glsl */`varying vec3 vRay;
      void main(){
        vec3 v=vec3((position.x+projectionMatrix[2][0])/projectionMatrix[0][0],(position.y+projectionMatrix[2][1])/projectionMatrix[1][1],-1.);
        vRay=transpose(mat3(viewMatrix))*v;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragment: /* glsl */`
      varying vec3 vRay;uniform samplerCube uBake;uniform float uCamY;uniform vec3 uWCam;
      ${NOISE}
      ${ATMOS}
      ${CLOUDS}
      vec3 aurora(vec3 d){
        if(d.y<.1||d.y>.8)return vec3(0.);
        float az=atan(d.x,-d.z);
        float region=smoothstep(1.5,.2,abs(az+1.05));
        float region2=smoothstep(.9,.1,abs(az-2.5));
        if(region+region2<=0.)return vec3(0.);
        float w=texture2D(uNoise,vec2(az*.19+uTime*.0017,.23)).r;
        float base=.20+w*.30+sin(az*2.3+uTime*.03)*.035;
        float h=d.y-base;
        float curtain=smoothstep(-.012,.012,h)*exp(-max(h,0.)*8.5);
        float rays=texture2D(uNoise,vec2(az*1.35+w*.8-uTime*.0042,.61)).r;
        float rays2=texture2D(uNoise,vec2(az*3.9+w*1.7+uTime*.006,.17)).g;
        rays=pow(rays,2.4)*1.6+pow(rays2,4.)*1.3;
        vec3 col=mix(vec3(.02,.55,.38),vec3(.28,.06,.62),smoothstep(0.,.17,h));
        return col*curtain*rays*(region+region2*.8)*.20;
      }
      void main(){
        vec3 rd=normalize(vRay);
        vec3 col;
        float below=(uCamY<0.&&uReflect<.5)?1.:0.;
        if(below>.5){
          col=waterInscatter(uCamY+clamp(rd.y,-1.,1.)*28.,rd.y);
          col+=whaleScatter(uWCam,rd,200.,1.);
        } else if(rd.y<-.0008&&uReflect<.5){
          col=waterInscatter(-22.,-.12);
          col=mix(col,airHaze(rd),smoothstep(-.055,-.006,rd.y));
        } else {
          vec3 d=vec3(rd.x,max(rd.y,0.),rd.z);d=normalize(d);
          col=textureCube(uBake,d).rgb;
          col+=aurora(d);
          vec4 cl=cloudLayer(d);
          col=col*(1.-cl.a)+cl.rgb;
          col=mix(col,airHaze(d),exp(-d.y*95.)*.82);
          col+=whaleScatter(uWCam,rd,260.,0.);
        }
        gl_FragColor=vec4(col,1.);
      }`,
  }));
  bg.material.uniforms.uWCam = { value: new THREE.Vector3() };
  bg.frustumCulled = false; bg.renderOrder = -10;
  scene.add(bg);

  const celestial = new THREE.Group();
  scene.add(celestial);

  // ---- planet orientation: major axis rises to the upper left, near side sweeps low
  const pdir = SKY.planetDir.clone();
  const right = new THREE.Vector3().crossVectors(pdir, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, pdir).normalize();
  const th = 126 * Math.PI / 180;
  const major = right.clone().multiplyScalar(Math.cos(th)).addScaledVector(up, Math.sin(th));
  const minorS = right.clone().multiplyScalar(-Math.sin(th)).addScaledVector(up, Math.cos(th));
  const k = 0.37;
  const minor = minorS.multiplyScalar(k).addScaledVector(pdir, -Math.sqrt(1 - k * k)).normalize();
  const ringN = new THREE.Vector3().crossVectors(major, minor).normalize();
  const sunP = right.clone().multiplyScalar(0.78).addScaledVector(up, 0.36).addScaledVector(pdir, -0.52).normalize();
  const center = pdir.clone().multiplyScalar(DIST);
  const ringTex = ringTexture();
  const pu = {
    uBake: common.uBake, uCenter: { value: center }, uRingN: { value: ringN }, uSunP: { value: sunP },
    uRing: { value: ringTex }, uRin: { value: RING_IN }, uRout: { value: RING_OUT }, uR: { value: PLANET_R },
  };
  const FADE = /* glsl */`
    vec4 horizonBlend(vec3 col,float a,vec3 d){
      vec4 cl=cloudLayer(d);
      col=col*(1.-cl.a*.82)+cl.rgb*.82;
      float h=smoothstep(.185,.018,d.y);
      vec3 sky=textureCube(uBake,d).rgb*(1.-cl.a)+cl.rgb;
      col=mix(col,sky*1.04+airHaze(d)*.05,h*.93);
      a*=smoothstep(-.004,.016,d.y);
      return vec4(col,a);
    }`;

  const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R, 128, 96), shaderMat({
    uniforms: pu, transparent: true, depthWrite: true,
    vertex: SKY_VERT,
    fragment: /* glsl */`
      varying vec3 vP;varying vec3 vN;uniform samplerCube uBake;uniform vec3 uCenter,uRingN,uSunP;uniform sampler2D uRing;uniform float uRin,uRout;
      ${NOISE}
      ${ATMOS}
      ${CLOUDS}
      ${FADE}
      void main(){
        vec3 n=normalize(vN),v=normalize(-vP),d=normalize(vP);
        vec3 ax=uRingN;
        vec3 e1=normalize(cross(ax,vec3(0.,0.,1.))),e2=cross(ax,e1);
        float lat=dot(n,ax);
        float drift=uTime*.0024;
        vec3 q=vec3(dot(n,e1),lat,dot(n,e2));
        float c=cos(drift),s=sin(drift);q.xz=mat2(c,-s,s,c)*q.xz;
        vec3 warp=vec3(fbm3(q*3.2),fbm3(q*3.2+13.),fbm3(q*3.2+29.))-.5;
        // storms
        vec3 sp=normalize(vec3(.35,-.23,.91));
        float sd_=length((q-sp)*vec3(1.,2.2,1.));
        float storm=smoothstep(.30,.0,sd_);
        float ang=storm*4.2;vec2 rel=q.xy-sp.xy;rel=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*rel;
        vec3 qs=q;qs.xy=mix(q.xy,sp.xy+rel,step(.001,storm));
        float l=qs.y+warp.x*.13+(fbm3(qs*9.+warp*3.)-.5)*.055;
        float b1=vnoise(vec3(l*8.5,.3,.7)),b2=vnoise(vec3(l*23.,5.1,2.2)),b3=vnoise(vec3(l*61.,1.7,8.3));
        vec3 col=mix(vec3(.17,.020,.46),vec3(.74,.045,.46),smoothstep(.22,.68,b1));
        col=mix(col,vec3(1.12,.17,.58),smoothstep(.45,.78,b2)*.85);
        col=mix(col,vec3(.40,.17,.88),smoothstep(.60,.82,vnoise(vec3(l*13.+4.,9.,1.)))*.72);
        col=mix(col,vec3(1.10,.52,.74),smoothstep(.66,.9,b3)*.52);
        col*=.82+.36*b2+.14*(b3-.5);
        float streak=fbm3(vec3(qs.x*5.5,l*52.,qs.z*5.5)+warp*5.);
        col*=.80+.42*streak;
        col=mix(col,vec3(1.18,.60,.80),storm*smoothstep(.3,.75,fbm3(qs*17.+warp*6.))*.85);
        float wisp=smoothstep(.54,.78,fbm3(vec3(q.x*4.,q.y*15.,q.z*4.)+warp*4.5+vec3(uTime*.003,0.,0.)));
        col=mix(col,vec3(1.0,.70,.95),wisp*.30);
        col=mix(col,vec3(.12,.07,.42),smoothstep(.70,.97,abs(l))*.8);
        float ndl=dot(n,uSunP),nv=max(dot(n,v),0.);
        float dif=smoothstep(-.20,.92,ndl+(streak-.5)*.09);
        vec3 lit=col*(.028+1.12*dif)*(.55+.45*pow(nv,.42));
        lit+=vec3(.022,.010,.085)*(1.-dif);
        // ring shadow across the cloud tops
        vec3 p=vP-uCenter;float den=dot(uSunP,uRingN);
        float t=-dot(p,uRingN)/den;
        if(t>0.){float rr=length(p+uSunP*t);float u=(rr-uRin)/(uRout-uRin);
          if(u>0.&&u<1.)lit*=1.-texture2D(uRing,vec2(u,.5)).a*.72;}
        // ring-shine and limb atmosphere
        lit+=vec3(.015,.095,.12)*max(dot(n,normalize(uRingN*sign(dot(uRingN,v)))),0.)*(1.-dif)*.9;
        float fr=pow(1.-nv,2.7);
        lit+=vec3(1.15,.26,.95)*fr*(.10+.95*smoothstep(-.35,.6,ndl));
        lit+=vec3(.08,.13,.75)*fr*smoothstep(.35,-.6,ndl)*.75;
        gl_FragColor=horizonBlend(lit,1.,d);
      }`,
  }));
  planet.position.copy(center); planet.renderOrder = 0;
  celestial.add(planet);

  const haloMat = shaderMat({
    uniforms: pu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    vertex: SKY_VERT,
    fragment: /* glsl */`varying vec3 vP;uniform vec3 uCenter,uSunP;uniform float uR;
      void main(){
        vec3 d=normalize(vP);float b=dot(uCenter,d);float h=sqrt(max(dot(uCenter,uCenter)-b*b,0.));
        float x=(h-uR)/uR;if(x<0.)discard;
        vec3 n=normalize(d*b-uCenter);
        float lit=smoothstep(-.6,.7,dot(n,uSunP));
        float g=exp(-x*38.)*.55+exp(-x*8.5)*.13;
        vec3 col=mix(vec3(.12,.09,.55),vec3(.95,.20,.80),lit)*g*smoothstep(.0,.17,d.y)*smoothstep(.30,.17,x);
        gl_FragColor=vec4(col,1.);
      }`,
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R * 1.34, 64, 48), haloMat);
  halo.position.copy(center); halo.renderOrder = 1; celestial.add(halo);

  const ringGeo = new THREE.RingGeometry(RING_IN, RING_OUT, 512, 4);
  const ringMat = shaderMat({
    uniforms: pu, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertex: SKY_VERT,
    fragment: /* glsl */`
      varying vec3 vP;varying vec3 vL;uniform samplerCube uBake;uniform vec3 uCenter,uRingN,uSunP;uniform sampler2D uRing;uniform float uRin,uRout,uR,uLayer;
      ${NOISE}
      ${ATMOS}
      ${CLOUDS}
      ${FADE}
      void main(){
        float r=length(vL.xy),u=(r-uRin)/(uRout-uRin);
        float a=atan(vL.y,vL.x);
        vec4 t=texture2D(uRing,vec2(u+uLayer*.0035,.5));
        float spin=a+uTime*.012*(1.25-u);
        float clump=texture2D(uNoise,vec2(spin*1.2732,u*3.1)).r;
        float grain=texture2D(uNoise,vec2(spin*7.64,u*19.)).g;
        float dens=t.a*(.72+.56*clump)*(.8+.4*grain);
        vec3 d=normalize(vP),v=-d;
        float fs=pow(max(dot(d,uSunP),0.),5.);
        vec3 col=t.rgb*(.30+.78*abs(dot(uRingN,uSunP))+fs*1.7);
        col+=t.rgb*t.rgb*.30;
        col*=.86+.3*grain;
        float spoke=pow(texture2D(uNoise,vec2(a*.955+.2,.77)).r,3.);
        col*=1.+spoke*.35;
        // shadow of the planet on the rings
        vec3 p=vP-uCenter;float b=dot(p,uSunP),cc=dot(p,p)-uR*uR;float h=b*b-cc;
        float sh=(h>0.&&-b>0.)?smoothstep(0.,uR*uR*.05,h):0.;
        col*=1.-.88*sh;
        float al=clamp(dens*.93,0.,1.);
        vec4 hb=horizonBlend(col*1.06,al,d);
        hb.a*=smoothstep(.0,.12,d.y)*.86+.14*smoothstep(0.,.02,d.y);
        gl_FragColor=vec4(hb.rgb*hb.a*(uLayer==0.?1.:.30),hb.a*(uLayer==0.?1.:.22));
      }`,
  });
  const qr = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), ringN);
  [-1.5, 0, 1.5].forEach((off, i) => {
    const m = ringMat.clone();
    m.uniforms = { ...ringMat.uniforms, uLayer: { value: off === 0 ? 0 : off } };
    const mesh = new THREE.Mesh(ringGeo, m);
    mesh.position.copy(center).addScaledVector(ringN, off * 1.3); mesh.quaternion.copy(qr); mesh.renderOrder = 2 + i;
    celestial.add(mesh);
  });

  // ring dust for volume
  {
    const N = Math.floor(5200 * Q.particles), pos = new Float32Array(N * 3), seed = new Float32Array(N), r = rng(99);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const u = r(), a = r() * Math.PI * 2, rr = RING_IN + (RING_OUT - RING_IN) * u;
      tmp.set(Math.cos(a) * rr, Math.sin(a) * rr, (r() - 0.5) * (r() < 0.12 ? 13 : 3.5)).applyQuaternion(qr).add(center);
      pos.set([tmp.x, tmp.y, tmp.z], i * 3); seed[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = shaderMat({
      uniforms: pu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertex: 'attribute float aSeed;varying float vS;varying vec3 vP;uniform float uViewH,uTime;void main(){vS=aSeed;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=(1.+2.2*pow(aSeed,6.))*uViewH/900.;}',
      fragment: 'varying float vS;varying vec3 vP;uniform float uTime;void main(){vec2 p=gl_PointCoord-.5;float a=smoothstep(.5,.0,length(p));float tw=.55+.45*sin(uTime*(.6+vS*2.)+vS*90.);vec3 d=normalize(vP);gl_FragColor=vec4(mix(vec3(.25,.85,.95),vec3(.75,.65,1.),vS)*a*tw*.42*smoothstep(.03,.17,d.y),1.);}',
    });
    const pts = new THREE.Points(g, m); pts.renderOrder = 6; pts.frustumCulled = false; celestial.add(pts);
  }

  // moons
  const moon = (az, el, rad, tint, seed) => {
    const dir = dirFrom(az, el);
    const m = new THREE.Mesh(new THREE.SphereGeometry(DIST * 1.25 * Math.sin(rad * Math.PI / 180), 64, 48), shaderMat({
      uniforms: { uBake: common.uBake, uSunP: { value: sunP }, uTint: { value: new THREE.Color(...tint) }, uSeed: { value: seed } },
      transparent: true,
      vertex: SKY_VERT,
      fragment: /* glsl */`varying vec3 vP;varying vec3 vN;varying vec3 vL;uniform vec3 uSunP,uTint;uniform float uSeed;uniform samplerCube uBake;
        ${NOISE}
        float craters(vec3 p){
          float h=0.;
          for(int k=0;k<3;k++){
            float sc=3.2*pow(2.2,float(k));vec3 q=p*sc+uSeed,i=floor(q),f=fract(q);
            for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
              vec3 g=vec3(x,y,z),o=hash33(i+g);float r=.16+.3*o.x*o.x;float d=length(g+o-f)/r;
              if(o.y>.45&&d<1.4)h+=(smoothstep(.7,1.,d)*smoothstep(1.4,1.,d)*.55-smoothstep(1.,.2,d)*.5)/(1.+float(k)*.7);
            }
          }
          return h;
        }
        void main(){
          vec3 n=normalize(vN),p=normalize(vL),d=normalize(vP);
          float c=craters(p),c2=craters(p+normalize(uSunP)*.015);
          float maria=smoothstep(.42,.68,fbm3(p*2.3+uSeed));
          float dif=smoothstep(-.06,.7,dot(n,uSunP));
          vec3 alb=uTint*(.55+.45*fbm3(p*9.))*(1.-.42*maria)*(1.+c*.35);
          vec3 col=alb*dif*clamp(1.+(c-c2)*2.2,.4,1.7)+vec3(.012,.010,.04);
          col+=vec3(.2,.14,.55)*pow(1.-max(dot(n,-d),0.),3.)*.5;
          float haze=smoothstep(.4,.05,d.y);
          col=mix(col,textureCube(uBake,d).rgb,.12+haze*.7);
          gl_FragColor=vec4(col,1.);
        }`,
    }));
    m.position.copy(dir.multiplyScalar(DIST * 1.25)); celestial.add(m);
  };
  moon(-31, 31, 2.5, [0.62, 0.52, 0.66], 3.1);
  moon(-22, 24.5, 1.05, [0.5, 0.68, 0.8], 11.4);

  // stars
  {
    const N = Math.floor(3800 * Q.particles), pos = new Float32Array(N * 3), col = new Float32Array(N * 3), info = new Float32Array(N * 2), r = rng(5);
    const pal = [[0.7, 0.8, 1], [1, 0.95, 0.9], [1, 0.72, 0.5], [0.55, 0.85, 1], [1, 0.65, 0.8]];
    for (let i = 0; i < N; i++) {
      const y = 0.025 + Math.pow(r(), 0.85) * 0.975, a = r() * Math.PI * 2, s = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * s * 3000, y * 3000, Math.sin(a) * s * 3000], i * 3);
      const bright = i < 46;
      col.set(r.pick(pal), i * 3);
      info[i * 2] = bright ? r.range(5, 11) : 1.1 + Math.pow(r(), 5) * 3.2; info[i * 2 + 1] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
    const m = shaderMat({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      vertex: 'attribute vec2 aInfo;varying vec3 vC;varying float vB;uniform float uViewH,uTime;void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p;vec3 d=normalize(position);float tw=.72+.28*sin(uTime*(.8+aInfo.y*3.)+aInfo.y*70.);vB=step(4.5,aInfo.x);vC=color*tw*(.22+.9*pow(aInfo.y,2.)+vB*1.7)*smoothstep(.03,.26,d.y);gl_PointSize=aInfo.x*max(uViewH,560.)/900.*(1.+vB*.5);}',
      fragment: 'varying vec3 vC;varying float vB;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);float a=exp(-r*r*(vB>.5?38.:5.5));if(vB>.5){a+=(exp(-abs(p.x)*34.)*exp(-abs(p.y)*3.4)+exp(-abs(p.y)*34.)*exp(-abs(p.x)*3.4))*.34+exp(-r*r*7.)*.07;}gl_FragColor=vec4(vC*a,1.);}',
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = -5; celestial.add(pts);
  }

  // meteors
  {
    const g = new THREE.PlaneGeometry(1, 1, 1, 1);
    const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; ig.attributes.position = g.attributes.position; ig.attributes.uv = g.attributes.uv;
    ig.setAttribute('aSlot', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1)); ig.instanceCount = 3;
    const m = shaderMat({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertex: /* glsl */`attribute float aSlot;uniform float uTime;varying vec2 vUv;varying float vA;
        ${NOISE}
        void main(){
          float per=11.+aSlot*7.;float k=floor((uTime+aSlot*4.3)/per);float f=fract((uTime+aSlot*4.3)/per)*per;
          vec3 h=hash33(vec3(k,aSlot,3.));
          float az=(h.x-.5)*3.4,el=.35+h.y*.4;
          vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
          vec3 side=normalize(cross(d,vec3(0.,1.,0.)));vec3 down=normalize(cross(side,d));
          vec3 v=normalize(side*(h.z<.5?1.:-1.)-down*.55);
          float prog=f/.9;vA=(f<.9)?sin(3.14159*prog):0.;
          vec3 head=d*900.+v*prog*190.;
          vec3 w=normalize(cross(v,d));
          vec3 p=head-v*(uv.x)*70.*min(prog*2.,1.)+w*(uv.y-.5)*1.5;
          vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragment: 'varying vec2 vUv;varying float vA;void main(){float a=pow(1.-vUv.x,2.2)*smoothstep(.5,0.,abs(vUv.y-.5));gl_FragColor=vec4(vec3(.8,.9,1.)*a*vA*1.4,1.);}',
    });
    const mesh = new THREE.Mesh(ig, m); mesh.frustumCulled = false; mesh.renderOrder = 8; celestial.add(mesh);
  }

  const cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = true;
  const _p = new THREE.Vector3();

  function render(r, camera, camY, reflect) {
    camera.getWorldQuaternion(cam.quaternion);
    cam.projectionMatrix.copy(camera.userData.skyProjection || camera.projectionMatrix);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
    common.uCamY.value = camY;
    camera.getWorldPosition(_p); if (reflect) _p.y = Math.max(-_p.y, 0.1);
    bg.material.uniforms.uWCam.value.copy(_p);
    celestial.visible = reflect || camY > -0.3;
    r.render(scene, cam);
  }

  // full sky (planet included) as a cube: image based lighting + the view through the surface
  function environment(r) {
    const rt = new THREE.WebGLCubeRenderTarget(Math.min(512, Q.skySize), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.5, 6000, rt);
    common.uCamY.value = 5; celestial.visible = true; bg.material.uniforms.uWCam.value.set(0, 5, 0);
    const vh = U.uViewH.value; U.uViewH.value = 900;
    cc.update(r, scene);
    U.uViewH.value = vh;
    const pm = new THREE.PMREMGenerator(r);
    // A second, brighter-below variant for lighting so undersides pick up sea glow.
    const env = pm.fromCubemap(rt.texture).texture;
    pm.dispose();
    return { cube: rt.texture, env };
  }

  return { scene, render, environment, bake };
}
