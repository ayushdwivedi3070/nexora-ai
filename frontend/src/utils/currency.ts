export interface CurrencyOption {
  code: string;
  label: string;
  symbol: string;
  rateFromSource: number;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: "SOURCE", label: "Source Default ($)", symbol: "$", rateFromSource: 1 },
  { code: "USD", label: "USD ($)", symbol: "$", rateFromSource: 1 },
  { code: "INR", label: "INR (₹)", symbol: "₹", rateFromSource: 85.0 },
  { code: "EUR", label: "EUR (€)", symbol: "€", rateFromSource: 0.92 },
  { code: "GBP", label: "GBP (£)", symbol: "£", rateFromSource: 0.79 },
  { code: "AED", label: "AED (د.إ)", symbol: "AED ", rateFromSource: 3.67 },
  { code: "JPY", label: "JPY (¥)", symbol: "¥", rateFromSource: 155.0 },
];

export function getCurrencyOption(code: string): CurrencyOption {
  return CURRENCY_OPTIONS.find((c) => c.code === code) ?? CURRENCY_OPTIONS[0];
}

export function formatMetricDisplay(val: number, unit: string, currency: CurrencyOption): string {
  if (unit === "currency") {
    const converted = val * currency.rateFromSource;
    const maxDecimals = currency.code === "JPY" ? 0 : 2;
    return `${currency.symbol}${converted.toLocaleString(undefined, { maximumFractionDigits: maxDecimals })}`;
  }
  if (unit === "percent") {
    return `${val.toFixed(2)}%`;
  }
  return Math.round(val).toLocaleString();
}
