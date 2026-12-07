export type Side = { n: number; text: string; kind: "ctx" | "del" | "add" } | null;
export type Row = { type: "hunk"; header: string } | { type: "line"; left: Side; right: Side };

/** Parse a unified diff into side-by-side rows. */
export function sideBySide(diff: string): { rows: Row[]; added: number; removed: number; file: string } {
  const rows: Row[] = [];
  let l = 0, r = 0, added = 0, removed = 0, file = "";
  let dels: string[] = [];
  let adds: string[] = [];
  const flush = () => {
    const n = Math.max(dels.length, adds.length);
    for (let i = 0; i < n; i++) {
      rows.push({
        type: "line",
        left: i < dels.length ? { n: ++l, text: dels[i], kind: "del" } : null,
        right: i < adds.length ? { n: ++r, text: adds[i], kind: "add" } : null,
      });
    }
    dels = [];
    adds = [];
  };
  for (const raw of diff.replace(/\n$/, "").split("\n")) {
    if (raw.startsWith("--- ")) continue;
    if (raw.startsWith("+++ ")) { file = raw.slice(4).replace(/^b\//, ""); continue; }
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(raw);
    if (h) {
      flush();
      l = Number(h[1]) - 1;
      r = Number(h[2]) - 1;
      rows.push({ type: "hunk", header: raw });
      continue;
    }
    if (raw.startsWith("-")) { dels.push(raw.slice(1)); removed++; continue; }
    if (raw.startsWith("+")) { adds.push(raw.slice(1)); added++; continue; }
    flush();
    const text = raw.startsWith(" ") ? raw.slice(1) : raw;
    rows.push({ type: "line", left: { n: ++l, text, kind: "ctx" }, right: { n: ++r, text, kind: "ctx" } });
  }
  flush();
  return { rows, added, removed, file };
}
