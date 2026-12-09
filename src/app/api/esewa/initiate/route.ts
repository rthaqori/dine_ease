import { NextResponse } from "next/server";
import crypto from "crypto";
import db from "@/lib/db";
import { getUser } from "@/data/user";
import {
  formatEsewaAmount,
  getEsewaConfig,
  getEsewaPaymentHash,
} from "@/lib/esewa";

const errorResponse = (message: string, status: number) =>
  NextResponse.json({ success: false, message }, { status });

/**
 * Prepare an eSewa payment for an existing order.
 *
 * The amount comes from the order in our database (never from the browser),
 * and the signature is generated here so the secret key stays on the server.
 */
export async function POST(req: Request) {
  try {
    const session = await getUser();
    if (!session?.id) {
      return errorResponse("Please log in to continue", 401);
    }

    const body = await req.json().catch(() => null);
    const orderId = typeof body?.orderId === "string" ? body.orderId : "";

    if (!orderId) {
      return errorResponse("Order ID missing", 400);
    }

    const order = await db.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        userId: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        finalAmount: true,
      },
    });

    if (!order || order.userId !== session.id) {
      return errorResponse("Order not found", 404);
    }

    if (order.paymentStatus === "PAID") {
      return errorResponse("Order already paid", 400);
    }

    if (order.status === "CANCELLED" || order.status === "COMPLETED") {
      return errorResponse(`Order is ${order.status.toLowerCase()}`, 400);
    }

    if (order.paymentMethod === "COD") {
      return errorResponse("This order is paid on delivery", 400);
    }

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!baseUrl) {
      console.error("NEXT_PUBLIC_APP_URL is not configured");
      return errorResponse("Online payment is not available right now", 500);
    }

    const { productCode, formUrl } = getEsewaConfig();
    const totalAmount = formatEsewaAmount(order.finalAmount);
    const transactionUuid = crypto.randomUUID();

    const { signature, signed_field_names } = await getEsewaPaymentHash({
      amount: Number(totalAmount),
      transaction_uuid: transactionUuid,
    });

    // One open attempt per order: older unfinished attempts are closed. A
    // verified callback can still settle them, so a late payment is never lost.
    await db.$transaction([
      db.payment.updateMany({
        where: { orderId, paymentMethod: "ESEWA", status: "PENDING" },
        data: { status: "FAILED" },
      }),
      db.payment.create({
        data: {
          orderId,
          amount: order.finalAmount,
          paymentMethod: "ESEWA",
          status: "PENDING",
          transactionId: transactionUuid,
        },
      }),
      db.order.update({
        where: { id: orderId },
        data: { paymentMethod: "ESEWA" },
      }),
    ]);

    return NextResponse.json({
      success: true,
      formUrl,
      fields: {
        amount: totalAmount,
        tax_amount: "0",
        total_amount: totalAmount,
        transaction_uuid: transactionUuid,
        product_code: productCode,
        product_service_charge: "0",
        product_delivery_charge: "0",
        // eSewa appends ?data=... itself, so these URLs carry no query string.
        success_url: `${baseUrl}/api/esewa/verify`,
        failure_url: `${baseUrl}/api/esewa/failure/${orderId}`,
        signed_field_names,
        signature,
      },
    });
  } catch (error) {
    console.error("Error initiating eSewa payment:", error);
    return errorResponse("Unable to start the payment. Please try again.", 500);
  }
}
