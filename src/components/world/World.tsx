"use client";

import { useEffect, useRef, useState } from "react";
import { publish, receive } from "./store";
import { SCRIPTS, type ShowName } from "./scripts";
import type { Engine, Show, Tier } from "./engine";

export type Copy = { figures?: string[]; words?: string[] };

/* Each page downloads only its own direction. */
const SHOWS: Record<ShowName, () => Promise<(e: Engine, c: Copy, intro: boolean) => Show>> = {
  home: () => import("./shows/home").then((m) => (e, c, i) => new m.HomeShow(e, { figures: c.figures ?? [], words: c.words ?? [] }, i)),
  work: () => import("./shows/work").then((m) => (e) => new m.WorkShow(e)),
  process: () => import("./shows/process").then((m) => (e) => new m.ProcessShow(e)),
  about: () => import("./shows/about").then((m) => (e) => new m.AboutShow(e)),
  contact: () => import("./shows/contact").then((m) => (e) => new m.ContactShow(e)),
};

function pickTier(): Tier {
  const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse) return "low";
  return cores >= 8 ? "high" : "mid";
}

/* The fixed canvas behind a page, and the loop that drives it. Scrolling
   stays native: nothing intercepts the wheel. The camera simply follows the
   scroll position with a little inertia of its own. */
export default function World({ show, figures, words }: { show: ShowName } & Copy) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const skip = useRef<() => void>(() => {});
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    const root = document.documentElement, script = SCRIPTS[show], query = new URLSearchParams(window.location.search);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let engine: Engine | null = null;
    let dead = false, frame = 0, last = 0, clock = 0, ready = false, hurry = false;
    let t = -1, rest = -1;
    let marks: { top: number; h: number; el: HTMLElement }[] = [];
    let ptr = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };

    /* ---- opening scene: the page's own type, hung on the laptop ---- */
    let intro = root.dataset.intro === "wait" && !calm && window.scrollY < 10;
    let hung: { el: HTMLElement; x: number; y: number }[] = [];
    const hang = () => {
      hung = [document.querySelector<HTMLElement>(".site-bar"), document.querySelector<HTMLElement>("[data-chapter] > *")].filter((e): e is HTMLElement => !!e).map((el) => {
        el.style.transform = "none";
        const r = el.getBoundingClientRect();
        el.style.transformOrigin = `${-r.left}px ${-r.top}px`;
        return { el, x: r.left, y: r.top };
      });
    };
    const place = (matrix: string, alpha: number) => {
      for (const { el, x, y } of hung) { el.style.transform = `translate(${-x}px,${-y}px) ${matrix} translate(${x}px,${y}px)`; el.style.transformOrigin = "0 0"; el.style.opacity = alpha.toFixed(3); }
    };
    const endIntro = () => {
      intro = false;
      for (const { el } of hung) for (const p of ["transform", "transform-origin", "opacity"]) el.style.removeProperty(p);
      hung = [];
      delete root.dataset.intro;
      setOpening(false);
    };
    if (!intro) delete root.dataset.intro;

    const measure = () => {
      const bar = parseFloat(getComputedStyle(root).getPropertyValue("--header-h")) || 0;
      marks = Array.from(document.querySelectorAll<HTMLElement>("[data-chapter]")).map((e) => {
        const r = e.getBoundingClientRect();
        return { top: r.top + window.scrollY - bar, h: r.height, el: e.firstElementChild as HTMLElement };
      });
    };
    const readT = () => {
      const y = window.scrollY;
      for (let i = marks.length - 1; i >= 0; i--) if (y >= marks[i].top) return i + Math.min(0.999, (y - marks[i].top) / marks[i].h);
      return 0;
    };
    /* Copy bows out as its chapter unpins and arrives as the next one pins, so
       two headlines never share the screen and the change of world gets the
       frame to itself. Never applied to the element that holds focus. */
    const fadeCopy = () => {
      const y = window.scrollY, vh = window.innerHeight;
      marks.forEach((m, i) => {
        if (m.el.dataset.steady !== undefined) return;
        const out = i === 0 ? y / (vh * 0.2) - 0.1 : (y - (m.top + m.h - vh)) / (vh * 0.16);
        const inn = i === 0 ? 0 : (m.top - y) / (vh * 0.42);
        const o = 1 - Math.min(1, Math.max(0, i === marks.length - 1 ? 0 : out, inn));
        const s = o.toFixed(2);
        if (m.el.style.opacity !== s) m.el.style.opacity = m.el.contains(document.activeElement) ? "1" : s;
      });
    };
    const size = () => {
      if (dead || !wrap.current) return;
      if (intro) hang();
      measure();
      const b = wrap.current.getBoundingClientRect();
      engine?.resize(b.width, b.height);
    };

    const tick = (now: number) => {
      if (dead) return;
      frame = requestAnimationFrame(tick);
      const raw = (now - last) / 1000;
      const dt = Math.min(0.05, raw);
      last = now;
      if (document.hidden) return;
      /* sent somewhere else on the page (a link, the keyboard): the opening yields */
      if (intro && window.scrollY > 24) { if (engine) engine.drop(); endIntro(); }
      let goal = readT();
      if (calm) {
        const r = script.rests.reduce((a, b) => (Math.abs(b - goal) < Math.abs(a - goal) ? b : a));
        if (r !== rest) { rest = r; wrap.current?.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 }); }
        goal = t = r;
      } else {
        clock += dt;
        /* follow with inertia; long jumps catch up faster */
        const d = goal - t;
        t = t < 0 ? goal : t + d * (1 - Math.exp(-dt * (6 + Math.min(6, Math.abs(d) * 6))));
        if (Math.abs(goal - t) < 1e-4) t = goal;
      }
      const hud = script.hud(t);
      publish(hud);
      if (!intro) fadeCopy();
      if (process.env.NODE_ENV !== "production" && wrap.current) wrap.current.dataset.t = t.toFixed(3);
      if (root.dataset.tone !== hud.tone) root.dataset.tone = hud.tone;
      cur.x += (ptr.x - cur.x) * (1 - Math.exp(-dt * 3));
      cur.y += (ptr.y - cur.y) * (1 - Math.exp(-dt * 3));
      if (engine && ready) {
        engine.render(t, calm ? 4 : clock, raw, calm ? 0 : cur.x, calm ? 0 : cur.y, hurry);
        if (intro) { if (engine.overlay) place(engine.overlay.matrix, engine.overlay.alpha); else endIntro(); }
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") ptr = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
    };
    const rush = () => { hurry = true; };
    /* a tap on the scene, not on anything that does something else */
    const onTap = (e: MouseEvent) => { if (!intro && !(e.target as Element).closest?.("a,button,input,label,select,textarea,summary")) engine?.show.signal?.("tap"); };
    const ro = new ResizeObserver(size);
    ro.observe(document.body);
    ro.observe(wrap.current!);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("click", onTap);
    for (const e of ["wheel", "touchmove", "keydown"]) window.addEventListener(e, rush, { passive: true });
    measure();
    frame = requestAnimationFrame((n) => { last = n; tick(n); });

    /* no canvas in time, or none at all: the page is whole without it */
    const patience = window.setTimeout(() => { if (!ready && intro) endIntro(); }, 12000);
    Promise.all([import("./engine"), SHOWS[show]()]).then(async ([{ Engine }, make]) => {
      if (dead) return;
      try {
        engine = new Engine(canvas.current!, (query.get("tier") as Tier | null) ?? pickTier());
        engine.show = make(engine, { figures, words }, intro);
      } catch {
        if (intro) endIntro();
        return; /* no WebGL: the sections keep their own backgrounds */
      }
      await engine.show.ready?.catch(() => { if (engine) engine.drop(); if (intro) endIntro(); });
      if (dead) return;
      receive((n, v) => engine?.show.signal?.(n, v));
      size();
      await engine.warm(readT());
      if (dead) return;
      if (!intro) engine.drop();
      const hold = query.get("intro");
      if (hold && engine.show.intro) (engine.show.intro as unknown as { seek(n: number): void }).seek(+hold);
      ready = true;
      hurry = false;
      root.classList.add("world-on");
      if (intro) {
        root.dataset.intro = "play";
        setOpening(true);
        skip.current = () => {
          wrap.current?.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }], { duration: 700, easing: "ease-in-out" });
          window.setTimeout(() => { if (engine) engine.drop(); }, 330);
        };
      }
    });

    return () => {
      dead = true;
      window.clearTimeout(patience);
      if (intro) endIntro();
      marks.forEach((m) => m.el?.style.removeProperty("opacity"));
      cancelAnimationFrame(frame);
      ro.disconnect();
      receive(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("click", onTap);
      for (const e of ["wheel", "touchmove", "keydown"]) window.removeEventListener(e, rush);
      root.classList.remove("world-on");
      delete root.dataset.tone;
      engine?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div ref={wrap} className="world" aria-hidden>
        <canvas ref={canvas} className="h-full w-full" />
      </div>
      {opening && (
        <button type="button" className="intro-skip" onClick={() => skip.current()}>
          Skip intro
        </button>
      )}
    </>
  );
}
