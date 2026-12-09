import db from "@/lib/db";
import { Prisma } from "@/generated/client";
import { getUser } from "@/data/user";
import { KHALTI_INITIATE_URL } from "@/lib/khalti";
import { NextResponse } from "next/server";

const MIN_AMOUNT_PAISA = 1000; // Khalti minimum: Rs. 10

const errorResponse = (
  detail: string,
  status: number,
  error_key = "validation_error",
) => NextResponse.json({ success: false, error_key, detail }, { status });

export async function POST(req: Request) {
  try {
    // 1. Authenticate and validate input
    const session = await getUser();
    if (!session?.id) {
      return errorResponse("Please log in to continue", 401, "unauthorized");
    }

    const body = await req.json().catch(() => null);
    const orderId = typeof body?.orderId === "string" ? body.orderId : "";

    if (!orderId) {
      return errorResponse("Order ID missing", 400);
    }

    // 2. Load the order and make sure it can be paid
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: {
        user: true,
        items: { include: { menuItem: true } },
      },
    });

    // Same response for "missing" and "not yours" so ids can't be probed.
    if (!order || order.userId !== session.id) {
      return errorResponse("Order not found", 404, "not_found");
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

    const secretKey = process.env.KHALTI_SECRET_KEY;
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!secretKey || !baseUrl) {
      console.error("Khalti is not configured (KHALTI_SECRET_KEY / NEXT_PUBLIC_APP_URL)");
      return errorResponse(
        "Online payment is not available right now",
        500,
        "configuration_error",
      );
    }

    // 3. Reuse a payment link that is still valid instead of creating a new one
    const openPayment = await db.payment.findFirst({
      where: {
        orderId,
        paymentMethod: "KHALTI",
        status: "PENDING",
        transactionId: { not: null },
      },
      orderBy: { createdAt: "desc" },
    });

    const openGateway = openPayment?.gatewayResponse as {
      payment_url?: string;
      expires_at?: string;
      expires_in?: number;
    } | null;

    if (
      openPayment?.transactionId &&
      openGateway?.payment_url &&
      openGateway.expires_at &&
      new Date(openGateway.expires_at).getTime() > Date.now() + 60_000
    ) {
      return NextResponse.json({
        success: true,
        pidx: openPayment.transactionId,
        payment_url: openGateway.payment_url,
        expires_at: openGateway.expires_at,
        expires_in: openGateway.expires_in ?? 0,
        order_id: order.id,
        order_number: order.orderNumber,
      });
    }

    // 4. Build the Khalti request (amounts are in paisa)
    const amountInPaisa = Math.round(order.finalAmount * 100);

    if (amountInPaisa < MIN_AMOUNT_PAISA) {
      return errorResponse("Amount must be at least NPR 10", 400);
    }

    const amountBreakdown = [
      { label: "Subtotal", amount: Math.round(order.totalAmount * 100) },
      { label: "Tax", amount: Math.round(order.taxAmount * 100) },
    ];

    if (order.discountAmount > 0) {
      amountBreakdown.push({
        label: "Discount",
        amount: -Math.round(order.discountAmount * 100),
      });
    }

    const khaltiPayload = {
      return_url: `${baseUrl}/api/khalti/verify?orderId=${order.id}`,
      website_url: baseUrl,
      amount: amountInPaisa,
      purchase_order_id: order.id,
      purchase_order_name: `Order #${order.orderNumber}`,
      customer_info: {
        name: order.user.name || "Customer",
        email: order.user.email,
        phone: order.user.phone || "",
      },
      amount_breakdown: amountBreakdown,
      product_details: order.items.map((item) => ({
        identity: item.menuItemId,
        name: item.menuItem.name,
        quantity: item.quantity,
        unit_price: Math.round(item.unitPrice * 100),
        total_price: Math.round(item.totalPrice * 100),
      })),
      merchant_extra: {
        tableNumber: order.tableNumber,
        orderType: order.orderType,
        itemCount: order.items.length,
        specialInstructions: order.specialInstructions,
      },
    };

    // 5. Call Khalti
    const response = await fetch(KHALTI_INITIATE_URL, {
      method: "POST",
      headers: {
        Authorization: `Key ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(khaltiPayload),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || !data?.pidx) {
      console.error("Khalti initiation failed:", response.status, data);
      return NextResponse.json(
        {
          success: false,
          error_key: data?.error_key || "api_error",
          detail: data?.detail || "Khalti could not start the payment",
        },
        { status: response.ok ? 502 : response.status },
      );
    }

    // 6. Remember the attempt and make sure the order shows Khalti
    await db.$transaction([
      db.payment.create({
        data: {
          orderId: order.id,
          amount: order.finalAmount,
          paymentMethod: "KHALTI",
          status: "PENDING",
          transactionId: data.pidx,
          gatewayResponse: data as Prisma.InputJsonValue,
        },
      }),
      db.order.update({
        where: { id: order.id },
        data: { paymentMethod: "KHALTI" },
      }),
    ]);

    return NextResponse.json({
      success: true,
      pidx: data.pidx,
      payment_url: data.payment_url,
      expires_at: data.expires_at,
      expires_in: data.expires_in,
      order_id: order.id,
      order_number: order.orderNumber,
    });
  } catch (error) {
    console.error("Khalti initiation error:", error);
    return errorResponse(
      "Unable to start the payment. Please try again.",
      500,
      "server_error",
    );
  }
}
