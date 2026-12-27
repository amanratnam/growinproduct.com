import * as THREE from "three";
import type { Engine, Frame, Shot, Show } from "../engine";
import { Fuzzy } from "../fur";
import { CRATE, createBalloon, createCrate } from "../models";
import { clamp, inCubic, land, lerp, smooth, span } from "../timeline";

/* Contact: a wave swells across the horizon behind the form, carrying the
   vocabulary of the job with it. It surges whenever a different service is
   picked. The fuzzy problem sits on the corner of the card, watching you
   type; when you send, it hops down into a crate and is flown away. */
const D = 16, EYE = 4.4, COLS = 200, ROWS = 12, SPAN = 44;
const WORDS = ["ROADMAP", "NORTH STAR", "RETENTION", "PRD", "DISCOVERY", "TRADE-OFFS", "ACTIVATION", "BACKLOG", "HANDOFFS", "EVALS", "TIME TO VALUE", "SCOPE"];
const TINTS = ["#5798D7", "#A9B24A", "#5798D7", "#7DB2E4", "#A9B24A", "#4487C8"];

export class ContactShow implements Show {
  private fuzzy: Fuzzy;
  private crate: THREE.Group;
  private balloon: THREE.Group;
  private bands: { mesh: THREE.Mesh; phase: number; z: number; wide: number }[] = [];
  private words: { mesh: THREE.Mesh; u: number; w: number }[] = [];
  private gaze = { x: 0, y: 0, on: 0 };
  private hop = 0;
  private sent = -1;
  private born = -1;
  private surge = 0;
  private drift = 0;
  private tint = new THREE.Color(TINTS[0]);
  private aim = new THREE.Color(TINTS[0]);
  private perch: HTMLElement | null;
  private card: HTMLElement | null;
  private from = new THREE.Vector3();
  private u = 0.01;

  constructor(private e: Engine) {
    const m = e.mats;
    this.fuzzy = new Fuzzy(e.cfg.shells, e.cfg.seg, m.bead);
    e.fuzzies.push(this.fuzzy);
    this.crate = createCrate(m, e.logo);
    this.balloon = createBalloon(m);
    /* a broad band of water and a thin line of the same swell behind it */
    for (const [phase, z, wide, o] of [[0, -5, 1, 0.82], [1.9, -7, 0.1, 0.9]]) {
      const g = new THREE.PlaneGeometry(SPAN, 1, COLS, ROWS);
      const mat = new THREE.MeshPhysicalMaterial({ color: "#5798d7", roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, opacity: o, side: THREE.DoubleSide, envMapIntensity: 1.2 });
      const b = new THREE.Mesh(g, mat);
      b.frustumCulled = false; b.castShadow = wide === 1;
      this.bands.push({ mesh: b, phase, z, wide });
      e.add(b);
    }
    WORDS.forEach((t, i) => {
      const c = document.createElement("canvas"), x = c.getContext("2d")!, font = getComputedStyle(document.body).getPropertyValue("--font-anton") || getComputedStyle(document.documentElement).getPropertyValue("--font-anton");
      x.font = `96px ${font || "Impact"}, Impact`;
      const w = Math.ceil(x.measureText(t).width) + 16;
      c.width = w; c.height = 128;
      x.font = `96px ${font || "Impact"}, Impact`; x.fillStyle = "#ffffff"; x.textBaseline = "middle"; x.fillText(t, 8, 68);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w / 128, 1, 14, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
      mesh.frustumCulled = false; mesh.renderOrder = 3;
      mesh.userData.rest = Float32Array.from(mesh.geometry.attributes.position.array);
      this.words.push({ mesh, u: i / WORDS.length, w: w / 128 });
      e.add(mesh);
    });
    e.add(this.fuzzy.group, this.crate, this.balloon);
    this.perch = document.querySelector("[data-perch]");
    this.card = document.querySelector("[data-card]");
  }

  signal(name: string, v = 0) {
    if (name === "look-x") { this.gaze.x = v; this.gaze.on = 1; }
    if (name === "look-y") this.gaze.y = v;
    if (name === "away") this.gaze.on = 0;
    if (name === "type") this.hop = Math.min(1, this.hop + 0.4);
    if (name === "service") { this.surge = 1; this.aim.set(TINTS[v] ?? TINTS[0]); this.hop = 1; }
    if (name === "sent") { this.sent = 0; this.surge = 1; this.from.copy(this.fuzzy.group.position); }
    if (name === "again") this.sent = -1;
  }

  /* Looking dead level, so a point on the page and a point in the scene are
     the same point: everything lines up with the card to the pixel. */
  shot(f: Frame): Shot {
    this.u = (2 * Math.tan(THREE.MathUtils.degToRad(15)) * D) / f.h;
    return { world: { a: "dawn", b: "dawn", k: 0 }, x: 0, y: EYE, z: 0, dist: D, az: 0, el: 0, sx: 0, sy: 0, sway: 0, origin: [0, 0] };
  }
  private at(px: number, py: number, f: Frame, z = 0) {
    const k = (D - z) / D;
    return new THREE.Vector3((px - f.w / 2) * this.u * k, EYE + (f.h / 2 - py) * this.u * k, z);
  }

  private swell(x: number, t: number, phase: number) {
    return Math.sin(x * 0.42 + t * 0.55 + phase) * 1.15 + Math.sin(x * 0.19 - t * 0.31 + phase * 2) * 1.25 + Math.sin(x * 0.93 + t * 0.9 + phase) * 0.24;
  }

  pose(f: Frame) {
    const { time, dt } = f, step = Math.min(dt, 0.05), F = this.fuzzy, C = this.crate, B = this.balloon;
    if (this.born < 0) this.born = time;
    if (this.sent >= 0) this.sent += step;
    this.hop *= Math.exp(-dt * 5);
    this.surge *= Math.exp(-dt * 1.1);
    this.drift += step * (1 + this.surge * 5.5);
    this.tint.lerp(this.aim, 1 - Math.exp(-dt * 3));

    /* ---- the wave: a hairline first, then it swells ---- */
    const age = time - this.born, line = smooth(clamp(age / 0.7)), grow = land(clamp((age - 0.45) / 1.6)), T = this.sent;
    const r = this.card?.getBoundingClientRect(), mid = r ? this.at(0, Math.min(f.h * 0.72, r.top + Math.min(r.height, f.h) * 0.52), f, -5).y : EYE;
    const amp = lerp(0.02, f.tall > 0.5 ? 0.8 : 1, grow) * (1 + this.surge * 0.45);
    for (const b of this.bands) {
      const p = b.mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i <= COLS; i++) {
        const u = i / COLS, x = (u - 0.5) * SPAN, y0 = mid + this.swell(x, this.drift, b.phase) * amp, shown = clamp((line * 1.15 - Math.abs(u - 0.5) * 2) / 0.15);
        const th = lerp(0.03, (1.35 + Math.sin(x * 0.31 - this.drift * 0.4 + b.phase) * 0.75) * b.wide, grow) * shown;
        for (let j = 0; j <= ROWS; j++) {
          const v = j / ROWS - 0.5;
          /* rounded in section, with chop on the surface */
          p.setXYZ(j * (COLS + 1) + i, x, y0 - v * 2 * th, b.z + Math.cos(v * Math.PI) * th * 0.7 + Math.sin(x * 2.1 + v * 6 + this.drift * 2) * 0.05 * b.wide * grow);
        }
      }
      p.needsUpdate = true;
      b.mesh.geometry.computeVertexNormals();
      (b.mesh.material as THREE.MeshPhysicalMaterial).color.copy(this.tint);
    }
    for (const w of this.words) {
      const u = (w.u + this.drift * 0.012) % 1, x0 = (u - 0.5) * SPAN * 0.9, h = 0.62, p = w.mesh.geometry.attributes.position as THREE.BufferAttribute, rest = w.mesh.userData.rest as Float32Array;
      for (let i = 0; i < p.count; i++) { const x = x0 + rest[i * 3] * h; p.setXYZ(i, x, mid + this.swell(x, this.drift, 0) * amp + rest[i * 3 + 1] * h, -3.9); }
      p.needsUpdate = true;
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * smooth(clamp((age - 1.6) / 1)) * clamp((0.5 - Math.abs(u - 0.5)) * 12);
      w.mesh.visible = age > 1.5;
    }

    /* ---- the fuzzy problem, on its corner ---- */
    const g = this.gaze, small = f.w < 1024, q = this.perch?.getBoundingClientRect();
    F.update(time, lerp(f.px, g.x, g.on), lerp(f.py, g.y, g.on), dt);
    const size = ((small ? 104 : 158) * this.u) / 2.9, bounce = Math.abs(Math.sin(time * 9)) * this.hop * 0.22;
    const pop = land(clamp((age - 1.9) / 0.7));
    F.group.visible = pop > 0 && T < 1.5;
    if (T < 0 && q) {
      const p = this.at(q.left + q.width / 2, q.bottom, f);
      F.group.position.copy(p).add(new THREE.Vector3(0, size * (lerp(-0.6, 1.02, pop) + Math.sin(time * 0.9) * 0.03 + bounce), -0.6));
      F.group.scale.set(size * (1 - bounce * 0.25), size * (1 + bounce * 0.4), size * (1 - bounce * 0.25));
      F.group.rotation.set(0, 0.05, Math.sin(time * 0.6) * 0.05);
    }

    /* ---- sent: down into the crate, lid, balloon, gone ---- */
    const hole = this.e.floor.uniforms.uHole.value as THREE.Vector4, K = f.tall > 0.5 ? 0.5 : 0.72;
    C.visible = T >= 0.1; B.visible = T > 1.3 && T < 13;
    hole.set(0, 0, 0, 0);
    if (T < 0) return;
    const X = f.tall > 0.5 ? 0 : 2.6, Z = -1.5, rise = land(span(T, 0.15, 1.0)), y = lerp(-3.4 * K, 0, rise), under = y < -0.02 && y > -CRATE.h * K ? 1 : 0;
    hole.set(X, Z, (CRATE.w / 2 - 0.05) * K * under, (CRATE.d / 2 - 0.05) * K * under);
    const jump = span(T, 0.25, 1.4), end = new THREE.Vector3(X, 0.8 * K, Z);
    F.group.position.lerpVectors(this.from, end, smooth(jump));
    F.group.position.y += Math.sin(Math.pow(jump, 0.75) * Math.PI) * 1.5;
    F.group.rotation.set(jump * Math.PI * 2, 0, 0);
    F.group.scale.setScalar(lerp(size, 0.75 * K, jump));
    const go = span(T, 2.5, 13), fly = go * go * (3 - 2 * go);
    C.position.set(X + fly * 9 + Math.sin(T * 0.6) * fly * 1.2, y + fly * 13 + Math.sin(T * 1.1) * 0.12 * Math.min(1, fly * 20), Z - fly * 70);
    C.rotation.set(0, -0.25, Math.sin(T * 1.7) * 0.05 * Math.min(1, fly * 20));
    (C.userData.lid as THREE.Group).rotation.x = -1.95 * smooth(span(T, 0.35, 0.9)) * (1 - inCubic(span(T, 1.4, 1.75)));
    const thud = Math.sin(span(T, 1.7, 1.95) * Math.PI) * 0.05;
    C.scale.set(K * (1 + thud * 0.5), K * (1 - thud), K * (1 + thud * 0.5));
    B.position.copy(C.position).add(new THREE.Vector3(0, CRATE.h * K + lerp(12, 0, smooth(span(T, 1.3, 2.3))), 0));
    B.rotation.copy(C.rotation); B.scale.setScalar(K);
    if (T > 13) C.visible = false;
  }
}
