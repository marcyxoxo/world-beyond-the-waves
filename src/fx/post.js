// Frame pipeline: planar reflection → opaque world (colour + depth) → occlusion →
// ocean and transparents → underwater light shafts → restrained bloom → filmic grade → FXAA.
import * as THREE from 'three';
import { U, NOISE, ATMOS, CAUSTIC, SKY } from '../core/glsl.js';

const VERT = 'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';

export function createPost(renderer, Q) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(scene, cam); };
  const mat = (fragment, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false, ...extra });

  const rt = (depth, mips = false) => {
    const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth });
    if (depth) { t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; }
    return t;
  };
  const opaqueRT = rt(true), mainRT = rt(true), aoRT = rt(false), godRT = rt(false);
  const ldrRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const LEVELS = 6;
  const down = Array.from({ length: LEVELS }, () => rt(false)), up = Array.from({ length: LEVELS - 1 }, () => rt(false));

  const aoMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uDepth;uniform mat4 uProj,uInvProj;uniform vec2 uRes;
    ${NOISE}
    vec3 viewPos(vec2 uv){float d=texture2D(uDepth,uv).r;vec4 p=uInvProj*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
    void main(){
      float d=texture2D(uDepth,vUv).r;if(d>.9999999){gl_FragColor=vec4(1.);return;}
      vec3 P=viewPos(vUv);float dist=-P.z;
      if(dist>420.){gl_FragColor=vec4(1.);return;}
      vec2 px=1./uRes;
      vec3 dx1=viewPos(vUv+vec2(px.x,0.))-P,dx2=P-viewPos(vUv-vec2(px.x,0.));
      vec3 dy1=viewPos(vUv+vec2(0.,px.y))-P,dy2=P-viewPos(vUv-vec2(0.,px.y));
      vec3 N=normalize(cross(abs(dx1.z)<abs(dx2.z)?dx1:dx2,abs(dy1.z)<abs(dy2.z)?dy1:dy2));
      float R=clamp(dist*.045,.35,3.4);
      float rad=R*uProj[1][1]/dist*.5;
      float a=hash12(gl_FragCoord.xy)*6.2831853,occ=0.;
      for(int i=0;i<11;i++){
        float fi=(float(i)+.5)/11.;a+=2.399963;
        vec2 uv=vUv+vec2(cos(a)*uRes.y/uRes.x,sin(a))*rad*sqrt(fi);
        vec3 v=viewPos(uv)-P;float l=length(v);
        occ+=max(0.,dot(N,v/max(l,1e-3))-.08)*smoothstep(R*1.7,R*.4,l);
      }
      float ao=clamp(1.-occ/11.*2.15,0.,1.);
      gl_FragColor=vec4(mix(1.,ao,smoothstep(420.,220.,dist)),0.,0.,1.);
    }`, { uDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() } });

  const compMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uColor,uDepth,uAO;uniform vec2 uAOpx;uniform float uUseAO;
    void main(){
      vec3 c=texture2D(uColor,vUv).rgb;float d=texture2D(uDepth,vUv).r;
      if(uUseAO>.5&&d<.9999999){
        float a=0.;
        for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++)a+=texture2D(uAO,vUv+(vec2(float(x),float(y))-.5)*uAOpx).r;
        a/=16.;
        float lum=dot(c,vec3(.25,.6,.15));
        c*=mix(a,1.,smoothstep(.12,.9,lum));
      }
      gl_FragColor=vec4(c,1.);gl_FragDepth=d;
    }`, { uColor: { value: null }, uDepth: { value: null }, uAO: { value: null }, uAOpx: { value: new THREE.Vector2() }, uUseAO: { value: 1 } }, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });

  const godMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uDepth;uniform mat4 uInvViewProj;uniform vec3 uCam;uniform float uTime;
    ${NOISE}
    ${CAUSTIC}
    uniform vec4 uHead;uniform vec3 uHeadDir;
    void main(){
      float d=texture2D(uDepth,vUv).r;
      vec4 q=uInvViewProj*vec4(vUv*2.-1.,d*2.-1.,1.);vec3 wp=q.xyz/q.w;
      vec3 rd=wp-uCam;float len=length(rd);rd/=max(len,1e-4);
      float tMax=min(len,95.);
      if(rd.y>0.)tMax=min(tMax,max(-uCam.y,0.)/rd.y);
      float tMin=0.;
      if(uCam.y>0.){if(rd.y>=0.){gl_FragColor=vec4(0.);return;}tMin=uCam.y/-rd.y;tMax=min(len,tMin+40.);}
      if(tMax<=tMin){gl_FragColor=vec4(0.);return;}
      const int N=${Q.god};
      float stp=(tMax-tMin)/float(N),jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
      vec3 L=normalize(vec3(uKeyDir.x*.55,1.,uKeyDir.z*.55));
      vec3 acc=vec3(0.),beam=vec3(0.);
      for(int i=0;i<N;i++){
        float t=tMin+(float(i)+jit)*stp;vec3 p=uCam+rd*t;if(p.y>0.)continue;
        vec2 s=p.xz-L.xz/L.y*p.y;
        float a=texture2D(uCaustic,s*.0105+vec2(uTime*.0065,uTime*.0041)).r;
        float b=texture2D(uCaustic,s*.0163-vec2(uTime*.0053,-uTime*.0071)+.31).r;
        float shaft=pow(min(a,b)*1.9,2.1);
        float fall=exp(p.y*.040)*smoothstep(0.,-2.5,p.y);
        float T=exp(-(t-tMin)*.030);
        acc+=vec3(.05,.46,.56)*shaft*fall*T*stp;
        if(uHead.w>0.){
          vec3 h=p-uHead.xyz;float al=dot(h,uHeadDir),r2=max(dot(h,h)-al*al,0.);
          float cone=al>0.?exp(-r2/(al*al*.045+.6))/(1.+al*al*.0042):0.;
          float dust=.55+.9*pow(vnoise(p*.85+vec3(0.,uTime*.12,0.)),3.);
          beam+=vec3(.55,.85,1.)*cone*dust*exp(-(t+al)*.026)*stp*uHead.w;
        }
      }
      float up=.55+.45*smoothstep(-.4,.7,dot(rd,L));
      gl_FragColor=vec4(acc*.0155*up*(uCam.y>0.?.35:1.)+beam*.016,1.);
    }`, { uDepth: { value: null }, uInvViewProj: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uTime: U.uTime, uCaustic: U.uCaustic, uKeyDir: U.uKeyDir, uHead: { value: new THREE.Vector4() }, uHeadDir: { value: new THREE.Vector3(0, 0, -1) } });

  const downMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uSrc,uAdd;uniform vec2 uPx;uniform float uFirst,uHasAdd;
    vec3 s(vec2 o){vec3 c=texture2D(uSrc,vUv+o*uPx).rgb;if(uFirst>.5){if(uHasAdd>.5)c+=texture2D(uAdd,vUv+o*uPx).rgb;c=min(c,vec3(24.));}return c;}
    float k(vec3 c){return uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.;}
    void main(){
      vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0,0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2));
      vec3 j=s(vec2(-1,1)),l=s(vec2(1,1)),m=s(vec2(-1,-1)),n=s(vec2(1,-1));
      vec3 g0=(j+l+m+n)*.25,g1=(a+b+d+e)*.25,g2=(b+c+e+f)*.25,g3=(d+e+g+h)*.25,g4=(e+f+h+i)*.25;
      float w0=.5*k(g0),w1=.125*k(g1),w2=.125*k(g2),w3=.125*k(g3),w4=.125*k(g4);
      vec3 o=(g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4);
      if(uFirst>.5){float br=max(o.r,max(o.g,o.b));float soft=clamp(br-.42,0.,.9);soft=soft*soft/1.8;o*=max(soft,br-.86)/max(br,1e-4);}
      gl_FragColor=vec4(o,1.);
    }`, { uSrc: { value: null }, uAdd: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uHasAdd: { value: 0 } });

  const upMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uSrc,uBase;uniform vec2 uPx;uniform float uMix;
    void main(){
      vec3 s=texture2D(uSrc,vUv).rgb*4.;
      s+=(texture2D(uSrc,vUv+vec2(uPx.x,0.)).rgb+texture2D(uSrc,vUv-vec2(uPx.x,0.)).rgb+texture2D(uSrc,vUv+vec2(0.,uPx.y)).rgb+texture2D(uSrc,vUv-vec2(0.,uPx.y)).rgb)*2.;
      s+=texture2D(uSrc,vUv+uPx).rgb+texture2D(uSrc,vUv-uPx).rgb+texture2D(uSrc,vUv+vec2(uPx.x,-uPx.y)).rgb+texture2D(uSrc,vUv+vec2(-uPx.x,uPx.y)).rgb;
      gl_FragColor=vec4(texture2D(uBase,vUv).rgb+s/16.*uMix,1.);
    }`, { uSrc: { value: null }, uBase: { value: null }, uPx: { value: new THREE.Vector2() }, uMix: { value: 1 } });

  const finalMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uMain,uBloom,uGod,uNoise;
    uniform vec2 uRes;uniform float uTime,uBloomK,uExposure,uFade,uLetter,uUnder,uLens,uWash,uSeed,uHasGod,uSub;
    ${NOISE}
    vec3 aces(vec3 v){
      v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;
      vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;
      v=a/b;
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);
    }
    vec2 drops(vec2 uv,float asp,out float rim){
      vec2 off=vec2(0.);rim=0.;
      for(int i=0;i<22;i++){
        vec3 h=hash33(vec3(float(i),uSeed,3.));
        vec2 c=vec2(h.x,h.y*1.1);
        float life=clamp(uLens*1.7-hash11(float(i)*7.3+uSeed)*.75,0.,1.);if(life<=0.)continue;
        c.y-=(1.-uLens)*(.05+h.z*.22);
        vec2 d=(uv-c)*vec2(asp,1.);d.y*=.82;
        float r=(.006+pow(h.z,3.)*.045)*(.55+.45*life);
        float wob=1.+.22*vnoise(vec3(atan(d.y,d.x)*3.,float(i),0.));
        float l=length(d)/(r*wob);
        if(l<1.){off-=d/vec2(asp,1.)*(1.15*(1.-l*l*.4))*life;rim+=smoothstep(.55,.98,l)*life*.55+smoothstep(.35,.0,length(d/r-vec2(-.3,.35)))*life;}
      }
      return off;
    }
    void main(){
      vec2 uv=vUv;float asp=uRes.x/uRes.y;
      if(uUnder>.001)uv+=vec2(sin(uv.y*23.+uTime*1.35)+sin(uv.y*51.-uTime*1.9)*.4,cos(uv.x*19.+uTime*1.15))*.00115*uUnder;
      float rim=0.;
      if(uLens>.002)uv+=drops(uv,asp,rim);
      if(uWash>.002){float n=vnoise(vec3(uv*vec2(asp,1.)*5.+vec2(0.,uTime*1.6),uTime*.7));float n2=vnoise(vec3(uv*vec2(asp,1.)*13.-vec2(0.,uTime*2.3),1.));uv+=(vec2(n,n2)-.5)*.055*uWash;}
      vec2 cc=uv-.5;float r2=dot(cc*vec2(asp,1.),cc*vec2(asp,1.));
      vec2 ca=cc*.0014*r2;
      vec3 col=vec3(texture2D(uMain,uv-ca).r,texture2D(uMain,uv).g,texture2D(uMain,uv+ca).b);
      if(uHasGod>.5)col+=texture2D(uGod,uv).rgb;
      col+=texture2D(uBloom,uv).rgb*uBloomK;
      col+=vec3(.5,.75,1.)*rim*.075;
      col*=uExposure;
      col*=1.-smoothstep(.18,1.35,r2)*.46;
      col=aces(col*1.06);
      float l=dot(col,vec3(.2126,.7152,.0722));
      col=mix(vec3(l),col,1.09);
      col+=vec3(.0032,.0022,.0118)*(1.-smoothstep(0.,.42,l));
      col=mix(col,col*vec3(.90,1.02,1.07),(1.-smoothstep(.04,.45,l))*.55);
      col=mix(col,col*vec3(1.05,.975,.99),smoothstep(.45,.92,l)*.6);
      if(uSub>.001){
        vec2 p=(vUv-.5)*vec2(asp,1.);float rr=length(p/vec2(max(asp*.50,.46),.52));
        float glass=smoothstep(.93,1.0,rr);
        vec3 hull=vec3(.004,.007,.012)+vec3(.02,.07,.09)*exp(-pow((rr-1.015)/.012,2.))+vec3(.012,.018,.028)*exp(-pow((rr-1.09)/.03,2.));
        float bolts=smoothstep(.016,.008,length(vec2(fract(atan(p.y,p.x)*3.8197)-.5,(rr-1.055)*5.)/3.8));
        hull+=vec3(.06,.09,.12)*bolts;
        col=mix(col,hull,glass*uSub);
        col+=vec3(.03,.08,.10)*exp(-pow((rr-.88)/.05,2.))*smoothstep(.1,.9,p.y*1.4+p.x*-.6)*uSub;
      }
      col=pow(max(col,0.),vec3(1./2.2));
      float g=hash12(gl_FragCoord.xy+fract(uTime*7.31)*913.)-.5;
      col+=g*(.022*(1.-col*.65));
      col*=1.-uFade;
      // full scope bars on wide screens, only a slim mask on phones held upright
      float bar=mix(.055,max(0.,(1.-asp/2.2)*.5),smoothstep(1.05,1.7,asp))*uLetter;
      col*=smoothstep(bar-.0012,bar+.0012,vUv.y)*smoothstep(bar-.0012,bar+.0012,1.-vUv.y);
      gl_FragColor=vec4(col,dot(col,vec3(.299,.587,.114)));
    }`, {
    uMain: { value: null }, uBloom: { value: null }, uGod: { value: null }, uNoise: U.uNoise, uRes: { value: new THREE.Vector2() }, uTime: U.uTime,
    uBloomK: { value: 0.34 }, uExposure: { value: 1 }, uFade: { value: 0 }, uLetter: { value: 0 }, uUnder: { value: 0 }, uLens: { value: 0 }, uWash: { value: 0 }, uSeed: { value: 1 }, uHasGod: { value: 0 }, uSub: { value: 0 },
  });

  const fxaaMat = mat(/* glsl */`
    varying vec2 vUv;uniform sampler2D uSrc;uniform vec2 uPx;
    void main(){
      vec4 m=texture2D(uSrc,vUv);
      float nw=texture2D(uSrc,vUv+vec2(-1.,1.)*uPx).a,ne=texture2D(uSrc,vUv+vec2(1.,1.)*uPx).a,sw=texture2D(uSrc,vUv+vec2(-1.,-1.)*uPx).a,se=texture2D(uSrc,vUv+vec2(1.,-1.)*uPx).a;
      float lo=min(m.a,min(min(nw,ne),min(sw,se))),hi=max(m.a,max(max(nw,ne),max(sw,se)));
      if(hi-lo<max(.028,hi*.11)){gl_FragColor=vec4(m.rgb,1.);return;}
      vec2 dir=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se));
      float red=max((nw+ne+sw+se)*.03125,1./128.);
      dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+red),-8.,8.)*uPx;
      vec3 a=.5*(texture2D(uSrc,vUv+dir*(1./3.-.5)).rgb+texture2D(uSrc,vUv+dir*(2./3.-.5)).rgb);
      vec4 s0=texture2D(uSrc,vUv-dir*.5),s1=texture2D(uSrc,vUv+dir*.5);
      vec3 b=a*.5+.25*(s0.rgb+s1.rgb);
      float lb=dot(b,vec3(.299,.587,.114));
      gl_FragColor=vec4((lb<lo||lb>hi)?a:b,1.);
    }`, { uSrc: { value: null }, uPx: { value: new THREE.Vector2() } });

  const size = new THREE.Vector2(4, 4);
  function setSize(w, h, ocean) {
    size.set(w, h);
    opaqueRT.setSize(w, h); mainRT.setSize(w, h); ldrRT.setSize(w, h);
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    aoRT.setSize(hw, hh); godRT.setSize(Math.max(2, Math.round(w * Q.godScale)), Math.max(2, Math.round(h * Q.godScale)));
    let x = hw, y = hh;
    for (let i = 0; i < LEVELS; i++) { down[i].setSize(x, y); if (i < LEVELS - 1) up[i].setSize(x, y); x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); }
    const rs = Q.reflScale;
    ocean.reflRT.setSize(Math.max(4, Math.round(w * rs)), Math.max(4, Math.round(h * rs)));
    ocean.uniforms.uRes.value.set(w, h);
  }

  const clear = new THREE.Color(0, 0, 0);
  function render(ctx) {
    const { camera, sky, opaque, sea, air, ocean, fx } = ctx;
    const cy = camera.position.y;
    const underwater = cy < 0;
    renderer.autoClear = true;
    renderer.setClearColor(clear, 1);
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;

    if (cy > -0.35 && ctx.reflect !== false) {
      U.uReflect.value = 1;
      const v = ocean.reflectionCamera(camera);
      const vh = U.uViewH.value; U.uViewH.value = ocean.reflRT.height;
      sky.render(renderer, v, cy, true);
      renderer.autoClear = false; renderer.clearDepth();
      renderer.render(opaque, v);
      renderer.render(air, v);
      renderer.autoClear = true;
      U.uViewH.value = vh; U.uReflect.value = 0;
    }
    U.uViewH.value = size.y;

    renderer.setRenderTarget(opaqueRT);
    sky.render(renderer, camera, cy, false);
    renderer.autoClear = false; renderer.clearDepth();
    renderer.render(opaque, camera);
    if (!underwater) renderer.render(sea, camera);
    renderer.autoClear = true;

    const useAO = Q.ao;
    if (useAO) {
      aoMat.uniforms.uDepth.value = opaqueRT.depthTexture;
      aoMat.uniforms.uProj.value.copy(camera.projectionMatrix);
      aoMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      aoMat.uniforms.uRes.value.set(aoRT.width, aoRT.height);
      pass(aoMat, aoRT);
    }
    compMat.uniforms.uColor.value = opaqueRT.texture; compMat.uniforms.uDepth.value = opaqueRT.depthTexture;
    compMat.uniforms.uAO.value = aoRT.texture; compMat.uniforms.uAOpx.value.set(1 / aoRT.width, 1 / aoRT.height); compMat.uniforms.uUseAO.value = useAO ? 1 : 0;
    pass(compMat, mainRT);

    ocean.uniforms.uScene.value = opaqueRT.texture; ocean.uniforms.uDepth.value = opaqueRT.depthTexture;
    ocean.update(camera);
    renderer.autoClear = false;
    renderer.render(ocean.scene, camera);
    if (underwater) renderer.render(sea, camera);
    renderer.render(air, camera);
    renderer.autoClear = true;

    const useGod = Q.god > 0 && cy < 0.6;
    if (useGod) {
      godMat.uniforms.uDepth.value = mainRT.depthTexture;
      godMat.uniforms.uInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      godMat.uniforms.uCam.value.copy(camera.position);
      if (fx.head) { godMat.uniforms.uHead.value.set(fx.head.pos.x, fx.head.pos.y, fx.head.pos.z, fx.head.power); godMat.uniforms.uHeadDir.value.copy(fx.head.dir); } else godMat.uniforms.uHead.value.w = 0;
      pass(godMat, godRT);
    }

    let src = mainRT;
    for (let i = 0; i < LEVELS; i++) {
      downMat.uniforms.uSrc.value = src.texture; downMat.uniforms.uPx.value.set(1 / src.width, 1 / src.height); downMat.uniforms.uFirst.value = i === 0 ? 1 : 0;
      downMat.uniforms.uHasAdd.value = i === 0 && useGod ? 1 : 0; downMat.uniforms.uAdd.value = godRT.texture;
      pass(downMat, down[i]); src = down[i];
    }
    let acc = down[LEVELS - 1];
    for (let i = LEVELS - 2; i >= 0; i--) {
      upMat.uniforms.uSrc.value = acc.texture; upMat.uniforms.uBase.value = down[i].texture; upMat.uniforms.uPx.value.set(1 / acc.width, 1 / acc.height); upMat.uniforms.uMix.value = 0.92;
      pass(upMat, up[i]); acc = up[i];
    }

    const u = finalMat.uniforms;
    u.uMain.value = mainRT.texture; u.uBloom.value = acc.texture; u.uGod.value = godRT.texture; u.uHasGod.value = useGod ? 1 : 0;
    u.uRes.value.copy(size); u.uBloomK.value = fx.bloom ?? 0.2; u.uExposure.value = fx.exposure ?? 1; u.uFade.value = fx.fade ?? 0; u.uLetter.value = fx.letter ?? 0;
    u.uUnder.value = fx.under ?? (underwater ? 1 : 0); u.uLens.value = fx.lens ?? 0; u.uWash.value = fx.wash ?? 0; u.uSeed.value = fx.seed ?? 1; u.uSub.value = fx.sub ?? 0;
    pass(finalMat, ldrRT);
    fxaaMat.uniforms.uSrc.value = ldrRT.texture; fxaaMat.uniforms.uPx.value.set(1 / size.x, 1 / size.y);
    pass(fxaaMat, null);
  }

  return { setSize, render, size, opaqueRT, mainRT };
}
