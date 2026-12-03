/** Exact display of a decimal string ("12345.5" -> "12,345.50 EUR"). Pure string work: no floats involved. */
export function formatMoney(amount: string, currency: string): string {
  const neg = amount.startsWith("-");
  const [int = "0", frac = ""] = amount.replace("-", "").split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${grouped}.${frac.padEnd(2, "0").slice(0, 2)} ${currency}`;
}
