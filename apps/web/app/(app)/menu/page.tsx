import { aiEnabled } from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";
import { requireSession, featureOn } from "@/lib/auth";
import { optionReads, optionsFor } from "@/lib/scoped";
import { OPTION_SELECTS } from "@/lib/menuOptions";
import { findStandardRecipe, modulesFor, type StandardRecipe } from "@dineflow/shared";
import { MenuClient } from "./MenuClient";
import { canSetOnline } from "@/lib/online";

export const metadata = { title: "Menu" };

export default async function MenuPage() {
  const s = await createClient();
  // the session is fetched alongside the menu, not in front of it — one round trip, not two
  const [session, { data: categories }, { data: items }, { data: ingredients }, { data: recipes }, v0, g0, l0, c0] = await Promise.all([
    requireSession(),
    s.from("categories").select("*").order("sort_order"),
    s.from("menu_items").select("*").order("name"),
    s.from("ingredients").select("id, name, unit").eq("is_active", true).order("name"),
    s.from("recipe_items").select("menu_item_id, ingredient_id, qty"),
    // the options a dish offers: sizes (with how many times each draws the recipe, 0220), add-on groups, a combo's parts
    ...optionReads(s, undefined, OPTION_SELECTS.variantsWithMult),
  ]);
  // the master reads every property's options (lib/scoped.ts): only for it, ask again for this property
  const [{ data: variants }, { data: groups }, { data: links }, { data: combos }] = await optionsFor(s, session, [v0, g0, l0, c0] as const, OPTION_SELECTS.variantsWithMult);
  // before 0220 is applied the read with recipe_mult fails: read the sizes without it, so a dish in sizes is never shown —
  // and then saved — as one size (Uses × shows 1, and the editor writes it only when changed)
  const sizes = variants ?? (await optionReads(s, session.isAdmin ? session.restaurant.id : undefined)[0]).data;
  /* The library's plate for each of this property's dishes, found here and sent with the page. The library itself
     (packages/shared/src/recipes.ts, ~220 kB) stays on the server: imported by the screen it was most of the Menu's
     JavaScript, and the reason its first visit took ~0.9 s (measured 2026-10-18). */
  const std: Record<string, StandardRecipe> = {};
  for (const it of items ?? []) { const r = findStandardRecipe(it.name); if (r) std[it.id] = r; }
  return (
    <>
      <MenuClient canOnline={canSetOnline(session.profile.role, modulesFor(session.restaurant.property_type, session.profile.role, session.restaurant.enabled_modules ?? null, session.profile.allowed_modules ?? null))} categories={categories ?? []} items={items ?? []} ingredients={ingredients ?? []} recipes={recipes ?? []} std={std} ai={aiEnabled() && featureOn(session, "ai")} stations={session.restaurant.kds_stations ?? []} gstRate={Number(session.restaurant.gst_rate ?? 5)}
        /* 0221: the dish editor's Tax choice, once the bar's columns exist (session_bundle carries every restaurants column) */
        bar={"bar_vat_rate" in session.restaurant ? { vat: Number(session.restaurant.bar_vat_rate ?? 0), canTax: ["owner", "manager"].includes(session.profile.role) } : null}
        variants={(sizes ?? []) as never} groups={(groups ?? []) as never} links={links ?? []} combos={combos ?? []} />
    </>
  );
}
