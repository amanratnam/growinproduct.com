import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { Font, type FontData } from "three/examples/jsm/loaders/FontLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import anton from "./anton.json";
import { NOISE } from "./glsl";
import { BRAND } from "./palettes";

/* Every model is authored in code at product-render density: bevelled
   extrusions, lathes and displaced grids. No downloads, no licences, and the
   whole set costs less over the wire than one photo. */

const font = new Font(anton as unknown as FontData);
const V2 = (x: number, y: number) => new THREE.Vector2(x, y);

/* ---------------------------------------------------------- materials -- */

/* One tileable fractal-noise map drives every bump and roughness, so nothing
   in the world is perfectly clean. */
function noiseTexture(size: number, seed: number, stretch = 1) {
  const g = (x: number, y: number, p: number) => {
    const n = Math.sin((((x % p) + p) % p) * 127.1 + (((y % p) + p) % p) * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let a = 0.5, s = 0, per = 8;
      for (let o = 0; o < 5; o++) {
        const fx = (x / size) * per, fy = (y / size) * per * stretch;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        const u = fx - ix, v = fy - iy, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        const py = per * stretch;
        const h = (i: number, j: number) => g(((i % per) + per) % per, ((j % py) + py) % py, 1e4);
        s += a * ((h(ix, iy) * (1 - su) + h(ix + 1, iy) * su) * (1 - sv) + (h(ix, iy + 1) * (1 - su) + h(ix + 1, iy + 1) * su) * sv);
        a *= 0.5; per *= 2;
      }
      const c = Math.round(s * 255), i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = c; data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function createMaterials() {
  const n = noiseTexture(256, 1);
  const grain = noiseTexture(256, 5, 8);
  const P = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o);
  return {
    porcelain: P({ color: "#f1f7fc", roughness: 0.4, roughnessMap: n, bumpMap: n, bumpScale: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.22 }),
    sand: P({ color: "#cfe0ef", roughness: 0.95, bumpMap: n, bumpScale: 1.4 }),
    ink: P({ color: "#0f2135", roughness: 0.46, roughnessMap: n, bumpMap: n, bumpScale: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.18 }),
    bead: P({ color: "#050506", roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }),
    primary: P({ color: "#a7b03e", roughness: 0.3, bumpMap: n, bumpScale: 0.04, clearcoat: 1, clearcoatRoughness: 0.1 }),
    lacquer: P({ color: "#4487c8", roughness: 0.32, bumpMap: n, bumpScale: 0.04, clearcoat: 1, clearcoatRoughness: 0.1 }),
    graphite: P({ color: "#1c3450", roughness: 0.5, metalness: 0.75, roughnessMap: n }),
    steel: P({ color: "#c9ccd1", roughness: 0.3, metalness: 1, roughnessMap: grain }),
    denim: P({ color: "#6eaae6", roughness: 0.28, metalness: 1, roughnessMap: n }),
    glass: P({ color: "#ffffff", roughness: 0.04, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1, depthWrite: false }),
    paper: P({ color: "#fbfdff", roughness: 0.85, bumpMap: n, bumpScale: 0.3, side: THREE.DoubleSide }),
    crate: P({ color: "#4b8ccb", roughness: 0.86, bumpMap: grain, bumpScale: 1.1, roughnessMap: n }),
    crateIn: P({ color: "#3a72ab", roughness: 0.95, bumpMap: grain, bumpScale: 0.8 }),
    glow: new THREE.MeshStandardMaterial({ color: "#151a03", emissive: "#d3e04f", emissiveIntensity: 2.6 }),
    noise: n,
  };
}
export type Mats = ReturnType<typeof createMaterials>;

/* ------------------------------------------------------------ helpers -- */

function rr(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/* rounded-square plate lying flat, y = 0 at its underside */
function slab(w: number, d: number, h: number, r: number, bevel = 0.045) {
  const g = new THREE.ExtrudeGeometry(rr(w - bevel * 2, d - bevel * 2, Math.max(0.01, r - bevel)), {
    depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 20,
  });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}
const box = (w: number, h: number, d: number, r = 0.03, s = 4) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

/* bake many placed copies of simple parts into one draw call */
function scatter(parts: { g: THREE.BufferGeometry; p: [number, number, number]; s?: [number, number, number] }[]) {
  const out = parts.map(({ g, p, s }) => {
    const c = (g.index ? g.toNonIndexed() : g.clone());
    for (const k of Object.keys(c.attributes)) if (!["position", "normal", "uv"].includes(k)) c.deleteAttribute(k);
    if (s) c.scale(...s);
    c.translate(...p);
    return c;
  });
  return mergeGeometries(out)!;
}

export function word(text: string, size: number, depth: number, bevel: number, curve = 10) {
  const g = new TextGeometry(text, {
    font, size, depth, curveSegments: curve, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 4,
  });
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -depth / 2);
  g.computeBoundingBox();
  return g;
}

/* ------------------------------------------------ the product, 5 layers -- */

export const LAYER_H = [0.3, 0.24, 0.24, 0.26, 0.24];
const W = 2.3, R = 0.46;

/* Discover: the terrain as it really is. A displaced survey block with
   contour lines ruled into it and one pin where the problem lives. */
function terrain(m: Mats) {
  const g = new THREE.Group();
  g.add(mesh(slab(W, W, 0.16, R), m.porcelain));
  const N = 190, L = W - 0.2, geo = new THREE.PlaneGeometry(L, L, N, N);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const h = (x: number, z: number) => {
    let a = 0.5, s = 0, f = 1.5;
    for (let o = 0; o < 5; o++) {
      s += a * Math.abs(Math.sin(x * f + o * 1.7 + Math.sin(z * f * 0.8 + o)) * Math.cos(z * f * 1.1 - o * 2.1 + Math.sin(x * f * 0.6)));
      a *= 0.5; f *= 1.95;
    }
    return s;
  };
  const rad = R - 0.08, lim = L / 2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    /* pull the grid into the rounded-square outline */
    const ax = Math.abs(x), az = Math.abs(z), cx = lim - rad;
    if (ax > cx && az > cx) {
      const dx = ax - cx, dz = az - cx, d = Math.hypot(dx, dz), k = Math.max(dx, dz) / Math.max(d, 1e-5);
      x = Math.sign(x) * (cx + dx * k); z = Math.sign(z) * (cx + dz * k);
    }
    const edge = Math.min(lim - Math.abs(x), lim - Math.abs(z), ax > cx && az > cx ? rad - Math.hypot(Math.abs(x) - cx, Math.abs(z) - cx) : 9);
    const e = THREE.MathUtils.smoothstep(edge, 0, 0.22);
    p.setXYZ(i, x, 0.13 + e * (0.03 + h(x + 0.4, z) * 0.36), z);
  }
  geo.computeVertexNormals();
  const mat = m.sand.clone();
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLp=position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLp;")
      .replace("#include <color_fragment>", `float e=(vLp.y-.13)*42.; float ln=abs(fract(e-.5)-.5)/fwidth(e);
        diffuseColor.rgb=mix(vec3(.60,.76,.90),vec3(.96,.985,1.),smoothstep(.14,.44,vLp.y));
        diffuseColor.rgb=mix(vec3(.05,.17,.33),diffuseColor.rgb,clamp(ln*.8+.12,0.,1.));`);
  };
  g.add(mesh(geo, mat));
  const pin = new THREE.Group();
  pin.add(mesh(new THREE.SphereGeometry(0.105, 40, 30), m.primary, 0, 0.3, 0), mesh(new THREE.CylinderGeometry(0.014, 0.006, 0.3, 16), m.steel, 0, 0.14, 0));
  pin.position.set(0.34, 0.24, 0.42);
  g.add(pin);
  return g;
}

/* Define: a board of candidate pegs, one of them chosen. */
function pegboard(m: Mats) {
  const g = new THREE.Group();
  g.add(mesh(slab(W, W, 0.18, R), m.ink));
  const peg = new THREE.CylinderGeometry(0.105, 0.118, 0.1, 36), top = new THREE.TorusGeometry(0.1, 0.012, 10, 36);
  top.rotateX(Math.PI / 2);
  const a = [], b = [];
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      if (i === 1 && j === 1) continue;
      a.push({ g: peg, p: [i * 0.39, 0.21, j * 0.39] as [number, number, number] });
      b.push({ g: top, p: [i * 0.39, 0.262, j * 0.39] as [number, number, number] });
    }
  g.add(mesh(scatter(a), m.graphite), mesh(scatter(b), m.steel));
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.24, 48), m.primary, 0.39, 0.27, 0.39));
  const ring = new THREE.TorusGeometry(0.24, 0.018, 14, 72);
  ring.rotateX(Math.PI / 2);
  g.add(mesh(ring, m.glow, 0.39, 0.19, 0.39));
  return g;
}

/* Design: the interface as relief — panels, lines of copy, one red button. */
function wireframe(m: Mats) {
  const g = new THREE.Group();
  g.add(mesh(slab(W, W, 0.18, R), m.porcelain));
  const ink: Parameters<typeof scatter>[0] = [], pale: Parameters<typeof scatter>[0] = [];
  const add = (t: typeof ink, x: number, z: number, w: number, d: number, h = 0.05) => t.push({ g: box(w, h, d, 0.022), p: [x, 0.18 + h / 2, z] });
  add(ink, -0.1, -0.86, 1.72, 0.12);
  add(pale, -0.48, -0.32, 0.96, 0.72, 0.075);
  add(pale, 0.52, -0.5, 0.72, 0.36, 0.075);
  add(pale, 0.52, -0.06, 0.72, 0.36, 0.075);
  for (let i = 0; i < 4; i++) add(ink, -0.62 + (i % 2) * 0.02 - (i === 3 ? 0.12 : 0), 0.24 + i * 0.13, i === 3 ? 0.44 : 0.68, 0.05, 0.03);
  for (let i = 0; i < 3; i++) add(ink, -0.8 + i * 0.13, -0.86, 0.05, 0.05, 0.07);
  add(pale, 0.42, 0.42, 0.92, 0.3, 0.05);
  g.add(mesh(scatter(ink), m.ink), mesh(scatter(pale), m.paper));
  g.add(mesh(box(0.62, 0.12, 0.2, 0.06, 6), m.primary, 0.42, 0.24, 0.84));
  const disc = new THREE.TorusGeometry(0.2, 0.045, 20, 64);
  disc.rotateX(Math.PI / 2);
  g.add(mesh(disc, m.denim, -0.48, 0.27, -0.32));
  return g;
}

/* Deliver: the machinery. Traces, chips and a heatsink that actually fins. */
function board(m: Mats) {
  const g = new THREE.Group();
  g.add(mesh(slab(W, W, 0.16, R), m.graphite));
  const chip: Parameters<typeof scatter>[0] = [], pins: Parameters<typeof scatter>[0] = [], tr: Parameters<typeof scatter>[0] = [];
  const C = (x: number, z: number, s: number, h: number) => {
    chip.push({ g: box(s, h, s, 0.02), p: [x, 0.16 + h / 2, z] });
    const n = Math.round(s / 0.055);
    for (let i = 0; i < n; i++) {
      const o = -s / 2 + (i + 0.5) * (s / n);
      for (const [px, pz] of [[o, s / 2 + 0.02], [o, -s / 2 - 0.02], [s / 2 + 0.02, o], [-s / 2 - 0.02, o]])
        pins.push({ g: new THREE.BoxGeometry(0.022, 0.02, 0.022), p: [x + px, 0.172, z + pz] });
    }
  };
  C(0.02, 0.02, 0.78, 0.13); C(-0.76, -0.74, 0.34, 0.09); C(0.76, 0.76, 0.34, 0.09); C(0.8, -0.72, 0.26, 0.09);
  for (let i = 0; i < 9; i++) {
    const o = -0.32 + i * 0.08;
    tr.push({ g: new THREE.BoxGeometry(0.02, 0.012, 0.52), p: [o, 0.165, 0.7] }, { g: new THREE.BoxGeometry(0.52, 0.012, 0.02), p: [-0.7, 0.165, o] }, { g: new THREE.BoxGeometry(0.42, 0.012, 0.02), p: [0.7, 0.165, o] });
  }
  const fins = Array.from({ length: 11 }, (_, i) => ({ g: box(0.034, 0.12, 0.62, 0.008, 2), p: [-0.29 + i * 0.062, 0.35, 0.02] as [number, number, number] }));
  const caps = [[-0.82, 0.62], [-0.64, 0.8], [-0.86, 0.84], [0.42, -0.86], [0.24, -0.86]].map(([x, z]) => ({ g: new THREE.CylinderGeometry(0.068, 0.068, 0.16, 28), p: [x, 0.24, z] as [number, number, number] }));
  g.add(mesh(scatter(chip), m.ink), mesh(scatter(pins), m.steel), mesh(scatter(tr), m.denim), mesh(scatter(fins), m.primary), mesh(scatter(caps), m.steel));
  return g;
}

/* Scale: glass over bars that climb. The bars are separate so they can. */
function growth(m: Mats, logo: THREE.Texture) {
  const g = new THREE.Group();
  g.add(mesh(slab(W, W, 0.12, R), m.porcelain));
  const bars = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const h = 0.12 + Math.pow(i / 5, 1.6) * 0.62;
    const b = mesh(box(0.2, 1, 0.2, 0.03).translate(0, 0.5, 0), i === 5 ? m.primary : i > 2 ? m.ink : m.steel, -0.78 + i * 0.26, 0.12, 0.42 - i * 0.14);
    b.userData.h = h;
    b.scale.y = h;
    bars.add(b);
  }
  g.add(bars);
  const decal = mesh(new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: logo, transparent: true, roughness: 0.5 }), -0.62, 0.126, -0.62, false);
  g.add(decal);
  const lid = mesh(slab(W - 0.03, W - 0.03, 0.09, R, 0.03), m.glass, 0, 0.12, 0, false);
  lid.name = "glass";
  g.add(lid);
  g.userData.bars = bars;
  return g;
}

export const createLayers = (m: Mats, logo: THREE.Texture) => [terrain(m), pegboard(m), wireframe(m), board(m), growth(m, logo)];

/* --------------------------------------------------------- six tools ---- */

function compass(m: Mats) {
  const g = new THREE.Group(), body = new THREE.Group();
  body.add(mesh(new THREE.LatheGeometry([V2(0, -0.09), V2(0.4, -0.09), V2(0.47, -0.05), V2(0.49, 0.02), V2(0.47, 0.09), V2(0.43, 0.1), V2(0.41, 0.05), V2(0, 0.05)], 96), m.denim));
  body.add(mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.012, 80), m.porcelain, 0, 0.055, 0));
  const ticks = Array.from({ length: 48 }, (_, i) => {
    const b = new THREE.BoxGeometry(0.007, 0.006, i % 12 === 0 ? 0.09 : i % 4 === 0 ? 0.055 : 0.03);
    b.translate(0, 0, i % 12 === 0 ? 0.33 : 0.355); b.rotateY((i / 48) * Math.PI * 2);
    return { g: b, p: [0, 0.065, 0] as [number, number, number] };
  });
  body.add(mesh(scatter(ticks), m.ink));
  const needle = new THREE.Group();
  const half = (mat: THREE.Material, s: number) => mesh(new THREE.ConeGeometry(0.05, 0.3, 4).rotateX(s * Math.PI / 2).scale(1, 0.4, 1).translate(0, 0, s * 0.15), mat);
  needle.add(half(m.primary, 1), half(m.ink, -1), mesh(new THREE.SphereGeometry(0.035, 24, 16), m.denim));
  needle.position.y = 0.1;
  body.add(needle, mesh(new THREE.SphereGeometry(0.42, 64, 20, 0, Math.PI * 2, 0, 0.5).scale(1, 0.5, 1).translate(0, -0.06, 0), m.glass, 0, 0, 0, false));
  body.add(mesh(new THREE.TorusGeometry(0.075, 0.02, 16, 40).rotateX(Math.PI / 2), m.denim, 0, 0, -0.56));
  body.rotation.x = 0.95;
  g.add(body);
  g.userData.tick = (t: number) => { needle.rotation.y = Math.sin(t * 0.9) * 0.5 + Math.sin(t * 2.3) * 0.12; };
  return g;
}

function magnifier(m: Mats) {
  const g = new THREE.Group();
  const bars = [0.14, 0.24, 0.19, 0.36].map((h, i) => ({ g: box(0.085, h, 0.05, 0.015), p: [-0.17 + i * 0.112, -0.16 + h / 2, -0.08] as [number, number, number] }));
  g.add(mesh(scatter(bars), m.primary));
  g.add(mesh(new THREE.TorusGeometry(0.36, 0.046, 28, 96), m.steel), mesh(new THREE.SphereGeometry(0.36, 56, 20, 0, Math.PI * 2, 0, 0.9).rotateX(Math.PI / 2).scale(1, 1, 0.24).translate(0, 0, -0.05), m.glass, 0, 0, 0, false));
  const h = new THREE.LatheGeometry([V2(0, 0), V2(0.05, 0), V2(0.055, 0.1), V2(0.04, 0.13), V2(0.062, 0.18), V2(0.072, 0.4), V2(0.06, 0.55), V2(0, 0.58)], 48);
  const hm = mesh(h, m.ink);
  hm.position.set(0.27, -0.27, 0); hm.rotation.z = Math.PI * 1.25;
  g.add(hm);
  return g;
}

function paperTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 680;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fbfdff"; x.fillRect(0, 0, 512, 680);
  x.fillStyle = "#0d1b2b"; x.fillRect(48, 52, 250, 34);
  x.fillStyle = "#5798d7"; x.fillRect(48, 104, 90, 10);
  const row = [416, 380, 402, 260];
  for (let i = 0; i < 16; i++) {
    if (i % 5 === 4) continue;
    x.fillStyle = "rgba(13,27,43,.32)"; x.fillRect(82, 158 + i * 29, row[i % 4] - 34, 9);
    x.strokeStyle = "#0d1b2b"; x.lineWidth = 3; x.strokeRect(48, 153 + i * 29, 18, 18);
    if (i < 8) { x.strokeStyle = "#8a9430"; x.lineWidth = 5; x.beginPath(); x.moveTo(51, 162 + i * 29); x.lineTo(57, 168 + i * 29); x.lineTo(68, 152 + i * 29); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function spec(m: Mats) {
  const g = new THREE.Group();
  const top = m.paper.clone();
  top.map = paperTexture(); top.bumpMap = null;
  for (let i = 0; i < 4; i++) {
    const s = new THREE.PlaneGeometry(0.68, 0.9, 24, 32), p = s.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k);
      p.setZ(k, 0.1 * Math.pow(Math.max(0, x * 0.7 - y * 0.7), 2) * (1 + i * 0.1) + Math.sin(x * 4 + i) * 0.006);
    }
    s.computeVertexNormals();
    const o = mesh(s, i === 3 ? top : m.paper, i * 0.012, i * 0.01, i * 0.024);
    o.rotation.z = (i - 3) * 0.035;
    g.add(o);
  }
  g.add(mesh(box(0.2, 0.09, 0.13, 0.025), m.primary, 0.03, 0.46, 0.05), mesh(new THREE.TorusGeometry(0.05, 0.012, 12, 32), m.steel, 0.03, 0.53, 0.05));
  return g;
}

function network(m: Mats) {
  const g = new THREE.Group();
  const pts = [[-0.34, 0.3, 0], [0.34, 0.36, 0.08], [0.02, -0.02, -0.05], [-0.36, -0.34, 0.06], [0.38, -0.3, 0]].map((p) => new THREE.Vector3(...(p as [number, number, number])));
  const mats = [m.porcelain, m.ink, m.primary, m.ink, m.porcelain];
  pts.forEach((p, i) => g.add(mesh(new THREE.SphereGeometry(i === 2 ? 0.175 : 0.125, 48, 36), mats[i], p.x, p.y, p.z)));
  for (const [a, b] of [[0, 2], [1, 2], [2, 3], [2, 4]]) {
    const mid = pts[a].clone().lerp(pts[b], 0.5).add(new THREE.Vector3((b - a) * 0.04, 0.06, 0.05));
    g.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(pts[a], mid, pts[b]), 40, 0.034, 18), m.steel));
  }
  const bead = mesh(new THREE.SphereGeometry(0.052, 24, 18), m.glow, 0, 0, 0, false);
  g.add(bead);
  g.userData.tick = (t: number) => {
    const f = (t * 0.45) % 2, k = f % 1;
    bead.position.lerpVectors(f < 1 ? pts[0] : pts[2], f < 1 ? pts[2] : pts[4], k).add(new THREE.Vector3(0, 0.05, 0.06));
  };
  return g;
}

function orb(m: Mats) {
  const g = new THREE.Group();
  const u = { uT: { value: 0 } };
  const core = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `uniform float uT; varying vec3 vN,vV; varying float vF; ${NOISE}
      void main(){ vec3 n=normalize(position); vF=fbm3(n*2.4+uT*.5); vec3 p=position*(.78+vF*.5); vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalMatrix*n; vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN,vV; varying float vF; void main(){ float r=1.-max(dot(normalize(vN),vV),0.); vec3 c=mix(vec3(.06,.28,.72),vec3(1.5,1.8,.35),smoothstep(.35,.72,vF)); gl_FragColor=vec4(c+vec3(.35,.75,1.5)*r*r,1.); }`,
  });
  g.add(mesh(new THREE.IcosahedronGeometry(0.26, 24), core, 0, 0, 0, false), mesh(new THREE.SphereGeometry(0.4, 64, 48), m.glass));
  const rings = [0.5, 0.56].map((r, i) => {
    const o = mesh(new THREE.TorusGeometry(r, 0.016, 16, 120), i ? m.steel : m.denim);
    o.rotation.x = 1.2 + i * 0.5;
    g.add(o);
    return o;
  });
  g.userData.tick = (t: number) => { u.uT.value = t; rings[0].rotation.y = t * 0.6; rings[1].rotation.y = -t * 0.45; };
  return g;
}

function king(m: Mats) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.3, 0], [0.32, 0.03], [0.32, 0.09], [0.27, 0.12], [0.28, 0.16], [0.22, 0.2], [0.15, 0.27], [0.115, 0.42], [0.105, 0.6], [0.13, 0.67], [0.2, 0.7], [0.2, 0.735], [0.13, 0.76], [0.14, 0.8], [0.19, 0.98], [0.2, 1.02], [0.15, 1.06], [0.06, 1.1], [0, 1.11]];
  const c = new THREE.SplineCurve(prof.map(([x, y]) => V2(x, y)));
  g.add(mesh(new THREE.LatheGeometry(c.getPoints(150).map((p) => V2(Math.max(0, p.x), p.y)), 96), m.ink, 0, -0.62, 0));
  g.add(mesh(box(0.05, 0.2, 0.05, 0.015), m.primary, 0, 0.58, 0), mesh(box(0.15, 0.05, 0.05, 0.015), m.primary, 0, 0.6, 0));
  g.add(mesh(new THREE.TorusGeometry(0.2, 0.014, 14, 72).rotateX(Math.PI / 2), m.denim, 0, 0.1, 0));
  return g;
}

export const createTools = (m: Mats) => [compass(m), magnifier(m), spec(m), network(m), orb(m), king(m)];

/* -------------------------------------------------------------- crate -- */

export const CRATE = { w: 5.2, h: 1.95, d: 3.5 };

export function createCrate(m: Mats, logo: THREE.Texture) {
  const g = new THREE.Group(), { w, h, d } = CRATE, t = 0.09;
  g.add(mesh(box(w, t, d, 0.025), m.crateIn, 0, t / 2, 0));
  const wall = (bw: number, bd: number, x: number, z: number) => g.add(mesh(box(bw, h, bd, 0.025), m.crate, x, h / 2, z));
  wall(w, t, 0, d / 2 - t / 2); wall(w, t, 0, -d / 2 + t / 2);
  wall(t, d - t * 2, w / 2 - t / 2, 0); wall(t, d - t * 2, -w / 2 + t / 2, 0);
  const lid = new THREE.Group();
  lid.position.set(0, h, -d / 2);
  lid.add(mesh(box(w + 0.12, t, d + 0.12, 0.03), m.crate, 0, t / 2, d / 2));
  const lip = 0.34;
  lid.add(mesh(box(w + 0.12, lip, t, 0.025), m.crate, 0, -lip / 2 + t, d + 0.05));
  lid.add(mesh(box(t, lip, d + 0.1, 0.025), m.crate, w / 2 + 0.05, -lip / 2 + t, d / 2), mesh(box(t, lip, d + 0.1, 0.025), m.crate, -w / 2 - 0.05, -lip / 2 + t, d / 2));
  /* the strap travels with the lid; the mark is stencilled on the front */
  lid.add(mesh(box(0.42, 0.02, d + 0.16, 0.008), m.porcelain, 0, t + 0.006, d / 2), mesh(box(0.42, lip + 0.02, 0.02, 0.008), m.porcelain, 0, -lip / 2 + t, d + 0.102));
  g.add(lid);
  g.add(mesh(box(0.42, h - 0.24, 0.02, 0.008), m.porcelain, 0, (h - 0.24) / 2, d / 2 + 0.006));
  const dm = new THREE.MeshStandardMaterial({ map: logo, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  g.add(mesh(new THREE.PlaneGeometry(1.0, 1.0), dm, -w / 2 + 1.0, h * 0.42, d / 2 + 0.012, false));
  const up = scatter([0, 0.34].map((o) => ({ g: arrow(), p: [w / 2 - 1.12 + o, h * 0.24, d / 2 + 0.004] as [number, number, number] })));
  g.add(mesh(up, m.ink, 0, 0, 0, false));
  g.userData.lid = lid;
  return g;
}
function arrow() {
  const s = new THREE.Shape();
  s.moveTo(-0.045, 0); s.lineTo(0.045, 0); s.lineTo(0.045, 0.24); s.lineTo(0.12, 0.24); s.lineTo(0, 0.42); s.lineTo(-0.12, 0.24); s.lineTo(-0.045, 0.24); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false });
}

/* ------------------------------------------------------------ balloon -- */

export function createBalloon(m: Mats) {
  const g = new THREE.Group(), seg = 16;
  const prof = Array.from({ length: 60 }, (_, i) => {
    const a = i / 59;
    return V2(0.55 + Math.sin(Math.pow(a, 0.78) * Math.PI) * 2.75 * (1 - a * 0.05) - a * 0.55, a * 6.4);
  });
  prof[59].x = 0;
  const geo = new THREE.LatheGeometry(prof, seg * 12), p = geo.attributes.position, col = new Float32Array(p.count * 3);
  const A = new THREE.Color(BRAND.pistachio), B = new THREE.Color("#f7fbff");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = (Math.atan2(z, x) / (Math.PI * 2) + 1) * seg, f = a % 1;
    const puff = 1 + 0.055 * Math.sin(f * Math.PI);
    p.setX(i, x * puff); p.setZ(i, z * puff);
    const c = Math.floor(a + 1e-4) % 2 ? A : B;
    c.toArray(col, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  g.add(mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, sheen: 0.6, sheenRoughness: 0.4, bumpMap: m.noise, bumpScale: 0.3, side: THREE.DoubleSide }), 0, 3.4, 0));
  const ropes = [-1, 1].flatMap((x) => [-1, 1].map((z) => {
    const a = new THREE.Vector3(x * CRATE.w * 0.48, 0, z * CRATE.d * 0.48), b = new THREE.Vector3(x * 0.42, 3.5, z * 0.36);
    return { g: new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 2, 0.028, 8), p: [0, 0, 0] as [number, number, number] };
  }));
  g.add(mesh(scatter(ropes), m.ink));
  return g;
}

/* ------------------------------------------------------------ results -- */

/* Extruded results standing on wet ground: pale face, lit edge. */
export function createFigure(text: string) {
  const geo = word(text, 3.1, 0.55, 0.05, 14);
  const face = new THREE.MeshPhysicalMaterial({ color: "#f2f8fd", roughness: 0.28, clearcoat: 0.4, clearcoatRoughness: 0.3, emissive: "#e6f1fa", emissiveIntensity: 0.42 });
  const side = new THREE.MeshStandardMaterial({ color: "#b9c255", roughness: 0.4, emissive: "#8a943a", emissiveIntensity: 0.7 });
  const o = new THREE.Mesh(geo, [face, side]);
  o.castShadow = o.receiveShadow = true;
  o.userData.w = geo.boundingBox!.max.x - geo.boundingBox!.min.x;
  return o;
}

/* Giant stage name, fading into the ground it stands in. */
export function createWord(text: string) {
  const geo = word(text, 2.6, 0.3, 0.03, 10), p = geo.attributes.position, H = geo.boundingBox!.max.y;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.35 + 0.65 * THREE.MathUtils.smoothstep(p.getY(i) / H, 0, 0.9);
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
  const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: "#b9d9f6", vertexColors: true, roughness: 0.5, emissive: "#5798d7", emissiveIntensity: 0.12 }));
  o.userData = { h: H, w: geo.boundingBox!.max.x - geo.boundingBox!.min.x };
  o.castShadow = false;
  return o;
}

/* ------------------------------------------------ rocks and cloud banks -- */

export function createRocks(count: number) {
  const geos = [1, 2, 3].map((s) => {
    const g = new THREE.IcosahedronGeometry(1, 28), p = g.attributes.position, v = new THREE.Vector3();
    const cr = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.sin(i * 12.9 * s), Math.cos(i * 7.1 + s), Math.sin(i * 3.7 + s * 2)).normalize());
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let r = 1 + 0.09 * Math.sin(v.x * 4.1 * s + v.y * 3) * Math.cos(v.z * 3.7 + s) + 0.012 * Math.sin(v.x * 13 + v.z * 11 + s) * Math.sin(v.y * 12);
      cr.forEach((c, k) => {
        const d = v.distanceTo(c), R = 0.24 + (k % 4) * 0.075;
        r -= 0.12 * R * 3 * (1 - THREE.MathUtils.smoothstep(d, R * 0.55, R));
        r += 0.045 * Math.exp(-Math.pow((d - R) / 0.05, 2));
      });
      v.multiplyScalar(r); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
  const mat = new THREE.MeshStandardMaterial({ color: "#5798d7", roughness: 0.9 });
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const o = mesh(geos[i % 3], mat, 0, 0, 0, false);
    g.add(o);
  }
  g.userData.mat = mat;
  return g;
}

export function createClouds(count: number) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uTop: { value: new THREE.Color("#ffffff") }, uLow: { value: new THREE.Color("#c3dcf3") }, uA: { value: 0 } },
    vertexShader: `attribute float aS; varying vec2 vU; varying float vS; void main(){ vU=uv; vS=aS; vec4 c=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
      vec2 sc=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz)); gl_Position=projectionMatrix*(c+vec4(position.xy*sc,0.,0.)); }`,
    fragmentShader: `uniform float uT,uA; uniform vec3 uTop,uLow; varying vec2 vU; varying float vS; ${NOISE}
      void main(){ vec2 p=vU*2.-1.; float n=fbm(p*1.6+vS*31.+uT*.03); float n2=fbm(p*4.+vS*17.-uT*.02);
        float d=1.-length(p*vec2(1.02,1.2)); float a=smoothstep(.0,.55,d+(n-.5)*1.1+(n2-.5)*.35-.05)*smoothstep(1.,.72,abs(p.x))*smoothstep(1.,.7,abs(p.y));
        if(a<.01) discard; float l=smoothstep(-.7,.6,p.y+(n-.5)*1.2+(n2-.5)*.5);
        gl_FragColor=vec4(mix(uLow,uTop*1.06,l),a*uA*.9); }`,
  });
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
  const s = new Float32Array(count).map((_, i) => (i * 0.61803) % 1);
  g.setAttribute("aS", new THREE.InstancedBufferAttribute(s, 1));
  const o = new THREE.InstancedMesh(g, mat, count);
  o.frustumCulled = false;
  return o;
}
