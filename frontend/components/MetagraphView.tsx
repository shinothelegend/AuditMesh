"use client";
import { motion } from "framer-motion";
import { useState, type ReactNode } from "react";
import { short } from "@/lib/format";
import { useT } from "@/lib/telemetry-context";
import type { Neuron } from "@/lib/types";
import { NETWORK_LABEL } from "./Shell";
import { Frame, Kpi, PageHead, Segmented, SkeletonRows, State, Tag, Ticks } from "./ui";

type Key = "uid" | "stake" | "trust" | "inc0" | "inc1" | "emission";

const val = (n: Neuron, k: Key) =>
  k === "uid" ? n.uid : k === "stake" ? Number(n.stake) : k === "trust" ? n.trust : k === "inc0" ? n.incentive[0] : k === "inc1" ? n.incentive[1] : Number(n.emission[0]) + Number(n.emission[1]);

function Th({ k, sortKey, desc, onSort, children, right = false }: { k: Key; sortKey: Key; desc: boolean; onSort: (k: Key) => void; children: ReactNode; right?: boolean }) {
  return (
    <th className={`px-3 py-0 font-normal ${right ? "text-right" : ""}`} aria-sort={sortKey === k ? (desc ? "descending" : "ascending") : "none"}>
      <button onClick={() => onSort(k)} className={`inline-flex min-h-11 items-center gap-1 caps text-[10.5px] hover:text-ink ${sortKey === k ? "text-ink" : "text-dim"}`}>
        {children}{sortKey === k && <span aria-hidden>{desc ? "↓" : "↑"}</span>}
      </button>
    </th>
  );
}

export default function MetagraphView() {
  const { state: s } = useT();
  const mg = s.metagraph;
  const [key, setKey] = useState<Key>("emission");
  const [desc, setDesc] = useState(true);
  const [filter, setFilter] = useState<"all" | "miners" | "validators">("all");

  const onSort = (k: Key) => (key === k ? setDesc(!desc) : (setKey(k), setDesc(true)));
  if (!mg) {
    return <div className="wrap pt-8 sm:pt-12"><Frame title="Metagraph">{s.conn === "error" ? <State kind="error" title="Validator unreachable" /> : <SkeletonRows n={6} />}</Frame></div>;
  }
  const miners = mg.neurons.filter((n) => !n.isValidator);
  const max0 = Math.max(0.0001, ...miners.map((n) => n.incentive[0]));
  const max1 = Math.max(0.0001, ...miners.map((n) => n.incentive[1]));
  const totalEm = mg.neurons.reduce((a, n) => a + Number(n.emission[0]) + Number(n.emission[1]), 0);
  const rows = mg.neurons
    .filter((n) => filter === "all" || (filter === "validators" ? n.isValidator : !n.isValidator))
    .sort((a, b) => (desc ? val(b, key) - val(a, key) : val(a, key) - val(b, key)));

  return (
    <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-5 pt-8 sm:pt-12">
      <PageHead
        title={<>Metagraph <span className="outline-type">SN{mg.netuid}</span></>}
        lede={<>One UID per miner across both mechanisms. Each mechanism runs its own Yuma Consensus over the validator&apos;s weights; emission is split {mg.split[0]} / {mg.split[1]} (u16).</>}
        right={<span className="font-mono text-[12px] text-mute">block #{mg.block.toLocaleString("en-US")}</span>}
      />

      <section aria-label="Subnet stats" className="grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Network" value={NETWORK_LABEL[mg.network] ?? mg.network} />
        <Kpi label="Tempo" value={mg.tempo} sub="blocks per epoch" />
        <Kpi label="Mechanisms" value={mg.mechanismCount} sub="red exploit · blue patch" />
        <Kpi label="Split" value={<><span className="text-red">{Math.round((mg.split[0] / 65535) * 100)}</span><span className="text-dim">/</span><span className="text-blue">{Math.round((mg.split[1] / 65535) * 100)}</span></>} sub="percent of emission" />
        <Kpi label="Neurons" value={mg.neurons.length} sub={`${mg.neurons.filter((n) => n.isValidator).length} validator`} />
        <Kpi label="Emission / tempo" value={<>{totalEm.toFixed(3)}<span className="ml-1 text-[15px] text-mute">τ</span></>} />
      </section>

      <Frame title="Neurons" tick="violet" right={<Segmented label="Filter neurons" value={filter} onChange={setFilter} options={[{ id: "all", label: "All" }, { id: "miners", label: "Miners" }, { id: "validators", label: "Validators" }]} />}>
        <div className="overflow-x-auto" tabIndex={0} aria-label="neurons table">
          <table className="w-full min-w-[980px] text-left font-mono text-[12.5px]">
            <thead>
              <tr className="border-b border-line">
                <Th sortKey={key} desc={desc} onSort={onSort} k="uid">UID</Th>
                <th className="px-3 font-normal caps text-[10.5px] text-dim">Hotkey</th>
                <th className="px-3 font-normal caps text-[10.5px] text-dim">Coldkey</th>
                <Th sortKey={key} desc={desc} onSort={onSort} k="stake" right>Stake τ</Th>
                <Th sortKey={key} desc={desc} onSort={onSort} k="trust" right>Trust</Th>
                <Th sortKey={key} desc={desc} onSort={onSort} k="inc0"><span className="text-red">Incentive red</span></Th>
                <Th sortKey={key} desc={desc} onSort={onSort} k="inc1"><span className="text-blue">Incentive blue</span></Th>
                <Th sortKey={key} desc={desc} onSort={onSort} k="emission" right>Emission τ</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => (
                <motion.tr layout transition={{ type: "spring", stiffness: 380, damping: 36 }} key={n.uid} className="border-b border-line last:border-b-0 hover:bg-raise/60">
                  <td className="px-3 py-3 text-ink tabular-nums">{n.uid}</td>
                  <td className="px-3 py-3"><span className="flex items-center gap-2">{n.isValidator && <Tag tone="violet">validator</Tag>}<span className="text-mute" title={n.hotkey}>{short(n.hotkey, 6, 4)}</span></span></td>
                  <td className="px-3 py-3 text-dim" title={n.coldkey}>{short(n.coldkey, 6, 4)}</td>
                  <td className="px-3 py-3 text-right text-ink tabular-nums">{Number(n.stake).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="px-3 py-3 text-right text-mute tabular-nums">{n.trust.toFixed(3)}</td>
                  <td className="px-3 py-3">{n.isValidator ? <span className="text-dim">—</span> : <span className="flex items-center gap-2"><Ticks v={n.incentive[0] / max0} tone="red" className="w-24" /><span className="text-mute tabular-nums">{n.incentive[0].toFixed(3)}</span></span>}</td>
                  <td className="px-3 py-3">{n.isValidator ? <span className="text-dim">—</span> : <span className="flex items-center gap-2"><Ticks v={n.incentive[1] / max1} tone="blue" className="w-24" /><span className="text-mute tabular-nums">{n.incentive[1].toFixed(3)}</span></span>}</td>
                  <td className="px-3 py-3 text-right text-ink tabular-nums">{(Number(n.emission[0]) + Number(n.emission[1])).toFixed(4)}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </Frame>
    </div>
  );
}
