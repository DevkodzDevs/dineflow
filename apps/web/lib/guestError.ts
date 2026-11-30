/**
 * What a guest (or a device on a public route) is told when the database says no (2026-11-30, launch list B3).
 *
 * Our own functions raise their messages on purpose — "This table is closed", "Too many orders from this phone" — with
 * SQLSTATE P0001 (a plain `raise exception`), 42501 (the permission and membership gates) or P0002; those are written for
 * the person reading them and pass through. Anything else is the machinery talking — a constraint or column name, a
 * statement timeout, PostgREST's own PGRST… codes, a connection that never arrived — which tells a stranger how the
 * database is built and tells the guest nothing they can act on. That is replaced with plain words and the real reason
 * goes to the server log, where it can be read.
 */
export type DbError = { code?: string | null; message?: string | null } | null | undefined;

const OURS = new Set(["P0001", "P0002", "42501"]);

export function guestMessage(err: DbError, where: string): string {
  const code = err?.code ?? "";
  const msg = (err?.message ?? "").trim();
  if (OURS.has(code) && msg) return msg;
  // the real reason stays on the server
  console.error(`[${where}]`, code || "no code", msg.slice(0, 300));
  if (!code && /fetch failed|network|ECONN|ETIMEDOUT|socket/i.test(msg)) return "Could not reach DineFlow just now — check the internet and try again.";
  if (code === "57014") return "That took too long — please try again.";
  return "Something went wrong — please try again, or ask the staff.";
}

/** The same, shaped as the `{ error }` the public actions return. */
export const guestError = (err: DbError, where: string) => ({ error: guestMessage(err, where) });
