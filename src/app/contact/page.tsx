import type { Metadata } from "next";
import ContactForm, { Typed } from "@/components/ContactForm";
import World from "@/components/world/World";
import { availability, contact, contactSteps } from "@/lib/content";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Bring the fuzzy problem. Product strategy, AI & automation or fractional product leadership — one honest conversation to start.",
};

/* The headline types itself, a wave swells behind it, and the card opens out
   of a pill. All of that is CSS on a two-second clock, so the form is usable
   almost at once and is simply there when motion is turned off. */
export default function ContactPage() {
  return (
    <main className="staged">
      <World show="contact" />
      <section data-chapter="contact" className="chapter chapter--dawn">
        <div data-steady className="overflow-x-clip">
          <div className="shell pb-[clamp(40px,6vw,80px)] pt-[clamp(14px,2.4vw,32px)]">
            <h1 className="display text-[clamp(2.05rem,4.4vw,3.9rem)]"><Typed text={contact.title} /></h1>

            <ContactForm />

            <ol className="mt-[clamp(32px,5vw,64px)] grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
              {contactSteps.map(([head, sub], i) => (
                <li key={head} className="border-t border-ink/25 pt-4">
                  <p className="font-semibold"><span className="display mr-2.5 text-[1.125rem] text-accent">{i + 1}</span>{head}</p>
                  <p className="mt-1 text-[0.9375rem] leading-relaxed text-ink-2">{sub}</p>
                </li>
              ))}
            </ol>
            <p className="mt-8 flex items-center gap-2.5 text-[0.9375rem] font-medium">
              <span className="h-2 w-2 shrink-0 rounded-full bg-tertiary-deep" aria-hidden />
              {availability()}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
