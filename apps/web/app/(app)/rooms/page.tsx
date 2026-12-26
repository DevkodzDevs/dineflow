import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { holdDue } from "@/lib/holdDue";
import { arriving, roomsNow } from "@/lib/floor";
import { todayIST } from "@/lib/format";
import { PageHeader } from "@/components/shell/PageHeader";
import { RoomsClient } from "./RoomsClient";
export const metadata = { title: "Rooms" };
export const dynamic = "force-dynamic";
export default async function RoomsPage() {
  const [s, session] = await Promise.all([createClient(), requireSession()]); const held = holdDue(s); const today = todayIST();
  // who may change room types and rates — the same three roles as 0245's fence
  const rates = ["owner", "manager", "supervisor"].includes(session.profile.role);   // a booking due now holds its table or room (0154)
  const [{ data: rooms }, { data: types }, { data: bookings }] = await Promise.all([
    s.from("rooms").select("*, room_types(name, base_rate)").order("sort_order"),
    s.from("room_types").select("*").eq("is_active", true).order("base_rate"),
    // who is in, and who arrives today: their room is Arriving, not Ready (lib/floor.ts)
    s.from("bookings").select("id, room_id, status, check_in, check_out, is_block, guests(full_name)").or(`status.eq.checked_in,and(status.eq.reserved,check_in.lte.${today})`),
  ]);
  await held;
  return (<><PageHeader eyebrow="Inventory of keys" title="Rooms" accent="& rates" /><RoomsClient rooms={roomsNow(rooms, arriving(bookings, today)) as never} types={types ?? []} bookings={(bookings ?? []).filter((b) => b.status === "checked_in") as never} rates={rates} /></>);
}
