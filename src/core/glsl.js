// Shared uniforms + shader chunks. Every surface in the world goes through the same
// atmosphere/water function, which is what keeps air and ocean one continuous place.
import * as THREE from 'three';

const dirFrom = (azDeg, elDeg) => {
  const a = azDeg * Math.PI / 180, e = elDeg * Math.PI / 180;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
};
export { dirFrom };

export const SKY = {
  planetDir: dirFrom(17, 15.5),
  sunDir: dirFrom(58, 2.2),       // the set sun that lights the horizon
  keyDir: dirFrom(52, 24),        // soft planet-light used for shading + shadows
};

export const U = {
  uTime: { value: 0 },
  uPhys: { value: 0 },
  uSunDir: { value: SKY.sunDir.clone() },
  uKeyDir: { value: SKY.keyDir.clone() },
  uPlanetDir: { value: SKY.planetDir.clone() },
  uNoise: { value: null },
  uCaustic: { value: null },
  uWLPos: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -500, 0, 0)) },
  uWLCol: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
  uMist: { value: 0 },
  uPulse: { value: new THREE.Vector4(0, 0, -100, 0) },
  uViewH: { value: 720 },
  uReflect: { value: 0 },
};

export const NOISE = /* glsl */`
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vnoise(vec3 x){
  vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  float n=i.x+i.y*57.+113.*i.z;
  return mix(mix(mix(hash11(n),hash11(n+1.),f.x),mix(hash11(n+57.),hash11(n+58.),f.x),f.y),
             mix(mix(hash11(n+113.),hash11(n+114.),f.x),mix(hash11(n+170.),hash11(n+171.),f.x),f.y),f.z);
}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+11.7;a*=.5;}return s/.9375;}
`;

export const ATMOS = /* glsl */`
uniform vec3 uSunDir;
uniform vec4 uWLPos[4];
uniform vec3 uWLCol[4];
uniform float uMist;
vec3 horizonColor(vec3 d){
  vec2 h=normalize(d.xz+vec2(1e-5));
  float s=max(dot(h,normalize(uSunDir.xz)),0.);
  vec3 c=mix(vec3(.055,.030,.125),vec3(.20,.045,.175),smoothstep(-.4,.75,s));
  return mix(c,vec3(.62,.17,.15),pow(s,7.));
}
vec3 airHaze(vec3 d){
  return mix(horizonColor(d),vec3(.012,.022,.075),smoothstep(0.,.32,max(d.y,0.)));
}
const vec3 W_SIGMA=vec3(.052,.0185,.0145);
vec3 waterInscatter(float y,float dirY){
  float depth=max(-y,0.);
  vec3 c=mix(vec3(.0050,.074,.115),vec3(.0030,.030,.078),smoothstep(2.,34.,depth));
  c=mix(c,vec3(.0009,.0065,.026),smoothstep(28.,125.,depth));
  return c*mix(.42,1.75,smoothstep(-.75,.9,dirY));
}
float lineLight(vec3 ro,vec3 rd,float len,vec3 lp){
  vec3 q=ro-lp;float b=dot(q,rd);float h=sqrt(max(dot(q,q)-b*b,0.)+22.);
  return (atan((len+b)/h)-atan(b/h))/h;
}
vec3 whaleScatter(vec3 ro,vec3 rd,float len,float under){
  vec3 s=vec3(0.);
  for(int i=0;i<4;i++){
    float k=mix(uMist,uWLPos[i].w,under);
    if(k>0.0005) s+=uWLCol[i]*lineLight(ro,rd,min(len,260.),uWLPos[i].xyz)*k;
  }
  return s;
}
float underLength(float a,float b,float dist){
  if(a>=0.&&b>=0.)return 0.;
  if(a<0.&&b<0.)return dist;
  if(a>=0.)return dist*(-b)/(a-b);
  return dist*(-a)/(b-a);
}
uniform float uReflect;
vec3 rayOrigin(){vec3 r=cameraPosition;if(uReflect>.5)r.y=max(-r.y,.01);return r;}
vec3 applyAtmosphere(vec3 col,vec3 wp){
  vec3 ro=rayOrigin();if(uReflect>.5)wp.y=max(wp.y,0.);
  vec3 v=wp-ro;float dist=length(v);vec3 rd=v/max(dist,1e-4);
  float lw=underLength(ro.y,wp.y,dist),la=dist-lw;
  float hf=exp(-max(min(ro.y,wp.y),0.)*.0042);
  float haze=1.-exp(-la*.00046*hf);
  vec3 ac=airHaze(rd);
  vec3 T=exp(-W_SIGMA*lw);
  float midY=ro.y<0.?.5*(ro.y+min(wp.y,0.)):.5*min(wp.y,0.);
  vec3 ins=waterInscatter(midY,ro.y<0.?rd.y:-.12);
  if(ro.y>=0.){col=col*T+ins*(1.-T);col=mix(col,ac,haze);}
  else{col=mix(col,ac,haze);col=col*T+ins*(1.-T);}
  col+=whaleScatter(ro,rd,dist,(ro.y<0.||wp.y<-1.)?1.:0.);
  return col;
}
// attenuation only, for additive glows
vec3 attenuate(vec3 col,vec3 wp){
  vec3 ro=rayOrigin();
  float dist=distance(ro,wp);
  float lw=underLength(ro.y,uReflect>.5?max(wp.y,0.):wp.y,dist);
  return col*exp(-W_SIGMA*lw*.85)*exp(-(dist-lw)*.00046);
}
`;

export const CAUSTIC = /* glsl */`
uniform sampler2D uCaustic;
uniform vec3 uKeyDir;
float causticAt(vec3 wp,float t){
  vec2 p=wp.xz-uKeyDir.xz*wp.y*.22;
  float a=texture2D(uCaustic,p*.043+vec2(t*.013,t*.008)).r;
  float b=texture2D(uCaustic,p*.059-vec2(t*.011,-t*.012)+.37).r;
  return min(a,b);
}
`;

// Light coming off the whale, for nearby surfaces.
export const WHALE_LIT = /* glsl */`
vec3 whaleLight(vec3 wp,vec3 n){
  vec3 s=vec3(0.);
  for(int i=0;i<4;i++){
    vec3 d=uWLPos[i].xyz-wp;float r2=dot(d,d);
    float nl=clamp(dot(n,d*inversesqrt(r2+1.))*.7+.3,0.,1.);
    s+=uWLCol[i]*nl*(260./(r2+160.))*smoothstep(110.,20.,sqrt(r2));
  }
  return s;
}
`;

let patchId = 0;
// Adds atmosphere, caustics, whale spill light + custom code to a built-in PBR material.
export function patch(material, o = {}) {
  const key = o.key || `p${patchId++}`;
  material.userData.patch = o;
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, o.uniforms || {});
    const inst = '#ifdef USE_INSTANCING\n wp4=instanceMatrix*wp4;\n#endif\n';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\n${o.vertexPars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vertexNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vertex || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 wp4=vec4(transformed,1.);\n${inst}vWPos=(modelMatrix*wp4).xyz;}\n${o.vertexEnd || ''}`);
    let fs = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\n${NOISE}\n${ATMOS}\n${CAUSTIC}\n${WHALE_LIT}\n${o.fragPars || ''}`);
    if (o.color) fs = fs.replace('#include <color_fragment>', `#include <color_fragment>\n${o.color}`);
    if (o.rough) fs = fs.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.rough}`);
    if (o.normal) fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal}`);
    if (o.emissive) fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emissive}`);
    fs = fs.replace('#include <opaque_fragment>', `
      vec3 wN=inverseTransformDirection(normal,viewMatrix);
      if(vWPos.y<0.){
        vec3 downwell=mix(vec3(1.),exp(vec3(.030,.0135,.0105)*vWPos.y),.92);
        outgoingLight=max(outgoingLight-totalEmissiveRadiance,0.)*downwell+totalEmissiveRadiance;
        float cs=causticAt(vWPos,uTime)*exp(vWPos.y*.052)*clamp(wN.y*.75+.35,0.,1.);
        outgoingLight+=(diffuseColor.rgb*.9+.012)*vec3(.16,.62,.72)*cs*${(o.caustics ?? 1.6).toFixed(2)};
      }
      outgoingLight+=diffuseColor.rgb*whaleLight(vWPos,wN)*${(o.whaleLit ?? 1.0).toFixed(2)};
      ${o.end || ''}
      outgoingLight=applyAtmosphere(outgoingLight,vWPos);
      #include <opaque_fragment>`);
    sh.fragmentShader = fs;
    material.userData.shader = sh;
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export function stdMat(params, o) { return patch(new THREE.MeshStandardMaterial(params), o); }

// ShaderMaterial pre-wired with shared uniforms.
export function shaderMat({ uniforms = {}, vertex, fragment, ...rest }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, ...uniforms },
    vertexShader: vertex,
    fragmentShader: fragment,
    ...rest,
  });
}
