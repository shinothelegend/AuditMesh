import { mmss } from "@/lib/format";
import type { Round } from "@/lib/types";

const STEPS = [
  { id: "red", label: "Red · exploits", bar: "bg-red" },
  { id: "blue", label: "Blue · patches", bar: "bg-blue" },
  { id: "scoring", label: "Sandbox scoring", bar: "bg-amber" },
  { id: "closed", label: "Revealed", bar: "bg-acid" },
] as const;

export function PhaseTimeline({ round, now }: { round: Round; now: number }) {
  const idx = STEPS.findIndex((s) => s.id === round.phase);
  const progress = (i: number) => {
    if (i < idx) return 1;
    if (i > idx) return 0;
    if (!now) return 0;
    if (round.phase === "red") return Math.min(1, (now - round.startedAt) / Math.max(1, round.redDeadline - round.startedAt));
    if (round.phase === "blue") return Math.min(1, (now - round.redDeadline) / Math.max(1, round.blueDeadline - round.redDeadline));
    return 1;
  };
  const sub = (id: string) => {
    if (id === "red") return round.phase === "red" && now ? `${mmss(round.redDeadline - now)} left` : `ends ${new Date(round.redDeadline * 1000).toLocaleTimeString("en-GB")}`;
    if (id === "blue") return round.phase === "blue" && now ? `${mmss(round.blueDeadline - now)} left` : `ends ${new Date(round.blueDeadline * 1000).toLocaleTimeString("en-GB")}`;
    if (id === "scoring") return "forge test in Anvil";
    return round.closedAt ? `at ${new Date(round.closedAt * 1000).toLocaleTimeString("en-GB")}` : "weights set";
  };
  return (
    <ol className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-4" aria-label="Round phases">
      {STEPS.map((st, i) => (
        <li key={st.id} aria-current={i === idx ? "step" : undefined}>
          <div className="h-1 bg-line">
            <div className={`h-full ${st.bar} ${i < idx ? "opacity-45" : ""} transition-[width] duration-700`} style={{ width: `${progress(i) * 100}%` }} />
          </div>
          <div className={`mt-2 caps text-[11px] ${i === idx ? "text-ink" : "text-mute"}`}>{st.label}</div>
          <div className="mt-0.5 font-mono text-[11px] text-dim tabular-nums">{sub(st.id)}</div>
        </li>
      ))}
    </ol>
  );
}
