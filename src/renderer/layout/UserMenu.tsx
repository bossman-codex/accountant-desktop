import { useState } from "react";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, type RouteId } from "../app/router";
import { AcceptInvitationForm } from "../pages/identity/AcceptInvitationForm";
import { Dialog } from "../ui/Dialog";
import { MenuButton } from "../ui/MenuButton";

export function displayName(user: {
  firstName: string | null;
  lastName: string | null;
  email: string;
}): string {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return name || user.email;
}

/** Initials from the real name, or the email, for the avatar. */
export function userInitials(user: {
  firstName: string | null;
  lastName: string | null;
  email: string;
}): string {
  const parts = [user.firstName, user.lastName].filter(Boolean) as string[];
  if (parts.length)
    return parts
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("");
  return user.email.slice(0, 2).toUpperCase();
}

/**
 * Top-bar identity: real user name and email, the role in the active company
 * (display only), Accept invitation for existing users, and Sign out.
 */
export function UserMenu({
  about,
  activeRoute,
}: {
  about?: string;
  activeRoute: RouteId;
}) {
  const { snapshot, activeMembership, signOut, can } = useIdentity();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const user = snapshot?.user;
  if (!user) return null;

  return (
    <>
      <MenuButton
        label="Company and account menu"
        ariaLabel={`Signed in as ${displayName(user)}. Account menu`}
        variant="ghost"
        size="sm"
        className={`topbar__user${activeRoute === "company" || activeRoute === "users-access" ? " topbar__user--active" : ""}`}
        disabled={signingOut}
        trigger={
          <>
            <span className="topbar__user-avatar" aria-hidden="true">
              {userInitials(user)}
            </span>
            <span className="topbar__user-name">{displayName(user)}</span>
          </>
        }
        header={
          <div className="menu__identity">
            <span className="menu__identity-name">{displayName(user)}</span>
            <span className="menu__identity-meta">{user.email}</span>
            {activeMembership ? (
              <span className="menu__identity-meta">
                {activeMembership.name} ·{" "}
                {activeMembership.role.replace(/_/g, " ")}
              </span>
            ) : null}
            {about ? (
              <span className="menu__identity-meta">{about}</span>
            ) : null}
          </div>
        }
        items={[
          ...(can("organization.view")
            ? [
                {
                  id: "company",
                  label: "Company",
                  current: activeRoute === "company",
                  onSelect: () => navigate(moduleRoute("company")),
                },
              ]
            : []),
          ...(can("organization.manage_members")
            ? [
                {
                  id: "users-access",
                  label: "Users & Access",
                  current: activeRoute === "users-access",
                  onSelect: () => navigate(moduleRoute("users-access")),
                },
              ]
            : []),
          {
            id: "accept-invitation",
            label: "Accept invitation…",
            onSelect: () => {
              setAccepted(false);
              setInviteOpen(true);
            },
          },
          {
            id: "sign-out",
            label: signingOut ? "Signing out…" : "Sign out",
            onSelect: () => {
              setSigningOut(true);
              void signOut().finally(() => setSigningOut(false));
            },
          },
        ]}
      />
      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Accept invitation"
        description="Join another company you were invited to with this account."
        dismissible
        footer={
          accepted ? (
            <Button variant="primary" onClick={() => setInviteOpen(false)}>
              Close
            </Button>
          ) : undefined
        }
      >
        {accepted ? (
          <InlineNotice
            tone="info"
            title="Invitation accepted. The company is now available in the company menu."
          />
        ) : (
          <AcceptInvitationForm
            mode="existing-user"
            onAccepted={() => setAccepted(true)}
            onCancel={() => setInviteOpen(false)}
          />
        )}
      </Dialog>
    </>
  );
}
