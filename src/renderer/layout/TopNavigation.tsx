import {
  childForRoute,
  navigationHref,
  sectionForRoute,
  visibleNavigation,
} from "../app/navigation";
import { navigate, type RouteId } from "../app/router";
import { Icon } from "../components/Icon";
import { MenuButton } from "../ui/MenuButton";

export interface TopNavigationProps {
  activeRoute: RouteId;
  development?: boolean;
  can?: (permission: string) => boolean;
}

/** Primary product navigation. Settings lives in the account menu. */
export function TopNavigation({
  activeRoute,
  development = false,
  can = () => true,
}: TopNavigationProps) {
  const activeSection = sectionForRoute(activeRoute);
  const activeChild = childForRoute(activeRoute);
  const entries = visibleNavigation(development, can).filter(
    (entry) => entry.id !== "settings",
  );

  return (
    <nav className="primary-nav" aria-label="Primary">
      {entries.map((entry) => {
        if (entry.children) {
          const active = activeSection === entry.id;
          return (
            <MenuButton
              key={entry.id}
              label={entry.label}
              variant="ghost"
              size="sm"
              className={`primary-nav__trigger${active ? " primary-nav__trigger--active" : ""}`}
              trigger={<span>{entry.label}</span>}
              items={entry.children.map((item) => ({
                id: item.id,
                label: item.label,
                current: item.id === activeChild,
                onSelect: () => {
                  const href = navigationHref(item);
                  if (href) navigate(href);
                },
              }))}
            />
          );
        }

        const href = navigationHref(entry);
        if (!href) return null;
        return (
          <a
            key={entry.id}
            className={`primary-nav__link${entry.route === activeRoute ? " primary-nav__link--active" : ""}`}
            href={href}
            aria-current={entry.route === activeRoute ? "page" : undefined}
          >
            {entry.id === "development" ? <Icon name={entry.icon} /> : null}
            <span>{entry.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
