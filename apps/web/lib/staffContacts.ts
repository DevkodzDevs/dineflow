import type { SupabaseClient } from "@supabase/supabase-js";

export type Contact = { id: string; email: string | null; phone: string | null; contact_email: string | null; contact_verified_at: string | null; emergency_name: string | null; emergency_phone: string | null };

/** Phones and emails of the people this person may ring (0263 staff_contacts): their own always, the team's with the Staff
 *  screen, riders' with Online orders. The profiles table itself no longer gives these columns (0264). */
export async function staffContacts(s: Pick<SupabaseClient, "rpc">): Promise<Map<string, Contact>> {
  // as a read (GET): a property whose plan has ended may read, not write, and the gate (0201) takes a POST for a write
  const { data, error } = await s.rpc("staff_contacts", undefined, { get: true });
  if (error) console.error("staff_contacts", error.message);
  return new Map(((data ?? []) as Contact[]).map((c) => [c.id, c]));
}

/** People with the named contact columns put back on them — only the ones the screen shows go to the browser. Nothing known
 *  reads as null, as an empty column always did. */
export const withContacts = <T extends { id: string }, K extends keyof Omit<Contact, "id">>(people: T[] | null | undefined, known: Map<string, Contact>, cols: readonly K[]): (T & Pick<Contact, K>)[] =>
  (people ?? []).map((p) => ({ ...p, ...Object.fromEntries(cols.map((c) => [c, known.get(p.id)?.[c] ?? null])) }) as T & Pick<Contact, K>);
