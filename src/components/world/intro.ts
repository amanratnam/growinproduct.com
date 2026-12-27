import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Engine, Frame, Intro, Shot } from "./engine";
import { Character, look, lerpPose, loadCharacter, walkPose, type Pose } from "./character";
import { NOISE } from "./glsl";
import { WORLDS } from "./palettes";
import { ROOM, createCity, createRoom } from "./room";
import { clamp, inCubic, land, lerp, outCubic, smooth, span, swap } from "./timeline";

/* The opening. An empty desk at a Manhattan window, golden hour; someone walks up, sits, pulls in
   and lifts the laptop's lid. The page is already running on its screen, and
   the camera flies in until screen and window are the same rectangle.

   Everything here is in metres inside a scaled group, well away from the
   page's own set. */
export const S = 2.2, OX = -120, TOP = 0.7;
const LID = { w: 0.46, d: 0.3, t: 0.0085, hinge: new THREE.Vector3(0, TOP + 0.0185, -0.075), open: THREE.MathUtils.degToRad(103) };
const SCREEN = { w: 0.44, h: 0.275, at: 0.155 };
export const INTRO_LENGTH = 9.6;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function wood(base: string, dark: string, upright = false, o: THREE.MeshPhysicalMaterialParameters = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.25, ...o });
  const A = new THREE.Color(base), B = new THREE.Color(dark), g = (c: THREE.Color) => `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOb;").replace("#include <begin_vertex>", `#include <begin_vertex>\nvOb=position${upright ? ".yxz" : ""};`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vOb; ${NOISE}\nfloat gW;`)
      .replace("#include <color_fragment>", `vec3 wp=vOb*vec3(2.2,14.,14.)+vec3(3.,0.,0.); float wn=vnoise3(wp*.8)*.6+vnoise3(wp*1.9)*.35;
        float rg=fract((length(wp.yz*vec2(1.,.55)+vec2(9.,wn*2.6)))*1.15); gW=smoothstep(.0,.75,rg)*smoothstep(1.,.86,rg);
        float fib=vnoise3(vOb*vec3(16.,420.,420.)); gW=gW*.75+fib*.35; diffuseColor.rgb=mix(${g(A)},${g(B)},clamp(gW,0.,1.))*(.9+.2*wn);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,roughnessFactor+.22,gW);");
  };
  m.customProgramCacheKey = () => "wood" + base + dark + upright;
  return m;
}

type Part = [THREE.BufferGeometry, number, number, number];
const join = (p: Part[]) => mergeGeometries(p.map(([g, x, y, z]) => (g.index ? g.toNonIndexed() : g).translate(x, y, z)))!;
const rb = (w: number, h: number, d: number, r: number, s = 4) => new RoundedBoxGeometry(w, h, d, s, r);

export function createLaptop(e: Engine) {
  const m = e.mats, g = new THREE.Group();
  const alu = new THREE.MeshPhysicalMaterial({ color: "#b9bcc2", metalness: 0.8, roughness: 0.68, specularIntensity: 0.5, roughnessMap: m.noise });
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o;
  };
  put(rb(LID.w, 0.0165, 0.31, 0.0078, 6), alu, g, 0, TOP + 0.0088, 0.075);
  /* keyboard: every key is a real key */
  const keys: Part[] = [], rows = [14, 14, 13, 12];
  rows.forEach((n, r) => { const w = 0.392 / n; for (let i = 0; i < n; i++) keys.push([rb(w - 0.0035, 0.0036, 0.0185, 0.0016, 2), -0.196 + w * (i + 0.5), TOP + 0.0185, -0.022 + r * 0.0222]); });
  [0.03, 0.03, 0.036, 0.16, 0.036, 0.03, 0.03].reduce((x, w) => { keys.push([rb(w - 0.0035, 0.0036, 0.0185, 0.0016, 2), x + w / 2, TOP + 0.0185, 0.067]); return x + w; }, -0.176);
  const black = new THREE.MeshPhysicalMaterial({ color: "#121317", roughness: 0.55 });
  put(rb(0.404, 0.0012, 0.116, 0.0005, 2), new THREE.MeshStandardMaterial({ color: "#0a0b0d", roughness: 0.8 }), g, 0, TOP + 0.0171, 0.0225);
  put(join(keys), black, g);
  put(rb(0.15, 0.0012, 0.092, 0.0005, 2), new THREE.MeshPhysicalMaterial({ color: "#a9adb4", metalness: 0.7, roughness: 0.5 }), g, 0, TOP + 0.0171, 0.142);
  const hinge = new THREE.CylinderGeometry(0.0058, 0.0058, 0.36, 24); hinge.rotateZ(Math.PI / 2);
  put(hinge, black, g, 0, LID.hinge.y - 0.0015, LID.hinge.z);

  const lid = new THREE.Group();
  lid.position.copy(LID.hinge);
  g.add(lid);
  put(rb(LID.w, LID.t, LID.d, 0.0041, 6), alu, lid, 0, LID.t / 2 + 0.0012, LID.d / 2 + 0.003);
  put(rb(LID.w - 0.006, 0.0014, LID.d - 0.006, 0.0006, 2), new THREE.MeshPhysicalMaterial({ color: "#050507", roughness: 0.12, clearcoat: 1 }), lid, 0, 0.0009, LID.d / 2 + 0.003);
  const mark = put(new THREE.PlaneGeometry(0.062, 0.062).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ map: e.logo, transparent: true, metalness: 0.9, roughness: 0.18, color: "#1a1a1e" }), lid, 0, LID.t + 0.0016, LID.d / 2);
  mark.castShadow = false;
  const face = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false });
  const screen = put(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h).rotateX(Math.PI / 2), face, lid, 0, 0.0001, SCREEN.at);
  screen.castShadow = screen.receiveShadow = false;
  return { group: g, lid, screen, face };
}

export function createDesk(e: Engine) {
  const m = e.mats, g = new THREE.Group();
  const top = wood("#e2cda6", "#b08f62"), leg = wood("#d6bf96", "#9c7d53", true);
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  put(rb(1.62, 0.036, 0.74, 0.012, 6), top, 0, TOP - 0.018, 0);
  put(rb(1.36, 0.07, 0.02, 0.006), top, 0, TOP - 0.07, -0.27); put(rb(1.36, 0.07, 0.02, 0.006), top, 0, TOP - 0.07, 0.27);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const l = put(new THREE.CylinderGeometry(0.027, 0.0165, TOP - 0.03, 32), leg, x * 0.715, (TOP - 0.036) / 2, z * 0.295);
    l.rotation.set(-z * 0.06, 0, x * 0.06);
    put(new THREE.CylinderGeometry(0.0175, 0.0165, 0.05, 28), m.denim, x * 0.735, 0.025, z * 0.315).rotation.copy(l.rotation);
  }
  return g;
}

export function createLamp(e: Engine) {
  const m = e.mats, g = new THREE.Group();
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = g) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  put(new THREE.LatheGeometry([[0, 0], [0.082, 0], [0.086, 0.006], [0.084, 0.014], [0.02, 0.022], [0.012, 0.03], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)), 64), m.ink);
  const path = new THREE.CatmullRomCurve3([v3(0, 0.02, 0), v3(-0.015, 0.2, 0), v3(0.0, 0.36, 0), v3(0.09, 0.44, 0.02), v3(0.17, 0.42, 0.04)]);
  put(new THREE.TubeGeometry(path, 60, 0.0065, 16), m.denim);
  const h = new THREE.Group();
  h.position.set(0.18, 0.41, 0.043); h.rotation.set(0.12, 0, 0.28);
  put(new THREE.LatheGeometry([[0.012, 0.055], [0.028, 0.052], [0.05, 0.02], [0.078, -0.028], [0.081, -0.03], [0.078, -0.032], [0.047, 0.014], [0.024, 0.044], [0.012, 0.046]].map(([x, y]) => new THREE.Vector2(x, y)), 72), new THREE.MeshPhysicalMaterial({ color: "#5798d7", roughness: 0.32, clearcoat: 0.8, side: THREE.DoubleSide }), 0, 0, 0, h);
  put(new THREE.SphereGeometry(0.026, 28, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.9, 1.5), fog: false }), 0, -0.002, 0, h).castShadow = false;
  const light = new THREE.SpotLight("#fff3cf", 1.4, 6, 1.02, 0.85, 1.7);
  g.add(h);
  g.userData.head = h;
  g.userData.light = light;
  return g;
}

export function createStool(e: Engine) {
  const m = e.mats, g = new THREE.Group();
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  put(new THREE.LatheGeometry([[0, 0.352], [0.13, 0.35], [0.162, 0.358], [0.176, 0.376], [0.172, 0.396], [0.14, 0.408], [0.06, 0.402], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y)), 80), new THREE.MeshPhysicalMaterial({ color: "#24507f", roughness: 0.5, bumpMap: m.noise, bumpScale: 0.5, clearcoat: 0.25 }));
  put(new THREE.CylinderGeometry(0.018, 0.018, 0.29, 32), m.steel, 0, 0.215, 0);
  put(new THREE.CylinderGeometry(0.029, 0.031, 0.13, 32), m.ink, 0, 0.13, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, arm = put(rb(0.17, 0.018, 0.028, 0.008), m.ink, Math.cos(a) * 0.085, 0.068, -Math.sin(a) * 0.085); arm.rotation.y = a;
    const w = put(new THREE.TorusGeometry(0.0165, 0.0095, 16, 32), m.bead, Math.cos(a) * 0.165, 0.026, -Math.sin(a) * 0.165); w.rotation.y = a + 0.6;
  }
  return g;
}

export class DeskIntro implements Intro {
  done = false;
  ready: Promise<unknown>;
  wantsPage = false;
  close = false;
  readonly set = new THREE.Group();
  private lap: ReturnType<typeof createLaptop>;
  private stool: THREE.Group;
  furniture = new THREE.Group();
  /* Lights live apart from the furniture and are dimmed, never hidden: the
     number of lights is part of every shader, so hiding one recompiles all. */
  private rig = new THREE.Group();
  private lampLight: THREE.SpotLight;
  who: Character | null = null;
  private clock = 0;
  private glow = new THREE.PointLight("#dbeaf8", 0, 2.6, 1.5);
  private at = 0; // seconds into the scene
  private rate = 1;
  private lidAngle = 0;

  reach = 5.5;
  private city: THREE.Group | null = null;

  /* `room`: with four walls and New York outside, or just the desk */
  constructor(private e: Engine, room = false) {
    if (room) {
      this.reach = 11;
      this.set.add(createRoom(e, S));
      this.city = createCity(e);
      this.city.position.set(OX, 0, 0);
      e.add(this.city);
    }
    this.lap = createLaptop(e);
    this.stool = createStool(e);
    const lamp = createLamp(e);
    lamp.position.set(-0.6, TOP, -0.16); lamp.rotation.y = -0.35;
    this.furniture.add(createDesk(e), this.lap.group, lamp, this.stool);
    this.set.add(this.furniture);
    this.lampLight = lamp.userData.light as THREE.SpotLight;
    lamp.updateMatrixWorld(true);
    const head = lamp.userData.head as THREE.Group;
    this.lampLight.position.setFromMatrixPosition(head.matrixWorld);
    this.lampLight.target.position.set(0.05, -0.6, 0.06).applyMatrix4(head.matrixWorld);
    this.rig.add(this.glow, this.lampLight, this.lampLight.target);
    this.rig.scale.setScalar(S);
    this.rig.position.set(OX, 0, 0);
    e.add(this.rig);
    this.set.scale.setScalar(S);
    this.set.position.set(OX, 0, 0);
    e.add(this.set);
    this.ready = loadCharacter().then((d) => {
      this.who = new Character(d, look("lead"), e.mats);
      this.set.add(this.who.group);
    });
  }

  get time() { return this.at; }
  /* for stills: hold the scene at one moment */
  seek(t: number) { this.at = t; this.rate = 0; }

  show(on: boolean) {
    this.set.visible = on;
    this.light(on);
    if (!this.city) return;
    this.city.visible = on;
    const r = this.e.floor.uniforms.uRoom.value as THREE.Vector4;
    if (on) r.set(OX + ((ROOM.x0 + ROOM.x1) / 2) * S, ((ROOM.z0 + ROOM.z1) / 2) * S, ((ROOM.x1 - ROOM.x0) / 2) * S, ((ROOM.z1 - ROOM.z0) / 2) * S); else r.set(0, 0, 0, 0);
  }
  light(on: boolean) { this.lampLight.intensity = on ? 1.5 : 0; if (!on) this.glow.intensity = 0; }

  /* the same person, the same desk, just getting on with it */
  atWork(time: number, look = 0, nod = 0) {
    this.clock = time;
    this.stool.position.set(0, 0, 0.78);
    this.stool.rotation.y = 0.85;
    this.lap.lid.rotation.x = -LID.open;
    this.lap.face.color.setRGB(0.78, 0.89, 0.99);
    this.glow.position.set(0, TOP + 0.2, 0.12);
    this.glow.intensity = 0.8;
    if (!this.who) return;
    const p = this.pose(8.4);
    p.look = (p.look ?? 0) + look; p.nod = (p.nod ?? 0) + nod;
    this.who.apply(p);
    this.who.blink(time);
  }
  setPage(tex: THREE.Texture) { this.lap.face.map = tex; this.lap.face.needsUpdate = true; }

  advance(dt: number, hurry: boolean) {
    if (this.rate === 0) { this.wantsPage = this.at > 6.3; this.close = this.at > 8.55; return; }
    /* a scroll, a tap or a key doesn't cut the scene, it hurries it along */
    this.rate += ((hurry ? 7 : 1) - this.rate) * (1 - Math.exp(-dt * 6));
    this.at += Math.min(dt, 0.05) * this.rate;
    this.clock = this.at;
    this.wantsPage = this.at > 6.3;
    this.close = this.at > 8.55;
    if (this.at >= INTRO_LENGTH) this.done = true;
  }

  /* ---------------------------------------------------- choreography -- */

  private pose(t: number): Pose {
    const FROM = 3.55, Z0 = 0.72, Z1 = 0.99, Z2 = 0.77, SEAT = 0.487;
    /* 1 · walk in, slowing over the last step */
    const k = span(t, 0.7, 4.05), s = FROM * (k * 1.28 - 0.28 * k * k * k);
    const walk = walkPose(v3(-FROM, 0, Z0 - 0.02), Math.PI / 2, s, FROM, { look: smooth(span(t, 1.6, 2.6)) * 0.42 * (1 - smooth(span(t, 3.6, 4.2))), nod: 0.1 * smooth(span(t, 1.8, 2.8)) });
    if (t < 3.95) return walk;

    /* 2 · turn to the desk, one foot and then the other */
    const turn = smooth(span(t, 3.95, 4.85)), yaw = lerp(Math.PI / 2, Math.PI, turn);
    const sit = smooth(span(t, 4.7, 5.55)), scoot = smooth(span(t, 5.55, 6.2)), reach = smooth(span(t, 5.95, 6.45)), lift = this.lift(t), back = smooth(span(t, 7.05, 7.7));
    const step = (i: number) => {
      const k1 = smooth(span(t, i ? 4.25 : 4.0, i ? 4.72 : 4.45)), sg = i ? 1 : -1;
      const from = walk.feet[i].p, to = v3(sg * 0.085, 0.075, Z0 - 0.03), p = from.clone().lerp(to, k1);
      p.y += Math.sin(k1 * Math.PI) * 0.05;
      /* two small shuffles bring the feet under the desk */
      const a = smooth(span(t, 5.55 + i * 0.12, 5.85 + i * 0.12));
      p.z = lerp(p.z, 0.41 + i * 0.03, a); p.y += Math.sin(a * Math.PI) * 0.025;
      p.x = lerp(p.x, sg * 0.105, a);
      return { p, pitch: Math.sin(k1 * Math.PI) * 0.2 + Math.sin(a * Math.PI) * 0.15, yaw: lerp(Math.PI / 2 + (i ? -0.08 : 0.08), Math.PI + (i ? -0.1 : 0.1), k1) - yaw };
    };
    const bend = Math.sin(clamp(span(t, 4.7, 5.6)) * Math.PI);
    const z = lerp(lerp(Z0, Z1, sit), Z2, scoot), y = lerp(0.649, SEAT, land(sit)) ;
    const lean = lerp(0, 0.1, sit) + bend * 0.42 + reach * 0.36 * (1 - back * 0.86) + Math.sin(scoot * Math.PI) * 0.12;
    const relaxed = (sg: number) => v3(sg * 0.235, 0.63, z - 0.02);
    const onKnee = (sg: number) => v3(sg * 0.125, 0.5, z - 0.2);
    const deskHand = v3(-0.17, TOP + 0.052, 0.31), typing = (sg: number) => v3(sg * 0.082, TOP + 0.058, 0.185 + Math.max(0, Math.sin(this.clock * 9 + sg * 1.7)) * 0.009);
    const L = (a: THREE.Vector3, b: THREE.Vector3, q: number) => a.clone().lerp(b, q);

    const grip = this.edge(Math.min(lift, THREE.MathUtils.degToRad(58)));
    const free = smooth(span(t, 6.82, 7.35));
    let rh = L(L(relaxed(1), onKnee(1), sit), grip.p, reach);
    rh = L(rh, typing(1), free); rh.y += Math.sin(free * Math.PI) * 0.045;
    let lh = L(L(relaxed(-1), onKnee(-1), sit), deskHand, reach);
    lh = L(lh, typing(-1), smooth(span(t, 6.95, 7.45)));
    lh.y += Math.sin(reach * Math.PI) * 0.06;
    rh.y += Math.sin(reach * Math.PI) * 0.03 * (1 - free);
    const flat = v3(0, -0.12, -1), onDesk = reach > 0.02;
    const swingOut = 1 - turn;
    const seated: Pose = {
      x: lerp(walk.x, 0, turn), y: y + Math.sin(this.clock * 1.7) * 0.0015, z: lerp(walk.z, z, turn), yaw,
      pitch: sit * -0.12, lean, twist: reach * (1 - free) * 0.1, curl: sit * 0.05 * (1 - reach),
      nod: 0.1 + sit * 0.1 + reach * 0.08 - lift * 0.09 + back * 0.03, look: lerp(-0.15 * swingOut, 0, sit), tilt: Math.sin(this.clock * 0.8) * 0.03,
      feet: [step(0), step(1)].map((f) => f),
      hands: [
        { p: lh, dir: onDesk ? flat : undefined, up: v3(-0.15, 1, 0.1), pole: v3(-0.75, -0.6, 0.55) },
        { p: rh, dir: onDesk ? L(grip.dir, flat, free) : undefined, up: L(grip.up, v3(0.15, 1, 0.1), free), pole: v3(0.75, -0.6, 0.55) },
      ],
    };
    const mixIn = smooth(span(t, 3.95, 4.3));
    return mixIn < 1 ? lerpPose(walk, seated, mixIn) : seated;
  }

  /* lid angle: eased by the hand, then carried by its own momentum */
  private lift(t: number) {
    const k = span(t, 6.42, 7.42);
    return LID.open * (k < 1 ? smooth(k) * 1.0 : 1) + Math.sin(span(t, 7.36, 7.8) * Math.PI * 2) * 0.018 * (1 - span(t, 7.36, 7.8));
  }

  /* wrist position that keeps the fingertips under the lid's front lip */
  private edge(a: number) {
    const o = LID.hinge, c = Math.cos(a), s = Math.sin(a), tip = v3(0.045, o.y + s * (LID.d + 0.004) - c * 0.002, o.z + c * (LID.d + 0.004) + s * 0.004);
    const dir = v3(-0.1, -0.1 + s * 0.35, -1).normalize();
    return { p: tip.clone().addScaledVector(dir, -0.092).add(v3(0, 0.012 - s * 0.012, 0)), dir, up: v3(0.12, 1, 0.12 + s * 0.6) };
  }

  /* -------------------------------------------------------- the lens -- */

  /* where the camera must stand for the screen to exactly fill the view */
  private dock(f: Frame) {
    const a = LID.open, up = v3(0, Math.sin(a), Math.cos(a)), n = v3(0, -Math.cos(a), Math.sin(a));
    const c = LID.hinge.clone().addScaledVector(up, SCREEN.at).addScaledVector(n, -0.0001);
    const W = Math.max(f.w, f.h * 1.6), H = Math.max(f.h, W / 1.6);
    return { c, n, d: (SCREEN.h * (f.h / H)) / 2 / Math.tan(THREE.MathUtils.degToRad(15)), part: [f.w / W, f.h / H] as const };
  }

  shot(f: Frame): Shot {
    const t = this.at, sit = smooth(span(t, 5.55, 6.2)), rolled = lerp(0.99, 0.77, sit);
    this.stool.position.set(0, 0, rolled + 0.01);
    this.stool.rotation.y = sit * 0.7 + smooth(span(t, 4.9, 5.5)) * 0.15;
    this.lidAngle = this.lift(t);
    this.lap.lid.rotation.x = -this.lidAngle;
    const lit = smooth(span(t, 6.62, 7.35));
    this.lap.face.color.setScalar(this.lap.face.map ? lit : 0);
    this.glow.position.set(0, TOP + 0.2, 0.12);
    this.glow.intensity = lit * 1.5;
    if (this.who) { this.who.apply(this.pose(t)); this.who.blink(t + 2); }

    /* 1 · hold wide, drift in as they walk; 2 · come round to the shoulder;
       3 · dive past it into the screen */
    const d = this.dock(f), far = lerp(1, 1.16, f.tall); // the walls are close: portrait gets a wider lens, not more distance
    const drift = smooth(span(t, 0, 5.4)), round = smooth(span(t, 4.6, 7.0)), dive = swap(span(t, 7.2, INTRO_LENGTH));
    const nudge = -0.34 * f.tall * smooth(span(t, 0.4, 1.8));
    const A = v3(lerp(3.15, 2.75, drift), lerp(1.05, 1.22, drift), lerp(3.0, 2.75, drift)), lookA = v3(lerp(0.16, -0.06, smooth(span(t, 0.3, 2.6))) + nudge, lerp(0.72, 0.86, smooth(span(t, 0.8, 3))), 0.22);
    const B = v3(1.2, 1.28, 1.42), lookB = v3(0.02 - 0.06 * f.tall, 0.86, 0.12);
    const wide = (p: THREE.Vector3, l: THREE.Vector3) => l.clone().add(p.clone().sub(l).multiplyScalar(far));
    const p1 = wide(A, lookA).lerp(wide(B, lookB), round), l1 = lookA.clone().lerp(lookB, round);
    const end = d.c.clone().addScaledVector(d.n, d.d);
    /* the dive bends round the head rather than through it */
    const via = v3(0.5, 1.13, 0.6), u = dive;
    const pos = p1.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(via, 2 * u * (1 - u)).addScaledVector(end, u * u);
    const look = l1.clone().lerp(d.c, smooth(clamp(u * 1.5)));
    pos.x += f.px * 0.05 * (1 - u); pos.y -= f.py * 0.03 * (1 - u);
    const W = (p: THREE.Vector3) => v3(p.x * S + OX, p.y * S, p.z * S);
    /* aim along the screen's own normal at the end, so the edges are square */
    return {
      world: { a: "golden", b: "golden", k: 0 }, x: OX - 1.6, y: 1.7, z: 1.6, sun: WORLDS.golden.dir, dist: 10, az: 0, el: 0, sx: 0, sy: 0, origin: [OX, 0], rim: 0,
      free: { pos: W(pos), look: W(look), fov: lerp(lerp(27, 41, f.tall), 30, smooth(u)) },
    };
  }

  /* Maps the browser's viewport onto the laptop screen, so the page's real
     text is what you see on it, all the way in. */
  overlay(cam: THREE.PerspectiveCamera, w: number, h: number) {
    const t = this.at, alpha = smooth(span(t, 7.95, 8.6));
    const f = { w, h } as Frame, { part } = this.dock(f);
    this.set.updateMatrixWorld(true);
    const hw = (SCREEN.w / 2) * part[0], hh = (SCREEN.h / 2) * part[1];
    const q = ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const).map(([x, z]) => {
      const p = v3(x, 0, z).applyMatrix4(this.lap.screen.matrixWorld).project(cam);
      return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
    });
    /* geometry was laid flat, so local +z is the screen's bottom-to-top */
    const [bl, br, tr, tl] = [q[0], q[1], q[2], q[3]];
    return { matrix: homography(w, h, tl, tr, br, bl), alpha };
  }
}

/* CSS matrix3d taking the rectangle (0,0,w,h) to four points */
function homography(w: number, h: number, a: number[], b: number[], c: number[], d: number[]) {
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1];
  const D = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (dx3 * dy2 - dx2 * dy3) / D, i = (dx1 * dy3 - dx3 * dy1) / D;
  const m = [b[0] - a[0] + g * b[0], d[0] - a[0] + i * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + i * d[1], a[1], g, i];
  return `matrix3d(${[m[0] / w, m[3] / w, 0, m[6] / w, m[1] / h, m[4] / h, 0, m[7] / h, 0, 0, 1, 0, m[2], m[5], 0, 1].map((n) => +n.toFixed(9)).join(",")})`;
}
void [inCubic, outCubic];
