// Customer-facing document view models and delivery. The organization is
// supplied by the main process; the renderer never reaches these routes.
import type { ApiClient } from "./client";
import { clientError } from "./errors";
import type { CustomerDocument, DocumentRef } from "../shared/document.types";

type OrganizationScope = () => string | null;

const organizationRequired = () =>
  clientError("ORGANIZATION_REQUIRED", "Select a company first.", "validation");

const data = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || !("data" in value))
    throw new Error("Invalid response");
  const payload = (value as { data: unknown }).data;
  if (typeof payload !== "object" || payload === null)
    throw new Error("Invalid response");
  return payload as Record<string, unknown>;
};

/** The service owns these shapes; this only checks they arrived intact. */
function parseDocument(value: unknown): CustomerDocument {
  const payload = data(value);
  const kind = payload.kind;
  if (kind !== "invoice" && kind !== "receipt")
    throw new Error("Invalid document");
  if (
    typeof payload.number !== "string" ||
    typeof payload.fileName !== "string"
  )
    throw new Error("Invalid document");
  if (typeof payload.company !== "object" || payload.company === null)
    throw new Error("Invalid document");
  return payload as unknown as CustomerDocument;
}

const path = (ref: DocumentRef) =>
  ref.kind === "invoice" ? `/invoices/${ref.id}` : `/payments/${ref.id}`;

export function documentsApi(client: ApiClient, scope: OrganizationScope) {
  const org = () => {
    const id = scope();
    if (!id) throw organizationRequired();
    return id;
  };
  return {
    get: (ref: DocumentRef) =>
      client.request(`${path(ref)}/document`, parseDocument, {
        query: { organizationId: org() },
      }),
    send: (
      ref: DocumentRef,
      message: { to: string; subject: string; body: string; pdfBase64: string },
    ) =>
      client.request(
        `${path(ref)}/send`,
        (value) => {
          const payload = data(value);
          if (payload.status !== "sent") throw new Error("Invalid send result");
          return {
            status: "sent" as const,
            to: String(payload.to ?? message.to),
          };
        },
        {
          method: "POST",
          body: {
            organizationId: org(),
            to: message.to,
            subject: message.subject,
            message: message.body,
            pdfBase64: message.pdfBase64,
          },
        },
      ),
  };
}
