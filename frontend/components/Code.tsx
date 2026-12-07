"use client";
import { useEffect, useRef } from "react";
import { sideBySide, type Side } from "@/lib/diff";
import { highlight } from "@/lib/solidity";

export function CodeView({ code, label }: { code: string; label?: string }) {
  const lines = code.replace(/\n$/, "").split("\n");
  return (
    <div className="min-w-0">
      {label && <div className="border-b border-line px-4 py-2 font-mono text-[11.5px] text-mute">{label}</div>}
      <pre className="overflow-x-auto py-2 font-mono text-[12.5px] leading-[1.7]" tabIndex={0} aria-label={label ?? "source code"}>
        {lines.map((l, i) => (
          <div key={i} className="flex hover:bg-raise/60">
            <span className="w-11 shrink-0 pr-3 text-right text-dim select-none">{i + 1}</span>
            <code className="pr-4 whitespace-pre text-ink">{highlight(l)}</code>
          </div>
        ))}
      </pre>
    </div>
  );
}

function Cell({ side }: { side: Side }) {
  if (!side) return <><span className="bg-well" /><span className="bg-well" /></>;
  const bg = side.kind === "del" ? "bg-red/12" : side.kind === "add" ? "bg-acid/10" : "";
  const mark = side.kind === "del" ? "−" : side.kind === "add" ? "+" : " ";
  const mc = side.kind === "del" ? "text-red" : side.kind === "add" ? "text-acid" : "text-dim";
  return (
    <>
      <span className={`pr-2 text-right text-dim select-none ${bg}`}>{side.n}</span>
      <code className={`overflow-hidden pr-3 text-ellipsis whitespace-pre text-ink ${bg}`}><span className={`${mc} select-none`}>{mark} </span>{highlight(side.text)}</code>
    </>
  );
}

function Unified({ diff }: { diff: string }) {
  let l = 0, r = 0;
  const out: { kind: "hunk" | "ctx" | "del" | "add"; text: string; ln: string; rn: string }[] = [];
  for (const raw of diff.replace(/\n$/, "").split("\n")) {
    if (raw.startsWith("--- ") || raw.startsWith("+++ ")) continue;
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(raw);
    if (h) { l = Number(h[1]) - 1; r = Number(h[2]) - 1; out.push({ kind: "hunk", text: raw, ln: "", rn: "" }); continue; }
    if (raw.startsWith("-")) out.push({ kind: "del", text: raw.slice(1), ln: String(++l), rn: "" });
    else if (raw.startsWith("+")) out.push({ kind: "add", text: raw.slice(1), ln: "", rn: String(++r) });
    else out.push({ kind: "ctx", text: raw.slice(1), ln: String(++l), rn: String(++r) });
  }
  return (
    <div className="overflow-x-auto py-1" tabIndex={0} aria-label="patch diff, unified">
      {out.map((o, i) =>
        o.kind === "hunk" ? (
          <div key={i} className="my-1 bg-violet/10 px-4 whitespace-pre text-violet">{o.text}</div>
        ) : (
          <div key={i} className={`flex ${o.kind === "del" ? "bg-red/12" : o.kind === "add" ? "bg-acid/10" : ""}`}>
            <span className="w-9 shrink-0 pr-2 text-right text-dim select-none">{o.ln}</span>
            <span className="w-9 shrink-0 pr-2 text-right text-dim select-none">{o.rn}</span>
            <code className="pr-4 whitespace-pre text-ink">
              <span className={`select-none ${o.kind === "del" ? "text-red" : o.kind === "add" ? "text-acid" : "text-dim"}`}>{o.kind === "del" ? "−" : o.kind === "add" ? "+" : " "} </span>
              {highlight(o.text)}
            </code>
          </div>
        ),
      )}
    </div>
  );
}

/** Solidity diff: side-by-side (original | patched) when the panel is wide, unified when narrow. */
export function DiffView({ diff }: { diff: string }) {
  const { rows, added, removed, file } = sideBySide(diff);
  return (
    <div className="@container min-w-0 font-mono text-[12.5px] leading-[1.7]">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-[11.5px]">
        <span className="text-ink">{file}</span>
        <span className="text-acid">+{added}</span>
        <span className="text-red">−{removed}</span>
      </div>
      <div className="@4xl:hidden"><Unified diff={diff} /></div>
      <div className="hidden overflow-x-auto @4xl:block" tabIndex={0} aria-label="patch diff, side by side">
        <div>
          <div className="grid grid-cols-2 border-b border-line text-[10.5px] tracking-[0.12em] text-mute uppercase">
            <div className="px-4 py-1.5">original</div>
            <div className="border-l border-line px-4 py-1.5">patched</div>
          </div>
          <div className="grid grid-cols-[2.75rem_1fr_2.75rem_1fr] py-1">
            {rows.map((r, i) =>
              r.type === "hunk" ? (
                <div key={i} className="col-span-4 my-1 bg-violet/10 px-4 text-violet">{r.header}</div>
              ) : (
                <div key={i} className="contents">
                  <Cell side={r.left} />
                  <Cell side={r.right} />
                </div>
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function lineClass(l: string) {
  if (/\[PASS\]|ok\.|all gates passed/.test(l)) return "text-acid";
  if (/\[FAIL|FAILED|REJECTED|Revert|BROKEN/.test(l)) return "text-red";
  if (/^\[⠊|^\[⠒|^\[⠢|Compiling|Solc/.test(l)) return "text-dim";
  if (/emit /.test(l)) return "text-violet";
  if (/::/.test(l)) return "text-blue-soft";
  if (/^validator:|^sandbox:/.test(l)) return "text-amber font-medium";
  return "text-ink/85";
}

/** Anvil / forge trace in a terminal well. `live` shows a caret while lines stream in. */
export function Terminal({ lines, live, className = "max-h-[420px]" }: { lines: string[]; live?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (live) ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [lines.length, live]);
  return (
    <div ref={ref} tabIndex={0} aria-label="execution trace" className={`overflow-auto bg-black/70 px-4 py-3 font-mono text-[12px] leading-[1.65] ${className}`}>
      <div className="text-dim">$ forge test -vvvv  <span className="text-dim/70"># anvil sandbox · no network · cheatcodes denied</span></div>
      {lines.map((l, i) => (
        <div key={i} className={`whitespace-pre ${lineClass(l)}`}>{l}</div>
      ))}
      {lines.length === 0 && !live && <div className="text-dim">(no trace recorded: the submission was rejected before execution)</div>}
      {live && <span className="caret inline-block h-3.5 w-2 bg-acid align-middle" />}
    </div>
  );
}
