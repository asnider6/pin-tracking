import type { Currency, Money } from "./pin";

export type Rate = { readonly cadPerUsd: number; readonly asOf: string };

export const defaultRate: Rate = { cadPerUsd: 1.43, asOf: "" };

export const isValidRate = (n: number): boolean => Number.isFinite(n) && n > 0;

export const convert = (money: Money, to: Currency, rate: Rate): Money =>
  money.currency === to
    ? money
    : { currency: to, cents: Math.round(to === "CAD" ? money.cents * rate.cadPerUsd : money.cents / rate.cadPerUsd) };

const RATE_URL = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=CAD";

/** Today's USD→CAD rate, or null on any failure (offline, bad response, bad number). Never throws. */
export const fetchRate = async (fetcher: typeof fetch = fetch): Promise<Rate | null> => {
  try {
    const response = await fetcher(RATE_URL);
    if (!response.ok) return null;
    const body = (await response.json()) as { date?: string; rates?: { CAD?: number } };
    const cad = body.rates?.CAD;
    return typeof cad === "number" && isValidRate(cad) ? { cadPerUsd: cad, asOf: body.date ?? "" } : null;
  } catch {
    return null;
  }
};

/** Reads the rate saved in storage; anything missing or invalid becomes the default. */
export const parseStoredRate = (text: string | null): Rate => {
  try {
    const value = JSON.parse(text ?? "null") as Partial<Rate> | null;
    return value !== null && typeof value.cadPerUsd === "number" && isValidRate(value.cadPerUsd)
      ? { cadPerUsd: value.cadPerUsd, asOf: typeof value.asOf === "string" ? value.asOf : "" }
      : defaultRate;
  } catch {
    return defaultRate;
  }
};
