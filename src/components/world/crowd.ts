import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Character, lerpPose, loadCrowd, look, type Pose } from "./character";
import type { Engine } from "./engine";
import { createTools, type Mats } from "./models";
import { clamp, land, lerp, smooth, span, swap } from "./timeline";

/* The team. Eight people, each busy with their own part of a product, on one
   shared loop: they work, Theo presses deploy, the ring fills, and everybody
   cheers. Every pose is a function of time, so any frame can be drawn alone.

   Stations are in metres with the person facing +z; hand targets are given in
   station space and each limb is solved to reach them. */

export const LOOP = 15, PRESS = 8.6, LIVE = 10.1, REST = 13.6;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const PI = Math.PI, sin = Math.sin, cos = Math.cos;
const wave = (t: number, f: number, p = 0) => sin(t * f + p);
/* smooth pulse: 0 outside a..d, 1 between b..c */
const hold = (t: number, a: number, b: number, c: number, d: number) => smooth(span(t, a, b)) * (1 - smooth(span(t, c, d)));

const rb = (w: number, h: number, d: number, r: number, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true;
  return o;
}
const glowing = (hex: string, i = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(i) });
const tube = (p: THREE.Vector3[], r: number, n = 60) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), n, r, 10);

/* ----------------------------------------------------------- station -- */

type Hand = { p: THREE.Vector3; dir?: THREE.Vector3; up?: THREE.Vector3; pole?: THREE.Vector3 };
type Face = { open?: number; wide?: number; smile?: number; skew?: number; gx?: number; gy?: number; lids?: number };
type Beat = { t: number; u: number; cheer: number; k: number; c: Character; prop: THREE.Group; grip: THREE.Group[]; face: Face };
type Role = {
  name: string;
  /* place in the group picture, and place around the crate at the end */
  at: [x: number, y: number, z: number, yaw: number];
  end: [x: number, y: number, z: number, yaw: number];
  /* how this one celebrates */
  jump: number;
  arms: "both" | "left" | "right";
  build(m: Mats, prop: THREE.Group, grip: THREE.Group[]): void;
  work(b: Beat): Pose;
};

const FEET = (sp = 0.095, l = 0, r = 0) => [{ p: v3(sp, 0.075, l), pitch: 0, yaw: 0.2 }, { p: v3(-sp, 0.075, r), pitch: 0, yaw: -0.2 }];
const rest = (t: number, ph: number): [Hand, Hand] => [{ p: v3(0.262, 0.735 + wave(t, 1.3, ph) * 0.006, 0.05) }, { p: v3(-0.262, 0.735 + wave(t, 1.3, ph + 1) * 0.006, 0.05) }];
function stand(t: number, ph: number, hands: [Hand, Hand], o: Partial<Pose> = {}): Pose {
  /* weight drifts from foot to foot; nobody stands perfectly still */
  const s = wave(t, 0.55, ph) * 0.017;
  return { x: s, y: 0.742 + wave(t, 1.6, ph) * 0.0025 - Math.abs(s) * 0.25, z: 0, yaw: 0, roll: s * 1.7, tilt: -s * 1.5, lean: 0.02, hipYaw: s * 2, feet: FEET(), hands, ...o };
}

/* ------------------------------------------------------------- roles -- */

const CARD = ["#b9c255", "#5798d7", "#f4f9fd", "#dfe4a6"];
const SCREEN = "#0f2238";

const ROLES: Role[] = [
  /* the lead moves work across a glass board */
  {
    name: "lead", at: [-0.5, 0.42, -0.98, 0.1], end: [-1.62, 0, 2.0, 0.3], jump: 0.1, arms: "both",
    build(m, prop) {
      const g = new THREE.Group(); g.position.set(0.62, 0, -0.04); g.rotation.y = -0.1; prop.add(g);
      const pane = new THREE.MeshPhysicalMaterial({ color: "#e9f4fd", roughness: 0.12, transparent: true, opacity: 0.55, clearcoat: 1, depthWrite: false });
      g.add(mesh(rb(0.86, 0.66, 0.012, 0.03, 4), pane, 0, 1.17, 0, false));
      for (const x of [-0.41, 0.41]) { g.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.5, 16), m.denim, x, 0.75, -0.012)); g.add(mesh(rb(0.045, 0.024, 0.3, 0.01), m.ink, x, 0.012, -0.012)); }
      const bars: THREE.BufferGeometry[] = [];
      for (let c = 0; c < 3; c++) bars.push(rb(0.2, 0.016, 0.006, 0.003, 2).translate(-0.27 + c * 0.27, 1.435, 0.01));
      g.add(mesh(mergeGeometries(bars)!, m.ink, 0, 0, 0, false));
      const cards: THREE.Mesh[] = [];
      [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [2, 0]].forEach(([c, r], i) => {
        const o = mesh(rb(0.205, 0.108, 0.012, 0.012, 3), new THREE.MeshPhysicalMaterial({ color: CARD[i % 4], roughness: 0.6, clearcoat: 0.3 }), 0, 0, 0.014);
        const l = mesh(mergeGeometries([rb(0.13, 0.011, 0.003, 0.0015, 1).translate(-0.02, 0.018, 0), rb(0.09, 0.009, 0.003, 0.0015, 1).translate(-0.04, -0.01, 0)])!, m.ink, 0, 0, 0.0075, false);
        o.add(l); o.userData = { c, r }; cards.push(o); g.add(o);
      });
      prop.userData = { cards, g };
    },
    work({ t, u, prop, face, cheer }) {
      /* two cards move per loop: to doing, then to done */
      const { cards, g } = prop.userData as { cards: THREE.Mesh[]; g: THREE.Group };
      const cell = (c: number, r: number) => v3(-0.27 + c * 0.27, 1.355 - r * 0.128, 0.014);
      const moves = [{ i: 1, from: [0, 1], to: [1, 2], a: 1.0 }, { i: 4, from: [1, 1], to: [2, 1], a: 5.0 }];
      let h = rest(t, 0)[0].p, busy = 0;
      cards.forEach((o) => o.position.copy(cell(o.userData.c, o.userData.r)));
      for (const q of moves) {
        const back = smooth(span(u, REST, LOOP - 0.2)), k = swap(span(u, q.a + 0.6, q.a + 1.9)), up = hold(u, q.a + 0.35, q.a + 0.65, q.a + 1.8, q.a + 2.05);
        const p = cell(q.from[0], q.from[1]).lerp(cell(q.to[0], q.to[1]), k * (1 - back));
        p.z += up * 0.045 + sin(back * PI) * 0.06; p.y += sin(k * PI) * 0.03;
        cards[q.i].position.copy(p); cards[q.i].rotation.set(0, 0, up * 0.09 * sin(k * PI * 2) + up * 0.05);
        const on = hold(u, q.a, q.a + 0.5, q.a + 1.95, q.a + 2.6);
        if (on > 0) { const w = p.clone().add(v3(-0.09, -0.1, 0.05)).applyMatrix4(g.matrix); h = h.clone().lerp(w, on); busy = Math.max(busy, on); }
      }
      g.updateMatrix();
      const nodding = hold(u, 3.4, 3.8, 4.3, 4.8);
      Object.assign(face, { gx: 0.5 * busy, gy: 0.05, smile: 0.9, open: nodding * (0.25 + 0.25 * wave(t, 11)) * (1 - cheer) });
      return stand(t, 0, [{ p: h, dir: busy > 0.02 ? v3(0.35, 0.85, 0.05) : undefined, up: v3(0.1, 0.1, 1), pole: v3(0.5, -0.8, -0.2) }, { p: v3(-0.2, 0.83, 0.1), dir: v3(0.35, -0.8, -0.1), up: v3(-0.8, 0.1, 0.4), pole: v3(-1, -0.2, -0.6) }],
        { look: 0.5 * busy + 0.1, twist: 0.28 * busy, nod: 0.02 + nodding * 0.07 * wave(t, 7), lean: 0.02 + busy * 0.03 });
    },
  },
  /* the designer pulls a curve into shape */
  {
    name: "mia", at: [-1.42, 0.24, -0.5, 0.2], end: [-1.2, 0, -2.15, 0.1], jump: 0.13, arms: "both",
    build(m, prop, grip) {
      const pts = Array.from({ length: 41 }, (_, i) => { const a = i / 40; return v3(-0.76 + a * 0.6, 1.3 + sin(a * PI * 2.1 + 0.4) * 0.15 + a * 0.08, 0.2); });
      const curve = mesh(tube(pts, 0.0085, 160), new THREE.MeshPhysicalMaterial({ color: "#3d7fc0", roughness: 0.25, clearcoat: 1 }), 0, 0, 0);
      prop.add(curve);
      const nodes = [0, 13, 27, 40].map((i, n) => { const o = mesh(rb(0.042, 0.042, 0.042, 0.008), n % 2 ? m.primary : m.porcelain, pts[i].x, pts[i].y, pts[i].z); prop.add(o); return o; });
      const arms = [13, 27].map((i) => { const g = new THREE.Group(); g.position.copy(pts[i]); g.add(mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.3, 8).rotateZ(PI / 2), m.ink), mesh(new THREE.SphereGeometry(0.017, 20, 14), m.primary, 0.15), mesh(new THREE.SphereGeometry(0.017, 20, 14), m.primary, -0.15)); prop.add(g); return g; });
      /* a stylus as long as her forearm */
      const pen = new THREE.Group();
      pen.add(mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.26, 24), m.porcelain), mesh(new THREE.ConeGeometry(0.0125, 0.045, 24).rotateX(PI), m.ink, 0, -0.152), mesh(new THREE.CylinderGeometry(0.0131, 0.0131, 0.03, 24), m.primary, 0, 0.1));
      pen.rotation.set(-0.9, 0, 0.15); pen.position.set(0.0, -0.02, 0.065); grip[1].add(pen);
      prop.userData = { pts, curve, nodes, arms, n: (curve.geometry.index as THREE.BufferAttribute).count };
    },
    work({ t, u, prop, face }) {
      const D = prop.userData as { pts: THREE.Vector3[]; curve: THREE.Mesh; nodes: THREE.Mesh[]; arms: THREE.Group[]; n: number };
      const cyc = (u % 7.5) / 7.5, draw = smooth(span(cyc, 0.08, 0.62)), gone = smooth(span(cyc, 0.92, 1));
      D.curve.geometry.setDrawRange(0, Math.floor((D.n / 60) * draw) * 60);
      D.curve.scale.setScalar(1); D.curve.visible = draw > 0.001 && gone < 0.98;
      D.nodes.forEach((o, i) => o.scale.setScalar(Math.max(0.001, land(span(draw, [0, 13, 27, 40][i] / 40 - 0.02, [0, 13, 27, 40][i] / 40 + 0.08)) * (1 - gone))));
      D.arms.forEach((o, i) => { const k = land(span(cyc, 0.62 + i * 0.05, 0.72 + i * 0.05)) * (1 - gone); o.scale.setScalar(Math.max(0.001, k)); o.rotation.z = (i ? 0.5 : -0.6) + wave(t, 1.6, i) * 0.12; });
      const i = draw * 40, a = Math.floor(i), tip = D.pts[a].clone().lerp(D.pts[Math.min(40, a + 1)], i - a);
      const tweak = hold(cyc, 0.64, 0.7, 0.86, 0.92); tip.lerp(D.pts[27].clone().add(v3(-0.13, 0.07 + wave(t, 1.6, 1) * 0.02, 0)), tweak);
      Object.assign(face, { gx: clamp(tip.x * 1.5, -0.9, 0.3), gy: 0.15, smile: 0.75, wide: 0.25 });
      return stand(t, 1.7, [{ p: v3(0.17, 0.98 + wave(t, 1.1) * 0.01, 0.22), dir: v3(-0.7, 0.35, 0.2), up: v3(0.2, -0.3, 1), pole: v3(1, -0.7, -0.4) }, { p: tip.clone().add(v3(0.02, -0.085, 0.1)), dir: v3(-0.25, 0.75, -0.35), up: v3(-0.2, 0.4, 0.8), pole: v3(-0.7, -0.8, -0.1) }],
        { look: clamp(tip.x * 0.9, -0.55, 0.1), twist: tip.x * 0.35, nod: -0.02, tilt: 0.06 + wave(t, 0.8) * 0.03 });
    },
  },
  /* the backend engineer: laptop on knees, code in the air */
  {
    name: "kai", at: [-1.62, 0, 0.78, 0.4], end: [2.55, 0, 1.15, -0.5], jump: 0.06, arms: "both",
    build(m, prop, grip) {
      const seat = new THREE.Group();
      seat.add(mesh(rb(0.54, 0.4, 0.5, 0.05, 5), m.porcelain, 0, 0.2, -0.05), mesh(rb(0.548, 0.05, 0.508, 0.022, 4), m.lacquer, 0, 0.29, -0.05));
      prop.add(seat);
      const lap = new THREE.Group(), alu = new THREE.MeshPhysicalMaterial({ color: "#c3cbd4", metalness: 0.75, roughness: 0.45 });
      lap.add(mesh(rb(0.38, 0.016, 0.26, 0.007), alu));
      const lid = new THREE.Group(); lid.position.set(0, 0.008, 0.128); lid.rotation.x = 0.32;
      lid.add(mesh(rb(0.38, 0.25, 0.011, 0.005), alu, 0, 0.128, 0), mesh(new THREE.CircleGeometry(0.026, 40), m.primary, 0, 0.13, 0.0062, false));
      const lit = mesh(new THREE.PlaneGeometry(0.355, 0.225).rotateY(PI), glowing("#cfe6fb", 1.2), 0, 0.13, -0.0062, false); lid.add(lit);
      lap.add(lid); prop.add(lap);
      /* editor: a dark pane whose lines type themselves */
      const pane = new THREE.Group(); pane.position.set(0.46, 1.0, -0.1); pane.scale.setScalar(0.82); pane.rotation.y = -0.25; prop.add(pane);
      pane.add(mesh(rb(0.62, 0.46, 0.016, 0.03, 4), new THREE.MeshPhysicalMaterial({ color: SCREEN, roughness: 0.25, clearcoat: 1 })));
      pane.add(mesh(mergeGeometries([0, 1, 2].map((i) => new THREE.SphereGeometry(0.0095, 14, 10).translate(-0.265 + i * 0.03, 0.19, 0.011)))!, m.primary, 0, 0, 0, false));
      const lines: THREE.Mesh[] = [], hue = [glowing("#d6e07a", 1.1), glowing("#7fb8ee", 1.1), glowing("#eaf4fd", 0.95)];
      const L = [[0, 0.16, 0], [0.03, 0.24, 1], [0.06, 0.32, 2], [0.06, 0.2, 0], [0.09, 0.26, 1], [0.06, 0.13, 2], [0.03, 0.29, 0], [0, 0.09, 1]];
      L.forEach(([x, w, c], i) => { const o = mesh(rb(w, 0.0165, 0.006, 0.003, 2).translate(w / 2, 0, 0), hue[c], -0.275 + x, 0.14 - i * 0.043, 0.011, false); lines.push(o); pane.add(o); });
      const caret = mesh(rb(0.009, 0.026, 0.006, 0.002, 1), glowing("#ffffff", 1.4), 0, 0, 0.011, false); pane.add(caret);
      prop.userData = { lap, pane, lines, caret, L }; void grip;
    },
    work({ t, u, prop, face, cheer }) {
      const D = prop.userData as { lap: THREE.Group; pane: THREE.Group; lines: THREE.Mesh[]; caret: THREE.Mesh; L: number[][] };
      const cyc = (u % 7.5) / 7.5, prog = span(cyc, 0.02, 0.8) * 8, wipe = smooth(span(cyc, 0.93, 1));
      D.lines.forEach((o, i) => { const k = clamp(prog - i); o.scale.x = Math.max(0.001, Math.ceil(k * 9) / 9 * (1 - wipe)); o.visible = k > 0; });
      const i = Math.min(7, Math.floor(prog)), k = Math.ceil(clamp(prog - i) * 9) / 9; D.caret.position.set(-0.265 + D.L[i][0] + D.L[i][1] * k, 0.14 - i * 0.043, 0.012); D.caret.visible = sin(t * 7) > -0.3;
      D.pane.position.y = 1.0 + wave(t, 0.9) * 0.014;
      const typing = prog < 8 ? 1 : 0, stretch = hold(cyc, 0.83, 0.87, 0.94, 0.99);
      D.lap.position.set(0, 0.592, 0.27); D.lap.rotation.set(0.05, 0, 0);
      const tap = (s: number) => v3(s * 0.075, 0.655 + Math.max(0, sin(t * 15 + s * 1.9)) * 0.011 * typing, 0.16);
      Object.assign(face, { gy: -0.45 * (1 - stretch), gx: 0.1, smile: 0.7, skew: 0.4, lids: 0.78, open: 0 }); void cheer;
      return {
        x: 0, y: 0.475 + wave(t, 1.5) * 0.002, z: -0.05, yaw: 0, pitch: -0.14, lean: 0.16 - stretch * 0.12, curl: 0.05, nod: 0.2 - stretch * 0.2 + wave(t, 2.1) * 0.02, look: 0.04 + stretch * 0.3, tilt: wave(t, 0.7) * 0.04,
        feet: [{ p: v3(0.13, 0.075, 0.3), pitch: 0, yaw: 0.2 }, { p: v3(-0.13, 0.075 + Math.max(0, wave(t, 8)) * 0.012, 0.31), pitch: 0, yaw: -0.2 }],
        hands: [{ p: tap(1), dir: v3(-0.15, -0.2, 1), up: v3(0.1, 1, 0.2), pole: v3(0.9, -0.5, -0.4) }, { p: tap(-1), dir: v3(0.15, -0.2, 1), up: v3(-0.1, 1, 0.2), pole: v3(-0.9, -0.5, -0.4) }],
      };
    },
  },
  /* the release engineer owns the big button */
  {
    name: "theo", at: [0.86, 0, 0.5, -0.12], end: [1.72, 0, 1.95, -0.3], jump: 0.16, arms: "both",
    build(m, prop) {
      const g = new THREE.Group(); g.position.set(0, 0, 0.33); prop.add(g);
      const lathe = (p: number[][], mat: THREE.Material) => mesh(new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 64), mat);
      g.add(lathe([[0, 0], [0.15, 0], [0.155, 0.01], [0.15, 0.03], [0.075, 0.06], [0.06, 0.12], [0.06, 0.62], [0.09, 0.69], [0.165, 0.72], [0.172, 0.735], [0.165, 0.752], [0, 0.755]], m.ink));
      const cap = lathe([[0, 0.045], [0.07, 0.043], [0.1, 0.03], [0.108, 0.012], [0.108, 0], [0, 0]], new THREE.MeshPhysicalMaterial({ color: "#a59d3c", emissive: "#c9d24a", emissiveIntensity: 0.35, roughness: 0.25, clearcoat: 1 }));
      cap.position.y = 0.762; g.add(cap, mesh(new THREE.TorusGeometry(0.115, 0.008, 14, 64).rotateX(PI / 2), m.denim, 0, 0.758, 0));
      /* progress ring over the pedestal, then a tick */
      const ring = new THREE.Group(); ring.position.set(0.42, 1.5, -0.02); prop.add(ring);
      ring.add(mesh(new THREE.TorusGeometry(0.17, 0.014, 16, 96), m.porcelain));
      const fill = mesh(new THREE.TorusGeometry(0.17, 0.021, 16, 96).rotateZ(PI / 2).scale(-1, 1, 1), new THREE.MeshPhysicalMaterial({ color: "#a59d3c", emissive: "#b9c255", emissiveIntensity: 0.55, roughness: 0.3, side: THREE.DoubleSide })); ring.add(fill);
      const tick = mesh(tube([v3(-0.075, 0.0, 0), v3(-0.045, -0.03, 0), v3(-0.02, -0.055, 0), v3(0.03, 0.005, 0), v3(0.085, 0.07, 0)], 0.0165, 50), m.primary); ring.add(tick);
      prop.userData = { cap, ring, fill, tick, n: 96 };
    },
    work({ t, u, prop, face }) {
      const D = prop.userData as { cap: THREE.Mesh; ring: THREE.Group; fill: THREE.Mesh; tick: THREE.Mesh };
      const down = hold(u, PRESS - 0.1, PRESS, PRESS + 0.25, PRESS + 0.5), prog = u < REST + 0.6 ? swap(span(u, PRESS + 0.05, LIVE)) : 0, ready = hold(u, 6.2, 7.2, PRESS - 0.05, PRESS + 0.2);
      D.cap.position.y = 0.762 - down * 0.026;
      (D.cap.material as THREE.MeshPhysicalMaterial).emissiveIntensity = 0.3 + ready * (0.5 + 0.5 * wave(t, 8)) + down * 1.4;
      const g = D.fill.geometry, per = (g.index as THREE.BufferAttribute).count / 16;
      /* the torus indexes ring by ring, so an arc needs its own order */
      if (!g.userData.sorted) { const idx = Array.from((g.index as THREE.BufferAttribute).array), out: number[] = []; for (let i = 0; i < 96; i++) for (let j = 0; j < 16; j++) out.push(...idx.slice((j * 96 + i) * 6, (j * 96 + i) * 6 + 6)); g.setIndex(out); g.userData.sorted = true; }
      g.setDrawRange(0, Math.floor(prog * 96) * 96); void per;
      const pop = land(span(u, LIVE - 0.05, LIVE + 0.4)) * (1 - smooth(span(u, REST, REST + 0.5)));
      D.tick.scale.setScalar(Math.max(0.001, pop)); D.ring.position.y = 1.5 + wave(t, 1.1) * 0.014; D.ring.scale.setScalar(1 + sin(span(u, LIVE, LIVE + 0.5) * PI) * 0.12);
      const wind = hold(u, PRESS - 0.75, PRESS - 0.35, PRESS - 0.25, PRESS), near = hold(u, 5.8, 6.8, PRESS + 0.6, PRESS + 1.3);
      const over = v3(-0.02, 0.9 + wind * 0.24 - down * 0.052 + wave(t, 5) * 0.006, 0.27 - wind * 0.05);
      const wait = smooth(span(u, PRESS + 0.4, PRESS + 0.8));
      Object.assign(face, { gx: 0.1 + wait * 0.4, gy: -0.3 + wait * 0.5, smile: 0.7, open: wind * 0.4 + ready * 0.12 });
      const idle: Hand = { p: v3(-0.19, 0.92, 0.17), dir: v3(0.9, 0.2, 0.2), up: v3(-0.1, 0.2, 1), pole: v3(-1, -0.4, -0.5) };
      return stand(t, 2.4, [{ p: v3(0.17, 0.9, 0.18), dir: v3(-0.9, 0.2, 0.2), up: v3(0.1, 0.2, 1), pole: v3(1, -0.4, -0.5) }, near > 0.02 ? { p: idle.p.clone().lerp(over, near), dir: v3(0.1, -0.35, 1), up: v3(0, 1, 0.3), pole: v3(-1, -0.1, -0.5) } : idle],
        { nod: 0.12 * near * (1 - wait) + 0.02, look: wait * 0.3 * near, lean: 0.02 + near * 0.1 + down * 0.09, tilt: wave(t, 0.9) * 0.03, twist: near * 0.12 });
    },
  },
  /* the spatial designer spins up a model */
  {
    name: "ada", at: [-0.6, 0, 0.4, 0.12], end: [0.05, 0, -2.3, 0], jump: 0.12, arms: "both",
    build(m, prop) {
      const orb = createTools(m)[4], h = new THREE.Group(); orb.scale.setScalar(0.27); h.add(orb); prop.add(h);
      const nodes: THREE.Mesh[] = [], links: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) { const n = mesh(new THREE.SphereGeometry(0.02, 22, 16), i % 2 ? m.primary : m.porcelain), l = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 1, 8), m.denim, 0, 0, 0, false); nodes.push(n); links.push(l); prop.add(n, l); }
      prop.userData = { h, orb, nodes, links };
    },
    work({ t, u, prop, face, cheer }) {
      const D = prop.userData as { h: THREE.Group; orb: THREE.Group; nodes: THREE.Mesh[]; links: THREE.Mesh[] };
      const spread = 0.5 + 0.5 * sin((u / LOOP) * PI * 4 - 1.2), c = v3(0, 1.16 + wave(t, 1.3) * 0.02 + cheer * 0.62, 0.34);
      D.h.position.copy(c); D.h.scale.setScalar(0.85 + spread * 0.35 + cheer * 0.3); (D.orb.userData.tick as (n: number) => void)(t * (1 + cheer));
      const P = D.nodes.map((n, i) => { const a = t * 0.8 + (i / 6) * PI * 2, r = 0.17 + spread * 0.12 + cheer * 0.1; return n.position.set(cos(a) * r, sin(a * 1.0 + i) * 0.075, sin(a) * r).applyAxisAngle(v3(0, 0, 1), 0.35).add(c); });
      D.links.forEach((l, i) => { const a = P[i], b = i % 2 ? c : P[(i + 2) % 6], d = b.clone().sub(a), n = d.length(); l.position.copy(a).addScaledVector(d, 0.5); l.scale.y = n; l.quaternion.setFromUnitVectors(v3(0, 1, 0), d.divideScalar(n)); });
      const w = 0.19 + spread * 0.13, roll = wave(t, 1.6) * 0.045;
      Object.assign(face, { gy: -0.15, smile: 0.95, wide: 0.7, open: 0.25 + 0.2 * spread });
      return stand(t, 3.1, [{ p: v3(w, 1.05 + roll, 0.28), dir: v3(-0.15, 0.75, 0.5), up: v3(1, -0.2, -0.2), pole: v3(0.9, -0.8, -0.2) }, { p: v3(-w, 1.05 - roll, 0.28), dir: v3(0.15, 0.75, 0.5), up: v3(-1, -0.2, -0.2), pole: v3(-0.9, -0.8, -0.2) }],
        { nod: 0.1, look: wave(t, 0.8) * 0.12, tilt: wave(t, 0.8) * 0.05 });
    },
  },
  /* the analyst swipes and the numbers climb */
  {
    name: "mei", at: [1.5, 0, -0.02, -0.2], end: [1.0, 0, 2.3, -0.2], jump: 0.14, arms: "right",
    build(m, prop, grip) {
      const ph = new THREE.Group(); ph.add(mesh(rb(0.088, 0.172, 0.011, 0.012, 4), m.ink), mesh(new THREE.PlaneGeometry(0.078, 0.158), glowing("#d9ecfc", 1.15), 0, 0, 0.0062, false));
      ph.rotation.set(-PI / 2 + 0.12, 0, 0); ph.position.set(0, -0.045, 0.07); ph.rotation.y = PI; grip[0].add(ph);
      const bars: THREE.Mesh[] = [], mats = [m.lacquer, m.porcelain, m.lacquer, m.primary];
      const base = mesh(rb(0.5, 0.035, 0.18, 0.016), m.ink, 0.46, 0.018, 0.0); prop.add(base);
      for (let i = 0; i < 4; i++) { const o = mesh(rb(0.092, 1, 0.105, 0.018, 4).translate(0, 0.5, 0), mats[i], 0.283 + i * 0.118, 0.035, 0); bars.push(o); prop.add(o); }
      prop.userData = { bars };
    },
    work({ t, u, prop, face, cheer }) {
      const bars = (prop.userData as { bars: THREE.Mesh[] }).bars, n = 5, per = LOOP / n, s = Math.floor(u / per), k = span((u % per) / per, 0.18, 0.55);
      const level = (step: number, i: number) => 0.16 + i * 0.13 + 0.15 * sin(step * 2.1 + i * 1.7) + Math.min(step, 3) * 0.05 * i;
      bars.forEach((o, i) => { o.scale.y = Math.max(0.05, lerp(level((s + n - 1) % n, i), level(s, i), land(span(k, 0.25 + i * 0.08, 0.75 + i * 0.08))) + cheer * (0.16 + i * 0.1)); });
      const f = (u % per) / per, sw = hold(f, 0.1, 0.2, 0.36, 0.5), y = smooth(span(f, 0.16, 0.34));
      Object.assign(face, { gx: 0.1, gy: -0.4 * (1 - hold(f, 0.45, 0.52, 0.8, 0.9)), smile: 0.8, wide: 0.2 });
      return stand(t, 4.2, [{ p: v3(0.045, 0.985, 0.27), dir: v3(-0.35, 0.65, 0.62), up: v3(0.1, -0.65, 0.75), pole: v3(1, -0.7, -0.3) }, { p: v3(-0.115, 0.96, 0.24).lerp(v3(-0.075, 0.985 + y * 0.075, 0.245), sw), dir: v3(0.55, 0.65, 0.35), up: v3(-0.4, -0.1, -1), pole: v3(-1, -0.7, -0.3) }],
        { nod: 0.2 - 0.18 * hold(f, 0.45, 0.52, 0.8, 0.9), look: 0.02 + 0.45 * hold(f, 0.45, 0.52, 0.8, 0.9), tilt: 0.05 });
    },
  },
  /* the pilot delivers by air */
  {
    name: "sol", at: [1.02, 0.42, -0.95, -0.12], end: [1.35, 0, -2.1, -0.15], jump: 0.1, arms: "right",
    build(m, prop, grip) {
      const pad = new THREE.Group();
      pad.add(mesh(rb(0.2, 0.045, 0.105, 0.02, 4), m.ink), mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 10), m.steel, 0.07, 0.07, 0.04));
      for (const x of [-0.055, 0.055]) pad.add(mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.022, 20), m.primary, x, 0.031, -0.01));
      pad.position.set(-0.075, -0.035, 0.075); pad.rotation.set(0.0, 0, 0); grip[0].add(pad);
      const d = new THREE.Group(), rot: THREE.Mesh[] = [];
      d.add(mesh(rb(0.2, 0.07, 0.2, 0.032, 5), m.porcelain), mesh(new THREE.SphereGeometry(0.03, 24, 18), m.bead, 0, -0.012, 0.09));
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const a = mesh(rb(0.2, 0.018, 0.024, 0.008), m.ink, x * 0.12, 0.01, z * 0.12); a.rotation.y = (-x * z * PI) / 4; d.add(a);
        d.add(mesh(new THREE.TorusGeometry(0.085, 0.0075, 12, 48).rotateX(PI / 2), m.lacquer, x * 0.19, 0.03, z * 0.19));
        const r = mesh(rb(0.15, 0.004, 0.016, 0.002, 1), m.graphite, x * 0.19, 0.036, z * 0.19); rot.push(r); d.add(r);
      }
      const load = new THREE.Group(); load.add(mesh(rb(0.17, 0.14, 0.17, 0.014), m.crate, 0, -0.2, 0), mesh(rb(0.173, 0.022, 0.173, 0.004), m.primary, 0, -0.2, 0));
      for (const x of [-0.06, 0.06]) load.add(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.12, 6), m.steel, x, -0.08, 0, false));
      d.add(load); prop.add(d);
      prop.userData = { d, rot };
    },
    work({ t, u, prop, face, cheer }) {
      const D = prop.userData as { d: THREE.Group; rot: THREE.Mesh[] }, a = (u / LOOP) * PI * 2, at = (q: number) => v3(0.34 + sin(q) * 0.2, 1.98 + sin(q * 2) * 0.06, 0.12 + cos(q) * 0.14);
      const p = at(a), v = at(a + 0.05).sub(p);
      D.d.position.copy(p).add(v3(0, wave(t, 2.2) * 0.012, 0)); D.d.rotation.set(v.z * 7, sin(a) * 0.3 + cheer * PI * 2 * smooth(span(u, LIVE + 0.3, LIVE + 1.7)), -v.x * 7);
      D.rot.forEach((r, i) => { r.rotation.y = t * 47 * (i % 2 ? 1 : -1) + i; });
      Object.assign(face, { gx: clamp(p.x * 1.1), gy: 0.6, smile: 0.9, wide: 0.5, open: 0.18 + 0.12 * wave(t, 0.9) });
      return stand(t, 5.3, [{ p: v3(0.085, 0.935, 0.24), dir: v3(-0.2, 0.1, 1), up: v3(0.35, 1, 0), pole: v3(1, -0.7, -0.3) }, { p: v3(-0.1 , 0.935, 0.24), dir: v3(0.2, 0.1, 1), up: v3(-0.35, 1, 0), pole: v3(-1, -0.7, -0.3) }],
        { nod: -0.24, look: p.x * 0.55, twist: p.x * 0.12, tilt: -v.x * 1.5, lean: -0.02 });
    },
  },
  /* the veteran has found the bug */
  {
    name: "otto", at: [0.26, 0, 1.12, -0.42], end: [0.12, 0, 2.2, -0.1], jump: 0.05, arms: "left",
    build(m, prop, grip) {
      const lens = new THREE.Group();
      lens.add(mesh(new THREE.TorusGeometry(0.088, 0.0105, 18, 72), m.denim), mesh(new THREE.CylinderGeometry(0.083, 0.083, 0.006, 56).rotateX(PI / 2), m.glass, 0, 0, 0, false), mesh(new THREE.CylinderGeometry(0.0125, 0.0155, 0.17, 24), m.primary, 0, -0.183, 0), mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.03, 20), m.steel, 0, -0.105, 0));
      lens.position.set(0, -0.026, 0.235); lens.rotation.set(PI / 2, 0, 0); grip[1].add(lens);
      const table = mesh(new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.13, 0.015], [0.05, 0.045], [0.034, 0.09], [0.034, 0.42], [0.07, 0.47], [0.215, 0.485], [0.226, 0.5], [0.215, 0.516], [0, 0.518]].map(([x, y]) => new THREE.Vector2(x, y)), 72), m.porcelain, -0.1, 0, 0.4); prop.add(table);
      const bug = new THREE.Group(), shell = new THREE.SphereGeometry(0.042, 32, 20, 0, PI * 2, 0, PI / 2).scale(0.85, 0.85, 1.15), legs: THREE.Mesh[] = [];
      bug.add(mesh(shell, m.lacquer, 0, 0.014, 0), mesh(new THREE.SphereGeometry(0.02, 24, 16), m.ink, 0, 0.022, 0.05), mesh(rb(0.003, 0.05, 0.096, 0.001, 1), m.ink, 0, 0.028, 0, false));
      for (const x of [-1, 1]) { bug.add(mesh(new THREE.SphereGeometry(0.0065, 14, 10), glowing("#e4ee7a", 1.8), x * 0.0105, 0.03, 0.065, false)); for (let i = 0; i < 3; i++) { const l = mesh(new THREE.CapsuleGeometry(0.0034, 0.03, 4, 8), m.ink, x * 0.042, 0.012, -0.026 + i * 0.028); l.rotation.z = x * 1.1; legs.push(l); bug.add(l); } }
      prop.add(bug); prop.userData = { bug, legs };
    },
    work({ t, u, prop, face, cheer }) {
      const D = prop.userData as { bug: THREE.Group; legs: THREE.Mesh[] }, go = (u / LOOP) * PI * 8, a = go + 0.7 * sin(go * 1.0), hop = cheer;
      const at = (q: number) => v3(-0.1 + cos(q) * 0.115, 0.518, 0.4 + sin(q) * 0.105), p = at(a), n = at(a + 0.1).sub(p);
      D.bug.position.copy(p); D.bug.position.y += Math.abs(sin(t * 9)) * 0.05 * hop; D.bug.rotation.y = Math.atan2(n.x, n.z);
      D.legs.forEach((l, i) => { l.rotation.x = sin(t * 26 + i * 2.1) * 0.5; });
      Object.assign(face, { gx: clamp((p.x + 0.1) * 5, -0.7, 0.7), gy: -0.7, smile: 0.55, lids: 0.7, skew: -0.4 });
      const eye = p.clone().add(v3(0, 0.2, 0.0));
      return stand(t, 6.1, [{ p: v3(0.2, 0.86, -0.1), dir: v3(-0.8, -0.1, -0.5), up: v3(0.3, 0.2, -1), pole: v3(1, 0.1, -0.6) }, { p: eye.clone().add(v3(-0.13, 0.085, -0.2)), dir: v3(0.55, -0.3, 0.8), up: v3(-0.2, 1, 0.35), pole: v3(-1, -0.1, -0.5) }],
        { z: -0.05, pitch: 0.2, lean: 0.52, nod: 0.62, look: (p.x + 0.1) * 1.5 - 0.1, y: 0.725, feet: FEET(0.1, 0.05, -0.06), tilt: wave(t, 0.7) * 0.05 });
    },
  },
];

/* ------------------------------------------------------------- crowd -- */

type Person = { r: Role; c: Character; g: THREE.Group; prop: THREE.Group; grip: THREE.Group[]; i: number; turn: number };
export const K = 1.3;

export class Crowd {
  group = new THREE.Group();
  ready: Promise<void>;
  private people: Person[] = [];
  private steps = new THREE.Group();
  private confetti: THREE.InstancedMesh;
  private bits: { v: THREE.Vector3; s: number; w: THREE.Vector3 }[] = [];
  private asked = -1e3;

  constructor(private e: Engine) {
    const m = e.mats;
    this.group.scale.setScalar(K);
    /* two low steps, so the back row is seen */
    const stone = new THREE.MeshPhysicalMaterial({ color: "#a4c8ea", roughness: 0.55, roughnessMap: m.noise, bumpMap: m.noise, bumpScale: 0.12, clearcoat: 0.35, clearcoatRoughness: 0.4 });
    const disc = (rx: number, rz: number, h: number) => { const q = 0.028, pts = [new THREE.Vector2(0, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, h - q)]; for (let i = 1; i <= 8; i++) { const w = (i / 8) * PI / 2; pts.push(new THREE.Vector2(1 - (1 - cos(w)) * q, h - q + sin(w) * q)); } pts.push(new THREE.Vector2(0, h)); const g = new THREE.LatheGeometry(pts, 160); g.scale(rx, 1, rz); return mesh(g, stone); };
    const a = disc(0.52, 0.42, 0.24), b = disc(1.32, 0.52, 0.42);
    a.position.set(-1.42, 0, -0.52); b.position.set(0.3, 0, -1.02);
    this.steps.add(a, b); this.group.add(this.steps);

    const n = e.tier === "low" ? 60 : 110;
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.034, 0.05), new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), n);
    this.confetti.frustumCulled = false; this.confetti.castShadow = false;
    const col = new THREE.Color(), rnd = (i: number, k: number) => { const s = sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < n; i++) {
      const th = rnd(i, 1) * PI * 2, sp = 0.5 + rnd(i, 2) * 1.5;
      this.bits.push({ v: v3(cos(th) * sp * 1.15, 3.1 + rnd(i, 3) * 2.2, sin(th) * sp * 0.8), s: rnd(i, 4), w: v3(rnd(i, 5) * 9 + 3, rnd(i, 6) * 9, rnd(i, 7) * 9 - 4) });
      this.confetti.setColorAt(i, col.set(["#b9c255", "#5798d7", "#f4f9fd", "#dfe4a6"][i % 4]));
    }
    this.group.add(this.confetti);

    this.ready = loadCrowd().then((d) => {
      ROLES.forEach((r, i) => {
        const c = new Character(d, look(r.name), m), g = new THREE.Group(), prop = new THREE.Group();
        /* grips: z along the fingers, y out of the back of the hand */
        const grip = ["L", "R"].map((s) => {
          const h = new THREE.Group(), f = c.joint["hand" + s].clone().sub(c.joint["farm" + s]).normalize(), sg = s === "L" ? 1 : -1, up = v3(-f.y * sg, Math.abs(f.x), 0);
          h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(f), up, f)); c.bone["hand" + s].add(h); return h;
        });
        r.build(m, prop, grip);
        /* hand-held things and fine detail skip the mirror pass */
        [prop, ...grip].forEach((q) => q.traverse((o) => { const b = (o as THREE.Mesh).geometry; if (!b) return; b.computeBoundingSphere(); if (b.boundingSphere!.radius < 0.12) { o.layers.set(1); o.castShadow = b.boundingSphere!.radius > 0.05; } }));
        g.add(c.group, prop);
        this.group.add(g);
        this.people.push({ r, c, g, prop, grip, i, turn: 0 });
      });
    });
  }

  /* a click or tap on the page sets them off early */
  celebrate(time: number) { if (time - this.asked > 3) this.asked = time; }

  /* `gather` 0: the working group; 1: around the crate, just celebrating */
  pose(time: number, px: number, py: number, gather = 0) {
    const u = time % LOOP, end = gather > 0.5;
    this.steps.visible = !end;
    const asked = time - this.asked, since = asked < 3.2 ? asked : end ? (time % 5.5) - 0.3 : u - LIVE;
    for (const P of this.people) {
      const { r, c, g, prop, i } = P, lag = ((i * 5) % 8) * 0.07;
      const cheer = hold(since - lag, 0, 0.32, 2.5, 3.1) * 1, [x, y, z, yaw] = end ? r.end : r.at;
      g.position.set(x, y, z); g.rotation.y = yaw; prop.visible = !end;
      P.grip.forEach((h) => { h.visible = !end; });
      const [sw, sh] = c.look.scale ?? [1, 1], sx = sw * sh, face: Face = {};
      const work = end ? this.idle(time, i, face) : r.work({ t: time + i * 0.37, u, cheer, k: 0, c, prop, grip: P.grip, face });
      /* station space to the person's own proportions */
      if (!end) work.hands.forEach((h) => { h.p = v3(h.p.x / sx, h.p.y / sh, h.p.z / sx); });
      const pose = cheer > 0.001 ? lerpPose(work, this.cheer(time, since - lag, r, i, work), cheer) : work;
      /* everyone keeps half an eye on the pointer */
      const see = 0.12 * (1 - cheer);
      pose.look = (pose.look ?? 0) + (px * 0.9 - yaw) * see; pose.nod = (pose.nod ?? 0) + py * see;
      c.apply(pose);
      const f = (a = 0, b = 0) => lerp(a, b, cheer);
      c.mouth(f(face.open, 0.85 + 0.15 * wave(time, 9, i)), f(face.wide ?? 0.35, 0.9), f(face.smile ?? 0.8, 1), f(face.skew, 0));
      c.blink(time + i * 1.31, f(face.gx, px * 0.4), f(face.gy, 0.15), f(face.lids ?? 0.9, 0.8));
    }
    /* confetti from the ring, or from behind the crate */
    const s = since - 0.05, on = s > 0 && s < 3.6;
    this.confetti.visible = on;
    if (on) {
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), o = end ? v3(0, 0.9, -0.4) : v3(0.85, 0.95, 0.4);
      this.bits.forEach((b, i) => {
        const q = Math.max(0, s - b.s * 0.16), drag = (1 - Math.exp(-q * 1.7)) / 1.7;
        const p = v3(o.x + b.v.x * drag * 1.8 + sin(q * 3 + i) * 0.05, o.y + b.v.y * drag - 0.62 * q * q * 0.62, o.z + b.v.z * drag * 1.8);
        const sc = p.y < 0.01 ? 0.0001 : smooth(span(q, 0, 0.1)) * (1 - smooth(span(s, 3.0, 3.6)));
        this.confetti.setMatrixAt(i, M.compose(p, Q.setFromEuler(E.set(b.w.x * q, b.w.y * q, b.w.z * q)), v3(sc, sc, sc)));
      });
      this.confetti.instanceMatrix.needsUpdate = true;
    }
  }

  private idle(t: number, i: number, face: Face): Pose {
    /* claps between cheers */
    const c = 0.055 + 0.075 * Math.abs(sin(t * 6.5 + i * 0.9));
    Object.assign(face, { smile: 1, wide: 0.7, open: 0.35 + 0.2 * wave(t, 5, i) });
    return stand(t, i * 1.3, [{ p: v3(c, 1.06, 0.27), dir: v3(-0.25, 0.75, 0.5), up: v3(1, 0, 0.1), pole: v3(1, -0.7, -0.3) }, { p: v3(-c, 1.05, 0.27), dir: v3(0.25, 0.75, 0.5), up: v3(-1, 0, 0.1), pole: v3(-1, -0.7, -0.3) }], { nod: -0.04, look: wave(t, 0.7, i) * 0.2 });
  }

  private cheer(t: number, s: number, r: Role, i: number, w: Pose): Pose {
    const seated = r.name === "kai" && w.y < 0.6, beat = s * (2.6 + (i % 3) * 0.12) * PI + i, hop = seated ? 0 : Math.max(0, sin(beat)) * r.jump, squash = seated ? 0 : Math.max(0, -sin(beat)) * 0.045;
    const sway = sin(t * 5.2 + i), up = (sg: number, on: boolean): Hand => on
      ? { p: v3(sg * (0.27 + 0.05 * sway * sg), (seated ? 1.3 : 1.545) + hop + 0.02 * sin(t * 9 + i), 0.1), dir: v3(sg * (0.12 + sway * 0.12), 1, 0.05), up: v3(0, 0, -1), pole: v3(sg, -0.15, -0.25) }
      : { p: v3(sg * 0.2, 1.0 + hop, 0.25), dir: v3(-sg * 0.5, 0.5, 0.7), up: v3(sg * 0.3, -0.2, 0.5), pole: v3(sg, -0.6, -0.4) };
    const feet = seated ? w.feet : FEET(0.115).map((f) => ({ ...f, p: f.p.clone().setY(f.p.y + hop * 0.94), pitch: hop * 2.6 }));
    return { x: 0, y: seated ? w.y : 0.742 + hop - squash, z: seated ? w.z : 0, yaw: 0, pitch: 0, lean: -0.05, nod: -0.16, look: sway * 0.08, tilt: sway * 0.07, roll: sway * 0.03, twist: sway * 0.06, feet, hands: [up(1, r.arms !== "right"), up(-1, r.arms !== "left")] };
  }
}
