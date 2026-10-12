import { useCallback, useRef, useState } from "react";
import { ConfirmationDialog } from "../ConfirmationDialog";
import type { DecimalValue } from "../DecimalInput";

/**
 * Guards every form save against a second click: the request is started once
 * and `pending` stays true until it settles, so a slow service can never
 * produce two records.
 */
export function useSubmitGuard(): {
  pending: boolean;
  /** Runs `action` unless one is already running. */
  run: (action: () => Promise<void>) => void;
} {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const run = useCallback((action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    void action().finally(() => {
      inFlight.current = false;
      setPending(false);
    });
  }, []);
  return { pending, run };
}

/**
 * Lightweight unsaved-changes safeguard. Navigation that would discard
 * meaningful edits goes through `request`, which asks first while the form is
 * dirty and simply proceeds when it is not. Render `dialog` inside the form.
 */
export function useUnsavedGuard(
  dirty: boolean,
  options?: { title?: string; description?: string; confirmLabel?: string },
) {
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const request = useCallback(
    (action: () => void) => {
      if (dirty) setPending({ run: action });
      else action();
    },
    [dirty],
  );
  const dialog = (
    <ConfirmationDialog
      open={pending !== null}
      title={options?.title ?? "Discard your changes?"}
      description={
        options?.description ??
        "What you have entered here has not been saved and will be lost."
      }
      confirmLabel={options?.confirmLabel ?? "Discard"}
      destructive
      onConfirm={() => {
        const action = pending?.run;
        setPending(null);
        action?.();
      }}
      onCancel={() => setPending(null)}
    />
  );
  return { request, dialog, asking: pending !== null };
}

export interface DecimalField {
  /** Exactly what is in the box. */
  text: string;
  /** Canonical decimal text once the entry is valid, otherwise null. */
  value: string | null;
  error: string | null;
  onChange: (next: DecimalValue) => void;
  set: (text: string) => void;
  reset: () => void;
  setError: (message: string | null) => void;
}

/**
 * State for one MoneyInput or DecimalInput. Amounts stay exact decimal text
 * from the keyboard to the accounting service; nothing becomes a JavaScript
 * number on the way.
 */
export function useDecimalField(initial = ""): DecimalField {
  const [state, setState] = useState<DecimalValue>({
    text: initial,
    value: initial || null,
    error: null,
  });
  const [override, setOverride] = useState<string | null>(null);
  return {
    text: state.text,
    value: state.value,
    error: override ?? state.error,
    onChange: (next) => {
      setOverride(null);
      setState(next);
    },
    set: (text) => {
      setOverride(null);
      setState({ text, value: text || null, error: null });
    },
    reset: () => {
      setOverride(null);
      setState({ text: "", value: null, error: null });
    },
    setError: setOverride,
  };
}
