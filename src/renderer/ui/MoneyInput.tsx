import {
  DecimalInput,
  type DecimalInputProps,
  type DecimalValue,
} from "./DecimalInput";

export type MoneyValue = DecimalValue;

export interface MoneyInputProps extends Omit<
  DecimalInputProps,
  "scale" | "fixedScale" | "adornment"
> {
  /** Currency code shown as a leading adornment (presentation only). */
  currency?: string;
  /** Fraction digits; defaults to 2. */
  scale?: number;
}

/**
 * Money entry. Text stays exact decimal text ("0.10", "1000000.99"); on blur
 * the fraction is padded to the scale. Negative values are refused unless the
 * caller allows them; zero is allowed unless the caller forbids it. Nothing is
 * converted to a floating-point number.
 */
export function MoneyInput({
  currency,
  scale = 2,
  allowNegative = false,
  allowZero = true,
  placeholder = "0." + "0".repeat(scale),
  ...rest
}: MoneyInputProps) {
  return (
    <DecimalInput
      {...rest}
      scale={scale}
      fixedScale
      allowNegative={allowNegative}
      allowZero={allowZero}
      placeholder={placeholder}
      adornment={currency}
    />
  );
}
