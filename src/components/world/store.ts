import { useSyncExternalStore } from "react";
import type { Hud } from "./scripts";

/* The few facts the page copy needs to know about where the camera is.
   Changes only when a step changes, so React renders a handful of times over
   the whole scroll rather than every frame. */
const initial: Hud = { step: 0, stage: 0, tool: 0, figure: 0, tone: "ink" };
let hud = initial;
const listeners = new Set<() => void>();

export function publish(next: Hud) {
  if ((Object.keys(next) as (keyof Hud)[]).every((k) => next[k] === hud[k])) return;
  hud = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useHud = () => useSyncExternalStore(subscribe, () => hud, () => initial);

/* Things that happen on the page and matter in the scene. */
type Signal = (name: string, v?: number) => void;
let receiver: Signal | null = null;
export const receive = (r: Signal | null) => { receiver = r; };
export const signal: Signal = (name, v) => receiver?.(name, v);

/* Scroll so that chapter `c` sits `f` of the way through. */
export function goTo(c: string, f: number) {
  const el = document.querySelector<HTMLElement>(`[data-chapter="${c}"]`);
  if (!el) return;
  const r = el.getBoundingClientRect(), bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || 0;
  window.scrollTo({ top: r.top + window.scrollY - bar + r.height * f, behavior: "smooth" });
}
