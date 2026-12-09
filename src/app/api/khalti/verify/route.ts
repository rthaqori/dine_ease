import { NextRequest, NextResponse } from "next/server";
import { settleKhaltiPayment } from "@/lib/khalti";

/**
 * Khalti sends the customer's browser back here after the payment page.
 * We never trust the query string: the payment is confirmed with Khalti's
 * lookup API and only then applied to the order (see settleKhaltiPayment).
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

  const pidx = req.nextUrl.searchParams.get("pidx");
  const orderIdParam = req.nextUrl.searchParams.get("orderId");

  if (!pidx) {
    return redirectTo("/payment/failed", {
      orderId: orderIdParam ?? undefined,
      reason: "invalid_callback",
    });
  }

  try {
    const result = await settleKhaltiPayment(pidx, orderIdParam);

    switch (result.outcome) {
      case "paid":
        return redirectTo("/payment/success", {
          orderId: result.orderId,
          transactionId: result.transactionId,
          amount: String(result.amount ?? ""),
          pidx,
        });

      case "pending":
        return redirectTo("/payment/pending", {
          orderId: result.orderId,
          pidx,
        });

      default:
        return redirectTo("/payment/failed", {
          orderId: result.orderId ?? orderIdParam ?? undefined,
          pidx,
          reason: result.reason,
        });
    }
  } catch (error) {
    console.error("Khalti callback error:", error);
    // We could not confirm the state with Khalti. Send the customer to the
    // pending page, which keeps checking, instead of claiming a failure.
    return redirectTo("/payment/pending", {
      orderId: orderIdParam ?? undefined,
      pidx,
    });
  }
}
