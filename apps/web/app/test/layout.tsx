/** Paper, like every page opened from a link in daylight. translate=no: the page carries its own two languages. */
export default function TestLayout({ children }: { children: React.ReactNode }) {
  return <div data-theme="paper" translate="no" className="min-h-dvh bg-[var(--color-bg)] text-[var(--color-label)]">{children}</div>;
}
