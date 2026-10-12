// Decimal values are handled as exact decimal strings. Nothing here converts
// user input to a JavaScript number, so "0.10", "1000.01" and "1000000.99"
// survive unchanged and exponential notation can never appear. The arithmetic
// helpers are generic string/BigInt maths for UI presentation only; accounting
// calculations are not the renderer's responsibility.

/** Canonical decimal text: optional "-", digits, optional fraction. */
export type DecimalText = string;

export interface DecimalRules {
  /** Maximum fraction digits accepted. Omit for unlimited. */
  scale?: number;
  /** Pad/trim the fraction to exactly `scale` digits when normalising. */
  fixedScale?: boolean;
  allowNegative?: boolean;
  allowZero?: boolean;
}

export type DecimalParse =
  | { ok: true; value: DecimalText; negative: boolean; zero: boolean }
  | { ok: false; error: string };

const PATTERN = /^([-+])?(\d[\d,]*)?(?:\.(\d*))?$/;

/**
 * Parses typed text into canonical decimal text. Thousands separators are
 * tolerated on input; the canonical value never contains them.
 */
export function parseDecimal(
  text: string,
  rules: DecimalRules = {},
): DecimalParse {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, error: "Enter a value." };
  const match = PATTERN.exec(trimmed);
  if (!match || (!match[2] && !match[3]))
    return { ok: false, error: "Enter a valid decimal value." };
  const sign = match[1] === "-" ? "-" : "";
  let integer = (match[2] ?? "").replace(/,/g, "").replace(/^0+(?=\d)/, "");
  if (integer === "") integer = "0";
  let fraction = match[3] ?? "";
  if (rules.scale !== undefined && fraction.length > rules.scale)
    return {
      ok: false,
      error:
        rules.scale === 0
          ? "Enter a whole number."
          : `Use at most ${rules.scale} decimal place${rules.scale === 1 ? "" : "s"}.`,
    };
  if (rules.fixedScale && rules.scale !== undefined)
    fraction = fraction.padEnd(rules.scale, "0");
  else fraction = fraction.replace(/0+$/, "");
  const zero = /^0*$/.test(integer) && /^0*$/.test(fraction);
  if (zero && !(rules.allowZero ?? true))
    return { ok: false, error: "Enter a value other than zero." };
  const negative = sign === "-" && !zero;
  if (negative && !(rules.allowNegative ?? false))
    return { ok: false, error: "Enter a value that is not negative." };
  const value =
    (negative ? "-" : "") + integer + (fraction ? "." + fraction : "");
  return { ok: true, value, negative, zero };
}

/** Splits canonical decimal text into sign, integer and fraction parts. */
function split(value: DecimalText): {
  negative: boolean;
  integer: string;
  fraction: string;
} {
  const negative = value.startsWith("-");
  const body = negative ? value.slice(1) : value;
  const [integer = "0", fraction = ""] = body.split(".");
  return { negative, integer, fraction };
}

/** Formats canonical decimal text for display with grouping and fixed scale. */
export function formatDecimal(
  value: DecimalText | null | undefined,
  options: { scale?: number; grouping?: boolean } = {},
): string {
  if (value === null || value === undefined || value === "") return "";
  const parsed = parseDecimal(value, { allowNegative: true });
  if (!parsed.ok) return value;
  const { negative, integer, fraction } = split(parsed.value);
  const scale = options.scale;
  const digits =
    scale === undefined
      ? fraction
      : fraction.slice(0, scale).padEnd(scale, "0");
  const grouped =
    options.grouping === false
      ? integer
      : integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (negative ? "-" : "") + grouped + (digits ? "." + digits : "");
}

/** Money display: grouped, exactly `scale` (default 2) fraction digits. */
export function formatMoney(
  value: DecimalText | null | undefined,
  scale = 2,
): string {
  return formatDecimal(value, { scale, grouping: true });
}

function toScaled(value: DecimalText, scale: number): bigint {
  const { negative, integer, fraction } = split(value);
  const digits = integer + fraction.slice(0, scale).padEnd(scale, "0");
  const magnitude = BigInt(digits || "0");
  return negative ? -magnitude : magnitude;
}

function fromScaled(scaled: bigint, scale: number): DecimalText {
  const negative = scaled < 0n;
  const digits = (negative ? -scaled : scaled)
    .toString()
    .padStart(scale + 1, "0");
  const integer = digits.slice(0, digits.length - scale);
  const fraction = scale ? digits.slice(digits.length - scale) : "";
  const text = integer + (fraction ? "." + fraction : "");
  return negative && !/^[0.]*$/.test(text) ? "-" + text : text;
}

function fractionLength(value: DecimalText): number {
  return split(value).fraction.length;
}

/** Exact addition of canonical decimal texts. */
export function addDecimals(a: DecimalText, b: DecimalText): DecimalText {
  const scale = Math.max(fractionLength(a), fractionLength(b));
  return fromScaled(toScaled(a, scale) + toScaled(b, scale), scale);
}

/** Exact multiplication of canonical decimal texts. */
export function multiplyDecimals(a: DecimalText, b: DecimalText): DecimalText {
  const scaleA = fractionLength(a);
  const scaleB = fractionLength(b);
  return fromScaled(toScaled(a, scaleA) * toScaled(b, scaleB), scaleA + scaleB);
}

/** Rounds half away from zero to `scale` fraction digits. */
export function roundDecimal(value: DecimalText, scale: number): DecimalText {
  const current = fractionLength(value);
  if (current <= scale) return fromScaled(toScaled(value, scale), scale);
  const wide = toScaled(value, current);
  const divisor = 10n ** BigInt(current - scale);
  const quotient = wide / divisor;
  const remainder = wide % divisor;
  const half = divisor / 2n;
  const rounded =
    remainder >= half
      ? quotient + 1n
      : remainder <= -half
        ? quotient - 1n
        : quotient;
  return fromScaled(rounded, scale);
}

export function sumDecimals(values: readonly DecimalText[]): DecimalText {
  return values.reduce((total, value) => addDecimals(total, value), "0");
}

/** Exact subtraction of canonical decimal texts. */
export function subtractDecimals(a: DecimalText, b: DecimalText): DecimalText {
  const scale = Math.max(fractionLength(a), fractionLength(b));
  return fromScaled(toScaled(a, scale) - toScaled(b, scale), scale);
}

/**
 * Division to a fixed scale, rounded half away from zero. Used only for screen
 * previews — a discount percentage derived from an amount, for instance. The
 * accounting service remains the authority on every stored figure.
 */
export function divideDecimals(
  a: DecimalText,
  b: DecimalText,
  scale: number,
): DecimalText | null {
  const working = Math.max(fractionLength(a), fractionLength(b)) + scale + 1;
  const divisor = toScaled(b, working);
  if (divisor === 0n) return null;
  const dividend = toScaled(a, working) * 10n ** BigInt(working);
  const quotient = fromScaled(dividend / divisor, working);
  return roundDecimal(quotient, scale);
}

/** `percent` per cent of `value`, e.g. 10 of 100,000 is 10,000. */
export function percentageOf(
  value: DecimalText,
  percent: DecimalText,
  scale = 2,
): DecimalText {
  return roundDecimal(
    multiplyDecimals(multiplyDecimals(value, percent), "0.01"),
    scale,
  );
}
