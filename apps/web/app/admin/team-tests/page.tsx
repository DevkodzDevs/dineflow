import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import type { Result, Round, Tester } from "@/lib/qa/score";
import { TeamTests } from "./TeamTests";

export const metadata = { title: "Team tests · Master control" };
export const dynamic = "force-dynamic";

/** Master control → Team tests (0267): one round at a time — ?round=, else the newest. Screenshots by a signed address (a day). */
export default async function TeamTestsPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  await requireAdmin();
  const { round: want } = await searchParams; const s = await createClient();
  const { data, error } = await s.from("qa_rounds").select("id, name, place, is_open, created_at").order("created_at", { ascending: false }).limit(50);
  const rounds = (data ?? []) as Round[], round = rounds.find((r) => r.id === want) ?? rounds[0] ?? null;
  let testers: Tester[] = [], results: Result[] = []; const urls: Record<string, string> = {};
  if (round) {
    testers = ((await s.from("qa_testers").select("id, name, part, token, is_active, last_seen_at").eq("round_id", round.id).order("created_at")).data ?? []) as Tester[];
    // 50 people × 4 parts of ~30 steps is more than the API's 1,000 rows
    for (let i = 0; testers.length; i += 1000) {
      const got = (await s.from("qa_results").select("tester_id, step, status, severity, note, shots, was_problem, device, updated_at").in("tester_id", testers.map((t) => t.id)).order("tester_id").order("step").range(i, i + 999)).data ?? [];
      results = [...results, ...(got as Result[])]; if (got.length < 1000) break;
    }
    const paths = results.flatMap((r) => r.shots);
    if (paths.length) for (const x of (await s.storage.from("qa-shots").createSignedUrls(paths, 86400)).data ?? []) if (x.path && x.signedUrl) urls[x.path] = x.signedUrl;
  }
  return <TeamTests rounds={rounds} round={round} testers={testers} results={results} urls={urls} base={(process.env.NEXT_PUBLIC_CLOUD_URL ?? "").replace(/\/$/, "")}
    error={error ? (/schema cache|does not exist/i.test(error.message) ? "Team tests is not on this database yet. Apply 0267." : error.message) : null} />;
}
