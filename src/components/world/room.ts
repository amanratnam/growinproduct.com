import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Engine } from "./engine";
import { NOISE } from "./glsl";
import { WORLDS } from "./palettes";

/* A corner room forty-odd floors up in Manhattan, an hour before sunset. The
   room is in metres; the city outside is a scale model a couple of hundred
   units deep, which is all the parallax a few steps of camera can reveal. */

export const ROOM = { x0: -4.7, x1: 4.4, z0: -1.2, z1: 5.4, h: 2.95 };
const PI = Math.PI;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rb = (w: number, h: number, d: number, r: number, s = 4) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
type Part = [THREE.BufferGeometry, number, number, number];
const join = (p: Part[]) => mergeGeometries(p.map(([g, x, y, z]) => (g.index ? g.toNonIndexed() : g).translate(x, y, z)))!;
/* repeatable randomness: the skyline is the same on every visit */
const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/* -------------------------------------------------------------- room -- */

export function createRoom(e: Engine, scale: number) {
  const m = e.mats, g = new THREE.Group(), R = ROOM;
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, cast = true, to: THREE.Object3D = g) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; to.add(o); return o; };

  /* window wall: thick dark aluminium, tall panes over short ones */
  const alu = new THREE.MeshPhysicalMaterial({ color: "#3a3f47", metalness: 0.7, roughness: 0.42, roughnessMap: m.noise, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const pitch = 1.48, bars: Part[] = [], RAIL = 0.92, W = R.x1 - R.x0, D = R.z1 - R.z0;
  for (let x = R.x0 + 0.08; x <= R.x1 + 0.01; x += pitch) bars.push([rb(0.085, R.h, 0.15, 0.008, 2), x, R.h / 2, R.z0]);
  for (const [y, h] of [[0.045, 0.09], [RAIL, 0.08], [R.h - 0.05, 0.1]]) bars.push([rb(W, h, 0.13, 0.008, 2), (R.x0 + R.x1) / 2, y, R.z0]);
  for (let z = R.z0 + pitch; z <= R.z1 + 0.01; z += pitch) bars.push([rb(0.15, R.h, 0.085, 0.008, 2), R.x0, R.h / 2, z]);
  for (const [y, h] of [[0.045, 0.09], [RAIL, 0.08], [R.h - 0.05, 0.1]]) bars.push([rb(0.13, h, D, 0.008, 2), R.x0, y, (R.z0 + R.z1) / 2]);
  put(join(bars), alu);
  /* slim inner beads give each pane its own shadow line */
  const beads: Part[] = [];
  for (let x = R.x0 + 0.08; x < R.x1 - 0.2; x += pitch) for (const [a, b] of [[0.09, RAIL - 0.04], [RAIL + 0.04, R.h - 0.1]]) {
    const w = pitch - 0.085, cx = x + pitch / 2;
    beads.push([new THREE.BoxGeometry(w, 0.016, 0.05), cx, a + 0.008, R.z0], [new THREE.BoxGeometry(w, 0.016, 0.05), cx, b - 0.008, R.z0], [new THREE.BoxGeometry(0.016, b - a, 0.05), cx - w / 2 + 0.008, (a + b) / 2, R.z0], [new THREE.BoxGeometry(0.016, b - a, 0.05), cx + w / 2 - 0.008, (a + b) / 2, R.z0]);
  }
  put(join(beads), m.ink, 0, 0, 0, false);
  const pane = new THREE.MeshPhysicalMaterial({ color: "#cfe2ee", roughness: 0.03, metalness: 0, transparent: true, opacity: 0.07, envMapIntensity: 1.4, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, side: THREE.DoubleSide });
  const glass = put(join([[new THREE.PlaneGeometry(W, R.h), (R.x0 + R.x1) / 2, R.h / 2, R.z0], [new THREE.PlaneGeometry(D, R.h).rotateY(PI / 2), R.x0, R.h / 2, (R.z0 + R.z1) / 2]]), pane, 0, 0, 0, false);
  glass.receiveShadow = false; glass.renderOrder = 3;

  /* slab, soffit and the round column in the corner */
  const plaster = new THREE.MeshPhysicalMaterial({ color: "#ded9d2", roughness: 0.92, bumpMap: m.noise, bumpScale: 0.25 });
  put(new THREE.BoxGeometry(W + 1.2, 0.3, D + 1.2), plaster, (R.x0 + R.x1) / 2, R.h + 0.15, (R.z0 + R.z1) / 2);
  put(rb(W, 0.16, 0.34, 0.012), plaster, (R.x0 + R.x1) / 2, R.h - 0.08, R.z0 + 0.3); put(rb(0.34, 0.16, D, 0.012), plaster, R.x0 + 0.3, R.h - 0.08, (R.z0 + R.z1) / 2);
  put(new THREE.CylinderGeometry(0.31, 0.31, R.h, 96, 1), plaster, R.x0 + 0.72, R.h / 2, R.z0 + 0.72);
  /* the wall behind the camera, felt only as bounced light and shade */
  put(new THREE.BoxGeometry(0.2, R.h, D), plaster, R.x1 + 0.1, R.h / 2, (R.z0 + R.z1) / 2 + 1.6);

  /* rug: concentric tufting, a little uneven */
  const wool = new THREE.MeshPhysicalMaterial({ color: "#e8e2d6", roughness: 1, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color("#fff4e0") });
  wool.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRg;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRg=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vRg; ${NOISE}`).replace("#include <color_fragment>", `
      float rr=length(vRg.xz), an=atan(vRg.z,vRg.x), tuft=.5+.5*sin(rr*128.+vnoise(vec2(an*9.,rr*8.))*3.), tw=.5+.5*sin(an*rr*150.);
      float band=smoothstep(.006,.0,abs(rr-1.22))+smoothstep(.022,.016,abs(rr-1.13));
      diffuseColor.rgb*=(.62+.42*tuft*(.6+.4*tw))*(.88+.24*fbm(vRg.xz*5.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.17,.31)*(.6+.5*tuft),clamp(band,0.,1.));`);
  };
  wool.customProgramCacheKey = () => "wool";
  put(new THREE.LatheGeometry([[0, 0.016], [1.3, 0.016], [1.318, 0.012], [1.325, 0.004], [1.325, 0.0], [0, 0]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 160), wool, 0, 0.001, 0.25);

  /* armchair by the glass */
  const cloth = new THREE.MeshPhysicalMaterial({ color: "#4a5361", roughness: 0.96, bumpMap: m.noise, bumpScale: 0.9, sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color("#cdbfa8") });
  const chair = new THREE.Group(); chair.position.set(-2.72, 0, -0.42); chair.rotation.y = 0.72; g.add(chair);
  const C = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, rx = 0) => { const o = put(rb(w, h, d, r, 8), cloth, x, y, z, true, chair); o.rotation.x = rx; return o; };
  C(0.8, 0.2, 0.74, 0.06, 0, 0.23, 0); C(0.56, 0.17, 0.6, 0.07, 0, 0.4, 0.05); C(0.6, 0.52, 0.19, 0.085, 0, 0.62, -0.25, -0.16); C(0.15, 0.4, 0.72, 0.065, -0.345, 0.39, 0.01); C(0.15, 0.4, 0.72, 0.065, 0.345, 0.39, 0.01);
  const cushion = put(rb(0.4, 0.36, 0.13, 0.062, 8), new THREE.MeshPhysicalMaterial({ color: "#a59d3c", roughness: 0.95, bumpMap: m.noise, bumpScale: 0.8 }), 0.05, 0.62, -0.1, true, chair); cushion.rotation.set(-0.28, 0.1, 0.12);
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(new THREE.CylinderGeometry(0.018, 0.013, 0.14, 20), m.ink, x * 0.32, 0.07, z * 0.29, true, chair);

  /* the hourglass table, with flowers catching the sun */
  const table = new THREE.Group(); table.position.set(-1.72, 0, -0.62); g.add(table);
  put(new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.176, 0.008], [0.172, 0.018], [0.1, 0.06], [0.048, 0.15], [0.036, 0.25], [0.05, 0.36], [0.11, 0.455], [0.192, 0.49], [0.2, 0.502], [0.194, 0.514], [0, 0.516]].map(([x, y]) => new THREE.Vector2(x, y)), 96), m.porcelain, 0, 0, 0, true, table);
  put(new THREE.LatheGeometry([[0, 0], [0.036, 0], [0.05, 0.02], [0.056, 0.06], [0.044, 0.105], [0.026, 0.135], [0.03, 0.155], [0.026, 0.155], [0.022, 0.135], [0, 0.13]].map(([x, y]) => new THREE.Vector2(x, y)), 72), new THREE.MeshPhysicalMaterial({ color: "#5798d7", roughness: 0.18, clearcoat: 1 }), 0, 0.516, 0, true, table);
  const r = rng(91), stems: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [], leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = r() * PI * 2, lean = 0.04 + r() * 0.13, h = 0.2 + r() * 0.17, top = v3(Math.cos(a) * lean, 0.66 + h, Math.sin(a) * lean);
    stems.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(v3(0, 0.6, 0), v3(top.x * 0.2, 0.66 + h * 0.6, top.z * 0.2), top), 12, 0.0026, 6));
    for (let k = 0; k < 9; k++) { const u = k / 9, b = a + k * 2.4, q = new THREE.SphereGeometry(0.021 - u * 0.009, 10, 8); q.scale(1, 0.55, 1); heads.push(q.translate(top.x + Math.cos(b) * 0.024 * (1 - u), top.y + u * 0.024, top.z + Math.sin(b) * 0.024 * (1 - u))); }
    const l = new THREE.SphereGeometry(0.03, 12, 8); l.scale(0.42, 0.08, 1.3); l.rotateX(-0.6 - r() * 0.5); l.rotateY(a); leaves.push(l.translate(top.x * 0.55, 0.66 + h * 0.5, top.z * 0.55));
  }
  put(mergeGeometries(stems)!, new THREE.MeshStandardMaterial({ color: "#5c6b2c", roughness: 0.8 }), 0, 0, 0, true, table);
  put(mergeGeometries(leaves)!, new THREE.MeshPhysicalMaterial({ color: "#6f7f34", roughness: 0.6, clearcoat: 0.3 }), 0, 0, 0, true, table);
  put(mergeGeometries(heads)!, new THREE.MeshPhysicalMaterial({ color: "#f6f1e4", roughness: 0.75, sheen: 0.5, sheenColor: new THREE.Color("#ffe2b0") }), 0, 0, 0, true, table);

  /* dust, only visible where the sun finds it */
  const n = e.tier === "low" ? 70 : 170, P = new Float32Array(n * 3), S = new Float32Array(n), q = rng(17);
  for (let i = 0; i < n; i++) { P.set([-3.4 + q() * 6.2, 0.15 + q() * 2.2, -1 + q() * 3.2], i * 3); S[i] = q(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(P, 3)); dg.setAttribute("aS", new THREE.BufferAttribute(S, 1));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: e.shared.uTime, uPx: { value: 1 } },
    vertexShader: `attribute float aS; uniform float uTime,uPx; varying float vA; void main(){ vec3 p=position; p+=vec3(sin(uTime*.13+aS*40.),sin(uTime*.1+aS*70.)*.7,cos(uTime*.11+aS*55.))*.16; vA=(.35+.65*sin(uTime*.6+aS*90.))*(.4+.6*aS); vec4 v=modelViewMatrix*vec4(p,1.); gl_PointSize=clamp((2.+3.*aS)*9./-v.z,1.,6.); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.78,.48)*max(vA,0.)*.55*smoothstep(.5,.0,d),1.); }` }));
  dust.frustumCulled = false; g.add(dust);
  void scale;
  return g;
}

/* -------------------------------------------------------------- city -- */

const GROUND = 17;

/* Every building is a unit box; its size, colour, age and window pattern are
   per-instance numbers, and the facade is computed from them. */
const CITY_V = /* glsl */ `
  attribute vec4 aBox; attribute vec4 aLook; /* size xyz, turn · tint, style, seed, crown */
  varying vec3 vL, vN, vW, vS; varying vec4 vK; varying float vT;
  void main(){
    vec3 s=aBox.xyz, p=position*s; float c=cos(aBox.w), q=sin(aBox.w); mat3 r=mat3(c,0.,-q,0.,1.,0.,q,0.,c);
    vL=p; vS=s; vK=aLook; vT=position.y; vN=normal; vec4 w=modelMatrix*instanceMatrix*vec4(r*p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
    vK.w=aLook.w; vN=normal; vS=s; 
  }`;
const HAZE = /* glsl */ `
  uniform vec3 uSun, uSunC, uSky, uHaze, uGlow;
  vec3 haze(vec3 c, vec3 w){ vec3 d=w-cameraPosition; float l=length(d); d/=l; float a=.86*(1.-exp(-pow(l/205.,1.9))); a=mix(a,1.,smoothstep(165.,242.,l));
    float low=exp(-max(w.y+${GROUND.toFixed(1)},0.)*.055); a=clamp(a+low*.2*smoothstep(45.,140.,l),0.,1.);
    vec3 h=uHaze+uGlow*pow(max(dot(d,uSun),0.),5.)*.5; return mix(c,h,a); }`;
const CITY_F = /* glsl */ `
  varying vec3 vL, vN, vW, vS; varying vec4 vK; varying float vT; ${NOISE} ${HAZE}
  uniform mat3 uTurn;
  vec3 stone(float t){ vec3 a=vec3(.58,.40,.27), b=vec3(.74,.60,.44), c=vec3(.80,.74,.65), d=vec3(.40,.25,.19), e=vec3(.62,.63,.64); return t<.25?mix(a,b,t*4.):t<.5?mix(b,c,t*4.-1.):t<.75?mix(c,d,step(.6,fract(t*4.))):mix(d,e,t*4.-3.); }
  void main(){
    vec3 n=normalize(vN), W=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(W,cameraPosition-vW)<0.) W=-W;
    vec3 V=normalize(vW-cameraPosition); float seed=vK.z, style=vK.y;
    float y=vL.y+vS.y*.5; bool roof=n.y>.5;
    vec3 base=stone(vK.x)*(.82+.3*h21(vec2(seed*91.,3.)));
    float ndl=max(dot(W,uSun),0.); vec3 col; float occ=mix(.42,1.,smoothstep(0.,13.,y+vK.w));
    vec3 sky=mix(uSky,uHaze,.18);
    if(roof){
      vec2 q=vL.xz; float t=fbm(q*1.7+seed*40.); float edge=smoothstep(.0,.12,min(vS.x*.5-abs(q.x),vS.z*.5-abs(q.y)));
      col=mix(vec3(.62,.54,.46),vec3(.25,.23,.23)+.16*t,edge); float plant=step(.62,h21(floor(q*.9)+seed*7.))*edge; col=mix(col,vec3(.46,.44,.43),plant*.7);
      col*=uSunC*max(uSun.y,0.)*2.2+sky*.62;
    } else {
      float u=abs(n.x)>.5?vL.z:vL.x, w=abs(n.x)>.5?vS.z:vS.x; float fh=style>1.5?.3:.27+.08*fract(seed*7.3), ww=style<.5?.17+.07*fract(seed*3.1):style<1.5?.24:.21;
      vec2 g=vec2((u+w*.5)/ww,y/fh), id=floor(g), f=fract(g), aa=fwidth(g); float far=smoothstep(.32,1.1,max(aa.x,aa.y));
      vec2 lo=style<.5?vec2(.27,.24):style<1.5?vec2(.05,.09):vec2(.3,.0), hi=style<.5?vec2(.73,.78):style<1.5?vec2(.95,.93):vec2(.86,1.);
      vec2 e=smoothstep(lo-aa,lo+aa,f)*smoothstep(hi+aa,hi-aa,f); float win=e.x*e.y; float area=(hi.x-lo.x)*(hi.y-lo.y); win=mix(win,area,far);
      if(style>1.5) win*=mix(smoothstep(.16-aa.y,.16+aa.y,f.y),.84,far);
      /* cornice, base course, a band every so often */
      float band=smoothstep(.16,.1,vS.y-y)+smoothstep(.482,.494,abs(fract(y/(fh*(9.+floor(seed*8.))))-.5))*step(style,.5); band=clamp(band,0.,1.)*(1.-far*.5); win*=1.-band;
      float dirt=fbm(vec2(u*.8+seed*17.,y*.35)); vec3 wall=base*(.78+.36*dirt); if(style>.5&&style<1.5) wall=mix(vec3(.24,.27,.31),vec3(.55,.56,.57),fract(seed*5.7)); if(style>1.5) wall=mix(vec3(.80,.76,.70),vec3(.70,.60,.49),fract(seed*2.3));
      wall*=1.+band*.18; float recess=style<.5?.72+.28*smoothstep(hi.y,hi.y-.3,f.y):1.;
      vec3 lit=wall*(uSunC*ndl*1.75+sky*(.4+.2*W.z)*occ+uGlow*.03);
      /* glass: sky in it, the sun in it if the angle is right, a lamp here and there */
      vec3 R=reflect(V,W); float fres=.16+.84*pow(1.-max(dot(-V,W),0.),4.); float wob=h21(id+seed*31.)-.5;
      vec3 rs=mix(uHaze*1.05,uSky,smoothstep(-.05,.55,R.y+wob*.12)); float gl=pow(max(dot(normalize(R+vec3(wob*.07,wob*.05,0.)),uSun),0.),style>.5?60.:140.);
      vec3 pane=mix(vec3(.05,.065,.085),rs,clamp(fres+(style>.5&&style<1.5?.42:.12),0.,1.))*recess*mix(.7,1.,occ)+uSunC*gl*(style>.5?5.:3.)*step(.2,wob+.5)+uSunC*ndl*.1;
      float lamp=step(.93,h21(id*1.7+seed*11.))*(1.-far); pane+=vec3(1.,.62,.27)*lamp*.42*(1.-ndl);
      col=mix(lit,pane,win);
    }
    gl_FragColor=vec4(haze(col*mix(.6,1.,occ),vW),1.);
  }`;

export function createCity(e: Engine) {
  const g = new THREE.Group(), r = rng(20011), w = WORLDS.golden, lite = e.tier === "low";
  const c = (h: string, k = 1) => ({ value: new THREE.Color(h).multiplyScalar(k) });
  const light = { uSun: { value: new THREE.Vector3(...w.dir).normalize() }, uSunC: c("#ffae5c", 1.25), uSky: c("#5f8fc6"), uHaze: c("#efcaa6", 1.0), uGlow: c("#ffb25e", 0.7) };
  type B = { x: number; y: number; z: number; w: number; h: number; d: number; a: number; tint: number; style: number; seed: number; base: number };
  const list: B[] = [], TURN = 0.3, ct = Math.cos(TURN), st = Math.sin(TURN);
  const add = (x: number, z: number, W: number, h: number, D: number, tint: number, style: number, base = 0, a = TURN) => list.push({ x, z, y: -GROUND + base + h / 2, w: W, h, d: D, a, tint, style, seed: r(), base });

  /* landmarks first, so the grid can leave room for them */
  const marks: [number, number, number][] = [];
  const spires: THREE.BufferGeometry[] = [];
  const cyl = (x: number, z: number, y: number, r0: number, r1: number, h: number, s = 12) => spires.push(new THREE.CylinderGeometry(r1, r0, h, s).translate(x, y + h / 2 - GROUND, z).toNonIndexed());
  /* the one everybody knows: podium, setbacks, crown, mast */
  const empire = (x: number, z: number, k: number) => {
    marks.push([x, z, 13 * k]);
    const T = 0.36;
    ([[13, 2.6, 7.6, 0], [10.4, 7.5, 6.6, 0], [8.6, 10.4, 6, 0], [6.6, 27, 5.0, 0], [7.4, 24.6, 3.4, 0], [5.2, 29, 4.2, 0], [4.0, 30.8, 3.2, 0], [2.7, 32.2, 2.3, 0]] as const).forEach(([W, h, D]) => add(x, z, W * k, h * k, D * k, T, 2, 0));
    cyl(x, z, 32 * k, 0.95 * k, 0.75 * k, 3.2 * k, 16); cyl(x, z, 35.2 * k, 0.75 * k, 0.28 * k, 1.5 * k, 16); cyl(x, z, 36.6 * k, 0.17 * k, 0.05 * k, 6.2 * k, 8);
  };
  /* stacked arches and a needle */
  const chrysler = (x: number, z: number, k: number) => {
    marks.push([x, z, 8 * k]);
    add(x, z, 7 * k, 9 * k, 7 * k, 0.45, 0); add(x, z, 4.3 * k, 24 * k, 4.3 * k, 0.48, 2);
    for (let i = 0; i < 7; i++) cyl(x, z, (24 + i * 0.95) * k, (2.2 - i * 0.28) * k, (1.86 - i * 0.28) * k, 0.98 * k, 20);
    cyl(x, z, 30.4 * k, 0.26 * k, 0.03 * k, 6 * k, 8);
  };
  const slim = (x: number, z: number, W: number, h: number, style: number, tint = 0.4) => { marks.push([x, z, W * 1.2]); add(x, z, W, h, W, tint, style); add(x, z, W * 0.62, h + 0.9, W * 0.62, tint, 1); };
  empire(-78, -86, 1);
  chrysler(-31, -118, 0.92);
  slim(-128, -62, 3.1, 40, 1); slim(-118, -112, 5.4, 33, 1); slim(-55, -142, 3.0, 43, 2, 0.4); slim(-96, -46, 6.2, 27, 1);
  slim(-8, -98, 5.2, 34, 1); slim(17, -120, 6.4, 38, 2); slim(-60, -52, 4.6, 21, 0, 0.1); slim(-144, -24, 5.6, 32, 2); slim(-104, 6, 6.4, 30, 1); slim(38, -96, 6, 30, 1);
  /* the white slab with fins, close enough to read its floors */
  marks.push([-44, -21, 10]); add(-44, -21, 5.2, 24.5, 11, 0.5, 2); add(-44, -21, 3.2, 26, 7, 0.5, 1);

  /* the grid: long blocks between avenues, split into lots */
  const BX = 8.4, BZ = 21, SX = 1.7, SZ = 2.6, far = lite ? 190 : 226;
  for (let i = -30; i <= 30; i++) for (let j = -13; j <= 13; j++) {
    const lots = 4 + Math.floor(r() * 2);
    for (let q = 0; q < lots; q++) for (const side of [-1, 1]) {
      const l = BZ / lots, gx = i * (BX + SX) + side * BX * 0.255, gz = j * (BZ + SZ) + (q - (lots - 1) / 2) * l;
      const x = gx * ct + gz * st, z = -gx * st + gz * ct, R = Math.hypot(x, z), a = r(), b = r(), c0 = r(), d0 = r();
      if (R > far || R < 13 || (z > 14 && x > -20) || (x > 95) || z > 70) continue;
      if (R > 130 && side > 0 && a < 0.35) continue;
      if (marks.some(([mx, mz, mr]) => Math.hypot(x - mx, z - mz) < mr * 0.72)) continue;
      /* midtown swells ahead and to the right; the near blocks stay low */
      const mid = Math.exp(-(((x + 55) / 62) ** 2) - (((z + 100) / 46) ** 2)), near = THREE.MathUtils.smoothstep(R, 16, 62);
      let h = 2.6 + a * a * 6.5 + near * (b > 0.72 ? c0 * 9 : 0) + mid * near * (b * 15 + (c0 > 0.8 ? 7 : 0));
      h = Math.min(h, lerpN(8.2, 40, near));
      const style = h > 15 ? (d0 < 0.55 ? 1 : 2) : d0 < 0.9 ? 0 : 1, W = BX * (0.4 + b * 0.09), D = l * (0.84 + c0 * 0.13), t = Math.floor(a * 97) % 10 / 10;
      add(x, z, W, h, D, t, style);
      /* prewar setbacks, bulkheads */
      if (h > 6.5 && style === 0) { add(x, z, W * 0.74, 1.5 + c0 * 2, D * 0.74, t, 0, h); if (h > 10) add(x, z, W * 0.45, 1.6, D * 0.45, t, 0, h + 1.5 + c0 * 2); }
      else if (R < 120) add(x + (b - 0.5) * W * 0.4, z + (c0 - 0.5) * D * 0.4, 0.8 + b, 0.45 + c0 * 0.4, 0.8 + c0, 0.9, 1, h);
      /* a water tank on every few roofs */
      if (R < 85 && d0 > 0.35 && d0 < 0.72 && style === 0 && h < 12) {
        const tx = x + (c0 - 0.5) * W * 0.5, tz = z + (a - 0.5) * D * 0.5, top = h > 6.5 ? h + 1.5 + c0 * 2 : h;
        cyl(tx, tz, top, 0.03, 0.03, 0.5, 4); cyl(tx, tz, top + 0.42, 0.29, 0.28, 0.62, 14); cyl(tx, tz, top + 1.04, 0.32, 0.02, 0.24, 14);
      }
    }
  }
  const n = list.length, box = new THREE.BoxGeometry(1, 1, 1), aBox = new Float32Array(n * 4), aLook = new Float32Array(n * 4);
  const city = new THREE.InstancedMesh(box, new THREE.ShaderMaterial({ vertexShader: CITY_V, fragmentShader: CITY_F, uniforms: { ...light, uTurn: { value: new THREE.Matrix3() } } }), n), M = new THREE.Matrix4();
  list.forEach((b, i) => { city.setMatrixAt(i, M.makeTranslation(b.x, b.y, b.z)); aBox.set([b.w, b.h, b.d, b.a], i * 4); aLook.set([b.tint, b.style, b.seed, b.base], i * 4); });
  box.setAttribute("aBox", new THREE.InstancedBufferAttribute(aBox, 4)); box.setAttribute("aLook", new THREE.InstancedBufferAttribute(aLook, 4));
  city.frustumCulled = false; g.add(city);

  const tops = new THREE.Mesh(mergeGeometries(spires)!, new THREE.ShaderMaterial({ uniforms: light, vertexShader: `varying vec3 vW,vN; void main(){ vN=normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW,vN; ${NOISE} ${HAZE} void main(){ vec3 n=normalize(vN); float tall=smoothstep(4.,9.,vW.y); vec3 b=mix(vec3(.42,.28,.19),vec3(.62,.62,.63),tall)*(.8+.3*vnoise3(vW*3.)); vec3 c=b*(uSunC*max(dot(n,uSun),0.)*2.6+uSky*.55); gl_FragColor=vec4(haze(c,vW),1.); }` }));
  tops.frustumCulled = false; g.add(tops);

  /* streets, a river, and the far shore dissolving into haze */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(560, 560).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: { ...light, uTime: e.shared.uTime, uO: { value: new THREE.Vector2(ct, st) } }, vertexShader: `varying vec3 vW,vP; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW,vP; uniform float uTime; uniform vec2 uO; ${NOISE} ${HAZE} void main(){ vec2 q=vec2(vP.x*uO.x-vP.z*uO.y,vP.x*uO.y+vP.z*uO.x); float l=length(vP.xz); vec3 c=vec3(.15,.13,.13)*(.7+.6*fbm(q*.6));
      vec2 k=abs(fract(vec2(q.x/${(BX + SX).toFixed(2)},q.y/${(BZ + SZ).toFixed(2)})+.5)-.5); float ave=smoothstep(.41,.43,k.x); c=mix(c,vec3(.2,.17,.15),ave);
      float car=step(.8,h21(floor(vec2(q.x*3.,q.y*1.4-uTime*.8*sign(fract(q.x*1.5)-.5)))))*ave; c+=vec3(1.,.72,.4)*car*.22*smoothstep(90.,30.,l);
      gl_FragColor=vec4(haze(c,vW),1.); }` }));
  ground.position.y = -GROUND; ground.frustumCulled = false; g.add(ground);
  return g;
}
const lerpN = (a: number, b: number, k: number) => a + (b - a) * k;
