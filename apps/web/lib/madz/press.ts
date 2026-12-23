/**
 * Madz presses a button (2026-12-23, the owner: "tell it to send the order to the kitchen and the robot goes to the Send to
 * kitchen button and presses it; in the kitchen, say this order is ready and it presses the button that moves it on").
 *
 * The robot flies to the real button on the screen, lands on it, points — and the page presses that very button. So the
 * button's own rules, checks, offline queue and toasts all apply exactly as when a person taps it: Madz adds no new way to
 * change anything. Then it looks whether the screen really changed and says so honestly.
 */
import type { RefObject } from "react";
import type { PetHost } from "@/lib/pet-robot/host";
import { tableKey, type Press } from "./commands";

export type Act = { what: Press; table?: string; order?: number };
export type Done = { ok: boolean; en: string; ta: string };

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
async function until<T>(f: () => T | null | undefined | false, ms: number): Promise<T | null> {
  const end = performance.now() + ms;
  for (;;) { const v = f(); if (v) return v; if (performance.now() > end) return null; await wait(120); }
}
const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const tint = () => getComputedStyle(document.documentElement).getPropertyValue("--color-tint").trim() || "currentColor";

/** the robot goes to the button and points at it; the button gives a little press */
async function reach(el: HTMLElement, label: string, host: RefObject<PetHost | null>) {
  el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  await wait(450);
  const h = host.current;
  if (h) {
    const r = el.getBoundingClientRect(), st = await h.stats().catch(() => null), rh = st && "h" in st && st.h ? st.h : 110;
    // its feet on the button's top edge; under the button (looking up at it) when the button is too near the top
    await h.visit(r.left + r.width / 2, r.top > rh * 1.15 ? r.top + 3 : r.bottom + rh, label);
    await wait(320);
  }
  el.animate([{ transform: "scale(1)", boxShadow: `0 0 0 0 ${tint()}` }, { transform: "scale(.94)", offset: 0.35 }, { transform: "scale(1)", boxShadow: "0 0 0 14px transparent" }],
    { duration: 420, easing: "ease-out" });
}

const STAGE: Record<Exclude<Press, "send">, string> = { start: "pending", ready: "preparing", serve: "ready" };

export async function press(act: Act, { path, go, host }: { path: string; go: (p: string) => void; host: RefObject<PetHost | null> }): Promise<Done> {
  if (act.what === "send") {
    const btn = [...document.querySelectorAll<HTMLButtonElement>("[data-send]")].find(shown);
    if (!btn) return { ok: false, en: "Open the order on the till first, then ask me again.", ta: "முதல்ல till-ல order-ஐ open பண்ணுங்க, அப்புறம் சொல்லுங்க." };
    if (btn.disabled) return { ok: false, en: "This order has no dishes yet. Add them first.", ta: "இந்த order-ல இன்னும் dishes இல்ல. முதல்ல add பண்ணுங்க." };
    await reach(btn, "Send to kitchen", host);
    const from = location.pathname;
    btn.click();
    const moved = await until(() => location.pathname !== from || !btn.isConnected || btn.disabled || document.querySelector("[data-free-table]"), 5000);
    if (moved && !btn.disabled && btn.isConnected && location.pathname === from && document.querySelector("[data-free-table]"))
      return { ok: false, en: "Pick a table first, then I'll send it.", ta: "முதல்ல table-ஐ pick பண்ணுங்க, அப்புறம் அனுப்புறேன்." };
    return moved ? { ok: true, en: "Sent to the kitchen!", ta: "Kitchen-க்கு அனுப்பிட்டேன்!" }
      : { ok: false, en: "I pressed Send, but nothing moved. Check the screen.", ta: "Send அழுத்தினேன், ஆனா எதுவும் நகரல. Screen-ஐ பாருங்க." };
  }

  /* a kitchen ticket: open the board first if we are elsewhere */
  if (!path.startsWith("/kitchen")) {
    go("/kitchen");
    if (!(await until(() => location.pathname.startsWith("/kitchen"), 8000))) return { ok: false, en: "The kitchen board didn't open.", ta: "Kitchen board open ஆகல." };
    await until(() => document.querySelector("[data-kot-stage]"), 2500);
    await wait(500);
  }
  const stage = STAGE[act.what];
  const cards = [...document.querySelectorAll<HTMLElement>(`[data-kot-stage="${stage}"]`)].filter(shown);
  const mine = cards.filter((c) => act.order ? c.dataset.kotOrder === String(act.order) : act.table ? tableKey(c.dataset.kotTable ?? "") === tableKey(act.table) : true);
  const name = (c: HTMLElement) => c.dataset.kotTable || `order ${c.dataset.kotOrder}`;
  const who = act.order ? `order ${act.order}` : act.table ? act.table.replace(/^(\d)/, "T$1") : "";
  const [stEn, stTa] = act.what === "start" ? ["waiting to start", "start பண்ண காத்திருக்கல"] : act.what === "ready" ? ["cooking", "cooking-ல இல்ல"] : ["ready", "ready-ஆ இல்ல"];
  if (!mine.length) return who
    ? { ok: false, en: `${who} isn't ${stEn} right now.`, ta: `${who} இப்போ ${stTa}.` }
    : { ok: false, en: `No ticket is ${stEn} right now.`, ta: `இப்போ எந்த ticket-உம் ${stTa}.` };
  const names = [...new Set(mine.map(name))];
  if (!who && names.length > 1) {
    const list = names.slice(0, 4).join(", ");
    return { ok: false, en: `Which one? ${list}.`, ta: `எது? ${list}.` };
  }
  const card = mine[0], btn = card.querySelector<HTMLButtonElement>("[data-kot-go]"), kot = card.dataset.kot;
  if (!btn || btn.disabled) return { ok: false, en: `I can't press that one right now.`, ta: `அதை இப்போ அழுத்த முடியல.` };
  const n = name(card);
  await reach(btn, act.what === "start" ? "Start cooking" : act.what === "ready" ? "Food ready" : "Served", host);
  btn.click();
  const moved = await until(() => { const c = document.querySelector<HTMLElement>(`[data-kot="${kot}"]`); return !c || c.dataset.kotStage !== stage; }, 5000);
  if (!moved) return { ok: false, en: `I pressed it, but ${n} didn't move. Check the screen.`, ta: `அழுத்தினேன், ஆனா ${n} நகரல. Screen-ஐ பாருங்க.` };
  return act.what === "start" ? { ok: true, en: `${n} is on the fire!`, ta: `${n} cooking start ஆயிடுச்சு!` }
    : act.what === "ready" ? { ok: true, en: `${n} is ready — moved to the pass!`, ta: `${n} ready — pass-க்கு move பண்ணிட்டேன்!` }
    : { ok: true, en: `${n} served. Nice work!`, ta: `${n} served-னு போட்டுட்டேன். சூப்பர்!` };
}
