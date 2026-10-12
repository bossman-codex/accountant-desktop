import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiError, DesktopBridge, Result } from "../../shared/ipc.types";
import { getBridge } from "../app/bridge";

const BRIDGE_ERROR: ApiError = {
  code: "DESKTOP_BRIDGE_ERROR",
  message:
    "The desktop connection service is unavailable. Restart the application.",
  status: null,
  kind: "configuration",
  isNetworkError: false,
};

/** The typed desktop operations; null when the preload bridge is missing. */
export function useDesktop(): DesktopBridge | null {
  return useMemo(getBridge, []);
}

export type QueryState<T> =
  | { status: "loading"; data: T | null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: T | null; error: ApiError };

/**
 * Runs a bridge request and tracks its state. Re-runs when `key` changes;
 * responses from a superseded request are discarded. Components using it are
 * mounted inside OrganizationScope, so an organization switch remounts them
 * and nothing from the previous company survives.
 */
export function useQuery<T>(
  run: (() => Promise<Result<T>>) | null,
  key: string,
): QueryState<T> & { reload: () => void } {
  const [state, setState] = useState<QueryState<T>>({
    status: "loading",
    data: null,
    error: null,
  });
  const [tick, setTick] = useState(0);
  const version = useRef(0);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    const current = ++version.current;
    const execute = runRef.current;
    if (!execute) {
      setState({ status: "error", data: null, error: BRIDGE_ERROR });
      return;
    }
    setState((previous) => ({
      status: "loading",
      data: previous.data,
      error: null,
    }));
    execute()
      .then((result) => {
        if (current !== version.current) return;
        setState(
          result.ok
            ? { status: "ready", data: result.data, error: null }
            : { status: "error", data: null, error: result.error },
        );
      })
      .catch(() => {
        if (current === version.current)
          setState({ status: "error", data: null, error: BRIDGE_ERROR });
      });
    return () => {
      version.current += 1;
    };
  }, [key, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { ...state, reload };
}

// Remembered list context (search, filters, sort, selection) so opening a
// record and returning does not lose the accountant's place. In memory only,
// keyed per organization and module; cleared when the app restarts.
const remembered = new Map<string, unknown>();

export function useRememberedState<T>(
  key: string,
  initial: T,
): [T, (next: T | ((current: T) => T)) => void] {
  const [value, setValue] = useState<T>(() =>
    remembered.has(key) ? (remembered.get(key) as T) : initial,
  );
  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      setValue((current) => {
        const resolved =
          typeof next === "function"
            ? (next as (current: T) => T)(current)
            : next;
        remembered.set(key, resolved);
        return resolved;
      });
    },
    [key],
  );
  return [value, update];
}

/** Debounced copy of a value (search boxes). */
export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
