import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Icon } from "../components/Icon";

/**
 * Brief confirmation that something the user did actually finished: a draft
 * saved, an invoice issued, a payment recorded, company settings saved.
 *
 * Deliberately narrow. A toast confirms an outcome the user can already see the
 * result of; it never carries information they need to act on, and it is never
 * the only place a failure is reported. Failures belong next to the work that
 * failed (InlineNotice, ErrorState), where they persist and can be retried, so
 * this only handles "done" and short-lived neutral notes.
 */
export type ToastTone = "success" | "info";

export interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
  /** Optional second line, e.g. the document number that was issued. */
  detail?: string;
}

interface ToastApi {
  /** Confirms a completed action. */
  confirm: (message: string, detail?: string) => void;
  /** A neutral, short-lived note. */
  note: (message: string, detail?: string) => void;
}

const noop: ToastApi = { confirm: () => undefined, note: () => undefined };
const Context = createContext<ToastApi>(noop);

/** How long a confirmation stays before it fades. */
const DISMISS_AFTER_MS = 4000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const remove = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (tone: ToastTone, message: string, detail?: string) => {
      const id = nextId.current++;
      setToasts((current) =>
        // Never a growing stack: the newest three are enough to read.
        [
          ...current,
          { id, tone, message, ...(detail ? { detail } : {}) },
        ].slice(-3),
      );
      timers.current.set(
        id,
        setTimeout(() => remove(id), DISMISS_AFTER_MS),
      );
    },
    [remove],
  );

  // Pending timers must not fire into an unmounted tree.
  useEffect(
    () => () => {
      for (const timer of timers.current.values()) clearTimeout(timer);
      timers.current.clear();
    },
    [],
  );

  const api = useMemo<ToastApi>(
    () => ({
      confirm: (message, detail) => push("success", message, detail),
      note: (message, detail) => push("info", message, detail),
    }),
    [push],
  );

  return (
    <Context.Provider value={api}>
      {children}
      {/*
        Polite, not assertive: a confirmation must never interrupt a screen
        reader mid-sentence, because the user already knows what they did.
      */}
      <div
        className="fixed right-5 bottom-5 z-60 flex flex-col gap-2 pointer-events-none"
        role="status"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="flex items-start gap-3 min-w-[260px] max-w-[380px] px-4 py-3 border border-border rounded-md bg-surface-elevated shadow-[0_6px_20px_rgb(16_32_24_/_14%)] pointer-events-auto animate-toast-in motion-reduce:animate-none"
          >
            <Icon
              name={toast.tone === "success" ? "check" : "info"}
              className={`flex-none mt-px ${
                toast.tone === "success"
                  ? "text-badge-success-text"
                  : "text-badge-info-text"
              }`}
            />
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-text font-medium">{toast.message}</span>
              {toast.detail ? (
                <span className="text-text-secondary text-ui-label">{toast.detail}</span>
              ) : null}
            </div>
            <button
              type="button"
              className="flex-none p-0.5 border-0 rounded-sm bg-transparent text-text-secondary cursor-pointer hover:text-text focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-1"
              aria-label="Dismiss"
              onClick={() => remove(toast.id)}
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}

/**
 * Confirmations for the current screen. Safe outside a provider (tests, the
 * identity screens): it simply does nothing rather than throwing, because a
 * missing confirmation must never break a workflow.
 */
export const useToasts = () => useContext(Context);
