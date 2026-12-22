"use client";
import { needsLine } from "@/lib/offline/sync";
import { useState, useTransition } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Plus, Pencil, Sparkles, Wrench, Check, Trash2, BedDouble, CalendarPlus, UserRound } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { useLive } from "@/lib/useLive";
import { Button, Sheet, Field, cn, FlapSpell } from "@/components/ui";
import { Rail } from "@/components/ui/Rail";
import { formatINR } from "@/lib/format";
import { saveRoom, setRoomStatus, deleteRoom, saveRoomType } from "./actions";

type Room = { id: string; number: string; floor: number; status: string; condition?: string | null; room_type_id: string | null; notes: string | null; room_types: { name: string; base_rate: number } | null };
/** Housekeeping's word on the room, as a dot beside the number: red dirty, amber clean-awaiting-inspection, green inspected, blue pickup. */
const CONDITION_DOT: Record<string, string> = { dirty: "bg-chili", clean: "bg-saffron", inspected: "bg-mint", pickup: "bg-sky" };
type RT = { id: string; name: string; base_rate: number; capacity: number };
type Bk = { id: string; room_id: string; check_out: string; guests: { full_name: string } | null };

export function RoomsClient({ rooms, types, bookings, rates = true }: { rooms: Room[]; types: RT[]; bookings: Bk[]; /** may change room types and rates (0245) */ rates?: boolean }) {
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState<Partial<Room> | null>(null); const [typeSheet, setTypeSheet] = useState(false); const [err, setErr] = useState<string | null>(null);
  useLive(["rooms"].map(String));
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b);
  const byRoom = Object.fromEntries(bookings.map((b) => [b.room_id, b]));
  const counts = (s: string) => rooms.filter((r) => r.status === s).length;
  return (
    <div className="space-y-6">
      <div className="toolbar"><Rail wrapClassName="flex flex-1" className="toolbar-group text-xs font-semibold" label="Rooms by state">
        {[["available", "Ready", "bg-card border border-line"], ["occupied", "Occupied", "bg-ink text-on-label"], ["reserved", "Arriving", "border border-dashed border-champagne bg-card"], ["cleaning", "Cleaning", "bg-sky-2"], ["maintenance", "Maintenance", "bg-chili-2 text-chili"]].map(([k, l, c]) => <span key={k} className={cn("rounded-full px-3 py-1.5", c)}>{l} <span className="num opacity-70">{counts(k)}</span></span>)}
        </Rail><div className="toolbar-group toolbar-end">{rates && <Button variant="outline" onClick={() => setTypeSheet(true)}>Room types & rates</Button>}<Button data-kbd-new onClick={() => setEdit({ floor: floors.at(-1) ?? 1 })}><Plus size={16} /> Room</Button></div>
      </div>
      {floors.map((f) => (
        <section key={f}><div className="text-xs font-semibold uppercase tracking-[0.16em] text-steel mb-3">Floor {f}</div>
          {/* As many cards as fit at 9.5rem or more — never so narrow that the action bar's three
              buttons cannot be finger-sized. Two across on a phone, six on an iPad or laptop. */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
            {rooms.filter((r) => r.floor === f).map((r, i) => { const b = byRoom[r.id];
              /* The room's actions live in the card, as a bar of real buttons. They were 13px icons
                 with p-1 under the card — 21px targets that read as a caption and that nobody could
                 hit on a tablet. Each one now shares the card's width at 40px tall (44 on touch). */
              const acts = [
                ...(r.status !== "occupied" && r.status !== "available" ? [{ k: "ready", label: "Mark ready", icon: <Check size={16} />, run: () => setRoomStatus(r.id, "available") }] : []),
                ...(r.status === "available" ? [{ k: "clean", label: "Send to cleaning", icon: <Sparkles size={16} />, run: () => setRoomStatus(r.id, "cleaning") }] : []),
                ...(r.status !== "occupied" && r.status !== "maintenance" ? [{ k: "fix", label: "Maintenance", icon: <Wrench size={16} />, run: () => setRoomStatus(r.id, "maintenance") }] : []),
              ];
              return (
              <motion.div key={r.id} className={cn("keycard feather-lift flex flex-col", r.status)} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.02 }}>
                {/* a ready room books from here (2026-11-03, the owner: "room booking more easily accessible"): Book a room opens with it picked */}
                <Link href={b ? `/frontdesk/${b.id}` : r.status === "available" ? `/frontdesk?new=1&room=${r.id}` : "/frontdesk"} className="flex-1 min-h-[6.5rem] p-3 flex flex-col" data-room-card={r.number}>
                  {/* the number and housekeeping's dot on one line, the type on its own line under it (2026-10-24, the owner: the
                      text went out of the card). Beside the flaps, "Deluxe Cottage" was shrink-0 and ran past a 184px phone card. */}
                  <span className="font-display text-2xl inline-flex items-center max-w-full">{String(r.number).length <= 4 ? <FlapSpell text={String(r.number)} size="xs" tile={String(r.number).length <= 3 ? "36px" : "32px"} bare say={`Room ${r.number}`} /> : r.number}{r.condition && r.status !== "maintenance" && <span title={`Housekeeping: ${r.condition}`} className={cn("inline-block h-2 w-2 rounded-full ml-1.5 align-middle", CONDITION_DOT[r.condition] ?? "bg-steel")} />}</span><span className="mt-1.5 block text-[11.5px] font-semibold text-[var(--card-muted)] truncate" title={r.room_types?.name ?? undefined} data-room-type>{r.room_types?.name}</span>
                  <div className="mt-auto text-xs">
                    {r.status === "occupied" && b ? <><div className="font-semibold truncate">{b.guests?.full_name}</div><div className="num text-[var(--card-muted)]">out {b.check_out.slice(5)}</div></>
                      : r.status === "cleaning" ? <span className="flex items-center gap-1 text-ink"><Sparkles size={12} /> cleaning</span>
                      : r.status === "maintenance" ? <span className="flex items-center gap-1 text-chili"><Wrench size={12} /> maintenance</span>
                      : r.status === "reserved" ? <span className="text-champagne font-semibold">arriving</span>
                      : <span className="flex items-center justify-between gap-1.5 min-w-0"><span className="num text-[var(--card-muted)] truncate">{formatINR(Number(r.room_types?.base_rate ?? 0), { whole: true })}<span className="text-[10px]"> / night</span></span><span className="shrink-0 h-6 px-2 rounded-full inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_14%,transparent)]" data-room-book><CalendarPlus size={12} aria-hidden />Book</span></span>}
                  </div>
                </Link>
                {/* a room with a guest in is not edited (2026-11-04, the owner: "don't show the edit option when the room is occupied —
                    show Occupied"): one strip in its place, to the stay's folio like the card above it */}
                {r.status === "occupied" ? (
                  <div className="px-1.5 pb-1.5">
                    <Link href={b ? `/frontdesk/${b.id}` : "/frontdesk"} className="room-act w-full" aria-label={`Room ${r.number} is occupied${b ? " · open the folio" : ""}`} data-room-occupied={r.number}>
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em]"><UserRound size={14} aria-hidden />Occupied</span>
                    </Link>
                  </div>
                ) : (
                <div className="grid gap-1 px-1.5 pb-1.5" style={{ gridTemplateColumns: `repeat(${acts.length + 1}, minmax(0, 1fr))` }}>
                  {acts.map((a) => <button key={a.k} type="button" title={a.label} aria-label={`${a.label} · room ${r.number}`} disabled={pending} onClick={() => start(async () => { const r = await needsLine(() => a.run()); if ("error" in r) setErr(r.error!); })}
                    className={cn("room-act", a.k === "fix" && "hover:!text-[var(--color-red)]")}>{a.icon}</button>)}
                  <button type="button" title="Edit room" aria-label={`Edit room ${r.number}`} onClick={() => setEdit(r)} className="room-act"><Pencil size={15} /></button>
                </div>
                )}
              </motion.div>); })}
          </div></section>
      ))}
      {/* no rooms (2026-10-24, the owner: "design"): what to do first — a room type and its rate, or, once there is one, the rooms */}
      {rooms.length === 0 && (
        <EmptyState icon={BedDouble} hue="blue" data-rooms-empty={types.length ? "rooms" : "types"}
          title={types.length ? "No rooms yet" : "Start with a room type"}
          hint={types.length ? `${types.length} room type${types.length === 1 ? "" : "s"} ready` : "Deluxe, Suite, Villa…"}
          actions={types.length
            ? <Button onClick={() => setEdit({ floor: floors.at(-1) ?? 1 })}><Plus size={16} /> Add a room</Button>
            : rates ? <Button onClick={() => { setEdit(null); setErr(null); setTypeSheet(true); }}><Plus size={16} /> Add a room type</Button> : null} />
      )}

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Room ${edit.number}` : "New room"}>
        <form className="space-y-4" action={(fd) => start(async () => { setErr(null); const r = await needsLine(() => saveRoom(fd)); if ("error" in r) setErr(r.error!); else setEdit(null); })}>
          {edit?.id && <input type="hidden" name="id" value={edit.id} />}
          <div className="grid grid-cols-2 gap-3"><Field label="Room number"><input name="number" defaultValue={edit?.number} required className="num" placeholder="101" /></Field><Field label="Floor"><input name="floor" type="number" defaultValue={edit?.floor ?? 1} className="num" /></Field></div>
          <Field label="Type" hint={types.length === 0 ? "Add a type first" : undefined}>
            <select name="room_type_id" defaultValue={edit?.room_type_id ?? ""} disabled={types.length === 0}>
              <option value="">{types.length === 0 ? "— no room types yet —" : "—"}</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name} · {formatINR(Number(t.base_rate))}</option>)}
            </select>
          </Field>
          {types.length === 0 && rates && <Button type="button" variant="outline" onClick={() => { setEdit(null); setErr(null); setTypeSheet(true); }}><Plus size={14} /> Add a room type</Button>}
          <Field label="Notes"><input name="notes" defaultValue={edit?.notes ?? ""} placeholder="Sea view, connecting door…" /></Field>
          {err && <p className="text-sm text-chili">{err}</p>}
          <div className="flex gap-2"><Button className="flex-1" disabled={pending}>Save</Button>{edit?.id && edit.status === "available" && <Button type="button" variant="danger" onClick={() => start(async () => { const r = await needsLine(() => deleteRoom(edit.id!)); if ("error" in r) return void setErr(r.error!); setEdit(null); })}><Trash2 size={16} /></Button>}</div>
        </form>
      </Sheet>
      <Sheet open={typeSheet} onClose={() => { setTypeSheet(false); setErr(null); }} title="Room types & rates">
        {err && <p className="text-sm text-chili mb-3">{err}</p>}
        {types.length === 0 && <p className="text-sm text-steel mb-3">None yet</p>}
        <ul className="space-y-2 mb-5">{types.map((t) => <li key={t.id} className="feather p-3"><form className="grid grid-cols-[minmax(0,1fr)_100px_60px_auto] gap-2 items-center" action={(fd) => start(async () => { setErr(null); const r = await needsLine(() => saveRoomType(fd)); if (r && "error" in r) setErr(r.error!); })}><input type="hidden" name="id" value={t.id} /><input name="name" defaultValue={t.name} /><input name="base_rate" type="number" defaultValue={t.base_rate} className="num" /><input name="capacity" type="number" defaultValue={t.capacity} className="num" /><Button size="sm" variant="outline">Save</Button></form></li>)}</ul>
        <form className="grid grid-cols-[minmax(0,1fr)_100px_60px_auto] gap-2 items-end" action={(fd) => start(async () => { setErr(null); const r = await needsLine(() => saveRoomType(fd)); if (r && "error" in r) setErr(r.error!); })}><Field label="Name"><input name="name" placeholder="Sea-view suite" required /></Field><Field label="Rate/night"><input name="base_rate" type="number" className="num" /></Field><Field label="Sleeps"><input name="capacity" type="number" defaultValue={2} className="num" /></Field><Button size="sm"><Plus size={14} /></Button></form>
      </Sheet>
    </div>
  );
}
