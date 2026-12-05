// Air and water are never empty: marine snow, rising bubbles, the bubble clouds a
// leviathan leaves behind, glowing motes over the beach and slow iridescent spheres.
import * as THREE from 'three';
import { rng, TAU } from '../core/math.js';
import { U, ATMOS, shaderMat } from '../core/glsl.js';

const cloud = (pos, info) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  return g;
};
const points = (g, vertex, fragment, extra = {}) => {
  const p = new THREE.Points(g, shaderMat({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertex, fragment, ...extra }));
  p.frustumCulled = false; return p;
};
const SOFT = 'varying vec3 vC;void main(){float r=length(gl_PointCoord*2.-1.);float a=exp(-r*r*4.5)*smoothstep(1.,.65,r);gl_FragColor=vec4(vC*a,1.);}';
const BUBBLE = `varying vec3 vC;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q);if(r>1.)discard;
  float rim=smoothstep(.55,.93,r)*smoothstep(1.,.9,r);float hi=smoothstep(.3,.0,length(q-vec2(-.32,-.38)));float lo=smoothstep(.5,.0,length(q-vec2(.3,.42)))*.35;
  gl_FragColor=vec4(vC*(rim*.85+hi*1.5+lo+.05),1.);}`;

export function buildParticles(Q, vents) {
  const r = rng(6060);
  const sea = new THREE.Group(), air = new THREE.Group();
  const D = Q.particles;

  // marine snow in a volume that follows the viewer
  {
    const N = Math.round(5200 * D), pos = [], info = [];
    for (let i = 0; i < N; i++) { pos.push(r(), r(), r()); info.push(r(), r(), r(), r()); }
    sea.add(points(cloud(pos, info), /* glsl */`
      attribute vec4 aInfo;uniform float uTime,uViewH;varying vec3 vC;
      ${ATMOS}
      void main(){
        vec3 box=vec3(58.,42.,58.);
        vec3 drift=vec3(uTime*.22+sin(uTime*.13+aInfo.x*20.)*1.1,-uTime*.12*(.4+aInfo.y),uTime*.1+cos(uTime*.11+aInfo.z*20.)*1.1);
        vec3 fwd=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        vec3 centre=cameraPosition+fwd*20.;
        vec3 p=mod(position*box+drift-centre,box)-box*.5+centre;
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float d=-mv.z;
        float px=(.016+pow(aInfo.w,4.)*.075)*uViewH*.9/max(d,.6);
        vec3 c=aInfo.y>.93?vec3(.35,1.,.95):(aInfo.y>.88?vec3(.7,.45,1.):vec3(.30,.50,.66));
        float tw=aInfo.y>.88?.7+.9*pow(.5+.5*sin(uTime*1.6+aInfo.x*60.),3.):.34;
        float depth=smoothstep(.2,-3.,p.y);
        vC=attenuate(c*tw,p)*depth*smoothstep(.7,3.5,d)*smoothstep(32.,12.,d)*min(1.,px*.6+.08);
        gl_PointSize=clamp(px,1.,13.);
      }`, SOFT));
  }
  // the abyss has its own lights: siphonophore chains, metres long, pulsing along their length
  {
    const hues = [[0.1, 0.95, 1.0], [0.55, 0.28, 1.0], [1.0, 0.28, 0.72], [0.12, 1.0, 0.68], [0.2, 0.45, 1.0]];
    const chains = [[196, -70, -150, 44, 0.4], [150, -80, -118, 30, 2.1], [222, -86, -196, 52, 3.6], [180, -58, -222, 28, 5.3], [246, -74, -150, 36, 1.2],
      [128, -76, -176, 24, 4.4], [205, -92, -122, 30, 2.8], [262, -62, -262, 46, 0.9], [160, -90, -282, 34, 5.9], [96, -68, -128, 22, 3.1], [300, -80, -190, 40, 2.4], [60, -84, -80, 26, 1.7]];
    const per = Math.round(620 * Math.max(0.5, D)), pos = [], info = [], dirs = [], cols = [];
    chains.forEach(([x, y, z, L, a], k) => {
      const c = hues[k % hues.length], d = [Math.cos(a) * 0.86, k % 3 === 0 ? 0.5 : -0.12, Math.sin(a) * 0.86];
      for (let i = 0; i < per; i++) {
        const q = r(), type = q < 0.2 ? 0 : (q < 0.27 ? 2 : 1), s = type === 2 ? r() * 0.15 : r();
        pos.push(x, y, z); info.push(s, type, r(), k * 1.7 + 0.3); dirs.push(d[0], d[1], d[2], L); cols.push(c[0], c[1], c[2]);
      }
    });
    const g = cloud(pos, info);
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(dirs, 4)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(cols, 3));
    sea.add(points(g, /* glsl */`
      attribute vec4 aInfo,aDir;attribute vec3 aCol;uniform float uTime,uViewH;varying vec3 vC;
      ${ATMOS}
      void main(){
        float s=aInfo.x,type=aInfo.y,h=aInfo.z,ph=aInfo.w,L=aDir.w;
        float node=floor(s*34.),nh=fract(sin(node*12.9898+ph*7.1)*43758.5453);
        if(type<1.5)s=(node+(type<.5?(h-.5)*.75:(nh-.5)*.5))/34.;
        vec3 d=normalize(aDir.xyz),side=normalize(cross(d,vec3(0.,1.,0.))),up=cross(side,d);
        vec3 p=position+d*(s-.5)*L;
        p+=side*sin(s*7.4+uTime*.52+ph)*L*.085*(.35+s)+up*cos(s*4.6-uTime*.41+ph*2.)*L*.07*(.35+s);
        p+=vec3(sin(uTime*.07+ph),sin(uTime*.11+ph*3.)*.6,cos(uTime*.06+ph*2.))*3.;
        if(type<.5)p+=(vec3(fract(h*5.3),fract(h*23.1),fract(h*61.7))-.5)*(.25+1.1*nh);
        float size=.16;
        float pulse=pow(.5+.5*sin(s*21.-uTime*2.3+ph*4.),7.);
        float b=.34+1.7*pulse;
        if(type<.5){size=.42+.95*nh*fract(h*9.7);b*=.7+1.1*nh;}
        else if(type<1.5){
          // feeding threads trail away below the stem, one comb of them at each node
          float t=fract(h*7.31),strand=floor(fract(h*13.7)*3.),sh=fract(nh*7.7+strand*.37);
          p+=vec3(sin(sh*91.+t*5.+uTime*.8)*(.3+1.3*t),-t*(2.+8.*sh),cos(sh*57.+t*4.+uTime*.7)*(.3+1.1*t))-d*t*t*2.2*(sh-.3);
          size=.19;b*=1.05*(1.-t*.62);
        }else{
          vec3 o=vec3(fract(h*3.1),fract(h*17.9),fract(h*41.3))-.5;
          p+=o*2.6*(1.+.18*sin(uTime*2.1+ph));size=1.05;b=.55+pulse*.8;
        }
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float px=size*uViewH*.9/max(-mv.z,1.);
        vec3 c=mix(aCol,vec3(.9,.97,1.),pulse*.35);
        c=mix(c,vec3(1.,.62,.18),step(.965,h));
        vC=attenuate(c*b*2.1,p)*min(1.,px*.6+.1)*smoothstep(1.2,6.,-mv.z);
        gl_PointSize=clamp(px,1.,48.);
      }`, SOFT));
  }
  // columns of bubbles from vents on the sea floor
  {
    const list = [...vents, [64, -38, -428], [48, -36, -413], [-12, -92, -140], [30, -96, -108], [-88, -9, 26], [-100, -7, -36], [120, -100, -220], [76, -36, -462]];
    const N = Math.round(2600 * D), pos = [], info = [];
    for (let i = 0; i < N; i++) { const v = list[i % list.length]; pos.push(v[0] + r.range(-.5, .5), v[1], v[2] + r.range(-.5, .5)); info.push(r(), r.range(1.1, 2.6), r.range(0, 1), Math.pow(r(), 3)); }
    sea.add(points(cloud(pos, info), /* glsl */`
      attribute vec4 aInfo;uniform float uTime,uViewH;varying vec3 vC;
      ${ATMOS}
      void main(){
        float top=-.4-position.y;
        float h=mod(uTime*aInfo.y+aInfo.x*top*3.,max(top,2.));
        float gate=step(.35,fract(uTime*.07+aInfo.x*.2+position.x*.13));
        vec3 p=position+vec3(sin(uTime*2.1+aInfo.z*40.+h)*(.2+h*.035),h,cos(uTime*1.7+aInfo.z*71.+h)*(.2+h*.035));
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float px=(.05+aInfo.w*.2)*(1.+h*.012)*uViewH*.9/max(-mv.z,.6);
        vC=attenuate(vec3(.22,.62,.78),p)*gate*smoothstep(0.,1.5,h)*smoothstep(110.,60.,-mv.z)*min(1.,px*.4);
        gl_PointSize=clamp(px,1.,30.);
      }`, BUBBLE));
  }
  // the bubble clouds of the breach: ascent wake, then the great plunge
  {
    const N = Math.round(7000 * D), pos = [], info = [], extra = [];
    for (let i = 0; i < N; i++) {
      const k = r();
      let p, t, depth;
      if (k < 0.22) { const u = r(); p = [11 + (1 - u) * 28 + r.range(-6, 6), -2 - (1 - u) * 34 - r.range(0, 6), -128.5 - (1 - u) * 9 + r.range(-6, 6)]; t = -3.4 + u * 4.2; depth = 0; }
      else if (k < 0.86) { const al = r.range(-26, 26), ac = r.range(-8, 8) * r(); p = [-19.5 - 0.95 * al - 0.32 * ac, -r.range(0.5, 15) * r() - 0.4, -118.6 + 0.32 * al - 0.95 * ac]; t = 7.45 + r() * 1.5; depth = 1; }
      else { p = [5 + r.range(-8, 8), -r.range(0.5, 8), -127.5 + r.range(-8, 8)]; t = 9.2 + r() * 0.8; depth = 1; }
      pos.push(...p); info.push(t, r.range(1.1, 3.6), r(), Math.pow(r(), 2.4)); extra.push(depth);
    }
    const g = cloud(pos, info); g.setAttribute('aDeep', new THREE.Float32BufferAttribute(extra, 1));
    const m = points(g, /* glsl */`
      attribute vec4 aInfo;attribute float aDeep;uniform float uPhys,uTime,uViewH;varying vec3 vC;
      ${ATMOS}
      void main(){
        float age=uPhys-aInfo.x;
        if(age<0.||age>14.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        vec3 p=position;
        float sink=aDeep*(1.-exp(-age*3.))*(2.+aInfo.z*5.);
        p.y+=-sink+age*aInfo.y*smoothstep(0.,1.6,age);
        float sp=(1.-exp(-age*.9));
        p.xz+=vec2(cos(aInfo.z*40.),sin(aInfo.z*40.))*sp*(1.5+aInfo.z*4.)+vec2(sin(age*3.+aInfo.z*50.),cos(age*2.6+aInfo.z*31.))*.35;
        if(p.y>-.15){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float px=(.07+aInfo.w*.5)*uViewH*.9/max(-mv.z,.6);
        vec3 c=mix(vec3(.30,.72,.90),vec3(.45,.36,1.),fract(aInfo.z*7.));
        vC=attenuate(c,p)*smoothstep(0.,.25,age)*(1.-smoothstep(8.,14.,age))*min(1.,px*.4)*.9;
        gl_PointSize=clamp(px,1.,34.);
      }`, BUBBLE);
    sea.add(m);
  }
  // fireflies and spores drifting over beach, grove and lily gardens
  {
    const N = Math.round(1500 * D), pos = [], info = [];
    for (let i = 0; i < N; i++) {
      const q = r();
      if (q < 0.5) pos.push(r.range(-105, -52), r.range(0.5, 9), r.range(-60, 220));
      else if (q < 0.75) pos.push(r.range(-175, -90), r.range(4, 40), r.range(-110, 80));
      else if (q < 0.92) pos.push(r.range(-190, -40), r.range(1, 20), r.range(-470, -280));
      else pos.push(r.range(-330, -90), r.range(3, 30), r.range(120, 420));
      info.push(r(), r(), r(), r());
    }
    air.add(points(cloud(pos, info), /* glsl */`
      attribute vec4 aInfo;uniform float uTime,uViewH;varying vec3 vC;
      ${ATMOS}
      void main(){
        float t=uTime*(.18+aInfo.y*.3);
        vec3 p=position+vec3(sin(t+aInfo.x*60.)*2.2+sin(t*2.3+aInfo.z*30.)*.7,sin(t*1.4+aInfo.z*44.)*1.1,cos(t*.9+aInfo.w*50.)*2.2);
        p.y=max(p.y,.35);
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        vec3 c=aInfo.w<.55?vec3(.08,.95,.9):(aInfo.w<.76?vec3(.55,.28,1.):(aInfo.w<.9?vec3(1.,.26,.65):vec3(1.,.66,.2)));
        float bl=pow(.5+.5*sin(uTime*(.7+aInfo.y*1.4)+aInfo.x*80.),3.);
        float px=(.055+aInfo.z*.085)*uViewH*.9/max(-mv.z,.8);
        vC=attenuate(c*(.12+bl*1.5),p)*min(1.,px*.55+.12)*smoothstep(1.,6.,-mv.z);
        gl_PointSize=clamp(px,1.,15.);
      }`, SOFT));
  }
  // great iridescent spheres rising from the shallows
  {
    const N = Math.round(52 * Math.max(.6, D)), pos = [], info = [];
    for (let i = 0; i < N; i++) { if (i < 22) pos.push(r.range(-74, -44), 0, r.range(-40, 170)); else pos.push(r.range(-170, 60), 0, r.range(-520, -250)); info.push(r(), r(), r(), Math.pow(r(), 2)); }
    air.add(points(cloud(pos, info), /* glsl */`
      attribute vec4 aInfo;uniform float uTime,uViewH;varying vec3 vC;
      ${ATMOS}
      void main(){
        float cyc=fract(uTime*(.012+aInfo.y*.014)+aInfo.x);
        vec3 p=position+vec3(sin(uTime*.2+aInfo.z*30.)*3.-cyc*8.,.4+cyc*(14.+aInfo.z*26.),cos(uTime*.17+aInfo.x*20.)*3.);
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float px=(.18+aInfo.w*.72)*uViewH*.9/max(-mv.z,1.);
        vec3 c=.5+.5*cos(6.2831*(aInfo.z+cyc*1.3+vec3(0.,.33,.67)));
        c=mix(vec3(.25,.75,1.),c,.55);
        vC=attenuate(c*.3,p)*smoothstep(0.,.08,cyc)*smoothstep(1.,.72,cyc)*smoothstep(4.,14.,-mv.z);
        gl_PointSize=clamp(px,1.,60.);
      }`, BUBBLE));
  }
  return { sea, air };
}
