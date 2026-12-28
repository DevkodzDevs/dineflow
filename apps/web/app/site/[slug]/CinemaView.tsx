import { ldJson } from "@/lib/schemaorg";
import { type SiteData, type siteCinema, siteGraph } from "@/lib/website";
import { CINEMA_MARKUP } from "./cinemaMarkup";
import { CinemaBoot, type CinemaLive } from "./CinemaBoot";

/**
 * The cinematic look (2026-12-28): Settings → Website → Look → Cinematic. One of seven scroll films (Agni, Rosso, Current,
 * Ember, Char, Berry, Melt), picked from the property's cuisine and dishes or named by the owner, drawn from the same
 * `website_public` answer as the usual page — the property's own dishes, rooms, hours and address, nothing typed twice.
 *
 * Its files are static (public/site7: the styles, the seven designs, GSAP + ScrollTrigger + Lenis) and are fetched on this
 * page alone, after it has painted — nothing reaches the app's own screens. Ordering and booking are not rebuilt: the
 * buttons open /dine and /book, as on the usual page. Languages, offers, the film and the 3-D dish stay on the usual page.
 */
export function CinemaView({ d, url, design }: { d: SiteData; url: string; design: NonNullable<ReturnType<typeof siteCinema>> }) {
  const live: CinemaLive = {
    design,
    order: d.can.order ? `/dine/${d.slug}?tab=order` : null,
    reserve: d.can.reserve ? `/dine/${d.slug}?tab=book` : null,
    book: d.can.book ? `/book/${d.slug}` : null,
  };
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-css-tags -- a static file for this one page, kept out of the app's own CSS */}
      <link rel="stylesheet" href="/site7/site7.css" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(siteGraph(d, url)) }} />
      <div className="c7" dangerouslySetInnerHTML={{ __html: CINEMA_MARKUP }} />
      <CinemaBoot data={d} live={live} />
    </>
  );
}
