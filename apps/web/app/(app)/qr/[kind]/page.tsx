import { notFound, redirect } from "next/navigation";
import { modulesFor } from "@dineflow/shared";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth";
import { QrBoard, type Spot } from "./QrBoard";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) { return { title: (await params).kind === "rooms" ? "Room QR" : "Table QR" }; }

/** The codes guests order from — a table's (0088) and a room's (0170) — one tap from the menu (2026-12-27). The owner and
 *  managers only, whatever Settings says; a property without rooms has no room codes. Both lists come at once, so the switch
 *  between them asks nothing. */
export default async function QrPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params; if (kind !== "tables" && kind !== "rooms") notFound();
  const session = await requireSession();
  if (!["owner", "manager"].includes(session.profile.role)) redirect("/home");
  const mods = modulesFor(session.restaurant.property_type, session.profile.role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null);
  const can = { tables: mods.includes("orders"), rooms: mods.includes("rooms") };
  if (!can[kind]) redirect(can.tables ? "/qr/tables" : can.rooms ? "/qr/rooms" : "/dashboard");
  const s = await createClient();
  const [t, r] = await Promise.all([
    can.tables ? s.from("dining_tables").select("id, name, zone, qr_token").order("sort_order") : null,
    can.rooms ? s.from("rooms").select("id, number, floor, qr_token, room_types(name)").order("sort_order").order("number") : null,
  ]);
  if (t?.error || r?.error) throw new Error("The QR codes could not be read");
  const tables = (t?.data ?? []).map((x): Spot => ({ id: x.id, name: x.name, sub: x.zone ?? "", token: x.qr_token }));
  const rooms = ((r?.data ?? []) as unknown as { id: string; number: string; floor: number | null; qr_token: string | null; room_types: { name: string } | null }[])
    .map((x): Spot => ({ id: x.id, name: x.number, sub: x.room_types?.name ?? (x.floor != null ? `Floor ${x.floor}` : ""), token: x.qr_token }));
  return <QrBoard start={kind} can={can} tables={tables} rooms={rooms} slug={session.restaurant.booking_slug ?? null} name={session.restaurant.name} owner={session.profile.role === "owner"} />;
}
