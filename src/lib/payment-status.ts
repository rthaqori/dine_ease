import { NextResponse } from "next/server";
import db from "@/lib/db";
import { getUser } from "@/data/user";
import { reconcileOrderPayment } from "@/lib/reconcile";

export type PaymentStatusValue = "PENDING" | "SUCCESS" | "FAILED";

export interface PaymentStatusData {
  orderId: string;
  orderNumber: string;
  amount: number;
  paymentMethod: string;
  transactionId?: string;
  initiatedAt: string;
  expiresAt?: string;
  status: PaymentStatusValue;
  errorCode?: string;
  /** Where the customer can go to pay again (unpaid orders only). */
  retryUrl?: string;
}

const clean = (value: string | null) =>
  value && value !== "null" && value !== "undefined" ? value : null;

/**
 * Shared implementation of /api/payment/status and /api/payment/verify:
 * re-checks the payment with the gateway (when we can) and reports where the
 * order's payment stands. Only the order's owner or staff may ask.
 */
export async function handlePaymentStatusRequest(url: URL) {
  const session = await getUser();
  if (!session?.id) {
    return NextResponse.json(
      { success: false, message: "Please log in to continue" },
      { status: 401 },
    );
  }

  const pidx = clean(url.searchParams.get("pidx"));
  let orderId = clean(url.searchParams.get("orderId"));

  if (!orderId && pidx) {
    const payment = await db.payment.findUnique({
      where: { transactionId: pidx },
      select: { orderId: true },
    });
    orderId = payment?.orderId ?? null;
  }

  if (!orderId) {
    return NextResponse.json(
      { success: false, message: "Order not found" },
      { status: 404 },
    );
  }

  const owned = await db.order.findUnique({
    where: { id: orderId },
    select: { userId: true },
  });

  // Same answer for "missing" and "not yours".
  if (!owned || (owned.userId !== session.id && session.role === "USER")) {
    return NextResponse.json(
      { success: false, message: "Order not found" },
      { status: 404 },
    );
  }

  let reason: string | undefined;
  try {
    const result = await reconcileOrderPayment(orderId);
    reason = result.reason;
  } catch (error) {
    // Gateway unreachable: fall back to what our database knows.
    console.error("Payment reconciliation failed:", error);
  }

  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderNumber: true,
      finalAmount: true,
      paymentMethod: true,
      paymentStatus: true,
      payments: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  if (!order) {
    return NextResponse.json(
      { success: false, message: "Order not found" },
      { status: 404 },
    );
  }

  const latest = order.payments[0];
  const gateway = latest?.gatewayResponse as { expires_at?: string } | null;

  let status: PaymentStatusValue = "PENDING";
  if (order.paymentStatus === "PAID") status = "SUCCESS";
  else if (latest?.status === "FAILED") status = "FAILED";

  const data: PaymentStatusData = {
    orderId: order.id,
    orderNumber: order.orderNumber,
    amount: order.finalAmount,
    paymentMethod: order.paymentMethod ?? latest?.paymentMethod ?? "UNKNOWN",
    transactionId: latest?.transactionId ?? undefined,
    initiatedAt: (latest?.createdAt ?? new Date()).toISOString(),
    expiresAt: gateway?.expires_at,
    status,
    errorCode: status === "FAILED" ? reason : undefined,
    retryUrl:
      status === "SUCCESS" ? undefined : `/payment?orderId=${order.id}`,
  };

  return NextResponse.json({ success: true, data });
}
