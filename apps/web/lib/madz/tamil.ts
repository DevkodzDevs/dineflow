/** Tamil words for Madz's pure-Tamil answers (2026-12-24): dates and times with no English in them. */

/** a date and time said in Tamil words only, India time: "டிசம்பர் 19, மாலை 6:49" */
export function tamilWhen(iso: string, withTime = true): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("ta-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const h = Number(parts.hour), part = h < 5 ? "அதிகாலை" : h < 12 ? "காலை" : h < 16 ? "மதியம்" : h < 19 ? "மாலை" : "இரவு";
  return `${parts.month} ${parts.day}` + (withTime ? `, ${part} ${h % 12 || 12}:${parts.minute}` : "");
}
