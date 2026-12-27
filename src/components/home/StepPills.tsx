"use client";

/* Numbered pills; the current one opens to show its name. */
export default function StepPills({ items, active, onPick, label }: { items: string[]; active: number; onPick: (i: number) => void; label: string }) {
  return (
    <ol className="flex flex-wrap gap-2" aria-label={label}>
      {items.map((name, i) => (
        <li key={name}>
          <button type="button" className="step-pill" data-on={i === active} aria-current={i === active ? "step" : undefined} aria-label={name} onClick={() => onPick(i)}>
            <span className="tabular-nums">{i + 1}</span>
            <span className="step-pill__name" aria-hidden><span>{name}</span></span>
          </button>
        </li>
      ))}
    </ol>
  );
}
