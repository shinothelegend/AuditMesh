"use client";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/telemetry-context";
import type { Round } from "@/lib/types";
import { motion } from "framer-motion";
import { Dot, Frame, PageHead, SkeletonRows, State } from "./ui";

const PHASE_TONE = { red: "red", blue: "blue", scoring: "amber", closed: "acid" } as const;

function Row({ r, name, vuln, onOpen }: { r: Round; name: string; vuln?: string; onOpen: () => void }) {
  const dur = Math.max(0, Math.round((r.closedAt ?? r.blueDeadline) - r.startedAt));
  return (
    <motion.tr layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} onClick={onOpen} className="group cursor-pointer border-b border-line transition-colors hover:bg-raise/60 last:border-b-0">
      <td className="px-5 py-3">
        <a href={`/rounds/${r.id}`} onClick={(e) => { e.preventDefault(); onOpen(); }} className="font-mono text-[13px] text-ink hover:text-acid">{r.id}</a>
      </td>
      <td className="px-3 py-3">
        <div className="wide text-[14px] font-bold text-ink">{name}</div>
        {vuln && <div className="mt-0.5 font-mono text-[11px] text-dim">{vuln}</div>}
      </td>
      <td className="px-3 py-3"><span className="flex items-center gap-2"><Dot tone={PHASE_TONE[r.phase]} pulse={r.phase !== "closed"} /><span className="caps text-[11px] text-mute">{r.phase}</span></span></td>
      <td className="px-3 py-3 text-right font-mono text-[12.5px] text-ink tabular-nums">{r.commitmentCount}</td>
      <td className="px-3 py-3 font-mono text-[12.5px]">{r.winnerRed != null ? <span className="text-red-soft">UID {r.winnerRed}</span> : <span className="text-dim">—</span>}</td>
      <td className="px-3 py-3 font-mono text-[12.5px]">{r.winnerBlue != null ? <span className="text-blue-soft">UID {r.winnerBlue}</span> : <span className="text-dim">—</span>}</td>
      <td className="px-3 py-3 font-mono text-[12px] text-mute tabular-nums">#{r.startBlock.toLocaleString("en-US")}</td>
      <td className="px-5 py-3 text-right font-mono text-[12px] text-mute tabular-nums">{Math.floor(dur / 60)}m {dur % 60}s</td>
    </motion.tr>
  );
}

export default function RoundsList() {
  const { state: s } = useT();
  const router = useRouter();
  const live = s.rounds.filter((r) => r.phase !== "closed");
  const done = s.rounds.filter((r) => r.phase === "closed");
  const contract = (id: string) => s.contracts.find((c) => c.id === id);
  const table = (rows: Round[]) => (
    <div className="overflow-x-auto" tabIndex={0} aria-label="rounds table">
      <table className="w-full min-w-[860px] text-left">
        <thead>
          <tr className="border-b border-line caps text-[10.5px] text-dim">
            <th className="px-5 py-2 font-normal">Round</th><th className="px-3 py-2 font-normal">Target</th><th className="px-3 py-2 font-normal">Phase</th>
            <th className="px-3 py-2 text-right font-normal">Commits</th><th className="px-3 py-2 font-normal">Red winner</th><th className="px-3 py-2 font-normal">Blue winner</th>
            <th className="px-3 py-2 font-normal">Start block</th><th className="px-5 py-2 text-right font-normal">Duration</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => <Row key={r.id} r={r} name={contract(r.contractId)?.name ?? r.contractId} vuln={contract(r.contractId)?.vulnClass} onOpen={() => router.push(`/rounds/${r.id}`)} />)}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-5 pt-8 sm:pt-12">
      <PageHead
        title="Rounds"
        lede="Each round mutates a seeded vulnerable contract. Red Team miners commit exploits, Blue Team miners commit patches, then the validator scores everything in a Foundry sandbox and reveals it."
        right={<div className="flex gap-6 font-mono text-[12px] text-mute"><span><span className="display mr-1.5 text-[40px] text-red">{live.length}</span>live</span><span><span className="display mr-1.5 text-[40px] text-ink">{done.length}</span>closed</span></div>}
      />
      <Frame title="Live" tick="red">
        {s.rounds.length === 0 ? (s.conn === "error" ? <State kind="error" title="Validator unreachable" /> : <SkeletonRows n={1} />) : live.length === 0 ? <State kind="empty" title="No round open">The validator opens the next round after weights are set.</State> : table(live)}
      </Frame>
      <Frame title="Completed">
        {s.rounds.length === 0 ? <SkeletonRows n={3} /> : done.length === 0 ? <State kind="empty" title="No completed rounds yet" /> : table(done)}
      </Frame>
    </div>
  );
}
