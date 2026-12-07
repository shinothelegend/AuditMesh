// In-browser simulator that emits the same events as the backend's SSE stream.
import { fakeHash, hotkey, makeSubmissions, seedContracts, seedNeurons, VAULT_SOURCE } from "./fixtures";
import type { Action } from "./state";
import type { Commitment, Contract, Metagraph, Round } from "./types";

const RED_S = 24;
const BLUE_S = 24;
const SCORING_S = 6;
const CLOSED_S = 22;
const BLOCK_S = 2;

const sec = () => Math.floor(Date.now() / 1000);

function rid(n: number) {
  return `r-${String(n).padStart(6, "0")}`;
}

export function startMock(dispatch: (a: Action) => void): () => void {
  const t0 = sec();
  let block = 4_812_300;
  let roundNo = 42;
  const contracts = seedContracts();
  const neurons = seedNeurons();

  const metagraph = (): Metagraph => ({ netuid: 417, network: "mock", block, tempo: 360, mechanismCount: 2, split: [39321, 26214], neurons: neurons.map((n) => ({ ...n })) });

  // History: one closed round with revealed submissions.
  const prevId = rid(41);
  const prevClosedAt = t0 - 120;
  const prev: Round = { id: prevId, contractId: "vault-reentrancy@r-000041", phase: "closed", startedAt: t0 - 260, redDeadline: t0 - 200, blueDeadline: t0 - 140, closedAt: prevClosedAt, startBlock: block - 130, currentBlock: block - 60, commitmentCount: 6, winnerRed: 3, winnerBlue: 4 };
  const prevSubs = makeSubmissions(prevId, 41, prevClosedAt);
  const prevCommits: Commitment[] = prevSubs.map((s, i) => ({ uid: s.uid, hotkey: s.hotkey, mechanism: s.mechanism, hash: s.hash, block: prev.startBlock + 4 + i * 5, at: s.submittedAt }));

  let round: Round = { id: rid(roundNo), contractId: "vault-reentrancy@r-000042", phase: "red", startedAt: t0 - 4, redDeadline: t0 + RED_S, blueDeadline: t0 + RED_S + BLUE_S, closedAt: null, startBlock: block - 2, currentBlock: block, commitmentCount: 0, winnerRed: null, winnerBlue: null };
  let commits: Commitment[] = [];
  let traceTimers: ReturnType<typeof setTimeout>[] = [];

  dispatch({ type: "contracts", data: contracts });
  dispatch({ type: "metagraph", data: metagraph() });
  dispatch({ type: "rounds", data: [prev] });
  dispatch({ type: "commitments", roundId: prevId, data: prevCommits });
  dispatch({ type: "submissions", roundId: prevId, data: prevSubs });
  dispatch({ type: "round", data: round });
  dispatch({ type: "conn", conn: "open" });

  const setContract = (id: string, status: Contract["status"]) => {
    const c = contracts.find((x) => x.id === id);
    if (!c) return;
    c.status = status;
    dispatch({ type: "contract", data: { ...c } });
  };

  const redUids = [3, 5, 7, 1, 8];
  const blueUids = [4, 6, 2, 8];

  let lastBlockAt = sec();
  const tick = () => {
    const t = sec();
    if (t - lastBlockAt >= BLOCK_S) {
      block += 1;
      lastBlockAt = t;
    }
    round = { ...round, currentBlock: block };

    // Commitments trickle in during open phases.
    if (round.phase === "red" || round.phase === "blue") {
      const pool = round.phase === "red" ? redUids : blueUids;
      const mech = round.phase === "red" ? 0 : 1;
      const done = new Set(commits.filter((c) => c.mechanism === mech).map((c) => c.uid));
      const left = pool.filter((u) => !done.has(u));
      if (left.length && Math.random() < 0.22) {
        const uid = left[Math.floor(Math.random() * left.length)];
        const c: Commitment = { uid, hotkey: hotkey(uid), mechanism: mech, hash: fakeHash(64, Math.floor(Math.random() * 1e6)), block, at: t };
        commits = [...commits, c];
        round = { ...round, commitmentCount: commits.length };
        dispatch({ type: "commitment", roundId: round.id, data: c });
      }
    }

    // Phase machine.
    if (round.phase === "red" && t >= round.redDeadline) {
      round = { ...round, phase: "blue" };
      setContract(round.contractId, "exploited");
    } else if (round.phase === "blue" && t >= round.blueDeadline) {
      round = { ...round, phase: "scoring" };
    } else if (round.phase === "scoring" && t >= round.blueDeadline + SCORING_S) {
      round = { ...round, phase: "closed", closedAt: t, winnerRed: 3, winnerBlue: 4 };
      setContract(round.contractId, "patched");
      const subs = makeSubmissions(round.id, roundNo, t);
      subs.forEach((s, i) => {
        traceTimers.push(setTimeout(() => {
          dispatch({ type: "submission", data: s });
          s.trace.forEach((line, j) => traceTimers.push(setTimeout(() => dispatch({ type: "trace", data: { submissionId: s.id, line } }), 120 * j)));
        }, 500 + i * 700));
      });
      // Nudge incentives to show weights moving.
      neurons.forEach((n) => {
        if (n.isValidator) return;
        const j = () => (Math.random() - 0.5) * 0.04;
        n.incentive = [Math.max(0, n.incentive[0] + j()), Math.max(0, n.incentive[1] + j())];
        n.ema = n.incentive;
        n.emission = [(n.incentive[0] * 0.246).toFixed(6), (n.incentive[1] * 0.164).toFixed(6)];
      });
      traceTimers.push(setTimeout(() => dispatch({ type: "metagraph", data: metagraph() }), 5000));
    } else if (round.phase === "closed" && round.closedAt && t >= round.closedAt + CLOSED_S) {
      dispatch({ type: "round", data: round });
      roundNo += 1;
      const contract: Contract = { id: `vault-reentrancy@${rid(roundNo)}`, seedId: "vault-reentrancy", name: "EtherVault", vulnClass: "reentrancy", invariant: "vault ETH balance >= sum of deposits", source: VAULT_SOURCE, status: "active", addedAt: t };
      contracts.push(contract);
      dispatch({ type: "contract", data: contract });
      commits = [];
      round = { id: rid(roundNo), contractId: contract.id, phase: "red", startedAt: t, redDeadline: t + RED_S, blueDeadline: t + RED_S + BLUE_S, closedAt: null, startBlock: block, currentBlock: block, commitmentCount: 0, winnerRed: null, winnerBlue: null };
    }
    dispatch({ type: "round", data: round });
  };

  const iv = setInterval(tick, 1000);
  return () => {
    clearInterval(iv);
    traceTimers.forEach(clearTimeout);
    traceTimers = [];
  };
}
