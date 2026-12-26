import type { Sky } from "./sky";

/**
 * "By season" (2026-12-26): the robot's weather picked by itself to suit the month and the hour, with no forecast, no place and no
 * internet. The four seasons are the India Meteorological Department's (https://www.imdpune.gov.in/Reports/glossary.pdf); how often each
 * sky comes leans to the south (October to December is Tamil Nadu's main rain). Snow is in none of them. Pure.
 */
export const SEASON_LABEL = { winter: "Winter", summer: "Summer", southwest: "South-west monsoon", northeast: "North-east monsoon" } as const;
export type Season = keyof typeof SEASON_LABEL;
type Part = "morning" | "day" | "night";
type Odds = [Exclude<Sky, "off" | "snow">, number][];
const ODDS: Record<Season, Record<Part, Odds>> = {
  winter: { morning: [["mist", 5], ["wind", 1]], day: [["sun", 3], ["wind", 3]], night: [["night", 4], ["mist", 2]] },
  summer: { morning: [["sun", 3], ["wind", 1]], day: [["sun", 5], ["wind", 1], ["storm", 1]], night: [["night", 4], ["storm", 1], ["wind", 1]] },
  southwest: { morning: [["rain", 3], ["wind", 2], ["mist", 1]], day: [["rain", 4], ["wind", 3], ["sun", 1], ["storm", 1]], night: [["rain", 3], ["wind", 1], ["storm", 1], ["night", 1]] },
  northeast: { morning: [["rain", 3], ["mist", 2]], day: [["rain", 4], ["storm", 2], ["wind", 1], ["sun", 1]], night: [["rain", 3], ["storm", 2], ["night", 1], ["mist", 1]] },
};
const IST = 330 * 60_000, SLOT = 2 * 3600_000;   // India has one clock and no summer time
export function seasonAt(now: number): Season {
  const m = new Date(now + IST).getUTCMonth();
  return m < 2 ? "winter" : m < 5 ? "summer" : m < 9 ? "southwest" : "northeast";
}
/** a number from 0 to 1 that looks random and is the same for the same slot, so every device and every reload agrees */
function chance(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h = Math.imul(h ^ (h >>> 16), 0x27d4eb2f);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}
/** the sky now: picked again every two hours of the Indian clock */
export function seasonSky(now: number): Exclude<Sky, "off"> {
  const slot = Math.floor((now + IST) / SLOT), hour = new Date(now + IST).getUTCHours();
  const odds = ODDS[seasonAt(now)][hour >= 18 || hour < 6 ? "night" : hour < 10 ? "morning" : "day"];
  let at = chance(slot) * odds.reduce((a, [, n]) => a + n, 0);
  for (const [k, n] of odds) if ((at -= n) < 0) return k;
  return odds[0]![0];
}
