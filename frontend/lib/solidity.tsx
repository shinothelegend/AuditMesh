import type { ReactNode } from "react";

const KEYWORDS = new Set("pragma solidity contract interface library function modifier event emit return returns require revert if else for while do break continue new delete public private internal external view pure payable constant immutable memory storage calldata import from as using is override virtual constructor receive fallback mapping struct enum unchecked assembly".split(" "));
const TYPES = new Set("address bool string bytes uint int uint8 uint16 uint32 uint64 uint112 uint128 uint256 int256 bytes32 bytes4".split(" "));
const BUILTINS = new Set("msg block tx this super true false keccak256 abi type".split(" "));

const TOKEN = /(\/\/.*$|\/\*.*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b0x[0-9a-fA-F]+\b|\b\d[\d_]*(?:e\d+)?\b|[A-Za-z_$][\w$]*|\s+|.)/g;

export function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let m: RegExpExecArray | null;
  let i = 0;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(line)) !== null) {
    const t = m[0];
    let cls = "";
    if (t.startsWith("//") || t.startsWith("/*")) cls = "text-dim italic";
    else if (t.startsWith('"') || t.startsWith("'")) cls = "text-amber";
    else if (/^(0x[0-9a-fA-F]+|\d)/.test(t)) cls = "text-red-soft";
    else if (KEYWORDS.has(t)) cls = "text-violet";
    else if (TYPES.has(t)) cls = "text-blue-soft";
    else if (BUILTINS.has(t)) cls = "text-acid";
    else if (/^[A-Z]/.test(t)) cls = "text-ink";
    out.push(cls ? <span key={i++} className={cls}>{t}</span> : t);
    if (t === "") break;
  }
  return out;
}
