import * as THREE from "three";
import type { Engine, Frame, Shot, Show } from "../engine";
import { LAYER_H, createLayers, createRocks } from "../models";
import { PROC } from "../scripts";
import { clamp, land, lerp, outCubic, smooth, span, swap } from "../timeline";
import { Finale } from "./finale";

/* Process: the finished product comes apart into a tower, and the page rides
   a lift up through it, one stage per floor, before it all slams shut. */
const BIG = 2.1, FLOOR = 6.2;

export class ProcessShow implements Show {
  private layers: THREE.Group[];
  private tower = new THREE.Group();
  private rails = new THREE.Group();
  private rings: THREE.Mesh[] = [];
  private rocks: THREE.Group;
  private end: Finale;
  private tone = new THREE.Color();

  constructor(private e: Engine) {
    const m = e.mats;
    this.layers = createLayers(m, e.logo);
    this.tower.add(...this.layers);
    const post = new THREE.CylinderGeometry(0.032, 0.032, 40, 20);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const p = new THREE.Mesh(post, m.steel);
      p.position.set(x * 2.75, 19, z * 2.75);
      p.castShadow = true;
      this.rails.add(p);
    }
    /* light rings race up the shaft */
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Shape(), hole = new THREE.Path(), sq = (q: THREE.Path, r: number, c: number) => { q.moveTo(-r + c, -r); q.lineTo(r - c, -r); q.quadraticCurveTo(r, -r, r, -r + c); q.lineTo(r, r - c); q.quadraticCurveTo(r, r, r - c, r); q.lineTo(-r + c, r); q.quadraticCurveTo(-r, r, -r, r - c); q.lineTo(-r, -r + c); q.quadraticCurveTo(-r, -r, -r + c, -r); };
      sq(s, 3.0, 1.1); sq(hole, 2.955, 1.07); s.holes.push(hole);
      const r = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 20 }).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.3, 0.75) }));
      this.rings.push(r);
      this.rails.add(r);
    }
    this.rocks = createRocks(e.tier === "low" ? 8 : 14);
    this.end = new Finale(e);
    e.add(this.tower, this.rails, this.rocks);
  }

  /* 0..4, dwelling on each floor */
  private storey(t: number) {
    const f = (t - 1 - PROC.from) / PROC.span;
    if (f <= 0) return 0;
    const i = Math.min(4, Math.floor(f));
    return i >= 4 ? 4 : i + swap(span(f - i, 0.62, 1));
  }

  shot(f: Frame): Shot {
    const { t, tall, short } = f;
    if (t > 1.72) {
      const k = t - 2, a = Finale.shot(k, 0, f), q = smooth(span(t, 1.72, 1.98));
      const b = this.lift(f);
      return { ...a, world: Finale.flood(k, "denim"), y: lerp(b.y, a.y, q), dist: lerp(b.dist, a.dist, q), az: lerp(b.az, a.az, q), el: lerp(b.el, a.el, q), sx: lerp(b.sx, a.sx, q), sy: lerp(b.sy, a.sy, q), origin: [0, 0] };
    }
    void short; void tall;
    return this.lift(f);
  }

  private lift(f: Frame): Shot {
    const { t, tall, short } = f, open = smooth(span(t, 0.28, 0.98)), s = this.storey(t), shut = swap(span(t, 1.79, 1.9));
    const y = lerp(lerp(1.75, 1.5, open) + s * FLOOR * open, 1.6, shut);
    return {
      world: { a: "denim", b: "denim", k: 0 }, x: 0, z: 0, y,
      dist: lerp(lerp(13, 14, open), 13.5, shut) * lerp(1, 1.74, tall) * (1 + short * 0.16),
      /* the whole shaft turns as you climb */
      az: lerp(-26, -38, open) + s * 25, el: lerp(12, 24, open) - shut * 12,
      sx: 0.2 * (1 - tall), sy: lerp(-0.2, 0.2, open) * tall + short * (t < 0.6 ? -0.04 : 0.06), origin: [0, 0],
    };
  }

  pose(f: Frame, s: Shot) {
    const { t, time } = f, open = span(t, 0.25, 0.95), shut = span(t, 1.8, 1.89), pack = shut > 0 ? inQuad(shut) : 0;
    const gone = smooth(span(t, 1.9, 2.0));
    this.tower.visible = t < 2.02;
    this.tower.scale.setScalar(BIG);
    this.tower.position.y = -gone * 9;
    const here = this.storey(t);
    let y = 0.16;
    this.layers.forEach((L, i) => {
      /* top floor leaves first, and each one overshoots its stop */
      const go = land(span(open, (4 - i) * 0.09, (4 - i) * 0.09 + 0.62)) * (1 - pack);
      const rest = y, far = 0.35 + (i * FLOOR) / BIG;
      /* on a phone the copy sits below the current floor, so clear what is there */
      const below = f.tall * smooth(clamp(here - i)) * 4.4 * go;
      L.position.y = lerp(rest, far, go) - below + Math.sin(time * 0.9 + i * 1.4) * 0.02 * go;
      L.rotation.y = (go * (1 - go)) * 3 * (i % 2 ? -1 : 1) + Math.sin(time * 0.3 + i) * 0.03 * go;
      const hit = Math.sin(clamp(span(t, 1.87 + i * 0.004, 1.93)) * Math.PI) * 0.08;
      L.scale.set(1 + hit, 1 - hit * 2, 1 + hit);
      y += LAYER_H[i] - (i === 0 ? 0.03 : 0);
    });
    /* each floor does its own work as you arrive */
    const at = (i: number) => outCubic(span(t, 1 + PROC.from + PROC.span * (i - 0.3), 1 + PROC.from + PROC.span * (i + 0.42)));
    const arrive = (i: number) => lerp(1, at(i), smooth(span(t, 0.5, 0.9)));
    const [terrain, pegs, wire, board, growth] = this.layers;
    terrain.children[1].scale.y = lerp(0.08, 1, arrive(0));
    terrain.children[1].position.y = (1 - arrive(0)) * 0.12;
    terrain.children[2].position.y = 0.24 + (1 - at(0)) * 2.4 * smooth(span(t, 0.7, 0.95));
    pegs.children[1].scale.y = pegs.children[2].scale.y = 1 - 0.13 * at(1);
    pegs.children[3].position.y = 0.27 + at(1) * 0.2 * (1 - pack);
    pegs.children[4].scale.setScalar(1 + Math.sin(time * 2.2) * 0.06 * at(1));
    [1, 2, 3, 4].forEach((c, k) => { const q = land(span(arrive(2), k * 0.14, k * 0.14 + 0.55)); wire.children[c].scale.y = Math.max(0.02, q); if (c > 2) wire.children[c].position.y = (c === 3 ? 0.24 : 0.27) * lerp(0.72, 1, q); });
    board.children[4].scale.y = Math.max(0.05, land(arrive(3)));
    board.children[4].position.y = 0.35 * (1 - Math.max(0.05, arrive(3))) * 0.8;
    (growth.userData.bars as THREE.Group).children.forEach((c, i) => { c.scale.y = c.userData.h * clamp(arrive(4) * 1.7 - i * 0.13, 0.05, 1) * (1 + 0.5 * at(4) * (1 - pack)); });
    growth.getObjectByName("glass")!.visible = at(4) < 0.02 || pack > 0.5;

    const shaft = smooth(span(t, 0.35, 0.9)) * (1 - smooth(span(t, 1.78, 1.88)));
    this.rails.visible = shaft > 0.01;
    this.rails.children.forEach((c, i) => { if (i < 4) { c.scale.y = shaft; c.position.y = 19 * shaft + 0.02; } });
    this.rings.forEach((r, i) => { const h = ((time * 0.11 + i / 4 + this.storey(t) * 0.35) % 1) * 34; r.position.y = h; r.visible = h < 38 * shaft && (f.tall < 0.5 || h > here * FLOOR + 2.4); r.scale.setScalar(1); });

    this.rocks.visible = t < 2;
    (this.rocks.userData.mat as THREE.MeshStandardMaterial).color.copy(this.e.ground(this.tone, 0)).multiplyScalar(1.1);
    this.rocks.children.forEach((o, i) => {
      const a = i * 2.4, r = 9 + ((i * 3.1) % 9);
      o.position.set(Math.sin(a) * r, 0.6 + ((i * 5.3) % 30) + Math.sin(time * 0.35 + i) * 0.4, Math.cos(a) * r - 2);
      o.scale.setScalar(0.5 + ((i * 0.37) % 1) * 1.3);
      o.rotation.set(time * 0.06 + i, time * 0.09 + i * 2, i);
    });
    this.end.pose(t - 2, 0, f);
    void s;
  }
}
const inQuad = (k: number) => k * k;
