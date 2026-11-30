import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { releaseStatus } from "@/lib/release/status";
import { UpdatesClient } from "./UpdatesClient";
export const metadata = { title: "Updates · Master control" };
export const dynamic = "force-dynamic";

/**
 * Master control → Updates (2026-11-30, the owner: "an Update option by version; before it updates, the current version is
 * backed up; a second option, Revert; backups kept 7 days, then erased by themselves"). A new version arrives *staged*
 * (scripts/release.mjs), waits here, and goes live for every device only from Update now — after a data backup that was
 * checked. Revert puts the previous version back live. lib/release/* is the logic; api/admin/updates the actions.
 */
export default async function UpdatesPage() {
  await requireAdmin();
  const status = await releaseStatus(await createClient());
  return (
    <div>
      <div className="eyebrow">Platform</div>
      <h1 className="text-[34px] md:text-[48px] mt-1">Up<em>dates</em></h1>
      <p className="text-sm text-[var(--color-label-2)] mt-2 max-w-2xl">Back up, update, or go back — for every device at once</p>
      <UpdatesClient initial={status} />
    </div>
  );
}
