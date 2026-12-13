/**
 * The look of the app's round back key (BackButton.tsx, 2026-10-23): a 36px round key with a fine ring and a top highlight, the
 * arrow leaning left on hover, the key pressing in; 44px to a finger by an invisible ring (::before). One place, so the pages
 * outside the shell that need a Back (/get, /book) wear the same key rather than a drawn copy that drifts.
 */
export const backKeyClass = (tone: "bar" | "dark" = "bar") =>
  "group/back relative h-9 w-9 !min-h-0 !min-w-0 shrink-0 rounded-full grid place-items-center transition-[background-color,transform,box-shadow] duration-150 active:scale-[.92] before:absolute before:-inset-1 pointer-coarse:before:-inset-1 before:content-[''] before:rounded-full " +
  (tone === "dark"
    ? "bg-white/[.06] text-white/80 hover:text-white hover:bg-white/[.11] shadow-[inset_0_0_0_1px_rgb(255_255_255/.09),inset_0_1px_0_rgb(255_255_255/.08)]"
    : "bg-[var(--color-fill)] text-[var(--color-label)] hover:bg-[var(--color-fill-2)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-label)_9%,transparent),inset_0_1px_0_rgb(255_255_255/.06),0_1px_2px_rgb(0_0_0/.18)]");

/** The chevron's own classes, the same on every key. */
export const backChevronClass = "shrink-0 -ml-px transition-transform duration-150 group-hover/back:-translate-x-0.5";
