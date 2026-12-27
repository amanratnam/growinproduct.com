import * as THREE from "three";
import { cast, type Engine, type Frame, type Shot, type Show } from "../engine";
import { Crowd } from "../crowd";
import { Fuzzy } from "../fur";
import { DeskIntro } from "../intro";
import { CRATE, LAYER_H, createBalloon, createClouds, createCrate, createFigure, createLayers, createRocks, createTools, createWord } from "../models";
import { CAM, FIG, STAGE, TEAM, TOOL, X_END, clamp, figureAt, inCubic, land, lerp, outCubic, smooth, span, swap, track, worldAt } from "../timeline";

/* The home page: a team at work to a shipped product, in one shot. */
export class HomeShow implements Show {
  intro: DeskIntro | null;
  ready?: Promise<unknown>;
  private crowd: Crowd;
  private now = 0;
  private fuzzy: Fuzzy;
  private layers: THREE.Group[];
  private stack = new THREE.Group();
  private tools: THREE.Group[];
  private crate: THREE.Group;
  private balloon: THREE.Group;
  private figures: THREE.Mesh[];
  private words: THREE.Mesh[];
  private rocks: THREE.Group;
  private clouds: THREE.InstancedMesh;
  private tone = new THREE.Color();

  constructor(private e: Engine, copy: { figures: string[]; words: string[] }, intro: boolean) {
    const m = e.mats, c = e.cfg;
    this.crowd = new Crowd(e);
    this.fuzzy = new Fuzzy(c.shells, c.seg, m.bead);
    e.fuzzies.push(this.fuzzy);
    this.layers = createLayers(m, e.logo);
    this.stack.add(...this.layers);
    this.tools = createTools(m);
    this.crate = createCrate(m, e.logo);
    this.balloon = createBalloon(m);
    this.figures = copy.figures.map((s) => createFigure(s));
    this.words = copy.words.map((s) => createWord(s));
    this.rocks = createRocks(e.tier === "low" ? 7 : 11);
    this.clouds = createClouds(c.clouds);
    const all = [this.crowd.group, this.fuzzy.group, this.stack, ...this.tools, this.crate, this.balloon, ...this.figures, ...this.words, this.rocks, this.clouds];
    all.forEach(cast);
    e.add(...all);

    const M = new THREE.Matrix4();
    for (let i = 0; i < c.clouds; i++) {
      const a = i * 2.39996, far = 7 + Math.pow(i / c.clouds, 0.7) * 66, s = 9 + far * 0.32 + (i % 5) * 1.6;
      M.compose(new THREE.Vector3(X_END + Math.sin(a) * far * 1.15, 29.6 - far * 0.012 + ((i * 7) % 5) * 0.55, -6 - Math.abs(Math.cos(a)) * far + (i % 4 === 0 ? 10 : 0)), new THREE.Quaternion(), new THREE.Vector3(s * 1.7, s * 0.72, 1));
      this.clouds.setMatrixAt(i, M);
    }
    this.intro = intro ? new DeskIntro(e, true) : null;
    this.ready = Promise.all([this.intro?.ready, this.crowd.ready]);
  }

  shot(f: Frame): Shot {
    const { t, tall, short } = f;
    const X = t < 1 ? lerp(TEAM, 0, swap(span(t, 0.46, 1))) : t < 3.66 ? 0 : t < 4 ? lerp(0, FIG.x0, swap(span(t, 3.66, 4))) : t < 5 ? FIG.x0 + figureAt(t) * FIG.gap : X_END;
    /* short phones leave the subject less room than tall ones */
    const fit = lerp(1, lerp(1.84, 1.72, span(t, 0.5, 1)), tall) * (1 + short * 0.2), wide = t > 3.8 && t < 4.95 ? lerp(1, 0.98, tall) : 1;
    const sky = smooth(span(t, 4.82, 5.08)) * (1 - smooth(span(t, 5.74, 6)));
    return {
      world: worldAt(t), x: X, y: track(CAM.ty, t), z: 0,
      dist: track(CAM.dist, t) * lerp(fit * wide, lerp(1.05, 1.3, tall), sky), az: track(CAM.az, t), el: track(CAM.el, t),
      sx: track(CAM.sx, t) * (1 - tall),
      sy: lerp(track(CAM.syWide, t), track(CAM.sy, t), tall) + short * (t < 0.9 || t > 5.9 ? -0.045 : t < 3.6 ? 0.1 : 0),
      origin: [t > 4.5 ? X_END : t < 1 ? TEAM : 0, 0], high: t > 5.06 && t < 5.74,
    };
  }

  signal(name: string) { if (name === "tap") this.crowd.celebrate(this.now); }

  pose(f: Frame, s: Shot) {
    const e = this.e, { t, time, dt, px, py, tall, aspect } = f, X = s.x, D = s.dist;
    /* ---- the team: at work first, round the open crate at the end ---- */
    const inHero = t < 1, inCta = t > 5.7;
    this.now = time;
    this.crowd.group.visible = inHero || inCta;
    if (this.crowd.group.visible) {
      this.crowd.group.position.set(inHero ? TEAM : X_END, 0, 0);
      this.crowd.pose(time, px, py, inHero ? 0 : 1);
    }
    /* ---- the next fuzzy problem, waiting in the crate ---- */
    const F = this.fuzzy;
    F.group.visible = t > 6.05;
    if (F.group.visible) {
      const up = span(t, 6.2, 6.42), s = 0.98;
      F.group.position.set(X_END, lerp(0.6, 2.62, land(up)) + Math.sin(time * 0.9) * 0.05 * up, 0.1);
      F.group.scale.setScalar(s * lerp(0.6, 1, smooth(up)));
      F.group.rotation.set(0, THREE.MathUtils.degToRad(track(CAM.az, t) * 0.8), Math.sin(time * 0.6) * 0.05);
    }
    F.update(time, px, py, dt);

    /* ---- the product, built bottom up ---- */
    const showStack = t > 0.98 && t < 3.42;
    this.stack.visible = showStack;
    if (showStack) {
      const squash = span(t, 1.655, 1.725), gap = 1 - (squash > 0 ? land(squash) : 0);
      const lift = smooth(span(t, 2.36, 2.62)), settle = smooth(span(t, 2.94, 3.14));
      const base = lerp(lerp(0.5, 2.55, lift), 0.1, settle) + Math.sin(time * 0.8) * 0.05 * (1 - settle);
      this.stack.position.set(0, base, 0);
      this.stack.rotation.y = lerp(-0.35, 0.5, smooth(span(t, 1, 1.8))) + lerp(0, -0.5, smooth(span(t, 2.3, 3.05))) + Math.sin(time * 0.35) * 0.05 * (1 - settle);
      /* volume-preserving give as the gaps slam shut */
      const hit = Math.sin(clamp(span(t, 1.69, 1.78)) * Math.PI) * 0.07;
      this.stack.scale.set(1 + hit * 0.6, 1 - hit, 1 + hit * 0.6);
      let y = 0;
      this.layers.forEach((L, i) => {
        const s0 = 1 + STAGE.from + STAGE.span * i, d = span(t, s0 - 0.015, s0 + 0.075);
        const fall = 1 - (d < 1 ? outCubic(d) : 1);
        L.visible = d > 0;
        L.position.set(fall * (i % 2 ? 0.9 : -0.9), y + i * 0.4 * gap + fall * 8.5, 0);
        L.rotation.set(fall * (i % 2 ? -0.7 : 0.6), fall * 1.5, fall * (i % 2 ? 0.6 : -0.7));
        const bob = Math.sin(time * 1.1 + i * 1.3) * 0.03 * gap;
        L.position.y += bob;
        y += LAYER_H[i] - (i === 0 ? 0.03 : 0);
      });
      const grow = outCubic(span(t, 1.56, 1.7));
      (this.layers[4].userData.bars as THREE.Group).children.forEach((c, i) => { c.scale.y = c.userData.h * clamp(grow * 1.6 - i * 0.1, 0.05, 1); });
    }

    this.words.forEach((o, i) => {
      const s0 = 1 + STAGE.from + STAGE.span * i, up = swap(span(t, s0 - 0.03, s0 + 0.05)), dn = swap(span(t, s0 + STAGE.span - 0.03, s0 + STAGE.span + 0.05));
      o.visible = up > 0 && dn < 1;
      if (!o.visible) return;
      const vis = 2 * Math.tan(THREE.MathUtils.degToRad(15)) * (D + 5.5) * aspect;
      const s = Math.min(1.75, (vis * lerp(0.62, 0.9, tall)) / o.userData.w);
      o.scale.set(s, s, 1);
      const camAz = Math.atan2(e.cam.position.x - X, e.cam.position.z);
      o.position.set(X - Math.sin(camAz) * 5.5 , lerp(-o.userData.h * s - 0.3, 0.02, up) - dn * (o.userData.h * s + 0.3), -Math.cos(camAz) * 5.5);
      o.rotation.y = camAz;
    });

    this.rocks.visible = t > 0.7 && t < 2.35;
    if (this.rocks.visible) {
      (this.rocks.userData.mat as THREE.MeshStandardMaterial).color.copy(e.ground(this.tone, smooth(span(s.world.k, 0.05, 0.4)))).multiplyScalar(1.12);
      this.rocks.children.forEach((o, i) => {
        const side = i % 2 ? 1 : -1, z = -5 - ((i * 5) % 13), sp = 5 + (i % 4) * 1.6;
        o.position.set(side * (4.2 + ((i * 3.7) % 6) + -z * 0.28), -3 + (t - 0.75) * sp * 1.5 + ((i * 2.3) % 6) - 2 + Math.sin(time * 0.4 + i) * 0.15, z);
        o.scale.setScalar(0.4 + ((i * 0.37) % 1) * 1.15);
        o.rotation.set(time * 0.05 + i, time * 0.08 + i * 2 + t, i);
      });
    }

    /* ---- six tools join it ---- */
    this.tools.forEach((o, i) => {
      const s0 = 2 + TOOL.from + TOOL.span * i, d = span(t, s0 - 0.02, s0 + 0.085), side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      o.visible = d > 0 && t < 3.42;
      if (!o.visible) return;
      const q = outCubic(d), settle = smooth(span(t, 2.95 + i * 0.012, 3.12 + i * 0.012));
      const lift = smooth(span(t, 2.4, 2.66)) * 1.25;
      const fx1 = side * lerp(1.95 + (row === 1 ? 0.3 : 0), 1.72, tall), fy = 1.05 + row * 0.62 + (i % 2) * 0.24 + lift + Math.sin(time * 1.05 + i * 1.9) * 0.07, fz = 1.35 - row * 0.95;
      const x = lerp(fx1, side * 1.88, settle), y = lerp(fy, 0.72, settle), z = lerp(fz, 1.02 - row * 1.02, settle);
      /* odd ones slide out from behind the product, even ones tumble in */
      o.position.set(lerp(i % 2 ? 0.4 : -7.5, x, q), lerp(i % 2 ? y - 0.2 : y + 2.6, y, q), lerp(i % 2 ? -3.4 : 2.4, z, q));
      const spin = (1 - q) * (i % 2 ? 1.4 : Math.PI * 2);
      o.rotation.set(i % 2 ? 0 : spin, side * -0.3 + (1 - q) * 1.2 + Math.sin(time * 0.5 + i) * 0.12 * (1 - settle), i % 2 ? spin * 0.5 : 0);
      o.scale.setScalar(lerp(1.12, 1, settle) * lerp(0.7, 1, q));
      (o.userData.tick as ((n: number) => void) | undefined)?.(time);
    });

    /* ---- crated, shipped, lifted, landed ---- */
    const C = this.crate;
    C.visible = t > 2.42;
    (e.floor.uniforms.uHole.value as THREE.Vector4).set(0, 0, 0, 0);
    if (C.visible) {
      const rise = outCubic(span(t, 2.45, 2.84));
      const shut = span(t, 3.17, 3.34), lidShut = shut < 1 ? inCubic(clamp(shut / 0.82)) - Math.sin(clamp((shut - 0.82) / 0.18) * Math.PI) * 0.035 : 1;
      const open = land(span(t, 6.12, 6.32));
      const fly = smooth(span(t, 4.88, 5.1)) * (1 - smooth(span(t, 5.76, 6.02)));
      const drift = t > 3.6 && t < 5;
      const aside = smooth(span(t, 3.66, 4)) * (1 - smooth(span(t, 4.74, 4.88)));
      const y = lerp(-3.4, 0, rise) + fly * 35.2 + Math.sin(time * 0.7) * 0.18 * fly;
      C.position.set(t < 3.6 ? 0 : (drift ? X : X_END) + aside * 5.6, y, -aside * 8.5);
      const under = y < -0.02 && y > -CRATE.h && t < 3 ? 1 : 0;
      (e.floor.uniforms.uHole.value as THREE.Vector4).set(C.position.x, C.position.z, (CRATE.w / 2 - 0.05) * under, (CRATE.d / 2 - 0.05) * under);
      (C.userData.lid as THREE.Group).rotation.x = -lerp(1.92, 0, lidShut) - open * 1.95;
      C.rotation.y = lerp(0, 0.0, 0) + aside * -0.35 + Math.sin(time * 0.33) * 0.05 * fly;
      const thud = Math.sin(clamp(span(t, 3.31, 3.4)) * Math.PI) * 0.03 + Math.sin(clamp(span(t, 6.0, 6.07)) * Math.PI) * 0.03;
      C.scale.set(1 + thud * 0.4, 1 - thud, 1 + thud * 0.4);
    }
    const Ba = this.balloon;
    Ba.visible = t > 4.74 && t < 6.08;
    if (Ba.visible) {
      const come = smooth(span(t, 4.74, 4.88)), go = inCubic(span(t, 5.86, 6.06));
      Ba.position.set(X_END + go * 4, C.position.y + CRATE.h + lerp(24, 0, come) + go * 30, C.position.z);
      Ba.rotation.copy(C.rotation);
    }

    /* ---- results ---- */
    this.figures.forEach((o, i) => {
      const x = FIG.x0 + i * FIG.gap;
      o.visible = t > 3.62 && t < 5.02 && Math.abs(x - X) < FIG.gap * 1.7;
      const s = Math.min(1, lerp(6.3, 4.45, tall) / o.userData.w);
      o.scale.setScalar(s);
      o.position.set(x, 0.02, 0);
      o.rotation.y = Math.sin(time * 0.25 + i) * 0.03;
      (((o.material as THREE.Material[])[1]) as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 + 0.45 * clamp(1 - Math.abs(x - X) / 5);
    });
    e.accent.position.set(X, 1.5, -2.6);
    e.accent.intensity = e.night * 40;

    /* ---- above the weather ---- */
    const cl = this.clouds.material as THREE.ShaderMaterial;
    const cloudA = smooth(span(t, 4.84, 5.0)) * (1 - smooth(span(t, 5.8, 6.02)));
    this.clouds.visible = cloudA > 0.01;
    cl.uniforms.uA.value = cloudA; cl.uniforms.uT.value = time;

  }
}
