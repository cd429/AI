"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Fetch with cancellation of stale requests; re-runs when `key` changes. */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const seq = useRef(0);
  const depKey = JSON.stringify(deps);
  const load = useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    const ac = new AbortController();
    setLoading(true);
    try {
      const d = await api<T>(path, { signal: ac.signal });
      if (my === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current && (e as Error).name !== "AbortError") setError(e);
    } finally {
      if (my === seq.current) setLoading(false);
    }
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, depKey]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}
