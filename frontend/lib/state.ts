import type { Commitment, Contract, Metagraph, Round, Submission, TraceLine } from "./types";

export type Source = "mock" | "live";
export type ConnState = "connecting" | "open" | "error";

export interface TelemetryState {
  source: Source;
  conn: ConnState;
  round: Round | null;
  rounds: Round[]; // newest first
  contracts: Contract[];
  commitments: Record<string, Commitment[]>; // by round id
  submissions: Record<string, Submission[]>; // by round id, closed rounds only
  traces: Record<string, string[]>; // streamed trace lines by submission id
  metagraph: Metagraph | null;
  lastEventAt: number;
  feed: FeedItem[]; // newest first, capped
}

export interface FeedItem {
  key: string;
  at: number;
  kind: "phase" | "commitment" | "submission" | "contract" | "weights";
  text: string;
  mechanism?: 0 | 1;
}

export type Action =
  | { type: "conn"; conn: ConnState }
  | { type: "round"; data: Round }
  | { type: "rounds"; data: Round[] }
  | { type: "contract"; data: Contract }
  | { type: "contracts"; data: Contract[] }
  | { type: "commitment"; data: Commitment; roundId: string }
  | { type: "commitments"; data: Commitment[]; roundId: string }
  | { type: "submission"; data: Submission }
  | { type: "submissions"; data: Submission[]; roundId: string }
  | { type: "trace"; data: TraceLine }
  | { type: "metagraph"; data: Metagraph };

export const initialState = (source: Source): TelemetryState => ({
  source,
  conn: "connecting",
  round: null,
  rounds: [],
  contracts: [],
  commitments: {},
  submissions: {},
  traces: {},
  metagraph: null,
  lastEventAt: 0,
  feed: [],
});

const MAX_FEED = 60;
const now = () => Math.floor(Date.now() / 1000);

function pushFeed(feed: FeedItem[], item: FeedItem) {
  return [item, ...feed].slice(0, MAX_FEED);
}

function upsertRound(rounds: Round[], r: Round) {
  const rest = rounds.filter((x) => x.id !== r.id);
  return [r, ...rest].sort((a, b) => b.startedAt - a.startedAt).slice(0, 50);
}

export function reducer(s: TelemetryState, a: Action): TelemetryState {
  const t = now();
  switch (a.type) {
    case "conn":
      return { ...s, conn: a.conn };
    case "round": {
      const prev = s.rounds.find((r) => r.id === a.data.id);
      let feed = s.feed;
      if (!prev || prev.phase !== a.data.phase) {
        const label = { red: "Red phase open: exploits accepted", blue: "Blue phase open: patches accepted", scoring: "Scoring in sandbox", closed: "Round closed, submissions revealed" }[a.data.phase];
        feed = pushFeed(feed, { key: `p-${a.data.id}-${a.data.phase}`, at: t, kind: "phase", text: `${a.data.id} · ${label}` });
      }
      const isCurrent = !s.round || a.data.startedAt >= s.round.startedAt;
      return { ...s, round: isCurrent ? a.data : s.round, rounds: upsertRound(s.rounds, a.data), feed, lastEventAt: t };
    }
    case "rounds":
      return { ...s, rounds: a.data.reduce(upsertRound, s.rounds), lastEventAt: t };
    case "contract": {
      const exists = s.contracts.some((c) => c.id === a.data.id);
      const contracts = exists ? s.contracts.map((c) => (c.id === a.data.id ? a.data : c)) : [...s.contracts, a.data];
      return { ...s, contracts, lastEventAt: t, feed: pushFeed(s.feed, { key: `c-${a.data.id}-${a.data.status}`, at: t, kind: "contract", text: `${a.data.name} → ${a.data.status}` }) };
    }
    case "contracts":
      return { ...s, contracts: a.data, lastEventAt: t };
    case "commitment": {
      const list = s.commitments[a.roundId] ?? [];
      if (list.some((c) => c.hash === a.data.hash)) return s;
      return {
        ...s,
        commitments: { ...s.commitments, [a.roundId]: [...list, a.data] },
        lastEventAt: t,
        feed: pushFeed(s.feed, { key: `m-${a.data.hash}`, at: a.data.at, kind: "commitment", mechanism: a.data.mechanism, text: `UID ${a.data.uid} committed ${a.data.hash.slice(0, 10)}… @ #${a.data.block}` }),
      };
    }
    case "commitments":
      return { ...s, commitments: { ...s.commitments, [a.roundId]: a.data }, lastEventAt: t };
    case "submission": {
      const list = s.submissions[a.data.roundId] ?? [];
      const next = [...list.filter((x) => x.id !== a.data.id), a.data];
      const verdict = a.data.passed && !a.data.duplicateOf ? `score ${a.data.score.toFixed(2)}` : a.data.duplicateOf ? "duplicate" : `rejected: ${a.data.rejectReason ?? "failed"}`;
      return {
        ...s,
        submissions: { ...s.submissions, [a.data.roundId]: next },
        lastEventAt: t,
        feed: pushFeed(s.feed, { key: `s-${a.data.id}`, at: t, kind: "submission", mechanism: a.data.mechanism, text: `UID ${a.data.uid} ${a.data.mechanism === 0 ? "exploit" : "patch"} revealed · ${verdict}` }),
      };
    }
    case "submissions": {
      // Backfill the log from revealed results so a fresh page is not empty.
      let feed = s.feed;
      for (const x of [...a.data].sort((p, q) => p.submittedAt - q.submittedAt)) {
        const key = `s-${x.id}`;
        if (feed.some((f) => f.key === key)) continue;
        const verdict = x.passed && !x.duplicateOf ? `score ${x.score.toFixed(2)}` : x.duplicateOf ? "duplicate" : `rejected: ${x.rejectReason ?? "failed"}`;
        feed = [...feed, { key, at: Math.floor(x.submittedAt), kind: "submission" as const, mechanism: x.mechanism, text: `${x.roundId} · UID ${x.uid} ${x.mechanism === 0 ? "exploit" : "patch"} · ${verdict}` }];
      }
      feed = [...feed].sort((p, q) => q.at - p.at).slice(0, MAX_FEED);
      return { ...s, submissions: { ...s.submissions, [a.roundId]: a.data }, feed, lastEventAt: t };
    }
    case "trace": {
      const lines = s.traces[a.data.submissionId] ?? [];
      return { ...s, traces: { ...s.traces, [a.data.submissionId]: [...lines, a.data.line] }, lastEventAt: t };
    }
    case "metagraph": {
      const fresh = !s.metagraph || s.metagraph.block !== a.data.block;
      return {
        ...s,
        metagraph: a.data,
        lastEventAt: t,
        feed: fresh && s.metagraph ? pushFeed(s.feed, { key: `w-${a.data.block}`, at: t, kind: "weights", text: `Weights set · metagraph @ #${a.data.block}` }) : s.feed,
      };
    }
  }
}
