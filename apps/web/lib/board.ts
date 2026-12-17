/**
 * A busy screen's one request (dashboard_board, kitchen_board, billing_board — 0215–0217), read so a failure is never drawn
 * as an empty board (2026-12-17). The pages read only `data`: when the call failed — the Micro database past its 8 s
 * statement limit, a dropped connection — the dashboard showed 0/0 tables, no orders and ₹0.00 as if the place were empty,
 * and a live refresh during a hiccup replaced real numbers with zeros. Seen on the live demo at 1440 in the royal theme
 * while the 834 width beside it read 2/12.
 *
 * One retry after a short pause (most failures are a moment's spike), then it throws: app/(app)/error.tsx keeps the
 * sidebar and offers Try again. A call that answers with no error and no data is left to the page (its `?? {}`).
 */
export type Answer<T> = { data: T | null; error: { message: string } | null };

export async function readBoard<T>(name: string, call: () => PromiseLike<Answer<T>>, pause = 400): Promise<T | null> {
  let r = await call();
  if (r.error) {
    await new Promise((ok) => setTimeout(ok, pause));
    r = await call();
  }
  if (r.error) throw new Error(`${name} could not be read: ${r.error.message}`);
  return r.data;
}
