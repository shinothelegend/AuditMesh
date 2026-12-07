"use client";
import { animate, motion, useAnimationFrame, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity, type HTMLMotionProps } from "framer-motion";
import { useEffect, useRef, type ReactNode } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;

/** Fade-and-rise when scrolled into view. */
export function Reveal({ children, delay = 0, y = 18, className, as = "div" }: { children: ReactNode; delay?: number; y?: number; className?: string; as?: "div" | "section" | "li" }) {
  const M = motion[as];
  return (
    <M
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.7, delay, ease: EASE }}
    >
      {children}
    </M>
  );
}

/** Container that staggers its <StaggerItem> children into view. */
export function Stagger({ children, className, gap = 0.07, ...rest }: { children: ReactNode; className?: string; gap?: number } & HTMLMotionProps<"div">) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
};

export function StaggerItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" | "article" }) {
  const M = motion[as];
  return <M className={className} variants={itemVariants}>{children}</M>;
}

/** Masked line reveal for display headlines. */
export function LineReveal({ lines, className, delay = 0 }: { lines: { text: ReactNode; className?: string }[]; className?: string; delay?: number }) {
  return (
    <span className={className}>
      {lines.map((l, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <motion.span
            className={`block ${l.className ?? ""}`}
            initial={{ y: "105%" }}
            animate={{ y: "0%" }}
            transition={{ duration: 0.9, delay: delay + i * 0.12, ease: EASE }}
          >
            {l.text}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/** Animated integer / decimal counter; starts when visible, re-animates on change. */
export function CountUp({ value, decimals = 0, className }: { value: number; decimals?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  useEffect(() => {
    if (!inView) return;
    if (reduce) { mv.set(value); return; }
    const c = animate(mv, value, { duration: 1.2, ease: EASE });
    return () => c.stop();
  }, [inView, value, reduce, mv]);
  return <motion.span ref={ref} className={className}>{text}</motion.span>;
}

/** Pointer-following glow for frames and cards. Sets --mx/--my used by .spot. */
export function useSpotlight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    el.addEventListener("pointermove", on);
    return () => el.removeEventListener("pointermove", on);
  }, []);
  return ref;
}

export { motion };

/* ---------- scrib3-reference primitives ---------- */

/** Endless ticker whose speed follows scroll velocity and flips direction with scroll direction. */
export function VelocityMarquee({ children, base = 2, className = "" }: { children: ReactNode; base?: number; className?: string }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const { scrollY } = useScroll();
  const vel = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const factor = useTransform(vel, [0, 1000], [0, 5], { clamp: false });
  const dir = useRef(1);
  useAnimationFrame((_, dt) => {
    if (reduce) return;
    const f = factor.get();
    if (f < 0) dir.current = -1; else if (f > 0) dir.current = 1;
    let move = dir.current * base * (dt / 1000);
    move += dir.current * move * Math.abs(f);
    x.set(wrap(-50, 0, x.get() - move));
  });
  const tx = useTransform(x, (v) => `${v}%`);
  return (
    <div className={`overflow-hidden ${className}`}>
      <motion.div className="flex w-max" style={{ x: tx }}>
        <div className="flex shrink-0">{children}</div>
        <div className="flex shrink-0" aria-hidden>{children}</div>
      </motion.div>
    </div>
  );
}

function wrap(min: number, max: number, v: number) {
  const r = max - min;
  return ((((v - min) % r) + r) % r) + min;
}

/** Translate children on scroll, relative to their own position in the viewport. */
export function Parallax({ children, y = 0, x = 0, className }: { children: ReactNode; y?: number; x?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const ty = useTransform(scrollYProgress, [0, 1], [y, -y]);
  const tx = useTransform(scrollYProgress, [0, 1], [x, -x]);
  return <motion.div ref={ref} className={className} style={reduce ? undefined : { y: ty, x: tx }}>{children}</motion.div>;
}

/** Letters rise one by one when scrolled into view (for big wordmarks). */
export function CharReveal({ text, className, gap = 0.04 }: { text: string; className?: string; gap?: number }) {
  return (
    <motion.span className={`inline-flex overflow-hidden ${className ?? ""}`} aria-label={text} initial="hidden" whileInView="show" viewport={{ once: true, margin: "0px 0px -5% 0px" }} variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}>
      {Array.from(text).map((ch, i) => (
        <motion.span key={i} aria-hidden className="inline-block" variants={{ hidden: { y: "110%" }, show: { y: "0%", transition: { duration: 0.9, ease: EASE } } }}>
          {ch === " " ? " " : ch}
        </motion.span>
      ))}
    </motion.span>
  );
}

/** Element drifts toward the pointer while hovered. */
export function Magnetic({ children, strength = 0.25, className }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const mx = useSpring(0, { stiffness: 260, damping: 18 });
  const my = useSpring(0, { stiffness: 260, damping: 18 });
  return (
    <motion.span
      ref={ref}
      className={`inline-flex ${className ?? ""}`}
      style={{ x: mx, y: my }}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        mx.set((e.clientX - r.left - r.width / 2) * strength);
        my.set((e.clientY - r.top - r.height / 2) * strength);
      }}
      onPointerLeave={() => { mx.set(0); my.set(0); }}
    >
      {children}
    </motion.span>
  );
}
