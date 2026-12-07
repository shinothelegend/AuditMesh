"use client";
import Link from "next/link";
import { AnimatePresence, animate, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { mmss, weiToEth } from "@/lib/format";
import { useT } from "@/lib/telemetry-context";
import type { Round } from "@/lib/types";
import { useNow } from "@/lib/useTelemetry";
import { CountUp, EASE, Magnetic, Parallax, Reveal, Stagger, StaggerItem, VelocityMarquee, motion } from "./motion";
import { PhaseTimeline } from "./PhaseTimeline";
import { Dot, Ticks } from "./ui";

/* The seed set the validator mutates each round (backend/auditmesh/tasks). */
const CLASSES = [
  "reentrancy", "access control", "oracle manipulation", "unchecked return value", "unprotected initializer",
  "integer underflow", "arbitrary delegatecall", "missing state update", "msg.value in loop", "rounding direction",
];

/* ---------------------------------------------------------------- loader */

function Loader() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(true);
  const [instant, setInstant] = useState(false);
  const n = useMotionValue(0);
  const pct = useTransform(n, (v) => String(Math.round(v)).padStart(3, "0"));
  useEffect(() => {
    // First visit in a session counts to 100; later visits jump straight to the wipe.
    const seen = reduce || sessionStorage.getItem("am-loaded") === "1";
    sessionStorage.setItem("am-loaded", "1");
    const c = animate(n, 100, { duration: seen ? 0 : 1.3, ease: [0.65, 0, 0.35, 1], onComplete: () => { setInstant(seen); setShow(false); } });
    return () => c.stop();
  }, [reduce, n]);
  return (
    <AnimatePresence custom={instant}>
      {show && (
        <motion.div
          aria-hidden
          custom={instant}
          variants={{ exit: (fast: boolean) => (fast ? { opacity: 0, transition: { duration: 0 } } : { clipPath: "inset(0 0 100% 0)", transition: { duration: 0.8, ease: EASE } }) }}
          exit="exit"
          className="flip fixed inset-0 z-[70] flex flex-col justify-between p-4 sm:p-8 [animation:loader-failsafe_0s_4s_forwards]"
          initial={{ clipPath: "inset(0 0 0% 0)" }}
        >
          <span />
          <div className="flex items-end justify-end">
            <span className="display text-[34vw] leading-[0.78] sm:text-[22vw]"><motion.span>{pct}</motion.span><span className="text-[0.3em]">%</span></span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------------------------------------------------------------- hero */

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const x1 = useTransform(scrollYProgress, [0, 1], ["0%", "-8%"]);
  const x2 = useTransform(scrollYProgress, [0, 1], ["0%", "6%"]);
  const x3 = useTransform(scrollYProgress, [0, 1], ["0%", "-4%"]);
  const fade = useTransform(scrollYProgress, [0, 0.9], [1, 0.15]);
  const line = (text: string, cls: string, x: typeof x1, delay: number, align = "") => (
    <span className={`-mt-[0.06em] block overflow-hidden pt-[0.06em] pb-[0.02em] ${align}`}>
      <motion.span className="block" style={reduce ? undefined : { x }}>
        <motion.span className={`block ${cls}`} initial={{ y: "102%" }} animate={{ y: "0%" }} transition={{ duration: 1, delay, ease: EASE }}>{text}</motion.span>
      </motion.span>
    </span>
  );
  return (
    <section ref={ref} className="wrap relative pt-6 sm:pt-8" aria-labelledby="hero-h">
      <motion.p className="mb-6 max-w-xl text-[17px] leading-relaxed text-mute sm:mb-10 sm:text-[19px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.2 }}>
        AuditMesh is a Bittensor subnet where miners race to exploit a fresh vulnerable contract, then race to patch it. A Foundry sandbox decides who was right.
      </motion.p>
      <motion.h1 id="hero-h" className="display text-[clamp(76px,12.6vw,196px)] leading-[0.92] sm:leading-[0.84] text-ink" style={reduce ? undefined : { opacity: fade }}>
        <span className="block">
          {line("Break it.", "text-red", x1, 0.1)}
          {line("Patch it.", "outline-type", x2, 0.22, "text-right")}
          {line("Get paid.", "stripe-type", x3, 0.34)}
        </span>
      </motion.h1>
      <motion.div className="mt-6 flex flex-wrap items-center justify-between gap-5 border-t border-line pt-5" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.6, ease: EASE }}>
        <div className="flex flex-wrap gap-3">
          <Cta href="/arena" primary>Enter the arena</Cta>
          <Cta href="#round">How a round works</Cta>
        </div>
      </motion.div>
    </section>
  );
}

function Cta({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <Magnetic strength={0.2}>
      <Link
        href={href}
        className={`group relative inline-flex min-h-12 items-center gap-3 overflow-hidden px-5 font-mono text-[12.5px] tracking-[0.1em] uppercase transition-transform duration-200 active:scale-[0.97] ${
          primary ? "bg-ink text-bg" : "border border-line-strong text-ink"
        }`}
      >
        <span aria-hidden className={`absolute inset-0 origin-bottom scale-y-0 transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-y-100 ${primary ? "bg-acid" : "bg-ink"}`} />
        <span className={`relative transition-colors duration-300 ${primary ? "group-hover:text-coal" : "group-hover:text-bg"}`}>{children}</span>
        <span aria-hidden className={`relative inline-block transition-[transform,color] duration-300 group-hover:rotate-45 ${primary ? "group-hover:text-coal" : "group-hover:text-bg"}`}>↗</span>
      </Link>
    </Magnetic>
  );
}

/* ---------------------------------------------------------------- live round strip */

function LiveRound() {
  const { state: s } = useT();
  const now = useNow();
  const r = s.round;
  const c = r ? s.contracts.find((x) => x.id === r.contractId) : undefined;
  const commits = r ? s.commitments[r.id] ?? [] : [];
  const tone = r?.phase === "red" ? "red" : r?.phase === "blue" ? "blue" : r?.phase === "scoring" ? "amber" : "acid";
  const clock = !r || !now ? "--:--" : r.phase === "red" ? mmss(r.redDeadline - now) : r.phase === "blue" ? mmss(r.blueDeadline - now) : r.phase;
  return (
    <motion.section
      aria-label="Live round"
      className="wrap mt-14 sm:mt-20"
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1, delay: 0.7, ease: EASE }}
    >
      <div className="frame grid lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 p-5 sm:p-8">
          {r && (
            <div className="flex items-center gap-2.5 text-[14px] text-mute">
              <Dot tone={tone} pulse={r.phase !== "closed"} />
              {r.phase === "closed" ? "Round revealed" : r.phase === "scoring" ? "Scoring in the sandbox" : `${r.phase === "red" ? "Red" : "Blue"} phase live`}
              {c && <span>· {c.vulnClass.replace(/-/g, " ")}</span>}
            </div>
          )}
          {!r ? (
            <div className="py-10 font-mono text-[12.5px] text-mute">{s.conn === "error" ? "Validator unreachable. Retrying every 3 s." : "Waiting for the validator…"}</div>
          ) : (
            <>
              <div className="display mt-4 text-[56px] text-ink sm:text-[88px]">{c?.name ?? r.contractId}</div>
              {c && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-mute">Invariant: {c.invariant}</p>}
              <div className="mt-7"><PhaseTimeline round={r} now={now} /></div>
            </>
          )}
        </div>
        {r && (
          <div className="grid grid-cols-2 border-t border-line lg:w-[22rem] lg:grid-cols-1 lg:border-t-0 lg:border-l">
            <div className="flex flex-col justify-between gap-3 border-r border-line p-5 sm:p-8 lg:border-r-0 lg:border-b">
              <span className="text-[13px] text-mute">{r.phase === "red" || r.phase === "blue" ? "Phase ends in" : "Round is"}</span>
              <span className={`display text-[52px] tabular-nums sm:text-[72px] ${r.phase === "red" ? "text-red" : r.phase === "blue" ? "text-blue" : "text-ink"}`}>{clock}</span>
            </div>
            <div className="flex flex-col justify-between gap-3 p-5 sm:p-8">
              <span className="text-[13px] text-mute">Sealed commits</span>
              <span className="flex items-baseline gap-4 font-mono text-[13px]">
                <span className="text-red-soft"><span className="display text-[44px] text-red tabular-nums">{commits.filter((x) => x.mechanism === 0).length}</span> red</span>
                <span className="text-blue-soft"><span className="display text-[44px] text-blue tabular-nums">{commits.filter((x) => x.mechanism === 1).length}</span> blue</span>
              </span>
              <Link href={`/rounds/${r.id}`} className="group inline-flex min-h-11 items-center gap-2 font-mono text-[12px] tracking-[0.1em] text-ink uppercase">
                Open round <span aria-hidden className="inline-block transition-transform duration-300 group-hover:rotate-45">↗</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}

/* ---------------------------------------------------------------- tickers */

function Tickers() {
  return (
    <section aria-label="Vulnerability classes in the seed set" className="flip mt-20 sm:mt-28">
      <VelocityMarquee base={2.5} className="py-4 sm:py-6">
        {CLASSES.map((c) => (
          <span key={c} className="flex items-center gap-6 pr-6 sm:gap-10 sm:pr-10">
            <span className="display text-[52px] whitespace-nowrap text-ink sm:text-[88px]">{c}</span>
            <span aria-hidden className="h-3 w-3 shrink-0 bg-red sm:h-4 sm:w-4" />
          </span>
        ))}
      </VelocityMarquee>
    </section>
  );
}

/* ---------------------------------------------------------------- stats */

function Stats() {
  const { state: s } = useT();
  const closed = s.rounds.filter((r) => r.phase === "closed");
  const last = closed[0];
  const subs = last ? s.submissions[last.id] ?? [] : [];
  const landed = subs.filter((x) => x.mechanism === 0 && x.passed && !x.duplicateOf);
  const holding = subs.filter((x) => x.mechanism === 1 && x.passed && !x.duplicateOf);
  const caught = subs.filter((x) => x.duplicateOf || x.rejectReason).length;
  const drained = landed.reduce((a, x) => a + BigInt(x.drainedWei ?? "0"), BigInt(0));
  const cells: [string, ReactNode, string, string][] = [
    ["Rounds revealed", closed.length ? <CountUp value={closed.length} /> : "—", "scored in the Foundry sandbox", "text-ink"],
    ["Exploits landed", last ? <CountUp value={landed.length} /> : "—", last ? `last round ${last.id}` : "no round closed yet", "text-red"],
    ["Patches holding", last ? <CountUp value={holding.length} /> : "—", "every exploit blocked, tests green", "text-blue"],
    ["Cheats caught", last ? <CountUp value={caught} /> : "—", "duplicates and rejected payloads", "text-ink"],
    ["ETH drained", last ? <CountUp value={Number(weiToEth(drained.toString(), 0))} /> : "—", "in Anvil only, never mainnet", "text-ink"],
  ];
  return (
    <section className="wrap mt-24 sm:mt-36" aria-labelledby="stats-h">
      <h2 id="stats-h" className="sr-only">Latest validator numbers</h2>
      <Stagger className="mt-6 grid grid-cols-2 gap-px border-y border-line bg-line lg:grid-cols-5">
        {cells.map(([label, v, , tone], i) => (
          <StaggerItem key={label} className={`group flex flex-col justify-between gap-6 bg-bg px-4 py-6 sm:px-6 sm:py-8 ${i === 4 ? "col-span-2 lg:col-span-1" : ""}`}>
            <div className="text-[14px] text-mute">{label}</div>
            <div className={`display text-[84px] tabular-nums transition-transform duration-500 group-hover:-translate-y-1 sm:text-[120px] ${tone}`}>{v}</div>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

/* ---------------------------------------------------------------- mechanisms: the layout is the split */

function Mechanisms() {
  const { state: s } = useT();
  const split = s.metagraph?.split ?? [39321, 26214];
  const pct = (v: number) => Math.round((v / 65535) * 100);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const panel = (m: 0 | 1) => {
    const red = m === 0;
    const rows = red
      ? [["passes when", "the invariant is broken after attack()"], ["first unique exploit", "scores 1"], ["same AST as an earlier one", "scores 0"], ["same behaviour again", "0.5^k for the k-th rediscovery"]]
      : [["gates", "applies, compiles, no imports or assembly"], ["tests", "public + hidden unit tests and liveness"], ["blocks", "reference, all Red exploits, held-out variants"], ["ranked by", "fewest AST nodes changed, lowest gas"]];
    return (
      <motion.article
        className={`relative flex min-w-0 flex-col justify-between gap-10 overflow-hidden p-6 text-coal sm:p-10 ${red ? "bg-red" : "bg-blue"}`}
        initial={false}
        animate={wide ? { flexBasis: `${(split[m] / 65535) * 100}%` } : { flexBasis: "100%" }}
        transition={{ duration: 1.2, ease: EASE }}
      >
        <div>
          <div className="display text-[clamp(96px,14vw,220px)]">{pct(split[m])}%</div>
          <h3 className="wide mt-2 text-[26px] font-bold sm:text-[34px]">{red ? "Red Team" : "Blue Team"}</h3>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed">
            {red
              ? "Get the target, its tests and the invariant. Ship one attacker contract that breaks the invariant in a single attack() call."
              : "Get the target and the reference exploit. Ship a unified diff that blocks every exploit of the round while honest users keep working."}
          </p>
        </div>
        <ul className="border-t border-coal/30 font-mono text-[12.5px]">
          {rows.map(([k, v]) => (
            <li key={k} className="grid gap-0.5 border-b border-coal/30 py-2.5 sm:grid-cols-[minmax(0,11rem)_1fr] sm:gap-3">
              <span className="opacity-75">{k}</span><span>{v}</span>
            </li>
          ))}
        </ul>
      </motion.article>
    );
  };
  return (
    <section className="mt-24 sm:mt-36" aria-labelledby="mech-h" id="mechanisms">
      <div className="wrap grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-end">
        <div>
          <h2 id="mech-h" className="display text-[52px] text-ink sm:text-[112px]">
            <LineOnView>Every miner plays</LineOnView>
            <LineOnView delay={0.1}><span className="text-red">attacker</span> <span className="outline-type">&amp;</span> <span className="text-blue">defender</span></LineOnView>
          </h2>
        </div>
        <Reveal><p className="text-[16px] leading-relaxed text-mute">One UID, two roles. Each mechanism has its own weights and its own share of emission, drawn here at the live split.</p></Reveal>
      </div>
      <div className="wrap mt-10 flex flex-col gap-3 lg:flex-row">
        {panel(0)}
        {panel(1)}
      </div>
    </section>
  );
}

/** One masked display line that rises when it scrolls into view. */
function LineOnView({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.span className="-mt-[0.06em] block overflow-hidden pt-[0.06em] pb-[0.03em]" initial="hidden" whileInView="show" viewport={{ once: true, margin: "0px 0px -10% 0px" }}>
      <motion.span className="block" variants={{ hidden: { y: "110%" }, show: { y: "0%", transition: { duration: 0.9, delay, ease: EASE } } }}>{children}</motion.span>
    </motion.span>
  );
}

/* ---------------------------------------------------------------- round slider */

const STEPS: [string, string, string][] = [
  ["Publish", "validator", "Picks a seed contract and mutates it with a secret seed: renamed identifiers, jittered constants. Nobody can answer from memory."],
  ["Red phase", "mechanism 0", "Miners return an attacker contract and post sha256 of it on chain before the deadline block."],
  ["Blue phase", "mechanism 1", "Miners get the reference exploit, return a patch diff and commit its hash on chain."],
  ["Reveal", "validator", "Payloads are pulled privately. A hash that does not match, or one that landed late, is thrown out."],
  ["Sandbox", "forge test", "Every payload runs in Foundry against validator-owned harnesses. No network, no cheatcodes, 30M gas cap."],
  ["Weights", "yuma consensus", "EMA of round scores per mechanism, then set_weights for each, with commit-reveal on."],
];

function RoundSlider() {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 300, damping: 40 });
  const [idx, setIdx] = useState(0);
  const [max, setMax] = useState(0);
  const step = () => {
    const first = track.current?.children[0] as HTMLElement | undefined;
    return first ? first.offsetWidth + 12 : 400;
  };
  useEffect(() => {
    const measure = () => {
      if (!viewport.current || !track.current) return;
      setMax(Math.max(0, track.current.scrollWidth - viewport.current.offsetWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (viewport.current) ro.observe(viewport.current);
    return () => ro.disconnect();
  }, []);
  const go = (i: number) => {
    const n = Math.max(0, Math.min(STEPS.length - 1, i));
    setIdx(n);
    x.set(-Math.min(max, n * step()));
  };
  return (
    <section id="round" className="mt-24 scroll-mt-24 sm:mt-36" aria-labelledby="round-h">
      <div className="wrap flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id="round-h" className="display text-[52px] text-ink sm:text-[104px]">
            <LineOnView>Either the vault</LineOnView>
            <LineOnView delay={0.1}>drains <span className="outline-type">or it doesn&apos;t</span></LineOnView>
          </h2>
        </div>
        <div className="flex items-center gap-4">
          <span className="font-mono text-[13px] tabular-nums text-ink" aria-live="polite">
            <span className="relative inline-block h-[1.2em] w-[2ch] overflow-hidden align-bottom">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={idx} className="absolute inset-0" initial={{ y: "100%" }} animate={{ y: "0%" }} exit={{ y: "-100%" }} transition={{ duration: 0.35, ease: EASE }}>
                  {String(idx + 1).padStart(2, "0")}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="text-dim"> / {String(STEPS.length).padStart(2, "0")}</span>
          </span>
          <div className="flex">
            <button onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Previous step" className="grid h-12 w-12 place-items-center border border-line-strong font-mono text-ink transition-colors hover:bg-ink hover:text-bg disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink">←</button>
            <button onClick={() => go(idx + 1)} disabled={idx === STEPS.length - 1} aria-label="Next step" className="-ml-px grid h-12 w-12 place-items-center border border-line-strong font-mono text-ink transition-colors hover:bg-ink hover:text-bg disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink">→</button>
          </div>
        </div>
      </div>
      <div ref={viewport} className="wrap mt-10 overflow-hidden">
        <motion.div
          ref={track}
          className="flex cursor-grab touch-pan-y gap-3 active:cursor-grabbing"
          style={{ x: sx }}
          onPan={(_, i) => x.set(Math.max(-max - 60, Math.min(60, x.get() + i.delta.x)))}
          onPanEnd={(_, i) => go(Math.round((-x.get() - i.velocity.x * 0.15) / step()))}
          role="list"
        >
          {STEPS.map(([t, , d], i) => (
            <motion.article
              key={t}
              role="listitem"
              aria-current={i === idx ? "step" : undefined}
              className={`group relative flex h-[24rem] w-[82vw] max-w-[400px] shrink-0 flex-col justify-between overflow-hidden border p-6 select-none sm:w-[400px] sm:p-8 ${i === idx ? "flip border-bone" : "border-line bg-surface"}`}
              animate={{ opacity: i === idx ? 1 : 0.6 }}
              transition={{ duration: 0.5, ease: EASE }}
              onClick={() => go(i)}
            >
              <div className="display outline-type text-[150px] leading-[0.8] transition-transform duration-500 group-hover:-translate-y-2">{String(i + 1).padStart(2, "0")}</div>
              <div>
                <h3 className="wide text-[24px] font-bold text-ink">{t}</h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-mute text-pretty">{d}</p>
              </div>
            </motion.article>
          ))}
        </motion.div>
      </div>
      <div className="wrap mt-5">
        <div className="h-px bg-line">
          <motion.div className="h-full origin-left bg-ink" animate={{ scaleX: (idx + 1) / STEPS.length }} transition={{ duration: 0.6, ease: EASE }} />
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- defences: press-list rows */

const DEFENCES: [string, string][] = [
  ["Copying a rival", "Hash commitments go on chain before reveal; the first commit block wins."],
  ["Renaming variables", "A normalised AST hash strips names, literals and comments before dedup."],
  ["Forging the result", "The validator owns the test file, the deployment and the invariant check."],
  ["Cheatcodes and network", "vm.* calls are rejected statically; the sandbox has no network."],
  ["Bricking the contract", "Patches must keep honest deposit, withdraw and admin flows working."],
  ["Narrow patches", "Each patch faces every Red exploit of the round plus held-out variants."],
];

function Defences() {
  return (
    <section className="wrap mt-24 sm:mt-36" aria-labelledby="def-h">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-end">
        <div>
          <h2 id="def-h" className="display text-[52px] text-ink sm:text-[104px]">
            <LineOnView>Every known cheat</LineOnView>
            <LineOnView delay={0.1}>scores <span className="text-acid">zero</span></LineOnView>
          </h2>
        </div>
        <Reveal><p className="text-[15.5px] leading-relaxed text-mute">The test suite ships a cheating miner on purpose. Every round it submits duplicates, cheatcodes and patches that break the tests, and it never earns.</p></Reveal>
      </div>
      <Stagger className="mt-10 border-t border-line" gap={0.06}>
        {DEFENCES.map(([k, v]) => (
          <StaggerItem key={k} className="group relative overflow-hidden border-b border-line">
            <span aria-hidden className="absolute inset-0 origin-bottom scale-y-0 bg-bone transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-y-100" />
            <div className="relative grid items-baseline gap-x-8 gap-y-2 py-5 transition-[padding] duration-500 group-hover:px-4 sm:py-7 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <span className="wide text-[20px] font-bold text-ink transition-colors group-hover:text-coal sm:text-[30px]">{k}</span>
              <span className="text-[15px] leading-relaxed text-mute transition-colors group-hover:text-coal">{v}</span>
            </div>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

/* ---------------------------------------------------------------- cases: rounds that paid out */

function CaseCard({ r }: { r: Round }) {
  const { state: s } = useT();
  const c = s.contracts.find((x) => x.id === r.contractId);
  const subs = s.submissions[r.id] ?? [];
  const landed = subs.filter((x) => x.mechanism === 0 && x.passed && !x.duplicateOf);
  const drained = landed.reduce((a, x) => a + BigInt(x.drainedWei ?? "0"), BigInt(0));
  const area = useRef<HTMLDivElement>(null);
  const cx = useSpring(0, { stiffness: 300, damping: 30 });
  const cy = useSpring(0, { stiffness: 300, damping: 30 });
  const [hover, setHover] = useState(false);
  return (
    <StaggerItem as="article" className="min-w-0">
      <Link
        href={`/rounds/${r.id}`}
        className="group block"
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
        onPointerLeave={() => setHover(false)}
        onPointerMove={(e) => {
          const b = area.current?.getBoundingClientRect();
          if (!b) return;
          cx.set(e.clientX - b.left);
          cy.set(e.clientY - b.top);
        }}
      >
        <div ref={area} className="gridlines relative aspect-[4/3] overflow-hidden border border-line bg-surface">
          <div className="absolute inset-x-0 bottom-0 p-5">
            <div className="display outline-type truncate text-[56px] leading-[0.9] sm:text-[64px] 2xl:text-[76px]">{c?.name ?? r.contractId}</div>
          </div>
          <div className="absolute top-3 right-3 flex flex-col items-end gap-1 bg-surface/90 px-3 py-2 text-right">
            {drained > BigInt(0) ? (
              <>
                <span className="display text-[40px] text-red">{weiToEth(drained.toString(), 0)}</span>
                <span className="text-[12px] text-mute">ETH drained</span>
              </>
            ) : (
              <>
                <span className="display text-[40px] text-red">{landed.length}</span>
                <span className="text-[12px] text-mute">exploit{landed.length === 1 ? "" : "s"} landed</span>
              </>
            )}
          </div>
          <AnimatePresence>
            {hover && (
              <motion.span
                aria-hidden
                className="pointer-events-none absolute top-0 left-0 z-10 grid h-24 w-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-acid font-mono text-[11px] tracking-[0.1em] text-coal uppercase"
                style={{ x: cx, y: cy }}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
              >
                View ↗
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="wide truncate text-[20px] font-bold text-ink">{c?.name ?? r.contractId}</h3>
          </div>
          <span aria-hidden className="mt-1 font-mono text-[18px] text-ink transition-transform duration-300 group-hover:rotate-45">↗</span>
        </div>
        <p className="mt-2 text-[14px] text-mute">
          {c ? `${c.vulnClass.replace(/-/g, " ")} · ` : ""}
          <span className="text-red-soft">{r.winnerRed != null ? `exploit by UID ${r.winnerRed}` : "no exploit"}</span>
          {" · "}
          <span className="text-blue-soft">{r.winnerBlue != null ? `patch by UID ${r.winnerBlue}` : "no patch"}</span>
        </p>
      </Link>
    </StaggerItem>
  );
}

function Cases() {
  const { state: s } = useT();
  const closed = s.rounds.filter((r) => r.phase === "closed").slice(0, 3);
  return (
    <section className="wrap mt-24 sm:mt-36" aria-labelledby="cases-h">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id="cases-h" className="display text-[52px] text-ink sm:text-[104px]">
            <LineOnView>Work that</LineOnView>
            <LineOnView delay={0.1}><span className="outline-type">drained</span> a vault</LineOnView>
          </h2>
        </div>
        <Cta href="/rounds">All rounds</Cta>
      </div>
      {closed.length === 0 ? (
        <p className="mt-10 border-y border-line py-12 text-center font-mono text-[12.5px] text-mute">No round has closed yet. Results are sealed until the blue phase ends.</p>
      ) : (
        <Stagger className="mt-10 grid gap-x-4 gap-y-12 md:grid-cols-2 xl:grid-cols-3" gap={0.12}>
          {closed.map((r) => <CaseCard key={r.id} r={r} />)}
        </Stagger>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- leaders: portrait grid */

/** 5x5 mirrored identicon from a hotkey, so each miner gets a stable portrait. */
function Identicon({ seed, tone }: { seed: string; tone: "red" | "blue" }) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const cells: boolean[] = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) cells.push(((h >>> ((y * 3 + Math.min(x, 4 - x)) % 31)) & 1) === 1);
  return (
    <div className="grid aspect-square grid-cols-5 gap-[3px]" aria-hidden>
      {cells.map((on, i) => (
        <motion.span
          key={i}
          className={on ? (tone === "red" ? "bg-red" : "bg-blue") : "bg-well"}
          variants={{ hidden: { opacity: 0, scale: 0.4 }, show: { opacity: 1, scale: 1, transition: { duration: 0.4, delay: (i % 5) * 0.03 + Math.floor(i / 5) * 0.03 } } }}
        />
      ))}
    </div>
  );
}

function Leaders() {
  const { state: s } = useT();
  const miners = (s.metagraph?.neurons ?? []).filter((n) => !n.isValidator);
  const max = Math.max(0.0001, ...miners.flatMap((n) => n.incentive));
  const top = [...miners].sort((a, b) => Number(b.emission[0]) + Number(b.emission[1]) - Number(a.emission[0]) - Number(a.emission[1])).slice(0, 4);
  return (
    <section className="wrap mt-24 sm:mt-36" aria-labelledby="lead-h">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id="lead-h" className="display text-[52px] text-ink sm:text-[104px]"><LineOnView>Who is earning</LineOnView></h2>
        </div>
        <Cta href="/metagraph">Full metagraph</Cta>
      </div>
      {top.length === 0 ? (
        <p className="mt-10 border-y border-line py-12 text-center font-mono text-[12.5px] text-mute">Waiting for the metagraph…</p>
      ) : (
        <Stagger className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4" gap={0.1}>
          {top.map((n) => {
            const tone = n.incentive[0] >= n.incentive[1] ? "red" : "blue";
            return (
              <StaggerItem key={n.uid} className="group frame flex flex-col gap-4 p-3 transition-transform duration-500 hover:-translate-y-1.5 sm:p-4">
                <div className="transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.03]"><Identicon seed={n.hotkey} tone={tone} /></div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="display text-[40px] text-ink sm:text-[52px]">UID {n.uid}</span>
                  <span className="font-mono text-[12px] text-ink tabular-nums">{(Number(n.emission[0]) + Number(n.emission[1])).toFixed(3)} τ</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2"><Ticks v={n.incentive[0] / max} tone="red" className="w-full" /><span className="w-10 text-right font-mono text-[11px] text-mute tabular-nums">{n.incentive[0].toFixed(2)}</span></div>
                  <div className="flex items-center gap-2"><Ticks v={n.incentive[1] / max} tone="blue" className="w-full" /><span className="w-10 text-right font-mono text-[11px] text-mute tabular-nums">{n.incentive[1].toFixed(2)}</span></div>
                </div>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- final CTA band */

function FinalCta() {
  return (
    <section className="flip mt-24 overflow-hidden sm:mt-36" aria-labelledby="cta-h">
      <div className="wrap py-16 sm:py-28">
        <Parallax x={24}>
          <h2 id="cta-h" className="display text-[clamp(54px,13.5vw,210px)] text-ink">
            <LineOnView>Ready to break</LineOnView>
            <LineOnView delay={0.1}><span className="stripe-type">something?</span></LineOnView>
          </h2>
        </Parallax>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-line pt-6">
          <p className="max-w-md text-[16px] leading-relaxed text-mute">Watch exploits land and patches hold, read every trace, and see the weights move.</p>
          <div className="flex flex-wrap gap-3">
            <Cta href="/arena" primary>Enter the arena</Cta>
            <Cta href="/contracts">See the queue</Cta>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <div>
      <Loader />
      <Hero />
      <LiveRound />
      <Tickers />
      <Stats />
      <Mechanisms />
      <RoundSlider />
      <Defences />
      <Cases />
      <Leaders />
      <FinalCta />
    </div>
  );
}
