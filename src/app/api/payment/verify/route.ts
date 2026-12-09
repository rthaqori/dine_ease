import { NextRequest } from "next/server";
import { handlePaymentStatusRequest } from "@/lib/payment-status";

// GET /api/payment/verify?orderId=...  or  ?pidx=...
export async function GET(req: NextRequest) {
  return handlePaymentStatusRequest(req.nextUrl);
}
