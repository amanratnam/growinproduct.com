"use client";

import StepPills from "../home/StepPills";
import { goTo, useHud } from "../world/store";
import { PROC } from "../world/scripts";
import { pages, stages } from "@/lib/content";
import { TopChapter } from "./shared";

export default function ProcessPage() {
  const { step } = useHud();
  return (
    <>
      <TopChapter lines={pages.process.lines} lead={pages.process.lead} tone="chapter--denim" />
      <section data-chapter="stages" className="chapter chapter--denim h-[560svh]" aria-label="The five stages">
        <div className="chapter__pin">
          <div className="shell flex h-full flex-col justify-end pb-[clamp(20px,5vh,56px)] lg:justify-center lg:pb-10">
            <div className="w-full max-w-[29rem]">
              <ol className="grid items-end">
                {stages.map((s, i) => (
                  <li key={s.name} className="swap-line" data-on={i === step}>
                    <h2 className="display text-[clamp(1.9rem,min(6vw,11svh),5rem)]">{s.name}</h2>
                    <p className="mt-3 text-[1.0625rem] leading-relaxed md:mt-5">{s.detail}</p>
                    <p className="mt-4 rounded-2xl bg-white px-5 py-3.5 text-ink md:mt-6">
                      <span className="block text-sm text-muted">You leave with</span>
                      <span className="mt-0.5 block font-semibold">{s.output}</span>
                    </p>
                  </li>
                ))}
              </ol>
              <div className="mt-5 md:mt-8">
                <StepPills label="Stages" items={stages.map((s) => s.name)} active={step} onPick={(i) => goTo("stages", PROC.from + PROC.span * (i + 0.3))} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
