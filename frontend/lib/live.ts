// Live client for the backend telemetry API (v1): REST snapshot + SSE stream.
import type { Action } from "./state";
import type { Commitment, Contract, Metagraph, Round, Submission, TraceLine } from "./types";

async function get<T>(base: string, path: string): Promise<T | null> {
  try {
    const r = await fetch(`${base}${path}`, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

export async function loadRound(base: string, id: string, dispatch: (a: Action) => void, closed = true) {
  // the API answers 403 for submissions of an open round, so only ask once it is closed
  const [commits, subs] = await Promise.all([
    get<Commitment[]>(base, `/api/rounds/${id}/commitments`),
    closed ? get<Submission[]>(base, `/api/rounds/${id}/submissions`) : Promise.resolve(null),
  ]);
  if (commits) dispatch({ type: "commitments", roundId: id, data: commits });
  if (subs) dispatch({ type: "submissions", roundId: id, data: subs });
}

export function startLive(base: string, dispatch: (a: Action) => void): () => void {
  let stopped = false;
  let es: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let currentRoundId: string | null = null;

  const snapshot = async () => {
    const [contracts, rounds, current, mg] = await Promise.all([
      get<Contract[]>(base, "/api/contracts"),
      get<Round[]>(base, "/api/rounds?limit=20"),
      get<Round>(base, "/api/rounds/current"),
      get<Metagraph>(base, "/api/metagraph"),
    ]);
    if (contracts) dispatch({ type: "contracts", data: contracts });
    if (rounds) dispatch({ type: "rounds", data: rounds });
    if (mg) dispatch({ type: "metagraph", data: mg });
    if (current) {
      currentRoundId = current.id;
      dispatch({ type: "round", data: current });
      await loadRound(base, current.id, dispatch, current.phase === "closed");
    }
    const lastClosed = rounds?.find((r) => r.phase === "closed");
    if (lastClosed) await loadRound(base, lastClosed.id, dispatch);
  };

  const connect = () => {
    if (stopped) return;
    dispatch({ type: "conn", conn: "connecting" });
    es = new EventSource(`${base}/api/stream`);
    es.onopen = () => dispatch({ type: "conn", conn: "open" });
    es.onerror = () => {
      dispatch({ type: "conn", conn: "error" });
      es?.close();
      if (!stopped) retry = setTimeout(() => { snapshot().then(connect); }, 3000);
    };
    const on = <T,>(name: string, fn: (d: T) => void) =>
      es!.addEventListener(name, (e) => {
        try { fn(JSON.parse((e as MessageEvent).data) as T); } catch { /* ignore malformed */ }
      });
    on<Round>("round", (r) => {
      if (currentRoundId && r.id !== currentRoundId && r.startedAt) currentRoundId = r.id;
      dispatch({ type: "round", data: r });
    });
    on<Contract>("contract", (c) => dispatch({ type: "contract", data: c }));
    on<Commitment>("commitment", (c) => {
      const rid = c.roundId ?? currentRoundId;
      if (rid) dispatch({ type: "commitment", roundId: rid, data: c });
    });
    on<Submission>("submission", (s) => dispatch({ type: "submission", data: s }));
    on<TraceLine>("trace", (t) => dispatch({ type: "trace", data: t }));
    on<Metagraph>("metagraph", (m) => dispatch({ type: "metagraph", data: m }));
  };

  snapshot().then(connect);
  return () => {
    stopped = true;
    es?.close();
    if (retry) clearTimeout(retry);
  };
}

export async function loadRoundMeta(base: string, id: string, dispatch: (a: Action) => void) {
  const r = await get<Round>(base, `/api/rounds/${id}`);
  if (r) dispatch({ type: "rounds", data: [r] });
  await loadRound(base, id, dispatch, !r || r.phase === "closed");
  return !!r;
}
