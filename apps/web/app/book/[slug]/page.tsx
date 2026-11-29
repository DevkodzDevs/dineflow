import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { BookClient } from "./BookClient";
// drawn per request (2026-11-29): the page carries the request's script nonce (middleware.ts) — a copy built ahead could not
export const dynamic = "force-dynamic";
/* (Until 2026-11-29 an empty generateStaticParams + revalidate 60 kept one copy a minute per property; a kept copy would carry
   an old nonce, so the page is drawn per visit now. The property's data is still read once per request — `cache` below.) */
const anon = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });

/**
 * Next renders the metadata and the page in the same pass, and both want the same property. Without
 * this the guest's single visit cost two identical round trips to the database. cache() holds the
 * answer for the length of one request; nothing crosses between visitors.
 */
const property = cache(async (slug: string) => (await anon().rpc("public_property", { p_slug: slug })).data);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const data = await property(slug);
  return { title: data ? `Book · ${(data as { name: string }).name}` : "Book" };
}
export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await property(slug);
  if (!data) notFound();
  return <BookClient slug={slug} property={data as never} />;
}
