import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { BookClient } from "./BookClient";
import { sitePhotos } from "@/lib/website";
import { site as websiteOf } from "@/app/site/[slug]/data";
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

/* The property's website, if it has one live (0185) — the same kept read the website itself uses (app/site/[slug]/data.ts: one call per
   property per 30 s per server, a malformed slug never reaches the database, a failure is null). Back goes there, and the banner borrows
   its first photo when the property has no cover of its own. null = no website to go back to, never an error for the guest. */

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const data = await property(slug);
  return { title: data ? `Book · ${(data as { name: string }).name}` : "Book" };
}
export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [data, site] = await Promise.all([property(slug), websiteOf(slug)]);
  if (!data) notFound();
  const p = data as { cover_url?: string | null; property_type?: string | null };
  /* the banner's picture: the property's own cover, else the first photo of its website — https only (a typed address can be
     anything); with neither, the drawn scene for the kind of place, the same one the website and the storefront open with */
  const cover = sitePhotos(p.cover_url ? [p.cover_url] : [], 1)[0] ?? sitePhotos(site?.photos, 1)[0] ?? null;
  return <BookClient slug={slug} property={data as never} cover={cover} kind={p.property_type ?? site?.type ?? null} siteHref={site ? `/site/${slug}` : null} />;
}
