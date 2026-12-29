"use client";

import { useState } from "react";
import { ChevronDown, ArrowDown, ArrowUp, X } from "lucide-react";

/** The editor's field widgets, drawn on the paper surface. */

export const inputClass =
  "w-full rounded-[3px] border border-[var(--paper-rule)] bg-white px-3 py-2 text-[15px] text-[var(--paper-ink)] placeholder:text-[color-mix(in_oklch,var(--paper-soft)_70%,transparent)] focus:border-[var(--pin-ink)] focus:outline-none";

export const AMBER = "oklch(0.58 0.13 65)";
export const ERROR = "oklch(0.54 0.19 27)";

/**
 * Grey normally; amber outside the target ("worth a look", not wrong); the
 * error colour only past the hard limit a save would refuse.
 */
export function Counter({
  count,
  limit,
  target,
  unit,
}: {
  count: number;
  limit?: number;
  target?: readonly [number, number];
  unit?: string;
}) {
  const over = limit !== undefined && count > limit;
  const off = target !== undefined && count > 0 && (count < target[0] || count > target[1]);
  const color = over ? ERROR : off ? AMBER : "var(--paper-soft)";
  return (
    <span className="tabular shrink-0 text-[12px]" style={{ color }}>
      {limit !== undefined && !target ? `${count}/${limit}` : count}
      {unit ? ` ${unit}` : ""}
      {target && ` (aim for ${target[0]}–${target[1]})`}
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  help,
  counter,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: React.ReactNode;
  counter?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-[13px] font-semibold text-[var(--paper-ink)]">
          {label}
        </label>
        {counter}
      </div>
      {children}
      {help && <p className="text-[12.5px] leading-[1.45] text-[var(--paper-soft)]">{help}</p>}
    </div>
  );
}

/** A sidebar panel: a disclosure with a display-face title and one line saying what it is for. */
export function Panel({
  title,
  description,
  aside,
  defaultOpen = true,
  children,
}: {
  title: string;
  description: string;
  aside?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group border-t border-[var(--paper-rule)] py-4">
      <summary className="flex cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="font-display text-[19px] leading-tight">{title}</span>
            {aside}
          </span>
          <span className="mt-1 block text-[12.5px] leading-[1.45] text-[var(--paper-soft)]">{description}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="mt-1 size-4 shrink-0 text-[var(--paper-soft)] transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  );
}

/** A comma list, kept as typed so a trailing comma survives until the next word. */
export function CommaInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
}) {
  const [raw, setRaw] = useState(value.join(", "));
  const parse = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);
  // An import or undo changed the list from outside: show it.
  if (parse(raw).join("\u0000") !== value.join("\u0000")) {
    const next = value.join(", ");
    if (next !== raw) setRaw(next);
  }
  return (
    <input
      id={id}
      className={inputClass}
      value={raw}
      placeholder={placeholder}
      onChange={(e) => {
        setRaw(e.target.value);
        onChange(parse(e.target.value));
      }}
    />
  );
}

/** Add, remove and reorder rows, up to a maximum. */
export function RowList<T>({
  label,
  rows,
  max,
  blank,
  onChange,
  renderRow,
  addLabel,
}: {
  label: string;
  rows: T[];
  max: number;
  blank: () => T;
  onChange: (rows: T[]) => void;
  renderRow: (row: T, update: (row: T) => void, index: number) => React.ReactNode;
  addLabel: string;
}) {
  const move = (from: number, to: number) => {
    const next = [...rows];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };
  const iconButton =
    "rounded-[3px] p-1 text-[var(--paper-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--paper-ink)] disabled:opacity-30";

  return (
    <div className="space-y-2">
      <p className="text-[13px] font-semibold">{label}</p>
      {rows.length > 0 && (
        <ol className="space-y-3">
          {rows.map((row, i) => (
            <li key={i} className="border-l border-[var(--paper-rule)] pl-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="tabular text-[12px] text-[var(--paper-soft)]">{i + 1}</span>
                <span className="flex gap-0.5">
                  <button type="button" className={iconButton} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${label.toLowerCase()} ${i + 1} up`}>
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button type="button" className={iconButton} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${label.toLowerCase()} ${i + 1} down`}>
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button type="button" className={iconButton} onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}>
                    <X className="size-3.5" />
                  </button>
                </span>
              </div>
              <div className="space-y-2">
                {renderRow(row, (next) => onChange(rows.map((r, j) => (j === i ? next : r))), i)}
              </div>
            </li>
          ))}
        </ol>
      )}
      {rows.length < max ? (
        <button
          type="button"
          onClick={() => onChange([...rows, blank()])}
          className="btn text-[13px] font-medium text-[var(--pin-ink)] underline decoration-1 underline-offset-[0.2em]"
        >
          {addLabel}
        </button>
      ) : (
        <p className="text-[12.5px] text-[var(--paper-soft)]">That is the most this post can carry ({max}).</p>
      )}
    </div>
  );
}
