import { adminClient, serviceRoleConfigured } from "@/lib/supabase/admin";
import { TesterClient, type Opened } from "./TesterClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "DineFlow testing", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A team member's own test page (0267): no sign-in, the link is the key. A closed or wrong link says so and shows nothing. */
export default async function TestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let open: Opened | null = null, down = !serviceRoleConfigured();
  const shots: Record<string, string> = {};
  if (!down) {
    const db = adminClient();
    const { data, error } = await db.rpc("qa_open", { p_token: token });
    if (error) { console.error("[qa_open]", error.code, error.message); down = true; }
    open = (data as Opened | null) ?? null;
    const paths = open?.results.flatMap((r) => r.shots) ?? [];
    if (paths.length) for (const s of (await db.storage.from("qa-shots").createSignedUrls(paths, 86400)).data ?? []) if (s.path && s.signedUrl) shots[s.path] = s.signedUrl;
  }
  if (!open) return (
    <main className="mx-auto max-w-md px-5 py-20 text-center" data-test-closed>
      <h1 className="text-3xl">{down ? "Konjam nerathula try pannunga" : "Indha link close aachu"}</h1>
      <p className="mt-3 text-[16px] text-[var(--color-label-2)]">{down ? "Testing is not answering just now. Please try again in a few minutes." : "Link anuppinavarta pudhu link kelunga. This link is closed: ask the person who sent it."}</p>
    </main>
  );
  return <TesterClient token={token} open={open} shotUrls={shots} />;
}
