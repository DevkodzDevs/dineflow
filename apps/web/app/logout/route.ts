import { NextResponse } from "next/server";
import { crossSite } from "@/lib/sameOrigin";
import { createClient } from "@/lib/supabase/server";
export async function POST(req: Request) {
  if (crossSite(req)) return new NextResponse("Forbidden", { status: 403 }); // only this app's own pages (2026-10-25 audit)
  const supabase = await createClient();
  await supabase.auth.signOut();
  const res = NextResponse.redirect(new URL("/login", req.url), { status: 303 });
  // what this device last saved belongs to the person leaving; the device keeps its look (df-theme), and the next person's
  // saved theme is taken when they sign in (settleTheme, lib/themeLook.ts)
  res.cookies.delete("df-theme-saved");
  return res;
}
