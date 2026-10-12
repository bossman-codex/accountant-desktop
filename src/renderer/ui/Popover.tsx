import {
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export interface PopoverProps {
  anchor: HTMLElement | null;
  open: boolean;
  children: ReactNode;
  className?: string;
  minWidth?: number;
  id?: string;
}

const GAP = 2;
const MAX_HEIGHT = 280;

/**
 * Fixed-position popup rendered into document.body so it is never clipped by
 * scrolling table or grid regions. Flips above the anchor when there is more
 * room there. Mouse-down inside keeps focus on the anchor control.
 */
export function Popover({
  anchor,
  open,
  children,
  className,
  minWidth = 0,
  id,
}: PopoverProps) {
  const [style, setStyle] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - GAP;
      const above = rect.top - GAP;
      const flip = below < 160 && above > below;
      const maxHeight = Math.max(
        96,
        Math.min(MAX_HEIGHT, (flip ? above : below) - 8),
      );
      setStyle({
        position: "fixed",
        left: Math.max(
          4,
          Math.min(
            rect.left,
            window.innerWidth - Math.max(rect.width, minWidth) - 4,
          ),
        ),
        width: Math.max(rect.width, minWidth),
        maxHeight,
        ...(flip
          ? { bottom: window.innerHeight - rect.top + GAP }
          : { top: rect.bottom + GAP }),
      });
    };
    update();
    window.addEventListener("resize", update);
    document.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      document.removeEventListener("scroll", update, true);
    };
  }, [open, anchor, minWidth]);

  if (!open) return null;
  return createPortal(
    <div
      id={id}
      className={["popover", className].filter(Boolean).join(" ")}
      style={style}
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  );
}
