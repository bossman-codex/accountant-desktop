import { Button } from "../components/Button";
import { MenuButton, type MenuItem } from "./MenuButton";

export interface ToolbarAction {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}

export interface RecordToolbarProps {
  primary?: ToolbarAction;
  secondary?: readonly ToolbarAction[];
  destructive?: ToolbarAction;
  /** Extra actions collapsed behind a "More" menu. */
  overflow?: readonly ToolbarAction[];
  /** Accessible name of the toolbar. */
  label?: string;
  className?: string;
}

/**
 * Compact record action bar: secondary actions, an optional destructive
 * action, an optional overflow menu and one primary action on the right.
 */
export function RecordToolbar({
  primary,
  secondary = [],
  destructive,
  overflow = [],
  label = "Record actions",
  className,
}: RecordToolbarProps) {
  const menuItems: MenuItem[] = overflow.map((action) => ({
    id: action.id,
    label: action.label,
    onSelect: action.onSelect,
    disabled: action.disabled,
  }));
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={["record-toolbar", className].filter(Boolean).join(" ")}
    >
      {secondary.map((action) => (
        <Button
          key={action.id}
          variant="secondary"
          size="sm"
          disabled={action.disabled}
          onClick={action.onSelect}
        >
          {action.label}
        </Button>
      ))}
      {destructive ? (
        <Button
          variant="danger"
          size="sm"
          disabled={destructive.disabled}
          onClick={destructive.onSelect}
        >
          {destructive.label}
        </Button>
      ) : null}
      {menuItems.length ? (
        <MenuButton label="More actions" items={menuItems} iconOnly />
      ) : null}
      {primary ? (
        <Button
          variant="primary"
          size="sm"
          disabled={primary.disabled}
          onClick={primary.onSelect}
        >
          {primary.label}
        </Button>
      ) : null}
    </div>
  );
}
