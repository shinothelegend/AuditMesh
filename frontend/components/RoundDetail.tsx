"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { loadRoundMeta } from "@/lib/live";
import { short } from "@/lib/format";
import { useT } from "@/lib/telemetry-context";
import { TELEMETRY_URL, useNow } from "@/lib/useTelemetry";
import { CodeView, DiffView, Terminal } from "./Code";
import { CommitmentColumn } from "./Commitments";
import { EASE, motion } from "./motion";
import { PhaseTimeline } from "./PhaseTimeline";
import { SubmissionList, rankSubs, verdictOf } from "./SubmissionList";
import { Frame, Segmented, SkeletonRows, State, Tag, mechName, mechTone } from "./ui";

type Tab = "results" | "commitments" | "target";

export default function RoundDetail() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { state: s, dispatch } = useT();
  const now = useNow();
  const [tab, setTab] = useState<Tab>("results");
  const [view, setView] = useState<"code" | "trace">("code");
  const [missing, setMissing] = useState(false);

  const round = s.rounds.find((r) => r.id === id);
  const contract = round ? s.contracts.find((c) => c.id === round.contractId) : undefined;
  const subs = s.submissions[id] ?? [];
  const commits = s.commitments[id] ?? [];

  useEffect(() => {
    if (s.source !== "live" || (round && (round.phase !== "closed" || s.submissions[id]))) return;
    let cancelled = false;
    loadRoundMeta(TELEMETRY_URL, id, dispatch).then((ok) => { if (!cancelled && !ok) setMissing(true); });
    return () => { cancelled = true; };
  }, [s.source, id, round, s.submissions, dispatch]);

  const fallback = rankSubs(subs, 0)[0] ?? rankSubs(subs, 1)[0];
  const selected = subs.find((x) => x.id === search.get("sub")) ?? fallback ?? null;
  const select = (sid: string) => {
    router.replace(`/rounds/${id}?sub=${sid}`, { scroll: false });
    setView("code");
    if (window.innerWidth < 1280) requestAnimationFrame(() => document.getElementById("inspector")?.scrollIntoView({ block: "start" }));
  };

  if (!round) {
    const notFound = missing || (s.source === "mock" && s.rounds.length > 0);
    return (
      <div className="wrap pt-8 sm:pt-12"><Frame title={`Round ${id}`}>
        {notFound ? <State kind="empty" title="Round not found"><Link className="text-blue-soft" href="/rounds">Back to rounds</Link></State> : s.conn === "error" ? <State kind="error" title="Validator unreachable" /> : <SkeletonRows n={4} />}
      </Frame></div>
    );
  }

  const closed = round.phase === "closed";
  const streamed = selected ? s.traces[selected.id] : undefined;
  const traceLines = streamed && streamed.length ? streamed : selected?.trace ?? [];

  return (
    <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-5 pt-8 sm:pt-12">
      <nav aria-label="Breadcrumb" className="font-mono text-[12px] text-dim">
        <Link href="/rounds" className="inline-flex min-h-11 items-center hover:text-ink sm:min-h-0">Rounds</Link> <span aria-hidden>/</span> <span className="text-ink">{round.id}</span>
      </nav>

      <Frame tick={closed ? "acid" : "red"} title={<>{round.id} <span className="text-mute">· {round.phase}</span></>} right={contract && <Tag tone="violet">{contract.vulnClass}</Tag>}>
        <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <h1 className="display text-[60px] text-ink sm:text-[104px]">
              <span className="-mt-[0.06em] block overflow-hidden pt-[0.06em] pb-[0.03em]"><motion.span className="block" initial={{ y: "105%" }} animate={{ y: "0%" }} transition={{ duration: 0.9, ease: EASE }}>{contract?.name ?? round.contractId}</motion.span></span>
            </h1>
            {contract && <p className="mt-2 font-mono text-[13px] text-mute"><span className="text-dim">invariant ›</span> <span className="text-ink">{contract.invariant}</span></p>}
            <div className="mt-6"><PhaseTimeline round={round} now={now} /></div>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 self-start font-mono text-[12.5px] lg:border-l lg:border-line lg:pl-8">
            <div><dt className="caps text-[10.5px] text-dim">red winner</dt><dd className="mt-0.5 text-red-soft">{round.winnerRed != null ? `UID ${round.winnerRed}` : "—"}</dd></div>
            <div><dt className="caps text-[10.5px] text-dim">blue winner</dt><dd className="mt-0.5 text-blue-soft">{round.winnerBlue != null ? `UID ${round.winnerBlue}` : "—"}</dd></div>
            <div><dt className="caps text-[10.5px] text-dim">commitments</dt><dd className="mt-0.5 text-ink tabular-nums">{round.commitmentCount}</dd></div>
            <div><dt className="caps text-[10.5px] text-dim">blocks</dt><dd className="mt-0.5 text-ink tabular-nums">#{round.startBlock.toLocaleString("en-US")}–{round.currentBlock.toLocaleString("en-US")}</dd></div>
          </dl>
        </div>
      </Frame>

      <div className="min-w-0 justify-self-start"><Segmented<Tab>
        label="Round sections"
        value={tab}
        onChange={setTab}
        options={[{ id: "results", label: `Results${closed ? ` · ${subs.length}` : ""}` }, { id: "commitments", label: `Commits · ${commits.length}` }, { id: "target", label: "Target" }]}
      /></div>

      {tab === "results" && (
        !closed ? (
          <Frame title="Results" tick="amber"><State kind="sealed" title="Sealed until the round closes">{round.commitmentCount} hash commitments are on record. Contents are revealed and scored after the blue phase, so nobody can copy a rival&apos;s exploit or patch.</State></Frame>
        ) : subs.length === 0 ? (
          <Frame title="Results"><SkeletonRows n={5} /></Frame>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
              {([0, 1] as const).map((m) => (
                <Frame key={m} title={`Mechanism ${m} · ${mechName(m)}`} tick={mechTone(m)}>
                  <SubmissionList subs={subs} mechanism={m} round={round} traces={s.traces} mode="select" selectedId={selected?.id} onSelect={select} />
                </Frame>
              ))}
            </div>
            <div id="inspector" className="min-w-0 scroll-mt-28 xl:sticky xl:top-20 xl:self-start">
              <Frame
                tick={selected ? mechTone(selected.mechanism) : "mute"}
                title={selected ? <>UID {selected.uid} <span className="text-mute">· {selected.mechanism === 0 ? "exploit" : "patch"}</span></> : "Inspector"}
                right={selected && <Segmented label="Inspector view" value={view} onChange={setView} options={[{ id: "code", label: selected.mechanism === 1 ? "Diff" : "Exploit" }, { id: "trace", label: "Anvil trace" }]} />}
              >
                {!selected ? <State kind="empty" title="Pick a submission" /> : (
                  <>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 font-mono text-[11.5px] text-mute sm:px-5">
                      <Tag tone={verdictOf(selected).tone}>{verdictOf(selected).label}</Tag>
                      <span>score <span className="text-ink tabular-nums">{selected.score.toFixed(2)}</span></span>
                      <span title={selected.astHash}>AST {short(selected.astHash, 8, 4)}</span>
                      {selected.rejectReason && <span className="text-amber">{selected.duplicateOf ? `duplicate of ${selected.duplicateOf}` : selected.rejectReason}</span>}
                    </div>
                    <div className="max-h-[70vh] overflow-auto">
                      {view === "code" ? (
                        selected.mechanism === 1 ? <DiffView diff={selected.code} /> : <CodeView code={selected.code} label="Attacker.sol" />
                      ) : (
                        <Terminal lines={traceLines} live={!!streamed && streamed.length > 0 && streamed.length < selected.trace.length} className="max-h-none" />
                      )}
                    </div>
                  </>
                )}
              </Frame>
            </div>
          </div>
        )
      )}

      {tab === "commitments" && (
        <Frame title="Commitments" tick="amber" right={<span className="font-mono text-[11px] text-dim">sha256 of each submission, posted before reveal</span>}>
          <div className="grid sm:grid-cols-2 sm:divide-x sm:divide-line">
            <CommitmentColumn list={commits.filter((c) => c.mechanism === 0)} mechanism={0} />
            <CommitmentColumn list={commits.filter((c) => c.mechanism === 1)} mechanism={1} />
          </div>
        </Frame>
      )}

      {tab === "target" && (
        <Frame title="Target contract" tick="violet" right={contract && <span className="font-mono text-[11px] text-dim">{contract.seedId}</span>}>
          {contract ? <CodeView code={contract.source} label={`${contract.name}.sol`} /> : <State kind="empty" title="Source not loaded" />}
        </Frame>
      )}
    </div>
  );
}
