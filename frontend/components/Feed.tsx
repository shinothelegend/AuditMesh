"use client";
import type { FeedItem } from "@/lib/state";
import { AnimatePresence, motion } from "framer-motion";
import { State } from "./ui";

const TONE: Record<FeedItem["kind"], string> = {
  phase: "text-amber", commitment: "text-mute", submission: "text-acid", contract: "text-violet", weights: "text-violet",
};

export function Feed({ feed }: { feed: FeedItem[] }) {
  if (feed.length === 0) return <State kind="loading" title="Listening">Validator events appear here as they happen.</State>;
  return (
    <ol className="space-y-0.5 px-4 py-3 font-mono text-[12px] leading-[1.6]" aria-live="polite" aria-relevant="additions">
      <AnimatePresence initial={false}>
      {feed.map((f) => (
        <motion.li layout key={f.key} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="flex gap-2">
          <span className="shrink-0 text-dim">&gt; [{new Date(f.at * 1000).toLocaleTimeString("en-GB")}]</span>
          <span title={f.text} className={`min-w-0 truncate ${f.mechanism === 0 ? "text-red-soft" : f.mechanism === 1 ? "text-blue-soft" : TONE[f.kind]}`}>{f.text}</span>
        </motion.li>
      ))}
      </AnimatePresence>
    </ol>
  );
}
