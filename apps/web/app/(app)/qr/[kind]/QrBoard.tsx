"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Printer, Search, Share2 } from "lucide-react";
import { Button, Empty, Segmented, Sheet } from "@/components/ui";
import { QR } from "@/components/QR";
import { qrPicture } from "./picture";

export type Kind = "tables" | "rooms";
export type Spot = { id: string; name: string; sub: string; token: string | null };
const WORD = { tables: { one: "Table", say: "Scan to see the menu & order", foot: "", param: "t" }, rooms: { one: "Room", say: "Scan to order food to your room", foot: "Added to your room bill · pay at check-out", param: "r" } } as const;

/**
 * Every code, ready (2026-12-27, the owner: "one click on Table QR and it is ready"). A tap on a card shows that code big
 * enough to scan off the screen, with Share, Save and Print for that one; Print all lays out one card each, six to an A4
 * page. The paper is its own [data-print-root], so nothing of the app prints with it.
 */
export function QrBoard({ start, can, tables, rooms, slug, name, owner }: { start: Kind; can: Record<Kind, boolean>; tables: Spot[]; rooms: Spot[]; slug: string | null; name: string; owner: boolean }) {
  const [kind, setKind] = useState<Kind>(start);
  const [origin, setOrigin] = useState(""); useEffect(() => setOrigin(window.location.origin), []);
  const [q, setQ] = useState(""); const [pick, setPick] = useState<Spot | null>(null); const [only, setOnly] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const all = kind === "tables" ? tables : rooms; const w = WORD[kind];
  const find = q.trim().toLowerCase(); const shown = find ? all.filter((x) => `${x.name} ${x.sub}`.toLowerCase().includes(find)) : all;
  const url = (x: Spot) => `${origin}/dine/${slug}?${w.param}=${x.token ?? ""}`;
  // the address follows the switch without a second read: both lists are here already
  const turn = (k: Kind) => { setKind(k); setQ(""); window.history.replaceState(null, "", `/qr/${k}`); };
  const print = (id: string | null) => { setOnly(id); setTimeout(() => window.print(), 120); };
  useEffect(() => { const done = () => setOnly(null); window.addEventListener("afterprint", done); return () => window.removeEventListener("afterprint", done); }, []);
  const file = async (x: Spot) => new File([await qrPicture({ url: url(x), title: `${w.one} ${x.name}`, property: name, say: w.say })], `${w.one}-${x.name}-QR.png`.replace(/[^\w.-]+/g, "-"), { type: "image/png" });
  const save = async (x: Spot, share: boolean) => {
    setMsg(null);
    try {
      const f = await file(x);
      if (share && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if ((e as Error)?.name === "AbortError") return; } }
      const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); setMsg("Picture saved");
    } catch { setMsg("Could not make the picture"); }
  };

  return (
    <div data-qr-board={kind}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-5">
        <h1 className="text-[32px] md:text-[40px] flex-1 min-w-[9rem]">{w.one} QR</h1>
        {slug && all.length > 0 && <Button onClick={() => print(null)} data-qr-print-all><Printer size={16} /> Print all</Button>}
      </div>
      {can.tables && can.rooms && <Segmented value={kind} onChange={turn} className="mb-4" options={[{ value: "tables", label: "Tables" }, { value: "rooms", label: "Rooms" }]} />}
      {!slug ? <Empty title="No web address yet" hint={owner ? "Settings → Storefront" : "Ask the owner to add it"} action={owner ? <Link href="/settings/storefront"><Button>Storefront settings</Button></Link> : undefined} />
        : !all.length ? <Empty title={kind === "tables" ? "No tables yet" : "No rooms yet"} hint="Add them first" action={kind === "rooms" ? <Link href="/rooms"><Button>Rooms</Button></Link> : owner ? <Link href="/settings#tables"><Button>Settings</Button></Link> : undefined} />
        : <>
          {all.length > 9 && <div className="relative mb-4 max-w-sm"><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-label-3)] pointer-events-none" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === "tables" ? "Find a table" : "Find a room"} aria-label={kind === "tables" ? "Find a table" : "Find a room"} className="!pl-11 !h-12" /></div>}
          {!shown.length && <p className="py-8 text-center text-[14px] text-[var(--color-label-2)]">Nothing found</p>}
          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,148px),1fr))]" data-qr-grid>
            {shown.map((x) => (
              <button key={x.id} type="button" onClick={() => { setMsg(null); setPick(x); }} aria-label={`${w.one} ${x.name} — show the code`} data-qr-card
                className="min-w-0 rounded-[22px] p-3 text-center bg-[var(--color-bg-2)] border border-[var(--color-separator)] shadow-[var(--shadow-card)] active:scale-[.97] hover:border-[var(--color-tint)] transition">
                <span className="block rounded-[14px] bg-white p-2 [&_img]:w-full [&_img]:h-auto [&>div]:w-full">{origin && x.token ? <QR value={url(x)} size={150} sharp={2} /> : <span className="block aspect-square shimmer rounded-lg" />}</span>
                <span className="block mt-2.5 font-display text-[22px] leading-tight truncate">{x.name}</span>
                <span className="block text-[12px] text-[var(--color-label-2)] truncate min-h-[18px]">{x.sub}</span>
              </button>))}
          </div>
        </>}

      <Sheet open={!!pick} onClose={() => setPick(null)} title={pick ? `${w.one} ${pick.name}` : ""}>
        {pick && <div className="space-y-4" data-qr-one>
          <div className="mx-auto w-full max-w-[290px] rounded-[24px] bg-white p-4 [&_img]:w-full [&_img]:h-auto [&>div]:w-full"><QR value={url(pick)} size={260} sharp={3} /></div>
          <p className="text-center text-[14px] font-semibold">{w.say}</p>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Button size="lg" onClick={() => void save(pick, true)} data-qr-share><Share2 size={17} /> Share</Button>
            <Button size="lg" variant="gray" onClick={() => void save(pick, false)} data-qr-save><Download size={17} /> Save</Button>
            <Button size="lg" variant="gray" onClick={() => print(pick.id)} data-qr-print><Printer size={17} /> Print</Button>
            <a href={url(pick)} target="_blank" rel="noreferrer" className="btn btn-gray !h-[50px] min-w-0 !px-2 !whitespace-normal text-center leading-tight" data-qr-open><ExternalLink size={17} /> Open menu</a>
          </div>
          {msg && <p role="status" className="text-center text-[13px] font-semibold text-[var(--color-label-2)]">{msg}</p>}
        </div>}
      </Sheet>

      {/* the paper */}
      {slug && origin && <div className="hidden print:grid grid-cols-2 gap-[6mm]" data-print-root>
        {all.filter((x) => x.token && (!only || x.id === only)).map((x) => (
          <div key={x.id} className="break-inside-avoid text-center rounded-[5mm] border-[.4mm] border-black/70 px-[5mm] py-[5mm] text-black">
            <div className="text-[9pt] uppercase tracking-[.16em] truncate">{name}</div>
            <div className="font-display text-[24pt] leading-tight mt-[1mm] truncate">{w.one} {x.name}</div>
            <div className="flex justify-center my-[2mm] [&_img]:!w-[44mm] [&_img]:!h-[44mm]"><QR value={url(x)} size={166} sharp={3} /></div>
            <div className="text-[11pt] font-bold">{w.say}</div>
            {w.foot && <div className="text-[8.5pt] mt-[.5mm]">{w.foot}</div>}
          </div>))}
      </div>}
    </div>
  );
}
