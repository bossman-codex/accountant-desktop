import { Button } from "../components/Button";
import { StatusBadge } from "../components/StatusBadge";

/**
 * Development-only, collapsed by default. Shows the button and badge visual
 * foundations so the shell's visual language can be reviewed. Labels name the
 * variants themselves; no accounting states or data are implied.
 */
export function StyleReference() {
  return (
    <details className="reference">
      <summary>Visual reference (development only)</summary>
      <div className="reference__grid">
        <div>
          <div className="reference__label">Buttons</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
            <Button variant="secondary" size="sm">
              Small
            </Button>
          </div>
        </div>
        <div>
          <div className="reference__label">Status badges</div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral">Neutral</StatusBadge>
            <StatusBadge tone="success">Success</StatusBadge>
            <StatusBadge tone="warning">Warning</StatusBadge>
            <StatusBadge tone="danger">Danger</StatusBadge>
            <StatusBadge tone="info">Info</StatusBadge>
          </div>
        </div>
      </div>
    </details>
  );
}
