import type { DocumentRef, SendDocumentInput } from "../shared/document.types";
import type { Result } from "../shared/ipc.types";

/**
 * Shape checks for customer-document IPC arguments.
 *
 * The renderer may name a record and address an email; it may never supply
 * markup, a file path, a filename or document bytes. Those all come from the
 * accounting service or from the user's own save dialog.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const invalid = <T>(): Result<T> => ({
  ok: false,
  error: {
    code: "DESKTOP_INPUT_INVALID",
    message: "The request was not valid.",
    status: null,
    kind: "validation",
    isNetworkError: false,
  },
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function documentRef(value: unknown): DocumentRef | null {
  if (!isObject(value)) return null;
  const id =
    typeof value.id === "string" && UUID.test(value.id)
      ? value.id.toLowerCase()
      : null;
  if (!id) return null;
  if (value.kind === "invoice") return { kind: "invoice", id };
  if (value.kind === "receipt") return { kind: "receipt", id };
  return null;
}

export function parseDocumentRef(value: unknown): Result<DocumentRef> {
  const ref = documentRef(value);
  return ref ? { ok: true, data: ref } : invalid();
}

export function parseSendDocument(value: unknown): Result<SendDocumentInput> {
  if (!isObject(value)) return invalid();
  const ref = documentRef(value.document);
  const to = typeof value.to === "string" ? value.to.trim() : "";
  const subject = typeof value.subject === "string" ? value.subject.trim() : "";
  const message = typeof value.message === "string" ? value.message : "";
  if (!ref || !EMAIL.test(to) || to.length > 254) return invalid();
  if (!subject || subject.length > 300 || message.length > 5000)
    return invalid();
  return { ok: true, data: { document: ref, to, subject, message } };
}
