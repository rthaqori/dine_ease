import { NextRequest, NextResponse } from "next/server";
import { settleEsewaPayment } from "@/lib/esewa";

/**
 * eSewa redirects the customer's browser here with `?data=<base64 payload>`
 * after a successful payment. The payload is signature-checked, confirmed with
 * eSewa's status API and matched to our order before anything is marked paid.
 */
export async function GET(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  const redirectTo = (path: string, params: Record<string, string | undefined>) => {
    const url = new URL(path, baseUrl);
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
    }
    return NextResponse.redirect(url);
  };

  const encodedData = req.nextUrl.searchParams.get("data");

  if (!encodedData) {
    return redirectTo("/payment/failed", { reason: "invalid_callback" });
  }

  try {
    const result = await settleEsewaPayment(encodedData);

    if (result.outcome === "paid") {
      return redirectTo("/payment/success", {
        orderId: result.orderId,
        transactionId: result.transactionId,
        amount: String(result.amount ?? ""),
        method: "esewa",
      });
    }

    return redirectTo("/payment/failed", {
      orderId: result.orderId,
      reason: result.reason,
    });
  } catch (error) {
    console.error("eSewa callback error:", error);
    return redirectTo("/payment/failed", { reason: "server_error" });
  }
}

/** JSON variant of the same verification, for programmatic use. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const encodedData = typeof body?.encodedData === "string" ? body.encodedData : "";

    if (!encodedData) {
      return NextResponse.json(
        { success: false, message: "Missing encoded data" },
        { status: 400 },
      );
    }

    const result = await settleEsewaPayment(encodedData);

    if (result.outcome !== "paid") {
      return NextResponse.json(
        {
          success: false,
          message: result.reason || "Payment verification failed",
        },
        { status: 400 },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Payment verified successfully",
      data: result,
    });
  } catch (error) {
    console.error("Error in eSewa verify endpoint:", error);
    return NextResponse.json(
      { success: false, message: "Unable to verify the payment" },
      { status: 500 },
    );
  }
}
