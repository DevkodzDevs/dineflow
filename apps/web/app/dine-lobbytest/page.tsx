// TEMPORARY harness for the T4 lobby — never committed. Renders CornerGames with hand-made props.
import { Harness } from "./Harness";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <Harness q={q} nowIso={new Date().toISOString()} />;
}
