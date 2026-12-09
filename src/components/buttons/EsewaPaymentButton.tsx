"use client";

import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useEsewaPayment } from "@/hooks/useEsewaPayment";
import { Button } from "../ui/button";
import { cn } from "@/lib/utils";

interface EsewaPaymentButtonProps {
  orderId: string;
  variant?: "default" | "outline";
  className?: string;
}

/**
 * Pays (or resumes paying) an existing order with eSewa.
 *
 * The amount and the signature are produced by the server from the order, so
 * nothing the browser sends can change what is charged.
 */
export function EsewaPaymentButton({
  orderId,
  variant = "default",
  className,
}: EsewaPaymentButtonProps) {
  const { mutate: initiatePayment, isPending, isSuccess } = useEsewaPayment({
    onError: (error) => toast.error(error.message),
  });

  return (
    <Button
      onClick={() => initiatePayment(orderId)}
      disabled={isPending || isSuccess || !orderId}
      variant={variant}
      className={cn(
        "h-12 w-full rounded-xl text-base transition-all duration-200",
        variant === "default"
          ? "bg-amber-500 text-white shadow-sm hover:bg-amber-600 hover:shadow-md"
          : "border-gray-200 text-gray-700 hover:bg-gray-50",
        className,
      )}
    >
      {isPending || isSuccess ? (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          Redirecting to eSewa...
        </>
      ) : (
        "Pay with eSewa"
      )}
    </Button>
  );
}
