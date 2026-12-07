"use client";
import { short } from "@/lib/format";
import type { Commitment } from "@/lib/types";
import { AnimatePresence, motion } from "framer-motion";
import { Dot, State } from "./ui";

export function CommitmentColumn({ list, mechanism }: { list: Commitment[]; mechanism: 0 | 1 }) {
  const tone = mechanism === 0 ? "red" : "blue";
  const sorted = [...list].sort((a, b) => b.block - a.block || b.at - a.at);
  return (
    <div className="min-w-0">
      <div className={`flex items-center justify-between border-b border-line px-4 py-2 caps text-[10.5px] ${mechanism === 0 ? "text-red" : "text-blue"}`}>
        <span>{mechanism === 0 ? "Red · exploits" : "Blue · patches"}</span>
        <span className="tabular-nums">{list.length}</span>
      </div>
      {sorted.length === 0 ? (
        <State compact kind="empty" title="No commitments yet">{mechanism === 0 ? "Miners commit exploit hashes during the red phase." : "Miners commit patch hashes during the blue phase."}</State>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
          {sorted.map((c) => (
            <motion.li
              layout
              key={c.hash}
              initial={{ opacity: 0, x: -12, backgroundColor: "rgba(255,181,71,0.10)" }}
              animate={{ opacity: 1, x: 0, backgroundColor: "rgba(255,181,71,0)" }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-h-11 items-center gap-3 border-b border-line/70 px-4 font-mono text-[12px] last:border-b-0"
            >
              <Dot tone={tone} />
              <span className="w-14 shrink-0 text-ink">UID {c.uid}</span>
              <span className="min-w-0 flex-1 truncate text-mute" title={c.hash}>{short(c.hash, 12, 6)}</span>
              <span className="shrink-0 text-dim tabular-nums">#{c.block.toLocaleString("en-US")}</span>
            </motion.li>
          ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
