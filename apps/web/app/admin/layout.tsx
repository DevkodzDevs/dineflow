import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AdminNav } from "./AdminNav";
import { DeckScroll } from "@/components/shell/DeckScroll";
import { KeyboardFit } from "@/components/shell/KeyboardFit";
import { TouchSelect } from "@/components/ui/TouchSelect";
import { BackButton } from "@/components/shell/BackButton";
import { UpdateNotice } from "@/components/shell/UpdateNotice";
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const a = await requireAdmin();
  // the Support item's badge: requests whose latest word is the property's and is unread (0096)
  const { data: support } = await (await createClient()).rpc("admin_support_badge");
  // the left menu folded (1) or open (0) by the master's own choice; none → by the width (AdminNav.module.css)
  const rail = (await cookies()).get("df-admin-rail")?.value;
  const folded = rail === "1" || rail === "0" ? rail : null;
  return (
    /* admin-frame: on an iPad-size touch screen this box scrolls, not the page (globals.css). From 768px a row — the menu at
       the left (sticky), the page beside it; on a phone the menu's bar on top and the page under it (2026-11-29). */
    <div className="min-h-dvh admin-frame md:flex md:items-start">
      <Suspense fallback={null}><AdminNav support={typeof support === "number" ? support : 0} email={a.email ?? ""} folded={folded} /></Suspense>
      <main className="flex-1 min-w-0">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-6">
          {/* Back on every Master control page but the list itself (2026-10-22); one Back only — it keeps the tab's trail */}
          <div className="mb-4 empty:hidden"><Suspense fallback={null}><BackButton home="/admin" /></Suspense></div>
          <UpdateNotice />{children}
        </div>
      </main>
      <DeckScroll />
      <KeyboardFit />
      <TouchSelect />
    </div>
  );
}
