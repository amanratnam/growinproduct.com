import { CH, STAGE, TOOL, clamp, figureAt } from "./timeline";

/* The part of each page's direction that ordinary markup needs: whether the
   light is dark enough for white type, and which step is current. Kept free
   of three.js so it ships with the page rather than with the engine. */
export type ShowName = "home" | "work" | "process" | "about" | "contact";
export type Hud = { step: number; stage: number; tool: number; figure: number; tone: "ink" | "light" };

const within = (t: number, ...r: [number, number][]) => r.some(([a, b]) => t > a && t < b);
/* evenly spaced steps inside one pinned chapter */
export const stepIn = (t: number, chapter: number, n: number, from: number, size: number) => Math.floor(clamp((t - chapter - from) / size, 0, n - 1));

export const WORK = { cases: 4, turn: 0.4 };
export const PROC = { from: 0.03, span: 0.155 };
export const WALK = { from: 0.04, span: 0.19 };

const base: Hud = { step: 0, stage: 0, tool: 0, figure: 0, tone: "ink" };
export const SCRIPTS: Record<ShowName, { hud(t: number): Hud; rests: number[] }> = {
  home: {
    hud: (t) => ({
      step: 0,
      stage: stepIn(t, CH.build, 5, STAGE.from, STAGE.span),
      tool: stepIn(t, CH.tools, 6, TOOL.from, TOOL.span),
      figure: Math.round(figureAt(t)),
      tone: within(t, [2.98, 4.87]) ? "light" : "ink",
    }),
    rests: [0, 1.06, 1.19, 1.31, 1.44, 1.6, 2.1, 2.2, 2.32, 2.43, 2.56, 2.7, 3.42, 4.05, 4.24, 4.42, 4.6, 5.4, 6.48],
  },
  work: {
    /* step: two per case, before and after */
    hud: (t) => {
      const c = Math.floor(clamp(t - 1, 0, 3.999)), f = t - 1 - c;
      return { ...base, step: t < 1 ? 0 : c * 2 + (f > WORK.turn - 0.06 ? 1 : 0), tone: within(t, [0, 0.8], [1.86, 2.84]) ? "light" : "ink" };
    },
    rests: [0, 1.15, 1.6, 2.15, 2.6, 3.15, 3.6, 4.15, 4.6, 5.45],
  },
  process: {
    hud: (t) => ({ ...base, step: stepIn(t, 1, 5, PROC.from, PROC.span) }),
    rests: [0, 1.12, 1.27, 1.42, 1.58, 1.74, 2.45],
  },
  about: {
    hud: (t) => ({ ...base, step: stepIn(t, 2, 4, WALK.from, WALK.span), tone: within(t, [0.86, 1.86]) ? "light" : "ink" }),
    rests: [0, 1.3, 2.14, 2.33, 2.52, 2.71, 3.45],
  },
  contact: { hud: () => base, rests: [0] },
};
