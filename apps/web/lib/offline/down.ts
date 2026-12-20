/**
 * Is the server or the database down — as opposed to the server answering "no"? (2026-12-20, the owner: "even when the
 * database is down everything must work; keep it on the device and store it again when the database and server are back").
 *
 * Before this, only a send that got *no answer at all* (the line gone) was kept on the device. With the internet fine and
 * the database down, the server does answer — with an error — and that error went to the screen like any refusal: the till
 * said "An invalid response was received from the upstream server" and the order was lost; the outbox counted each failure
 * as a try and after six (about a minute) held every job for a person. Measured on local staging with the database API
 * stopped (`dbdown.mjs`): the kitchen, the floor and the till all failed to open, and nothing could be saved.
 *
 * An outage is one of:
 *   - no answer at all (`isNetworkError` — the browser's words; the server's own "fetch failed" when it cannot reach Supabase)
 *   - the gateway or the database saying it is not there: HTTP 502 / 503 / 504, PostgREST's PGRST000–PGRST003 (cannot
 *     connect, schema cache, connection pool), Kong's "upstream" answers, our own "The database did not answer" (lib/auth.ts)
 *   - no answer in time (`NO_ANSWER`, below — a database that hangs rather than refuses)
 * Everything else is the server's answer and stays the screen's to show: a refusal is never kept and retried blindly.
 * A statement timeout is *not* an outage: the database is there, one query was too slow. The outbox backs that job off and,
 * after six tries, holds it for a person; counted as an outage, one job that always times out would put the whole app
 * "offline" every 15 s and never be seen.
 */
export const NO_ANSWER = "no answer in time";

/** What a write that needs the server says while it is down. */
export const NO_SERVER = "DineFlow's server is not answering — nothing was saved. This needs it: try again in a minute.";

const NETWORK = /failed to fetch|load failed|networkerror|network request failed|fetch failed|internet connection appears to be offline|err_internet_disconnected|err_network|econnrefused|econnreset|etimedout|enotfound|socket hang up/i;
const DOWN_WORDS = /upstream|no healthy|database client error|could not query the database|schema cache|connection pool|timeout acquiring|connection terminated|connection refused|too many connections|the database did not answer|service unavailable|bad gateway|gateway time-?out|no answer in|an unexpected response was received from the server|server is not answering/i;
const DOWN_CODES = new Set(["PGRST000", "PGRST001", "PGRST002", "PGRST003", "57P01", "57P03", "53300", "08000", "08003", "08006"]);

type Failure = { message?: unknown; code?: unknown; status?: unknown; error?: unknown } | string | null | undefined;

/** The text and code of whatever a call gave back: a thrown error, a returned `{ error }` (a string or an object), a
 *  Supabase / PostgREST error. */
function parts(e: unknown): { msg: string; code: string; status: number } {
  if (e == null) return { msg: "", code: "", status: 0 };
  if (typeof e === "string") return { msg: e, code: "", status: 0 };
  const o = e as { message?: unknown; code?: unknown; status?: unknown; error?: unknown };
  if (o.error !== undefined && o.message === undefined) return parts(o.error);
  return { msg: String(o.message ?? ""), code: String(o.code ?? ""), status: Number(o.status) || 0 };
}

/** Did this fail because the server or the database is down (keep it, send it later), rather than because it was refused? */
export function isDown(e: Failure | unknown): boolean {
  const { msg, code, status } = parts(e);
  if (e instanceof TypeError && !/is not a function|cannot read|undefined|null/i.test(msg)) return true;   // the browser's "no answer"
  if (status === 502 || status === 503 || status === 504) return true;
  if (DOWN_CODES.has(code)) return true;
  return NETWORK.test(msg) || DOWN_WORDS.test(msg);
}

/** The error a returned value carries, if it is the `{ error }` shape the server actions answer with; else null. */
export function answerError(r: unknown): unknown {
  if (!r || typeof r !== "object" || !("error" in r)) return null;
  const err = (r as { error?: unknown }).error;
  return err ? err : null;
}

/** `p`, or `NO_ANSWER` thrown after `ms` — a send to a database that hangs must not hold a screen (or the outbox) forever.
 *  The first call is not cancelled: if it lands after all, the replay finds it done (client id) or does the same again. */
export function inTime<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error(NO_ANSWER)), ms); })]).finally(() => clearTimeout(t));
}
