import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";

/**
 * eSewa redirects here when the customer cancels or the payment fails.
 * The order and the cart are left untouched so the customer can retry.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await params;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;

  try {
    // Only open attempts are closed; a verified callback can still settle them.
    await db.payment.updateMany({
      where: { orderId, paymentMethod: "ESEWA", status: "PENDING" },
      data: { status: "FAILED" },
    });
  } catch (error) {
    console.error("Error recording eSewa failure:", error);
  }

  const url = new URL("/payment/failed", baseUrl);
  url.searchParams.set("orderId", orderId);
  url.searchParams.set("reason", "cancelled");
  return NextResponse.redirect(url);
}
