import { useIdentity } from "../app/identity";
import { navigationHref, visibleNavigation } from "../app/navigation";
import { ShortcutGrid, type ShortcutItem } from "../components/ShortcutGrid";

/** Every implemented, user-facing destination available to this membership. */
export function ShortcutsPage() {
  const { can } = useIdentity();
  // Sections keep their own group. Top-level destinations without children
  // (Dashboard, Home, …) share one "General" group, placed where the first of
  // them appears in the navigation order.
  const groups: { id: string; label: string; items: ShortcutItem[] }[] = [];
  let general: (typeof groups)[number] | null = null;
  for (const entry of visibleNavigation(false, can)) {
    if (entry.children) {
      const items = entry.children.flatMap((child) => {
        const href = navigationHref(child);
        return href
          ? [
              {
                id: `${entry.id}-${child.id}`,
                label: child.label,
                href,
                icon: entry.icon,
              },
            ]
          : [];
      });
      if (items.length > 0)
        groups.push({ id: entry.id, label: entry.label, items });
      continue;
    }
    const href = navigationHref(entry);
    if (!href) continue;
    if (!general) {
      general = { id: "general", label: "General", items: [] };
      groups.push(general);
    }
    general.items.push({
      id: entry.id,
      label: entry.label,
      href,
      icon: entry.icon,
    });
  }

  return (
    <div className="page shortcuts-page">
      <header className="shortcuts-page__header">
        <h1>All shortcuts</h1>
        <p>Open any area available to your membership.</p>
      </header>

      <div className="shortcut-groups">
        {groups.map((group) => (
          <section
            className="shortcut-group"
            aria-labelledby={`shortcut-group-${group.id}`}
            key={group.id}
          >
            <h2 id={`shortcut-group-${group.id}`}>{group.label}</h2>
            <ShortcutGrid
              label={`${group.label} shortcuts`}
              items={group.items}
            />
          </section>
        ))}
      </div>
    </div>
  );
}
