import db from "@/lib/db";
import { Prisma } from "@/generated/client";
import { settleKhaltiPayment } from "@/lib/khalti";
import { checkEsewaTransactionStatus } from "@/lib/esewa";
import { markOrderPaid, type SettleResult } from "@/lib/payments";

/**
 * Ask the payment gateways what really happened to an order's open payment
 * attempts and bring our database in line. Safe to call repeatedly (it backs
 * the payment-status polling endpoints and abandoned-order clean-up).
 */
export async function reconcileOrderPayment(
  orderId: string,
): Promise<SettleResult> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      paymentStatus: true,
      finalAmount: true,
      payments: {
        where: { status: "PENDING", transactionId: { not: null } },
        orderBy: { createdAt: "desc" },
        select: { transactionId: true, paymentMethod: true },
      },
    },
  });

  if (!order) {
    return { outcome: "failed", orderId, reason: "order_not_found" };
  }

  if (order.paymentStatus === "PAID") {
    return { outcome: "paid", orderId };
  }

  let sawPending = false;

  for (const payment of order.payments) {
    if (!payment.transactionId) continue;

    if (payment.paymentMethod === "KHALTI") {
      const result = await settleKhaltiPayment(payment.transactionId, orderId);
      if (result.outcome === "paid") return result;
      if (result.outcome === "pending") sawPending = true;
      continue;
    }

    if (payment.paymentMethod === "ESEWA") {
      const { status, raw } = await checkEsewaTransactionStatus({
        transactionUuid: payment.transactionId,
        totalAmount: order.finalAmount,
      });

      if (status === "COMPLETE") {
        await markOrderPaid({
          orderId,
          transactionId: payment.transactionId,
          gatewayResponse: raw as Prisma.InputJsonValue,
          paymentMethod: "ESEWA",
        });
        return {
          outcome: "paid",
          orderId,
          amount: order.finalAmount,
          transactionId: String(raw.ref_id ?? payment.transactionId),
        };
      }

      // NOT_FOUND / PENDING / AMBIGUOUS: the customer may still be on eSewa.
      sawPending = true;
    }
  }

  if (sawPending) return { outcome: "pending", orderId };

  const failedAttempts = await db.payment.count({
    where: { orderId, status: "FAILED" },
  });

  return failedAttempts > 0
    ? { outcome: "failed", orderId, reason: "failed" }
    : { outcome: "pending", orderId };
}
