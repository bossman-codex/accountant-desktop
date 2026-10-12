import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "../components/Icon";
import { focusableElements, trapTab } from "./focus";

export interface DialogProps {
  open: boolean;
  /** Called for Escape and, when enabled, overlay clicks. */
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md";
  /** Element to focus on open; defaults to the first focusable control. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
  closeOnOverlay?: boolean;
  /** Show a Close (×) button in the header for dialogs without a Cancel action. */
  dismissible?: boolean;
  className?: string;
}

/**
 * Compact modal primitive: portal, overlay, aria-modal, Tab trap, Escape to
 * close, and focus restored to the opener on close. Overlay clicks do not
 * close by default so accidental clicks cannot dismiss financial dialogs.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "sm",
  initialFocusRef,
  closeOnEscape = true,
  closeOnOverlay = false,
  dismissible = false,
  className,
}: DialogProps) {
  const id = useId();
  const titleId = `dialog-${id}-title`;
  const descriptionId = description ? `dialog-${id}-description` : undefined;
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    // Default focus goes to the first real control, not the header close button.
    const target =
      initialFocusRef?.current ??
      (panel
        ? focusableElements(panel).find(
            (el) => el.dataset.dialogClose === undefined,
          )
        : null) ??
      panel;
    target?.focus();
    return () => {
      const opener = openerRef.current;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && closeOnEscape) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (panelRef.current) trapTab(event.nativeEvent, panelRef.current);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-100 flex items-start justify-center pt-[12vh] bg-[rgba(28,38,34,0.35)]"
      onMouseDown={(event) => {
        if (closeOnOverlay && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className={[
          "bg-surface-elevated border border-border-strong rounded-md outline-none",
          "shadow-(--shadow-elevated)",
          size === "md"
            ? "w-[min(100%-32px,560px)]"
            : "w-[min(100%-32px,420px)]",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          {/* Section weight at 14px. The old rule set `font: var(--text-section)`
              and then overrode only the size, so the line box stayed at 16.9px. */}
          <h2 id={titleId} className="text-[14px]/[16.9px] font-semibold">
            {title}
          </h2>
          {dismissible ? (
            <button
              type="button"
              data-dialog-close=""
              className="inline-flex items-center justify-center w-6 h-6 -mr-1 p-0 border-0 rounded-sm bg-transparent text-text-muted cursor-pointer hover:bg-surface-muted hover:text-text"
              aria-label="Close dialog"
              onClick={onClose}
            >
              <Icon name="close" />
            </button>
          ) : null}
        </div>
        {description ? (
          <p id={descriptionId} className="px-4 pt-2 text-ui-secondary text-text-secondary">
            {description}
          </p>
        ) : null}
        {children ? (
          <div data-dialog-body="" className="px-4 pt-3">
            {children}
          </div>
        ) : null}
        {footer ? (
          <div className="flex justify-end gap-2 p-4">{footer}</div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
