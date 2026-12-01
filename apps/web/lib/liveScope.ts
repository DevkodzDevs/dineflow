/**
 * Which rows a realtime listener asks the server for (2026-12-02, the owner: "25 busy restaurants at once — no lag").
 *
 * A `postgres_changes` binding with no filter asks for every change to that table on the whole platform. Supabase
 * Realtime then checks each change against every device listening to the table — one RLS read per device, on a single
 * thread — and RLS throws away all but this property's. With 25 restaurants open, one order in one of them cost a check
 * on ~250 devices. With `restaurant_id=eq.<this property>` the server matches the filter first and checks only this
 * property's devices. RLS still decides what arrives: the filter only narrows, it never widens.
 *
 * The id is the outlet this sign-in works in (`session.restaurant.id`) — the same one `auth_restaurant_id()` gives RLS,
 * so nothing a screen used to receive is lost. A table whose rows another property's screen must also hear stays
 * unfiltered: `security_alerts` (Master control hears every property's, and the platform's own rows carry no
 * restaurant_id). Without an id (no provider, or not a uuid) the binding is left as it was.
 *
 * Supabase cannot filter DELETE events (the old row carries only its key), so a filtered binding is not relied on to
 * hear one; the hard deletes on the watched tables are rare (a table or room removed in Settings, a sweep) and every
 * live screen's timer reads them within its interval.
 */
const UNSCOPED = new Set(["security_alerts"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function liveFilter(table: string, rid: string | null | undefined): { filter?: string } {
  if (!rid || !UUID.test(rid) || UNSCOPED.has(table)) return {};
  return { filter: `restaurant_id=eq.${rid}` };
}
