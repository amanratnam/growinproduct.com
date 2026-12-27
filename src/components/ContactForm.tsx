"use client";

import { useEffect, useRef, useState } from "react";
import ServiceIcon from "./ServiceIcon";
import { signal } from "./world/store";
import type { ToolStage } from "./world/toolStage";
import { contact, services, site, unsure, type Service } from "@/lib/content";

type Status = "idle" | "sending" | "sent" | "error";

/* The form opens on "Not sure yet": an honest default that can be sent as it
   is, rather than a service nobody chose. */
const options: readonly Service[] = [unsure, ...services];

/* One tint per option, all mixed from pistachio and iced denim and all light
   enough for navy text. */
const TINT = ["#B9C255", "#5798D7", "#D3DA8C", "#8DBDEB", "#A9B647", "#74ADE3", "#C6CE6B"];
const COVER = 560; // ms for the white panel to slide across

/* The card. Picking a service slides the form's panel over the coloured one,
   swaps what's underneath while nobody can see it, and slides back. The form
   itself never moves, so nothing typed is ever disturbed. */
export default function ContactForm() {
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [picked, setPicked] = useState(0);
  const [shown, setShown] = useState(0);
  const [cover, setCover] = useState(false);
  const [done, setDone] = useState([false, false, false, false]);
  const start = useRef(0);
  const rail = useRef<HTMLFieldSetElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ToolStage | null>(null);
  const timers = useRef<number[]>([]);

  /* arriving from a particular service ("Ask about this") */
  useEffect(() => {
    const i = options.findIndex((o) => o.id === new URLSearchParams(window.location.search).get("for"));
    if (i < 1) return;
    start.current = i;
    setPicked(i);
    setShown(i);
    signal("service", i - 1);
  }, []);

  useEffect(() => {
    let dead = false, frame = 0, last = performance.now(), px = 0, py = 0, seen = true;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move = (e: PointerEvent) => { px = (e.clientX / window.innerWidth) * 2 - 1; py = (e.clientY / window.innerHeight) * 2 - 1; };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    import("./world/toolStage").then(({ ToolStage }) => {
      if (dead || !canvas.current) return;
      try { stage.current = new ToolStage(canvas.current); } catch { return; }
      io.observe(canvas.current);
      const tick = (n: number) => {
        frame = requestAnimationFrame(tick);
        const dt = (n - last) / 1000;
        last = n;
        if (seen && !document.hidden) stage.current?.render(calm ? 1 : n / 1000, calm ? 1 : dt, calm ? 0 : px, calm ? 0 : py);
      };
      /* let the card finish opening, then swing the object in */
      window.setTimeout(() => { if (!dead) { stage.current?.set(start.current); canvas.current?.setAttribute("data-on", "true"); frame = requestAnimationFrame(tick); } }, calm ? 0 : Math.max(0, 1750 - performance.now()));
    });
    window.addEventListener("pointermove", move, { passive: true });
    const pending = timers.current;
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      pending.forEach(clearTimeout);
      io.disconnect();
      window.removeEventListener("pointermove", move);
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  function pick(i: number) {
    if (i === picked) return;
    setPicked(i);
    setErrors((e) => ({ ...e, service: "" }));
    start.current = i;
    signal("service", i - 1);
    timers.current.forEach(clearTimeout);
    setCover(true);
    timers.current = [
      window.setTimeout(() => { setShown(i); stage.current?.set(i); }, COVER),
      window.setTimeout(() => setCover(false), COVER + 60),
    ];
  }

  function progress(form: HTMLFormElement) {
    const v = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value.trim();
    setDone([v("name").length > 1, v("company").length > 1, /^\S+@\S+\.\S+$/.test(v("email")), v("problem").length > 11]);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setStatus("sending");
    setErrors({});
    setMessage("");
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus("sent");
        signal("sent");
        /* on a phone the button is well below the fold; bring them to the news */
        window.scrollTo({ top: 0, behavior: "smooth" });
        form.reset();
        setDone([false, false, false, false]);
        return;
      }
      if (res.status === 422 && payload.errors) {
        setErrors(payload.errors);
        setStatus("idle");
        const first = ["name", "company", "email", "problem"].find((k) => payload.errors[k]);
        if (first) (form.elements.namedItem(first) as HTMLElement).focus();
        return;
      }
      setStatus("error");
      setMessage(payload.error || "Something went wrong. Please email directly.");
    } catch {
      setStatus("error");
      setMessage("Couldn't reach the server. Please email directly.");
    }
  }

  const s = options[shown], now = options[picked], sent = status === "sent";
  return (
    <div className="cc" style={{ "--tint": TINT[shown], "--next": TINT[picked] } as React.CSSProperties}>
      <div className="cc-body" data-sent={sent} inert={sent}>
        <fieldset ref={rail} className="cc-rail">
          <legend className="cc-ask">{contact.ask}</legend>
          {options.map((x, i) => (
            <label key={x.id} className="cc-pick" style={{ "--i": i } as React.CSSProperties}>
              <input type="radio" name="service" form="contact-form" value={x.title} checked={picked === i} onChange={() => pick(i)} className="sr-only" />
              <ServiceIcon name={x.icon} />
              <span className="cc-name">
                <span className="block font-semibold leading-tight">{x.title}</span>
                <span className="cc-need">{x.need}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="cc-card" data-card data-cover={cover}>
          <span data-perch className="cc-perch" aria-hidden />
          <div className="cc-tint">
            <span key={shown} className="cc-disc" aria-hidden />
            <div className="cc-get">
              <p className="text-sm font-medium">{shown ? "What you'd get" : "What you'll hear back"}</p>
              <ul className="mt-1.5 font-semibold leading-snug">
                {s.deliverables.map((d) => <li key={d}>{d}</li>)}
              </ul>
            </div>
            {/* four fields, four capsules: they fill as the form does */}
            <div className="cc-bars" aria-hidden>
              {done.map((d, i) => <span key={i} data-on={d} style={{ "--h": [0.62, 0.95, 0.76, 0.5][i], "--i": i } as React.CSSProperties} />)}
            </div>
          </div>
          <canvas ref={canvas} className="cc-object" aria-hidden />

          <form
            id="contact-form"
            className="cc-sheet"
            onSubmit={onSubmit}
            noValidate
            /* the creature on the corner looks at whatever you're filling in */
            onFocus={(e) => {
              const f = e.target.getBoundingClientRect(), form = e.currentTarget.getBoundingClientRect();
              signal("look-x", ((f.left + f.width / 2 - form.left) / form.width) * 2 - 1.7);
              signal("look-y", 0.5 + (f.top - form.top) / form.height);
            }}
            onBlur={() => signal("away")}
            onInput={(e) => { signal("type"); progress(e.currentTarget); }}
          >
            <div className="cc-reel" aria-live="polite">
              <p className="text-sm font-medium text-muted">{picked ? "You're asking about" : "That's fine"}</p>
              <div className="cc-window">
                <div className="cc-strip" style={{ transform: `translateY(${(-100 / options.length) * picked}%)` }}>
                  {options.map((x, i) => (
                    <div key={x.id} aria-hidden={i !== picked}>
                      <p className="display text-[clamp(1.6rem,2.7vw,2.35rem)]">{x.title}</p>
                      <p className="mt-1.5 text-[0.9375rem] leading-snug text-ink-2">{x.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="cc-fields">
              <Field label="Your name" name="name" autoComplete="name" required placeholder="Jane Doe" error={errors.name} />
              <Field label="Company" name="company" autoComplete="organization" placeholder="Optional" error={errors.company} />
              <Field label="Email" name="email" type="email" autoComplete="email" required placeholder="jane@company.com" error={errors.email} className="sm:col-span-2" />
              <div className="sm:col-span-2">
                <label htmlFor="problem" className="cc-label">What&apos;s going wrong? <Req /></label>
                <textarea id="problem" name="problem" rows={3} required placeholder={`Half-formed is fine. For example: ${now.example.charAt(0).toLowerCase()}${now.example.slice(1)}`} className="cc-field resize-none" aria-invalid={Boolean(errors.problem)} aria-describedby={errors.problem ? "problem-error" : undefined} />
                {errors.problem && <Err id="problem-error">{errors.problem}</Err>}
              </div>
            </div>
            {errors.service && <Err id="service-error">{errors.service}</Err>}

            {/* honeypot: hidden from people, irresistible to bots */}
            <div className="absolute h-0 w-0 overflow-hidden" aria-hidden>
              <label htmlFor="website">Leave this empty</label>
              <input id="website" name="website" tabIndex={-1} autoComplete="off" />
            </div>

            <div className="cc-send">
              {/* the choice, repeated where it's about to be sent */}
              <p className="flex basis-full flex-wrap items-baseline gap-x-2.5 text-[0.9375rem]">
                <span>Your enquiry: <strong className="font-semibold">{now.title}</strong></span>
                <button type="button" className="tlink text-sm" onClick={() => { rail.current?.scrollIntoView({ block: "center", behavior: "smooth" }); rail.current?.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true }); }}>Change<span className="sr-only"> what you need help with</span></button>
              </p>
              <button type="submit" className="pill pill--solid" disabled={status === "sending"}>
                {status === "sending" ? "Sending…" : <>Send enquiry <span className="arrow" aria-hidden>&rarr;</span></>}
              </button>
              <p className="text-sm text-muted">Or email <a href={`mailto:${site.email}`} className="tlink text-ink">{site.email}</a></p>
            </div>
            <p role="status" aria-live="polite" className={status === "error" ? "mt-3 text-sm font-medium text-[#a3262b]" : "sr-only"}>{message}</p>
          </form>
        </div>
      </div>

      {sent && (
        <div className="cc-sent" role="status">
          <span className="cc-voice" aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}</span>
          <p className="display mt-4 text-[clamp(2rem,5vw,4rem)]"><Typed text={contact.sent.title} from={0.55} /></p>
          <p className="cc-after mt-4 max-w-[34ch] text-[1.0625rem] leading-relaxed text-ink-2">{now === unsure ? "" : `Your ${now.title === "AI & automation" || now.title.startsWith("PRD") ? now.title : now.title.toLowerCase()} enquiry is with me. `}{contact.sent.body}</p>
          <button type="button" className="cc-after pill mt-6" onClick={() => { signal("again"); setStatus("idle"); }}>Send another</button>
        </div>
      )}
    </div>
  );
}

/* Types itself out, but is one ordinary string to a screen reader. */
export function Typed({ text, from = 0.1, each = 0.032 }: { text: string; from?: number; each?: number }) {
  let n = 0;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.split(" ").map((w, i) => (
          <span key={i} className="inline-block whitespace-pre">
            {(w + " ").split("").map((c, k) => <span key={k} className="typed" style={{ animationDelay: `${(from + n++ * each).toFixed(3)}s` }}>{c}</span>)}
          </span>
        ))}
      </span>
    </>
  );
}

const Req = () => <span className="text-accent" aria-hidden>*</span>;

function Err({ children, id }: { children: React.ReactNode; id: string }) {
  return <p id={id} className="mt-1.5 text-sm font-medium text-[#a3262b]">{children}</p>;
}

function Field({ label, name, type = "text", required = false, placeholder, error, autoComplete, className = "" }: { label: string; name: string; type?: string; required?: boolean; placeholder?: string; error?: string; autoComplete?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="cc-label">{label} {required && <Req />}</label>
      <input id={name} name={name} type={type} required={required} placeholder={placeholder} autoComplete={autoComplete} className="cc-field" aria-invalid={Boolean(error)} aria-describedby={error ? `${name}-error` : undefined} />
      {error && <Err id={`${name}-error`}>{error}</Err>}
    </div>
  );
}
