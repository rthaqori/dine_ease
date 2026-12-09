import crypto from "crypto";
import db from "@/lib/db";
import { Prisma } from "@/generated/client";
import {
  markOrderPaid,
  markPaymentFailed,
  type SettleResult,
} from "@/lib/payments";
import { roundToTwo } from "@/lib/pricing";
import {
  EsewaPaymentHashParams,
  EsewaPaymentHashResponse,
  DecodedData,
  VerifyPaymentResponse,
} from "@/types/esewa";

const isProduction = process.env.VERCEL_ENV === "production";

/**
 * eSewa's published sandbox credentials. They are only used as a convenience
 * fallback outside production; production must configure real values.
 */
const SANDBOX = {
  productCode: "EPAYTEST",
  secretKey: "8gBm/:&EnhH.1/q",
  formUrl: "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
  gatewayUrl: "https://rc.esewa.com.np",
};

function requireConfig(
  value: string | undefined,
  fallback: string,
  name: string,
): string {
  const resolved = value || (isProduction ? undefined : fallback);
  if (!resolved) {
    throw new Error(`${name} is not defined`);
  }
  return resolved;
}

export const getEsewaConfig = () => ({
  productCode: requireConfig(
    process.env.NEXT_PUBLIC_ESEWA_PRODUCT_CODE,
    SANDBOX.productCode,
    "NEXT_PUBLIC_ESEWA_PRODUCT_CODE",
  ),
  secretKey: requireConfig(
    process.env.ESEWA_SECRET_KEY,
    SANDBOX.secretKey,
    "ESEWA_SECRET_KEY",
  ),
  /** URL the browser form is POSTed to. */
  formUrl: requireConfig(
    process.env.ESEWA_FORM_URL,
    SANDBOX.formUrl,
    "ESEWA_FORM_URL",
  ),
  /** Base URL of the server-to-server status API. */
  gatewayUrl: requireConfig(
    process.env.NEXT_PUBLIC_ESEWA_GATEWAY_URL,
    SANDBOX.gatewayUrl,
    "NEXT_PUBLIC_ESEWA_GATEWAY_URL",
  ),
});

const hmac = (data: string, secretKey: string) =>
  crypto.createHmac("sha256", secretKey).update(data).digest("base64");

/** eSewa sends amounts such as "1,130.5"; normalise to a plain number. */
const parseAmount = (value: string | number): number =>
  typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));

/** Amount exactly as it is signed and posted to eSewa. */
export const formatEsewaAmount = (amount: number): string =>
  String(roundToTwo(amount));

/**
 * Generates the HMAC-SHA256 signature for an outgoing eSewa payment.
 * Server-side only: the secret key must never reach the browser.
 */
export const getEsewaPaymentHash = async ({
  amount,
  transaction_uuid,
}: EsewaPaymentHashParams): Promise<EsewaPaymentHashResponse> => {
  const { productCode, secretKey } = getEsewaConfig();

  return {
    signature: hmac(
      `total_amount=${amount},transaction_uuid=${transaction_uuid},product_code=${productCode}`,
      secretKey,
    ),
    signed_field_names: "total_amount,transaction_uuid,product_code",
  };
};

/**
 * Verifies the base64 payload eSewa appends to the success URL, then confirms
 * the transaction with eSewa's status API.
 */
export const verifyEsewaPayment = async (
  encodedData: string,
): Promise<VerifyPaymentResponse> => {
  try {
    const decodedData: DecodedData = JSON.parse(
      Buffer.from(encodedData, "base64").toString(),
    );

    const { productCode, secretKey, gatewayUrl } = getEsewaConfig();

    // The response is signed over the fields it lists in signed_field_names,
    // in that order, using the values exactly as received.
    const fieldNames = String(decodedData.signed_field_names).split(",");
    const record = decodedData as unknown as Record<string, unknown>;
    const signedPayload = fieldNames
      .map((name) => `${name}=${record[name]}`)
      .join(",");

    const expected = hmac(signedPayload, secretKey);
    const received = Buffer.from(String(decodedData.signature));
    const computed = Buffer.from(expected);

    if (
      received.length !== computed.length ||
      !crypto.timingSafeEqual(received, computed)
    ) {
      return {
        success: false,
        message: "Invalid Info - Signature mismatch",
        decodedData,
      };
    }

    const totalAmount = parseAmount(decodedData.total_amount);
    const statusUrl =
      `${gatewayUrl}/api/epay/transaction/status/` +
      `?product_code=${encodeURIComponent(productCode)}` +
      `&total_amount=${encodeURIComponent(String(totalAmount))}` +
      `&transaction_uuid=${encodeURIComponent(decodedData.transaction_uuid)}`;

    const response = await fetch(statusUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(
        `eSewa verification API responded with status: ${response.status}`,
      );
    }

    const responseData = await response.json();

    if (
      responseData.status !== "COMPLETE" ||
      responseData.transaction_uuid !== decodedData.transaction_uuid ||
      parseAmount(responseData.total_amount) !== totalAmount
    ) {
      return {
        success: false,
        message: "Invalid Info - Response data mismatch",
        response: responseData,
        decodedData,
      };
    }

    return {
      success: true,
      message: "Payment verified successfully",
      response: responseData,
      decodedData,
    };
  } catch (error) {
    console.error("Error verifying eSewa payment:", error);
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "An unexpected error occurred",
    };
  }
};

/**
 * Verify an eSewa callback and apply the result to our database. This is the
 * only place where an eSewa payment becomes PAID.
 */
export async function settleEsewaPayment(
  encodedData: string,
): Promise<SettleResult> {
  const verification = await verifyEsewaPayment(encodedData);
  const decoded = verification.decodedData;

  if (!decoded?.transaction_uuid) {
    return { outcome: "failed", reason: "invalid_callback" };
  }

  const payment = await db.payment.findUnique({
    where: { transactionId: decoded.transaction_uuid },
    select: { orderId: true, order: { select: { finalAmount: true } } },
  });

  if (!payment) {
    return { outcome: "failed", reason: "payment_not_found" };
  }

  const { orderId } = payment;
  const gatewayResponse = (verification.response ??
    decoded) as unknown as Prisma.InputJsonValue;

  if (!verification.success) {
    await markPaymentFailed({
      orderId,
      transactionId: decoded.transaction_uuid,
      gatewayResponse,
    });
    return { outcome: "failed", orderId, reason: "verification_failed" };
  }

  const paidAmount = parseAmount(decoded.total_amount);

  // Never trust a "COMPLETE" payment for a different amount than the order.
  if (roundToTwo(paidAmount) !== roundToTwo(payment.order.finalAmount)) {
    await markPaymentFailed({
      orderId,
      transactionId: decoded.transaction_uuid,
      gatewayResponse,
    });
    return { outcome: "failed", orderId, reason: "amount_mismatch" };
  }

  await markOrderPaid({
    orderId,
    transactionId: decoded.transaction_uuid,
    gatewayResponse,
    paymentMethod: "ESEWA",
  });

  return {
    outcome: "paid",
    orderId,
    amount: paidAmount,
    transactionId: decoded.transaction_code,
  };
}

/**
 * Ask eSewa directly for the state of a transaction we initiated. Used to
 * reconcile payments whose browser callback never reached us.
 * Possible statuses: COMPLETE, PENDING, FULL_REFUND, PARTIAL_REFUND,
 * AMBIGUOUS, NOT_FOUND, CANCELED.
 */
export async function checkEsewaTransactionStatus({
  transactionUuid,
  totalAmount,
}: {
  transactionUuid: string;
  totalAmount: number;
}): Promise<{ status: string; raw: Record<string, unknown> }> {
  const { productCode, gatewayUrl } = getEsewaConfig();

  const url =
    `${gatewayUrl}/api/epay/transaction/status/` +
    `?product_code=${encodeURIComponent(productCode)}` +
    `&total_amount=${encodeURIComponent(formatEsewaAmount(totalAmount))}` +
    `&transaction_uuid=${encodeURIComponent(transactionUuid)}`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`eSewa status API responded with ${response.status}`);
  }

  const raw = (await response.json()) as Record<string, unknown>;
  return { status: String(raw.status ?? "UNKNOWN"), raw };
}
