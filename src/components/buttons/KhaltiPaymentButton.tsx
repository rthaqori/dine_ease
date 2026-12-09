"use client";

import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useKhaltiPayment } from "@/hooks/useKhaltiPayment";
import { Button } from "../ui/button";
import { cn } from "@/lib/utils";

interface KhaltiPaymentButtonProps {
  orderId: string;
  onSuccess?: () => void;
  variant?: "default" | "outline";
  className?: string;
}

/** Pays (or resumes paying) an existing order with Khalti. */
export function KhaltiPaymentButton({
  orderId,
  onSuccess,
  variant = "default",
  className,
}: KhaltiPaymentButtonProps) {
  const { mutate: initiatePayment, isPending, isSuccess } = useKhaltiPayment({
    onSuccess: () => onSuccess?.(),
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
          Redirecting to Khalti...
        </>
      ) : (
        "Pay with Khalti"
      )}
    </Button>
  );
}
