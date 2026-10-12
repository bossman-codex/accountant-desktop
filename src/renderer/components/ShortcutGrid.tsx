import { Icon, type IconName } from "./Icon";

export interface ShortcutItem {
  id: string;
  label: string;
  href: string;
  icon: IconName;
}

/** Compact page links shared by Home and the complete shortcuts directory. */
export function ShortcutGrid({
  label,
  items,
}: {
  label: string;
  items: readonly ShortcutItem[];
}) {
  return (
    <div className="shortcut-grid" aria-label={label}>
      {items.map((item) => (
        <a className="shortcut-link" href={item.href} key={item.id}>
          <Icon name={item.icon} className="shortcut-link__icon" />
          <span className="shortcut-link__label">{item.label}</span>
          <span className="shortcut-link__arrow" aria-hidden="true">
            →
          </span>
        </a>
      ))}
    </div>
  );
}
