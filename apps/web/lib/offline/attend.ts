"use client";
/**
 * A badge punch that keeps working with no line (0240, 2026-12-17). A staff or labour badge read at Scan (`df:staff:<code>`,
 * `df:lab:<CODE>`) or a labour badge typed on Labour: the screen's own server action when the line is up; with no line — or a
 * send that gets no answer — the outbox (sync.ts), with a client id made here (sent again = the punch already made) and the
 * moment the badge was read. The server believes that moment only with the client id, not ahead of its clock and not more than
 * a day old (`_punch_at`): a punch is pay, so an older one is refused and held for a person — never quietly made "now". The day
 * it counts for is that moment's day in India; a punch that waited on a device and is earlier than the "in" recorded since
 * starts the day earlier, never an "out" before the "in".
 *
 * Not kept on the device: Fingerprint / Face ID and Selfie + location (My attendance, a labourer's /attend link) — the server
 * checks a fresh one-use challenge, or the distance and keeps the photo, at the moment of the punch. They say so plainly.
 */
import { sendOrQueue, enqueue } from "./sync";
import { punch, punchStaff } from "@/app/(app)/scan/actions";
import { punchCode } from "@/app/(app)/labour/actions";

export type Queued = { ok: true; queued: true };
const QUEUED: Queued = { ok: true, queued: true };
export type Badge = { kind: "labour" | "staff"; code: string };

/** The badge in a scanned code: `df:lab:<CODE>` is a labour badge, `df:staff:<code>` a staff one (as lookupCode reads them);
 *  anything else — a product barcode, a room number, a bill's QR — is not a badge (null): those need the line to look up. */
export function badgeOf(scanned: string): Badge | null {
  const m = /^df:(lab|staff):(\S{1,64})$/.exec(scanned.trim());
  return m ? { kind: m[1] === "lab" ? "labour" : "staff", code: m[2] } : null;
}

/** Punch a badge in or out. `from` is the screen: Labour's badge field answers through its own action. */
export async function punchAnywhere(b: Badge, label = `Badge ${b.code}`, from: "scan" | "labour" = "scan") {
  const cid = crypto.randomUUID(); const at = new Date().toISOString();
  const send = () => (b.kind === "staff" ? punchStaff(b.code, cid) : from === "labour" ? punchCode(b.code, cid) : punch(b.code, cid));
  return (await sendOrQueue(send, () => enqueue(b.kind === "staff" ? "staff_punch" : "punch", { code: b.code, client_id: cid, at }, `${label} · punch`))) ?? QUEUED;
}

/** What a punch answer says on screen: in, out (with the hours when the server gives them), already done for today. */
export function punchWords(p: { name?: string; event?: string; hours?: number | null }) {
  const what = p.event === "in" ? "punched IN" : p.event === "out" ? `punched OUT${p.hours != null ? ` · ${p.hours} h` : ""}` : "already done today";
  return `${p.name ?? "Badge"} · ${what}`;
}
