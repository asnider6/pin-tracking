import type { Currency, Money } from "./pin";

export type ParsedMoney = { readonly ok: true; readonly value: Money | null } | { readonly ok: false };

const AMOUNT = /^(\d+)(?:\.(\d{1,2}))?$/;

/** Blank means "not recorded" (null); a typed 0 is a real zero. Anything else that isn't a plain amount is rejected. */
export const parseMoney = (text: string, currency: Currency): ParsedMoney => {
  const cleaned = text.replace(/US|CA|\$|,|\s/gi, "");
  if (cleaned === "") return { ok: true, value: null };
  const match = AMOUNT.exec(cleaned);
  if (!match) return { ok: false };
  const dollars = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  return { ok: true, value: { cents: dollars * 100 + cents, currency } };
};

/** Anything that isn't clearly USD is CAD: the app's default currency. */
export const parseCurrency = (text: string): Currency => (/^(usd|us\$?)$/i.test(text.trim()) ? "USD" : "CAD");

const formatter = (currency: Currency) => new Intl.NumberFormat("en-CA", { style: "currency", currency });

export const formatMoney = (money: Money | null): string => (money === null ? "" : formatter(money.currency).format(money.cents / 100));
