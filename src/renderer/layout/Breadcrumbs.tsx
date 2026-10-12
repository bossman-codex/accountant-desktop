import { navigationEntries, sectionForRoute } from "../app/navigation";
import { navigationHref } from "../app/navigation";
import type { Route } from "../app/router";

const FALLBACK: Partial<Record<Route["id"], string>> = {
  shortcuts: "All shortcuts",
  journal: "Journal",
  receivables: "Receivables",
  payables: "Payables",
  payroll: "Payroll",
};

/** Compact current location for routes below the top navigation. */
export function Breadcrumbs({ route }: { route: Route }) {
  if (route.id === "home") return null;
  const sectionId = sectionForRoute(route.id);
  const section = navigationEntries.find((entry) => entry.id === sectionId);
  const destination = section?.children?.find(
    (child) => child.route === route.id,
  );

  if (!section || !destination) {
    const label = FALLBACK[route.id];
    return label ? <span className="breadcrumbs__current">{label}</span> : null;
  }

  const first = section.children?.find((child) => child.available);
  const sectionHref = first ? navigationHref(first) : undefined;
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      {sectionHref ? (
        <a href={sectionHref}>{section.label}</a>
      ) : (
        <span>{section.label}</span>
      )}
      <span className="breadcrumbs__separator" aria-hidden="true">
        /
      </span>
      <span className="breadcrumbs__current" aria-current="page">
        {destination.label}
      </span>
    </nav>
  );
}
