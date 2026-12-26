/**
 * Madz presses a button (2026-12-23, the owner: "tell it to send the order to the kitchen and the robot goes to the Send to
 * kitchen button and presses it; in the kitchen, say this order is ready and it presses the button that moves it on").
 *
 * The robot flies to the real button on the screen, lands on it, points — and the page presses that very button. So the
 * button's own rules, checks, offline queue and toasts all apply exactly as when a person taps it: Madz adds no new way to
 * change anything. Then it looks whether the screen really changed and says so honestly.
 *
 * Since 2026-12-25 it also takes an order (goes to the table's card and presses it), opens a parcel, adds dishes on the till and
 * presses any other button by its name — but never one that deletes, refunds, takes money, confirms or signs out (NEVER):
 * a misheard word must not be able to do what cannot be undone. Those stay with a finger.
 */
import type { RefObject } from "react";
import type { PetHost } from "@/lib/pet-robot/host";
import { tableKey, type Press } from "./commands";
import { closest } from "./understand";

export type Act = { what: Press; table?: string; order?: number; label?: string; items?: { name: string; qty: number }[] };
/** what happened, in English, Mix (Tamil with the English words left in) and Tamil */
export type Done = { ok: boolean; en: string; mix: string; ta: string };
const D = (ok: boolean, en: string, mix: string, ta: string): Done => ({ ok, en, mix, ta });

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
async function until<T>(f: () => T | null | undefined | false, ms: number): Promise<T | null> {
  const end = performance.now() + ms;
  for (;;) { const v = f(); if (v) return v; if (performance.now() > end) return null; await wait(120); }
}
const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const tint = () => getComputedStyle(document.documentElement).getPropertyValue("--color-tint").trim() || "currentColor";

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** how the button takes it: a different one each time */
const FEEL: Keyframe[][] = [
  [{ transform: "scale(1)" }, { transform: "scale(.94)", offset: 0.35 }, { transform: "scale(1)" }],
  [{ transform: "translateY(0)" }, { transform: "translateY(5px) scale(.98)", offset: 0.3 }, { transform: "translateY(-2px)", offset: 0.65 }, { transform: "translateY(0)" }],
  [{ transform: "rotate(0)" }, { transform: "rotate(-1.6deg) scale(.96)", offset: 0.3 }, { transform: "rotate(1.2deg)", offset: 0.65 }, { transform: "rotate(0)" }],
  [{ transform: "scale(1)" }, { transform: "scale(1.05,.88)", offset: 0.3 }, { transform: "scale(.98,1.05)", offset: 0.65 }, { transform: "scale(1)" }],
];
let feel = Math.floor(Math.random() * FEEL.length);

/** the robot goes to the button and presses it in its own way (engine.ts); the button gives under it */
async function reach(el: HTMLElement, label: string, host: RefObject<PetHost | null>) {
  const at = el.getBoundingClientRect();
  if (at.top < 90 || at.bottom > innerHeight - 90) { el.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" }); await wait(still() ? 60 : 380); }
  const h = host.current;
  if (h) {
    const r = el.getBoundingClientRect(), st = await h.stats().catch(() => null), rh = st && "h" in st && st.h ? st.h : 110;
    // its feet on the button's top edge; under the button (looking up at it) when the button is too near the top
    await h.visit(r.left + r.width / 2, r.top > rh * 1.15 ? r.top + 3 : r.bottom + rh, label);
  }
  if (still()) return;
  const b = el.getBoundingClientRect(), k = FEEL[feel = (feel + 1 + Math.floor(Math.random() * (FEEL.length - 1))) % FEEL.length];
  el.animate(k, { duration: 380, easing: "ease-out", composite: "add" });
  /* a ring that spreads from the button: a layer of its own, moved by transform and opacity only */
  const ring = document.createElement("span"); ring.setAttribute("aria-hidden", "true");
  ring.style.cssText = `position:fixed;pointer-events:none;z-index:28;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;border-radius:${getComputedStyle(el).borderRadius};border:3px solid ${tint()}`;
  document.body.appendChild(ring);
  void ring.animate([{ opacity: 0.8, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.12,1.3)" }], { duration: 460, easing: "ease-out" }).finished.catch(() => undefined).finally(() => ring.remove());
}

/** never pressed by voice: what cannot be undone, what takes or gives money, what confirms, what signs out */
const NEVER = /delete|remove|void|refund|cancel|discard|sign ?out|log ?out|reset|\bpay|paid|settle|clear|erase|block|deactivate|suspend|close|check ?-?out|approve|reject|publish|transfer|withdraw|\bcash\b|\bupi\b|\bcard\b|confirm|^yes\b|^ok(?:ay)?$|merge|restore|demo|switch|print bill|discount|decline|revoke|disable|archive|night audit|charge|collect|no.?show|waive|write ?off|end shift/i;
const nameOfButton = (e: HTMLElement) => (e.getAttribute("aria-label") || e.innerText || e.title || "").replace(/\s+/g, " ").trim();
/** the buttons and links a finger could press right now: an open dialog's own first */
function buttons(): HTMLElement[] {
  const top = [...document.querySelectorAll<HTMLElement>("[role=dialog]")].filter(shown).pop() ?? document.body;
  return [...top.querySelectorAll<HTMLElement>("button, a[href], [role=button], [role=tab], [role=switch]")].filter((b) => shown(b) && !(b as HTMLButtonElement).disabled && !b.closest("[data-madz-bubble]") && nameOfButton(b).length > 0 && nameOfButton(b).length < 60);
}

/** to a screen, and wait until it is there */
async function arriveAt(path: string, go: (p: string) => void, ready: () => unknown): Promise<boolean> {
  const at = () => location.pathname === path.split("?")[0];
  if (!at()) { go(path); if (!(await until(at, 8000))) return false; }
  await until(ready, 4000); return true;
}

type Way = { path: string; go: (p: string) => void; host: RefObject<PetHost | null> };
const SLOW = D(false, "That screen is slow to open. Try once more?", "அந்த screen open ஆக late ஆகுது. இன்னொரு தடவை சொல்லுங்களேன்?", "அந்தத் திரை திறக்கத் தாமதம் ஆகுது. இன்னொரு தடவை சொல்லுங்களேன்?");

/** take an order: the robot goes to the table's card on the floor and presses it; a busy table's card opens its order */
async function takeOrder(act: Act, { go, host }: Way): Promise<Done> {
  if (!act.table) {
    if (!(await arriveAt("/orders/new", go, () => document.querySelector("[data-tile]")))) return SLOW;
    return D(true, "New order. Tell me the dishes!", "புது order ready. Dishes சொல்லுங்க!", "புது ஆர்டர் தயார். உணவுகளைச் சொல்லுங்க!");
  }
  const want = tableKey(act.table), T = act.table.replace(/^(\d)/, "T$1");
  const card = () => [...document.querySelectorAll<HTMLElement>("[data-table-card]")].find((c) => shown(c) && tableKey(c.dataset.tableCard ?? "") === want);
  if (!(await arriveAt("/orders", go, card))) return SLOW;
  const c = card();
  if (!c) return D(false, `I can't see table ${T} here.`, `Table ${T} இங்க காணோமே.`, `மேசை ${T} இங்க காணோமே.`);
  const link = c.matches("a[href]") ? c : c.querySelector<HTMLElement>(".svc-take") ?? c.querySelector<HTMLElement>("a[href]");
  if (!link) return D(false, `${T} can't take an order just now. It may need a clean.`, `${T}-ல இப்போ order எடுக்க முடியாது. Clean பண்ணணும் போல.`, `${T}-ல இப்போ ஆர்டர் எடுக்க முடியாது. சுத்தம் பண்ணணும் போல.`);
  const fresh = (link.getAttribute("href") ?? "").startsWith("/orders/new");
  await reach(c, T, host);
  const from = location.pathname; link.click();
  if (!(await until(() => location.pathname !== from, 8000))) return SLOW;
  return fresh ? D(true, `${T} it is. Tell me the dishes!`, `${T} ready. Dishes சொல்லுங்க!`, `${T} தயார். உணவுகளைச் சொல்லுங்க!`)
    : D(true, `${T} already has an order. Here it is.`, `${T}-ல ஏற்கனவே order இருக்கு. இதோ!`, `${T}-ல ஏற்கனவே ஆர்டர் இருக்கு. இதோ!`);
}

async function parcel({ go, host }: Way): Promise<Done> {
  const find = () => [...document.querySelectorAll<HTMLElement>("[data-new-parcel]")].find(shown);
  if (!(await arriveAt("/orders", go, find))) return SLOW;
  const b = find(); if (b) { await reach(b, "Parcel", host); b.click(); } else go("/orders/new?type=takeaway");
  return (await until(() => location.pathname === "/orders/new", 8000)) ? D(true, "Parcel order. Tell me the dishes!", "Parcel order ready. Dishes சொல்லுங்க!", "பார்சல் ஆர்டர் தயார். உணவுகளைச் சொல்லுங்க!") : SLOW;
}

/** put dishes on the ticket by name: each is found among the till's own tiles and its tile pressed */
async function dishes(act: Act, { host }: Way): Promise<Done> {
  const NOT = D(false, "I can't find that dish on the menu.", "அந்த dish menu-ல காணோமே.", "அந்த உணவு மெனுல காணோமே.");
  const all = [...document.querySelectorAll<HTMLElement>('[data-cat="all"]')].find(shown);
  if (all && all.getAttribute("aria-pressed") !== "true") { all.click(); await wait(250); }
  const tiles = [...document.querySelectorAll<HTMLElement>("[data-tile]")].filter(shown), title = (t: HTMLElement) => t.querySelector("[data-tile-name]")?.textContent ?? "";
  const done: string[] = [], lost: string[] = []; let choose = "";
  for (const it of act.items ?? []) {
    const t = closest(it.name, tiles, title), b = t?.querySelector<HTMLElement>("button");
    if (!t || !b || t.dataset.out !== undefined) { lost.push(it.name); continue; }
    if (done.length < 2) await reach(t, title(t), host);
    let n = 0;
    for (; n < it.qty; n++) { b.click(); await wait(90); if (document.querySelector("[role=dialog]")) { choose = title(t); break; } }
    if (choose) break;                                  // a dish with sizes or extras asks: the person picks
    if (t.dataset.on === undefined && !(await until(() => t.dataset.on !== undefined, 900))) { lost.push(it.name); continue; }
    done.push(`${it.qty} ${title(t)}`);
  }
  if (choose) return D(true, `Which kind of ${choose}? Pick it.`, `எந்த ${choose}? Pick பண்ணுங்க.`, `எந்த ${choose}? தேர்ந்தெடுங்க.`);
  if (!done.length) return NOT;
  const list = done.join(", "), miss = lost.length ? lost.join(", ") : "";
  return D(!miss, `Added ${list}.${miss ? ` I couldn't find ${miss}.` : ""}`, `${list} add பண்ணிட்டேன்!${miss ? ` ${miss} காணோம்.` : ""}`, `${list} சேர்த்துட்டேன்!${miss ? ` ${miss} காணோம்.` : ""}`);
}

/** press a button by the words on it */
async function byName(act: Act, { host }: Way): Promise<Done> {
  const b = closest(act.label ?? "", buttons(), nameOfButton, 0.74);
  if (!b) return D(false, `I can't see a "${act.label}" button here.`, `"${act.label}" button இங்க இல்லையே.`, `"${act.label}" பொத்தான் இங்க இல்லையே.`);
  const n = nameOfButton(b).slice(0, 40);
  if (NEVER.test(n) || NEVER.test(act.label ?? "")) return D(false, `"${n}" is one for your own finger.`, `"${n}" மட்டும் நீங்களே அழுத்துங்க.`, `"${n}" மட்டும் நீங்களே அழுத்துங்க.`);
  await reach(b, n, host); b.click();
  return D(true, `Pressed ${n}!`, `${n} அழுத்திட்டேன்!`, `${n} அழுத்திட்டேன்!`);
}

function scroll(dir: 1 | -1): Done {
  const el = [...document.querySelectorAll<HTMLElement>("main, main *")].find((e) => e.scrollHeight > e.clientHeight + 40 && e.clientHeight > innerHeight * 0.5 && /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? document.scrollingElement;
  el?.scrollBy({ top: dir * innerHeight * 0.75, behavior: still() ? "auto" : "smooth" });
  return D(true, "There!", "இதோ!", "இதோ!");
}

const STAGE: Record<"start" | "ready" | "serve", string> = { start: "pending", ready: "preparing", serve: "ready" };

export async function press(act: Act, way: Way): Promise<Done> {
  const { path, go, host } = way;
  switch (act.what) {
    case "order": return takeOrder(act, way);
    case "parcel": return parcel(way);
    case "dish": return dishes(act, way);
    case "tap": return byName(act, way);
    case "back": history.back(); return D(true, "Back we go!", "இதோ, back!", "இதோ, பின்னாடி!");
    case "down": return scroll(1);
    case "up": return scroll(-1);
  }
  if (act.what === "send") {
    /* the till's own button (on a phone, the one in the bar at the foot); other screens have a "Send" of their own */
    const btn = path.startsWith("/orders") ? [...document.querySelectorAll<HTMLButtonElement>("[data-send]"), ...document.querySelectorAll<HTMLButtonElement>("[data-bar-send]")].find(shown) : undefined;
    if (!btn) return D(false, "Open the order on the till first, then ask me again.", "முதல்ல till-ல order-ஐ open பண்ணுங்க, அப்புறம் சொல்லுங்க.", "முதல்ல ஆர்டரைத் திறங்க, அப்புறம் சொல்லுங்க.");
    if (btn.disabled) return D(false, "This order has no dishes yet. Add them first.", "இந்த order-ல இன்னும் dishes இல்ல. முதல்ல add பண்ணுங்க.", "இந்த ஆர்டர்ல இன்னும் உணவு எதுவும் இல்ல. முதல்ல சேருங்க.");
    await reach(btn, "Send to kitchen", host);
    const from = location.pathname;
    btn.click();
    const moved = await until(() => location.pathname !== from || !btn.isConnected || btn.disabled || document.querySelector("[data-free-table]"), 5000);
    if (moved && !btn.disabled && btn.isConnected && location.pathname === from && document.querySelector("[data-free-table]"))
      return D(false, "Pick a table first, then I'll send it.", "முதல்ல table-ஐ pick பண்ணுங்க, அப்புறம் அனுப்புறேன்.", "முதல்ல ஒரு மேசையைத் தேர்ந்தெடுங்க, அப்புறம் அனுப்புறேன்.");
    return moved ? D(true, "Sent to the kitchen!", "Kitchen-க்கு அனுப்பிட்டேன்!", "சமையலறைக்கு அனுப்பிட்டேன்!")
      : D(false, "I pressed Send, but nothing moved. Take a look at the screen?", "Send அழுத்தினேன், ஆனா எதுவும் நகரலையே. Screen கொஞ்சம் பாருங்களேன்.", "அனுப்பு பொத்தானை அழுத்தினேன், ஆனா எதுவும் நகரல. திரையைப் பாருங்க.");
  }

  /* a kitchen ticket: open the board first if we are elsewhere */
  if (!path.startsWith("/kitchen")) {
    go("/kitchen");
    if (!(await until(() => location.pathname.startsWith("/kitchen"), 8000))) return D(false, "The kitchen board didn't open.", "Kitchen board open ஆகல.", "சமையலறைப் பலகை திறக்கல.");
    await until(() => document.querySelector("[data-kot-stage]"), 2500);
    await wait(500);
  }
  const stage = STAGE[act.what];
  const cards = [...document.querySelectorAll<HTMLElement>(`[data-kot-stage="${stage}"]`)].filter(shown);
  const mine = cards.filter((c) => act.order ? c.dataset.kotOrder === String(act.order) : act.table ? tableKey(c.dataset.kotTable ?? "") === tableKey(act.table) : true);
  const name = (c: HTMLElement) => c.dataset.kotTable || `order ${c.dataset.kotOrder}`;
  const who = act.order ? `order ${act.order}` : act.table ? act.table.replace(/^(\d)/, "T$1") : "";
  const [stEn, stMix, stTa] = act.what === "start" ? ["waiting to start", "start பண்ண காத்திருக்கல", "சமைக்கக் காத்திருக்கல"]
    : act.what === "ready" ? ["cooking", "cooking-ல இல்ல", "அடுப்புல இல்ல"] : ["ready", "ready-ஆ இல்ல", "தயாரா இல்ல"];
  if (!mine.length) return who
    ? D(false, `${who} isn't ${stEn} right now.`, `${who} இப்போ ${stMix}.`, `${who.replace("order", "ஆர்டர்")} இப்போ ${stTa}.`)
    : D(false, `No ticket is ${stEn} right now.`, `இப்போ எந்த ticket-உம் ${stMix}.`, `இப்போ எந்த டிக்கெட்டும் ${stTa}.`);
  const names = [...new Set(mine.map(name))];
  if (!who && names.length > 1) {
    const list = names.slice(0, 4).join(", ");
    return D(false, `Which one? ${list}.`, `எது? ${list}.`, `எது? ${list}.`);
  }
  const card = mine[0], btn = card.querySelector<HTMLButtonElement>("[data-kot-go]"), kot = card.dataset.kot;
  if (!btn || btn.disabled) return D(false, "I can't press that one right now.", "அதை இப்போ அழுத்த முடியல.", "அதை இப்போ அழுத்த முடியல.");
  const n = name(card);
  await reach(btn, act.what === "start" ? "Start cooking" : act.what === "ready" ? "Food ready" : "Served", host);
  btn.click();
  const moved = await until(() => { const c = document.querySelector<HTMLElement>(`[data-kot="${kot}"]`); return !c || c.dataset.kotStage !== stage; }, 5000);
  if (!moved) return D(false, `I pressed it, but ${n} didn't move. Check the screen.`, `அழுத்தினேன், ஆனா ${n} நகரலையே. Screen கொஞ்சம் பாருங்களேன்.`, `அழுத்தினேன், ஆனா ${n} நகரல. திரையைப் பாருங்க.`);
  return act.what === "start" ? D(true, `${n} is on the fire!`, `${n} அடுப்புல ஏறியாச்சு!`, `${n} சமையல் தொடங்கியாச்சு!`)
    : act.what === "ready" ? D(true, `${n} is ready, come and get it!`, `${n} ready! எடுத்துட்டு போகலாம்!`, `${n} தயார்! எடுத்துட்டு போகலாம்!`)
    : D(true, `${n} served. Nice work!`, `${n} serve ஆயிடுச்சு. சூப்பர்!`, `${n} பரிமாறியாச்சு. அருமை!`);
}
