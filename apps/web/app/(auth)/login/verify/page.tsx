import { VerifyClient } from "./VerifyClient";
export const metadata = { title: "Enter your code" };
export const dynamic = "force-dynamic";

/** The second step of signing in (0204): the 6-digit code from the person's authenticator app. The middleware sends a session
 *  that has two-step on and has not passed the code here; the database refuses it everything else meanwhile. */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // only a path on this site — never somewhere else a link might name
  const to = typeof next === "string" && /^\/(?!\/)[\w\-/?=&%.]*$/.test(next) && !next.startsWith("/login") ? next : "/dashboard";
  return <VerifyClient next={to} />;
}
