import { useEffect, useId, useState } from "react";
import {
  childForRoute,
  navigationHref,
  sectionForRoute,
  visibleNavigation,
  type NavigationChild,
} from "../app/navigation";
import type { RouteId } from "../app/router";
import { Icon } from "../components/Icon";

export interface SidebarProps {
  activeRoute: RouteId;
  development?: boolean;
  can?: (permission: string) => boolean;
  /** Real build environment from the main process, e.g. "development". */
  environment?: string | null;
  /** Real desktop version from the main process. */
  version?: string | null;
}

/**
 * The navigation rail: the approved product navigation
 * (`src/renderer/app/navigation.ts`), one section open at a time, the section
 * holding the current page opened for you. The rail is part of the persistent
 * shell — it does not remount, reorder or change width as pages come and go.
 */
export function Sidebar({
  activeRoute,
  development = false,
  can = () => true,
  environment = null,
  version = null,
}: SidebarProps) {
  const entries = visibleNavigation(development, can);
  const routeSection = sectionForRoute(activeRoute);
  const activeChild = childForRoute(activeRoute);
  const [openSection, setOpenSection] = useState<string | null>(routeSection);
  const ids = useId();

  // Opening a page opens the section it lives in (and closes the others), so a
  // deep link such as an invoice never leaves the rail out of step.
  useEffect(() => {
    if (routeSection) setOpenSection(routeSection);
  }, [routeSection]);

  const renderChild = (item: NavigationChild) => {
    const href = navigationHref(item);
    const current = item.id === activeChild;
    if (!href)
      return (
        <li key={item.id}>
          <span
            className="nav-item nav-item--child nav-item--inert"
            aria-disabled="true"
          >
            {item.label}
          </span>
        </li>
      );
    return (
      <li key={item.id}>
        <a
          className="nav-item nav-item--child"
          href={href}
          aria-current={current ? "page" : undefined}
        >
          {item.label}
        </a>
      </li>
    );
  };

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <span className="sidebar__mark" aria-hidden="true">
          <Icon name="accounting" />
        </span>
        <span className="sidebar__name">Accountant</span>
      </div>
      <nav className="sidebar__nav" aria-label="Primary">
        <ul className="nav-list">
          {entries.map((entry) => {
            if (!entry.children) {
              const href = navigationHref(entry);
              return (
                <li key={entry.id}>
                  {href ? (
                    <a
                      className="nav-item"
                      href={href}
                      aria-current={
                        entry.route === activeRoute ? "page" : undefined
                      }
                    >
                      <Icon name={entry.icon} className="nav-item__icon" />
                      <span>{entry.label}</span>
                    </a>
                  ) : (
                    <span
                      className="nav-item nav-item--inert"
                      aria-disabled="true"
                    >
                      <Icon name={entry.icon} className="nav-item__icon" />
                      <span>{entry.label}</span>
                    </span>
                  )}
                </li>
              );
            }
            const open = openSection === entry.id;
            const holdsCurrentPage = routeSection === entry.id;
            const panelId = `${ids}-${entry.id}`;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`nav-item nav-item--section${holdsCurrentPage ? " nav-item--open" : ""}`}
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() =>
                    setOpenSection((current) =>
                      current === entry.id ? null : entry.id,
                    )
                  }
                >
                  <Icon name={entry.icon} className="nav-item__icon" />
                  <span>{entry.label}</span>
                  <Icon
                    name={open ? "chevron-up" : "chevron-down"}
                    className="nav-item__chevron"
                  />
                </button>
                <ul id={panelId} className="nav-children" hidden={!open}>
                  {entry.children.map(renderChild)}
                </ul>
              </li>
            );
          })}
        </ul>
      </nav>
      {environment || version ? (
        <div className="sidebar__footer">
          {environment ? (
            <>
              <span className="sidebar__footer-dot" aria-hidden="true" />
              <span>
                {environment === "development"
                  ? "Development build"
                  : "Connected"}
              </span>
            </>
          ) : null}
          {version ? (
            <span className="sidebar__footer-version">v{version}</span>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
