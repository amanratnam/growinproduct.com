import type { WorldName } from "./palettes";

/* Scroll position is one number, t: chapter index plus how far through it.
   Everything in the world is a pure function of t, so scrubbing backwards is
   exact and no two objects can drift apart. */

export const CH = { hero: 0, build: 1, tools: 2, ship: 3, impact: 4, praise: 5, cta: 6 } as const;
export type Chapter = keyof typeof CH;

/* share of each chapter's scroll one step takes, and where the first begins */
export const STAGE = { from: 0.02, span: 0.125 };
export const TOOL = { from: 0.03, span: 0.115 };
export const FIG = { from: 0.0, span: 0.185, x0: 17, gap: 14 };
export const X_END = FIG.x0 + FIG.gap * 3;
/* where the team works, one long truck to the left of the build */
export const TEAM = -24;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const smooth = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);
export const outCubic = (k: number) => 1 - Math.pow(1 - k, 3);
export const inCubic = (k: number) => k * k * k;
/* the reference's swap curve, cubic-bezier(.76, 0, .23, 1) */
export function swap(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0, hi = 1, u = x;
  for (let i = 0; i < 14; i++) {
    const bx = 3 * (1 - u) * (1 - u) * u * 0.76 + 3 * (1 - u) * u * u * 0.23 + u * u * u;
    if (bx < x) lo = u; else hi = u;
    u = (lo + hi) / 2;
  }
  return 3 * (1 - u) * u * u + u * u * u;
}
/* lands past the mark and settles, for anything with weight */
export const land = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2));

export type Key = [t: number, v: number];
export function track(keys: Key[], t: number, ease: (k: number) => number = smooth) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], ease(span(t, keys[i - 1][0], keys[i][0])));
  return keys[keys.length - 1][1];
}

/* when each new sky pours in */
export const FLOODS: { from: number; to: number; w: WorldName }[] = [
  { from: 0.46, to: 0.98, w: "denim" },
  { from: 1.8, to: 2.12, w: "pistachio" },
  { from: 2.84, to: 3.2, w: "dusk" },
  { from: 3.5, to: 3.95, w: "night" },
  { from: 4.8, to: 5.08, w: "above" },
  { from: 5.72, to: 6.05, w: "dawn" },
];

export function worldAt(t: number): { a: WorldName; b: WorldName; k: number } {
  let a: WorldName = "dawn";
  for (const f of FLOODS) {
    if (t < f.from) return { a, b: a, k: 0 };
    if (t < f.to) return { a, b: f.w, k: (t - f.from) / (f.to - f.from) };
    a = f.w;
  }
  return { a, b: a, k: 0 };
}

/* where the glide between results has got to, 0..3 with a dwell at each */
export function figureAt(t: number) {
  const f = (t - CH.impact - FIG.from) / FIG.span;
  if (f <= 0) return 0;
  const i = Math.min(3, Math.floor(f)), k = f - i;
  return i >= 3 ? 3 : i + swap(span(k, 0.5, 1));
}

/* Camera: a target, a distance, two angles and a lens shift that keeps the
   subject clear of the copy (sx on wide screens, sy on tall ones). */
export const CAM = {
  ty: [[0, 1.5], [0.7, 1.6], [1.02, 1.75], [1.62, 2.05], [1.76, 1.35], [2.4, 1.75], [2.74, 2.35], [3.12, 1.9], [3.4, 1.4], [3.7, 1.35], [4.78, 1.6], [5.1, 41], [5.72, 41], [6.02, 2.3], [7, 2.3]] as Key[],
  dist: [[0, 12.9], [0.5, 12], [1.02, 11.4], [1.62, 12.2], [1.78, 9.6], [2.05, 11], [2.4, 11.8], [2.74, 15], [3.12, 14], [3.42, 13], [3.95, 12.2], [4.78, 12.6], [5.1, 38], [5.72, 35], [6.04, 15.5], [6.45, 14.6]] as Key[],
  az: [[0, 7], [0.6, -4], [1.02, -26], [1.7, 20], [2.4, -8], [2.8, -24], [3.4, -34], [3.95, 0], [4.78, 4], [5.1, 16], [5.72, 22], [6.05, -22], [6.5, -14]] as Key[],
  el: [[0, 5], [0.7, 8], [1.02, 8], [1.7, 13], [2.05, 7], [2.4, 9], [2.76, 19], [3.12, 15], [3.34, 5], [3.5, 3.5], [3.95, 3.5], [4.78, 3.5], [5.1, 1], [5.72, 2], [6.05, 12], [6.5, 9]] as Key[],
  sx: [[0, 0.215], [0.8, 0.12], [1.03, 0.14], [1.75, 0.17], [2.05, 0.165], [2.72, 0.17], [3.3, 0.17], [3.95, 0.12], [4.78, 0.12], [5.08, 0.2], [5.72, 0.2], [6.05, 0.18]] as Key[],
  syWide: [[4.8, 0], [5.08, 0.265], [5.72, 0.265], [6.04, 0]] as Key[],
  sy: [[0, -0.31], [0.8, -0.05], [1.03, 0.1], [2.05, 0.17], [2.75, 0.19], [3.3, 0.12], [3.95, 0.12], [4.78, 0.12], [5.08, 0.31], [5.72, 0.31], [6.05, -0.24]] as Key[],
};
