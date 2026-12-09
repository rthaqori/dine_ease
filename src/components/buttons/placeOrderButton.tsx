"use client";

import { Loader2, Check } from "lucide-react";
import { usePlaceOrder } from "@/hooks/useOrders";
import { Button } from "../ui/button";
import { PlaceOrderRequest } from "@/types/orders";
import { cn } from "@/lib/utils";

interface PlaceOrderButtonProps {
  orderData: PlaceOrderRequest;
  disabled?: boolean;
  className?: string;
}

const IDLE_LABELS = {
  COD: "Place Order",
  KHALTI: "Pay via Khalti",
  ESEWA: "Pay via eSewa",
} as const;

/**
 * Places the order. For eSewa / Khalti it then hands the customer over to the
 * payment gateway - see usePlaceOrder for the cart handling.
 */
export const PlaceOrderButton = ({
  orderData,
  disabled = false,
  className,
}: PlaceOrderButtonProps) => {
  const { mutate, isPending, isSuccess } = usePlaceOrder();

  const paymentMethod = orderData.paymentMethod ?? "COD";
  const isOnline = paymentMethod !== "COD";

  const handlePlaceOrder = () => {
    if (isPending || isSuccess) return;
    mutate(orderData);
  };

  return (
    <Button
      onClick={handlePlaceOrder}
      disabled={disabled || isPending || isSuccess}
      className={cn(
        "h-12 w-full rounded-xl bg-amber-500 text-base text-white shadow-sm transition-all duration-200 hover:bg-amber-600 hover:shadow-md",
        className,
      )}
    >
      {isPending ? (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          {isOnline ? "Preparing Payment..." : "Placing Order..."}
        </>
      ) : isSuccess ? (
        <>
          <Check className="h-5 w-5" />
          {isOnline ? "Redirecting to Payment..." : "Order Placed!"}
        </>
      ) : (
        IDLE_LABELS[paymentMethod]
      )}
    </Button>
  );
};
