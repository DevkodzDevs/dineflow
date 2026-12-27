import { ShieldAlert, Plug, Armchair, HeartHandshake, Landmark, LayoutDashboard, ClipboardList, Flame, Receipt, UtensilsCrossed, Boxes, BarChart3, Users, Settings, BedDouble, ConciergeBell, Sparkles, Contact, Waves, ScanLine, FileText, HardHat, Bike, Radio, Sun, Users2, BadgeCheck, CalendarCheck, Activity, BrainCircuit, Wallet, ScrollText, IndianRupee, ListChecks, Store, HandCoins, SprayCan, ListTodo, ClipboardCheck, QrCode, Tv, MessagesSquare, MessageCircle, UserRoundCog, LifeBuoy, MonitorSmartphone, FolderOpen, Wine, Gamepad2, Radar, type LucideIcon } from "lucide-react";
import { positionByKey, featureByKey, hasFeature, type Role } from "@dineflow/shared";

/** A menu row. `key` names it (React, the phone bar's pins); `mod` is the module whose tick opens it when that is
 *  not its own key — Join by QR is a Pulse screen, the Order board a Kitchen one. */
export type Section = { key: string; href: string; label: string; Icon: LucideIcon; mod?: string; grant?: string; roles?: string[] };
/** `grant` (0140): the row is the owner's, and anyone the owner gave that grant — Connections is no module at all; Reports is a
 *  module *and* needs the grant (the ceilings still apply). `hasGrant` in lib/auth.ts is the same rule. */
export const grantOpens = (role: string, grants: string[] | null | undefined, g: string) => role === "owner" || (grants ?? []).includes(g);
/** A row whose key names an add-on (0175) shows only while the property has it on; a row that is no add-on always may.
 *  `features` undefined or null: nothing is switched off (tests, the flow-test catalogue). */
export const featureOpens = (key: string, features?: readonly string[] | null) => !featureByKey(key) || hasFeature(features, key);
/** The module rows this person may open: the module (when the row has one), the grant (when it needs one), and the add-on
 *  (when the row is one — Connections, the Tables screen). */
export const rowsFor = (mods: string[], role: string, grants: string[] | null | undefined, features?: readonly string[] | null) =>
  ITEMS.filter((i) => (i.grant ? grantOpens(role, grants, i.grant) : true) && (!i.roles || i.roles.includes(role)) && (i.key === "connections" ? true : mods.includes(modOf(i))) && featureOpens(i.key, features));

/**
 * Every section of the app, in menu order — one list for the sidebar, the phone's More sheet and
 * anything else that needs to know where things live. `key` is the module key that `modulesFor`
 * checks (or `mod`, for a screen inside another section's module); `href` is the route.
 */
export const ITEMS: Section[] = [
  { key: "dashboard", href: "/dashboard", label: "Control room", Icon: LayoutDashboard },
  { key: "tomorrow", href: "/tomorrow", label: "Tomorrow", Icon: Sun },
  { key: "scan", href: "/scan", label: "Scan", Icon: ScanLine },
  { key: "frontdesk", href: "/frontdesk", label: "Front desk", Icon: ConciergeBell },
  { key: "rooms", href: "/rooms", label: "Rooms", Icon: BedDouble },
  { key: "housekeeping", href: "/housekeeping", label: "Room status", Icon: Sparkles },
  { key: "guests", href: "/guests", label: "Guests", Icon: Contact },
  { key: "facilities", href: "/facilities", label: "Facilities", Icon: Waves },
  { key: "reservations", href: "/reservations", label: "Reservations", Icon: CalendarCheck },
  { key: "pulse", href: "/pulse", label: "Pulse", Icon: Activity },
  // 2026-10-20: the door QR on a screen of its own, and the customer-facing board, each a menu row of its own
  { key: "pulse-qr", mod: "pulse", href: "/pulse/qr", label: "Join by QR", Icon: QrCode },
  { key: "orders", href: "/orders", label: "Orders", Icon: ClipboardList },
  { key: "online-orders", href: "/online-orders", label: "Online orders", Icon: Bike },
  { key: "customers", href: "/customers", label: "Customers", Icon: HeartHandshake },
  { key: "kitchen", href: "/kitchen", label: "Kitchen", Icon: Flame },
  { key: "order-board", mod: "kitchen", href: "/kitchen/board", label: "Order board", Icon: Tv },
  { key: "billing", href: "/billing", label: "Billing", Icon: Receipt },
  { key: "invoices", href: "/invoices", label: "Invoices", Icon: FileText },
  { key: "menu", href: "/menu", label: "Menu", Icon: UtensilsCrossed },
  { key: "inventory", href: "/inventory", label: "Pantry", Icon: Boxes },
  { key: "labour", href: "/labour", label: "Labour", Icon: HardHat },
  { key: "proof", href: "/proof", label: "Proof of business", Icon: BadgeCheck },
  { key: "neighbours", href: "/neighbours", label: "Neighbours", Icon: Users2 },
  { key: "channels", href: "/channels", label: "Channels", Icon: Radio },
  { key: "reports", href: "/reports", label: "Reports", Icon: BarChart3, grant: "reports" },
  { key: "tax", href: "/tax", label: "Tax & GST", Icon: Landmark },
  { key: "staff", href: "/staff", label: "Staff", Icon: Users },
  { key: "settings", href: "/settings", label: "Settings", Icon: Settings },
  // 2026-10-21: every table and everything about one — a screen of the Orders module (last here: the phone bar fills
  // from this order, and its defaults must not move); the menu shows it first under Guests & tables
  { key: "tables", mod: "orders", href: "/tables", label: "Tables", Icon: Armchair },
  // 2026-10-24: every outside link in one place — the owner's, and a manager the owner gives it to (no module: a grant)
  { key: "connections", href: "/connections", label: "Connections", Icon: Plug, grant: "connections" },
  // 2026-12-27 (the owner: "I do not know where to get the QR"): the codes guests order from, one tap from the menu — the owner's and
  // a manager's only (`roles`). Their own route: /settings/table-qr sent a manager away, because Settings is the owner's module
  { key: "table-qr", mod: "orders", href: "/qr/tables", label: "Table QR", Icon: QrCode, roles: ["owner", "manager"] },
  { key: "room-qr", mod: "rooms", href: "/qr/rooms", label: "Room QR", Icon: QrCode, roles: ["owner", "manager"] },
];

/**
 * "Insights & control": the screens added in the 2026-10-11 upgrade — Intelligence, Cash & controls,
 * the Audit trail. They are not modules (no row in role_modules, no tick in Staff → Access); each page
 * checks the role on the server itself. The role list here only decides who sees the link.
 *
 * 2026-10-20 (the owner: "the internal controls follow the job — don't show unwanted control sections"): a link may
 * also name the teams (`depts`) it is for, and then only the owner, a manager, a supervisor with no team (who runs the
 * whole floor, as on Work) and the people of those teams see it (`anyDept`: a job that sees it whatever its team) —
 * Cleaning is for service, housekeeping and the front desk, not a chef, a guard, a gardener or a bellboy; the drawer (Cash & controls, Expenses) for the money teams, not a kitchen
 * or an engineering supervisor. Intelligence, the Audit trail and Outlets are the owner's and managers' now (they were
 * every supervisor's too). Each page asks `seesFresh` the same question on the server.
 */
type Fresh = Section & { roles: string[]; depts?: string[]; anyDept?: string[] };
const EVERYONE = ["owner", "manager", "supervisor", "supervisor_2", "employee", "cashier", "waiter", "chef", "store", "frontdesk", "housekeeping"];
/** The teams that run the drawer: the floor, the front office, accounts, and the management team itself. */
const MONEY = ["service", "front_office", "finance", "management"];
/** The teams that turn tables and rooms round after a guest — and the front desk (by job), who hands out the rooms
 *  checked out; not the rest of the front office (a bellboy, a driver). */
const CLEANERS = ["service", "housekeeping"];
/** The teams that work the bar (0222): the floor (Restaurant & bar service), the stores that buy for it, accounts, and management. */
const BAR_TEAMS = ["service", "stores", "finance", "management"];
const FRESH: Fresh[] = [
  // 0259 (Live, 2026-12-28): the whole property in one picture — an add-on, off until Master control switches it on
  { key: "live", href: "/live", label: "Live", Icon: Radar, roles: ["owner", "manager"] },
  { key: "intelligence", href: "/intelligence", label: "Intelligence", Icon: BrainCircuit, roles: ["owner", "manager"] },
  { key: "controls", href: "/controls", label: "Cash & controls", Icon: Wallet, roles: ["owner", "manager", "supervisor", "cashier"], depts: MONEY },
  { key: "audit", href: "/audit", label: "Audit trail", Icon: ScrollText, roles: ["owner", "manager"] },
  // 0203: the Security Guard's alerts (UPI changed, voids, failed sign-ins…) — every property's, not an add-on
  { key: "security", href: "/security", label: "Security", Icon: ShieldAlert, roles: ["owner", "manager"] },
  // 0106: every outlet at once (opening a second one starts here), and the month's pay
  { key: "chain", href: "/chain", label: "Outlets", Icon: Store, roles: ["owner", "manager"] },
  { key: "payroll", href: "/payroll", label: "Payroll", Icon: HandCoins, roles: ["owner", "manager"] },
  // 0105: what the business spends (the drawer roles of the money teams), and the day's duty lists (everyone)
  { key: "expenses", href: "/expenses", label: "Expenses", Icon: IndianRupee, roles: ["owner", "manager", "supervisor", "cashier"], depts: MONEY },
  { key: "tasks", href: "/tasks", label: "Checklists", Icon: ListChecks, roles: EVERYONE },
  // 0111: tables paid and left, rooms checked out — whoever cleans them, and whoever gives the jobs out
  { key: "cleaning", href: "/cleaning", label: "Cleaning", Icon: SprayCan, roles: ["owner", "manager", "supervisor", "supervisor_2", "employee", "cashier", "waiter", "frontdesk", "housekeeping"], depts: CLEANERS, anyDept: ["frontdesk"] },
  // 0113: every job on the property — a repair, a request, the grounds, a setup — routed to its department; everyone
  { key: "work", href: "/work", label: "Work", Icon: ListTodo, roles: EVERYONE },
  // 0116: the whole property's record of the work — who took what, from when to when — the owner's and managers' own menu
  { key: "work-records", href: "/work-records", label: "Work records", Icon: ClipboardCheck, roles: ["owner", "manager"] },
  // 0141: pin a device to one page — a static display, or one page and its own steps (the owner, a general manager, a manager)
  { key: "lock", href: "/lock", label: "Display lock", Icon: MonitorSmartphone, roles: ["owner", "manager"] },
  // 0192: the property's own folders and files (licences, agreements, menus) — the owner and managers; an add-on, on by default
  { key: "files", href: "/files", label: "File Manager", Icon: FolderOpen, roles: ["owner", "manager"] },
  // 0222 (the Bar, 2026-12-11): the bottles, the pegs and the bar's setup — an add-on, off until Master control switches it on. The
  // floor teams that serve it, the stores that buy for it, accounts and management; not a chef, a guard or housekeeping.
  { key: "bar", href: "/bar", label: "Bar", Icon: Wine, roles: ["owner", "manager", "supervisor", "supervisor_2", "cashier", "waiter", "store"], depts: BAR_TEAMS },
  // 0233 (Staff corner, 2026-12-17): the team's scoreboard, break games and music — every signed-in job; an add-on, off until Master control switches it on
  { key: "corner", href: "/corner", label: "Staff corner", Icon: Gamepad2, roles: EVERYONE },
];
/** A person's team: the one set on their profile, else their position's, else their role's — the database's
 *  _my_dept() (0116) plus the position, so a cleaner whose profile carries no team still reads as Housekeeping. */
const ROLE_DEPT: Record<string, string> = { housekeeping: "housekeeping", waiter: "service", cashier: "service", chef: "kitchen", frontdesk: "front_office", store: "stores" };
export const deptOf = (role: string, department?: string | null, position?: string | null): string | null =>
  department || positionByKey(position)?.dept || ROLE_DEPT[role] || null;
const sees = (i: Fresh, role: string, dept: string | null) =>
  i.roles.includes(role) && (!i.depts || role === "owner" || role === "manager" || !!i.anyDept?.includes(role) || (dept ? i.depts.includes(dept) : role === "supervisor" || role === "supervisor_2"));
/** The "Insights & control" links this person sees — by their role, for the team-bound ones by their team, and (0175) only
 *  while the property has that add-on on. */
export const freshFor = (role: Role, dept: string | null = null, features?: readonly string[] | null) => FRESH.filter((i) => sees(i, role, dept) && featureOpens(i.key, features));
/** May this person open that screen? The page's own guard — the same answer as the link. */
export const seesFresh = (key: string, role: string, dept: string | null, features?: readonly string[] | null) => { const i = FRESH.find((x) => x.key === key); return !!i && sees(i, role, dept) && featureOpens(key, features); };

/**
 * The menu's last group (2026-10-20). Help & support — talking to DineFlow — is the owner's alone; everyone else has
 * **Feedback & complaints** (`/voice`), where staff tell the owner what is wrong or what could be better and see the
 * owner's answer; the owner reads the same screen as **Staff feedback**. **`/me`** is a person's own profile settings:
 * "Settings" for anyone who cannot open the property's Settings, "My profile" for the owner, beside Settings.
 */
const END: Section[] = [
  { key: "me", href: "/me", label: "Settings", Icon: UserRoundCog },
  { key: "voice", href: "/voice", label: "Feedback & complaints", Icon: MessagesSquare },
  { key: "help", href: "/help", label: "Help & support", Icon: LifeBuoy },
  // 0213: Chat — everyone of the property, one to one, and the top three's announcements; an add-on, on by default
  { key: "chat", href: "/chat", label: "Chat", Icon: MessageCircle },
];
export const endFor = (role: Role, features?: readonly string[] | null): Section[] => (role === "owner"
  ? [{ ...END[0], label: "My profile" }, END[3], { ...END[1], label: "Staff feedback" }, END[2]]
  : [END[0], END[3], END[1]]).filter((i) => featureOpens(i.key, features));   // 0175: Staff feedback is an add-on; 0213: Chat too

/**
 * **My day** (`/home`, 2026-10-20 — the owner: "when a staff member signs in they go straight to their own dashboard"):
 * everyone but the owner and a manager lands there and finds it first in the menu and first on the phone's bar. It is
 * no module — every signed-in person may open it (the layout's ROUTE_MODULE does not list it).
 */
const MY_DAY: Section = { key: "home", href: "/home", label: "My day", Icon: Sun };
export const myDayFor = (role: Role): Section | null => (role === "owner" || role === "manager" ? null : MY_DAY);

/**
 * The menu's groups and their headings (2026-10-21, the owner: "rearrange every menu under a heading that suits it").
 * One list for the sidebar and the phone's More sheet; each group lists its rows in the order shown. "Dining" had held
 * eleven unrelated rows (tables, kitchen, money, the menu), "Manage" and "Insights & control" a mix of money, people and
 * reports. A row lands where its job is; who sees it does not change (`modulesFor` and `freshFor` still decide). The
 * first group has no heading (the day at a glance); Settings and the person's own rows stay the last group (`endFor`).
 * `ITEMS`' own order is untouched — the phone bar fills from it.
 */
export const MENU_GROUPS: { title: string | null; keys: string[] }[] = [
  { title: null, keys: ["dashboard", "live", "tomorrow", "scan", "table-qr", "room-qr"] },
  { title: "Rooms & stays", keys: ["frontdesk", "rooms", "housekeeping", "guests", "facilities"] },
  { title: "Guests & tables", keys: ["tables", "reservations", "pulse", "pulse-qr", "customers"] },
  { title: "Orders & kitchen", keys: ["orders", "online-orders", "kitchen", "order-board", "bar", "billing"] },
  { title: "Menu & stock", keys: ["menu", "inventory"] },
  { title: "Team & work", keys: ["staff", "tasks", "cleaning", "work", "work-records", "labour", "payroll", "corner"] },
  { title: "Money", keys: ["invoices", "expenses", "controls", "tax"] },
  { title: "Reports & insights", keys: ["reports", "intelligence", "audit", "security"] },
  { title: "Business & growth", keys: ["chain", "connections", "channels", "proof", "neighbours", "files"] },
  { title: "Devices", keys: ["lock"] },
];
/** The rows this person may open, under their headings: `rows` is everything they hold (modules and "fresh" links,
 *  Settings left to the last group). A row no group names still shows, in a last "More" group, so a new section is
 *  never lost from the menu. Empty groups are left out. */
export const menuGroups = (rows: Section[], lead: Section[] = []): { title: string | null; items: Section[] }[] => {
  const byKey = new Map(rows.filter((r) => r.key !== "settings").map((r) => [r.key, r]));
  const placed = new Set<string>();
  const out = MENU_GROUPS.map((g) => ({ title: g.title, items: g.keys.flatMap((k) => { const r = byKey.get(k); if (!r) return []; placed.add(k); return [r]; }) }));
  out[0].items = [...lead, ...out[0].items];
  const loose = [...byKey.values()].filter((r) => !placed.has(r.key));
  if (loose.length) out.push({ title: "More", items: loose });
  return out.filter((g) => g.items.length);
};

/** The module a section's link needs: its own key, or the section it lives inside. */
export const modOf = (s: Section) => s.mod ?? s.key;

/** Every section there is — the menu rows, the "fresh" links, the last group and My day — for whoever needs one by key
 *  (Display lock's page list and its icons, 0141). */
export const ALL_SECTIONS: Section[] = [...ITEMS, ...FRESH, ...END, MY_DAY];
export const sectionByKey = (key: string) => ALL_SECTIONS.find((i) => i.key === key) ?? null;
const HREFS = ALL_SECTIONS.map((i) => i.href);
const under = (path: string, href: string) => path === href || path.startsWith(href + "/");
/**
 * Is this row the screen you are on? A row owns its path and everything under it — except a deeper row's own:
 * on /kitchen/board the Order board is lit, not Kitchen too; on /work-records, Work records and not Work (a bare
 * `startsWith` lit both).
 */
export const isOn = (path: string, href: string) => under(path, href) && !HREFS.some((h) => h !== href && h.startsWith(href + "/") && under(path, h));

/**
 * Ember's drop-downs (0186, 2026-11-16 — the owner's picture: a row opens and its screens hang under it in mono capitals).
 * A row's screens are the rows that live in its module (`mod`: Join by QR under Pulse, the Order board under Kitchen, the
 * Tables screen under Orders) and the pages under its route that have no row of their own. Only the Ember theme draws them
 * (Nav.tsx, `useEmber`); every other theme keeps the flat menu exactly as it was. Each page keeps its own gate: Night
 * audit is its add-on (featureOpens), Payouts the owner's and a manager's (the page sends anyone else back), the booking
 * page follows the rows the property has. Table QR and Room QR are rows of their own (2026-12-27), under Orders and Rooms.
 */
export type SubLink = { key: string; href: string; label: string };
/** The first row of a drop-down names the section's own screen: "All orders", not "Orders" twice. */
const SUB_FIRST: Record<string, string> = { orders: "All orders", kitchen: "Tickets", pulse: "Waiting list", inventory: "Stock", "online-orders": "All orders", frontdesk: "Desk", settings: "General" };
export const subLinksFor = (parent: Section, rows: Section[], ctx: { role: string; features?: readonly string[] | null }): SubLink[] => {
  const has = (k: string) => rows.some((r) => r.key === k);
  const own: SubLink[] = ({
    orders: [{ key: "orders-new", href: "/orders/new", label: "New order" }, { key: "orders-phone", href: "/orders/phone", label: "Phone order" }],
    inventory: [{ key: "inventory-leaks", href: "/inventory/leaks", label: "Leaks" }],
    "online-orders": ["owner", "manager"].includes(ctx.role) ? [{ key: "payouts", href: "/online-orders/payouts", label: "Payouts" }] : [],
    frontdesk: featureOpens("night-audit", ctx.features) ? [{ key: "night-audit", href: "/frontdesk/night-audit", label: "Night audit" }] : [],
    settings: [
      { key: "settings-printers", href: "/settings/printers", label: "Printers" },
      { key: "settings-screens", href: "/settings/screens", label: "Screens" },
      ...(["owner", "manager"].includes(ctx.role) && featureOpens("signage", ctx.features) ? [{ key: "settings-signage", href: "/settings/signage", label: "TV signage" }] : []),
      ...(has("rooms") ? [{ key: "settings-booking", href: "/settings/booking-page", label: "Booking page" }] : []),
      { key: "settings-storefront", href: "/settings/storefront", label: "Storefront" },
    ],
  } as Record<string, SubLink[]>)[parent.key] ?? [];
  const inside = rows.filter((r) => r.mod === parent.key).map((r) => ({ key: r.key, href: r.href, label: r.label }));
  const all = [...inside, ...own];
  return all.length ? [{ key: `${parent.key}-all`, href: parent.href, label: SUB_FIRST[parent.key] ?? parent.label }, ...all] : [];
};
/** Which of a drop-down's rows is the screen you are on: the deepest one whose path this is under. */
export const subOn = (path: string, subs: SubLink[]): string | null =>
  subs.filter((s) => path === s.href || path.startsWith(s.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.key ?? null;
