import { z } from "zod";
import { ORDER_TYPES, PAYMENT_METHODS, ROLES, UNITS } from "./constants";
import { LIQUOR_KINDS } from "./liquor";

export const menuItemSchema = z.object({
  name: z.string().min(1).max(80),
  category_id: z.guid().nullable().optional(),
  price: z.coerce.number().min(0),
  is_veg: z.coerce.boolean().default(true),
  is_available: z.coerce.boolean().default(true),
  prep_minutes: z.coerce.number().int().min(0).max(240).default(15),
  description: z.string().max(300).optional().nullable(),
  /** a dish made of other dishes, sold at one price; its parts are kept in combo_items */
  is_combo: z.coerce.boolean().default(false),
  /** kitchen station this dish routes to; empty means its category's station */
  station: z.string().max(40).optional().nullable(),
});

export const ingredientSchema = z.object({
  name: z.string().min(1).max(80),
  unit: z.enum(UNITS),
  reorder_level: z.coerce.number().min(0).default(0),
  cost_per_unit: z.coerce.number().min(0).default(0),
  barcode: z.string().max(64).optional().nullable(),
  category: z.string().max(30).optional().nullable(),
  brand: z.string().max(60).optional().nullable(),
  pack_qty: z.coerce.number().min(0).optional().nullable(),
  /** 0220: a bottle's kind of liquor (none = not liquor) and the price of one full pack (pack_qty of it) */
  liquor_kind: z.enum(LIQUOR_KINDS).optional().nullable(),
  pack_cost: z.coerce.number().min(0).optional().nullable(),
});
export const labourerSchema = z.object({
  full_name: z.string().min(1).max(80), phone: z.string().max(20).optional().nullable(), skill: z.string().max(40).optional().nullable(),
  daily_wage: z.coerce.number().min(0).default(0), id_type: z.string().max(30).optional().nullable(), id_last4: z.string().max(4).optional().nullable(),
  address: z.string().max(200).optional().nullable(), emergency_contact: z.string().max(60).optional().nullable(), notes: z.string().max(300).optional().nullable(),
  joined_on: z.string().optional(),
});
/** What the vision model must return for a photo scan. */
export const scanResultSchema = z.object({
  kind: z.enum(["ingredient", "dish", "room", "labour", "product", "unknown"]),
  name: z.string().max(80),
  confidence: z.number().min(0).max(1).default(0.5),
  unit: z.enum(UNITS).optional(),
  estimated_qty: z.number().min(0).optional(),
  category: z.string().max(30).optional(),
  brand: z.string().max(60).optional(),
  barcode: z.string().max(64).optional(),
  price_estimate_inr: z.number().min(0).optional(),
  is_veg: z.boolean().optional(),
  description: z.string().max(200).optional(),
  room_number: z.string().max(10).optional(),
  labour: z.object({ full_name: z.string().optional(), phone: z.string().optional(), id_type: z.string().optional(), id_last4: z.string().optional(), skill: z.string().optional(), address: z.string().optional() }).optional(),
  notes: z.string().max(200).optional(),
});
export type ScanResult = z.infer<typeof scanResultSchema>;

export const stockMoveSchema = z.object({
  ingredient_id: z.guid(),
  qty: z.coerce.number().positive(),
  reason: z.enum(["purchase", "wastage", "adjustment", "opening"]),
  note: z.string().max(200).optional(),
  sub_reason: z.string().max(30).optional(),   // for wastage: why
});

const dishLine = z.object({
  menu_item_id: z.guid(), qty: z.number().int().positive(), notes: z.string().max(120).optional(),
  variant_id: z.guid().nullable().optional(),          // the size or style it is sold in
  addon_ids: z.array(z.guid()).max(20).optional(),      // extras picked from the dish's groups
  course: z.number().int().min(1).max(9).optional(),             // 1 goes now; later courses are held until fired
});
/** Manual billing (0198): a line typed by hand — a name and a price. The database decides whether this person may (the owner's
 *  switch; owner, manager or cashier) and checks the same limits; these only stop a typo before the round trip. */
export const manualLine = z.object({
  manual: z.literal(true),
  name: z.string().trim().min(1, "Give the item a name").max(80, "An item name is at most 80 letters"),
  price: z.number().positive("Give it a price above ₹0").max(100000, "A typed price is at most ₹1,00,000"),
  qty: z.number().int().min(1).max(999), notes: z.string().max(120).optional(),
  course: z.number().int().min(1).max(9).optional(),
});
const orderBase = {
  type: z.enum(ORDER_TYPES),
  promise: z.boolean().optional(),   // the guest took the on-time promise
  table_id: z.guid().nullable().optional(),
  customer_name: z.string().max(80).optional().nullable(),
  customer_phone: z.string().max(20).optional().nullable(),
  note: z.string().max(200).optional().nullable(),   // one request for the whole ticket, e.g. "all mild"
};
/** The till's order: menu dishes, and — with manual billing on — typed lines. */
export const newOrderSchema = z.object({ ...orderBase, items: z.array(z.union([manualLine, dishLine])).min(1) });
/** Menu dishes only — for anything a guest's hand is on (the kiosk). */
export const dishOrderSchema = z.object({ ...orderBase, items: z.array(dishLine).min(1) });

export const paymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  amount: z.coerce.number().positive(),
  ref: z.string().max(80).optional(),
});

export const inviteSchema = z.object({ role: z.enum(ROLES).exclude(["owner"]) });

export const bookingSchema = z.object({
  // 2026-11-04, the owner: name, mobile, email, ID type and ID last 4 are all required for a booking
  guest: z.object({ id: z.guid().optional().or(z.literal("")), full_name: z.string().trim().min(1, "Add the guest's name").max(80),
    phone: z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"), email: z.string().trim().email("Enter the guest's email").max(120),
    id_type: z.string().min(1, "Choose the ID type").max(30), id_last4: z.string().regex(/^[A-Za-z0-9]{4}$/, "Enter the last 4 of the ID"), address: z.string().max(200).optional() }),
  room_id: z.guid(),
  check_in: z.string(), check_out: z.string(),
  adults: z.coerce.number().int().min(1).max(10).default(2),
  children: z.coerce.number().int().min(0).max(10).default(0),
  rate: z.coerce.number().min(0),
  advance: z.coerce.number().min(0).default(0),
  /** how the advance was paid (0210) — a cash advance is in the drawer from that moment */
  advance_method: z.enum(["cash", "upi", "card", "other"]).default("cash"),
  source: z.string().max(30).default("walk_in"),
  notes: z.string().max(300).optional(),
});
