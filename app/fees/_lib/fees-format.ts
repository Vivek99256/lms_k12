/**
 * One way to write money on the Fees dashboard.
 *
 * The page used to mix "₹902,814.00" (a KPI) with "₹0.2L" (a chart) on the same screen. Indian schools read lakh and crore,
 * so every figure on the dashboard goes through here, the same way the server words the attention items
 * (FeesDashboardInsights::rupees).
 */
const twoDecimals = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function formatRupees(amount: number): string {
  const abs = Math.abs(amount);

  if (abs >= 10_000_000) return `₹${twoDecimals.format(amount / 10_000_000)} crore`;
  if (abs >= 100_000) return `₹${twoDecimals.format(amount / 100_000)} lakh`;

  return `₹${whole.format(amount)}`;
}

/** A short form for a tight label, like a bar's end: ₹3.97 Cr, ₹4.54 L, ₹6,100. */
export function formatRupeesShort(amount: number): string {
  const abs = Math.abs(amount);

  if (abs >= 10_000_000) return `₹${twoDecimals.format(amount / 10_000_000)} Cr`;
  if (abs >= 100_000) return `₹${twoDecimals.format(amount / 100_000)} L`;

  return `₹${whole.format(amount)}`;
}

export function formatCount(count: number): string {
  return whole.format(count);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';

  return `${value >= 10 ? Math.round(value) : Number(value.toFixed(1))}%`;
}

/** "26 Nov" from a Y-m-d date, without a timezone shifting the day. */
export function formatShortDate(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number);

  if (!year || !month || !day) return ymd;

  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
