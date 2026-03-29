// // app/api/orders/place/route.ts
// import db from "@/lib/db";
// import { NextRequest, NextResponse } from "next/server";
// import { cookies } from "next/headers";
// import { getUser } from "@/data/user";
// import { CartItem } from "@/types/cart";
// import { NotificationType, PreparationStation } from "@/types/enums";

// interface PlaceOrderRequest {
//   orderType?: "DINE_IN" | "TAKEAWAY" | "DELIVERY";
//   tableNumber?: number;
//   deliveryAddressId?: string;
//   specialInstruction: string;
//   paymentMethod?: "COD" | "ESEWA" | "KHALTI";
// }

// interface NotificationData {
//   userId: string;
//   type: NotificationType;
//   title: string;
//   message: string;
//   orderId?: string;
// }

// export async function POST(request: NextRequest) {
//   try {
//     // 1. Get user/session
//     const user = await getUser();
//     const cookieStore = await cookies();
//     const sessionId = cookieStore.get("cart_session_id")?.value;

//     if (!user?.id && !sessionId) {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "Authentication required to place an order",
//           order: null,
//         },
//         { status: 401 },
//       );
//     }

//     // 2. Parse request body
//     const body: PlaceOrderRequest = await request.json();

//     // Basic validation based on order type
//     if (body.orderType === "DINE_IN" && !body.tableNumber) {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "Table number is required for dine-in orders",
//           order: null,
//         },
//         { status: 400 },
//       );
//     }

//     if (body.orderType === "DELIVERY" && !body.deliveryAddressId) {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "Delivery address is required for delivery orders",
//           order: null,
//         },
//         { status: 400 },
//       );
//     }

//     // 3. Get cart with items
//     let cart;

//     if (user?.id) {
//       cart = await db.cart.findUnique({
//         where: { userId: user.id },
//         include: {
//           items: {
//             include: {
//               menuItem: true,
//             },
//           },
//         },
//       });
//     } else if (sessionId) {
//       cart = await db.cart.findUnique({
//         where: { sessionId },
//         include: {
//           items: {
//             include: {
//               menuItem: true,
//             },
//           },
//         },
//       });
//     }

//     // 4. Check cart exists and has items
//     if (!cart || cart.items.length === 0) {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "Your cart is empty",
//           order: null,
//         },
//         { status: 400 },
//       );
//     }

//     // 5. Validate item availability
//     const unavailableItems = cart.items
//       .filter((item) => !item.menuItem.isAvailable)
//       .map((item) => item.menuItem.name);

//     if (unavailableItems.length > 0) {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "Some items are no longer available",
//           unavailableItems,
//           order: null,
//         },
//         { status: 400 },
//       );
//     }

//     // 6. Calculate totals
//     const subtotal = cart.items.reduce(
//       (sum, item) => sum + item.quantity * item.menuItem.price,
//       0,
//     );

//     const TAX_RATE = 0.13;
//     const taxAmount = subtotal * TAX_RATE;
//     const discountAmount = 0;
//     const finalAmount = subtotal + taxAmount - discountAmount;

//     // 7. Determine user ID
//     const userId = user?.id || "guest";

//     // 8. Create order in transaction with notifications
//     const result = await db.$transaction(async (tx) => {
//       // Create the order
//       const newOrder = await tx.order.create({
//         data: {
//           userId,
//           orderType: body.orderType || "DINE_IN",
//           tableNumber: body.tableNumber,
//           deliveryAddressId: body.deliveryAddressId,
//           specialInstructions: body.specialInstruction,
//           status: "PENDING",
//           paymentStatus: "PENDING",
//           paymentMethod: body.paymentMethod,
//           totalAmount: subtotal,
//           taxAmount,
//           discountAmount,
//           finalAmount,
//           estimatedReadyTime: new Date(Date.now() + 30 * 60 * 1000),
//         },
//       });

//       // Create order items and station assignments
//       const orderItems = await Promise.all(
//         cart.items.map(async (cartItem: CartItem) => {
//           const orderItem = await tx.orderItem.create({
//             data: {
//               orderId: newOrder.id,
//               menuItemId: cartItem.menuItemId,
//               quantity: cartItem.quantity,
//               unitPrice: cartItem.menuItem.price,
//               totalPrice: cartItem.quantity * cartItem.menuItem.price,
//             },
//           });

//           // Create station assignments for each menu item
//           await tx.orderStationAssignment.create({
//             data: {
//               orderItemId: orderItem.id,
//               station: cartItem.menuItem.preparationStation!,
//               status: "PENDING",
//             },
//           });

//           return orderItem;
//         }),
//       );

//       // Clear cart items
//       await tx.cartItem.deleteMany({
//         where: { cartId: cart.id },
//       });

//       // If guest cart, delete the cart
//       if (cart.sessionId) {
//         await tx.cart.delete({
//           where: { id: cart.id },
//         });
//       }

//       // Create notifications
//       const notifications = await createOrderNotifications(
//         tx,
//         newOrder,
//         cart.items,
//         userId,
//       );

//       return {
//         order: newOrder,
//         items: orderItems,
//         notifications,
//       };
//     });

//     // 9. Create payment record if needed
//     if (body.paymentMethod && body.paymentMethod !== "COD") {
//       await db.payment.create({
//         data: {
//           orderId: result.order.id,
//           amount: result.order.finalAmount,
//           paymentMethod: body.paymentMethod,
//           status: "PENDING",
//         },
//       });
//     }

//     // 10. Return success response
//     return NextResponse.json(
//       {
//         success: true,
//         message: "Order placed successfully!",
//         order: {
//           id: result.order.id,
//           orderNumber: result.order.orderNumber,
//           status: result.order.status,
//           paymentStatus: result.order.paymentStatus,
//           orderType: result.order.orderType,
//           tableNumber: result.order.tableNumber,
//           finalAmount: result.order.finalAmount,
//           estimatedReadyTime: result.order.estimatedReadyTime,
//           itemCount: cart.items.length,
//           items: cart.items.map((item) => ({
//             name: item.menuItem.name,
//             quantity: item.quantity,
//             price: item.menuItem.price,
//             total: item.quantity * item.menuItem.price,
//           })),
//           createdAt: result.order.createdAt,
//         },
//         paymentInfo: {
//           requiresPayment: body.paymentMethod && body.paymentMethod !== "COD",
//           paymentMethod: body.paymentMethod,
//           amount: finalAmount,
//           initiatePayment: body.paymentMethod !== "COD",
//         },
//         nextSteps: getNextSteps(
//           result.order.orderType,
//           result.order.paymentMethod!,
//         ),
//         notifications: result.notifications,
//       },
//       { status: 201 },
//     );
//   } catch (error: any) {
//     console.error("Order placement error:", error);

//     if (error.code === "P2002") {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "Duplicate order detected. Please try again.",
//           order: null,
//         },
//         { status: 409 },
//       );
//     }

//     return NextResponse.json(
//       {
//         success: false,
//         message: "Failed to place order. Please try again.",
//         order: null,
//         error:
//           process.env.NODE_ENV === "development" ? error.message : undefined,
//       },
//       { status: 500 },
//     );
//   }
// }

// // Function to create all notifications for the order
// async function createOrderNotifications(
//   tx: any,
//   order: any,
//   cartItems: any[],
//   userId: string,
// ) {
//   const notifications: NotificationData[] = [];

//   // 1. Notification to customer about order confirmation
//   notifications.push({
//     userId,
//     type: "ORDER_PREPARING" as NotificationType,
//     title: "Order Placed Successfully",
//     message: `Your order #${order.orderNumber} has been placed and is being processed.`,
//     orderId: order.id,
//   });

//   // 2. Group items by preparation station
//   const stationItemsMap = new Map<PreparationStation, any[]>();

//   cartItems.forEach((cartItem) => {
//     const station = cartItem.menuItem.preparationStation;
//     if (!stationItemsMap.has(station)) {
//       stationItemsMap.set(station, []);
//     }
//     stationItemsMap.get(station)!.push(cartItem);
//   });

//   // 3. Create notifications for each station
//   for (const [station, items] of stationItemsMap) {
//     const itemNames = items
//       .map((item) => `${item.quantity}x ${item.menuItem.name}`)
//       .join(", ");

//     // Get staff assigned to this station who are currently on shift
//     const staffOnShift = await tx.staffShift.findMany({
//       where: {
//         station,
//         shiftDate: new Date(),
//         startTime: { lte: new Date() },
//         endTime: { gte: new Date() },
//         checkedInAt: { not: null },
//         checkedOutAt: null,
//       },
//       include: {
//         user: true,
//       },
//     });

//     // Create station notification
//     const stationNotification = {
//       type: "ORDER_PREPARING" as NotificationType,
//       title: `New Order for ${station.replace("_", " ")} Station`,
//       message: `Order #${order.orderNumber}: ${itemNames}`,
//       orderId: order.id,
//     };

//     // Send notification to each staff member at this station
//     for (const staff of staffOnShift) {
//       notifications.push({
//         ...stationNotification,
//         userId: staff.userId,
//       });
//     }

//     // Also create a general station notification that can be viewed by all
//     notifications.push({
//       ...stationNotification,
//       userId: "system", // System notification for the station
//     });
//   }

//   // 4. Create kitchen summary notification
//   const allItems = cartItems
//     .map(
//       (item) =>
//         `${item.quantity}x ${item.menuItem.name} (${item.menuItem.preparationStation?.replace("_", " ")})`,
//     )
//     .join(", ");

//   notifications.push({
//     userId: "kitchen", // Kitchen staff can see this
//     type: "ORDER_PREPARING" as NotificationType,
//     title: "New Order Received",
//     message: `Order #${order.orderNumber}: ${allItems}`,
//     orderId: order.id,
//   });

//   // 5. Create waiter notification for dine-in orders
//   if (order.orderType === "DINE_IN" && order.tableNumber) {
//     notifications.push({
//       userId: "waiters", // All waiters can see this
//       type: "ORDER_PREPARING" as NotificationType,
//       title: "New Dine-in Order",
//       message: `Order #${order.orderNumber} for Table ${order.tableNumber} has been placed.`,
//       orderId: order.id,
//     });
//   }

//   // 6. Create delivery notification for delivery orders
//   if (order.orderType === "DELIVERY") {
//     notifications.push({
//       userId: "delivery", // Delivery staff can see this
//       type: "ORDER_PREPARING" as NotificationType,
//       title: "New Delivery Order",
//       message: `Order #${order.orderNumber} needs to be prepared for delivery.`,
//       orderId: order.id,
//     });
//   }

//   // 7. Create special instructions notification if any
//   if (order.specialInstructions) {
//     notifications.push({
//       userId: "kitchen",
//       type: "GENERAL" as NotificationType,
//       title: "Special Instructions",
//       message: `Order #${order.orderNumber}: ${order.specialInstructions}`,
//       orderId: order.id,
//     });
//   }

//   // 8. Create admin notification
//   notifications.push({
//     userId: "admin",
//     type: "GENERAL" as NotificationType,
//     title: "New Order Alert",
//     message: `Order #${order.orderNumber} worth NPR ${order.finalAmount} has been placed.`,
//     orderId: order.id,
//   });

//   // Insert all notifications into database
//   await tx.notification.createMany({
//     data: notifications,
//   });

//   return notifications;
// }

// // Helper function for next steps
// function getNextSteps(orderType: string, paymentMethod?: string) {
//   const steps: string[] = [];

//   if (!paymentMethod || paymentMethod === "COD") {
//     steps.push("Payment will be collected upon pickup/delivery");
//   } else {
//     steps.push("Payment will be processed shortly");
//   }

//   switch (orderType) {
//     case "DINE_IN":
//       steps.push("Your order will be served within 30-45 minutes");
//       steps.push("You'll receive a notification when your order is ready");
//       break;
//     case "TAKEAWAY":
//       steps.push("Your order will be ready for pickup in 30-45 minutes");
//       steps.push("Bring your order number to the counter");
//       steps.push("You'll be notified when your order is ready");
//       break;
//     case "DELIVERY":
//       steps.push("Your order will be delivered within 30-45 minutes");
//       steps.push("Keep your phone handy for delivery updates");
//       steps.push("Track your delivery in real-time");
//       break;
//   }

//   steps.push("You can track your order status in the app");

//   return steps;
// }

// // Optional: Function to send real-time notifications via WebSocket or push notification service
// async function sendRealTimeNotifications(notifications: NotificationData[]) {
//   // This is a placeholder for real-time notification sending
//   // You can integrate with:
//   // - WebSocket for real-time updates
//   // - Push notifications (Firebase Cloud Messaging)
//   // - SMS notifications
//   // - Email notifications

//   for (const notification of notifications) {
//     // Skip system notifications
//     if (
//       notification.userId === "system" ||
//       notification.userId === "kitchen" ||
//       notification.userId === "waiters" ||
//       notification.userId === "delivery" ||
//       notification.userId === "admin"
//     ) {
//       continue;
//     }

//     // Here you would implement:
//     // 1. WebSocket emission to specific user
//     // 2. Push notification via FCM
//     // 3. Email notification
//     // 4. SMS notification for important updates

//     console.log(
//       `Sending notification to ${notification.userId}:`,
//       notification,
//     );

//     // Example WebSocket emission:
//     // io.to(`user:${notification.userId}`).emit('notification', notification);

//     // Example FCM push:
//     // await admin.messaging().sendToDevice(userDeviceToken, {
//     //   notification: {
//     //     title: notification.title,
//     //     body: notification.message,
//     //   },
//     //   data: {
//     //     orderId: notification.orderId,
//     //     type: notification.type,
//     //   },
//     // });
//   }
// }

import db from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUser } from "@/data/user";
import { CartItem } from "@/types/cart";

interface PlaceOrderRequest {
  orderType?: "DINE_IN" | "TAKEAWAY" | "DELIVERY";
  tableNumber?: number;
  deliveryAddressId?: string;
  specialInstruction: string;
  paymentMethod?: "COD" | "ESEWA" | "KHALTI";
}

export async function POST(request: NextRequest) {
  try {
    // 1. Get user/session
    const user = await getUser();
    const cookieStore = await cookies();
    const sessionId = cookieStore.get("cart_session_id")?.value;

    if (!user?.id && !sessionId) {
      return NextResponse.json(
        {
          success: false,
          message: "Authentication required to place an order",
          order: null,
        },
        { status: 401 },
      );
    }

    // 2. Parse request body
    const body: PlaceOrderRequest = await request.json();

    // Basic validation based on order type
    if (body.orderType === "DINE_IN" && !body.tableNumber) {
      return NextResponse.json(
        {
          success: false,
          message: "Table number is required for dine-in orders",
          order: null,
        },
        { status: 400 },
      );
    }

    if (body.orderType === "DELIVERY" && !body.deliveryAddressId) {
      return NextResponse.json(
        {
          success: false,
          message: "Delivery address is required for delivery orders",
          order: null,
        },
        { status: 400 },
      );
    }

    // 3. Get cart with items
    let cart;

    if (user?.id) {
      cart = await db.cart.findUnique({
        where: { userId: user.id },
        include: {
          items: {
            include: {
              menuItem: true,
            },
          },
        },
      });
    } else if (sessionId) {
      cart = await db.cart.findUnique({
        where: { sessionId },
        include: {
          items: {
            include: {
              menuItem: true,
            },
          },
        },
      });
    }

    // 4. Check cart exists and has items
    if (!cart || cart.items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Your cart is empty",
          order: null,
        },
        { status: 400 },
      );
    }

    // 5. Validate item availability
    const unavailableItems = cart.items
      .filter((item) => !item.menuItem.isAvailable)
      .map((item) => item.menuItem.name);

    if (unavailableItems.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Some items are no longer available",
          unavailableItems,
          order: null,
        },
        { status: 400 },
      );
    }

    // 6. Calculate totals
    const subtotal = cart.items.reduce(
      (sum, item) => sum + item.quantity * item.menuItem.price,
      0,
    );

    // Fixed tax rate (adjust as needed)
    const TAX_RATE = 0.13;
    const taxAmount = subtotal * TAX_RATE;
    const discountAmount = 0; // You can add discount logic later
    const finalAmount = subtotal + taxAmount - discountAmount;

    // 7. Determine user ID (use 'guest' for non-authenticated)
    const userId = user?.id || "guest";

    // 8. Create order in transaction
    const order = await db.$transaction(async (tx) => {
      // Create the order
      const newOrder = await tx.order.create({
        data: {
          userId,
          orderType: body.orderType || "DINE_IN",
          tableNumber: body.tableNumber,
          deliveryAddressId: body.deliveryAddressId,
          specialInstructions: body.specialInstruction,
          status: "PENDING",
          paymentStatus: "PENDING",
          paymentMethod: body.paymentMethod,
          totalAmount: subtotal,
          taxAmount,
          discountAmount,
          finalAmount,
          estimatedReadyTime: new Date(Date.now() + 30 * 60 * 1000), // 30 minutes from now
        },
      });

      // Create order items
      const orderItems = await Promise.all(
        cart.items.map(async (cartItem: CartItem) => {
          const orderItem = await tx.orderItem.create({
            data: {
              orderId: newOrder.id,
              menuItemId: cartItem.menuItemId,
              quantity: cartItem.quantity,
              unitPrice: cartItem.menuItem.price,
              totalPrice: cartItem.quantity * cartItem.menuItem.price,
            },
          });

          // Create station assignments for each menu item
          await tx.orderStationAssignment.create({
            data: {
              orderItemId: orderItem.id,
              station: cartItem.menuItem.preparationStation!,
              status: "PENDING",
            },
          });

          return orderItem;
        }),
      );

      // Clear cart items
      await tx.cartItem.deleteMany({
        where: { cartId: cart.id },
      });

      // If guest cart, delete the cart
      if (cart.sessionId) {
        await tx.cart.delete({
          where: { id: cart.id },
        });
      }

      return {
        ...newOrder,
        items: orderItems,
      };
    });

    // 9. If payment method is not CASH, create payment record
    if (body.paymentMethod && body.paymentMethod !== "COD") {
      await db.payment.create({
        data: {
          orderId: order.id,
          amount: order.finalAmount,
          paymentMethod: body.paymentMethod,
          status: "PENDING",
        },
      });
    }

    // 10. Return success response
    return NextResponse.json(
      {
        success: true,
        message: "Order placed successfully!",
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          paymentStatus: order.paymentStatus,
          orderType: order.orderType,
          tableNumber: order.tableNumber,
          finalAmount: order.finalAmount,
          estimatedReadyTime: order.estimatedReadyTime,
          itemCount: cart.items.length,
          items: cart.items.map((item) => ({
            name: item.menuItem.name,
            quantity: item.quantity,
            price: item.menuItem.price,
            total: item.quantity * item.menuItem.price,
          })),
          createdAt: order.createdAt,
        },
        paymentInfo: {
          requiresPayment: body.paymentMethod && body.paymentMethod !== "COD",
          paymentMethod: body.paymentMethod,
          amount: finalAmount,
          // Add this if you want to initiate payment immediately
          initiatePayment: body.paymentMethod !== "COD",
        },
        nextSteps: getNextSteps(order.orderType, order.paymentMethod!),
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Order placement error:", error);

    // Handle specific errors
    if (error.code === "P2002") {
      return NextResponse.json(
        {
          success: false,
          message: "Duplicate order detected. Please try again.",
          order: null,
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Failed to place order. Please try again.",
        order: null,
        error:
          process.env.NODE_ENV === "development" ? error.message : undefined,
      },
      { status: 500 },
    );
  }
}

// Helper function for next steps
function getNextSteps(orderType: string, paymentMethod?: string) {
  const steps: string[] = [];

  if (!paymentMethod || paymentMethod === "COD") {
    steps.push("Payment will be collected upon pickup/delivery");
  } else {
    steps.push("Payment will be processed shortly");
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
