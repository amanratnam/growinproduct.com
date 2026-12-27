import * as THREE from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { Fuzzy } from "./fur";
import { createMaterials, type Mats } from "./models";
import { WORLDS, setPal, type World, type WorldName } from "./palettes";
import { Floor, createShared, createSky } from "./stage";
import { clamp, lerp, smooth } from "./timeline";

export type Tier = "high" | "mid" | "low";
/* 4x MSAA everywhere. When a device struggles, resolution and shells give
   way; edge quality doesn't. */
const TIERS = {
  high: { dpr: 1.5, msaa: 4, ao: true, shells: 42, seg: 92, mirror: 0.5, shadow: 2048, clouds: 90, aniso: 8 },
  mid: { dpr: 1.35, msaa: 4, ao: true, shells: 32, seg: 80, mirror: 0.42, shadow: 1536, clouds: 64, aniso: 8 },
  low: { dpr: 1.5, msaa: 4, ao: false, shells: 24, seg: 64, mirror: 0.32, shadow: 1024, clouds: 40, aniso: 4 },
};

/* the resolution this machine settled on, carried from page to page */
let settled = typeof window !== "undefined" && window.devicePixelRatio > 1 ? 0.9 : 1;

const GRADE = /* glsl */ `
  uniform sampler2D tC; uniform float uT, uVig; varying vec2 vU;
  /* Khronos PBR Neutral: rolls off highlights but leaves brand reds alone */
  vec3 neutral(vec3 c){ const float S=.8-.04, D=.15; float x=min(c.r,min(c.g,c.b)); float o=x<.08?x-6.25*x*x:.04; c-=o*.4;
    float p=max(c.r,max(c.g,c.b)); if(p<S) return c; float d=1.-S; float n=1.-d*d/(p+d-S); c*=n/p; float g=1.-1./(D*(p-n)+1.); return mix(c,vec3(n),g); }
  void main(){
    vec2 q=vU-.5; float r2=dot(q,q);
    vec3 c; vec2 ca=q*r2*.0022;
    c.r=texture2D(tC,vU+ca).r; c.g=texture2D(tC,vU).g; c.b=texture2D(tC,vU-ca).b;
    c*=1.-uVig*smoothstep(.12,.62,r2);
    c=neutral(max(c,0.));
    c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
    float g=fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453)-.5;
    c+=g*.018;
    gl_FragColor=vec4(c,1.);
  }`;
const COMBINE = /* glsl */ `
  uniform sampler2D tC, tAO, tZ; uniform float uAO; varying vec2 vU;
  void main(){ vec3 c=texture2D(tC,vU).rgb; if(uAO>0.){ float a=texture2D(tAO,vU).r;
    /* occlusion means nothing at the horizon, where a pixel spans metres */
    float z=texture2D(tZ,vU).r*2.-1.; float d=2.*.3*260./(260.+.3-z*(260.-.3));
    a=mix(1.,a,uAO*(1.-smoothstep(20.,38.,d))); c*=pow(vec3(a),vec3(1.08,1.,.9)); } gl_FragColor=vec4(c,1.); }`;
const FSV = `varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }`;

export type Frame = { t: number; time: number; dt: number; px: number; py: number; w: number; h: number; aspect: number; tall: number; short: number; flat: number };

/* What a show asks for each frame: which sky, and where the camera is. */
export type Shot = {
  world: { a: WorldName; b: WorldName; k: number };
  x: number; y: number; z: number;
  dist: number; az: number; el: number;
  sx: number; sy: number;
  sway?: number;
  origin?: [number, number];
  high?: boolean;
  rim?: number;
  /* where the sun really is, when it has to come through a window */
  sun?: [number, number, number];
  free?: { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
};

export interface Show {
  shot(f: Frame): Shot;
  pose(f: Frame, s: Shot): void;
  ready?: Promise<unknown>;
  signal?(name: string, v?: number): void;
  /* a scene that plays before the page takes over */
  intro?: Intro | null;
}
export interface Intro {
  done: boolean;
  advance(dt: number, hurry: boolean): void;
  shot(f: Frame): Shot;
  show(on: boolean): void;
  /* off-screen picture of the page, and how it hangs on the laptop */
  wantsPage: boolean;
  /* the laptop screen now fills most of the view */
  close: boolean;
  /* half-width of what the sun has to shadow */
  reach: number;
  setPage(tex: THREE.Texture): void;
  overlay(cam: THREE.PerspectiveCamera, w: number, h: number): { matrix: string; alpha: number };
}
export type ShowMaker<C> = (e: Engine, copy: C) => Show;

export class Engine {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(30, 1, 0.3, 260);
  shared = createShared();
  floor: Floor;
  mats: Mats;
  logo: THREE.Texture;
  key = new THREE.DirectionalLight(0xffffff, 3);
  rim = new THREE.DirectionalLight(0xffffff, 1.4);
  accent = new THREE.PointLight("#7fb8f2", 0, 22, 1.6);
  cfg: (typeof TIERS)[Tier];
  tier: Tier;
  mix = 0; // eased progress between the two palettes
  night = 0;
  fuzzies: Fuzzy[] = [];
  show!: Show;
  overlay: { matrix: string; alpha: number } | null = null;

  private r: THREE.WebGLRenderer;
  private env = new THREE.Scene();
  private pmrem: THREE.PMREMGenerator;
  private envs = new Map<string, { rt: THREE.WebGLRenderTarget; sig: string; at: number }>();
  private rt!: THREE.WebGLRenderTarget;
  private out!: THREE.WebGLRenderTarget;
  private page: THREE.WebGLRenderTarget | null = null;
  private ao: GTAOPass | null = null;
  private aoIn = 1;
  private bloom: UnrealBloomPass;
  private combine: FullScreenQuad;
  private grade: FullScreenQuad;
  private scale = settled;
  private w = 1;
  private h = 1;
  private target = new THREE.Vector3();
  private pace: number[] = [];
  private stale = false;
  private tick = 0;

  constructor(canvas: HTMLCanvasElement, tier: Tier) {
    this.tier = tier;
    this.cfg = { ...TIERS[tier] };
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    this.cam.layers.enable(1); // small parts: drawn, but not mirrored
    /* sky + image-based light, both from the same shader */
    this.scene.add(createSky(this.shared));
    this.env.add(createSky(this.shared, false));
    const soft = (x: number, y: number, z: number, w: number, h: number, i: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i * 0.96), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      this.env.add(m);
    };
    /* studio softboxes living only in the reflections, for product-shot edges */
    soft(-7, 6, 5, 6, 4, 6); soft(8, 4, 3, 1.6, 7, 8); soft(0, 10, 0, 9, 5, 3); soft(2, 3, 11, 8, 3, 1.6);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.015);

    this.key.castShadow = true;
    this.key.shadow.mapSize.set(this.cfg.shadow, this.cfg.shadow);
    this.key.shadow.radius = 9;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.frustum(8);
    this.scene.add(this.key, this.key.target, this.rim, this.rim.target, this.accent);

    this.mats = createMaterials();
    this.floor = new Floor(this.shared, this.mats.noise);
    this.scene.add(this.floor.mesh);
    this.logo = new THREE.TextureLoader().load("/logo-mark.png");
    this.logo.colorSpace = THREE.SRGBColorSpace;
    this.logo.anisotropy = 8;

    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 1.7);
    const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader, uniforms, depthTest: false, depthWrite: false }));
    this.combine = quad(COMBINE, { tC: { value: null }, tAO: { value: null }, tZ: { value: null }, uAO: { value: 0 } });
    this.grade = quad(GRADE, { tC: { value: null }, uT: { value: 0 }, uVig: { value: 0.3 } });
  }

  add(...o: THREE.Object3D[]) { this.scene.add(...o); }

  /* half-width of the ground the sun's shadow map has to cover */
  private half = 0;
  frustum(s: number) {
    if (Math.abs(s - this.half) < 0.01) return;
    this.half = s;
    const c = this.key.shadow.camera;
    c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 1; c.far = 46;
    c.updateProjectionMatrix();
  }

  private frame(t: number, time: number, dt: number, px: number, py: number): Frame {
    const aspect = this.w / this.h, tall = clamp((1.15 - aspect) / 0.6);
    return { t, time, dt, px, py, w: this.w, h: this.h, aspect, tall, short: tall * clamp((780 - this.h) / 110), flat: (1 - tall) * clamp((560 - this.h) / 100) };
  }

  /* Compile everything up front so no chapter hitches on first sight. */
  async warm(t: number) {
    const f = this.frame(t, 0, 0.016, 0, 0);
    const tiny = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    const everything = () => this.scene.traverse((o) => { o.visible = true; });
    this.apply(this.show.shot(f), f);
    this.show.pose(f, this.show.shot(f));
    everything();
    /* sky light first and the same kind of target as the real frame: both are
       part of a shader's identity, and a mismatch means compiling it twice */
    this.bake("page");
    this.r.setRenderTarget(tiny);
    await this.r.compileAsync(this.scene, this.cam);
    /* one real draw of the whole cast, so buffers and textures are on the GPU
       before anyone scrolls to them */
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    /* once per kind of target: the driver builds a separate pipeline for the
       mirror's plain buffer and for the main 4x MSAA one */
    const msaa = new THREE.WebGLRenderTarget(16, 16, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: this.cfg.msaa, depthTexture: new THREE.DepthTexture(16, 16, THREE.UnsignedIntType) });
    for (const target of [tiny, msaa]) {
      this.r.setRenderTarget(target);
      this.r.render(this.scene, this.cam);
    }
    this.r.setRenderTarget(null);
    tiny.dispose(); msaa.depthTexture?.dispose(); msaa.dispose();
    culled.forEach((o) => { o.frustumCulled = true; });
  }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.stale = true;
  }

  private allocate() {
    const { w, h } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, this.cfg.dpr) * this.scale;
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    this.r.setPixelRatio(1);
    this.r.setSize(W, H, false);
    this.rt?.dispose(); this.out?.dispose();
    const depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: this.cfg.msaa, depthTexture: depth });
    this.out = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
    this.floor.setSize(W * this.cfg.mirror, H * this.cfg.mirror);
    this.bloom.setSize(W >> 2, H >> 2);
    this.page?.dispose();
    this.page = null;
    if (this.cfg.ao) {
      if (!this.ao) {
        this.ao = new GTAOPass(this.scene, this.cam, 4, 4);
        this.ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 14, screenSpaceRadius: false });
        this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
        this.ao.output = GTAOPass.OUTPUT.Off;
      }
      this.ao.setGBuffer(depth, undefined as unknown as THREE.Texture);
      this.ao.setSize(W >> 1, H >> 1);
      /* its own G-buffer is unused: normals come from the scene depth */
      (this.ao as unknown as { normalRenderTarget: THREE.WebGLRenderTarget }).normalRenderTarget.setSize(1, 1);
    }
  }

  /* ------------------------------------------- light and lens for a shot -- */

  private sky = "";
  private apply(s: Shot, f: Frame) {
    const u = this.shared, { a, b, k } = s.world, A: World = WORLDS[a], B: World = WORLDS[b], m = (this.mix = smooth(k));
    u.uTime.value = f.time;
    this.sky = `${a}|${b}|${k.toFixed(2)}`;
    setPal(u.uA.value, A); setPal(u.uB.value, B);
    u.uFlood.value = k;
    u.uOrigin.value.set(s.origin?.[0] ?? s.x, 0, s.origin?.[1] ?? 0);
    const fu = this.floor.uniforms;
    (fu.uFloorA.value as THREE.Color).set(A.floor); (fu.uFloorB.value as THREE.Color).set(B.floor);
    (fu.uRefl.value as THREE.Vector4).set(A.reflect, B.reflect, A.rough, B.rough);
    (fu.uCloudFloor.value as THREE.Vector2).set(a === "above" ? 1 : 0, b === "above" ? 1 : 0);
    this.key.color.set(A.key).lerp(new THREE.Color(B.key), m);
    this.key.intensity = lerp(A.keyI, B.keyI, m);
    this.scene.environmentIntensity = lerp(A.envI, B.envI, m);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.set(A.hor).lerp(new THREE.Color(B.hor), m);
    fog.density = lerp(A.fog, B.fog, m) * lerp(1, 0.75, f.tall);
    const night = (this.night = (a === "night" ? 1 - m : 0) + (b === "night" ? m : 0));

    this.target.set(s.x, s.y, s.z);
    if (s.free) {
      this.cam.position.copy(s.free.pos);
      this.cam.up.set(0, 1, 0);
      this.cam.lookAt(s.free.look);
      this.cam.fov = s.free.fov;
      this.cam.aspect = f.aspect;
      this.cam.clearViewOffset();
    } else {
      const sway = (s.sway ?? 1) * (1 - 0.5 * night);
      const az = THREE.MathUtils.degToRad(s.az + f.px * 3.2 * sway + Math.sin(f.time * 0.23) * 0.7 * (s.sway ?? 1));
      const el = THREE.MathUtils.degToRad(s.el - f.py * 1.6 * sway + Math.sin(f.time * 0.31) * 0.35 * (s.sway ?? 1));
      this.cam.position.set(s.x + Math.sin(az) * Math.cos(el) * s.dist, Math.max(0.35, s.y + Math.sin(el) * s.dist), s.z + Math.cos(az) * Math.cos(el) * s.dist);
      this.cam.up.set(0, 1, 0);
      this.cam.lookAt(this.target);
      this.cam.fov = 30;
      this.cam.aspect = f.aspect;
      this.cam.setViewOffset(f.w, f.h, -s.sx * f.w, s.sy * f.h, f.w, f.h);
    }
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();

    this.key.target.position.copy(this.target);
    if (s.sun) this.key.position.set(...s.sun).normalize().multiplyScalar(24).add(this.target);
    else this.key.position.set(s.x - 6 + night * 9, s.y + 13, s.z + 8 - night * 2);
    this.rim.target.position.copy(this.target);
    this.rim.color.copy(u.uA.value.sun).lerp(u.uB.value.sun, m);
    this.rim.intensity = s.rim ?? 1.6;
    this.rim.position.set(s.x + lerp(A.dir[0], B.dir[0], m) * 20, s.y + 7, s.z - 16);

    for (const F of this.fuzzies) {
      const fz = F.uniforms;
      fz.uKey.value.copy(this.key.color).multiplyScalar(this.key.intensity * 0.42);
      fz.uLight.value.copy(this.key.position).sub(this.target).normalize();
      fz.uSkyUp.value.copy(u.uA.value.zen).lerp(u.uB.value.zen, m);
      fz.uSkyDn.value.copy(u.uA.value.gnd).lerp(u.uB.value.gnd, m);
    }
    (this.grade.material as THREE.ShaderMaterial).uniforms.uVig.value = 0.22 + night * 0.4;
  }

  /* the floor's current colour, for anything that should look made of it */
  ground(out: THREE.Color, k: number) {
    return out.copy(this.floor.uniforms.uFloorA.value as THREE.Color).lerp(this.floor.uniforms.uFloorB.value as THREE.Color, k);
  }

  /* re-light from the sky, only when the sky has changed */
  private bake(slot: string) {
    const e = this.envs.get(slot), now = performance.now();
    if (!e || (e.sig !== this.sky && now - e.at > 90)) {
      const old = this.scene.environment;
      const rt = this.pmrem.fromScene(this.env, 0, 0.1, 500, { size: 128 });
      e?.rt.dispose();
      this.envs.set(slot, { rt, sig: this.sky, at: now });
      void old;
    }
    this.scene.environment = this.envs.get(slot)!.rt.texture;
  }

  private draw(into: THREE.WebGLRenderTarget, mirror: boolean) {
    const r = this.r;
    r.setClearColor(0x000000, 1);
    if (mirror) {
      for (const F of this.fuzzies) F.setDetail(0.4);
      this.floor.render(r, this.scene, this.cam);
      for (const F of this.fuzzies) F.setDetail(1);
    }
    r.setRenderTarget(into);
    r.clear();
    r.render(this.scene, this.cam);
    r.setRenderTarget(null);
  }

  /* The page itself, drawn wide enough to fill a 16:10 laptop screen, with
     the visitor's own viewport exactly in the middle of it. */
  private drawPage(f: Frame, s: Shot, near: boolean) {
    const W = Math.max(f.w, f.h * 1.6), H = Math.max(f.h, W / 1.6);
    if (!this.page || this.pageNear !== near) {
      this.page?.dispose();
      this.pageNear = near;
      /* half size while it is a small thing on a desk, full size up close */
      const k = (this.rt.width / f.w) * (near ? (this.tier === "low" ? 0.85 : 1) : 0.5);
      this.page = new THREE.WebGLRenderTarget(Math.round(W * k), Math.round(H * k), { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, /* as the main view: another format means building every pipeline again, mid-scene */ samples: this.cfg.msaa, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.page.texture.anisotropy = this.cfg.aniso;
      this.show.intro!.setPage(this.page.texture);
    }
    this.cam.setViewOffset(f.w, f.h, -s.sx * f.w - (W - f.w) / 2, s.sy * f.h - (H - f.h) / 2, W, H);
    this.cam.updateMatrixWorld();
    this.draw(this.page, true);
  }
  private pageNear = false;

  /* the opening scene is over, however it ended */
  drop() {
    this.show.intro?.show(false); this.show.intro = null; this.page?.dispose(); this.page = null; this.frustum(8);
    /* the room is heavier than any page; what it needed says nothing about them */
    this.scale = settled; this.pace = []; this.stale = true;
    this.key.shadow.radius = 9;
  }

  render(t: number, time: number, dt: number, px: number, py: number, hurry = false) {
    /* resizing clears the canvas, so do it only when a frame follows at once */
    if (this.stale) { this.stale = false; this.allocate(); }
    this.tick++;
    const f = this.frame(t, time, dt, px, py), intro = this.show.intro;
    let high = false;
    this.overlay = null;

    if (intro && !intro.done) {
      intro.advance(dt, hurry);
      if (intro.wantsPage && (intro.close || this.tick % 3 === 0 || !this.page)) {
        intro.show(false);
        const s = this.show.shot(f);
        this.apply(s, f);
        this.show.pose(f, s);
        this.bake("page");
        this.drawPage(f, s, intro.close);
      }
      if (!intro.done) {
        this.scene.traverse((o) => { if (o.userData.cast) o.visible = false; });
        const s = intro.shot(f);
        this.apply(s, f);
        intro.show(true);
        this.bake("intro");
        this.frustum(intro.reach);
        this.key.shadow.radius = 3.2;
        /* up close there is no floor in frame, so don't pay for its mirror */
        this.draw(this.rt, !intro.close);
        this.overlay = intro.overlay(this.cam, f.w, f.h);
        this.aoIn = 0;
      }
    }
    if (!intro || intro.done) {
      if (intro) this.drop();
      const s = this.show.shot(f);
      this.apply(s, f);
      this.show.pose(f, s);
      this.bake("page");
      high = !!s.high;
      this.draw(this.rt, !high);
      this.aoIn = Math.min(1, this.aoIn + dt * 1.6);
    }
    this.finish(f, dt, intro && !intro.done ? 1 : this.aoIn);
    this.govern(dt);
  }

  private finish(f: Frame, dt: number, aoK: number) {
    const r = this.r, cm = this.combine.material as THREE.ShaderMaterial;
    const occl = this.ao && !(this.show.intro?.close);
    if (this.ao && occl) {
      this.ao.render(r, this.out, this.rt, dt, false);
      cm.uniforms.tZ.value = this.rt.depthTexture;
      cm.uniforms.tAO.value = this.ao.pdRenderTarget.texture;
    }
    cm.uniforms.uAO.value = occl ? 0.9 * aoK * (1 - clamp((this.cam.position.y - 7) / 6)) : 0;
    cm.uniforms.tC.value = this.rt.texture;
    r.setRenderTarget(this.out);
    this.combine.render(r);
    this.bloom.render(r, this.out, this.out, dt, false);
    const gm = this.grade.material as THREE.ShaderMaterial;
    gm.uniforms.tC.value = this.out.texture;
    gm.uniforms.uT.value = f.time;
    r.setRenderTarget(null);
    this.grade.render(r);
  }

  /* Resolution gives way before frame rate does. */
  private govern(dt: number) {
    /* never mid-dive: a change of size there would show */
    const intro = this.show.intro;
    if (dt > 0.2 || intro?.wantsPage) return;
    /* the median: one hitch while something loads is not a slow machine */
    this.pace.push(dt * 1000);
    if (this.pace.length < (intro ? 24 : 50)) return;
    const ms = this.pace.sort((a, b) => a - b)[Math.floor(this.pace.length * 0.6)];
    this.pace = [];
    if (ms > 21 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale * 0.88);
      if (!intro) settled = this.scale;
      if (process.env.NODE_ENV !== "production") (window as unknown as { pace: string[] }).pace = [...((window as unknown as { pace?: string[] }).pace ?? []), `${intro ? "intro" : "page"} ${ms.toFixed(0)}ms -> ${this.scale.toFixed(2)}`];
      this.stale = true;
    }
  }

  dispose() {
    this.scene.traverse((o) => {
      const me = o as THREE.Mesh;
      me.geometry?.dispose?.();
      const mm = me.material;
      (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach((x) => x.dispose());
    });
    this.rt?.dispose(); this.out?.dispose(); this.page?.dispose(); this.floor.target.dispose();
    this.envs.forEach((e) => e.rt.dispose());
    this.ao?.dispose(); this.bloom.dispose(); this.pmrem.dispose(); this.r.dispose();
  }
}

/* marks an object as belonging to the page rather than its opening scene */
export const cast = <T extends THREE.Object3D>(o: T) => { o.userData.cast = true; return o; };
