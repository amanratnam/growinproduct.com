import type { ReactNode } from "react";

/* Opening chapter of every inner page: one headline, one line under it. */
export function TopChapter({ lines, lead, tone, children }: { lines: readonly string[]; lead: string; tone: string; children?: ReactNode }) {
  return (
    <section id="top" data-chapter="top" className={`chapter ${tone} h-[155svh]`}>
      <div className="shell flex min-h-[calc(100svh-var(--header-h))] flex-col justify-start pt-[clamp(24px,5vh,56px)] lg:justify-center lg:pb-16 lg:pt-0">
        <h1 className="display h-page">
          {lines.map((l) => <span key={l} className="block">{l}</span>)}
        </h1>
        <p className="mt-4 max-w-[38ch] text-[clamp(1.0625rem,1.35vw,1.25rem)] leading-relaxed md:mt-7">{lead}</p>
        {children}
      </div>
    </section>
  );
}
