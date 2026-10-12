import type { ApiError } from "../../shared/ipc.types";

/**
 * Product language for identity outcomes. Codes come from the existing API
 * (identity.routes.ts / identity.service.ts / identity.guards.ts) and the
 * desktop main process; a code that is not listed falls back to the API's
 * own authored message, never to the code itself.
 */
const MESSAGES: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: "The email or password is incorrect.",
  AUTH_RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  AUTH_REQUIRED: "Sign in to continue.",
  AUTH_SESSION_EXPIRED: "Your session has expired. Sign in again to continue.",
  AUTH_SESSION_REVOKED: "Your session was ended. Sign in again to continue.",
  AUTH_NOT_CONFIGURED: "The accounting service is not ready for sign-in yet.",
  USER_INACTIVE: "This account is inactive. Contact an administrator.",
  VALIDATION_ERROR: "Please check your entries and try again.",
  DESKTOP_INPUT_INVALID: "Please check your entries and try again.",
  INSTANCE_ALREADY_INITIALIZED:
    "This installation has already been set up. Sign in instead.",
  BOOTSTRAP_UNAVAILABLE:
    "First-company setup is not available for this installation.",
  INVITATION_INVALID: "This invitation is not valid. It may have been revoked.",
  INVITATION_ALREADY_USED: "This invitation has already been accepted.",
  INVITATION_EXPIRED: "This invitation has expired. Ask for a new one.",
  INVITATION_IDENTITY_REQUIRED:
    "Enter your name and a password to accept this invitation.",
  MEMBERSHIP_EXISTS: "You are already a member of that company.",
  ORGANIZATION_ACCESS_DENIED: "You don't have access to that company.",
  PERMISSION_DENIED: "You don't have permission to do that.",
  ORGANIZATION_REQUIRED: "Choose a company to continue.",
  INTERNAL_ERROR: "Something went wrong on the accounting service. Try again.",
  API_UNAVAILABLE:
    "The accounting service could not be reached. Check the connection and try again.",
  API_TIMEOUT: "The accounting service did not respond in time. Try again.",
  API_RESPONSE_INVALID: "The accounting service responded unexpectedly.",
  DESKTOP_BRIDGE_ERROR:
    "The desktop connection service is unavailable. Restart the application.",
  DESKTOP_IDENTITY_ERROR:
    "The desktop could not complete the request. Try again.",
};

const SAFE_FALLBACK = "Something went wrong. Try again.";

export function describeIdentityError(error: ApiError): string {
  if (MESSAGES[error.code]) return MESSAGES[error.code]!;
  if (error.isNetworkError) return MESSAGES.API_UNAVAILABLE!;
  // API messages are authored sentences (never stack traces); use them when
  // they look like prose rather than an identifier.
  return /^[A-Z0-9_]+$/.test(error.message) ? SAFE_FALLBACK : error.message;
}

/** Invitation-specific wording for the sign-in-first case. */
export function describeInvitationError(error: ApiError): string {
  if (error.code === "AUTH_REQUIRED")
    return "An account with the invited email already exists. Sign in as that user, then accept the invitation.";
  return describeIdentityError(error);
}
