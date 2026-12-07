"use client";
import { MotionConfig } from "framer-motion";
import { createContext, useContext, type Dispatch, type ReactNode } from "react";
import type { Action, TelemetryState } from "./state";
import { useTelemetry } from "./useTelemetry";

const Ctx = createContext<{ state: TelemetryState; dispatch: Dispatch<Action> } | null>(null);

export function TelemetryProvider({ children }: { children: ReactNode }) {
  const value = useTelemetry();
  return (
    <MotionConfig reducedMotion="user">
      <Ctx.Provider value={value}>{children}</Ctx.Provider>
    </MotionConfig>
  );
}

export function useT() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useT outside TelemetryProvider");
  return v;
}
