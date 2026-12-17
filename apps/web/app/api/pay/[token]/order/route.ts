import { NextResponse } from "next/server";
import { gatewayFor, razorpay, paise, dueOf } from "@/lib/razorpay";
import { allow } from "@/lib/ratelimit";

/** Creates the Razorpay order for one bill, so the amount is fixed server-side before the checkout opens. */
export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // 2026-11-29: ten checkouts a bill in ten minutes — each makes an order on the property's Razorpay account
  if (!allow(`payorder:${token}`, 10, 10 * 60_000)) return NextResponse.json({ error: "Too many tries. Wait a moment." }, { status: 429 });
  const g = await gatewayFor(token);
  if ("error" in g) return NextResponse.json({ error: g.error }, { status: g.status });
  const gw = g.gw;
  if (gw.status === "paid") return NextResponse.json({ error: "This bill is already paid." }, { status: 409 });
  if (gw.status !== "unpaid") return NextResponse.json({ error: "This bill is not open for payment." }, { status: 409 });
  const billNo = `BILL-${String(gw.bill_no).padStart(4, "0")}`;
  try {
    const o = await razorpay<{ id: string; amount: number }>(gw, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount: paise(dueOf(gw)), currency: "INR", receipt: billNo, notes: { pay_token: token, bill_no: billNo } }),
    });
    return NextResponse.json({ order_id: o.id, amount: o.amount, key_id: gw.key_id, name: gw.name, description: billNo });
  } catch (e) {
    console.error("pay order", (e as Error).message);   // the reason stays in the server log, not on a guest's screen
    return NextResponse.json({ error: "The card payment could not start. Try again, or pay at the counter." }, { status: 502 });
  }
}
