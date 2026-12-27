"use client";

import { useHud } from "../world/store";
import { cases, pages } from "@/lib/content";
import { TopChapter } from "./shared";

const LOOK = [
  { sky: "chapter--pistachio", dark: false },
  { sky: "chapter--night text-white", dark: true },
  { sky: "chapter--denim", dark: false },
  { sky: "chapter--meadow", dark: false },
];

export default function WorkPage() {
  const { step } = useHud();
  return (
    <>
      <TopChapter lines={pages.work.lines} lead={pages.work.lead} tone="chapter--dusk text-white">
        <ol className="mt-6 max-w-[27rem] border-t border-white/25 md:mt-9">
          {cases.map((c) => (
            <li key={c.id} className="border-b border-white/25">
              <a href={`#${c.id}`} className="group flex items-center justify-between gap-4 py-2.5 md:py-3.5">
                <span className="font-medium underline-offset-4 group-hover:underline">{c.title}</span>
                <span className="display shrink-0 text-[1.5rem]">{c.metric.value}</span>
              </a>
            </li>
          ))}
        </ol>
      </TopChapter>

      {cases.map((c, i) => {
        const turned = step >= i * 2 + 1;
        return (
          <article key={c.id} id={c.id} data-chapter={c.id} aria-labelledby={`${c.id}-title`} className={`chapter ${LOOK[i].sky} h-[300svh]`}>
            <div className="chapter__pin">
              <div className="shell flex h-full flex-col justify-end pb-[clamp(14px,3vh,32px)] lg:justify-center lg:pb-10">
                <div className={`sheet w-full p-4 sm:p-7 lg:max-w-[27.5rem] ${LOOK[i].dark ? "sheet--dark" : ""}`} data-turned={turned}>
                  <div>
                  <p className="text-[0.8125rem] font-medium opacity-75 sm:text-sm">{c.sector}</p>
                  <h2 id={`${c.id}-title`} className="display mt-1.5 text-[clamp(1.4rem,2.8vw,2.5rem)]">{c.title}</h2>
                  <p className="turn-figure mt-1.5 flex sm:mt-3 flex-wrap items-baseline gap-x-3">
                    <span className={`display text-[clamp(1.75rem,3.6vw,3.1rem)] ${LOOK[i].dark ? "text-primary" : "text-accent"}`}>{c.metric.value}</span>
                    <span className="font-medium">{c.metric.label}</span>
                  </p>
                  <div className="mt-2 grid text-[0.875rem] leading-normal sm:mt-3 sm:text-base sm:leading-relaxed">
                    <p className="swap-line" data-on={!turned}><strong className="font-semibold">The problem. </strong>{c.problem}</p>
                    <p className="swap-line" data-on={turned}><strong className="font-semibold">What changed. </strong>{c.change}</p>
                  </div>
                  </div>
                  <div role="table" aria-label={`${c.title}, before and after`} className="mt-2.5 sm:mt-4">
                    <div role="row" className="flip flip--head">
                      <span role="columnheader">Measure</span>
                      <span role="columnheader">Before</span>
                      <span role="columnheader" className="flip__after">After</span>
                    </div>
                    {c.comparison.map((r) => (
                      <div role="row" key={r.label} className="flip">
                        <span role="rowheader">{r.label}</span>
                        <span role="cell" className="flip__before">{r.before}</span>
                        <span role="cell" className="flip__after">{r.after}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </>
  );
}
