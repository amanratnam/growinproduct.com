import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Engine, Frame, Shot, Show } from "../engine";
import { Character, look, loadCharacter, walkPose } from "../character";
import { createCrate, createTools } from "../models";
import type { WorldName } from "../palettes";
import { WORK } from "../scripts";
import { clamp, land, lerp, outCubic, smooth, span, swap } from "../timeline";
import { Finale } from "./finale";

/* Work: four islands, four skies. Each shows the mess as it was found, and
   scrolling through the middle of the case turns it into what shipped. */
const GAP = 30, at = (c: number) => c * GAP;
const SKY: WorldName[] = ["dusk", "pistachio", "night", "denim", "meadow"];
const rnd = (i: number, k = 1) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();

export class WorkShow implements Show {
  ready: Promise<unknown>;
  private sets: THREE.Group[] = [];
  private crate: THREE.Group;
  private end: Finale;
  private who: Character | null = null;
  /* 1 · intake */
  private gates: THREE.Group[] = [];
  private patient: THREE.Mesh[] = [];
  /* 2 · ops */
  private posts!: THREE.InstancedMesh; private caps!: THREE.InstancedMesh;
  private pipe!: THREE.Mesh; private pipeA!: Float32Array; private pipeB!: Float32Array; private pipeK = -1;
  private knot!: THREE.CatmullRomCurve3; private clean!: THREE.CatmullRomCurve3;
  private parcels: THREE.Mesh[] = [];
  /* 3 · roadmap */
  private blocks!: THREE.InstancedMesh; private climber!: THREE.Mesh;
  /* 4 · support */
  private notes!: THREE.InstancedMesh; private orb!: THREE.Group;

  constructor(private e: Engine) {
    const m = e.mats;
    for (let i = 0; i < 4; i++) { const g = new THREE.Group(); g.position.x = at(i); this.sets.push(g); }
    this.crate = createCrate(m, e.logo);
    this.crate.position.x = at(-1);
    this.end = new Finale(e);
    this.intake(); this.ops(); this.roadmap(); this.support();
    e.add(...this.sets, this.crate);
    this.ready = loadCharacter().then((d) => {
      this.who = new Character(d, look("lead"), m);
      this.who.group.scale.setScalar(1.75);
      this.sets[3].add(this.who.group);
    });
  }

  private mesh(g: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], to: THREE.Object3D, x = 0, y = 0, z = 0) {
    const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o;
  }

  /* fourteen screens in a line, and a patient trying to get through them */
  private intake() {
    const m = this.e.mats, g = this.sets[0];
    const r = (s: THREE.Path, w: number, h: number, c: number) => { const x = w / 2; s.moveTo(-x + c, 0); s.lineTo(x - c, 0); s.quadraticCurveTo(x, 0, x, c); s.lineTo(x, h - c); s.quadraticCurveTo(x, h, x - c, h); s.lineTo(-x + c, h); s.quadraticCurveTo(-x, h, -x, h - c); s.lineTo(-x, c); s.quadraticCurveTo(-x, 0, -x + c, 0); };
    const s = new THREE.Shape(), hole = new THREE.Path();
    r(s, 1.75, 2.7, 0.26);
    const inner = new THREE.Path(); r(inner, 1.28, 1.5, 0.2); hole.curves = inner.curves.map((c) => { const q = c.clone() as THREE.LineCurve & THREE.QuadraticBezierCurve; for (const k of ["v0", "v1", "v2"] as const) { const v = (q as unknown as Record<string, THREE.Vector2>)[k]; if (v) v.y += 0.18; } return q; });
    s.holes.push(hole);
    const frame = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 5, curveSegments: 14 });
    const bar = new RoundedBoxGeometry(1, 0.1, 0.05, 4, 0.024);
    for (let i = 0; i < 14; i++) {
      const o = new THREE.Group(), keep = i % 3 === 0;
      this.mesh(frame, keep ? m.lacquer : i % 2 ? m.porcelain : m.ink, o);
      const w = 0.45 + rnd(i) * 0.6;
      this.mesh(bar, keep || !(i % 2) ? m.porcelain : m.ink, o, -0.62 + w / 2, 2.36, 0.15).scale.x = w;
      this.mesh(bar, keep || !(i % 2) ? m.porcelain : m.ink, o, -0.62 + w * 0.32, 2.1, 0.15).scale.x = w * 0.64;
      o.userData.keep = keep;
      this.gates.push(o); g.add(o);
    }
    for (let i = 0; i < 5; i++) this.patient.push(this.mesh(new THREE.SphereGeometry(0.34, 48, 36), i ? m.denim : m.primary, g));
  }

  private gate(i: number, k: number, out: THREE.Vector3) {
    const before = i / 13, idx = [0, 3, 6, 9, 12].indexOf(i), after = idx < 0 ? before : idx / 4, u = lerp(before, after, k);
    return out.set(lerp(-4.6, 3.3, u), 0, lerp(-6.4, 1.7, u) + Math.sin(u * Math.PI * lerp(3, 1, k)) * lerp(1.5, 0.7, k));
  }

  /* seventeen handoffs, then one route */
  private ops() {
    const m = this.e.mats, g = this.sets[1], n = 17;
    this.posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.1, 1, 28).translate(0, 0.5, 0), m.steel, n);
    this.caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 36, 24), m.porcelain, n);
    for (const o of [this.posts, this.caps]) { o.castShadow = true; o.frustumCulled = false; g.add(o); }
    const order = Array.from({ length: n }, (_, i) => (i * 7) % n);
    const pt = order.map((i) => this.post(i));
    this.knot = new THREE.CatmullRomCurve3([new THREE.Vector3(-7, 1, 1), ...pt, new THREE.Vector3(7, 1, -1)], false, "catmullrom", 0.6);
    this.clean = new THREE.CatmullRomCurve3([[-7, 0.9, 1.2], [-3.4, 1.15, 0.8], [0, 1.9, 0], [3.4, 1.15, -0.8], [7, 0.9, -1.2]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const A = new THREE.TubeGeometry(this.knot, 520, 0.085, 14), B = new THREE.TubeGeometry(this.clean, 520, 0.13, 14);
    this.pipeA = Float32Array.from(A.attributes.position.array); this.pipeB = Float32Array.from(B.attributes.position.array);
    this.pipe = this.mesh(A, m.primary, g);
    this.pipe.frustumCulled = false;
    for (let i = 0; i < 6; i++) this.parcels.push(this.mesh(new RoundedBoxGeometry(0.46, 0.34, 0.4, 4, 0.04), m.crate, g));
  }
  private post(i: number) {
    const a = i * 2.39996, r = 0.8 + Math.sqrt(i / 17) * 3.4;
    return new THREE.Vector3(Math.cos(a) * r * 1.12, 0.8 + rnd(i, 3) * 2.2, Math.sin(a) * r * 0.86);
  }

  /* eighty items and no spine, then thirty-two with one */
  private roadmap() {
    const m = this.e.mats, g = this.sets[2], n = 80;
    this.blocks = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.09), new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2, bumpMap: m.noise, bumpScale: 0.04 }), n);
    this.blocks.castShadow = this.blocks.receiveShadow = true;
    this.blocks.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) this.blocks.setColorAt(i, c.set(i < 32 ? (i % 4 === 1 ? "#0f2135" : "#f1f7fc") : ["#f1f7fc", "#cfd78a", "#0f2135", "#a9cdef"][i % 4]));
    g.add(this.blocks);
    this.climber = this.mesh(new THREE.SphereGeometry(0.36, 48, 36), m.denim, g);
  }

  /* everything lands on one person, then most of it doesn't */
  private support() {
    const m = this.e.mats, g = this.sets[3], n = this.e.tier === "low" ? 40 : 64;
    const s = new THREE.PlaneGeometry(0.62, 0.42, 10, 6), p = s.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.31) * 5) * 0.03);
    s.computeVertexNormals();
    const c = document.createElement("canvas"); c.width = 256; c.height = 174;
    const x = c.getContext("2d")!; x.fillStyle = "#fbfdff"; x.fillRect(0, 0, 256, 174); x.strokeStyle = "#0d1b2b"; x.lineWidth = 5; x.strokeRect(6, 6, 244, 162); x.beginPath(); x.moveTo(8, 8); x.lineTo(128, 98); x.lineTo(248, 8); x.stroke(); x.fillStyle = "#b9c255"; x.beginPath(); x.arc(128, 96, 15, 0, 7); x.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    this.notes = new THREE.InstancedMesh(s, new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }), n);
    this.notes.castShadow = true; this.notes.frustumCulled = false;
    g.add(this.notes);
    this.orb = createTools(m)[4];
    this.orb.scale.setScalar(3);
    g.add(this.orb);
  }

  shot(f: Frame): Shot {
    const { t, tall, short } = f;
    const fit = lerp(1, 1.66, tall) * (1 + short * 0.16);
    if (t > 4.74) {
      const k = t - 5, a = Finale.shot(k, at(4), f), b = this.stop(f, 3), q = swap(span(t, 4.74, 5.0));
      return { ...a, world: Finale.flood(k, "meadow"), x: lerp(b.x, a.x, q), y: lerp(b.y, a.y, q), dist: lerp(b.dist, a.dist, q) + Math.sin(q * Math.PI) * 8, az: lerp(b.az, a.az, q), el: lerp(b.el, a.el, q), sx: lerp(b.sx, a.sx, q), sy: lerp(b.sy, a.sy, q), origin: [at(4), 0] };
    }
    const c = Math.max(0, Math.floor(t)), k = t - c;
    const leave = swap(span(k, c ? 0.74 : 0.42, c ? 1 : 0.98));
    const A: Shot = c === 0 ? { world: { a: "dusk", b: "dusk", k: 0 }, x: at(-1), y: 1.5, z: 0, dist: 14 * fit, az: -30, el: 6, sx: 0.2 * (1 - tall), sy: -0.29 * tall - short * 0.03 } : this.stop(f, c - 1);
    if (leave <= 0) return A;
    const B = this.stop({ ...f, t: c + 1 }, Math.min(3, c));
    const mixv = (p: number, q: number) => lerp(p, q, leave);
    return {
      world: { a: SKY[c], b: SKY[Math.min(4, c + 1)], k: span(k, c ? 0.7 : 0.4, 1) },
      x: mixv(A.x, B.x), y: mixv(A.y, B.y), z: 0, dist: mixv(A.dist, B.dist) + Math.sin(leave * Math.PI) * 6, az: mixv(A.az, B.az), el: mixv(A.el, B.el) - Math.sin(leave * Math.PI) * 4, sx: mixv(A.sx, B.sx), sy: mixv(A.sy, B.sy),
      origin: [B.x, 0],
    };
  }

  /* how each island is framed, turning slowly while you read */
  private stop(f: Frame, i: number): Shot {
    const { t, tall, short } = f, u = clamp(t - i - 1), fit = lerp(1, [1.8, 1.8, 1.8, 2.05][i], tall) * (1 + short * 0.14) * (1 + f.flat * 0.8);
    const [y, d, a0, a1, e0, e1] = [[1.25, 14.5, 34, 12, 11, 15], [1.35, 14.5, -28, -4, 22, 9], [1.7, 15.5, 30, -20, 26, 13], [1.75, 12.5, -20, 10, 7, 9]][i];
    return { world: { a: SKY[i + 1], b: SKY[i + 1], k: 0 }, x: at(i) + [0.7, 0, 0.3, 0][i], y, z: 0, dist: d * fit, az: lerp(a0, a1, smooth(clamp(u / 0.8))), el: lerp(e0, e1, smooth(clamp(u / 0.8))), sx: 0.2 * (1 - tall) * (1 - f.flat), sy: 0.29 * tall + short * 0.03 + 0.27 * f.flat };
  }

  pose(f: Frame, s: Shot) {
    const { t, time } = f, near = (i: number) => Math.abs(s.x - at(i)) < GAP * 0.95;
    const turned = (i: number) => span(t, i + 1 + WORK.turn - 0.14, i + 1 + WORK.turn + 0.06);
    this.sets.forEach((g, i) => { g.visible = near(i) && t < 5; });
    this.crate.visible = near(-1) && t < 1.02;
    this.crate.rotation.y = -0.12 + Math.sin(time * 0.3) * 0.03;
    this.crate.position.y = Math.sin(time * 0.7) * 0.03 - 0.05;
    this.e.accent.intensity = this.e.night * 26;
    this.e.accent.position.set(s.x, 2.4, -3.4);

    if (this.sets[0].visible) {
      const k = turned(0), kk = smooth(k), n = new THREE.Vector3();
      this.gates.forEach((o, i) => {
        this.gate(i, kk, P); const nx = this.gate(Math.min(13, i + 0.4), 1, n).sub(this.gate(Math.max(0, i - 0.4), 1, new THREE.Vector3()));
        const sink = o.userData.keep ? 0 : swap(span(k, (i % 5) * 0.06, 0.62 + (i % 5) * 0.06));
        o.position.set(P.x, -sink * 3.1 + 0.02, P.z);
        o.rotation.set(0, Math.atan2(nx.x, nx.z) + (o.userData.keep ? 0 : (rnd(i, 5) - 0.5) * 0.35), sink * (rnd(i, 9) - 0.5) * 0.5);
        o.visible = sink < 0.995;
        o.scale.setScalar(o.userData.keep ? lerp(1, 1.14, kk) : 1);
      });
      /* before, the queue shuffles and stalls; after, it flows */
      this.patient.forEach((o, i) => {
        const slow = (time * 0.028 + i * 0.19) % 1, stall = slow + Math.sin(slow * 13 * Math.PI * 2) * 0.012, fast = (time * 0.16 + i * 0.2) % 1, u = lerp(stall, fast, kk);
        this.gate(u * 13, 0, P); const before = P.clone(); const wide = lerp(-4.6, 3.3, u);
        const after = new THREE.Vector3(wide, 0, lerp(-6.4, 1.7, u) + Math.sin(u * Math.PI) * 0.7);
        const hop = Math.abs(Math.sin(u * Math.PI * lerp(13, 5, kk))) * lerp(0.16, 0.6, kk);
        o.position.copy(before.lerp(after, kk)); o.position.y = 0.36 + hop;
        o.scale.setScalar(Math.min(1, Math.sin(clamp(u) * Math.PI) * 6));
      });
    }

    if (this.sets[1].visible) {
      const k = turned(1), kk = swap(k);
      for (let i = 0; i < 17; i++) {
        const p = this.post(i), sink = smooth(span(k, (i % 6) * 0.05, 0.55 + (i % 6) * 0.05)), h = Math.max(0.01, p.y * (1 - sink));
        this.posts.setMatrixAt(i, M.compose(P.set(p.x, 0, p.z), Q.identity(), SC.set(1, h, 1)));
        const wob = Math.sin(time * 1.4 + i) * 0.03 * (1 - sink);
        this.caps.setMatrixAt(i, M.compose(P.set(p.x + wob, h - sink * 0.4, p.z), Q.identity(), SC.setScalar(1 - sink * 0.98)));
      }
      this.posts.instanceMatrix.needsUpdate = this.caps.instanceMatrix.needsUpdate = true;
      if (Math.abs(kk - this.pipeK) > 1e-4) {
        this.pipeK = kk;
        const a = this.pipe.geometry.attributes.position as THREE.BufferAttribute, o = a.array as Float32Array, A = this.pipeA, B = this.pipeB, row = 15;
        /* the slack comes out from both ends towards the middle */
        for (let i = 0; i < a.count; i++) { const u = Math.floor(i / row) / 520, q = smooth(clamp(kk * 1.7 - (1 - Math.abs(u - 0.5) * 2) * 0.7)); for (let c = 0; c < 3; c++) o[i * 3 + c] = A[i * 3 + c] + (B[i * 3 + c] - A[i * 3 + c]) * q; }
        a.needsUpdate = true;
        this.pipe.geometry.computeVertexNormals();
      }
      this.parcels.forEach((o, i) => {
        const u0 = (time * 0.012 + i / 6) % 1, u1 = (time * 0.09 + i / 6) % 1;
        const a = this.knot.getPoint(u0), b = this.clean.getPoint(u1), d = this.clean.getTangent(u1);
        o.position.copy(a.lerp(b, kk)); o.position.y += 0.26;
        o.rotation.set(Math.sin(time + i) * 0.3 * (1 - kk), lerp(time * 0.5 + i, Math.atan2(-d.z, d.x), kk), Math.sin(time * 1.3 + i) * 0.3 * (1 - kk));
        const edge = lerp(u0, u1, kk); o.scale.setScalar(Math.min(1, Math.sin(clamp(edge) * Math.PI) * 9));
      });
    }

    if (this.sets[2].visible) {
      const k = turned(2);
      for (let i = 0; i < 80; i++) {
        const gx = (i * 37) % 80, col = gx % 10, row = Math.floor(gx / 10), s = 0.42 + rnd(i, 2) * 0.34;
        const p0 = new THREE.Vector3((col - 4.5) * 0.98 + (rnd(i, 4) - 0.5) * 0.4, s / 2 + (i % 7 === 0 ? 0.62 : 0), (row - 3.5) * 0.98 + (rnd(i, 6) - 0.5) * 0.4);
        if (i < 32) {
          const step = Math.floor(i / 4), w = i % 4, a = step * 0.2 - 0.7, r = 4.2, q = swap(span(k, step * 0.045, 0.55 + step * 0.06));
          const p1 = new THREE.Vector3(Math.sin(a) * r * 1.35 - 0.4 + (w - 1.5) * 0.74 * Math.cos(a), 0.3 + step * 0.42, -Math.cos(a) * r + 3 + (w - 1.5) * 0.74 * Math.sin(a));
          p0.lerp(p1, q); p0.y += Math.sin(q * Math.PI) * 2.6;
          E.set(q < 1 ? q * Math.PI * 2 : 0, lerp(rnd(i, 7) * 6, -a, q), 0);
          this.blocks.setMatrixAt(i, M.compose(p0, Q.setFromEuler(E), SC.set(lerp(s, 0.7, q), lerp(s, 0.5, q), lerp(s, 0.7, q))));
        } else {
          const q = smooth(span(k, rnd(i, 8) * 0.3, 0.4 + rnd(i, 8) * 0.3));
          p0.y -= q * 1.7; E.set(q * (rnd(i, 1) - 0.5) * 2, rnd(i, 7) * 6, q * (rnd(i, 3) - 0.5) * 2);
          this.blocks.setMatrixAt(i, M.compose(p0, Q.setFromEuler(E), SC.setScalar(s)));
        }
      }
      this.blocks.instanceMatrix.needsUpdate = true;
      const go = span(t, 3 + WORK.turn + 0.05, 3 + WORK.turn + 0.3) * 7.001, st = Math.min(7, Math.floor(go)), h = go - st;
      const pos = (n: number) => { const a = n * 0.2 - 0.7; return new THREE.Vector3(Math.sin(a) * 5.67 - 0.4, 0.3 + n * 0.42 + 0.61, -Math.cos(a) * 4.2 + 3); };
      this.climber.position.copy(pos(st)).lerp(pos(Math.min(7, st + 1)), st >= 7 ? 0 : smooth(h));
      this.climber.position.y += Math.sin((st >= 7 ? 0 : h) * Math.PI) * 0.5 + (st >= 7 ? Math.abs(Math.sin(time * 2.4)) * 0.22 : 0);
      this.climber.scale.setScalar(land(span(k, 0.75, 1)));
    }

    if (this.sets[3].visible) {
      const k = smooth(turned(3)), n = this.notes.count, ox = lerp(-9, -2.1, land(k)), hub = new THREE.Vector3(ox, 2.35 + Math.sin(time * 0.8) * 0.08, 0.2);
      this.orb.position.copy(hub);
      (this.orb.userData.tick as (n: number) => void)(time);
      const man = new THREE.Vector3(2.0, 0, 0.3);
      for (let i = 0; i < n; i++) {
        const sp = 0.05 + rnd(i, 2) * 0.03, u = (time * lerp(sp, sp * 2, k) + rnd(i, 1)) % 1;
        /* swarm: everything circles the one person */
        const a = i * 2.4 + time * (0.35 + rnd(i, 5) * 0.4), r = 1.35 + rnd(i, 6) * 1.6, sw = P.set(man.x + Math.cos(a) * r, 0.5 + rnd(i, 7) * 3.3 + Math.sin(time * 1.3 + i) * 0.14, man.z + Math.sin(a) * r);
        /* triage: into the orb, and 22 in 100 go on to a person */
        const person = i % 9 < 2, from = new THREE.Vector3(-9.5, 1.2 + rnd(i, 3) * 3.6, -4 + rnd(i, 4) * 7), to = person ? new THREE.Vector3(man.x - 0.55, 1.75, man.z + 0.6) : new THREE.Vector3(2 + rnd(i, 8) * 7, 5.4 + rnd(i, 9) * 2, -7 - rnd(i, 3) * 4);
        const v = u < 0.5 ? from.lerp(hub, smooth(u * 2)) : hub.clone().lerp(to, smooth((u - 0.5) * 2));
        const p = sw.clone().lerp(v, smooth(clamp(k * 1.6 - rnd(i, 1) * 0.6)));
        const sc = lerp(1, Math.min(1, Math.sin(clamp(u) * Math.PI) * 5) * (1 - 0.75 * Math.exp(-Math.pow((u - 0.5) / 0.05, 2))), k);
        E.set(Math.sin(time + i) * 0.5, lerp(-a, 0.4, k) + Math.sin(time * 0.7 + i) * 0.3, Math.sin(time * 0.9 + i * 2) * 0.35);
        this.notes.setMatrixAt(i, M.compose(p, Q.setFromEuler(E), SC.setScalar(Math.max(0.001, sc))));
      }
      this.notes.instanceMatrix.needsUpdate = true;
      if (this.who) {
        const yaw = lerp(-0.35, -0.55, k), p = walkPose(new THREE.Vector3(man.x / 1.75, 0, man.z / 1.75), yaw, 0, 0), sg = Math.sin(time * 5);
        const w = this.who, o = new THREE.Vector3(man.x / 1.75, 0, man.z / 1.75);
        const rel = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(o);
        /* flapping at the swarm, then one hand up to take the few that matter */
        const L0 = rel(0.3 + sg * 0.05, 1.22 + sg * 0.12, 0.2), R0 = rel(-0.3, 1.2 - sg * 0.13, 0.22), L1 = rel(0.17, 0.72, 0.13), R1 = rel(-0.2, 1.02 + Math.sin(time * 1.6) * 0.03, 0.34);
        w.apply({ ...p, lean: lerp(-0.08 + sg * 0.03, 0.03, k), twist: lerp(sg * 0.1, -0.05, k), look: lerp(Math.sin(time * 2.1) * 0.7, -0.45, k), nod: lerp(-0.15 + Math.sin(time * 3) * 0.1, -0.06, k), tilt: lerp(0, 0.06, k),
          hands: [{ p: L0.lerp(L1, k), pole: rel(1, -0.6, -0.6).sub(o) }, { p: R0.lerp(R1, k), pole: rel(-1, -0.8, -0.3).sub(o), dir: k > 0.5 ? rel(-0.2, 0.3, 1).sub(o) : undefined, up: rel(-0.4, 1, 0).sub(o) }] });
        w.blink(time);
      }
    }
    this.end.pose(t - 5, at(4), f);
    void outCubic;
  }
}
