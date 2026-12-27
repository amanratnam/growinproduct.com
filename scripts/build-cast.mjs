/* Sculpts the site's cast and writes public/world/cast-*.bin.gz.
   Run: node scripts/build-cast.mjs

   A wardrobe rather than a set of people: bodies, garments, hair and hats are
   separate pieces on one skeleton, and the site dresses each person from it.

   The body is modelled as signed distance fields (so every form blends like
   clay), meshed per garment with surface nets, given exact normals and baked
   occlusion from the field itself, then skinned to a 17-bone skeleton. */
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const V = (x, y, z) => [x, y, z];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mix = (a, b, k) => a + (b - a) * k;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; };
const smax = (a, b, k) => -smin(-a, -b, k);
const cone = (p, a, b, ra, rb) => {
  const pa = sub(p, a), ba = sub(b, a), h = clamp((pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2));
  return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - mix(ra, rb, h);
};
const ell = (p, c, r) => {
  const q = sub(p, c), k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]), k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/* ring around axis n through c */
const ring = (p, c, n, R, r, squash = 1) => {
  const q = sub(p, c), h = q[0] * n[0] + q[1] * n[1] + q[2] * n[2], o = Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - h * h)) - R;
  return Math.hypot(o, h / squash) - r;
};
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash(i, j, k), hash(i + 1, j, k), u), L(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), L(L(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), L(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w) - 0.5;
};

/* ---- skeleton: metres, facing +z, arms at 40 degrees. Everything above the
   hips is modelled at its original height and lifted by LEG. ---- */
const LEG = 0.075;
const J = { hips: V(0, 0.68, 0), spine: V(0, 0.8, 0), chest: V(0, 0.94, 0), neck: V(0, 1.115, 0), head: V(0, 1.175, 0.005) };
const A = 40 * Math.PI / 180, ad = V(Math.cos(A), -Math.sin(A), 0);
const along = (p, d, l) => V(p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l);
J.uarmL = V(0.152, 1.055, 0); J.farmL = along(J.uarmL, ad, 0.235); J.handL = along(J.farmL, ad, 0.22);
J.thighL = V(0.082, 0.665, 0); J.shinL = V(0.088, 0.37 - LEG * 0.5, 0.008); J.footL = V(0.09, 0.075 - LEG, -0.005);
for (const k of ["uarm", "farm", "hand", "thigh", "shin", "foot"]) J[k + "R"] = V(-J[k + "L"][0], J[k + "L"][1], J[k + "L"][2]);
const BONES = ["hips", "spine", "chest", "neck", "head", "uarmL", "farmL", "handL", "uarmR", "farmR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
const tip = { hips: J.spine, spine: J.chest, chest: J.neck, neck: J.head, head: V(0, 1.5, 0), handL: along(J.handL, ad, 0.09), footL: V(0.095, 0.03 - LEG, 0.12) };
tip.uarmL = J.farmL; tip.farmL = J.handL; tip.thighL = J.shinL; tip.shinL = J.footL;
for (const k of ["uarm", "farm", "hand", "thigh", "shin", "foot"]) { const t = tip[k + "L"]; tip[k + "R"] = V(-t[0], t[1], t[2]); }

/* ---- garments. Mirrored: evaluate in |x|, with asymmetry from noise ---- */
const m = (p) => V(Math.abs(p[0]), p[1], p[2]);
const armS = (q) => (q[0] - J.uarmL[0]) * ad[0] + (q[1] - J.uarmL[1]) * ad[1];
const bump = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));

function torso(p, fat = 0) {
  let d = ell(p, V(0, 0.965, -0.002), V(0.168 + fat, 0.165, 0.118 + fat));
  return smin(d, ell(p, V(0, 0.8, 0.008), V(0.158 + fat, 0.15, 0.128 + fat)), 0.09);
}
const hemBand = (p, y, r, z, h = 0.024) => Math.max(Math.abs(ell(V(p[0], y + 0.1, p[2]), V(0, y + 0.1, 0.006), V(r, 0.24, z))) - 0.016, Math.abs(p[1] - y) - h) - 0.009;
const collar = (p, y, z, R, r, sq = 1.25) => ring(p, V(0, y, 0.004), V(0, 0.985, 0.17), R, r, sq);

/* the pin's jumper: chunky, long, blouson sleeves, a rolled roll-neck */
function turtle(p) {
  const q = m(p), s = armS(q);
  let d = smin(torso(p, 0.012), ell(p, V(0, 0.74, 0.004), V(0.172, 0.1, 0.142)), 0.06);
  let arm = cone(q, along(J.uarmL, ad, -0.02), J.farmL, 0.066, 0.071);
  arm = smin(arm, cone(q, J.farmL, along(J.handL, ad, -0.045), 0.07, 0.069), 0.03);
  arm += 0.0055 * Math.sin(s * 84 + q[2] * 26) * bump(s, 0.235, 0.05) + 0.006 * Math.sin(s * 92 + p[2] * 22) * bump(s, 0.36, 0.045);
  d = smin(d, arm, 0.06);
  d += 0.008 * noise(p[0] * 13, p[1] * 11 + 3, p[2] * 13) + 0.006 * Math.sin(p[1] * 58 + noise(p[0] * 9, 1, p[2] * 9) * 6) * bump(p[1], 0.72, 0.05) * (s < 0.05 ? 1 : 0);
  d = smin(d, ring(q, along(J.handL, ad, -0.02), ad, 0.036, 0.021, 1.5), 0.012);
  d = smin(d, hemBand(p, 0.665, 0.156, 0.127, 0.026), 0.014);
  /* rolled neck: a tall tube with its own fold hanging over it */
  const roll = Math.max(Math.abs(Math.hypot(p[0], (p[2] - 0.004) * 1.02) - 0.077 - 0.012 * Math.sin((p[1] - 1.1) * 40)) - 0.017, Math.abs(p[1] - 1.145 - p[2] * -0.12) - 0.045) - 0.01;
  return smin(d, roll, 0.014);
}
function hoodie(p) {
  const q = m(p), s = armS(q);
  let d = torso(p, 0.008);
  let arm = smin(cone(q, along(J.uarmL, ad, -0.02), J.farmL, 0.063, 0.067), cone(q, J.farmL, along(J.handL, ad, -0.035), 0.066, 0.06), 0.03);
  arm += 0.005 * Math.sin(s * 88 + q[2] * 26) * bump(s, 0.235, 0.05) + 0.005 * Math.sin(s * 100) * bump(s, 0.385, 0.035);
  d = smin(d, arm, 0.055);
  d += 0.007 * noise(p[0] * 15, p[1] * 12 + 3, p[2] * 15);
  d = Math.min(smin(d, ring(q, along(J.handL, ad, -0.022), ad, 0.038, 0.02, 1.4), 0.012), smin(d, hemBand(p, 0.68, 0.15, 0.121), 0.034));
  /* the hood, lying open on the shoulders */
  let hood = smax(ell(p, V(0, 1.105, -0.06), V(0.142, 0.075, 0.1)), -ell(p, V(0, 1.155, -0.03), V(0.098, 0.075, 0.085)), 0.02);
  d = smin(d, hood, 0.02);
  d = smin(d, collar(p, 1.1, 0, 0.078, 0.024), 0.014);
  /* pocket and cords */
  const pocket = Math.max(torso(p, 0.02), Math.abs(p[1] - 0.775) - 0.05, q[0] - 0.105 + (p[1] - 0.775) * 0.5, 0.03 - p[2]);
  d = smin(d, pocket, 0.006);
  return smin(d, cone(q, V(0.042, 1.07, 0.1), V(0.046, 0.945, 0.136), 0.0062, 0.0072), 0.003);
}
function tee(p) {
  const q = m(p), s = armS(q);
  let arm = cone(q, along(J.uarmL, ad, -0.02), J.farmL, 0.057, 0.079);
  arm = smax(arm, s - 0.13, 0.014);
  let d = smin(torso(p, 0.002), arm, 0.05);
  d += 0.005 * noise(p[0] * 13, p[1] * 11, p[2] * 13);
  d = smin(d, hemBand(p, 0.69, 0.143, 0.115, 0.014), 0.04);
  return smin(d, collar(p, 1.103, 0, 0.066, 0.0135, 1.2), 0.008);
}
const arms = (p) => { const q = m(p); return smin(cone(q, along(J.uarmL, ad, 0.04), J.farmL, 0.045, 0.037), cone(q, J.farmL, along(J.handL, ad, -0.005), 0.037, 0.027), 0.02); };
/* dungarees: a bib and straps riding on the shirt */
function bib(p) {
  const q = m(p), on = Math.abs(torso(p, 0.017)) - 0.009;
  const front = Math.max(on, Math.abs(p[1] - 0.86) - 0.13, q[0] - 0.098, 0.02 - p[2]);
  const back = Math.max(on, Math.abs(p[1] - 0.8) - 0.075, p[2] + 0.01 - (p[1] < 0.79 ? 0.2 : 0));
  const strap = Math.max(Math.abs(torso(p, 0.016)) - 0.008, Math.abs(q[0] - 0.086 + Math.max(0, p[1] - 0.98) * 0.12) - 0.019, 0.95 - p[1], q[0] - 0.13);
  const pock = Math.max(torso(p, 0.026), Math.abs(p[1] - 0.885) - 0.045, q[0] - 0.052, -p[2]);
  return Math.min(smin(front, pock, 0.004), back, strap, Math.hypot(q[0] - 0.084, p[1] - 0.975, p[2] - 0.122) - 0.012);
}
/* crossbody strap and the bag it carries */
function satchel(p) {
  const n = Math.hypot(1, 1.15), dd = (p[0] * 1.15 + (p[1] - 0.93)) / n;
  const strap = Math.max(Math.abs(turtle(p) - 0.013) - 0.0095, Math.abs(dd) - 0.021, p[0] - 0.24, 0.68 - p[1]);
  const c = V(0.212, 0.69, -0.06), b = V(Math.abs(p[0] - c[0]) - 0.03, Math.abs(p[1] - c[1]) - 0.075, Math.abs(p[2] - c[2]) - 0.1);
  const box = Math.hypot(Math.max(b[0], 0), Math.max(b[1], 0), Math.max(b[2], 0)) + Math.min(Math.max(...b), 0) - 0.022;
  const buckle = Math.max(Math.abs(turtle(p) - 0.017) - 0.012, Math.abs(dd) - 0.027, Math.abs(p[1] - 0.99) - 0.017, -p[2]) ;
  return Math.min(smin(strap, box, 0.01), buckle);
}
function joggers(p) {
  const q = m(p), foot = J.footL;
  let d = ell(p, V(0, 0.672, 0), V(0.134, 0.08, 0.108));
  let leg = cone(q, J.thighL, J.shinL, 0.082, 0.073);
  leg = smin(leg, cone(q, J.shinL, V(foot[0], foot[1] + 0.045, -0.002), 0.073, 0.064), 0.03);
  leg += 0.005 * Math.sin(q[1] * 80 + q[2] * 24) * bump(q[1], J.shinL[1], 0.05) + 0.0065 * Math.sin(q[1] * 82 + q[0] * 30) * bump(q[1], foot[1] + 0.09, 0.05);
  d = smin(d, leg, 0.045) + 0.006 * noise(p[0] * 13, p[1] * 10, p[2] * 13 + 9);
  return smin(d, ring(q, V(foot[0], foot[1] + 0.033, -0.002), V(0, 1, 0), 0.048, 0.0165, 1.6), 0.008);
}
/* the pin's cropped wide legs with a fat turn-up */
function wide(p) {
  const q = m(p), y1 = J.footL[1] + 0.13;
  let d = ell(p, V(0, 0.672, 0), V(0.137, 0.082, 0.11));
  let leg = smin(cone(q, J.thighL, V(0.094, J.shinL[1], 0.004), 0.086, 0.089), cone(q, V(0.094, J.shinL[1], 0.004), V(0.1, y1, 0), 0.089, 0.099), 0.04);
  leg = smax(leg, y1 + 0.005 - p[1], 0.01) + 0.006 * Math.sin(Math.atan2(q[2], q[0] - 0.095) * 5 + p[1] * 9) * clamp((0.5 - p[1]) * 3);
  d = smin(d, leg, 0.04) + 0.005 * noise(p[0] * 12, p[1] * 7, p[2] * 12);
  return smin(d, ring(q, V(0.1, y1 + 0.022, 0), V(0, 1, 0), 0.088, 0.0165, 1.9), 0.006);
}
const shins = (p) => { const q = m(p); return cone(q, J.shinL, V(J.footL[0], J.footL[1] + 0.0, -0.004), 0.043, 0.031); };
function shoes(p0) {
  const p = V(p0[0], p0[1] + LEG, p0[2]), q = m(p);
  let up = smin(ell(q, V(0.091, 0.058, -0.02), V(0.05, 0.05, 0.062)), ell(q, V(0.097, 0.05, 0.075), V(0.056, 0.043, 0.075)), 0.05);
  up = smin(up, cone(q, V(0.09, 0.064, -0.014), V(0.09, 0.104, -0.012), 0.047, 0.045), 0.02);
  /* tongue, and an eyestay either side of it */
  up = smin(up, cone(q, V(0.093, 0.094, 0.038), V(0.091, 0.128, 0.012), 0.024, 0.02), 0.012);
  const oval = ell(V(q[0], 0.02, q[2]), V(0.095, 0.02, 0.032), V(0.0625, 0.2, 0.128));
  const sole = smax(oval, Math.abs(p[1] - 0.021) - 0.019, 0.012);
  const cap = smax(ell(q, V(0.098, 0.05, 0.08), V(0.0585, 0.0405, 0.0755)), 0.108 - p[2], 0.004);
  up = smax(Math.min(up, cap), -(p[1] - 0.034), 0.01);
  return Math.min(up, sole);
}
function laces(p0) {
  const p = V(p0[0], p0[1] + LEG, p0[2]), q = m(p); let d = 9;
  for (let i = 0; i < 4; i++) { const z = 0.03 + i * 0.0165, y = 0.105 - i * 0.0062; d = Math.min(d, cone(q, V(0.069, y - 0.005, z), V(0.117, y - 0.005, z + (i % 2 ? 0.007 : -0.005)), 0.0044, 0.0044)); }
  for (const s of [-1, 1]) d = Math.min(d, cone(q, V(0.093, 0.111, 0.027), V(0.093 + s * 0.027, 0.112, 0.036), 0.0045, 0.0065), cone(q, V(0.093, 0.111, 0.027), V(0.093 + s * 0.017, 0.098, 0.055), 0.004, 0.0038));
  return d;
}

/* ---- heads. Sockets take a real eyeball. ---- */
function face(p) {
  const q = m(p);
  let d = ell(p, V(0, 1.352, -0.004), V(0.155, 0.16, 0.15));
  d = smin(d, ell(p, V(0, 1.27, 0.028), V(0.112, 0.092, 0.108)), 0.085);
  d = smin(d, ell(q, V(0.07, 1.282, 0.09), V(0.05, 0.043, 0.045)), 0.05);
  d = smin(d, ell(p, V(0, 1.222, 0.075), V(0.045, 0.03, 0.04)), 0.045);
  d = smin(d, ell(p, V(0, 1.31, 0.152), V(0.0225, 0.0195, 0.026)), 0.022);
  d = smax(d, -ell(q, V(0.06, 1.346, 0.152), V(0.043, 0.041, 0.034)), 0.022);
  let ear = smax(ell(q, V(0.156, 1.325, -0.004), V(0.022, 0.044, 0.032)), -ell(q, V(0.178, 1.327, 0.009), V(0.015, 0.026, 0.018)), 0.012);
  d = smin(d, ear, 0.014);
  /* the mouth is drawn by the skin shader; here it only gets its volume */
  d = smin(d, ell(p, V(0, 1.258, 0.118), V(0.058, 0.034, 0.033)), 0.03);
  return smin(d, cone(p, V(0, 1.05, -0.004), V(0, 1.2, 0), 0.05, 0.052), 0.03);
}
function hands(p) {
  const q = m(p), o = J.handL, n = V(-ad[1], ad[0], 0);
  const at = (l, w, u) => V(o[0] + ad[0] * l + n[0] * u, o[1] + ad[1] * l + n[1] * u, w);
  let d = cone(q, at(-0.03, 0, 0), at(0.012, 0, 0), 0.027, 0.03);
  d = smin(d, smin(cone(q, at(0.03, -0.017, 0), at(0.05, -0.02, 0), 0.0215, 0.0195), cone(q, at(0.03, 0.017, 0), at(0.052, 0.018, 0), 0.0215, 0.019), 0.02), 0.02);
  for (let i = 0; i < 4; i++) {
    const w = (i - 1.5) * 0.0175, L = [0.03, 0.036, 0.034, 0.026][i];
    const a = at(0.058, w, 0.002), b = at(0.058 + L * 0.62, w * 1.14, -0.006), c = at(0.058 + L * 1.05, w * 1.18, -0.022);
    d = smin(d, Math.min(cone(q, a, b, 0.0108, 0.0102), cone(q, b, c, 0.0102, 0.0092)), 0.006);
  }
  return smin(d, Math.min(cone(q, at(0.012, 0.026, -0.002), at(0.036, 0.045, -0.012), 0.013, 0.012), cone(q, at(0.036, 0.045, -0.012), at(0.058, 0.045, -0.022), 0.012, 0.0105)), 0.01);
}
const brows = (p) => { const q = m(p); return smin(cone(q, V(0.03, 1.402, 0.147), V(0.062, 1.412, 0.143), 0.0068, 0.0082), cone(q, V(0.062, 1.412, 0.143), V(0.096, 1.396, 0.121), 0.0082, 0.0045), 0.006); };

/* ---- hair: locks are tapering strands with a comb of ridges ---- */
const rnd = (i, k = 1) => hash(i * 1.37, k * 2.11, 0.5);
const scalp = (p, r = 0.012) => ell(p, V(0, 1.358, -0.008), V(0.156 + r, 0.161 + r, 0.15 + r));
function locks(p, L, k = 0.013) {
  let d = 9;
  for (const [a, b, c, ra, rb] of L) {
    if (Math.abs(p[0] - b[0]) > 0.24 || Math.abs(p[1] - b[1]) > 0.34) continue;
    const e = Math.min(cone(p, a, b, ra, ra * 0.92), cone(p, b, c, ra * 0.92, rb));
    if (e < 0.06) d = smin(d, e + 0.0022 * Math.sin((p[0] * 150 + p[2] * 130 + p[1] * 40)), k);
  }
  return d;
}
const lock = (az, el, len_, dir, r = 0.034, tipR = 0.004, lift = 0.02) => {
  const c = Math.cos(el), a = V(Math.sin(az) * c * 0.155, 1.358 + Math.sin(el) * 0.16, -0.008 + Math.cos(az) * c * 0.15), o = V(Math.sin(az) * c, Math.sin(el), Math.cos(az) * c);
  const b = V(a[0] + o[0] * lift + dir[0] * len_ * 0.5, a[1] + o[1] * lift + dir[1] * len_ * 0.5, a[2] + o[2] * lift + dir[2] * len_ * 0.5);
  return [a, b, V(b[0] + dir[0] * len_ * 0.62, b[1] + dir[1] * len_ * 0.62 - 0.012, b[2] + dir[2] * len_ * 0.62), r, tipR];
};
/* messy fringe pushed out from under a beanie worn far back */
const MESSY = [];
for (let i = 0; i < 9; i++) MESSY.push(lock(-1.05 + i * 0.27, 0.62 + 0.12 * rnd(i, 3), 0.115 + 0.04 * rnd(i, 5), V(-0.55 + rnd(i, 7) * 0.5, -0.32 - rnd(i, 8) * 0.35, 0.62), 0.032, 0.004, 0.03));
for (let i = 0; i < 6; i++) MESSY.push(lock(-0.75 + i * 0.3, 0.86, 0.1 + rnd(i, 9) * 0.05, V(-0.8 + i * 0.2, 0.25 + rnd(i, 6) * 0.5, 0.5), 0.028, 0.002, 0.026));
for (const s of [-1, 1]) for (let i = 0; i < 4; i++) MESSY.push(lock(s * (1.25 + i * 0.32), 0.22 - i * 0.08, 0.1, V(s * 0.28, -0.75, 0.25 - i * 0.2), 0.03, 0.005, 0.014));
const hairMessy = (p) => smin(smax(scalp(p), smax(p[2] * 0.8 - (p[1] - 1.42) * 0.9 - 0.06, 1.235 - p[1], 0.03), 0.02), locks(p, MESSY), 0.018);

/* long hair that falls over one shoulder */
const LONG = [];
for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
  const az = s * (0.82 + i * 0.3), x = Math.sin(az), z = Math.cos(az), fwd = i < 3 ? 1 : 0;
  LONG.push([V(x * 0.152, 1.42, z * 0.148 - 0.008), V(x * 0.186, 1.25, z * 0.165 + 0.004), V(x * (0.188 - fwd * 0.03), 1.08 - rnd(i, s + 3) * 0.03, z * 0.17 + 0.012), 0.036, 0.034]);
  LONG.push([V(x * (0.188 - fwd * 0.03), 1.09, z * 0.17 + 0.012), V(x * 0.17 + s * 0.01, 1.0, z * 0.165 + fwd * 0.045), V(x * 0.14, 0.9 - rnd(i, s + 8) * 0.05, z * 0.155 + fwd * 0.06), 0.034, 0.007]);
}
for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, k = i % 3; LONG.push([V(s * 0.012, 1.505, 0.085), V(s * (0.075 + k * 0.012), 1.455 - k * 0.012, 0.128 - k * 0.014), V(s * (0.142 + k * 0.006), 1.36 - k * 0.03, 0.082 - k * 0.018), 0.026, 0.014]); }
const hairLong = (p) => smin(smax(scalp(p, 0.014), smax(p[2] * 0.8 - (p[1] - 1.415) * 0.9 - 0.05, 1.2 - p[1], 0.03), 0.02), locks(p, LONG, 0.02), 0.02);

const QUIFF = [];
/* rises off the hairline, rolls back and to one side */
for (let i = 0; i < 11; i++) { const c = 1 - Math.abs(i - 4.4) / 7; QUIFF.push(lock(-0.95 + i * 0.19, 0.76, 0.1 + 0.1 * c, V(0.42, 0.5 + 0.4 * c, 0.42 - rnd(i, 5) * 0.25), 0.036, 0.004, 0.022)); }
for (let i = 0; i < 10; i++) { const c = 1 - Math.abs(i - 4.5) / 8; QUIFF.push(lock(-1.4 + i * 0.3, 1.05, 0.09 + 0.09 * c, V(0.4, 0.5 + 0.3 * c, -0.22), 0.04, 0.006, 0.02)); }
for (const s of [-1, 1]) for (let i = 0; i < 3; i++) QUIFF.push(lock(s * (1.3 + i * 0.3), 0.55, 0.09, V(s * 0.1, 0.25, -0.75), 0.03, 0.006, 0.01));
const hairQuiff = (p) => smin(smax(scalp(p, 0.016), smax(p[2] * 0.8 - (p[1] - 1.43) * 0.9 - 0.055, 1.25 - p[1], 0.03), 0.02), locks(p, QUIFF, 0.02), 0.024);

/* a sleek bob with a straight fringe, and the band that holds it */
function hairBob(p) {
  const q = m(p), shell = Math.abs(ell(p, V(0, 1.34, -0.014), V(0.19, 0.195, 0.178)) + 0.012) - 0.017 + 0.0024 * Math.sin(Math.atan2(p[0], p[2]) * 46);
  const open = smax(p[1] - 1.425 + q[0] * 0.12, q[0] - 0.108, 0.02);
  let d = smax(shell, 1.19 - p[1] - p[2] * 0.12, 0.02);
  d = p[2] > 0 ? smax(d, -smax(open, -p[2], 0.01), 0.018) : d;
  return smin(d, smax(scalp(p, 0.02), smax(1.42 - p[1], -1, 0.01), 0.02), 0.03);
}
const headband = (p) => { const y = 1.43, a = V(0, 0.86, -0.42); const h = (p[1] - y) * a[1] + (p[2] - 0.03) * a[2]; return Math.max(Math.abs(ell(p, V(0, 1.345, -0.014), V(0.196, 0.201, 0.184))) - 0.0085, Math.abs(h) - 0.02) - 0.004; };

const CURLS = (() => {
  const out = [], n = 150;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 1.62, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 0.3 && y < 0.5) continue;
    if (Math.abs(x) > 0.72 && y < 0.12 && z > -0.28) continue;
    const lift = 0.03 + 0.036 * hash(i, 2, 3) + (y > 0.55 ? 0.02 : 0);
    out.push([x * (0.157 + lift), 1.36 + y * (0.158 + lift), -0.008 + z * (0.152 + lift), 0.036 + 0.02 * hash(i, 7, 1)]);
  }
  for (let i = 0; i < 7; i++) out.push([-0.1 + i * 0.034, 1.468 - Math.abs(i - 4) * 0.009, 0.116 - Math.abs(i - 3) * 0.012, 0.034]);
  return out;
})();
function hairCurly(p) {
  let d = smax(ell(p, V(0, 1.362, -0.014), V(0.172, 0.176, 0.162)), smax(p[2] * 0.75 - (p[1] - 1.41) * 0.9 - 0.045, 1.21 - p[1], 0.03), 0.03);
  for (const c of CURLS) { const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], r = Math.sqrt(x * x + y * y + z * z); if (r < 0.12) d = smin(d, r - c[3] - 0.0032 * Math.sin(Math.atan2(y, x) * 3 + z * 120 + c[3] * 900), 0.016); }
  return d;
}
const hairShort = (p) => smax(scalp(p, 0.013) + 0.002 * Math.sin(p[0] * 150 + p[1] * 90), smax(p[2] * 0.8 - (p[1] - 1.43) * 0.9 - 0.055, 1.245 - p[1], 0.03), 0.015);
/* a grandfather's horseshoe of white fluff */
function hairOld(p) {
  let d = 9;
  for (let i = 0; i < 26; i++) { const a = Math.PI * (0.32 + (i / 25) * 1.36), y = 1.33 + 0.045 * Math.sin(i * 2.4), R = 0.166; d = smin(d, Math.hypot(p[0] - Math.sin(a) * R, p[1] - y, p[2] + 0.008 - Math.cos(a) * R * 0.95) - 0.036 - 0.004 * Math.sin(p[1] * 160 + p[0] * 90), 0.016); }
  return d;
}
function beardOf(full) {
  return (p) => {
    const q = m(p), base = face(p) - (full ? 0.022 : 0.014), rough = 0.0024 * Math.sin(p[0] * 120 + p[1] * 50) * Math.sin(p[1] * 95 + p[2] * 70);
    /* up the jaw to the ears, clear of the lips and cheeks */
    let d = smax(base + rough, smax(p[1] - (1.25 + q[0] * 0.42), Math.max(0.012 - p[2], 1.165 - p[1], q[0] - 0.143), 0.016), 0.018);
    if (full) d = smin(d, ell(p, V(0, 1.175, 0.085), V(0.082, 0.055, 0.052)) + rough, 0.035);
    d = smax(d, -ell(p, V(0, 1.254, 0.16), V(0.055, 0.031, 0.07)), 0.01);
    return smin(d, smin(cone(q, V(0.006, 1.2865, 0.158), V(0.036, 1.281, 0.15), 0.0125, 0.0115), cone(q, V(0.036, 1.281, 0.15), V(0.066, 1.262, 0.128), 0.0115, 0.005), 0.008) + rough * 0.4, 0.008);
  };
}

/* ---- hats ---- */
function beanie(p, tilt, back, pom) {
  const z = p[2] + back, rim = p[1] - (1.415 + z * tilt), dome = ell(p, V(0, 1.4, -0.014 - back * 0.5), V(0.183, 0.176, 0.176));
  let d = smax(Math.abs(dome + 0.006) - 0.013, -rim, 0.01);
  const band = Math.max(Math.abs(ell(p, V(0, 1.4, -0.014 - back * 0.5), V(0.193, 0.19, 0.186))) - 0.012, Math.abs(rim - 0.012) - 0.027) - 0.007;
  d = smin(d, band, 0.006);
  if (pom) { const r = Math.hypot(p[0], p[1] - 1.622, p[2] + 0.026); d = Math.min(d, r - 0.056 - 0.0075 * noise(p[0] * 75, p[1] * 75, p[2] * 75) - 0.004 * Math.sin(p[0] * 210) * Math.sin(p[1] * 190) * Math.sin(p[2] * 200)); }
  return d;
}
const hatBack = (p) => beanie(p, 0.62, 0.052, false), hatPom = (p) => beanie(p, 0.12, 0, true), hatLow = (p) => beanie(p, 0.12, 0, false);
function sunhat(p) {
  const r = Math.hypot(p[0], p[2] + 0.012), crown = smax(Math.abs(ell(V(p[0], Math.min(p[1], 1.5), p[2]), V(0, 1.43, -0.012), V(0.182, 0.3, 0.175))) - 0.009, Math.abs(p[1] - 1.49) - 0.062, 0.012);
  const top = smax(r - 0.165, Math.abs(p[1] - 1.55 + r * r * 0.6) - 0.009, 0.012);
  const brim = smax(Math.abs(p[1] - 1.432 + (r - 0.17) * 0.18 + 0.012 * Math.sin(Math.atan2(p[0], p[2]) * 2)) - 0.008, Math.abs(r - 0.235) - 0.066, 0.01);
  return smin(smin(crown, top, 0.03), brim, 0.014);
}
const hatRibbon = (p) => Math.max(Math.abs(ell(V(p[0], 1.43, p[2]), V(0, 1.43, -0.012), V(0.186, 0.3, 0.179))) - 0.007, Math.abs(p[1] - 1.458) - 0.017) - 0.002;

/* occlusion is baked against the body only, which is what mostly shades cloth */
const all = (p) => Math.min(torso(p, 0.01), joggers(p), shoes(p), face(p), hands(p));

/* ---- surface nets ---- */
function mesh(f, lo, hi, s) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / s) + 2), at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const g = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) g[at(i, j, k)] = f(V(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s));
  const id = new Int32Array(g.length).fill(-1), P = [], I = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = []; let mask = 0;
    for (let q = 0; q < 8; q++) { const v = g[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; c.push(v); if (v < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, w = 0;
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) {
      const t = c[a] / (c[a] - c[b]);
      x += mix(a & 1, b & 1, t); y += mix((a >> 1) & 1, (b >> 1) & 1, t); z += mix(a >> 2, b >> 2, t); w++;
    }
    let p = V(lo[0] + (i + x / w) * s, lo[1] + (j + y / w) * s, lo[2] + (k + z / w) * s);
    /* pull each vertex onto the true surface */
    for (let r = 0; r < 2; r++) { const N = grad(f, p), d = clamp(f(p), -s * 0.5, s * 0.5); p = V(p[0] - N[0] * d, p[1] - N[1] * d, p[2] - N[2] * d); }
    id[at(i, j, k)] = P.length; P.push(p);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const v = g[at(i, j, k)] < 0;
    const quad = (o, a, b, c, d) => { if ((g[o] < 0) === v) return; const q = [a, b, c, d].map((e) => id[e]); if (q.some((e) => e < 0)) return; if (v) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]); };
    quad(at(i + 1, j, k), at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k));
    quad(at(i, j + 1, k), at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1));
    quad(at(i, j, k + 1), at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k));
  }
  return { P, I };
}
function grad(f, p, e = 0.0015) {
  const g = V(f(V(p[0] + e, p[1], p[2])) - f(V(p[0] - e, p[1], p[2])), f(V(p[0], p[1] + e, p[2])) - f(V(p[0], p[1] - e, p[2])), f(V(p[0], p[1], p[2] + e)) - f(V(p[0], p[1], p[2] - e)));
  const l = len(g) || 1; return V(g[0] / l, g[1] / l, g[2] / l);
}
const occl = (p, n) => { let o = 0, w = 1; for (let i = 1; i <= 6; i++) { const h = 0.008 * i * (1 + i * 0.35); o += w * Math.max(0, h - all(V(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h))) / h; w *= 0.8; } return clamp(1 - o * 0.3); };

/* ---- weights: distance to each allowed bone, sharpened ---- */
const segD = (p, a, b) => cone(p, a, b, 0, 0);
function weights(p, bones, pow) {
  const w = bones.map((b) => [BONES.indexOf(b), 1 / Math.pow(segD(p, J[b], tip[b]) + 0.012, pow)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = w.reduce((a, b) => a + b[1], 0); while (w.length < 4) w.push([0, 0]);
  return w.map(([i, v]) => [i, v / s]);
}
const side = (p, ...b) => b.map((k) => k + (p[0] >= 0 ? "L" : "R"));

const upper = (p) => {
  const w = weights(p, ["hips", "spine", "chest", ...side(p, "uarm", "farm")], 5);
  /* the hem rides over a lifted thigh instead of being pierced by it */
  const k = clamp((0.76 - p[1]) / 0.07) * clamp(Math.abs(p[0]) / 0.05) * (Math.abs(p[0]) < 0.2 ? 0.5 : 0);
  if (k <= 0) return w;
  return [...w.slice(0, 3).map(([b, v]) => [b, (v * (1 - k)) / (w[0][1] + w[1][1] + w[2][1])]), [BONES.indexOf("thigh" + (p[0] >= 0 ? "L" : "R")), k]];
};
const lower = (p) => {
  const w = weights(p, ["hips", ...side(p, "thigh", "shin")], 5), k = clamp((p[1] - 0.52) / 0.09);
  return w.map(([b, v]) => (b === 0 ? [b, v + (1 - v) * k] : [b, v * (1 - k)]));
};
const onHead = () => [[4, 1], [0, 0], [0, 0], [0, 0]];
/* long hair hangs from the head but rests on the chest */
const hang = (p) => { const k = clamp((1.2 - p[1]) / 0.16) * 0.85; return [[4, 1 - k], [2, k], [0, 0], [0, 0]]; };
const B = (r, y0, y1, z0, z1) => [[-r, y0, z0], [r, y1, z1]];
const HB = B(0.29, 1.12, 1.66, -0.29, 0.29);
const PIECES = {
  turtle: [turtle, ...B(0.63, 0.6, 1.24, -0.2, 0.2), 0.0125, upper],
  hoodie: [hoodie, ...B(0.63, 0.62, 1.22, -0.21, 0.2), 0.0125, upper],
  tee: [tee, ...B(0.36, 0.64, 1.15, -0.18, 0.18), 0.012, upper],
  arms: [arms, ...B(0.56, 0.7, 1.09, -0.06, 0.06), 0.0095, upper],
  bib: [bib, ...B(0.22, 0.68, 1.17, -0.19, 0.2), 0.0088, upper],
  satchel: [satchel, ...B(0.3, 0.58, 1.17, -0.22, 0.2), 0.0092, (p) => weights(p, ["hips", "spine", "chest"], 4)],
  joggers: [joggers, ...B(0.2, -0.03, 0.79, -0.16, 0.16), 0.0135, lower],
  wide: [wide, ...B(0.24, 0.09, 0.79, -0.16, 0.16), 0.0135, lower],
  shins: [shins, ...B(0.16, -0.05, 0.4, -0.06, 0.07), 0.0095, (p) => weights(p, side(p, "shin"), 1)],
  shoes: [shoes, ...B(0.18, -0.1, 0.085, -0.12, 0.18), 0.0078, (p) => weights(p, side(p, "foot"), 1)],
  laces: [laces, ...B(0.14, 0.0, 0.06, 0.005, 0.1), 0.0034, (p) => weights(p, side(p, "foot"), 1)],
  head: [face, ...B(0.21, 1.03, 1.54, -0.18, 0.21), 0.0084, (p) => (p[1] > 1.2 ? onHead() : weights(p, ["chest", "neck", "head"], 4))],
  hands: [hands, ...B(0.66, 0.6, 0.84, -0.09, 0.09), 0.006, (p) => weights(p, side(p, "hand"), 1)],
  brows: [brows, ...B(0.12, 1.37, 1.44, 0.09, 0.17), 0.0042, onHead],
  hairMessy: [hairMessy, ...HB, 0.0105, onHead],
  hairLong: [hairLong, ...B(0.3, 0.82, 1.66, -0.27, 0.27), 0.0122, hang],
  hairQuiff: [hairQuiff, ...B(0.29, 1.12, 1.8, -0.29, 0.29), 0.0108, onHead],
  hairBob: [hairBob, ...HB, 0.0105, onHead],
  headband: [headband, ...HB, 0.0095, onHead],
  hairCurly: [hairCurly, ...HB, 0.0108, onHead],
  hairShort: [hairShort, ...HB, 0.011, onHead],
  hairOld: [hairOld, ...HB, 0.0102, onHead],
  beard: [beardOf(false), ...B(0.2, 1.12, 1.4, -0.06, 0.22), 0.0088, onHead],
  beardFull: [beardOf(true), ...B(0.2, 1.06, 1.4, -0.06, 0.22), 0.0088, onHead],
  hatBack: [hatBack, ...HB, 0.0105, onHead],
  hatPom: [hatPom, ...B(0.29, 1.3, 1.7, -0.25, 0.25), 0.0102, onHead],
  hatLow: [hatLow, ...B(0.29, 1.3, 1.62, -0.25, 0.25), 0.0105, onHead],
  sunhat: [sunhat, ...B(0.33, 1.38, 1.58, -0.33, 0.33), 0.0098, onHead],
  hatRibbon: [hatRibbon, ...B(0.22, 1.42, 1.5, -0.22, 0.2), 0.0082, onHead],
};

/* The lead is seen close up in the opening; in the group, where a cell is
   about two pixels, everyone wears a coarser cut that looks the same. */
const LEAD = ["turtle", "satchel", "joggers", "shoes", "laces", "head", "hands", "brows", "hairMessy", "hatBack"];
const REST = Object.keys(PIECES).filter((k) => !LEAD.includes(k));
for (const [file, names, coarse] of [["lead", LEAD, 1], ["lead-lite", LEAD, 1.5], ["crowd", REST, 1.5]]) {
const head_ = { leg: LEG, bones: BONES, parent: PARENT, joints: BONES.map((b) => V(J[b][0], J[b][1] + LEG, J[b][2])), pieces: [] };
const chunks = [];
for (const name of names) {
  const [f, lo, hi, s0, wf] = PIECES[name], s = s0 * (coarse > 1 && ["head", "hands", "laces", "brows", "satchel"].includes(name) ? 1.2 : coarse);
  const { P, I } = mesh(f, lo, hi, s), nv = P.length;
  const pos = new Int16Array(nv * 3), ao = new Uint8Array(nv), si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4);
  P.forEach((p, i) => {
    const n = grad(f, p);
    for (let c = 0; c < 3; c++) pos[i * 3 + c] = Math.round(clamp((p[c] - lo[c]) / (hi[c] - lo[c])) * 16383);
    ao[i] = Math.round(occl(p, n) * 255);
    const w = wf(p); let left = 255;
    w.forEach(([b, v], k) => { const q = k === 3 ? left : Math.min(left, Math.round(v * 255)); si[i * 4 + k] = b; sw[i * 4 + k] = q; left -= q; });
    if (left > 0) sw[i * 4] += left;
  });
  /* planar + delta: about half the size once gzipped */
  const d16 = (a, st) => { const o = new Int16Array(a.length), n = a.length / st; for (let c = 0; c < st; c++) { let l = 0; for (let i = 0; i < n; i++) { const v = a[i * st + c]; o[c * n + i] = v - l; l = v; } } return o; };
  const d8 = (a, st) => { const o = new Uint8Array(a.length), n = a.length / st; for (let c = 0; c < st; c++) { let l = 0; for (let i = 0; i < n; i++) { const v = a[i * st + c]; o[c * n + i] = v - l; l = v; } } return o; };
  let l = 0; const idx = new Int32Array(I.length); I.forEach((v, i) => { idx[i] = v - l; l = v; });
  chunks.push(d16(pos, 3), d8(ao, 1), d8(si, 4), d8(sw, 4), idx);
  head_.pieces.push({ name, lo: V(lo[0], lo[1] + LEG, lo[2]), hi: V(hi[0], hi[1] + LEG, hi[2]), nv, ni: I.length });
  console.log(name.padEnd(9), nv, "verts", I.length / 3, "tris");
}
const js = Buffer.from(JSON.stringify(head_)), pre = Buffer.alloc(4); pre.writeUInt32LE(js.length);
const bin = Buffer.concat([pre, js, ...chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))]);
const gz = gzipSync(bin, { level: 9 });
writeFileSync(new URL(`../public/world/cast-${file}.bin.gz`, import.meta.url), gz);
console.log(file, "raw", (bin.length / 1024) | 0, "KB  gz", (gz.length / 1024) | 0, "KB");
}
