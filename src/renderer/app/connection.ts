import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiError, DesktopBridge } from "../../shared/ipc.types";

export type ConnectionStatus =
  | "checking"
  | "connected"
  | "unavailable"
  | "configuration"
  | "error";

export interface ConnectionState {
  status: ConnectionStatus;
  checkedAt: Date | null;
  /** Human-readable detail for the workspace notice; never raw transport text. */
  detail: string | null;
}

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

/** Short label and tone for the top-bar indicator. Text, not colour alone. */
export function describeConnection(status: ConnectionStatus): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case "connected":
      return { label: "Connected", tone: "success" };
    case "checking":
      return { label: "Checking connection…", tone: "neutral" };
    case "unavailable":
      return { label: "Accounting service unavailable", tone: "warning" };
    case "configuration":
      return { label: "API configuration needed", tone: "warning" };
    case "error":
      return { label: "Connection error", tone: "danger" };
  }
}

const BRIDGE_UNAVAILABLE =
  "The desktop connection service is unavailable. Restart the application.";

function classify(error: ApiError): Pick<ConnectionState, "status" | "detail"> {
  switch (error.kind) {
    case "network":
      return {
        status: "unavailable",
        detail:
          "The desktop could not reach the accounting service at the configured address.",
      };
    case "timeout":
      return {
        status: "unavailable",
        detail: "The accounting service did not respond in time.",
      };
    case "configuration":
      // Configuration messages are authored in the main process and safe to show.
      return { status: "configuration", detail: error.message };
    default:
      return {
        status: "error",
        detail: "The accounting service responded unexpectedly.",
      };
  }
}

const INITIAL: ConnectionState = {
  status: "checking",
  checkedAt: null,
  detail: null,
};

/**
 * Tracks API liveness through the fixed health bridge method. Checks once on
 * mount; `check()` re-runs the same safe probe. Concurrent calls collapse into
 * the in-flight request.
 */
export function useApiConnection(bridge: DesktopBridge | null): {
  state: ConnectionState;
  check: () => Promise<void>;
} {
  const [state, setState] = useState<ConnectionState>(INITIAL);
  const pending = useRef<Promise<void> | null>(null);
  const mounted = useRef(true);

  const check = useCallback((): Promise<void> => {
    if (pending.current) return pending.current;
    setState((current) => ({ ...current, status: "checking", detail: null }));
    const run = (async () => {
      let next: ConnectionState;
      try {
        if (!bridge) throw new Error("bridge unavailable");
        const result = await bridge.checkHealth();
        next = result.ok
          ? { status: "connected", checkedAt: new Date(), detail: null }
          : { ...classify(result.error), checkedAt: new Date() };
      } catch {
        next = {
          status: "error",
          checkedAt: new Date(),
          detail: BRIDGE_UNAVAILABLE,
        };
      }
      if (mounted.current) setState(next);
    })().finally(() => {
      pending.current = null;
    });
    pending.current = run;
    return run;
  }, [bridge]);

  useEffect(() => {
    mounted.current = true;
    void check();
    return () => {
      mounted.current = false;
    };
  }, [check]);

  return { state, check };
}
