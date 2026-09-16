import { permittedNavigationGroups } from "../app/navigation";
import type { RouteId } from "../app/router";
import { Icon } from "../components/Icon";

export function Sidebar({
  activeRoute,
  development = false,
  can = () => true,
}: {
  activeRoute: RouteId;
  development?: boolean;
  can?: (permission: string) => boolean;
}) {
  const groups = permittedNavigationGroups(development, can);
  return (
    <aside className="sidebar">
      <nav className="sidebar__nav" aria-label="Primary">
        {groups.map((group) => (
          <ul key={group.id} className={`nav-group${group.bottom ? " nav-group--bottom" : ""}`} aria-label={group.label}>
            {group.label ? (
              <li className="nav-group__label" aria-hidden="true">
                {group.label}
              </li>
            ) : null}
            {group.items.map((item) => (
              <li key={item.id}>
                <a className="nav-item" href={item.href} aria-current={item.route === activeRoute ? "page" : undefined}>
                  <Icon name={item.icon} className="nav-item__icon" />
                  <span>{item.label}</span>
                </a>
              </li>
            ))}
          </ul>
        ))}
      </nav>
    </aside>
  );
}
