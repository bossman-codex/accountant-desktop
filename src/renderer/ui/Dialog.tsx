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
            (el) => !el.classList.contains("dialog__close"),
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
      className="dialog-overlay"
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
        className={["dialog", `dialog--${size}`, className]
          .filter(Boolean)
          .join(" ")}
        onKeyDown={onKeyDown}
      >
        <div className="dialog__header">
          <h2 id={titleId} className="dialog__title">
            {title}
          </h2>
          {dismissible ? (
            <button
              type="button"
              className="dialog__close"
              aria-label="Close dialog"
              onClick={onClose}
            >
              <Icon name="close" />
            </button>
          ) : null}
        </div>
        {description ? (
          <p id={descriptionId} className="dialog__description">
            {description}
          </p>
        ) : null}
        {children ? <div className="dialog__body">{children}</div> : null}
        {footer ? <div className="dialog__footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
