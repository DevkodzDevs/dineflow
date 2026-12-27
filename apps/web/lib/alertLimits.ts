/** Owner alert (0258): what the owner hears about, from how much; null = not told. The same defaults as the table's. Its own file, because the
 *  page (server) and the card (client) both read it — a plain value exported from a "use client" file reaches a server component empty. */
export type Limits = { bill_void: number | null; order_cancel: number | null; discount_pct: number | null; refund: number | null; cash_short: number | null; cash_out: number | null };
export const LIMIT_DEFAULTS: Limits = { bill_void: 0, order_cancel: 300, discount_pct: 20, refund: 0, cash_short: 100, cash_out: 2000 };
