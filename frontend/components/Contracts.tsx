"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ago } from "@/lib/format";
import { useT } from "@/lib/telemetry-context";
import type { Contract, ContractStatus } from "@/lib/types";
import { useNow } from "@/lib/useTelemetry";
import { AnimatePresence, motion } from "framer-motion";
import { CodeView } from "./Code";
import { Frame, PageHead, SkeletonRows, State, Tag } from "./ui";

const TONE: Record<ContractStatus, "amber" | "mute" | "red" | "blue" | "acid"> = { active: "amber", queued: "mute", exploited: "red", patched: "blue", unbroken: "acid" };

function Row({ c, open, onToggle, now, roundId }: { c: Contract; open: boolean; onToggle: () => void; now: number; roundId?: string }) {
  return (
    <li id={c.id} className={`scroll-mt-28 border-b border-line last:border-b-0 ${open ? "bg-raise/40" : ""}`}>
      <button onClick={onToggle} aria-expanded={open} className="grid min-h-14 w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 text-left hover:bg-raise/60 sm:px-5 md:grid-cols-[minmax(0,1.2fr)_8rem_minmax(0,2fr)_7rem_1.5rem]">
        <span className="min-w-0">
          <span className="wide block text-[15px] font-bold text-ink">{c.name}</span>
        </span>
        <span className="justify-self-end md:justify-self-start"><Tag tone={TONE[c.status]}>{c.status}</Tag></span>
        <span className="col-span-2 font-mono text-[12px] text-mute md:col-span-1"><span className="text-violet">{c.vulnClass}</span> · {c.invariant}</span>
        <span className="hidden text-right font-mono text-[11.5px] text-dim md:block">{ago(c.addedAt, now)}</span>
        <span aria-hidden className={`hidden font-mono text-mute transition-transform md:block ${open ? "rotate-90" : ""}`}>›</span>
      </button>
      <AnimatePresence initial={false}>
      {open && (
        <motion.div key="src" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden border-t border-dashed border-line">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-5">
            <span className="font-mono text-[11.5px] text-mute">seed <span className="text-ink">{c.seedId}</span></span>
            {roundId && <Link href={`/rounds/${roundId}`} className="flex min-h-11 sm:min-h-9 items-center font-mono text-[11.5px] text-blue-soft hover:text-ink">open round {roundId} →</Link>}
          </div>
          <div className="border-t border-line"><CodeView code={c.source} label={`${c.name}.sol`} /></div>
        </motion.div>
      )}
      </AnimatePresence>
    </li>
  );
}

export default function Contracts() {
  const { state: s } = useT();
  const now = useNow(5000);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const h = decodeURIComponent(window.location.hash.slice(1));
    if (h) setTimeout(() => { setOpen(h); document.getElementById(h)?.scrollIntoView(); }, 0);
  }, []);
  const roundFor = (c: Contract) => s.rounds.find((r) => r.contractId === c.id)?.id;
  const groups: { title: string; tick: "amber" | "mute" | "acid"; list: Contract[]; empty: string }[] = [
    { title: "Active", tick: "amber", list: s.contracts.filter((c) => c.status === "active"), empty: "No contract under attack right now." },
    { title: "Queued", tick: "mute", list: s.contracts.filter((c) => c.status === "queued").sort((a, b) => a.addedAt - b.addedAt), empty: "Queue is empty." },
    { title: "Completed", tick: "acid", list: s.contracts.filter((c) => ["exploited", "patched", "unbroken"].includes(c.status)).sort((a, b) => b.addedAt - a.addedAt), empty: "No completed audits yet." },
  ];
  return (
    <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-5 pt-8 sm:pt-12">
      <PageHead
        title="Contracts"
        lede="Targets queued for audit. Each is a seeded vulnerable contract with a stated invariant; every round runs a fresh mutation so answers can't be memorised."
        right={<div className="flex gap-6 font-mono text-[12px] text-mute">{groups.map((g) => <span key={g.title}><span className="display mr-1.5 text-[40px] text-ink">{g.list.length}</span>{g.title.toLowerCase()}</span>)}</div>}
      />
      {groups.map((g) => (
        <Frame key={g.title} title={g.title}>
          {s.contracts.length === 0 ? (s.conn === "error" ? <State kind="error" title="Validator unreachable" /> : <SkeletonRows n={2} />) : g.list.length === 0 ? <State kind="empty" title={g.empty} /> : (
            <ul>{g.list.map((c) => <Row key={c.id} c={c} now={now} roundId={roundFor(c)} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />)}</ul>
          )}
        </Frame>
      ))}
    </div>
  );
}
