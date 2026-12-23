import { formatMoney, isQuoteOnly, priceLabel } from "./format.ts";
import type { PriceCatalog, ServiceItem } from "./services.types.ts";
import { site } from "./site.ts";

export type QuoteLine = { item: ServiceItem; label: string; amount: number };

export type Quote = {
  lines: QuoteLine[];
  lo: number;
  hi: number;
  /** Some selected price is "Desde": the real total can be higher. */
  open: boolean;
  /** Minimum sum of USD-priced items, kept apart from ARS. */
  usd: number;
  /** Maximum sum of USD-priced items. */
  usdHi: number;
  /** Some selected USD price is "Desde". */
  usdOpen: boolean;
  /** Formatted USD total (e.g. "US$ 20"), empty when no USD items are selected. */
  usdText: string;
  /** Text for the primary total (ARS range when ARS > 0, otherwise USD total). */
  rangeText: string;
  /** Combined total text suitable for compact summaries and WhatsApp messages. */
  totalText: string;
};

export function findItem(catalog: PriceCatalog, id: string): ServiceItem | undefined {
  for (const g of catalog.groups) {
    const found = g.items.find((i) => i.id === id);
    if (found) return found;
  }
  return undefined;
}

function formatRange(lo: number, hi: number, open: boolean, currency: "ARS" | "USD"): string {
  return lo === hi
    ? `${open ? "Desde " : ""}${formatMoney(hi, currency)}`
    : `${formatMoney(lo, currency)} a ${formatMoney(hi, currency)}${open ? " o más" : ""}`;
}

export function computeQuote(catalog: PriceCatalog, selected: string[]): Quote {
  const lines: QuoteLine[] = [];
  let lo = 0;
  let hi = 0;
  let usd = 0;
  let usdHi = 0;
  let open = false;
  let usdOpen = false;

  for (const id of selected) {
    const item = findItem(catalog, id);
    if (!item) continue;
    const label = priceLabel(item).value;
    if (isQuoteOnly(item)) {
      lines.push({ item, label, amount: 0 });
      continue;
    }
    const min = item.min ?? 0;
    const max = item.max ?? min;
    if (item.currency === "USD") {
      usd += min;
      usdHi += max;
      if (item.from) usdOpen = true;
    } else {
      lo += min;
      hi += max;
      if (item.from) open = true;
    }
    lines.push({ item, label, amount: min });
  }

  const hasArs = lo > 0 || hi > 0;
  const hasUsd = usd > 0 || usdHi > 0;
  const arsText = formatRange(lo, hi, open, "ARS");
  const usdText = hasUsd ? formatRange(usd, usdHi, usdOpen, "USD") : "";
  const rangeText = !hasArs && hasUsd ? usdText : arsText;
  const totalText = hasArs && hasUsd ? `${arsText} + ${usdText}` : rangeText;

  return { lines, lo, hi, open, usd, usdHi, usdOpen, usdText, rangeText, totalText };
}

export function buildQuoteMessage(quote: Quote): string {
  if (quote.lines.length === 0) {
    return [
      `Hola ${site.name}, quiero consultar por un presupuesto para mi equipo.`,
      "¿Me ayudan a elegir el servicio y me confirman los valores?",
    ].join("\n");
  }
  const lines = quote.lines.map(({ item, label }) => `- ${item.name}: ${label}`);
  const total = quote.totalText.replace(/^Desde/, "desde");
  return [
    `Hola ${site.name}, quiero este presupuesto:`,
    lines.join("\n"),
    "",
    `Total estimado: ${total}`,
    "¿Me confirman el valor y cuándo puedo llevar el equipo?",
  ].join("\n");
}
