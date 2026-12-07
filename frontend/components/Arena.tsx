"use client";
import Link from "next/link";
import { mmss, weiToEth } from "@/lib/format";
import { useT } from "@/lib/telemetry-context";
import { useNow } from "@/lib/useTelemetry";
import { CommitmentColumn } from "./Commitments";
import { CountUp, Stagger, StaggerItem } from "./motion";
import { Feed } from "./Feed";
import { PhaseTimeline } from "./PhaseTimeline";
import { SubmissionList } from "./SubmissionList";
import { ButtonLink, Dot, Frame, Kpi, PageHead, SkeletonRows, State, Ticks } from "./ui";

export default function Arena() {
  const { state: s } = useT();
  const now = useNow();
  const r = s.round;
  const contract = r ? s.contracts.find((c) => c.id === r.contractId) : undefined;
  const commits = r ? s.commitments[r.id] ?? [] : [];
  const lastClosed = s.rounds.find((x) => x.phase === "closed");
  const lastSubs = lastClosed ? s.submissions[lastClosed.id] ?? [] : [];
  const lastContract = lastClosed ? s.contracts.find((c) => c.id === lastClosed.contractId) : undefined;

  const red = lastSubs.filter((x) => x.mechanism === 0);
  const blue = lastSubs.filter((x) => x.mechanism === 1);
  const landed = red.filter((x) => x.passed && !x.duplicateOf);
  const holding = blue.filter((x) => x.passed && !x.duplicateOf);
  const drained = landed.reduce((a, x) => a + BigInt(x.drainedWei ?? "0"), BigInt(0));
  const dupes = lastSubs.filter((x) => x.duplicateOf).length;

  const countdown = !r || !now ? "" : r.phase === "red" ? mmss(r.redDeadline - now) : r.phase === "blue" ? mmss(r.blueDeadline - now) : r.phase === "scoring" ? "scoring" : "closed";
  const phaseTone = r?.phase === "red" ? "red" : r?.phase === "blue" ? "blue" : r?.phase === "scoring" ? "amber" : "acid";

  const miners = (s.metagraph?.neurons ?? []).filter((n) => !n.isValidator);
  const top = [...miners].sort((a, b) => Number(b.emission[0]) + Number(b.emission[1]) - (Number(a.emission[0]) + Number(a.emission[1]))).slice(0, 5);
  const maxInc = Math.max(0.0001, ...miners.flatMap((n) => n.incentive));

  return (
    <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-4 pt-8 sm:gap-5 sm:pt-12">
      <PageHead
        title="Arena"
        lede="The round in play, sealed commitments as they land, the validator's log, and how the last round scored."
      />
      {/* 1. Live round: the leader's "active audit" card, primary thing on the page */}
      <Frame
        title={<>{r?.phase === "closed" ? "Latest round" : "Live round"} {r && <span className="text-mute">· {r.id}</span>}</>}
        tick={phaseTone}
        right={r && <span className="flex items-center gap-2 text-[13px] text-mute"><Dot tone={phaseTone} pulse />{r.phase === "closed" ? "revealed" : `${r.phase} phase`}</span>}
      >
        {!r ? (
          s.conn === "error" ? <State kind="error" title="Validator unreachable">Could not reach the telemetry API. Retrying every 3 s.</State> : <SkeletonRows n={3} />
        ) : (
          <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10">
            <div className="min-w-0">
              {contract && <div className="text-[14px] text-mute">{contract.vulnClass.replace(/-/g, " ")}</div>}
              <h2 className="display mt-2 text-[56px] text-ink sm:text-[88px]">{contract?.name ?? r.contractId}</h2>
              {contract && (
                <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-mute">Invariant: <span className="text-ink">{contract.invariant}</span></p>
              )}
              <div className="mt-7"><PhaseTimeline round={r} now={now} /></div>
            </div>
            <div className="flex flex-col justify-between gap-5 border-line lg:border-l lg:pl-8">
              <div>
                <div className="text-[13px] text-mute">{r.phase === "red" ? "Red phase ends in" : r.phase === "blue" ? "Blue phase ends in" : r.phase === "scoring" ? "Validator is" : "Round is"}</div>
                <div className={`display mt-2 text-[64px] tabular-nums sm:text-[80px] ${r.phase === "red" ? "text-red" : r.phase === "blue" ? "text-blue" : "text-ink"}`}>{countdown || "—"}</div>
                <div className="mt-3 flex gap-4 font-mono text-[12px]">
                  <span className="text-red-soft"><span className="tabular-nums">{commits.filter((c) => c.mechanism === 0).length}</span> exploit commits</span>
                  <span className="text-blue-soft"><span className="tabular-nums">{commits.filter((c) => c.mechanism === 1).length}</span> patch commits</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/rounds/${r.id}`} primary>Open round</ButtonLink>
                {contract && <ButtonLink href={`/contracts#${encodeURIComponent(contract.id)}`}>Target source</ButtonLink>}
              </div>
            </div>
          </div>
        )}
      </Frame>

      {/* 2. KPI wells for the last closed round */}
      <Stagger aria-label="Last round outcome" className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
        <StaggerItem><Kpi label="Exploits landed" tone="red" value={lastClosed ? <><CountUp value={landed.length} />/{red.length}</> : "—"} sub={lastClosed ? `${lastClosed.id} · ${dupes} duplicate${dupes === 1 ? "" : "s"} filtered` : "no closed round yet"} />
        </StaggerItem><StaggerItem><Kpi label="Patches holding" tone="blue" value={lastClosed ? <><CountUp value={holding.length} />/{blue.length}</> : "—"} sub={lastClosed ? "all unit + liveness tests pass" : "no closed round yet"} />
        </StaggerItem><StaggerItem><Kpi label="Value drained" value={lastClosed ? <><CountUp value={Number(weiToEth(drained.toString(), 2))} decimals={2} /><span className="ml-1.5 text-[15px] text-mute">ETH</span></> : "—"} sub={lastContract ? `from ${lastContract.name} in an Anvil sandbox` : "sandbox only, never mainnet"} />
        </StaggerItem><StaggerItem><Kpi
          label="Emission split"
          value={s.metagraph ? <><span className="text-red">{Math.round((s.metagraph.split[0] / 65535) * 100)}</span><span className="text-dim"> / </span><span className="text-blue">{Math.round((s.metagraph.split[1] / 65535) * 100)}</span></> : "—"}
          sub={s.metagraph ? `red / blue · ${s.metagraph.mechanismCount} mechanisms` : "loading metagraph"}
        /></StaggerItem>
      </Stagger>

      {/* 3. Sealed commitments + telemetry */}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Frame title={r?.phase === "closed" ? "Commitments · revealed" : "Sealed commitments"} >
          {!r ? <SkeletonRows /> : (
            <div className="grid sm:grid-cols-2 sm:divide-x sm:divide-line">
              <CommitmentColumn list={commits.filter((c) => c.mechanism === 0)} mechanism={0} />
              <CommitmentColumn list={commits.filter((c) => c.mechanism === 1)} mechanism={1} />
            </div>
          )}
        </Frame>
        <Frame title="Validator log" bodyClass="max-h-[340px] overflow-y-auto">
          <Feed feed={s.feed} />
        </Frame>
      </div>

      {/* 4. Last round results: leaderboard tables with inline traces */}
      <Frame
        title={<>Results {lastClosed && <span className="text-mute">· {lastClosed.id}{lastContract ? ` · ${lastContract.name}` : ""}</span>}</>}
        tick="acid"
        right={lastClosed && <Link href={`/rounds/${lastClosed.id}`} className="flex min-h-11 sm:min-h-9 items-center font-mono text-[11.5px] text-blue-soft hover:text-ink">full round →</Link>}
      >
        {!lastClosed ? (
          <State kind="sealed" title="No round has closed yet">Submissions are hidden behind hash commitments until their round closes.</State>
        ) : lastSubs.length === 0 ? (
          <SkeletonRows />
        ) : (
          <div className="grid xl:grid-cols-2 xl:divide-x xl:divide-line">
            <div>
              <div className="border-b border-line px-5 py-2.5 caps text-[11px] text-red">Mechanism 0 · Red Team exploits</div>
              <SubmissionList subs={lastSubs} mechanism={0} round={lastClosed} traces={s.traces} />
            </div>
            <div className="border-t border-line xl:border-t-0">
              <div className="border-b border-line px-5 py-2.5 caps text-[11px] text-blue">Mechanism 1 · Blue Team patches</div>
              <SubmissionList subs={lastSubs} mechanism={1} round={lastClosed} traces={s.traces} />
            </div>
          </div>
        )}
      </Frame>

      {/* 5. Top miners preview */}
      <Frame title="Top miners" right={<Link href="/metagraph" className="flex min-h-11 sm:min-h-9 items-center font-mono text-[11.5px] text-blue-soft hover:text-ink">metagraph →</Link>}>
        {top.length === 0 ? <SkeletonRows n={3} /> : (
          <ul>
            <li aria-hidden className="hidden grid-cols-[2rem_5rem_1fr_1fr_7rem] gap-3 border-b border-line px-5 py-2 caps text-[10.5px] text-dim sm:grid">
              <span>#</span><span>miner</span><span className="text-red">incentive red</span><span className="text-blue">incentive blue</span><span className="text-right">τ / tempo</span>
            </li>
            {top.map((n, i) => (
              <li key={n.uid} className="grid min-h-12 grid-cols-[2rem_4.5rem_1fr] items-center gap-3 border-b border-line px-4 py-2 font-mono text-[12.5px] last:border-b-0 sm:grid-cols-[2rem_5rem_1fr_1fr_7rem] sm:px-5">
                <span className="text-dim tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-ink">UID {n.uid}</span>
                <span className="flex items-center gap-2"><Ticks v={n.incentive[0] / maxInc} tone="red" className="w-full max-w-40" /><span className="w-10 text-right text-mute tabular-nums">{n.incentive[0].toFixed(2)}</span></span>
                <span className="col-start-3 flex items-center gap-2 sm:col-start-auto"><Ticks v={n.incentive[1] / maxInc} tone="blue" className="w-full max-w-40" /><span className="w-10 text-right text-mute tabular-nums">{n.incentive[1].toFixed(2)}</span></span>
                <span className="col-start-3 text-left text-ink tabular-nums sm:col-start-auto sm:text-right">{(Number(n.emission[0]) + Number(n.emission[1])).toFixed(4)} τ</span>
              </li>
            ))}
          </ul>
        )}
      </Frame>
    </div>
  );
}
