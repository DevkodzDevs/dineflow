/**
 * The keyboard, one table for the whole shell (`Keys.tsx` reads it, and its `?` / F1 sheet prints it).
 *
 * Everywhere: Ctrl/⌘ K opens Go to; `?` or F1 lists the keys; `G` then a letter goes to a section; `N` (or F2) starts a new
 * order. On a list (`items`): ↑ ↓ (or J K, and ← → on a grid) move a highlight down the screen's own items, Enter opens the
 * highlighted one, Esc lets go; `/` (or F3, even from a field) jumps to the screen's search (`search`); `A` presses the
 * screen's Add / New (`add`, else `[data-kbd-new]`). `Ctrl Enter` or F10 presses the screen's main button —
 * `[data-kbd-primary]`, else `save`. Screens that already have their own keys say so in `hints` and keep them (the till, the
 * kitchen, the manual bill, the File Manager).
 *
 * The billing keys (2026-11-27, the owner: "keys and shortcuts on almost every section, like billing software"):
 *   F1 the keys · F2 new order · F3 search · F4 the guest / customer (`[data-kbd-customer]`, the till's guest, the bill's
 *   Guest) · F6 manual bill (with manual billing on) · F7 custom item (the till) · F8 take payment (`[data-kbd-pay]`) ·
 *   F9 print (`[data-kbd-print]`) · F10 the main button · Esc back from a detail page to its list.
 *
 * `items` is a CSS selector for the things to step through; `open` is what Enter presses inside one (absent: the item itself
 * if it is a link or a button, else its first link or button). `noOpen`: Enter does nothing there (the only button on the
 * item is a destructive one — a void, a strike — never pressed by a key).
 */
export type Screen = {
  match: (path: string) => boolean;
  title: string;
  items?: string;
  open?: string;
  noOpen?: boolean;
  search?: string;
  /** A: the screen's Add / New — a button, or a field to put the cursor in */
  add?: string;
  /** Ctrl Enter / F10 when the screen marks no [data-kbd-primary] */
  save?: string;
  hints?: [string, string][];
};

/** `G` + letter → section. Shown only when the section is in this person's menu (Keys.tsx checks against the menu itself). */
export const GO: { key: string; href: string; label: string }[] = [
  { key: "d", href: "/dashboard", label: "Control room" },
  { key: "r", href: "/reservations", label: "Reservations" },
  { key: "p", href: "/pulse", label: "Pulse" },
  { key: "o", href: "/orders", label: "Orders" },
  { key: "n", href: "/orders/new", label: "New order" },
  { key: "q", href: "/tables", label: "Tables" },
  { key: "l", href: "/online-orders", label: "Online orders" },
  { key: "c", href: "/customers", label: "Customers" },
  { key: "k", href: "/kitchen", label: "Kitchen" },
  { key: "b", href: "/billing", label: "Billing" },
  { key: "v", href: "/invoices", label: "Invoices" },
  { key: "m", href: "/menu", label: "Menu" },
  { key: "i", href: "/inventory", label: "Pantry" },
  { key: "y", href: "/frontdesk", label: "Front desk" },
  { key: "z", href: "/housekeeping", label: "Room status" },
  { key: "u", href: "/guests", label: "Guests" },
  { key: "e", href: "/expenses", label: "Expenses" },
  { key: "a", href: "/staff", label: "Staff" },
  { key: "w", href: "/work", label: "Work" },
  { key: "j", href: "/tasks", label: "Checklists" },
  { key: "t", href: "/reports", label: "Reports" },
  { key: "x", href: "/connections", label: "Connections" },
  { key: "s", href: "/settings", label: "Settings" },
  { key: "f", href: "/voice", label: "Feedback & complaints" },
  { key: "h", href: "/help", label: "Help & support" },
];

/** The function keys, for the `?` sheet. Shown only where they do something for this person (Keys.tsx filters). */
export const FKEYS: { key: string; what: string; need?: "orders" | "manual" }[] = [
  { key: "F1", what: "these keys" },
  { key: "F2", what: "new order", need: "orders" },
  { key: "F3", what: "search this screen" },
  { key: "F4", what: "guest / customer" },
  { key: "F6", what: "manual bill", need: "manual" },
  { key: "F7", what: "custom item (till)", need: "manual" },
  { key: "F8", what: "take payment (full cash, then mark paid)" },
  { key: "F9", what: "print the bill" },
  { key: "F10", what: "the main button (send, bill, save)" },
  { key: "Esc", what: "back to the list" },
];

/** A detail page and the list Esc takes it back to. */
export const BACK: { match: RegExp; to: string }[] = [
  { match: /^\/orders\/(?!new$|phone$)[^/]+$/, to: "/orders" },
  { match: /^\/billing\/(?!manual$|local$)[^/]+$/, to: "/billing" },
  { match: /^\/frontdesk\/(?!night-audit$)[^/]+$/, to: "/frontdesk" },
  { match: /^\/frontdesk\/night-audit$/, to: "/frontdesk" },
  { match: /^\/invoices\/[^/]+$/, to: "/invoices" },
  { match: /^\/help\/[^/]+$/, to: "/help" },
  { match: /^\/inventory\/leaks$/, to: "/inventory" },
  { match: /^\/online-orders\/payouts$/, to: "/online-orders" },
  { match: /^\/settings\/[^/]+$/, to: "/settings" },
];

const LIST: [string, string][] = [["↑ ↓", "move through the list"], ["Enter", "open the highlighted one"], ["Esc", "let go"]];
const ROWS: [string, string][] = [["↑ ↓", "move through the list"], ["Esc", "let go"]];
const ADD = (what: string): [string, string] => ["A", what];
const SAVE = (what: string): [string, string] => ["Ctrl Enter", what];

export const SCREENS: Screen[] = [
  { match: (p) => p === "/orders/new", title: "Till", items: "main [data-tile]", open: ".more",
    hints: [["/", "search dishes"], ["↑ ↓ ← →", "move between dishes"], ["Enter", "add highlighted dish"],
      ["Backspace", "take one off it"], ["F4", "the guest"], ["F7", "custom item (manual billing)"], ["Ctrl Enter", "send to the kitchen (F10)"]] },
  { match: (p) => /^\/orders\/(?!new$|phone$)[^/]+$/.test(p), title: "Order", hints: [["G B", "go to Billing"], ["Esc", "back to Orders"]] },
  { match: (p) => p === "/orders", title: "Orders", items: "main a[href^='/orders/']:not([href='/orders/new'])", hints: [...LIST, ["N", "new order"]] },
  { match: (p) => p === "/tables", title: "Tables", items: "main button[data-table-row]", hints: LIST },
  { match: (p) => p === "/kitchen", title: "Kitchen", hints: [["1 – 9", "move ticket on"], ["R", "recall last served"]] },
  { match: (p) => p === "/billing/manual", title: "Manual bill",
    hints: [["Enter", "next field, then a new line"], ["F4", "the guest"], ["Ctrl Enter", "make the bill (F10)"], ["G B", "back to Billing"]] },
  { match: (p) => /^\/billing\/(?!manual$|local$)[^/]+$/.test(p), title: "Bill",
    hints: [["Ctrl Enter", "bill, or mark paid (F10)"], ["F4", "the guest"], ["F8", "full cash, then F8 again: mark paid"], ["F9", "print"], ["Esc", "back to Billing"]] },
  { match: (p) => p === "/billing", title: "Billing", items: "main a[href^='/billing/']:not([href='/billing/manual'])", hints: [...LIST, ["F6", "manual bill (when on)"]] },
  { match: (p) => p === "/invoices", title: "Invoices", items: "main button[data-invoice-card], main [data-invoice-table] tbody tr", hints: [["↑ ↓", "move through invoices"], ["Enter", "show the highlighted one"], ["Esc", "let go"]] },
  { match: (p) => p === "/reservations", title: "Reservations", items: "main [data-res]", hints: [...LIST, ["[  ]", "the day before / after"]] },
  { match: (p) => p === "/pulse", title: "Pulse", items: "main [data-table]", hints: LIST },
  { match: (p) => p === "/online-orders", title: "Online orders", items: "main [data-online]", hints: LIST },
  { match: (p) => p === "/customers", title: "Customers", items: "main [data-customer]", open: "[data-open-customer]", search: "main input[placeholder='Name or phone']", hints: [["/", "search name or phone"], ...LIST] },
  { match: (p) => p === "/menu", title: "Menu", items: "main [data-dish]", open: "button[aria-label^='Edit']", hints: [["↑ ↓ ← →", "move between dishes"], ["Enter", "edit the highlighted dish"], ["Esc", "let go"]] },
  { match: (p) => p === "/inventory", title: "Pantry", items: "main [data-ing]", open: "button[aria-label='Edit']", search: "main [data-pantry-search] input", hints: [["/", "find an item"], ["↑ ↓ ← →", "move through the pantry"], ["Enter", "edit the highlighted item"], ["Esc", "let go"]] },

  // rooms and guests
  { match: (p) => p === "/frontdesk", title: "Front desk", items: "main a[href^='/frontdesk/'][data-booking]", add: "[data-fd-new-booking]", hints: [...LIST, ADD("book a room")] },
  { match: (p) => /^\/frontdesk\/(?!night-audit$)[^/]+$/.test(p), title: "Folio", hints: [["Esc", "back to Front desk"]] },
  { match: (p) => p === "/rooms", title: "Rooms", items: "main a[data-room-card]", hints: [...LIST, ADD("add a room")] },
  { match: (p) => p === "/housekeeping", title: "Room status", items: "main [data-room], main [data-task]", noOpen: true, add: "[data-task-new] input", hints: [...ROWS, ADD("a new task")] },
  { match: (p) => p === "/guests", title: "Guests", items: "main [data-guest-card], main [data-guest-table] tbody tr", open: "[data-guest-open]", search: "main input[name='q']", hints: [["/", "search guests"], ...LIST] },
  { match: (p) => p === "/facilities", title: "Facilities", items: "main [data-facility]", open: "button:has(svg.lucide-calendar-plus)", add: "[data-new-facility]", hints: [["↑ ↓", "move through facilities"], ["Enter", "book the highlighted one"], ["Esc", "let go"], ADD("a new facility")] },

  // people and work
  { match: (p) => p === "/staff", title: "Staff", items: "main article[data-person], main tr[data-staff-row]", open: "button[aria-label^='Access for']", search: "main input[data-staff-search]", add: "[data-add-staff]", hints: [["/", "search staff"], ...LIST, ADD("add staff")] },
  { match: (p) => p === "/labour", title: "Labour", items: "main [data-labourer], main [data-wage-card], main [data-wage-table] tbody tr", noOpen: true, hints: [...ROWS, ADD("a labourer")] },
  { match: (p) => p === "/payroll", title: "Payroll", items: "main tr[data-line], main [data-rate]", noOpen: true, save: "[data-build]", hints: [...ROWS, SAVE("work out pay")] },
  { match: (p) => p === "/work", title: "Work", items: "main article[data-job]", open: "[data-take], [data-finish], [data-give-wide]", add: "[data-new-job]", save: "[data-raise-job]", hints: [["↑ ↓ ← →", "move between jobs"], ["Enter", "take / finish the highlighted job"], ["Esc", "let go"], ADD("raise a job")] },
  { match: (p) => p === "/cleaning", title: "Cleaning", items: "main article[data-job], main article[data-inspect]", open: "[data-take], [data-finish], [data-give-wide]", hints: [["↑ ↓ ← →", "move between jobs"], ["Enter", "take / finish the highlighted job"], ["Esc", "let go"]] },
  { match: (p) => p === "/work-records", title: "Work records", items: "main tr[data-record], main li[data-record-card]", noOpen: true, search: "main input[data-record-search]", hints: [["/", "search records"], ...ROWS] },
  { match: (p) => p === "/tasks", title: "Checklists", items: "main [data-list]", open: "button[aria-label^='Edit']", add: "[data-new-list]", save: "[data-save-list]", hints: [...LIST, ADD("a new checklist")] },
  { match: (p) => p === "/home", title: "My day", items: "main [data-home-tile]", hints: LIST },
  { match: (p) => p === "/voice", title: "Feedback & complaints", items: "main button[data-voice-item]", save: "[data-voice-send]", hints: [...LIST, SAVE("send")] },
  { match: (p) => p === "/help", title: "Help & support", items: "main a[data-request]", save: "[data-send]", hints: [...LIST, SAVE("send to support")] },
  { match: (p) => /^\/help\/[^/]+$/.test(p), title: "Request", hints: [["Esc", "back to Help"]] },
  { match: (p) => p === "/me", title: "My profile", save: "[data-me-save]", hints: [SAVE("save")] },

  // money and control
  { match: (p) => p === "/expenses", title: "Expenses", items: "main [data-expense-card], main [data-expense]", noOpen: true, add: "[data-expense-form] input", save: "[data-save-expense]", hints: [...ROWS, ADD("a new expense"), SAVE("save it")] },
  { match: (p) => p === "/controls", title: "Cash & controls", items: "main tr[data-shift]", noOpen: true, save: "[data-record]", hints: [...ROWS, SAVE("record cash in / out")] },
  { match: (p) => p === "/audit", title: "Audit trail", items: "main li[data-event]", noOpen: true, search: "main input[data-search]", hints: [["/", "search the trail"], ...ROWS] },
  { match: (p) => p === "/intelligence", title: "Intelligence", items: "main tr[data-dish]", noOpen: true, hints: ROWS },
  { match: (p) => p === "/tax", title: "Tax & GST", items: "main [data-doc], main [data-filing]", noOpen: true, hints: [...ROWS, ADD("add a document")] },
  { match: (p) => p === "/chain", title: "Outlets", items: "main [data-outlet]", open: "button[data-work-here]", add: "[data-outlet-name]", hints: [["↑ ↓", "move through outlets"], ["Enter", "work at the highlighted one"], ["Esc", "let go"], ADD("a new outlet")] },

  // outside links and files
  { match: (p) => p === "/channels", title: "Channels", items: "main li[data-oc], main li[data-ota]", open: "[data-act='edit']", hints: [["↑ ↓", "move through channels"], ["Enter", "edit the highlighted one"], ["Esc", "let go"], ADD("add a channel")] },
  { match: (p) => p === "/connections", title: "Connections", items: "main li[data-oc], main li[data-ota]", open: "[data-act='edit']", hints: [["↑ ↓", "move through connections"], ["Enter", "edit the highlighted one"], ["Esc", "let go"]] },
  { match: (p) => p === "/files", title: "File Manager", items: "main [data-fm-row]", open: "[data-fm-open]", add: "[data-fm-new]", hints: [["/", "search files"], ["↑ ↓ ← →", "move between files"], ["Enter", "open the highlighted one"], ["Delete", "delete the selected"], ADD("new folder or file")] },
  { match: (p) => p === "/settings", title: "Settings", save: "[data-kbd-save]", hints: [SAVE("save changes")] },
  { match: (p) => p === "/scan", title: "Scan", search: "main input[placeholder^='Type code']", hints: [["/", "type a code or room"]] },
];

export const screenFor = (path: string) => SCREENS.find((s) => s.match(path)) ?? null;
