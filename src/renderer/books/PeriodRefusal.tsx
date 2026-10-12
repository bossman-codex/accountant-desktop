import type { ApiError } from "../../shared/ipc.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate } from "../app/router";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { shortDate } from "./format";

/** A refusal carrying a code, whether it arrived alone or inside a batch row. */
export interface Refusal {
  code: string;
  message: string;
  details?: ApiError["details"];
}

const PERIOD_CODES = new Set([
  "ACCOUNTING_PERIOD_NOT_FOUND",
  "ACCOUNTING_PERIOD_NOT_OPEN",
  "ACCOUNTING_PERIOD_AMBIGUOUS",
  "ACCOUNTING_PERIOD_INVALID",
]);

export const isPeriodRefusal = (refusal: Refusal | null | undefined): boolean =>
  !!refusal && PERIOD_CODES.has(refusal.code);

const text = (refusal: Refusal, key: string): string | null => {
  const value = refusal.details?.[key];
  return typeof value === "string" && value.trim() ? value : null;
};

/**
 * Explains why an accounting period stopped a document being issued, and what
 * the user can do about it.
 *
 * The control itself is never weakened here: this only turns a correct refusal
 * into something a person can act on. It says which date is the problem, names
 * the period when there is one, and offers the route to manage periods -- but
 * only to someone who may actually manage them. Someone who cannot is told the
 * two things that are true for them instead: ask an authorized user, or correct
 * the date if it is wrong.
 */
export function PeriodRefusalNotice({
  refusal,
  documentNoun,
  onDismiss,
}: {
  refusal: Refusal;
  /** "invoice" or "bill", for the sentence. */
  documentNoun: string;
  onDismiss?: () => void;
}) {
  const { can } = useIdentity();
  const mayManage = can("periods.manage");
  const date = text(refusal, "accountingDate");
  const periodName = text(refusal, "periodName");
  const periodStatus = text(refusal, "periodStatus");
  const start = text(refusal, "periodStart");
  const end = text(refusal, "periodEnd");
  const closed = refusal.code === "ACCOUNTING_PERIOD_NOT_OPEN";

  const title = closed
    ? `This ${documentNoun} falls inside a ${(periodStatus ?? "closed").toLowerCase()} accounting period`
    : refusal.code === "ACCOUNTING_PERIOD_AMBIGUOUS"
      ? `More than one open accounting period covers this ${documentNoun}'s date`
      : `This ${documentNoun} cannot be issued yet`;

  const explanation = closed
    ? `Its date is inside ${periodName ?? "a period"}, which is ${(periodStatus ?? "closed").toLowerCase()}, so nothing can be posted into it.`
    : refusal.code === "ACCOUNTING_PERIOD_AMBIGUOUS"
      ? "Two open periods overlap this date, so the books cannot decide which one this belongs in."
      : `There is no open accounting period covering its ${documentNoun} date.`;

  const nextStep = closed
    ? mayManage
      ? `Change the ${documentNoun} date if it is wrong, or manage the period.`
      : `Change the ${documentNoun} date if it is wrong, or ask someone who can manage accounting periods to reopen it.`
    : mayManage
      ? `Create or open an accounting period covering this date, or change the ${documentNoun} date if it was entered incorrectly.`
      : `Ask someone who can manage accounting periods to open one covering this date, or change the ${documentNoun} date if it was entered incorrectly.`;

  return (
    <InlineNotice
      tone="warning"
      title={title}
      actions={
        <>
          {mayManage ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate(moduleRoute("periods"))}
            >
              Go to accounting periods
            </Button>
          ) : null}
          {onDismiss ? (
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              Dismiss
            </Button>
          ) : null}
        </>
      }
    >
      <p>{explanation}</p>
      <dl className="period-refusal__facts">
        {date ? (
          <div>
            <dt>
              {documentNoun.charAt(0).toUpperCase() + documentNoun.slice(1)}{" "}
              date
            </dt>
            <dd>{shortDate(date)}</dd>
          </div>
        ) : null}
        {periodName ? (
          <div>
            <dt>Period</dt>
            <dd>
              {periodName}
              {start && end
                ? ` (${shortDate(start)} to ${shortDate(end)})`
                : ""}
            </dd>
          </div>
        ) : null}
        {periodStatus ? (
          <div>
            <dt>Status</dt>
            <dd>{periodStatus}</dd>
          </div>
        ) : null}
      </dl>
      <p>{nextStep}</p>
    </InlineNotice>
  );
}
