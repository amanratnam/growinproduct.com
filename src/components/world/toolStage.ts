import * as THREE from "three";
import { createMaterials, createTools, type Mats } from "./models";
import { WORLDS } from "./palettes";
import { createShared, createSky } from "./stage";
import { setPal } from "./palettes";
import { clamp, land, lerp, smooth } from "./timeline";

/* for whoever hasn't worked out what they need */
function question(m: Mats) {
  const g = new THREE.Group(), r = 0.36, put = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => { const o = new THREE.Mesh(geo, mat); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); };
  const v = (x: number, y: number) => new THREE.Vector3(x, y, 0), pts: THREE.Vector3[] = [];
  /* round the top, then curl back under into the stem */
  for (let i = 0; i <= 16; i++) { const a = Math.PI * (1.02 - (i / 16) * 1.32); pts.push(v(Math.cos(a) * r, Math.sin(a) * r)); }
  pts.push(v(0.07, -0.42), v(0.0, -0.56), v(0.0, -0.74));
  const path = new THREE.CatmullRomCurve3(pts), R = 0.145;
  put(new THREE.TubeGeometry(path, 120, R, 36), m.lacquer, 0.42);
  for (const p of [pts[0], pts[pts.length - 1]]) { const s = new THREE.SphereGeometry(R, 36, 24); s.translate(p.x, p.y, 0); put(s, m.lacquer, 0.42); }
  put(new THREE.SphereGeometry(0.185, 48, 32), m.porcelain, -0.78);
  return g;
}

/* The object that breaks out of the contact card. It has its own small
   transparent canvas inside the card, so it sits in front of the coloured
   panel, behind the form, and can never lag either of them while scrolling.
   Lit by the same HDR sky as the world, and it throws a real soft shadow. */
export class ToolStage {
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  private tools: THREE.Group[];
  private pivot = new THREE.Group();
  private env: THREE.WebGLRenderTarget;
  private now = 0;
  private since = 0;
  private spin = new THREE.Vector2();

  constructor(canvas: HTMLCanvasElement) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    const shared = createShared(), sky = new THREE.Scene();
    setPal(shared.uA.value, WORLDS.dawn); setPal(shared.uB.value, WORLDS.dawn);
    sky.add(createSky(shared, false));
    for (const [x, y, z, w, h, i] of [[-6, 5, 5, 6, 4, 6], [7, 3, 3, 1.6, 7, 7], [0, 9, 0, 8, 5, 3]]) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i), side: THREE.DoubleSide }));
      q.position.set(x, y, z); q.lookAt(0, 0, 0); sky.add(q);
    }
    const pm = new THREE.PMREMGenerator(r);
    this.env = pm.fromScene(sky, 0, 0.1, 500, { size: 128 });
    pm.dispose();
    this.scene.environment = this.env.texture;

    const key = new THREE.DirectionalLight("#ffffff", 2.6);
    key.position.set(-1.7, 2.7, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 10;
    key.shadow.bias = -0.0005;
    const c = key.shadow.camera;
    c.left = c.bottom = -2.8; c.right = c.top = 2.8; c.near = 0.5; c.far = 14;
    this.scene.add(key);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ color: "#0d1b2b", opacity: 0.3 }));
    wall.position.z = -0.85; wall.receiveShadow = true;
    this.scene.add(wall);

    const m = createMaterials();
    this.tools = [question(m), ...createTools(m)];
    const fit = [0.84, 1.2, 1.12, 1.16, 1.22, 1.08, 1.02];
    this.tools.forEach((t, i) => { const g = new THREE.Group(); g.add(t); t.scale.setScalar(fit[i]); if (i === 0) t.position.y = -0.12; if (i === 6) t.position.y = -0.1; g.visible = i === 0; this.pivot.add(g); this.tools[i] = g; });
    this.scene.add(this.pivot);
    this.cam.position.set(0, 0, 7.5);

    /* draw all six once while the card is still opening, so that choosing one
       never has to wait for its materials to be built */
    this.tools.forEach((g) => { g.visible = true; });
    r.setSize(8, 8, false);
    r.render(this.scene, this.cam);
    this.tools.forEach((g, i) => { g.visible = i === 0; });
  }

  set(i: number) { this.now = i; this.since = 0; }

  render(time: number, dt: number, px: number, py: number) {
    const el = this.r.domElement, w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const s = this.r.getSize(new THREE.Vector2());
    if (s.x !== w || s.y !== h) { this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    this.since += Math.min(dt, 0.05);
    this.spin.lerp(new THREE.Vector2(px, py), 1 - Math.exp(-dt * 4));
    this.tools.forEach((g, i) => { g.visible = i === this.now; });
    const g = this.tools[this.now], k = clamp(this.since / 0.95), e = land(k);
    /* swings in from the corner it hangs out of, overshoots, settles */
    this.pivot.position.set(lerp(-1.5, 0, e), lerp(0.9, 0, e) + Math.sin(time * 1.1) * 0.035, lerp(1.2, 0, smooth(k)));
    this.pivot.rotation.set(this.spin.y * 0.3, lerp(2.4, 0, e) + this.spin.x * 0.45 + Math.sin(time * 0.7) * 0.1, lerp(-0.9, -0.16, e) + Math.sin(time * 0.9) * 0.03);
    this.pivot.scale.setScalar(Math.max(0.001, lerp(0.35, 1, e)));
    (g.children[0].userData.tick as ((n: number) => void) | undefined)?.(time);
    this.r.render(this.scene, this.cam);
  }

  dispose() {
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((x) => x.dispose()); });
    this.env.dispose(); this.r.dispose();
  }
}
