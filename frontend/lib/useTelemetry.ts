"use client";
import { useEffect, useReducer, useState } from "react";
import { startLive } from "./live";
import { startMock } from "./mock";
import { initialState, reducer } from "./state";

export const TELEMETRY_URL = process.env.NEXT_PUBLIC_TELEMETRY_URL ?? "";

export function useTelemetry() {
  const source = TELEMETRY_URL ? "live" : "mock";
  const [state, dispatch] = useReducer(reducer, source, initialState);
  useEffect(() => (source === "live" ? startLive(TELEMETRY_URL, dispatch) : startMock(dispatch)), [source]);
  return { state, dispatch };
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const first = setTimeout(tick, 0);
    const iv = setInterval(tick, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(iv);
    };
  }, [intervalMs]);
  return now;
}
