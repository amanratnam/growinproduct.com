import type { ServiceIcon as Name } from "@/lib/content";

/* Line icons, one per service, all on the same 24px box and stroke. */
export default function ServiceIcon({ name }: { name: Name }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {name === "unsure" && <><circle cx="12" cy="12" r="9" /><path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.4c-.9.5-1.3 1-1.3 2M12 16.8v.1" /></>}
      {name === "strategy" && <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z" /></>}
      {name === "analysis" && <><path d="M4 20V13M8.5 20V9M13 20v-5" /><circle cx="17" cy="8" r="3.5" /><path d="M19.5 10.5L22 13" /></>}
      {name === "spec" && <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h4" /></>}
      {name === "workflow" && <><rect x="3" y="4" width="6" height="5" rx="1.2" /><rect x="15" y="15" width="6" height="5" rx="1.2" /><path d="M9 6.5h3.5a2 2 0 0 1 2 2v6.5" /></>}
      {name === "ai" && <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" /></>}
      {name === "lead" && <><path d="M12 3v4M10 5h4M8.5 10a3.5 3.5 0 0 1 7 0c0 2-1.5 3-1.5 5h-4c0-2-1.5-3-1.5-5z" /><path d="M8 15h8M7 20h10l-1-3H8z" /></>}
    </svg>
  );
}
