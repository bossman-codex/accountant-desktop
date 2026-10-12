import { useEffect, useState } from "react";
import { InlineNotice } from "../../components/InlineNotice";
import { useIdentity } from "../../app/identity";
import type { StartupState } from "../../app/startup";
import { ConnectionIndicator } from "../../components/ConnectionIndicator";
import type { ConnectionStatus } from "../../app/connection";
import { TabPanel, Tabs } from "../../ui/Tabs";
import { AcceptInvitationForm } from "./AcceptInvitationForm";
import { CreateCompanyForm } from "./CreateCompanyForm";
import { SignInForm } from "./SignInForm";

export interface IdentityScreenProps {
  startup: StartupState;
  connection: ConnectionStatus;
}

type Section = "sign-in" | "create-company" | "accept-invitation";

/**
 * Focused unauthenticated surface. Which sections exist follows
 * GET /auth/bootstrap-status directly: Sign in and Accept invitation are
 * always present; Create company account only while the API reports
 * `available`. Nothing of the authenticated shell is rendered behind it.
 */
export function IdentityScreen({ startup, connection }: IdentityScreenProps) {
  const { snapshot, dismissNotice } = useIdentity();
  const [section, setSection] = useState<Section>("sign-in");
  const [prefillEmail, setPrefillEmail] = useState("");
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const bootstrap = snapshot?.bootstrap ?? null;
  const canCreate = bootstrap?.available === true;
  const notice = snapshot?.notice ?? null;

  useEffect(() => {
    if (!canCreate && section === "create-company") setSection("sign-in");
  }, [canCreate, section]);

  const tabs = [
    { id: "sign-in", label: "Sign in" },
    ...(canCreate
      ? [{ id: "create-company", label: "Create company account" }]
      : []),
    { id: "accept-invitation", label: "Accept invitation" },
  ];

  const switchTo = (next: Section) => {
    setSection(next);
    setLocalNotice(null);
    if (notice) dismissNotice();
  };

  const noticeTone = (kind: string) =>
    kind === "session-expired" ||
    kind === "session-revoked" ||
    kind === "user-inactive"
      ? ("warning" as const)
      : ("info" as const);

  return (
    <div className="identity-screen">
      <main className="identity-panel" aria-labelledby="identity-title">
        <header className="identity-panel__header">
          <h1 id="identity-title" className="identity-panel__title">
            Accountant
          </h1>
          <p className="identity-panel__subtitle">
            Sign in to your accounting workspace.
          </p>
        </header>
        <Tabs
          tabs={tabs}
          value={section}
          onChange={(id) => switchTo(id as Section)}
          label="Identity options"
          idPrefix="identity"
          className="identity-panel__tabs"
        />
        {notice ? (
          <InlineNotice tone={noticeTone(notice.kind)} title={notice.message} />
        ) : localNotice ? (
          <InlineNotice tone="info" title={localNotice} />
        ) : null}
        <TabPanel
          id="sign-in"
          active={section === "sign-in"}
          idPrefix="identity"
          padded={false}
          className="pt-1"
        >
          <SignInForm initialEmail={prefillEmail} />
        </TabPanel>
        {canCreate && bootstrap ? (
          <TabPanel
            id="create-company"
            active={section === "create-company"}
            idPrefix="identity"
            padded={false}
          className="pt-1"
          >
            <CreateCompanyForm
              bootstrap={bootstrap}
              onCreated={(email) => {
                setPrefillEmail(email);
                setSection("sign-in");
              }}
            />
          </TabPanel>
        ) : null}
        <TabPanel
          id="accept-invitation"
          active={section === "accept-invitation"}
          idPrefix="identity"
          padded={false}
          className="pt-1"
        >
          <AcceptInvitationForm
            mode="new-user"
            onAccepted={() => {
              setLocalNotice(
                "Invitation accepted. Sign in with the email it was sent to.",
              );
              setSection("sign-in");
            }}
          />
        </TabPanel>
        {bootstrap &&
        !bootstrap.available &&
        bootstrap.state === "unprovisioned" &&
        bootstrap.requiresSetupCode ? (
          <p className="identity-panel__note">
            This installation has not yet been provisioned for first-time setup.
          </p>
        ) : null}
      </main>
      <footer className="identity-screen__footer">
        <ConnectionIndicator status={connection} />
        {startup.environment === "development" ? (
          <span className="topbar__meta">
            Development · {startup.apiBaseUrl ?? "API not configured"}
          </span>
        ) : null}
        {startup.version ? (
          <span className="topbar__meta mono">v{startup.version}</span>
        ) : null}
      </footer>
    </div>
  );
}
