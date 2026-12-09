import db from "@/lib/db";
import { Prisma } from "@/generated/client";
import {
  markOrderPaid,
  markPaymentFailed,
  type SettleResult,
} from "@/lib/payments";

const KHALTI_HOST =
  process.env.VERCEL_ENV === "production"
    ? "https://khalti.com"
    : "https://dev.khalti.com";

export const KHALTI_INITIATE_URL = `${KHALTI_HOST}/api/v2/epayment/initiate/`;
export const KHALTI_LOOKUP_URL = `${KHALTI_HOST}/api/v2/epayment/lookup/`;

export interface KhaltiLookupResponse {
  pidx: string;
  total_amount: number;
  status: string;
  transaction_id: string | null;
  fee: number;
  refunded: boolean;
  purchase_order_id?: string;
  purchase_order_name?: string;
}

/** Ask Khalti for the authoritative state of a payment. */
export async function lookupKhaltiPayment(
  pidx: string,
): Promise<KhaltiLookupResponse> {
  const secretKey = process.env.KHALTI_SECRET_KEY;
  if (!secretKey) {
    throw new Error("KHALTI_SECRET_KEY is not configured");
  }

  const response = await fetch(KHALTI_LOOKUP_URL, {
    method: "POST",
    headers: {
      Authorization: `Key ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ pidx }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    throw new Error(
      data?.detail || `Khalti lookup failed (${response.status})`,
    );
  }

  return data as KhaltiLookupResponse;
}

/**
 * Verify a Khalti payment with Khalti itself and apply the result to our
 * database. This is the only place where a Khalti payment becomes PAID.
 */
export async function settleKhaltiPayment(
  pidx: string,
  fallbackOrderId?: string | null,
): Promise<SettleResult> {
  // Prefer the order we stored when the payment was initiated over anything
  // that came back in a URL.
  const payment = await db.payment.findUnique({
    where: { transactionId: pidx },
    select: { orderId: true },
  });

  const lookup = await lookupKhaltiPayment(pidx);
  const orderId =
    payment?.orderId ??
    lookup.purchase_order_id ??
    fallbackOrderId ??
    undefined;

  if (!orderId) {
    return { outcome: "failed", reason: "missing_order_id" };
  }

  if (lookup.purchase_order_id && lookup.purchase_order_id !== orderId) {
    return { outcome: "failed", orderId, reason: "order_mismatch" };
  }

  const gatewayResponse = lookup as unknown as Prisma.InputJsonValue;
  const amount = lookup.total_amount / 100;

  switch (lookup.status) {
    case "Completed": {
      const order = await db.order.findUnique({
        where: { id: orderId },
        select: { finalAmount: true },
      });

      if (!order) {
        return { outcome: "failed", orderId, reason: "order_not_found" };
      }

      // Never trust a "Completed" payment for a different amount.
      if (Math.round(order.finalAmount * 100) !== lookup.total_amount) {
        await markPaymentFailed({
          orderId,
          transactionId: pidx,
          gatewayResponse,
        });
        return { outcome: "failed", orderId, reason: "amount_mismatch" };
      }

      await markOrderPaid({
        orderId,
        transactionId: pidx,
        gatewayResponse,
        paymentMethod: "KHALTI",
      });

      return {
        outcome: "paid",
        orderId,
        amount,
        transactionId: lookup.transaction_id ?? pidx,
      };
    }

    case "Pending":
    case "Initiated":
      return { outcome: "pending", orderId, amount };

    case "User canceled":
    case "Cancelled":
      await markPaymentFailed({
        orderId,
        transactionId: pidx,
        gatewayResponse,
      });
      return { outcome: "failed", orderId, reason: "cancelled" };

    case "Expired":
      await markPaymentFailed({
        orderId,
        transactionId: pidx,
        gatewayResponse,
      });
      return { outcome: "failed", orderId, reason: "expired" };

    default:
      await markPaymentFailed({
        orderId,
        transactionId: pidx,
        gatewayResponse,
      });
      return { outcome: "failed", orderId, reason: "failed" };
  }
}
