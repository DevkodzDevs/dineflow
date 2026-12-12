/** A bill as its pay page shows it: what pay_link() returns. Never a secret. */
export type PayInfo = {
  bill_no: number; status: "unpaid" | "paid" | "void"; total: number; subtotal: number; discount: number; service: number; cgst: number; sgst: number; round_off: number;
  charges?: number; eco?: boolean;   // 0148: packing & delivery; an operator paid the GST (section 9(5))
  vat?: number;                      // 0221: the VAT on the bill's liquor (outside GST); absent before the migration
  created_at: string; paid_at: string | null; claim_ref: string | null; where: string;
  lines: { name: string; qty: number; price: number }[];
  payments: { method: string; amount: number; ref: string | null }[];
  restaurant: { name: string; address: string | null; phone: string | null; gstin: string | null; logo_url: string | null; brand_colour: string | null };
  upi: { vpa: string; payee: string } | null;
  gateway: { kind: string; key_id: string } | null;
};
