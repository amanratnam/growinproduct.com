import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Engine, Frame, Shot, Show } from "../engine";
import { Character, clayLook, loadCharacter, walkPose, type Pose } from "../character";
import { DeskIntro, OX, S, wood } from "../intro";
import { createCrate, createLayers, createTools } from "../models";
import { WALK } from "../scripts";
import { clamp, land, lerp, smooth, span, swap } from "../timeline";
import { Finale } from "./finale";

/* About: one person, followed. At the desk, past the agency bench, then
   through a career on foot. Scroll is what makes them walk. */
const BENCH = 12, START = 21, LEG = 5.04, LAST = START + LEG * 3, CRATE_AT = LAST + 7.6;
const wx = (l: number) => OX + l * S;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class AboutShow implements Show {
  ready: Promise<unknown>;
  private desk: DeskIntro;
  private bench = new THREE.Group();
  private props: THREE.Object3D[] = [];
  private orb!: THREE.Group;
  private end: Finale;

  constructor(private e: Engine) {
    const m = e.mats;
    this.desk = new DeskIntro(e);
    this.end = new Finale(e);
    const L = createLayers(m, e.logo), stand = (o: THREE.Object3D, k: number, i: number, y: number, tilt = 0) => {
      const g = new THREE.Group(), h = new THREE.Group();
      o.scale.setScalar(k); h.rotation.x = tilt; h.add(o); h.position.y = y; g.add(h);
      g.position.set(wx(START + LEG * i) + 0.9, 0, -3.1);
      this.props.push(g); e.add(g);
      return g;
    };
    /* four eras: the machinery, the product, the model, the practice */
    stand(L[3], 1.75, 0, 2.35, Math.PI / 2 - 0.22);
    stand(L[2], 1.75, 1, 2.35, Math.PI / 2 - 0.22);
    this.orb = createTools(m)[4];
    stand(this.orb, 4, 2, 2.6);
    stand(createCrate(m, e.logo), 0.86, 3, 0);

    this.ready = Promise.all([this.desk.ready, loadCharacter().then((d) => {
      /* the bench: one clay figure, frozen slumped, repeated */
      const c = new Character(d, clayLook("#8b8a90"));
      const seat = 0.5;
      const sit = (y: number, lean: number): Pose => ({
        x: 0, y: seat, z: 0, yaw: 0, pitch: -0.1, lean, curl: 0.16, nod: 0.42, look: y, twist: 0,
        feet: [{ p: v3(0.1, 0.075, 0.36), pitch: 0, yaw: 0.15 }, { p: v3(-0.1, 0.075, 0.33), pitch: 0, yaw: -0.15 }],
        hands: [{ p: v3(0.1, 0.56, 0.27), pole: v3(1, -0.4, -0.5) }, { p: v3(-0.1, 0.56, 0.27), pole: v3(-1, -0.4, -0.5) }],
      });
      c.apply(sit(0, 0.3));
      const geo = mergeGeometries(c.bake())!, n = e.tier === "low" ? 5 : 7, mat = clayLook("#93a3b3").wear.turtle;
      const crowd = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
      for (let i = 0; i < n; i++) crowd.setMatrixAt(i, M.compose(v3((i - (n - 1) / 2) * 0.78, 0, Math.sin(i * 9) * 0.02), Q.setFromEuler(E.set(0, Math.sin(i * 5.3) * 0.28, 0)), v3(1, 1 - (i % 3) * 0.03, 1)));
      crowd.castShadow = crowd.receiveShadow = true; crowd.frustumCulled = false;
      const top = new THREE.Mesh(new THREE.BoxGeometry(n * 0.8, 0.05, 0.38), wood("#8496a8", "#4d5f73"));
      top.position.y = 0.385; top.castShadow = top.receiveShadow = true;
      this.bench.add(crowd, top);
      for (const x of [-1, 0, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.34), m.graphite); l.position.set(x * n * 0.37, 0.18, 0); l.castShadow = true; this.bench.add(l); }
      this.bench.scale.setScalar(S);
      this.bench.position.set(wx(BENCH), 0, -2.1);
      e.add(this.bench);
      c.meshes.forEach((o) => o.skeleton.dispose());
    })]);
  }

  /* which leg of the walk, and how far along it */
  private leg(t: number) {
    const f = (t - 2 - WALK.from) / WALK.span;
    if (f <= 0) return { i: 0, k: 0 };
    const i = Math.min(3, Math.floor(f));
    if (i >= 3) return { i: 3, k: smooth(span(t, 2.78, 3.12)) };
    return { i, k: span(f - i, 0.4, 1) };
  }
  private along(t: number) {
    if (t < 1.9) return { from: BENCH - 4.2, len: 8.4, s: 8.4 * span(t, 0.72, 1.82) };
    if (t < 2.02) return { from: START - 4.2, len: 4.2, s: 4.2 * span(t, 1.86, 2.02) };
    const { i, k } = this.leg(t), len = i === 3 ? CRATE_AT - LAST - 1.35 : LEG;
    return { from: START + LEG * i, len, s: len * (i === 3 ? k : lerp(k, smooth(k), 0.6)) };
  }

  shot(f: Frame): Shot {
    const { t, tall, short, time } = f, fit = lerp(1, 1.6, tall) * (1 + short * 0.12);
    const top: Shot = { world: { a: "dawn", b: "dusk", k: span(t, 0.42, 0.98) }, x: OX + 0.1, y: 2.0, z: 0.6, dist: 9.1 * lerp(1, 1.62, tall) * (1 + short * 0.15), az: 148 + Math.sin(time * 0.12) * 5 - span(t, 0, 0.5) * 24, el: 7, sx: 0.18 * (1 - tall), sy: -0.25 * tall - short * 0.04, origin: [OX, 0] };
    const vs: Shot = { ...top, x: wx(BENCH), y: 1.9, z: -0.8, dist: 14.5 * fit * (1 + f.flat * 0.7), az: lerp(16, -8, smooth(span(t, 0.8, 1.8))), el: 6, sx: 0.23 * (1 - tall) * (1 - f.flat), sy: 0.3 * tall + 0.29 * f.flat, origin: [wx(BENCH), 0] };
    if (t < 1.8) {
      const q = swap(span(t, 0.5, 0.98));
      if (q <= 0) return top;
      return { ...vs, x: lerp(top.x, vs.x, q), y: lerp(top.y, vs.y, q) + Math.sin(q * Math.PI) * 1.2, z: lerp(top.z, vs.z, q), dist: lerp(top.dist, vs.dist, q), az: lerp(top.az, vs.az, q), el: lerp(top.el, vs.el, q), sx: lerp(top.sx, vs.sx, q), sy: lerp(top.sy, vs.sy, q), world: { a: "dawn", b: "dusk", k: span(t, 0.42, 0.98) } };
    }
    const g = this.along(Math.max(t, 2.0)), here = wx(g.from + g.s);
    const go: Shot = { ...vs, world: { a: "dusk", b: "pistachio", k: span(t, 1.76, 2.04) }, x: here + 0.9, y: 2.15, z: -0.6, dist: 13.4 * fit, az: 10 + Math.sin((g.from + g.s) * 0.5) * 9, el: 6, sx: 0.17 * (1 - tall), sy: 0.2 * tall + short * 0.05, origin: [wx(START), 0] };
    if (t < 2.04) { const q = swap(span(t, 1.8, 2.02)); return { ...go, x: lerp(vs.x, go.x, q), y: lerp(vs.y, go.y, q), z: lerp(vs.z, go.z, q), dist: lerp(vs.dist, go.dist, q), az: lerp(vs.az, go.az, q), sx: lerp(vs.sx, go.sx, q), sy: lerp(vs.sy, go.sy, q) }; }
    if (t < 2.8) return go;
    const k = t - 3, a = Finale.shot(k, wx(CRATE_AT), f), q = smooth(span(t, 2.8, 3.04));
    return { ...a, world: Finale.flood(k, "pistachio"), x: lerp(go.x, a.x - lerp(0.4, 0.95, tall), q), y: lerp(go.y, a.y, q), z: lerp(go.z, 0, q), dist: lerp(go.dist, a.dist * lerp(1.08, 1.2, tall), q), az: lerp(go.az, a.az, q), el: lerp(go.el, a.el, q), sx: lerp(go.sx, a.sx, q), sy: lerp(go.sy, a.sy, q), origin: [wx(CRATE_AT), 0] };
  }

  pose(f: Frame, s: Shot) {
    const { t, time } = f, d = this.desk;
    d.set.visible = true;
    d.furniture.visible = s.x < wx(BENCH) - 6;
    this.bench.visible = Math.abs(s.x - wx(BENCH)) < 30;
    this.e.frustum(9);
    this.props.forEach((o, i) => {
      const near = 2 + WALK.from + WALK.span * i, up = land(span(t, near - 0.13, near + 0.02)), dn = smooth(span(t, near + WALK.span * 1.1, near + WALK.span * 1.5)) * (i < 3 ? 1 : 0) + (i === 3 ? smooth(span(t, 2.94, 3.06)) : 0);
      o.visible = up > 0 && dn < 1;
      o.position.y = lerp(-6, 0, up) - dn * 6 + (i < 3 ? Math.sin(time * 0.8 + i) * 0.06 : 0);
      o.rotation.y = lerp(1.6, -0.22, up) + Math.sin(time * 0.3 + i) * 0.06;
    });
    (this.orb.userData.tick as (n: number) => void)(time);

    const w = d.who;
    d.light(d.furniture.visible);
    if (t < 0.7) d.atWork(time, 0.0 + Math.sin(time * 0.4) * 0.12 - f.px * 0.12, -0.03);
    else if (w) {
      const g = this.along(t), still = 1 - smooth(clamp(Math.min(g.s, g.len - g.s) / 0.4)), last = t > 2.8, home = last ? smooth(span(t, 3.02, 3.14)) : 0;
      const z = last ? lerp(0.28, 1.05, smooth(span(t, 2.8, 3.1))) : 0.28;
      const drift = last ? Math.atan2(0.77 * 0.9, g.len) * Math.sin(span(t, 2.8, 3.1) * Math.PI) : 0;
      const base = walkPose(v3(g.from, 0, z), Math.PI / 2 - drift, g.s, g.len), breathe = Math.sin(time * 1.6) * 0.004;
      base.y += breathe;
      /* a glance at the bench; a proper look at each era */
      if (t < 1.9) base.look = 0.95 * smooth(span(t, 1.1, 1.3)) * (1 - smooth(span(t, 1.5, 1.7)));
      else if (!last) { base.look = 0.55 * still; base.nod = -0.12 * still; base.twist = (base.twist ?? 0) + 0.18 * still; }
      if (last) {
        /* turns to face you, hand up */
        const wave = smooth(span(t, 3.2, 3.34)), yaw = lerp(base.yaw, -0.12, home);
        base.yaw = yaw; base.look = lerp(0, 0.2 + wave * 0.25, home); base.nod = -0.1 * wave;
        const o = v3(g.from + g.s, 0, z), r = (x: number, y: number, q: number) => v3(x, y, q).applyAxisAngle(v3(0, 1, 0), yaw).add(o);
        if (home > 0) {
          base.feet = [{ p: r(0.075, 0.075, 0.02), pitch: 0, yaw: 0.2 }, { p: r(-0.075, 0.075, 0), pitch: 0, yaw: -0.2 }].map((q, i) => ({ ...q, p: base.feet[i].p.lerp(q.p, home) }));
          base.hands[0].p.lerp(r(0.2, 0.66, 0.06), home);
          base.hands[1] = { p: base.hands[1].p.lerp(r(-0.2, 0.66, 0.06), home).lerp(r(-0.34 + Math.sin(time * 6) * 0.05, 1.36, 0.16), wave), pole: r(-1, lerp(-0.6, -0.9, wave), lerp(-1, 0.1, wave)).sub(o), dir: wave > 0.3 ? r(-0.1 + Math.sin(time * 6) * 0.3, 1, 0.1).sub(o) : undefined, up: r(0, 0, -1).sub(o) };
        }
      }
      w.apply(base);
      w.blink(time);
    }
    this.end.pose(t - 3, wx(CRATE_AT), f);
  }
}
