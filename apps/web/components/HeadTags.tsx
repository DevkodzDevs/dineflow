"use client";
import { THEME_BOOT } from "@/components/ui/Theme";
import { LANG_BOOT } from "@/lib/i18n/scope";
import { SIDEBAR_BOOT } from "@/lib/sidebar";
import { SPLASH_BOOT, LAUNCH_IMAGES } from "@/lib/splash";
import { INSTALL_CAPTURE } from "@/lib/install";
import { STALE_BOOT } from "@/components/shell/staleBoot";

/**
 * Everything the root layout puts in <head>, drawn here — a client component — so the server sends only
 * `<HeadTags nonce=…/>` for it (2026-12-31, F5: the rare React #418 and whole-page redraw on a full load).
 *
 * Drawn by the layout itself, <head> was about 10 KB of the page's data: six inline scripts and seventeen splash
 * links. React's server writes at most 3,200 bytes of a row and sends every element after that as a separate,
 * deferred row ("$L1e" … "$L2c" — from the thirteenth splash link on). <head> is the one element React hydrates as a
 * "scope": entering it saves its place in <body>, leaving it restores that place. When one of those deferred children
 * was not ready as React read <head>'s children, React paused and ran <head> again — and the second entry saved a place
 * inside <head>. <body>'s first piece then met `<meta charset>` instead of `div.nav-progress`, React threw #418 and drew
 * the whole page again. Seen live on 3 of 20 sign-in loads (2026-12-25); locally on a 4×-slowed CPU with slow script
 * files, 11 of 85 before this and 0 after (docs/sections/shell-and-nav.md, 2026-12-31).
 *
 * Here the tags are the component's own output, so nothing inside <head> is deferred, and if this file's code is not
 * loaded yet React waits on this one child — it does not run <head> again. The HTML is the same as before, in the same
 * order. The scripts carry the request's nonce (middleware.ts); the browser hides it once the page has loaded, hence
 * suppressHydrationWarning on each (that element only, 2026-12-12).
 */
export function HeadTags({ nonce }: { nonce?: string }) {
  return (
    <>
      {/* first in <head>: a build file that is gone (a tab older than the last deploy) reloads the page once onto the new
          build, instead of Next's bare "Application error" — components/shell/staleBoot.ts */}
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: STALE_BOOT }} />
      {/* installing: Chrome/Edge (Android, Windows, Mac) read the manifest; Safari (iPhone, iPad) reads
          these apple-* tags. Both only from <head> — see the metadata note in app/layout.tsx. The original
          apple-mobile-web-app-capable spelling is kept for iPads older than iOS 16.4. */}
      <link rel="manifest" href="/manifest.json" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="DineFlow" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      {LAUNCH_IMAGES.map(([f, m]) => <link key={f} rel="apple-touch-startup-image" href={`/splash/${f}`} media={`screen and ${m}`} />)}
      {process.env.NEXT_PUBLIC_SUPABASE_URL && <><link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" /><link rel="dns-prefetch" href={process.env.NEXT_PUBLIC_SUPABASE_URL} /></>}
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: LANG_BOOT }} />
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOT }} />
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SPLASH_BOOT }} />
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE }} />
    </>
  );
}
