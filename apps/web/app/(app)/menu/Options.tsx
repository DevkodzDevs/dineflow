"use client";
import { useState, useTransition } from "react";
import { Plus, Trash2, Check } from "lucide-react";
import { Button, Field, cn, useToast, ask } from "@/components/ui";
import { formatINR } from "@/lib/format";
import { parseRecipeMult } from "@dineflow/shared";
import type { VariantRow, GroupRow } from "@/lib/menuOptions";
import { saveVariants, setItemGroups, saveAddonGroup, deleteAddonGroup, saveAddon, deleteAddon, toggleAddon, addGroupToCategory } from "./actions";

type Ing = { id: string; name: string; unit: string };
const rule = (g: GroupRow) => (g.min_select > 0 ? (g.max_select === 1 ? "pick one" : `pick ${g.min_select}${g.max_select > g.min_select ? `–${g.max_select}` : "+"}`) : g.max_select > 0 ? `up to ${g.max_select}` : "optional");

/** The sizes one dish is sold in, and which add-on groups it offers. */
export function OptionsEditor({ itemId, itemName, variants, groups, linked, onDone, onManageGroups }:
  { itemId: string; itemName: string; variants: VariantRow[]; groups: GroupRow[]; linked: string[]; onDone: () => void; onManageGroups: () => void }) {
  // recipe_mult (0220) is kept as typed — "" is 1, "12.5" stays a string until Save — so a half-typed number is not reset;
  // `was` is what a saved size had, so Save sends Uses × only when it changed
  const [rows, setRows] = useState<{ id?: string; name: string; price: number; is_default: boolean; recipe_mult: string; was?: number }[]>(variants.map((v) => ({ id: v.id, name: v.name, price: Number(v.price), is_default: v.is_default, recipe_mult: String(Number(v.recipe_mult ?? 1)), was: Number(v.recipe_mult ?? 1) })));
  const [picked, setPicked] = useState<string[]>(linked);
  const [pending, start] = useTransition(); const toast = useToast();
  const set = (i: number, patch: Partial<{ name: string; price: number; recipe_mult: string }>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-baseline justify-between gap-3 mb-2"><div className="text-xs font-semibold uppercase tracking-wide text-steel">Sizes</div><span className="text-[11px] text-steel">Price · Uses ×</span></div>
        {rows.length === 0 && <p className="text-sm text-steel mb-2">One size only</p>}
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              {/* on a phone the name has the first line and the numbers the second (four boxes do not fit 412 px) */}
              <input className="flex-1 min-w-[8.5rem] max-sm:basis-full" value={r.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Half" />
              <input type="number" min={0} step="0.01" className="num !w-[6.5rem]" value={r.price || ""} onChange={(e) => set(i, { price: Number(e.target.value) })} placeholder="₹" />
              {/* 0220: how many times one of this size draws the dish's recipe from the pantry — a 60 ml peg of a 30 ml recipe is 2 */}
              <div className="relative shrink-0 w-[6rem]" title="How many times one of this size uses the dish's recipe">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-label-3)]" aria-hidden>×</span>
                <input type="number" inputMode="decimal" min={0.25} step={0.25} className="num text-right !pl-7 !pr-2.5 w-full min-w-0" value={r.recipe_mult} placeholder="1"
                  onChange={(e) => set(i, { recipe_mult: e.target.value })} aria-label={`Uses × — ${r.name || "this size"}`} aria-invalid={parseRecipeMult(r.recipe_mult) === null || undefined} />
              </div>
              <button type="button" title="The size taken when nobody chooses" aria-pressed={r.is_default} onClick={() => setRows(rows.map((x, j) => ({ ...x, is_default: j === i })))}
                className={cn("icon-btn border", r.is_default ? "bg-ink text-on-label border-ink" : "border-line")}><Check size={14} /></button>
              <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="icon-btn icon-btn-danger" aria-label="Remove"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-2">
          <Button variant="outline" size="sm" onClick={() => setRows([...rows, { name: "", price: 0, is_default: rows.length === 0, recipe_mult: "1" }])}><Plus size={14} /> Size</Button>
          {rows.length === 0 && <Button variant="outline" size="sm" onClick={() => setRows([{ name: "Half", price: 0, is_default: false, recipe_mult: "1" }, { name: "Full", price: 0, is_default: true, recipe_mult: "1" }])}>Half / Full</Button>}
        </div>
        {rows.length > 0 && <p className="text-[11px] text-steel mt-2">Tick = default · Uses ×: a 60 ml peg uses 2× the 30 ml recipe</p>}
      </section>
      <section>
        <div className="flex items-baseline justify-between mb-2"><div className="text-xs font-semibold uppercase tracking-wide text-steel">Add-on groups</div><button type="button" onClick={onManageGroups} className="text-[11px] font-semibold underline text-steel">Manage groups</button></div>
        {groups.length === 0 ? <p className="text-sm text-steel">No add-on groups yet.</p> : (
          <div className="space-y-1.5">{groups.map((g) => { const on = picked.includes(g.id); return (
            <button key={g.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== g.id) : [...picked, g.id])}
              className={cn("w-full rounded-xl border px-3 py-2 flex items-center gap-2.5 text-left text-sm", on ? "border-saffron bg-saffron/10" : "border-line")}>
              <span className={cn("h-5 w-5 rounded-md border grid place-items-center shrink-0", on ? "bg-saffron border-saffron text-on-tint" : "border-line")}>{on && <Check size={13} />}</span>
              <span className="flex-1 min-w-0"><span className="font-medium">{g.name}</span><span className="block text-[11px] text-steel truncate">{g.addons.map((a) => a.name).join(", ") || "no add-ons yet"} · {rule(g)}</span></span>
            </button>); })}</div>
        )}
      </section>
      <Button className="w-full" disabled={pending} onClick={() => start(async () => {
        const bad = rows.find((r) => r.name.trim() && parseRecipeMult(r.recipe_mult) === null);
        if (bad) { toast(`${bad.name.trim()}: Uses × is 0.25 to 10,000`, "err"); return; }
        // a saved size sends its multiple only when it changed; a new one only when it is not ×1 (null = the column's 1)
        const r1 = await saveVariants(itemId, rows.map(({ was, ...r }) => { const m = parseRecipeMult(r.recipe_mult) ?? 1; return { ...r, recipe_mult: r.id ? (m === was ? undefined : m) : (m === 1 ? null : m) }; })); if ("error" in r1) { toast(r1.error!, "err"); return; }
        const r2 = await setItemGroups(itemId, picked); if ("error" in r2) { toast(r2.error!, "err"); return; }
        toast(`${itemName} saved`); onDone();
      })}>Save options</Button>
    </div>
  );
}

/** Every add-on group of the property, with its add-ons, and the form for a new one. */
export function GroupsManager({ groups, ingredients, categories }: { groups: GroupRow[]; ingredients: Ing[]; categories: { id: string; name: string }[] }) {
  const [pending, start] = useTransition(); const toast = useToast();
  const [open, setOpen] = useState<string | null>(groups[0]?.id ?? null);
  const ingOf = (id: string | null | undefined) => ingredients.find((i) => i.id === id);
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.id} className="rounded-2xl border border-line">
          <button type="button" className="w-full flex items-center gap-2 px-4 py-3 text-left" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id}>
            <span className="font-semibold flex-1 min-w-0 truncate">{g.name}</span>
            <span className="text-[11px] text-steel shrink-0">{g.addons.length} add-on{g.addons.length === 1 ? "" : "s"} · {rule(g)}</span>
          </button>
          {open === g.id && (
            <div className="px-4 pb-4 space-y-3">
              {/* Wrapping flex, not fixed pixel columns: on a tablet the 72px boxes stayed 72px and
                  squeezed the name instead. The "0 = any" note moved to its own line below — as the
                  only field with a hint it was taller than its neighbours, and `items-end` aligned
                  the bottoms, which lifted the Max label clear of the Min label beside it. */}
              <form className="flex flex-wrap items-end gap-2" action={(fd) => start(async () => { const r = await saveAddonGroup(fd); if (r && "error" in r) toast(r.error!, "err"); })}>
                <input type="hidden" name="id" value={g.id} />
                <div className="flex-1 min-w-[10rem]"><Field label="Name"><input name="name" defaultValue={g.name} /></Field></div>
                <div className="w-[5.5rem]"><Field label="Min"><input name="min_select" type="number" min={0} className="num" defaultValue={g.min_select} /></Field></div>
                <div className="w-[5.5rem]"><Field label="Max"><input name="max_select" type="number" min={0} className="num" defaultValue={g.max_select} /></Field></div>
                <Button size="sm" disabled={pending}>Save</Button>
                <Button type="button" size="sm" variant="danger" disabled={pending} aria-label="Delete group" onClick={async () => { if (await ask({ title: "Delete this group?", body: `"${g.name}" and its add-ons go.`, ok: "Delete", tone: "danger", icon: "trash" })) start(async () => { const r = await deleteAddonGroup(g.id); if ("error" in r) toast(r.error!, "err"); }); }}><Trash2 size={14} /></Button>
                <p className="w-full text-[11px] text-steel">Max 0 means any number.</p>
              </form>
              <div className="divide-y divide-line rounded-xl border border-line">
                {g.addons.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className={cn("flex-1 min-w-0 truncate", !a.is_available && "line-through text-steel")}>{a.name}{a.ingredient_id && ingOf(a.ingredient_id) && <span className="text-[11px] text-steel"> · draws {a.ingredient_qty} {ingOf(a.ingredient_id)!.unit} {ingOf(a.ingredient_id)!.name}</span>}</span>
                    <span className="num text-steel shrink-0">{Number(a.price) > 0 ? `+${formatINR(Number(a.price))}` : "free"}</span>
                    <label className="flex items-center gap-1 text-[11px] text-steel shrink-0" title="Untick when out for the day"><input type="checkbox" checked={a.is_available} onChange={(e) => start(async () => { const r = await toggleAddon(a.id, e.target.checked); if ("error" in r) toast(r.error!, "err"); })} /> today</label>
                    <button type="button" className="icon-btn icon-btn-danger" onClick={() => start(async () => { const r = await deleteAddon(a.id); if ("error" in r) toast(r.error!, "err"); })} aria-label="Remove"><Trash2 size={14} /></button>
                  </div>
                ))}
                {g.addons.length === 0 && <p className="px-3 py-2 text-xs text-steel">No add-ons yet</p>}
              </div>
              <form className="rounded-xl bg-[var(--color-fill)] p-3 space-y-2" action={(fd) => start(async () => { const r = await saveAddon(fd); if (r && "error" in r) toast(r.error!, "err"); })}>
                <input type="hidden" name="group_id" value={g.id} />
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[11rem]"><Field label="New add-on"><input name="name" placeholder="Extra cheese" required /></Field></div>
                  <div className="w-[6.5rem]"><Field label="Price"><input name="price" type="number" min={0} step="0.01" className="num" placeholder="0" /></Field></div>
                  <label className="flex items-center gap-1.5 h-10 px-1 text-xs normal-case tracking-normal shrink-0"><input type="checkbox" name="is_veg" defaultChecked /> veg</label>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[12rem]"><Field label="Draws from the pantry"><select name="ingredient_id" defaultValue=""><option value="">— nothing —</option>{ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select></Field></div>
                  <div className="w-[6.5rem]"><Field label="Qty"><input name="ingredient_qty" type="number" min={0} step="0.001" className="num" placeholder="0.03" /></Field></div>
                  <Button size="sm" disabled={pending}><Plus size={14} /> Add</Button>
                </div>
              </form>
              {categories.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-steel">
                  <span>Add to category</span>
                  <select className="!h-9 !py-0 min-w-[12rem] text-xs" defaultValue="" onChange={(e) => { const cid = e.target.value; if (!cid) return; e.target.value = ""; start(async () => { const r = await addGroupToCategory(cid, g.id); if ("error" in r) toast(r.error!, "err"); else toast(`Added to ${r.dishes} dish${r.dishes === 1 ? "" : "es"}`); }); }}>
                    <option value="">choose a category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      <form className="rounded-xl bg-[var(--color-fill)] p-4" action={(fd) => start(async () => { const r = await saveAddonGroup(fd); if (r && "error" in r) toast(r.error!, "err"); })}>
        <div className="text-xs font-semibold uppercase tracking-wide text-steel mb-2">New group</div>
        <input type="hidden" name="sort_order" value={groups.length + 1} />
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[11rem]"><Field label="Name"><input name="name" placeholder="Choose your bread" required /></Field></div>
          <div className="w-[5.5rem]"><Field label="Min"><input name="min_select" type="number" min={0} className="num" defaultValue={0} /></Field></div>
          <div className="w-[5.5rem]"><Field label="Max"><input name="max_select" type="number" min={0} className="num" defaultValue={0} /></Field></div>
          <Button disabled={pending} aria-label="Add group"><Plus size={16} /></Button>
        </div>
        <p className="text-[11px] text-steel mt-2">1/1 = required · 0/0 = any</p>
      </form>
    </div>
  );
}

/** What a combo is made of: other dishes, each with a quantity. Lives inside the dish form. */
export function ComboParts({ items, rows, onChange }: { items: { id: string; name: string }[]; rows: { menu_item_id: string; qty: number }[]; onChange: (rows: { menu_item_id: string; qty: number }[]) => void }) {
  return (
    <div className="rounded-xl bg-[var(--color-fill)] p-3 space-y-2">
      <div className="text-[11px] text-steel">Parts go to kitchen</div>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <select value={r.menu_item_id} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, menu_item_id: e.target.value } : x)))}><option value="">Choose a dish</option>{items.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          <input type="number" min={1} className="num" value={r.qty || ""} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} />
          <button type="button" className="icon-btn icon-btn-danger" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 size={14} /></button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, { menu_item_id: "", qty: 1 }])}><Plus size={14} /> Part</Button>
    </div>
  );
}
