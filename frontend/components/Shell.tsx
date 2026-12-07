"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, useScroll, useSpring } from "framer-motion";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useT } from "@/lib/telemetry-context";
import { CharReveal, EASE, motion } from "./motion";
import { Dot } from "./ui";

const NAV = [
  { href: "/arena", label: "Arena" },
  { href: "/rounds", label: "Rounds" },
  { href: "/contracts", label: "Contracts" },
  { href: "/metagraph", label: "Metagraph" },
];

export const NETWORK_LABEL: Record<string, string> = { mock: "mock chain", local: "localnet", test: "testnet", finney: "mainnet" };

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/" onClick={onClick} className="group flex min-h-11 items-center gap-2.5" aria-label="AuditMesh home">
      <svg width="24" height="24" viewBox="0 0 26 26" aria-hidden className="transition-transform duration-500 group-hover:rotate-90">
        <path d="M1 9V1h8" fill="none" stroke="var(--color-red)" strokeWidth="2.4" />
        <path d="M25 17v8h-8" fill="none" stroke="var(--color-blue)" strokeWidth="2.4" />
        <path d="M7 19 19 7" stroke="var(--color-ink)" strokeWidth="2.4" />
        <path d="M7 7l12 12" stroke="var(--color-ink)" strokeWidth="2.4" />
      </svg>
      <span className="display text-[22px] leading-none tracking-[0.01em] text-ink">AuditMesh</span>
    </Link>
  );
}

function usePath() {
  return usePathname();
}

function DesktopNav() {
  return (
    <Suspense fallback={<DesktopNavInner path="" />}>
      <DesktopNavWithPath />
    </Suspense>
  );
}
function DesktopNavWithPath() {
  return <DesktopNavInner path={usePath()} />;
}
function DesktopNavInner({ path }: { path: string }) {
  return (
    <nav aria-label="Main" className="flex items-center">
      {NAV.map((n) => {
        const active = path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`group relative flex min-h-11 items-center gap-1.5 px-3.5 font-mono text-[12px] tracking-[0.1em] uppercase transition-colors ${active ? "text-bg" : "text-mute hover:text-ink"}`}
          >
            {active && <motion.span layoutId="nav-pill" className="absolute inset-x-0 inset-y-1.5 bg-ink" transition={{ type: "spring", stiffness: 420, damping: 38 }} />}
            <span className="relative overflow-hidden">
              <span className="block transition-transform duration-300 group-hover:-translate-y-full">{n.label}</span>
              <span aria-hidden className="absolute inset-0 block translate-y-full transition-transform duration-300 group-hover:translate-y-0">{n.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Full-screen menu for small screens: huge condensed links stagger in. */
function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className="flip fixed inset-0 z-50 flex flex-col"
          initial={{ clipPath: "inset(0 0 100% 0)" }}
          animate={{ clipPath: "inset(0 0 0% 0)" }}
          exit={{ clipPath: "inset(0 0 100% 0)" }}
          transition={{ duration: 0.6, ease: EASE }}
        >
          <div className="wrap flex min-h-16 items-center justify-between">
            <Logo onClick={onClose} />
            <button onClick={onClose} className="min-h-11 px-2 font-mono text-[12px] tracking-[0.1em] uppercase" autoFocus>Close ✕</button>
          </div>
          <motion.nav aria-label="Main" className="wrap mt-6 flex flex-1 flex-col" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.2 } } }}>
            {[{ href: "/", label: "Home" }, ...NAV].map((n) => (
              <span key={n.href} className="block overflow-hidden border-b border-line">
                <motion.span className="block" variants={{ hidden: { y: "100%" }, show: { y: "0%", transition: { duration: 0.7, ease: EASE } } }}>
                  <Link href={n.href} onClick={onClose} className="block py-2">
                    <span className="display text-[64px] text-ink">{n.label}</span>
                  </Link>
                </motion.span>
              </span>
            ))}
          </motion.nav>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Route transition: the page fades and rises. */
function PageMotion({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={children}>
      <PageMotionInner>{children}</PageMotionInner>
    </Suspense>
  );
}
function PageMotionInner({ children }: { children: ReactNode }) {
  const path = usePath();
  return (
    <div key={path} className="relative">
      {path === "/" ? (
        // The landing runs its own loader wipe; a transformed wrapper here would trap its fixed overlay.
        children
      ) : (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
          {children}
        </motion.div>
      )}
    </div>
  );
}

function Status() {
  const { state: s } = useT();
  const label = s.conn === "open" ? (s.source === "mock" ? "Demo" : "Live") : s.conn === "connecting" ? "Connecting" : "Offline";
  return (
    <span className="flex items-center gap-2 text-[13px] text-mute" title={`stream ${s.conn}`}>
      <Dot tone={s.conn === "open" ? (s.source === "mock" ? "amber" : "acid") : s.conn === "connecting" ? "amber" : "red"} pulse={s.conn === "open"} />
      {label}
    </span>
  );
}

function ScrollBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 200, damping: 40 });
  return <motion.div aria-hidden className="absolute inset-x-0 bottom-[-1px] h-px origin-left bg-ink" style={{ scaleX }} />;
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-line sm:mt-32">
      <div className="wrap flex flex-wrap items-start justify-between gap-8 py-12">
        <p className="wide max-w-md text-[20px] leading-tight font-semibold text-ink">Red Team breaks it. Blue Team fixes it. The sandbox keeps score.</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-1">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="inline-flex min-h-11 items-center text-[15px] text-mute transition-colors hover:text-ink">{n.label}</Link>)}
        </nav>
      </div>
      <div className="wrap overflow-hidden pb-4">
        <CharReveal text="AUDITMESH" className="display w-full justify-between text-[20.5vw] leading-[0.8] text-ink xl:text-[300px]" />
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { state: s } = useT();
  const [menu, setMenu] = useState(false);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-bg">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="wrap flex min-h-16 items-center justify-between gap-6">
          <Logo />
          <div className="hidden lg:block"><DesktopNav /></div>
          <div className="flex items-center gap-4">
            <Status />
            <Link href="/arena" className="group hidden min-h-10 items-center gap-2 bg-ink px-4 font-mono text-[11.5px] tracking-[0.1em] text-bg uppercase transition-colors hover:bg-acid hover:text-coal sm:inline-flex">
              Enter arena <span aria-hidden className="inline-block transition-transform duration-300 group-hover:rotate-45">↗</span>
            </Link>
            <button onClick={() => setMenu(true)} aria-expanded={menu} aria-controls="mobile-menu" className="flex min-h-11 items-center gap-2 font-mono text-[12px] tracking-[0.1em] text-ink uppercase lg:hidden">
              <span aria-hidden className="flex w-5 flex-col gap-1"><span className="h-px bg-current" /><span className="h-px bg-current" /></span>Menu
            </button>
          </div>
        </div>
        <ScrollBar />
      </header>
      <MobileMenu open={menu} onClose={() => setMenu(false)} />
      {s.source === "mock" && (
        <div className="border-b border-amber/30 bg-amber/[0.06]">
          <p className="wrap py-1.5 text-center text-[12.5px] text-amber">
            Demo replay: simulated rounds, not chain data.
          </p>
        </div>
      )}
      <main id="main" className="w-full flex-1"><PageMotion>{children}</PageMotion></main>
      <Footer />
    </div>
  );
}
