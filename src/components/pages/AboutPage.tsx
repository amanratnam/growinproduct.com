"use client";

import StepPills from "../home/StepPills";
import { goTo, useHud } from "../world/store";
import { WALK } from "../world/scripts";
import { about, comparison, pages, timeline } from "@/lib/content";
import { TopChapter } from "./shared";

export default function AboutPage() {
  const { step } = useHud();
  return (
    <>
      <TopChapter lines={about.title} lead={about.lead} tone="chapter--dawn" />

      <section data-chapter="versus" className="chapter chapter--dusk h-[210svh] text-white">
        <div className="chapter__pin">
          <div className="shell flex h-full flex-col justify-end pb-[clamp(14px,3vh,32px)] lg:justify-center lg:pb-10">
            <div className="sheet sheet--dark w-full p-5 sm:p-7 lg:max-w-[33rem]">
              <h2 className="display text-[clamp(1.8rem,3.6vw,3rem)]">{pages.about.versus}</h2>
              <table className="mt-4 w-full table-fixed text-left text-[0.875rem] leading-snug sm:text-[0.9375rem]">
                <caption className="sr-only">A typical agency compared with Grow In Product</caption>
                <thead>
                  <tr className="text-sm">
                    <th scope="col" className="w-[27%] pb-2 font-medium"><span className="sr-only">Question</span></th>
                    <th scope="col" className="pb-2 pr-3 font-medium text-white/70">A typical agency</th>
                    <th scope="col" className="pb-2 font-semibold">Grow In Product</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((r) => (
                    <tr key={r.label} className="border-t border-white/18 align-top">
                      <th scope="row" className="py-2.5 pr-3 font-medium text-white/70">{r.label}</th>
                      <td className="py-2.5 pr-3 text-white/70">{r.them}</td>
                      <td className="py-2.5 font-semibold">{r.us}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section data-chapter="walk" className="chapter chapter--pistachio h-[480svh]">
        <div className="chapter__pin">
          <div className="shell flex h-full flex-col justify-end pb-[clamp(20px,5vh,56px)] lg:justify-center lg:pb-10">
            <div className="w-full max-w-[25rem]">
              <h2 className="display h-section">{pages.about.walk}</h2>
              <ol className="mt-4 grid md:mt-6">
                {timeline.map((e, i) => (
                  <li key={e.title} className="swap-line" data-on={i === step}>
                    <p className="font-semibold">{e.period}</p>
                    <h3 className="mt-1 text-[1.5rem] font-semibold leading-tight tracking-tight">{e.title}</h3>
                    <p className="mt-2 text-[1.0625rem] leading-relaxed text-ink-2">{e.desc}</p>
                  </li>
                ))}
              </ol>
              <div className="pills-ink mt-5 md:mt-7">
                <StepPills label="Career" items={timeline.map((e) => e.period)} active={step} onPick={(i) => goTo("walk", WALK.from + WALK.span * (i + 0.15))} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
