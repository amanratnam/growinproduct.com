"use client";

import Link from "next/link";
import Stars from "../Stars";
import StepPills from "./StepPills";
import { goTo, useHud } from "../world/store";
import { FIG, STAGE, TOOL } from "../world/timeline";
import { cases, cta, hero, reviews, services, site, stages, story } from "@/lib/content";

/* Real text over the world. Each chapter is ordinary markup in document
   order; only which step is emphasised comes from the scroll. */

/* breaks after the comma, where the sentence does */
const twoLines = (s: string) => s.split(/(?<=,) /).map((l) => <span key={l} className="block">{l} </span>);

export function HeroChapter() {
  return (
    <section id="top" data-chapter="hero" className="chapter chapter--dawn h-[150svh]">
      <div className="shell flex min-h-[calc(100svh-var(--header-h))] flex-col justify-start pt-[clamp(28px,5vh,56px)] lg:justify-center lg:pb-16 lg:pt-0">
        <h1 className="display h-hero">
          <span className="block">{hero.lines[0]}</span>
          <span className="block text-accent">{hero.lines[1]}</span>
        </h1>
        <p className="mt-5 max-w-[40ch] text-[clamp(1.0625rem,1.35vw,1.25rem)] leading-relaxed text-ink-2 md:mt-7">{hero.lead}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2 max-sm:[&_.pill]:!px-4 max-sm:[&_.pill]:!text-[0.75rem] sm:gap-3 md:mt-9">
          <Link href="/contact" className="pill pill--solid">
            Start a conversation <span className="arrow" aria-hidden>&rarr;</span>
          </Link>
          <Link href="/work" className="pill">See the work</Link>
        </div>
        <p className="mt-6 flex flex-wrap items-center gap-x-2.5 [@media(max-height:700px)]:max-sm:hidden gap-y-1 text-[0.9375rem] text-ink-2 md:mt-10">
          <Stars />
          <span><strong className="font-semibold text-ink">5.0</strong> from {reviews.length} client reviews</span>
          <span className="max-sm:hidden" aria-hidden>&middot;</span>
          <span className="max-sm:hidden">Est. {site.founded}</span>
        </p>
      </div>
    </section>
  );
}

export function BuildChapter() {
  const { stage } = useHud();
  return (
    <section id="process" data-chapter="build" className="chapter chapter--denim h-[400svh]">
      <div className="chapter__pin">
        <div className="shell flex h-full flex-col justify-end pb-[clamp(28px,7vh,72px)]">
          <div className="max-w-[30rem]">
            <h2 className="display h-section">{twoLines(story.build)}</h2>
            <div className="mt-5">
              <StepPills label="Process stages" items={stages.map((s) => s.name)} active={stage} onPick={(i) => goTo("build", STAGE.from + STAGE.span * (i + 0.72))} />
            </div>
            <ul className="mt-5 grid">
              {stages.map((s, i) => (
                <li key={s.name} className="swap-line text-[1.0625rem] leading-relaxed" data-on={i === stage}>
                  <span className="sr-only">{s.name}: </span>{s.line}
                  <span className="mt-1 block font-semibold">You leave with: {/^[A-Z]{2}/.test(s.output) ? s.output : s.output.charAt(0).toLowerCase() + s.output.slice(1)}.</span>
                </li>
              ))}
            </ul>
            <Link href="/process" className="alink mt-5">How each stage works</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ToolsChapter() {
  const { tool } = useHud();
  return (
    <section id="services" data-chapter="tools" className="chapter chapter--pistachio h-[430svh]">
      <div className="chapter__pin">
        <div className="shell flex h-full flex-col justify-end pb-[clamp(24px,6vh,64px)] lg:justify-center lg:pb-0">
          <div className="w-full max-w-[25rem]">
            <h2 className="display h-section">{story.tools}</h2>
            <ul className="mt-4 lg:mt-7">
              {services.map((s, i) => (
                <li key={s.id} className="tool" data-on={i === tool}>
                  <button type="button" className="tool__name" aria-expanded={i === tool} onClick={() => goTo("tools", TOOL.from + TOOL.span * (i + 0.75))}>
                    {s.title}
                  </button>
                  <div className="tool__body">
                    <div>
                      <p className="leading-relaxed text-ink-2">{s.summary}</p>
                      <p className="mt-2 text-sm leading-relaxed text-ink-2">{s.deliverables.join(" · ")}</p>
                      <Link href={`/contact?for=${s.id}`} className="alink mb-4 mt-2 text-sm">Ask about this</Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/contact" className="alink mt-4 lg:mt-6">Not sure which? Describe the problem</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ShipChapter() {
  return (
    <section data-chapter="ship" className="chapter chapter--dusk h-[190svh] text-white">
      <div className="chapter__pin">
        <div className="shell flex h-full flex-col justify-end pb-[clamp(32px,9vh,96px)]">
          <h2 className="display h-section">{story.ship.title}</h2>
          <p className="mt-4 max-w-[34ch] text-[1.0625rem] leading-relaxed">{story.ship.body}</p>
        </div>
      </div>
    </section>
  );
}

export function ImpactChapter() {
  const { figure } = useHud();
  return (
    <section id="impact" data-chapter="impact" className="chapter chapter--night h-[400svh] text-white">
      <div className="chapter__pin">
        <div className="shell flex h-full flex-col justify-between pb-[clamp(28px,7vh,72px)] pt-[clamp(20px,5vh,48px)]">
          <h2 className="display h-section">{twoLines(story.impact)}</h2>
          <div>
            <ul className="grid max-w-[26rem]">
              {cases.map((c, i) => (
                <li key={c.id} className="swap-line" data-on={i === figure}>
                  <p className="text-[1.375rem] font-semibold leading-snug"><span className="sr-only">{c.metric.value} </span>{c.metric.label}</p>
                  <p className="mt-1.5 text-white/75">{c.title} &middot; {c.sector}</p>
                  <Link href={`/work#${c.id}`} className="alink mt-3 hover:!text-white" tabIndex={i === figure ? 0 : -1}>Read the case study</Link>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex gap-1" role="group" aria-label="Results">
              {cases.map((c, i) => (
                <button key={c.id} type="button" className="dash" data-on={i === figure} aria-label={`${c.metric.value} ${c.metric.label}`} onClick={() => goTo("impact", FIG.from + FIG.span * (i + 0.2))}><span /></button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CtaChapter({ availability }: { availability: string }) {
  return (
    <section data-chapter="cta" className="chapter chapter--dawn h-[165svh]">
      <div className="chapter__pin">
        <div className="shell flex h-full flex-col justify-start pt-[clamp(28px,6vh,64px)] lg:justify-center lg:pt-0">
          <h2 className="display h-page max-w-[12ch]">{cta.title}</h2>
          <p className="mt-5 max-w-[36ch] text-[1.125rem] leading-relaxed text-ink-2 md:mt-7">{cta.body}</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 md:mt-9">
            <Link href="/contact" className="pill pill--solid">{cta.button} <span className="arrow" aria-hidden>&rarr;</span></Link>
            <p className="flex items-center gap-2.5 text-[0.9375rem] font-medium"><span className="h-2 w-2 rounded-full bg-tertiary" aria-hidden />{availability}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
