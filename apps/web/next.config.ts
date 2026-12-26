import type { NextConfig } from "next";

/**
 * Which build this is (2026-11-27 — "Update available", components/shell/UpdateNotice.tsx). Set once, here, before
 * anything compiles: Next inlines NEXT_PUBLIC_* into the browser's code, so a screen keeps the id of the build it came
 * from while /api/version answers with the id of the build now serving — two different ids mean a new version is
 * live. `||=` keeps one value for every compiler and worker of a build (they inherit process.env). On Vercel it is the
 * deployment's own id; elsewhere (the Box, Docker, `next start`) the time of the build.
 */
process.env.NEXT_PUBLIC_BUILD_ID ||= process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || `b${Date.now().toString(36)}`;
process.env.NEXT_PUBLIC_BUILT_AT ||= new Date().toISOString();

const config: NextConfig = {
  transpilePackages: ["@dineflow/shared"],
  /**
   * The live-reload server writes Turbopack output; `next build` writes webpack output. Sharing one
   * folder lets the second one run leave the first half-overwritten, and `next start` then dies on
   * every request with "Cannot find module '[turbopack]_runtime.js'" — a production build that looks
   * complete but cannot serve. The launcher points dev at .next-dev so the two never meet.
   */
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: process.env.DOCKER ? "standalone" : undefined,   // a self-contained server for Docker and the Box
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
    // tree-shake the big icon and animation libraries so each screen only ships what it uses
    optimizePackageImports: ["lucide-react", "framer-motion", "recharts", "@supabase/supabase-js"],
    /**
     * Keep a screen the browser has already rendered for 30 seconds, so going back to it is
     * instant instead of another round trip to the server. Every server action revalidates the
     * paths it changed, which drops those from this cache at once, and the live screens re-read
     * through useLive — so this saves the wait, not the freshness.
     *
     * `static` is 30 too, not Next's 300 or the 180 it was: it is also how long a *full* prefetch is
     * reused, and IntentPrefetch (components/shell) fetches the next screen in full the moment a finger
     * touches a link or a mouse rests on one. A screen fetched on a hover must not be shown three
     * minutes later as if it were current. The only static pages are sign-in and the legal pages.
     */
    // 2026-10-20: 120 s, with IntentPrefetch's warm-up and its "show, then freshen" re-read on arrival — a screen
    // from this cache is shown at once and re-read in the background 250 ms later, so it is never shown stale.
    staleTimes: { dynamic: 120, static: 120 },
    /**
     * 2026-12-05: the server bundle is not minified. The minifier's renaming broke Next's own page entry: in a build of
     * 0214's Orders page every page's `createServerSearchParamsForServerPage` export came out `undefined`, and every
     * page answered 500 "T is not a function" (3 of 3 clean builds). The same code built with `--no-mangling` worked,
     * and so did the code before that change; a small edit only moves modules between chunks. It is the same "P/T is not a
     * function" that broke builds at random on 2026-12-01 and 12-03 (shell-and-nav.md). The browser's code and
     * the middleware are still minified; only the Node server bundle is larger.
     */
    serverMinification: false,
  },
  /**
   * 2026-12-06: every browser gets the page's <title> and description in <head>. Next 15 streams them into <body> for
   * anything but a known bot, and Lighthouse (and any tool or reader that looks only in <head>) then reports "no meta
   * description" on sign-in. The metadata here is static, and the public pages that compute theirs (dine, book, site,
   * blog) read it through the same cache() the page itself waits for — nothing arrives later than before.
   */
  htmlLimitedBots: /.*/,
  /**
   * 2026-12-17: a production build compiles from scratch, never from webpack's cache in .next/cache. Vercel restores that
   * folder from the previous deployment; a build that compiled on top of it (turbo "cache miss", real 53 s compile) came
   * out with / and /login answering 500 "T is not a function" — dpl_3hZy (12-12) and dpl_8bQd (12-17). Every rebuild of
   * the same commit without the cache served 200. The dev server keeps its cache.
   */
  webpack(cfg, { dev }) {
    if (!dev) cfg.cache = false;
    return cfg;
  },
  // The name aliases (/signin → /login and friends) are handled in middleware.ts, not here. The auth
  // gate in that middleware answers first for a signed-out visitor, so a redirect declared at this
  // level never got the chance to run and every alias became /login regardless of what it meant.

  async headers() {
    return [
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      /* the pet robot's outfit files and dress pictures (2026-12-23): asked for with ?v=, which changes when a file does */
      { source: "/robot/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      /* the Staff corner games' pictures (2026-12-26): asked for with ?v= too (lib/corner/art/pictures.ts) */
      { source: "/corner/:file(.*\\.webp)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      /**
       * Applied to every response. X-Frame-Options and the frame-ancestors directive keep the app out
       * of someone else's iframe, which is what a clickjacked "settle bill" button needs to exist.
       * Permissions-Policy keeps the camera (the scanner) and the microphone (Assist's voice input)
       * for this origin, and the location for selfie attendance (Settings → Attendance sets where the
       * property is; a selfie punch is accepted only inside that radius). Everything else stays shut.
       * HSTS is set only in production: on localhost it would pin a certificate the dev server
       * has not got, and lock the machine out of http://localhost for six months.
       */
      { source: "/(.*)", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        // object-src/base-uri: no plugins, and no injected <base> re-pointing relative URLs. The script-src policy
        // (a nonce per request) is added to this header by middleware.ts on every page (2026-11-29).
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), interest-cohort=()" },
        // A page another site opens in a new tab gets no handle back to this one (window.opener), and this page keeps
        // its handle to the windows it opens itself — the print windows, the QR cards, a payment popup — "allow-popups".
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
      ] },
    ];
  },
};
export default config;
