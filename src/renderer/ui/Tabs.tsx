import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface TabsProps {
  tabs: readonly TabItem[];
  value: string;
  onChange: (id: string) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** Shared prefix so TabPanel ids line up with the tabs. */
  idPrefix?: string;
  className?: string;
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/*
 * Migrated to Tailwind. The active tab is still marked by a 2px rule that sits
 * on the list's own bottom border, inset so it reads as underlining the label
 * rather than the whole hit area.
 */
const TAB =
  "relative h-8 px-3 py-0 border-0 bg-transparent text-ui-nav text-text-secondary " +
  "cursor-pointer enabled:hover:text-text " +
  "disabled:text-text-muted disabled:cursor-not-allowed " +
  "focus-visible:outline-offset-[-2px]";

const TAB_ACTIVE =
  "after:content-[''] after:absolute after:left-2 after:right-2 " +
  "after:-bottom-px after:h-0.5 after:bg-primary";

/**
 * Compact workspace tabs with WAI-ARIA tab semantics. Arrow Left/Right,
 * Home and End move between tabs and activate them; no page reload.
 */
export function Tabs({
  tabs,
  value,
  onChange,
  label,
  idPrefix = "tabs",
  className,
}: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const enabled = tabs.filter((tab) => !tab.disabled);
    const index = enabled.findIndex((tab) => tab.id === value);
    let next: TabItem | undefined;
    switch (event.key) {
      case "ArrowRight":
        next = enabled[(index + 1) % enabled.length];
        break;
      case "ArrowLeft":
        next = enabled[(index - 1 + enabled.length) % enabled.length];
        break;
      case "Home":
        next = enabled[0];
        break;
      case "End":
        next = enabled[enabled.length - 1];
        break;
      default:
        return;
    }
    if (!next) return;
    event.preventDefault();
    onChange(next.id);
    const target = document.getElementById(tabId(idPrefix, next.id));
    if (target && listRef.current?.contains(target)) target.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      className={["flex gap-0.5 border-b border-border", className]
        .filter(Boolean)
        .join(" ")}
      onKeyDown={move}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            id={tabId(idPrefix, tab.id)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId(idPrefix, tab.id)}
            tabIndex={active ? 0 : -1}
            disabled={tab.disabled}
            className={`${TAB}${active ? ` text-text ${TAB_ACTIVE}` : ""}`}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span className="ml-1.5 px-1.5 rounded-pill bg-badge-neutral-bg text-badge-neutral-text text-ui-meta">
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface TabPanelProps {
  id: string;
  active: boolean;
  idPrefix?: string;
  children: ReactNode;
  /**
   * The gap between the tab row and the panel. A screen that sets its own
   * spacing passes false, because two competing padding utilities would be
   * resolved by their order in the stylesheet, not by the order written here.
   */
  padded?: boolean;
  className?: string;
}

export function TabPanel({
  id,
  active,
  idPrefix = "tabs",
  children,
  padded = true,
  className,
}: TabPanelProps) {
  if (!active) return null;
  return (
    <div
      id={panelId(idPrefix, id)}
      role="tabpanel"
      aria-labelledby={tabId(idPrefix, id)}
      className={[padded ? "pt-4" : "", className].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}
