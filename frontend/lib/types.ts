// Telemetry API contract v1.1, owned by /backend. Source of truth: docs/telemetry-api.md at the repo root.
// Timestamps are unix seconds; token and wei amounts are decimal strings.

export type Mechanism = 0 | 1; // 0 = Red Team (exploit), 1 = Blue Team (patch)

export type Phase = "red" | "blue" | "scoring" | "closed";

export interface Round {
  id: string;
  contractId: string;
  phase: Phase;
  startedAt: number;
  redDeadline: number;
  blueDeadline: number;
  closedAt: number | null;
  startBlock: number;
  currentBlock: number;
  commitmentCount: number;
  winnerRed: number | null;
  winnerBlue: number | null;
}

export type ContractStatus = "queued" | "active" | "exploited" | "patched" | "unbroken";

export interface Contract {
  id: string;
  seedId: string;
  name: string;
  vulnClass: string;
  invariant: string;
  source: string;
  status: ContractStatus;
  addedAt: number;
}

export interface Commitment {
  roundId?: string; // v1.1 (additive); older payloads omit it
  uid: number;
  hotkey: string;
  mechanism: Mechanism;
  hash: string;
  block: number;
  at: number;
}

export interface Submission {
  id: string;
  roundId: string;
  uid: number;
  hotkey: string;
  mechanism: Mechanism;
  hash: string;
  astHash: string;
  duplicateOf: string | null;
  passed: boolean;
  rejectReason: string | null;
  testsPassed: number;
  testsTotal: number;
  exploitsBlocked: number | null;
  exploitsTotal: number | null;
  changedNodes: number | null;
  gasUsed: number;
  gasDelta: number | null;
  drainedWei: string | null;
  score: number;
  code: string; // mech 0: attacker Solidity; mech 1: unified diff vs contract.source
  trace: string[];
  submittedAt: number;
}

export interface Neuron {
  uid: number;
  hotkey: string;
  coldkey: string;
  stake: string;
  isValidator: boolean;
  incentive: [number, number];
  emission: [string, string];
  trust: number;
  ema: [number, number];
}

export interface Metagraph {
  netuid: number;
  network: "mock" | "local" | "test" | "finney";
  block: number;
  tempo: number;
  mechanismCount: number;
  split: [number, number];
  neurons: Neuron[];
}

export interface TraceLine {
  submissionId: string;
  line: string;
}

export interface RoundExport {
  round: Round;
  contract: Contract;
  commitments: Commitment[];
  submissions: Submission[];
  metagraph: Metagraph;
}
