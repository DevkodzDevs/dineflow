import { createHmac } from "node:crypto";
import { todayIST } from "@/lib/format";

/** The kinds `visitor_gate` (0231) knows, each with its own hourly limit there. */
export const VISITOR_KINDS = ["order", "reserve", "call", "coupon", "track", "review", "claim", "book", "queue", "unqueue", "checkin", "supply", "demo"] as const;
export type VisitorKind = (typeof VISITOR_KINDS)[number];

/**
 * A visitor as the database may know them (0109, 0231): HMAC-SHA256 of the address and the IST date, keyed with
 * RATE_LIMIT_SECRET (else the service-role key). It cannot be turned back into the address and it changes every day.
 * No address, or no secret, gives null — the per-phone and per-place limits still hold.
 */
export function visitorHash(ip: string, secret: string, day: string = todayIST()): string | null {
  const a = ip.trim();
  if (!a || !secret) return null;
  return createHmac("sha256", secret).update(`visitor|${a}|${day}`).digest("hex");
}
