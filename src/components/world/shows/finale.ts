import * as THREE from "three";
import type { Engine, Frame, Shot } from "../engine";
import { Fuzzy } from "../fur";
import { CRATE, createCrate } from "../models";
import { land, lerp, outCubic, smooth, span } from "../timeline";
import type { WorldName } from "../palettes";

/* Every page ends the way the home page does: the crate surfaces, opens, and
   the next fuzzy problem is inside. `k` is progress through that chapter,
   negative while it is still arriving. */
export class Finale {
  crate: THREE.Group;
  fuzzy: Fuzzy;
  constructor(private e: Engine) {
    this.crate = createCrate(e.mats, e.logo);
    this.fuzzy = new Fuzzy(e.cfg.shells, e.cfg.seg, e.mats.bead);
    e.fuzzies.push(this.fuzzy);
    e.add(this.crate, this.fuzzy.group);
  }

  static shot(k: number, x: number, f: Frame): Omit<Shot, "world"> {
    const a = smooth(span(k, -0.28, 0.05));
    return { x, y: 2.3, z: 0, dist: lerp(18, 14.6, a) * lerp(1, 1.72, f.tall) * (1 + f.short * 0.2), az: lerp(-34, -14, smooth(span(k, -0.28, 0.4))), el: lerp(16, 9, a), sx: 0.18 * (1 - f.tall), sy: -0.24 * f.tall - f.short * 0.045 };
  }
  static flood(k: number, from: WorldName): Shot["world"] {
    const q = span(k, -0.3, 0.02);
    return { a: from, b: "dawn", k: q };
  }

  pose(k: number, x: number, f: Frame, side = 1) {
    const on = k > -0.26, { crate: C, fuzzy: F } = this;
    C.visible = on;
    F.group.visible = k > 0.1;
    const hole = this.e.floor.uniforms.uHole.value as THREE.Vector4;
    if (!on) { hole.set(0, 0, 0, 0); return; }
    const y = lerp(-3.4, 0, land(span(k, -0.24, 0.04))), under = y < -0.02 && y > -CRATE.h ? 1 : 0;
    C.position.set(x, y, 0);
    C.scale.setScalar(1);
    (C.userData.lid as THREE.Group).rotation.x = -land(span(k, 0.12, 0.3)) * 1.95;
    hole.set(x, 0, (CRATE.w / 2 - 0.05) * under, (CRATE.d / 2 - 0.05) * under);
    const up = span(k, 0.2, 0.42);
    F.group.position.set(x, lerp(0.6, 2.62, land(up)) + Math.sin(f.time * 0.9) * 0.05 * up, 0.1);
    F.group.scale.setScalar(0.98 * lerp(0.6, 1, smooth(up)));
    F.group.rotation.set(0, THREE.MathUtils.degToRad(-12 * side), Math.sin(f.time * 0.6) * 0.05);
    F.update(f.time, f.px, f.py, f.dt);
    void outCubic;
  }
}
