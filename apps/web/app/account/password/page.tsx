import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { staffContacts } from "@/lib/staffContacts";
import { PasswordClient } from "./PasswordClient";

export const metadata = { title: "Your password" };
export const dynamic = "force-dynamic";

/**
 * Deliberately outside the (app) group. The app layout is what sends someone here when their
 * password still has to be changed, so this screen must not sit under that layout or the redirect
 * would chase its own tail.
 */
export default async function PasswordPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, known] = await Promise.all([
    supabase.from("profiles").select("must_change_password").eq("id", user.id).maybeSingle(), staffContacts(supabase)]);
  return <PasswordClient email={user.email ?? ""} contactEmail={known.get(user.id)?.contact_email ?? null}
    forced={!!profile?.must_change_password} />;
}
