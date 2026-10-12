import { useIdentity } from "../app/identity";
import { navigationHref, visibleNavigation } from "../app/navigation";
import { ShortcutGrid, type ShortcutItem } from "../components/ShortcutGrid";

/** Every implemented, user-facing destination available to this membership. */
export function ShortcutsPage() {
  const { can } = useIdentity();
  const groups = visibleNavigation(false, can)
    .map((entry) => {
      const items: ShortcutItem[] = entry.children
        ? entry.children.flatMap((child) => {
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
          })
        : (() => {
            const href = navigationHref(entry);
            return href
              ? [{ id: entry.id, label: entry.label, href, icon: entry.icon }]
              : [];
          })();

      return {
        id: entry.id,
        label: entry.children ? entry.label : "General",
        items,
      };
    })
    .filter((group) => group.items.length > 0);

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
