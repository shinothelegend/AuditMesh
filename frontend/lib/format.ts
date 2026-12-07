export const short = (s: string, a = 6, b = 4) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);

export function weiToEth(wei: string | null, dp = 4) {
  if (!wei) return "0";
  const n = BigInt(wei);
  const whole = n / BigInt("1000000000000000000");
  const frac = (n % BigInt("1000000000000000000")).toString().padStart(18, "0").slice(0, dp);
  return dp > 0 ? `${whole}.${frac}` : `${whole}`;
}

export function mmss(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function ago(at: number, now: number) {
  const d = Math.max(0, Math.floor(now - at));
  if (!now) return "";
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  return `${Math.floor(d / 3600)}h ago`;
}

export const pct = (x: number, dp = 1) => `${(x * 100).toFixed(dp)}%`;
