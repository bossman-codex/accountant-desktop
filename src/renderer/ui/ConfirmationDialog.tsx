import { useRef, type ReactNode } from "react";
import { Button } from "../components/Button";
import { Dialog } from "./Dialog";

export interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  /** Plain-language explanation of what will happen. */
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Destructive actions use the danger button and focus Cancel first. */
  destructive?: boolean;
  /** Disables both buttons while the confirmed action is in progress. */
  busy?: boolean;
}

/**
 * Accessible confirmation for future financial actions. Escape and Cancel
 * both call onCancel; focus returns to the control that opened the dialog.
 */
export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  destructive,
  busy,
}: ConfirmationDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onCancel}
      title={title}
      description={description}
      closeOnEscape={!busy}
      initialFocusRef={destructive ? cancelRef : confirmRef}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            variant={destructive ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
