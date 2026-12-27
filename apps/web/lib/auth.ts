import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { featuresFor, hasFeature, type Role, type PropertyType, type Membership } from "@dineflow/shared";
import type { WorkLevel } from "./workLock";

export type Session = {
  userId: string;
  isAdmin: boolean;
  actingAs?: string | null;
  /** the add-ons on for this property (0175): its own list, else its plan's, else the defaults — see features.ts */
  features: string[];
  /** where this sign-in stands against the work area (0256): "all" for the owner, and wherever the lock is off */
  work: WorkLevel;
  /** tickets over 15 minutes old, for the bell badge — carried here so the shell needs no second query */
  lateKots: number;
  membership: Membership | "none";
  /** the person's saved light/dark choice (user_prefs, 0078), or null if they have not chosen */
  theme?: "dark" | "paper" | "royal" | "ember" | "system" | null;
  /** the outlets this person may stand in (0106) — empty unless they have more than their own */
  outlets: Outlet[];
  /** `restaurant_id` is the outlet this sign-in is working in; `home_restaurant_id` the person's own (0106) */
  profile: { id: string; full_name: string; role: Role; restaurant_id: string; home_restaurant_id?: string; allowed_modules?: string[] | null; must_change_password?: boolean; is_active?: boolean;
    department?: string | null; position?: string | null; assist_access?: boolean; grants?: string[] | null };   // 0115: the job alerts and the phone bar follow the department; 0138: Assist; 0140: grants
  restaurant: { id: string; name: string; slug: string; property_type: PropertyType; gst_rate: number; room_gst_rate: number; room_gst_rate_high?: number; room_gst_threshold?: number; facility_gst_rate?: number; service_charge_pct: number; gstin: string | null; address: string | null; phone: string | null; plan: string; trial_ends_at: string; membership: Membership; membership_plan: string | null; membership_ends_at: string | null; check_in_time: string; check_out_time: string; booking_slug?: string | null; tagline?: string | null; policies?: string | null; advance_pct?: number; booking_engine?: boolean; prep_buffer_pct?: number; brief_whatsapp?: string | null; district?: string | null; pincode?: string | null; network_alias?: string | null; runs_on_box?: boolean; box_last_seen?: string | null; enabled_modules?: string[] | null; legal_name?: string | null; pan?: string | null; gst_scheme?: string | null; gst_state_code?: string | null; gst_monthly?: boolean | null; fssai_no?: string | null; ca_name?: string | null; ca_firm?: string | null; ca_membership_no?: string | null; ca_email?: string | null; ca_phone?: string | null; [k: string]: unknown; logo_url?: string | null; brand_colour?: string | null; kds_stations?: string[] | null; kds_warn_minutes?: number; kds_target_minutes?: number; hk_inspect_required?: boolean; display_lock?: Record<string, "view" | "work"> };
};

export type Outlet = { id: string; name: string; type: PropertyType; home: boolean; current: boolean; membership: string; city: string | null };

/** Load the signed-in user + profile + restaurant, or bounce to the right page. */
/** Memoised per request: the layout and the page both call this, and it should hit Supabase once. */
type Bundle = {
  user_id: string | null; user_name: string | null; is_admin: boolean; acting_as: string | null;
  profile: Session["profile"] | null; restaurant: Session["restaurant"] | null;
  membership: Membership | "none"; late_kots: number; theme?: "dark" | "paper" | "royal" | "ember" | "system" | null; outlets?: Outlet[];
  work?: WorkLevel | null;           // 0256: asked only while the property's lock or its punch rule is on
  plan_features?: string[] | null;   // 0175: the plan's add-ons (null: the defaults)
};

/**
 * One database call answers the whole shell: who you are, which property you are standing in, whether
 * its membership is live, and how many tickets are running late for the bell badge. This used to be
 * four trips that each waited for the one before — auth, then profile + admin, then restaurant +
 * membership — with the layout making a fifth for the badge. On every navigation, and again on every
 * live refresh, that latency landed before any HTML could be written.
 *
 * There is no separate auth call: PostgREST verifies the token's signature before the function runs,
 * so a bundle that comes back carrying a user_id is proof of a valid session, and one that comes back
 * null means the same thing a null user meant before. The middleware still refreshes the token.
 */
/**
 * A rejected token and an unreachable database look identical from here — both come back with no
 * bundle — and they must not be treated the same. Sending an unreachable database to /login starts a
 * redirect loop that presents as a dead app: the middleware verifies the token's signature locally,
 * finds it perfectly valid, and sends the person straight back to the page that just bounced them.
 * The browser gives up after a few laps with ERR_TOO_MANY_REDIRECTS and the property is down, on an
 * outage that may have lasted seconds.
 *
 * So: only an answer that actually says "this token is no good" means sign in again. Anything else —
 * a dropped connection, a timeout, a 500 from PostgREST — is thrown, which lands on the error
 * boundary with a Try again button, and the next attempt succeeds the moment the database is back.
 */
const AUTH_CODES = new Set(["PGRST301", "PGRST302", "42501"]);   // JWT missing / expired / RLS refusal
const AUTH_WORDS = ["jwt", "token is expired", "not authenticated", "invalid claim", "invalid signature"];
const looksLikeSignedOut = (e: { code?: string; message?: string }) => {
  if (AUTH_CODES.has(e.code ?? "")) return true;
  const m = (e.message ?? "").toLowerCase();
  return AUTH_WORDS.some((w) => m.includes(w));
};

export const requireSession = cache(async function requireSession(opts: { allowLocked?: boolean } = {}): Promise<Session> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("session_bundle");
  if (error && !looksLikeSignedOut(error)) throw new Error(`The database did not answer: ${error.message}`);
  const b = data as Bundle | null;
  if (!b?.user_id) redirect("/login");
  let prof = b.profile;
  if (!prof && b.is_admin) {
    // Master login: no profile of its own; it acts as whichever property it opened from Master control.
    if (!b.acting_as) redirect("/admin");
    prof = { id: b.user_id, full_name: b.user_name ?? "Master", role: "owner", restaurant_id: b.acting_as, allowed_modules: null };
  }
  if (!prof || !b.restaurant) redirect("/join");
  // Joined with a DineFlow code and not approved yet, or switched off by the owner. No tenant row
  // resolves for them, so there is nothing to show — say why rather than bounce them to a form.
  if (prof.is_active === false) redirect("/join?pending=1");
  const membership = b.membership === "none" ? "expired" : b.membership;
  // the master is never locked out of a property it is inspecting
  if (!opts.allowLocked && !b.acting_as && (membership === "expired" || membership === "suspended")) redirect("/membership");
  // the add-ons (0175): the property's own list, else its plan's (both ride in the bundle), else the defaults
  const features = featuresFor(b.restaurant.property_type, (b.restaurant.enabled_features as string[] | null | undefined) ?? null, b.plan_features ?? null);
  return { userId: b.user_id, isAdmin: b.is_admin, membership, profile: prof, restaurant: b.restaurant, actingAs: b.acting_as, lateKots: b.late_kots ?? 0, theme: b.theme ?? null, outlets: b.outlets ?? [], features, work: b.work ?? "all" };
});

/** Is this add-on on for the property the session stands in? (0175 — Master control's switch, per plan and per property.) */
export const featureOn = (s: Pick<Session, "features">, key: string) => hasFeature(s.features, key);

export async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: admin } = await supabase.from("platform_admins").select("user_id, label").eq("user_id", user.id).maybeSingle();
  if (!admin) redirect("/dashboard");
  return { userId: user.id, label: admin.label as string | null, email: user.email ?? "" };
}

export { daysLeft } from "./format";

/** Assist (the AI) is for the top three ranks — owner, manager, supervisor — and anyone the owner or a manager switched on
 *  (0138, _assist_allowed in the database says the same). Master control acting as an owner is the owner. */
export const assistAllowed = (p: Pick<Session["profile"], "role" | "assist_access">) => p.role === "owner" || p.role === "manager" || p.role === "supervisor" || !!p.assist_access;

/** What the owner has given one person beyond their sections (0140 profiles.grants): 'connections' opens the Connections page,
 *  'reports' the Reports page. The owner always has both; _grant_allowed in the database says the same. */
export type Grant = "connections" | "reports";
export const hasGrant = (p: Pick<Session["profile"], "role" | "grants">, g: Grant) => p.role === "owner" || (p.grants ?? []).includes(g);
export const connectionsAllowed = (p: Pick<Session["profile"], "role" | "grants">) => hasGrant(p, "connections");
export const reportsAllowed = (p: Pick<Session["profile"], "role" | "grants">) => hasGrant(p, "reports");
