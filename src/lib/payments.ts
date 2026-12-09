import db from "@/lib/db";
import { Prisma } from "@/generated/client";
import { sendOrderConfirmationEmail } from "@/lib/email-service";

/**
 * Server-side helpers shared by every online payment gateway (Khalti, eSewa).
 *
 * The cart is intentionally NOT cleared when an online-payment order is
 * placed. It is cleared here, once the gateway has confirmed the payment, so
 * a cancelled / failed / abandoned payment never loses the customer's cart.
 */

export const REDEMPTION_DESCRIPTION_PREFIX = "Redeemed";

export type PaymentOutcome = "paid" | "failed" | "pending";

export interface SettleResult {
  outcome: PaymentOutcome;
  orderId?: string;
  /** Machine readable reason, forwarded to /payment/failed?reason=... */
  reason?: string;
  transactionId?: string;
  amount?: number;
}

/**
 * Mark an order as paid after the gateway confirmed the payment.
 * Idempotent: gateways may call back (or the user may refresh) more than once.
 */
export async function markOrderPaid({
  orderId,
  transactionId,
  gatewayResponse,
  paymentMethod,
}: {
  orderId: string;
  transactionId: string;
  gatewayResponse: Prisma.InputJsonValue;
  paymentMethod: "KHALTI" | "ESEWA";
}): Promise<{ alreadyPaid: boolean }> {
  const result = await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { id: true, email: true, name: true } },
        items: {
          select: {
            quantity: true,
            unitPrice: true,
            menuItemId: true,
            menuItem: { select: { name: true } },
          },
        },
      },
    });

    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }

    if (order.paymentStatus === "PAID") {
      return { alreadyPaid: true as const, order };
    }

    const updated = await tx.payment.updateMany({
      where: { orderId, transactionId },
      data: { status: "PAID", paidAt: new Date(), gatewayResponse },
    });

    if (updated.count === 0) {
      // Callback arrived before we stored the initiation (or it was lost).
      await tx.payment.create({
        data: {
          orderId,
          amount: order.finalAmount,
          paymentMethod,
          status: "PAID",
          transactionId,
          paidAt: new Date(),
          gatewayResponse,
        },
      });
    }

    await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: "PAID",
        paymentMethod,
        // Only a brand-new order moves forward; never resurrect a cancelled one.
        ...(order.status === "PENDING" && { status: "CONFIRMED" }),
      },
    });

    // Payment confirmed -> now it is safe to empty the ordered items from the
    // cart. Items the customer added afterwards are left untouched.
    await tx.cartItem.deleteMany({
      where: {
        cart: { userId: order.userId },
        menuItemId: { in: order.items.map((item) => item.menuItemId) },
      },
    });

    await tx.notification.create({
      data: {
        userId: order.userId,
        orderId,
        type: "PAYMENT_RECEIVED",
        title: "Payment Successful",
        message: `Payment of NPR ${order.finalAmount.toFixed(2)} received for order #${order.orderNumber}. Your order is confirmed.`,
      },
    });

    return { alreadyPaid: false as const, order };
  });

  if (!result.alreadyPaid) {
    const { order } = result;
    try {
      await sendOrderConfirmationEmail(
        order.user.email,
        order.user.name || "Valued Customer",
        order.orderNumber,
        order.items.map((item) => ({
          name: item.menuItem.name,
          quantity: item.quantity,
          price: item.unitPrice,
        })),
        order.finalAmount,
        order.orderType,
        order.estimatedReadyTime ?? undefined,
      );
    } catch (emailError) {
      // Never fail a verified payment because an email could not be sent.
      console.error("Failed to send order confirmation email:", emailError);
    }
  }

  return { alreadyPaid: result.alreadyPaid };
}

/**
 * Record that a payment attempt did not succeed. Never downgrades a payment
 * that has already been confirmed.
 */
export async function markPaymentFailed({
  orderId,
  transactionId,
  gatewayResponse,
}: {
  orderId: string;
  transactionId: string;
  gatewayResponse?: Prisma.InputJsonValue;
}) {
  await db.payment.updateMany({
    where: { orderId, transactionId, status: "PENDING" },
    data: {
      status: "FAILED",
      ...(gatewayResponse !== undefined && { gatewayResponse }),
    },
  });
}

/**
 * Restore loyalty points that were redeemed at checkout for an order that
 * will never be paid for / fulfilled. The redemption entry is removed so the
 * points ledger and loyalty statistics are left exactly as if it never
 * happened. Safe to call more than once.
 */
export async function restoreRedeemedPoints(
  tx: Prisma.TransactionClient,
  orderId: string,
  userId: string,
) {
  const redemption = await tx.loyaltyTransaction.findFirst({
    where: {
      orderId,
      userId,
      type: "REDEEMED",
      points: { gt: 0 },
      // Only the checkout redemption, never a points reversal entry.
      description: { startsWith: REDEMPTION_DESCRIPTION_PREFIX },
    },
  });

  if (!redemption) return 0;

  await tx.loyaltyTransaction.delete({ where: { id: redemption.id } });
  await tx.user.update({
    where: { id: userId },
    data: { loyalityPoints: { increment: redemption.points } },
  });

  return redemption.points;
}
