"use client";
import { isMobile } from "@/lib/phone";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BedDouble, Users, Check, Phone, MapPin, CalendarDays } from "lucide-react";
import { Button, Field, cn, PhoneInput } from "@/components/ui";
import { roomGstFor } from "@dineflow/shared";
import { formatINR } from "@/lib/format";
import { GuestNotice } from "@/components/legal/GuestNotice";
import { PublicBack } from "@/components/PublicBack";
import { StoreCover, coverKind } from "@/app/dine/[slug]/StoreCover";
import { bookingMade } from "./actions";

type RT = { id: string; name: string; base_rate: number; capacity: number; amenities: string[] };
type P = { id: string; name: string; tagline: string | null; address: string | null; phone: string | null; cover_url: string | null; policies: string | null; check_in_time: string; check_out_time: string; room_gst_rate: number; room_gst_rate_high?: number; room_gst_threshold?: number; advance_pct: number; room_types: RT[] };
/* The Supabase client is fetched when first asked for, not with the page: both calls below run after
   the page has painted (availability in an effect, booking on submit), and imported at the top it put
   ~63 kB of auth and realtime code in front of the first paint of a page guests open on their phones. */
let client: Promise<import("@supabase/supabase-js").SupabaseClient> | null = null;
const sb = () => (client ??= import("@supabase/supabase-js").then((m) => m.createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })).catch((e) => { client = null; throw e; }));

export function BookClient({ slug, property, cover = null, kind = null, siteHref = null }: { slug: string; property: P; /** the banner's picture (https), or null for the drawn scene */ cover?: string | null; /** the property's kind, for the drawn scene */ kind?: string | null; /** the property's website, when it has one live — where Back goes with no history */ siteHref?: string | null }) {
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000 + 5.5 * 3600e3).toISOString().slice(0, 10);
  const [f, setF] = useState({ from: today, to: tomorrow, adults: 2, children: 0 });
  const [avail, setAvail] = useState<Record<string, { free: number; rate: number; stop: boolean }>>({});
  const [pick, setPick] = useState<RT | null>(null);
  const [g, setG] = useState({ full_name: "", phone: "", email: "", note: "" });
  const [done, setDone] = useState<{ booking_id: string; nights: number; rate: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const nights = Math.max(1, Math.round((new Date(f.to).getTime() - new Date(f.from).getTime()) / 86400000));

  useEffect(() => { (async () => { const { data } = await (await sb()).rpc("public_availability", { p_slug: slug, p_from: f.from, p_to: f.to }); setAvail((data as never) ?? {}); })(); }, [slug, f.from, f.to]);

  const book = async () => {
    if (!pick) return; setBusy(true); setErr(null);
    const { data, error } = await (await sb()).rpc("public_book", { p_slug: slug, p_room_type_id: pick.id, p_check_in: f.from, p_check_out: f.to, p_guest: g, p_adults: f.adults, p_children: f.children });
    setBusy(false);
    if (error) return setErr(error.message);
    setDone(data as never);
    const made = (data as { booking_id?: string } | null)?.booking_id; if (made) void bookingMade(made).catch(() => {});   // the front desk hears it in a closed app too
  };

  if (done) return (
    <div className="min-h-dvh grid place-items-center p-6 aurora">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="glass p-8 max-w-md text-center">
        <span className="h-14 w-14 rounded-2xl bg-mint-2 text-ink grid place-items-center mx-auto"><Check size={26} /></span>
        <h1 className="text-3xl mt-4">Booking <em>confirmed</em></h1>
        <p className="text-steel mt-2">{property.name} · {pick?.name} · <span className="num">{f.from} → {f.to}</span></p>
        <div className="feather p-4 mt-4 num text-left text-sm"><div className="flex justify-between"><span className="text-steel">{done.nights} night × {formatINR(Number(done.rate))}</span><span>{formatINR(Number(done.total))}</span></div><div className="flex justify-between text-xs text-steel mt-1"><span>+ {property.room_gst_rate}% GST at check-in</span><span>{formatINR(Number(done.total) * property.room_gst_rate / 100)}</span></div></div>
        <p className="text-sm text-steel mt-4">We have your number{g.phone ? ` (${g.phone})` : ""}. Check-in from {property.check_in_time.slice(0, 5)}, check-out by {property.check_out_time.slice(0, 5)}.</p>
        {property.phone && <a href={`tel:${property.phone}`} className="mt-4 inline-flex"><Button variant="outline"><Phone size={15} /> Call the property</Button></a>}
      </motion.div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-porcelain">
      {/* The banner (2026-12-13, the owner: "background banner", "back button missing"). A picture behind the name — the property's cover,
          else the first photo of its website, else the same drawn scene for its kind that the website and the storefront open with
          (a property has no brand colour the public can read, so the mesh below borrows the app's tint) — under a scrim that keeps the
          white text above 4.5:1 on any picture. The search card below overlaps its foot. The only motion is the picture's slow drift,
          which the global prefers-reduced-motion rule stops. */}
      <header className="relative isolate overflow-hidden text-white" data-book-hero data-cover={cover ? "photo" : "drawn"}>
        <StoreCover kind={coverKind(kind, true)} photo={cover} />
        <div aria-hidden className="absolute inset-0 pointer-events-none opacity-90 bg-[radial-gradient(60%_90%_at_88%_0%,color-mix(in_srgb,var(--color-tint)_34%,transparent),transparent_62%),radial-gradient(50%_70%_at_8%_100%,color-mix(in_srgb,var(--color-orange)_22%,transparent),transparent_66%)]" />
        <div aria-hidden className="absolute inset-0 pointer-events-none bg-[linear-gradient(0deg,rgb(8_6_12/.92)_0%,rgb(8_6_12/.8)_42%,rgb(8_6_12/.66)_100%),linear-gradient(90deg,rgb(8_6_12/.5)_0%,transparent_75%)]" />
        <div className="relative max-w-5xl mx-auto px-5 pt-4 pb-24 sm:pt-6 sm:pb-28 min-h-[340px] sm:min-h-[400px] flex flex-col">
          <div className="flex items-center gap-3">
            <PublicBack fallback={siteHref} tone="dark" label="Back" className="!h-11 !w-11 !bg-black/40 backdrop-blur-md" />
            <span className="inline-flex items-center h-8 px-3 rounded-full bg-white/[.12] ring-1 ring-white/20 backdrop-blur-md text-[11px] font-semibold uppercase tracking-[0.16em] text-white">Direct booking · no commission</span>
          </div>
          <div className="mt-auto pt-12">
            <h1 className="font-display text-[40px] leading-[1.02] sm:text-6xl text-white [text-shadow:0_2px_24px_rgb(0_0_0/.45)] break-words">{property.name}</h1>
            {property.tagline && <p className="text-white/90 mt-3 max-w-xl text-base sm:text-lg leading-snug">{property.tagline}</p>}
            <div className="flex flex-wrap gap-2 mt-5 text-sm text-white/90">
              {property.address && <span className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1 rounded-full bg-white/[.1] ring-1 ring-white/15 backdrop-blur-md min-w-0"><MapPin size={14} className="shrink-0" /> <span className="min-w-0">{property.address}</span></span>}
              {property.phone && <a href={`tel:${property.phone}`} className="tap inline-flex items-center gap-1.5 min-h-9 px-3 py-1 rounded-full bg-white/[.1] ring-1 ring-white/15 backdrop-blur-md hover:bg-white/20"><Phone size={14} /> {property.phone}</a>}
              <span className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1 rounded-full bg-white/[.1] ring-1 ring-white/15 backdrop-blur-md"><CalendarDays size={14} /> Check-in {property.check_in_time.slice(0, 5)} · out {property.check_out_time.slice(0, 5)}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 pt-0 pb-8 space-y-6">
        <div className="glass p-5 grid sm:grid-cols-4 gap-3 -mt-14 relative">
          <Field label="Check-in"><input type="date" className="num" min={today} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: e.target.value >= f.to ? new Date(new Date(e.target.value).getTime() + 86400000).toISOString().slice(0, 10) : f.to })} /></Field>
          <Field label="Check-out"><input type="date" className="num" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
          <Field label="Adults"><input type="number" min={1} className="num" value={f.adults} onChange={(e) => setF({ ...f, adults: Number(e.target.value) })} /></Field>
          <Field label="Children"><input type="number" min={0} className="num" value={f.children} onChange={(e) => setF({ ...f, children: Number(e.target.value) })} /></Field>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {property.room_types.map((rt) => { const a = avail[rt.id]; const free = a?.free ?? 0; const rate = Number(a?.rate ?? rt.base_rate); const out = !a || a.stop || free <= 0;
            return (
              <motion.button key={rt.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} disabled={out} onClick={() => setPick(rt)}
                className={cn("feather feather-lift p-5 text-left disabled:opacity-50 disabled:cursor-not-allowed", pick?.id === rt.id && "!border-saffron shadow-glow")}>
                <div className="flex items-start justify-between"><span className="h-11 w-11 rounded-2xl bg-champagne-2 grid place-items-center"><BedDouble size={19} /></span>
                  <div className="text-right"><div className="num text-2xl font-semibold">{formatINR(rate)}</div><div className="text-xs text-steel">per night + {roomGstFor(rate, property.room_gst_rate, property.room_gst_rate_high, property.room_gst_threshold)}% GST</div></div></div>
                <h3 className="text-xl mt-3 font-sans font-semibold">{rt.name}</h3>
                <div className="text-xs text-steel flex items-center gap-1 mt-1"><Users size={12} /> sleeps {rt.capacity}{rt.amenities?.length ? ` · ${rt.amenities.slice(0, 3).join(" · ")}` : ""}</div>
                <div className="mt-3 text-sm">{out ? <span className="text-chili font-semibold">Not available for these dates</span> : free <= 2 ? <span className="text-chili font-semibold">Only {free} left</span> : <span className="text-mint font-semibold">{free} rooms available</span>}</div>
              </motion.button>); })}
        </div>

        {pick && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="feather p-6">
            <h2 className="text-2xl">Your details</h2>
            <div className="grid sm:grid-cols-2 gap-3 mt-4">
              <Field label="Full name"><input value={g.full_name} onChange={(e) => setG({ ...g, full_name: e.target.value })} required /></Field>
              <Field label="Phone"><PhoneInput value={g.phone} onValue={(v) => setG({ ...g, phone: v })} required /></Field>
              <Field label="Email"><input value={g.email} onChange={(e) => setG({ ...g, email: e.target.value })} /></Field>
              <Field label="Anything we should know"><input value={g.note} onChange={(e) => setG({ ...g, note: e.target.value })} placeholder="Late arrival, extra bed…" /></Field>
            </div>
            <div className="mt-4 flex items-baseline justify-between border-t border-dashed border-line pt-3">
              <span className="text-sm text-steel">{pick.name} · {nights} night{nights > 1 ? "s" : ""} × {formatINR(Number(avail[pick.id]?.rate ?? pick.base_rate))}</span>
              <span className="num text-3xl font-semibold">{formatINR(nights * Number(avail[pick.id]?.rate ?? pick.base_rate))}</span>
            </div>
            <p className="text-xs text-steel mt-1">Pay at the property. {roomGstFor(Number(avail[pick.id]?.rate ?? pick.base_rate), property.room_gst_rate, property.room_gst_rate_high, property.room_gst_threshold)}% GST is added on the final invoice.</p>
            {property.policies && <p className="text-xs text-steel mt-2">{property.policies}</p>}
            {err && <p className="text-sm text-chili mt-2">{err}</p>}
            <Button size="lg" className="w-full mt-4" disabled={busy || !g.full_name || !isMobile(g.phone)} onClick={book}>{busy ? "Confirming…" : "Confirm booking"}</Button>
            <GuestNotice property={property.name} use="for this booking" className="mt-2" />
          </motion.div>
        )}
      </main>
      <footer className="text-center text-xs text-steel py-8">Powered by DineFlow</footer>
    </div>
  );
}
