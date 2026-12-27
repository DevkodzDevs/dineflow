/**
 * Whose duty is open, by the punch's own rule (0255): today's, or one that began yesterday less than 14 hours ago — a night
 * duty ends after midnight. The database says the same in `_on_duty()` and `_attend()`; the screens read it here.
 */
export type DutyRow = { work_date: string; in_at: string | null; out_at: string | null; resumed_at?: string | null };
const HOURS = 14;
/** The day before, `YYYY-MM-DD`. */
export const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

export function isOnDuty(a: DutyRow, today: string, now = Date.now()): boolean {
  if (!a.in_at || a.out_at) return false;
  return a.work_date === today || (a.work_date === dayBefore(today) && new Date(a.resumed_at ?? a.in_at).getTime() > now - HOURS * 3600000);
}
/** The row a person's screen speaks about: the duty they are on, else today's. */
export const dutyRow = <T extends DutyRow>(rows: T[], today: string, now = Date.now()): T | undefined =>
  rows.find((a) => isOnDuty(a, today, now) && a.work_date === today) ?? rows.find((a) => isOnDuty(a, today, now)) ?? rows.find((a) => a.work_date === today);
