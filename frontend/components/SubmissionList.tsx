"use client";
import Link from "next/link";
import { useState } from "react";
import { short, weiToEth } from "@/lib/format";
import type { Round, Submission } from "@/lib/types";
import { AnimatePresence, motion } from "framer-motion";
import { Terminal } from "./Code";
import { Dot, Tag, Ticks, mechTone } from "./ui";

export function verdictOf(s: Submission): { label: string; tone: "acid" | "amber" | "mute" } {
  if (s.duplicateOf) return { label: "duplicate", tone: "amber" };
  if (!s.passed) return { label: "rejected", tone: "mute" };
  return { label: s.mechanism === 0 ? "invariant broken" : "patch holds", tone: "acid" };
}

export function rankSubs(subs: Submission[], m: 0 | 1) {
  return subs.filter((s) => s.mechanism === m).sort((a, b) => b.score - a.score || a.submittedAt - b.submittedAt);
}

function Metrics({ s }: { s: Submission }) {
  if (s.mechanism === 0) {
    return (
      <span className="font-mono text-[12px] whitespace-nowrap text-mute">
        drained <span className="text-ink tabular-nums">{weiToEth(s.drainedWei, 2)} ETH</span>
      </span>
    );
  }
  const testsOk = s.testsPassed === s.testsTotal;
  return (
    <span className="flex flex-wrap gap-x-3 font-mono text-[12px] whitespace-nowrap text-mute">
      <span>blocked <span className="text-ink tabular-nums">{s.exploitsBlocked ?? 0}/{s.exploitsTotal ?? 0}</span></span>
      <span>tests <span className={`tabular-nums ${testsOk ? "text-ink" : "text-red"}`}>{s.testsPassed}/{s.testsTotal}</span></span>
      <span>Δnodes <span className="text-ink tabular-nums">{s.changedNodes ?? "—"}</span></span>
    </span>
  );
}

function Details({ s, traceLines, roundId }: { s: Submission; traceLines: string[]; roundId: string }) {
  const kv: [string, string][] = [
    ["submission", s.id],
    ["hotkey", short(s.hotkey, 8, 6)],
    ["commit hash", short(s.hash, 10, 6)],
    ["AST hash", short(s.astHash, 10, 4)],
    ["gas used", s.gasUsed.toLocaleString("en-US")],
    s.mechanism === 1 ? ["honest-flow gas Δ", s.gasDelta == null ? "—" : `${s.gasDelta > 0 ? "+" : ""}${s.gasDelta}`] : ["drained", `${weiToEth(s.drainedWei, 6)} ETH`],
    ["reason", s.duplicateOf ? `same AST as ${s.duplicateOf}` : s.rejectReason ?? "—"],
    ["submitted", new Date(s.submittedAt * 1000).toLocaleTimeString("en-GB")],
  ];
  const live = traceLines.length > 0 && traceLines.length < s.trace.length;
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden border-t border-dashed border-line bg-bg/40"
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-4 sm:px-5">
        {kv.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="caps text-[10.5px] text-dim">{k}</dt>
            <dd className="mt-0.5 truncate font-mono text-[12.5px] text-ink" title={v}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mx-4 mb-4 border border-line sm:mx-5">
        <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
          <span className="caps text-[10.5px] text-mute">execution log</span>
          <Link href={`/rounds/${roundId}?sub=${s.id}`} className="flex min-h-11 sm:min-h-9 items-center font-mono text-[11.5px] text-blue-soft hover:text-ink">
            {s.mechanism === 1 ? "view diff" : "view exploit"} →
          </Link>
        </div>
        <Terminal lines={traceLines.length ? traceLines : s.trace} live={live} className="max-h-72" />
      </div>
    </motion.div>
  );
}

/**
 * Ranked submissions for one mechanism. mode "expand": rows open inline with key/value grid + trace (Arena).
 * mode "select": rows select into the inspector (round detail).
 */
export function SubmissionList({
  subs, mechanism, round, traces, mode = "expand", selectedId, onSelect,
}: {
  subs: Submission[]; mechanism: 0 | 1; round: Round; traces: Record<string, string[]>; mode?: "expand" | "select"; selectedId?: string | null; onSelect?: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = rankSubs(subs, mechanism);
  const winner = mechanism === 0 ? round.winnerRed : round.winnerBlue;
  const tone = mechTone(mechanism);
  return (
    <div className="@container">
      <div className="hidden grid-cols-[2.5rem_7.5rem_9.5rem_9rem_1fr_1.5rem] gap-3 border-b border-line px-5 py-2 caps text-[10.5px] text-dim @2xl:grid">
        <span>#</span><span>miner</span><span>verdict</span><span>score</span><span>{mechanism === 0 ? "impact" : "gates"}</span><span />
      </div>
      <ul>
        {rows.map((s, i) => {
          const v = verdictOf(s);
          const isOpen = mode === "expand" ? open === s.id : selectedId === s.id;
          return (
            <motion.li
              layout="position"
              key={s.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
              className={`border-b border-line transition-colors last:border-b-0 ${isOpen ? "bg-raise/50" : ""}`}
            >
              <button
                aria-expanded={mode === "expand" ? isOpen : undefined}
                aria-pressed={mode === "select" ? isOpen : undefined}
                onClick={() => (mode === "expand" ? setOpen(isOpen ? null : s.id) : onSelect?.(s.id))}
                className={`grid min-h-14 w-full grid-cols-[2rem_1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-left hover:bg-raise/60 sm:px-5 @2xl:grid-cols-[2.5rem_7.5rem_9.5rem_9rem_1fr_1.5rem] ${
                  mode === "select" && isOpen ? (mechanism === 0 ? "shadow-[inset_3px_0_0_var(--color-red)]" : "shadow-[inset_3px_0_0_var(--color-blue)]") : ""
                }`}
              >
                <span className="font-mono text-[12px] text-dim tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span className="flex items-center gap-2 font-mono text-[13px] whitespace-nowrap text-ink">
                  <Dot tone={tone} /> UID {s.uid}
                  {winner === s.uid && <span className="caps text-[10px] text-acid" title="round winner">★ win</span>}
                </span>
                <span className="justify-self-end @2xl:justify-self-start"><Tag tone={v.tone}>{v.label}</Tag></span>
                <span className="col-span-2 col-start-2 flex items-center gap-2 @2xl:col-span-1 @2xl:col-start-auto">
                  <Ticks v={s.score} tone={s.score > 0 ? tone : "mute"} className="w-20" />
                  <span className="w-9 font-mono text-[12.5px] text-ink tabular-nums">{s.score.toFixed(2)}</span>
                </span>
                <span className="col-span-2 col-start-2 min-w-0 @2xl:col-span-1 @2xl:col-start-auto"><Metrics s={s} /></span>
                <span aria-hidden className={`hidden font-mono text-mute @2xl:block ${isOpen && mode === "expand" ? "rotate-90" : ""} transition-transform`}>›</span>
              </button>
              <AnimatePresence initial={false}>
                {mode === "expand" && isOpen && <Details key="d" s={s} traceLines={traces[s.id] ?? []} roundId={round.id} />}
              </AnimatePresence>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
