import db from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/data/user";
import { sendOrderConfirmationEmail } from "@/lib/email-service";
import { calculateLoyaltyDiscount, calculateOrderTotals } from "@/lib/pricing";
import {
  REDEMPTION_DESCRIPTION_PREFIX,
  restoreRedeemedPoints,
} from "@/lib/payments";
import { reconcileOrderPayment } from "@/lib/reconcile";
import { ORDER_TYPES, PAYMENT_METHODS } from "@/types/enums";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

const placeOrderSchema = z.object({
  orderType: z.enum(ORDER_TYPES).default("DINE_IN"),
  tableNumber: z.number().int().positive().optional(),
  deliveryAddressId: optionalText(100),
  specialInstructions: optionalText(500),
  // Accepted for backwards compatibility with older clients.
  specialInstruction: optionalText(500),
  paymentMethod: z.enum(PAYMENT_METHODS).default("COD"),
  isPointsApplied: z.boolean().default(false),
});

/** Thrown inside the transaction to abort it with a client-facing error. */
class OrderError extends Error {
  constructor(
    message: string,
    public status: number,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const fail = (
  message: string,
  status: number,
  extra: Record<string, unknown> = {},
) =>
  NextResponse.json(
    { success: false, message, order: null, ...extra },
    { status },
  );

/**
 * Orders paid online stay PENDING/unpaid until the gateway confirms the
 * payment. If the customer abandoned one of them and starts a new checkout,
 * first check whether the old payment actually went through (so we never
 * cancel a paid order), then cancel what is left and give back any loyalty
 * points it had redeemed.
 */
async function supersedeAbandonedOnlineOrders(userId: string) {
  const stale = await db.order.findMany({
    where: {
      userId,
      status: "PENDING",
      paymentStatus: "PENDING",
      paymentMethod: { in: ["ESEWA", "KHALTI"] },
    },
    select: { id: true },
  });

  for (const { id } of stale) {
    try {
      const result = await reconcileOrderPayment(id);
      if (result.outcome === "paid") continue; // really paid - leave it alone
    } catch (error) {
      // We could not confirm the payment state with the gateway, so do not
      // risk cancelling an order that may have been paid.
      console.error(`Could not reconcile order ${id}:`, error);
      continue;
    }

    await db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        select: { status: true, paymentStatus: true, userId: true },
      });

      // Re-check inside the transaction: a callback may have just paid it.
      if (
        !order ||
        order.status !== "PENDING" ||
        order.paymentStatus !== "PENDING"
      ) {
        return;
      }

      await tx.order.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: "Payment was not completed",
        },
      });
      await tx.payment.updateMany({
        where: { orderId: id, status: "PENDING" },
        data: { status: "FAILED" },
      });
      await restoreRedeemedPoints(tx, id, order.userId);
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    // 1. Only signed-in customers can place orders
    const session = await getUser();

    if (!session?.id) {
      return fail("Please log in to place an order", 401);
    }

    const currentUser = await db.user.findUnique({
      where: { id: session.id },
      select: { id: true, email: true, name: true },
    });

    if (!currentUser) {
      return fail("User not found", 401);
    }

    // 2. Validate request body
    const rawBody = await request.json().catch(() => null);
    const parsed = placeOrderSchema.safeParse(rawBody ?? {});

    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message || "Invalid request", 400);
    }

    const body = parsed.data;
    const specialInstructions =
      body.specialInstructions ?? body.specialInstruction;
    const isOnlinePayment = body.paymentMethod !== "COD";

    if (body.orderType === "DINE_IN" && !body.tableNumber) {
      return fail("Table number is required for dine-in orders", 400);
    }

    if (body.orderType === "DELIVERY" && !body.deliveryAddressId) {
      return fail("Delivery address is required for delivery orders", 400);
    }

    if (body.orderType === "DINE_IN") {
      const table = await db.table.findUnique({
        where: { tableNumber: body.tableNumber! },
        select: { id: true },
      });
      if (!table) {
        return fail("Selected table does not exist", 400);
      }
    }

    if (body.orderType === "DELIVERY") {
      const address = await db.address.findFirst({
        where: {
          id: body.deliveryAddressId!,
          userId: currentUser.id,
          isArchived: false,
        },
        select: { id: true },
      });
      if (!address) {
        return fail("Delivery address not found", 404);
      }
    }

    // 3. Settle or cancel any abandoned online-payment orders first
    await supersedeAbandonedOnlineOrders(currentUser.id);

    // 4. Create the order atomically
    const order = await db.$transaction(
      async (tx) => {
        const cart = await tx.cart.findUnique({
          where: { userId: currentUser.id },
          include: { items: { include: { menuItem: true } } },
        });

        if (!cart || cart.items.length === 0) {
          throw new OrderError("Your cart is empty", 400);
        }

        const unavailableItems = cart.items
          .filter((item) => !item.menuItem.isAvailable)
          .map((item) => item.menuItem.name);

        if (unavailableItems.length > 0) {
          throw new OrderError("Some items are no longer available", 400, {
            unavailableItems,
          });
        }

        const subtotal = cart.items.reduce(
          (sum, item) => sum + item.quantity * item.menuItem.price,
          0,
        );

        // Loyalty points: calculated on the server from the real balance so
        // the amount charged always matches what the checkout summary showed.
        const dbUser = await tx.user.findUnique({
          where: { id: currentUser.id },
          select: { loyalityPoints: true },
        });

        const loyalty = calculateLoyaltyDiscount({
          subtotal,
          availablePoints: dbUser?.loyalityPoints ?? 0,
          apply: body.isPointsApplied,
        });

        const totals = calculateOrderTotals({
          subtotal,
          loyaltyDiscountAmount: loyalty.discountAmount,
        });

        const newOrder = await tx.order.create({
          data: {
            userId: currentUser.id,
            orderType: body.orderType,
            tableNumber:
              body.orderType === "DINE_IN" ? body.tableNumber : undefined,
            deliveryAddressId:
              body.orderType === "DELIVERY"
                ? body.deliveryAddressId
                : undefined,
            specialInstructions,
            status: "PENDING",
            paymentStatus: "PENDING",
            paymentMethod: body.paymentMethod,
            totalAmount: totals.subtotal,
            taxAmount: totals.vatAmount,
            discountAmount: totals.loyaltyDiscountAmount,
            finalAmount: totals.totalAmount,
            estimatedReadyTime: new Date(Date.now() + 30 * 60 * 1000),
          },
        });

        for (const cartItem of cart.items) {
          const orderItem = await tx.orderItem.create({
            data: {
              orderId: newOrder.id,
              menuItemId: cartItem.menuItemId,
              quantity: cartItem.quantity,
              unitPrice: cartItem.menuItem.price,
              totalPrice: cartItem.quantity * cartItem.menuItem.price,
            },
          });

          await tx.orderStationAssignment.create({
            data: {
              orderItemId: orderItem.id,
              station: cartItem.menuItem.preparationStation,
              status: "PENDING",
            },
          });
        }

        if (loyalty.pointsUsed > 0) {
          await tx.user.update({
            where: { id: currentUser.id },
            data: { loyalityPoints: { decrement: loyalty.pointsUsed } },
          });
          await tx.loyaltyTransaction.create({
            data: {
              userId: currentUser.id,
              points: loyalty.pointsUsed,
              type: "REDEEMED",
              orderId: newOrder.id,
              description: `${REDEMPTION_DESCRIPTION_PREFIX} ${loyalty.pointsUsed} points for Rs. ${loyalty.discountAmount} off order #${newOrder.orderNumber}`,
            },
          });
        }

        // Cash on delivery is final the moment it is placed, so the cart is
        // emptied here. Online payments keep the cart until the gateway
        // confirms the payment (see markOrderPaid), so a cancelled or failed
        // payment never costs the customer their cart.
        if (!isOnlinePayment) {
          const removed = await tx.cartItem.deleteMany({
            where: {
              cartId: cart.id,
              id: { in: cart.items.map((item) => item.id) },
            },
          });

          // Another request already consumed this cart (e.g. double submit).
          if (removed.count !== cart.items.length) {
            throw new OrderError("Your cart has already been ordered", 409);
          }

          await tx.notification.create({
            data: {
              userId: currentUser.id,
              type: "ORDER_PLACED",
              title: "Order Placed Successfully! 🎉",
              message: `Your order #${newOrder.orderNumber} has been placed successfully. You will be notified when your order is ready.`,
              orderId: newOrder.id,
              isRead: false,
            },
          });
        }

        return {
          ...newOrder,
          items: cart.items.map((item) => ({
            name: item.menuItem.name,
            quantity: item.quantity,
            price: item.menuItem.price,
            total: item.quantity * item.menuItem.price,
          })),
        };
      },
      { timeout: 15000, maxWait: 10000 },
    );

    // 5. Cash orders are confirmed immediately; online orders get their
    //    confirmation email once the payment succeeds.
    if (!isOnlinePayment && currentUser.email) {
      try {
        await sendOrderConfirmationEmail(
          currentUser.email,
          currentUser.name || "Valued Customer",
          order.orderNumber,
          order.items.map((item) => ({
            name: item.name,
            quantity: item.quantity,
            price: item.price,
          })),
          order.finalAmount,
          order.orderType,
          order.estimatedReadyTime || undefined,
        );
      } catch (emailError) {
        // Don't fail the order if the email fails
        console.error("Failed to send order confirmation email:", emailError);
      }
    }

    // 6. Respond
    return NextResponse.json(
      {
        success: true,
        message: isOnlinePayment
          ? "Order created. Complete the payment to confirm it."
          : "Order placed successfully!",
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          paymentStatus: order.paymentStatus,
          orderType: order.orderType,
          tableNumber: order.tableNumber ?? undefined,
          finalAmount: order.finalAmount,
          estimatedReadyTime: order.estimatedReadyTime,
          itemCount: order.items.length,
          items: order.items,
          createdAt: order.createdAt,
        },
        paymentInfo: {
          requiresPayment: isOnlinePayment,
          paymentMethod: body.paymentMethod,
          amount: order.finalAmount,
          initiatePayment: isOnlinePayment,
        },
        nextSteps: getNextSteps(order.orderType, body.paymentMethod),
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof OrderError) {
      return fail(error.message, error.status, error.extra);
    }

    console.error("Order placement error:", error);

    if ((error as { code?: string })?.code === "P2002") {
      return fail("Duplicate order detected. Please try again.", 409);
    }

    return fail("Failed to place order. Please try again.", 500, {
      error:
        process.env.VERCEL_ENV === "development"
          ? (error as Error)?.message
          : undefined,
    });
  }
}

function getNextSteps(orderType: string, paymentMethod: string) {
  const steps: string[] = [];

  if (paymentMethod === "COD") {
    steps.push("Payment will be collected upon pickup/delivery");
  } else {
    steps.push("Complete the payment to confirm your order");
  }

  switch (orderType) {
    case "DINE_IN":
      steps.push("Your order will be served within 30-45 minutes");
      break;
    case "TAKEAWAY":
      steps.push("Your order will be ready for pickup in 30-45 minutes");
      steps.push("Bring your order number to the counter");
      break;
    case "DELIVERY":
      steps.push("Your order will be delivered within 30-45 minutes");
      steps.push("Keep your phone handy for delivery updates");
      break;
  }

  steps.push("You can track your order status");

  return steps;
}
