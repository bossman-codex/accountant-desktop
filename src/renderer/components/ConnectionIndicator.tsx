import { describeConnection, type ConnectionStatus } from "../app/connection";
import { StatusBadge } from "./StatusBadge";

/** Top-bar API liveness indicator. Reflects the real health probe only. */
export function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  const { label, tone } = describeConnection(status);
  return (
    <StatusBadge
      tone={tone}
      role="status"
      aria-live="polite"
      data-connection={status}
    >
      {label}
    </StatusBadge>
  );
}
