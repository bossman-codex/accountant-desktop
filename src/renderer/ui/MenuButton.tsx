import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button, type ButtonProps } from "../components/Button";
import { Icon } from "../components/Icon";
import { Popover } from "./Popover";

export interface MenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
  /** Marks the current choice in a radio-style menu (organization switcher). */
  selected?: boolean;
  /** Marks the destination represented by this item as the current page. */
  current?: boolean;
}

export interface MenuButtonProps {
  /** Accessible name of the trigger and the menu. */
  label: string;
  /** Optional trigger name when visible trigger content is not sufficient. */
  ariaLabel?: string;
  items: readonly MenuItem[];
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  /** Show only the icon; the label remains the accessible name. */
  iconOnly?: boolean;
  /** Custom trigger content; defaults to the label text. */
  trigger?: ReactNode;
  /** Non-interactive block rendered above the items (e.g. identity details). */
  header?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Overflow ("More") menu. Opens on click, Arrow Down or Enter; Arrow keys move
 * between items; Escape closes and returns focus to the button.
 */
export function MenuButton({
  label,
  ariaLabel,
  items,
  variant = "secondary",
  size = "sm",
  iconOnly,
  trigger,
  header,
  disabled,
  className,
}: MenuButtonProps) {
  const id = useId();
  const menuId = `menu-${id}`;
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const radio = items.some((item) => item.selected !== undefined);

  useEffect(() => {
    if (!open) return;
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      "[role^=menuitem]:not(:disabled)",
    );
    const current = Array.from(buttons ?? []).find(
      (b) =>
        b.getAttribute("aria-checked") === "true" ||
        b.getAttribute("aria-current") === "page",
    );
    (current ?? buttons?.[0])?.focus();
    const onDocumentClick = (event: MouseEvent) => {
      if (
        !menuRef.current?.contains(event.target as Node) &&
        !anchor?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", onDocumentClick);
    return () => document.removeEventListener("mousedown", onDocumentClick);
  }, [open, anchor]);

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) anchor?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        "[role^=menuitem]:not(:disabled)",
      ) ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        buttons[(index + 1) % buttons.length]?.focus();
        return;
      case "ArrowUp":
        event.preventDefault();
        buttons[(index - 1 + buttons.length) % buttons.length]?.focus();
        return;
      case "Home":
        event.preventDefault();
        buttons[0]?.focus();
        return;
      case "End":
        event.preventDefault();
        buttons[buttons.length - 1]?.focus();
        return;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      case "Tab":
        close(false);
        return;
      default:
        return;
    }
  };

  return (
    <>
      <Button
        ref={setAnchor}
        variant={variant}
        size={size}
        className={className}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={iconOnly ? label : ariaLabel}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {iconOnly ? <Icon name="more" /> : (trigger ?? label)}
        {iconOnly ? null : <Icon name="chevron-down" />}
      </Button>
      <Popover
        anchor={anchor}
        open={open}
        className="menu__popover"
        minWidth={180}
      >
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className="menu"
          onKeyDown={onMenuKeyDown}
        >
          {header ? <div className="menu__header">{header}</div> : null}
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role={radio ? "menuitemradio" : "menuitem"}
              aria-checked={radio ? item.selected === true : undefined}
              aria-current={item.current ? "page" : undefined}
              className={[
                "menu__item",
                item.destructive ? "menu__item--destructive" : "",
                item.selected ? "menu__item--selected" : "",
                item.current ? "menu__item--current" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              disabled={item.disabled}
              tabIndex={-1}
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}
