import type { ComponentProps } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: "default" | "sm";
}

/*
 * Migrated to Tailwind. The values are the approved tokens, unchanged: the same
 * 28px control height, the same radius, the same greens. `enabled:` guards the
 * hover and active states so a disabled button stays inert, which is what the
 * stylesheet's `:not(:disabled)` did. The focus ring is global (base.css) and is
 * deliberately not repeated here.
 */
const BASE =
  "inline-flex items-center justify-center gap-1 h-(--height-control) px-3 " +
  "border border-transparent rounded-md whitespace-nowrap select-none " +
  "text-ui-control cursor-pointer " +
  "transition-[background-color,border-color,color] duration-(--transition-duration-fast) " +
  "disabled:cursor-not-allowed disabled:opacity-[0.55]";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-primary border-primary text-on-primary " +
    "enabled:hover:bg-primary-hover enabled:hover:border-primary-hover " +
    "enabled:active:bg-primary-active",
  secondary:
    "bg-surface border-border-strong text-text enabled:hover:bg-surface-muted",
  ghost:
    "bg-transparent border-transparent text-text-secondary " +
    "enabled:hover:bg-surface-muted enabled:hover:text-text",
  danger:
    "bg-danger border-danger text-on-danger " +
    "enabled:hover:bg-danger-hover enabled:hover:border-danger-hover",
};

/** Compact desktop button. Defaults to type="button" so it never submits. */
export function Button({
  variant = "secondary",
  size = "default",
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = [
    BASE,
    VARIANTS[variant],
    size === "sm" ? "h-(--height-control-sm) px-2 text-ui-label" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return <button type={type} className={classes} {...rest} />;
}
