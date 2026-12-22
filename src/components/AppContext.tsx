"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";

export interface Caps {
  mode: "demo" | "public-research";
  synthetic: boolean;
  trainingAvailable?: boolean;
  authenticated: boolean;
  scenario: { name: string; now: string; timezone: string; center: [number, number]; bbox: [number, number, number, number] } | null;
  db: "up" | "down";
  worker: { state: string; lastHeartbeat: string | null; runtime?: string };
  model: { provider: string; label: string; reachable: boolean; models: string[]; selected: string | null; reason?: string };
  collection: { enabled: boolean; paused: boolean; reason: string };
  map: { provider: string; offline: boolean };
  sources: { total: number; current: number; stale: number; failing: number; disabled: number };
  displayTimezone: string;
}
interface Toast { id: number; text: string; kind: "info" | "error" }
interface Ctx {
  caps: Caps | null;
  refreshCaps: () => Promise<void>;
  tz: string;
  toast: (text: string, kind?: "info" | "error") => void;
  setMode: (m: "demo" | "public-research") => Promise<void>;
  selection: string | null;
  setSelection: (id: string | null) => void;
}
const AppCtx = createContext<Ctx | null>(null);
export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [caps, setCaps] = useState<Caps | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [selection, setSelectionState] = useState<string | null>(null);
  const refreshCaps = useCallback(async () => {
    try {
      setCaps(await api<Caps>("/api/config/capabilities"));
    } catch {
      /* unauthorized handled globally */
    }
  }, []);
  useEffect(() => {
    void refreshCaps();
    try {
      setSelectionState(sessionStorage.getItem("meridian.selection"));
    } catch {}
    const onUnauth = () => {
      const next = encodeURIComponent(location.pathname);
      location.href = new URL(`/signin?next=${next}`, location.origin).href;
    };
    window.addEventListener("meridian:unauthorized", onUnauth);
    return () => window.removeEventListener("meridian:unauthorized", onUnauth);
  }, [refreshCaps]);
  const toast = useCallback((text: string, kind: "info" | "error" = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const setMode = useCallback(
    async (mode: "demo" | "public-research") => {
      await api("/api/mode", { body: { mode } });
      try {
        sessionStorage.removeItem("meridian.selection");
        sessionStorage.removeItem("meridian.lastRun");
      } catch {}
      location.reload();
    },
    [],
  );
  const setSelection = useCallback((id: string | null) => {
    setSelectionState(id);
    try {
      if (id) sessionStorage.setItem("meridian.selection", id);
      else sessionStorage.removeItem("meridian.selection");
    } catch {}
  }, []);
  const tz = caps?.displayTimezone ?? "America/New_York";
  const value = useMemo(() => ({ caps, refreshCaps, tz, toast, setMode, selection, setSelection }), [caps, refreshCaps, tz, toast, setMode, selection, setSelection]);
  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "error" : ""}`} role={t.kind === "error" ? "alert" : "status"}>
            {t.text}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}
