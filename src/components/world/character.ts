import * as THREE from "three";
import { NOISE } from "./glsl";
import type { Mats } from "./models";
import { clamp, lerp } from "./timeline";

/* The people. Sculpted, skinned pieces (scripts/build-cast.mjs) worn on one
   skeleton and posed entirely by inverse kinematics: feet are told where to stand and
   hands what to hold, and the joints work themselves out. Every pose is a
   pure function of its inputs, so walking can be scrubbed by scroll. */

type Piece = { name: string; lo: number[]; hi: number[]; nv: number; ni: number };
type Header = { leg: number; bones: string[]; parent: number[]; joints: number[][]; pieces: Piece[] };
export type CharacterData = { head: Header; geos: Record<string, THREE.BufferGeometry> };

const files = new Map<string, Promise<CharacterData>>();
function load(file: string) {
  let f = files.get(file);
  if (!f) {
    f = fetch(`/world/cast-${file}.bin.gz`).then(async (r) => {
      if (!r.ok || !r.body) throw new Error("cast missing");
      const buf = await r.arrayBuffer(), u8 = new Uint8Array(buf);
      /* some hosts unzip .gz in transit; only inflate if it's still zipped */
      const raw = u8[0] === 0x1f && u8[1] === 0x8b ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : buf;
      return parse(raw);
    });
    files.set(file, f);
  }
  return f;
}
export const loadCharacter = () => load("lead");
function parse(raw: ArrayBuffer): CharacterData {
  const n = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))) as Header;
  let o = 4 + n;
  const take = (b: number) => { const s = raw.slice(o, o + b); o += b; return s; };
  const geos: CharacterData["geos"] = {};
  for (const p of head.pieces) {
    const undelta = (a: Int16Array | Uint8Array, st: number, wrap: (v: number) => number) => {
      const out = new Float32Array(a.length), c = a.length / st;
      for (let k = 0; k < st; k++) { let l = 0; for (let i = 0; i < c; i++) { l = wrap(l + a[k * c + i]); out[i * st + k] = l; } }
      return out;
    };
    const s16 = (v: number) => (v << 16) >> 16, u = (v: number) => v & 255;
    const pos = undelta(new Int16Array(take(p.nv * 6)), 3, s16);
    const ao = undelta(new Uint8Array(take(p.nv)), 1, u), si = undelta(new Uint8Array(take(p.nv * 4)), 4, u), sw = undelta(new Uint8Array(take(p.nv * 4)), 4, u);
    const di = new Int32Array(take(p.ni * 4)), idx = new Uint32Array(p.ni);
    let l = 0;
    for (let i = 0; i < p.ni; i++) idx[i] = l += di[i];
    for (let i = 0; i < pos.length; i++) { const k = i % 3; pos[i] = p.lo[k] + (pos[i] / 16383) * (p.hi[k] - p.lo[k]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aAo", new THREE.BufferAttribute(ao.map((v) => v / 255), 1));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(si), 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(sw.map((v) => v / 255), 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    geos[p.name] = g;
  }
  return { head, geos };
}

export async function loadCrowd(): Promise<CharacterData> {
  const [a, b] = await Promise.all([load("lead-lite"), load("crowd")]);
  return { head: a.head, geos: { ...a.geos, ...b.geos } };
}

/* ---------------------------------------------------------- materials -- */

type Weave = "knit" | "rib" | "twill" | "jersey" | "skin" | "hair" | "shoe" | "leather" | "clay" | "beanie";
type Print = "plain" | "plaid" | "stripe" | "denim";

/* Cloth is height, not a picture: stitches are evaluated in the garment's own
   rest pose, so they bend with the body and stay crisp at any distance. */
const HEIGHT: Record<Weave, string> = {
  knit: `
    float ax=abs(p.x); vec2 q=vec2(ax-.152,p.y-1.13); float s=q.x*.766-q.y*.643, r=q.x*.643+q.y*.766; vec2 uv;
    if(s>.03&&ax>.17) uv=vec2(atan(p.z,r)*5.4,s*58.); else uv=vec2(atan(p.x,p.z)*13.,p.y*56.);
    bool rib=(s>.36&&ax>.3)||p.y<.772||(p.y>1.15&&ax<.13);
    float x=fract(uv.x), a=abs(x-.5);
    if(rib) return smoothstep(.0,.3,a)*.9+.1*cos(uv.y*6.283);
    float leg=1.-smoothstep(.1,.25,abs(a-.25)*1.35);
    return leg*(.45+.55*cos(6.283*(uv.y+a*1.1)));`,
  rib: `
    float ax=abs(p.x); vec2 q=vec2(ax-.152,p.y-1.13); float s=q.x*.766-q.y*.643, r=q.x*.643+q.y*.766;
    float u=(s>.03&&ax>.17)?atan(p.z,r)*3.4:atan(p.x,p.z)*8.; float v=(s>.03&&ax>.17)?s*70.:p.y*70.;
    float a=abs(fract(u)-.5); return smoothstep(.02,.34,a)*.85+.15*cos(v*6.283+a*5.);`,
  beanie: `float a=atan(p.x,p.z+.02)*7.6; float r=abs(fract(a)-.5); return smoothstep(.02,.36,r)*.8+.2*cos(p.y*420.+r*5.);`,
  twill: `float a=atan(p.z,abs(p.x)-.088); return .5+.5*sin((a*18.+p.y*420.));`,
  jersey: `return .5+.3*sin(p.x*900.)*sin(p.y*900.)+.2*sin(p.z*840.);`,
  hair: `float n=vnoise3(p*vec3(70.,34.,70.)); return n*.7+.2+.3*sin(p.x*210.+p.z*190.+n*7.);`,
  leather: `return vnoise3(p*210.)*.7+vnoise3(p*90.)*.3;`,
  skin: "", shoe: "", clay: "", // smooth: no height, no extra cost
};
const AMP: Record<Weave, string> = { knit: ".0044", rib: ".0046", beanie: ".0042", twill: ".0006", jersey: ".0003", skin: ".0002", hair: ".0022", shoe: ".0003", leather: ".0006", clay: ".0004" };
const PERIOD: Record<Weave, string> = { knit: ".0125", rib: ".018", beanie: ".018", twill: ".0085", jersey: ".007", skin: ".011", hair: ".012", shoe: ".006", leather: ".006", clay: ".011" };
const TINT: Partial<Record<Weave, string>> = {
  knit: "diffuseColor.rgb*=mix(1.,.45+.7*hC,lod)*(.88+.26*vnoise3(vRest*70.));",
  rib: "diffuseColor.rgb*=mix(1.,.48+.66*hC,lod)*(.88+.26*vnoise3(vRest*70.));",
  beanie: "diffuseColor.rgb*=mix(1.,.5+.64*hC,lod)*(.9+.22*vnoise3(vRest*80.));",
  twill: "diffuseColor.rgb*=mix(1.,.76+.42*hC,lod)*(.84+.32*vnoise3(vRest*30.));",
  jersey: "diffuseColor.rgb*=.93+.14*vnoise3(vRest*24.);",
  hair: "diffuseColor.rgb*=.55+.8*hC;",
  leather: "diffuseColor.rgb*=.8+.35*hC;",
  /* blush on the cheeks, nose and ears; warmth wherever light can't reach */
  skin: `vec3 sp=vec3(abs(vRest.x),vRest.yz); float ck=exp(-pow(length((sp-vec3(.083,1.366,.118))*vec3(1.,1.2,1.))/.038,2.))+.6*exp(-pow(length(sp-vec3(0.,1.385,.176))/.022,2.))+.5*smoothstep(.155,.175,sp.x);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.16,.11),ck*.36); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.07,.05),smoothstep(.55,.1,vAo)*.35);
    if(vRest.z>.06&&abs(vRest.x)<.075&&vRest.y>1.27&&vRest.y<1.375){
      /* uMouth: how open, how wide, how much of a smile, a lean to one side */
      vec2 q=vRest.xy-vec2(uMouth.w*.006,1.333); float w=.031+.016*uMouth.y, c=uMouth.z*(7.+uMouth.y*1.5), aw=fwidth(q.y)+.0004;
      float top=c*q.x*q.x+uMouth.w*q.x*.12, u=clamp(abs(q.x)/w,0.,1.), arch=sqrt(max(0.,1.-u*u));
      float deep=uMouth.x*.046*pow(arch,.8), y=q.y-top;
      float in_=smoothstep(aw,-aw,max(y,-(y+deep)))*step(u,.999)*smoothstep(.0,.004,deep);
      vec3 cave=mix(vec3(.11,.012,.016),vec3(.2,.03,.03),smoothstep(-.03,0.,y));
      cave=mix(cave,vec3(.72,.17,.16)*(.75+.5*smoothstep(-deep,-deep*.4,y)),smoothstep(aw,-aw,length((vec2(q.x,y+deep*1.02))/vec2(w*.62,max(deep*.5,.001)))-1.));
      float teeth=smoothstep(aw,-aw,-(y+min(deep*.42,.0125)))*smoothstep(.98,.9,u); cave=mix(cave,vec3(.93,.93,.9)*(.8+.2*smoothstep(-.012,-.002,y)),teeth);
      float rim=1.-smoothstep(.0,.0022+aw,abs(min(max(y,-(y+deep)),.01))); rim*=smoothstep(1.02,.96,u);
      diffuseColor.rgb=mix(diffuseColor.rgb,cave,in_);
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.3,.05,.04),diffuseColor.rgb*vec3(.5,.24,.2),.5),rim*(1.-in_*.5)*.9);
      /* lower lip catches light; corners tuck in */
      float lip=exp(-pow((y+deep+.0085)/.0052,2.))*smoothstep(1.,.35,u); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.02,.66,.62),lip*.6);
      vec2 e=vec2(abs(q.x)-w,q.y-c*w*w); diffuseColor.rgb*=1.-.42*exp(-dot(e,e)/.000022);
    }`,
  shoe: `float up=smoothstep(.038,.041,vRest.y); float toe=smoothstep(.106,.109,vRest.z); vec3 pan=mix(diffuseColor.rgb,vec3(.92,.94,.96),toe);
    float sw=abs(vRest.x)-.092; float stripe=smoothstep(.006,.003,abs((vRest.y-.062)-(vRest.z-.02)*.42-.0))*step(.012,abs(sw))*step(vRest.z,.07)*step(-.03,vRest.z); pan=mix(pan,vec3(.92,.94,.96),stripe);
    diffuseColor.rgb=mix(vec3(.93,.95,.97)*(.9+.1*sin(vRest.z*700.)*step(vRest.y,.02)),pan,up);`,
};
const PRINT: Record<Print, string> = {
  plain: "",
  plaid: `{ float ax=abs(vRest.x); vec2 q=vec2(ax-.152,vRest.y-1.13); float s=q.x*.766-q.y*.643; vec2 g=(s>.05&&ax>.17)?vec2(s*15.,atan(vRest.z,q.x*.643+q.y*.766)*1.6):vec2(vRest.y*15.,atan(vRest.x,vRest.z)*3.2);
    vec2 b=smoothstep(.46,.5,abs(fract(g)-.5)*2.*.5+.25), l=smoothstep(.06,.03,abs(fract(g+.25)-.5)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.45,(b.x+b.y)*.42); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.96,.9),max(l.x,l.y)*.55); }`,
  stripe: `diffuseColor.rgb=mix(diffuseColor.rgb,uTwo,smoothstep(.48,.52,abs(fract(vRest.y*uFreq)-.5)*2.));`,
  denim: `diffuseColor.rgb*=.82+.3*vnoise3(vRest*vec3(260.,40.,260.)); { float st=smoothstep(.0022,.0012,abs(abs(vRest.x)-.086)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.62,.3),st*step(.5,fract(vRest.y*90.))*step(.98,vRest.y)); }`,
};

/* Fuzz is a rim term of its own rather than a full sheen lobe: with eight
   people on stage that is most of the difference between 30 and 60 fps. */
export function cloth(kind: Weave, color: string, o: THREE.MeshStandardMaterialParameters & { fuzz?: string; print?: Print; two?: string; freq?: number } = {}) {
  const { print = "plain", two = "#ffffff", freq = 14, fuzz = "#000000", ...rest } = o, bumpy = HEIGHT[kind] !== "";
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...rest });
  const u = { uTwo: { value: new THREE.Color(two) }, uFreq: { value: freq }, uMouth: { value: new THREE.Vector4(0, 0.3, 0.8, 0) }, uFuzz: { value: new THREE.Color(fuzz) } };
  m.userData.mouth = u.uMouth.value;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAo; varying vec3 vRest; varying float vAo;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest=position; vAo=aAo;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vRest; varying float vAo; uniform vec3 uTwo; uniform float uFreq; uniform vec4 uMouth; uniform vec3 uFuzz; ${NOISE}
        ${bumpy ? `float clothH(vec3 p){ ${HEIGHT[kind]} }` : ""}`)
      .replace("#include <color_fragment>", `
        vec3 rx=dFdx(vRest), ry=dFdy(vRest); float hC=${bumpy ? "clothH(vRest)" : ".5"};
        /* stitches fade out before they get small enough to shimmer */
        float lod=smoothstep(${PERIOD[kind]}*.42,${PERIOD[kind]}*.12,max(length(rx),length(ry)));
        ${PRINT[print]}
        ${TINT[kind] ?? ""}
        diffuseColor.rgb*=mix(vec3(${kind === "skin" ? ".62,.36,.3" : ".5,.48,.52"}),vec3(1.),vAo);`)
      .replace("#include <opaque_fragment>", "outgoingLight+=uFuzz*pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.)*(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse)*1.6;\n#include <opaque_fragment>")
      .replace("#include <normal_fragment_maps>", !bumpy ? "#include <normal_fragment_maps>" : `#include <normal_fragment_maps>
        if(lod>.02){ float amp=${AMP[kind]}*lod*3.;
          vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition); vec2 dh=vec2(clothH(vRest+rx)-hC,clothH(vRest+ry)-hC)*amp;
          vec3 r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1);
          vec3 g=sign(det)*(dh.x*r1+dh.y*r2); normal=normalize(abs(det)*normal-g); }`);
  };
  m.customProgramCacheKey = () => `cloth-${kind}-${print}`;
  return m;
}

/* ----------------------------------------------------------- wardrobe -- */

/* A person is a list of pieces and what each is made of. */
export type Look = { wear: Record<string, THREE.Material>; skin: string; eyes: string; lid: string; glasses?: string; scale?: [number, number]; head?: number };
const soft = (c: string) => ({ fuzz: c });
const skinOf = (c: string) => cloth("skin", c, { roughness: 0.46, fuzz: "#ffb090" });
const hairOf = (c: string, s: string) => cloth("hair", c, { roughness: 0.42, fuzz: s });
const laces = () => cloth("jersey", "#f2f7fb", { roughness: 0.8 });

const LOOKS: Record<string, () => Look> = {
  /* the operator: roll-neck, satchel, beanie on the back of the head */
  lead: () => {
    const k = skinOf("#e3a27c");
    return { skin: "#e3a27c", eyes: "#6b3d1e", lid: "#d7936c", glasses: "#2b2a2c", wear: {
      turtle: cloth("knit", "#a59d3c", { roughness: 0.95, ...soft("#efeac0") }), satchel: cloth("leather", "#3a4a3a", { roughness: 0.6 }), joggers: cloth("twill", "#2c4a70", soft("#8fb0d8")),
      shoes: cloth("shoe", "#4c83b8", { roughness: 0.6 }), laces: laces(), head: k, hands: k, brows: hairOf("#2e1a12", "#8a5a38"), hairMessy: hairOf("#3b2217", "#b9794a"), hatBack: cloth("beanie", "#8f8a34", { roughness: 0.95, ...soft("#efeac0") }),
    } };
  },
  /* the designer: bobble hat, long hair, cropped wide trousers */
  mia: () => {
    const k = skinOf("#ecb08c");
    return { skin: "#ecb08c", eyes: "#5a3318", lid: "#dd9c78", scale: [0.95, 0.945], wear: {
      turtle: cloth("rib", "#6fa6db", { roughness: 0.95, ...soft("#d6eaff") }), wide: cloth("twill", "#a39c42", soft("#efeac0")), shins: k, shoes: cloth("shoe", "#8d9a4a", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#4a2d1c", "#a8714a"), hairLong: hairOf("#5b3a26", "#cf9463"), hatPom: cloth("beanie", "#aaa446", { roughness: 0.95, ...soft("#f5f2d8") }),
    } };
  },
  /* the release engineer: hoodie, full beard, striped beanie */
  theo: () => {
    const k = skinOf("#7d4a2e");
    return { skin: "#7d4a2e", eyes: "#3a2114", lid: "#6d3f27", scale: [1.06, 1.0], wear: {
      hoodie: cloth("jersey", "#e3eef8", { roughness: 0.92, ...soft("#ffffff") }), joggers: cloth("twill", "#1f3a5c", soft("#7d9cc8")), shoes: cloth("shoe", "#aaa446", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#1b120e", "#5a4030"), beardFull: hairOf("#1b120e", "#5f4433"), hatLow: cloth("beanie", "#4f8fd0", { print: "stripe", two: "#eaf3fb", freq: 26, roughness: 0.95, ...soft("#d6eaff") }), hairShort: hairOf("#1b120e", "#5a4030"),
    } };
  },
  /* the drone pilot: sun hat and dungarees */
  sol: () => {
    const k = skinOf("#a5673f");
    return { skin: "#a5673f", eyes: "#3f2413", lid: "#935935", scale: [1.0, 1.03], wear: {
      tee: cloth("jersey", "#b7b162", { roughness: 0.9, ...soft("#f5f2d8") }), arms: k, bib: cloth("twill", "#4076ad", { print: "denim" }), joggers: cloth("twill", "#4076ad", { print: "denim" }), shoes: cloth("shoe", "#e8f1f9", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#2a1a12", "#6b4a34"), hairShort: hairOf("#2a1a12", "#6b4a34"), sunhat: cloth("jersey", "#f3efdc", { roughness: 0.95, ...soft("#ffffff") }), hatRibbon: cloth("jersey", "#5798d7"),
    } };
  },
  /* the backend engineer: big plaid shirt, quiff, round frames */
  kai: () => {
    const k = skinOf("#d9a079");
    return { skin: "#d9a079", eyes: "#3f7fb4", lid: "#c98e68", glasses: "#1c2230", scale: [1.2, 1.05], wear: {
      hoodie: cloth("jersey", "#837f2c", { print: "plaid", roughness: 0.92 }), joggers: cloth("twill", "#33507a", soft("#8fb0d8")), shoes: cloth("shoe", "#2c4a70", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#15131c", "#454058"), hairQuiff: hairOf("#191622", "#4c4866"),
    } };
  },
  /* the spatial designer: curls, short sleeves, a headset */
  ada: () => {
    const k = skinOf("#9a5a37");
    return { skin: "#9a5a37", eyes: "#4a2a16", lid: "#884d2e", scale: [0.97, 0.97], wear: {
      tee: cloth("jersey", "#5b9ada", { roughness: 0.9, ...soft("#d6eaff") }), arms: k, wide: cloth("twill", "#e3eef8", soft("#ffffff")), shins: k, shoes: cloth("shoe", "#5798d7", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#3a1d12", "#8a5030"), hairCurly: hairOf("#5a2c1a", "#c0744a"),
    } };
  },
  /* the analyst: bob and headband, phone never far away */
  mei: () => {
    const k = skinOf("#f0bd9c");
    return { skin: "#f0bd9c", eyes: "#3d2618", lid: "#e2a986", scale: [0.94, 0.93], wear: {
      turtle: cloth("rib", "#edf4fb", { roughness: 0.95, ...soft("#ffffff") }), wide: cloth("twill", "#4b83bb", { print: "denim" }), shins: k, shoes: cloth("shoe", "#b7b162", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#1a1620", "#474058"), hairBob: hairOf("#1d1926", "#544d70"), headband: cloth("rib", "#aaa446", soft("#efeac0")),
    } };
  },
  /* the one who has seen every bug before */
  otto: () => {
    const k = skinOf("#e6ad8c");
    return { skin: "#e6ad8c", eyes: "#5b87a8", lid: "#d79b78", glasses: "#7d8f9f", scale: [0.93, 0.86], wear: {
      turtle: cloth("knit", "#3f73a8", { roughness: 0.95, ...soft("#b9d6f2") }), joggers: cloth("twill", "#8c8f6a", soft("#e3e6c8")), shoes: cloth("shoe", "#54422f", { roughness: 0.6 }), laces: laces(), head: k, hands: k,
      brows: hairOf("#eef3f7", "#ffffff"), hairOld: hairOf("#e9eff4", "#ffffff"), beard: hairOf("#eef3f7", "#ffffff"),
    } };
  },
};
export const look = (name: keyof typeof LOOKS | string) => LOOKS[name]();
export function clayLook(color: string): Look {
  const m = cloth("clay", color, { roughness: 0.8 });
  return { skin: color, eyes: color, lid: color, wear: Object.fromEntries(["turtle", "joggers", "shoes", "head", "hands", "hairMessy"].map((k) => [k, m])) };
}

/* An eyeball painted by direction: sclera, limbal ring, fibrous iris, pupil. */
function eyeMaterial(iris: string) {
  const m = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 });
  const u = { uIris: { value: new THREE.Color(iris) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vE;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvE=normalize(position);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vE; uniform vec3 uIris; ${NOISE}`).replace("#include <color_fragment>", `
      vec3 e=normalize(vE); float r=acos(clamp(e.z,-1.,1.)), a=atan(e.y,e.x);
      float fib=vnoise(vec2(a*14.,r*9.))*.5+vnoise(vec2(a*34.,r*4.))*.5;
      vec3 ir=uIris*(.55+1.5*fib*smoothstep(.2,.5,r)+.7*smoothstep(.2,-.9,e.y/max(sin(r),.01))); ir*=1.-.72*smoothstep(.5,.6,r);
      vec3 c=mix(ir,vec3(.93,.945,.96)-vec3(.12,.2,.2)*smoothstep(1.,1.5,r),smoothstep(.57,.61,r)); c=mix(vec3(.012),c,smoothstep(.245,.275,r));
      diffuseColor.rgb=c;`);
  };
  m.customProgramCacheKey = () => "eye";
  return m;
}

/* ---------------------------------------------------------------- rig -- */

export type Limb = { p: THREE.Vector3; pole?: THREE.Vector3; dir?: THREE.Vector3; up?: THREE.Vector3 };
export type Pose = {
  x: number; y: number; z: number; yaw: number;
  pitch?: number; roll?: number; hipYaw?: number;
  lean?: number; twist?: number; curl?: number;
  nod?: number; look?: number; tilt?: number;
  feet: { p: THREE.Vector3; pitch: number; yaw: number }[];
  hands: Limb[];
};

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), va = new THREE.Vector3(), vb = new THREE.Vector3();
/* rotation taking the frame (d0, r0) onto (d1, r1) */
function aim(out: THREE.Quaternion, d0: THREE.Vector3, r0: THREE.Vector3, d1: THREE.Vector3, r1: THREE.Vector3) {
  const mk = (m: THREE.Matrix4, d: THREE.Vector3, r: THREE.Vector3) => {
    va.copy(r).addScaledVector(d, -r.dot(d)).normalize();
    vb.crossVectors(d, va);
    return m.makeBasis(d, va, vb);
  };
  mk(M0, d0, r0).transpose();
  mk(M1, d1, r1).multiply(M0);
  return out.setFromRotationMatrix(M1);
}

/* too small to matter in a reflection or a shadow */
const SMALL = new Set(["laces", "brows", "hatRibbon", "headband", "shins"]);

export class Character {
  group = new THREE.Group();
  meshes: THREE.SkinnedMesh[] = [];
  bone: Record<string, THREE.Bone> = {};
  joint: Record<string, THREE.Vector3> = {};
  private q: Record<string, THREE.Quaternion> = {};
  private w: Record<string, THREE.Vector3> = {};
  private parent: Record<string, string | null> = {};
  private order: string[];
  private lids: THREE.Object3D[] = [];
  private pupils: THREE.Object3D[] = [];

  private leg = 0;
  readonly look: Look;

  constructor(data: CharacterData, who: Look, m?: Mats) {
    const { bones, parent, joints } = data.head;
    this.leg = data.head.leg; this.look = who;
    this.order = bones;
    const list = bones.map((b, i) => {
      const o = new THREE.Bone(), j = new THREE.Vector3(...(joints[i] as [number, number, number]));
      this.joint[b] = j; this.bone[b] = o; this.q[b] = new THREE.Quaternion(); this.w[b] = j.clone();
      this.parent[b] = parent[i] < 0 ? null : bones[parent[i]];
      return o;
    });
    bones.forEach((b, i) => {
      const p = this.parent[b];
      list[i].position.copy(this.joint[b]);
      if (p) { list[i].position.sub(this.joint[p]); this.bone[p].add(list[i]); } else this.group.add(list[i]);
    });
    this.group.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(list);
    for (const [k, mat] of Object.entries(who.wear)) {
      const g = data.geos[k];
      if (!g) continue;
      const o = new THREE.SkinnedMesh(g, mat);
      o.name = k;
      if (SMALL.has(k)) { o.layers.set(1); }
      o.bind(skel, new THREE.Matrix4());
      o.receiveShadow = true; o.castShadow = !SMALL.has(k);
      o.frustumCulled = false;
      this.meshes.push(o);
      this.group.add(o);
    }
    if (m) this.face(m);
    this.bone.head.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.layers.set(1); });
    /* heads a touch smaller than sculpted: taller, more grown-up proportions */
    this.bone.head.scale.setScalar(who.head ?? 0.89);
    const [w, h] = who.scale ?? [1, 1];
    this.group.scale.set(w * h, h, w * h);
  }

  private face(m: Mats) {
    const h = this.bone.head, up = this.leg, L = this.look;
    const at = (x: number, y: number, z: number, o: THREE.Object3D, to: THREE.Object3D = h) => { o.position.set(x, y + up, z).sub(this.joint.head); to.add(o); return o; };
    const eyeM = eyeMaterial(L.eyes), lidM = new THREE.MeshPhysicalMaterial({ color: L.lid, roughness: 0.55 }), lash = new THREE.MeshStandardMaterial({ color: "#1d1210", roughness: 0.6 });
    const lensM = L.glasses ? new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.04, transparent: true, opacity: 0.07, clearcoat: 1, envMapIntensity: 0.6, depthWrite: false }) : m.glass;
    for (const s of [-1, 1]) {
      const socket = new THREE.Group();
      at(s * 0.0605, 1.3445, 0.111, socket);
      socket.rotation.y = s * 0.13;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0405, 48, 36), eyeM);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.2) }));
      glint.position.set(-0.0125, 0.0155, 0.0352);
      const small = glint.clone(); small.scale.setScalar(0.5); small.position.set(0.012, -0.012, 0.0372);
      /* upper lid: a cap that rolls down over the ball, lashes on its edge */
      const lid = new THREE.Group(), cap = new THREE.Mesh(new THREE.SphereGeometry(0.0432, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), lidM);
      const edge = new THREE.Mesh(new THREE.TorusGeometry(0.0432, 0.0021, 10, 48, Math.PI), lash);
      edge.rotation.x = Math.PI / 2; edge.rotation.y = 0; edge.rotation.z = 0;
      lid.add(cap, edge);
      const low = new THREE.Mesh(new THREE.SphereGeometry(0.0422, 36, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), lidM);
      low.rotation.x = 0.78;
      socket.add(ball, glint, small, lid, low);
      this.lids.push(lid); this.pupils.push(ball);
      if (L.glasses) {
        const frame = new THREE.MeshPhysicalMaterial({ color: L.glasses, roughness: 0.3, clearcoat: 0.8 });
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.0052, 18, 64), frame);
        rim.castShadow = true;
        at(s * 0.0635, 1.343, 0.178, rim); rim.rotation.set(-0.05, s * 0.2, 0);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.052, 40), lensM); at(s * 0.0635, 1.343, 0.178, lens); lens.rotation.copy(rim.rotation);
        const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.115, 1.35, 0.165], [0.158, 1.35, 0.12], [0.173, 1.348, 0.03], [0.175, 1.328, -0.02]].map(([x, y, z]) => v(s * x, y + up, z).sub(this.joint.head))), 28, 0.004, 10), frame);
        h.add(arm);
        if (s > 0) { const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0046, 12, 24, Math.PI), frame); at(0, 1.348, 0.187, bridge); }
      }
    }
  }

  /* open 0..1, wide 0..1, smile -1..1, and a lean to one side */
  mouth(open: number, wide = 0.4, smile = 0.8, skew = 0) { (this.look.wear.head.userData.mouth as THREE.Vector4 | undefined)?.set(open, wide, smile, skew); }

  /* open: 1 wide awake, 0 shut. look: where the eyes go, -1..1 each way */
  gaze(open: number, x: number, y: number) {
    for (const l of this.lids) l.rotation.x = lerp(1.02, -0.78, clamp(open));
    for (const p of this.pupils) p.rotation.set(-y * 0.3, x * 0.42, 0);
  }

  blink(time: number, x = 0, y = 0, open = 0.86) {
    const b = time * 0.31 + Math.sin(time * 0.27) * 0.5, k = 1 - Math.pow(Math.max(0, Math.sin((b % 1) * Math.PI * 2 - 1.1)), 160);
    this.gaze(open * k, x, y);
  }

  private set(b: string, q: THREE.Quaternion) {
    this.q[b].copy(q);
    const p = this.parent[b], o = this.bone[b];
    if (p) {
      o.quaternion.copy(this.q[p]).invert().multiply(q);
      this.w[b].copy(this.joint[b]).sub(this.joint[p]).applyQuaternion(this.q[p]).add(this.w[p]);
    } else { o.quaternion.copy(q); this.w[b].copy(o.position); }
  }

  /* two-bone solve from joint a, through b, to c landing on `t` */
  private limb(a: string, b: string, c: string, t: THREE.Vector3, pole: THREE.Vector3, r0: THREE.Vector3) {
    const p = this.parent[a]!, S = this.joint[a].clone().sub(this.joint[p]).applyQuaternion(this.q[p]).add(this.w[p]);
    const L1 = this.joint[b].distanceTo(this.joint[a]), L2 = this.joint[c].distanceTo(this.joint[b]);
    const d = t.clone().sub(S), D = THREE.MathUtils.clamp(d.length(), 0.08, (L1 + L2) * 0.9985);
    d.normalize();
    const pv = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const cos = THREE.MathUtils.clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1), sin = Math.sqrt(1 - cos * cos);
    const u = d.clone().multiplyScalar(cos).addScaledVector(pv, sin);
    const lo = d.clone().multiplyScalar(D).addScaledVector(u, -L1).normalize();
    const q = new THREE.Quaternion();
    this.set(a, aim(q, this.joint[b].clone().sub(this.joint[a]).normalize(), r0, u, pv));
    this.set(b, aim(q, this.joint[c].clone().sub(this.joint[b]).normalize(), r0, lo, pv));
    return lo;
  }

  apply(p: Pose) {
    const e = (x: number, y: number, z: number, o: THREE.EulerOrder = "YXZ") => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, o));
    const yaw = e(0, p.yaw, 0);
    this.bone.hips.position.set(p.x, p.y, p.z);
    this.set("hips", yaw.clone().multiply(e(p.pitch ?? 0, p.hipYaw ?? 0, p.roll ?? 0)));
    const lean = p.lean ?? 0, tw = p.twist ?? 0, curl = p.curl ?? 0;
    this.set("spine", yaw.clone().multiply(e(lean * 0.55, tw * 0.4, (p.roll ?? 0) * -0.4)));
    this.set("chest", yaw.clone().multiply(e(lean + curl, tw, (p.roll ?? 0) * -0.8)));
    this.set("neck", yaw.clone().multiply(e(lean * 0.6 + curl + (p.nod ?? 0) * 0.4, tw * 0.6 + (p.look ?? 0) * 0.4, (p.tilt ?? 0) * 0.4)));
    this.set("head", yaw.clone().multiply(e((p.nod ?? 0) + lean * 0.15, (p.look ?? 0) + tw * 0.2, p.tilt ?? 0)));
    ["L", "R"].forEach((s, i) => {
      const f = p.feet[i], fy = f.yaw + p.yaw;
      this.limb("thigh" + s, "shin" + s, "foot" + s, f.p, new THREE.Vector3(Math.sin(fy), 0.06, Math.cos(fy)), Z);
      this.set("foot" + s, e(f.pitch, fy, 0));
      const h = p.hands[i], sg = i ? -1 : 1;
      const pole = h.pole ?? new THREE.Vector3(sg * 0.35, -0.55, -0.8).applyQuaternion(yaw);
      const lo = this.limb("uarm" + s, "farm" + s, "hand" + s, h.p, pole, new THREE.Vector3(0, 0, -1));
      if (h.dir) {
        const ad = this.joint["hand" + s].clone().sub(this.joint["farm" + s]).normalize();
        const bindUp = new THREE.Vector3(-ad.y * sg, Math.abs(ad.x), 0);
        const q = aim(new THREE.Quaternion(), ad, bindUp, h.dir.clone().normalize(), h.up ?? Y);
        this.set("hand" + s, this.q["farm" + s].clone().slerp(q, 0.9));
      } else { this.set("hand" + s, this.q["farm" + s]); void lo; }
    });
  }

  where(b: string) { return this.w[b]; }

  /* Freeze the current pose into plain geometry, for crowds. */
  bake() {
    this.group.updateMatrixWorld(true);
    return this.meshes.map((o) => {
      o.skeleton.update();
      const g = o.geometry.clone(), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), rest = p.clone();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(rest as THREE.BufferAttribute, i); o.applyBoneTransform(i, v); p.setXYZ(i, v.x, v.y, v.z); }
      g.deleteAttribute("skinIndex"); g.deleteAttribute("skinWeight");
      g.computeVertexNormals();
      return g;
    });
  }
}

/* ---------------------------------------------------------- locomotion -- */

export const STRIDE = 0.84;
const LEG = 0.075, HIP = 0.633 + LEG, SWING = 0.42;

/* Where the body and feet are after walking distance s along a straight line
   that starts from standing at 0 and stops at `end`. Feet are planted at fixed marks and never slide. */
export function gait(s: number, end = Infinity) {
  const feet = [0, 0.5].map((o) => {
    const u = s / STRIDE - o, n = Math.floor(u), f = u - n, mark = (k: number) => { const v = (k + o + (1 + SWING) / 2) * STRIDE; return v < STRIDE * 0.26 ? 0 : Math.min(end, v); };
    const a = mark(n - 1), b = mark(n), go = b - a > 1e-4 ? Math.min(1, f / SWING) : 1, e = go * go * (3 - 2 * go), air = Math.min(1, (b - a) / STRIDE);
    const toeOff = f > 0.86 ? (f - 0.86) / 0.14 : 0;
    const pitch = go < 1 ? (go < 0.45 ? THREE.MathUtils.lerp(0.62, -0.12, go / 0.45) : THREE.MathUtils.lerp(-0.12, -0.3, (go - 0.45) / 0.55)) * air : f < SWING + 0.08 ? -0.3 * air * (1 - (f - SWING) / 0.08) : 0.62 * toeOff * (mark(n + 1) - b > 1e-4 ? Math.min(1, (mark(n + 1) - b) / STRIDE) : 0);
    return { s: a + (b - a) * e, y: Math.sin(Math.PI * go) * 0.062 * air + Math.max(0, Math.sin(pitch)) * 0.075, pitch };
  });
  const c = (s / STRIDE) * Math.PI * 2, moving = THREE.MathUtils.smoothstep(end - s, 0.02, 0.3) * THREE.MathUtils.smoothstep(s, 0.0, 0.26);
  return { feet, moving, bob: Math.cos(c * 2 + 0.4) * 0.011 * moving, sway: Math.sin(c + 0.9) * 0.016 * moving, yaw: Math.cos(c - 0.5) * 0.12 * moving, swing: Math.cos(c - 0.5) * moving, hip: HIP + (1 - moving) * 0.04 };
}

/* Full walking pose on a ground line starting at `o`, heading `yaw`. */
export function walkPose(o: THREE.Vector3, yaw: number, s: number, end = Infinity, extra: Partial<Pose> = {}): Pose {
  const g = gait(s, end), fw = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), lf = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const at = (d: number, side: number, y: number) => new THREE.Vector3(o.x + fw.x * d + lf.x * side, o.y + y, o.z + fw.z * d + lf.z * side);
  const c = at(s, g.sway, g.hip + g.bob);
  const hand = (side: number, sw: number) => {
    const a = sw * 0.52 + 0.1;
    return { p: at(s + Math.sin(a) * 0.4 + 0.02, side * (0.235 - Math.abs(sw) * 0.02), 1.055 + LEG - Math.cos(a) * 0.425 + g.bob), pole: new THREE.Vector3(lf.x * side * 0.3, -0.2, lf.z * side * 0.3).addScaledVector(fw, -1) };
  };
  return {
    x: c.x, y: c.y, z: c.z, yaw, pitch: 0.03 * g.moving, hipYaw: -g.yaw, twist: g.yaw * 0.9, lean: 0.055 * g.moving, roll: g.sway * 1.6,
    nod: 0.02, look: 0, tilt: -g.sway * 1.2,
    feet: g.feet.map((f, i) => ({ p: at(f.s, i ? -0.07 : 0.07, 0.075 + f.y), pitch: f.pitch, yaw: i ? -0.08 : 0.08 })),
    hands: [hand(1, -g.swing), hand(-1, g.swing)],
    ...extra,
  };
}

export const lerpPose = (a: Pose, b: Pose, k: number): Pose => {
  const n = (x = 0, y = 0) => x + (y - x) * k, vv = (x: THREE.Vector3, y: THREE.Vector3) => x.clone().lerp(y, k);
  return {
    x: n(a.x, b.x), y: n(a.y, b.y), z: n(a.z, b.z), yaw: n(a.yaw, b.yaw), pitch: n(a.pitch, b.pitch), roll: n(a.roll, b.roll), hipYaw: n(a.hipYaw, b.hipYaw),
    lean: n(a.lean, b.lean), twist: n(a.twist, b.twist), curl: n(a.curl, b.curl), nod: n(a.nod, b.nod), look: n(a.look, b.look), tilt: n(a.tilt, b.tilt),
    feet: a.feet.map((f, i) => ({ p: vv(f.p, b.feet[i].p), pitch: n(f.pitch, b.feet[i].pitch), yaw: n(f.yaw, b.feet[i].yaw) })),
    hands: a.hands.map((h, i) => {
      const o = b.hands[i];
      return { p: vv(h.p, o.p), pole: h.pole && o.pole ? vv(h.pole, o.pole) : k < 0.5 ? h.pole : o.pole, dir: o.dir ?? h.dir, up: o.up ?? h.up };
    }),
  };
};
