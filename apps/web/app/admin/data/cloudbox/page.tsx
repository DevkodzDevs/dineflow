import { createClient } from "@/lib/supabase/server";
import { CloudBoxClient } from "./CloudBoxClient";
import type { DataServer, Settings } from "../types";
export const metadata = { title: "Cloud Box · Data · Master control" };
export const dynamic = "force-dynamic";

/** Data → Cloud Box (0230): an InstaBox cloud machine that keeps backups — the InstaBox key, one panel per box (state, Wake, Start,
 *  Back up now, nightly), the Add wizard and a plain guide. Master only (the Data layout's requireAdmin, and every function
 *  checks for itself). The page never calls InstaBox: it shows what the last read saved (box_report). */
export default async function CloudBoxPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const { add } = await searchParams;
  const s = await createClient();
  const [sv, st] = await Promise.all([s.rpc("data_servers_get"), s.rpc("data_settings_get")]);
  const settings = (st.data ?? null) as Settings | null;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  return <CloudBoxClient servers={(sv.data ?? []) as DataServer[]} at={new Date().toISOString()} adding={add === "1"}
    keySet={Boolean(settings?.instabox_api_key_set)} keyHint={settings?.instabox_api_key_hint ?? null}
    setup={{ url, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", base: process.env.NEXT_PUBLIC_CLOUD_URL || "" }}
    env={{ cron: Boolean(process.env.CRON_SECRET), serviceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) }} />;
}
