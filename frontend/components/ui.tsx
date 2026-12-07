"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { motion, useSpotlight } from "./motion";

type Tone = "red" | "blue" | "acid" | "amber" | "violet" | "mute";

export const toneText: Record<Tone, string> = {
  red: "text-red", blue: "text-blue", acid: "text-acid", amber: "text-amber", violet: "text-violet", mute: "text-mute",
};
const toneBg: Record<Tone, string> = {
  red: "bg-red", blue: "bg-blue", acid: "bg-acid", amber: "bg-amber", violet: "bg-violet", mute: "bg-mute",
};

export const mechTone = (m: 0 | 1): Tone => (m === 0 ? "red" : "blue");
export const mechName = (m: 0 | 1) => (m === 0 ? "Red Team" : "Blue Team");

/** Hairline panel with a numbered wide-caps title bar. */
export function Frame({
  title, tick = "mute", right, children, className = "", bodyClass = "", id,
}: { title?: ReactNode; tick?: Tone; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; id?: string }) {
  const ref = useSpotlight<HTMLElement>();
  return (
    <section ref={ref} id={id} className={`frame spot flex min-w-0 flex-col ${className}`}>
      {title !== undefined && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-2.5 sm:px-5">
          <h2 className="wide flex items-center gap-2.5 text-[12.5px] font-semibold text-ink">
            {(tick === "red" || tick === "blue") && <span aria-hidden className={`h-2.5 w-2.5 ${toneBg[tick]}`} />}
            {title}
          </h2>
          {right}
        </header>
      )}
      <div className={`min-w-0 flex-1 ${bodyClass}`}>{children}</div>
    </section>
  );
}

/** App page header: index label, condensed display title that rises out of a mask, lede and a right slot. */
export function PageHead({ title, lede, right }: { title: ReactNode; lede?: ReactNode; right?: ReactNode }) {
  return (
    <header className="grid gap-5 border-b border-line pb-6 sm:pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <div className="min-w-0">
        <h1 className="display text-[64px] text-ink sm:text-[104px] xl:text-[132px]">
          <span className="-mt-[0.06em] block overflow-hidden pt-[0.06em] pb-[0.04em]">
            <motion.span className="block" initial={{ y: "105%" }} animate={{ y: "0%" }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>{title}</motion.span>
          </span>
        </h1>
        {lede && (
          <motion.p className="mt-4 max-w-2xl text-[15.5px] leading-relaxed text-mute text-pretty" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}>{lede}</motion.p>
        )}
      </div>
      {right && <motion.div className="min-w-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.35 }}>{right}</motion.div>}
    </header>
  );
}

export function Tag({ children, tone = "mute", solid = false }: { children: ReactNode; tone?: Tone; solid?: boolean }) {
  return (
    <span
      className={`inline-flex h-5 items-center gap-1.5 border px-1.5 font-mono text-[10.5px] tracking-[0.08em] whitespace-nowrap uppercase ${
        solid ? `${toneBg[tone]} border-transparent text-bg` : `border-current/40 ${toneText[tone]}`
      }`}
    >
      {children}
    </span>
  );
}

export function Dot({ tone, pulse = false }: { tone: Tone; pulse?: boolean }) {
  return <span aria-hidden className={`inline-block h-2 w-2 shrink-0 rounded-full ${toneBg[tone]} ${pulse ? "pulse" : ""}`} />;
}

export function Ticks({ v, tone = "mute", className = "w-20" }: { v: number; tone?: Tone; className?: string }) {
  const c = { red: "var(--color-red)", blue: "var(--color-blue)", acid: "var(--color-acid)", amber: "var(--color-amber)", violet: "var(--color-violet)", mute: "var(--color-ink)" }[tone];
  return <div className={`ticks ${className}`} style={{ ["--v" as string]: Math.max(0, Math.min(1, v)), ["--c" as string]: c }} role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={Number(v.toFixed(3))} />;
}

export function Kpi({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: Tone }) {
  return (
    <div className="group flex h-full min-w-0 flex-col justify-between gap-4 bg-surface px-4 py-5 transition-colors duration-300 hover:bg-well sm:px-5 sm:py-6">
      <div className="caps text-[11px] text-mute">{label}</div>
      <div className={`display text-[44px] tabular-nums sm:text-[56px] ${tone ? toneText[tone] : "text-ink"}`}>{value}</div>
      {sub && <div className="font-mono text-[11.5px] leading-relaxed text-mute">{sub}</div>}
    </div>
  );
}

/** Square brutalist button. The arrow turns from ↗ to → on hover. */
export function ButtonLink({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-11 items-center justify-center gap-3 px-4 font-mono text-[12px] tracking-[0.1em] uppercase transition-[background-color,border-color,color,transform] duration-200 active:scale-[0.97] ${
        primary ? "bg-ink text-bg hover:bg-acid hover:text-coal" : "border border-line-strong text-ink hover:border-ink hover:bg-ink hover:text-bg"
      }`}
    >
      {children}
      <span aria-hidden className="inline-block transition-transform duration-300 group-hover:rotate-45">↗</span>
    </Link>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar inline-flex max-w-full overflow-x-auto border border-line p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`relative min-h-11 shrink-0 px-3 font-mono text-[11.5px] tracking-[0.08em] uppercase transition-colors sm:min-h-9 ${value === o.id ? "text-bg" : "text-mute hover:text-ink"}`}
        >
          {value === o.id && (
            <motion.span layoutId={`seg-${label}`} className="absolute inset-0 bg-ink" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Designed empty / loading / error states. */
export function State({ kind, title, children, compact = false }: { kind: "empty" | "loading" | "error" | "sealed"; title: string; children?: ReactNode; compact?: boolean }) {
  const icon = { empty: "∅", loading: "◌", error: "!", sealed: "⌧" }[kind];
  const tone = kind === "error" ? "text-red" : kind === "sealed" ? "text-amber" : "text-mute";
  return (
    <div className={`flex flex-col items-center justify-center gap-2 px-6 text-center ${compact ? "py-6" : "py-10"}`} role={kind === "error" ? "alert" : "status"}>
      <div className={`grid h-9 w-9 place-items-center border border-line font-mono text-sm ${tone} ${kind === "loading" ? "pulse" : ""}`}>{icon}</div>
      <div className="caps text-[12px] text-ink">{title}</div>
      {children && <div className="max-w-sm font-mono text-[12px] leading-relaxed text-mute">{children}</div>}
    </div>
  );
}

export function SkeletonRows({ n = 4 }: { n?: number }) {
  return (
    <div className="space-y-2 p-4" role="status" aria-label="Loading">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="pulse h-8 bg-well" />
      ))}
    </div>
  );
}
